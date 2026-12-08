// ============================================================================
// ARKA EX — Stage 2 Web Admin Panel Types (ADR-001..ADR-004, OBS-10, 14 Elos)
// ============================================================================

export type AuthLevel = 'aal1' | 'aal2';

export interface AuthAccountSummary {
  id: string;
  email: string;
  displayLabel: string;
  roleSummary: string;
  isSovereignAdmin: boolean;
  totpEnrolled: boolean;
}

export interface AuthStatusResponse {
  runtimeMode: 'isolated_pglite';
  adapterKind?: 'isolated_pglite_local_auth';
  productionAuthReady?: boolean;
  remoteSupabaseConfigured?: boolean;
  isolatedAdapterOnly?: boolean;
  bootstrapClaimed: boolean;
  surfacePolicy: string;
  accounts: AuthAccountSummary[];
}

export interface SessionChurchSummary {
  id: string;
  name: string;
  slug: string;
  verification_status: 'pending' | 'verified' | 'rejected';
  membership_status: string;
  roles: string[];
}

export interface AdminSession {
  sub: string;
  capability: 'web_admin';
  aal: AuthLevel;
  isSovereignAdmin: boolean;
  displayName: string;
  totpEnrolled: boolean;
  churches: SessionChurchSummary[];
}

export interface ChurchProfile {
  id: string;
  slug: string;
  name: string;
  denomination: string | null;
  bio: string | null;
  address_line: string | null;
  city: string | null;
  state_uf: string | null;
  country: string;
  service_schedules: unknown[];
  public_contacts: Record<string, unknown>;
  official_links: unknown[];
  plan_tier: string;
  accepting_memberships: boolean;
  verification_status: 'pending' | 'verified' | 'rejected';
  updated_at: string;
}

export interface ChurchPermissions {
  can_edit_church: boolean;
  can_manage_memberships: boolean;
  can_administer_roles: boolean;
  can_manage_contents: boolean;
  can_read_prayers: boolean;
  can_read_pastoral_prayers: boolean;
}

export interface ChurchMembershipRow {
  id: string;
  account_id: string;
  status: 'pending' | 'active' | 'rejected' | 'removed_by_church' | 'blocked' | 'ended_by_user';
  requested_at: string;
  decided_at: string | null;
  ended_at: string | null;
  display_name: string;
  public_bio: string | null;
}

export interface ChurchUnit {
  id: string;
  name: string;
  is_headquarters: boolean;
  is_active: boolean;
}

export interface ChurchMinistry {
  id: string;
  unit_id: string | null;
  name: string;
  is_active: boolean;
}

export interface ChurchRole {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
}

export interface ChurchRolePermission {
  id: string;
  role_id: string;
  resource_code: string;
  permission_code: string;
  action_code: string;
  allowed_data_tier: string;
  is_allowed: boolean;
}

export interface MembershipRoleAssignment {
  id: string;
  membership_id: string;
  role_id: string;
  ministry_id: string | null;
  unit_id: string | null;
  scope_type: string;
  context_type: string;
  valid_from: string;
  valid_until: string | null;
  revoked_at: string | null;
  role_name: string;
  member_name: string;
}

export interface ChurchContentItem {
  id: string;
  unit_id: string | null;
  ministry_id: string | null;
  content_type: 'text' | 'notice' | 'photo' | 'gallery';
  title: string;
  body: string | null;
  media_urls: unknown[];
  is_published: boolean;
  published_at: string | null;
  created_at: string;
  author_name: string;
}

export interface PrayerRequestItem {
  id: string;
  church_id: string;
  unit_id: string | null;
  ministry_id: string | null;
  visibility_level: 'authorized_team' | 'pastoral_only';
  status: 'open' | 'answered' | 'archived';
  title: string;
  body: string;
  created_at: string;
  requester_name: string;
}

export interface PrayerResponseItem {
  id: string;
  prayer_request_id: string;
  response_text: string;
  created_at: string;
  responder_name: string;
}

export interface SovereignOperationalCounters {
  total_users: number;
  total_churches: number;
  total_active_memberships: number;
}

export interface SovereignChurchItem {
  id: string;
  slug: string;
  name: string;
  denomination: string | null;
  city: string | null;
  state_uf: string | null;
  plan_tier: string;
  accepting_memberships: boolean;
  verification_status: 'pending' | 'verified' | 'rejected';
  verified_at: string | null;
  created_at: string;
  founder_name: string;
}

export interface SovereignArtistItem {
  id: string;
  account_id: string;
  stage_name: string;
  bio: string | null;
  genres: string[];
  plan_tier: string;
  operational_tier: 'independent_basic' | 'professional_qualified' | 'consolidated';
  verification_status: 'pending' | 'verified' | 'rejected';
  qualification_submitted_at: string | null;
  qualification_notes: string | null;
  qualification_reviewed_at: string | null;
}

export interface ModerationReportItem {
  id: string;
  target_type: 'church_content' | 'artist_profile' | 'church' | 'public_profile' | 'prayer_request';
  target_id: string;
  reported_author_account_id: string | null;
  reason_code: string;
  description: string | null;
  priority: 'critical' | 'high' | 'normal' | 'low';
  status: 'received' | 'in_review' | 'awaiting_clarification' | 'decision_made' | 'closed';
  author_clarification_note: string | null;
  author_clarified_at: string | null;
  auto_removed: boolean;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  reported_author_name: string;
}

export interface ModerationAuditItem {
  id: string;
  report_id: string;
  actor_account_id: string;
  action_type: string;
  from_status: string | null;
  to_status: string;
  notes: string | null;
  created_at: string;
}

export interface SecurityAuditLogItem {
  id: string;
  actor_account_id: string | null;
  person_ref: string | null;
  event_type: string;
  resource_type: string | null;
  resource_id: string | null;
  church_id: string | null;
  outcome: 'allowed' | 'denied' | 'error';
  safe_metadata: Record<string, unknown>;
  created_at: string;
}
