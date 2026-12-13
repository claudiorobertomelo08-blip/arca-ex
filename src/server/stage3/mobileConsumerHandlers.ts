// ============================================================================
// ARKA EX — Stage 3 Mobile & Consumer Domain Handlers (Etapa 3 Isolated)
// Implements (strictly pre-media Categoria A, zero Bunny/video/metrics/AI):
//   - GET /api/stage3/search (Visitor + Auth deterministic discovery; blocks 'Orações' OBS-20)
//   - GET /api/stage3/artists/:artistId (public artist + non-video portfolio showcase)
//   - Meu Espaço Artístico (artist-space GET/PUT, portfolio non-video, qualification OBS-10)
//   - Manual church membership requests (POST /api/stage3/churches/:id/membership-requests)
//   - Artist follows (POST/DELETE /api/stage3/follows/artists/:artistId, ADR-004 boolean only)
//   - Personal user blocks (GET/POST/DELETE /api/stage3/blocks)
//   - Non-video moderation reports (GET/POST /api/stage3/reports, ADR-003, blocks video/comment)
//   - Essential notifications inbox & opt-out (GET/PATCH /api/stage3/notifications)
//   - Rate Limiting Fase 2C (`edge_app_mutations`: 40 req/min -> 429 Retry-After)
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
import type { Stage3SearchFilter } from '../../types/stage3.ts';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_SEARCH_FILTERS = new Set<Stage3SearchFilter>([
  'all',
  'musicas',
  'pregacoes',
  'igrejas',
]);

const ALLOWED_NON_VIDEO_PORTFOLIO_TYPES = new Set([
  'photo',
  'release',
  'declarative_discography',
  'external_link',
]);

