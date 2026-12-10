// ============================================================================
// ARKA EX — Stage 2B Consumer Account Hub, Follows, Context & Prayers (Bloco B6)
// Enforces:
//   - D2B-03 / D2B-05: Parity between 'mobile' (Expo) and 'web_consumer' (PWA)
//   - ADR-002: Real-time PostgreSQL validation of active membership & immediate
//     403 rejection when membership is revoked or context mismatches
//   - ADR-004: Zero public follower counts, member counts, or engagement metrics
//   - OBS-03 / OBS-36: Prayer requests strictly require active membership
//   - Zero PII leakage (auth_email/auth_phone never returned in church/prayer feeds)
// ============================================================================

import {
  SlidingWindowRateLimiter,
  assertRouteCapability,
  extractBearerToken,
  rateLimit429Response,
  redactInviteSecrets,
  verifyHs256Jwt,
  type VerifiedSessionClaims,
} from '../../../supabase/functions/_shared/security.ts';
import type { Stage2RuntimeConfig } from '../stage2/crypto.ts';
import type { Stage2Db } from '../stage2/db.ts';
import { jsonNoStoreResponse } from '../shared/churchManagementHandlers.ts';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_PRAYER_VISIBILITY = new Set([
  'own_records',
  'church_shared',
  'authorized_team',
  'pastoral_only',
]);

function readCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) {
      return part.slice(eq + 1).trim() || null;
    }
  }
  return null;
}

function getClientKey(req: Request, fallbackSub?: string): string {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  return fallbackSub ? `${fallbackSub}:${ip}` : ip;
}

export interface ConsumerHubRequestContext {
  db: Stage2Db;
  rateLimiter: SlidingWindowRateLimiter;
  config: Stage2RuntimeConfig;
  nowMs: number;
  sessionCookieName: string;
}

