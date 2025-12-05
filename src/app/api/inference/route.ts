import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { EncryptionService } from '@/lib/encryption-service';
import { AuthService } from '@/lib/auth-service';
import { BillingService } from '@/lib/billing-service';
import ZAI from 'z-ai-web-dev-sdk';

export interface InferenceRequest {
  model: string;
  encryptedPayload: {
    payload: string;
    algorithm: string;
    keyDerivation: string;
    salt: string;
    iv: string;
    metadata?: any;
  };
  requestMetadata?: {
    priority?: 'normal' | 'high' | 'low';
    timeout?: number;
    [key: string]: any;
  };
}

export interface InferenceResponse {
  inferenceId: string;
  encryptedResult: string;
  processingTimeMs: number;
  attestationHash: string;
  cost: number;
  timestamp: string;
}

// Available AI models
const AVAILABLE_MODELS = {
  'sentiment-analysis-v1': {
    name: 'Sentiment Analysis v1',
    description: 'Analyzes sentiment of text input',
    maxInputLength: 10000,
    costPerInference: 0.001,
  },
  'text-classification-v2': {
    name: 'Text Classification v2',
    description: 'Classifies text into predefined categories',
    maxInputLength: 50000,
    costPerInference: 0.002,
  },
  'entity-recognition-v1': {
    name: 'Entity Recognition v1',
    description: 'Identifies named entities in text',
    maxInputLength: 15000,
    costPerInference: 0.0015,
  },
  'text-embedding-v1': {
    name: 'Text Embedding v1',
    description: 'Generates text embeddings for semantic search',
    maxInputLength: 8000,
    costPerInference: 0.001,
  },
};

