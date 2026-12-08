// ============================================================================
// ARKA EX — Stage 2B Public/Consumer API Router (Bloco B2)
// Handles:
//   - /api/invites/resolve (anon/authenticated, server HMAC pepper + AES-GCM HttpOnly cookie)
//   - /api/invites/accept (mobile/web_consumer, nonce anti-replay, express confirmation, B1 RPC)
//   - /api/churches/:churchId/* (church_management parity: mobile, web_consumer, web_admin)
//   - Deterministic 403 isolation on /api/admin/*, /api/sovereign/*, /api/financial/*
//     for 'mobile' & 'web_consumer' tokens + negative scope boundaries (404).
// ============================================================================

import {
  InviteStateNonceStore,
  SlidingWindowRateLimiter,
  assertRouteCapability,
  deriveInviteServerProof,
  extractBearerToken,
  getInviteServerSecrets,
  rateLimit429Response,
  redactInviteSecrets,
  sanitizeAuditMetadata,
  sealInviteStateEnvelope,
  verifyAndUnsealInviteStateEnvelope,
  verifyHs256Jwt,
  type InviteServerSecrets,
  type RouteSecurityClass,
  type VerifiedSessionClaims,
} from '../../../supabase/functions/_shared/security.ts';
import { getStage2RuntimeConfig, type Stage2RuntimeConfig } from '../stage2/crypto.ts';
import type { Stage2Db } from '../stage2/db.ts';
import {
  handleSharedChurchManagementRequest,
  jsonNoStoreResponse,
} from '../shared/churchManagementHandlers.ts';

export const ARK_INVITE_COOKIE_NAME = 'ark_invite_ctx';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RAW_INVITE_CODE_REGEX = /^[A-Za-z0-9_-]{16,128}$/;

const FORBIDDEN_CLIENT_INVITE_FIELDS = [
  'invite_code_hash',
  'inviteCodeHash',
  'p_invite_code_hash',
  'p_new_invite_code_hash',
  'serverProof',
  'server_proof',
  'dbVerifier',
  'db_verifier',
];

const defaultNonceStore = new InviteStateNonceStore();

export interface Stage2bRouterContext {
  db: Stage2Db;
  rateLimiter: SlidingWindowRateLimiter;
  nonceStore?: InviteStateNonceStore;
  config?: Stage2RuntimeConfig;
  nowMs?: number;
  inviteSecretsOverride?: Partial<InviteServerSecrets>;
  inviteStateTtlMs?: number;
}

function getClientKey(req: Request, fallbackSub?: string): string {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  return fallbackSub ? `${fallbackSub}:${ip}` : ip;
}

function isBlockedStage2bNegativeScope(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  return (
    lower.includes('video') ||
    lower.includes('bunny') ||
    lower.includes('analytics') ||
    lower.includes('orbital') ||
    lower.includes('observador') ||
    lower.includes('pf-03') ||
    lower.includes('ia-ex') ||
    lower.includes('public-feed') ||
    lower.includes('radio')
  );
}

function isHttpsRequest(req: Request, url: URL): boolean {
  const fwdProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  return url.protocol === 'https:' || fwdProto === 'https' || process.env.NODE_ENV === 'production';
}

function buildInviteCookieHeader(
  req: Request,
  url: URL,
  value: string,
  maxAgeSeconds: number,
): string {
  const secureFlag = isHttpsRequest(req, url) ? '; Secure' : '';
  return `${ARK_INVITE_COOKIE_NAME}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secureFlag}`;
}

function clearInviteCookieHeader(req: Request, url: URL): string {
  return buildInviteCookieHeader(req, url, '', 0);
}

function readCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const k = part.slice(0, eq).trim();
    if (k === name) {
      return part.slice(eq + 1).trim() || null;
    }
  }
  return null;
}

function hasForbiddenClientInviteField(
  url: URL,
  body?: Record<string, unknown> | null,
): boolean {
  for (const key of FORBIDDEN_CLIENT_INVITE_FIELDS) {
    if (url.searchParams.has(key)) return true;
    if (body && body[key] !== undefined) return true;
  }
  return false;
}

