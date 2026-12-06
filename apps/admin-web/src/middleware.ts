import { NextResponse, type NextRequest } from 'next/server';
import {
  assertRouteCapability,
  extractBearerToken,
  verifyHs256Jwt,
} from '../../../supabase/functions/_shared/security.ts';
import { getStage2RuntimeConfig } from '../../../src/server/stage2/crypto.ts';

const BLOCKED_PUBLIC_CONSUMER_PREFIXES = [
  '/feed',
  '/videos',
  '/bunny',
  '/orbital',
  '/observador',
  '/radio',
  '/pf-03',
  '/ia-ex',
  '/qr-code',
  '/explorar',
  '/app',
];

export async function middleware(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;
  const lower = pathname.toLowerCase();

  // ADR-001: Web domain serves admin panels ONLY (never public consumer surfaces)
  if (BLOCKED_PUBLIC_CONSUMER_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
    return NextResponse.json(
      {
        error: 'PUBLIC_WEB_DISABLED_ADR001',
        message: 'Usuários finais utilizam o aplicativo Expo (ADR-001). Superfície web exclusiva para administração.',
      },
      { status: 404 },
    );
  }

  // Enforce capability & aal2 gate early in Next.js Edge/Server Middleware when Bearer token is provided
  if (pathname.startsWith('/api/admin/') || pathname.startsWith('/api/sovereign/')) {
    const token = extractBearerToken(request);
    if (!token) {
      return NextResponse.json({ error: 'UNAUTHORIZED_MISSING_TOKEN' }, { status: 401 });
    }

    const config = getStage2RuntimeConfig();
    try {
      const claims = await verifyHs256Jwt(token, config.jwtSecret, {
        jwtConfig: config.jwtConfig,
      });
      const routeClass = pathname.startsWith('/api/sovereign/') ? 'sovereign' : 'web_admin';
      const cap = assertRouteCapability(claims, routeClass, config.jwtConfig);
      if (!cap.allowed) {
        return NextResponse.json({ error: cap.error, code: 403 }, { status: 403 });
      }
    } catch (err) {
      const code = err instanceof Error ? err.message : 'UNAUTHORIZED_INVALID_TOKEN';
      return NextResponse.json({ error: code }, { status: 401 });
    }
  }

  const res = NextResponse.next();
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  return res;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
