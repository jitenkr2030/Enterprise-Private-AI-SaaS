/**
 * Multi-Tenant Private-AI TypeScript SDK
 * Easy integration with the Private-AI API Platform
 */

import axios, { AxiosInstance, AxiosRequestConfig, AxiosResponse } from 'axios';
import CryptoJS from 'crypto-js';

// Configuration interface
export interface PrivateAIConfig {
  apiKey: string;
  tenantId: string;
  baseUrl?: string;
  timeout?: number;
  maxRetries?: number;
  encryptionKey?: string;
  verifySsl?: boolean;
}

// Request/Response interfaces
export interface InferenceRequest {
  modelName: string;
  data: Record<string, any>;
  requestMetadata?: Record<string, any>;
  priority?: 'low' | 'normal' | 'high';
}

export interface InferenceResponse {
  inferenceId: string;
  encryptedResult: string;
  processingTimeMs: number;
  attestationHash: string;
  modelName: string;
  timestamp: string;
}

export interface ApiKey {
  id: string;
  name: string;
  permissions: string[];
  rateLimit: string;
  ipWhitelist?: string[];
  expiresAt?: string;
  createdAt: string;
  lastUsed?: string;
  status: string;
}

export interface ModelInfo {
  name: string;
  description: string;
  inputSchema: Record<string, any>;
  maxInputSize: number;
  pricingTier: 'standard' | 'premium' | 'enterprise';
  category: string;
  version: string;
  isPublic: boolean;
  supportedRegions: string[];
}

export interface UsageMetrics {
  tenantId: string;
  dailyInferences: number;
  monthlyInferences: number;
  quotaUsed: number;
  quotaLimit: number;
  averageLatency: number;
  costEstimate: number;
  periodStart: string;
  periodEnd: string;
}

export interface Webhook {
  id: string;
  url: string;
  events: string[];
  status: string;
  createdAt: string;
  lastTriggered?: string;
}

// Error classes
export class PrivateAIError extends Error {
  constructor(message: string, public code?: string, public details?: any) {
    super(message);
    this.name = 'PrivateAIError';
  }
}

export class AuthenticationError extends PrivateAIError {
  constructor(message: string) {
    super(message, 'AUTHENTICATION_ERROR');
    this.name = 'AuthenticationError';
  }
}

export class RateLimitError extends PrivateAIError {
  constructor(message: string) {
    super(message, 'RATE_LIMIT_ERROR');
    this.name = 'RateLimitError';
  }
}

export class QuotaExceededError extends PrivateAIError {
  constructor(message: string) {
    super(message, 'QUOTA_EXCEEDED_ERROR');
    this.name = 'QuotaExceededError';
  }
}

export class EncryptionError extends PrivateAIError {
  constructor(message: string) {
    super(message, 'ENCRYPTION_ERROR');
    this.name = 'EncryptionError';
  }
}

// Encrypted payload interface
export interface EncryptedPayload {
  payload: string;
  algorithm: string;
  keyDerivation: string;
  salt: string;
  iv: string;
  metadata: Record<string, any>;
}

// Main client class
export class PrivateAIClient {
  private config: Required<PrivateAIConfig>;
  private axiosInstance: AxiosInstance;

  constructor(config: PrivateAIConfig) {
    this.config = {
      baseUrl: 'https://api.privateai.cloud',
      timeout: 30000,
      maxRetries: 3,
      verifySsl: true,
      ...config,
    };

    this.axiosInstance = axios.create({
      baseURL: `${this.config.baseUrl}/v1`,
      timeout: this.config.timeout,
      headers: {
        'User-Agent': 'Private-AI-TypeScript-SDK/2.0.0',
        'X-API-Key': this.config.apiKey,
        'X-Tenant-ID': this.config.tenantId,
        'Content-Type': 'application/json',
      },
      validateStatus: (status) => status < 500, // Handle 4xx errors in the client
    });

    this.setupInterceptors();
  }