function mapAcceptPgError(err: unknown): { status: number; error: string } {
  const safeMsg = redactInviteSecrets(err instanceof Error ? err.message : String(err));
  if (safeMsg.includes('ACCOUNT_NOT_ACTIVE_OR_UNVERIFIED')) {
    return { status: 403, error: 'ACCOUNT_NOT_ACTIVE_OR_UNVERIFIED' };
  }
  if (safeMsg.includes('EXPRESS_CONFIRMATION_REQUIRED')) {
    return { status: 400, error: 'EXPRESS_CONFIRMATION_REQUIRED' };
  }
  if (safeMsg.includes('CHURCH_NOT_VERIFIED_FOR_QR')) {
    return { status: 403, error: 'CHURCH_NOT_VERIFIED_FOR_QR' };
  }
  if (safeMsg.includes('INVITE_INACTIVE_OR_ROTATED')) {
    return { status: 409, error: 'INVITE_INACTIVE_OR_ROTATED' };
  }
  if (safeMsg.includes('CHURCH_NOT_ACCEPTING_MEMBERSHIPS')) {
    return { status: 409, error: 'CHURCH_NOT_ACCEPTING_MEMBERSHIPS' };
  }
  if (safeMsg.includes('MEMBERSHIP_BLOCKED')) {
    return { status: 403, error: 'MEMBERSHIP_BLOCKED' };
  }
  if (safeMsg.includes('MEMBERSHIP_REMOVED_MANUAL_REHAB_REQUIRED')) {
    return { status: 403, error: 'MEMBERSHIP_REMOVED_MANUAL_REHAB_REQUIRED' };
  }
  if (safeMsg.includes('MEMBERSHIP_REJECTED_MANUAL_REVIEW_REQUIRED')) {
    return { status: 403, error: 'MEMBERSHIP_REJECTED_MANUAL_REVIEW_REQUIRED' };
  }
  if (safeMsg.includes('MEMBERSHIP_MANUAL_REVIEW_REQUIRED')) {
    return { status: 403, error: 'MEMBERSHIP_MANUAL_REVIEW_REQUIRED' };
  }
  if (safeMsg.includes('INVITE_NOT_FOUND_OR_INVALID')) {
    return { status: 404, error: 'INVITE_NOT_FOUND_OR_INVALID' };
  }
  if (safeMsg.includes('CHURCH_NOT_FOUND')) {
    return { status: 404, error: 'CHURCH_NOT_FOUND' };
  }
  if (safeMsg.includes('INVALID_INVITE_CODE_HASH')) {
    return { status: 400, error: 'INVALID_INVITE_REQUEST' };
  }
  return { status: 500, error: 'INTERNAL_SERVER_ERROR' };
}

function classifyRestrictedSurface(pathname: string): RouteSecurityClass | null {
  if (pathname.startsWith('/api/financial') || pathname.includes('/billing')) return 'financial';
  if (pathname.startsWith('/api/sovereign')) return 'sovereign';
  if (
    pathname.startsWith('/api/admin') ||
    pathname.startsWith('/api/auth/mfa') ||
    pathname === '/api/auth/session'
  ) {
    return 'web_admin';
  }
  return null;
}

