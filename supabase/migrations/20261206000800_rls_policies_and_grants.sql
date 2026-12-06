-- ============================================================================
-- ARKA EX — Migration 000800: Row Level Security (Default Deny) & Minimal Grants
-- Covers ALL 20 Stage 1 tables + column-level protection (Elo 11)
-- ============================================================================

-- 1. Enable + FORCE RLS on all 20 tables
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.public_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_blocks FORCE ROW LEVEL SECURITY;
ALTER TABLE public.churches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.churches FORCE ROW LEVEL SECURITY;
ALTER TABLE public.artist_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artist_profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE public.follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follows FORCE ROW LEVEL SECURITY;
ALTER TABLE public.church_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.church_memberships FORCE ROW LEVEL SECURITY;
ALTER TABLE public.church_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.church_units FORCE ROW LEVEL SECURITY;
ALTER TABLE public.church_ministries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.church_ministries FORCE ROW LEVEL SECURITY;
ALTER TABLE public.church_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.church_roles FORCE ROW LEVEL SECURITY;
ALTER TABLE public.church_role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.church_role_permissions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.membership_role_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.membership_role_assignments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.prayer_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prayer_requests FORCE ROW LEVEL SECURITY;
ALTER TABLE public.prayer_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prayer_responses FORCE ROW LEVEL SECURITY;
ALTER TABLE public.church_contents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.church_contents FORCE ROW LEVEL SECURITY;
ALTER TABLE public.artist_portfolio_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artist_portfolio_items FORCE ROW LEVEL SECURITY;
ALTER TABLE public.moderation_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.moderation_reports FORCE ROW LEVEL SECURITY;
ALTER TABLE public.moderation_actions_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.moderation_actions_audit FORCE ROW LEVEL SECURITY;
ALTER TABLE public.security_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_audit_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.essential_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.essential_notifications FORCE ROW LEVEL SECURITY;

-- 2. Revoke everything by default, then grant minimum required privileges
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;

-- Table 1: accounts — private auth_email & auth_phone REVOKED even from authenticated direct table SELECT
GRANT SELECT (id, person_ref, status, email_verified_at, auth_providers, deleted_at, closed_at, created_at, updated_at)
  ON public.accounts TO authenticated;
GRANT UPDATE (closure_reason) ON public.accounts TO authenticated;

-- Table 2: public_profiles
GRANT SELECT ON public.public_profiles TO anon, authenticated;
GRANT INSERT, UPDATE (display_name, bio, avatar_url, public_contact_email, public_whatsapp, deleted_at)
  ON public.public_profiles TO authenticated;

-- Table 3: user_blocks
GRANT SELECT, INSERT, DELETE ON public.user_blocks TO authenticated;

-- Table 4: churches (non-privileged columns writable; verification/plan locked by trigger)
GRANT SELECT ON public.churches TO anon, authenticated;
GRANT INSERT, UPDATE (name, denomination, bio, logo_url, cover_url, address_line, city, state_uf, country, service_schedules, public_contacts, official_links, accepting_memberships, verification_status, verified_by_account_id, verified_at, deleted_at)
  ON public.churches TO authenticated;

-- Table 5: artist_profiles (operational_tier & verification_status blocked for non-sovereign at GRANT + trigger)
GRANT SELECT ON public.artist_profiles TO anon, authenticated;
GRANT INSERT (account_id, stage_name, bio, photo_url, cover_url, genres, social_links, public_professional_contacts, qualification_submitted_at, qualification_notes)
  ON public.artist_profiles TO authenticated;
GRANT UPDATE (stage_name, bio, photo_url, cover_url, genres, social_links, public_professional_contacts, qualification_submitted_at, qualification_notes, deleted_at)
  ON public.artist_profiles TO authenticated;

-- Table 6: follows (NO anon read, authenticated only sees own follows -> ADR-004 zero public follower count leak)
GRANT SELECT, INSERT, DELETE ON public.follows TO authenticated;

-- Tables 7-12: Governance & 14-links
GRANT SELECT, INSERT, UPDATE ON public.church_memberships TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.church_units TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.church_ministries TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.church_roles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.church_role_permissions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.membership_role_assignments TO authenticated;

-- Tables 13-16: Prayer & non-video content
GRANT SELECT, INSERT, UPDATE ON public.prayer_requests TO authenticated;
GRANT SELECT, INSERT ON public.prayer_responses TO authenticated;
GRANT SELECT ON public.church_contents TO anon, authenticated;
GRANT INSERT, UPDATE ON public.church_contents TO authenticated;
GRANT SELECT ON public.artist_portfolio_items TO anon, authenticated;
GRANT INSERT, UPDATE ON public.artist_portfolio_items TO authenticated;

