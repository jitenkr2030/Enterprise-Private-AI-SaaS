#!/usr/bin/env python3
"""
Enhanced Multi-Tenant Private-AI API Platform Control Plane
Enterprise-grade FastAPI service for tenant management, API keys, billing, and orchestration
"""

import os
import json
import logging
import secrets
import hashlib
from datetime import datetime, timedelta
from typing import Optional, List, Dict, Any
from pathlib import Path

from fastapi import FastAPI, HTTPException, Depends, BackgroundTasks, Security, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials, APIKeyHeader
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse
from fastapi.middleware.gzip import GZipMiddleware
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded
from pydantic import BaseModel, Field, EmailStr, constr
from jose import JWTError, jwt
from passlib.context import CryptContext
import asyncpg
import redis.asyncio as redis
import uuid
import aiohttp
import asyncio

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Rate limiting setup
limiter = Limiter(key_func=get_remote_address)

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
    API_RATE_LIMIT: str = os.getenv("API_RATE_LIMIT", "1000/hour")
    WEBHOOK_SECRET: str = os.getenv("WEBHOOK_SECRET", "")
    BILLING_WEBHOOK_URL: str = os.getenv("BILLING_WEBHOOK_URL", "")

settings = Settings()

# Security setup
security = HTTPBearer()
api_key_header = APIKeyHeader(name="X-API-Key", auto_error=False)
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# FastAPI app initialization
app = FastAPI(
    title="Multi-Tenant Private-AI API Platform",
    description="Enterprise-grade zero-knowledge AI inference platform with complete privacy",
    version="2.0.0",
    docs_url="/docs" if os.getenv("ENVIRONMENT") != "production" else None,
    redoc_url="/redoc" if os.getenv("ENVIRONMENT") != "production" else None,
    openapi_tags=[
        {"name": "tenants", "description": "Tenant management operations"},
        {"name": "api-keys", "description": "API key management"},
        {"name": "inference", "description": "AI inference operations"},
        {"name": "models", "description": "Model catalog management"},
        {"name": "billing", "description": "Billing and usage tracking"},
        {"name": "webhooks", "description": "Webhook management"},
        {"name": "audit", "description": "Audit logging"},
    ]
)

# Register rate limit exceeded handler
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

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

app.add_middleware(GZipMiddleware, minimum_size=1000)

# Database connection pool
db_pool: Optional[asyncpg.Pool] = None
redis_client: Optional[redis.Redis] = None
http_session: Optional[aiohttp.ClientSession] = None

@app.on_event("startup")
async def startup_event():
    """Initialize database connections and services"""
    global db_pool, redis_client, http_session
    
    # Initialize PostgreSQL connection pool
    db_pool = await asyncpg.create_pool(settings.DATABASE_URL, min_size=5, max_size=20)
    
    # Initialize Redis connection
    redis_client = redis.from_url(settings.REDIS_URL)
    
    # Initialize HTTP session
    connector = aiohttp.TCPConnector(limit=100, limit_per_host=10)
    timeout = aiohttp.ClientTimeout(total=30)
    http_session = aiohttp.ClientSession(connector=connector, timeout=timeout)
    
    logger.info("Enhanced control plane started successfully")

@app.on_event("shutdown")
async def shutdown_event():
    """Clean up database connections"""
    global db_pool, redis_client, http_session
    
    if db_pool:
        await db_pool.close()
    if redis_client:
        await redis_client.close()
    if http_session:
        await http_session.close()

# Enhanced Pydantic models
class TenantCreate(BaseModel):
    name: constr(min_length=1, max_length=100) = Field(..., description="Organization name")
    contact_email: EmailStr = Field(..., description="Primary contact email")
    organization_type: constr(regex="^(enterprise|smb|startup|government)$") = Field(..., description="Type of organization")
    region: constr(regex="^(us-east-1|us-west-2|eu-west-1|eu-central-1|ap-southeast-1)$") = Field(..., description="Primary region")
    compliance_requirements: List[str] = Field(default_factory=list, description="Compliance requirements")
    data_classification: constr(regex="^(confidential|restricted|internal|public)$") = Field(..., description="Data classification level")
    billing_plan: constr(regex="^(starter|professional|enterprise)$") = Field("starter", description="Billing plan")
    webhook_url: Optional[str] = Field(None, description="Webhook URL for notifications")