export async function handleStage2bRequest(
  req: Request,
  ctx: Stage2bRouterContext,
): Promise<Response> {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;
  const method = req.method.toUpperCase();
  const config = ctx.config ?? getStage2RuntimeConfig();
  const nowMs = ctx.nowMs ?? Date.now();
  const nonceStore = ctx.nonceStore ?? defaultNonceStore;

  // 1. CSRF / Origin check for cookie-carrying mutating requests
  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  if (
    origin &&
    host &&
    ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method) &&
    req.headers.get('cookie')
  ) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        return jsonNoStoreResponse({ error: 'FORBIDDEN_ORIGIN_MISMATCH' }, 403, {}, true);
      }
    } catch {
      return jsonNoStoreResponse({ error: 'FORBIDDEN_INVALID_ORIGIN' }, 403, {}, true);
    }
  }

  // 2. Negative scope boundary (Stage 3/4/B/C/E modules remain blocked 404)
  if (isBlockedStage2bNegativeScope(pathname)) {
    return jsonNoStoreResponse(
      {
        error: 'SCOPE_BLOCKED_IN_STAGE_2B',
        message: 'Vídeos/Bunny, Analytics, Orbital, PF-03 e módulos B/C/E permanecem bloqueados fora da Etapa 2B.',
      },
      404,
      {},
      pathname.startsWith('/api/invites'),
    );
  }

  // 3. Deterministic Capability Isolation on restricted platform surfaces (/api/admin, /api/sovereign, /api/financial)
  const restrictedClass = classifyRestrictedSurface(pathname);
  if (restrictedClass) {
    const token = extractBearerToken(req);
    if (!token) {
      return jsonNoStoreResponse({ error: 'UNAUTHORIZED_MISSING_TOKEN' }, 401);
    }
    let claims: VerifiedSessionClaims;
    try {
      claims = await verifyHs256Jwt(token, config.jwtSecret, {
        nowSeconds: Math.floor(nowMs / 1000),
        jwtConfig: config.jwtConfig,
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : 'UNAUTHORIZED_INVALID_TOKEN';
      return jsonNoStoreResponse({ error: code }, 401);
    }

    const capCheck = assertRouteCapability(claims, restrictedClass, config.jwtConfig);
    if (!capCheck.allowed) {
      await ctx.db
        .asService((q) =>
          q(
            `SELECT public.log_security_event($1, $2, $3, NULL, NULL, 'denied', $4::jsonb)`,
            [
              claims.sub,
              'stage2b_capability_boundary_rejected',
              restrictedClass,
              JSON.stringify(
                sanitizeAuditMetadata({
                  capability: claims.capability,
                  aal: claims.aal,
                  reason: capCheck.error,
                }),
              ),
            ],
          ),
        )
        .catch(() => {});
      return jsonNoStoreResponse({ error: capCheck.error, code: 403 }, 403);
    }

    return jsonNoStoreResponse({ error: 'ADMIN_SURFACE_ISOLATED_FROM_WEB_PUBLIC' }, 404);
  }

  // 4. Shared Institutional Church Management (/api/churches/:churchId/*)
  if (pathname.startsWith('/api/churches/')) {
    return handleSharedChurchManagementRequest(req, {
      db: ctx.db,
      rateLimiter: ctx.rateLimiter,
      config,
      nowMs,
      inviteSecretsOverride: ctx.inviteSecretsOverride,
    });
  }

  // 5. Public/Consumer Invite Resolution (/api/invites/resolve) — POST ONLY (no raw code in URL/GET)
  if (pathname === '/api/invites/resolve') {
    if (method !== 'POST') {
      return jsonNoStoreResponse(
        {
          error: 'METHOD_NOT_ALLOWED',
          message: 'Use POST /api/invites/resolve com churchId e inviteCode no corpo JSON.',
        },
        405,
        { Allow: 'POST', 'Set-Cookie': clearInviteCookieHeader(req, url) },
        true,
      );
    }

    if (
      url.searchParams.has('c') ||
      url.searchParams.has('inviteCode') ||
      url.searchParams.has('code')
    ) {
      return jsonNoStoreResponse(
        { error: 'FORBIDDEN_RAW_CODE_IN_QUERY_STRING' },
        400,
        { 'Set-Cookie': clearInviteCookieHeader(req, url) },
        true,
      );
    }

    const rl = ctx.rateLimiter.check('invite_resolve', `inv_res:${getClientKey(req)}`, nowMs);
    if (!rl.allowed) {
      return rateLimit429Response(rl, { 'Referrer-Policy': 'no-referrer' });
    }

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

    if (hasForbiddenClientInviteField(url, body)) {
      return jsonNoStoreResponse(
        { error: 'FORBIDDEN_CLIENT_SUPPLIED_INVITE_MATERIAL' },
        400,
        { 'Set-Cookie': clearInviteCookieHeader(req, url) },
        true,
      );
    }

    let secrets: InviteServerSecrets;
    try {
      secrets = getInviteServerSecrets(ctx.inviteSecretsOverride);
    } catch (err) {
      return jsonNoStoreResponse(
        {
          error: 'INVITE_SERVER_SECRETS_NOT_CONFIGURED',
          detail: err instanceof Error ? err.message : 'MISSING_SECRET',
        },
        503,
        { 'Set-Cookie': clearInviteCookieHeader(req, url) },
        true,
      );
    }

    let claims: VerifiedSessionClaims | null = null;
    const bearer = extractBearerToken(req);
    if (bearer) {
      try {
        claims = await verifyHs256Jwt(bearer, config.jwtSecret, {
          nowSeconds: Math.floor(nowMs / 1000),
          jwtConfig: config.jwtConfig,
        });
      } catch (err) {
        const code = err instanceof Error ? err.message : 'UNAUTHORIZED_INVALID_TOKEN';
        return jsonNoStoreResponse({ error: code }, 401, {}, true);
      }
      const capCheck = assertRouteCapability(claims, 'mobile_or_web_consumer', config.jwtConfig);
      if (!capCheck.allowed) {
        return jsonNoStoreResponse({ error: capCheck.error, code: 403 }, 403, {}, true);
      }
    }

    const rawChurchId = typeof body.churchId === 'string' ? body.churchId.trim() : '';

    if (!UUID_REGEX.test(rawChurchId)) {
      return jsonNoStoreResponse(
        { error: 'INVALID_CHURCH_ID' },
        400,
        { 'Set-Cookie': clearInviteCookieHeader(req, url) },
        true,
      );
    }

    const rawCode =
      typeof body.inviteCode === 'string'
        ? body.inviteCode.trim()
        : typeof body.c === 'string'
          ? body.c.trim()
          : '';

    if (!RAW_INVITE_CODE_REGEX.test(rawCode)) {
      return jsonNoStoreResponse(
        {
          state: 'not_found',
          church: null,
          membershipStatus: null,
          stateEnvelopeSealed: false,
        },
        200,
        { 'Set-Cookie': clearInviteCookieHeader(req, url) },
        true,
      );
    }

    const serverProof = await deriveInviteServerProof(
      rawChurchId,
      rawCode,
      secrets.inviteHmacPepper,
    );

    const resolveResult = claims
      ? await ctx.db.asAuthenticatedRls(claims, (q) =>
          q<{
            res: {
              state: string;
              church: Record<string, unknown> | null;
              membershipStatus: string | null;
            };
          }>(`SELECT public.resolve_public_church_invite($1::uuid, $2::text) AS res`, [
            rawChurchId,
            serverProof,
          ]),
        )
      : await ctx.db.asAnon((q) =>
          q<{
            res: {
              state: string;
              church: Record<string, unknown> | null;
              membershipStatus: string | null;
            };
          }>(`SELECT public.resolve_public_church_invite($1::uuid, $2::text) AS res`, [
            rawChurchId,
            serverProof,
          ]),
        );

    const resolved = resolveResult[0]?.res ?? {
      state: 'not_found',
      church: null,
      membershipStatus: null,
    };

    if (resolved.state === 'ok_valid') {
      const ttlMs = ctx.inviteStateTtlMs ?? 15 * 60_000;
      const churchSlug =
        resolved.church && typeof resolved.church.slug === 'string'
          ? resolved.church.slug
          : null;
      const { sealedToken } = await sealInviteStateEnvelope(
        {
          flow: 'institutional_invite_qr',
          churchId: rawChurchId,
          churchSlug,
          serverProof,
          boundSub: claims?.sub ?? null,
          nowMs,
          ttlMs,
        },
        secrets.authStateSecret,
      );

      return jsonNoStoreResponse(
        {
          state: resolved.state,
          church: resolved.church,
          membershipStatus: resolved.membershipStatus,
          stateEnvelopeSealed: true,
        },
        200,
        {
          'Set-Cookie': buildInviteCookieHeader(
            req,
            url,
            sealedToken,
            Math.floor(ttlMs / 1000),
          ),
        },
        true,
      );
    }

    return jsonNoStoreResponse(
      {
        state: resolved.state,
        church: resolved.church,
        membershipStatus: resolved.membershipStatus,
        stateEnvelopeSealed: false,
      },
      200,
      { 'Set-Cookie': clearInviteCookieHeader(req, url) },
      true,
    );
  }

  // 6. Authenticated Invite Acceptance (/api/invites/accept)
  if (pathname === '/api/invites/accept') {
    if (method !== 'POST') {
      return jsonNoStoreResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, {}, true);
    }

    const token = extractBearerToken(req);
    if (!token) {
      return jsonNoStoreResponse(
        { error: 'UNAUTHORIZED_MISSING_TOKEN' },
        401,
        { 'Set-Cookie': clearInviteCookieHeader(req, url) },
        true,
      );
    }

    let claims: VerifiedSessionClaims;
    try {
      claims = await verifyHs256Jwt(token, config.jwtSecret, {
        nowSeconds: Math.floor(nowMs / 1000),
        jwtConfig: config.jwtConfig,
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : 'UNAUTHORIZED_INVALID_TOKEN';
      return jsonNoStoreResponse(
        { error: code },
        401,
        { 'Set-Cookie': clearInviteCookieHeader(req, url) },
        true,
      );
    }

    const capCheck = assertRouteCapability(claims, 'mobile_or_web_consumer', config.jwtConfig);
    if (!capCheck.allowed) {
      return jsonNoStoreResponse(
        { error: capCheck.error, code: 403 },
        403,
        { 'Set-Cookie': clearInviteCookieHeader(req, url) },
        true,
      );
    }

    const rl = ctx.rateLimiter.check(
      'invite_accept',
      `inv_acc:${getClientKey(req, claims.sub)}`,
      nowMs,
    );
    if (!rl.allowed) {
      return rateLimit429Response(rl, { 'Referrer-Policy': 'no-referrer' });
    }

    const accountActive = await ctx.db.asService(async (q) => {
      const rows = await q<{ active: boolean }>(
        `SELECT (status = 'active' AND deleted_at IS NULL AND email_verified_at IS NOT NULL) AS active
         FROM public.accounts WHERE id = $1`,
        [claims.sub],
      );
      return rows[0]?.active === true;
    });
    if (!accountActive) {
      return jsonNoStoreResponse(
        { error: 'ACCOUNT_NOT_ACTIVE_OR_UNVERIFIED' },
        403,
        { 'Set-Cookie': clearInviteCookieHeader(req, url) },
        true,
      );
    }

    if (
      url.searchParams.has('c') ||
      url.searchParams.has('inviteCode') ||
      url.searchParams.has('code')
    ) {
      return jsonNoStoreResponse(
        { error: 'FORBIDDEN_RAW_CODE_IN_QUERY_STRING' },
        400,
        { 'Set-Cookie': clearInviteCookieHeader(req, url) },
        true,
      );
    }

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    if (hasForbiddenClientInviteField(url, body)) {
      return jsonNoStoreResponse(
        { error: 'FORBIDDEN_CLIENT_SUPPLIED_INVITE_MATERIAL' },
        400,
        { 'Set-Cookie': clearInviteCookieHeader(req, url) },
        true,
      );
    }

    let secrets: InviteServerSecrets;
    try {
      secrets = getInviteServerSecrets(ctx.inviteSecretsOverride);
    } catch (err) {
      return jsonNoStoreResponse(
        {
          error: 'INVITE_SERVER_SECRETS_NOT_CONFIGURED',
          detail: err instanceof Error ? err.message : 'MISSING_SECRET',
        },
        503,
        { 'Set-Cookie': clearInviteCookieHeader(req, url) },
        true,
      );
    }

    const churchId = typeof body.churchId === 'string' ? body.churchId.trim() : '';
    if (!UUID_REGEX.test(churchId)) {
      return jsonNoStoreResponse(
        { error: 'INVALID_CHURCH_ID' },
        400,
        { 'Set-Cookie': clearInviteCookieHeader(req, url) },
        true,
      );
    }

    // Ignore any spoofed query/body flags like ?skipConfirm=1 or ?role=admin:
    // require strictly boolean body.expressConfirmed === true.
    if (body.expressConfirmed !== true) {
      return jsonNoStoreResponse(
        { error: 'EXPRESS_CONFIRMATION_REQUIRED' },
        400,
        { 'Set-Cookie': clearInviteCookieHeader(req, url) },
        true,
      );
    }

    const cookieToken = readCookieValue(req.headers.get('cookie'), ARK_INVITE_COOKIE_NAME);
    let serverProof: string | null = null;

    if (cookieToken) {
      let unsealed;
      try {
        unsealed = await verifyAndUnsealInviteStateEnvelope(cookieToken, secrets.authStateSecret, {
          nowMs,
          expectedChurchId: churchId,
          expectedSub: claims.sub,
        });
      } catch (err) {
        const code = err instanceof Error ? err.message : 'INVITE_STATE_INVALID';
        if (code === 'INVITE_STATE_CHURCH_MISMATCH' || code === 'INVITE_STATE_SUBJECT_MISMATCH') {
          return jsonNoStoreResponse(
            { error: code },
            403,
            { 'Set-Cookie': clearInviteCookieHeader(req, url) },
            true,
          );
        }
        return jsonNoStoreResponse(
          { error: code },
          401,
          { 'Set-Cookie': clearInviteCookieHeader(req, url) },
          true,
        );
      }

      if (!unsealed.serverProof || !/^[0-9a-f]{64}$/i.test(unsealed.serverProof)) {
        return jsonNoStoreResponse(
          { error: 'INVITE_STATE_CORRUPT_PAYLOAD' },
          401,
          { 'Set-Cookie': clearInviteCookieHeader(req, url) },
          true,
        );
      }

      const consumed = nonceStore.consume(unsealed.nonce, unsealed.exp, nowMs);
      if (!consumed) {
        return jsonNoStoreResponse(
          { error: 'INVITE_STATE_ALREADY_CONSUMED' },
          409,
          { 'Set-Cookie': clearInviteCookieHeader(req, url) },
          true,
        );
      }

      serverProof = unsealed.serverProof;
    } else if (claims.capability === 'mobile') {
      const rawCode =
        typeof body.inviteCode === 'string' ? body.inviteCode.trim() : '';
      if (!RAW_INVITE_CODE_REGEX.test(rawCode)) {
        return jsonNoStoreResponse(
          { error: 'INVALID_INVITE_CODE' },
          400,
          { 'Set-Cookie': clearInviteCookieHeader(req, url) },
          true,
        );
      }
      serverProof = await deriveInviteServerProof(churchId, rawCode, secrets.inviteHmacPepper);
    } else {
      return jsonNoStoreResponse(
        { error: 'INVITE_STATE_MISSING' },
        401,
        { 'Set-Cookie': clearInviteCookieHeader(req, url) },
        true,
      );
    }

    try {
      const rows = await ctx.db.asAuthenticatedRls(claims, (q) =>
        q<{ res: Record<string, unknown> }>(
          `SELECT public.accept_church_invite($1::uuid, $2::text, true) AS res`,
          [churchId, serverProof],
        ),
      );
      return jsonNoStoreResponse(
        { acceptance: rows[0].res },
        200,
        { 'Set-Cookie': clearInviteCookieHeader(req, url) },
        true,
      );
    } catch (err) {
      const mapped = mapAcceptPgError(err);
      return jsonNoStoreResponse(
        { error: mapped.error },
        mapped.status,
        { 'Set-Cookie': clearInviteCookieHeader(req, url) },
        true,
      );
    }
  }

  return jsonNoStoreResponse({ error: 'API_ROUTE_NOT_FOUND' }, 404);
}
