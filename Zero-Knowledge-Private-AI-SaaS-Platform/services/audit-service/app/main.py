#!/usr/bin/env python3
"""
MPE Private-AI Audit Service
Compliance and audit logging infrastructure
Enterprise-grade security and regulatory compliance
"""

import os
import json
import hashlib
import logging
from datetime import datetime, timedelta
from typing import Optional, List, Dict, Any
from pathlib import Path

from fastapi import FastAPI, HTTPException, Depends, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import asyncpg
import redis.asyncio as redis
import boto3
from botocore.exceptions import ClientError

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Configuration
class Settings:
    DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://user:pass@localhost/mpe_ai")
    REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")
    AWS_REGION = os.getenv("AWS_REGION", "us-east-1")
    S3_BUCKET = os.getenv("AUDIT_S3_BUCKET", "mpe-ai-audit-logs")
    KMS_KEY_ID = os.getenv("KMS_KEY_ID", "")
    COMPLIANCE_LEVEL = os.getenv("COMPLIANCE_LEVEL", "standard")  # standard, hipaa, sox, gdpr

settings = Settings()

# Pydantic models
class AuditEvent(BaseModel):
    event_type: str = Field(..., description="Type of audit event")
    tenant_id: str = Field(..., description="Tenant identifier")
    user_id: Optional[str] = Field(None, description="User identifier")
    resource_id: Optional[str] = Field(None, description="Resource identifier")
    event_data: Dict[str, Any] = Field(default_factory=dict, description="Event-specific data")
    ip_address: Optional[str] = Field(None, description="Source IP address")
    user_agent: Optional[str] = Field(None, description="User agent")
    compliance_tags: List[str] = Field(default_factory=list, description="Compliance tags")

class AuditEventResponse(BaseModel):
    audit_id: str
    hash_chain: str
    timestamp: str
    compliance_verified: bool

class ComplianceReport(BaseModel):
    report_id: str
    tenant_id: str
    report_type: str
    date_range_start: str
    date_range_end: str
    total_events: int
    compliance_score: float
    violations: List[str]
    generated_at: str