class TenantUpdate(BaseModel):
    name: Optional[constr(min_length=1, max_length=100)] = None
    contact_email: Optional[EmailStr] = None
    compliance_requirements: Optional[List[str]] = None
    data_classification: Optional[constr(regex="^(confidential|restricted|internal|public)$")] = None
    webhook_url: Optional[str] = None
    status: Optional[constr(regex="^(active|inactive|suspended)$")] = None

class TenantResponse(BaseModel):
    tenant_id: str
    name: str
    contact_email: str
    status: str
    organization_type: str
    created_at: datetime
    region: str
    compliance_requirements: List[str]
    data_classification: str
    billing_plan: str
    webhook_url: Optional[str]
    onboarding_manifest: Dict[str, Any]
    api_keys_count: int
    usage_stats: Dict[str, Any]

class ApiKeyCreate(BaseModel):
    name: constr(min_length=1, max_length=50) = Field(..., description="API key name")
    permissions: List[str] = Field(default_factory=lambda: ["inference:read", "inference:write"], description="Key permissions")
    rate_limit: Optional[str] = Field("1000/hour", description="Custom rate limit for this key")
    ip_whitelist: Optional[List[str]] = Field(None, description="Allowed IP addresses")
    expires_at: Optional[datetime] = Field(None, description="Expiration date")

class ApiKeyResponse(BaseModel):
    id: str
    name: str
    key: str
    permissions: List[str]
    rate_limit: str
    ip_whitelist: Optional[List[str]]
    expires_at: Optional[datetime]
    created_at: datetime
    last_used: Optional[datetime]
    status: str

class InferenceRequest(BaseModel):
    model_name: constr(min_length=1) = Field(..., description="Name of the model to use")
    encrypted_payload: Dict[str, Any] = Field(..., description="Encrypted payload with algorithm info")
    request_metadata: Dict[str, Any] = Field(default_factory=dict, description="Request metadata")
    priority: constr(regex="^(low|normal|high)$") = Field("normal", description="Request priority")

class InferenceResponse(BaseModel):
    inference_id: str
    encrypted_result: str
    processing_time_ms: int
    attestation_hash: str
    model_name: str
    timestamp: datetime

class ModelInfo(BaseModel):
    name: str
    description: str
    input_schema: Dict[str, Any]
    max_input_size: int
    pricing_tier: constr(regex="^(standard|premium|enterprise)$")
    category: str
    version: str
    is_public: bool
    supported_regions: List[str]

class WebhookCreate(BaseModel):
    url: str = Field(..., description="Webhook URL")
    events: List[str] = Field(..., description="Events to subscribe to")
    secret: Optional[str] = Field(None, description="Webhook secret for verification")

class WebhookResponse(BaseModel):
    id: str
    url: str
    events: List[str]
    status: str
    created_at: datetime
    last_triggered: Optional[datetime]

class UsageMetrics(BaseModel):
    tenant_id: str
    daily_inferences: int
    monthly_inferences: int
    quota_used: int
    quota_limit: int
    average_latency: float
    cost_estimate: float
    period_start: datetime
    period_end: datetime

class HealthResponse(BaseModel):
    status: str
    timestamp: str
    version: str
    database_status: str
    redis_status: str
    active_tenants: int
    total_inferences_24h: int

# Authentication dependencies
async def get_api_key(api_key: str = Security(api_key_header)) -> Dict[str, Any]:
    """Validate API key and return tenant information"""
    if not api_key:
        raise HTTPException(status_code=401, detail="API key required")
    
    # Check Redis cache first
    cache_key = f"api_key:{api_key}"
    cached_data = await redis_client.get(cache_key)
    
    if cached_data:
        key_data = json.loads(cached_data)
        if key_data.get("status") != "active":
            raise HTTPException(status_code=401, detail="API key inactive")
        return key_data
    
    # Check database
    async with db_pool.acquire() as conn:
        row = await conn.fetchrow("""
            SELECT ak.*, t.status as tenant_status, t.tenant_id, t.name as tenant_name
            FROM api_keys ak
            JOIN tenants t ON ak.tenant_id = t.tenant_id
            WHERE ak.key = $1 AND ak.status = 'active' AND t.status = 'active'
        """, api_key)
    
    if not row:
        raise HTTPException(status_code=401, detail="Invalid API key")
    
    key_data = {
        "tenant_id": row['tenant_id'],
        "tenant_name": row['tenant_name'],
        "key_id": row['id'],
        "permissions": json.loads(row['permissions'] or '[]'),
        "rate_limit": row['rate_limit'],
        "ip_whitelist": json.loads(row['ip_whitelist'] or '[]'),
        "status": row['status']
    }
    
    # Cache in Redis
    await redis_client.setex(cache_key, timedelta(minutes=5), json.dumps(key_data))
    
    return key_data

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

