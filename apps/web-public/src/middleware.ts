import { NextResponse, type NextRequest } from 'next/server';

const SOVEREIGN_AND_ADMIN_PREFIXES = [
  '/soberano',
  '/sovereign',
  '/api/sovereign',
  '/admin',
  '/api/admin',
  '/financial',
  '/api/financial',
];

const OUT_OF_SCOPE_PREFIXES = [
  '/feed',
  '/public-feed',
  '/videos',
  '/bunny',
  '/analytics',
  '/orbital',
  '/observador',
  '/radio',
  '/pf-03',
  '/ia-ex',
  '/api/feed',
  '/api/public-feed',
  '/api/videos',
  '/api/bunny',
  '/api/analytics',
  '/api/orbital',
  '/api/observador',
  '/api/radio',
  '/api/pf-03',
  '/api/ia-ex',
];

const NOINDEX_AND_NOSTORE_PREFIXES = [
  '/api/',
  '/i/',
  '/convite/',
  '/entrar',
  '/cadastro',
  '/recuperar-acesso',
  '/auth',
  '/minha-conta',
  '/igreja/',
];

const NO_REFERRER_PREFIXES = [
  '/i/',
  '/convite/',
  '/api/invites',
  '/api/consumer',
  '/api/stage3',
  '/igreja/',
  '/minha-conta',
  '/entrar',
  '/cadastro',
  '/recuperar-acesso',
  '/auth',
];

function matchesPrefix(pathname: string, prefix: string): boolean {
  const lower = pathname.toLowerCase();
  if (prefix.endsWith('/')) {
    const base = prefix.slice(0, -1);
    return lower === base || lower.startsWith(prefix);
  }
  return lower === prefix || lower.startsWith(`${prefix}/`);
}

export async function middleware(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;

  if (SOVEREIGN_AND_ADMIN_PREFIXES.some((prefix) => matchesPrefix(pathname, prefix))) {
    return NextResponse.json(
      {
        error: 'SOVEREIGN_AND_ADMIN_BLOCKED_ON_PUBLIC_WEB',
        message:
          'Rotas soberanas e administrativas operam exclusivamente no domínio administrativo separado (Estrutura 1A / D2B-01).',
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

  if (OUT_OF_SCOPE_PREFIXES.some((prefix) => matchesPrefix(pathname, prefix))) {
    return NextResponse.json(
      {
        error: 'OUT_OF_STAGE2B_SCOPE',
        message: 'Módulo fora do escopo da Etapa 2B nesta superfície pública.',
      },
      {
        status: 404,
        headers: {
          'Cache-Control': 'no-store',
          'Referrer-Policy': 'no-referrer',
          'X-Content-Type-Options': 'nosniff',
          'X-Robots-Tag': 'noindex, nofollow',
        },
      },
    );
  }

  const response = NextResponse.next();
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'SAMEORIGIN');

  const needsNoReferrer = NO_REFERRER_PREFIXES.some((prefix) =>
    matchesPrefix(pathname, prefix),
  );
  response.headers.set(
    'Referrer-Policy',
    needsNoReferrer ? 'no-referrer' : 'strict-origin-when-cross-origin',
  );

  if (NOINDEX_AND_NOSTORE_PREFIXES.some((prefix) => matchesPrefix(pathname, prefix))) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    response.headers.set('Cache-Control', 'no-store');
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
