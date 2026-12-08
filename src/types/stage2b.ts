// ============================================================================
// ARKA EX — Stage 2B Shared Types (Capabilities, Invites, Public SEO & B2)
// Contracts aligned with D2B-01..D2B-09, ADR-001 Rev.1, ADR-002 Rev.1 & B1 SQL.
// ============================================================================

import type { AuthLevel, SessionChurchSummary } from './stage2.ts';

export type ClientCapability = 'mobile' | 'web_consumer' | 'web_admin';

export type InviteStatus = 'active' | 'paused' | 'revoked' | 'rotated';

export type InviteManagementAction =
  | 'activate_initial'
  | 'pause'
  | 'resume'
  | 'rotate'
  | 'revoke';

export type InviteResolutionState =
  | 'ok_valid'
  | 'not_found'
  | 'church_not_verified'
  | 'not_accepting_memberships'
  | 'invite_inactive_or_rotated';

export type MembershipSource =
  | 'manual_request'
  | 'founder_bootstrap'
  | 'institutional_invite_qr';

/** Safe non-secret invite summary; NEVER exposes raw code, serverProof, or invite_code_hash. */
export interface ChurchInviteSummary {
  id: string;
  churchId: string;
  tokenPrefix: string;
  status: InviteStatus;
  confirmedByManagerAt: string;
  pausedAt: string | null;
  revokedAt: string | null;
  rotatedFromInviteId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicChurchProjection {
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
  updatedAt: string;
}

export interface PendingChurchMinimalProjection {
  slug: string;
  name: string;
  verificationStatus: 'pending';
}

export interface ResolvePublicChurchResult {
  found: boolean;
  church: PublicChurchProjection | PendingChurchMinimalProjection | null;
  contents: Array<{
    id: string;
    contentType: string;
    title: string;
    body: string | null;
    mediaUrls: unknown[];
    publishedAt: string | null;
    updatedAt: string;
  }>;
  seo: {
    indexable: boolean;
    robots: string;
    inSitemap: boolean;
    inDirectory: boolean;
    verificationNotice: boolean;
    verificationNoticeMessage: string | null;
  };
}

export interface ResolveInviteRequestBody {
  churchId: string;
  inviteCode?: string;
  c?: string;
}

export interface AcceptInviteRequestBody {
  churchId: string;
  expressConfirmed: true;
  inviteCode?: string;
}

export interface ResolveInviteResponse {
  state: InviteResolutionState;
  church: {
    id: string;
    slug: string;
    name: string;
    denomination: string | null;
    logoUrl: string | null;
    city: string | null;
    stateUf: string | null;
    acceptingMemberships: boolean;
    verificationStatus: 'pending' | 'verified';
  } | null;
  membershipStatus: string | null;
  stateEnvelopeSealed?: boolean;
}

export interface AcceptInviteResult {
  outcome:
    | 'created_active'
    | 'promoted_from_pending'
    | 'rejoined_from_ended_by_user'
    | 'already_active';
  membershipId: string;
  churchId: string;
  churchSlug: string;
  rolesPreserved: boolean;
  rolesCreated: 0;
}

export interface WebConsumerSession {
  sub: string;
  capability: 'web_consumer';
  aal: AuthLevel;
  emailVerified: boolean;
  churches: SessionChurchSummary[];
}

export interface PreservedOriginContext {
  churchId: string;
  churchSlug?: string | null;
  flow: 'seo_public' | 'institutional_invite_qr';
  nonce: string;
  iat: number;
  exp: number;
}
