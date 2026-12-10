// ============================================================================
// ARKA EX — Stage 2 Unified Web Admin & 2FA API Router
// Shared Web-Standard handler (Request -> Response) executed by both:
//   - server.ts (Express + Vite preview runtime on port 3000)
//   - apps/admin-web/src/app/api/[...path]/route.ts (Next.js App Router)
// Enforces: ADR-001 (403 mobile, no public consumer UI), ADR-002 (real-time RLS),
//           ADR-003 (central moderation + audit), ADR-004 (sovereign-only counters),
//           OBS-10 (no artist self-promotion), RFC 6238 2FA (aal2), Rate Limit Fase 2B.
// ============================================================================

import {
  SlidingWindowRateLimiter,
  assertRouteCapability,
  extractBearerToken,
  rateLimit429Response,
  sanitizeAuditMetadata,
  signHs256Jwt,
  verifyHs256Jwt,
  type InviteServerSecrets,
  type RouteSecurityClass,
  type VerifiedSessionClaims,
} from '../../../supabase/functions/_shared/security.ts';
import { getStage2RuntimeConfig, type Stage2RuntimeConfig } from './crypto.ts';
import type { Stage2Db } from './db.ts';
import { generateTotpSecret, generateTotpUri, verifyTotpCode } from './totp.ts';
import { handleChurchManagementSubPath } from '../shared/churchManagementHandlers.ts';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_MODERATION_STATUSES = new Set([
  'received',
  'in_review',
  'awaiting_clarification',
  'decision_made',
  'closed',
]);
const ALLOWED_MODERATION_ACTIONS = new Set([
  'triage_opened',
  'clarification_requested',
  'preventive_measure',
  'sanction_guidance_warning',
  'sanction_correction_requested',
  'sanction_content_removed_or_hidden',
  'sanction_temp_posting_restriction',
  'sanction_temp_account_suspension',
  'sanction_permanent_suspension',
  'closed_no_violation',
  'closed_resolved',
]);
const ALLOWED_CHURCH_VERIFICATIONS = new Set(['pending', 'verified', 'rejected']);
const ALLOWED_ARTIST_TIERS = new Set([
  'independent_basic',
  'professional_qualified',
  'consolidated',
]);

export interface Stage2RouterContext {
  db: Stage2Db;
  rateLimiter: SlidingWindowRateLimiter;
  config?: Stage2RuntimeConfig;
  nowMs?: number;
  inviteSecretsOverride?: Partial<InviteServerSecrets>;
}