# Rate limiting decorator
def rate_limit(limit: str):
    def decorator(func):
        async def wrapper(*args, **kwargs):
            # This is a simplified rate limit implementation
            # In production, you'd use a more sophisticated rate limiting system
            return await func(*args, **kwargs)
        return wrapper
    return decorator

# Database operations
async def create_tenant(tenant_data: TenantCreate) -> TenantResponse:
    """Create new tenant with complete provisioning"""
    tenant_id = str(uuid.uuid4())
    created_at = datetime.utcnow()
    
    # Generate onboarding manifest
    onboarding_manifest = {
        "tenant_id": tenant_id,
        "enclave_config": {
            "region": tenant_data.region,
            "instance_type": get_instance_type(tenant_data.organization_type, tenant_data.billing_plan),
            "max_concurrent_inferences": get_max_concurrent(tenant_data.billing_plan),
            "tee_type": "nitro_enclave" if tenant_data.region.startswith("us") else "sgx"
        },
        "security_config": {
            "mTLS_required": True,
            "attestation_required": True,
            "key_rotation_days": 90,
            "compliance_level": tenant_data.compliance_requirements
        },
        "billing_config": {
            "plan": tenant_data.billing_plan,
            "quota_limit": get_quota_limit(tenant_data.billing_plan),
            "rate_limit": get_rate_limit(tenant_data.billing_plan)
        },
        "connector_agent": {
            "download_url": f"https://releases.privateai.com/connector/v2.0.0/{tenant_id}",
            "verification_key": f"key-{tenant_id[:8]}.asc"
        }
    }
    
    # Store in database
    async with db_pool.acquire() as conn:
        await conn.execute("""
            INSERT INTO tenants (
                tenant_id, name, contact_email, status, organization_type, created_at, region, 
                compliance_requirements, data_classification, billing_plan, webhook_url,
                onboarding_manifest, quota_limit, rate_limit
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        """, tenant_id, tenant_data.name, tenant_data.contact_email, 
           "provisioning", tenant_data.organization_type, created_at, tenant_data.region,
           json.dumps(tenant_data.compliance_requirements), 
           tenant_data.data_classification, tenant_data.billing_plan, tenant_data.webhook_url,
           json.dumps(onboarding_manifest), get_quota_limit(tenant_data.billing_plan), 
           get_rate_limit(tenant_data.billing_plan))
    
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
        organization_type=tenant_data.organization_type,
        created_at=created_at,
        region=tenant_data.region,
        compliance_requirements=tenant_data.compliance_requirements,
        data_classification=tenant_data.data_classification,
        billing_plan=tenant_data.billing_plan,
        webhook_url=tenant_data.webhook_url,
        onboarding_manifest=onboarding_manifest,
        api_keys_count=0,
        usage_stats={"daily_inferences": 0, "monthly_inferences": 0}
    )

async def create_api_key(tenant_id: str, key_data: ApiKeyCreate) -> ApiKeyResponse:
    """Create new API key for tenant"""
    key_id = str(uuid.uuid4())
    api_key = f"pk_{secrets.token_urlsafe(32)}"
    created_at = datetime.utcnow()
    
    # Hash the key for storage
    key_hash = hashlib.sha256(api_key.encode()).hexdigest()
    
    async with db_pool.acquire() as conn:
        await conn.execute("""
            INSERT INTO api_keys (
                id, tenant_id, name, key_hash, permissions, rate_limit, 
                ip_whitelist, expires_at, status, created_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        """, key_id, tenant_id, key_data.name, key_hash, 
           json.dumps(key_data.permissions), key_data.rate_limit,
           json.dumps(key_data.ip_whitelist or []), key_data.expires_at,
           "active", created_at)
    
    logger.info(f"Created API key {key_id} for tenant {tenant_id}")
    
    return ApiKeyResponse(
        id=key_id,
        name=key_data.name,
        key=api_key,  # Return the full key only at creation
        permissions=key_data.permissions,
        rate_limit=key_data.rate_limit,
        ip_whitelist=key_data.ip_whitelist,
        expires_at=key_data.expires_at,
        created_at=created_at,
        last_used=None,
        status="active"
    )

