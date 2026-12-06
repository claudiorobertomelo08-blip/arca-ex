-- ============================================================================
-- ARKA EX — Migration 000600: Block 5 — Moderation, Security Audit & Notifications
-- Tables (17-20): moderation_reports, moderation_actions_audit,
--                 security_audit_logs, essential_notifications
-- Covers: ADR-003 (central control, reporter anonymity, zero auto-removal,
--         author cannot decide/delete/close, no invented durations/appeals),
--         clean security_audit_logs (no secrets/tokens/excess PII),
--         idempotent essential_notifications (membership_decided, prayer_response_received)
-- ============================================================================

-- Table 17: Moderation Reports (ADR-003)
CREATE TABLE IF NOT EXISTS public.moderation_reports (
  id                         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_account_id        uuid NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  target_type                public.moderation_target_type NOT NULL,
  target_id                  uuid NOT NULL,
  reported_author_account_id uuid NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  reason_code                text NOT NULL,
  description                text NULL,
  priority                   public.moderation_priority NOT NULL DEFAULT 'normal',
  status                     public.moderation_report_status NOT NULL DEFAULT 'received',
  author_clarification_note  text NULL,
  author_clarified_at        timestamptz NULL,
  auto_removed               boolean NOT NULL DEFAULT false,
  created_at                 timestamptz NOT NULL DEFAULT now(),
  updated_at                 timestamptz NOT NULL DEFAULT now(),
  closed_at                  timestamptz NULL,
  -- Hard invariant: a single/isolated report NEVER removes content automatically
  CONSTRAINT moderation_no_auto_removal CHECK (auto_removed = false),
  CONSTRAINT moderation_reason_not_blank CHECK (length(btrim(reason_code)) >= 2)
);

CREATE INDEX IF NOT EXISTS idx_moderation_reports_queue
  ON public.moderation_reports (status, priority, created_at);

CREATE INDEX IF NOT EXISTS idx_moderation_reports_author
  ON public.moderation_reports (reported_author_account_id)
  WHERE reported_author_account_id IS NOT NULL;

CREATE TRIGGER trg_moderation_reports_touch_updated_at
  BEFORE UPDATE ON public.moderation_reports
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

CREATE OR REPLACE FUNCTION public.guard_moderation_reports_integrity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_is_sovereign boolean := false;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'ADR003_DELETE_REPORT_FORBIDDEN: moderation reports cannot be deleted';
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.auto_removed := false;
    IF current_user IN ('authenticated', 'anon') THEN
      IF auth.uid() IS NULL OR NEW.reporter_account_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION 'ADR003_INVALID_REPORTER_IDENTITY';
      END IF;
      IF NEW.reported_author_account_id IS NOT NULL AND NEW.reported_author_account_id = auth.uid() THEN
        RAISE EXCEPTION 'ADR003_CANNOT_SELF_REPORT';
      END IF;
      -- New client reports always start cleanly in 'received' state
      NEW.status := 'received';
      NEW.author_clarification_note := NULL;
      NEW.author_clarified_at := NULL;
      NEW.closed_at := NULL;
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE: Check whether caller is sovereign admin or privileged role
  IF current_user IN ('authenticated', 'anon') THEN
    v_is_sovereign := public.is_sovereign_admin();

    IF NOT v_is_sovereign THEN
      RAISE EXCEPTION 'ADR003_AUTHOR_OR_USER_CANNOT_DECIDE_OR_MODIFY_REPORT';
    END IF;

    -- Even sovereign admin cannot alter immutable reporter identity or set auto_removed=true
    IF NEW.reporter_account_id IS DISTINCT FROM OLD.reporter_account_id
       OR NEW.auto_removed IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'ADR003_IMMUTABLE_REPORT_METADATA';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_moderation_reports_integrity
  BEFORE INSERT OR UPDATE OR DELETE ON public.moderation_reports
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_moderation_reports_integrity();

-- Table 18: Append-only Moderation Actions Audit (ADR-003)
CREATE TABLE IF NOT EXISTS public.moderation_actions_audit (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id        uuid NOT NULL REFERENCES public.moderation_reports(id) ON DELETE RESTRICT,
  actor_account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  action_type      public.moderation_action_type NOT NULL,
  from_status      public.moderation_report_status NULL,
  to_status        public.moderation_report_status NOT NULL,
  notes            text NULL,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_moderation_audit_report
  ON public.moderation_actions_audit (report_id, created_at);

CREATE TRIGGER trg_moderation_audit_append_only
  BEFORE UPDATE OR DELETE ON public.moderation_actions_audit
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_append_only_mutation();

-- Table 19: Append-only Security Audit Logs (NO secrets, tokens, passwords, or hashes)
CREATE TABLE IF NOT EXISTS public.security_audit_logs (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_account_id uuid NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  person_ref       uuid NULL,
  event_type       text NOT NULL,
  resource_type    text NULL,
  resource_id      uuid NULL,
  church_id        uuid NULL,
  outcome          text NOT NULL CHECK (outcome IN ('allowed', 'denied', 'error')),
  safe_metadata    jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_security_audit_created
  ON public.security_audit_logs (created_at DESC, event_type);

CREATE TRIGGER trg_security_audit_append_only
  BEFORE UPDATE OR DELETE ON public.security_audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_append_only_mutation();

-- Hard DB guard preventing tokens, passwords, secrets, or sensitive hashes in audit metadata
CREATE OR REPLACE FUNCTION public.guard_security_audit_no_secrets()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_text text := lower(COALESCE(NEW.safe_metadata::text, ''));
BEGIN
  IF v_text ~ '"(password|passwd|secret|token|access_token|refresh_token|jwt|authorization|cookie|private_key|api_key|service_role_key|password_hash|otp_code|recovery_token|bearer)"\s*:' THEN
    RAISE EXCEPTION 'SECURITY_AUDIT_SECRET_LEAK_BLOCKED: forbidden secret key in safe_metadata';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_security_audit_no_secrets
  BEFORE INSERT ON public.security_audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_security_audit_no_secrets();

-- Table 20: Essential Notifications (Idempotent queue for Stage 1 membership/prayer events ONLY)
CREATE TABLE IF NOT EXISTS public.essential_notifications (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  event_key            text NOT NULL UNIQUE,
  event_type           public.notification_event_type NOT NULL,
  church_id            uuid NULL REFERENCES public.churches(id) ON DELETE RESTRICT,
  reference_id         uuid NULL,
  payload              jsonb NOT NULL DEFAULT '{}'::jsonb,
  opted_out            boolean NOT NULL DEFAULT false,
  read_at              timestamptz NULL,
  created_at           timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_essential_notifications_recipient
  ON public.essential_notifications (recipient_account_id, read_at, created_at DESC);
