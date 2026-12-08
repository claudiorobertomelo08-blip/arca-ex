// ============================================================================
// ARKA EX — Stage 2B Public Web SEO & Schema.org/Church Helpers (Bloco B3)
// Implements D2B-02 indexing rules and ADR-004 strict zero-metrics / zero-PII
// guarantees across generateMetadata(), canonical URLs, and JSON-LD output.
// ============================================================================

import type { Metadata } from 'next';
import type { PublicChurchSlugResolution } from '../../../../src/server/stage2b/publicQueries.ts';

const DEFAULT_PUBLIC_ORIGIN = 'https://arkaex.org';

export function getPublicSiteOrigin(): string {
  const candidates = [
    process.env.ARKA_PUBLIC_ORIGIN,
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.APP_URL,
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    const trimmed = raw.trim();
    if (!trimmed || trimmed === 'MY_APP_URL') continue;
    try {
      const url = new URL(trimmed);
      if (url.protocol === 'https:' || url.protocol === 'http:') {
        return url.origin.replace(/\/+$/, '');
      }
    } catch {
      // Ignore malformed env placeholder and fall back safely
    }
  }

  return DEFAULT_PUBLIC_ORIGIN;
}

function clampDescription(input: string, max = 160): string {
  const normalized = input.replace(/\s+/g, ' ').trim();
  if (normalized.length <= max) return normalized;
  return `${normalized.slice(0, max - 1).trimEnd()}…`;
}

function clampTitle(input: string, max = 65): string {
  const normalized = input.replace(/\s+/g, ' ').trim();
  if (normalized.length <= max) return normalized;
  return `${normalized.slice(0, max - 1).trimEnd()}…`;
}

function sanitizeSafePublicUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Reject non-URL or javascript:/data: payloads
  }
  return null;
}

export function buildChurchMetadata(
  resolved: PublicChurchSlugResolution,
  _requestedSlug: string,
): Metadata {
  if (!resolved.found || !resolved.church) {
    return {
      title: 'Página institucional não encontrada — ARKA EX',
      description: 'O endereço institucional solicitado não está disponível publicamente no ARKA EX.',
      robots: {
        index: false,
        follow: false,
        nocache: true,
      },
    };
  }

  if (resolved.church.verificationStatus === 'pending') {
    const pendingTitle = clampTitle(`${resolved.church.name} — Verificação Institucional | ARKA EX`);
    const pendingDescription = clampDescription(
      `Cadastro institucional de ${resolved.church.name} em verificação no ARKA EX. Conteúdos públicos indisponíveis até conclusão.`,
    );

    return {
      title: pendingTitle,
      description: pendingDescription,
      robots: {
        index: false,
        follow: false,
        nocache: true,
      },
    };
  }

  const church = resolved.church;
  const origin = getPublicSiteOrigin();
  const canonicalUrl = `${origin}/igrejas/${church.slug}`;
  const locationParts = [church.city, church.stateUf].filter(
    (part): part is string => typeof part === 'string' && part.trim().length > 0,
  );
  const locationSuffix = locationParts.length > 0 ? ` — ${locationParts.join('/')}` : '';
  const title = clampTitle(`${church.name}${locationSuffix} | ARKA EX`);

  const fallbackDescParts = [
    church.name,
    church.denomination ? `(${church.denomination})` : null,
    locationParts.length > 0 ? `em ${locationParts.join(', ')}` : null,
    '— página institucional oficial verificada no ARKA EX.',
  ].filter(Boolean);

  const description = clampDescription(
    church.bio && church.bio.trim().length >= 24
      ? church.bio
      : fallbackDescParts.join(' '),
  );

  const ogImage = sanitizeSafePublicUrl(church.coverUrl) ?? sanitizeSafePublicUrl(church.logoUrl);

  return {
    title,
    description,
    robots: {
      index: true,
      follow: true,
    },
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      type: 'website',
      locale: 'pt_BR',
      url: canonicalUrl,
      title,
      description,
      siteName: 'ARKA EX',
      ...(ogImage ? { images: [{ url: ogImage, alt: church.name }] } : {}),
    },
    twitter: {
      card: ogImage ? 'summary_large_image' : 'summary',
      title,
      description,
      ...(ogImage ? { images: [ogImage] } : {}),
    },
  };
}

export interface ChurchJsonLdPayload {
  '@context': 'https://schema.org';
  '@type': 'Church';
  '@id': string;
  name: string;
  url: string;
  description?: string;
  logo?: string;
  image?: string;
  address?: {
    '@type': 'PostalAddress';
    streetAddress?: string;
    addressLocality?: string;
    addressRegion?: string;
    addressCountry?: string;
  };
  sameAs?: string[];
}

/**
 * Generates Schema.org/Church JSON-LD strictly for VERIFIED churches.
 * ADR-004 invariant: ZERO member counts, ZERO follower counts, ZERO PII.
 */
export function buildChurchJsonLd(
  resolved: PublicChurchSlugResolution,
): ChurchJsonLdPayload | null {
  if (!resolved.found || !resolved.church || resolved.church.verificationStatus !== 'verified') {
    return null;
  }

  const church = resolved.church;
  const origin = getPublicSiteOrigin();
  const churchUrl = `${origin}/igrejas/${church.slug}`;

  const logo = sanitizeSafePublicUrl(church.logoUrl);
  const cover = sanitizeSafePublicUrl(church.coverUrl);

  const sameAs = church.officialLinks
    .map((entry) => (typeof entry === 'string' ? entry : entry?.url))
    .map((url) => sanitizeSafePublicUrl(url))
    .filter((url): url is string => url !== null);

  const hasAddress = Boolean(
    church.addressLine || church.city || church.stateUf || church.country,
  );

  const payload: ChurchJsonLdPayload = {
    '@context': 'https://schema.org',
    '@type': 'Church',
    '@id': `${churchUrl}#church`,
    name: church.name,
    url: churchUrl,
  };

  if (church.bio && church.bio.trim().length > 0) {
    payload.description = clampDescription(church.bio, 300);
  }
  if (logo) {
    payload.logo = logo;
  }
  if (cover) {
    payload.image = cover;
  }
  if (hasAddress) {
    payload.address = {
      '@type': 'PostalAddress',
      ...(church.addressLine ? { streetAddress: church.addressLine } : {}),
      ...(church.city ? { addressLocality: church.city } : {}),
      ...(church.stateUf ? { addressRegion: church.stateUf } : {}),
      ...(church.country ? { addressCountry: church.country } : {}),
    };
  }
  if (sameAs.length > 0) {
    payload.sameAs = sameAs;
  }

  return payload;
}

export function serializeJsonLdSafe(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}
