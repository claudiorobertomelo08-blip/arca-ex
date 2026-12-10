// ============================================================================
// ARKA EX — Shared Institutional Church Management Handlers (Stage 2 & Stage 2B)
// Enforces:
//   - D2B-03 / D2B-05: Capability parity between 'mobile', 'web_consumer', and 'web_admin'
//     on /api/churches/:churchId/* (church_management class) WITHOUT granting automatic
//     privilege by channel: ALWAYS enforces auth.uid() + active account + active membership +
//     p_context_church_id + authorize_14_links in PostgreSQL!
//   - D2B-07 / D2B-09: Institutional invite/QR management restricted to 'verified' churches,
//     manager confirmation, and server-only HMAC-SHA256 derivation (zero raw secrets in DB/logs).
//   - ADR-004: Zero public church metrics or member counts.
// ============================================================================

import {
  SlidingWindowRateLimiter,
  applyInviteSecurityHeaders,
  assertRouteCapability,
  constantTimeEqual,
  deriveInviteDbVerifier,
  deriveInviteServerProof,
  extractBearerToken,
  generateCsrngInviteCode,
  getInviteServerSecrets,
  rateLimit429Response,
  redactInviteSecrets,
  sanitizeAuditMetadata,
  verifyHs256Jwt,
  type InviteServerSecrets,
  type VerifiedSessionClaims,
} from '../../../supabase/functions/_shared/security.ts';
import { getStage2RuntimeConfig, type Stage2RuntimeConfig } from '../stage2/crypto.ts';
import type { Stage2Db } from '../stage2/db.ts';
import {
  assertTrustedPublicOriginCandidateForQr,
  assertTrustedQrRequestHeaders,
  generateChurchQrArtifacts,
  generateChurchQrPngBuffer,
  generateChurchQrSvg,
  parseAndValidateJoinPathForChurch,
  resolveCanonicalPublicOriginForQr,
  sanitizeQrFilename,
} from '../stage2b/qrGenerator.ts';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_NON_VIDEO_CONTENT_TYPES = new Set(['text', 'notice', 'photo', 'gallery']);
const ALLOWED_MEMBERSHIP_DECISIONS = new Set([
  'active',
  'rejected',
  'removed_by_church',
  'blocked',
]);
const ALLOWED_ACTION_VERBS = new Set([
  'read',
  'create',
  'publish',
  'edit',
  'remove',
  'respond',
  'approve',
  'administer',
  'execute',
]);
const ALLOWED_DATA_TIERS = new Set([
  'public',
  'own_records',
  'authorized_team',
  'pastoral_only',
  'institutional_admin',
]);
const ALLOWED_SCOPE_TYPES = new Set(['church', 'unit', 'ministry', 'team', 'own_records']);
const ALLOWED_CONTEXT_TYPES = new Set(['global', 'church', 'group', 'content', 'relationship']);

export function jsonNoStoreResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
  includeNoReferrer = false,
): Response {
  const securityHeaders = applyInviteSecurityHeaders(extraHeaders, includeNoReferrer);
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...securityHeaders,
    },
  });
}

function getClientKey(req: Request, fallbackSub?: string): string {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  return fallbackSub ? `${fallbackSub}:${ip}` : ip;
}

export function mapChurchManagementPgError(err: unknown): {
  status: number;
  code: string;
  message: string;
} {
  const rawMsg = err instanceof Error ? err.message : String(err);
  const safeMsg = redactInviteSecrets(rawMsg);

  if (
    safeMsg.includes('FORBIDDEN') ||
    safeMsg.includes('permission denied') ||
    safeMsg.includes('violates row-level security') ||
    safeMsg.includes('CHURCH_NOT_VERIFIED_FOR_QR') ||
    safeMsg.includes('OBS10_SELF_PROMOTION_BLOCKED') ||
    safeMsg.includes('ADR003_')
  ) {
    return { status: 403, code: 'FORBIDDEN_RLS_OR_POLICY', message: safeMsg };
  }
  if (safeMsg.includes('CHURCH_NOT_FOUND') || safeMsg.includes('NOT_FOUND')) {
    return { status: 404, code: 'NOT_FOUND', message: safeMsg };
  }
  if (
    safeMsg.includes('INVITE_ALREADY_EXISTS') ||
    safeMsg.includes('NO_ACTIVE_INVITE') ||
    safeMsg.includes('NO_PAUSED_INVITE') ||
    safeMsg.includes('NO_INVITE_TO_')
  ) {
    return { status: 409, code: 'INVITE_STATE_CONFLICT', message: safeMsg };
  }
  if (
    safeMsg.includes('INVALID_') ||
    safeMsg.includes('MANAGER_CONFIRMATION_REQUIRED') ||
    safeMsg.includes('CHECK') ||
    safeMsg.includes('unique constraint')
  ) {
    return { status: 400, code: 'BAD_REQUEST', message: safeMsg };
  }
  return {
    status: 500,
    code: 'INTERNAL_SERVER_ERROR',
    message: 'Erro interno ao processar operação institucional.',
  };
}

export interface ChurchManagementSubPathArgs {
  req: Request;
  churchId: string;
  subPath: string;
  method: string;
  claims: VerifiedSessionClaims;
  db: Stage2Db;
  rateLimiter: SlidingWindowRateLimiter;
  nowMs: number;
  allowInviteManagement: boolean;
  inviteSecretsOverride?: Partial<InviteServerSecrets>;
  revokeReason?: string;
}

