import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { AuthService } from '@/lib/auth-service';

export interface ModelInfo {
  name: string;
  description: string;
  maxInputLength: number;
  costPerInference: number;
  category: string;
  features: string[];
}

export interface ModelsResponse {
  models: ModelInfo[];
  total_count: number;
  timestamp: string;
}

// Available AI models with full details
const AVAILABLE_MODELS: Record<string, ModelInfo> = {
  'sentiment-analysis-v1': {
    name: 'Sentiment Analysis v1',
    description: 'Analyzes sentiment of text input with high accuracy',
    maxInputLength: 10000,
    costPerInference: 0.001,
    category: 'NLP',
    features: ['Sentiment classification', 'Confidence scoring', 'Multi-language support'],
  },
  'text-classification-v2': {
    name: 'Text Classification v2',
    description: 'Classifies text into predefined categories using advanced ML',
    maxInputLength: 50000,
    costPerInference: 0.002,
    category: 'NLP',
    features: ['Multi-class classification', 'Custom categories', 'High accuracy'],
  },
  'entity-recognition-v1': {
    name: 'Entity Recognition v1',
    description: 'Identifies named entities in text (people, places, organizations)',
    maxInputLength: 15000,
    costPerInference: 0.0015,
    category: 'NLP',
    features: ['Named entity recognition', 'Entity typing', 'Confidence scores'],
  },
  'text-embedding-v1': {
    name: 'Text Embedding v1',
    description: 'Generates high-quality text embeddings for semantic search',
    maxInputLength: 8000,
    costPerInference: 0.001,
    category: 'Embeddings',
    features: ['768-dimensional embeddings', 'Semantic similarity', 'Search optimization'],
  },
};

export async function GET(request: NextRequest) {
  try {
    // Extract API key from headers
    const apiKey = request.headers.get('X-API-Key');
    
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

    // Get tenant information to filter available models
    const tenant = await db.tenant.findUnique({
      where: { id: user.tenantId! },
    });

    if (!tenant) {
      return NextResponse.json(
        { error: 'Tenant not found' },
        { status: 404 }
      );
    }

    // Filter models based on tenant's pricing plan
    const availableModels = filterModelsByPlan(tenant.pricingPlan);

    const response: ModelsResponse = {
      models: availableModels,
      total_count: availableModels.length,
      timestamp: new Date().toISOString(),
    };

    return NextResponse.json(response);

  } catch (error) {
    console.error('Models API error:', error);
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

function filterModelsByPlan(pricingPlan: string): ModelInfo[] {
  // Import billing service to get plan features
  // For now, we'll implement basic filtering logic
  
  switch (pricingPlan) {
    case 'FREE':
      // Free plan only gets basic models
      return [
        AVAILABLE_MODELS['sentiment-analysis-v1'],
      ];
    
    case 'STARTER':
      // Starter plan gets basic NLP models
      return [
        AVAILABLE_MODELS['sentiment-analysis-v1'],
        AVAILABLE_MODELS['text-classification-v2'],
        AVAILABLE_MODELS['entity-recognition-v1'],
      ];
    
    case 'PRO':
      // Pro plan gets all models including embeddings
      return Object.values(AVAILABLE_MODELS);
    
    case 'ENTERPRISE':
      // Enterprise plan gets all models plus custom features
      return Object.values(AVAILABLE_MODELS).map(model => ({
        ...model,
        features: [...model.features, 'Priority processing', 'Custom fine-tuning'],
      }));
    
    default:
      return [];
  }
}