-- Tables 17-20: Moderation (reporter_account_id NEVER granted to general SELECT; author uses safe view), Audit & Notifications
GRANT SELECT (id, target_type, target_id, reported_author_account_id, reason_code, description, priority, status, author_clarification_note, author_clarified_at, auto_removed, created_at, updated_at, closed_at)
  ON public.moderation_reports TO authenticated;
GRANT INSERT (reporter_account_id, target_type, target_id, reported_author_account_id, reason_code, description, priority)
  ON public.moderation_reports TO authenticated;
GRANT UPDATE (priority, status, closed_at) ON public.moderation_reports TO authenticated;

GRANT SELECT ON public.moderation_actions_audit TO authenticated;
GRANT SELECT ON public.security_audit_logs TO authenticated;
GRANT SELECT ON public.essential_notifications TO authenticated;
GRANT UPDATE (opted_out, read_at) ON public.essential_notifications TO authenticated;

-- Views grants
GRANT SELECT ON public.public_profiles_directory_view TO anon, authenticated;
GRANT SELECT ON public.public_churches_directory_view TO anon, authenticated;
GRANT SELECT ON public.public_artists_directory_view TO anon, authenticated;
GRANT SELECT ON public.moderation_reports_author_view TO authenticated;

-- Service role retains full operational access
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;

-- ============================================================================
-- 3. RLS Policies (Default Deny on ALL 20 tables)
-- ============================================================================

-- Table 1: accounts
CREATE POLICY accounts_select_own_or_sovereign ON public.accounts
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_sovereign_admin());

CREATE POLICY accounts_update_own ON public.accounts
  FOR UPDATE TO authenticated
  USING (id = auth.uid() AND deleted_at IS NULL AND status = 'active')
  WITH CHECK (id = auth.uid());

-- Table 2: public_profiles
CREATE POLICY public_profiles_read_public ON public.public_profiles
  FOR SELECT TO anon, authenticated
  USING (deleted_at IS NULL);

CREATE POLICY public_profiles_insert_own ON public.public_profiles
  FOR INSERT TO authenticated
  WITH CHECK (account_id = auth.uid() AND public.is_active_account());

CREATE POLICY public_profiles_update_own ON public.public_profiles
  FOR UPDATE TO authenticated
  USING (account_id = auth.uid() AND public.is_active_account())
  WITH CHECK (account_id = auth.uid());

-- Table 3: user_blocks
CREATE POLICY user_blocks_own_all ON public.user_blocks
  FOR ALL TO authenticated
  USING (blocker_account_id = auth.uid() AND public.is_active_account())
  WITH CHECK (blocker_account_id = auth.uid() AND public.is_active_account());

-- Table 4: churches
CREATE POLICY churches_read_public ON public.churches
  FOR SELECT TO anon, authenticated
  USING (deleted_at IS NULL);

CREATE POLICY churches_insert_founder ON public.churches
  FOR INSERT TO authenticated
  WITH CHECK (founder_account_id = auth.uid() AND public.is_active_account());

CREATE POLICY churches_update_authorized ON public.churches
  FOR UPDATE TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      public.is_sovereign_admin()
      OR public.authorize_14_links('church_admin', id, NULL, NULL, 'churches', 'manage_church', 'edit', 'institutional_admin', 'church', 'church')
    )
  )
  WITH CHECK (
    public.is_sovereign_admin()
    OR public.authorize_14_links('church_admin', id, NULL, NULL, 'churches', 'manage_church', 'edit', 'institutional_admin', 'church', 'church')
  );

-- Table 5: artist_profiles
CREATE POLICY artist_profiles_read_public ON public.artist_profiles
  FOR SELECT TO anon, authenticated
  USING (deleted_at IS NULL);

CREATE POLICY artist_profiles_insert_own ON public.artist_profiles
  FOR INSERT TO authenticated
  WITH CHECK (account_id = auth.uid() AND public.is_active_account());

CREATE POLICY artist_profiles_update_own ON public.artist_profiles
  FOR UPDATE TO authenticated
  USING (account_id = auth.uid() AND public.is_active_account() AND deleted_at IS NULL)
  WITH CHECK (account_id = auth.uid());

-- Table 6: follows (strictly private to follower — ADR-004 hides public follower counts)
CREATE POLICY follows_own_only ON public.follows
  FOR ALL TO authenticated
  USING (follower_account_id = auth.uid() AND public.is_active_account())
  WITH CHECK (follower_account_id = auth.uid() AND public.is_active_account());

