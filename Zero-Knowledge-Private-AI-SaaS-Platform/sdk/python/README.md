# Multi-Tenant Private-AI Python SDK

The official Python SDK for the Multi-Tenant Private-AI API Platform. This SDK provides easy integration with our zero-knowledge AI inference platform, ensuring your data remains private and secure throughout the process.

## Features

- **Zero-Knowledge Privacy**: End-to-end encryption with Trusted Execution Environments (TEEs)
- **Easy Integration**: Simple, intuitive API for all platform features
- **Async & Sync Support**: Both async and synchronous client implementations
- **Type Safety**: Full type hints and dataclass models
- **Error Handling**: Comprehensive error classes for different failure scenarios
- **Retry Logic**: Automatic retry with exponential backoff for network issues
- **Comprehensive**: Support for all API endpoints including models, usage, API keys, and webhooks

## Installation

```bash
pip install privateai-sdk
```

For development dependencies:

```bash
pip install privateai-sdk[dev]
```

## Quick Start

### Async Usage

```python
import asyncio
from privateai_sdk import PrivateAIClient, PrivateAIConfig, InferenceRequest

async def main():
    # Initialize client
    config = PrivateAIConfig(
        api_key="your-api-key",
        tenant_id="your-tenant-id",
        encryption_key="your-encryption-key"  # Optional but recommended
    )
    
    async with PrivateAIClient(config) as client:
        # List available models
        models = await client.list_models()
        print(f"Available models: {[m.name for m in models]}")
        
        # Make inference request
        request = InferenceRequest(
            model_name="sentiment-analysis-v1",
            data={"text": "I love this product!"}
        )
        
        response = await client.inference(request)
        print(f"Inference ID: {response.inference_id}")
        print(f"Processing time: {response.processing_time_ms}ms")
        
        # Get usage metrics
        usage = await client.get_usage()
        print(f"Monthly usage: {usage.monthly_inferences}/{usage.quota_limit}")

if __name__ == "__main__":
    asyncio.run(main())
```

### Sync Usage

```python
from privateai_sdk import PrivateAISync, PrivateAIConfig, InferenceRequest

def main():
    # Initialize client
    config = PrivateAIConfig(
        api_key="your-api-key",
        tenant_id="your-tenant-id",
        encryption_key="your-encryption-key"  # Optional but recommended
    )
    
    with PrivateAISync(config) as client:
        # List available models
        models = client.list_models()
        print(f"Available models: {[m.name for m in models]}")
        
        # Make inference request
        request = InferenceRequest(
            model_name="sentiment-analysis-v1",
            data={"text": "I love this product!"}
        )
        
        response = client.inference(request)
        print(f"Inference ID: {response.inference_id}")
        print(f"Processing time: {response.processing_time_ms}ms")
        
        # Get usage metrics
        usage = client.get_usage()
        print(f"Monthly usage: {usage.monthly_inferences}/{usage.quota_limit}")

if __name__ == "__main__":
    main()
```

## Configuration

The `PrivateAIConfig` class accepts the following parameters:

| Parameter | Type | Required | Default | Description |
|-----------|------|----------|---------|-------------|
| `api_key` | str | Yes | - | Your API key from the dashboard |
| `tenant_id` | str | Yes | - | Your tenant ID |
| `base_url` | str | No | `"https://api.privateai.cloud"` | API base URL |
| `timeout` | int | No | `30` | Request timeout in seconds |
| `max_retries` | int | No | `3` | Maximum number of retry attempts |
| `encryption_key` | str | No | `None` | Encryption key for data encryption |
| `verify_ssl` | bool | No | `True` | Whether to verify SSL certificates |

## API Reference

### Inference

#### Make Inference Request

```python
request = InferenceRequest(
    model_name="sentiment-analysis-v1",
    data={"text": "Your text here"},
    request_metadata={"priority": "normal"},  # Optional
    priority="normal"  # "low", "normal", or "high"
)

response = await client.inference(request, encrypt=True)
```

#### Response

```python
{
    "inference_id": "inf_123456789",
    "encrypted_result": "base64-encoded-encrypted-result",
    "processing_time_ms": 67,
    "attestation_hash": "attest_abc123",
    "model_name": "sentiment-analysis-v1",
    "timestamp": "2024-01-20T10:00:00Z"
}
```

### Models

#### List Models

```python
models = await client.list_models()
```

#### Get Model Details

```python
model = await client.get_model("sentiment-analysis-v1")
```

#### Model Information

```python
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
}
```

### Usage & Billing

#### Get Usage Metrics

```python
usage = await client.get_usage()
```

#### Usage Response

```python
{
    "tenant_id": "tenant_123",
    "daily_inferences": 1247,
    "monthly_inferences": 28456,
    "quota_used": 2846,
    "quota_limit": 10000,
    "average_latency": 67.5,
    "cost_estimate": 284.56,
    "period_start": "2024-01-01T00:00:00Z",
    "period_end": "2024-01-31T23:59:59Z"
}
```

### API Key Management

#### Create API Key