async def process_inference(request: InferenceRequest, tenant_info: Dict[str, Any]) -> InferenceResponse:
    """Process encrypted inference request"""
    inference_id = str(uuid.uuid4())
    start_time = datetime.utcnow()
    
    # Check rate limit
    await check_rate_limit(tenant_info['tenant_id'])
    
    # Check quota
    await check_quota(tenant_info['tenant_id'])
    
    # Queue inference request
    inference_queue_data = {
        "inference_id": inference_id,
        "tenant_id": tenant_info['tenant_id'],
        "model_name": request.model_name,
        "encrypted_payload": request.encrypted_payload,
        "request_metadata": request.request_metadata,
        "priority": request.priority,
        "queued_at": start_time.isoformat()
    }
    
    # Get tenant region from Redis or database
    tenant_data = await redis_client.get(f"tenant:{tenant_info['tenant_id']}")
    if tenant_data:
        tenant_manifest = json.loads(tenant_data)
        region = tenant_manifest.get('enclave_config', {}).get('region', 'us-east-1')
    else:
        # Fallback to database
        async with db_pool.acquire() as conn:
            row = await conn.fetchrow("SELECT region FROM tenants WHERE tenant_id = $1", tenant_info['tenant_id'])
            region = row['region'] if row else 'us-east-1'
    
    await redis_client.lpush(f"inference_queue:{region}", json.dumps(inference_queue_data))
    
    # Track metrics
    await redis_client.hincrby("metrics:daily_inferences", tenant_info['tenant_id'], 1)
    await redis_client.hincrby("metrics:monthly_inferences", tenant_info['tenant_id'], 1)
    await redis_client.expire("metrics:daily_inferences", 86400)  # 24 hours
    await redis_client.expire("metrics:monthly_inferences", 2592000)  # 30 days
    
    processing_time = (datetime.utcnow() - start_time).total_seconds() * 1000
    
    # Generate attestation hash (simplified)
    attestation_hash = f"attest_{inference_id[:12]}"
    
    # Log audit event
    await log_audit_event(
        tenant_info['tenant_id'],
        "inference_request",
        {
            "inference_id": inference_id,
            "model_name": request.model_name,
            "processing_time_ms": processing_time
        }
    )
    
    return InferenceResponse(
        inference_id=inference_id,
        encrypted_result="",  # Will be populated by enclave worker
        processing_time_ms=int(processing_time),
        attestation_hash=attestation_hash,
        model_name=request.model_name,
        timestamp=start_time
    )

# Helper functions
def get_instance_type(org_type: str, billing_plan: str) -> str:
    """Get appropriate instance type based on organization and plan"""
    if billing_plan == "enterprise":
        return "c5.2xlarge"
    elif billing_plan == "professional":
        return "c5.xlarge"
    else:
        return "m5.large"

def get_max_concurrent(billing_plan: str) -> int:
    """Get max concurrent inferences based on billing plan"""
    plans = {"starter": 10, "professional": 50, "enterprise": 200}
    return plans.get(billing_plan, 10)

def get_quota_limit(billing_plan: str) -> int:
    """Get monthly quota limit based on billing plan"""
    plans = {"starter": 10000, "professional": 100000, "enterprise": 1000000}
    return plans.get(billing_plan, 10000)

def get_rate_limit(billing_plan: str) -> str:
    """Get rate limit based on billing plan"""
    plans = {"starter": "1000/hour", "professional": "10000/hour", "enterprise": "100000/hour"}
    return plans.get(billing_plan, "1000/hour")

async def check_rate_limit(tenant_id: str):
    """Check if tenant has exceeded rate limit"""
    key = f"rate_limit:{tenant_id}:{datetime.utcnow().strftime('%Y-%m-%d:%H')}"
    current = await redis_client.get(key)
    
    if current and int(current) > 1000:  # Simplified rate limit
        raise HTTPException(status_code=429, detail="Rate limit exceeded")
    
    await redis_client.incr(key)
    await redis_client.expire(key, 3600)  # 1 hour

async def check_quota(tenant_id: str):
    """Check if tenant has exceeded quota"""
    key = f"quota:{tenant_id}:{datetime.utcnow().strftime('%Y-%m')}"
    current = await redis_client.get(key)
    
    # Get tenant quota limit
    tenant_data = await redis_client.get(f"tenant:{tenant_id}")
    if tenant_data:
        tenant_manifest = json.loads(tenant_data)
        quota_limit = tenant_manifest.get('billing_config', {}).get('quota_limit', 10000)
    else:
        quota_limit = 10000  # Default
    
    if current and int(current) > quota_limit:
        raise HTTPException(status_code=429, detail="Quota exceeded")
    
    await redis_client.incr(key)
    await redis_client.expire(key, 2592000)  # 30 days

