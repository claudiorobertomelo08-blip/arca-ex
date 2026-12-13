// ============================================================================
// ARKA EX — Stage 3 Shared Contracts (Expo Mobile + Consumer Extensions)
// Reuses Stage 2B contracts cleanly while adding Stage 3 pre-media domains:
//   - Deterministic Discovery Search (OBS-20: zero 'Orações', ADR-004: zero counts)
//   - Meu Espaço Artístico (non-video ONLY, OBS-10 no self-promotion)
//   - Manual Church Membership Request (non-QR path -> pending)
//   - Personal User Blocks & Non-Video Moderation Reports (ADR-003)
//   - Essential Notifications & Opt-out (membership & prayer events ONLY)
// ============================================================================

export type Stage3SearchFilter = 'all' | 'musicas' | 'pregacoes' | 'igrejas';

export type NonVideoPortfolioType =
  | 'photo'
  | 'release'
  | 'declarative_discography'
  | 'external_link';

export type NonVideoModerationTargetType =
  | 'account'
  | 'public_profile'
  | 'church'
  | 'artist_profile'
  | 'church_content'
  | 'artist_portfolio_item';

export interface Stage3SearchChurchItem {
  kind: 'church';
  id: string;
  slug: string;
  name: string;
  denomination: string | null;
  city: string | null;
  stateUf: string | null;
  logoUrl: string | null;
  acceptingMemberships: boolean;
  verificationStatus: 'verified';
}

export interface Stage3SearchArtistItem {
  kind: 'artist';
  id: string;
  accountId: string;
  stageName: string;
  bio: string | null;
  photoUrl: string | null;
  genres: string[];
  operationalTier: 'independent_basic' | 'professional_qualified' | 'consolidated';
  verificationStatus: 'pending' | 'verified' | 'rejected';
}

export interface Stage3SearchResponse {
  filter: Stage3SearchFilter;
  query: string;
  churches: Stage3SearchChurchItem[];
  artists: Stage3SearchArtistItem[];
  portfolioItems: Array<{
    id: string;
    artistProfileId: string;
    artistStageName: string;
    itemType: NonVideoPortfolioType;
    title: string;
    description: string | null;
    externalUrl: string | null;
  }>;
}

export interface Stage3ArtistProfileDto {
  id: string;
  accountId: string;
  stageName: string;
  bio: string | null;
  photoUrl: string | null;
  coverUrl: string | null;
  genres: string[];
  socialLinks: unknown[];
  publicProfessionalContacts: Record<string, unknown>;
  planTier: 'basico';
  operationalTier: 'independent_basic' | 'professional_qualified' | 'consolidated';
  verificationStatus: 'pending' | 'verified' | 'rejected';
  qualificationSubmittedAt: string | null;
  qualificationNotes: string | null;
  viewerFollowing?: boolean;
}

export interface Stage3ArtistPortfolioItemDto {
  id: string;
  artistProfileId: string;
  itemType: NonVideoPortfolioType;
  title: string;
  description: string | null;
  mediaUrl: string | null;
  externalUrl: string | null;
  isPublished: boolean;
  createdAt: string;
}

export interface Stage3ModerationReportDto {
  id: string;
  targetType: NonVideoModerationTargetType;
  targetId: string;
  reasonCode: string;
  description: string | null;
  priority: 'critical' | 'high' | 'normal' | 'low';
  status: 'received' | 'in_review' | 'awaiting_clarification' | 'decision_made' | 'closed';
  autoRemoved: false;
  createdAt: string;
}

export interface Stage3NotificationDto {
  id: string;
  eventKey: string;
  eventType: 'membership_decided' | 'prayer_response_received';
  churchId: string | null;
  referenceId: string | null;
  payload: Record<string, unknown>;
  optedOut: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface Stage3UserBlockDto {
  id: string;
  blockedAccountId: string;
  blockedDisplayName: string | null;
  createdAt: string;
}

export interface Stage3ChurchDetailDto {
  church: {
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
    country: string;
    serviceSchedules: unknown[];
    publicContacts: Record<string, unknown>;
    officialLinks: unknown[];
    acceptingMemberships: boolean;
    verificationStatus: 'verified';
  };
  contents: Array<{
    id: string;
    contentType: string;
    title: string;
    body: string | null;
    publishedAt: string | null;
    updatedAt: string;
  }>;
  viewerFollowing: boolean;
  membershipStatus: string | null;
}

export interface Stage3AccountProfileDto {
  id: string;
  personRef: string;
  email: string;
  status: string;
  authProviders: Array<'email' | 'google'>;
  displayName: string;
  bio: string | null;
  avatarUrl: string | null;
  publicContactEmail: string | null;
  publicWhatsapp: string | null;
}
