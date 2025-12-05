import { db } from '@/lib/db';
import { PricingPlan, SubscriptionStatus, InvoiceStatus } from '@prisma/client';

export interface PlanFeatures {
  name: string;
  description: string;
  price: {
    monthly: number;
    yearly: number;
  };
  features: string[];
  limits: {
    maxUsers: number;
    maxApiKeys: number;
    monthlyQuota: number;
    includedModels: string[];
  };
}

export const PLANS: Record<PricingPlan, PlanFeatures> = {
  [PricingPlan.FREE]: {
    name: 'Free',
    description: 'Perfect for trying out the platform',
    price: {
      monthly: 0,
      yearly: 0,
    },
    features: [
      'Up to 1,000 inferences per month',
      '1 user',
      '2 API keys',
      'Basic models',
      'Community support',
    ],
    limits: {
      maxUsers: 1,
      maxApiKeys: 2,
      monthlyQuota: 1000,
      includedModels: ['sentiment-analysis-v1'],
    },
  },
  [PricingPlan.STARTER]: {
    name: 'Starter',
    description: 'Great for small teams and projects',
    price: {
      monthly: 29,
      yearly: 290,
    },
    features: [
      'Up to 10,000 inferences per month',
      '5 users',
      '5 API keys',
      'All basic models',
      'Email support',
      'Basic analytics',
    ],
    limits: {
      maxUsers: 5,
      maxApiKeys: 5,
      monthlyQuota: 10000,
      includedModels: ['sentiment-analysis-v1', 'text-classification-v2', 'entity-recognition-v1'],
    },
  },
  [PricingPlan.PRO]: {
    name: 'Pro',
    description: 'For growing businesses with higher demands',
    price: {
      monthly: 99,
      yearly: 990,
    },
    features: [
      'Up to 100,000 inferences per month',
      '20 users',
      '20 API keys',
      'All models including premium',
      'Priority support',
      'Advanced analytics',
      'Custom integrations',
    ],
    limits: {
      maxUsers: 20,
      maxApiKeys: 20,
      monthlyQuota: 100000,
      includedModels: ['sentiment-analysis-v1', 'text-classification-v2', 'entity-recognition-v1', 'text-embedding-v1'],
    },
  },
  [PricingPlan.ENTERPRISE]: {
    name: 'Enterprise',
    description: 'Custom solutions for large organizations',
    price: {
      monthly: 0, // Custom pricing
      yearly: 0,
    },
    features: [
      'Unlimited inferences',
      'Unlimited users',
      'Unlimited API keys',
      'All models and custom models',
      '24/7 dedicated support',
      'Custom SLA',
      'Advanced security features',
      'Dedicated account manager',
      'Custom compliance requirements',
    ],
    limits: {
      maxUsers: -1, // Unlimited
      maxApiKeys: -1, // Unlimited
      monthlyQuota: -1, // Unlimited
      includedModels: ['all'], // All models
    },
  },
};

export interface CreateSubscriptionData {
  tenantId: string;
  plan: PricingPlan;
  paymentMethodId?: string;
  trialDays?: number;
}

export interface UsageData {
  tenantId: string;
  userId: string;
  apiKeyId?: string;
  endpoint: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  processingTimeMs: number;
}

export class BillingService {
  static async createSubscription(data: CreateSubscriptionData) {
    try {
      const now = new Date();
      const trialEnd = data.trialDays 
        ? new Date(now.getTime() + data.trialDays * 24 * 60 * 60 * 1000)
        : null;

      const periodEnd = new Date(now);
      periodEnd.setMonth(periodEnd.getMonth() + 1);

      // Cancel any existing subscriptions
      await db.subscription.updateMany({
        where: { 
          tenantId: data.tenantId,
          status: SubscriptionStatus.ACTIVE 
        },
        data: { 
          status: SubscriptionStatus.CANCELED,
          canceledAt: now 
        }
      });

      // Create new subscription
      const subscription = await db.subscription.create({
        data: {
          tenantId: data.tenantId,
          plan: data.plan,
          status: trialEnd ? SubscriptionStatus.ACTIVE : SubscriptionStatus.ACTIVE,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          trialEnd,
        }
      });

      // Update tenant limits
      const planLimits = PLANS[data.plan].limits;
      await db.tenant.update({
        where: { id: data.tenantId },
        data: {
          maxUsers: planLimits.maxUsers,
          maxApiKeys: planLimits.maxApiKeys,
          monthlyQuota: planLimits.monthlyQuota,
          pricingPlan: data.plan,
        }
      });

      return subscription;
    } catch (error) {
      console.error('Create subscription error:', error);
      throw error;
    }
  }

