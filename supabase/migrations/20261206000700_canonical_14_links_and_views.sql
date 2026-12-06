-- ============================================================================
-- ARKA EX — Migration 000700: Canonical 14-Link Authorization, Helper Functions & Safe Views
-- Covers:
--   - Exact 14-link canonical chain (Governança §3) without fusion/reordering/omission
--   - ADR-002 real-time PostgreSQL validation (zero trust in stale JWT institutional claims)
--   - ADR-003 anonymous author view (hides reporter_account_id)
--   - ADR-004 public views with ZERO metrics and ZERO public counts
--   - Elo 11 safe projections protecting private auth_email / auth_phone
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_active_account()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.accounts a
    WHERE a.id = auth.uid()
      AND a.status = 'active'
      AND a.deleted_at IS NULL
      AND a.email_verified_at IS NOT NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.is_sovereign_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.accounts a
    WHERE a.id = auth.uid()
      AND a.status = 'active'
      AND a.deleted_at IS NULL
      AND a.email_verified_at IS NOT NULL
      AND a.is_sovereign_admin = true
  );
$$;

CREATE OR REPLACE FUNCTION public.has_active_church_membership(p_church_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.accounts a
    JOIN public.church_memberships cm ON cm.account_id = a.id
    JOIN public.churches c ON c.id = cm.church_id
    WHERE a.id = auth.uid()
      AND a.status = 'active'
      AND a.deleted_at IS NULL
      AND cm.church_id = p_church_id
      AND cm.status = 'active'
      AND cm.deleted_at IS NULL
      AND cm.ended_at IS NULL
      AND c.deleted_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.is_blocked_between(p_account_a uuid, p_account_b uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_blocks ub
    WHERE (ub.blocker_account_id = p_account_a AND ub.blocked_account_id = p_account_b)
       OR (ub.blocker_account_id = p_account_b AND ub.blocked_account_id = p_account_a)
  );
$$;

-- Canonical 14-Link Authorization Function (Governança §3 + ADR-002 Real-Time DB Check)
-- NEVER accepts client-supplied account_id; identity is ALWAYS derived from auth.uid().
CREATE OR REPLACE FUNCTION public.authorize_14_links(
  p_profile_type       text,       -- Elo 3: Perfil ('church_member', 'church_admin', 'user')
  p_context_church_id  uuid,       -- Elos 4 & 13: Vínculo & Contexto institucional (ADR-002)
  p_target_unit_id     uuid,       -- Elo 7: Unidade/Local
  p_target_ministry_id uuid,       -- Elo 6: Ministério/Departamento
  p_resource_code      text,       -- Elo 8: Recurso
  p_permission_code    text,       -- Elo 9: Permissão
  p_action_code        text,       -- Elo 10: Ação
  p_data_tier          text,       -- Elo 11: Dados acessíveis
  p_required_scope     text,       -- Elo 12: Escopo
  p_context_type       text        -- Elo 13: Contexto ('global','church','group','content','relationship')
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_account_id uuid;
  v_person_ref uuid;
  v_account_status public.account_status;
  v_account_deleted timestamptz;
  v_email_verified timestamptz;
  v_church_deleted timestamptz;
  v_authorized boolean := false;
BEGIN
  -- Fail-closed if server auth context is missing
  v_account_id := auth.uid();
  IF v_account_id IS NULL THEN
    RETURN false;
  END IF;

  -- Elos 1 & 2: Pessoa (person_ref) & Conta Gospel X (active, verified, not deleted)
  SELECT a.person_ref, a.status, a.deleted_at, a.email_verified_at
  INTO v_person_ref, v_account_status, v_account_deleted, v_email_verified
  FROM public.accounts a
  WHERE a.id = v_account_id;

  IF NOT FOUND
     OR v_person_ref IS NULL
     OR v_account_status IS DISTINCT FROM 'active'
     OR v_account_deleted IS NOT NULL
     OR v_email_verified IS NULL THEN
    RETURN false;
  END IF;

  -- Elo 3: Perfil (visitors and unlinked artists never gain institutional church authority)
  IF p_profile_type IS NULL OR p_profile_type NOT IN ('user', 'church_member', 'church_admin') THEN
    RETURN false;
  END IF;

  IF p_context_church_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT c.deleted_at INTO v_church_deleted
  FROM public.churches c
  WHERE c.id = p_context_church_id;

  IF NOT FOUND OR v_church_deleted IS NOT NULL THEN
    RETURN false;
  END IF;

  -- Elos 4..14 evaluated in real time in PostgreSQL (ADR-002: ignores stale JWT claims)
  SELECT EXISTS (
    SELECT 1
    FROM public.church_memberships cm
    JOIN public.membership_role_assignments mra
      ON mra.membership_id = cm.id
    JOIN public.church_roles cr
      ON cr.id = mra.role_id
    JOIN public.church_role_permissions crp
      ON crp.role_id = cr.id
    LEFT JOIN public.church_ministries cmin
      ON cmin.id = mra.ministry_id
    LEFT JOIN public.church_units cunit
      ON cunit.id = mra.unit_id
    WHERE
      -- Elo 4: Vínculo ativo e não encerrado
      cm.account_id = v_account_id
      AND cm.church_id = p_context_church_id
      AND cm.status = 'active'
      AND cm.deleted_at IS NULL
      AND cm.ended_at IS NULL

      -- Elo 5: Função/Cargo ativo na igreja selecionada
      AND cr.church_id = p_context_church_id
      AND cr.is_active = true
      AND cr.deleted_at IS NULL

      -- Elo 6: Ministério/Departamento (se atribuído ao cargo, exige correspondência exata e ativo)
      AND (
        mra.ministry_id IS NULL
        OR (
          mra.ministry_id = p_target_ministry_id
          AND cmin.church_id = p_context_church_id
          AND cmin.is_active = true
          AND cmin.deleted_at IS NULL
        )
      )

      -- Elo 7: Unidade/Local (se atribuído ao cargo, exige correspondência exata e ativo)
      AND (
        mra.unit_id IS NULL
        OR (
          mra.unit_id = p_target_unit_id
          AND cunit.church_id = p_context_church_id
          AND cunit.is_active = true
          AND cunit.deleted_at IS NULL
        )
      )

      -- Elo 8: Recurso
      AND crp.church_id = p_context_church_id
      AND crp.resource_code = p_resource_code

      -- Elo 9: Permissão (default deny: exige linha ativa explicitamente permitida)
      AND crp.permission_code = p_permission_code
      AND crp.is_allowed = true
      AND crp.revoked_at IS NULL

      -- Elo 10: Ação
      AND crp.action_code::text = p_action_code

      -- Elo 11: Dados acessíveis (isolamento estrito entre public, own_records, authorized_team, pastoral_only, institutional_admin)
      AND (
        (p_data_tier = 'public' AND crp.allowed_data_tier IN ('public', 'own_records', 'authorized_team', 'pastoral_only', 'institutional_admin'))
        OR (p_data_tier = 'own_records' AND crp.allowed_data_tier IN ('own_records', 'authorized_team', 'pastoral_only', 'institutional_admin'))
        OR (p_data_tier IN ('authorized_team', 'church_shared') AND crp.allowed_data_tier IN ('authorized_team', 'pastoral_only', 'institutional_admin'))
        OR (p_data_tier = 'pastoral_only' AND crp.allowed_data_tier IN ('pastoral_only', 'institutional_admin'))
        OR (p_data_tier = 'institutional_admin' AND crp.allowed_data_tier = 'institutional_admin')
      )

      -- Elo 12: Escopo
      AND (
        (p_required_scope = 'own_records' AND mra.scope_type IN ('own_records', 'team', 'ministry', 'unit', 'church'))
        OR (p_required_scope = 'team' AND mra.scope_type IN ('team', 'ministry', 'unit', 'church'))
        OR (p_required_scope = 'ministry' AND (
              mra.scope_type IN ('unit', 'church')
              OR (mra.scope_type = 'ministry' AND mra.ministry_id IS NOT NULL AND mra.ministry_id = p_target_ministry_id)
            ))
        OR (p_required_scope = 'unit' AND (
              mra.scope_type = 'church'
              OR (mra.scope_type = 'unit' AND mra.unit_id IS NOT NULL AND mra.unit_id = p_target_unit_id)
            ))
        OR (p_required_scope = 'church' AND mra.scope_type = 'church')
      )

      -- Elo 13: Contexto (ADR-002: validação síncrona do contexto explícito e tipo de contexto)
      AND mra.church_id = p_context_church_id
      AND mra.context_type::text = p_context_type

      -- Elo 14: Período (valid_from <= now() <= valid_until e revoked_at IS NULL)
      AND now() >= mra.valid_from
      AND (mra.valid_until IS NULL OR now() <= mra.valid_until)
      AND mra.revoked_at IS NULL
  ) INTO v_authorized;

  RETURN COALESCE(v_authorized, false);
END;
$$;

-- Safe Public Views (Elo 11: explicit projections, zero private auth PII, ADR-004 zero public counts/metrics)
CREATE OR REPLACE VIEW public.public_profiles_directory_view AS
SELECT
  pp.account_id,
  pp.display_name,
  pp.bio,
  pp.avatar_url,
  pp.public_contact_email,
  pp.public_whatsapp
FROM public.public_profiles pp
JOIN public.accounts a ON a.id = pp.account_id
WHERE pp.deleted_at IS NULL
  AND a.deleted_at IS NULL
  AND a.status = 'active';

CREATE OR REPLACE VIEW public.public_churches_directory_view AS
SELECT
  c.id,
  c.slug,
  c.name,
  c.denomination,
  c.bio,
  c.logo_url,
  c.cover_url,
  c.address_line,
  c.city,
  c.state_uf,
  c.country,
  c.service_schedules,
  c.public_contacts,
  c.official_links,
  c.accepting_memberships,
  c.verification_status
FROM public.churches c
WHERE c.deleted_at IS NULL;

CREATE OR REPLACE VIEW public.public_artists_directory_view AS
SELECT
  ap.id,
  ap.account_id,
  ap.stage_name,
  ap.bio,
  ap.photo_url,
  ap.cover_url,
  ap.genres,
  ap.social_links,
  ap.public_professional_contacts,
  ap.operational_tier,
  ap.verification_status
FROM public.artist_profiles ap
JOIN public.accounts a ON a.id = ap.account_id
WHERE ap.deleted_at IS NULL
  AND a.deleted_at IS NULL
  AND a.status = 'active';

-- ADR-003 Safe Author View: hides reporter_account_id completely from reported author
CREATE OR REPLACE VIEW public.moderation_reports_author_view AS
SELECT
  mr.id,
  mr.target_type,
  mr.target_id,
  mr.reason_code,
  mr.priority,
  mr.status,
  mr.author_clarification_note,
  mr.author_clarified_at,
  mr.created_at,
  mr.updated_at
FROM public.moderation_reports mr
WHERE mr.reported_author_account_id = auth.uid();

-- Restrict function execution explicitly
REVOKE ALL ON FUNCTION public.is_active_account() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_sovereign_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.has_active_church_membership(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_blocked_between(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.authorize_14_links(text, uuid, uuid, uuid, text, text, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_auth_user_to_account(uuid, text, boolean, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.on_auth_user_sync_account() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.on_auth_identity_sync_account() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.can_use_local_password_recovery(uuid) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.is_active_account() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_sovereign_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_active_church_membership(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_blocked_between(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.authorize_14_links(text, uuid, uuid, uuid, text, text, text, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.sync_auth_user_to_account(uuid, text, boolean, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.on_auth_user_sync_account() TO service_role;
GRANT EXECUTE ON FUNCTION public.on_auth_identity_sync_account() TO service_role;
GRANT EXECUTE ON FUNCTION public.can_use_local_password_recovery(uuid) TO service_role;
