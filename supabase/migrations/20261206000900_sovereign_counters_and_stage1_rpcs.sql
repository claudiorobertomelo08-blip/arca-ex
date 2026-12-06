-- ============================================================================
-- ARKA EX — Migration 000900: Sovereign Operational RPCs, LGPD Closure,
--                             Real-Time Revocation & Moderation Workflows
-- Covers: ADR-002, ADR-003, ADR-004, OBS-24, OBS-38
-- ============================================================================

-- 1. Safe Audit Logger (never leaks secrets/tokens; enforced by table trigger too)
CREATE OR REPLACE FUNCTION public.log_security_event(
  p_actor_account_id uuid,
  p_event_type       text,
  p_resource_type    text,
  p_resource_id      uuid,
  p_church_id        uuid,
  p_outcome          text,
  p_safe_metadata    jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_person_ref uuid;
  v_log_id uuid;
BEGIN
  IF p_actor_account_id IS NOT NULL THEN
    SELECT person_ref INTO v_person_ref FROM public.accounts WHERE id = p_actor_account_id;
  END IF;

  INSERT INTO public.security_audit_logs (
    actor_account_id,
    person_ref,
    event_type,
    resource_type,
    resource_id,
    church_id,
    outcome,
    safe_metadata
  ) VALUES (
    p_actor_account_id,
    v_person_ref,
    p_event_type,
    p_resource_type,
    p_resource_id,
    p_church_id,
    p_outcome,
    COALESCE(p_safe_metadata, '{}'::jsonb)
  )
  RETURNING id INTO v_log_id;

  RETURN v_log_id;
END;
$$;

-- 2. Idempotent Essential Notification Enqueue (Stage 1 events only: membership_decided, prayer_response_received)
CREATE OR REPLACE FUNCTION public.enqueue_essential_notification(
  p_recipient_account_id uuid,
  p_event_key            text,
  p_event_type           public.notification_event_type,
  p_church_id            uuid,
  p_reference_id         uuid,
  p_payload              jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO public.essential_notifications (
    recipient_account_id,
    event_key,
    event_type,
    church_id,
    reference_id,
    payload
  ) VALUES (
    p_recipient_account_id,
    p_event_key,
    p_event_type,
    p_church_id,
    p_reference_id,
    COALESCE(p_payload, '{}'::jsonb)
  )
  ON CONFLICT (event_key) DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    SELECT id INTO v_id FROM public.essential_notifications WHERE event_key = p_event_key;
  END IF;

  RETURN v_id;
END;
$$;

-- 3. OBS-24 LGPD Account Closure (terminates memberships/roles immediately, scrubs private PII, preserves audit)
CREATE OR REPLACE FUNCTION public.close_my_account(p_reason text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_person_ref uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT person_ref INTO v_person_ref
  FROM public.accounts
  WHERE id = v_uid AND deleted_at IS NULL AND status <> 'closed';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCOUNT_NOT_ACTIVE_OR_NOT_FOUND';
  END IF;

  -- Immediately terminate all memberships & revoke all institutional role assignments (ADR-002)
  UPDATE public.membership_role_assignments mra
  SET revoked_at = now()
  FROM public.church_memberships cm
  WHERE mra.membership_id = cm.id
    AND cm.account_id = v_uid
    AND mra.revoked_at IS NULL;

  UPDATE public.church_memberships
  SET status = 'ended_by_user',
      ended_at = now(),
      deleted_at = now()
  WHERE account_id = v_uid
    AND deleted_at IS NULL;

  UPDATE public.public_profiles
  SET display_name = 'Conta Encerrada',
      bio = NULL,
      avatar_url = NULL,
      public_contact_email = NULL,
      public_whatsapp = NULL,
      deleted_at = now()
  WHERE account_id = v_uid;

  UPDATE public.accounts
  SET status = 'closed',
      deleted_at = now(),
      closed_at = now(),
      closure_reason = p_reason,
      auth_phone = NULL,
      auth_email = 'anonymized+' || v_person_ref::text || '@closed.local'
  WHERE id = v_uid;

  PERFORM public.log_security_event(
    v_uid,
    'account_closed_lgpd',
    'accounts',
    v_uid,
    NULL,
    'allowed',
    jsonb_build_object('obs', 'OBS-24', 'reason_provided', p_reason IS NOT NULL)
  );
END;
$$;

-- 4. ADR-002 Real-Time Revocation RPC (membership or role revocation takes effect immediately)
CREATE OR REPLACE FUNCTION public.revoke_membership_or_role(
  p_church_id     uuid,
  p_membership_id uuid,
  p_role_id       uuid DEFAULT NULL,
  p_reason        text DEFAULT 'revoked'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_allowed boolean := false;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  v_allowed := public.is_sovereign_admin()
    OR public.authorize_14_links('church_admin', p_church_id, NULL, NULL, 'church_roles', 'administer_roles', 'administer', 'institutional_admin', 'church', 'church')
    OR EXISTS (
      SELECT 1 FROM public.churches c
      WHERE c.id = p_church_id AND c.founder_account_id = v_actor AND c.deleted_at IS NULL
    );

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'FORBIDDEN_REVOCATION';
  END IF;

  IF p_role_id IS NULL THEN
    -- Full membership removal: immediately ends membership and all assignments
    UPDATE public.membership_role_assignments
    SET revoked_at = now()
    WHERE membership_id = p_membership_id
      AND church_id = p_church_id
      AND revoked_at IS NULL;

    UPDATE public.church_memberships
    SET status = 'removed_by_church',
        ended_at = now(),
        decided_by_account_id = v_actor
    WHERE id = p_membership_id
      AND church_id = p_church_id
      AND deleted_at IS NULL;
  ELSE
    -- Revoke specific role assignment immediately
    UPDATE public.membership_role_assignments
    SET revoked_at = now()
    WHERE membership_id = p_membership_id
      AND church_id = p_church_id
      AND role_id = p_role_id
      AND revoked_at IS NULL;
  END IF;

  PERFORM public.log_security_event(
    v_actor,
    'institutional_authority_revoked',
    'church_memberships',
    p_membership_id,
    p_church_id,
    'allowed',
    jsonb_build_object('role_scoped', p_role_id IS NOT NULL, 'reason', left(COALESCE(p_reason, 'revoked'), 80))
  );
END;
$$;

-- 5. ADR-004 Sovereign Operational Counters ONLY (no church/artist metrics, no public counts)
CREATE OR REPLACE FUNCTION public.get_sovereign_operational_counters()
RETURNS TABLE (
  total_users bigint,
  total_churches bigint,
  total_active_memberships bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_capability text := COALESCE(auth.jwt() ->> 'capability', '');
  v_aal text := COALESCE(auth.jwt() ->> 'aal', '');
BEGIN
  IF NOT public.is_sovereign_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_SOVEREIGN_COUNTERS: sovereign admin required';
  END IF;

  -- Governança §8 + ADR-001: Mobile capability is forbidden (403) on sovereign/admin operations
  IF v_capability = 'mobile' OR (v_capability <> '' AND v_capability <> 'web_admin') THEN
    RAISE EXCEPTION 'FORBIDDEN_403_CAPABILITY: mobile capability forbidden on sovereign endpoint';
  END IF;

  IF v_aal <> 'aal2' THEN
    RAISE EXCEPTION 'FORBIDDEN_2FA_REQUIRED: sovereign admin requires aal2';
  END IF;

  RETURN QUERY
  SELECT
    (SELECT count(*) FROM public.accounts WHERE deleted_at IS NULL AND status <> 'closed')::bigint,
    (SELECT count(*) FROM public.churches WHERE deleted_at IS NULL)::bigint,
    (SELECT count(*) FROM public.church_memberships WHERE status = 'active' AND deleted_at IS NULL AND ended_at IS NULL)::bigint;
END;
$$;

-- 6. ADR-003 Central Moderation Decision RPC (sovereign admin only, append-only audit)
CREATE OR REPLACE FUNCTION public.submit_moderation_decision(
  p_report_id   uuid,
  p_action_type public.moderation_action_type,
  p_next_status public.moderation_report_status,
  p_notes       text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_report public.moderation_reports%ROWTYPE;
BEGIN
  IF NOT public.is_sovereign_admin() THEN
    RAISE EXCEPTION 'ADR003_FORBIDDEN_ONLY_SOVEREIGN_ADMIN';
  END IF;

  SELECT * INTO v_report FROM public.moderation_reports WHERE id = p_report_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'MODERATION_REPORT_NOT_FOUND';
  END IF;

  IF v_report.reported_author_account_id = v_actor THEN
    RAISE EXCEPTION 'ADR003_AUTHOR_CANNOT_DECIDE_OWN_REPORT';
  END IF;

  IF p_action_type = 'author_clarification_submitted' THEN
    RAISE EXCEPTION 'ADR003_INVALID_ADMIN_ACTION';
  END IF;

  UPDATE public.moderation_reports
  SET status = p_next_status,
      closed_at = CASE WHEN p_next_status = 'closed' THEN COALESCE(closed_at, now()) ELSE closed_at END
  WHERE id = p_report_id;

  INSERT INTO public.moderation_actions_audit (
    report_id,
    actor_account_id,
    action_type,
    from_status,
    to_status,
    notes
  ) VALUES (
    p_report_id,
    v_actor,
    p_action_type,
    v_report.status,
    p_next_status,
    p_notes
  );
END;
$$;

-- 7. ADR-003 Author Clarification RPC (ONLY submits clarification note when awaiting_clarification;
--    NEVER decides, closes, deletes report, or reveals reporter_account_id)
CREATE OR REPLACE FUNCTION public.submit_author_clarification(
  p_report_id uuid,
  p_note      text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_report public.moderation_reports%ROWTYPE;
BEGIN
  IF v_actor IS NULL OR NOT public.is_active_account() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  IF p_note IS NULL OR length(btrim(p_note)) < 2 THEN
    RAISE EXCEPTION 'INVALID_CLARIFICATION_NOTE';
  END IF;

  SELECT * INTO v_report FROM public.moderation_reports WHERE id = p_report_id FOR UPDATE;
  IF NOT FOUND OR v_report.reported_author_account_id IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'ADR003_FORBIDDEN_NOT_REPORTED_AUTHOR';
  END IF;

  IF v_report.status <> 'awaiting_clarification' THEN
    RAISE EXCEPTION 'ADR003_REPORT_NOT_AWAITING_CLARIFICATION';
  END IF;

  UPDATE public.moderation_reports
  SET author_clarification_note = btrim(p_note),
      author_clarified_at = now()
  WHERE id = p_report_id;

  INSERT INTO public.moderation_actions_audit (
    report_id,
    actor_account_id,
    action_type,
    from_status,
    to_status,
    notes
  ) VALUES (
    p_report_id,
    v_actor,
    'author_clarification_submitted',
    v_report.status,
    v_report.status,
    'author submitted clarification note'
  );
END;
$$;

-- 8. Bootstrap Founder Institutional Governance on Church Creation (14-link compliant)
CREATE OR REPLACE FUNCTION public.bootstrap_church_founder_governance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_membership_id uuid;
  v_role_id uuid;
  v_res text;
BEGIN
  INSERT INTO public.church_memberships (
    account_id,
    church_id,
    status,
    decided_at,
    decided_by_account_id
  ) VALUES (
    NEW.founder_account_id,
    NEW.id,
    'active',
    now(),
    NEW.founder_account_id
  )
  RETURNING id INTO v_membership_id;

  INSERT INTO public.church_roles (
    church_id,
    code,
    name
  ) VALUES (
    NEW.id,
    'founder_admin',
    'Administrador Responsável'
  )
  RETURNING id INTO v_role_id;

  FOREACH v_res IN ARRAY ARRAY['churches', 'church_memberships', 'church_units', 'church_ministries', 'church_roles', 'church_contents', 'prayer_requests']
  LOOP
    INSERT INTO public.church_role_permissions (church_id, role_id, resource_code, permission_code, action_code, allowed_data_tier)
    VALUES
      (NEW.id, v_role_id, v_res, 'manage_' || replace(v_res, 'church_', ''), 'read', 'institutional_admin'),
      (NEW.id, v_role_id, v_res, 'manage_' || replace(v_res, 'church_', ''), 'create', 'institutional_admin'),
      (NEW.id, v_role_id, v_res, 'manage_' || replace(v_res, 'church_', ''), 'edit', 'institutional_admin'),
      (NEW.id, v_role_id, v_res, 'manage_' || replace(v_res, 'church_', ''), 'approve', 'institutional_admin'),
      (NEW.id, v_role_id, v_res, 'manage_' || replace(v_res, 'church_', ''), 'respond', 'institutional_admin'),
      (NEW.id, v_role_id, v_res, 'manage_' || replace(v_res, 'church_', ''), 'administer', 'institutional_admin');
  END LOOP;

  -- Explicit permission aliases matching RLS policies
  INSERT INTO public.church_role_permissions (church_id, role_id, resource_code, permission_code, action_code, allowed_data_tier)
  VALUES
    (NEW.id, v_role_id, 'churches', 'manage_church', 'edit', 'institutional_admin'),
    (NEW.id, v_role_id, 'church_roles', 'administer_roles', 'read', 'institutional_admin'),
    (NEW.id, v_role_id, 'church_roles', 'administer_roles', 'administer', 'institutional_admin'),
    (NEW.id, v_role_id, 'prayer_requests', 'read_prayers', 'read', 'institutional_admin'),
    (NEW.id, v_role_id, 'prayer_requests', 'respond_prayers', 'respond', 'institutional_admin')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.membership_role_assignments (
    church_id,
    membership_id,
    role_id,
    scope_type,
    context_type,
    assigned_by_account_id
  ) VALUES (
    NEW.id,
    v_membership_id,
    v_role_id,
    'church',
    'church',
    NEW.founder_account_id
  );

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_churches_bootstrap_founder
  AFTER INSERT ON public.churches
  FOR EACH ROW
  EXECUTE FUNCTION public.bootstrap_church_founder_governance();

-- 9. Decide Church Membership (manual approval/rejection + idempotent notification)
CREATE OR REPLACE FUNCTION public.decide_church_membership(
  p_church_id     uuid,
  p_membership_id uuid,
  p_decision      public.membership_status
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_target_account uuid;
BEGIN
  IF p_decision NOT IN ('active', 'rejected', 'removed_by_church', 'blocked') THEN
    RAISE EXCEPTION 'INVALID_MEMBERSHIP_DECISION';
  END IF;

  IF NOT public.authorize_14_links('church_admin', p_church_id, NULL, NULL, 'church_memberships', 'manage_memberships', 'approve', 'institutional_admin', 'church', 'church') THEN
    RAISE EXCEPTION 'FORBIDDEN_14_LINKS_MEMBERSHIP_DECISION';
  END IF;

  UPDATE public.church_memberships
  SET status = p_decision,
      decided_at = now(),
      decided_by_account_id = v_actor,
      ended_at = CASE WHEN p_decision IN ('removed_by_church', 'blocked') THEN now() ELSE NULL END
  WHERE id = p_membership_id
    AND church_id = p_church_id
    AND deleted_at IS NULL
  RETURNING account_id INTO v_target_account;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'MEMBERSHIP_NOT_FOUND';
  END IF;

  IF p_decision IN ('removed_by_church', 'blocked') THEN
    UPDATE public.membership_role_assignments
    SET revoked_at = now()
    WHERE membership_id = p_membership_id AND church_id = p_church_id AND revoked_at IS NULL;
  END IF;

  PERFORM public.enqueue_essential_notification(
    v_target_account,
    'membership_decided:' || p_membership_id::text || ':' || p_decision::text,
    'membership_decided',
    p_church_id,
    p_membership_id,
    jsonb_build_object('decision', p_decision::text)
  );
END;
$$;

-- 10. Submit Prayer Response + Idempotent Notification
CREATE OR REPLACE FUNCTION public.submit_prayer_response(
  p_prayer_request_id uuid,
  p_response_text     text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_pr public.prayer_requests%ROWTYPE;
  v_resp_id uuid;
  v_scope text;
BEGIN
  SELECT * INTO v_pr
  FROM public.prayer_requests
  WHERE id = p_prayer_request_id AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PRAYER_REQUEST_NOT_FOUND';
  END IF;

  v_scope := CASE
    WHEN v_pr.ministry_id IS NOT NULL THEN 'ministry'
    WHEN v_pr.unit_id IS NOT NULL THEN 'unit'
    ELSE 'church'
  END;

  IF NOT public.authorize_14_links(
    'church_admin',
    v_pr.church_id,
    v_pr.unit_id,
    v_pr.ministry_id,
    'prayer_requests',
    'respond_prayers',
    'respond',
    v_pr.visibility_level::text,
    v_scope,
    'church'
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN_14_LINKS_PRAYER_RESPONSE';
  END IF;

  INSERT INTO public.prayer_responses (
    prayer_request_id,
    church_id,
    responder_account_id,
    response_text
  ) VALUES (
    v_pr.id,
    v_pr.church_id,
    v_actor,
    p_response_text
  )
  RETURNING id INTO v_resp_id;

  PERFORM public.enqueue_essential_notification(
    v_pr.requester_account_id,
    'prayer_response_received:' || v_resp_id::text,
    'prayer_response_received',
    v_pr.church_id,
    v_pr.id,
    jsonb_build_object('response_id', v_resp_id::text)
  );

  RETURN v_resp_id;
END;
$$;

REVOKE ALL ON FUNCTION public.log_security_event(uuid, text, text, uuid, uuid, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.enqueue_essential_notification(uuid, text, public.notification_event_type, uuid, uuid, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.close_my_account(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.revoke_membership_or_role(uuid, uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_sovereign_operational_counters() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.submit_moderation_decision(uuid, public.moderation_action_type, public.moderation_report_status, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.submit_author_clarification(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.decide_church_membership(uuid, uuid, public.membership_status) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.submit_prayer_response(uuid, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.log_security_event(uuid, text, text, uuid, uuid, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.enqueue_essential_notification(uuid, text, public.notification_event_type, uuid, uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.close_my_account(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.revoke_membership_or_role(uuid, uuid, uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_sovereign_operational_counters() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.submit_moderation_decision(uuid, public.moderation_action_type, public.moderation_report_status, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.submit_author_clarification(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.decide_church_membership(uuid, uuid, public.membership_status) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.submit_prayer_response(uuid, text) TO authenticated, service_role;
