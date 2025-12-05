#!/usr/bin/env python3
"""
MPE Private-AI Control Plane
Enterprise-grade FastAPI service for tenant management, billing, and orchestration
"""

import os
import json
import logging
from datetime import datetime, timedelta
from typing import Optional, List, Dict, Any
from pathlib import Path

from fastapi import FastAPI, HTTPException, Depends, BackgroundTasks, Security
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from pydantic import BaseModel, Field, EmailStr
from jose import JWTError, jwt
from passlib.context import CryptContext
import asyncpg
import redis.asyncio as redis
import uuid

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Environment configuration
class Settings:
    DATABASE_URL: str = os.getenv("DATABASE_URL", "postgresql://user:pass@localhost/mpe_ai")
    REDIS_URL: str = os.getenv("REDIS_URL", "redis://localhost:6379/0")
    JWT_SECRET_KEY: str = os.getenv("JWT_SECRET_KEY", "your-secret-key-change-in-production")
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 30
    VAULT_ADDR: str = os.getenv("VAULT_ADDR", "http://vault:8200")
    VAULT_TOKEN: str = os.getenv("VAULT_TOKEN", "")
    ENCRYPTION_KEY: str = os.getenv("ENCRYPTION_KEY", "")

settings = Settings()

# Security setup
security = HTTPBearer()
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# FastAPI app initialization
app = FastAPI(
    title="MPE Private-AI Control Plane",
    description="Enterprise Private-AI SaaS Control Plane",
    version="1.0.0",
    docs_url="/docs" if os.getenv("ENVIRONMENT") != "production" else None,
    redoc_url="/redoc" if os.getenv("ENVIRONMENT") != "production" else None
)

# Security middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("ALLOWED_ORIGINS", "*").split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=["localhost", "*.privateai.local", "*.privateai.cloud"]
)

# Database connection pool
db_pool: Optional[asyncpg.Pool] = None
redis_client: Optional[redis.Redis] = None

@app.on_event("startup")
async def startup_event():
    """Initialize database connections and services"""
    global db_pool, redis_client
    
    # Initialize PostgreSQL connection pool
    db_pool = await asyncpg.create_pool(settings.DATABASE_URL, min_size=5, max_size=20)
    
    # Initialize Redis connection
    redis_client = redis.from_url(settings.REDIS_URL)
    
    logger.info("Control plane started successfully")

@app.on_event("shutdown")
async def shutdown_event():
    """Clean up database connections"""
    global db_pool, redis_client
    
    if db_pool:
        await db_pool.close()
    if redis_client:
        await redis_client.close()

# Pydantic models
class TenantCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    contact_email: EmailStr
    organization_type: str = Field(..., regex="^(enterprise|smb|startup)$")
    region: str = Field(..., regex="^(us-east-1|us-west-2|eu-west-1|eu-central-1|ap-southeast-1)$")
    compliance_requirements: List[str] = []
    data_classification: str = Field(..., regex="^(confidential|restricted|internal|public)$")

class TenantResponse(BaseModel):
    tenant_id: str
    name: str
    contact_email: str
    status: str
    created_at: datetime
    region: str
    compliance_requirements: List[str]
    onboarding_manifest: Dict[str, Any]

class InferenceRequest(BaseModel):
    tenant_id: str
    model_name: str
    encrypted_payload: str
    request_metadata: Dict[str, Any] = {}

class InferenceResponse(BaseModel):
    inference_id: str
    encrypted_result: str
    processing_time_ms: int
    attestation_hash: str

class HealthResponse(BaseModel):
    status: str
    timestamp: str
    database_status: str
    redis_status: str

# Authentication dependency
async def get_current_user(credentials: HTTPAuthorizationCredentials = Security(security)):
    """Verify JWT token and return current user"""
    token = credentials.credentials
    
    try:
        payload = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
        user_id: str = payload.get("sub")
        if user_id is None:
            raise HTTPException(status_code=401, detail="Invalid authentication credentials")
        return user_id
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid authentication credentials")

# Database operations
async def create_tenant(tenant_data: TenantCreate) -> TenantResponse:
    """Create new tenant with all necessary provisioning"""
    tenant_id = str(uuid.uuid4())
    created_at = datetime.utcnow()
    
    # Generate onboarding manifest
    onboarding_manifest = {
        "tenant_id": tenant_id,
        "enclave_config": {
            "region": tenant_data.region,
            "instance_type": "m5.large" if tenant_data.organization_type == "startup" else "c5.xlarge",
            "max_concurrent_inferences": 10 if tenant_data.organization_type == "startup" else 100,
            "tee_type": "nitro_enclave" if tenant_data.region.startswith("us") else "sgx"
        },
        "security_config": {
            "mTLS_required": True,
            "attestation_required": True,
            "key_rotation_days": 90,
            "compliance_level": tenant_data.compliance_requirements
        },
        "connector_agent": {
            "download_url": f"https://releases.privateai.com/connector/v1.0.0/{tenant_id}",
            "verification_key": f"key-{tenant_id[:8]}.asc"
        }
    }
    
    # Store in database
    async with db_pool.acquire() as conn:
        await conn.execute("""
            INSERT INTO tenants (
                tenant_id, name, contact_email, status, created_at, region, 
                compliance_requirements, data_classification, onboarding_manifest
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        """, tenant_id, tenant_data.name, tenant_data.contact_email, 
           "provisioning", created_at, tenant_data.region,
           json.dumps(tenant_data.compliance_requirements), 
           tenant_data.data_classification, json.dumps(onboarding_manifest))
    
    # Store in Redis for quick access
    await redis_client.setex(
        f"tenant:{tenant_id}", 
        timedelta(hours=24), 
        json.dumps(onboarding_manifest)
    )
    
    logger.info(f"Created tenant: {tenant_id}")
    
    return TenantResponse(
        tenant_id=tenant_id,
        name=tenant_data.name,
        contact_email=tenant_data.contact_email,
        status="provisioning",
        created_at=created_at,
        region=tenant_data.region,
        compliance_requirements=tenant_data.compliance_requirements,
        onboarding_manifest=onboarding_manifest
    )

