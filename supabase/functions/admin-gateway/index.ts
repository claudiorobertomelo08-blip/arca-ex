// ============================================================================
// ARKA EX — Stage 1 Edge Function: admin-gateway
// Purpose:
//   - Server-side capability/audience enforcement (mobile -> 403 Forbidden)
//   - 2FA (aal2) enforcement on sovereign routes
//   - Stage 1 Edge base rate limiting (429)
//   - Real-time PostgreSQL validation (ADR-002) and ADR-004 sovereign counters
//   - Zero Stage 2/3/4 UI, zero video/Bunny, zero financial implementation
// ============================================================================

import {
  RouteSecurityClass,
  SlidingWindowRateLimiter,
  VerifiedSessionClaims,
  assertRouteCapability,
  extractBearerToken,
  rateLimit429Response,
  sanitizeAuditMetadata,
  verifyHs256Jwt,
} from '../_shared/security.ts';

export interface AdminGatewayDeps {
  jwtSecret: string;
  rateLimiter: SlidingWindowRateLimiter;
  getSovereignCountersFromDb: (
    claims: VerifiedSessionClaims,
  ) => Promise<{
    total_users: number;
    total_churches: number;
    total_active_memberships: number;
  }>;
  verifyChurchContextFromDb: (
    accountId: string,
    churchId: string,
  ) => Promise<boolean>;
  writeSecurityAudit: (entry: {
    actorAccountId: string | null;
    eventType: string;
    outcome: 'allowed' | 'denied' | 'error';
    churchId?: string | null;
    safeMetadata: Record<string, unknown>;
  }) => Promise<void>;
}

function classifyRoute(pathname: string): RouteSecurityClass {
  if (pathname.startsWith('/financial')) return 'financial';
  if (pathname.startsWith('/sovereign')) return 'sovereign';
  if (pathname.startsWith('/admin')) return 'web_admin';
  return 'mobile_or_admin';
}

export async function handleAdminGatewayRequest(
  req: Request,
  deps: AdminGatewayDeps,
  nowMs: number = Date.now(),
): Promise<Response> {
  const url = new URL(req.url, 'http://localhost');
  const routeClass = classifyRoute(url.pathname);

  // Explicit negative boundary: reject Stage 4 video/Bunny or Analytics routes cleanly
  if (
    url.pathname.includes('video') ||
    url.pathname.includes('bunny') ||
    url.pathname.includes('analytics') ||
    url.pathname.includes('orbital')
  ) {
    return new Response(
      JSON.stringify({
        error: 'SCOPE_BLOCKED_IN_STAGE_1',
        message: 'Mídia/Bunny, Analytics e Orbital permanecem bloqueados fora da Etapa 1.',
      }),
      { status: 404, headers: { 'Content-Type': 'application/json; charset=utf-8' } },
    );
  }

  const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  const rateCheck = deps.rateLimiter.check('edge_base', `edge:${clientIp}`, nowMs);
  if (!rateCheck.allowed) {
    return rateLimit429Response(rateCheck);
  }

  const token = extractBearerToken(req);
  if (!token) {
    return new Response(JSON.stringify({ error: 'UNAUTHORIZED_MISSING_TOKEN' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  let claims: VerifiedSessionClaims;
  try {
    claims = await verifyHs256Jwt(token, deps.jwtSecret, Math.floor(nowMs / 1000));
  } catch {
    return new Response(JSON.stringify({ error: 'UNAUTHORIZED_INVALID_TOKEN' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  // Governança §8 & ADR-001: Capability check is ALWAYS server-side, NEVER via User-Agent
  const capCheck = assertRouteCapability(claims, routeClass);
  if (!capCheck.allowed) {
    await deps.writeSecurityAudit({
      actorAccountId: claims.sub,
      eventType: 'capability_boundary_rejected',
      outcome: 'denied',
      safeMetadata: sanitizeAuditMetadata({
        route_class: routeClass,
        capability: claims.capability,
        status: 403,
      }),
    });
    return new Response(
      JSON.stringify({
        error: capCheck.error,
        code: 403,
      }),
      { status: 403, headers: { 'Content-Type': 'application/json; charset=utf-8' } },
    );
  }

  // Financial routes: blocked 403 for mobile above; locked in Stage 1 for web_admin (Cat. B/C)
  if (routeClass === 'financial') {
    return new Response(
      JSON.stringify({
        error: 'FINANCIAL_MODULE_NOT_IN_STAGE_1',
        message: 'Módulo financeiro permanece em Categoria B/C fora da Etapa 1.',
      }),
      { status: 501, headers: { 'Content-Type': 'application/json; charset=utf-8' } },
    );
  }

  // ADR-004: Sovereign operational counters ONLY
  if (url.pathname === '/sovereign/counters' && req.method === 'GET') {
    try {
      const counters = await deps.getSovereignCountersFromDb(claims);
      return new Response(JSON.stringify({ counters }), {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'FORBIDDEN';
      return new Response(JSON.stringify({ error: msg }), {
        status: 403,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    }
  }

  // ADR-002: Real-time context check against PostgreSQL (never trusts stale JWT church claims)
  if (url.pathname === '/admin/context/verify' && req.method === 'POST') {
    const body = (await req.json().catch(() => ({}))) as { church_id?: string };
    const churchId = typeof body?.church_id === 'string' ? body.church_id : '';
    if (!churchId) {
      return new Response(JSON.stringify({ error: 'MISSING_CONTEXT_CHURCH_ID' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    }
    const valid = await deps.verifyChurchContextFromDb(claims.sub, churchId);
    if (!valid) {
      return new Response(
        JSON.stringify({ error: 'FORBIDDEN_CONTEXT_OR_REVOKED', code: 403 }),
        { status: 403, headers: { 'Content-Type': 'application/json; charset=utf-8' } },
      );
    }
    return new Response(JSON.stringify({ ok: true, church_id: churchId }), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  return new Response(JSON.stringify({ ok: true, stage: 'stage1_gateway_ready' }), {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
