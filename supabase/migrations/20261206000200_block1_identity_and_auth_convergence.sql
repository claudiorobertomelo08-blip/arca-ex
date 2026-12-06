-- ============================================================================
-- ARKA EX — Migration 000200: Block 1 — Identity & Auth Convergence
-- Tables (1-3): accounts, public_profiles, user_blocks
-- Covers: Elo 1 (Pessoa = person_ref), Elo 2 (Conta = accounts.id 1:1 auth.users),
--         OBS-38 (Google vs Email recovery), OBS-24 (soft delete / closure)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.accounts (
  id                uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  person_ref        uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  status            public.account_status NOT NULL DEFAULT 'pending_verification',
  auth_email        text NOT NULL,
  auth_phone        text NULL,
  email_verified_at timestamptz NULL,
  auth_providers    text[] NOT NULL DEFAULT ARRAY['email']::text[],
  is_sovereign_admin boolean NOT NULL DEFAULT false,
  deleted_at        timestamptz NULL,
  closed_at         timestamptz NULL,
  closure_reason    text NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT accounts_providers_valid CHECK (
    cardinality(auth_providers) >= 1
    AND auth_providers <@ ARRAY['email', 'google']::text[]
  ),
  CONSTRAINT accounts_email_not_blank CHECK (length(btrim(auth_email)) > 3),
  CONSTRAINT accounts_active_requires_verified_email CHECK (
    status <> 'active' OR email_verified_at IS NOT NULL
  )
);

-- Uniqueness on active non-closed verified emails prevents duplicate identity split
CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_active_auth_email_unique
  ON public.accounts (lower(auth_email))
  WHERE deleted_at IS NULL AND status <> 'closed';

CREATE TRIGGER trg_accounts_touch_updated_at
  BEFORE UPDATE ON public.accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- Protect immutable/privileged fields from non-service client updates
CREATE OR REPLACE FUNCTION public.guard_accounts_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  IF NEW.person_ref IS DISTINCT FROM OLD.person_ref THEN
    RAISE EXCEPTION 'IMMUTABLE_PERSON_REF: person_ref cannot be modified';
  END IF;

  IF current_user IN ('authenticated', 'anon') THEN
    IF NEW.is_sovereign_admin IS DISTINCT FROM OLD.is_sovereign_admin
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.auth_providers IS DISTINCT FROM OLD.auth_providers
       OR NEW.email_verified_at IS DISTINCT FROM OLD.email_verified_at
       OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at
       OR NEW.closed_at IS DISTINCT FROM OLD.closed_at THEN
      RAISE EXCEPTION 'FORBIDDEN_ACCOUNT_FIELD_MUTATION: privileged account fields cannot be updated directly by client';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_accounts_guard_update
  BEFORE UPDATE ON public.accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_accounts_update();

