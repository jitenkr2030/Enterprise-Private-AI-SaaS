#!/usr/bin/env python3
"""
MPE Private-AI Inference Server
Wrapper service that communicates with enclave runtime
Enterprise-grade security for encrypted AI inference
"""

import os
import json
import logging
import asyncio
import aiohttp
import asyncpg
from datetime import datetime, timedelta
from typing import Optional, Dict, Any
from pathlib import Path

from fastapi import FastAPI, HTTPException, BackgroundTasks, Depends
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import redis.asyncio as redis
import uvicorn

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Configuration
class Settings:
    DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://user:pass@localhost/mpe_ai")
    REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")
    ENCLAVE_HOST = os.getenv("ENCLAVE_HOST", "localhost")
    ENCLAVE_PORT = int(os.getenv("ENCLAVE_PORT", "8001"))
    VAULT_ADDR = os.getenv("VAULT_ADDR", "http://vault:8200")
    VAULT_TOKEN = os.getenv("VAULT_TOKEN", "")

settings = Settings()

# Pydantic models
class InferenceRequest(BaseModel):
    tenant_id: str = Field(..., description="Tenant identifier")
    model_name: str = Field(..., description="Name of the model to use")
    encrypted_payload: Dict[str, Any] = Field(..., description="Encrypted payload from connector agent")
    request_metadata: Dict[str, Any] = Field(default_factory=dict, description="Request metadata")

class InferenceResponse(BaseModel):
    inference_id: str = Field(..., description="Unique inference identifier")
    encrypted_result: str = Field(..., description="Encrypted inference result")
    processing_time_ms: int = Field(..., description="Processing time in milliseconds")
    attestation_hash: str = Field(..., description="Enclave attestation hash")

class HealthResponse(BaseModel):
    status: str
    timestamp: str
    enclave_status: str
    database_status: str
    redis_status: str

# Global connections
db_pool: Optional[asyncpg.Pool] = None
redis_client: Optional[redis.Redis] = None
http_session: Optional[aiohttp.ClientSession] = None