  static async upgradeSubscription(tenantId: string, newPlan: PricingPlan) {
    try {
      const now = new Date();
      
      // Get current subscription
      const currentSubscription = await db.subscription.findFirst({
        where: { 
          tenantId,
          status: SubscriptionStatus.ACTIVE 
        }
      });

      if (!currentSubscription) {
        throw new Error('No active subscription found');
      }

      // Calculate prorated amount (simplified)
      const planFeatures = PLANS[newPlan];
      const currentPlanFeatures = PLANS[currentSubscription.plan];
      
      // For enterprise plans, contact sales
      if (newPlan === PricingPlan.ENTERPRISE) {
        throw new Error('Please contact sales for Enterprise plan upgrades');
      }

      // Create new subscription
      const periodEnd = new Date(now);
      periodEnd.setMonth(periodEnd.getMonth() + 1);

      const newSubscription = await db.subscription.create({
        data: {
          tenantId,
          plan: newPlan,
          status: SubscriptionStatus.ACTIVE,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
        }
      });

      // Cancel old subscription
      await db.subscription.update({
        where: { id: currentSubscription.id },
        data: { 
          status: SubscriptionStatus.CANCELED,
          canceledAt: now 
        }
      });

      // Update tenant limits
      const planLimits = planFeatures.limits;
      await db.tenant.update({
        where: { id: tenantId },
        data: {
          maxUsers: planLimits.maxUsers,
          maxApiKeys: planLimits.maxApiKeys,
          monthlyQuota: planLimits.monthlyQuota,
          pricingPlan: newPlan,
        }
      });

      return newSubscription;
    } catch (error) {
      console.error('Upgrade subscription error:', error);
      throw error;
    }
  }

  static async cancelSubscription(tenantId: string) {
    try {
      const now = new Date();
      
      const subscription = await db.subscription.findFirst({
        where: { 
          tenantId,
          status: SubscriptionStatus.ACTIVE 
        }
      });

      if (!subscription) {
        throw new Error('No active subscription found');
      }

      // Cancel subscription but keep it active until period end
      await db.subscription.update({
        where: { id: subscription.id },
        data: { 
          canceledAt: now 
        }
      });

      return true;
    } catch (error) {
      console.error('Cancel subscription error:', error);
      throw error;
    }
  }

  static async recordUsage(usageData: UsageData) {
    try {
      // Get tenant to check quota and pricing
      const tenant = await db.tenant.findUnique({
        where: { id: usageData.tenantId }
      });

      if (!tenant) {
        throw new Error('Tenant not found');
      }

      // Calculate cost based on model and usage
      const cost = this.calculateCost(usageData, tenant.pricingPlan);

      // Record usage
      await db.usageRecord.create({
        data: {
          userId: usageData.userId,
          tenantId: usageData.tenantId,
          apiKeyId: usageData.apiKeyId,
          endpoint: usageData.endpoint,
          model: usageData.model,
          inputTokens: usageData.inputTokens,
          outputTokens: usageData.outputTokens,
          processingTimeMs: usageData.processingTimeMs,
          cost,
        }
      });

      // Check if user is approaching quota
      await this.checkQuotaAndNotify(usageData.tenantId);

      return cost;
    } catch (error) {
      console.error('Record usage error:', error);
      throw error;
    }
  }

