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
  verifyAndUnsealOAuthStateEnvelope,
  verifyHs256Jwt,
  type InviteServerSecrets,
  type RouteSecurityClass,
  type VerifiedSessionClaims,
} from '../../../supabase/functions/_shared/security.ts';
import {
  ARK_CONSUMER_SESSION_COOKIE_NAME,
  ARK_OAUTH_STATE_COOKIE_NAME,
  ARK_ORIGIN_COOKIE_NAME,
  SupabaseGoTrueAuthConsumerAdapter,
  consumeOriginContextEnvelope,
  createAuthConsumerAdapter,
  parseOriginInput,
  resolveConsumerAuthRuntime,
  sealOriginContextEnvelope,
  validateOriginAgainstDb,
  type SupabaseGoTrueAdapterOptions,
} from './authConsumerAdapter.ts';
import { getStage2RuntimeConfig, type Stage2RuntimeConfig } from '../stage2/crypto.ts';
import type { Stage2Db } from '../stage2/db.ts';
import {
  handleSharedChurchManagementRequest,
  jsonNoStoreResponse,
} from '../shared/churchManagementHandlers.ts';
import { handleConsumerHubRequest } from './consumerHubHandlers.ts';

export const ARK_INVITE_COOKIE_NAME = 'ark_invite_ctx';
export { ARK_CONSUMER_SESSION_COOKIE_NAME, ARK_OAUTH_STATE_COOKIE_NAME, ARK_ORIGIN_COOKIE_NAME };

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

export function getSharedStage2bNonceStore(): InviteStateNonceStore {
  return defaultNonceStore;
}