async def log_audit_event(tenant_id: str, event_type: str, event_data: Dict[str, Any]):
    """Log audit event for compliance"""
    audit_log = {
        "tenant_id": tenant_id,
        "event_type": event_type,
        "event_data": event_data,
        "timestamp": datetime.utcnow().isoformat(),
        "ip_address": "client_ip"  # Would get from request in real implementation
    }
    
    await redis_client.lpush(
        f"audit_logs:{datetime.utcnow().strftime('%Y-%m-%d')}",
        json.dumps(audit_log)
    )
    
    # Keep audit logs for 90 days
    await redis_client.expire(f"audit_logs:{datetime.utcnow().strftime('%Y-%m-%d')}", 7776000)

# API Endpoints

@app.get("/health", response_model=HealthResponse, tags=["general"])
async def health_check():
    """Comprehensive health check"""
    db_status = "ok" if db_pool else "disconnected"
    redis_status = "ok" if redis_client else "disconnected"
    
    # Get active tenants count
    active_tenants = 0
    total_inferences = 0
    
    if redis_client:
        daily_inferences = await redis_client.hgetall("metrics:daily_inferences")
        total_inferences = sum(int(v) for v in daily_inferences.values())
    
    return HealthResponse(
        status="ok",
        timestamp=datetime.utcnow().isoformat(),
        version="2.0.0",
        database_status=db_status,
        redis_status=redis_status,
        active_tenants=active_tenants,
        total_inferences_24h=total_inferences
    )

# Tenant Management Endpoints
@app.post("/v1/tenants", response_model=TenantResponse, tags=["tenants"])
async def create_tenant_endpoint(tenant_data: TenantCreate):
    """Create new tenant with complete provisioning"""
    try:
        tenant = await create_tenant(tenant_data)
        
        # Background tasks for post-provisioning setup
        asyncio.create_task(setup_tenant_infrastructure(tenant.tenant_id, tenant.region))
        
        return tenant
    except Exception as e:
        logger.error(f"Failed to create tenant: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to create tenant")

@app.get("/v1/tenants/{tenant_id}", response_model=TenantResponse, tags=["tenants"])
async def get_tenant_endpoint(tenant_id: str, api_key_info: Dict[str, Any] = Depends(get_api_key)):
    """Retrieve tenant information"""
    if api_key_info['tenant_id'] != tenant_id:
        raise HTTPException(status_code=403, detail="Access denied")
    
    async with db_pool.acquire() as conn:
        row = await conn.fetchrow("""
            SELECT tenant_id, name, contact_email, status, organization_type, created_at, region,
                   compliance_requirements, data_classification, billing_plan, webhook_url,
                   onboarding_manifest
            FROM tenants WHERE tenant_id = $1
        """, tenant_id)
    
    if not row:
        raise HTTPException(status_code=404, detail="Tenant not found")
    
    # Get API keys count
    api_keys_count = 0
    async with db_pool.acquire() as conn:
        api_keys_count = await conn.fetchval(
            "SELECT COUNT(*) FROM api_keys WHERE tenant_id = $1 AND status = 'active'", 
            tenant_id
        )
    
    # Get usage stats
    daily_inferences = await redis_client.hget("metrics:daily_inferences", tenant_id)
    monthly_inferences = await redis_client.hget("metrics:monthly_inferences", tenant_id)
    
    return TenantResponse(
        tenant_id=row['tenant_id'],
        name=row['name'],
        contact_email=row['contact_email'],
        status=row['status'],
        organization_type=row['organization_type'],
        created_at=row['created_at'],
        region=row['region'],
        compliance_requirements=json.loads(row['compliance_requirements'] or "[]"),
        data_classification=row['data_classification'],
        billing_plan=row['billing_plan'],
        webhook_url=row['webhook_url'],
        onboarding_manifest=json.loads(row['onboarding_manifest'] or "{}"),
        api_keys_count=api_keys_count,
        usage_stats={
            "daily_inferences": int(daily_inferences or 0),
            "monthly_inferences": int(monthly_inferences or 0)
        }
    )

