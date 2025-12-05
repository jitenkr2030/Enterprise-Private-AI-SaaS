import bcrypt from 'bcryptjs';
import { db } from '@/lib/db';
import { UserRole, UserStatus, TenantStatus, PricingPlan } from '@prisma/client';

export interface UserData {
  name: string;
  email: string;
  password: string;
  organization?: string;
  region?: string;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
  emailVerified: boolean;
  role: UserRole;
  status: UserStatus;
  tenantId: string | null;
  tenant: {
    id: string;
    name: string;
    slug: string;
    status: TenantStatus;
    pricingPlan: PricingPlan;
    monthlyQuota: number;
  } | null;
}

export class AuthService {
  static async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, 12);
  }

  static async verifyPassword(password: string, hashedPassword: string): Promise<boolean> {
    return bcrypt.compare(password, hashedPassword);
  }

  static async register(userData: UserData): Promise<AuthUser | null> {
    try {
      // Check if user already exists
      const existingUser = await db.user.findUnique({
        where: { email: userData.email }
      });

      if (existingUser) {
        throw new Error('User already exists');
      }

      // Hash password
      const passwordHash = await this.hashPassword(userData.password);

      // Create tenant if organization is provided
      let tenant = null;
      if (userData.organization) {
        tenant = await db.tenant.create({
          data: {
            name: userData.organization,
            slug: userData.organization.toLowerCase().replace(/\s+/g, '-'),
            region: userData.region || 'us-east-1',
            complianceRequirements: JSON.stringify(['GDPR', 'SOC2']),
          }
        });
      }

      // Create user
      const user = await db.user.create({
        data: {
          email: userData.email,
          name: userData.name,
          passwordHash,
          tenantId: tenant?.id || null,
          role: UserRole.ADMIN, // First user in tenant is admin
        },
        include: {
          tenant: true
        }
      });

      return this.mapToAuthUser(user);
    } catch (error) {
      console.error('Registration error:', error);
      throw error;
    }
  }

  static async login(credentials: LoginCredentials): Promise<AuthUser | null> {
    try {
      // Find user by email
      const user = await db.user.findUnique({
        where: { email: credentials.email },
        include: {
          tenant: true
        }
      });

      if (!user || user.status !== UserStatus.ACTIVE) {
        return null;
      }

      // Verify password
      const isValidPassword = await this.verifyPassword(credentials.password, user.passwordHash);
      if (!isValidPassword) {
        return null;
      }

      return this.mapToAuthUser(user);
    } catch (error) {
      console.error('Login error:', error);
      return null;
    }
  }

  static async getUserById(id: string): Promise<AuthUser | null> {
    try {
      const user = await db.user.findUnique({
        where: { id },
        include: {
          tenant: true
        }
      });

      if (!user) {
        return null;
      }

      return this.mapToAuthUser(user);
    } catch (error) {
      console.error('Get user error:', error);
      return null;
    }
  }

  static async createApiKey(userId: string, name: string, permissions: string[] = []): Promise<string> {
    try {
      // Generate API key
      const key = `pk_${crypto.randomUUID().replace(/-/g, '')}`;
      const prefix = key.substring(0, 8);

      // Get user's tenant ID
      const user = await db.user.findUnique({
        where: { id: userId },
        select: { tenantId: true }
      });

      // Create API key
      await db.apiKey.create({
        data: {
          name,
          key,
          prefix,
          permissions: JSON.stringify(permissions),
          userId,
          tenantId: user?.tenantId || null
        }
      });

      return key;
    } catch (error) {
      console.error('Create API key error:', error);
      throw error;
    }
  }

  static async getUserApiKeys(userId: string) {
    try {
      const apiKeys = await db.apiKey.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' }
      });

      return apiKeys.map(key => ({
        id: key.id,
        name: key.name,
        prefix: key.prefix,
        permissions: JSON.parse(key.permissions || '[]'),
        lastUsedAt: key.lastUsedAt,
        expiresAt: key.expiresAt,
        status: key.status,
        createdAt: key.createdAt
      }));
    } catch (error) {
      console.error('Get API keys error:', error);
      return [];
    }
  }

  static async revokeApiKey(apiKeyId: string, userId: string): Promise<boolean> {
    try {
      await db.apiKey.updateMany({
        where: { 
          id: apiKeyKeyId,
          userId 
        },
        data: { status: 'REVOKED' }
      });

      return true;
    } catch (error) {
      console.error('Revoke API key error:', error);
      return false;
    }
  }

  static async recordUsage(data: {
    userId: string;
    tenantId?: string;
    apiKeyId?: string;
    endpoint: string;
    model: string;
    inputTokens?: number;
    outputTokens?: number;
    processingTimeMs: number;
    cost: number;
  }) {
    try {
      await db.usageRecord.create({
        data
      });
    } catch (error) {
      console.error('Record usage error:', error);
    }
  }

  static async getUsageStats(userId: string, tenantId?: string) {
    try {
      const where: any = { userId };
      if (tenantId) {
        where.tenantId = tenantId;
      }

      const now = new Date();
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

      const [totalUsage, monthlyUsage, dailyUsage] = await Promise.all([
        db.usageRecord.count({ where }),
        db.usageRecord.count({
          where: {
            ...where,
            timestamp: { gte: startOfMonth }
          }
        }),
        db.usageRecord.count({
          where: {
            ...where,
            timestamp: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) }
          }
        })
      ]);

      return {
        totalUsage,
        monthlyUsage,
        dailyUsage
      };
    } catch (error) {
      console.error('Get usage stats error:', error);
      return {
        totalUsage: 0,
        monthlyUsage: 0,
        dailyUsage: 0
      };
    }
  }

  private static mapToAuthUser(user: any): AuthUser {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      emailVerified: user.emailVerified,
      role: user.role,
      status: user.status,
      tenantId: user.tenantId,
      tenant: user.tenant ? {
        id: user.tenant.id,
        name: user.tenant.name,
        slug: user.tenant.slug,
        status: user.tenant.status,
        pricingPlan: user.tenant.pricingPlan,
        monthlyQuota: user.tenant.monthlyQuota
      } : null
    };
  }
}