  static async generateInvoice(tenantId: string, periodStart: Date, periodEnd: Date) {
    try {
      // Get usage for the period
      const usageRecords = await db.usageRecord.findMany({
        where: {
          tenantId,
          timestamp: {
            gte: periodStart,
            lte: periodEnd,
          }
        }
      });

      // Calculate total cost
      const totalCost = usageRecords.reduce((sum, record) => sum + record.cost, 0);

      // Get tenant's subscription
      const subscription = await db.subscription.findFirst({
        where: {
          tenantId,
          status: SubscriptionStatus.ACTIVE,
        }
      });

      if (!subscription) {
        throw new Error('No active subscription found');
      }

      // Add base subscription cost
      const planFeatures = PLANS[subscription.plan];
      const baseCost = planFeatures.price.monthly;
      const finalAmount = totalCost + baseCost;

      // Generate invoice number
      const invoiceNumber = `INV-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;

      // Create invoice
      const invoice = await db.invoice.create({
        data: {
          tenantId,
          number: invoiceNumber,
          amount: finalAmount,
          currency: 'USD',
          status: InvoiceStatus.PENDING,
          dueDate: new Date(periodEnd.getTime() + 30 * 24 * 60 * 60 * 1000), // 30 days
        }
      });

      return invoice;
    } catch (error) {
      console.error('Generate invoice error:', error);
      throw error;
    }
  }

  static async getUsageStats(tenantId: string, period: 'month' | 'year' = 'month') {
    try {
      const now = new Date();
      let startDate: Date;

      if (period === 'month') {
        startDate = new Date(now.getFullYear(), now.getMonth(), 1);
      } else {
        startDate = new Date(now.getFullYear(), 0, 1);
      }

      const usageRecords = await db.usageRecord.findMany({
        where: {
          tenantId,
          timestamp: {
            gte: startDate,
            lte: now,
          }
        }
      });

      const totalCost = usageRecords.reduce((sum, record) => sum + record.cost, 0);
      const totalInferences = usageRecords.length;
      const totalTokens = usageRecords.reduce((sum, record) => 
        sum + (record.inputTokens || 0) + (record.outputTokens || 0), 0
      );
      const avgLatency = usageRecords.reduce((sum, record) => 
        sum + record.processingTimeMs, 0
      ) / usageRecords.length || 0;

      // Group by model
      const modelUsage = usageRecords.reduce((acc, record) => {
        acc[record.model] = (acc[record.model] || 0) + 1;
        return acc;
      }, {} as Record<string, number>);

      return {
        totalCost,
        totalInferences,
        totalTokens,
        avgLatency: Math.round(avgLatency),
        modelUsage,
        period,
      };
    } catch (error) {
      console.error('Get usage stats error:', error);
      throw error;
    }
  }

  private static calculateCost(usageData: UsageData, plan: PricingPlan): number {
    // Simplified cost calculation
    const baseCostPerInference = 0.001; // $0.001 per inference
    const tokenCost = (usageData.inputTokens || 0 + usageData.outputTokens || 0) * 0.0001; // $0.0001 per token
    
    // Apply plan discounts
    let cost = baseCostPerInference + tokenCost;
    
    if (plan === PricingPlan.STARTER) {
      cost *= 0.9; // 10% discount
    } else if (plan === PricingPlan.PRO) {
      cost *= 0.8; // 20% discount
    } else if (plan === PricingPlan.ENTERPRISE) {
      cost *= 0.7; // 30% discount
    }

    return Math.max(cost, 0.0001); // Minimum cost
  }

  private static async checkQuotaAndNotify(tenantId: string) {
    try {
      const tenant = await db.tenant.findUnique({
        where: { id: tenantId }
      });

      if (!tenant || tenant.monthlyQuota <= 0) return;

      // Get current month usage
      const now = new Date();
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

      const usageCount = await db.usageRecord.count({
        where: {
          tenantId,
          timestamp: {
            gte: startOfMonth,
          }
        }
      });

      const usagePercentage = (usageCount / tenant.monthlyQuota) * 100;

      // Send notifications at 80%, 90%, and 100%
      if (usagePercentage >= 80 && usagePercentage < 81) {
        console.log(`Tenant ${tenantId} has used 80% of quota`);
        // TODO: Send email notification
      } else if (usagePercentage >= 90 && usagePercentage < 91) {
        console.log(`Tenant ${tenantId} has used 90% of quota`);
        // TODO: Send email notification
      } else if (usagePercentage >= 100) {
        console.log(`Tenant ${tenantId} has exceeded quota`);
        // TODO: Send email notification and consider throttling
      }
    } catch (error) {
      console.error('Check quota error:', error);
    }
  }

  static async getSubscriptionInfo(tenantId: string) {
    try {
      const subscription = await db.subscription.findFirst({
        where: {
          tenantId,
          status: SubscriptionStatus.ACTIVE,
        },
        include: {
          tenant: true,
        }
      });

      if (!subscription) {
        return null;
      }

      const planFeatures = PLANS[subscription.plan];
      
      return {
        ...subscription,
        planFeatures,
        daysRemaining: Math.ceil(
          (subscription.currentPeriodEnd.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24)
        ),
      };
    } catch (error) {
      console.error('Get subscription info error:', error);
      return null;
    }
  }
}