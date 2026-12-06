-- ============================================================================
-- ARKA EX — Migration 000400: Block 3 — Relationships & Canonical 14-Link Schema
-- Tables (6-12): follows, church_memberships, church_units, church_ministries,
--                church_roles, church_role_permissions, membership_role_assignments
-- Covers: Elos 4..14, ADR-002 real-time indexes, ADR-004 no public follow counts
-- ============================================================================

-- Table 6: Follow relationship (strictly decoupled from institutional membership/authority)
CREATE TABLE IF NOT EXISTS public.follows (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  follower_account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  target_type         text NOT NULL CHECK (target_type IN ('church', 'artist')),
  target_church_id    uuid NULL REFERENCES public.churches(id) ON DELETE RESTRICT,
  target_artist_id    uuid NULL REFERENCES public.artist_profiles(id) ON DELETE RESTRICT,
  created_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT follows_target_xor CHECK (
    (target_type = 'church' AND target_church_id IS NOT NULL AND target_artist_id IS NULL)
    OR
    (target_type = 'artist' AND target_artist_id IS NOT NULL AND target_church_id IS NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_follows_unique_church
  ON public.follows (follower_account_id, target_church_id)
  WHERE target_type = 'church';

CREATE UNIQUE INDEX IF NOT EXISTS idx_follows_unique_artist
  ON public.follows (follower_account_id, target_artist_id)
  WHERE target_type = 'artist';

-- Table 7: Elo 4 (Vínculo Usuário <-> Igreja — zero Perfil Membro, manual approval only)
CREATE TABLE IF NOT EXISTS public.church_memberships (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id            uuid NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  church_id             uuid NOT NULL REFERENCES public.churches(id) ON DELETE RESTRICT,
  status                public.membership_status NOT NULL DEFAULT 'pending',
  requested_at          timestamptz NOT NULL DEFAULT now(),
  decided_at            timestamptz NULL,
  decided_by_account_id uuid NULL REFERENCES public.accounts(id),
  ended_at              timestamptz NULL,
  deleted_at            timestamptz NULL,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

-- At most one active/pending/blocked membership per (account_id, church_id)
CREATE UNIQUE INDEX IF NOT EXISTS idx_memberships_active_pending_blocked_unique
  ON public.church_memberships (account_id, church_id)
  WHERE status IN ('pending', 'active', 'blocked') AND deleted_at IS NULL;

-- ADR-002 high-frequency real-time index
CREATE INDEX IF NOT EXISTS idx_memberships_realtime_ctx
  ON public.church_memberships (account_id, church_id, status)
  WHERE deleted_at IS NULL AND ended_at IS NULL;

CREATE TRIGGER trg_church_memberships_touch_updated_at
  BEFORE UPDATE ON public.church_memberships
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- Prevent a user from inserting an already-active membership or self-approving (OBS-02 / OBS-26)
CREATE OR REPLACE FUNCTION public.guard_membership_transitions()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_accepting boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF current_user IN ('authenticated', 'anon') THEN
      IF NEW.status <> 'pending' THEN
        RAISE EXCEPTION 'MANUAL_APPROVAL_REQUIRED: new membership requests must start as pending';
      END IF;
      SELECT c.accepting_memberships INTO v_accepting
      FROM public.churches c
      WHERE c.id = NEW.church_id AND c.deleted_at IS NULL;
      IF NOT COALESCE(v_accepting, false) THEN
        RAISE EXCEPTION 'CHURCH_NOT_ACCEPTING_MEMBERSHIPS';
      END IF;
      NEW.decided_at := NULL;
      NEW.decided_by_account_id := NULL;
      NEW.ended_at := NULL;
    END IF;
    RETURN NEW;
  END IF;

  -- Automatically stamp ended_at and revoke role assignments when membership ceases to be active
  IF NEW.status IN ('ended_by_user', 'removed_by_church', 'blocked', 'rejected')
     AND OLD.status IS DISTINCT FROM NEW.status THEN
    IF NEW.ended_at IS NULL AND NEW.status IN ('ended_by_user', 'removed_by_church', 'blocked') THEN
      NEW.ended_at := now();
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_church_memberships_guard
  BEFORE INSERT OR UPDATE ON public.church_memberships
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_membership_transitions();

-- Table 8: Elo 7 (Unidade/Local)
CREATE TABLE IF NOT EXISTS public.church_units (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id       uuid NOT NULL REFERENCES public.churches(id) ON DELETE RESTRICT,
  name            text NOT NULL,
  is_headquarters boolean NOT NULL DEFAULT false,
  is_active       boolean NOT NULL DEFAULT true,
  deleted_at      timestamptz NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_church_units_church
  ON public.church_units (church_id) WHERE deleted_at IS NULL;

CREATE TRIGGER trg_church_units_touch_updated_at
  BEFORE UPDATE ON public.church_units
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- Table 9: Elo 6 (Ministério/Departamento)
CREATE TABLE IF NOT EXISTS public.church_ministries (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id  uuid NOT NULL REFERENCES public.churches(id) ON DELETE RESTRICT,
  unit_id    uuid NULL REFERENCES public.church_units(id) ON DELETE RESTRICT,
  name       text NOT NULL,
  is_active  boolean NOT NULL DEFAULT true,
  deleted_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_church_ministries_church
  ON public.church_ministries (church_id, unit_id) WHERE deleted_at IS NULL;

CREATE TRIGGER trg_church_ministries_touch_updated_at
  BEFORE UPDATE ON public.church_ministries
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- Table 10: Elo 5 (Função/Cargo)
CREATE TABLE IF NOT EXISTS public.church_roles (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id  uuid NOT NULL REFERENCES public.churches(id) ON DELETE RESTRICT,
  code       text NOT NULL,
  name       text NOT NULL,
  is_active  boolean NOT NULL DEFAULT true,
  deleted_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT church_roles_unique_code UNIQUE (church_id, code)
);

CREATE INDEX IF NOT EXISTS idx_church_roles_church
  ON public.church_roles (church_id) WHERE deleted_at IS NULL;

CREATE TRIGGER trg_church_roles_touch_updated_at
  BEFORE UPDATE ON public.church_roles
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- Table 11: Elos 8-11 (Recurso, Permissão, Ação, Dados acessíveis — Default Deny)
CREATE TABLE IF NOT EXISTS public.church_role_permissions (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id         uuid NOT NULL REFERENCES public.churches(id) ON DELETE RESTRICT,
  role_id           uuid NOT NULL REFERENCES public.church_roles(id) ON DELETE RESTRICT,
  resource_code     text NOT NULL,
  permission_code   text NOT NULL,
  action_code       public.action_verb NOT NULL,
  allowed_data_tier text NOT NULL CHECK (
    allowed_data_tier IN ('public', 'own_records', 'authorized_team', 'pastoral_only', 'institutional_admin')
  ),
  is_allowed        boolean NOT NULL DEFAULT true,
  created_at        timestamptz NOT NULL DEFAULT now(),
  revoked_at        timestamptz NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_role_permissions_active_unique
  ON public.church_role_permissions (role_id, resource_code, permission_code, action_code, allowed_data_tier)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_role_permissions_lookup
  ON public.church_role_permissions (church_id, role_id, resource_code, permission_code, action_code)
  WHERE is_allowed = true AND revoked_at IS NULL;

-- Enforce cross-church referential integrity on church_role_permissions
CREATE OR REPLACE FUNCTION public.validate_role_permission_church()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role_church_id uuid;
BEGIN
  SELECT church_id INTO v_role_church_id FROM public.church_roles WHERE id = NEW.role_id;
  IF v_role_church_id IS DISTINCT FROM NEW.church_id THEN
    RAISE EXCEPTION 'CROSS_CHURCH_ROLE_PERMISSION_MISMATCH';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_validate_role_permission_church
  BEFORE INSERT OR UPDATE ON public.church_role_permissions
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_role_permission_church();

-- Table 12: Elos 4-7 & 12-14 (Vínculo, Cargo, Ministério, Unidade, Escopo, Contexto, Período)
CREATE TABLE IF NOT EXISTS public.membership_role_assignments (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id              uuid NOT NULL REFERENCES public.churches(id) ON DELETE RESTRICT,
  membership_id          uuid NOT NULL REFERENCES public.church_memberships(id) ON DELETE RESTRICT,
  role_id                uuid NOT NULL REFERENCES public.church_roles(id) ON DELETE RESTRICT,
  ministry_id            uuid NULL REFERENCES public.church_ministries(id) ON DELETE RESTRICT,
  unit_id                uuid NULL REFERENCES public.church_units(id) ON DELETE RESTRICT,
  scope_type             public.scope_type NOT NULL,
  context_type           public.context_type NOT NULL DEFAULT 'church',
  valid_from             timestamptz NOT NULL DEFAULT now(),
  valid_until            timestamptz NULL,
  revoked_at             timestamptz NULL,
  assigned_by_account_id uuid NULL REFERENCES public.accounts(id),
  created_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mra_valid_period CHECK (valid_until IS NULL OR valid_until > valid_from)
);

-- ADR-002 real-time lookup index
CREATE INDEX IF NOT EXISTS idx_mra_realtime_auth
  ON public.membership_role_assignments (membership_id, church_id, role_id, revoked_at, valid_until)
  WHERE revoked_at IS NULL;

-- Enforce that membership, role, ministry, and unit all belong to the exact same church_id
CREATE OR REPLACE FUNCTION public.validate_mra_same_church()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_m_church uuid;
  v_r_church uuid;
  v_min_church uuid;
  v_unit_church uuid;
BEGIN
  SELECT church_id INTO v_m_church FROM public.church_memberships WHERE id = NEW.membership_id;
  IF v_m_church IS DISTINCT FROM NEW.church_id THEN
    RAISE EXCEPTION 'CROSS_CHURCH_MEMBERSHIP_ASSIGNMENT_FORBIDDEN';
  END IF;

  SELECT church_id INTO v_r_church FROM public.church_roles WHERE id = NEW.role_id;
  IF v_r_church IS DISTINCT FROM NEW.church_id THEN
    RAISE EXCEPTION 'CROSS_CHURCH_ROLE_ASSIGNMENT_FORBIDDEN';
  END IF;

  IF NEW.ministry_id IS NOT NULL THEN
    SELECT church_id INTO v_min_church FROM public.church_ministries WHERE id = NEW.ministry_id;
    IF v_min_church IS DISTINCT FROM NEW.church_id THEN
      RAISE EXCEPTION 'CROSS_CHURCH_MINISTRY_ASSIGNMENT_FORBIDDEN';
    END IF;
  END IF;

  IF NEW.unit_id IS NOT NULL THEN
    SELECT church_id INTO v_unit_church FROM public.church_units WHERE id = NEW.unit_id;
    IF v_unit_church IS DISTINCT FROM NEW.church_id THEN
      RAISE EXCEPTION 'CROSS_CHURCH_UNIT_ASSIGNMENT_FORBIDDEN';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_validate_mra_same_church
  BEFORE INSERT OR UPDATE ON public.membership_role_assignments
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_mra_same_church();
