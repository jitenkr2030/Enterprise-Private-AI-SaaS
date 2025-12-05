import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

export interface UsageStatsResponse {
  period: 'day' | 'week' | 'month' | 'year';
  total_inferences: number;
  total_tokens: number;
  average_latency: number;
  total_cost: number;
  model_usage: Record<string, number>;
  daily_breakdown?: Array<{
    date: string;
    inferences: number;
    cost: number;
  }>;
  quota_usage: {
    used: number;
    limit: number;
    percentage: number;
  };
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

    // Get query parameters
    const url = new URL(request.url);
    const period = (url.searchParams.get('period') || 'month') as 'day' | 'week' | 'month' | 'year';

    // Get tenant information
    const tenant = await db.tenant.findUnique({
      where: { id: user.tenantId! },
    });

    if (!tenant) {
      return NextResponse.json(
        { error: 'Tenant not found' },
        { status: 404 }
      );
    }

    // Calculate date range based on period
    const endDate = new Date();
    const startDate = getStartDate(period);

    // Get usage records for the period
    const usageRecords = await db.usageRecord.findMany({
      where: {
        tenantId: user.tenantId,
        timestamp: {
          gte: startDate,
          lte: endDate,
        },
      },
      orderBy: { timestamp: 'asc' },
    });

    // Calculate statistics
    const totalInferences = usageRecords.length;
    const totalTokens = usageRecords.reduce((sum, record) => 
      sum + (record.inputTokens || 0) + (record.outputTokens || 0), 0
    );
    const averageLatency = usageRecords.reduce((sum, record) => 
      sum + record.processingTimeMs, 0
    ) / (totalInferences || 1);
    const totalCost = usageRecords.reduce((sum, record) => sum + record.cost, 0);

    // Calculate model usage breakdown
    const modelUsage: Record<string, number> = {};
    usageRecords.forEach(record => {
      modelUsage[record.model] = (modelUsage[record.model] || 0) + 1;
    });

    // Calculate quota usage
    const quotaUsed = await db.usageRecord.count({
      where: {
        tenantId: user.tenantId,
        timestamp: {
          gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1), // Current month
        },
      },
    });

    const quotaPercentage = tenant.monthlyQuota > 0 ? (quotaUsed / tenant.monthlyQuota) * 100 : 0;

    // Prepare response
    const response: UsageStatsResponse = {
      period,
      total_inferences: totalInferences,
      total_tokens: totalTokens,
      average_latency: Math.round(averageLatency),
      total_cost: Math.round(totalCost * 10000) / 10000, // Round to 4 decimal places
      model_usage,
      quota_usage: {
        used: quotaUsed,
        limit: tenant.monthlyQuota,
        percentage: Math.round(quotaPercentage * 100) / 100,
      },
    };

    // Add daily breakdown for week/month periods
    if (period === 'week' || period === 'month') {
      response.daily_breakdown = await getDailyBreakdown(user.tenantId!, startDate, endDate);
    }

    return NextResponse.json(response);

  } catch (error) {
    console.error('Usage stats API error:', error);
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

function getStartDate(period: 'day' | 'week' | 'month' | 'year'): Date {
  const now = new Date();
  
  switch (period) {
    case 'day':
      return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    case 'week':
      const weekStart = new Date(now);
      weekStart.setDate(now.getDate() - now.getDay());
      return new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate());
    case 'month':
      return new Date(now.getFullYear(), now.getMonth(), 1);
    case 'year':
      return new Date(now.getFullYear(), 0, 1);
    default:
      return new Date(now.getFullYear(), now.getMonth(), 1);
  }
}

async function getDailyBreakdown(tenantId: string, startDate: Date, endDate: Date) {
  try {
    const usageRecords = await db.usageRecord.findMany({
      where: {
        tenantId,
        timestamp: {
          gte: startDate,
          lte: endDate,
        },
      },
    });

    // Group by date
    const dailyStats: Record<string, { inferences: number; cost: number }> = {};
    
    usageRecords.forEach(record => {
      const date = record.timestamp.toISOString().split('T')[0];
      if (!dailyStats[date]) {
        dailyStats[date] = { inferences: 0, cost: 0 };
      }
      dailyStats[date].inferences += 1;
      dailyStats[date].cost += record.cost;
    });

    // Convert to array and sort by date
    return Object.entries(dailyStats)
      .map(([date, stats]) => ({
        date,
        inferences: stats.inferences,
        cost: Math.round(stats.cost * 10000) / 10000,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  } catch (error) {
    console.error('Failed to get daily breakdown:', error);
    return [];
  }
}