export async function handleChurchManagementSubPath(
  args: ChurchManagementSubPathArgs,
): Promise<Response> {
  const {
    req,
    churchId,
    subPath,
    method,
    claims,
    db,
    rateLimiter,
    nowMs,
    allowInviteManagement,
    inviteSecretsOverride,
    revokeReason = 'revoked_via_church_management',
  } = args;

  try {
    // GET /overview (ADR-004: ZERO church metrics or follower counts)
    if (subPath === '/overview' && method === 'GET') {
      const data = await db.asAuthenticatedRls(claims, async (q) => {
        const churchRows = await q(
          `SELECT id, slug, name, denomination, bio, address_line, city, state_uf, country,
                  service_schedules, public_contacts, official_links, plan_tier,
                  accepting_memberships, verification_status::text, updated_at
           FROM public.churches
           WHERE id = $1 AND deleted_at IS NULL`,
          [churchId],
        );
        const capabilities = await q<{
          can_edit_church: boolean;
          can_manage_memberships: boolean;
          can_administer_roles: boolean;
          can_manage_contents: boolean;
          can_read_prayers: boolean;
          can_read_pastoral_prayers: boolean;
        }>(
          `SELECT
            public.authorize_14_links('church_admin', $1, NULL, NULL, 'churches', 'manage_church', 'edit', 'institutional_admin', 'church', 'church') AS can_edit_church,
            public.authorize_14_links('church_admin', $1, NULL, NULL, 'church_memberships', 'manage_memberships', 'read', 'authorized_team', 'church', 'church') AS can_manage_memberships,
            public.authorize_14_links('church_admin', $1, NULL, NULL, 'church_roles', 'administer_roles', 'administer', 'institutional_admin', 'church', 'church') AS can_administer_roles,
            public.authorize_14_links('church_admin', $1, NULL, NULL, 'church_contents', 'manage_contents', 'create', 'authorized_team', 'church', 'church') AS can_manage_contents,
            public.authorize_14_links('church_admin', $1, NULL, NULL, 'prayer_requests', 'read_prayers', 'read', 'authorized_team', 'church', 'church') AS can_read_prayers,
            public.authorize_14_links('church_admin', $1, NULL, NULL, 'prayer_requests', 'read_prayers', 'read', 'pastoral_only', 'church', 'church') AS can_read_pastoral_prayers`,
          [churchId],
        );
        return { church: churchRows[0] ?? null, permissions: capabilities[0] };
      });

      if (!data.church) {
        return jsonNoStoreResponse({ error: 'CHURCH_NOT_FOUND' }, 404);
      }
      return jsonNoStoreResponse(data);
    }

    // PATCH /profile (Bio, denomination, schedules, contacts, accepting_memberships)
    if (subPath === '/profile' && method === 'PATCH') {
      const body = (await req.json().catch(() => ({}))) as {
        name?: string;
        denomination?: string | null;
        bio?: string | null;
        address_line?: string | null;
        city?: string | null;
        state_uf?: string | null;
        service_schedules?: unknown[];
        public_contacts?: Record<string, unknown>;
        official_links?: unknown[];
        accepting_memberships?: boolean;
        verification_status?: unknown;
        plan_tier?: unknown;
      };

      if (body.verification_status !== undefined || body.plan_tier !== undefined) {
        return jsonNoStoreResponse({ error: 'FORBIDDEN_CHURCH_VERIFICATION_CHANGE' }, 403);
      }

      const updated = await db.asAuthenticatedRls(claims, async (q) => {
        const rows = await q(
          `UPDATE public.churches
           SET name = COALESCE(NULLIF(btrim($2), ''), name),
               denomination = CASE WHEN $3::boolean THEN $4 ELSE denomination END,
               bio = CASE WHEN $5::boolean THEN $6 ELSE bio END,
               address_line = CASE WHEN $7::boolean THEN $8 ELSE address_line END,
               city = CASE WHEN $9::boolean THEN $10 ELSE city END,
               state_uf = CASE WHEN $11::boolean THEN $12 ELSE state_uf END,
               service_schedules = CASE WHEN $13::boolean THEN $14::jsonb ELSE service_schedules END,
               public_contacts = CASE WHEN $15::boolean THEN $16::jsonb ELSE public_contacts END,
               official_links = CASE WHEN $17::boolean THEN $18::jsonb ELSE official_links END,
               accepting_memberships = COALESCE($19, accepting_memberships)
           WHERE id = $1 AND deleted_at IS NULL
           RETURNING id, name, denomination, bio, address_line, city, state_uf,
                     service_schedules, public_contacts, official_links, accepting_memberships, verification_status::text, plan_tier`,
          [
            churchId,
            body.name ?? '',
            body.denomination !== undefined,
            body.denomination ?? null,
            body.bio !== undefined,
            body.bio ?? null,
            body.address_line !== undefined,
            body.address_line ?? null,
            body.city !== undefined,
            body.city ?? null,
            body.state_uf !== undefined,
            body.state_uf ?? null,
            Array.isArray(body.service_schedules),
            JSON.stringify(body.service_schedules ?? []),
            Boolean(body.public_contacts && typeof body.public_contacts === 'object'),
            JSON.stringify(body.public_contacts ?? {}),
            Array.isArray(body.official_links),
            JSON.stringify(body.official_links ?? []),
            typeof body.accepting_memberships === 'boolean' ? body.accepting_memberships : null,
          ],
        );
        return rows[0] ?? null;
      });

      if (!updated) {
        return jsonNoStoreResponse({ error: 'FORBIDDEN_OR_NOT_FOUND' }, 403);
      }
      return jsonNoStoreResponse({ church: updated });
    }

    // GET /memberships (Elo 11: joins public_profiles_directory_view, NEVER exposes auth_email/auth_phone)
    if (subPath === '/memberships' && method === 'GET') {
      const rows = await db.asAuthenticatedRls(claims, (q) =>
        q(
          `SELECT cm.id, cm.account_id, cm.status::text, cm.requested_at, cm.decided_at, cm.ended_at,
                  COALESCE(pp.display_name, 'Conta ' || left(cm.account_id::text, 8)) AS display_name,
                  pp.bio AS public_bio
           FROM public.church_memberships cm
           LEFT JOIN public.public_profiles_directory_view pp ON pp.account_id = cm.account_id
           WHERE cm.church_id = $1 AND cm.deleted_at IS NULL
           ORDER BY
             CASE cm.status WHEN 'pending' THEN 0 WHEN 'active' THEN 1 ELSE 2 END,
             cm.requested_at DESC`,
          [churchId],
        ),
      );
      return jsonNoStoreResponse({ memberships: rows });
    }

    // POST /memberships/:membershipId/decide
    const decideMatch = /^\/memberships\/([^/]+)\/decide$/.exec(subPath);
    if (decideMatch && method === 'POST') {
      const membershipId = decideMatch[1];
      if (!UUID_REGEX.test(membershipId)) {
        return jsonNoStoreResponse({ error: 'INVALID_MEMBERSHIP_ID' }, 400);
      }
      const body = (await req.json().catch(() => ({}))) as { decision?: string };
      const decision = typeof body.decision === 'string' ? body.decision : '';
      if (!ALLOWED_MEMBERSHIP_DECISIONS.has(decision)) {
        return jsonNoStoreResponse({ error: 'INVALID_MEMBERSHIP_DECISION' }, 400);
      }

      await db.asAuthenticatedRls(claims, (q) =>
        q(`SELECT public.decide_church_membership($1, $2, $3::public.membership_status)`, [
          churchId,
          membershipId,
          decision,
        ]),
      );

      return jsonNoStoreResponse({ ok: true, membershipId, decision });
    }

    // POST /memberships/:membershipId/revoke (ADR-002 immediate revocation)
    const revokeMatch = /^\/memberships\/([^/]+)\/revoke$/.exec(subPath);
    if (revokeMatch && method === 'POST') {
      const membershipId = revokeMatch[1];
      if (!UUID_REGEX.test(membershipId)) {
        return jsonNoStoreResponse({ error: 'INVALID_MEMBERSHIP_ID' }, 400);
      }
      const body = (await req.json().catch(() => ({}))) as {
        role_id?: string | null;
        reason?: string;
      };
      const roleId = body.role_id && UUID_REGEX.test(body.role_id) ? body.role_id : null;
      const reason =
        typeof body.reason === 'string' && body.reason.trim() ? body.reason.trim() : revokeReason;

      await db.asAuthenticatedRls(claims, (q) =>
        q(`SELECT public.revoke_membership_or_role($1, $2, $3, $4)`, [
          churchId,
          membershipId,
          roleId,
          reason,
        ]),
      );

      return jsonNoStoreResponse({ ok: true, membershipId, roleId });
    }

    // GET /governance
    if (subPath === '/governance' && method === 'GET') {
      const gov = await db.asAuthenticatedRls(claims, async (q) => {
        const units = await q(
          `SELECT id, name, is_headquarters, is_active FROM public.church_units WHERE church_id = $1 AND deleted_at IS NULL ORDER BY is_headquarters DESC, name ASC`,
          [churchId],
        );
        const ministries = await q(
          `SELECT id, unit_id, name, is_active FROM public.church_ministries WHERE church_id = $1 AND deleted_at IS NULL ORDER BY name ASC`,
          [churchId],
        );
        const roles = await q(
          `SELECT id, code, name, is_active FROM public.church_roles WHERE church_id = $1 AND deleted_at IS NULL ORDER BY name ASC`,
          [churchId],
        );
        const permissions = await q(
          `SELECT id, role_id, resource_code, permission_code, action_code::text, allowed_data_tier, is_allowed
           FROM public.church_role_permissions
           WHERE church_id = $1 AND revoked_at IS NULL
           ORDER BY created_at DESC`,
          [churchId],
        ).catch(() => []);
        const assignments = await q(
          `SELECT mra.id, mra.membership_id, mra.role_id, mra.ministry_id, mra.unit_id,
                  mra.scope_type::text, mra.context_type::text, mra.valid_from, mra.valid_until, mra.revoked_at,
                  cr.name AS role_name,
                  COALESCE(pp.display_name, left(cm.account_id::text, 8)) AS member_name
           FROM public.membership_role_assignments mra
           JOIN public.church_roles cr ON cr.id = mra.role_id
           JOIN public.church_memberships cm ON cm.id = mra.membership_id
           LEFT JOIN public.public_profiles_directory_view pp ON pp.account_id = cm.account_id
           WHERE mra.church_id = $1
           ORDER BY mra.created_at DESC`,
          [churchId],
        ).catch(() => []);

        return { units, ministries, roles, permissions, assignments };
      });

      return jsonNoStoreResponse(gov);
    }

    // POST /units
    if (subPath === '/units' && method === 'POST') {
      const body = (await req.json().catch(() => ({}))) as {
        name?: string;
        is_headquarters?: boolean;
      };
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (name.length < 2) return jsonNoStoreResponse({ error: 'INVALID_UNIT_NAME' }, 400);

      const created = await db.asAuthenticatedRls(claims, (q) =>
        q(
          `INSERT INTO public.church_units (church_id, name, is_headquarters)
           VALUES ($1, $2, $3)
           RETURNING id, name, is_headquarters, is_active`,
          [churchId, name, Boolean(body.is_headquarters)],
        ),
      );
      return jsonNoStoreResponse({ unit: created[0] }, 201);
    }

    // POST /ministries
    if (subPath === '/ministries' && method === 'POST') {
      const body = (await req.json().catch(() => ({}))) as {
        name?: string;
        unit_id?: string | null;
      };
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (name.length < 2) return jsonNoStoreResponse({ error: 'INVALID_MINISTRY_NAME' }, 400);
      const unitId = body.unit_id && UUID_REGEX.test(body.unit_id) ? body.unit_id : null;

      const created = await db.asAuthenticatedRls(claims, (q) =>
        q(
          `INSERT INTO public.church_ministries (church_id, unit_id, name)
           VALUES ($1, $2, $3)
           RETURNING id, unit_id, name, is_active`,
          [churchId, unitId, name],
        ),
      );
      return jsonNoStoreResponse({ ministry: created[0] }, 201);
    }

    // POST /roles
    if (subPath === '/roles' && method === 'POST') {
      const body = (await req.json().catch(() => ({}))) as {
        code?: string;
        name?: string;
        resource_code?: string;
        permission_code?: string;
        action_code?: string;
        allowed_data_tier?: string;
      };
      const code =
        typeof body.code === 'string'
          ? body.code.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_')
          : '';
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (code.length < 2 || name.length < 2) {
        return jsonNoStoreResponse({ error: 'INVALID_ROLE_CODE_OR_NAME' }, 400);
      }

      const result = await db.asAuthenticatedRls(claims, async (q) => {
        const roleRows = await q<{ id: string; code: string; name: string }>(
          `INSERT INTO public.church_roles (church_id, code, name)
           VALUES ($1, $2, $3)
           RETURNING id, code, name, is_active`,
          [churchId, code, name],
        );
        const role = roleRows[0];

        if (
          body.resource_code &&
          body.permission_code &&
          body.action_code &&
          body.allowed_data_tier &&
          ALLOWED_ACTION_VERBS.has(body.action_code) &&
          ALLOWED_DATA_TIERS.has(body.allowed_data_tier)
        ) {
          await q(
            `INSERT INTO public.church_role_permissions (
               church_id, role_id, resource_code, permission_code, action_code, allowed_data_tier
             ) VALUES ($1, $2, $3, $4, $5::public.action_verb, $6)`,
            [
              churchId,
              role.id,
              body.resource_code.trim(),
              body.permission_code.trim(),
              body.action_code,
              body.allowed_data_tier,
            ],
          );
        }

        return role;
      });

      return jsonNoStoreResponse({ role: result }, 201);
    }

    // POST /assignments
    if (subPath === '/assignments' && method === 'POST') {
      const body = (await req.json().catch(() => ({}))) as {
        membership_id?: string;
        role_id?: string;
        unit_id?: string | null;
        ministry_id?: string | null;
        scope_type?: string;
        context_type?: string;
        valid_until?: string | null;
      };

      if (
        !body.membership_id ||
        !UUID_REGEX.test(body.membership_id) ||
        !body.role_id ||
        !UUID_REGEX.test(body.role_id) ||
        !body.scope_type ||
        !ALLOWED_SCOPE_TYPES.has(body.scope_type) ||
        !body.context_type ||
        !ALLOWED_CONTEXT_TYPES.has(body.context_type)
      ) {
        return jsonNoStoreResponse({ error: 'INVALID_ROLE_ASSIGNMENT_INPUT' }, 400);
      }

      const unitId = body.unit_id && UUID_REGEX.test(body.unit_id) ? body.unit_id : null;
      const ministryId =
        body.ministry_id && UUID_REGEX.test(body.ministry_id) ? body.ministry_id : null;
      const validUntil = body.valid_until ? new Date(body.valid_until).toISOString() : null;

      const created = await db.asAuthenticatedRls(claims, (q) =>
        q(
          `INSERT INTO public.membership_role_assignments (
             church_id, membership_id, role_id, unit_id, ministry_id, scope_type, context_type, valid_until, assigned_by_account_id
           ) VALUES ($1, $2, $3, $4, $5, $6::public.scope_type, $7::public.context_type, $8::timestamptz, $9)
           RETURNING id, membership_id, role_id, scope_type::text, context_type::text, valid_from, valid_until`,
          [
            churchId,
            body.membership_id,
            body.role_id,
            unitId,
            ministryId,
            body.scope_type,
            body.context_type,
            validUntil,
            claims.sub,
          ],
        ),
      );
      return jsonNoStoreResponse({ assignment: created[0] }, 201);
    }

    // GET /contents & POST /contents (Strictly NON-VIDEO: text, notice, photo, gallery ONLY)
    if (subPath === '/contents' && method === 'GET') {
      const contents = await db.asAuthenticatedRls(claims, (q) =>
        q(
          `SELECT cc.id, cc.unit_id, cc.ministry_id, cc.content_type::text, cc.title, cc.body,
                  cc.media_urls, cc.is_published, cc.published_at, cc.created_at,
                  COALESCE(pp.display_name, left(cc.author_account_id::text, 8)) AS author_name
           FROM public.church_contents cc
           LEFT JOIN public.public_profiles_directory_view pp ON pp.account_id = cc.author_account_id
           WHERE cc.church_id = $1 AND cc.deleted_at IS NULL
           ORDER BY cc.created_at DESC`,
          [churchId],
        ),
      );
      return jsonNoStoreResponse({ contents });
    }

    if (subPath === '/contents' && method === 'POST') {
      const body = (await req.json().catch(() => ({}))) as {
        content_type?: string;
        title?: string;
        body?: string;
        unit_id?: string | null;
        ministry_id?: string | null;
        is_published?: boolean;
      };

      const ctype = typeof body.content_type === 'string' ? body.content_type : '';
      if (!ALLOWED_NON_VIDEO_CONTENT_TYPES.has(ctype)) {
        return jsonNoStoreResponse(
          {
            error: 'VIDEO_CONTENT_BLOCKED_IN_STAGE_2',
            message:
              'Somente conteúdos não-vídeo (text, notice, photo, gallery) são permitidos antes da Etapa 4.',
          },
          403,
        );
      }

      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (title.length < 2) return jsonNoStoreResponse({ error: 'INVALID_CONTENT_TITLE' }, 400);

      const unitId = body.unit_id && UUID_REGEX.test(body.unit_id) ? body.unit_id : null;
      const ministryId =
        body.ministry_id && UUID_REGEX.test(body.ministry_id) ? body.ministry_id : null;
      const isPublished = body.is_published !== false;

      const created = await db.asAuthenticatedRls(claims, (q) =>
        q(
          `INSERT INTO public.church_contents (
             church_id, unit_id, ministry_id, author_account_id, content_type, title, body, is_published, published_at
           ) VALUES (
             $1, $2, $3, $4, $5::public.church_content_type, $6, $7, $8,
             CASE WHEN $8 THEN now() ELSE NULL END
           )
           RETURNING id, content_type::text, title, body, is_published, published_at, created_at`,
          [churchId, unitId, ministryId, claims.sub, ctype, title, body.body ?? null, isPublished],
        ),
      );

      return jsonNoStoreResponse({ content: created[0] }, 201);
    }

    // GET /prayers (PostgreSQL RLS automatically hides pastoral_only & out-of-scope rows!)
    if (subPath === '/prayers' && method === 'GET') {
      const data = await db.asAuthenticatedRls(claims, async (q) => {
        const requests = await q<{
          id: string;
          church_id: string;
          unit_id: string | null;
          ministry_id: string | null;
          visibility_level: string;
          status: string;
          title: string;
          body: string;
          created_at: string;
          requester_name: string;
        }>(
          `SELECT pr.id, pr.church_id, pr.unit_id, pr.ministry_id,
                  pr.visibility_level::text, pr.status::text, pr.title, pr.body, pr.created_at,
                  COALESCE(pp.display_name, left(pr.requester_account_id::text, 8)) AS requester_name
           FROM public.prayer_requests pr
           LEFT JOIN public.public_profiles_directory_view pp ON pp.account_id = pr.requester_account_id
           WHERE pr.church_id = $1 AND pr.deleted_at IS NULL
           ORDER BY pr.created_at DESC`,
          [churchId],
        );

        const responses = await q<{
          id: string;
          prayer_request_id: string;
          response_text: string;
          created_at: string;
          responder_name: string;
        }>(
          `SELECT resp.id, resp.prayer_request_id, resp.response_text, resp.created_at,
                  COALESCE(pp.display_name, left(resp.responder_account_id::text, 8)) AS responder_name
           FROM public.prayer_responses resp
           LEFT JOIN public.public_profiles_directory_view pp ON pp.account_id = resp.responder_account_id
           WHERE resp.church_id = $1 AND resp.deleted_at IS NULL
           ORDER BY resp.created_at ASC`,
          [churchId],
        );

        return { requests, responses };
      });

      return jsonNoStoreResponse(data);
    }

    // POST /prayers/:prayerId/respond
    const respondMatch = /^\/prayers\/([^/]+)\/respond$/.exec(subPath);
    if (respondMatch && method === 'POST') {
      const prayerId = respondMatch[1];
      if (!UUID_REGEX.test(prayerId)) {
        return jsonNoStoreResponse({ error: 'INVALID_PRAYER_ID' }, 400);
      }
      const body = (await req.json().catch(() => ({}))) as { response_text?: string };
      const responseText =
        typeof body.response_text === 'string' ? body.response_text.trim() : '';
      if (!responseText) {
        return jsonNoStoreResponse({ error: 'INVALID_PRAYER_RESPONSE_TEXT' }, 400);
      }

      const respId = await db.asAuthenticatedRls(claims, async (q) => {
        const rows = await q<{ id: string }>(
          `SELECT public.submit_prayer_response($1, $2) AS id`,
          [prayerId, responseText],
        );
        return rows[0]?.id;
      });

      return jsonNoStoreResponse({ ok: true, responseId: respId }, 201);
    }

    // =========================================================================
    // Bloco B2: Institutional Invite Management (/api/churches/:churchId/invites*)
    // Strictly enforces: active membership + 14 links + verification_status='verified'
    // + server-side CSRNG + HMAC-SHA256 pepper (zero raw secrets stored in DB/logs).
    // =========================================================================
    if (allowInviteManagement && (subPath === '/invites' || subPath.startsWith('/invites/'))) {
      if (subPath === '/invites' && method === 'GET') {
        const rows = await db.asAuthenticatedRls(claims, async (q) => {
          const allowed = await q<{ ok: boolean }>(
            `SELECT (
               public.authorize_14_links('church_admin', $1, NULL, NULL, 'churches', 'manage_church', 'read', 'institutional_admin', 'church', 'church')
               OR public.authorize_14_links('church_admin', $1, NULL, NULL, 'churches', 'manage_churches', 'read', 'institutional_admin', 'church', 'church')
             ) AS ok`,
            [churchId],
          );
          if (!allowed[0]?.ok) {
            throw new Error('FORBIDDEN_14_LINKS_READ_INVITES');
          }
          return q<{
            id: string;
            church_id: string;
            token_prefix: string;
            status: string;
            confirmed_by_manager_at: string;
            paused_at: string | null;
            revoked_at: string | null;
            rotated_from_invite_id: string | null;
            created_at: string;
            updated_at: string;
          }>(
            `SELECT id, church_id, token_prefix, status, confirmed_by_manager_at,
                    paused_at, revoked_at, rotated_from_invite_id, created_at, updated_at
             FROM public.church_invites
             WHERE church_id = $1
             ORDER BY created_at DESC`,
            [churchId],
          );
        });

        return jsonNoStoreResponse(
          {
            invites: rows.map((r) => ({
              id: r.id,
              churchId: r.church_id,
              tokenPrefix: r.token_prefix,
              status: r.status,
              confirmedByManagerAt: r.confirmed_by_manager_at,
              pausedAt: r.paused_at,
              revokedAt: r.revoked_at,
              rotatedFromInviteId: r.rotated_from_invite_id,
              createdAt: r.created_at,
              updatedAt: r.updated_at,
            })),
          },
          200,
          {},
          true,
        );
      }

      const inviteActionMatch = /^\/invites\/(activate|pause|resume|rotate|revoke)$/.exec(
        subPath,
      );
      if (inviteActionMatch && method === 'POST') {
        const rl = rateLimiter.check('invite_manage', `inv_mgr:${getClientKey(req, claims.sub)}`, nowMs);
        if (!rl.allowed) {
          return rateLimit429Response(rl, { 'Referrer-Policy': 'no-referrer' });
        }

        const routeAction = inviteActionMatch[1];
        const sqlAction = routeAction === 'activate' ? 'activate_initial' : routeAction;
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

        // Never accept pre-supplied raw codes or hashes from client on invite issuance
        if (
          body.inviteCode !== undefined ||
          body.invite_code !== undefined ||
          body.inviteCodeHash !== undefined ||
          body.invite_code_hash !== undefined ||
          body.serverProof !== undefined ||
          body.server_proof !== undefined
        ) {
          return jsonNoStoreResponse(
            { error: 'FORBIDDEN_CLIENT_SUPPLIED_INVITE_MATERIAL' },
            400,
            {},
            true,
          );
        }

        const confirmManager = body.confirmManager === true;

        if (sqlAction === 'activate_initial' || sqlAction === 'rotate') {
          let secrets: InviteServerSecrets;
          try {
            secrets = getInviteServerSecrets(inviteSecretsOverride);
          } catch (err) {
            return jsonNoStoreResponse(
              {
                error: 'INVITE_SERVER_SECRETS_NOT_CONFIGURED',
                detail: err instanceof Error ? err.message : 'MISSING_SECRET',
              },
              503,
              {},
              true,
            );
          }

          if (!confirmManager) {
            return jsonNoStoreResponse(
              { error: 'MANAGER_CONFIRMATION_REQUIRED' },
              400,
              {},
              true,
            );
          }

          try {
            assertTrustedQrRequestHeaders(req.headers);
          } catch {
            return jsonNoStoreResponse(
              { error: 'FORBIDDEN_QR_ORIGIN_MANIPULATION' },
              403,
              {},
              true,
            );
          }

          let resolvedPublicOrigin: string;
          if (body.publicOrigin !== undefined) {
            try {
              resolvedPublicOrigin = assertTrustedPublicOriginCandidateForQr(body.publicOrigin);
            } catch {
              return jsonNoStoreResponse(
                { error: 'FORBIDDEN_QR_ORIGIN_MANIPULATION' },
                403,
                {},
                true,
              );
            }
          } else {
            resolvedPublicOrigin = resolveCanonicalPublicOriginForQr();
          }

          const { rawCode, tokenPrefix } = generateCsrngInviteCode(24);
          const serverProof = await deriveInviteServerProof(
            churchId,
            rawCode,
            secrets.inviteHmacPepper,
          );

          const resRows = await db.asAuthenticatedRls(claims, async (q) => {
            const managed = await q<{ res: Record<string, unknown> }>(
              `SELECT public.manage_church_invite($1::uuid, $2::text, $3::boolean, $4::text, $5::text) AS res`,
              [churchId, sqlAction, true, serverProof, tokenPrefix],
            );
            const churchRows = await q<{ slug: string }>(
              `SELECT slug FROM public.churches WHERE id = $1::uuid LIMIT 1`,
              [churchId],
            );
            return {
              invite: managed[0].res,
              slug: churchRows[0]?.slug ?? 'igreja',
            };
          });

          const qrArtifacts = await generateChurchQrArtifacts({
            publicOrigin: resolvedPublicOrigin,
            churchId,
            churchSlug: resRows.slug,
            rawCode,
          });

          return jsonNoStoreResponse(
            {
              invite: resRows.invite,
              churchSlug: resRows.slug,
              // Exposed once to authorized manager over TLS with no-store & no-referrer for QR generation;
              // uses URL fragment (#c=...) so browsers NEVER send the raw code on the initial HTTP request.
              joinPath: qrArtifacts.joinPath,
              qrAssets: {
                joinUrl: qrArtifacts.joinUrl,
                svg: qrArtifacts.svg,
                pngDataUrl: qrArtifacts.pngDataUrl,
                svgFilename: qrArtifacts.svgFilename,
                pngFilename: qrArtifacts.pngFilename,
              },
            },
            sqlAction === 'activate_initial' ? 201 : 200,
            {},
            true,
          );
        }

        const resRows = await db.asAuthenticatedRls(claims, (q) =>
          q<{ res: Record<string, unknown> }>(
            `SELECT public.manage_church_invite($1::uuid, $2::text, false, NULL, NULL) AS res`,
            [churchId, sqlAction],
          ),
        );
        return jsonNoStoreResponse({ invite: resRows[0].res }, 200, {}, true);
      }

      // Bloco B5: Deterministic Local SVG / 1024x1024 PNG QR Asset Download
      if (subPath === '/invites/qr') {
        if (method !== 'POST') {
          return jsonNoStoreResponse(
            { error: 'METHOD_NOT_ALLOWED', message: 'Use POST /invites/qr com joinPath e format.' },
            405,
            { Allow: 'POST' },
            true,
          );
        }

        const rl = rateLimiter.check(
          'qr_asset_download',
          `qr_dl:${getClientKey(req, claims.sub)}`,
          nowMs,
        );
        if (!rl.allowed) {
          return rateLimit429Response(rl, {
            'Referrer-Policy': 'no-referrer',
            'X-Robots-Tag': 'noindex, nofollow',
          });
        }

        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        const format = body.format === 'png' ? 'png' : body.format === 'svg' ? 'svg' : null;
        if (!format) {
          return jsonNoStoreResponse({ error: 'INVALID_QR_FORMAT' }, 400, {}, true);
        }

        const rawJoinPath = typeof body.joinPath === 'string' ? body.joinPath : '';
        let parsedJoin: { churchId: string; rawCode: string; joinPath: string };
        try {
          parsedJoin = parseAndValidateJoinPathForChurch(rawJoinPath, churchId);
        } catch (err) {
          const code = err instanceof Error ? err.message : 'INVALID_QR_JOIN_PATH';
          const status = code.startsWith('FORBIDDEN_') ? 403 : 400;
          return jsonNoStoreResponse({ error: code }, status, {}, true);
        }

        let secrets: InviteServerSecrets;
        try {
          secrets = getInviteServerSecrets(inviteSecretsOverride);
        } catch (err) {
          return jsonNoStoreResponse(
            {
              error: 'INVITE_SERVER_SECRETS_NOT_CONFIGURED',
              detail: err instanceof Error ? err.message : 'MISSING_SECRET',
            },
            503,
            {},
            true,
          );
        }

        // Enforce 14-links manager authorization + verified church in PostgreSQL RLS
        const authCheck = await db.asAuthenticatedRls(claims, async (q) => {
          const permRows = await q<{ ok: boolean }>(
            `SELECT (
               public.authorize_14_links('church_admin', $1, NULL, NULL, 'churches', 'manage_church', 'read', 'institutional_admin', 'church', 'church')
               OR public.authorize_14_links('church_admin', $1, NULL, NULL, 'churches', 'manage_churches', 'read', 'institutional_admin', 'church', 'church')
             ) AS ok`,
            [churchId],
          );
          if (!permRows[0]?.ok) {
            return { allowed: false as const, church: null };
          }
          const churchRows = await q<{
            slug: string;
            verification_status: string;
            deleted_at: string | null;
          }>(
            `SELECT slug, verification_status::text, deleted_at::text
             FROM public.churches WHERE id = $1::uuid LIMIT 1`,
            [churchId],
          );
          return { allowed: true as const, church: churchRows[0] ?? null };
        });

        if (!authCheck.allowed) {
          return jsonNoStoreResponse({ error: 'FORBIDDEN_14_LINKS_READ_INVITES' }, 403, {}, true);
        }
        if (!authCheck.church || authCheck.church.deleted_at !== null) {
          return jsonNoStoreResponse({ error: 'CHURCH_NOT_FOUND' }, 404, {}, true);
        }
        if (authCheck.church.verification_status !== 'verified') {
          return jsonNoStoreResponse({ error: 'CHURCH_NOT_VERIFIED_FOR_QR' }, 403, {}, true);
        }

        // Verify rawCode matches a currently active invite of this church in constant time
        const serverProof = await deriveInviteServerProof(
          churchId,
          parsedJoin.rawCode,
          secrets.inviteHmacPepper,
        );
        const expectedVerifier = await deriveInviteDbVerifier(churchId, serverProof);

        const activeHashes = await db.asService((q) =>
          q<{ invite_code_hash: string }>(
            `SELECT invite_code_hash
             FROM public.church_invites
             WHERE church_id = $1::uuid AND status = 'active'`,
            [churchId],
          ),
        );

        let matchesActive = false;
        for (const row of activeHashes) {
          if (constantTimeEqual(row.invite_code_hash, expectedVerifier)) {
            matchesActive = true;
          }
        }

        if (!matchesActive) {
          return jsonNoStoreResponse(
            { error: 'INVITE_NOT_ACTIVE_OR_INVALID' },
            404,
            {},
            true,
          );
        }

        try {
          assertTrustedQrRequestHeaders(req.headers);
        } catch {
          return jsonNoStoreResponse(
            { error: 'FORBIDDEN_QR_ORIGIN_MANIPULATION' },
            403,
            {},
            true,
          );
        }

        let publicOrigin: string;
        if (body.publicOrigin !== undefined) {
          try {
            publicOrigin = assertTrustedPublicOriginCandidateForQr(body.publicOrigin);
          } catch {
            return jsonNoStoreResponse(
              { error: 'FORBIDDEN_QR_ORIGIN_MANIPULATION' },
              403,
              {},
              true,
            );
          }
        } else {
          publicOrigin = resolveCanonicalPublicOriginForQr();
        }
        const joinUrl = `${publicOrigin}${parsedJoin.joinPath}`;
        const filename = sanitizeQrFilename(authCheck.church.slug, format);

        const downloadHeaders = applyInviteSecurityHeaders(
          {
            'Content-Disposition': `attachment; filename="${filename}"`,
            'X-Robots-Tag': 'noindex, nofollow',
          },
          true,
        );

        if (format === 'svg') {
          const svg = await generateChurchQrSvg(joinUrl);
          return new Response(svg, {
            status: 200,
            headers: {
              ...downloadHeaders,
              'Content-Type': 'image/svg+xml; charset=utf-8',
            },
          });
        }

        const pngBuf = await generateChurchQrPngBuffer(joinUrl);
        return new Response(new Uint8Array(pngBuf), {
          status: 200,
          headers: {
            ...downloadHeaders,
            'Content-Type': 'image/png',
          },
        });
      }

      return jsonNoStoreResponse({ error: 'CHURCH_INVITE_ROUTE_NOT_FOUND' }, 404, {}, true);
    }

    return jsonNoStoreResponse({ error: 'ADMIN_ROUTE_NOT_FOUND' }, 404);
  } catch (err) {
    const mapped = mapChurchManagementPgError(err);
    return jsonNoStoreResponse(
      { error: mapped.code, message: mapped.message },
      mapped.status,
      {},
      subPath.startsWith('/invites'),
    );
  }
}

