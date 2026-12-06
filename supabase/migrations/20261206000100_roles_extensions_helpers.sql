-- ============================================================================
-- ARKA EX — Migration 000100: Extensions, Core Enums, and Base Triggers
-- Scope: Stage 1 Foundation Only (Zero video/Bunny/Analytics/AI/B/C/E types)
-- ============================================================================

DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pgcrypto;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'account_status') THEN
    CREATE TYPE public.account_status AS ENUM (
      'pending_verification',
      'active',
      'suspended_temp',
      'suspended_permanent',
      'closed'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'membership_status') THEN
    CREATE TYPE public.membership_status AS ENUM (
      'pending',
      'active',
      'rejected',
      'ended_by_user',
      'removed_by_church',
      'blocked'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'artist_operational_tier') THEN
    CREATE TYPE public.artist_operational_tier AS ENUM (
      'independent_basic',
      'professional_qualified',
      'consolidated'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'verification_status') THEN
    CREATE TYPE public.verification_status AS ENUM (
      'pending',
      'verified',
      'rejected'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'prayer_visibility_level') THEN
    CREATE TYPE public.prayer_visibility_level AS ENUM (
      'authorized_team',
      'pastoral_only',
      'church_shared'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'prayer_status') THEN
    CREATE TYPE public.prayer_status AS ENUM (
      'open',
      'in_prayer',
      'answered',
      'archived'
    );
  END IF;

  -- Strictly non-video in Stage 1 (no 'video' type before Portão Pré-Mídia D-05 + PF-01)
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'church_content_type') THEN
    CREATE TYPE public.church_content_type AS ENUM (
      'text',
      'notice',
      'photo',
      'gallery'
    );
  END IF;

  -- Strictly non-video in Stage 1 (no Bunny video type before Portão Pré-Mídia D-05 + PF-01)
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'artist_portfolio_type') THEN
    CREATE TYPE public.artist_portfolio_type AS ENUM (
      'photo',
      'release',
      'declarative_discography',
      'external_link'
    );
  END IF;

  -- Stage 1 non-video moderation targets (video/comment deferred to Stage 4 post-D-05)
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'moderation_target_type') THEN
    CREATE TYPE public.moderation_target_type AS ENUM (
      'account',
      'public_profile',
      'church',
      'artist_profile',
      'church_content',
      'artist_portfolio_item'
    );
  END IF;

  -- ADR-003: 5 canonical report states
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'moderation_report_status') THEN
    CREATE TYPE public.moderation_report_status AS ENUM (
      'received',
      'in_review',
      'awaiting_clarification',
      'decision_made',
      'closed'
    );
  END IF;

  -- ADR-003: 4 canonical priorities
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'moderation_priority') THEN
    CREATE TYPE public.moderation_priority AS ENUM (
      'critical',
      'high',
      'normal',
      'low'
    );
  END IF;

  -- ADR-003: 6 proportional sanctions + preventative + audit transitions (NO invented contestation/duration rules)
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'moderation_action_type') THEN
    CREATE TYPE public.moderation_action_type AS ENUM (
      'triage_opened',
      'clarification_requested',
      'author_clarification_submitted',
      'preventive_measure',
      'sanction_guidance_warning',
      'sanction_correction_requested',
      'sanction_content_removed_or_hidden',
      'sanction_temp_posting_restriction',
      'sanction_temp_account_suspension',
      'sanction_permanent_suspension',
      'closed_no_violation',
      'closed_resolved'
    );
  END IF;

  -- Stage 1 essential notification events only (video events deferred to Stage 4 post-D-05)
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'notification_event_type') THEN
    CREATE TYPE public.notification_event_type AS ENUM (
      'membership_decided',
      'prayer_response_received'
    );
  END IF;

  -- Canonical 14-link Elo 12 (Escopo)
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'scope_type') THEN
    CREATE TYPE public.scope_type AS ENUM (
      'church',
      'unit',
      'ministry',
      'team',
      'own_records'
    );
  END IF;

  -- Canonical 14-link Elo 13 (Contexto)
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'context_type') THEN
    CREATE TYPE public.context_type AS ENUM (
      'global',
      'church',
      'group',
      'content',
      'relationship'
    );
  END IF;

  -- Canonical 14-link Elo 10 (Ação)
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'action_verb') THEN
    CREATE TYPE public.action_verb AS ENUM (
      'read',
      'create',
      'publish',
      'edit',
      'remove',
      'respond',
      'approve',
      'administer',
      'execute'
    );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_append_only_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'APPEND_ONLY_TABLE: updates and deletes are forbidden on %', TG_TABLE_NAME;
END;
$$;