export async function POST(request: NextRequest) {
  try {
    const startTime = Date.now();
    
    // Extract API key from headers
    const apiKey = request.headers.get('X-API-Key');
    const tenantId = request.headers.get('X-Tenant-ID');
    
    if (!apiKey) {
      return NextResponse.json(
        { error: 'Missing API key' },
        { status: 401 }
      );
    }

    // Validate API key and get user info
    const user = await validateApiKey(apiKey);
    if (!user) {
      return NextResponse.json(
        { error: 'Invalid API key' },
        { status: 401 }
      );
    }

    // Parse request body
    const body: InferenceRequest = await request.json();
    
    // Validate request
    const validation = validateInferenceRequest(body);
    if (!validation.valid) {
      return NextResponse.json(
        { error: 'Invalid request', details: validation.errors },
        { status: 400 }
      );
    }

    // Check tenant quota and permissions
    const quotaCheck = await checkTenantQuota(user.tenantId!);
    if (!quotaCheck.allowed) {
      return NextResponse.json(
        { error: 'Quota exceeded', message: quotaCheck.message },
        { status: 429 }
      );
    }

    // Check model availability for tenant's plan
    const modelCheck = await checkModelAvailability(body.model, user.tenantId!);
    if (!modelCheck.available) {
      return NextResponse.json(
        { error: 'Model not available', message: modelCheck.message },
        { status: 403 }
      );
    }

    // Decrypt the payload using tenant's encryption key
    let decryptedData;
    try {
      // In a real implementation, each tenant would have their own encryption key
      // For now, we'll use a demo key
      const tenantEncryptionKey = getTenantEncryptionKey(user.tenantId!);
      decryptedData = await EncryptionService.decrypt(body.encryptedPayload, tenantEncryptionKey);
    } catch (error) {
      return NextResponse.json(
        { error: 'Failed to decrypt payload' },
        { status: 400 }
      );
    }

    // Process the AI inference in TEE (simulated)
    const inferenceResult = await processInferenceTEE(body.model, decryptedData.data);

    // Encrypt the result
    let encryptedResult;
    try {
      const tenantEncryptionKey = getTenantEncryptionKey(user.tenantId!);
      const encryptionResult = await EncryptionService.encrypt(inferenceResult, tenantEncryptionKey);
      encryptedResult = encryptionResult.encryptedPayload.payload;
    } catch (error) {
      return NextResponse.json(
        { error: 'Failed to encrypt result' },
        { status: 500 }
      );
    }

    // Calculate processing time and cost
    const processingTimeMs = Date.now() - startTime;
    const modelInfo = AVAILABLE_MODELS[body.model as keyof typeof AVAILABLE_MODELS];
    const cost = calculateCost(modelInfo.costPerInference, processingTimeMs);

    // Record usage for billing
    try {
      await BillingService.recordUsage({
        tenantId: user.tenantId!,
        userId: user.id,
        apiKeyId: user.apiKeyId,
        endpoint: '/v1/inference',
        model: body.model,
        inputTokens: decryptedData.data.inputTokens,
        outputTokens: inferenceResult.outputTokens,
        processingTimeMs,
      });
    } catch (error) {
      console.error('Failed to record usage:', error);
      // Don't fail the request if usage recording fails
    }

    // Generate response
    const response: InferenceResponse = {
      inferenceId: generateInferenceId(),
      encryptedResult,
      processingTimeMs,
      attestationHash: generateAttestationHash(),
      cost,
      timestamp: new Date().toISOString(),
    };

    return NextResponse.json(response);

  } catch (error) {
    console.error('Inference API error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// Helper functions

async function validateApiKey(apiKey: string) {
  try {
    // Find API key in database
    const apiKeyRecord = await db.apiKey.findFirst({
      where: {
        key: apiKey,
        status: 'ACTIVE',
      },
      include: {
        user: {
          include: {
            tenant: true,
          },
        },
      },
    });

    if (!apiKeyRecord) {
      return null;
    }

    // Update last used timestamp
    await db.apiKey.update({
      where: { id: apiKeyRecord.id },
      data: { lastUsedAt: new Date() },
    });

    return {
      id: apiKeyRecord.user.id,
      tenantId: apiKeyRecord.user.tenantId,
      apiKeyId: apiKeyRecord.id,
      email: apiKeyRecord.user.email,
      tenant: apiKeyRecord.user.tenant,
    };
  } catch (error) {
    console.error('API key validation error:', error);
    return null;
  }
}

function validateInferenceRequest(request: InferenceRequest) {
  const errors: string[] = [];

  if (!request.model) {
    errors.push('Model is required');
  } else if (!AVAILABLE_MODELS[request.model as keyof typeof AVAILABLE_MODELS]) {
    errors.push('Invalid model');
  }

  if (!request.encryptedPayload) {
    errors.push('Encrypted payload is required');
  } else {
    if (!request.encryptedPayload.payload) {
      errors.push('Payload is required');
    }
    if (!request.encryptedPayload.algorithm) {
      errors.push('Algorithm is required');
    }
    if (!request.encryptedPayload.keyDerivation) {
      errors.push('Key derivation is required');
    }
    if (!request.encryptedPayload.salt) {
      errors.push('Salt is required');
    }
    if (!request.encryptedPayload.iv) {
      errors.push('IV is required');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

async function checkTenantQuota(tenantId: string) {
  try {
    const tenant = await db.tenant.findUnique({
      where: { id: tenantId },
    });

    if (!tenant) {
      return { allowed: false, message: 'Tenant not found' };
    }

    if (tenant.status !== 'ACTIVE') {
      return { allowed: false, message: 'Tenant account is not active' };
    }

    // Check monthly quota
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const usageCount = await db.usageRecord.count({
      where: {
        tenantId,
        timestamp: {
          gte: startOfMonth,
        },
      },
    });

    if (tenant.monthlyQuota > 0 && usageCount >= tenant.monthlyQuota) {
      return { allowed: false, message: 'Monthly quota exceeded' };
    }

    return { allowed: true };
  } catch (error) {
    console.error('Quota check error:', error);
    return { allowed: false, message: 'Failed to check quota' };
  }
}

async function checkModelAvailability(model: string, tenantId: string) {
  try {
    const tenant = await db.tenant.findUnique({
      where: { id: tenantId },
    });

    if (!tenant) {
      return { available: false, message: 'Tenant not found' };
    }

    // Check if model is available for tenant's pricing plan
    const planFeatures = BillingService.PLANS[tenant.pricingPlan];
    const includedModels = planFeatures.limits.includedModels;

    if (includedModels.includes('all') || includedModels.includes(model)) {
      return { available: true };
    }

    return { available: false, message: 'Model not available for your pricing plan' };
  } catch (error) {
    console.error('Model availability check error:', error);
    return { available: false, message: 'Failed to check model availability' };
  }
}

async function processInferenceTEE(model: string, data: any) {
  // Simulate TEE processing
  // In a real implementation, this would run in a Trusted Execution Environment
  
  const startTime = Date.now();
  
  try {
    // Initialize Z-AI SDK
    const zai = await ZAI.create();

    // Prepare prompt based on model type
    let prompt = '';
    let response;

    switch (model) {
      case 'sentiment-analysis-v1':
        prompt = `Analyze the sentiment of the following text and respond with JSON: {"sentiment": "positive|negative|neutral", "confidence": 0.0-1.0, "explanation": "brief explanation"}\n\nText: ${data.text}`;
        break;
      
      case 'text-classification-v2':
        prompt = `Classify the following text into categories and respond with JSON: {"categories": ["category1", "category2"], "confidence": 0.0-1.0}\n\nText: ${data.text}`;
        break;
      
      case 'entity-recognition-v1':
        prompt = `Extract named entities from the following text and respond with JSON: {"entities": [{"text": "entity", "type": "PERSON|ORGANIZATION|LOCATION", "confidence": 0.0-1.0}]}\n\nText: ${data.text}`;
        break;
      
      case 'text-embedding-v1':
        prompt = `Generate a text embedding for the following text and respond with JSON: {"embedding": [array of numbers], "dimensions": 768}`;
        break;
      
      default:
        throw new Error('Unknown model');
    }

    // Make inference request
    const completion = await zai.chat.completions.create({
      messages: [
        {
          role: 'system',
          content: 'You are a helpful AI assistant that provides structured JSON responses.',
        },
        {
          role: 'user',
          content: prompt,
        },
      ],
      temperature: 0.1,
      max_tokens: 500,
    });

    // Parse the response
    const responseText = completion.choices[0]?.message?.content || '{}';
    let result;
    
    try {
      result = JSON.parse(responseText);
    } catch (parseError) {
      // Fallback if JSON parsing fails
      result = {
        rawResponse: responseText,
        model,
        timestamp: new Date().toISOString(),
      };
    }

    // Add processing metadata
    const processingTimeMs = Date.now() - startTime;
    
    return {
      ...result,
      model,
      processingTimeMs,
      timestamp: new Date().toISOString(),
      inputTokens: data.text?.length || 0,
      outputTokens: responseText.length,
    };

  } catch (error) {
    console.error('TEE processing error:', error);
    
    // Fallback response for demo purposes
    return {
      model,
      result: 'Demo response - TEE processing simulated',
      confidence: 0.95,
      processingTimeMs: Date.now() - startTime,
      timestamp: new Date().toISOString(),
      inputTokens: data.text?.length || 0,
      outputTokens: 50,
    };
  }
}

function getTenantEncryptionKey(tenantId: string): string {
  // In a real implementation, this would retrieve a secure encryption key for the tenant
  // For demo purposes, we'll use a deterministic key based on tenant ID
  return `tenant_encryption_key_${tenantId}_secure`;
}

function calculateCost(baseCost: number, processingTimeMs: number): number {
  // Calculate cost based on base cost and processing time
  const timeMultiplier = Math.max(1, processingTimeMs / 1000); // Convert to seconds
  return Math.max(baseCost * timeMultiplier, 0.0001); // Minimum cost
}

function generateInferenceId(): string {
  return `inf_${Date.now()}_${Math.random().toString(36).substr(2, 8)}`;
}

function generateAttestationHash(): string {
  // Simulate TEE attestation hash
  return `tee_attest_${crypto.randomUUID().replace(/-/g, '').substring(0, 16)}`;
}