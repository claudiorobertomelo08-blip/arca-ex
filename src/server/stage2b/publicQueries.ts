// ============================================================================
// ARKA EX — Stage 2B Public SSR Read-Only Queries (Bloco B3)
// Strictly executes inside ROLE anon transactions via getSharedStage2Db() or an
// injected isolated Stage2Db. Zero service_role, zero admin privileges, zero PII,
// and zero ADR-004 engagement counters.
// ============================================================================

import { getSharedStage2Db, type Stage2Db } from '../stage2/db.ts';

export type PublicVerificationStatus = 'verified' | 'pending';

export interface PublicChurchContentItem {
  id: string;
  contentType: string;
  title: string;
  body: string | null;
  mediaUrls: unknown[];
  publishedAt: string | null;
  updatedAt: string;
}

export interface VerifiedPublicChurchProfile {
  id: string;
  slug: string;
  name: string;
  denomination: string | null;
  bio: string | null;
  logoUrl: string | null;
  coverUrl: string | null;
  addressLine: string | null;
  city: string | null;
  stateUf: string | null;
  country: string | null;
  serviceSchedules: Array<{
    day?: string;
    time?: string;
    label?: string;
    [key: string]: unknown;
  }>;
  publicContacts: Record<string, string | null | undefined>;
  officialLinks: Array<string | { label?: string; url?: string }>;
  acceptingMemberships: boolean;
  verificationStatus: 'verified';
  updatedAt: string;
}

export interface PendingMinimalChurchProfile {
  slug: string;
  name: string;
  verificationStatus: 'pending';
}

export type ResolvedPublicChurchProfile =
  | VerifiedPublicChurchProfile
  | PendingMinimalChurchProfile;

export interface PublicChurchSeoState {
  indexable: boolean;
  robots: 'index, follow' | 'noindex, nofollow';
  inSitemap: boolean;
  inDirectory: boolean;
  verificationNotice: boolean;
  verificationNoticeMessage: string | null;
}

export interface PublicChurchSlugResolution {
  found: boolean;
  church: ResolvedPublicChurchProfile | null;
  contents: PublicChurchContentItem[];
  seo: PublicChurchSeoState;
}

export interface PublicSitemapChurchEntry {
  id: string;
  slug: string;
  updatedAt: string;
}

export interface PublicDirectoryChurchEntry {
  id: string;
  slug: string;
  name: string;
  denomination: string | null;
  bio: string | null;
  logoUrl: string | null;
  city: string | null;
  stateUf: string | null;
  country: string | null;
  acceptingMemberships: boolean;
  verificationStatus: 'verified';
}

type DbResolverFn = () => Promise<Stage2Db>;

let customDbResolver: DbResolverFn | null = null;

/**
 * Allows automated SSR/Next.js integration tests to bind an isolated PGlite
 * Stage2Db during test execution without modifying production behavior.
 */
export function setPublicQueriesDbResolver(resolver: DbResolverFn | null): void {
  customDbResolver = resolver;
}

export async function getPublicStage2bDb(dbOverride?: Stage2Db): Promise<Stage2Db> {
  if (dbOverride) return dbOverride;
  if (customDbResolver) return customDbResolver();
  return getSharedStage2Db();
}

async function resolvePublicDb(dbOverride?: Stage2Db): Promise<Stage2Db> {
  return getPublicStage2bDb(dbOverride);
}

const NOT_FOUND_RESOLUTION: PublicChurchSlugResolution = {
  found: false,
  church: null,
  contents: [],
  seo: {
    indexable: false,
    robots: 'noindex, nofollow',
    inSitemap: false,
    inDirectory: false,
    verificationNotice: false,
    verificationNoticeMessage: null,
  },
};