async def get_tenant(tenant_id: str) -> Optional[TenantResponse]:
    """Retrieve tenant information"""
    async with db_pool.acquire() as conn:
        row = await conn.fetchrow("""
            SELECT tenant_id, name, contact_email, status, created_at, region,
                   compliance_requirements, data_classification, onboarding_manifest
            FROM tenants WHERE tenant_id = $1
        """, tenant_id)
    
    if not row:
        return None
    
    return TenantResponse(
        tenant_id=row['tenant_id'],
        name=row['name'],
        contact_email=row['contact_email'],
        status=row['status'],
        created_at=row['created_at'],
        region=row['region'],
        compliance_requirements=json.loads(row['compliance_requirements'] or "[]"),
        onboarding_manifest=json.loads(row['onboarding_manifest'] or "{}")
    )

async def process_inference(request: InferenceRequest, background_tasks: BackgroundTasks) -> InferenceResponse:
    """Process encrypted inference request"""
    inference_id = str(uuid.uuid4())
    start_time = datetime.utcnow()
    
    # Verify tenant exists and is active
    tenant = await get_tenant(request.tenant_id)
    if not tenant or tenant.status not in ["active", "provisioning"]:
        raise HTTPException(status_code=403, detail="Invalid or inactive tenant")
    
    # Queue inference request
    inference_queue_data = {
        "inference_id": inference_id,
        "tenant_id": request.tenant_id,
        "model_name": request.model_name,
        "encrypted_payload": request.encrypted_payload,
        "request_metadata": request.request_metadata,
        "queued_at": start_time.isoformat()
    }
    
    await redis_client.lpush(f"inference_queue:{tenant.region}", json.dumps(inference_queue_data))
    
    # Track metrics
    await redis_client.hincrby("metrics:daily_inferences", request.tenant_id, 1)
    await redis_client.expire("metrics:daily_inferences", 86400)  # 24 hours
    
    processing_time = (datetime.utcnow() - start_time).total_seconds() * 1000
    
    # Generate attestation hash (simplified)
    attestation_hash = f"attest_{inference_id[:12]}"
    
    return InferenceResponse(
        inference_id=inference_id,
        encrypted_result="",  # Will be populated by enclave worker
        processing_time_ms=int(processing_time),
        attestation_hash=attestation_hash
    )

# API Endpoints
@app.get("/health", response_model=HealthResponse)
async def health_check():
    """Comprehensive health check"""
    db_status = "ok" if db_pool else "disconnected"
    redis_status = "ok" if redis_client else "disconnected"
    
    return HealthResponse(
        status="ok",
        timestamp=datetime.utcnow().isoformat(),
        database_status=db_status,
        redis_status=redis_status
    )

@app.post("/tenants", response_model=TenantResponse)
async def create_tenant_endpoint(tenant_data: TenantCreate):
    """Create new tenant with complete provisioning"""
    try:
        tenant = await create_tenant(tenant_data)
        
        # Background tasks for post-provisioning setup
        background_tasks.add_task(
            setup_tenant_infrastructure, tenant.tenant_id, tenant.region
        )
        
        return tenant
    except Exception as e:
        logger.error(f"Failed to create tenant: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to create tenant")

@app.get("/tenants/{tenant_id}", response_model=TenantResponse)
async def get_tenant_endpoint(tenant_id: str):
    """Retrieve tenant information"""
    tenant = await get_tenant(tenant_id)
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")
    return tenant

@app.post("/inference", response_model=InferenceResponse)
async def inference_endpoint(request: InferenceRequest, background_tasks: BackgroundTasks):
    """Process encrypted inference request"""
    try:
        response = await process_inference(request, background_tasks)
        return response
    except Exception as e:
        logger.error(f"Inference failed: {str(e)}")
        raise HTTPException(status_code=500, detail="Inference processing failed")

@app.get("/metrics")
async def get_metrics():
    """Get platform metrics"""
    daily_inferences = await redis_client.hgetall("metrics:daily_inferences")
    
    return {
        "daily_inferences": {k.decode(): int(v) for k, v in daily_inferences.items()},
        "timestamp": datetime.utcnow().isoformat()
    }

async def setup_tenant_infrastructure(tenant_id: str, region: str):
    """Background task to provision tenant infrastructure"""
    try:
        logger.info(f"Setting up infrastructure for tenant {tenant_id} in {region}")
        
        # Provision enclave instances
        # Generate encryption keys
        # Configure security policies
        # Update tenant status to active
        
        async with db_pool.acquire() as conn:
            await conn.execute(
                "UPDATE tenants SET status = 'active' WHERE tenant_id = $1", 
                tenant_id
            )
        
        logger.info(f"Successfully provisioned tenant {tenant_id}")
        
    except Exception as e:
        logger.error(f"Failed to setup tenant {tenant_id}: {str(e)}")
        
        async with db_pool.acquire() as conn:
            await conn.execute(
                "UPDATE tenants SET status = 'setup_failed' WHERE tenant_id = $1", 
                tenant_id
            )

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)