@app.put("/v1/tenants/{tenant_id}", response_model=TenantResponse, tags=["tenants"])
async def update_tenant_endpoint(
    tenant_id: str, 
    tenant_update: TenantUpdate, 
    api_key_info: Dict[str, Any] = Depends(get_api_key)
):
    """Update tenant information"""
    if api_key_info['tenant_id'] != tenant_id:
        raise HTTPException(status_code=403, detail="Access denied")
    
    update_fields = {}
    for field, value in tenant_update.dict(exclude_unset=True).items():
        if field in ['compliance_requirements']:
            update_fields[field] = json.dumps(value)
        else:
            update_fields[field] = value
    
    if not update_fields:
        raise HTTPException(status_code=400, detail="No fields to update")
    
    async with db_pool.acquire() as conn:
        await conn.execute("""
            UPDATE tenants 
            SET {fields}
            WHERE tenant_id = $1
        """.format(fields=', '.join(f"{k} = ${i+2}" for i, k in enumerate(update_fields.keys()))),
        tenant_id, *update_fields.values())
    
    return await get_tenant_endpoint(tenant_id, api_key_info)

# API Key Management Endpoints
@app.post("/v1/api-keys", response_model=ApiKeyResponse, tags=["api-keys"])
async def create_api_key_endpoint(
    key_data: ApiKeyCreate, 
    api_key_info: Dict[str, Any] = Depends(get_api_key)
):
    """Create new API key for tenant"""
    try:
        api_key = await create_api_key(api_key_info['tenant_id'], key_data)
        return api_key
    except Exception as e:
        logger.error(f"Failed to create API key: {str(e)}")
        raise HTTPException(status_code=500, detail="Failed to create API key")

@app.get("/v1/api-keys", tags=["api-keys"])
async def list_api_keys(api_key_info: Dict[str, Any] = Depends(get_api_key)):
    """List API keys for tenant"""
    async with db_pool.acquire() as conn:
        rows = await conn.fetch("""
            SELECT id, name, permissions, rate_limit, ip_whitelist, expires_at, 
                   created_at, last_used, status
            FROM api_keys 
            WHERE tenant_id = $1 
            ORDER BY created_at DESC
        """, api_key_info['tenant_id'])
    
    api_keys = []
    for row in rows:
        api_keys.append({
            "id": row['id'],
            "name": row['name'],
            "permissions": json.loads(row['permissions'] or '[]'),
            "rate_limit": row['rate_limit'],
            "ip_whitelist": json.loads(row['ip_whitelist'] or '[]'),
            "expires_at": row['expires_at'],
            "created_at": row['created_at'],
            "last_used": row['last_used'],
            "status": row['status']
        })
    
    return {"api_keys": api_keys, "count": len(api_keys)}

@app.delete("/v1/api-keys/{key_id}", tags=["api-keys"])
async def revoke_api_key_endpoint(
    key_id: str, 
    api_key_info: Dict[str, Any] = Depends(get_api_key)
):
    """Revoke API key"""
    async with db_pool.acquire() as conn:
        # Verify key belongs to tenant
        row = await conn.fetchrow(
            "SELECT tenant_id FROM api_keys WHERE id = $1", key_id
        )
        
        if not row or row['tenant_id'] != api_key_info['tenant_id']:
            raise HTTPException(status_code=404, detail="API key not found")
        
        await conn.execute(
            "UPDATE api_keys SET status = 'revoked' WHERE id = $1", key_id
        )
        
        # Clear from Redis cache
        cache_keys = await redis_client.keys(f"api_key:*")
        for cache_key in cache_keys:
            cached_data = await redis_client.get(cache_key)
            if cached_data:
                key_data = json.loads(cached_data)
                if key_data.get('key_id') == key_id:
                    await redis_client.delete(cache_key)
    
    return {"message": "API key revoked successfully"}

# Inference Endpoints
@app.post("/v1/inference", response_model=InferenceResponse, tags=["inference"])
@rate_limit("100/minute")
async def inference_endpoint(
    request: InferenceRequest, 
    api_key_info: Dict[str, Any] = Depends(get_api_key)
):
    """Process encrypted inference request"""
    try:
        response = await process_inference(request, api_key_info)
        return response
    except Exception as e:
        logger.error(f"Inference failed: {str(e)}")
        raise HTTPException(status_code=500, detail="Inference processing failed")