-- Identity convergence function (Email + Google OAuth -> single accounts row 1:1 with auth.users)
CREATE OR REPLACE FUNCTION public.sync_auth_user_to_account(
  p_auth_user_id uuid,
  p_email text,
  p_email_verified boolean,
  p_provider text,
  p_auth_phone text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_existing_by_id public.accounts%ROWTYPE;
  v_existing_by_email public.accounts%ROWTYPE;
  v_normalized_email text := lower(btrim(p_email));
  v_new_providers text[];
BEGIN
  IF p_auth_user_id IS NULL OR v_normalized_email IS NULL OR length(v_normalized_email) < 4 THEN
    RAISE EXCEPTION 'INVALID_AUTH_IDENTITY_INPUT';
  END IF;

  IF p_provider NOT IN ('email', 'google') THEN
    RAISE EXCEPTION 'UNSUPPORTED_AUTH_PROVIDER: %', p_provider;
  END IF;

  -- OBS-38 / Cadastro §4: Prevent OAuth account takeover via unverified email claim
  IF p_provider = 'google' AND NOT COALESCE(p_email_verified, false) THEN
    RAISE EXCEPTION 'UNVERIFIED_OAUTH_EMAIL_BLOCKED';
  END IF;

  SELECT * INTO v_existing_by_id FROM public.accounts WHERE id = p_auth_user_id;

  IF FOUND THEN
    -- OBS-38: Do not add parallel 'email' password provider to Google-only account implicitly
    IF p_provider = 'email'
       AND 'google' = ANY(v_existing_by_id.auth_providers)
       AND NOT ('email' = ANY(v_existing_by_id.auth_providers)) THEN
      RAISE EXCEPTION 'OBS38_NO_PARALLEL_PASSWORD_FOR_GOOGLE_ACCOUNT';
    END IF;

    v_new_providers := v_existing_by_id.auth_providers;
    IF NOT (p_provider = ANY(v_new_providers)) THEN
      v_new_providers := array_append(v_new_providers, p_provider);
    END IF;

    UPDATE public.accounts
    SET auth_email = v_normalized_email,
        auth_phone = COALESCE(p_auth_phone, auth_phone),
        email_verified_at = CASE
          WHEN COALESCE(p_email_verified, false) THEN COALESCE(email_verified_at, now())
          ELSE email_verified_at
        END,
        status = CASE
          WHEN status = 'pending_verification' AND COALESCE(p_email_verified, false) THEN 'active'
          ELSE status
        END,
        auth_providers = v_new_providers
    WHERE id = p_auth_user_id;

    RETURN p_auth_user_id;
  END IF;

  -- Prevent creating a second account for an already registered active email
  SELECT * INTO v_existing_by_email
  FROM public.accounts
  WHERE lower(auth_email) = v_normalized_email
    AND deleted_at IS NULL
    AND status <> 'closed'
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION 'DUPLICATE_IDENTITY_BLOCKED: account already exists for email under id %', v_existing_by_email.id;
  END IF;

  INSERT INTO public.accounts (
    id,
    status,
    auth_email,
    auth_phone,
    email_verified_at,
    auth_providers
  ) VALUES (
    p_auth_user_id,
    CASE WHEN COALESCE(p_email_verified, false) THEN 'active'::public.account_status ELSE 'pending_verification'::public.account_status END,
    v_normalized_email,
    p_auth_phone,
    CASE WHEN COALESCE(p_email_verified, false) THEN now() ELSE NULL END,
    ARRAY[p_provider]::text[]
  );

  RETURN p_auth_user_id;
END;
$$;

-- OBS-38 helper: Google-only account must recover only via Google, never local password
CREATE OR REPLACE FUNCTION public.can_use_local_password_recovery(p_account_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    (
      SELECT ('email' = ANY(a.auth_providers))
        AND a.deleted_at IS NULL
        AND a.status <> 'closed'
      FROM public.accounts a
      WHERE a.id = p_account_id
    ),
    false
  );
$$;

-- Automatic Auth -> public.accounts synchronization trigger (respects supabase_auth_admin permissions)
CREATE OR REPLACE FUNCTION public.on_auth_user_sync_account()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_provider text;
BEGIN
  IF NEW.email IS NULL OR length(btrim(NEW.email)) < 4 THEN
    RAISE EXCEPTION 'INVALID_AUTH_IDENTITY_INPUT';
  END IF;

  v_provider := COALESCE(NULLIF(lower(NEW.raw_app_meta_data ->> 'provider'), ''), 'email');

  PERFORM public.sync_auth_user_to_account(
    NEW.id,
    NEW.email,
    (NEW.email_confirmed_at IS NOT NULL),
    v_provider,
    NEW.phone
  );

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.on_auth_identity_sync_account()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user record;
BEGIN
  SELECT id, email, email_confirmed_at, phone
  INTO v_user
  FROM auth.users
  WHERE id = NEW.user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'AUTH_USER_NOT_FOUND_FOR_IDENTITY';
  END IF;

  PERFORM public.sync_auth_user_to_account(
    v_user.id,
    v_user.email,
    (v_user.email_confirmed_at IS NOT NULL),
    lower(NEW.provider),
    v_user.phone
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auth_users_sync_account ON auth.users;
CREATE TRIGGER trg_auth_users_sync_account
  AFTER INSERT OR UPDATE OF email, email_confirmed_at, phone, raw_app_meta_data
  ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.on_auth_user_sync_account();

DROP TRIGGER IF EXISTS trg_auth_identities_sync_account ON auth.identities;
CREATE TRIGGER trg_auth_identities_sync_account
  AFTER INSERT OR UPDATE OF provider
  ON auth.identities
  FOR EACH ROW
  EXECUTE FUNCTION public.on_auth_identity_sync_account();

REVOKE ALL ON FUNCTION public.sync_auth_user_to_account(uuid, text, boolean, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.on_auth_user_sync_account() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.on_auth_identity_sync_account() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_auth_user_to_account(uuid, text, boolean, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.on_auth_user_sync_account() TO service_role;
GRANT EXECUTE ON FUNCTION public.on_auth_identity_sync_account() TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin') THEN
    GRANT USAGE ON SCHEMA public TO supabase_auth_admin;
    GRANT EXECUTE ON FUNCTION public.sync_auth_user_to_account(uuid, text, boolean, text, text) TO supabase_auth_admin;
    GRANT EXECUTE ON FUNCTION public.on_auth_user_sync_account() TO supabase_auth_admin;
    GRANT EXECUTE ON FUNCTION public.on_auth_identity_sync_account() TO supabase_auth_admin;
  END IF;
END $$;

-- Table 2: Optional public identity separated strictly from private auth data
CREATE TABLE IF NOT EXISTS public.public_profiles (
  account_id           uuid PRIMARY KEY REFERENCES public.accounts(id) ON DELETE RESTRICT,
  display_name         text NULL,
  bio                  text NULL,
  avatar_url           text NULL,
  public_contact_email text NULL,
  public_whatsapp      text NULL,
  deleted_at           timestamptz NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_public_profiles_touch_updated_at
  BEFORE UPDATE ON public.public_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- Table 3: Personal user blocks (independent of moderation reports)
CREATE TABLE IF NOT EXISTS public.user_blocks (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  blocker_account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  blocked_account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  created_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_blocks_not_self CHECK (blocker_account_id <> blocked_account_id),
  CONSTRAINT user_blocks_unique UNIQUE (blocker_account_id, blocked_account_id)
);

CREATE INDEX IF NOT EXISTS idx_user_blocks_lookup
  ON public.user_blocks (blocker_account_id, blocked_account_id);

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
