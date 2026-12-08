-- ============================================================================
-- ARKA EX — Migration 001200 (Stage 2B — Bloco B1 Audit Hardening):
--   1. D2B-02 Strict Enforcement: public_churches_directory_view, anon churches RLS,
--      and anon church_contents RLS exclude 'pending' churches from general listings.
--   2. Exact Single-Slug Resolution RPC: public.resolve_public_church_by_slug(text)
--      supports direct access to verified & pending pages without enumeration.
--   3. Double-Hashed Domain-Separated Invite Verifier (anti pass-the-hash & anti cross-church replay).
-- Strictly additive over 000100..001100.
-- ============================================================================

-- 1. D2B-02: Public directory view strictly lists 'verified' & non-deleted churches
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
  AND c.verification_status = 'verified';

REVOKE ALL ON public.public_churches_directory_view FROM PUBLIC;
GRANT SELECT ON public.public_churches_directory_view TO anon, authenticated, service_role;

-- 2. D2B-02: Prevent general enumeration of 'pending' churches via direct SELECT on public.churches
DROP POLICY IF EXISTS churches_read_anon_public ON public.churches;
CREATE POLICY churches_read_anon_public ON public.churches
  FOR SELECT TO anon
  USING (
    deleted_at IS NULL
    AND verification_status = 'verified'
  );

DROP POLICY IF EXISTS churches_read_authenticated ON public.churches;
CREATE POLICY churches_read_authenticated ON public.churches
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      verification_status = 'verified'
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

-- 3. D2B-02: Prevent general enumeration of 'pending' church UUIDs via public.church_contents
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
      AND c.verification_status = 'verified'
  );
$$;