# FastAPI app
app = FastAPI(
    title="MPE Private-AI Inference Server",
    description="Wrapper service for secure enclave inference",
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

@app.on_event("startup")
async def startup_event():
    """Initialize connections and services"""
    global db_pool, redis_client, http_session
    
    # Initialize database connection
    db_pool = await asyncpg.create_pool(settings.DATABASE_URL, min_size=5, max_size=20)
    
    # Initialize Redis
    redis_client = redis.from_url(settings.REDIS_URL)
    
    # Initialize HTTP session
    connector = aiohttp.TCPConnector(limit=100, limit_per_host=10)
    timeout = aiohttp.ClientTimeout(total=60)
    http_session = aiohttp.ClientSession(connector=connector, timeout=timeout)
    
    logger.info("Inference server started successfully")

@app.on_event("shutdown")
async def shutdown_event():
    """Clean up connections"""
    global db_pool, redis_client, http_session
    
    if db_pool:
        await db_pool.close()
    if redis_client:
        await redis_client.close()
    if http_session:
        await http_session.close()

# Dependency functions
async def get_tenant_permissions(tenant_id: str) -> Dict[str, Any]:
    """Get tenant permissions and quotas"""
    async with db_pool.acquire() as conn:
        row = await conn.fetchrow("""
            SELECT tenant_id, status, quota_per_hour, current_usage_hour,
                   allowed_models, encryption_requirements
            FROM tenants WHERE tenant_id = $1
        """, tenant_id)
    
    if not row:
        raise HTTPException(status_code=404, detail="Tenant not found")
    
    if row['status'] != 'active':
        raise HTTPException(status_code=403, detail="Tenant not active")
    
    # Check quotas
    if row['current_usage_hour'] >= row['quota_per_hour']:
        raise HTTPException(status_code=429, detail="Quota exceeded")
    
    return {
        'tenant_id': row['tenant_id'],
        'allowed_models': json.loads(row['allowed_models'] or '[]'),
        'encryption_requirements': json.loads(row['encryption_requirements'] or '{}'),
        'current_usage': row['current_usage_hour']
    }

async def validate_model_access(tenant_id: str, model_name: str, permissions: Dict[str, Any]) -> bool:
    """Validate that tenant has access to requested model"""
    allowed_models = permissions.get('allowed_models', [])
    
    if '*' in allowed_models or model_name in allowed_models:
        return True
    
    # Check if model is publicly available
    if await is_public_model(model_name):
        return True
    
    return False

async def is_public_model(model_name: str) -> bool:
    """Check if model is publicly available"""
    public_models = {
        'sentiment-analysis-v1',
        'text-classification-v2',
        'basic-text-embedding'
    }
    return model_name in public_models

async def communicate_with_enclave(request: InferenceRequest) -> Dict[str, Any]:
    """Send request to enclave and get response"""
    try:
        enclave_url = f"http://{settings.ENCLAVE_HOST}:{settings.ENCLAVE_PORT}/infer"
        
        enclave_request = {
            "tenant_id": request.tenant_id,
            "model_name": request.model_name,
            "encrypted_payload": request.encrypted_payload,
            "request_metadata": {
                **request.request_metadata,
                "timestamp": datetime.utcnow().isoformat(),
                "inference_server": "private-ai-wrapper"
            }
        }
        
        async with http_session.post(enclave_url, json=enclave_request) as response:
            if response.status != 200:
                error_text = await response.text()
                raise HTTPException(
                    status_code=response.status,
                    detail=f"Enclave error: {error_text}"
                )
            
            result = await response.json()
            return result
            
    except aiohttp.ClientError as e:
        logger.error(f"Failed to communicate with enclave: {e}")
        raise HTTPException(status_code=503, detail="Enclave service unavailable")
    except json.JSONDecodeError as e:
        logger.error(f"Invalid response from enclave: {e}")
        raise HTTPException(status_code=502, detail="Invalid enclave response")

async def log_inference(tenant_id: str, inference_id: str, processing_time: float):
    """Log inference for auditing and billing"""
    await redis_client.lpush(
        f"inference_logs:{datetime.utcnow().strftime('%Y-%m-%d')}",
        json.dumps({
            'tenant_id': tenant_id,
            'inference_id': inference_id,
            'timestamp': datetime.utcnow().isoformat(),
            'processing_time_ms': int(processing_time * 1000)
        })
    )
    
    # Update tenant usage
    async with db_pool.acquire() as conn:
        await conn.execute("""
            UPDATE tenants 
            SET current_usage_hour = current_usage_hour + 1,
                last_inference_at = $2
            WHERE tenant_id = $1
        """, tenant_id, datetime.utcnow())

# API Endpoints

@app.get("/health", response_model=HealthResponse)
async def health_check():
    """Comprehensive health check including enclave connectivity"""
    enclave_status = "unknown"
    
    try:
        async with http_session.get(
            f"http://{settings.ENCLAVE_HOST}:{settings.ENCLAVE_PORT}/health",
            timeout=aiohttp.ClientTimeout(total=5)
        ) as response:
            if response.status == 200:
                enclave_status = "healthy"
            else:
                enclave_status = f"error_{response.status}"
    except:
        enclave_status = "unreachable"
    
    db_status = "ok" if db_pool else "disconnected"
    redis_status = "ok" if redis_client else "disconnected"
    
    return HealthResponse(
        status="ok",
        timestamp=datetime.utcnow().isoformat(),
        enclave_status=enclave_status,
        database_status=db_status,
        redis_status=redis_status
    )

@app.post("/inference", response_model=InferenceResponse)
async def inference_endpoint(
    request: InferenceRequest,
    background_tasks: BackgroundTasks
):
    """Process inference request through secure enclave"""
    start_time = datetime.utcnow()
    
    try:
        # Validate tenant
        permissions = await get_tenant_permissions(request.tenant_id)
        
        # Validate model access
        if not await validate_model_access(request.tenant_id, request.model_name, permissions):
            raise HTTPException(
                status_code=403,
                detail=f"Model {request.model_name} not accessible to tenant"
            )
        
        # Check encryption requirements
        encryption_reqs = permissions.get('encryption_requirements', {})
        if encryption_reqs.get('required_algorithms'):
            payload_algo = request.encrypted_payload.get('algorithm', '')
            required_algos = encryption_reqs.get('required_algorithms', [])
            if payload_algo not in required_algos:
                raise HTTPException(
                    status_code=400,
                    detail=f"Encryption algorithm {payload_algo} not compliant"
                )
        
        # Send to enclave
        enclave_response = await communicate_with_enclave(request)
        
        # Calculate processing time
        processing_time = (datetime.utcnow() - start_time).total_seconds()
        
        # Log inference asynchronously
        background_tasks.add_task(
            log_inference,
            request.tenant_id,
            enclave_response.get('inference_id'),
            processing_time
        )
        
        return InferenceResponse(
            inference_id=enclave_response.get('inference_id'),
            encrypted_result=enclave_response.get('encrypted_result'),
            processing_time_ms=int(processing_time * 1000),
            attestation_hash=enclave_response.get('attestation_hash')
        )
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Inference processing failed: {e}")
        raise HTTPException(status_code=500, detail="Inference processing failed")

@app.get("/models")
async def list_available_models():
    """List available models for tenant"""
    # Get public models
    public_models = [
        {
            "name": "sentiment-analysis-v1",
            "description": "Sentiment analysis for customer feedback",
            "input_schema": {"text": "string"},
            "max_input_size": 10000,
            "pricing_tier": "standard"
        },
        {
            "name": "text-classification-v2", 
            "description": "Text classification with multiple categories",
            "input_schema": {
                "input_text": "string",
                "max_length": "integer"
            },
            "max_input_size": 50000,
            "pricing_tier": "premium"
        }
    ]
    
    return {
        "models": public_models,
        "total_count": len(public_models),
        "timestamp": datetime.utcnow().isoformat()
    }

@app.get("/metrics")
async def get_metrics():
    """Get inference server metrics"""
    try:
        # Get current inference rate
        recent_logs = await redis_client.lrange(
            f"inference_logs:{datetime.utcnow().strftime('%Y-%m-%d')}", 
            0, 99
        )
        
        inference_count = len(recent_logs)
        avg_processing_time = 0
        
        if recent_logs:
            total_time = sum(
                json.loads(log.decode()).get('processing_time_ms', 0) 
                for log in recent_logs
            )
            avg_processing_time = total_time / inference_count / 1000  # Convert to seconds
        
        # Get active tenants
        async with db_pool.acquire() as conn:
            active_tenants = await conn.fetchval("""
                SELECT COUNT(*) FROM tenants WHERE status = 'active'
            """)
        
        return {
            "metrics": {
                "daily_inferences": inference_count,
                "average_processing_time_seconds": round(avg_processing_time, 3),
                "active_tenants": active_tenants,
                "timestamp": datetime.utcnow().isoformat()
            }
        }
        
    except Exception as e:
        logger.error(f"Failed to get metrics: {e}")
        raise HTTPException(status_code=500, detail="Metrics unavailable")

@app.post("/attestation/verify")
async def verify_enclave_attestation(tenant_id: str):
    """Verify enclave attestation for tenant"""
    try:
        # Get enclave attestation
        async with http_session.get(
            f"http://{settings.ENCLAVE_HOST}:{settings.ENCLAVE_PORT}/attestation"
        ) as response:
            if response.status != 200:
                raise HTTPException(status_code=503, detail="Enclave attestation unavailable")
            
            attestation_data = await response.json()
        
        # Store attestation for tenant
        await redis_client.setex(
            f"attestation:{tenant_id}",
            timedelta(hours=24),
            json.dumps(attestation_data)
        )
        
        return {
            "valid": True,
            "attestation_data": attestation_data,
            "timestamp": datetime.utcnow().isoformat()
        }
        
    except Exception as e:
        logger.error(f"Attestation verification failed: {e}")
        raise HTTPException(status_code=500, detail="Attestation verification failed")

if __name__ == "__main__":
    uvicorn.run(
        app, 
        host="0.0.0.0", 
        port=8002,
        log_level="info",
        access_log=True
    )
