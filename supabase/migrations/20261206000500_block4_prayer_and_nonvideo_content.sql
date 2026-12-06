-- ============================================================================
-- ARKA EX — Migration 000500: Block 4 — Prayer & Non-Video Content
-- Tables (13-16): prayer_requests, prayer_responses, church_contents, artist_portfolio_items
-- Covers: OBS-03/OBS-36 (active membership required for prayer), OBS-20 (no prayer in search),
--         Stage 1 strict non-video boundary (zero video/Bunny content)
-- ============================================================================

-- Table 13: Prayer Requests (exclusively for active church memberships; zero public search)
CREATE TABLE IF NOT EXISTS public.prayer_requests (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id            uuid NOT NULL REFERENCES public.churches(id) ON DELETE RESTRICT,
  membership_id        uuid NOT NULL REFERENCES public.church_memberships(id) ON DELETE RESTRICT,
  requester_account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  unit_id              uuid NULL REFERENCES public.church_units(id) ON DELETE RESTRICT,
  ministry_id          uuid NULL REFERENCES public.church_ministries(id) ON DELETE RESTRICT,
  visibility_level     public.prayer_visibility_level NOT NULL DEFAULT 'authorized_team',
  status               public.prayer_status NOT NULL DEFAULT 'open',
  title                text NOT NULL,
  body                 text NOT NULL,
  deleted_at           timestamptz NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT prayer_requests_title_not_blank CHECK (length(btrim(title)) >= 2),
  CONSTRAINT prayer_requests_body_not_blank CHECK (length(btrim(body)) >= 2)
);

CREATE INDEX IF NOT EXISTS idx_prayer_requests_church_scope
  ON public.prayer_requests (church_id, visibility_level, unit_id, ministry_id)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_prayer_requests_touch_updated_at
  BEFORE UPDATE ON public.prayer_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- OBS-03 / OBS-36 Hard DB Enforcement: Cannot create prayer_request without ACTIVE membership
CREATE OR REPLACE FUNCTION public.guard_prayer_request_active_membership()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_m_status public.membership_status;
  v_m_account uuid;
  v_m_church uuid;
  v_m_deleted timestamptz;
  v_m_ended timestamptz;
  v_acc_status public.account_status;
  v_acc_deleted timestamptz;
  v_unit_church uuid;
  v_min_church uuid;
BEGIN
  SELECT status, deleted_at INTO v_acc_status, v_acc_deleted
  FROM public.accounts
  WHERE id = NEW.requester_account_id;

  IF v_acc_status IS DISTINCT FROM 'active' OR v_acc_deleted IS NOT NULL THEN
    RAISE EXCEPTION 'INACTIVE_ACCOUNT_FORBIDDEN';
  END IF;

  SELECT status, account_id, church_id, deleted_at, ended_at
  INTO v_m_status, v_m_account, v_m_church, v_m_deleted, v_m_ended
  FROM public.church_memberships
  WHERE id = NEW.membership_id;

  IF NOT FOUND
     OR v_m_account IS DISTINCT FROM NEW.requester_account_id
     OR v_m_church IS DISTINCT FROM NEW.church_id
     OR v_m_status IS DISTINCT FROM 'active'
     OR v_m_deleted IS NOT NULL
     OR v_m_ended IS NOT NULL THEN
    RAISE EXCEPTION 'OBS03_ACTIVE_MEMBERSHIP_REQUIRED_FOR_PRAYER';
  END IF;

  IF NEW.unit_id IS NOT NULL THEN
    SELECT church_id INTO v_unit_church FROM public.church_units WHERE id = NEW.unit_id;
    IF v_unit_church IS DISTINCT FROM NEW.church_id THEN
      RAISE EXCEPTION 'PRAYER_UNIT_CHURCH_MISMATCH';
    END IF;
  END IF;

  IF NEW.ministry_id IS NOT NULL THEN
    SELECT church_id INTO v_min_church FROM public.church_ministries WHERE id = NEW.ministry_id;
    IF v_min_church IS DISTINCT FROM NEW.church_id THEN
      RAISE EXCEPTION 'PRAYER_MINISTRY_CHURCH_MISMATCH';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_prayer_requests_require_active_membership
  BEFORE INSERT ON public.prayer_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_prayer_request_active_membership();