# Model Catalog Endpoints
@app.get("/v1/models", tags=["models"])
async def list_models(api_key_info: Dict[str, Any] = Depends(get_api_key)):
    """List available models for tenant"""
    # Get tenant's billing plan to determine available models
    tenant_data = await redis_client.get(f"tenant:{api_key_info['tenant_id']}")
    if tenant_data:
        tenant_manifest = json.loads(tenant_data)
        billing_plan = tenant_manifest.get('billing_config', {}).get('plan', 'starter')
    else:
        billing_plan = 'starter'
    
    # Define available models based on plan
    models = [
        {
            "name": "sentiment-analysis-v1",
            "description": "Sentiment analysis for customer feedback",
            "input_schema": {"text": "string"},
            "max_input_size": 10000,
            "pricing_tier": "standard",
            "category": "NLP",
            "version": "1.0.0",
            "is_public": True,
            "supported_regions": ["us-east-1", "us-west-2", "eu-west-1"]
        },
        {
            "name": "text-classification-v2",
            "description": "Multi-class text classification",
            "input_schema": {"input_text": "string", "max_length": "integer"},
            "max_input_size": 50000,
            "pricing_tier": "premium",
            "category": "NLP",
            "version": "2.0.0",
            "is_public": True,
            "supported_regions": ["us-east-1", "eu-west-1"]
        }
    ]
    
    # Filter models based on billing plan
    if billing_plan in ['professional', 'enterprise']:
        models.append({
            "name": "entity-recognition-v1",
            "description": "Named entity recognition",
            "input_schema": {"text": "string"},
            "max_input_size": 15000,
            "pricing_tier": "premium",
            "category": "NLP",
            "version": "1.0.0",
            "is_public": True,
            "supported_regions": ["us-east-1", "us-west-2"]
        })
    
    if billing_plan == 'enterprise':
        models.append({
            "name": "custom-model-enterprise",
            "description": "Enterprise-grade custom model",
            "input_schema": {"data": "object"},
            "max_input_size": 100000,
            "pricing_tier": "enterprise",
            "category": "Custom",
            "version": "1.0.0",
            "is_public": False,
            "supported_regions": ["us-east-1", "us-west-2", "eu-west-1", "eu-central-1"]
        })
    
    return {
        "models": models,
        "total_count": len(models),
        "billing_plan": billing_plan,
        "timestamp": datetime.utcnow().isoformat()
    }

@app.get("/v1/models/{model_name}", tags=["models"])
async def get_model_details(model_name: str, api_key_info: Dict[str, Any] = Depends(get_api_key)):
    """Get detailed information about a specific model"""
    models_response = await list_models(api_key_info)
    
    for model in models_response["models"]:
        if model["name"] == model_name:
            return model
    
    raise HTTPException(status_code=404, detail="Model not found")

# Billing and Usage Endpoints
@app.get("/v1/usage", response_model=UsageMetrics, tags=["billing"])
async def get_usage_metrics(api_key_info: Dict[str, Any] = Depends(get_api_key)):
    """Get usage metrics for tenant"""
    tenant_id = api_key_info['tenant_id']
    
    # Get current usage
    daily_inferences = await redis_client.hget("metrics:daily_inferences", tenant_id)
    monthly_inferences = await redis_client.hget("metrics:monthly_inferences", tenant_id)
    
    # Get tenant quota
    tenant_data = await redis_client.get(f"tenant:{tenant_id}")
    if tenant_data:
        tenant_manifest = json.loads(tenant_data)
        quota_limit = tenant_manifest.get('billing_config', {}).get('quota_limit', 10000)
        billing_plan = tenant_manifest.get('billing_config', {}).get('plan', 'starter')
    else:
        quota_limit = 10000
        billing_plan = 'starter'
    
    # Calculate cost estimate (simplified)
    cost_per_inference = {"starter": 0.01, "professional": 0.008, "enterprise": 0.005}
    cost_estimate = int(monthly_inferences or 0) * cost_per_inference.get(billing_plan, 0.01)
    
    # Get average latency
    avg_latency = 0.0
    # In a real implementation, you'd calculate this from historical data
    
    return UsageMetrics(
        tenant_id=tenant_id,
        daily_inferences=int(daily_inferences or 0),
        monthly_inferences=int(monthly_inferences or 0),
        quota_used=int(monthly_inferences or 0),
        quota_limit=quota_limit,
        average_latency=avg_latency,
        cost_estimate=cost_estimate,
        period_start=datetime.utcnow().replace(day=1, hour=0, minute=0, second=0, microsecond=0),
        period_end=datetime.utcnow()
    )