```python
api_key = await client.create_api_key(
    name="Production Key",
    permissions=["inference:read", "inference:write"],
    rate_limit="1000/hour",
    ip_whitelist=["192.168.1.1"],
    expires_at="2024-12-31T23:59:59Z"
)
```

#### List API Keys

```python
api_keys = await client.list_api_keys()
```

#### Revoke API Key

```python
result = await client.revoke_api_key("key_id_here")
```

### Webhooks

#### List Webhooks

```python
webhooks = await client.list_webhooks()
```

#### Create Webhook

```python
webhook = await client.create_webhook(
    url="https://your-webhook-url.com/endpoint",
    events=["inference_completed", "quota_warning"],
    secret="your-webhook-secret"
)
```

### Health Check

```python
health = await client.health_check()
```

## Encryption

The SDK provides built-in encryption using AES-256-GCM with PBKDF2 key derivation. This ensures your data is encrypted before leaving your system and remains encrypted until it's returned to you.

### Enabling Encryption

1. Set an `encryption_key` in your configuration
2. The SDK will automatically encrypt all inference requests
3. Responses are automatically decrypted

### Manual Encryption/Decryption

```python
# Encrypt data manually
encrypted_payload = client._encrypt_data({"text": "Sensitive data"})

# Decrypt response manually
decrypted_data = client._decrypt_data(encrypted_response)
```

## Error Handling

The SDK provides specific error classes for different scenarios:

```python
from privateai_sdk import (
    PrivateAIError,
    AuthenticationError,
    RateLimitError,
    QuotaExceededError,
    EncryptionError
)

try:
    response = await client.inference(request)
except AuthenticationError as e:
    print(f"Authentication failed: {e}")
except RateLimitError as e:
    print(f"Rate limit exceeded: {e}")
except QuotaExceededError as e:
    print(f"Quota exceeded: {e}")
except EncryptionError as e:
    print(f"Encryption failed: {e}")
except PrivateAIError as e:
    print(f"API error: {e}")
```

## Best Practices

### 1. Security

- Never commit API keys or encryption keys to version control
- Use environment variables or secret management systems
- Rotate API keys regularly
- Use IP whitelisting for additional security

### 2. Performance

- Use async clients for high-throughput applications
- Implement proper error handling and retry logic
- Monitor usage metrics to avoid quota limits
- Use appropriate priority levels for different request types

### 3. Resource Management

- Use context managers (`async with` / `with`) for proper resource cleanup
- Close clients when they're no longer needed
- Implement connection pooling for high-volume applications

## Examples

### Batch Processing

```python
async def process_batch(texts: List[str]):
    async with PrivateAIClient(config) as client:
        tasks = []
        for text in texts:
            request = InferenceRequest(
                model_name="sentiment-analysis-v1",
                data={"text": text}
            )
            tasks.append(client.inference(request))
        
        responses = await asyncio.gather(*tasks, return_exceptions=True)
        
        for i, response in enumerate(responses):
            if isinstance(response, Exception):
                print(f"Error processing text {i}: {response}")
            else:
                print(f"Text {i}: {response.inference_id}")
```

### Custom Retry Logic

```python
async def inference_with_retry(client: PrivateAIClient, request: InferenceRequest, max_retries: int = 3):
    for attempt in range(max_retries):
        try:
            return await client.inference(request)
        except RateLimitError:
            if attempt == max_retries - 1:
                raise
            await asyncio.sleep(2 ** attempt)  # Exponential backoff
        except PrivateAIError:
            raise
```

## Development

### Setting up Development Environment

```bash
# Clone the repository
git clone https://github.com/privateai/privateai-sdk-python.git
cd privateai-sdk-python

# Create virtual environment
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate

# Install development dependencies
pip install -e .[dev]

# Install pre-commit hooks
pre-commit install
```

### Running Tests

```bash
# Run all tests
pytest

# Run with coverage
pytest --cov=privateai_sdk

# Run specific test file
pytest tests/test_client.py
```

### Code Quality

```bash
# Format code
black privateai_sdk/

# Lint code
flake8 privateai_sdk/

# Type checking
mypy privateai_sdk/
```

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Support

- **Documentation**: [docs.privateai.cloud/python-sdk](https://docs.privateai.cloud/python-sdk)
- **API Reference**: [docs.privateai.cloud/api](https://docs.privateai.cloud/api)
- **Issues**: [GitHub Issues](https://github.com/privateai/privateai-sdk-python/issues)
- **Email**: [support@privateai.cloud](mailto:support@privateai.cloud)

## Changelog

### v2.0.0 (2024-01-20)

- **Breaking Changes**: 
  - Updated to API v2
  - Changed package structure
  - Enhanced encryption implementation
- **New Features**:
  - Added webhook support
  - Added comprehensive error handling
  - Added sync client wrapper
  - Added type hints throughout
- **Improvements**:
  - Better retry logic
  - Improved performance
  - Enhanced documentation

### v1.0.0 (2023-12-01)

- Initial release
- Basic inference functionality
- Encryption support
- Async client implementation