const ALLOWED_NON_VIDEO_MODERATION_TARGETS = new Set([
  'account',
  'public_profile',
  'church',
  'artist_profile',
  'church_content',
  'artist_portfolio_item',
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

function normalizeSearchFilter(rawFilter: string | null): Stage3SearchFilter | 'forbidden_prayer' | 'invalid' {
  if (!rawFilter || !rawFilter.trim()) return 'all';
  const normalized = rawFilter
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (normalized === 'oracoes' || normalized === 'oracao' || normalized === 'prayers' || normalized === 'prayer') {
    return 'forbidden_prayer';
  }
  if (normalized === 'tudo' || normalized === 'all') return 'all';
  if (normalized === 'musicas' || normalized === 'musica' || normalized === 'music') return 'musicas';
  if (normalized === 'pregacoes' || normalized === 'pregacao' || normalized === 'sermons') return 'pregacoes';
  if (normalized === 'igrejas' || normalized === 'igreja' || normalized === 'churches') return 'igrejas';
  return 'invalid';
}

export interface Stage3ConsumerContext {
  db: Stage2Db;
  rateLimiter: SlidingWindowRateLimiter;
  config: Stage2RuntimeConfig;
  nowMs: number;
  sessionCookieName: string;
}

async function resolveOptionalConsumerClaims(
  req: Request,
  ctx: Stage3ConsumerContext,
): Promise<VerifiedSessionClaims | null> {
  const bearer = extractBearerToken(req);
  const cookieToken = !bearer
    ? readCookieValue(req.headers.get('cookie'), ctx.sessionCookieName)
    : null;
  const token = bearer ?? cookieToken;
  if (!token) return null;

  const claims = await verifyHs256Jwt(token, ctx.config.jwtSecret, {
    nowSeconds: Math.floor(ctx.nowMs / 1000),
    jwtConfig: ctx.config.jwtConfig,
  });
  const cap = assertRouteCapability(claims, 'mobile_or_web_consumer', ctx.config.jwtConfig);
  if (!cap.allowed) {
    throw new Error(cap.error);
  }
  return claims;
}

async function requireActiveConsumer(
  req: Request,
  ctx: Stage3ConsumerContext,
): Promise<{ ok: true; claims: VerifiedSessionClaims } | { ok: false; response: Response }> {
  const bearer = extractBearerToken(req);
  const cookieToken = !bearer
    ? readCookieValue(req.headers.get('cookie'), ctx.sessionCookieName)
    : null;
  const token = bearer ?? cookieToken;

  if (!token) {
    return {
      ok: false,
      response: jsonNoStoreResponse({ error: 'UNAUTHORIZED_MISSING_TOKEN' }, 401, {}, true),
    };
  }

  let claims: VerifiedSessionClaims;
  try {
    claims = await verifyHs256Jwt(token, ctx.config.jwtSecret, {
      nowSeconds: Math.floor(ctx.nowMs / 1000),
      jwtConfig: ctx.config.jwtConfig,
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'UNAUTHORIZED_INVALID_TOKEN';
    return {
      ok: false,
      response: jsonNoStoreResponse({ error: code }, 401, {}, true),
    };
  }

  if (!bearer && cookieToken && claims.capability !== 'web_consumer') {
    return {
      ok: false,
      response: jsonNoStoreResponse({ error: 'FORBIDDEN_CAPABILITY', code: 403 }, 403, {}, true),
    };
  }

  const cap = assertRouteCapability(claims, 'mobile_or_web_consumer', ctx.config.jwtConfig);
  if (!cap.allowed) {
    return {
      ok: false,
      response: jsonNoStoreResponse({ error: cap.error, code: 403 }, 403, {}, true),
    };
  }

  const rows = await ctx.db.asService((q) =>
    q<{
      id: string;
      status: string;
      deleted_at: string | null;
      email_verified_at: string | null;
      is_sovereign_admin: boolean;
    }>(
      `SELECT id::text, status::text, deleted_at::text, email_verified_at::text, is_sovereign_admin
       FROM public.accounts
       WHERE id = $1::uuid
       LIMIT 1`,
      [claims.sub],
    ),
  );
  const acc = rows[0];
  if (!acc || acc.deleted_at !== null || acc.status !== 'active' || !acc.email_verified_at) {
    return {
      ok: false,
      response: jsonNoStoreResponse({ error: 'FORBIDDEN_ACCOUNT_INACTIVE_OR_UNVERIFIED' }, 403, {}, true),
    };
  }
  if (acc.is_sovereign_admin) {
    return {
      ok: false,
      response: jsonNoStoreResponse({ error: 'FORBIDDEN_SOVEREIGN_ON_CONSUMER_APP' }, 403, {}, true),
    };
  }

  return { ok: true, claims };
}

export async function handleStage3ConsumerRoutes(
  req: Request,
  url: URL,
  ctx: Stage3ConsumerContext,
): Promise<Response> {
  const pathname = url.pathname;
  const method = req.method.toUpperCase();

  // 1. Deterministic Internal Search (Visitor + Authenticated; OBS-20 zero Orações; ADR-004 zero counts)
  if (pathname === '/api/stage3/search') {
    if (method !== 'GET') {
      return jsonNoStoreResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'GET' }, true);
    }

    const rl = ctx.rateLimiter.check('edge_app_mutations', `s3_search:${getClientKey(req)}`, ctx.nowMs);
    if (!rl.allowed) {
      return rateLimit429Response(rl, { 'Referrer-Policy': 'no-referrer' });
    }

    const parsedFilter = normalizeSearchFilter(url.searchParams.get('filter'));
    if (parsedFilter === 'forbidden_prayer') {
      return jsonNoStoreResponse(
        {
          error: 'OBS20_PRAYER_SEARCH_FORBIDDEN',
          message: 'Pedidos de oração são privados e nunca aparecem na busca pública.',
        },
        403,
        { 'X-Robots-Tag': 'noindex, nofollow' },
        true,
      );
    }
    if (parsedFilter === 'invalid' || !ALLOWED_SEARCH_FILTERS.has(parsedFilter)) {
      return jsonNoStoreResponse({ error: 'INVALID_SEARCH_FILTER' }, 400, {}, true);
    }

    const rawQuery = (url.searchParams.get('q') ?? '').trim().slice(0, 80);
    const likePattern = rawQuery ? `%${rawQuery}%` : '%';

    const result = await ctx.db.asAnon(async (q) => {
      const includeChurches = parsedFilter === 'all' || parsedFilter === 'igrejas';
      const includeArtists =
        parsedFilter === 'all' || parsedFilter === 'musicas' || parsedFilter === 'pregacoes';

      const churches = includeChurches
        ? await q<{
            id: string;
            slug: string;
            name: string;
            denomination: string | null;
            city: string | null;
            state_uf: string | null;
            logo_url: string | null;
            accepting_memberships: boolean;
            verification_status: 'verified';
          }>(
            `SELECT id::text, slug, name, denomination, city, state_uf, logo_url,
                    accepting_memberships, verification_status::text
             FROM public.public_churches_directory_view
             WHERE verification_status = 'verified'
               AND (
                 name ILIKE $1
                 OR COALESCE(denomination, '') ILIKE $1
                 OR COALESCE(city, '') ILIKE $1
               )
             ORDER BY name ASC
             LIMIT 25`,
            [likePattern],
          )
        : [];

      const artists = includeArtists
        ? await q<{
            id: string;
            account_id: string;
            stage_name: string;
            bio: string | null;
            photo_url: string | null;
            genres: string[];
            operational_tier: 'independent_basic' | 'professional_qualified' | 'consolidated';
            verification_status: 'pending' | 'verified' | 'rejected';
          }>(
            `SELECT id::text, account_id::text, stage_name, bio, photo_url, genres,
                    operational_tier::text, verification_status::text
             FROM public.public_artists_directory_view
             WHERE stage_name ILIKE $1
                OR COALESCE(bio, '') ILIKE $1
                OR EXISTS (SELECT 1 FROM unnest(genres) g WHERE g ILIKE $1)
             ORDER BY stage_name ASC
             LIMIT 25`,
            [likePattern],
          )
        : [];

      const portfolioItems =
        parsedFilter === 'all' || parsedFilter === 'musicas'
          ? await q<{
              id: string;
              artist_profile_id: string;
              artist_stage_name: string;
              item_type: 'photo' | 'release' | 'declarative_discography' | 'external_link';
              title: string;
              description: string | null;
              external_url: string | null;
            }>(
              `SELECT api.id::text, api.artist_profile_id::text, ap.stage_name AS artist_stage_name,
                      api.item_type::text, api.title, api.description, api.external_url
               FROM public.artist_portfolio_items api
               JOIN public.public_artists_directory_view ap ON ap.id = api.artist_profile_id
               WHERE api.deleted_at IS NULL
                 AND api.is_published = true
                 AND (api.title ILIKE $1 OR COALESCE(api.description, '') ILIKE $1 OR ap.stage_name ILIKE $1)
               ORDER BY api.created_at DESC
               LIMIT 25`,
              [likePattern],
            )
          : [];

      return { churches, artists, portfolioItems };
    });

    return jsonNoStoreResponse(
      {
        filter: parsedFilter,
        query: rawQuery,
        churches: result.churches.map((c) => ({
          kind: 'church' as const,
          id: c.id,
          slug: c.slug,
          name: c.name,
          denomination: c.denomination,
          city: c.city,
          stateUf: c.state_uf,
          logoUrl: c.logo_url,
          acceptingMemberships: c.accepting_memberships,
          verificationStatus: c.verification_status,
        })),
        artists: result.artists.map((a) => ({
          kind: 'artist' as const,
          id: a.id,
          accountId: a.account_id,
          stageName: a.stage_name,
          bio: a.bio,
          photoUrl: a.photo_url,
          genres: a.genres ?? [],
          operationalTier: a.operational_tier,
          verificationStatus: a.verification_status,
        })),
        portfolioItems: result.portfolioItems.map((p) => ({
          id: p.id,
          artistProfileId: p.artist_profile_id,
          artistStageName: p.artist_stage_name,
          itemType: p.item_type,
          title: p.title,
          description: p.description,
          externalUrl: p.external_url,
        })),
      },
      200,
      { 'X-Robots-Tag': 'noindex, nofollow' },
      true,
    );
  }

  // 2. Public Artist Profile & Non-Video Portfolio (GET /api/stage3/artists/:artistId)
  const artistDetailMatch = /^\/api\/stage3\/artists\/([^/]+)$/.exec(pathname);
  if (artistDetailMatch) {
    if (method !== 'GET') {
      return jsonNoStoreResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'GET' }, true);
    }

    const artistId = artistDetailMatch[1];
    if (!UUID_REGEX.test(artistId)) {
      return jsonNoStoreResponse({ error: 'INVALID_ARTIST_ID' }, 400, {}, true);
    }

    let viewerClaims: VerifiedSessionClaims | null = null;
    try {
      viewerClaims = await resolveOptionalConsumerClaims(req, ctx);
    } catch {
      viewerClaims = null;
    }

    const rows = await ctx.db.asAnon((q) =>
      q<{
        id: string;
        account_id: string;
        stage_name: string;
        bio: string | null;
        photo_url: string | null;
        cover_url: string | null;
        genres: string[];
        social_links: unknown[];
        public_professional_contacts: Record<string, unknown>;
        operational_tier: 'independent_basic' | 'professional_qualified' | 'consolidated';
        verification_status: 'pending' | 'verified' | 'rejected';
      }>(
        `SELECT id::text, account_id::text, stage_name, bio, photo_url, cover_url,
                genres, social_links, public_professional_contacts,
                operational_tier::text, verification_status::text
         FROM public.public_artists_directory_view
         WHERE id = $1::uuid
         LIMIT 1`,
        [artistId],
      ),
    );
    const artist = rows[0];
    if (!artist) {
      return jsonNoStoreResponse({ error: 'ARTIST_NOT_FOUND' }, 404, {}, true);
    }

    const portfolio = await ctx.db.asAnon((q) =>
      q<{
        id: string;
        artist_profile_id: string;
        item_type: 'photo' | 'release' | 'declarative_discography' | 'external_link';
        title: string;
        description: string | null;
        media_url: string | null;
        external_url: string | null;
        created_at: string;
      }>(
        `SELECT id::text, artist_profile_id::text, item_type::text, title, description,
                media_url, external_url, created_at::text
         FROM public.artist_portfolio_items
         WHERE artist_profile_id = $1::uuid AND deleted_at IS NULL AND is_published = true
         ORDER BY created_at DESC`,
        [artistId],
      ),
    );

    let viewerFollowing = false;
    if (viewerClaims) {
      const followRows = await ctx.db.asAuthenticatedRls(viewerClaims, (q) =>
        q<{ exists_flag: boolean }>(
          `SELECT EXISTS (
             SELECT 1 FROM public.follows
             WHERE follower_account_id = auth.uid()
               AND target_type = 'artist'
               AND target_artist_id = $1::uuid
           ) AS exists_flag`,
          [artistId],
        ),
      );
      viewerFollowing = followRows[0]?.exists_flag === true;
    }

    return jsonNoStoreResponse(
      {
        artist: {
          id: artist.id,
          accountId: artist.account_id,
          stageName: artist.stage_name,
          bio: artist.bio,
          photoUrl: artist.photo_url,
          coverUrl: artist.cover_url,
          genres: artist.genres ?? [],
          socialLinks: artist.social_links ?? [],
          publicProfessionalContacts: artist.public_professional_contacts ?? {},
          planTier: 'basico' as const,
          operationalTier: artist.operational_tier,
          verificationStatus: artist.verification_status,
          qualificationSubmittedAt: null,
          qualificationNotes: null,
          viewerFollowing,
        },
        portfolioItems: portfolio.map((p) => ({
          id: p.id,
          artistProfileId: p.artist_profile_id,
          itemType: p.item_type,
          title: p.title,
          description: p.description,
          mediaUrl: p.media_url,
          externalUrl: p.external_url,
          isPublished: true,
          createdAt: p.created_at,
        })),
      },
      200,
      {},
      true,
    );
  }

  // 2B. Public Verified Church Detail & Non-Video Notices (GET /api/stage3/churches/:slugOrId)
  const churchDetailMatch = /^\/api\/stage3\/churches\/([^/]+)$/.exec(pathname);
  if (churchDetailMatch) {
    if (method !== 'GET') {
      return jsonNoStoreResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'GET' }, true);
    }

    const slugOrId = decodeURIComponent(churchDetailMatch[1]).trim().toLowerCase();
    const isUuid = UUID_REGEX.test(slugOrId);

    let viewerClaims: VerifiedSessionClaims | null = null;
    try {
      viewerClaims = await resolveOptionalConsumerClaims(req, ctx);
    } catch {
      viewerClaims = null;
    }

    const churchRows = await ctx.db.asAnon((q) =>
      q<{
        id: string;
        slug: string;
        name: string;
        denomination: string | null;
        bio: string | null;
        logo_url: string | null;
        cover_url: string | null;
        address_line: string | null;
        city: string | null;
        state_uf: string | null;
        country: string;
        service_schedules: unknown[];
        public_contacts: Record<string, unknown>;
        official_links: unknown[];
        accepting_memberships: boolean;
        verification_status: 'verified';
      }>(
        isUuid
          ? `SELECT id::text, slug, name, denomination, bio, logo_url, cover_url,
                    address_line, city, state_uf, country, service_schedules,
                    public_contacts, official_links, accepting_memberships, verification_status::text
             FROM public.public_churches_directory_view
             WHERE id = $1::uuid AND verification_status = 'verified'
             LIMIT 1`
          : `SELECT id::text, slug, name, denomination, bio, logo_url, cover_url,
                    address_line, city, state_uf, country, service_schedules,
                    public_contacts, official_links, accepting_memberships, verification_status::text
             FROM public.public_churches_directory_view
             WHERE slug = $1::text AND verification_status = 'verified'
             LIMIT 1`,
        [slugOrId],
      ),
    );
    const church = churchRows[0];
    if (!church) {
      return jsonNoStoreResponse({ error: 'CHURCH_NOT_FOUND_OR_UNVERIFIED' }, 404, {}, true);
    }

    const contents = await ctx.db.asAnon((q) =>
      q<{
        id: string;
        content_type: string;
        title: string;
        body: string | null;
        published_at: string | null;
        updated_at: string;
      }>(
        `SELECT id::text, content_type::text, title, body, published_at::text, updated_at::text
         FROM public.church_contents
         WHERE church_id = $1::uuid
           AND content_type::text IN ('text', 'notice', 'photo', 'gallery')
         ORDER BY published_at DESC NULLS LAST, updated_at DESC
         LIMIT 25`,
        [church.id],
      ),
    );

    let viewerFollowing = false;
    let membershipStatus: string | null = null;
    if (viewerClaims) {
      const viewerState = await ctx.db.asAuthenticatedRls(viewerClaims, async (q) => {
        const followRows = await q<{ exists_flag: boolean }>(
          `SELECT EXISTS (
             SELECT 1 FROM public.follows
             WHERE follower_account_id = auth.uid()
               AND target_type = 'church'
               AND target_church_id = $1::uuid
           ) AS exists_flag`,
          [church.id],
        );
        const memRows = await q<{ status: string }>(
          `SELECT status::text
           FROM public.church_memberships
           WHERE account_id = auth.uid()
             AND church_id = $1::uuid
             AND deleted_at IS NULL
           ORDER BY updated_at DESC
           LIMIT 1`,
          [church.id],
        );
        return {
          viewerFollowing: followRows[0]?.exists_flag === true,
          membershipStatus: memRows[0]?.status ?? null,
        };
      });
      viewerFollowing = viewerState.viewerFollowing;
      membershipStatus = viewerState.membershipStatus;
    }

    return jsonNoStoreResponse(
      {
        church: {
          id: church.id,
          slug: church.slug,
          name: church.name,
          denomination: church.denomination,
          bio: church.bio,
          logoUrl: church.logo_url,
          coverUrl: church.cover_url,
          addressLine: church.address_line,
          city: church.city,
          stateUf: church.state_uf,
          country: church.country,
          serviceSchedules: church.service_schedules ?? [],
          publicContacts: church.public_contacts ?? {},
          officialLinks: church.official_links ?? [],
          acceptingMemberships: church.accepting_memberships,
          verificationStatus: church.verification_status,
        },
        contents: contents.map((c) => ({
          id: c.id,
          contentType: c.content_type,
          title: c.title,
          body: c.body,
          publishedAt: c.published_at,
          updatedAt: c.updated_at,
        })),
        viewerFollowing,
        membershipStatus,
      },
      200,
      {},
      true,
    );
  }

  // All remaining Stage 3 routes require an authenticated active consumer ('mobile' or 'web_consumer')
  const authResult = await requireActiveConsumer(req, ctx);
  if (!authResult.ok) {
    return authResult.response;
  }
  const { claims } = authResult;

  // 2C. Account & Optional Public Profile (GET/PUT /api/stage3/account/profile)
  if (pathname === '/api/stage3/account/profile') {
    if (method === 'GET') {
      const profileRows = await ctx.db.asAuthenticatedRls(claims, (q) =>
        q<{
          id: string;
          person_ref: string;
          status: string;
          auth_providers: Array<'email' | 'google'>;
          display_name: string | null;
          bio: string | null;
          avatar_url: string | null;
          public_contact_email: string | null;
          public_whatsapp: string | null;
        }>(
          `SELECT a.id::text, a.person_ref::text, a.status::text, a.auth_providers,
                  pp.display_name, pp.bio, pp.avatar_url, pp.public_contact_email, pp.public_whatsapp
           FROM public.accounts a
           LEFT JOIN public.public_profiles pp ON pp.account_id = a.id
           WHERE a.id = auth.uid()
           LIMIT 1`,
        ),
      );
      const row = profileRows[0];
      if (!row) {
        return jsonNoStoreResponse({ error: 'ACCOUNT_NOT_FOUND' }, 404, {}, true);
      }
      const emailRows = await ctx.db.asService((q) =>
        q<{ auth_email: string }>(
          `SELECT auth_email FROM public.accounts WHERE id = $1::uuid LIMIT 1`,
          [claims.sub],
        ),
      );
      return jsonNoStoreResponse(
        {
          profile: {
            id: row.id,
            personRef: row.person_ref,
            email: emailRows[0]?.auth_email ?? '',
            status: row.status,
            authProviders: row.auth_providers,
            displayName: row.display_name ?? 'Membro ARKA EX',
            bio: row.bio,
            avatarUrl: row.avatar_url,
            publicContactEmail: row.public_contact_email,
            publicWhatsapp: row.public_whatsapp,
          },
        },
        200,
        { 'X-Robots-Tag': 'noindex, nofollow' },
        true,
      );
    }

    if (method === 'PUT') {
      const rl = ctx.rateLimiter.check(
        'edge_app_mutations',
        `s3_prof:${getClientKey(req, claims.sub)}`,
        ctx.nowMs,
      );
      if (!rl.allowed) {
        return rateLimit429Response(rl, { 'Referrer-Policy': 'no-referrer' });
      }

      const body = (await req.json().catch(() => ({}))) as {
        displayName?: unknown;
        bio?: unknown;
        avatarUrl?: unknown;
        publicContactEmail?: unknown;
        publicWhatsapp?: unknown;
      };
      const displayName = typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 120) : '';
      if (displayName.length < 2) {
        return jsonNoStoreResponse({ error: 'INVALID_DISPLAY_NAME' }, 400, {}, true);
      }
      const bio = typeof body.bio === 'string' && body.bio.trim() ? body.bio.trim().slice(0, 500) : null;
      const avatarUrl =
        typeof body.avatarUrl === 'string' && body.avatarUrl.trim() ? body.avatarUrl.trim().slice(0, 300) : null;
      const publicContactEmail =
        typeof body.publicContactEmail === 'string' && body.publicContactEmail.trim()
          ? body.publicContactEmail.trim().slice(0, 160)
          : null;
      const publicWhatsapp =
        typeof body.publicWhatsapp === 'string' && body.publicWhatsapp.trim()
          ? body.publicWhatsapp.trim().slice(0, 40)
          : null;

      await ctx.db.asAuthenticatedRls(claims, (q) =>
        q(
          `UPDATE public.public_profiles
           SET display_name = $1,
               bio = $2,
               avatar_url = $3,
               public_contact_email = $4,
               public_whatsapp = $5
           WHERE account_id = auth.uid()`,
          [displayName, bio, avatarUrl, publicContactEmail, publicWhatsapp],
        ),
      );

      const refreshed = await ctx.db.asAuthenticatedRls(claims, (q) =>
        q<{
          id: string;
          person_ref: string;
          status: string;
          auth_providers: Array<'email' | 'google'>;
          display_name: string | null;
          bio: string | null;
          avatar_url: string | null;
          public_contact_email: string | null;
          public_whatsapp: string | null;
        }>(
          `SELECT a.id::text, a.person_ref::text, a.status::text, a.auth_providers,
                  pp.display_name, pp.bio, pp.avatar_url, pp.public_contact_email, pp.public_whatsapp
           FROM public.accounts a
           LEFT JOIN public.public_profiles pp ON pp.account_id = a.id
           WHERE a.id = auth.uid()
           LIMIT 1`,
        ),
      );
      const emailRows = await ctx.db.asService((q) =>
        q<{ auth_email: string }>(
          `SELECT auth_email FROM public.accounts WHERE id = $1::uuid LIMIT 1`,
          [claims.sub],
        ),
      );
      const row = refreshed[0];
      return jsonNoStoreResponse(
        {
          profile: {
            id: row.id,
            personRef: row.person_ref,
            email: emailRows[0]?.auth_email ?? '',
            status: row.status,
            authProviders: row.auth_providers,
            displayName: row.display_name ?? displayName,
            bio: row.bio,
            avatarUrl: row.avatar_url,
            publicContactEmail: row.public_contact_email,
            publicWhatsapp: row.public_whatsapp,
          },
        },
        200,
        { 'X-Robots-Tag': 'noindex, nofollow' },
        true,
      );
    }

    return jsonNoStoreResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'GET, PUT' }, true);
  }

  // 2D. LGPD Account Closure (OBS-24 — POST /api/stage3/account/close)
  if (pathname === '/api/stage3/account/close') {
    if (method !== 'POST') {
      return jsonNoStoreResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'POST' }, true);
    }

    const body = (await req.json().catch(() => ({}))) as { reason?: unknown; confirm?: unknown };
    if (body.confirm !== true) {
      return jsonNoStoreResponse(
        {
          error: 'EXPLICIT_CONFIRMATION_REQUIRED',
          message: 'Confirme explicitamente o encerramento definitivo da sua conta.',
        },
        400,
        {},
        true,
      );
    }

    const reason =
      typeof body.reason === 'string' && body.reason.trim()
        ? body.reason.trim().slice(0, 240)
        : 'user_requested_lgpd_closure';

    await ctx.db.asAuthenticatedRls(claims, (q) =>
      q(`SELECT public.close_my_account($1::text)`, [reason]),
    );

    return jsonNoStoreResponse(
      { ok: true, status: 'closed', message: 'Conta encerrada conforme LGPD (OBS-24).' },
      200,
      { 'X-Robots-Tag': 'noindex, nofollow' },
      true,
    );
  }

  // 3. Manual Membership Request (non-QR organic discovery -> pending)
  const manualMemMatch = /^\/api\/stage3\/churches\/([^/]+)\/membership-requests$/.exec(pathname);
  if (manualMemMatch) {
    if (method !== 'POST') {
      return jsonNoStoreResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'POST' }, true);
    }

    const churchId = manualMemMatch[1];
    if (!UUID_REGEX.test(churchId)) {
      return jsonNoStoreResponse({ error: 'INVALID_CHURCH_ID' }, 400, {}, true);
    }

    const rl = ctx.rateLimiter.check(
      'membership_request',
      `s3_mreq:${getClientKey(req, claims.sub)}`,
      ctx.nowMs,
    );
    if (!rl.allowed) {
      return rateLimit429Response(rl, { 'Referrer-Policy': 'no-referrer' });
    }

    try {
      const rows = await ctx.db.asAuthenticatedRls(claims, (q) =>
        q<{ id: string }>(`SELECT public.request_church_membership($1::uuid) AS id`, [churchId]),
      );
      return jsonNoStoreResponse(
        {
          ok: true,
          membershipId: rows[0]?.id ?? null,
          churchId,
          status: 'pending',
          membershipSource: 'manual_request',
        },
        201,
        { 'X-Robots-Tag': 'noindex, nofollow' },
        true,
      );
    } catch (err) {
      const msg = redactInviteSecrets(err instanceof Error ? err.message : String(err));
      const status =
        msg.includes('CHURCH_NOT_FOUND') || msg.includes('NOT_FOUND')
          ? 404
          : msg.includes('ALREADY') || msg.includes('NOT_ACCEPTING')
            ? 409
            : msg.includes('FORBIDDEN') || msg.includes('BLOCKED')
              ? 403
              : 400;
      return jsonNoStoreResponse({ error: msg }, status, {}, true);
    }
  }

  // 4. Follow / Unfollow Artist (POST/DELETE /api/stage3/follows/artists/:artistId — ADR-004 boolean only)
  const followArtistMatch = /^\/api\/stage3\/follows\/artists\/([^/]+)$/.exec(pathname);
  if (followArtistMatch) {
    const artistId = followArtistMatch[1];
    if (!UUID_REGEX.test(artistId)) {
      return jsonNoStoreResponse({ error: 'INVALID_ARTIST_ID' }, 400, {}, true);
    }

    const rl = ctx.rateLimiter.check(
      'edge_app_mutations',
      `s3_fartist:${getClientKey(req, claims.sub)}`,
      ctx.nowMs,
    );
    if (!rl.allowed) {
      return rateLimit429Response(rl, { 'Referrer-Policy': 'no-referrer' });
    }

    if (method === 'POST') {
      const existsRows = await ctx.db.asService((q) =>
        q<{ id: string }>(
          `SELECT id::text FROM public.artist_profiles WHERE id = $1::uuid AND deleted_at IS NULL LIMIT 1`,
          [artistId],
        ),
      );
      if (!existsRows[0]) {
        return jsonNoStoreResponse({ error: 'ARTIST_NOT_FOUND' }, 404, {}, true);
      }

      const inserted = await ctx.db.asAuthenticatedRls(claims, (q) =>
        q<{ id: string }>(
          `INSERT INTO public.follows (follower_account_id, target_type, target_artist_id)
           VALUES (auth.uid(), 'artist', $1::uuid)
           ON CONFLICT (follower_account_id, target_artist_id) WHERE target_type = 'artist'
           DO NOTHING
           RETURNING id::text`,
          [artistId],
        ),
      );
      return jsonNoStoreResponse(
        { ok: true, following: true, artistId, followId: inserted[0]?.id ?? null },
        201,
        {},
        true,
      );
    }

    if (method === 'DELETE') {
      await ctx.db.asAuthenticatedRls(claims, (q) =>
        q(
          `DELETE FROM public.follows
           WHERE follower_account_id = auth.uid()
             AND target_type = 'artist'
             AND target_artist_id = $1::uuid`,
          [artistId],
        ),
      );
      return jsonNoStoreResponse({ ok: true, following: false, artistId }, 200, {}, true);
    }

    return jsonNoStoreResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'POST, DELETE' }, true);
  }

  // 5. Meu Espaço Artístico (GET/PUT /api/stage3/artist-space — OBS-10 non-video, zero metrics)
  if (pathname === '/api/stage3/artist-space') {
    if (method === 'GET') {
      const data = await ctx.db.asAuthenticatedRls(claims, async (q) => {
        const profiles = await q<{
          id: string;
          account_id: string;
          stage_name: string;
          bio: string | null;
          photo_url: string | null;
          cover_url: string | null;
          genres: string[];
          social_links: unknown[];
          public_professional_contacts: Record<string, unknown>;
          plan_tier: 'basico';
          operational_tier: 'independent_basic' | 'professional_qualified' | 'consolidated';
          verification_status: 'pending' | 'verified' | 'rejected';
          qualification_submitted_at: string | null;
          qualification_notes: string | null;
        }>(
          `SELECT id::text, account_id::text, stage_name, bio, photo_url, cover_url,
                  genres, social_links, public_professional_contacts,
                  plan_tier, operational_tier::text, verification_status::text,
                  qualification_submitted_at::text, qualification_notes
           FROM public.artist_profiles
           WHERE account_id = auth.uid() AND deleted_at IS NULL
           LIMIT 1`,
        );
        const profile = profiles[0] ?? null;
        const portfolio = profile
          ? await q<{
              id: string;
              artist_profile_id: string;
              item_type: 'photo' | 'release' | 'declarative_discography' | 'external_link';
              title: string;
              description: string | null;
              media_url: string | null;
              external_url: string | null;
              is_published: boolean;
              created_at: string;
            }>(
              `SELECT id::text, artist_profile_id::text, item_type::text, title, description,
                      media_url, external_url, is_published, created_at::text
               FROM public.artist_portfolio_items
               WHERE artist_profile_id = $1::uuid AND deleted_at IS NULL
               ORDER BY created_at DESC`,
              [profile.id],
            )
          : [];
        return { profile, portfolio };
      });

      return jsonNoStoreResponse(
        {
          artist: data.profile
            ? {
                id: data.profile.id,
                accountId: data.profile.account_id,
                stageName: data.profile.stage_name,
                bio: data.profile.bio,
                photoUrl: data.profile.photo_url,
                coverUrl: data.profile.cover_url,
                genres: data.profile.genres ?? [],
                socialLinks: data.profile.social_links ?? [],
                publicProfessionalContacts: data.profile.public_professional_contacts ?? {},
                planTier: data.profile.plan_tier,
                operationalTier: data.profile.operational_tier,
                verificationStatus: data.profile.verification_status,
                qualificationSubmittedAt: data.profile.qualification_submitted_at,
                qualificationNotes: data.profile.qualification_notes,
              }
            : null,
          portfolioItems: data.portfolio.map((p) => ({
            id: p.id,
            artistProfileId: p.artist_profile_id,
            itemType: p.item_type,
            title: p.title,
            description: p.description,
            mediaUrl: p.media_url,
            externalUrl: p.external_url,
            isPublished: p.is_published,
            createdAt: p.created_at,
          })),
        },
        200,
        {},
        true,
      );
    }

    if (method === 'PUT') {
      const rl = ctx.rateLimiter.check(
        'edge_app_mutations',
        `s3_artist_put:${getClientKey(req, claims.sub)}`,
        ctx.nowMs,
      );
      if (!rl.allowed) {
        return rateLimit429Response(rl, { 'Referrer-Policy': 'no-referrer' });
      }

      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      // OBS-10 explicit guard against self-promotion attempts
      if (
        body.operationalTier !== undefined ||
        body.operational_tier !== undefined ||
        body.verificationStatus !== undefined ||
        body.verification_status !== undefined ||
        body.planTier !== undefined ||
        body.plan_tier !== undefined
      ) {
        return jsonNoStoreResponse(
          {
            error: 'OBS10_SELF_PROMOTION_BLOCKED',
            message: 'Artista não pode alterar operational_tier, verification_status nem plan_tier.',
          },
          403,
          {},
          true,
        );
      }

      const stageName = typeof body.stageName === 'string' ? body.stageName.trim() : '';
      if (stageName.length < 2) {
        return jsonNoStoreResponse({ error: 'INVALID_STAGE_NAME' }, 400, {}, true);
      }
      const bio = typeof body.bio === 'string' ? body.bio.trim() : null;
      const photoUrl = typeof body.photoUrl === 'string' ? body.photoUrl.trim() : null;
      const coverUrl = typeof body.coverUrl === 'string' ? body.coverUrl.trim() : null;
      const genres = Array.isArray(body.genres)
        ? body.genres.filter((g): g is string => typeof g === 'string' && g.trim().length > 0).slice(0, 8)
        : [];
      const socialLinks = Array.isArray(body.socialLinks) ? body.socialLinks : [];
      const contacts =
        body.publicProfessionalContacts && typeof body.publicProfessionalContacts === 'object'
          ? body.publicProfessionalContacts
          : {};

      const saved = await ctx.db.asAuthenticatedRls(claims, async (q) => {
        const existing = await q<{ id: string }>(
          `SELECT id::text FROM public.artist_profiles WHERE account_id = auth.uid() AND deleted_at IS NULL LIMIT 1`,
        );
        if (existing[0]) {
          const updated = await q<{
            id: string;
            account_id: string;
            stage_name: string;
            bio: string | null;
            photo_url: string | null;
            cover_url: string | null;
            genres: string[];
            social_links: unknown[];
            public_professional_contacts: Record<string, unknown>;
            plan_tier: 'basico';
            operational_tier: 'independent_basic' | 'professional_qualified' | 'consolidated';
            verification_status: 'pending' | 'verified' | 'rejected';
            qualification_submitted_at: string | null;
            qualification_notes: string | null;
          }>(
            `UPDATE public.artist_profiles
             SET stage_name = $1, bio = $2, photo_url = $3, cover_url = $4,
                 genres = $5::text[], social_links = $6::jsonb, public_professional_contacts = $7::jsonb
             WHERE id = $8::uuid AND account_id = auth.uid()
             RETURNING id::text, account_id::text, stage_name, bio, photo_url, cover_url,
                       genres, social_links, public_professional_contacts,
                       plan_tier, operational_tier::text, verification_status::text,
                       qualification_submitted_at::text, qualification_notes`,
            [
              stageName,
              bio,
              photoUrl,
              coverUrl,
              genres,
              JSON.stringify(socialLinks),
              JSON.stringify(contacts),
              existing[0].id,
            ],
          );
          return updated[0];
        }

        const inserted = await q<{
          id: string;
          account_id: string;
          stage_name: string;
          bio: string | null;
          photo_url: string | null;
          cover_url: string | null;
          genres: string[];
          social_links: unknown[];
          public_professional_contacts: Record<string, unknown>;
          plan_tier: 'basico';
          operational_tier: 'independent_basic' | 'professional_qualified' | 'consolidated';
          verification_status: 'pending' | 'verified' | 'rejected';
          qualification_submitted_at: string | null;
          qualification_notes: string | null;
        }>(
          `INSERT INTO public.artist_profiles (
             account_id, stage_name, bio, photo_url, cover_url, genres, social_links, public_professional_contacts
           ) VALUES (
             auth.uid(), $1, $2, $3, $4, $5::text[], $6::jsonb, $7::jsonb
           )
           RETURNING id::text, account_id::text, stage_name, bio, photo_url, cover_url,
                     genres, social_links, public_professional_contacts,
                     plan_tier, operational_tier::text, verification_status::text,
                     qualification_submitted_at::text, qualification_notes`,
          [
            stageName,
            bio,
            photoUrl,
            coverUrl,
            genres,
            JSON.stringify(socialLinks),
            JSON.stringify(contacts),
          ],
        );
        return inserted[0];
      });

      return jsonNoStoreResponse(
        {
          artist: {
            id: saved.id,
            accountId: saved.account_id,
            stageName: saved.stage_name,
            bio: saved.bio,
            photoUrl: saved.photo_url,
            coverUrl: saved.cover_url,
            genres: saved.genres ?? [],
            socialLinks: saved.social_links ?? [],
            publicProfessionalContacts: saved.public_professional_contacts ?? {},
            planTier: saved.plan_tier,
            operationalTier: saved.operational_tier,
            verificationStatus: saved.verification_status,
            qualificationSubmittedAt: saved.qualification_submitted_at,
            qualificationNotes: saved.qualification_notes,
          },
        },
        200,
        {},
        true,
      );
    }

    return jsonNoStoreResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'GET, PUT' }, true);
  }

  // 6. Artist Portfolio Non-Video Items (/api/stage3/artist-space/portfolio)
  if (pathname === '/api/stage3/artist-space/portfolio') {
    if (method !== 'POST') {
      return jsonNoStoreResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'POST' }, true);
    }

    const rl = ctx.rateLimiter.check(
      'edge_app_mutations',
      `s3_portfolio:${getClientKey(req, claims.sub)}`,
      ctx.nowMs,
    );
    if (!rl.allowed) {
      return rateLimit429Response(rl, { 'Referrer-Policy': 'no-referrer' });
    }

    const body = (await req.json().catch(() => ({}))) as {
      itemType?: unknown;
      title?: unknown;
      description?: unknown;
      mediaUrl?: unknown;
      externalUrl?: unknown;
    };
    const itemType = typeof body.itemType === 'string' ? body.itemType.trim() : '';
    if (!ALLOWED_NON_VIDEO_PORTFOLIO_TYPES.has(itemType)) {
      return jsonNoStoreResponse(
        {
          error: 'VIDEO_CONTENT_BLOCKED_BEFORE_STAGE_4',
          message: 'Portfólio artístico na Etapa 3 aceita apenas photo, release, declarative_discography ou external_link.',
        },
        403,
        {},
        true,
      );
    }

    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (title.length < 2) {
      return jsonNoStoreResponse({ error: 'INVALID_PORTFOLIO_TITLE' }, 400, {}, true);
    }

    const created = await ctx.db.asAuthenticatedRls(claims, async (q) => {
      const profileRows = await q<{ id: string }>(
        `SELECT id::text FROM public.artist_profiles WHERE account_id = auth.uid() AND deleted_at IS NULL LIMIT 1`,
      );
      if (!profileRows[0]) return null;
      const inserted = await q<{
        id: string;
        artist_profile_id: string;
        item_type: 'photo' | 'release' | 'declarative_discography' | 'external_link';
        title: string;
        description: string | null;
        media_url: string | null;
        external_url: string | null;
        is_published: boolean;
        created_at: string;
      }>(
        `INSERT INTO public.artist_portfolio_items (
           artist_profile_id, account_id, item_type, title, description, media_url, external_url, is_published
         ) VALUES (
           $1::uuid, auth.uid(), $2::public.artist_portfolio_type, $3, $4, $5, $6, true
         )
         RETURNING id::text, artist_profile_id::text, item_type::text, title, description,
                   media_url, external_url, is_published, created_at::text`,
        [
          profileRows[0].id,
          itemType,
          title,
          typeof body.description === 'string' ? body.description.trim() : null,
          typeof body.mediaUrl === 'string' ? body.mediaUrl.trim() : null,
          typeof body.externalUrl === 'string' ? body.externalUrl.trim() : null,
        ],
      );
      return inserted[0];
    });

    if (!created) {
      return jsonNoStoreResponse({ error: 'ARTIST_PROFILE_REQUIRED_FIRST' }, 404, {}, true);
    }

    return jsonNoStoreResponse(
      {
        item: {
          id: created.id,
          artistProfileId: created.artist_profile_id,
          itemType: created.item_type,
          title: created.title,
          description: created.description,
          mediaUrl: created.media_url,
          externalUrl: created.external_url,
          isPublished: created.is_published,
          createdAt: created.created_at,
        },
      },
      201,
      {},
      true,
    );
  }

  // 6B. Soft Delete Own Artist Portfolio Item (DELETE /api/stage3/artist-space/portfolio/:itemId)
  const portfolioDeleteMatch = /^\/api\/stage3\/artist-space\/portfolio\/([^/]+)$/.exec(pathname);
  if (portfolioDeleteMatch) {
    if (method !== 'DELETE') {
      return jsonNoStoreResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'DELETE' }, true);
    }

    const itemId = portfolioDeleteMatch[1];
    if (!UUID_REGEX.test(itemId)) {
      return jsonNoStoreResponse({ error: 'INVALID_PORTFOLIO_ITEM_ID' }, 400, {}, true);
    }

    const rl = ctx.rateLimiter.check(
      'edge_app_mutations',
      `s3_portfolio_del:${getClientKey(req, claims.sub)}`,
      ctx.nowMs,
    );
    if (!rl.allowed) {
      return rateLimit429Response(rl, { 'Referrer-Policy': 'no-referrer' });
    }

    const deletedRows = await ctx.db.asAuthenticatedRls(claims, (q) =>
      q<{ id: string }>(
        `UPDATE public.artist_portfolio_items
         SET deleted_at = now(), is_published = false
         WHERE id = $1::uuid
           AND account_id = auth.uid()
           AND deleted_at IS NULL
         RETURNING id::text`,
        [itemId],
      ),
    );

    if (!deletedRows[0]) {
      return jsonNoStoreResponse({ error: 'PORTFOLIO_ITEM_NOT_FOUND' }, 404, {}, true);
    }

    return jsonNoStoreResponse({ ok: true, deletedId: deletedRows[0].id }, 200, {}, true);
  }

  // 7. Artist Qualification Submission (OBS-10 manual review queue — never self-promotes)
  if (pathname === '/api/stage3/artist-space/qualification') {
    if (method !== 'POST') {
      return jsonNoStoreResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'POST' }, true);
    }

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    if (body.operationalTier !== undefined || body.verificationStatus !== undefined) {
      return jsonNoStoreResponse({ error: 'OBS10_SELF_PROMOTION_BLOCKED' }, 403, {}, true);
    }

    const notes = typeof body.qualificationNotes === 'string' ? body.qualificationNotes.trim() : '';
    if (notes.length < 4) {
      return jsonNoStoreResponse({ error: 'INVALID_QUALIFICATION_NOTES' }, 400, {}, true);
    }

    const updated = await ctx.db.asAuthenticatedRls(claims, (q) =>
      q<{
        id: string;
        account_id: string;
        stage_name: string;
        operational_tier: 'independent_basic' | 'professional_qualified' | 'consolidated';
        verification_status: 'pending' | 'verified' | 'rejected';
        qualification_submitted_at: string | null;
        qualification_notes: string | null;
      }>(
        `UPDATE public.artist_profiles
         SET qualification_submitted_at = now(), qualification_notes = $1
         WHERE account_id = auth.uid() AND deleted_at IS NULL
         RETURNING id::text, account_id::text, stage_name, operational_tier::text,
                   verification_status::text, qualification_submitted_at::text, qualification_notes`,
        [notes],
      ),
    );
    if (!updated[0]) {
      return jsonNoStoreResponse({ error: 'ARTIST_PROFILE_REQUIRED_FIRST' }, 404, {}, true);
    }

    return jsonNoStoreResponse(
      {
        artist: {
          id: updated[0].id,
          accountId: updated[0].account_id,
          stageName: updated[0].stage_name,
          bio: null,
          photoUrl: null,
          coverUrl: null,
          genres: [],
          socialLinks: [],
          publicProfessionalContacts: {},
          planTier: 'basico' as const,
          operationalTier: updated[0].operational_tier,
          verificationStatus: updated[0].verification_status,
          qualificationSubmittedAt: updated[0].qualification_submitted_at,
          qualificationNotes: updated[0].qualification_notes,
        },
      },
      200,
      {},
      true,
    );
  }

  // 8. Personal User Blocks (GET/POST /api/stage3/blocks, DELETE /api/stage3/blocks/:blockedAccountId)
  if (pathname === '/api/stage3/blocks') {
    if (method === 'GET') {
      const blocks = await ctx.db.asAuthenticatedRls(claims, (q) =>
        q<{ id: string; blocked_account_id: string; display_name: string | null; created_at: string }>(
          `SELECT ub.id::text, ub.blocked_account_id::text, pp.display_name, ub.created_at::text
           FROM public.user_blocks ub
           LEFT JOIN public.public_profiles pp ON pp.account_id = ub.blocked_account_id
           WHERE ub.blocker_account_id = auth.uid()
           ORDER BY ub.created_at DESC`,
        ),
      );
      return jsonNoStoreResponse(
        {
          blocks: blocks.map((b) => ({
            id: b.id,
            blockedAccountId: b.blocked_account_id,
            blockedDisplayName: b.display_name,
            createdAt: b.created_at,
          })),
        },
        200,
        {},
        true,
      );
    }

    if (method === 'POST') {
      const rl = ctx.rateLimiter.check(
        'edge_app_mutations',
        `s3_block:${getClientKey(req, claims.sub)}`,
        ctx.nowMs,
      );
      if (!rl.allowed) {
        return rateLimit429Response(rl, { 'Referrer-Policy': 'no-referrer' });
      }

      const body = (await req.json().catch(() => ({}))) as { blockedAccountId?: unknown };
      const blockedId = typeof body.blockedAccountId === 'string' ? body.blockedAccountId.trim() : '';
      if (!UUID_REGEX.test(blockedId)) {
        return jsonNoStoreResponse({ error: 'INVALID_ACCOUNT_ID' }, 400, {}, true);
      }
      if (blockedId.toLowerCase() === claims.sub.toLowerCase()) {
        return jsonNoStoreResponse({ error: 'CANNOT_BLOCK_SELF' }, 400, {}, true);
      }

      const inserted = await ctx.db.asAuthenticatedRls(claims, async (q) => {
        const res = await q<{ id: string; blocked_account_id: string; created_at: string }>(
          `INSERT INTO public.user_blocks (blocker_account_id, blocked_account_id)
           VALUES (auth.uid(), $1::uuid)
           ON CONFLICT (blocker_account_id, blocked_account_id) DO NOTHING
           RETURNING id::text, blocked_account_id::text, created_at::text`,
          [blockedId],
        );
        if (res[0]) return res[0];
        const existing = await q<{ id: string; blocked_account_id: string; created_at: string }>(
          `SELECT id::text, blocked_account_id::text, created_at::text
           FROM public.user_blocks
           WHERE blocker_account_id = auth.uid() AND blocked_account_id = $1::uuid
           LIMIT 1`,
          [blockedId],
        );
        return existing[0];
      });

      return jsonNoStoreResponse(
        {
          block: {
            id: inserted.id,
            blockedAccountId: inserted.blocked_account_id,
            blockedDisplayName: null,
            createdAt: inserted.created_at,
          },
        },
        201,
        {},
        true,
      );
    }

    return jsonNoStoreResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'GET, POST' }, true);
  }

  const blockDeleteMatch = /^\/api\/stage3\/blocks\/([^/]+)$/.exec(pathname);
  if (blockDeleteMatch) {
    if (method !== 'DELETE') {
      return jsonNoStoreResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'DELETE' }, true);
    }
    const blockedId = blockDeleteMatch[1];
    if (!UUID_REGEX.test(blockedId)) {
      return jsonNoStoreResponse({ error: 'INVALID_ACCOUNT_ID' }, 400, {}, true);
    }

    await ctx.db.asAuthenticatedRls(claims, (q) =>
      q(
        `DELETE FROM public.user_blocks WHERE blocker_account_id = auth.uid() AND blocked_account_id = $1::uuid`,
        [blockedId],
      ),
    );
    return jsonNoStoreResponse({ ok: true, blockedAccountId: blockedId }, 200, {}, true);
  }

  // 9. Moderation Reports (Non-video ONLY per ADR-003 — blocks video/comment targets; reporter anonymity preserved)
  if (pathname === '/api/stage3/reports') {
    if (method === 'GET') {
      const ownReports = await ctx.db.asAuthenticatedRls(claims, (q) =>
        q<{
          id: string;
          target_type: string;
          target_id: string;
          reason_code: string;
          description: string | null;
          priority: 'critical' | 'high' | 'normal' | 'low';
          status: 'received' | 'in_review' | 'awaiting_clarification' | 'decision_made' | 'closed';
          auto_removed: false;
          created_at: string;
        }>(
          `SELECT id::text, target_type::text, target_id::text, reason_code, description,
                  priority::text, status::text, auto_removed, created_at::text
           FROM public.moderation_reports
           ORDER BY created_at DESC`,
        ),
      );
      return jsonNoStoreResponse(
        {
          reports: ownReports.map((r) => ({
            id: r.id,
            targetType: r.target_type,
            targetId: r.target_id,
            reasonCode: r.reason_code,
            description: r.description,
            priority: r.priority,
            status: r.status,
            autoRemoved: r.auto_removed,
            createdAt: r.created_at,
          })),
        },
        200,
        {},
        true,
      );
    }

    if (method === 'POST') {
      const rl = ctx.rateLimiter.check(
        'edge_app_mutations',
        `s3_report:${getClientKey(req, claims.sub)}`,
        ctx.nowMs,
      );
      if (!rl.allowed) {
        return rateLimit429Response(rl, { 'Referrer-Policy': 'no-referrer' });
      }

      const body = (await req.json().catch(() => ({}))) as {
        targetType?: unknown;
        targetId?: unknown;
        reportedAuthorAccountId?: unknown;
        reasonCode?: unknown;
        description?: unknown;
      };
      const targetType = typeof body.targetType === 'string' ? body.targetType.trim() : '';
      if (!ALLOWED_NON_VIDEO_MODERATION_TARGETS.has(targetType)) {
        return jsonNoStoreResponse(
          {
            error: 'VIDEO_MODERATION_BLOCKED_BEFORE_STAGE_4',
            message: 'Denúncias de vídeo/comentário pertencem exclusivamente à Etapa 4 pós-D-05.',
          },
          403,
          {},
          true,
        );
      }

      const targetId = typeof body.targetId === 'string' ? body.targetId.trim() : '';
      if (!UUID_REGEX.test(targetId)) {
        return jsonNoStoreResponse({ error: 'INVALID_TARGET_ID' }, 400, {}, true);
      }
      const reasonCode = typeof body.reasonCode === 'string' ? body.reasonCode.trim() : '';
      if (reasonCode.length < 2) {
        return jsonNoStoreResponse({ error: 'INVALID_REASON_CODE' }, 400, {}, true);
      }
      const authorId =
        typeof body.reportedAuthorAccountId === 'string' && UUID_REGEX.test(body.reportedAuthorAccountId)
          ? body.reportedAuthorAccountId
          : null;

      try {
        const inserted = await ctx.db.asAuthenticatedRls(claims, (q) =>
          q<{
            id: string;
            target_type: string;
            target_id: string;
            reason_code: string;
            description: string | null;
            priority: 'critical' | 'high' | 'normal' | 'low';
            status: 'received' | 'in_review' | 'awaiting_clarification' | 'decision_made' | 'closed';
            auto_removed: false;
            created_at: string;
          }>(
            `INSERT INTO public.moderation_reports (
               reporter_account_id, target_type, target_id, reported_author_account_id,
               reason_code, description, priority
             ) VALUES (
               auth.uid(), $1::public.moderation_target_type, $2::uuid, $3::uuid, $4, $5, 'normal'
             )
             RETURNING id::text, target_type::text, target_id::text, reason_code, description,
                       priority::text, status::text, auto_removed, created_at::text`,
            [
              targetType,
              targetId,
              authorId,
              reasonCode,
              typeof body.description === 'string' ? body.description.trim() : null,
            ],
          ),
        );

        const r = inserted[0];
        return jsonNoStoreResponse(
          {
            report: {
              id: r.id,
              targetType: r.target_type,
              targetId: r.target_id,
              reasonCode: r.reason_code,
              description: r.description,
              priority: r.priority,
              status: r.status,
              autoRemoved: r.auto_removed,
              createdAt: r.created_at,
            },
          },
          201,
          {},
          true,
        );
      } catch (err) {
        const msg = redactInviteSecrets(err instanceof Error ? err.message : String(err));
        const status = msg.includes('ADR003_') || msg.includes('FORBIDDEN') ? 403 : 400;
        return jsonNoStoreResponse({ error: msg }, status, {}, true);
      }
    }

    return jsonNoStoreResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'GET, POST' }, true);
  }

  // 10. Essential Notifications Inbox & Opt-out (/api/stage3/notifications)
  if (pathname === '/api/stage3/notifications') {
    if (method !== 'GET') {
      return jsonNoStoreResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'GET' }, true);
    }

    const rows = await ctx.db.asAuthenticatedRls(claims, (q) =>
      q<{
        id: string;
        event_key: string;
        event_type: 'membership_decided' | 'prayer_response_received';
        church_id: string | null;
        reference_id: string | null;
        payload: Record<string, unknown>;
        opted_out: boolean;
        read_at: string | null;
        created_at: string;
      }>(
        `SELECT id::text, event_key, event_type::text, church_id::text, reference_id::text,
                payload, opted_out, read_at::text, created_at::text
         FROM public.essential_notifications
         WHERE recipient_account_id = auth.uid()
         ORDER BY created_at DESC
         LIMIT 50`,
      ),
    );

    return jsonNoStoreResponse(
      {
        notifications: rows.map((n) => ({
          id: n.id,
          eventKey: n.event_key,
          eventType: n.event_type,
          churchId: n.church_id,
          referenceId: n.reference_id,
          payload: n.payload ?? {},
          optedOut: n.opted_out,
          readAt: n.read_at,
          createdAt: n.created_at,
        })),
      },
      200,
      {},
      true,
    );
  }

  const notifPatchMatch = /^\/api\/stage3\/notifications\/([^/]+)$/.exec(pathname);
  if (notifPatchMatch) {
    if (method !== 'PATCH') {
      return jsonNoStoreResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'PATCH' }, true);
    }

    const notifId = notifPatchMatch[1];
    if (!UUID_REGEX.test(notifId)) {
      return jsonNoStoreResponse({ error: 'INVALID_NOTIFICATION_ID' }, 400, {}, true);
    }

    const body = (await req.json().catch(() => ({}))) as {
      read?: unknown;
      optedOut?: unknown;
    };

    const updated = await ctx.db.asAuthenticatedRls(claims, (q) =>
      q<{
        id: string;
        event_key: string;
        event_type: 'membership_decided' | 'prayer_response_received';
        church_id: string | null;
        reference_id: string | null;
        payload: Record<string, unknown>;
        opted_out: boolean;
        read_at: string | null;
        created_at: string;
      }>(
        `UPDATE public.essential_notifications
         SET opted_out = COALESCE($1::boolean, opted_out),
             read_at = CASE WHEN $2::boolean = true THEN COALESCE(read_at, now()) ELSE read_at END
         WHERE id = $3::uuid AND recipient_account_id = auth.uid()
         RETURNING id::text, event_key, event_type::text, church_id::text, reference_id::text,
                   payload, opted_out, read_at::text, created_at::text`,
        [
          typeof body.optedOut === 'boolean' ? body.optedOut : null,
          body.read === true ? true : null,
          notifId,
        ],
      ),
    );
    if (!updated[0]) {
      return jsonNoStoreResponse({ error: 'NOTIFICATION_NOT_FOUND' }, 404, {}, true);
    }

    const n = updated[0];
    return jsonNoStoreResponse(
      {
        notification: {
          id: n.id,
          eventKey: n.event_key,
          eventType: n.event_type,
          churchId: n.church_id,
          referenceId: n.reference_id,
          payload: n.payload ?? {},
          optedOut: n.opted_out,
          readAt: n.read_at,
          createdAt: n.created_at,
        },
      },
      200,
      {},
      true,
    );
  }

  return jsonNoStoreResponse({ error: 'STAGE3_ROUTE_NOT_FOUND' }, 404, {}, true);
}