-- Table 7: church_memberships
CREATE POLICY memberships_select_own_or_authorized ON public.church_memberships
  FOR SELECT TO authenticated
  USING (
    account_id = auth.uid()
    OR public.authorize_14_links('church_admin', church_id, NULL, NULL, 'church_memberships', 'manage_memberships', 'read', 'authorized_team', 'church', 'church')
  );

CREATE POLICY memberships_insert_request_own ON public.church_memberships
  FOR INSERT TO authenticated
  WITH CHECK (
    account_id = auth.uid()
    AND public.is_active_account()
    AND status = 'pending'
  );

CREATE POLICY memberships_update_own_end_or_admin ON public.church_memberships
  FOR UPDATE TO authenticated
  USING (
    (account_id = auth.uid() AND status IN ('pending', 'active'))
    OR public.authorize_14_links('church_admin', church_id, NULL, NULL, 'church_memberships', 'manage_memberships', 'approve', 'institutional_admin', 'church', 'church')
  )
  WITH CHECK (
    (account_id = auth.uid() AND status = 'ended_by_user')
    OR public.authorize_14_links('church_admin', church_id, NULL, NULL, 'church_memberships', 'manage_memberships', 'approve', 'institutional_admin', 'church', 'church')
  );

-- Table 8: church_units
CREATE POLICY church_units_select_member ON public.church_units
  FOR SELECT TO authenticated
  USING (deleted_at IS NULL AND public.has_active_church_membership(church_id));

CREATE POLICY church_units_write_admin ON public.church_units
  FOR ALL TO authenticated
  USING (public.authorize_14_links('church_admin', church_id, id, NULL, 'church_units', 'manage_units', 'administer', 'institutional_admin', 'church', 'church'))
  WITH CHECK (public.authorize_14_links('church_admin', church_id, NULL, NULL, 'church_units', 'manage_units', 'administer', 'institutional_admin', 'church', 'church'));

-- Table 9: church_ministries
CREATE POLICY church_ministries_select_member ON public.church_ministries
  FOR SELECT TO authenticated
  USING (deleted_at IS NULL AND public.has_active_church_membership(church_id));

CREATE POLICY church_ministries_write_admin ON public.church_ministries
  FOR ALL TO authenticated
  USING (public.authorize_14_links('church_admin', church_id, unit_id, id, 'church_ministries', 'manage_ministries', 'administer', 'institutional_admin', 'church', 'church'))
  WITH CHECK (public.authorize_14_links('church_admin', church_id, unit_id, NULL, 'church_ministries', 'manage_ministries', 'administer', 'institutional_admin', 'church', 'church'));

-- Table 10: church_roles
CREATE POLICY church_roles_select_member ON public.church_roles
  FOR SELECT TO authenticated
  USING (deleted_at IS NULL AND public.has_active_church_membership(church_id));

CREATE POLICY church_roles_write_admin ON public.church_roles
  FOR ALL TO authenticated
  USING (public.authorize_14_links('church_admin', church_id, NULL, NULL, 'church_roles', 'administer_roles', 'administer', 'institutional_admin', 'church', 'church'))
  WITH CHECK (public.authorize_14_links('church_admin', church_id, NULL, NULL, 'church_roles', 'administer_roles', 'administer', 'institutional_admin', 'church', 'church'));

-- Table 11: church_role_permissions
CREATE POLICY church_role_permissions_select_admin ON public.church_role_permissions
  FOR SELECT TO authenticated
  USING (public.authorize_14_links('church_admin', church_id, NULL, NULL, 'church_roles', 'administer_roles', 'read', 'institutional_admin', 'church', 'church'));

CREATE POLICY church_role_permissions_write_admin ON public.church_role_permissions
  FOR ALL TO authenticated
  USING (public.authorize_14_links('church_admin', church_id, NULL, NULL, 'church_roles', 'administer_roles', 'administer', 'institutional_admin', 'church', 'church'))
  WITH CHECK (public.authorize_14_links('church_admin', church_id, NULL, NULL, 'church_roles', 'administer_roles', 'administer', 'institutional_admin', 'church', 'church'));

-- Table 12: membership_role_assignments
CREATE POLICY mra_select_own_or_admin ON public.membership_role_assignments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.church_memberships cm
      WHERE cm.id = membership_id AND cm.account_id = auth.uid()
    )
    OR public.authorize_14_links('church_admin', church_id, unit_id, ministry_id, 'church_roles', 'administer_roles', 'read', 'institutional_admin', 'church', 'church')
  );

