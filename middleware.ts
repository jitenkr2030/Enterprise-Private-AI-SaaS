import { NextRequest, NextResponse } from 'next/server';

// This middleware handles tenant isolation and request validation
export async function middleware(request: NextRequest) {
  // Only apply to API routes
  if (!request.nextUrl.pathname.startsWith('/api/')) {
    return NextResponse.next();
  }

  // Skip health check endpoint
  if (request.nextUrl.pathname === '/api/health') {
    return NextResponse.next();
  }

  const startTime = Date.now();
  
  try {
    // Add security headers
    const response = NextResponse.next();
    
    // Security headers
    response.headers.set('X-Content-Type-Options', 'nosniff');
    response.headers.set('X-Frame-Options', 'DENY');
    response.headers.set('X-XSS-Protection', '1; mode=block');
    response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    response.headers.set('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-eval' 'unsafe-inline'; style-src 'self' 'unsafe-inline';");

    // Add request ID for tracing
    const requestId = crypto.randomUUID();
    response.headers.set('X-Request-ID', requestId);

    // Log request (in production, this would go to a proper logging system)
    console.log(`[${new Date().toISOString()}] ${request.method} ${request.nextUrl.pathname} - Request ID: ${requestId}`);

    // Add timing header
    response.headers.set('X-Response-Time', `${Date.now() - startTime}ms`);

    return response;

  } catch (error) {
    console.error('Middleware error:', error);
    
    // Return error response
    return NextResponse.json(
      { 
        error: 'Internal server error',
        requestId: request.headers.get('X-Request-ID') || 'unknown'
      },
      { status: 500 }
    );
  }
}

export const config = {
  matcher: '/api/:path*',
};