export interface SharedChurchManagementRouterContext {
  db: Stage2Db;
  rateLimiter: SlidingWindowRateLimiter;
  config?: Stage2RuntimeConfig;
  nowMs?: number;
  inviteSecretsOverride?: Partial<InviteServerSecrets>;
}

/**
 * Shared endpoint router for /api/churches/:churchId/* (class: 'church_management').
 * Supports 'mobile', 'web_consumer', and 'web_admin' tokens with real-time
 * active account check, p_context_church_id match, has_active_church_membership(),
 * and 14-link PostgreSQL RLS verification.
 */
export async function handleSharedChurchManagementRequest(
  req: Request,
  ctx: SharedChurchManagementRouterContext,
): Promise<Response> {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;
  const method = req.method.toUpperCase();
  const config = ctx.config ?? getStage2RuntimeConfig();
  const nowMs = ctx.nowMs ?? Date.now();

  const match = /^\/api\/churches\/([^/]+)(\/.*)?$/.exec(pathname);
  if (!match) {
    return jsonNoStoreResponse({ error: 'CHURCH_ROUTE_NOT_FOUND' }, 404);
  }

  const churchId = match[1];
  const subPath = match[2] || '';
  if (!UUID_REGEX.test(churchId)) {
    return jsonNoStoreResponse({ error: 'INVALID_CHURCH_ID' }, 400);
  }

  const bearerToken = extractBearerToken(req);
  const cookieToken = !bearerToken
    ? (() => {
        const cookieHeader = req.headers.get('cookie');
        if (!cookieHeader) return null;
        for (const part of cookieHeader.split(';')) {
          const eq = part.indexOf('=');
          if (eq === -1) continue;
          if (part.slice(0, eq).trim() === 'ark_consumer_session') {
            return part.slice(eq + 1).trim() || null;
          }
        }
        return null;
      })()
    : null;
  const token = bearerToken ?? cookieToken;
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

  if (!bearerToken && cookieToken && claims.capability !== 'web_consumer') {
    return jsonNoStoreResponse({ error: 'FORBIDDEN_COOKIE_REQUIRES_WEB_CONSUMER' }, 403);
  }

  const capCheck = assertRouteCapability(claims, 'church_management', config.jwtConfig);
  if (!capCheck.allowed) {
    await ctx.db
      .asService((q) =>
        q(
          `SELECT public.log_security_event($1, $2, $3, NULL, $4, 'denied', $5::jsonb)`,
          [
            claims.sub,
            'church_management_capability_denied',
            'church_management',
            churchId,
            JSON.stringify(
              sanitizeAuditMetadata({
                capability: claims.capability,
                reason: capCheck.error,
              }),
            ),
          ],
        ),
      )
      .catch(() => {});
    return jsonNoStoreResponse({ error: capCheck.error, code: 403 }, 403);
  }

  // Enforce p_context_church_id when supplied via header/query
  const contextHeader =
    req.headers.get('x-church-context')?.trim() ||
    url.searchParams.get('contextChurchId')?.trim() ||
    churchId;
  if (contextHeader.toLowerCase() !== churchId.toLowerCase()) {
    return jsonNoStoreResponse({ error: 'FORBIDDEN_CHURCH_CONTEXT_MISMATCH' }, 403);
  }

  // Real-time active account verification
  const accountActive = await ctx.db.asService(async (q) => {
    const rows = await q<{ active: boolean }>(
      `SELECT (status = 'active' AND deleted_at IS NULL AND email_verified_at IS NOT NULL) AS active
       FROM public.accounts WHERE id = $1`,
      [claims.sub],
    );
    return rows[0]?.active === true;
  });

  if (!accountActive) {
    return jsonNoStoreResponse({ error: 'FORBIDDEN_ACCOUNT_INACTIVE_OR_CLOSED' }, 403);
  }

  // Real-time institutional context check (ADR-002)
  const hasContext = await ctx.db.asAuthenticatedRls(claims, async (q) => {
    const res = await q<{ ok: boolean }>(`SELECT public.has_active_church_membership($1) AS ok`, [
      churchId,
    ]);
    return res[0]?.ok === true;
  });

  if (!hasContext) {
    return jsonNoStoreResponse({ error: 'FORBIDDEN_CHURCH_CONTEXT_OR_REVOKED' }, 403);
  }

  if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(method) && !subPath.startsWith('/invites/')) {
    const rl = ctx.rateLimiter.check(
      'church_management_mutations',
      `cm:${getClientKey(req, claims.sub)}`,
      nowMs,
    );
    if (!rl.allowed) {
      return rateLimit429Response(rl);
    }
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
  });
}
