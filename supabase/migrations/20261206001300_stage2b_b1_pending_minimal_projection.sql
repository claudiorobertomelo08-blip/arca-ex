-- ============================================================================
-- ARKA EX — Migration 001300 (Stage 2B — Bloco B1 Final Security Hardening):
--   D2B-02 Minimal Projection for 'pending' churches in resolve_public_church_by_slug(text):
--     - 'pending' churches resolve ONLY by exact slug and return ONLY the minimal
--       identification fields ({ slug, name, verificationStatus: 'pending' }) plus the
--       institutional verification notice, 'noindex, nofollow', outside sitemap/directory,
--       ZERO church_contents (published or unpublished), and ZERO institutional profile data.
--     - 'verified' churches preserve the full safe public projection & published contents.
--     - 'rejected', deleted, malformed, or nonexistent slugs return found = false.
-- Strictly additive over 000100..001200.
-- ============================================================================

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
        'verificationNotice', false,
        'verificationNoticeMessage', NULL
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
        'verificationNotice', false,
        'verificationNoticeMessage', NULL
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
        'verificationNotice', false,
        'verificationNoticeMessage', NULL
      )
    );
  END IF;

  -- D2B-02 strict rule for 'pending' churches:
  -- Return ONLY minimal identification + institutional verification notice + noindex, nofollow.
  -- NEVER query or return church_contents or full institutional public profile fields.
  IF v_church.verification_status = 'pending' THEN
    RETURN jsonb_build_object(
      'found', true,
      'church', jsonb_build_object(
        'slug', v_church.slug,
        'name', v_church.name,
        'verificationStatus', v_church.verification_status::text
      ),
      'contents', '[]'::jsonb,
      'seo', jsonb_build_object(
        'indexable', false,
        'robots', 'noindex, nofollow',
        'inSitemap', false,
        'inDirectory', false,
        'verificationNotice', true,
        'verificationNoticeMessage', 'Cadastro em verificação institucional. Os conteúdos públicos e o ingresso por QR Code permanecem indisponíveis até a conclusão da verificação.'
      )
    );
  END IF;

  -- Verified church: return safe public projection + published non-deleted contents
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
      'indexable', true,
      'robots', 'index, follow',
      'inSitemap', true,
      'inDirectory', true,
      'verificationNotice', false,
      'verificationNoticeMessage', NULL
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_public_church_by_slug(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_public_church_by_slug(text) TO anon, authenticated, service_role;
