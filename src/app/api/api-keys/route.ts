import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { AuthService } from '@/lib/auth-service';

export interface ApiKeyResponse {
  id: string;
  name: string;
  prefix: string;
  permissions: string[];
  status: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
}

export interface CreateApiKeyRequest {
  name: string;
  permissions?: string[];
  expiresAt?: string;
}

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

    // Get user's API keys
    const apiKeys = await db.apiKey.findMany({
      where: { 
        userId: user.id,
        tenantId: user.tenantId 
      },
      orderBy: { createdAt: 'desc' },
    });

    const response: ApiKeyResponse[] = apiKeys.map(key => ({
      id: key.id,
      name: key.name,
      prefix: key.prefix,
      permissions: JSON.parse(key.permissions || '[]'),
      status: key.status,
      createdAt: key.createdAt.toISOString(),
      lastUsedAt: key.lastUsedAt?.toISOString() || null,
      expiresAt: key.expiresAt?.toISOString() || null,
    }));

    return NextResponse.json({
      apiKeys: response,
      total_count: response.length,
    });

  } catch (error) {
    console.error('Get API keys error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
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

    // Parse request body
    const body: CreateApiKeyRequest = await request.json();
    
    // Validate request
    const validation = validateCreateApiKeyRequest(body);
    if (!validation.valid) {
      return NextResponse.json(
        { error: 'Invalid request', details: validation.errors },
        { status: 400 }
      );
    }

    // Check tenant API key limits
    const tenant = await db.tenant.findUnique({
      where: { id: user.tenantId! },
    });

    if (!tenant) {
      return NextResponse.json(
        { error: 'Tenant not found' },
        { status: 404 }
      );
    }

    // Count existing API keys for tenant
    const existingKeyCount = await db.apiKey.count({
      where: { 
        tenantId: user.tenantId,
        status: 'ACTIVE'
      },
    });

    if (existingKeyCount >= tenant.maxApiKeys) {
      return NextResponse.json(
        { error: 'Maximum number of API keys reached for your plan' },
        { status: 429 }
      );
    }

    // Generate new API key
    const newApiKey = await AuthService.createApiKey(
      user.id,
      body.name,
      body.permissions || ['inference:read', 'inference:write']
    );

    // Set expiration if provided
    if (body.expiresAt) {
      const expiresAt = new Date(body.expiresAt);
      await db.apiKey.updateMany({
        where: { 
          userId: user.id,
          key: newApiKey
        },
        data: { expiresAt }
      });
    }

    // Get the created API key details
    const apiKeyRecord = await db.apiKey.findFirst({
      where: { key: newApiKey },
    });

    if (!apiKeyRecord) {
      return NextResponse.json(
        { error: 'Failed to create API key' },
        { status: 500 }
      );
    }

    const response: ApiKeyResponse & { apiKey: string } = {
      id: apiKeyRecord.id,
      name: apiKeyRecord.name,
      prefix: apiKeyRecord.prefix,
      permissions: JSON.parse(apiKeyRecord.permissions || '[]'),
      status: apiKeyRecord.status,
      createdAt: apiKeyRecord.createdAt.toISOString(),
      lastUsedAt: apiKeyRecord.lastUsedAt?.toISOString() || null,
      expiresAt: apiKeyRecord.expiresAt?.toISOString() || null,
      apiKey: newApiKey, // Only returned on creation
    };

    return NextResponse.json(response, { status: 201 });

  } catch (error) {
    console.error('Create API key error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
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

    // Get API key ID from URL
    const url = new URL(request.url);
    const apiKeyId = url.pathname.split('/').pop();

    if (!apiKeyId) {
      return NextResponse.json(
        { error: 'API key ID is required' },
        { status: 400 }
      );
    }

    // Verify the API key belongs to the user
    const apiKeyRecord = await db.apiKey.findFirst({
      where: {
        id: apiKeyId,
        userId: user.id,
        tenantId: user.tenantId,
      },
    });

    if (!apiKeyRecord) {
      return NextResponse.json(
        { error: 'API key not found' },
        { status: 404 }
      );
    }

    // Revoke the API key
    await db.apiKey.update({
      where: { id: apiKeyId },
      data: { status: 'REVOKED' }
    });

    return NextResponse.json({
      message: 'API key revoked successfully',
      revokedAt: new Date().toISOString(),
    });

  } catch (error) {
    console.error('Revoke API key error:', error);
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

function validateCreateApiKeyRequest(request: CreateApiKeyRequest) {
  const errors: string[] = [];

  if (!request.name || request.name.trim().length < 1) {
    errors.push('API key name is required');
  }

  if (request.name && request.name.length > 50) {
    errors.push('API key name must be less than 50 characters');
  }

  if (request.permissions) {
    if (!Array.isArray(request.permissions)) {
      errors.push('Permissions must be an array');
    } else {
      const validPermissions = [
        'inference:read',
        'inference:write',
        'models:read',
        'tenant:read',
        'tenant:write',
        'users:read',
        'users:write',
        'billing:read',
        'billing:write',
      ];

      const invalidPermissions = request.permissions.filter(
        permission => !validPermissions.includes(permission)
      );

      if (invalidPermissions.length > 0) {
        errors.push(`Invalid permissions: ${invalidPermissions.join(', ')}`);
      }
    }
  }

  if (request.expiresAt) {
    const expiresAt = new Date(request.expiresAt);
    const now = new Date();
    
    if (isNaN(expiresAt.getTime())) {
      errors.push('Invalid expiration date format');
    } else if (expiresAt <= now) {
      errors.push('Expiration date must be in the future');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}