  private setupInterceptors(): void {
    // Request interceptor
    this.axiosInstance.interceptors.request.use(
      (config) => config,
      (error) => Promise.reject(error)
    );

    // Response interceptor
    this.axiosInstance.interceptors.response.use(
      (response) => response,
      async (error) => {
        const originalRequest = error.config;

        // Handle retries
        if (error.response?.status === 429 && originalRequest._retryCount < this.config.maxRetries) {
          originalRequest._retryCount = (originalRequest._retryCount || 0) + 1;
          const delay = Math.pow(2, originalRequest._retryCount) * 1000; // Exponential backoff
          await new Promise(resolve => setTimeout(resolve, delay));
          return this.axiosInstance(originalRequest);
        }

        // Handle error responses
        if (error.response) {
          const { status, data } = error.response;
          
          switch (status) {
            case 401:
              throw new AuthenticationError(data.detail || 'Invalid API key or tenant ID');
            case 403:
              if (data.detail?.toLowerCase().includes('quota')) {
                throw new QuotaExceededError(data.detail || 'Quota exceeded');
              }
              throw new PrivateAIError(data.detail || 'Access denied', 'ACCESS_DENIED');
            case 429:
              throw new RateLimitError(data.detail || 'Rate limit exceeded');
            default:
              throw new PrivateAIError(
                data.detail || `API request failed: ${status}`,
                'API_ERROR',
                { status, data }
              );
          }
        }

        // Handle network errors
        if (error.code === 'ECONNABORTED') {
          throw new PrivateAIError('Request timeout', 'TIMEOUT_ERROR');
        }

        throw new PrivateAIError(
          error.message || 'Network error',
          'NETWORK_ERROR',
          error
        );
      }
    );
  }

