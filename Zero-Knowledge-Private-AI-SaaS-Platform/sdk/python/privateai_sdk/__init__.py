"""
Multi-Tenant Private-AI Python SDK
Easy integration with the Private-AI API Platform
"""

import os
import json
import base64
import hashlib
import secrets
import asyncio
import aiohttp
from typing import Dict, Any, Optional, List, Union
from datetime import datetime, timedelta
from dataclasses import dataclass, asdict
import logging

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


@dataclass
class PrivateAIConfig:
    """Configuration for the Private-AI SDK"""
    api_key: str
    tenant_id: str
    base_url: str = "https://api.privateai.cloud"
    timeout: int = 30
    max_retries: int = 3
    encryption_key: Optional[str] = None
    verify_ssl: bool = True


@dataclass
class InferenceRequest:
    """Request model for inference"""
    model_name: str
    data: Dict[str, Any]
    request_metadata: Optional[Dict[str, Any]] = None
    priority: str = "normal"


@dataclass
class InferenceResponse:
    """Response model for inference"""
    inference_id: str
    encrypted_result: str
    processing_time_ms: int
    attestation_hash: str
    model_name: str
    timestamp: datetime


@dataclass
class ApiKey:
    """API key information"""
    id: str
    name: str
    permissions: List[str]
    rate_limit: str
    ip_whitelist: Optional[List[str]]
    expires_at: Optional[datetime]
    created_at: datetime
    last_used: Optional[datetime]
    status: str


@dataclass
class ModelInfo:
    """Model information"""
    name: str
    description: str
    input_schema: Dict[str, Any]
    max_input_size: int
    pricing_tier: str
    category: str
    version: str
    is_public: bool
    supported_regions: List[str]


@dataclass
class UsageMetrics:
    """Usage metrics"""
    tenant_id: str
    daily_inferences: int
    monthly_inferences: int
    quota_used: int
    quota_limit: int
    average_latency: float
    cost_estimate: float
    period_start: datetime
    period_end: datetime


class EncryptionError(Exception):
    """Encryption related errors"""
    pass


class PrivateAIError(Exception):
    """Base SDK error"""
    pass


class AuthenticationError(PrivateAIError):
    """Authentication related errors"""
    pass


class RateLimitError(PrivateAIError):
    """Rate limit exceeded errors"""
    pass


class QuotaExceededError(PrivateAIError):
    """Quota exceeded errors"""
    pass