export async function resolvePublicChurchBySlug(
  slug: string,
  dbOverride?: Stage2Db,
): Promise<PublicChurchSlugResolution> {
  if (!slug || typeof slug !== 'string') {
    return NOT_FOUND_RESOLUTION;
  }

  const db = await resolvePublicDb(dbOverride);
  const raw = await db.asAnon(async (q) => {
    const rows = await q<{ res: unknown }>(
      `SELECT public.resolve_public_church_by_slug($1) AS res`,
      [slug],
    );
    return rows[0]?.res ?? null;
  });

  if (!raw || typeof raw !== 'object') {
    return NOT_FOUND_RESOLUTION;
  }

  const parsed = raw as {
    found?: boolean;
    church?: Record<string, unknown> | null;
    contents?: unknown[];
    seo?: Partial<PublicChurchSeoState>;
  };

  if (!parsed.found || !parsed.church || typeof parsed.church !== 'object') {
    return NOT_FOUND_RESOLUTION;
  }

  const verificationStatus = parsed.church.verificationStatus;
  if (verificationStatus === 'pending') {
    return {
      found: true,
      church: {
        slug: String(parsed.church.slug ?? ''),
        name: String(parsed.church.name ?? ''),
        verificationStatus: 'pending',
      },
      contents: [],
      seo: {
        indexable: false,
        robots: 'noindex, nofollow',
        inSitemap: false,
        inDirectory: false,
        verificationNotice: true,
        verificationNoticeMessage:
          typeof parsed.seo?.verificationNoticeMessage === 'string' &&
          parsed.seo.verificationNoticeMessage.length > 0
            ? parsed.seo.verificationNoticeMessage
            : 'Cadastro em verificação institucional. Os conteúdos públicos e o ingresso por QR Code permanecem indisponíveis até a conclusão da verificação.',
      },
    };
  }

  if (verificationStatus !== 'verified') {
    return NOT_FOUND_RESOLUTION;
  }

  const rawSchedules = Array.isArray(parsed.church.serviceSchedules)
    ? parsed.church.serviceSchedules
    : [];
  const rawLinks = Array.isArray(parsed.church.officialLinks)
    ? parsed.church.officialLinks
    : [];
  const rawContacts =
    parsed.church.publicContacts && typeof parsed.church.publicContacts === 'object'
      ? (parsed.church.publicContacts as Record<string, string | null | undefined>)
      : {};

  const contents: PublicChurchContentItem[] = Array.isArray(parsed.contents)
    ? parsed.contents
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item) => ({
          id: String(item.id ?? ''),
          contentType: String(item.contentType ?? 'notice'),
          title: String(item.title ?? ''),
          body: typeof item.body === 'string' ? item.body : null,
          mediaUrls: Array.isArray(item.mediaUrls) ? item.mediaUrls : [],
          publishedAt: typeof item.publishedAt === 'string' ? item.publishedAt : null,
          updatedAt: String(item.updatedAt ?? ''),
        }))
    : [];

  return {
    found: true,
    church: {
      id: String(parsed.church.id ?? ''),
      slug: String(parsed.church.slug ?? ''),
      name: String(parsed.church.name ?? ''),
      denomination:
        typeof parsed.church.denomination === 'string' ? parsed.church.denomination : null,
      bio: typeof parsed.church.bio === 'string' ? parsed.church.bio : null,
      logoUrl: typeof parsed.church.logoUrl === 'string' ? parsed.church.logoUrl : null,
      coverUrl: typeof parsed.church.coverUrl === 'string' ? parsed.church.coverUrl : null,
      addressLine:
        typeof parsed.church.addressLine === 'string' ? parsed.church.addressLine : null,
      city: typeof parsed.church.city === 'string' ? parsed.church.city : null,
      stateUf: typeof parsed.church.stateUf === 'string' ? parsed.church.stateUf : null,
      country: typeof parsed.church.country === 'string' ? parsed.church.country : null,
      serviceSchedules: rawSchedules as VerifiedPublicChurchProfile['serviceSchedules'],
      publicContacts: rawContacts,
      officialLinks: rawLinks as VerifiedPublicChurchProfile['officialLinks'],
      acceptingMemberships: Boolean(parsed.church.acceptingMemberships),
      verificationStatus: 'verified',
      updatedAt: String(parsed.church.updatedAt ?? ''),
    },
    contents,
    seo: {
      indexable: true,
      robots: 'index, follow',
      inSitemap: true,
      inDirectory: true,
      verificationNotice: false,
      verificationNoticeMessage: null,
    },
  };
}

export async function listVerifiedSitemapChurches(
  dbOverride?: Stage2Db,
): Promise<PublicSitemapChurchEntry[]> {
  const db = await resolvePublicDb(dbOverride);
  return db.asAnon(async (q) => {
    const rows = await q<{
      id: string;
      slug: string;
      updated_at: string;
    }>(
      `SELECT id::text, slug, updated_at::text
       FROM public.public_churches_sitemap_view
       ORDER BY updated_at DESC, slug ASC`,
    );
    return rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      updatedAt: row.updated_at,
    }));
  });
}

export async function listVerifiedDirectoryChurches(
  dbOverride?: Stage2Db,
): Promise<PublicDirectoryChurchEntry[]> {
  const db = await resolvePublicDb(dbOverride);
  return db.asAnon(async (q) => {
    const rows = await q<{
      id: string;
      slug: string;
      name: string;
      denomination: string | null;
      bio: string | null;
      logo_url: string | null;
      city: string | null;
      state_uf: string | null;
      country: string | null;
      accepting_memberships: boolean;
      verification_status: string;
    }>(
      `SELECT id::text, slug, name, denomination, bio, logo_url, city, state_uf, country,
              accepting_memberships, verification_status::text
       FROM public.public_churches_directory_view
       WHERE verification_status = 'verified'
       ORDER BY name ASC
       LIMIT 48`,
    );
    return rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      denomination: row.denomination,
      bio: row.bio,
      logoUrl: row.logo_url,
      city: row.city,
      stateUf: row.state_uf,
      country: row.country,
      acceptingMemberships: row.accepting_memberships,
      verificationStatus: 'verified',
    }));
  });
}
