-- ============================================================================
-- ARKA EX — Migration 000300: Block 2 — Public Profiles (Churches & Artists)
-- Tables (4-5): churches, artist_profiles
-- Covers: Elo 3 (Perfil), OBS-10 (anti self-promotion), OBS-11 (no min goals),
--         OBS-16 (plan_tier='basico'), OBS-40 (Meu Espaço Artístico),
--         ADR-004 (ZERO metrics/trial columns)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.churches (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  founder_account_id    uuid NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  slug                  text NOT NULL UNIQUE,
  name                  text NOT NULL,
  denomination          text NULL,
  bio                   text NULL,
  logo_url              text NULL,
  cover_url             text NULL,
  address_line          text NULL,
  city                  text NULL,
  state_uf              text NULL,
  country               text NOT NULL DEFAULT 'BR',
  service_schedules     jsonb NOT NULL DEFAULT '[]'::jsonb,
  public_contacts       jsonb NOT NULL DEFAULT '{}'::jsonb,
  official_links        jsonb NOT NULL DEFAULT '[]'::jsonb,
  plan_tier             text NOT NULL DEFAULT 'basico' CHECK (plan_tier = 'basico'),
  accepting_memberships boolean NOT NULL DEFAULT true,
  verification_status   public.verification_status NOT NULL DEFAULT 'pending',
  verified_by_account_id uuid NULL REFERENCES public.accounts(id),
  verified_at           timestamptz NULL,
  deleted_at            timestamptz NULL,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT churches_name_not_blank CHECK (length(btrim(name)) >= 2)
);

CREATE INDEX IF NOT EXISTS idx_churches_public_search
  ON public.churches (lower(name), city, state_uf)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_churches_touch_updated_at
  BEFORE UPDATE ON public.churches
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- Prevent church founder/admins from self-verifying church or changing plan_tier
CREATE OR REPLACE FUNCTION public.guard_churches_privileged_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_is_sovereign boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF current_user IN ('authenticated', 'anon') THEN
      NEW.verification_status := 'pending';
      NEW.verified_by_account_id := NULL;
      NEW.verified_at := NULL;
      NEW.plan_tier := 'basico';
    END IF;
    RETURN NEW;
  END IF;

  IF current_user IN ('authenticated', 'anon') THEN
    v_is_sovereign := public.is_sovereign_admin();

    IF NOT v_is_sovereign THEN
      IF NEW.verification_status IS DISTINCT FROM OLD.verification_status
         OR NEW.verified_by_account_id IS DISTINCT FROM OLD.verified_by_account_id
         OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
         OR NEW.plan_tier IS DISTINCT FROM OLD.plan_tier THEN
        RAISE EXCEPTION 'FORBIDDEN_CHURCH_VERIFICATION_CHANGE: only sovereign admin can verify churches';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_churches_guard_privileged
  BEFORE INSERT OR UPDATE ON public.churches
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_churches_privileged_fields();

-- Table 5: Artist Profile (Meu Espaço Artístico — independent from any church)
CREATE TABLE IF NOT EXISTS public.artist_profiles (
  id                           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id                   uuid NOT NULL UNIQUE REFERENCES public.accounts(id) ON DELETE RESTRICT,
  stage_name                   text NOT NULL,
  bio                          text NULL,
  photo_url                    text NULL,
  cover_url                    text NULL,
  genres                       text[] NOT NULL DEFAULT ARRAY[]::text[],
  social_links                 jsonb NOT NULL DEFAULT '[]'::jsonb,
  public_professional_contacts jsonb NOT NULL DEFAULT '{}'::jsonb,
  plan_tier                    text NOT NULL DEFAULT 'basico' CHECK (plan_tier = 'basico'),
  operational_tier             public.artist_operational_tier NOT NULL DEFAULT 'independent_basic',
  verification_status          public.verification_status NOT NULL DEFAULT 'pending',
  qualification_submitted_at   timestamptz NULL,
  qualification_notes          text NULL,
  qualification_reviewed_by    uuid NULL REFERENCES public.accounts(id),
  qualification_reviewed_at    timestamptz NULL,
  deleted_at                   timestamptz NULL,
  created_at                   timestamptz NOT NULL DEFAULT now(),
  updated_at                   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT artist_stage_name_not_blank CHECK (length(btrim(stage_name)) >= 2)
);

CREATE INDEX IF NOT EXISTS idx_artist_profiles_public_search
  ON public.artist_profiles (lower(stage_name))
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_artist_profiles_touch_updated_at
  BEFORE UPDATE ON public.artist_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- OBS-10 CRITICAL LOCK: Artist CANNOT self-promote operational_tier or verification_status
CREATE OR REPLACE FUNCTION public.guard_artist_no_self_promotion()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_is_sovereign boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF current_user IN ('authenticated', 'anon') THEN
      NEW.operational_tier := 'independent_basic';
      NEW.verification_status := 'pending';
      NEW.plan_tier := 'basico';
      NEW.qualification_reviewed_by := NULL;
      NEW.qualification_reviewed_at := NULL;
    END IF;
    RETURN NEW;
  END IF;

  IF current_user IN ('authenticated', 'anon') THEN
    v_is_sovereign := public.is_sovereign_admin();

    IF NOT v_is_sovereign THEN
      IF NEW.operational_tier IS DISTINCT FROM OLD.operational_tier
         OR NEW.verification_status IS DISTINCT FROM OLD.verification_status
         OR NEW.qualification_reviewed_by IS DISTINCT FROM OLD.qualification_reviewed_by
         OR NEW.qualification_reviewed_at IS DISTINCT FROM OLD.qualification_reviewed_at
         OR NEW.plan_tier IS DISTINCT FROM OLD.plan_tier THEN
        RAISE EXCEPTION 'OBS10_SELF_PROMOTION_BLOCKED: artist cannot modify operational_tier or verification_status';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_artist_guard_no_self_promotion
  BEFORE INSERT OR UPDATE ON public.artist_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_artist_no_self_promotion();