-- Table 14: Prayer Responses
CREATE TABLE IF NOT EXISTS public.prayer_responses (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prayer_request_id    uuid NOT NULL REFERENCES public.prayer_requests(id) ON DELETE RESTRICT,
  church_id            uuid NOT NULL REFERENCES public.churches(id) ON DELETE RESTRICT,
  responder_account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  response_text        text NOT NULL,
  deleted_at           timestamptz NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT prayer_response_not_blank CHECK (length(btrim(response_text)) >= 1)
);

CREATE INDEX IF NOT EXISTS idx_prayer_responses_request
  ON public.prayer_responses (prayer_request_id, church_id)
  WHERE deleted_at IS NULL;

CREATE OR REPLACE FUNCTION public.validate_prayer_response_church()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_req_church uuid;
BEGIN
  SELECT church_id INTO v_req_church
  FROM public.prayer_requests
  WHERE id = NEW.prayer_request_id AND deleted_at IS NULL;

  IF v_req_church IS NULL OR v_req_church IS DISTINCT FROM NEW.church_id THEN
    RAISE EXCEPTION 'PRAYER_RESPONSE_CHURCH_MISMATCH';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_prayer_responses_validate_church
  BEFORE INSERT ON public.prayer_responses
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_prayer_response_church();

-- Table 15: Church Contents (Stage 1 non-video ONLY: text, notice, photo, gallery)
CREATE TABLE IF NOT EXISTS public.church_contents (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id                 uuid NOT NULL REFERENCES public.churches(id) ON DELETE RESTRICT,
  unit_id                   uuid NULL REFERENCES public.church_units(id) ON DELETE RESTRICT,
  ministry_id               uuid NULL REFERENCES public.church_ministries(id) ON DELETE RESTRICT,
  author_account_id         uuid NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  last_edited_by_account_id uuid NULL REFERENCES public.accounts(id),
  content_type              public.church_content_type NOT NULL,
  title                     text NOT NULL,
  body                      text NULL,
  media_urls                jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_published              boolean NOT NULL DEFAULT false,
  published_at              timestamptz NULL,
  deleted_at                timestamptz NULL,
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT church_contents_title_not_blank CHECK (length(btrim(title)) >= 2)
);

CREATE INDEX IF NOT EXISTS idx_church_contents_church_pub
  ON public.church_contents (church_id, is_published, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_church_contents_touch_updated_at
  BEFORE UPDATE ON public.church_contents
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- Table 16: Artist Portfolio Items (Stage 1 non-video ONLY)
CREATE TABLE IF NOT EXISTS public.artist_portfolio_items (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  artist_profile_id uuid NOT NULL REFERENCES public.artist_profiles(id) ON DELETE RESTRICT,
  account_id        uuid NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  item_type         public.artist_portfolio_type NOT NULL,
  title             text NOT NULL,
  description       text NULL,
  media_url         text NULL,
  external_url      text NULL,
  metadata          jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_published      boolean NOT NULL DEFAULT true,
  deleted_at        timestamptz NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT artist_portfolio_title_not_blank CHECK (length(btrim(title)) >= 2)
);

CREATE INDEX IF NOT EXISTS idx_artist_portfolio_artist
  ON public.artist_portfolio_items (artist_profile_id, is_published)
  WHERE deleted_at IS NULL;

CREATE TRIGGER trg_artist_portfolio_touch_updated_at
  BEFORE UPDATE ON public.artist_portfolio_items
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

CREATE OR REPLACE FUNCTION public.validate_artist_portfolio_owner()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner uuid;
BEGIN
  SELECT account_id INTO v_owner
  FROM public.artist_profiles
  WHERE id = NEW.artist_profile_id AND deleted_at IS NULL;

  IF v_owner IS NULL OR v_owner IS DISTINCT FROM NEW.account_id THEN
    RAISE EXCEPTION 'ARTIST_PORTFOLIO_OWNER_MISMATCH';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_artist_portfolio_owner
  BEFORE INSERT OR UPDATE ON public.artist_portfolio_items
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_artist_portfolio_owner();