function jsonResponse(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function getClientKey(req: Request, fallbackSub?: string): string {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  return fallbackSub ? `${fallbackSub}:${ip}` : ip;
}

function isBlockedNegativeScopePath(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  return (
    lower.includes('video') ||
    lower.includes('bunny') ||
    lower.includes('analytics') ||
    lower.includes('orbital') ||
    lower.includes('observador') ||
    lower.includes('pf-03') ||
    lower.includes('ia-ex') ||
    lower.includes('qr-code') ||
    lower.includes('public-feed') ||
    lower.includes('radio')
  );
}

function classifyStage2Route(pathname: string): RouteSecurityClass {
  if (pathname.startsWith('/api/financial') || pathname.includes('/billing')) return 'financial';
  if (pathname.startsWith('/api/sovereign')) return 'sovereign';
  if (pathname.startsWith('/api/admin') || pathname.startsWith('/api/auth/mfa') || pathname === '/api/auth/session') {
    return 'web_admin';
  }
  return 'public';
}

function mapPgErrorStatus(err: unknown): { status: number; code: string; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (
    msg.includes('FORBIDDEN') ||
    msg.includes('permission denied') ||
    msg.includes('violates row-level security') ||
    msg.includes('OBS10_SELF_PROMOTION_BLOCKED') ||
    msg.includes('ADR003_')
  ) {
    return { status: 403, code: 'FORBIDDEN_RLS_OR_POLICY', message: msg };
  }
  if (msg.includes('NOT_FOUND')) {
    return { status: 404, code: 'NOT_FOUND', message: msg };
  }
  if (msg.includes('INVALID_') || msg.includes('CHECK') || msg.includes('unique constraint')) {
    return { status: 400, code: 'BAD_REQUEST', message: msg };
  }
  return { status: 500, code: 'INTERNAL_SERVER_ERROR', message: 'Erro interno ao processar operação administrativa.' };
}

async function authenticateAdminRequest(
  req: Request,
  routeClass: RouteSecurityClass,
  config: Stage2RuntimeConfig,
  ctx: Stage2RouterContext,
  nowMs: number,
): Promise<{ ok: true; claims: VerifiedSessionClaims } | { ok: false; response: Response }> {
  const token = extractBearerToken(req);
  if (!token) {
    return {
      ok: false,
      response: jsonResponse({ error: 'UNAUTHORIZED_MISSING_TOKEN' }, 401),
    };
  }

  let claims: VerifiedSessionClaims;
  try {
    claims = await verifyHs256Jwt(token, config.jwtSecret, {
      nowSeconds: Math.floor(nowMs / 1000),
      jwtConfig: config.jwtConfig,
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'UNAUTHORIZED_INVALID_TOKEN';
    return {
      ok: false,
      response: jsonResponse({ error: code }, 401),
    };
  }

  const capCheck = assertRouteCapability(claims, routeClass, config.jwtConfig);
  if (!capCheck.allowed) {
    await ctx.db
      .asService((q) =>
        q(
          `SELECT public.log_security_event($1, $2, $3, NULL, NULL, 'denied', $4::jsonb)`,
          [
            claims.sub,
            'stage2_capability_or_2fa_denied',
            routeClass,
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

    return {
      ok: false,
      response: jsonResponse({ error: capCheck.error, code: 403 }, 403),
    };
  }

  // Enforce real-time account state check in PostgreSQL (not just JWT expiry)
  const accountActive = await ctx.db.asService(async (q) => {
    const rows = await q<{ active: boolean }>(
      `SELECT (status = 'active' AND deleted_at IS NULL AND email_verified_at IS NOT NULL) AS active
       FROM public.accounts WHERE id = $1`,
      [claims.sub],
    );
    return rows[0]?.active === true;
  });

  if (!accountActive) {
    return {
      ok: false,
      response: jsonResponse({ error: 'FORBIDDEN_ACCOUNT_INACTIVE_OR_CLOSED' }, 403),
    };
  }

  return { ok: true, claims };
}

export async function handleStage2AdminRequest(
  req: Request,
  ctx: Stage2RouterContext,
): Promise<Response> {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;
  const method = req.method.toUpperCase();
  const config = ctx.config ?? getStage2RuntimeConfig();
  const nowMs = ctx.nowMs ?? Date.now();

  // CSRF / Origin check for cookie-carrying or mutating cross-origin requests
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
        return jsonResponse({ error: 'FORBIDDEN_ORIGIN_MISMATCH' }, 403);
      }
    } catch {
      return jsonResponse({ error: 'FORBIDDEN_INVALID_ORIGIN' }, 403);
    }
  }

  // 1. Negative Scope Boundary (zero Stage 3/4/B/C/E endpoints)
  if (isBlockedNegativeScopePath(pathname)) {
    return jsonResponse(
      {
        error: 'SCOPE_BLOCKED_IN_STAGE_2',
        message: 'Vídeos/Bunny, Analytics, Orbital, PF-03, QR e módulos B/C/E permanecem bloqueados fora da Etapa 2.',
      },
      404,
    );
  }

  const routeClass = classifyStage2Route(pathname);

  // 2. Public Health & Isolated Build Adapter Auth Status / Bootstrap Endpoints
  if (pathname === '/api/health' && method === 'GET') {
    return jsonResponse({
      ok: true,
      stage: 'stage2_admin_ready',
      mode: config.mode,
      adapterKind: config.adapterKind,
      productionAuthReady: config.productionAuthReady,
      remoteSupabaseConfigured: config.remoteSupabaseConfigured,
    });
  }

  // SECURITY BOUNDARY: Demo-account enumeration (/api/auth/status) and local bootstrap claim
  // (/api/auth/bootstrap-claim) belong strictly to the isolated PGlite build adapter and MUST
  // remain disabled (403) in any future production / Supabase GoTrue deployment.
  const isIsolatedLocalAdapter =
    config.mode === 'isolated_pglite' && config.adapterKind === 'isolated_pglite_local_auth';

  if (pathname === '/api/auth/status' && method === 'GET') {
    if (!isIsolatedLocalAdapter) {
      return jsonResponse({ error: 'ISOLATED_ADAPTER_ENDPOINT_DISABLED' }, 403);
    }
    const boot = await ctx.db.getBootstrapStatus();
    return jsonResponse({
      runtimeMode: config.mode,
      adapterKind: config.adapterKind,
      productionAuthReady: config.productionAuthReady,
      remoteSupabaseConfigured: config.remoteSupabaseConfigured,
      isolatedAdapterOnly: true,
      bootstrapClaimed: boot.claimed,
      surfacePolicy: 'ADR-001 (Etapa 2): Painéis administrativos em Next.js; superfície pública/móvel fora desta rota.',
      accounts: boot.accounts,
    });
  }

  if (pathname === '/api/auth/bootstrap-claim' && method === 'POST') {
    if (!isIsolatedLocalAdapter) {
      return jsonResponse({ error: 'ISOLATED_ADAPTER_ENDPOINT_DISABLED' }, 403);
    }
    const rl = ctx.rateLimiter.check('auth_login', `bootstrap:${getClientKey(req)}`, nowMs);
    if (!rl.allowed) return rateLimit429Response(rl);

    const body = (await req.json().catch(() => ({}))) as { passcode?: string };
    const passcode = typeof body.passcode === 'string' ? body.passcode : '';
    if (passcode.length < 8) {
      return jsonResponse({ error: 'INVALID_PASSCODE_MIN_8_CHARS' }, 400);
    }
    try {
      await ctx.db.claimBootstrapPasscode(passcode);
      await ctx.db.asService((q) =>
        q(
          `SELECT public.log_security_event(NULL, 'stage2_bootstrap_claimed', 'auth', NULL, NULL, 'allowed', '{"mode":"isolated_pglite","adapter":"isolated_pglite_local_auth"}'::jsonb)`,
        ),
      );
      return jsonResponse({ ok: true, bootstrapClaimed: true }, 201);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'BOOTSTRAP_ALREADY_CLAIMED') {
        return jsonResponse({ error: 'BOOTSTRAP_ALREADY_CLAIMED' }, 409);
      }
      return jsonResponse({ error: 'BOOTSTRAP_FAILED' }, 400);
    }
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const rl = ctx.rateLimiter.check('auth_login', `login:${getClientKey(req)}`, nowMs);
    if (!rl.allowed) return rateLimit429Response(rl);

    const body = (await req.json().catch(() => ({}))) as { email?: string; password?: string };
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!email || !password) {
      return jsonResponse({ error: 'MISSING_EMAIL_OR_PASSWORD' }, 400);
    }

    const result = await ctx.db.verifyCredentials(email, password);
    if (!result.ok || !result.accountId) {
      await ctx.db
        .asService((q) =>
          q(
            `SELECT public.log_security_event(NULL, 'admin_login_failed', 'auth', NULL, NULL, 'denied', $1::jsonb)`,
            [JSON.stringify({ reason: result.reason ?? 'INVALID_CREDENTIALS' })],
          ),
        )
        .catch(() => {});
      const status = result.reason === 'BOOTSTRAP_REQUIRED' ? 409 : 401;
      return jsonResponse({ error: result.reason ?? 'INVALID_CREDENTIALS' }, status);
    }

    const token = await signHs256Jwt(
      {
        sub: result.accountId,
        iss: config.jwtConfig.issuer,
        aud: config.jwtConfig.adminAudience,
        exp: Math.floor(nowMs / 1000) + 3600,
        capability: 'web_admin',
        aal: 'aal1',
        email_verified: true,
      },
      config.jwtSecret,
    );

    await ctx.db.asService((q) =>
      q(
        `SELECT public.log_security_event($1, 'admin_login_succeeded', 'auth', $1, NULL, 'allowed', '{"aal":"aal1"}'::jsonb)`,
        [result.accountId],
      ),
    );

    return jsonResponse({
      token,
      account: {
        id: result.accountId,
        email: result.email,
        isSovereignAdmin: result.isSovereignAdmin,
        totpEnrolled: result.totpEnrolled,
        aal: 'aal1',
      },
    });
  }

  // 3. Authenticate All Protected Routes (web_admin capability required; mobile -> 403!)
  const auth = await authenticateAdminRequest(req, routeClass, config, ctx, nowMs);
  if (!auth.ok) return auth.response;
  const claims = auth.claims;

  // Reject financial routes in Stage 2 (Cat. B/C)
  if (routeClass === 'financial') {
    return jsonResponse(
      {
        error: 'FINANCIAL_MODULE_NOT_IN_STAGE_2',
        message: 'Módulo financeiro pertence às Categorias B/C fora da V1.',
      },
      501,
    );
  }

  // Rate Limit Fase 2B on ALL Admin & Sovereign Mutating Requests
  if (
    ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method) &&
    (pathname.startsWith('/api/admin/') || pathname.startsWith('/api/sovereign/'))
  ) {
    const rl2b = ctx.rateLimiter.check(
      'edge_admin_mutations',
      `admin:${getClientKey(req, claims.sub)}`,
      nowMs,
    );
    if (!rl2b.allowed) {
      return rateLimit429Response(rl2b);
    }
  }

  // 4. Session & TOTP 2FA Endpoints
  if (pathname === '/api/auth/session' && method === 'GET') {
    const sessionInfo = await ctx.db.asService(async (q) => {
      const accRows = await q<{
        id: string;
        person_ref: string;
        is_sovereign_admin: boolean;
        display_name: string | null;
      }>(
        `SELECT a.id, a.person_ref, a.is_sovereign_admin, pp.display_name
         FROM public.accounts a
         LEFT JOIN public.public_profiles pp ON pp.account_id = a.id
         WHERE a.id = $1`,
        [claims.sub],
      );
      const totpState = await ctx.db.getTotpState(claims.sub);
      const churches = await q<{
        id: string;
        name: string;
        slug: string;
        verification_status: string;
        membership_status: string;
        roles: string[];
      }>(
        `SELECT c.id, c.name, c.slug, c.verification_status::text,
                cm.status::text AS membership_status,
                COALESCE(
                  array_agg(DISTINCT cr.name) FILTER (
                    WHERE cr.id IS NOT NULL AND mra.revoked_at IS NULL
                      AND (mra.valid_until IS NULL OR mra.valid_until > now())
                  ),
                  ARRAY[]::text[]
                ) AS roles
         FROM public.church_memberships cm
         JOIN public.churches c ON c.id = cm.church_id
         LEFT JOIN public.membership_role_assignments mra ON mra.membership_id = cm.id AND mra.revoked_at IS NULL
         LEFT JOIN public.church_roles cr ON cr.id = mra.role_id AND cr.is_active = true AND cr.deleted_at IS NULL
         WHERE cm.account_id = $1
           AND cm.status = 'active'
           AND cm.deleted_at IS NULL
           AND cm.ended_at IS NULL
           AND c.deleted_at IS NULL
         GROUP BY c.id, c.name, c.slug, c.verification_status, cm.status
         ORDER BY c.name ASC`,
        [claims.sub],
      );

      return {
        account: accRows[0],
        totpEnrolled: totpState.enrolled,
        churches,
      };
    });

    return jsonResponse({
      sub: claims.sub,
      capability: claims.capability,
      aal: claims.aal,
      isSovereignAdmin: sessionInfo.account?.is_sovereign_admin ?? false,
      displayName: sessionInfo.account?.display_name ?? 'Administrador',
      totpEnrolled: sessionInfo.totpEnrolled,
      churches: sessionInfo.churches,
    });
  }

  if (pathname === '/api/auth/mfa/enroll' && method === 'POST') {
    const rlMfa = ctx.rateLimiter.check('auth_login', `mfa_enroll:${claims.sub}`, nowMs);
    if (!rlMfa.allowed) return rateLimit429Response(rlMfa);

    const state = await ctx.db.getTotpState(claims.sub);
    if (state.enrolled) {
      return jsonResponse({
        alreadyEnrolled: true,
        secretBase32: null,
        otpauthUri: null,
      });
    }

    const secretBase32 = state.secretBase32 ?? generateTotpSecret();
    if (!state.secretBase32) {
      await ctx.db.saveTotpSecret(claims.sub, secretBase32);
    }
    const otpauthUri = generateTotpUri({
      secretBase32,
      accountEmail: state.email ?? `${claims.sub}@arkaex.local`,
    });

    await ctx.db.asService((q) =>
      q(
        `SELECT public.log_security_event($1, 'mfa_totp_enrollment_prepared', 'auth', $1, NULL, 'allowed', '{}'::jsonb)`,
        [claims.sub],
      ),
    );

    return jsonResponse({
      alreadyEnrolled: false,
      secretBase32,
      otpauthUri,
    });
  }

  if (pathname === '/api/auth/mfa/verify' && method === 'POST') {
    const rlMfaVerify = ctx.rateLimiter.check('auth_login', `mfa_verify:${getClientKey(req, claims.sub)}`, nowMs);
    if (!rlMfaVerify.allowed) return rateLimit429Response(rlMfaVerify);

    const body = (await req.json().catch(() => ({}))) as { code?: string };
    const code = typeof body.code === 'string' ? body.code : '';
    const state = await ctx.db.getTotpState(claims.sub);
    if (!state.secretBase32) {
      return jsonResponse({ error: 'TOTP_NOT_ENROLLED_INITIATE_FIRST' }, 400);
    }

    const check = verifyTotpCode(state.secretBase32, code, nowMs);
    if (!check.valid || check.matchedStepOffset === null) {
      await ctx.db.asService((q) =>
        q(
          `SELECT public.log_security_event($1, 'mfa_totp_verification_failed', 'auth', $1, NULL, 'denied', '{}'::jsonb)`,
          [claims.sub],
        ),
      );
      return jsonResponse({ error: 'INVALID_TOTP_CODE' }, 401);
    }

    const stepNumber = Math.floor(nowMs / 1000 / 30) + check.matchedStepOffset;
    const acceptedStep = await ctx.db.markTotpEnrolled(claims.sub, stepNumber);
    if (!acceptedStep) {
      return jsonResponse({ error: 'TOTP_CODE_ALREADY_USED' }, 401);
    }

    const upgradedToken = await signHs256Jwt(
      {
        sub: claims.sub,
        iss: config.jwtConfig.issuer,
        aud: config.jwtConfig.adminAudience,
        exp: Math.floor(nowMs / 1000) + 3600,
        capability: 'web_admin',
        aal: 'aal2',
        email_verified: true,
      },
      config.jwtSecret,
    );

    await ctx.db.asService((q) =>
      q(
        `SELECT public.log_security_event($1, 'mfa_totp_verified_aal2', 'auth', $1, NULL, 'allowed', '{"aal":"aal2"}'::jsonb)`,
        [claims.sub],
      ),
    );

    return jsonResponse({
      token: upgradedToken,
      aal: 'aal2',
      totpEnrolled: true,
    });
  }

  // 5. Painel Institucional da Igreja (/api/admin/churches/:churchId/*)
  const churchMatch = /^\/api\/admin\/churches\/([^/]+)(\/.*)?$/.exec(pathname);
  if (churchMatch) {
    const churchId = churchMatch[1];
    const subPath = churchMatch[2] || '';
    if (!UUID_REGEX.test(churchId)) {
      return jsonResponse({ error: 'INVALID_CHURCH_ID' }, 400);
    }

    // ADR-002 Real-Time Institutional Context Verification inside PostgreSQL
    const hasContext = await ctx.db.asAuthenticatedRls(claims, async (q) => {
      const res = await q<{ ok: boolean }>(`SELECT public.has_active_church_membership($1) AS ok`, [
        churchId,
      ]);
      return res[0]?.ok === true;
    });

    if (!hasContext) {
      return jsonResponse({ error: 'FORBIDDEN_CHURCH_CONTEXT_OR_REVOKED' }, 403);
    }

    return handleChurchManagementSubPath({
      req,
      churchId,
      subPath,
      method,
      claims,
      db: ctx.db,
      rateLimiter: ctx.rateLimiter,
      nowMs,
      allowInviteManagement: true,
      inviteSecretsOverride: ctx.inviteSecretsOverride,
      revokeReason: 'revoked_via_admin_panel',
    });
  }

  // 6. Painel Soberano da Gestão Gospel X (/api/sovereign/* — requires web_admin + aal2 + is_sovereign_admin)
  if (pathname.startsWith('/api/sovereign/')) {
    try {
      // Check sovereign DB role explicitly inside PostgreSQL too
      const isSovereign = await ctx.db.asAuthenticatedRls(claims, async (q) => {
        const rows = await q<{ ok: boolean }>(`SELECT public.is_sovereign_admin() AS ok`);
        return rows[0]?.ok === true;
      });
      if (!isSovereign) {
        return jsonResponse({ error: 'FORBIDDEN_SOVEREIGN_ACCOUNT_REQUIRED' }, 403);
      }

      // GET /api/sovereign/counters (ADR-004: strictly 3 owner-only totals)
      if (pathname === '/api/sovereign/counters' && method === 'GET') {
        const counters = await ctx.db.asAuthenticatedRls(claims, async (q) => {
          const rows = await q<{
            total_users: string | number;
            total_churches: string | number;
            total_active_memberships: string | number;
          }>(`SELECT * FROM public.get_sovereign_operational_counters()`);
          const row = rows[0];
          return {
            total_users: Number(row?.total_users ?? 0),
            total_churches: Number(row?.total_churches ?? 0),
            total_active_memberships: Number(row?.total_active_memberships ?? 0),
          };
        });
        return jsonResponse({
          counters,
          policyNotice: 'ADR-004: Somente contadores operacionais internos do proprietário. Métricas de igreja, métricas de artista e contagens públicas permanecem bloqueadas/ocultas na V1.',
        });
      }

      // GET /api/sovereign/churches
      if (pathname === '/api/sovereign/churches' && method === 'GET') {
        const churches = await ctx.db.asAuthenticatedRls(claims, (q) =>
          q(
            `SELECT c.id, c.slug, c.name, c.denomination, c.city, c.state_uf,
                    c.plan_tier, c.accepting_memberships, c.verification_status::text,
                    c.verified_at, c.created_at,
                    COALESCE(pp.display_name, left(c.founder_account_id::text, 8)) AS founder_name
             FROM public.churches c
             LEFT JOIN public.public_profiles_directory_view pp ON pp.account_id = c.founder_account_id
             WHERE c.deleted_at IS NULL
             ORDER BY CASE c.verification_status WHEN 'pending' THEN 0 WHEN 'verified' THEN 1 ELSE 2 END, c.created_at DESC`,
          ),
        );
        return jsonResponse({ churches });
      }

      // POST /api/sovereign/churches/:churchId/verify
      const verifyChurchMatch = /^\/api\/sovereign\/churches\/([^/]+)\/verify$/.exec(pathname);
      if (verifyChurchMatch && method === 'POST') {
        const churchId = verifyChurchMatch[1];
        if (!UUID_REGEX.test(churchId)) return jsonResponse({ error: 'INVALID_CHURCH_ID' }, 400);
        const body = (await req.json().catch(() => ({}))) as {
          verification_status?: string;
          notes?: string;
        };
        const status = typeof body.verification_status === 'string' ? body.verification_status : '';
        if (!ALLOWED_CHURCH_VERIFICATIONS.has(status)) {
          return jsonResponse({ error: 'INVALID_VERIFICATION_STATUS' }, 400);
        }

        await ctx.db.asAuthenticatedRls(claims, (q) =>
          q(`SELECT public.verify_church_institution($1, $2::public.verification_status, $3)`, [
            churchId,
            status,
            typeof body.notes === 'string' ? body.notes : null,
          ]),
        );

        return jsonResponse({ ok: true, churchId, verification_status: status });
      }

      // GET /api/sovereign/artists
      if (pathname === '/api/sovereign/artists' && method === 'GET') {
        const artists = await ctx.db.asAuthenticatedRls(claims, (q) =>
          q(
            `SELECT ap.id, ap.account_id, ap.stage_name, ap.bio, ap.genres,
                    ap.plan_tier, ap.operational_tier::text, ap.verification_status::text,
                    ap.qualification_submitted_at, ap.qualification_notes, ap.qualification_reviewed_at
             FROM public.artist_profiles ap
             WHERE ap.deleted_at IS NULL
             ORDER BY CASE ap.verification_status WHEN 'pending' THEN 0 WHEN 'verified' THEN 1 ELSE 2 END, ap.created_at DESC`,
          ),
        );
        return jsonResponse({ artists });
      }

      // POST /api/sovereign/artists/:artistId/review (OBS-10 manual review)
      const reviewArtistMatch = /^\/api\/sovereign\/artists\/([^/]+)\/review$/.exec(pathname);
      if (reviewArtistMatch && method === 'POST') {
        const artistId = reviewArtistMatch[1];
        if (!UUID_REGEX.test(artistId)) return jsonResponse({ error: 'INVALID_ARTIST_ID' }, 400);
        const body = (await req.json().catch(() => ({}))) as {
          operational_tier?: string;
          verification_status?: string;
          notes?: string;
        };
        const tier = typeof body.operational_tier === 'string' ? body.operational_tier : '';
        const vstatus = typeof body.verification_status === 'string' ? body.verification_status : '';

        if (!ALLOWED_ARTIST_TIERS.has(tier) || !ALLOWED_CHURCH_VERIFICATIONS.has(vstatus)) {
          return jsonResponse({ error: 'INVALID_ARTIST_REVIEW_INPUT' }, 400);
        }

        await ctx.db.asAuthenticatedRls(claims, (q) =>
          q(
            `SELECT public.review_artist_qualification($1, $2::public.artist_operational_tier, $3::public.verification_status, $4)`,
            [artistId, tier, vstatus, typeof body.notes === 'string' ? body.notes : null],
          ),
        );

        return jsonResponse({
          ok: true,
          artistId,
          operational_tier: tier,
          verification_status: vstatus,
        });
      }

      // GET /api/sovereign/moderation/reports (ADR-003 central queue)
      if (pathname === '/api/sovereign/moderation/reports' && method === 'GET') {
        const data = await ctx.db.asAuthenticatedRls(claims, async (q) => {
          const reports = await q(
            `SELECT mr.id, mr.target_type::text, mr.target_id, mr.reported_author_account_id,
                    mr.reason_code, mr.description, mr.priority::text, mr.status::text,
                    mr.author_clarification_note, mr.author_clarified_at, mr.auto_removed,
                    mr.created_at, mr.updated_at, mr.closed_at,
                    COALESCE(pp.display_name, left(mr.reported_author_account_id::text, 8)) AS reported_author_name
             FROM public.moderation_reports mr
             LEFT JOIN public.public_profiles_directory_view pp ON pp.account_id = mr.reported_author_account_id
             ORDER BY
               CASE mr.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,
               mr.created_at ASC`,
          );

          const audit = await q(
            `SELECT maa.id, maa.report_id, maa.actor_account_id, maa.action_type::text,
                    maa.from_status::text, maa.to_status::text, maa.notes, maa.created_at
             FROM public.moderation_actions_audit maa
             ORDER BY maa.created_at DESC`,
          );

          return { reports, audit };
        });

        return jsonResponse({
          ...data,
          operationalTargetsNotice:
            'Metas operacionais iniciais de primeira análise (não garantias de atendimento ininterrupto): Crítica até 2h · Alta até 24h · Normal até 3 dias úteis · Baixa até 5 dias úteis. Durações exatas de restrições/suspensões temporárias e contestação permanecem pendentes em ADR-003 §4.1.',
        });
      }

      // POST /api/sovereign/moderation/reports/:reportId/decide
      const modDecideMatch = /^\/api\/sovereign\/moderation\/reports\/([^/]+)\/decide$/.exec(pathname);
      if (modDecideMatch && method === 'POST') {
        const reportId = modDecideMatch[1];
        if (!UUID_REGEX.test(reportId)) return jsonResponse({ error: 'INVALID_REPORT_ID' }, 400);
        const body = (await req.json().catch(() => ({}))) as {
          action_type?: string;
          next_status?: string;
          notes?: string;
        };
        const actionType = typeof body.action_type === 'string' ? body.action_type : '';
        const nextStatus = typeof body.next_status === 'string' ? body.next_status : '';

        if (!ALLOWED_MODERATION_ACTIONS.has(actionType) || !ALLOWED_MODERATION_STATUSES.has(nextStatus)) {
          return jsonResponse({ error: 'INVALID_MODERATION_DECISION_INPUT' }, 400);
        }

        await ctx.db.asAuthenticatedRls(claims, (q) =>
          q(
            `SELECT public.submit_moderation_decision($1, $2::public.moderation_action_type, $3::public.moderation_report_status, $4)`,
            [reportId, actionType, nextStatus, typeof body.notes === 'string' ? body.notes : null],
          ),
        );

        return jsonResponse({ ok: true, reportId, action_type: actionType, next_status: nextStatus });
      }

      // GET /api/sovereign/audit-logs (clean append-only logs without secrets/tokens)
      if (pathname === '/api/sovereign/audit-logs' && method === 'GET') {
        const logs = await ctx.db.asAuthenticatedRls(claims, (q) =>
          q(
            `SELECT id, actor_account_id, person_ref, event_type, resource_type, resource_id, church_id, outcome, safe_metadata, created_at
             FROM public.security_audit_logs
             ORDER BY created_at DESC
             LIMIT 100`,
          ),
        );
        return jsonResponse({ logs });
      }

      return jsonResponse({ error: 'SOVEREIGN_ROUTE_NOT_FOUND' }, 404);
    } catch (err) {
      const mapped = mapPgErrorStatus(err);
      return jsonResponse({ error: mapped.code, message: mapped.message }, mapped.status);
    }
  }

  return jsonResponse({ error: 'API_ROUTE_NOT_FOUND' }, 404);
}
