import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { AuthService } from '@/lib/auth-service';

export interface CreateTenantRequest {
  name: string;
  contactEmail: string;
  region: string;
  complianceRequirements?: string[];
  pricingPlan?: string;
}

export interface TenantResponse {
  tenantId: string;
  name: string;
  status: string;
  region: string;
  complianceRequirements: string[];
  pricingPlan: string;
  createdAt: string;
  adminUser: {
    id: string;
    email: string;
    name: string;
  };
}

export async function POST(request: NextRequest) {
  try {
    // Extract API key from headers (for authentication)
    const apiKey = request.headers.get('X-API-Key');
    
    // For tenant creation, we might allow public access or use a different auth mechanism
    // For now, we'll require API key for rate limiting and basic validation
    
    if (apiKey) {
      const user = await validateApiKey(apiKey);
      if (!user) {
        return NextResponse.json(
          { error: 'Invalid API key' },
          { status: 401 }
        );
      }
    }

    // Parse request body
    const body: CreateTenantRequest = await request.json();
    
    // Validate request
    const validation = validateCreateTenantRequest(body);
    if (!validation.valid) {
      return NextResponse.json(
        { error: 'Invalid request', details: validation.errors },
        { status: 400 }
      );
    }

    // Check if tenant with similar name already exists
    const existingTenant = await db.tenant.findFirst({
      where: {
        OR: [
          { name: body.name },
          { slug: body.name.toLowerCase().replace(/\s+/g, '-') }
        ]
      }
    });

    if (existingTenant) {
      return NextResponse.json(
        { error: 'Tenant with this name already exists' },
        { status: 409 }
      );
    }

    // Create tenant
    const tenant = await db.tenant.create({
      data: {
        name: body.name,
        slug: body.name.toLowerCase().replace(/\s+/g, '-'),
        region: body.region,
        complianceRequirements: JSON.stringify(body.complianceRequirements || ['GDPR', 'SOC2']),
        pricingPlan: body.pricingPlan || 'FREE',
        status: 'PROVISIONING',
      }
    });

    // Create admin user for the tenant
    const adminUser = await db.user.create({
      data: {
        email: body.contactEmail,
        name: `${body.name} Admin`,
        passwordHash: await AuthService.hashPassword(generateTemporaryPassword()),
        role: 'ADMIN',
        tenantId: tenant.id,
        emailVerified: false,
      }
    });

    // Create subscription for the tenant
    await BillingService.createSubscription({
      tenantId: tenant.id,
      plan: body.pricingPlan || 'FREE',
      trialDays: body.pricingPlan && body.pricingPlan !== 'FREE' ? 14 : 0,
    });

    // Update tenant status to active
    await db.tenant.update({
      where: { id: tenant.id },
      data: { status: 'ACTIVE' }
    });

    const response: TenantResponse = {
      tenantId: tenant.id,
      name: tenant.name,
      status: tenant.status,
      region: tenant.region,
      complianceRequirements: JSON.parse(tenant.complianceRequirements),
      pricingPlan: tenant.pricingPlan,
      createdAt: tenant.createdAt.toISOString(),
      adminUser: {
        id: adminUser.id,
        email: adminUser.email,
        name: adminUser.name || '',
      },
    };

    return NextResponse.json(response, { status: 201 });

  } catch (error) {
    console.error('Create tenant API error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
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

    // Get tenant information
    const tenant = await db.tenant.findUnique({
      where: { id: user.tenantId! },
      include: {
        users: {
          select: {
            id: true,
            email: true,
            name: true,
            role: true,
            status: true,
            createdAt: true,
          },
        },
        apiKeys: {
          select: {
            id: true,
            name: true,
            prefix: true,
            status: true,
            createdAt: true,
            lastUsedAt: true,
          },
        },
        subscriptions: {
          where: { status: 'ACTIVE' },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!tenant) {
      return NextResponse.json(
        { error: 'Tenant not found' },
        { status: 404 }
      );
    }

    // Get usage statistics
    const usageStats = await BillingService.getUsageStats(user.tenantId!, 'month');

    const response = {
      tenant: {
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        status: tenant.status,
        region: tenant.region,
        complianceRequirements: JSON.parse(tenant.complianceRequirements),
        pricingPlan: tenant.pricingPlan,
        monthlyQuota: tenant.monthlyQuota,
        maxUsers: tenant.maxUsers,
        maxApiKeys: tenant.maxApiKeys,
        createdAt: tenant.createdAt.toISOString(),
        updatedAt: tenant.updatedAt.toISOString(),
      },
      users: tenant.users,
      apiKeys: tenant.apiKeys,
      subscription: tenant.subscriptions[0] || null,
      usageStats,
    };

    return NextResponse.json(response);

  } catch (error) {
    console.error('Get tenant API error:', error);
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

function validateCreateTenantRequest(request: CreateTenantRequest) {
  const errors: string[] = [];

  if (!request.name || request.name.trim().length < 2) {
    errors.push('Tenant name is required and must be at least 2 characters');
  }

  if (!request.contactEmail || !isValidEmail(request.contactEmail)) {
    errors.push('Valid contact email is required');
  }

  if (!request.region || request.region.trim().length < 2) {
    errors.push('Region is required');
  }

  const validRegions = ['us-east-1', 'us-west-2', 'eu-west-1', 'eu-central-1', 'ap-southeast-1'];
  if (request.region && !validRegions.includes(request.region)) {
    errors.push('Invalid region. Valid regions are: ' + validRegions.join(', '));
  }

  const validPlans = ['FREE', 'STARTER', 'PRO', 'ENTERPRISE'];
  if (request.pricingPlan && !validPlans.includes(request.pricingPlan)) {
    errors.push('Invalid pricing plan. Valid plans are: ' + validPlans.join(', '));
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

function generateTemporaryPassword(): string {
  const length = 12;
  const charset = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*';
  let password = '';
  for (let i = 0; i < length; i++) {
    password += charset.charAt(Math.floor(Math.random() * charset.length));
  }
  return password;
}