export async function handleConsumerHubRequest(
  req: Request,
  url: URL,
  ctx: ConsumerHubRequestContext,
): Promise<Response> {
  const pathname = url.pathname;
  const method = req.method.toUpperCase();

  const bearer = extractBearerToken(req);
  const cookieToken = !bearer
    ? readCookieValue(req.headers.get('cookie'), ctx.sessionCookieName)
    : null;
  const token = bearer ?? cookieToken;

  if (!token) {
    return jsonNoStoreResponse({ error: 'UNAUTHORIZED_MISSING_TOKEN' }, 401, {}, true);
  }

  let claims: VerifiedSessionClaims;
  try {
    claims = await verifyHs256Jwt(token, ctx.config.jwtSecret, {
      nowSeconds: Math.floor(ctx.nowMs / 1000),
      jwtConfig: ctx.config.jwtConfig,
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'UNAUTHORIZED_INVALID_TOKEN';
    return jsonNoStoreResponse({ error: code }, 401, {}, true);
  }

  if (!bearer && cookieToken && claims.capability !== 'web_consumer') {
    return jsonNoStoreResponse({ error: 'FORBIDDEN_CAPABILITY', code: 403 }, 403, {}, true);
  }

  const capCheck = assertRouteCapability(claims, 'mobile_or_web_consumer', ctx.config.jwtConfig);
  if (!capCheck.allowed) {
    return jsonNoStoreResponse({ error: capCheck.error, code: 403 }, 403, {}, true);
  }

  // Real-time active non-sovereign account check
  const accountRows = await ctx.db.asService((q) =>
    q<{
      id: string;
      status: string;
      deleted_at: string | null;
      email_verified_at: string | null;
      is_sovereign_admin: boolean;
      display_name: string | null;
    }>(
      `SELECT a.id::text, a.status::text, a.deleted_at::text, a.email_verified_at::text,
              a.is_sovereign_admin, pp.display_name
       FROM public.accounts a
       LEFT JOIN public.public_profiles pp ON pp.account_id = a.id
       WHERE a.id = $1::uuid
       LIMIT 1`,
      [claims.sub],
    ),
  );
  const account = accountRows[0];
  if (
    !account ||
    account.deleted_at !== null ||
    account.status !== 'active' ||
    !account.email_verified_at
  ) {
    return jsonNoStoreResponse({ error: 'FORBIDDEN_ACCOUNT_INACTIVE_OR_UNVERIFIED' }, 403, {}, true);
  }
  if (account.is_sovereign_admin) {
    return jsonNoStoreResponse({ error: 'FORBIDDEN_SOVEREIGN_ON_PUBLIC_WEB' }, 403, {}, true);
  }

  // 1. GET /api/consumer/account-hub
  if (pathname === '/api/consumer/account-hub') {
    if (method !== 'GET') {
      return jsonNoStoreResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'GET' }, true);
    }

    const requestedContextId = (
      req.headers.get('x-church-context') ||
      url.searchParams.get('contextChurchId') ||
      ''
    ).trim();

    if (requestedContextId && !UUID_REGEX.test(requestedContextId)) {
      return jsonNoStoreResponse({ error: 'INVALID_CHURCH_ID' }, 400, {}, true);
    }

    const data = await ctx.db.asAuthenticatedRls(claims, async (q) => {
      // Real-time ADR-002 validation when an explicit church context is requested
      if (requestedContextId) {
        const activeCtxRows = await q<{ ok: boolean }>(
          `SELECT public.has_active_church_membership($1::uuid) AS ok`,
          [requestedContextId],
        );
        if (activeCtxRows[0]?.ok !== true) {
          return { contextDenied: true as const };
        }
      }

      const memberships = await q<{
        id: string;
        church_id: string;
        church_slug: string;
        church_name: string;
        church_denomination: string | null;
        church_city: string | null;
        church_state_uf: string | null;
        verification_status: string;
        accepting_memberships: boolean;
        status: string;
        membership_source: string;
        requested_at: string;
        decided_at: string | null;
        ended_at: string | null;
        can_manage_church: boolean;
      }>(
        `SELECT cm.id::text,
                cm.church_id::text,
                c.slug AS church_slug,
                c.name AS church_name,
                c.denomination AS church_denomination,
                c.city AS church_city,
                c.state_uf AS church_state_uf,
                c.verification_status::text,
                c.accepting_memberships,
                cm.status::text,
                cm.membership_source,
                cm.requested_at::text,
                cm.decided_at::text,
                cm.ended_at::text,
                CASE
                  WHEN cm.status = 'active' AND cm.ended_at IS NULL THEN (
                    public.authorize_14_links('church_admin', cm.church_id, NULL, NULL, 'churches', 'manage_church', 'read', 'institutional_admin', 'church', 'church')
                    OR public.authorize_14_links('church_admin', cm.church_id, NULL, NULL, 'church_memberships', 'manage_memberships', 'read', 'authorized_team', 'church', 'church')
                    OR public.authorize_14_links('church_admin', cm.church_id, NULL, NULL, 'church_contents', 'manage_contents', 'create', 'authorized_team', 'church', 'church')
                    OR public.authorize_14_links('church_admin', cm.church_id, NULL, NULL, 'prayer_requests', 'read_prayers', 'read', 'authorized_team', 'church', 'church')
                  )
                  ELSE false
                END AS can_manage_church
         FROM public.church_memberships cm
         JOIN public.churches c ON c.id = cm.church_id AND c.deleted_at IS NULL
         WHERE cm.account_id = auth.uid()
           AND cm.deleted_at IS NULL
         ORDER BY
           CASE cm.status WHEN 'active' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END,
           cm.updated_at DESC`,
      );

      const followedChurches = await q<{
        follow_id: string;
        church_id: string;
        slug: string;
        name: string;
        denomination: string | null;
        city: string | null;
        state_uf: string | null;
        verification_status: string;
        accepting_memberships: boolean;
        followed_at: string;
      }>(
        `SELECT f.id::text AS follow_id,
                v.id::text AS church_id,
                v.slug,
                v.name,
                v.denomination,
                v.city,
                v.state_uf,
                v.verification_status::text,
                v.accepting_memberships,
                f.created_at::text AS followed_at
         FROM public.follows f
         JOIN public.public_churches_directory_view v ON v.id = f.target_church_id
         WHERE f.follower_account_id = auth.uid()
           AND f.target_type = 'church'
         ORDER BY f.created_at DESC`,
      );

      const verifiedDirectory = await q<{
        id: string;
        slug: string;
        name: string;
        denomination: string | null;
        city: string | null;
        state_uf: string | null;
        accepting_memberships: boolean;
      }>(
        `SELECT id::text, slug, name, denomination, city, state_uf, accepting_memberships
         FROM public.public_churches_directory_view
         WHERE verification_status = 'verified'
         ORDER BY name ASC
         LIMIT 48`,
      );

      const activeMemberships = memberships.filter(
        (m) => m.status === 'active' && m.ended_at === null,
      );
      const effectiveContextId =
        requestedContextId ||
        (activeMemberships.length > 0 ? activeMemberships[0].church_id : null);

      let contextContents: Array<{
        id: string;
        content_type: string;
        title: string;
        body: string | null;
        published_at: string | null;
      }> = [];
      let contextPrayers: Array<{
        id: string;
        church_id: string;
        requester_account_id: string;
        visibility_level: string;
        status: string;
        title: string;
        body: string;
        created_at: string;
        is_own: boolean;
        responses: Array<{
          id: string;
          response_text: string;
          created_at: string;
          responder_name: string;
        }>;
      }> = [];

      if (effectiveContextId) {
        contextContents = await q(
          `SELECT id::text, content_type::text, title, body, published_at::text
           FROM public.church_contents
           WHERE church_id = $1::uuid
             AND is_published = true
             AND deleted_at IS NULL
             AND content_type::text IN ('text', 'notice', 'photo', 'gallery')
           ORDER BY published_at DESC NULLS LAST, created_at DESC
           LIMIT 25`,
          [effectiveContextId],
        );

        const rawPrayers = await q<{
          id: string;
          church_id: string;
          requester_account_id: string;
          visibility_level: string;
          status: string;
          title: string;
          body: string;
          created_at: string;
        }>(
          `SELECT pr.id::text,
                  pr.church_id::text,
                  pr.requester_account_id::text,
                  pr.visibility_level::text,
                  pr.status::text,
                  pr.title,
                  pr.body,
                  pr.created_at::text
           FROM public.prayer_requests pr
           WHERE pr.church_id = $1::uuid
             AND pr.deleted_at IS NULL
           ORDER BY pr.created_at DESC
           LIMIT 50`,
          [effectiveContextId],
        );

        const rawResponses = await q<{
          id: string;
          prayer_request_id: string;
          response_text: string;
          created_at: string;
          responder_name: string;
        }>(
          `SELECT resp.id::text,
                  resp.prayer_request_id::text,
                  resp.response_text,
                  resp.created_at::text,
                  COALESCE(pp.display_name, 'Equipe Pastoral') AS responder_name
           FROM public.prayer_responses resp
           LEFT JOIN public.public_profiles_directory_view pp ON pp.account_id = resp.responder_account_id
           WHERE resp.church_id = $1::uuid
             AND resp.deleted_at IS NULL
           ORDER BY resp.created_at ASC`,
          [effectiveContextId],
        );

        const responsesByPrayer = new Map<string, typeof rawResponses>();
        for (const r of rawResponses) {
          const arr = responsesByPrayer.get(r.prayer_request_id) ?? [];
          arr.push(r);
          responsesByPrayer.set(r.prayer_request_id, arr);
        }

        contextPrayers = rawPrayers.map((p) => ({
          ...p,
          is_own: p.requester_account_id.toLowerCase() === claims.sub.toLowerCase(),
          responses: responsesByPrayer.get(p.id) ?? [],
        }));
      }

      return {
        contextDenied: false as const,
        memberships,
        followedChurches,
        verifiedDirectory,
        activeContextChurchId: effectiveContextId,
        contextContents,
        contextPrayers,
      };
    });

    if (data.contextDenied) {
      return jsonNoStoreResponse(
        {
          error: 'FORBIDDEN_CHURCH_CONTEXT_OR_REVOKED',
          message: 'Você não possui vínculo ativo nesta igreja ou seu acesso foi revogado.',
        },
        403,
        { 'X-Robots-Tag': 'noindex, nofollow' },
        true,
      );
    }

    return jsonNoStoreResponse(
      {
        account: {
          id: account.id,
          displayName: account.display_name ?? 'Membro ARKA EX',
          capability: claims.capability,
        },
        activeContextChurchId: data.activeContextChurchId,
        memberships: data.memberships,
        followedChurches: data.followedChurches,
        verifiedDirectory: data.verifiedDirectory,
        contextContents: data.contextContents,
        contextPrayers: data.contextPrayers,
      },
      200,
      { 'X-Robots-Tag': 'noindex, nofollow' },
      true,
    );
  }

  // 2. POST /api/consumer/follows (Follow a church without metrics/counts ADR-004)
  if (pathname === '/api/consumer/follows') {
    if (method !== 'POST') {
      return jsonNoStoreResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'POST' }, true);
    }

    const rl = ctx.rateLimiter.check(
      'consumer_actions',
      `c_follow:${getClientKey(req, claims.sub)}`,
      ctx.nowMs,
    );
    if (!rl.allowed) {
      return rateLimit429Response(rl, { 'Referrer-Policy': 'no-referrer' });
    }

    const body = (await req.json().catch(() => ({}))) as { churchId?: unknown };
    const churchId = typeof body.churchId === 'string' ? body.churchId.trim() : '';
    if (!UUID_REGEX.test(churchId)) {
      return jsonNoStoreResponse({ error: 'INVALID_CHURCH_ID' }, 400, {}, true);
    }

    const targetRows = await ctx.db.asService((q) =>
      q<{ id: string; verification_status: string }>(
        `SELECT id::text, verification_status::text
         FROM public.churches
         WHERE id = $1::uuid AND deleted_at IS NULL AND verification_status = 'verified'
         LIMIT 1`,
        [churchId],
      ),
    );
    if (!targetRows[0]) {
      return jsonNoStoreResponse({ error: 'CHURCH_NOT_FOUND_OR_UNVERIFIED' }, 404, {}, true);
    }

    try {
      const followRow = await ctx.db.asAuthenticatedRls(claims, async (q) => {
        const inserted = await q<{ id: string; created_at: string }>(
          `INSERT INTO public.follows (follower_account_id, target_type, target_church_id)
           VALUES (auth.uid(), 'church', $1::uuid)
           ON CONFLICT (follower_account_id, target_church_id) WHERE target_type = 'church'
           DO NOTHING
           RETURNING id::text, created_at::text`,
          [churchId],
        );
        if (inserted[0]) return inserted[0];
        const existing = await q<{ id: string; created_at: string }>(
          `SELECT id::text, created_at::text
           FROM public.follows
           WHERE follower_account_id = auth.uid()
             AND target_type = 'church'
             AND target_church_id = $1::uuid
           LIMIT 1`,
          [churchId],
        );
        return existing[0] ?? null;
      });
      return jsonNoStoreResponse(
        {
          ok: true,
          following: true,
          churchId,
          followId: followRow?.id ?? null,
        },
        201,
        { 'X-Robots-Tag': 'noindex, nofollow' },
        true,
      );
    } catch (err) {
      return jsonNoStoreResponse(
        {
          error: 'FOLLOW_FAILED',
          message: redactInviteSecrets(err instanceof Error ? err.message : 'Error'),
        },
        400,
        {},
        true,
      );
    }
  }

  // 3. DELETE /api/consumer/follows/:churchId (Unfollow a church)
  const unfollowMatch = /^\/api\/consumer\/follows\/([^/]+)$/.exec(pathname);
  if (unfollowMatch) {
    if (method !== 'DELETE') {
      return jsonNoStoreResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'DELETE' }, true);
    }

    const churchId = unfollowMatch[1];
    if (!UUID_REGEX.test(churchId)) {
      return jsonNoStoreResponse({ error: 'INVALID_CHURCH_ID' }, 400, {}, true);
    }

    const rl = ctx.rateLimiter.check(
      'consumer_actions',
      `c_unfollow:${getClientKey(req, claims.sub)}`,
      ctx.nowMs,
    );
    if (!rl.allowed) {
      return rateLimit429Response(rl, { 'Referrer-Policy': 'no-referrer' });
    }

    await ctx.db.asAuthenticatedRls(claims, (q) =>
      q(
        `DELETE FROM public.follows
         WHERE follower_account_id = auth.uid()
           AND target_type = 'church'
           AND target_church_id = $1::uuid`,
        [churchId],
      ),
    );

    return jsonNoStoreResponse(
      { ok: true, following: false, churchId },
      200,
      { 'X-Robots-Tag': 'noindex, nofollow' },
      true,
    );
  }

  // 4. POST /api/consumer/churches/:churchId/prayers (Submit prayer request — requires active membership OBS-03/OBS-36)
  const prayerMatch = /^\/api\/consumer\/churches\/([^/]+)\/prayers$/.exec(pathname);
  if (prayerMatch) {
    if (method !== 'POST') {
      return jsonNoStoreResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'POST' }, true);
    }

    const churchId = prayerMatch[1];
    if (!UUID_REGEX.test(churchId)) {
      return jsonNoStoreResponse({ error: 'INVALID_CHURCH_ID' }, 400, {}, true);
    }

    const contextHeader = req.headers.get('x-church-context')?.trim();
    if (contextHeader && contextHeader.toLowerCase() !== churchId.toLowerCase()) {
      return jsonNoStoreResponse({ error: 'FORBIDDEN_CHURCH_CONTEXT_MISMATCH' }, 403, {}, true);
    }

    const rl = ctx.rateLimiter.check(
      'consumer_actions',
      `c_prayer:${getClientKey(req, claims.sub)}`,
      ctx.nowMs,
    );
    if (!rl.allowed) {
      return rateLimit429Response(rl, { 'Referrer-Policy': 'no-referrer' });
    }

    const body = (await req.json().catch(() => ({}))) as {
      title?: unknown;
      body?: unknown;
      visibility_level?: unknown;
    };
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const prayerBody = typeof body.body === 'string' ? body.body.trim() : '';
    const visibility =
      typeof body.visibility_level === 'string' &&
      ALLOWED_PRAYER_VISIBILITY.has(body.visibility_level)
        ? body.visibility_level
        : 'authorized_team';

    if (title.length < 2 || prayerBody.length < 2) {
      return jsonNoStoreResponse({ error: 'INVALID_PRAYER_CONTENT' }, 400, {}, true);
    }

    try {
      const created = await ctx.db.asAuthenticatedRls(claims, async (q) => {
        const memRows = await q<{ id: string }>(
          `SELECT id::text
           FROM public.church_memberships
           WHERE account_id = auth.uid()
             AND church_id = $1::uuid
             AND status = 'active'
             AND deleted_at IS NULL
             AND ended_at IS NULL
           LIMIT 1`,
          [churchId],
        );
        const membership = memRows[0];
        if (!membership) {
          return { denied: true as const };
        }

        const inserted = await q<{
          id: string;
          church_id: string;
          visibility_level: string;
          status: string;
          title: string;
          body: string;
          created_at: string;
        }>(
          `INSERT INTO public.prayer_requests (
             church_id, membership_id, requester_account_id, visibility_level, title, body
           ) VALUES (
             $1::uuid, $2::uuid, auth.uid(), $3::public.prayer_visibility_level, $4, $5
           )
           RETURNING id::text, church_id::text, visibility_level::text, status::text, title, body, created_at::text`,
          [churchId, membership.id, visibility, title, prayerBody],
        );
        return { denied: false as const, prayer: inserted[0] };
      });

      if (created.denied) {
        return jsonNoStoreResponse(
          {
            error: 'OBS03_ACTIVE_MEMBERSHIP_REQUIRED_FOR_PRAYER',
            message: 'Apenas membros com vínculo ativo podem enviar pedidos de oração nesta igreja.',
          },
          403,
          { 'X-Robots-Tag': 'noindex, nofollow' },
          true,
        );
      }

      return jsonNoStoreResponse(
        { ok: true, prayer: created.prayer },
        201,
        { 'X-Robots-Tag': 'noindex, nofollow' },
        true,
      );
    } catch (err) {
      const safeMsg = redactInviteSecrets(err instanceof Error ? err.message : String(err));
      const status =
        safeMsg.includes('OBS03_') ||
        safeMsg.includes('FORBIDDEN') ||
        safeMsg.includes('violates row-level security')
          ? 403
          : 400;
      return jsonNoStoreResponse({ error: safeMsg }, status, {}, true);
    }
  }

  // 5. POST /api/consumer/churches/:churchId/leave (Clean member exit -> ended_by_user)
  const leaveMatch = /^\/api\/consumer\/churches\/([^/]+)\/leave$/.exec(pathname);
  if (leaveMatch) {
    if (method !== 'POST') {
      return jsonNoStoreResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'POST' }, true);
    }

    const churchId = leaveMatch[1];
    if (!UUID_REGEX.test(churchId)) {
      return jsonNoStoreResponse({ error: 'INVALID_CHURCH_ID' }, 400, {}, true);
    }

    const rl = ctx.rateLimiter.check(
      'consumer_actions',
      `c_leave:${getClientKey(req, claims.sub)}`,
      ctx.nowMs,
    );
    if (!rl.allowed) {
      return rateLimit429Response(rl, { 'Referrer-Policy': 'no-referrer' });
    }

    const updated = await ctx.db.asAuthenticatedRls(claims, (q) =>
      q<{ id: string }>(
        `UPDATE public.church_memberships
         SET status = 'ended_by_user', ended_at = now()
         WHERE account_id = auth.uid()
           AND church_id = $1::uuid
           AND status IN ('active', 'pending')
           AND deleted_at IS NULL
         RETURNING id::text`,
        [churchId],
      ),
    );

    if (!updated[0]) {
      return jsonNoStoreResponse({ error: 'MEMBERSHIP_NOT_FOUND_OR_INACTIVE' }, 404, {}, true);
    }

    return jsonNoStoreResponse(
      { ok: true, churchId, status: 'ended_by_user' },
      200,
      { 'X-Robots-Tag': 'noindex, nofollow' },
      true,
    );
  }

  return jsonNoStoreResponse({ error: 'CONSUMER_ROUTE_NOT_FOUND' }, 404, {}, true);
}
