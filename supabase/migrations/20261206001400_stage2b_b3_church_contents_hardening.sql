-- ============================================================================
-- ARKA EX — Migration 001400 (Stage 2B — Bloco B3 Church Contents Hardening):
--   1. Garante public.is_church_publicly_visible(uuid) restrita a 'verified' e
--      deleted_at IS NULL (D2B-02).
--   2. Revoga SELECT irrestrito de PUBLIC/anon em public.church_contents e
--      concede SELECT apenas nas 8 colunas públicas mínimas (Elo 11),
--      preservando integralmente os privilégios de ROLE authenticated.
--   3. Consolida church_contents_select_public_anon (apenas 'verified',
--      is_published = true e deleted_at IS NULL) e
--      church_contents_select_authenticated (preservando acesso institucional
--      via authorize_14_links inclusive para igrejas 'pending').
-- Strictly additive over 000100..001300.
-- ============================================================================

-- 1. Garantir que is_church_publicly_visible(uuid) aceite EXCLUSIVAMENTE 'verified' e não deletada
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

-- 2. Revogar SELECT irrestrito de PUBLIC/anon e conceder SELECT apenas nas 8 colunas públicas mínimas
--    (Preserva integralmente GRANT SELECT, INSERT, UPDATE de ROLE authenticated da 000800)
REVOKE SELECT ON public.church_contents FROM PUBLIC, anon;
GRANT SELECT (
  id,
  church_id,
  content_type,
  title,
  body,
  media_urls,
  published_at,
  updated_at
) ON public.church_contents TO anon;

-- 3. Política anônima estritamente para conteúdos publicados e não deletados de igrejas 'verified'
DROP POLICY IF EXISTS church_contents_select_public_anon ON public.church_contents;
CREATE POLICY church_contents_select_public_anon ON public.church_contents
  FOR SELECT TO anon
  USING (
    deleted_at IS NULL
    AND is_published = true
    AND public.is_church_publicly_visible(church_id)
  );

-- 4. Política autenticada preservando acesso institucional (14 Elos) inclusive para igrejas 'pending'
DROP POLICY IF EXISTS church_contents_select_authenticated ON public.church_contents;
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