export interface Stage2bRouterContext {
  db: Stage2Db;
  rateLimiter: SlidingWindowRateLimiter;
  nonceStore?: InviteStateNonceStore;
  config?: Stage2RuntimeConfig;
  nowMs?: number;
  inviteSecretsOverride?: Partial<InviteServerSecrets>;
  inviteStateTtlMs?: number;
  preferRemoteGoTrue?: boolean;
  consumerAuthMode?: 'isolated_pglite' | 'supabase_gotrue';
  nodeEnvOverride?: string;
  goTrueOptions?: SupabaseGoTrueAdapterOptions;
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

async function resolveOptionalConsumerSessionClaims(
  req: Request,
  config: Stage2RuntimeConfig,
  nowMs: number,
): Promise<
  | { ok: true; claims: VerifiedSessionClaims | null }
  | { ok: false; status: 401 | 403; error: string }
> {
  const bearer = extractBearerToken(req);
  const cookieToken = !bearer
    ? readCookieValue(req.headers.get('cookie'), ARK_CONSUMER_SESSION_COOKIE_NAME)
    : null;
  const token = bearer ?? cookieToken;
  if (!token) {
    return { ok: true, claims: null };
  }

  let claims: VerifiedSessionClaims;
  try {
    claims = await verifyHs256Jwt(token, config.jwtSecret, {
      nowSeconds: Math.floor(nowMs / 1000),
      jwtConfig: config.jwtConfig,
    });
  } catch (err) {
    if (!bearer && cookieToken) {
      // Stale/expired browser cookie should degrade gracefully when resolving anonymous view
      return { ok: true, claims: null };
    }
    const code = err instanceof Error ? err.message : 'UNAUTHORIZED_INVALID_TOKEN';
    return { ok: false, status: 401, error: code };
  }

  if (!bearer && cookieToken && claims.capability !== 'web_consumer') {
    return { ok: false, status: 403, error: 'FORBIDDEN_CAPABILITY' };
  }

  const capCheck = assertRouteCapability(claims, 'mobile_or_web_consumer', config.jwtConfig);
  if (!capCheck.allowed) {
    return { ok: false, status: 403, error: capCheck.error };
  }

  return { ok: true, claims };
}

function mapManualMembershipPgError(err: unknown): { status: number; error: string } {
  const safeMsg = redactInviteSecrets(err instanceof Error ? err.message : String(err));
  if (safeMsg.includes('ACCOUNT_NOT_ACTIVE_OR_UNVERIFIED')) {
    return { status: 403, error: 'ACCOUNT_NOT_ACTIVE_OR_UNVERIFIED' };
  }
  if (safeMsg.includes('MEMBERSHIP_BLOCKED')) {
    return { status: 403, error: 'MEMBERSHIP_BLOCKED' };
  }
  if (safeMsg.includes('MEMBERSHIP_ALREADY_ACTIVE')) {
    return { status: 409, error: 'MEMBERSHIP_ALREADY_ACTIVE' };
  }
  if (safeMsg.includes('MEMBERSHIP_ALREADY_PENDING')) {
    return { status: 409, error: 'MEMBERSHIP_ALREADY_PENDING' };
  }
  if (safeMsg.includes('CHURCH_NOT_ACCEPTING_MEMBERSHIPS')) {
    return { status: 409, error: 'CHURCH_NOT_ACCEPTING_MEMBERSHIPS' };
  }
  if (safeMsg.includes('CHURCH_UNAVAILABLE_FOR_MEMBERSHIP')) {
    return { status: 404, error: 'CHURCH_UNAVAILABLE_FOR_MEMBERSHIP' };
  }
  return { status: 500, error: 'INTERNAL_SERVER_ERROR' };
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
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || url.host;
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

  // 3B. Manual Membership Request (Fluxo 6B — ADR-002 Rev.1 §4: /api/churches/:churchId/request-membership)
  const manualRequestMatch = /^\/api\/churches\/([^/]+)\/request-membership$/.exec(pathname);
  if (manualRequestMatch) {
    if (method !== 'POST') {
      return jsonNoStoreResponse(
        { error: 'METHOD_NOT_ALLOWED' },
        405,
        { Allow: 'POST', 'X-Robots-Tag': 'noindex, nofollow' },
        true,
      );
    }

    const churchId = manualRequestMatch[1];
    if (!UUID_REGEX.test(churchId)) {
      return jsonNoStoreResponse({ error: 'INVALID_CHURCH_ID' }, 400, {}, true);
    }

    const bearer = extractBearerToken(req);
    const cookieToken = !bearer
      ? readCookieValue(req.headers.get('cookie'), ARK_CONSUMER_SESSION_COOKIE_NAME)
      : null;
    const token = bearer ?? cookieToken;
    if (!token) {
      return jsonNoStoreResponse({ error: 'UNAUTHORIZED_MISSING_TOKEN' }, 401, {}, true);
    }

    let claims: VerifiedSessionClaims;
    try {
      claims = await verifyHs256Jwt(token, config.jwtSecret, {
        nowSeconds: Math.floor(nowMs / 1000),
        jwtConfig: config.jwtConfig,
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : 'UNAUTHORIZED_INVALID_TOKEN';
      return jsonNoStoreResponse({ error: code }, 401, {}, true);
    }

    if (!bearer && cookieToken && claims.capability !== 'web_consumer') {
      return jsonNoStoreResponse({ error: 'FORBIDDEN_CAPABILITY' }, 403, {}, true);
    }

    const capCheck = assertRouteCapability(claims, 'mobile_or_web_consumer', config.jwtConfig);
    if (!capCheck.allowed) {
      return jsonNoStoreResponse({ error: capCheck.error, code: 403 }, 403, {}, true);
    }

    const rl = ctx.rateLimiter.check(
      'membership_request',
      `mem_req:${getClientKey(req, claims.sub)}`,
      nowMs,
    );
    if (!rl.allowed) {
      return rateLimit429Response(rl, { 'Referrer-Policy': 'no-referrer' });
    }

    try {
      const rows = await ctx.db.asAuthenticatedRls(claims, (q) =>
        q<{ id: string }>(`SELECT public.request_church_membership($1::uuid)::text AS id`, [
          churchId,
        ]),
      );
      return jsonNoStoreResponse(
        {
          ok: true,
          membershipId: rows[0]?.id,
          churchId,
          status: 'pending',
          source: 'manual_request',
        },
        201,
        { 'X-Robots-Tag': 'noindex, nofollow' },
        true,
      );
    } catch (err) {
      const mapped = mapManualMembershipPgError(err);
      return jsonNoStoreResponse(
        { error: mapped.error },
        mapped.status,
        { 'X-Robots-Tag': 'noindex, nofollow' },
        true,
      );
    }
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

    const sessionResolution = await resolveOptionalConsumerSessionClaims(req, config, nowMs);
    if (!sessionResolution.ok) {
      return jsonNoStoreResponse(
        { error: sessionResolution.error, ...(sessionResolution.status === 403 ? { code: 403 } : {}) },
        sessionResolution.status,
        {},
        true,
      );
    }
    const claims = sessionResolution.claims;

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

    const bearer = extractBearerToken(req);
    const cookieSession = !bearer
      ? readCookieValue(req.headers.get('cookie'), ARK_CONSUMER_SESSION_COOKIE_NAME)
      : null;
    const token = bearer ?? cookieSession;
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

    if (!bearer && cookieSession && claims.capability !== 'web_consumer') {
      return jsonNoStoreResponse(
        { error: 'FORBIDDEN_CAPABILITY', code: 403 },
        403,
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

  // 6B. Safe Invite Session State Inspection (/api/invites/session-state?churchId=<uuid>)
  // Allows /i/[churchId] post-auth return (? or clean URL) to read church + sealed invite
  // readiness without consuming the single-use confirmation nonce or exposing raw codes.
  if (pathname === '/api/invites/session-state') {
    if (method !== 'GET') {
      return jsonNoStoreResponse(
        { error: 'METHOD_NOT_ALLOWED' },
        405,
        { Allow: 'GET', 'X-Robots-Tag': 'noindex, nofollow' },
        true,
      );
    }

    if (hasRawInviteCodeQueryParam(url) || url.searchParams.has('code')) {
      return jsonNoStoreResponse(
        { error: 'FORBIDDEN_RAW_CODE_IN_QUERY_STRING' },
        400,
        { 'X-Robots-Tag': 'noindex, nofollow' },
        true,
      );
    }

    const churchId = (url.searchParams.get('churchId') ?? '').trim();
    if (!UUID_REGEX.test(churchId)) {
      return jsonNoStoreResponse(
        { error: 'INVALID_CHURCH_ID' },
        400,
        { 'X-Robots-Tag': 'noindex, nofollow' },
        true,
      );
    }

    const sessionRes = await resolveOptionalConsumerSessionClaims(req, config, nowMs);
    if (!sessionRes.ok) {
      return jsonNoStoreResponse(
        { error: sessionRes.error },
        sessionRes.status,
        { 'X-Robots-Tag': 'noindex, nofollow' },
        true,
      );
    }

    let claims = sessionRes.claims;
    if (claims) {
      const accountRows = await ctx.db.asService((q) =>
        q<{ active: boolean }>(
          `SELECT (status = 'active' AND deleted_at IS NULL AND email_verified_at IS NOT NULL) AS active
           FROM public.accounts WHERE id = $1`,
          [claims!.sub],
        ),
      );
      if (accountRows[0]?.active !== true) {
        claims = null;
      }
    }

    const cookieToken = readCookieValue(req.headers.get('cookie'), ARK_INVITE_COOKIE_NAME);
    if (cookieToken) {
      try {
        const secrets = getInviteServerSecrets(ctx.inviteSecretsOverride);
        const unsealed = await verifyAndUnsealInviteStateEnvelope(
          cookieToken,
          secrets.authStateSecret,
          {
            nowMs,
            expectedChurchId: churchId,
            expectedSub: claims?.sub ?? null,
          },
        );
        if (
          unsealed.serverProof &&
          /^[0-9a-f]{64}$/i.test(unsealed.serverProof) &&
          !nonceStore.isConsumed(unsealed.nonce, nowMs)
        ) {
          const resolveResult = claims
            ? await ctx.db.asAuthenticatedRls(claims, (q) =>
                q<{
                  res: {
                    state: string;
                    church: Record<string, unknown> | null;
                    membershipStatus: string | null;
                  };
                }>(`SELECT public.resolve_public_church_invite($1::uuid, $2::text) AS res`, [
                  churchId,
                  unsealed.serverProof,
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
                  churchId,
                  unsealed.serverProof,
                ]),
              );
          const resolved = resolveResult[0]?.res ?? {
            state: 'not_found',
            church: null,
            membershipStatus: null,
          };
          return jsonNoStoreResponse(
            {
              authenticated: Boolean(claims),
              stateEnvelopeSealed: resolved.state === 'ok_valid',
              state: resolved.state,
              church: resolved.church,
              membershipStatus: resolved.membershipStatus,
            },
            200,
            { 'X-Robots-Tag': 'noindex, nofollow' },
            true,
          );
        }
      } catch {
        // Fall through to safe public summary when sealed cookie is absent/expired/invalid
      }
    }

    const churchRows = await ctx.db.asService((q) =>
      q<{
        id: string;
        slug: string;
        name: string;
        denomination: string | null;
        logo_url: string | null;
        city: string | null;
        state_uf: string | null;
        accepting_memberships: boolean;
        verification_status: string;
      }>(
        `SELECT id::text, slug, name, denomination, logo_url, city, state_uf,
                accepting_memberships, verification_status::text
         FROM public.churches
         WHERE id = $1::uuid
           AND deleted_at IS NULL
           AND verification_status <> 'rejected'
         LIMIT 1`,
        [churchId],
      ),
    );
    const churchRow = churchRows[0];
    if (!churchRow) {
      return jsonNoStoreResponse(
        {
          authenticated: Boolean(claims),
          stateEnvelopeSealed: false,
          state: 'not_found',
          church: null,
          membershipStatus: null,
        },
        200,
        { 'X-Robots-Tag': 'noindex, nofollow' },
        true,
      );
    }

    let membershipStatus: string | null = null;
    if (claims) {
      const memRows = await ctx.db.asService((q) =>
        q<{ status: string }>(
          `SELECT status::text
           FROM public.church_memberships
           WHERE account_id = $1::uuid
             AND church_id = $2::uuid
             AND deleted_at IS NULL
           ORDER BY CASE WHEN status IN ('active', 'blocked', 'pending') THEN 0 ELSE 1 END,
                    updated_at DESC, created_at DESC
           LIMIT 1`,
          [claims!.sub, churchId],
        ),
      );
      membershipStatus = memRows[0]?.status ?? 'none';
    }

    const fallbackState =
      churchRow.verification_status !== 'verified'
        ? 'church_not_verified'
        : !churchRow.accepting_memberships
          ? 'not_accepting_memberships'
          : 'not_found';

    return jsonNoStoreResponse(
      {
        authenticated: Boolean(claims),
        stateEnvelopeSealed: false,
        state: fallbackState,
        church: {
          id: churchRow.id,
          slug: churchRow.slug,
          name: churchRow.name,
          denomination: churchRow.denomination,
          logoUrl: churchRow.logo_url,
          city: churchRow.city,
          stateUf: churchRow.state_uf,
          acceptingMemberships: churchRow.accepting_memberships,
          verificationStatus: churchRow.verification_status,
        },
        membershipStatus,
      },
      200,
      { 'X-Robots-Tag': 'noindex, nofollow' },
      true,
    );
  }

  // 7. Bloco B6 Consumer Account Hub, Follows, Context & Prayers (/api/consumer/*)
  if (pathname.startsWith('/api/consumer/')) {
    return handleConsumerHubRequest(req, url, {
      db: ctx.db,
      rateLimiter: ctx.rateLimiter,
      config,
      nowMs,
      sessionCookieName: ARK_CONSUMER_SESSION_COOKIE_NAME,
    });
  }

  // 8. Bloco B4 Consumer Auth & Origin Context Endpoints (/api/auth/consumer/*)
  if (pathname.startsWith('/api/auth/consumer/')) {
    return handleConsumerAuthRoute(req, url, pathname, method, {
      ...ctx,
      config,
      nowMs,
      nonceStore,
    });
  }

  return jsonNoStoreResponse({ error: 'API_ROUTE_NOT_FOUND' }, 404);
}

function buildNamedHttpOnlyCookie(
  req: Request,
  url: URL,
  name: string,
  value: string,
  maxAgeSeconds: number,
): string {
  const secureFlag = isHttpsRequest(req, url) ? '; Secure' : '';
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secureFlag}`;
}

function clearNamedHttpOnlyCookie(req: Request, url: URL, name: string): string {
  return buildNamedHttpOnlyCookie(req, url, name, '', 0);
}

function jsonConsumerAuthResponse(
  body: unknown,
  status: number,
  opts: { cookies?: string[]; headers?: Record<string, string> } = {},
): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    Pragma: 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
  });
  if (opts.headers) {
    for (const [k, v] of Object.entries(opts.headers)) {
      headers.set(k, v);
    }
  }
  for (const cookie of opts.cookies ?? []) {
    headers.append('Set-Cookie', cookie);
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function redirectConsumerAuthResponse(
  relativeLocation: string,
  opts: { cookies?: string[] } = {},
): Response {
  // Defense-in-depth invariant: Location MUST be strictly relative starting with single '/'
  const safeLoc =
    relativeLocation.startsWith('/') &&
    !relativeLocation.startsWith('//') &&
    !relativeLocation.includes('://') &&
    !/[\r\n\0\\]/.test(relativeLocation)
      ? relativeLocation
      : '/';

  const headers = new Headers({
    Location: safeLoc,
    'Cache-Control': 'no-store',
    Pragma: 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
  });
  for (const cookie of opts.cookies ?? []) {
    headers.append('Set-Cookie', cookie);
  }
  return new Response(null, { status: 303, headers });
}

function hasRawInviteCodeQueryParam(url: URL): boolean {
  return (
    url.searchParams.has('c') ||
    url.searchParams.has('inviteCode') ||
    url.searchParams.has('invite_code')
  );
}

async function resolveAndSealOptionalOrigin(params: {
  req: Request;
  url: URL;
  body: Record<string, unknown>;
  ctx: Stage2bRouterContext & {
    config: Stage2RuntimeConfig;
    nowMs: number;
    nonceStore: InviteStateNonceStore;
  };
  boundSub?: string | null;
}): Promise<
  | {
      ok: true;
      originSealed: boolean;
      cookieHeader?: string;
      safeRedirectPath: string;
      church: {
        id: string;
        slug: string;
        name: string;
        verificationStatus: 'verified' | 'pending';
      } | null;
    }
  | {
      ok: false;
      status: number;
      error: string;
      cookies: string[];
    }
> {
  const { req, url, body, ctx } = params;
  const rawOrigin = typeof body.origin === 'string' ? body.origin : undefined;
  const rawChurchId = typeof body.churchId === 'string' ? body.churchId : undefined;
  const rawChurchSlug = typeof body.churchSlug === 'string' ? body.churchSlug : undefined;

  if (rawOrigin === undefined && rawChurchId === undefined && rawChurchSlug === undefined) {
    return { ok: true, originSealed: false, safeRedirectPath: '/', church: null };
  }

  let secrets: InviteServerSecrets;
  try {
    secrets = getInviteServerSecrets(ctx.inviteSecretsOverride);
  } catch (err) {
    return {
      ok: false,
      status: 503,
      error: redactInviteSecrets(
        err instanceof Error ? err.message : 'ARKA_AUTH_STATE_SECRET_NOT_CONFIGURED',
      ),
      cookies: [clearNamedHttpOnlyCookie(req, url, ARK_ORIGIN_COOKIE_NAME)],
    };
  }

  // Optional invite proof bridge strictly from server-sealed HttpOnly ark_invite_ctx cookie
  let bridgedServerProof: string | null = null;
  let bridgedFlow: 'seo_public' | 'institutional_invite_qr' = 'seo_public';
  const inviteCookie = readCookieValue(req.headers.get('cookie'), ARK_INVITE_COOKIE_NAME);
  if (inviteCookie) {
    try {
      const inviteEnvelope = await verifyAndUnsealInviteStateEnvelope(
        inviteCookie,
        secrets.authStateSecret,
        { nowMs: ctx.nowMs },
      );
      if (
        inviteEnvelope.flow === 'institutional_invite_qr' &&
        typeof inviteEnvelope.serverProof === 'string' &&
        /^[0-9a-f]{64}$/i.test(inviteEnvelope.serverProof)
      ) {
        bridgedServerProof = inviteEnvelope.serverProof;
        bridgedFlow = 'institutional_invite_qr';
      }
    } catch {
      bridgedServerProof = null;
    }
  }

  const validation = await validateOriginAgainstDb(ctx.db, {
    originPath: rawOrigin ?? null,
    churchId: rawChurchId ?? null,
    churchSlug: rawChurchSlug ?? null,
    flow: bridgedServerProof ? bridgedFlow : 'seo_public',
    hasValidInviteServerProof: Boolean(bridgedServerProof),
  });

  if (!validation.valid) {
    return {
      ok: false,
      status: 400,
      error: validation.rejectionReason ?? 'INVALID_OR_UNSAFE_ORIGIN',
      cookies: [clearNamedHttpOnlyCookie(req, url, ARK_ORIGIN_COOKIE_NAME)],
    };
  }

  if (!validation.churchId || !validation.churchSlug || !validation.churchName) {
    return {
      ok: true,
      originSealed: false,
      cookieHeader: clearNamedHttpOnlyCookie(req, url, ARK_ORIGIN_COOKIE_NAME),
      safeRedirectPath: '/',
      church: null,
    };
  }

  const ttlMs = ctx.inviteStateTtlMs ?? 15 * 60_000;
  const { sealedToken } = await sealOriginContextEnvelope(
    {
      churchId: validation.churchId,
      churchSlug: validation.churchSlug,
      flow: validation.flow ?? 'seo_public',
      serverProof:
        validation.flow === 'institutional_invite_qr' ? bridgedServerProof : null,
      boundSub: params.boundSub ?? null,
      nowMs: ctx.nowMs,
      ttlMs,
    },
    secrets,
  );

  return {
    ok: true,
    originSealed: true,
    cookieHeader: buildNamedHttpOnlyCookie(
      req,
      url,
      ARK_ORIGIN_COOKIE_NAME,
      sealedToken,
      Math.floor(ttlMs / 1000),
    ),
    safeRedirectPath: validation.safeRedirectPath,
    church: {
      id: validation.churchId,
      slug: validation.churchSlug,
      name: validation.churchName,
      verificationStatus: validation.verificationStatus ?? 'verified',
    },
  };
}

async function handleConsumerAuthRoute(
  req: Request,
  url: URL,
  pathname: string,
  method: string,
  ctx: Stage2bRouterContext & {
    config: Stage2RuntimeConfig;
    nowMs: number;
    nonceStore: InviteStateNonceStore;
  },
): Promise<Response> {
  if (hasRawInviteCodeQueryParam(url) || url.searchParams.has('code') && pathname !== '/api/auth/consumer/callback') {
    return jsonConsumerAuthResponse(
      { error: 'FORBIDDEN_RAW_CODE_IN_QUERY_STRING' },
      400,
      {
        cookies: [
          clearNamedHttpOnlyCookie(req, url, ARK_ORIGIN_COOKIE_NAME),
          clearNamedHttpOnlyCookie(req, url, ARK_INVITE_COOKIE_NAME),
        ],
      },
    );
  }

  if (pathname === '/api/auth/consumer/callback') {
    return handleConsumerAuthCallbackRequest(req, ctx);
  }

  if (pathname === '/api/auth/consumer/origin') {
    if (method === 'GET') {
      const originCookie = readCookieValue(req.headers.get('cookie'), ARK_ORIGIN_COOKIE_NAME);
      if (!originCookie) {
        return jsonConsumerAuthResponse({ present: false, safeRedirectPath: '/' }, 200);
      }
      let secrets: InviteServerSecrets;
      try {
        secrets = getInviteServerSecrets(ctx.inviteSecretsOverride);
      } catch {
        return jsonConsumerAuthResponse(
          { error: 'ORIGIN_STATE_SECRET_NOT_CONFIGURED' },
          503,
        );
      }
      try {
        const envelope = await verifyAndUnsealInviteStateEnvelope(
          originCookie,
          secrets.authStateSecret,
          { nowMs: ctx.nowMs },
        );
        const validation = await validateOriginAgainstDb(ctx.db, {
          churchId: envelope.churchId,
          churchSlug: envelope.churchSlug ?? null,
          flow: envelope.flow,
          hasValidInviteServerProof: Boolean(envelope.serverProof),
        });
        if (!validation.valid || !validation.churchId) {
          return jsonConsumerAuthResponse(
            { present: false, safeRedirectPath: '/' },
            200,
            { cookies: [clearNamedHttpOnlyCookie(req, url, ARK_ORIGIN_COOKIE_NAME)] },
          );
        }
        return jsonConsumerAuthResponse(
          {
            present: true,
            flow: validation.flow,
            safeRedirectPath: validation.safeRedirectPath,
            church: {
              id: validation.churchId,
              slug: validation.churchSlug,
              name: validation.churchName,
              verificationStatus: validation.verificationStatus,
            },
          },
          200,
        );
      } catch {
        return jsonConsumerAuthResponse(
          { present: false, safeRedirectPath: '/' },
          200,
          { cookies: [clearNamedHttpOnlyCookie(req, url, ARK_ORIGIN_COOKIE_NAME)] },
        );
      }
    }

    if (method !== 'POST') {
      return jsonConsumerAuthResponse(
        { error: 'METHOD_NOT_ALLOWED' },
        405,
        { headers: { Allow: 'GET, POST' } },
      );
    }

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    if (hasForbiddenClientInviteField(url, body)) {
      return jsonConsumerAuthResponse(
        { error: 'FORBIDDEN_CLIENT_SUPPLIED_INVITE_MATERIAL' },
        400,
        { cookies: [clearNamedHttpOnlyCookie(req, url, ARK_ORIGIN_COOKIE_NAME)] },
      );
    }

    const resolved = await resolveAndSealOptionalOrigin({ req, url, body, ctx });
    if (!resolved.ok) {
      return jsonConsumerAuthResponse(
        { error: resolved.error, safeRedirectPath: '/' },
        resolved.status,
        { cookies: resolved.cookies },
      );
    }

    return jsonConsumerAuthResponse(
      {
        ok: true,
        valid: true,
        originSealed: resolved.originSealed,
        safeRedirectPath: resolved.safeRedirectPath,
        church: resolved.church,
      },
      200,
      { cookies: resolved.cookieHeader ? [resolved.cookieHeader] : [] },
    );
  }

  if (pathname === '/api/auth/consumer/session') {
    if (method !== 'GET') {
      return jsonConsumerAuthResponse(
        { error: 'METHOD_NOT_ALLOWED' },
        405,
        { headers: { Allow: 'GET' } },
      );
    }
    const bearer = extractBearerToken(req);
    const cookieToken = !bearer
      ? readCookieValue(req.headers.get('cookie'), ARK_CONSUMER_SESSION_COOKIE_NAME)
      : null;
    const token = bearer ?? cookieToken;
    if (!token) {
      return jsonConsumerAuthResponse({ authenticated: false }, 401);
    }
    try {
      const claims = await verifyHs256Jwt(token, ctx.config.jwtSecret, {
        nowSeconds: Math.floor(ctx.nowMs / 1000),
        jwtConfig: ctx.config.jwtConfig,
      });
      const capCheck = assertRouteCapability(
        claims,
        'mobile_or_web_consumer',
        ctx.config.jwtConfig,
      );
      const invalidCookieCap = !bearer && Boolean(cookieToken) && claims.capability !== 'web_consumer';
      if (!capCheck.allowed || invalidCookieCap) {
        return jsonConsumerAuthResponse(
          { authenticated: false, error: 'FORBIDDEN_CAPABILITY' },
          403,
        );
      }
      const rows = await ctx.db.asService(async (q) =>
        q<{
          id: string;
          person_ref: string;
          status: string;
          auth_providers: string[];
          email_verified_at: string | null;
          deleted_at: string | null;
        }>(
          `SELECT id::text, person_ref::text, status::text, auth_providers,
                  email_verified_at::text, deleted_at::text
           FROM public.accounts WHERE id = $1::uuid LIMIT 1`,
          [claims.sub],
        ),
      );
      const account = rows[0];
      if (
        !account ||
        account.deleted_at !== null ||
        account.status !== 'active' ||
        !account.email_verified_at
      ) {
        return jsonConsumerAuthResponse(
          { authenticated: false, error: 'ACCOUNT_NOT_ACTIVE_OR_UNVERIFIED' },
          401,
        );
      }
      return jsonConsumerAuthResponse(
        {
          authenticated: true,
          capability: claims.capability,
          aud: claims.aud,
          aal: claims.aal,
          account: {
            id: account.id,
            personRef: account.person_ref,
            status: account.status,
            authProviders: account.auth_providers,
          },
        },
        200,
      );
    } catch {
      return jsonConsumerAuthResponse(
        { authenticated: false, error: 'UNAUTHORIZED_INVALID_TOKEN' },
        401,
      );
    }
  }

  if (pathname === '/api/auth/consumer/logout') {
    if (method !== 'POST') {
      return jsonConsumerAuthResponse(
        { error: 'METHOD_NOT_ALLOWED' },
        405,
        { headers: { Allow: 'POST' } },
      );
    }
    return jsonConsumerAuthResponse(
      { ok: true, message: 'Sessão encerrada com segurança.' },
      200,
      {
        cookies: [
          clearNamedHttpOnlyCookie(req, url, ARK_CONSUMER_SESSION_COOKIE_NAME),
          clearNamedHttpOnlyCookie(req, url, ARK_ORIGIN_COOKIE_NAME),
          clearNamedHttpOnlyCookie(req, url, ARK_INVITE_COOKIE_NAME),
        ],
      },
    );
  }

  if (method !== 'POST') {
    return jsonConsumerAuthResponse(
      { error: 'METHOD_NOT_ALLOWED' },
      405,
      { headers: { Allow: 'POST' } },
    );
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (hasForbiddenClientInviteField(url, body)) {
    return jsonConsumerAuthResponse(
      { error: 'FORBIDDEN_CLIENT_SUPPLIED_INVITE_MATERIAL' },
      400,
      { cookies: [clearNamedHttpOnlyCookie(req, url, ARK_ORIGIN_COOKIE_NAME)] },
    );
  }

  const authRuntime = resolveConsumerAuthRuntime({
    nodeEnv: ctx.nodeEnvOverride,
    requestedMode: ctx.consumerAuthMode,
    preferRemoteGoTrue: ctx.preferRemoteGoTrue,
    goTrueOptions: ctx.goTrueOptions,
  });

  if (authRuntime.sandboxForbiddenInProduction) {
    return jsonConsumerAuthResponse(
      {
        ok: false,
        error: 'SANDBOX_FORBIDDEN_IN_PRODUCTION',
        message: 'Modo sandbox isolado é estritamente proibido em ambiente de produção.',
      },
      503,
    );
  }

  const adapter = createAuthConsumerAdapter({
    db: ctx.db,
    config: ctx.config,
    preferRemoteGoTrue: ctx.preferRemoteGoTrue,
    requestedMode: ctx.consumerAuthMode,
    nodeEnvOverride: ctx.nodeEnvOverride,
    goTrueOptions: ctx.goTrueOptions,
  });

  if (pathname === '/api/auth/consumer/recover') {
    const emailRaw = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const ipLimit = ctx.rateLimiter.check('auth_recovery', `rec_ip:${getClientKey(req)}`, ctx.nowMs);
    if (!ipLimit.allowed) {
      return rateLimit429Response(ipLimit, {
        'Referrer-Policy': 'no-referrer',
        'X-Robots-Tag': 'noindex, nofollow',
      });
    }
    if (emailRaw) {
      const targetLimit = ctx.rateLimiter.check(
        'auth_recovery',
        `rec_target:${emailRaw}`,
        ctx.nowMs,
      );
      if (!targetLimit.allowed) {
        return rateLimit429Response(targetLimit, {
          'Referrer-Policy': 'no-referrer',
          'X-Robots-Tag': 'noindex, nofollow',
        });
      }
    }

    const result = await adapter.requestRecovery({
      email: typeof body.email === 'string' ? body.email : '',
      nowMs: ctx.nowMs,
    });

    if (!result.ok) {
      return jsonConsumerAuthResponse(
        { error: result.error, message: result.message },
        result.status,
      );
    }

    // Strict anti-enumeration HTTP payload (never exposes internalReason)
    return jsonConsumerAuthResponse(
      { ok: true, message: result.message },
      result.status,
    );
  }

  const isMobileChannel = body.clientChannel === 'mobile';
  const targetCapability: 'mobile' | 'web_consumer' = isMobileChannel ? 'mobile' : 'web_consumer';

  if (pathname === '/api/auth/consumer/verify-email') {
    if (authRuntime.mode !== 'isolated_pglite' || !authRuntime.sandboxAllowed) {
      return jsonConsumerAuthResponse(
        {
          ok: false,
          error: 'SANDBOX_VERIFY_FORBIDDEN_IN_PRODUCTION',
          message: 'A confirmação simulada de e-mail é proibida fora do sandbox isolado.',
        },
        403,
      );
    }
    const verificationCode =
      typeof body.verificationCode === 'string' ? body.verificationCode.trim() : '';
    if (!verificationCode) {
      return jsonConsumerAuthResponse(
        { ok: false, error: 'MISSING_VERIFICATION_CODE', message: 'Informe o código de verificação.' },
        400,
      );
    }

    const result = await adapter.confirmEmailVerification({
      verificationCode,
      targetCapability,
      nowMs: ctx.nowMs,
    });

    const cookies: string[] = [];
    if (!isMobileChannel && result.ok && result.accessToken) {
      cookies.push(
        buildNamedHttpOnlyCookie(
          req,
          url,
          ARK_CONSUMER_SESSION_COOKIE_NAME,
          result.accessToken,
          result.expiresInSeconds ?? 3600,
        ),
      );
    }

    return jsonConsumerAuthResponse(
      {
        ok: result.ok,
        mode: result.mode,
        outcome: result.outcome,
        message: result.message,
        ...(result.error ? { error: result.error } : {}),
        ...(result.account ? { account: result.account } : {}),
        ...(isMobileChannel && result.ok && result.accessToken
          ? {
              accessToken: result.accessToken,
              expiresInSeconds: result.expiresInSeconds ?? 3600,
              capability: 'mobile',
            }
          : {}),
      },
      result.status,
      { cookies },
    );
  }

  if (pathname === '/api/auth/consumer/signup') {
    const rl = ctx.rateLimiter.check('auth_signup', `signup:${getClientKey(req)}`, ctx.nowMs);
    if (!rl.allowed) {
      return rateLimit429Response(rl, {
        'Referrer-Policy': 'no-referrer',
        'X-Robots-Tag': 'noindex, nofollow',
      });
    }

    const originResolution = await resolveAndSealOptionalOrigin({ req, url, body, ctx });
    if (!originResolution.ok) {
      return jsonConsumerAuthResponse(
        { error: originResolution.error, safeRedirectPath: '/' },
        originResolution.status,
        { cookies: originResolution.cookies },
      );
    }

    const result = await adapter.signupWithEmail({
      email: typeof body.email === 'string' ? body.email : '',
      password: typeof body.password === 'string' ? body.password : '',
      displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
      requireEmailVerification: body.requireEmailVerification === true,
      targetCapability,
      nowMs: ctx.nowMs,
    });

    const cookies: string[] = [];
    if (!isMobileChannel && originResolution.cookieHeader) {
      cookies.push(originResolution.cookieHeader);
    }
    if (!isMobileChannel && result.ok && result.accessToken) {
      cookies.push(
        buildNamedHttpOnlyCookie(
          req,
          url,
          ARK_CONSUMER_SESSION_COOKIE_NAME,
          result.accessToken,
          result.expiresInSeconds ?? 3600,
        ),
      );
    }

    return jsonConsumerAuthResponse(
      {
        ok: result.ok,
        mode: result.mode,
        outcome: result.outcome,
        message: result.message,
        ...(result.error ? { error: result.error } : {}),
        ...(result.account ? { account: result.account } : {}),
        ...(isMobileChannel && result.ok && result.accessToken
          ? {
              accessToken: result.accessToken,
              expiresInSeconds: result.expiresInSeconds ?? 3600,
              capability: 'mobile',
            }
          : {}),
        ...(result.sandboxVerificationCode
          ? { sandboxVerificationCode: result.sandboxVerificationCode }
          : {}),
        callbackPath:
          result.outcome === 'authenticated' ? '/auth/callback?flow=signup' : null,
      },
      result.status,
      { cookies },
    );
  }

  if (pathname === '/api/auth/consumer/login') {
    const rl = ctx.rateLimiter.check('auth_login', `login:${getClientKey(req)}`, ctx.nowMs);
    if (!rl.allowed) {
      return rateLimit429Response(rl, {
        'Referrer-Policy': 'no-referrer',
        'X-Robots-Tag': 'noindex, nofollow',
      });
    }

    const originResolution = await resolveAndSealOptionalOrigin({ req, url, body, ctx });
    if (!originResolution.ok) {
      return jsonConsumerAuthResponse(
        { error: originResolution.error, safeRedirectPath: '/' },
        originResolution.status,
        { cookies: originResolution.cookies },
      );
    }

    const result = await adapter.loginWithEmail({
      email: typeof body.email === 'string' ? body.email : '',
      password: typeof body.password === 'string' ? body.password : '',
      targetCapability,
      nowMs: ctx.nowMs,
    });

    const cookies: string[] = [];
    if (!isMobileChannel && originResolution.cookieHeader) {
      cookies.push(originResolution.cookieHeader);
    }
    if (!isMobileChannel && result.ok && result.accessToken) {
      cookies.push(
        buildNamedHttpOnlyCookie(
          req,
          url,
          ARK_CONSUMER_SESSION_COOKIE_NAME,
          result.accessToken,
          result.expiresInSeconds ?? 3600,
        ),
      );
    }

    return jsonConsumerAuthResponse(
      {
        ok: result.ok,
        mode: result.mode,
        outcome: result.outcome,
        message: result.message,
        ...(result.error ? { error: result.error } : {}),
        ...(result.account ? { account: result.account } : {}),
        ...(isMobileChannel && result.ok && result.accessToken
          ? {
              accessToken: result.accessToken,
              expiresInSeconds: result.expiresInSeconds ?? 3600,
              capability: 'mobile',
            }
          : {}),
        callbackPath: result.ok ? '/auth/callback?flow=login' : null,
      },
      result.status,
      { cookies },
    );
  }

  if (pathname === '/api/auth/consumer/oauth') {
    const rl = ctx.rateLimiter.check('auth_login', `oauth:${getClientKey(req)}`, ctx.nowMs);
    if (!rl.allowed) {
      return rateLimit429Response(rl, {
        'Referrer-Policy': 'no-referrer',
        'X-Robots-Tag': 'noindex, nofollow',
      });
    }

    // Outside isolated sandbox, NEVER accept client-claimed Google email/emailVerified/providerSubject
    const hasClientSpoofFields =
      body.email !== undefined ||
      body.emailVerified !== undefined ||
      body.email_verified !== undefined ||
      body.providerSubject !== undefined ||
      body.provider_subject !== undefined ||
      body.sub !== undefined ||
      body.user !== undefined ||
      body.action === 'sandbox_google';

    if (authRuntime.mode !== 'isolated_pglite' || !authRuntime.sandboxAllowed) {
      if (hasClientSpoofFields) {
        await ctx.db
          .asService((q) =>
            q(
              `SELECT public.log_security_event(NULL, $1, 'auth_oauth', NULL, NULL, 'denied', $2::jsonb)`,
              [
                'auth_oauth_client_spoof_rejected',
                JSON.stringify(
                  sanitizeAuditMetadata({
                    mode: authRuntime.mode,
                    reason: 'SANDBOX_OAUTH_FORBIDDEN_OUTSIDE_SANDBOX',
                  }),
                ),
              ],
            ),
          )
          .catch(() => {});

        return jsonConsumerAuthResponse(
          {
            ok: false,
            mode: authRuntime.mode,
            error: 'SANDBOX_OAUTH_FORBIDDEN_OUTSIDE_SANDBOX',
            message:
              'A autenticação Google em produção exige fluxo PKCE oficial via GoTrue e rejeita declarações de identidade enviadas pelo navegador.',
          },
          403,
        );
      }

      const originResolution = await resolveAndSealOptionalOrigin({ req, url, body, ctx });
      if (!originResolution.ok) {
        return jsonConsumerAuthResponse(
          { error: originResolution.error, safeRedirectPath: '/' },
          originResolution.status,
          { cookies: originResolution.cookies },
        );
      }

      let secrets: InviteServerSecrets;
      try {
        secrets = getInviteServerSecrets(ctx.inviteSecretsOverride);
      } catch {
        return jsonConsumerAuthResponse(
          {
            ok: false,
            mode: authRuntime.mode,
            error: 'OAUTH_STATE_SECRET_NOT_CONFIGURED',
            message: 'Segredo criptográfico de estado OAuth não configurado no servidor.',
          },
          503,
        );
      }

      const startResult = await (adapter as SupabaseGoTrueAuthConsumerAdapter).startGoogleOAuth({
        authStateSecret: secrets.authStateSecret,
        nowMs: ctx.nowMs,
      });

      const cookies: string[] = [];
      if (originResolution.cookieHeader) {
        cookies.push(originResolution.cookieHeader);
      }
      if (startResult.ok && startResult.sealedOAuthStateToken) {
        cookies.push(
          buildNamedHttpOnlyCookie(
            req,
            url,
            ARK_OAUTH_STATE_COOKIE_NAME,
            startResult.sealedOAuthStateToken,
            600,
          ),
        );
      }

      return jsonConsumerAuthResponse(
        {
          ok: startResult.ok,
          mode: startResult.mode,
          outcome: startResult.outcome,
          message: startResult.message,
          ...(startResult.error ? { error: startResult.error } : {}),
          ...(startResult.authorizeUrl ? { authorizeUrl: startResult.authorizeUrl } : {}),
        },
        startResult.status,
        { cookies },
      );
    }

    // Isolated Sandbox ONLY (NODE_ENV !== 'production' && mode === 'isolated_pglite')
    const originResolution = await resolveAndSealOptionalOrigin({ req, url, body, ctx });
    if (!originResolution.ok) {
      return jsonConsumerAuthResponse(
        { error: originResolution.error, safeRedirectPath: '/' },
        originResolution.status,
        { cookies: originResolution.cookies },
      );
    }

    if (body.action === 'start') {
      return jsonConsumerAuthResponse(
        {
          ok: true,
          mode: 'isolated_pglite',
          outcome: 'redirect_required',
          sandboxSimulation: true,
          message: 'Modo sandbox isolado: utilize o formulário de simulação controlado.',
        },
        200,
        { cookies: originResolution.cookieHeader ? [originResolution.cookieHeader] : [] },
      );
    }

    const result = await adapter.authenticateWithGoogleOAuth({
      email: typeof body.email === 'string' ? body.email : '',
      emailVerified: body.emailVerified === true,
      providerSubject: typeof body.providerSubject === 'string' ? body.providerSubject : '',
      displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
      targetCapability,
      nowMs: ctx.nowMs,
    });

    const cookies: string[] = [];
    if (!isMobileChannel && originResolution.cookieHeader) {
      cookies.push(originResolution.cookieHeader);
    }
    if (!isMobileChannel && result.ok && result.accessToken) {
      cookies.push(
        buildNamedHttpOnlyCookie(
          req,
          url,
          ARK_CONSUMER_SESSION_COOKIE_NAME,
          result.accessToken,
          result.expiresInSeconds ?? 3600,
        ),
      );
    }

    return jsonConsumerAuthResponse(
      {
        ok: result.ok,
        mode: result.mode,
        outcome: result.outcome,
        message: result.message,
        sandboxSimulation: true,
        ...(result.error ? { error: result.error } : {}),
        ...(result.account ? { account: result.account } : {}),
        ...(isMobileChannel && result.ok && result.accessToken
          ? {
              accessToken: result.accessToken,
              expiresInSeconds: result.expiresInSeconds ?? 3600,
              capability: 'mobile',
            }
          : {}),
        callbackPath: result.ok ? '/auth/callback?flow=google' : null,
      },
      result.status,
      { cookies },
    );
  }

  return jsonConsumerAuthResponse({ error: 'API_ROUTE_NOT_FOUND' }, 404);
}

/**
 * Shared Stage 2B Consumer Auth Callback handler (/auth/callback).
 * - Resolves auth mode explicitly (production strictly GoTrue, never PGlite fallback).
 * - Exchanges GoTrue PKCE ?code=&state= against sealed HttpOnly ark_oauth_state (single-use nonce).
 * - Verifies external GoTrue JWT signature + GET /auth/v1/user + 1:1 public.accounts convergence
 *   before issuing ARKA's internal web_consumer session cookie.
 * - Consumes sealed ark_origin_ctx (single-use nonce), re-validates destination
 *   church in PostgreSQL, NEVER creates silent church_memberships, and emits
 *   Referrer-Policy: no-referrer, Cache-Control: no-store, X-Robots-Tag: noindex, nofollow.
 */
export async function handleConsumerAuthCallbackRequest(
  req: Request,
  ctx: Omit<Stage2bRouterContext, 'rateLimiter'> & { rateLimiter?: SlidingWindowRateLimiter },
): Promise<Response> {
  const url = new URL(req.url, 'http://localhost');
  const config = ctx.config ?? getStage2RuntimeConfig();
  const nowMs = ctx.nowMs ?? Date.now();
  const nonceStore = ctx.nonceStore ?? defaultNonceStore;

  const authRuntime = resolveConsumerAuthRuntime({
    nodeEnv: ctx.nodeEnvOverride,
    requestedMode: ctx.consumerAuthMode,
    preferRemoteGoTrue: ctx.preferRemoteGoTrue,
    goTrueOptions: ctx.goTrueOptions,
  });

  if (authRuntime.sandboxForbiddenInProduction) {
    return jsonConsumerAuthResponse(
      {
        error: 'SANDBOX_FORBIDDEN_IN_PRODUCTION',
        safeRedirectPath: '/',
      },
      503,
    );
  }

  // 1. Block raw invite codes in URL query string
  if (hasRawInviteCodeQueryParam(url)) {
    return jsonConsumerAuthResponse(
      { error: 'FORBIDDEN_RAW_CODE_IN_QUERY_STRING', safeRedirectPath: '/' },
      400,
      {
        cookies: [
          clearNamedHttpOnlyCookie(req, url, ARK_ORIGIN_COOKIE_NAME),
          clearNamedHttpOnlyCookie(req, url, ARK_INVITE_COOKIE_NAME),
          clearNamedHttpOnlyCookie(req, url, ARK_OAUTH_STATE_COOKIE_NAME),
        ],
      },
    );
  }

  // 2. Strictly reject any raw Open Redirect attempts in callback query params
  for (const paramName of ['next', 'origin', 'redirectTo', 'redirect_to']) {
    const val = url.searchParams.get(paramName);
    if (val !== null && val.trim() !== '') {
      const parsed = parseOriginInput(val);
      if (parsed.kind === 'blocked') {
        await ctx.db
          .asService((q) =>
            q(
              `SELECT public.log_security_event(NULL, $1, 'auth_callback', NULL, NULL, 'denied', $2::jsonb)`,
              [
                'auth_callback_open_redirect_blocked',
                JSON.stringify(
                  sanitizeAuditMetadata({
                    reason: parsed.rejectionReason ?? 'OPEN_REDIRECT_BLOCKED',
                    param: paramName,
                  }),
                ),
              ],
            ),
          )
          .catch(() => {});

        return jsonConsumerAuthResponse(
          {
            error: parsed.rejectionReason ?? 'OPEN_REDIRECT_BLOCKED',
            safeRedirectPath: '/',
          },
          400,
          {
            cookies: [
              clearNamedHttpOnlyCookie(req, url, ARK_ORIGIN_COOKIE_NAME),
              clearNamedHttpOnlyCookie(req, url, ARK_OAUTH_STATE_COOKIE_NAME),
            ],
          },
        );
      }
    }
  }

  const cookiesToSet: string[] = [];
  let sessionToken =
    extractBearerToken(req) ??
    readCookieValue(req.headers.get('cookie'), ARK_CONSUMER_SESSION_COOKIE_NAME);

  // 3A. Optional isolated sandbox email verification callback (?sandbox_verify=...)
  const sandboxVerifyCode = url.searchParams.get('sandbox_verify');
  if (sandboxVerifyCode !== null) {
    if (authRuntime.mode !== 'isolated_pglite' || !authRuntime.sandboxAllowed) {
      return jsonConsumerAuthResponse(
        { error: 'SANDBOX_VERIFY_FORBIDDEN_IN_PRODUCTION', safeRedirectPath: '/' },
        403,
        {
          cookies: [
            clearNamedHttpOnlyCookie(req, url, ARK_ORIGIN_COOKIE_NAME),
            clearNamedHttpOnlyCookie(req, url, ARK_OAUTH_STATE_COOKIE_NAME),
          ],
        },
      );
    }

    const adapter = createAuthConsumerAdapter({
      db: ctx.db,
      config,
      preferRemoteGoTrue: ctx.preferRemoteGoTrue,
      requestedMode: ctx.consumerAuthMode,
      nodeEnvOverride: ctx.nodeEnvOverride,
      goTrueOptions: ctx.goTrueOptions,
    });
    const verified = await adapter.confirmEmailVerification({
      verificationCode: sandboxVerifyCode,
      nowMs,
    });
    if (!verified.ok || !verified.accessToken) {
      return jsonConsumerAuthResponse(
        { error: verified.error ?? 'INVALID_OR_EXPIRED_VERIFICATION_CODE' },
        verified.status,
        { cookies: [clearNamedHttpOnlyCookie(req, url, ARK_ORIGIN_COOKIE_NAME)] },
      );
    }
    sessionToken = verified.accessToken;
    cookiesToSet.push(
      buildNamedHttpOnlyCookie(
        req,
        url,
        ARK_CONSUMER_SESSION_COOKIE_NAME,
        verified.accessToken,
        verified.expiresInSeconds ?? 3600,
      ),
    );
  }

  // 3B. GoTrue OAuth error query handling (no raw reflection)
  const oauthError = url.searchParams.get('error');
  if (oauthError !== null) {
    return jsonConsumerAuthResponse(
      { error: 'OAUTH_PROVIDER_DENIED_OR_CANCELLED', safeRedirectPath: '/entrar' },
      403,
      {
        cookies: [
          clearNamedHttpOnlyCookie(req, url, ARK_OAUTH_STATE_COOKIE_NAME),
          clearNamedHttpOnlyCookie(req, url, ARK_ORIGIN_COOKIE_NAME),
        ],
      },
    );
  }

  // 3C. GoTrue PKCE authorization code exchange (?code=...&state=...)
  const oauthCode = url.searchParams.get('code');
  const oauthStateParam = url.searchParams.get('state');
  if (oauthCode !== null || oauthStateParam !== null) {
    cookiesToSet.push(clearNamedHttpOnlyCookie(req, url, ARK_OAUTH_STATE_COOKIE_NAME));

    if (authRuntime.mode !== 'supabase_gotrue') {
      return jsonConsumerAuthResponse(
        { error: 'OAUTH_CALLBACK_REQUIRES_GOTRUE_MODE', safeRedirectPath: '/' },
        400,
        {
          cookies: [
            ...cookiesToSet,
            clearNamedHttpOnlyCookie(req, url, ARK_ORIGIN_COOKIE_NAME),
          ],
        },
      );
    }

    const oauthStateCookie = readCookieValue(
      req.headers.get('cookie'),
      ARK_OAUTH_STATE_COOKIE_NAME,
    );
    if (!oauthCode || !oauthStateParam || !oauthStateCookie) {
      return jsonConsumerAuthResponse(
        { error: 'OAUTH_STATE_MISSING_OR_INVALID', safeRedirectPath: '/entrar' },
        400,
        {
          cookies: [
            ...cookiesToSet,
            clearNamedHttpOnlyCookie(req, url, ARK_ORIGIN_COOKIE_NAME),
          ],
        },
      );
    }

    let secrets: InviteServerSecrets;
    try {
      secrets = getInviteServerSecrets(ctx.inviteSecretsOverride);
    } catch {
      return jsonConsumerAuthResponse(
        { error: 'OAUTH_STATE_SECRET_NOT_CONFIGURED' },
        503,
        {
          cookies: [
            ...cookiesToSet,
            clearNamedHttpOnlyCookie(req, url, ARK_ORIGIN_COOKIE_NAME),
          ],
        },
      );
    }

    let unsealedOAuth: Awaited<ReturnType<typeof verifyAndUnsealOAuthStateEnvelope>>;
    try {
      unsealedOAuth = await verifyAndUnsealOAuthStateEnvelope(
        oauthStateCookie,
        secrets.authStateSecret,
        { nowMs, expectedState: oauthStateParam },
      );
    } catch (err) {
      await ctx.db
        .asService((q) =>
          q(
            `SELECT public.log_security_event(NULL, $1, 'auth_callback', NULL, NULL, 'denied', $2::jsonb)`,
            [
              'auth_oauth_state_invalid',
              JSON.stringify(
                sanitizeAuditMetadata({
                  reason: err instanceof Error ? err.message : 'OAUTH_STATE_INVALID',
                }),
              ),
            ],
          ),
        )
        .catch(() => {});

      return jsonConsumerAuthResponse(
        {
          error: err instanceof Error ? err.message : 'OAUTH_STATE_INVALID',
          safeRedirectPath: '/entrar',
        },
        400,
        {
          cookies: [
            ...cookiesToSet,
            clearNamedHttpOnlyCookie(req, url, ARK_ORIGIN_COOKIE_NAME),
          ],
        },
      );
    }

    // Single-use anti-replay check on OAuth state nonce
    if (!nonceStore.consume(unsealedOAuth.nonce, unsealedOAuth.exp, nowMs)) {
      await ctx.db
        .asService((q) =>
          q(
            `SELECT public.log_security_event(NULL, $1, 'auth_callback', NULL, NULL, 'denied', $2::jsonb)`,
            [
              'auth_oauth_state_replayed',
              JSON.stringify(sanitizeAuditMetadata({ reason: 'OAUTH_STATE_REPLAYED' })),
            ],
          ),
        )
        .catch(() => {});

      return jsonConsumerAuthResponse(
        { error: 'OAUTH_STATE_REPLAYED', safeRedirectPath: '/entrar' },
        400,
        {
          cookies: [
            ...cookiesToSet,
            clearNamedHttpOnlyCookie(req, url, ARK_ORIGIN_COOKIE_NAME),
          ],
        },
      );
    }

    const goTrueAdapter = createAuthConsumerAdapter({
      db: ctx.db,
      config,
      preferRemoteGoTrue: true,
      requestedMode: 'supabase_gotrue',
      nodeEnvOverride: ctx.nodeEnvOverride,
      goTrueOptions: ctx.goTrueOptions,
    }) as SupabaseGoTrueAuthConsumerAdapter;

    const exchangeResult = await goTrueAdapter.exchangeOAuthCodeAndVerify({
      code: oauthCode,
      codeVerifier: unsealedOAuth.codeVerifier,
      db: ctx.db,
      config,
      nowMs,
    });

    if (!exchangeResult.ok || !exchangeResult.accessToken) {
      return jsonConsumerAuthResponse(
        {
          ok: false,
          error: exchangeResult.error ?? 'OAUTH_EXCHANGE_FAILED',
          message: exchangeResult.message,
        },
        exchangeResult.status,
        {
          cookies: [
            ...cookiesToSet,
            clearNamedHttpOnlyCookie(req, url, ARK_ORIGIN_COOKIE_NAME),
          ],
        },
      );
    }

    sessionToken = exchangeResult.accessToken;
    cookiesToSet.push(
      buildNamedHttpOnlyCookie(
        req,
        url,
        ARK_CONSUMER_SESSION_COOKIE_NAME,
        exchangeResult.accessToken,
        exchangeResult.expiresInSeconds ?? 3600,
      ),
    );
  }

  // 4. Verify active ARKA internal web_consumer session + PostgreSQL account invariants
  if (!sessionToken) {
    return redirectConsumerAuthResponse('/entrar', { cookies: cookiesToSet });
  }

  let claims: VerifiedSessionClaims;
  try {
    claims = await verifyHs256Jwt(sessionToken, config.jwtSecret, {
      nowSeconds: Math.floor(nowMs / 1000),
      jwtConfig: config.jwtConfig,
    });
  } catch {
    return redirectConsumerAuthResponse('/entrar', {
      cookies: [
        ...cookiesToSet,
        clearNamedHttpOnlyCookie(req, url, ARK_CONSUMER_SESSION_COOKIE_NAME),
      ],
    });
  }

  if (claims.capability !== 'web_consumer') {
    return jsonConsumerAuthResponse(
      { error: 'FORBIDDEN_CAPABILITY_ON_PUBLIC_CALLBACK' },
      403,
      { cookies: [clearNamedHttpOnlyCookie(req, url, ARK_ORIGIN_COOKIE_NAME)] },
    );
  }

  const dbAccountRows = await ctx.db.asService((q) =>
    q<{
      id: string;
      status: string;
      deleted_at: string | null;
      email_verified_at: string | null;
      is_sovereign_admin: boolean;
    }>(
      `SELECT id::text, status::text, deleted_at::text, email_verified_at::text, is_sovereign_admin
       FROM public.accounts WHERE id = $1::uuid LIMIT 1`,
      [claims.sub],
    ),
  );
  const dbAccount = dbAccountRows[0];
  if (
    !dbAccount ||
    dbAccount.deleted_at !== null ||
    dbAccount.status !== 'active' ||
    !dbAccount.email_verified_at ||
    dbAccount.is_sovereign_admin
  ) {
    return jsonConsumerAuthResponse(
      {
        error: dbAccount?.is_sovereign_admin
          ? 'FORBIDDEN_SOVEREIGN_ON_PUBLIC_WEB'
          : 'ACCOUNT_NOT_ACTIVE_OR_UNVERIFIED',
      },
      dbAccount?.is_sovereign_admin ? 403 : 401,
      {
        cookies: [
          ...cookiesToSet,
          clearNamedHttpOnlyCookie(req, url, ARK_CONSUMER_SESSION_COOKIE_NAME),
          clearNamedHttpOnlyCookie(req, url, ARK_ORIGIN_COOKIE_NAME),
        ],
      },
    );
  }

  // 5. Consume sealed ark_origin_ctx if present (single-use + DB church re-validation)
  const originCookie = readCookieValue(req.headers.get('cookie'), ARK_ORIGIN_COOKIE_NAME);
  if (!originCookie) {
    return redirectConsumerAuthResponse('/', { cookies: cookiesToSet });
  }

  cookiesToSet.push(clearNamedHttpOnlyCookie(req, url, ARK_ORIGIN_COOKIE_NAME));

  const consumed = await consumeOriginContextEnvelope({
    sealedToken: originCookie,
    db: ctx.db,
    nonceStore,
    expectedSub: claims.sub,
    nowMs,
    secretsOverride: ctx.inviteSecretsOverride,
  });

  if (!consumed.ok) {
    return redirectConsumerAuthResponse('/', { cookies: cookiesToSet });
  }

  return redirectConsumerAuthResponse(consumed.safeRedirectPath, {
    cookies: cookiesToSet,
  });
}
