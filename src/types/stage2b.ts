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

export type AuthConsumerMode = 'isolated_pglite' | 'supabase_gotrue';

export interface ConsumerAccountSnapshot {
  id: string;
  personRef: string;
  email: string;
  status: string;
  authProviders: Array<'email' | 'google'>;
  emailVerified: boolean;
}

export interface ConsumerSignupInput {
  email: string;
  password: string;
  displayName?: string;
  requireEmailVerification?: boolean;
  targetCapability?: 'web_consumer' | 'mobile';
  nowMs?: number;
}

export interface ConsumerLoginInput {
  email: string;
  password: string;
  targetCapability?: 'web_consumer' | 'mobile';
  nowMs?: number;
}

export interface ConsumerOAuthInput {
  email: string;
  emailVerified: boolean;
  providerSubject: string;
  displayName?: string;
  targetCapability?: 'web_consumer' | 'mobile';
  nowMs?: number;
}

export interface ConsumerRecoveryInput {
  email: string;
  nowMs?: number;
}

export interface ConsumerAuthResult {
  ok: boolean;
  status: number;
  mode: AuthConsumerMode;
  productionAuthReady: boolean;
  outcome:
    | 'authenticated'
    | 'verification_required'
    | 'redirect_required'
    | 'anti_enumeration_accepted'
    | 'denied'
    | 'error';
  message: string;
  error?: string;
  account?: ConsumerAccountSnapshot;
  accessToken?: string;
  expiresInSeconds?: number;
  /** External GoTrue authorize URL returned ONLY on OAuth PKCE initiation */
  authorizeUrl?: string;
  /** Set-Cookie token for sealed HttpOnly ark_oauth_state when OAuth PKCE starts */
  sealedOAuthStateToken?: string;
  /** Strictly true ONLY when running in isolated sandbox mode without external SMTP/OAuth */
  sandboxSimulation?: boolean;
  /** Strictly for isolated sandbox callback confirmation when requireEmailVerification is true */
  sandboxVerificationCode?: string;
  /** Internal non-enumerating audit reason (MUST NOT be leaked in HTTP responses) */
  internalReason?: string;
}

export interface OriginValidationResult {
  valid: boolean;
  churchId: string | null;
  churchSlug: string | null;
  churchName: string | null;
  verificationStatus: 'verified' | 'pending' | null;
  flow: 'seo_public' | 'institutional_invite_qr' | null;
  safeRedirectPath: string;
  rejectionReason:
    | 'OPEN_REDIRECT_BLOCKED'
    | 'FORBIDDEN_RAW_INVITE_CODE'
    | 'INVALID_ORIGIN_PATH'
    | 'CHURCH_NOT_FOUND'
    | 'CHURCH_REJECTED_OR_DELETED'
    | 'CHURCH_NOT_VERIFIED_FOR_INVITE'
    | null;
}