REVOKE ALL ON FUNCTION public.is_church_publicly_visible(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_church_publicly_visible(uuid) TO anon, authenticated, service_role;

-- 3b. SECURITY DEFINER gate helper for guard_membership_transitions() (keeps trigger SECURITY INVOKER so current_user check works)
CREATE OR REPLACE FUNCTION public.get_church_membership_gate(p_church_id uuid)
RETURNS TABLE (
  accepting_memberships boolean,
  verification_status   public.verification_status,
  deleted_at            timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT c.accepting_memberships, c.verification_status, c.deleted_at
  FROM public.churches c
  WHERE c.id = p_church_id
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_church_membership_gate(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_church_membership_gate(uuid) TO authenticated, service_role;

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

      SELECT g.accepting_memberships, g.verification_status, g.deleted_at
      INTO v_accepting, v_verification, v_deleted
      FROM public.get_church_membership_gate(NEW.church_id) g;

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

-- 4. D2B-02: Exact Single-Slug Resolution RPC (no listing/wildcard/prefix enumeration)
-- Allows direct page resolution for 'verified' (indexable) and 'pending' (noindex, notice=true),
-- while returning found=false for 'rejected', deleted, malformed, or nonexistent slugs.
CREATE OR REPLACE FUNCTION public.resolve_public_church_by_slug(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_slug text;
  v_church public.churches%ROWTYPE;
  v_contents jsonb := '[]'::jsonb;
  v_is_verified boolean;
BEGIN
  IF p_slug IS NULL THEN
    RETURN jsonb_build_object(
      'found', false,
      'church', NULL,
      'contents', '[]'::jsonb,
      'seo', jsonb_build_object(
        'indexable', false,
        'robots', 'noindex, nofollow',
        'inSitemap', false,
        'inDirectory', false,
        'verificationNotice', false
      )
    );
  END IF;

  v_slug := lower(btrim(p_slug));
  IF v_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' OR length(v_slug) < 3 OR length(v_slug) > 80 THEN
    RETURN jsonb_build_object(
      'found', false,
      'church', NULL,
      'contents', '[]'::jsonb,
      'seo', jsonb_build_object(
        'indexable', false,
        'robots', 'noindex, nofollow',
        'inSitemap', false,
        'inDirectory', false,
        'verificationNotice', false
      )
    );
  END IF;

  SELECT * INTO v_church
  FROM public.churches c
  WHERE c.slug = v_slug
    AND c.deleted_at IS NULL
    AND c.verification_status IN ('verified', 'pending')
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'found', false,
      'church', NULL,
      'contents', '[]'::jsonb,
      'seo', jsonb_build_object(
        'indexable', false,
        'robots', 'noindex, nofollow',
        'inSitemap', false,
        'inDirectory', false,
        'verificationNotice', false
      )
    );
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', cc.id,
        'contentType', cc.content_type::text,
        'title', cc.title,
        'body', cc.body,
        'mediaUrls', cc.media_urls,
        'publishedAt', cc.published_at,
        'updatedAt', cc.updated_at
      )
      ORDER BY cc.published_at DESC NULLS LAST, cc.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_contents
  FROM (
    SELECT id, content_type, title, body, media_urls, published_at, created_at, updated_at
    FROM public.church_contents
    WHERE church_id = v_church.id
      AND deleted_at IS NULL
      AND is_published = true
    ORDER BY published_at DESC NULLS LAST, created_at DESC
    LIMIT 50
  ) cc;

  v_is_verified := (v_church.verification_status = 'verified');

  RETURN jsonb_build_object(
    'found', true,
    'church', jsonb_build_object(
      'id', v_church.id,
      'slug', v_church.slug,
      'name', v_church.name,
      'denomination', v_church.denomination,
      'bio', v_church.bio,
      'logoUrl', v_church.logo_url,
      'coverUrl', v_church.cover_url,
      'addressLine', v_church.address_line,
      'city', v_church.city,
      'stateUf', v_church.state_uf,
      'country', v_church.country,
      'serviceSchedules', v_church.service_schedules,
      'publicContacts', v_church.public_contacts,
      'officialLinks', v_church.official_links,
      'acceptingMemberships', v_church.accepting_memberships,
      'verificationStatus', v_church.verification_status::text,
      'updatedAt', v_church.updated_at
    ),
    'contents', v_contents,
    'seo', jsonb_build_object(
      'indexable', v_is_verified,
      'robots', CASE WHEN v_is_verified THEN 'index, follow' ELSE 'noindex, nofollow' END,
      'inSitemap', v_is_verified,
      'inDirectory', v_is_verified,
      'verificationNotice', NOT v_is_verified
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_public_church_by_slug(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_public_church_by_slug(text) TO anon, authenticated, service_role;

-- 5. Domain-Separated Double-Hash DB Verifier for Invite Credentials
--    Server layer derives serverProof = HMAC-SHA256(pepper, 'arka-invite-v1:' || churchId || ':' || rawCode)
--    Postgres NEVER stores serverProof verbatim; it stores dbVerifier = SHA256('arka-db-verifier-v1:' || churchId || ':' || serverProof).
--    Result: Even a leak of church_invites.invite_code_hash cannot be replayed against resolve/accept RPCs (no pass-the-hash)
--    and credentials cannot be replayed across different churches.
CREATE OR REPLACE FUNCTION public.derive_church_invite_db_verifier(
  p_church_id        uuid,
  p_invite_code_hash text
)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_church_id IS NULL OR p_invite_code_hash IS NULL OR p_invite_code_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN NULL;
  END IF;

  RETURN encode(
    sha256(('arka-db-verifier-v1:' || p_church_id::text || ':' || lower(p_invite_code_hash))::bytea),
    'hex'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.derive_church_invite_db_verifier(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.derive_church_invite_db_verifier(uuid, text) TO service_role;

-- Update resolve_public_church_invite to compare against double-hashed DB verifier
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
  v_submitted_verifier text;
  v_rec record;
  v_matched_id uuid := NULL;
  v_matched_status text := NULL;
  v_uid uuid := auth.uid();
  v_membership_status text := NULL;
  v_church_json jsonb;
  v_state text;
BEGIN
  v_submitted_verifier := public.derive_church_invite_db_verifier(p_church_id, p_invite_code_hash);
  IF p_church_id IS NULL OR v_submitted_verifier IS NULL THEN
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

  FOR v_rec IN
    SELECT ci.id, ci.invite_code_hash, ci.status
    FROM public.church_invites ci
    WHERE ci.church_id = p_church_id
  LOOP
    IF public.constant_time_hex_equal(v_rec.invite_code_hash, v_submitted_verifier) THEN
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

-- Update accept_church_invite to compare against double-hashed DB verifier & isolate fingerprint from verifier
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
  v_submitted_verifier text;
  v_church public.churches%ROWTYPE;
  v_rec record;
  v_matched_id uuid := NULL;
  v_matched_status text := NULL;
  v_matched_prefix text := NULL;
  v_existing public.church_memberships%ROWTYPE;
  v_prior_status public.membership_status := NULL;
  v_has_prior_unrehab_block boolean := false;
  v_last_active_at timestamptz;
  v_fingerprint text;
  v_membership_id uuid;
  v_outcome text;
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

  IF p_express_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'EXPRESS_CONFIRMATION_REQUIRED';
  END IF;

  v_submitted_verifier := public.derive_church_invite_db_verifier(p_church_id, p_invite_code_hash);
  IF p_church_id IS NULL OR v_submitted_verifier IS NULL THEN
    RAISE EXCEPTION 'INVALID_INVITE_CODE_HASH';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(v_uid::text), hashtext(p_church_id::text));

  SELECT * INTO v_church
  FROM public.churches c
  WHERE c.id = p_church_id;

  IF NOT FOUND OR v_church.deleted_at IS NOT NULL OR v_church.verification_status = 'rejected' THEN
    RAISE EXCEPTION 'CHURCH_NOT_FOUND';
  END IF;

  IF v_church.verification_status IS DISTINCT FROM 'verified' THEN
    RAISE EXCEPTION 'CHURCH_NOT_VERIFIED_FOR_QR';
  END IF;

  FOR v_rec IN
    SELECT ci.id, ci.invite_code_hash, ci.token_prefix, ci.status
    FROM public.church_invites ci
    WHERE ci.church_id = p_church_id
  LOOP
    IF public.constant_time_hex_equal(v_rec.invite_code_hash, v_submitted_verifier) THEN
      v_matched_id := v_rec.id;
      v_matched_status := v_rec.status;
      v_matched_prefix := v_rec.token_prefix;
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

  -- Fingerprint derived strictly from invite UUID & masked prefix (never from credential hash)
  v_fingerprint := left(
    v_matched_prefix || ':' || left(encode(sha256(('arka-fp-v1:' || v_matched_id::text)::bytea), 'hex'), 8),
    24
  );

  IF v_prior_status = 'pending' THEN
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

-- Update manage_church_invite to store strictly the double-hashed DB verifier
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
  v_db_verifier text;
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
    v_db_verifier := public.derive_church_invite_db_verifier(p_church_id, p_new_invite_code_hash);
    IF v_db_verifier IS NULL THEN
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
      v_db_verifier,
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
    v_db_verifier := public.derive_church_invite_db_verifier(p_church_id, p_new_invite_code_hash);
    IF v_db_verifier IS NULL THEN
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
      v_db_verifier,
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
