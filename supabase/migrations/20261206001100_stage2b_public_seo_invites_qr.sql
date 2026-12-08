-- ============================================================================
-- ARKA EX — Migration 001100 (Stage 2B — Bloco B1):
--   Public Directory & Sitemap Projections, Anon Column Hardening,
--   Reserved Slug Guard, Institutional Invites (QR Hash-Only),
--   Membership Provenance, D2B-07 / D2B-08 (8A) / D2B-09 / ADR-002 Rev.1 RPCs
-- Strictly additive; preserves all Stage 1 & Stage 2 migrations (000100..001000).
-- ============================================================================

-- 1. Fix public_churches_directory_view: exclude 'rejected' churches (ADR-004 safe: zero metrics/PII)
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
WHERE c.deleted_at IS NULL
  AND c.verification_status IN ('verified', 'pending');

-- 2. Create public_churches_sitemap_view: strictly verified & non-deleted churches
CREATE OR REPLACE VIEW public.public_churches_sitemap_view AS
SELECT
  c.id,
  c.slug,
  c.updated_at
FROM public.churches c
WHERE c.deleted_at IS NULL
  AND c.verification_status = 'verified';

REVOKE ALL ON public.public_churches_directory_view FROM PUBLIC;
GRANT SELECT ON public.public_churches_directory_view TO anon, authenticated, service_role;

REVOKE ALL ON public.public_churches_sitemap_view FROM PUBLIC;
GRANT SELECT ON public.public_churches_sitemap_view TO anon, authenticated, service_role;

-- 3. Restrict public.churches columns & RLS policies for anon vs authenticated (Elo 11)
REVOKE SELECT ON public.churches FROM anon;
GRANT SELECT (
  id,
  slug,
  name,
  denomination,
  bio,
  logo_url,
  cover_url,
  address_line,
  city,
  state_uf,
  country,
  service_schedules,
  public_contacts,
  official_links,
  accepting_memberships,
  verification_status,
  updated_at
) ON public.churches TO anon;

DROP POLICY IF EXISTS churches_read_public ON public.churches;
DROP POLICY IF EXISTS churches_read_anon_public ON public.churches;
DROP POLICY IF EXISTS churches_read_authenticated ON public.churches;

CREATE POLICY churches_read_anon_public ON public.churches
  FOR SELECT TO anon
  USING (
    deleted_at IS NULL
    AND verification_status IN ('verified', 'pending')
  );

CREATE POLICY churches_read_authenticated ON public.churches
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      verification_status IN ('verified', 'pending')
      OR founder_account_id = auth.uid()
      OR public.is_sovereign_admin()
      OR EXISTS (
        SELECT 1
        FROM public.church_memberships cm
        WHERE cm.church_id = id
          AND cm.account_id = auth.uid()
          AND cm.deleted_at IS NULL
      )
    )
  );

-- 4. Tighten church_contents_select_public_or_staff so public reads validate parent church state via SECURITY DEFINER helper
CREATE OR REPLACE FUNCTION public.is_church_publicly_visible(p_church_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.churches c
    WHERE c.id = p_church_id
      AND c.deleted_at IS NULL
      AND c.verification_status IN ('verified', 'pending')
  );
$$;

