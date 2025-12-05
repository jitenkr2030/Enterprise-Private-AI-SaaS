import { NextResponse } from 'next/server';

export interface HealthResponse {
  status: 'healthy' | 'unhealthy';
  timestamp: string;
  version: string;
  uptime: number;
  checks: {
    database: 'healthy' | 'unhealthy';
    ai_service: 'healthy' | 'unhealthy';
    encryption: 'healthy' | 'unhealthy';
  };
  metadata: {
    environment: string;
    region: string;
    tenant_count?: number;
    active_inferences?: number;
  };
}

let startTime = Date.now();

export async function GET() {
  try {
    const healthStatus: HealthResponse = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      version: '1.0.0',
      uptime: Date.now() - startTime,
      checks: {
        database: 'healthy',
        ai_service: 'healthy',
        encryption: 'healthy',
      },
      metadata: {
        environment: process.env.NODE_ENV || 'development',
        region: process.env.REGION || 'us-east-1',
      },
    };

    // Perform health checks
    const [dbHealthy, aiHealthy, encryptionHealthy] = await Promise.allSettled([
      checkDatabaseHealth(),
      checkAIServiceHealth(),
      checkEncryptionHealth(),
    ]);

    // Update check results
    healthStatus.checks.database = dbHealthy.status === 'fulfilled' ? 'healthy' : 'unhealthy';
    healthStatus.checks.ai_service = aiHealthy.status === 'fulfilled' ? 'healthy' : 'unhealthy';
    healthStatus.checks.encryption = encryptionHealthy.status === 'fulfilled' ? 'healthy' : 'unhealthy';

    // Determine overall status
    const allChecksHealthy = Object.values(healthStatus.checks).every(check => check === 'healthy');
    healthStatus.status = allChecksHealthy ? 'healthy' : 'unhealthy';

    // Get additional metadata if healthy
    if (allChecksHealthy) {
      try {
        const [tenantCount, activeInferences] = await Promise.allSettled([
          getTenantCount(),
          getActiveInferenceCount(),
        ]);

        if (tenantCount.status === 'fulfilled') {
          healthStatus.metadata.tenant_count = tenantCount.value;
        }
        if (activeInferences.status === 'fulfilled') {
          healthStatus.metadata.active_inferences = activeInferences.value;
        }
      } catch (error) {
        console.error('Failed to get metadata:', error);
      }
    }

    const statusCode = healthStatus.status === 'healthy' ? 200 : 503;
    return NextResponse.json(healthStatus, { status: statusCode });

  } catch (error) {
    console.error('Health check error:', error);
    
    const unhealthyResponse: HealthResponse = {
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      version: '1.0.0',
      uptime: Date.now() - startTime,
      checks: {
        database: 'unhealthy',
        ai_service: 'unhealthy',
        encryption: 'unhealthy',
      },
      metadata: {
        environment: process.env.NODE_ENV || 'development',
        region: process.env.REGION || 'us-east-1',
      },
    };

    return NextResponse.json(unhealthyResponse, { status: 503 });
  }
}

// Health check functions

async function checkDatabaseHealth(): Promise<void> {
  try {
    // Import and use Prisma to check database connection
    const { db } = await import('@/lib/db');
    
    // Simple query to test database connection
    await db.$queryRaw`SELECT 1 as healthy`;
    
    // If we get here, database is healthy
    return;
  } catch (error) {
    console.error('Database health check failed:', error);
    throw new Error('Database connection failed');
  }
}

async function checkAIServiceHealth(): Promise<void> {
  try {
    // Check if Z-AI service is available
    const ZAI = (await import('z-ai-web-dev-sdk')).default;
    const zai = await ZAI.create();
    
    // Simple test to check if the service is responsive
    await zai.chat.completions.create({
      messages: [
        {
          role: 'user',
          content: 'test',
        },
      ],
      max_tokens: 1,
    });
    
    return;
  } catch (error) {
    console.error('AI service health check failed:', error);
    throw new Error('AI service connection failed');
  }
}

async function checkEncryptionHealth(): Promise<void> {
  try {
    // Test encryption/decryption functionality
    const { EncryptionService } = await import('@/lib/encryption-service');
    
    const testData = { test: 'data', timestamp: Date.now() };
    const testKey = 'test_encryption_key_health_check';
    
    // Test encryption
    const encrypted = await EncryptionService.encrypt(testData, testKey);
    
    // Test decryption
    const decrypted = await EncryptionService.decrypt(encrypted.encryptedPayload, testKey);
    
    // Verify data integrity
    if (JSON.stringify(decrypted.data) !== JSON.stringify(testData)) {
      throw new Error('Encryption/decryption data integrity check failed');
    }
    
    return;
  } catch (error) {
    console.error('Encryption health check failed:', error);
    throw new Error('Encryption service failed');
  }
}

async function getTenantCount(): Promise<number> {
  try {
    const { db } = await import('@/lib/db');
    const result = await db.tenant.count({
      where: { status: 'ACTIVE' },
    });
    return result;
  } catch (error) {
    console.error('Failed to get tenant count:', error);
    throw error;
  }
}

async function getActiveInferenceCount(): Promise<number> {
  try {
    // This would typically query a cache or monitoring system
    // For now, we'll return a simulated value
    return Math.floor(Math.random() * 100);
  } catch (error) {
    console.error('Failed to get active inference count:', error);
    throw error;
  }
}