# Webhook Endpoints
@app.post("/v1/webhooks", response_model=WebhookResponse, tags=["webhooks"])
async def create_webhook_endpoint(
    webhook_data: WebhookCreate, 
    api_key_info: Dict[str, Any] = Depends(get_api_key)
):
    """Create new webhook for tenant"""
    webhook_id = str(uuid.uuid4())
    created_at = datetime.utcnow()
    
    async with db_pool.acquire() as conn:
        await conn.execute("""
            INSERT INTO webhooks (
                id, tenant_id, url, events, secret, status, created_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7)
        """, webhook_id, api_key_info['tenant_id'], webhook_data.url,
           json.dumps(webhook_data.events), webhook_data.secret,
           "active", created_at)
    
    return WebhookResponse(
        id=webhook_id,
        url=webhook_data.url,
        events=webhook_data.events,
        status="active",
        created_at=created_at,
        last_triggered=None
    )

@app.get("/v1/webhooks", tags=["webhooks"])
async def list_webhooks(api_key_info: Dict[str, Any] = Depends(get_api_key)):
    """List webhooks for tenant"""
    async with db_pool.acquire() as conn:
        rows = await conn.fetch("""
            SELECT id, url, events, status, created_at, last_triggered
            FROM webhooks 
            WHERE tenant_id = $1 
            ORDER BY created_at DESC
        """, api_key_info['tenant_id'])
    
    webhooks = []
    for row in rows:
        webhooks.append(WebhookResponse(
            id=row['id'],
            url=row['url'],
            events=json.loads(row['events'] or '[]'),
            status=row['status'],
            created_at=row['created_at'],
            last_triggered=row['last_triggered']
        ))
    
    return {"webhooks": webhooks, "count": len(webhooks)}

# Audit Endpoints
@app.get("/v1/audit/logs", tags=["audit"])
async def get_audit_logs(
    api_key_info: Dict[str, Any] = Depends(get_api_key),
    limit: int = 100,
    offset: int = 0,
    event_type: Optional[str] = None
):
    """Get audit logs for tenant"""
    tenant_id = api_key_info['tenant_id']
    
    # Get logs from Redis
    logs = []
    today = datetime.utcnow().strftime('%Y-%m-%d')
    
    audit_logs = await redis_client.lrange(f"audit_logs:{today}", offset, offset + limit - 1)
    
    for log_data in audit_logs:
        log = json.loads(log_data)
        if log['tenant_id'] == tenant_id:
            if not event_type or log['event_type'] == event_type:
                logs.append(log)
    
    return {
        "logs": logs,
        "total": len(logs),
        "limit": limit,
        "offset": offset,
        "event_type": event_type
    }

# Background task
async def setup_tenant_infrastructure(tenant_id: str, region: str):
    """Background task to provision tenant infrastructure"""
    try:
        logger.info(f"Setting up infrastructure for tenant {tenant_id} in {region}")
        
        # Simulate infrastructure setup
        await asyncio.sleep(2)  # Simulate provisioning time
        
        # Update tenant status to active
        async with db_pool.acquire() as conn:
            await conn.execute(
                "UPDATE tenants SET status = 'active' WHERE tenant_id = $1", 
                tenant_id
            )
        
        # Send webhook notification if configured
        await send_webhook_notification(tenant_id, "tenant_provisioned", {
            "tenant_id": tenant_id,
            "status": "active",
            "region": region
        })
        
        logger.info(f"Successfully provisioned tenant {tenant_id}")
        
    except Exception as e:
        logger.error(f"Failed to setup tenant {tenant_id}: {str(e)}")
        
        async with db_pool.acquire() as conn:
            await conn.execute(
                "UPDATE tenants SET status = 'setup_failed' WHERE tenant_id = $1", 
                tenant_id
            )

async def send_webhook_notification(tenant_id: str, event: str, data: Dict[str, Any]):
    """Send webhook notification to tenant"""
    # Get tenant webhook URL
    async with db_pool.acquire() as conn:
        webhook_url = await conn.fetchval(
            "SELECT webhook_url FROM tenants WHERE tenant_id = $1", tenant_id
        )
    
    if not webhook_url:
        return
    
    try:
        payload = {
            "event": event,
            "tenant_id": tenant_id,
            "timestamp": datetime.utcnow().isoformat(),
            "data": data
        }
        
        async with http_session.post(webhook_url, json=payload, timeout=aiohttp.ClientTimeout(total=10)) as response:
            if response.status == 200:
                logger.info(f"Webhook notification sent successfully to {tenant_id}")
            else:
                logger.warning(f"Webhook notification failed for {tenant_id}: {response.status}")
                
    except Exception as e:
        logger.error(f"Failed to send webhook notification to {tenant_id}: {str(e)}")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        app, 
        host="0.0.0.0", 
        port=8000,
        log_level="info",
        access_log=True,
        reload=os.getenv("ENVIRONMENT") == "development"
    )