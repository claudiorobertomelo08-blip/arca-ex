-- ============================================================================
-- ARKA EX — Migration 001000 (Stage 2): Sovereign Review RPCs (Churches & Artists)
-- Preserves exact 20 Stage 1 tables & 16 enums; preserves OBS-10 artist lock.
-- Enforces is_sovereign_admin() + capability='web_admin' + aal='aal2' in DB.
-- ============================================================================

-- 1. Sovereign Church Institutional Verification RPC (Painel Soberano + 2FA aal2)
CREATE OR REPLACE FUNCTION public.verify_church_institution(
  p_church_id           uuid,
  p_verification_status public.verification_status,
  p_notes               text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_actor      uuid := auth.uid();
  v_capability text := COALESCE(auth.jwt() ->> 'capability', '');
  v_aal        text := COALESCE(auth.jwt() ->> 'aal', '');
BEGIN
  IF v_actor IS NULL OR NOT public.is_sovereign_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN_SOVEREIGN_REQUIRED';
  END IF;

  IF v_capability = 'mobile' OR (v_capability <> '' AND v_capability <> 'web_admin') THEN
    RAISE EXCEPTION 'FORBIDDEN_403_CAPABILITY: mobile capability forbidden';
  END IF;

  IF v_aal <> 'aal2' THEN
    RAISE EXCEPTION 'FORBIDDEN_2FA_REQUIRED: sovereign church verification requires aal2';
  END IF;

  UPDATE public.churches
  SET verification_status = p_verification_status,
      verified_by_account_id = CASE WHEN p_verification_status = 'verified' THEN v_actor ELSE NULL END,
      verified_at = CASE WHEN p_verification_status = 'verified' THEN now() ELSE NULL END
  WHERE id = p_church_id
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CHURCH_NOT_FOUND';
  END IF;

  PERFORM public.log_security_event(
    v_actor,
    'sovereign_church_verification_decided',
    'churches',
    p_church_id,
    p_church_id,
    'allowed',
    jsonb_build_object(
      'verification_status', p_verification_status::text,
      'has_notes', p_notes IS NOT NULL AND length(btrim(p_notes)) > 0
    )
  );
END;
$$;

-- 2. Sovereign Manual Artist Qualification Review RPC (OBS-10 + Painel Soberano 2FA aal2)
CREATE OR REPLACE FUNCTION public.review_artist_qualification(
  p_artist_profile_id   uuid,
  p_operational_tier    public.artist_operational_tier,
  p_verification_status public.verification_status,
  p_notes               text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_actor      uuid := auth.uid();
  v_capability text := COALESCE(auth.jwt() ->> 'capability', '');
  v_aal        text := COALESCE(auth.jwt() ->> 'aal', '');
BEGIN
  IF v_actor IS NULL OR NOT public.is_sovereign_admin() THEN
    RAISE EXCEPTION 'OBS10_FORBIDDEN_ONLY_SOVEREIGN_ADMIN';
  END IF;

  IF v_capability = 'mobile' OR (v_capability <> '' AND v_capability <> 'web_admin') THEN
    RAISE EXCEPTION 'FORBIDDEN_403_CAPABILITY: mobile capability forbidden';
  END IF;

  IF v_aal <> 'aal2' THEN
    RAISE EXCEPTION 'FORBIDDEN_2FA_REQUIRED: sovereign artist qualification review requires aal2';
  END IF;

  UPDATE public.artist_profiles
  SET operational_tier = p_operational_tier,
      verification_status = p_verification_status,
      qualification_notes = COALESCE(NULLIF(btrim(p_notes), ''), qualification_notes),
      qualification_reviewed_by = v_actor,
      qualification_reviewed_at = now()
  WHERE id = p_artist_profile_id
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ARTIST_PROFILE_NOT_FOUND';
  END IF;

  PERFORM public.log_security_event(
    v_actor,
    'sovereign_artist_qualification_reviewed',
    'artist_profiles',
    p_artist_profile_id,
    NULL,
    'allowed',
    jsonb_build_object(
      'operational_tier', p_operational_tier::text,
      'verification_status', p_verification_status::text,
      'obs', 'OBS-10'
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_church_institution(uuid, public.verification_status, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.review_artist_qualification(uuid, public.artist_operational_tier, public.verification_status, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.verify_church_institution(uuid, public.verification_status, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.review_artist_qualification(uuid, public.artist_operational_tier, public.verification_status, text) TO authenticated, service_role;