CREATE POLICY mra_write_admin ON public.membership_role_assignments
  FOR ALL TO authenticated
  USING (public.authorize_14_links('church_admin', church_id, unit_id, ministry_id, 'church_roles', 'administer_roles', 'administer', 'institutional_admin', 'church', 'church'))
  WITH CHECK (public.authorize_14_links('church_admin', church_id, unit_id, ministry_id, 'church_roles', 'administer_roles', 'administer', 'institutional_admin', 'church', 'church'));

-- Table 13: prayer_requests (NEVER public/anon; strictly active membership + 14-link visibility isolation)
CREATE POLICY prayer_requests_insert_active_member ON public.prayer_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    requester_account_id = auth.uid()
    AND public.has_active_church_membership(church_id)
  );

CREATE POLICY prayer_requests_select_isolated ON public.prayer_requests
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      (requester_account_id = auth.uid() AND public.has_active_church_membership(church_id))
      OR (
        visibility_level = 'church_shared'
        AND public.has_active_church_membership(church_id)
      )
      OR public.authorize_14_links(
        'church_admin',
        church_id,
        unit_id,
        ministry_id,
        'prayer_requests',
        'read_prayers',
        'read',
        visibility_level::text,
        CASE
          WHEN ministry_id IS NOT NULL THEN 'ministry'
          WHEN unit_id IS NOT NULL THEN 'unit'
          ELSE 'church'
        END,
        'church'
      )
    )
  );

CREATE POLICY prayer_requests_update_own_or_authorized ON public.prayer_requests
  FOR UPDATE TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      (requester_account_id = auth.uid() AND public.has_active_church_membership(church_id))
      OR public.authorize_14_links(
        'church_admin',
        church_id,
        unit_id,
        ministry_id,
        'prayer_requests',
        'respond_prayers',
        'respond',
        visibility_level::text,
        CASE
          WHEN ministry_id IS NOT NULL THEN 'ministry'
          WHEN unit_id IS NOT NULL THEN 'unit'
          ELSE 'church'
        END,
        'church'
      )
    )
  )
  WITH CHECK (
    (requester_account_id = auth.uid() AND public.has_active_church_membership(church_id))
    OR public.authorize_14_links(
      'church_admin',
      church_id,
      unit_id,
      ministry_id,
      'prayer_requests',
      'respond_prayers',
      'respond',
      visibility_level::text,
      CASE
        WHEN ministry_id IS NOT NULL THEN 'ministry'
        WHEN unit_id IS NOT NULL THEN 'unit'
        ELSE 'church'
      END,
      'church'
    )
  );

-- Table 14: prayer_responses
CREATE POLICY prayer_responses_select_isolated ON public.prayer_responses
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.prayer_requests pr
      WHERE pr.id = prayer_request_id
        AND pr.deleted_at IS NULL
        AND (
          (pr.requester_account_id = auth.uid() AND public.has_active_church_membership(pr.church_id))
          OR (pr.visibility_level = 'church_shared' AND public.has_active_church_membership(pr.church_id))
          OR public.authorize_14_links(
            'church_admin',
            pr.church_id,
            pr.unit_id,
            pr.ministry_id,
            'prayer_requests',
            'read_prayers',
            'read',
            pr.visibility_level::text,
            CASE
              WHEN pr.ministry_id IS NOT NULL THEN 'ministry'
              WHEN pr.unit_id IS NOT NULL THEN 'unit'
              ELSE 'church'
            END,
            'church'
          )
        )
    )
  );

CREATE POLICY prayer_responses_insert_authorized ON public.prayer_responses
  FOR INSERT TO authenticated
  WITH CHECK (
    responder_account_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.prayer_requests pr
      WHERE pr.id = prayer_request_id
        AND pr.church_id = church_id
        AND pr.deleted_at IS NULL
        AND public.authorize_14_links(
          'church_admin',
          pr.church_id,
          pr.unit_id,
          pr.ministry_id,
          'prayer_requests',
          'respond_prayers',
          'respond',
          pr.visibility_level::text,
          CASE
            WHEN pr.ministry_id IS NOT NULL THEN 'ministry'
            WHEN pr.unit_id IS NOT NULL THEN 'unit'
            ELSE 'church'
          END,
          'church'
        )
    )
  );

