import { NextResponse, type NextRequest } from 'next/server';
import { SlidingWindowRateLimiter } from '../../../../../../supabase/functions/_shared/security.ts';
import { getStage2RuntimeConfig } from '../../../../../../src/server/stage2/crypto.ts';
import { resolveConsumerAuthRuntime } from '../../../../../../src/server/stage2b/authConsumerAdapter.ts';
import { getPublicStage2bDb } from '../../../../../../src/server/stage2b/publicQueries.ts';
import { getSharedStage2bNonceStore } from '../../../../../../src/server/stage2b/router.ts';
import { handleStage3MobileRequest } from '../../../../../../src/server/stage3/router.ts';

const sharedRateLimiter = new SlidingWindowRateLimiter();

async function dispatch(req: NextRequest): Promise<Response> {
  const lowerPath = req.nextUrl.pathname.toLowerCase();
  if (
    lowerPath === '/api/admin' ||
    lowerPath.startsWith('/api/admin/') ||
    lowerPath === '/api/sovereign' ||
    lowerPath.startsWith('/api/sovereign/') ||
    lowerPath === '/api/financial' ||
    lowerPath.startsWith('/api/financial/')
  ) {
    return NextResponse.json(
      {
        error: 'SOVEREIGN_AND_ADMIN_BLOCKED_ON_PUBLIC_WEB',
        message: 'Endpoints soberanos e administrativos são proibidos na aplicação pública.',
      },
      {
        status: 403,
        headers: {
          'Cache-Control': 'no-store',
          'Referrer-Policy': 'no-referrer',
          'X-Content-Type-Options': 'nosniff',
          'X-Robots-Tag': 'noindex, nofollow',
        },
      },
    );
  }

  const runtime = resolveConsumerAuthRuntime();
  if (runtime.sandboxForbiddenInProduction) {
    return NextResponse.json(
      {
        error: 'SANDBOX_FORBIDDEN_IN_PRODUCTION',
        message: 'Modo sandbox isolado é estritamente proibido em ambiente de produção.',
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const db = await getPublicStage2bDb();
  return handleStage3MobileRequest(req, {
    db,
    rateLimiter: sharedRateLimiter,
    nonceStore: getSharedStage2bNonceStore(),
    config: getStage2RuntimeConfig(),
    consumerAuthMode: runtime.mode,
    preferRemoteGoTrue: runtime.mode === 'supabase_gotrue',
  });
}

export async function GET(req: NextRequest) {
  return dispatch(req);
}

export async function POST(req: NextRequest) {
  return dispatch(req);
}

export async function PATCH(req: NextRequest) {
  return dispatch(req);
}

export async function PUT(req: NextRequest) {
  return dispatch(req);
}

export async function DELETE(req: NextRequest) {
  return dispatch(req);
}