  /**
   * Encrypt data using AES-256-GCM with PBKDF2 key derivation
   */
  private encryptData(data: Record<string, any>): EncryptedPayload {
    if (!this.config.encryptionKey) {
      throw new EncryptionError('Encryption key not configured');
    }

    try {
      // Generate random salt and IV
      const salt = CryptoJS.lib.WordArray.random(16);
      const iv = CryptoJS.lib.WordArray.random(12);

      // Derive key using PBKDF2
      const key = CryptoJS.PBKDF2(this.config.encryptionKey, salt, {
        keySize: 256 / 32, // 256 bits
        iterations: 100000,
        hasher: CryptoJS.algo.SHA256,
      });

      // Encrypt data
      const dataStr = JSON.stringify(data);
      const encrypted = CryptoJS.AES.encrypt(dataStr, key, {
        iv: iv,
        mode: CryptoJS.mode.GCM,
        padding: CryptoJS.pad.Pkcs7,
      });

      // Combine IV + ciphertext + auth tag
      const combined = iv.concat(encrypted.ciphertext).concat(encrypted.sig);

      return {
        payload: CryptoJS.enc.Base64.stringify(combined),
        algorithm: 'AES-256-GCM',
        keyDerivation: 'PBKDF2-SHA256',
        salt: CryptoJS.enc.Base64.stringify(salt),
        iv: CryptoJS.enc.Base64.stringify(iv),
        metadata: {
          timestamp: new Date().toISOString(),
          version: '2.0',
        },
      };
    } catch (error) {
      throw new EncryptionError(`Encryption failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Decrypt data using AES-256-GCM with PBKDF2 key derivation
   */
  private decryptData(encryptedPayload: EncryptedPayload): Record<string, any> {
    if (!this.config.encryptionKey) {
      throw new EncryptionError('Encryption key not configured');
    }

    try {
      // Extract components
      const combined = CryptoJS.enc.Base64.parse(encryptedPayload.payload);
      const salt = CryptoJS.enc.Base64.parse(encryptedPayload.salt);
      const iv = CryptoJS.enc.Base64.parse(encryptedPayload.iv);

      // Derive key using PBKDF2
      const key = CryptoJS.PBKDF2(this.config.encryptionKey, salt, {
        keySize: 256 / 32, // 256 bits
        iterations: 100000,
        hasher: CryptoJS.algo.SHA256,
      });

      // Extract IV, ciphertext, and auth tag
      const ivBytes = combined.clone().clamp(0, 12);
      const ciphertext = combined.clone().clamp(12, combined.sigBytes - 16);
      const tag = combined.clone().clamp(combined.sigBytes - 16, combined.sigBytes);

      // Decrypt data
      const combinedCiphertext = ciphertext.concat(tag);
      const decrypted = CryptoJS.AES.decrypt(
        { ciphertext: combinedCiphertext, sig: tag } as any,
        key,
        {
          iv: ivBytes,
          mode: CryptoJS.mode.GCM,
          padding: CryptoJS.pad.Pkcs7,
        }
      );

      const dataStr = decrypted.toString(CryptoJS.enc.Utf8);
      return JSON.parse(dataStr);
    } catch (error) {
      throw new EncryptionError(`Decryption failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Make an inference request
   */
  async inference(request: InferenceRequest, encrypt: boolean = true): Promise<InferenceResponse> {
    try {
      const requestData: any = {
        modelName: request.modelName,
        requestMetadata: request.requestMetadata || {},
        priority: request.priority || 'normal',
      };

      if (encrypt) {
        requestData.encryptedPayload = this.encryptData(request.data);
      } else {
        requestData.encryptedPayload = {
          payload: CryptoJS.enc.Base64.stringify(CryptoJS.enc.Utf8.parse(JSON.stringify(request.data))),
          algorithm: 'none',
          keyDerivation: 'none',
          salt: '',
          iv: '',
          metadata: { unencrypted: true },
        };
      }

      const response = await this.axiosInstance.post('/inference', requestData);
      
      return {
        inferenceId: response.data.inference_id,
        encryptedResult: response.data.encrypted_result,
        processingTimeMs: response.data.processing_time_ms,
        attestationHash: response.data.attestation_hash,
        modelName: response.data.model_name,
        timestamp: response.data.timestamp,
      };
    } catch (error) {
      if (error instanceof PrivateAIError) {
        throw error;
      }
      throw new PrivateAIError(`Inference request failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * List available models
   */
  async listModels(): Promise<ModelInfo[]> {
    try {
      const response = await this.axiosInstance.get('/models');
      
      return response.data.models.map((model: any) => ({
        name: model.name,
        description: model.description,
        inputSchema: model.input_schema,
        maxInputSize: model.max_input_size,
        pricingTier: model.pricing_tier,
        category: model.category,
        version: model.version,
        isPublic: model.is_public,
        supportedRegions: model.supported_regions,
      }));
    } catch (error) {
      if (error instanceof PrivateAIError) {
        throw error;
      }
      throw new PrivateAIError(`Failed to list models: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Get model information
   */
  async getModel(modelName: string): Promise<ModelInfo> {
    try {
      const response = await this.axiosInstance.get(`/models/${modelName}`);
      
      return {
        name: response.data.name,
        description: response.data.description,
        inputSchema: response.data.input_schema,
        maxInputSize: response.data.max_input_size,
        pricingTier: response.data.pricing_tier,
        category: response.data.category,
        version: response.data.version,
        isPublic: response.data.is_public,
        supportedRegions: response.data.supported_regions,
      };
    } catch (error) {
      if (error instanceof PrivateAIError) {
        throw error;
      }
      throw new PrivateAIError(`Failed to get model ${modelName}: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Get usage metrics
   */
  async getUsage(): Promise<UsageMetrics> {
    try {
      const response = await this.axiosInstance.get('/usage');
      
      return {
        tenantId: response.data.tenant_id,
        dailyInferences: response.data.daily_inferences,
        monthlyInferences: response.data.monthly_inferences,
        quotaUsed: response.data.quota_used,
        quotaLimit: response.data.quota_limit,
        averageLatency: response.data.average_latency,
        costEstimate: response.data.cost_estimate,
        periodStart: response.data.period_start,
        periodEnd: response.data.period_end,
      };
    } catch (error) {
      if (error instanceof PrivateAIError) {
        throw error;
      }
      throw new PrivateAIError(`Failed to get usage metrics: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Create a new API key
   */
  async createApiKey(name: string, permissions: string[] = ['inference:read', 'inference:write'], options?: {
    rateLimit?: string;
    ipWhitelist?: string[];
    expiresAt?: string;
  }): Promise<ApiKey> {
    try {
      const requestData: any = {
        name,
        permissions,
        ...options,
      };

      const response = await this.axiosInstance.post('/api-keys', requestData);
      
      return {
        id: response.data.id,
        name: response.data.name,
        key: response.data.key,
        permissions: response.data.permissions,
        rateLimit: response.data.rate_limit,
        ipWhitelist: response.data.ip_whitelist,
        expiresAt: response.data.expires_at,
        createdAt: response.data.created_at,
        lastUsed: response.data.last_used,
        status: response.data.status,
      };
    } catch (error) {
      if (error instanceof PrivateAIError) {
        throw error;
      }
      throw new PrivateAIError(`Failed to create API key: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * List API keys
   */
  async listApiKeys(): Promise<ApiKey[]> {
    try {
      const response = await this.axiosInstance.get('/api-keys');
      
      return response.data.api_keys.map((key: any) => ({
        id: key.id,
        name: key.name,
        key: '', // Key is not returned in list
        permissions: key.permissions,
        rateLimit: key.rate_limit,
        ipWhitelist: key.ip_whitelist,
        expiresAt: key.expires_at,
        createdAt: key.created_at,
        lastUsed: key.last_used,
        status: key.status,
      }));
    } catch (error) {
      if (error instanceof PrivateAIError) {
        throw error;
      }
      throw new PrivateAIError(`Failed to list API keys: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Revoke an API key
   */
  async revokeApiKey(keyId: string): Promise<{ message: string }> {
    try {
      const response = await this.axiosInstance.delete(`/api-keys/${keyId}`);
      return response.data;
    } catch (error) {
      if (error instanceof PrivateAIError) {
        throw error;
      }
      throw new PrivateAIError(`Failed to revoke API key ${keyId}: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * List webhooks
   */
  async listWebhooks(): Promise<Webhook[]> {
    try {
      const response = await this.axiosInstance.get('/webhooks');
      
      return response.data.webhooks.map((webhook: any) => ({
        id: webhook.id,
        url: webhook.url,
        events: webhook.events,
        status: webhook.status,
        createdAt: webhook.created_at,
        lastTriggered: webhook.last_triggered,
      }));
    } catch (error) {
      if (error instanceof PrivateAIError) {
        throw error;
      }
      throw new PrivateAIError(`Failed to list webhooks: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Create a webhook
   */
  async createWebhook(url: string, events: string[], secret?: string): Promise<Webhook> {
    try {
      const requestData: any = {
        url,
        events,
        secret,
      };

      const response = await this.axiosInstance.post('/webhooks', requestData);
      
      return {
        id: response.data.id,
        url: response.data.url,
        events: response.data.events,
        status: response.data.status,
        createdAt: response.data.created_at,
        lastTriggered: response.data.last_triggered,
      };
    } catch (error) {
      if (error instanceof PrivateAIError) {
        throw error;
      }
      throw new PrivateAIError(`Failed to create webhook: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Health check
   */
  async healthCheck(): Promise<any> {
    try {
      const response = await this.axiosInstance.get('/health');
      return response.data;
    } catch (error) {
      if (error instanceof PrivateAIError) {
        throw error;
      }
      throw new PrivateAIError(`Health check failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
}

// Factory functions
export function createClient(config: PrivateAIConfig): PrivateAIClient {
  return new PrivateAIClient(config);
}

// Default export
export default PrivateAIClient;