REVOKE ALL ON FUNCTION public.is_church_publicly_visible(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_church_publicly_visible(uuid) TO anon, authenticated, service_role;

DROP POLICY IF EXISTS church_contents_select_public_or_staff ON public.church_contents;
DROP POLICY IF EXISTS church_contents_select_public_anon ON public.church_contents;
DROP POLICY IF EXISTS church_contents_select_authenticated ON public.church_contents;

CREATE POLICY church_contents_select_public_anon ON public.church_contents
  FOR SELECT TO anon
  USING (
    deleted_at IS NULL
    AND is_published = true
    AND public.is_church_publicly_visible(church_id)
  );

CREATE POLICY church_contents_select_authenticated ON public.church_contents
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      (
        is_published = true
        AND public.is_church_publicly_visible(church_id)
      )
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

-- 5. Reserved slug + canonical format validation on public.churches.slug (DEP-10)
CREATE OR REPLACE FUNCTION public.guard_church_slug_validity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_reserved constant text[] := ARRAY[
    'admin',
    'soberano',
    'sovereign',
    'igreja',
    'igrejas',
    'church',
    'churches',
    'api',
    'auth',
    'entrar',
    'cadastro',
    'recuperar-acesso',
    'login',
    'signup',
    'logout',
    'sitemap',
    'robots',
    'manifest',
    'well-known',
    'static',
    'app',
    'qr',
    'convite',
    'convites',
    'minha-conta',
    'offline',
    'health',
    'privacy',
    'terms'
  ];
BEGIN
  IF NEW.slug IS NULL
     OR NEW.slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'
     OR length(NEW.slug) < 3
     OR length(NEW.slug) > 80 THEN
    RAISE EXCEPTION 'INVALID_CHURCH_SLUG_FORMAT: slug must be 3-80 lowercase alphanumeric chars with single hyphens';
  END IF;

  IF NEW.slug = ANY(v_reserved) THEN
    RAISE EXCEPTION 'RESERVED_CHURCH_SLUG_FORBIDDEN: slug % is reserved', NEW.slug;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_churches_validate_slug ON public.churches;
CREATE TRIGGER trg_churches_validate_slug
  BEFORE INSERT OR UPDATE OF slug ON public.churches
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_church_slug_validity();

-- 6. Institutional Invites table (D2B-04, D2B-07, D2B-09 — hash-only, ZERO plaintext invite secrets)
CREATE TABLE IF NOT EXISTS public.church_invites (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id               uuid NOT NULL REFERENCES public.churches(id) ON DELETE RESTRICT,
  invite_code_hash        text NOT NULL UNIQUE,
  token_prefix            text NOT NULL,
  status                  text NOT NULL CHECK (status IN ('active', 'paused', 'revoked', 'rotated')),
  confirmed_by_manager_at timestamptz NOT NULL,
  confirmed_by_account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  paused_at               timestamptz NULL,
  paused_by_account_id    uuid NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  revoked_at              timestamptz NULL,
  revoked_by_account_id   uuid NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  rotated_from_invite_id  uuid NULL REFERENCES public.church_invites(id) ON DELETE RESTRICT,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT church_invites_hash_hex64_valid CHECK (invite_code_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT church_invites_prefix_safe CHECK (length(btrim(token_prefix)) BETWEEN 2 AND 12)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_church_invites_one_active
  ON public.church_invites (church_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_church_invites_lookup
  ON public.church_invites (church_id, invite_code_hash, status);

DROP TRIGGER IF EXISTS trg_church_invites_touch_updated_at ON public.church_invites;
CREATE TRIGGER trg_church_invites_touch_updated_at
  BEFORE UPDATE ON public.church_invites
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- D2B-07 hard DB guard: non-verified or deleted church cannot create/activate/pause an invite
CREATE OR REPLACE FUNCTION public.guard_church_invites_d2b07()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_status public.verification_status;
  v_deleted timestamptz;
BEGIN
  IF NEW.status IN ('active', 'paused') THEN
    SELECT c.verification_status, c.deleted_at
    INTO v_status, v_deleted
    FROM public.churches c
    WHERE c.id = NEW.church_id;

    IF NOT FOUND OR v_deleted IS NOT NULL OR v_status IS DISTINCT FROM 'verified' THEN
      RAISE EXCEPTION 'CHURCH_NOT_VERIFIED_FOR_QR';
    END IF;
  END IF;

  IF NEW.confirmed_by_manager_at IS NULL OR NEW.confirmed_by_account_id IS NULL THEN
    RAISE EXCEPTION 'MANAGER_CONFIRMATION_REQUIRED_FOR_QR';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_church_invites_guard_d2b07 ON public.church_invites;
CREATE TRIGGER trg_church_invites_guard_d2b07
  BEFORE INSERT OR UPDATE ON public.church_invites
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_church_invites_d2b07();

ALTER TABLE public.church_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.church_invites FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.church_invites FROM PUBLIC, anon, authenticated;

-- Authorized managers can read invite metadata only (NEVER invite_code_hash)
GRANT SELECT (
  id,
  church_id,
  token_prefix,
  status,
  confirmed_by_manager_at,
  confirmed_by_account_id,
  paused_at,
  paused_by_account_id,
  revoked_at,
  revoked_by_account_id,
  rotated_from_invite_id,
  created_at,
  updated_at
) ON public.church_invites TO authenticated;

GRANT ALL ON TABLE public.church_invites TO service_role;

DROP POLICY IF EXISTS church_invites_select_authorized_manager ON public.church_invites;
CREATE POLICY church_invites_select_authorized_manager ON public.church_invites
  FOR SELECT TO authenticated
  USING (
    public.authorize_14_links(
      'church_admin',
      church_id,
      NULL,
      NULL,
      'churches',
      'manage_churches',
      'read',
      'institutional_admin',
      'church',
      'church'
    )
    OR public.authorize_14_links(
      'church_admin',
      church_id,
      NULL,
      NULL,
      'churches',
      'manage_church',
      'read',
      'institutional_admin',
      'church',
      'church'
    )
  );

-- 7. Additive traceability columns on public.church_memberships (DEP-03 — zero full secret)
ALTER TABLE public.church_memberships
  ADD COLUMN IF NOT EXISTS membership_source text NOT NULL DEFAULT 'manual_request',
  ADD COLUMN IF NOT EXISTS invite_id uuid NULL REFERENCES public.church_invites(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS invite_token_fingerprint text NULL,
  ADD COLUMN IF NOT EXISTS express_confirmed_at timestamptz NULL;

ALTER TABLE public.church_memberships
  DROP CONSTRAINT IF EXISTS church_memberships_source_valid;
ALTER TABLE public.church_memberships
  ADD CONSTRAINT church_memberships_source_valid CHECK (
    membership_source IN ('manual_request', 'founder_bootstrap', 'institutional_invite_qr')
  );

ALTER TABLE public.church_memberships
  DROP CONSTRAINT IF EXISTS church_memberships_fingerprint_safe;
ALTER TABLE public.church_memberships
  ADD CONSTRAINT church_memberships_fingerprint_safe CHECK (
    invite_token_fingerprint IS NULL
    OR length(invite_token_fingerprint) <= 24
  );

-- Reinforce guard_membership_transitions() preserving Stage 1 rules + blocking rejected/deleted pending inserts + anti-spoofing
CREATE OR REPLACE FUNCTION public.guard_membership_transitions()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_accepting boolean;
  v_verification public.verification_status;
  v_deleted timestamptz;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF current_user IN ('authenticated', 'anon') THEN
      IF NEW.status <> 'pending' THEN
        RAISE EXCEPTION 'MANUAL_APPROVAL_REQUIRED: new membership requests must start as pending';
      END IF;

      SELECT c.accepting_memberships, c.verification_status, c.deleted_at
      INTO v_accepting, v_verification, v_deleted
      FROM public.churches c
      WHERE c.id = NEW.church_id;

      IF NOT FOUND OR v_deleted IS NOT NULL OR v_verification = 'rejected' THEN
        RAISE EXCEPTION 'CHURCH_UNAVAILABLE_FOR_MEMBERSHIP';
      END IF;

      IF NOT COALESCE(v_accepting, false) THEN
        RAISE EXCEPTION 'CHURCH_NOT_ACCEPTING_MEMBERSHIPS';
      END IF;

      NEW.decided_at := NULL;
      NEW.decided_by_account_id := NULL;
      NEW.ended_at := NULL;
      NEW.membership_source := 'manual_request';
      NEW.invite_id := NULL;
      NEW.invite_token_fingerprint := NULL;
      NEW.express_confirmed_at := NULL;
    END IF;
    RETURN NEW;
  END IF;

  IF current_user IN ('authenticated', 'anon') THEN
    IF NEW.membership_source IS DISTINCT FROM OLD.membership_source
       OR NEW.invite_id IS DISTINCT FROM OLD.invite_id
       OR NEW.invite_token_fingerprint IS DISTINCT FROM OLD.invite_token_fingerprint
       OR NEW.express_confirmed_at IS DISTINCT FROM OLD.express_confirmed_at THEN
      RAISE EXCEPTION 'FORBIDDEN_MEMBERSHIP_PROVENANCE_MUTATION';
    END IF;
  END IF;

  IF NEW.status IN ('ended_by_user', 'removed_by_church', 'blocked', 'rejected')
     AND OLD.status IS DISTINCT FROM NEW.status THEN
    IF NEW.ended_at IS NULL AND NEW.status IN ('ended_by_user', 'removed_by_church', 'blocked') THEN
      NEW.ended_at := now();
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Record 'founder_bootstrap' provenance on new church creation cleanly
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
    decided_by_account_id,
    membership_source
  ) VALUES (
    NEW.founder_account_id,
    NEW.id,
    'active',
    now(),
    NEW.founder_account_id,
    'founder_bootstrap'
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

  INSERT INTO public.church_role_permissions (church_id, role_id, resource_code, permission_code, action_code, allowed_data_tier)
  VALUES
    (NEW.id, v_role_id, 'churches', 'manage_church', 'read', 'institutional_admin'),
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

-- 8. Extend security_audit_logs secret leak guard to block invite secrets & full hashes too
CREATE OR REPLACE FUNCTION public.guard_security_audit_no_secrets()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_text text := lower(COALESCE(NEW.safe_metadata::text, ''));
BEGIN
  IF v_text ~ '"(password|passwd|secret|token|access_token|refresh_token|jwt|authorization|cookie|private_key|api_key|service_role_key|password_hash|otp_code|recovery_token|bearer|invite_code|invite_secret|invite_token|invite_code_hash|raw_invite_code|raw_code)"\s*:' THEN
    RAISE EXCEPTION 'SECURITY_AUDIT_SECRET_LEAK_BLOCKED: forbidden secret key in safe_metadata';
  END IF;
  RETURN NEW;
END;
$$;

-- 9. Constant-time 64-hex comparison helper (no early return)
CREATE OR REPLACE FUNCTION public.constant_time_hex_equal(p_a text, p_b text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_bytes_a bytea;
  v_bytes_b bytea;
  v_diff integer := 0;
  v_idx integer;
BEGIN
  IF p_a IS NULL OR p_b IS NULL OR p_a !~ '^[0-9a-f]{64}$' OR p_b !~ '^[0-9a-f]{64}$' THEN
    RETURN false;
  END IF;

  v_bytes_a := decode(p_a, 'hex');
  v_bytes_b := decode(p_b, 'hex');

  FOR v_idx IN 0..31 LOOP
    v_diff := v_diff | (get_byte(v_bytes_a, v_idx) # get_byte(v_bytes_b, v_idx));
  END LOOP;

  RETURN v_diff = 0;
END;
$$;

REVOKE ALL ON FUNCTION public.constant_time_hex_equal(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.constant_time_hex_equal(text, text) TO service_role;

-- 10. SECURITY DEFINER RPCs for Stage 2B

-- 10.1 resolve_public_church_invite (anon + authenticated, zero PII/counters/codes)
CREATE OR REPLACE FUNCTION public.resolve_public_church_invite(
  p_church_id        uuid,
  p_invite_code_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_church public.churches%ROWTYPE;
  v_rec record;
  v_matched_id uuid := NULL;
  v_matched_status text := NULL;
  v_uid uuid := auth.uid();
  v_membership_status text := NULL;
  v_church_json jsonb;
  v_state text;
BEGIN
  IF p_church_id IS NULL OR p_invite_code_hash IS NULL OR p_invite_code_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN jsonb_build_object(
      'state', 'not_found',
      'church', NULL,
      'membershipStatus', NULL
    );
  END IF;

  SELECT * INTO v_church
  FROM public.churches c
  WHERE c.id = p_church_id
    AND c.deleted_at IS NULL
    AND c.verification_status <> 'rejected';

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'state', 'not_found',
      'church', NULL,
      'membershipStatus', NULL
    );
  END IF;

  -- Constant-time hash scan across all invites of the target church
  FOR v_rec IN
    SELECT ci.id, ci.invite_code_hash, ci.status
    FROM public.church_invites ci
    WHERE ci.church_id = p_church_id
  LOOP
    IF public.constant_time_hex_equal(v_rec.invite_code_hash, p_invite_code_hash) THEN
      v_matched_id := v_rec.id;
      v_matched_status := v_rec.status;
    END IF;
  END LOOP;

  IF v_uid IS NOT NULL AND public.is_active_account() THEN
    SELECT cm.status::text
    INTO v_membership_status
    FROM public.church_memberships cm
    WHERE cm.account_id = v_uid
      AND cm.church_id = p_church_id
      AND cm.deleted_at IS NULL
    ORDER BY
      CASE WHEN cm.status IN ('active', 'blocked', 'pending') THEN 0 ELSE 1 END,
      cm.updated_at DESC,
      cm.created_at DESC
    LIMIT 1;
  END IF;

  v_church_json := jsonb_build_object(
    'id', v_church.id,
    'slug', v_church.slug,
    'name', v_church.name,
    'denomination', v_church.denomination,
    'logoUrl', v_church.logo_url,
    'city', v_church.city,
    'stateUf', v_church.state_uf,
    'acceptingMemberships', v_church.accepting_memberships,
    'verificationStatus', v_church.verification_status::text
  );

  IF v_church.verification_status IS DISTINCT FROM 'verified' THEN
    v_state := 'church_not_verified';
  ELSIF v_matched_id IS NULL THEN
    v_state := 'not_found';
  ELSIF v_matched_status IN ('paused', 'revoked', 'rotated') THEN
    v_state := 'invite_inactive_or_rotated';
  ELSIF NOT v_church.accepting_memberships THEN
    v_state := 'not_accepting_memberships';
  ELSIF v_matched_status = 'active' THEN
    v_state := 'ok_valid';
  ELSE
    v_state := 'not_found';
  END IF;

  RETURN jsonb_build_object(
    'state', v_state,
    'church', v_church_json,
    'membershipStatus', CASE
      WHEN v_uid IS NULL THEN NULL
      ELSE COALESCE(v_membership_status, 'none')
    END
  );
END;
$$;

-- 10.2 accept_church_invite (5 cumulative conditions + full D2B-08 / 8A matrix + ADR-002 isolation)
CREATE OR REPLACE FUNCTION public.accept_church_invite(
  p_church_id         uuid,
  p_invite_code_hash  text,
  p_express_confirmed boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_acc_status public.account_status;
  v_acc_deleted timestamptz;
  v_acc_email_verified timestamptz;
  v_church public.churches%ROWTYPE;
  v_rec record;
  v_matched_id uuid := NULL;
  v_matched_status text := NULL;
  v_matched_prefix text := NULL;
  v_matched_hash text := NULL;
  v_existing public.church_memberships%ROWTYPE;
  v_prior_status public.membership_status := NULL;
  v_has_prior_unrehab_block boolean := false;
  v_last_active_at timestamptz;
  v_fingerprint text;
  v_membership_id uuid;
  v_outcome text;
BEGIN
  -- Condition 1: Authenticated active verified account
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT a.status, a.deleted_at, a.email_verified_at
  INTO v_acc_status, v_acc_deleted, v_acc_email_verified
  FROM public.accounts a
  WHERE a.id = v_uid;

  IF NOT FOUND
     OR v_acc_status IS DISTINCT FROM 'active'
     OR v_acc_deleted IS NOT NULL
     OR v_acc_email_verified IS NULL THEN
    RAISE EXCEPTION 'ACCOUNT_NOT_ACTIVE_OR_UNVERIFIED';
  END IF;

  -- Condition 5: Express confirmation required
  IF p_express_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'EXPRESS_CONFIRMATION_REQUIRED';
  END IF;

  IF p_church_id IS NULL OR p_invite_code_hash IS NULL OR p_invite_code_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'INVALID_INVITE_CODE_HASH';
  END IF;

  -- Transactional lock per (account, church)
  PERFORM pg_advisory_xact_lock(hashtext(v_uid::text), hashtext(p_church_id::text));

  -- Condition 2 & 3: Verified non-deleted church & accepting memberships
  SELECT * INTO v_church
  FROM public.churches c
  WHERE c.id = p_church_id;

  IF NOT FOUND OR v_church.deleted_at IS NOT NULL OR v_church.verification_status = 'rejected' THEN
    RAISE EXCEPTION 'CHURCH_NOT_FOUND';
  END IF;

  IF v_church.verification_status IS DISTINCT FROM 'verified' THEN
    RAISE EXCEPTION 'CHURCH_NOT_VERIFIED_FOR_QR';
  END IF;

  -- Condition 4: Constant-time match against church_invites
  FOR v_rec IN
    SELECT ci.id, ci.invite_code_hash, ci.token_prefix, ci.status
    FROM public.church_invites ci
    WHERE ci.church_id = p_church_id
  LOOP
    IF public.constant_time_hex_equal(v_rec.invite_code_hash, p_invite_code_hash) THEN
      v_matched_id := v_rec.id;
      v_matched_status := v_rec.status;
      v_matched_prefix := v_rec.token_prefix;
      v_matched_hash := v_rec.invite_code_hash;
    END IF;
  END LOOP;

  IF v_matched_id IS NULL THEN
    PERFORM public.log_security_event(
      v_uid, 'church_invite_accept_denied', 'church_invites', NULL, p_church_id, 'denied',
      jsonb_build_object('reason', 'invite_not_found')
    );
    RAISE EXCEPTION 'INVITE_NOT_FOUND_OR_INVALID';
  END IF;

  IF v_matched_status IS DISTINCT FROM 'active' THEN
    PERFORM public.log_security_event(
      v_uid, 'church_invite_accept_denied', 'church_invites', v_matched_id, p_church_id, 'denied',
      jsonb_build_object('reason', 'invite_inactive_or_rotated', 'invite_status', v_matched_status)
    );
    RAISE EXCEPTION 'INVITE_INACTIVE_OR_ROTATED';
  END IF;

  IF NOT v_church.accepting_memberships THEN
    PERFORM public.log_security_event(
      v_uid, 'church_invite_accept_denied', 'churches', p_church_id, p_church_id, 'denied',
      jsonb_build_object('reason', 'not_accepting_memberships', 'invite_id', v_matched_id)
    );
    RAISE EXCEPTION 'CHURCH_NOT_ACCEPTING_MEMBERSHIPS';
  END IF;

  -- Look up D2B-08 membership state for (v_uid, p_church_id) only (other churches untouched per ADR-002)
  SELECT * INTO v_existing
  FROM public.church_memberships cm
  WHERE cm.account_id = v_uid
    AND cm.church_id = p_church_id
    AND cm.deleted_at IS NULL
  ORDER BY
    CASE WHEN cm.status IN ('active', 'blocked', 'pending') THEN 0 ELSE 1 END,
    cm.updated_at DESC,
    cm.created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    v_prior_status := v_existing.status;
  END IF;

  IF v_prior_status = 'active' AND v_existing.ended_at IS NULL THEN
    PERFORM public.log_security_event(
      v_uid, 'church_invite_accept_idempotent', 'church_memberships', v_existing.id, p_church_id, 'allowed',
      jsonb_build_object('invite_id', v_matched_id, 'token_prefix', v_matched_prefix, 'outcome', 'already_active')
    );
    RETURN jsonb_build_object(
      'outcome', 'already_active',
      'membershipId', v_existing.id,
      'churchId', p_church_id,
      'churchSlug', v_church.slug,
      'rolesPreserved', true,
      'rolesCreated', 0
    );
  END IF;

  IF v_prior_status = 'blocked' THEN
    PERFORM public.log_security_event(
      v_uid, 'church_invite_accept_denied', 'church_memberships', v_existing.id, p_church_id, 'denied',
      jsonb_build_object('reason', 'membership_blocked', 'invite_id', v_matched_id)
    );
    RAISE EXCEPTION 'MEMBERSHIP_BLOCKED';
  END IF;

  IF v_prior_status = 'removed_by_church' THEN
    PERFORM public.log_security_event(
      v_uid, 'church_invite_accept_denied', 'church_memberships', v_existing.id, p_church_id, 'denied',
      jsonb_build_object('reason', 'removed_by_church_manual_rehab_required', 'invite_id', v_matched_id)
    );
    RAISE EXCEPTION 'MEMBERSHIP_REMOVED_MANUAL_REHAB_REQUIRED';
  END IF;

  IF v_prior_status = 'rejected' THEN
    PERFORM public.log_security_event(
      v_uid, 'church_invite_accept_denied', 'church_memberships', v_existing.id, p_church_id, 'denied',
      jsonb_build_object('reason', 'rejected_manual_review_required', 'invite_id', v_matched_id)
    );
    RAISE EXCEPTION 'MEMBERSHIP_REJECTED_MANUAL_REVIEW_REQUIRED';
  END IF;

  v_fingerprint := left(v_matched_prefix || ':' || left(v_matched_hash, 8), 24);

  IF v_prior_status = 'pending' THEN
    -- Prevent circumventing un-rehabilitated removal/rejection via manual request + QR
    SELECT max(cm.decided_at) INTO v_last_active_at
    FROM public.church_memberships cm
    WHERE cm.account_id = v_uid
      AND cm.church_id = p_church_id
      AND cm.deleted_at IS NULL
      AND cm.status = 'active';

    SELECT EXISTS (
      SELECT 1
      FROM public.church_memberships cm
      WHERE cm.account_id = v_uid
        AND cm.church_id = p_church_id
        AND cm.deleted_at IS NULL
        AND cm.status IN ('removed_by_church', 'rejected')
        AND (v_last_active_at IS NULL OR cm.created_at > v_last_active_at)
    ) INTO v_has_prior_unrehab_block;

    IF v_has_prior_unrehab_block THEN
      PERFORM public.log_security_event(
        v_uid, 'church_invite_accept_denied', 'church_memberships', v_existing.id, p_church_id, 'denied',
        jsonb_build_object('reason', 'prior_removal_or_rejection_manual_review_required', 'invite_id', v_matched_id)
      );
      RAISE EXCEPTION 'MEMBERSHIP_MANUAL_REVIEW_REQUIRED';
    END IF;

    UPDATE public.church_memberships
    SET status = 'active',
        decided_at = now(),
        decided_by_account_id = v_uid,
        ended_at = NULL,
        membership_source = 'institutional_invite_qr',
        invite_id = v_matched_id,
        invite_token_fingerprint = v_fingerprint,
        express_confirmed_at = now()
    WHERE id = v_existing.id
    RETURNING id INTO v_membership_id;

    v_outcome := 'promoted_from_pending';
  ELSE
    -- None or 'ended_by_user': create basic 'active' membership (ZERO roles/permissions)
    INSERT INTO public.church_memberships (
      account_id,
      church_id,
      status,
      decided_at,
      decided_by_account_id,
      membership_source,
      invite_id,
      invite_token_fingerprint,
      express_confirmed_at
    ) VALUES (
      v_uid,
      p_church_id,
      'active',
      now(),
      v_uid,
      'institutional_invite_qr',
      v_matched_id,
      v_fingerprint,
      now()
    )
    RETURNING id INTO v_membership_id;

    v_outcome := CASE
      WHEN v_prior_status = 'ended_by_user' THEN 'rejoined_from_ended_by_user'
      ELSE 'created_active'
    END;
  END IF;

  PERFORM public.log_security_event(
    v_uid,
    'church_invite_accepted',
    'church_memberships',
    v_membership_id,
    p_church_id,
    'allowed',
    jsonb_build_object(
      'outcome', v_outcome,
      'invite_id', v_matched_id,
      'token_prefix', v_matched_prefix,
      'membership_source', 'institutional_invite_qr'
    )
  );

  RETURN jsonb_build_object(
    'outcome', v_outcome,
    'membershipId', v_membership_id,
    'churchId', p_church_id,
    'churchSlug', v_church.slug,
    'rolesPreserved', true,
    'rolesCreated', 0
  );
END;
$$;

-- 10.3 request_church_membership (ADR-002 Rev.1 §4 manual request path)
CREATE OR REPLACE FUNCTION public.request_church_membership(p_church_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_acc_status public.account_status;
  v_acc_deleted timestamptz;
  v_acc_email_verified timestamptz;
  v_church public.churches%ROWTYPE;
  v_existing_status public.membership_status;
  v_membership_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT a.status, a.deleted_at, a.email_verified_at
  INTO v_acc_status, v_acc_deleted, v_acc_email_verified
  FROM public.accounts a
  WHERE a.id = v_uid;

  IF NOT FOUND
     OR v_acc_status IS DISTINCT FROM 'active'
     OR v_acc_deleted IS NOT NULL
     OR v_acc_email_verified IS NULL THEN
    RAISE EXCEPTION 'ACCOUNT_NOT_ACTIVE_OR_UNVERIFIED';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(v_uid::text), hashtext(p_church_id::text));

  SELECT * INTO v_church
  FROM public.churches c
  WHERE c.id = p_church_id;

  IF NOT FOUND OR v_church.deleted_at IS NOT NULL OR v_church.verification_status = 'rejected' THEN
    RAISE EXCEPTION 'CHURCH_UNAVAILABLE_FOR_MEMBERSHIP';
  END IF;

  IF NOT v_church.accepting_memberships THEN
    RAISE EXCEPTION 'CHURCH_NOT_ACCEPTING_MEMBERSHIPS';
  END IF;

  SELECT cm.status INTO v_existing_status
  FROM public.church_memberships cm
  WHERE cm.account_id = v_uid
    AND cm.church_id = p_church_id
    AND cm.deleted_at IS NULL
    AND cm.status IN ('blocked', 'active', 'pending')
  LIMIT 1;

  IF FOUND THEN
    IF v_existing_status = 'blocked' THEN
      RAISE EXCEPTION 'MEMBERSHIP_BLOCKED';
    ELSIF v_existing_status = 'active' THEN
      RAISE EXCEPTION 'MEMBERSHIP_ALREADY_ACTIVE';
    ELSE
      RAISE EXCEPTION 'MEMBERSHIP_ALREADY_PENDING';
    END IF;
  END IF;

  INSERT INTO public.church_memberships (
    account_id,
    church_id,
    status,
    membership_source
  ) VALUES (
    v_uid,
    p_church_id,
    'pending',
    'manual_request'
  )
  RETURNING id INTO v_membership_id;

  PERFORM public.log_security_event(
    v_uid,
    'church_membership_requested',
    'church_memberships',
    v_membership_id,
    p_church_id,
    'allowed',
    jsonb_build_object('source', 'manual_request')
  );

  RETURN v_membership_id;
END;
$$;

-- 10.4 manage_church_invite (D2B-07 + D2B-09 lifecycle: activate_initial, pause, resume, rotate, revoke)
CREATE OR REPLACE FUNCTION public.manage_church_invite(
  p_church_id            uuid,
  p_action               text,
  p_confirm_manager      boolean DEFAULT false,
  p_new_invite_code_hash text DEFAULT NULL,
  p_new_token_prefix     text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_church public.churches%ROWTYPE;
  v_prev public.church_invites%ROWTYPE;
  v_invite_id uuid;
  v_final_status text;
  v_final_prefix text;
BEGIN
  IF v_actor IS NULL OR NOT public.is_active_account() THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  IF p_action IS NULL OR p_action NOT IN ('activate_initial', 'pause', 'resume', 'rotate', 'revoke') THEN
    RAISE EXCEPTION 'INVALID_INVITE_ACTION';
  END IF;

  IF NOT (
    public.authorize_14_links(
      'church_admin',
      p_church_id,
      NULL,
      NULL,
      'churches',
      'manage_church',
      'edit',
      'institutional_admin',
      'church',
      'church'
    )
    OR public.authorize_14_links(
      'church_admin',
      p_church_id,
      NULL,
      NULL,
      'churches',
      'manage_churches',
      'edit',
      'institutional_admin',
      'church',
      'church'
    )
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN_14_LINKS_MANAGE_INVITE';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('manage_church_invite'), hashtext(p_church_id::text));

  SELECT * INTO v_church
  FROM public.churches c
  WHERE c.id = p_church_id
  FOR UPDATE;

  IF NOT FOUND OR v_church.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'CHURCH_NOT_FOUND';
  END IF;

  IF p_action <> 'revoke' AND v_church.verification_status IS DISTINCT FROM 'verified' THEN
    RAISE EXCEPTION 'CHURCH_NOT_VERIFIED_FOR_QR';
  END IF;

  IF p_action = 'activate_initial' THEN
    IF p_confirm_manager IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'MANAGER_CONFIRMATION_REQUIRED';
    END IF;
    IF p_new_invite_code_hash IS NULL OR p_new_invite_code_hash !~ '^[0-9a-f]{64}$' THEN
      RAISE EXCEPTION 'INVALID_INVITE_CODE_HASH';
    END IF;
    IF p_new_token_prefix IS NULL OR length(btrim(p_new_token_prefix)) NOT BETWEEN 2 AND 12 THEN
      RAISE EXCEPTION 'INVALID_INVITE_TOKEN_PREFIX';
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.church_invites ci
      WHERE ci.church_id = p_church_id AND ci.status IN ('active', 'paused')
    ) THEN
      RAISE EXCEPTION 'INVITE_ALREADY_EXISTS_USE_ROTATE_OR_RESUME';
    END IF;

    INSERT INTO public.church_invites (
      church_id,
      invite_code_hash,
      token_prefix,
      status,
      confirmed_by_manager_at,
      confirmed_by_account_id
    ) VALUES (
      p_church_id,
      p_new_invite_code_hash,
      btrim(p_new_token_prefix),
      'active',
      now(),
      v_actor
    )
    RETURNING id, status, token_prefix INTO v_invite_id, v_final_status, v_final_prefix;

  ELSIF p_action = 'pause' THEN
    SELECT * INTO v_prev
    FROM public.church_invites ci
    WHERE ci.church_id = p_church_id AND ci.status = 'active'
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'NO_ACTIVE_INVITE_TO_PAUSE';
    END IF;

    UPDATE public.church_invites
    SET status = 'paused',
        paused_at = now(),
        paused_by_account_id = v_actor
    WHERE id = v_prev.id
    RETURNING id, status, token_prefix INTO v_invite_id, v_final_status, v_final_prefix;

  ELSIF p_action = 'resume' THEN
    SELECT * INTO v_prev
    FROM public.church_invites ci
    WHERE ci.church_id = p_church_id AND ci.status = 'paused'
    ORDER BY ci.created_at DESC
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'NO_PAUSED_INVITE_TO_RESUME';
    END IF;

    UPDATE public.church_invites
    SET status = 'active',
        paused_at = NULL,
        paused_by_account_id = NULL
    WHERE id = v_prev.id
    RETURNING id, status, token_prefix INTO v_invite_id, v_final_status, v_final_prefix;

  ELSIF p_action = 'rotate' THEN
    IF p_confirm_manager IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'MANAGER_CONFIRMATION_REQUIRED';
    END IF;
    IF p_new_invite_code_hash IS NULL OR p_new_invite_code_hash !~ '^[0-9a-f]{64}$' THEN
      RAISE EXCEPTION 'INVALID_INVITE_CODE_HASH';
    END IF;
    IF p_new_token_prefix IS NULL OR length(btrim(p_new_token_prefix)) NOT BETWEEN 2 AND 12 THEN
      RAISE EXCEPTION 'INVALID_INVITE_TOKEN_PREFIX';
    END IF;

    SELECT * INTO v_prev
    FROM public.church_invites ci
    WHERE ci.church_id = p_church_id AND ci.status IN ('active', 'paused')
    ORDER BY ci.created_at DESC
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'NO_INVITE_TO_ROTATE';
    END IF;

    UPDATE public.church_invites
    SET status = 'rotated',
        revoked_at = COALESCE(revoked_at, now()),
        revoked_by_account_id = COALESCE(revoked_by_account_id, v_actor)
    WHERE id = v_prev.id;

    INSERT INTO public.church_invites (
      church_id,
      invite_code_hash,
      token_prefix,
      status,
      confirmed_by_manager_at,
      confirmed_by_account_id,
      rotated_from_invite_id
    ) VALUES (
      p_church_id,
      p_new_invite_code_hash,
      btrim(p_new_token_prefix),
      'active',
      now(),
      v_actor,
      v_prev.id
    )
    RETURNING id, status, token_prefix INTO v_invite_id, v_final_status, v_final_prefix;

  ELSIF p_action = 'revoke' THEN
    SELECT * INTO v_prev
    FROM public.church_invites ci
    WHERE ci.church_id = p_church_id AND ci.status IN ('active', 'paused')
    ORDER BY ci.created_at DESC
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'NO_INVITE_TO_REVOKE';
    END IF;

    UPDATE public.church_invites
    SET status = 'revoked',
        revoked_at = now(),
        revoked_by_account_id = v_actor
    WHERE id = v_prev.id
    RETURNING id, status, token_prefix INTO v_invite_id, v_final_status, v_final_prefix;
  END IF;

  PERFORM public.log_security_event(
    v_actor,
    'church_invite_managed',
    'church_invites',
    v_invite_id,
    p_church_id,
    'allowed',
    jsonb_build_object(
      'action', p_action,
      'invite_id', v_invite_id,
      'token_prefix', v_final_prefix,
      'status', v_final_status
    )
  );

  RETURN jsonb_build_object(
    'inviteId', v_invite_id,
    'churchId', p_church_id,
    'action', p_action,
    'status', v_final_status,
    'tokenPrefix', v_final_prefix
  );
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_public_church_invite(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.accept_church_invite(uuid, text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.request_church_membership(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.manage_church_invite(uuid, text, boolean, text, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.resolve_public_church_invite(uuid, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.accept_church_invite(uuid, text, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.request_church_membership(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.manage_church_invite(uuid, text, boolean, text, text) TO authenticated, service_role;