class PrivateAIClient:
    """Main client for the Private-AI API Platform"""
    
    def __init__(self, config: PrivateAIConfig):
        """Initialize the Private-AI client
        
        Args:
            config: Configuration object containing API key and settings
        """
        self.config = config
        self.session = None
        self._setup_session()
        
    def _setup_session(self):
        """Setup HTTP session with proper configuration"""
        timeout = aiohttp.ClientTimeout(total=self.config.timeout)
        connector = aiohttp.TCPConnector(
            limit=100,
            limit_per_host=10,
            ssl=self.config.verify_ssl
        )
        
        self.session = aiohttp.ClientSession(
            timeout=timeout,
            connector=connector,
            headers={
                "User-Agent": "Private-AI-Python-SDK/2.0.0",
                "X-API-Key": self.config.api_key,
                "X-Tenant-ID": self.config.tenant_id,
                "Content-Type": "application/json"
            }
        )
    
    async def __aenter__(self):
        """Async context manager entry"""
        return self
    
    async def __aexit__(self, exc_type, exc_val, exc_tb):
        """Async context manager exit"""
        await self.close()
    
    async def close(self):
        """Close the HTTP session"""
        if self.session:
            await self.session.close()
    
    def _encrypt_data(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """Encrypt data using AES-256-GCM with PBKDF2 key derivation
        
        Args:
            data: Data to encrypt
            
        Returns:
            Encrypted payload with algorithm information
            
        Raises:
            EncryptionError: If encryption fails
        """
        if not self.config.encryption_key:
            raise EncryptionError("Encryption key not configured")
        
        try:
            from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
            from cryptography.hazmat.primitives import hashes
            from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
            
            # Generate random salt and IV
            salt = secrets.token_bytes(16)
            iv = secrets.token_bytes(12)
            
            # Derive key using PBKDF2
            kdf = PBKDF2HMAC(
                algorithm=hashes.SHA256(),
                length=32,
                salt=salt,
                iterations=100000,
            )
            key = kdf.derive(self.config.encryption_key.encode())
            
            # Encrypt data
            cipher = Cipher(algorithms.AES(key), modes.GCM(iv))
            encryptor = cipher.encryptor()
            
            # Serialize and encrypt data
            data_bytes = json.dumps(data).encode('utf-8')
            ciphertext = encryptor.update(data_bytes) + encryptor.finalize()
            
            # Combine IV + ciphertext + tag
            encrypted_data = iv + ciphertext + encryptor.tag
            
            return {
                "payload": base64.b64encode(encrypted_data).decode('utf-8'),
                "algorithm": "AES-256-GCM",
                "key_derivation": "PBKDF2-SHA256",
                "salt": base64.b64encode(salt).decode('utf-8'),
                "iv": base64.b64encode(iv).decode('utf-8'),
                "metadata": {
                    "timestamp": datetime.utcnow().isoformat(),
                    "version": "2.0"
                }
            }
            
        except ImportError:
            raise EncryptionError("cryptography library not installed. Install with: pip install cryptography")
        except Exception as e:
            raise EncryptionError(f"Encryption failed: {str(e)}")
    
    def _decrypt_data(self, encrypted_payload: Dict[str, Any]) -> Dict[str, Any]:
        """Decrypt data using AES-256-GCM with PBKDF2 key derivation
        
        Args:
            encrypted_payload: Encrypted payload from API response
            
        Returns:
            Decrypted data
            
        Raises:
            EncryptionError: If decryption fails
        """
        if not self.config.encryption_key:
            raise EncryptionError("Encryption key not configured")
        
        try:
            from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
            from cryptography.hazmat.primitives import hashes
            from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
            
            # Extract components
            payload = base64.b64decode(encrypted_payload["payload"])
            salt = base64.b64decode(encrypted_payload["salt"])
            iv = base64.b64decode(encrypted_payload["iv"])
            
            # Derive key using PBKDF2
            kdf = PBKDF2HMAC(
                algorithm=hashes.SHA256(),
                length=32,
                salt=salt,
                iterations=100000,
            )
            key = kdf.derive(self.config.encryption_key.encode())
            
            # Extract IV, ciphertext, and tag
            iv = payload[:12]
            ciphertext = payload[12:-16]
            tag = payload[-16:]
            
            # Decrypt data
            cipher = Cipher(algorithms.AES(key), modes.GCM(iv, tag))
            decryptor = cipher.decryptor()
            
            data_bytes = decryptor.update(ciphertext) + decryptor.finalize()
            
            return json.loads(data_bytes.decode('utf-8'))
            
        except ImportError:
            raise EncryptionError("cryptography library not installed. Install with: pip install cryptography")
        except Exception as e:
            raise EncryptionError(f"Decryption failed: {str(e)}")
    
    async def _make_request(self, method: str, endpoint: str, data: Optional[Dict] = None) -> Dict[str, Any]:
        """Make HTTP request with retry logic
        
        Args:
            method: HTTP method
            endpoint: API endpoint
            data: Request data
            
        Returns:
            Response data
            
        Raises:
            PrivateAIError: For API errors
        """
        url = f"{self.config.base_url}/v1{endpoint}"
        
        for attempt in range(self.config.max_retries):
            try:
                async with self.session.request(method, url, json=data) as response:
                    response_data = await response.json()
                    
                    if response.status == 200:
                        return response_data
                    elif response.status == 401:
                        raise AuthenticationError("Invalid API key or tenant ID")
                    elif response.status == 429:
                        if attempt == self.config.max_retries - 1:
                            raise RateLimitError("Rate limit exceeded")
                        await asyncio.sleep(2 ** attempt)  # Exponential backoff
                        continue
                    elif response.status == 403:
                        if "quota" in response_data.get("detail", "").lower():
                            raise QuotaExceededError("Quota exceeded")
                        raise PrivateAIError(response_data.get("detail", "Access denied"))
                    else:
                        raise PrivateAIError(f"API request failed: {response.status} - {response_data.get('detail', 'Unknown error')}")
                        
            except aiohttp.ClientError as e:
                if attempt == self.config.max_retries - 1:
                    raise PrivateAIError(f"Network error: {str(e)}")
                await asyncio.sleep(2 ** attempt)
        
        raise PrivateAIError("Max retries exceeded")
    
    async def inference(self, request: InferenceRequest, encrypt: bool = True) -> InferenceResponse:
        """Make an inference request
        
        Args:
            request: Inference request data
            encrypt: Whether to encrypt the data (default: True)
            
        Returns:
            Inference response
            
        Raises:
            PrivateAIError: For API errors
            EncryptionError: If encryption fails
        """
        try:
            # Prepare request data
            request_data = {
                "model_name": request.model_name,
                "request_metadata": request.request_metadata or {},
                "priority": request.priority
            }
            
            if encrypt:
                request_data["encrypted_payload"] = self._encrypt_data(request.data)
            else:
                request_data["encrypted_payload"] = {
                    "payload": base64.b64encode(json.dumps(request.data).encode()).decode(),
                    "algorithm": "none",
                    "key_derivation": "none",
                    "salt": "",
                    "iv": "",
                    "metadata": {"unencrypted": True}
                }
            
            # Make API request
            response_data = await self._make_request("POST", "/inference", request_data)
            
            return InferenceResponse(
                inference_id=response_data["inference_id"],
                encrypted_result=response_data["encrypted_result"],
                processing_time_ms=response_data["processing_time_ms"],
                attestation_hash=response_data["attestation_hash"],
                model_name=response_data["model_name"],
                timestamp=datetime.fromisoformat(response_data["timestamp"])
            )
            
        except Exception as e:
            logger.error(f"Inference request failed: {str(e)}")
            raise
    
    async def list_models(self) -> List[ModelInfo]:
        """List available models
        
        Returns:
            List of available models
        """
        try:
            response_data = await self._make_request("GET", "/models")
            
            models = []
            for model_data in response_data["models"]:
                models.append(ModelInfo(
                    name=model_data["name"],
                    description=model_data["description"],
                    input_schema=model_data["input_schema"],
                    max_input_size=model_data["max_input_size"],
                    pricing_tier=model_data["pricing_tier"],
                    category=model_data["category"],
                    version=model_data["version"],
                    is_public=model_data["is_public"],
                    supported_regions=model_data["supported_regions"]
                ))
            
            return models
            
        except Exception as e:
            logger.error(f"Failed to list models: {str(e)}")
            raise
    
    async def get_model(self, model_name: str) -> ModelInfo:
        """Get model information
        
        Args:
            model_name: Name of the model
            
        Returns:
            Model information
        """
        try:
            response_data = await self._make_request("GET", f"/models/{model_name}")
            
            return ModelInfo(
                name=response_data["name"],
                description=response_data["description"],
                input_schema=response_data["input_schema"],
                max_input_size=response_data["max_input_size"],
                pricing_tier=response_data["pricing_tier"],
                category=response_data["category"],
                version=response_data["version"],
                is_public=response_data["is_public"],
                supported_regions=response_data["supported_regions"]
            )
            
        except Exception as e:
            logger.error(f"Failed to get model {model_name}: {str(e)}")
            raise
    
    async def get_usage(self) -> UsageMetrics:
        """Get usage metrics
        
        Returns:
            Usage metrics
        """
        try:
            response_data = await self._make_request("GET", "/usage")
            
            return UsageMetrics(
                tenant_id=response_data["tenant_id"],
                daily_inferences=response_data["daily_inferences"],
                monthly_inferences=response_data["monthly_inferences"],
                quota_used=response_data["quota_used"],
                quota_limit=response_data["quota_limit"],
                average_latency=response_data["average_latency"],
                cost_estimate=response_data["cost_estimate"],
                period_start=datetime.fromisoformat(response_data["period_start"]),
                period_end=datetime.fromisoformat(response_data["period_end"])
            )
            
        except Exception as e:
            logger.error(f"Failed to get usage metrics: {str(e)}")
            raise
    
    async def create_api_key(self, name: str, permissions: List[str] = None, **kwargs) -> ApiKey:
        """Create a new API key
        
        Args:
            name: Name for the API key
            permissions: List of permissions
            **kwargs: Additional parameters (rate_limit, ip_whitelist, expires_at)
            
        Returns:
            Created API key
        """
        try:
            request_data = {
                "name": name,
                "permissions": permissions or ["inference:read", "inference:write"],
                **kwargs
            }
            
            response_data = await self._make_request("POST", "/api-keys", request_data)
            
            return ApiKey(
                id=response_data["id"],
                name=response_data["name"],
                key=response_data["key"],
                permissions=response_data["permissions"],
                rate_limit=response_data["rate_limit"],
                ip_whitelist=response_data.get("ip_whitelist"),
                expires_at=datetime.fromisoformat(response_data["expires_at"]) if response_data.get("expires_at") else None,
                created_at=datetime.fromisoformat(response_data["created_at"]),
                last_used=datetime.fromisoformat(response_data["last_used"]) if response_data.get("last_used") else None,
                status=response_data["status"]
            )
            
        except Exception as e:
            logger.error(f"Failed to create API key: {str(e)}")
            raise
    
    async def list_api_keys(self) -> List[ApiKey]:
        """List API keys
        
        Returns:
            List of API keys
        """
        try:
            response_data = await self._make_request("GET", "/api-keys")
            
            api_keys = []
            for key_data in response_data["api_keys"]:
                api_keys.append(ApiKey(
                    id=key_data["id"],
                    name=key_data["name"],
                    key="",  # Key is not returned in list
                    permissions=key_data["permissions"],
                    rate_limit=key_data["rate_limit"],
                    ip_whitelist=key_data.get("ip_whitelist"),
                    expires_at=datetime.fromisoformat(key_data["expires_at"]) if key_data.get("expires_at") else None,
                    created_at=datetime.fromisoformat(key_data["created_at"]),
                    last_used=datetime.fromisoformat(key_data["last_used"]) if key_data.get("last_used") else None,
                    status=key_data["status"]
                ))
            
            return api_keys
            
        except Exception as e:
            logger.error(f"Failed to list API keys: {str(e)}")
            raise
    
    async def revoke_api_key(self, key_id: str) -> Dict[str, str]:
        """Revoke an API key
        
        Args:
            key_id: ID of the API key to revoke
            
        Returns:
            Response message
        """
        try:
            response_data = await self._make_request("DELETE", f"/api-keys/{key_id}")
            return response_data
            
        except Exception as e:
            logger.error(f"Failed to revoke API key {key_id}: {str(e)}")
            raise
    
    async def health_check(self) -> Dict[str, Any]:
        """Check API health
        
        Returns:
            Health status
        """
        try:
            response_data = await self._make_request("GET", "/health")
            return response_data
            
        except Exception as e:
            logger.error(f"Health check failed: {str(e)}")
            raise


# Convenience functions for synchronous usage
class PrivateAISync:
    """Synchronous wrapper for PrivateAIClient"""
    
    def __init__(self, config: PrivateAIConfig):
        self.config = config
        self._client = None
    
    def __enter__(self):
        return self
    
    def __exit__(self, exc_type, exc_val, exc_tb):
        self.close()
    
    def close(self):
        """Close the client"""
        if self._client:
            loop = asyncio.get_event_loop()
            loop.run_until_complete(self._client.close())
    
    def _get_client(self) -> PrivateAIClient:
        """Get or create async client"""
        if self._client is None:
            self._client = PrivateAIClient(self.config)
        return self._client
    
    def inference(self, request: InferenceRequest, encrypt: bool = True) -> InferenceResponse:
        """Synchronous inference request"""
        client = self._get_client()
        loop = asyncio.get_event_loop()
        return loop.run_until_complete(client.inference(request, encrypt))
    
    def list_models(self) -> List[ModelInfo]:
        """Synchronous list models"""
        client = self._get_client()
        loop = asyncio.get_event_loop()
        return loop.run_until_complete(client.list_models())
    
    def get_model(self, model_name: str) -> ModelInfo:
        """Synchronous get model"""
        client = self._get_client()
        loop = asyncio.get_event_loop()
        return loop.run_until_complete(client.get_model(model_name))
    
    def get_usage(self) -> UsageMetrics:
        """Synchronous get usage"""
        client = self._get_client()
        loop = asyncio.get_event_loop()
        return loop.run_until_complete(client.get_usage())
    
    def create_api_key(self, name: str, permissions: List[str] = None, **kwargs) -> ApiKey:
        """Synchronous create API key"""
        client = self._get_client()
        loop = asyncio.get_event_loop()
        return loop.run_until_complete(client.create_api_key(name, permissions, **kwargs))
    
    def list_api_keys(self) -> List[ApiKey]:
        """Synchronous list API keys"""
        client = self._get_client()
        loop = asyncio.get_event_loop()
        return loop.run_until_complete(client.list_api_keys())
    
    def revoke_api_key(self, key_id: str) -> Dict[str, str]:
        """Synchronous revoke API key"""
        client = self._get_client()
        loop = asyncio.get_event_loop()
        return loop.run_until_complete(client.revoke_api_key(key_id))
    
    def health_check(self) -> Dict[str, Any]:
        """Synchronous health check"""
        client = self._get_client()
        loop = asyncio.get_event_loop()
        return loop.run_until_complete(client.health_check())


# Factory functions
def create_client(api_key: str, tenant_id: str, **kwargs) -> PrivateAIClient:
    """Create async client
    
    Args:
        api_key: API key
        tenant_id: Tenant ID
        **kwargs: Additional configuration options
        
    Returns:
        PrivateAIClient instance
    """
    config = PrivateAIConfig(api_key=api_key, tenant_id=tenant_id, **kwargs)
    return PrivateAIClient(config)


def create_sync_client(api_key: str, tenant_id: str, **kwargs) -> PrivateAISync:
    """Create sync client
    
    Args:
        api_key: API key
        tenant_id: Tenant ID
        **kwargs: Additional configuration options
        
    Returns:
        PrivateAISync instance
    """
    config = PrivateAIConfig(api_key=api_key, tenant_id=tenant_id, **kwargs)
    return PrivateAISync(config)


# Example usage
if __name__ == "__main__":
    # Async example
    async def async_example():
        config = PrivateAIConfig(
            api_key="your-api-key",
            tenant_id="your-tenant-id",
            encryption_key="your-encryption-key"
        )
        
        async with PrivateAIClient(config) as client:
            # List models
            models = await client.list_models()
            print(f"Available models: {[m.name for m in models]}")
            
            # Make inference
            request = InferenceRequest(
                model_name="sentiment-analysis-v1",
                data={"text": "I love this product!"}
            )
            
            response = await client.inference(request)
            print(f"Inference ID: {response.inference_id}")
            print(f"Processing time: {response.processing_time_ms}ms")
            
            # Get usage
            usage = await client.get_usage()
            print(f"Monthly usage: {usage.monthly_inferences}/{usage.quota_limit}")
    
    # Sync example
    def sync_example():
        config = PrivateAIConfig(
            api_key="your-api-key",
            tenant_id="your-tenant-id",
            encryption_key="your-encryption-key"
        )
        
        with PrivateAISync(config) as client:
            # List models
            models = client.list_models()
            print(f"Available models: {[m.name for m in models]}")
            
            # Make inference
            request = InferenceRequest(
                model_name="sentiment-analysis-v1",
                data={"text": "I love this product!"}
            )
            
            response = client.inference(request)
            print(f"Inference ID: {response.inference_id}")
            print(f"Processing time: {response.processing_time_ms}ms")
            
            # Get usage
            usage = client.get_usage()
            print(f"Monthly usage: {usage.monthly_inferences}/{usage.quota_limit}")
    
    print("Running async example...")
    asyncio.run(async_example())
    
    print("\nRunning sync example...")
    sync_example()