-- Table 15: church_contents (non-video)
CREATE POLICY church_contents_select_public_or_staff ON public.church_contents
  FOR SELECT TO anon, authenticated
  USING (
    deleted_at IS NULL
    AND (
      is_published = true
      OR public.authorize_14_links(
        'church_admin',
        church_id,
        unit_id,
        ministry_id,
        'church_contents',
        'manage_contents',
        'read',
        'authorized_team',
        CASE
          WHEN ministry_id IS NOT NULL THEN 'ministry'
          WHEN unit_id IS NOT NULL THEN 'unit'
          ELSE 'church'
        END,
        'church'
      )
    )
  );

CREATE POLICY church_contents_insert_staff ON public.church_contents
  FOR INSERT TO authenticated
  WITH CHECK (
    author_account_id = auth.uid()
    AND public.authorize_14_links(
      'church_admin',
      church_id,
      unit_id,
      ministry_id,
      'church_contents',
      'manage_contents',
      'create',
      'authorized_team',
      CASE
        WHEN ministry_id IS NOT NULL THEN 'ministry'
        WHEN unit_id IS NOT NULL THEN 'unit'
        ELSE 'church'
      END,
      'church'
    )
  );

CREATE POLICY church_contents_update_staff ON public.church_contents
  FOR UPDATE TO authenticated
  USING (
    deleted_at IS NULL
    AND public.authorize_14_links(
      'church_admin',
      church_id,
      unit_id,
      ministry_id,
      'church_contents',
      'manage_contents',
      'edit',
      'authorized_team',
      CASE
        WHEN ministry_id IS NOT NULL THEN 'ministry'
        WHEN unit_id IS NOT NULL THEN 'unit'
        ELSE 'church'
      END,
      'church'
    )
  )
  WITH CHECK (
    public.authorize_14_links(
      'church_admin',
      church_id,
      unit_id,
      ministry_id,
      'church_contents',
      'manage_contents',
      'edit',
      'authorized_team',
      CASE
        WHEN ministry_id IS NOT NULL THEN 'ministry'
        WHEN unit_id IS NOT NULL THEN 'unit'
        ELSE 'church'
      END,
      'church'
    )
  );

-- Table 16: artist_portfolio_items (non-video)
CREATE POLICY artist_portfolio_read_public ON public.artist_portfolio_items
  FOR SELECT TO anon, authenticated
  USING (deleted_at IS NULL AND is_published = true);

CREATE POLICY artist_portfolio_read_own_drafts ON public.artist_portfolio_items
  FOR SELECT TO authenticated
  USING (account_id = auth.uid() AND deleted_at IS NULL);

CREATE POLICY artist_portfolio_write_own ON public.artist_portfolio_items
  FOR ALL TO authenticated
  USING (account_id = auth.uid() AND public.is_active_account())
  WITH CHECK (account_id = auth.uid() AND public.is_active_account());

-- Table 17: moderation_reports (ADR-003: ONLY reporter sees own report OR sovereign admin; author NEVER sees reporter!)
CREATE POLICY moderation_reports_insert_authenticated ON public.moderation_reports
  FOR INSERT TO authenticated
  WITH CHECK (
    reporter_account_id = auth.uid()
    AND public.is_active_account()
  );

CREATE POLICY moderation_reports_select_reporter_or_sovereign ON public.moderation_reports
  FOR SELECT TO authenticated
  USING (
    reporter_account_id = auth.uid()
    OR public.is_sovereign_admin()
  );

CREATE POLICY moderation_reports_update_sovereign_only ON public.moderation_reports
  FOR UPDATE TO authenticated
  USING (public.is_sovereign_admin())
  WITH CHECK (public.is_sovereign_admin());

-- Table 18: moderation_actions_audit (sovereign read only; mutations via controlled RPC / trigger)
CREATE POLICY moderation_audit_select_sovereign ON public.moderation_actions_audit
  FOR SELECT TO authenticated
  USING (public.is_sovereign_admin());

-- Table 19: security_audit_logs (sovereign read only; inserts via SECURITY DEFINER log_security_event)
CREATE POLICY security_audit_select_sovereign ON public.security_audit_logs
  FOR SELECT TO authenticated
  USING (public.is_sovereign_admin());

-- Table 20: essential_notifications (recipient read & opt-out/read_at update only)
CREATE POLICY essential_notifications_select_own ON public.essential_notifications
  FOR SELECT TO authenticated
  USING (recipient_account_id = auth.uid());

CREATE POLICY essential_notifications_update_own ON public.essential_notifications
  FOR UPDATE TO authenticated
  USING (recipient_account_id = auth.uid())
  WITH CHECK (recipient_account_id = auth.uid());