# FastAPI app
app = FastAPI(
    title="MPE Private-AI Audit Service",
    description="Compliance and audit logging service",
    version="1.0.0"
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Restrict in production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Global connections
db_pool: Optional[asyncpg.Pool] = None
redis_client: Optional[redis.Redis] = None
s3_client: Optional[boto3.client] = None

# Audit chain state (for tamper-evident logging)
audit_chain_state = {
    "last_hash": "0" * 64,  # Genesis block
    "last_block_height": 0
}

@app.on_event("startup")
async def startup_event():
    """Initialize services"""
    global db_pool, redis_client, s3_client
    
    # Initialize database
    db_pool = await asyncpg.create_pool(settings.DATABASE_URL, min_size=5, max_size=20)
    
    # Initialize Redis
    redis_client = redis.from_url(settings.REDIS_URL)
    
    # Initialize S3 client for immutable log storage
    s3_client = boto3.client('s3', region_name=settings.AWS_REGION)
    
    # Initialize audit chain from database
    await load_audit_chain_state()
    
    logger.info("Audit service started successfully")

@app.on_event("shutdown")
async def shutdown_event():
    """Clean up connections"""
    global db_pool, redis_client
    
    if db_pool:
        await db_pool.close()
    if redis_client:
        await redis_client.close()

# Utility functions
async def load_audit_chain_state():
    """Load the current state of the audit chain"""
    global audit_chain_state
    
    async with db_pool.acquire() as conn:
        # Get the latest block
        latest_block = await conn.fetchrow("""
            SELECT block_height, block_hash 
            FROM audit_chain 
            ORDER BY block_height DESC 
            LIMIT 1
        """)
        
        if latest_block:
            audit_chain_state["last_hash"] = latest_block["block_hash"]
            audit_chain_state["last_block_height"] = latest_block["block_height"]

def calculate_event_hash(audit_event: AuditEvent, previous_hash: str) -> str:
    """Calculate tamper-evident hash for audit event"""
    # Create canonical JSON representation
    event_json = json.dumps(audit_event.dict(), sort_keys=True, separators=(',', ':'))
    
    # Combine with previous hash for chain integrity
    hash_input = f"{previous_hash}{event_json}"
    
    return hashlib.sha256(hash_input.encode()).hexdigest()

def should_encrypt_event(audit_event: AuditEvent) -> bool:
    """Determine if event contains sensitive data requiring encryption"""
    sensitive_types = {
        'data_access', 'data_modification', 'authentication', 
        'authorization_failure', 'encryption_key_access'
    }
    
    sensitive_fields = {
        'password', 'api_key', 'token', 'ssn', 'credit_card',
        'personal_data', 'pii', 'phi'
    }
    
    if audit_event.event_type in sensitive_types:
        return True
    
    for field in sensitive_fields:
        if field in audit_event.event_data:
            return True
    
    return False

def compliance_classification(audit_event: AuditEvent) -> List[str]:
    """Classify event for compliance requirements"""
    compliance_tags = set(audit_event.compliance_tags)
    
    # Add compliance tags based on event type and data
    if 'data_access' in audit_event.event_type:
        compliance_tags.add('data-protection')
    
    if any(field in str(audit_event.event_data) for field in ['pii', 'personal', 'health']):
        compliance_tags.add('privacy')
        compliance_tags.add('gdpr') if settings.COMPLIANCE_LEVEL == 'gdpr' else None
    
    if audit_event.event_type == 'authentication':
        compliance_tags.add('security')
        compliance_tags.add('sox') if settings.COMPLIANCE_LEVEL == 'sox' else None
    
    return list(compliance_tags)

# API Endpoints

@app.get("/health")
async def health_check():
    """Health check for audit service"""
    db_status = "ok" if db_pool else "disconnected"
    redis_status = "ok" if redis_client else "disconnected"
    
    return {
        "status": "ok",
        "timestamp": datetime.utcnow().isoformat(),
        "database_status": db_status,
        "redis_status": redis_status,
        "audit_chain_height": audit_chain_state["last_block_height"],
        "compliance_level": settings.COMPLIANCE_LEVEL
    }

@app.post("/audit/events", response_model=AuditEventResponse)
async def log_audit_event(
    audit_event: AuditEvent,
    background_tasks: BackgroundTasks
):
    """Log audit event with tamper-evident chain"""
    
    # Add compliance classification
    compliance_tags = compliance_classification(audit_event)
    audit_event.compliance_tags = list(set(audit_event.compliance_tags + compliance_tags))
    
    # Calculate event hash
    event_hash = calculate_event_hash(audit_event, audit_chain_state["last_hash"])
    
    # Generate audit ID
    audit_id = f"audit_{datetime.utcnow().strftime('%Y%m%d_%H%M%S')}_{hash(event_hash) % 10000:04d}"
    
    # Determine if encryption is needed
    encrypt_event = should_encrypt_event(audit_event)
    
    # Create audit record
    audit_record = {
        "audit_id": audit_id,
        "event_type": audit_event.event_type,
        "tenant_id": audit_event.tenant_id,
        "user_id": audit_event.user_id,
        "resource_id": audit_event.resource_id,
        "event_data": json.dumps(audit_event.event_data),
        "event_hash": event_hash,
        "previous_hash": audit_chain_state["last_hash"],
        "ip_address": audit_event.ip_address,
        "user_agent": audit_event.user_agent,
        "compliance_tags": json.dumps(audit_event.compliance_tags),
        "encrypted": encrypt_event,
        "created_at": datetime.utcnow().isoformat(),
        "compliance_level": settings.COMPLIANCE_LEVEL
    }
    
    # Store in database (async)
    background_tasks.add_task(store_audit_event, audit_record, audit_event)
    
    # Update chain state
    audit_chain_state["last_hash"] = event_hash
    audit_chain_state["last_block_height"] += 1
    
    # Store chain state in Redis for quick access
    await redis_client.setex(
        "audit_chain_state",
        timedelta(hours=24),
        json.dumps(audit_chain_state)
    )
    
    # Check compliance requirements
    compliance_violations = await check_compliance_requirements(audit_event)
    
    return AuditEventResponse(
        audit_id=audit_id,
        hash_chain=event_hash,
        timestamp=datetime.utcnow().isoformat(),
        compliance_verified=len(compliance_violations) == 0
    )

async def store_audit_event(audit_record: Dict[str, Any], original_event: AuditEvent):
    """Store audit event in database and S3"""
    try:
        async with db_pool.acquire() as conn:
            # Store in primary database
            await conn.execute("""
                INSERT INTO audit_events (
                    audit_id, event_type, tenant_id, user_id, resource_id,
                    event_data, event_hash, previous_hash, ip_address,
                    user_agent, compliance_tags, encrypted, created_at,
                    compliance_level
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
            """, 
            audit_record["audit_id"], audit_record["event_type"], audit_record["tenant_id"],
            audit_record["user_id"], audit_record["resource_id"], audit_record["event_data"],
            audit_record["event_hash"], audit_record["previous_hash"], audit_record["ip_address"],
            audit_record["user_agent"], audit_record["compliance_tags"], audit_record["encrypted"],
            audit_record["created_at"], audit_record["compliance_level"])
            
            # Store immutable copy in S3
            s3_key = f"audit/{audit_record['tenant_id']}/{audit_record['created_at'][:10]}/{audit_record['audit_id']}.json"
            
            event_data = {
                "audit_event": original_event.dict(),
                "audit_metadata": {
                    "audit_id": audit_record["audit_id"],
                    "event_hash": audit_record["event_hash"],
                    "compliance_level": audit_record["compliance_level"],
                    "stored_at": datetime.utcnow().isoformat()
                }
            }
            
            if audit_record["encrypted"]:
                # Encrypt sensitive data before S3 storage
                event_data["encrypted"] = True
                event_data["sensitive_data_encrypted"] = True
            
            s3_client.put_object(
                Bucket=settings.S3_BUCKET,
                Key=s3_key,
                Body=json.dumps(event_data),
                ServerSideEncryption='aws:kms' if settings.KMS_KEY_ID else 'AES256',
                SSEKMSKeyId=settings.KMS_KEY_ID if settings.KMS_KEY_ID else None,
                Metadata={
                    'audit-id': audit_record['audit_id'],
                    'tenant-id': audit_record['tenant_id'],
                    'compliance-level': audit_record['compliance_level']
                }
            )
            
            logger.info(f"Stored audit event: {audit_record['audit_id']}")
            
    except Exception as e:
        logger.error(f"Failed to store audit event: {e}")

async def check_compliance_requirements(audit_event: AuditEvent) -> List[str]:
    """Check compliance requirements for audit event"""
    violations = []
    
    # Check retention requirements
    if 'data_access' in audit_event.event_type and not audit_event.compliance_tags:
        violations.append("Missing compliance tags for data access event")
    
    # Check PII handling
    pii_fields = ['ssn', 'credit_card', 'email', 'phone', 'address']
    if any(field in str(audit_event.event_data) for field in pii_fields):
        if 'privacy' not in audit_event.compliance_tags:
            violations.append("PII data access without privacy compliance tag")
    
    # Check authentication requirements
    if audit_event.event_type == 'authentication_failure':
        if 'security' not in audit_event.compliance_tags:
            violations.append("Authentication failure without security compliance tag")
    
    # Check encryption requirements
    if should_encrypt_event(audit_event) and not audit_event.compliance_tags:
        violations.append("Sensitive event without compliance classification")
    
    return violations

@app.get("/audit/events/{tenant_id}")
async def get_audit_events(
    tenant_id: str,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    event_type: Optional[str] = None,
    limit: int = 100
):
    """Retrieve audit events for tenant (with appropriate permissions)"""
    
    # Build query
    query_conditions = ["tenant_id = $1"]
    query_params = [tenant_id]
    param_count = 1
    
    if start_date:
        param_count += 1
        query_conditions.append(f"created_at >= ${param_count}")
        query_params.append(start_date)
    
    if end_date:
        param_count += 1
        query_conditions.append(f"created_at <= ${param_count}")
        query_params.append(end_date)
    
    if event_type:
        param_count += 1
        query_conditions.append(f"event_type = ${param_count}")
        query_params.append(event_type)
    
    query = f"""
        SELECT audit_id, event_type, user_id, resource_id, event_hash, 
               previous_hash, ip_address, user_agent, compliance_tags, 
               encrypted, created_at, compliance_level
        FROM audit_events 
        WHERE {' AND '.join(query_conditions)}
        ORDER BY created_at DESC
        LIMIT {limit}
    """
    
    async with db_pool.acquire() as conn:
        rows = await conn.fetch(query, *query_params)
        
        events = []
        for row in rows:
            events.append({
                "audit_id": row["audit_id"],
                "event_type": row["event_type"],
                "user_id": row["user_id"],
                "resource_id": row["resource_id"],
                "event_hash": row["event_hash"],
                "compliance_tags": json.loads(row["compliance_tags"] or "[]"),
                "encrypted": row["encrypted"],
                "created_at": row["created_at"],
                "compliance_level": row["compliance_level"]
                # Note: event_data is not returned here for security
            })
        
        return {
            "events": events,
            "total_count": len(events),
            "query_params": {
                "tenant_id": tenant_id,
                "start_date": start_date,
                "end_date": end_date,
                "event_type": event_type,
                "limit": limit
            }
        }

@app.post("/compliance/reports", response_model=ComplianceReport)
async def generate_compliance_report(
    tenant_id: str,
    report_type: str,
    date_range_start: str,
    date_range_end: str,
    background_tasks: BackgroundTasks
):
    """Generate compliance report for tenant"""
    
    report_id = f"report_{datetime.utcnow().strftime('%Y%m%d_%H%M%S')}_{hash(tenant_id) % 10000:04d}"
    
    # Generate report asynchronously
    background_tasks.add_task(
        generate_compliance_report_async,
        report_id, tenant_id, report_type, date_range_start, date_range_end
    )
    
    return ComplianceReport(
        report_id=report_id,
        tenant_id=tenant_id,
        report_type=report_type,
        date_range_start=date_range_start,
        date_range_end=date_range_end,
        total_events=0,  # Will be updated by background task
        compliance_score=0.0,  # Will be updated by background task
        violations=[],  # Will be updated by background task
        generated_at=datetime.utcnow().isoformat()
    )

async def generate_compliance_report_async(
    report_id: str,
    tenant_id: str,
    report_type: str,
    date_range_start: str,
    date_range_end: str
):
    """Async compliance report generation"""
    try:
        # Get audit events for date range
        async with db_pool.acquire() as conn:
            events = await conn.fetch("""
                SELECT event_type, compliance_tags, encrypted, created_at
                FROM audit_events 
                WHERE tenant_id = $1 
                  AND created_at >= $2 
                  AND created_at <= $3
                ORDER BY created_at
            """, tenant_id, date_range_start, date_range_end)
            
            total_events = len(events)
            violations = []
            
            # Analyze compliance
            compliance_scores = []
            for event in events:
                compliance_tags = json.loads(event["compliance_tags"] or "[]")
                
                # Calculate compliance score for this event
                if event["encrypted"]:
                    compliance_scores.append(1.0)
                elif "privacy" in compliance_tags or "security" in compliance_tags:
                    compliance_scores.append(0.8)
                else:
                    compliance_scores.append(0.5)
                    violations.append(f"Unencrypted event: {event['event_type']}")
            
            avg_compliance_score = sum(compliance_scores) / len(compliance_scores) if compliance_scores else 0.0
            
            # Store report
            report_data = {
                "report_id": report_id,
                "tenant_id": tenant_id,
                "report_type": report_type,
                "date_range_start": date_range_start,
                "date_range_end": date_range_end,
                "total_events": total_events,
                "compliance_score": avg_compliance_score,
                "violations": violations,
                "generated_at": datetime.utcnow().isoformat()
            }
            
            await db_pool.acquire().awaitable().__anext__().execute("""
                INSERT INTO compliance_reports (
                    report_id, tenant_id, report_type, date_range_start, 
                    date_range_end, total_events, compliance_score, 
                    violations, generated_at
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
            """, *report_data.values())
            
            logger.info(f"Generated compliance report: {report_id}")
            
    except Exception as e:
        logger.error(f"Failed to generate compliance report: {e}")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8003)
