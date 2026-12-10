import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  InviteStateNonceStore,
  SlidingWindowRateLimiter,
  signHs256Jwt,
} from '../../supabase/functions/_shared/security.ts';
import { getStage2RuntimeConfig, type Stage2RuntimeConfig } from '../../src/server/stage2/crypto.ts';
import {
  createIsolatedStage2Db,
  STAGE2_SEED_IDS,
  type Stage2Db,
} from '../../src/server/stage2/db.ts';
import { handleStage3MobileRequest } from '../../src/server/stage3/router.ts';
import expoAppConfig, {
  EXPO_CANONICAL_PUBLIC_HOST,
  EXPO_CANONICAL_PUBLIC_ORIGIN,
  EXPO_CUSTOM_SCHEME,
} from '../../apps/mobile/app.config.ts';
import { parseExpoDeepLink } from '../../apps/mobile/src/core/deepLinkParser.ts';
import { EphemeralMobileCache } from '../../apps/mobile/src/core/ephemeralCache.ts';
import { ArkaMobileClient } from '../../apps/mobile/src/core/mobileClient.ts';
import { EXPO_STAGE3_SCREENS } from '../../apps/mobile/src/screens/blueprint.ts';

const TEST_STAGE3_INVITE_SECRETS = {
  inviteHmacPepper: 'stage3_sandbox_hmac_pepper_secret_00112233445566',
  authStateSecret: 'stage3_sandbox_auth_state_secret_fedcba9876543210',
};

describe('Etapa 3 — Aplicativo Expo (Planejamento Executado em Isolamento: Contratos, RLS Real, 14 Elos, OBS-03/10/20 & ADR-001/002/003/004)', () => {
  let db: Stage2Db;
  let rateLimiter: SlidingWindowRateLimiter;
  let nonceStore: InviteStateNonceStore;
  let config: Stage2RuntimeConfig;

  const visitorMobileAccountId = 'e3000000-0000-4000-8000-000000000001';
  const artistAccountId = 'e3000000-0000-4000-8000-000000000002';
  const reportedAuthorAccountId = 'e3000000-0000-4000-8000-000000000003';
  const manualRequesterAccountId = 'e3000000-0000-4000-8000-000000000004';
  const churchBFounderId = 'e3000000-0000-4000-8000-000000000005';
  const churchBId = 'e3111111-1111-4111-8111-111111111101';

  let activeQrCodeEsperanca = '';
  let createdArtistProfileId = '';
  let seededChurchContentId = '';

  async function mintToken(
    sub: string,
    capability: 'mobile' | 'web_consumer' | 'web_admin',
    aal: 'aal1' | 'aal2' = 'aal1',
  ): Promise<string> {
    const aud =
      capability === 'mobile'
        ? config.jwtConfig.mobileAudience
        : capability === 'web_consumer'
          ? config.jwtConfig.webConsumerAudience!
          : config.jwtConfig.adminAudience;
    return signHs256Jwt(
      {
        sub,
        iss: config.jwtConfig.issuer,
        aud,
        exp: Math.floor(Date.now() / 1000) + 3600,
        capability,
        aal,
        email_verified: true,
      },
      config.jwtSecret,
    );
  }

  function createMobileClient(
    opts: { rl?: SlidingWindowRateLimiter; nowMs?: number } = {},
  ): ArkaMobileClient {
    return new ArkaMobileClient({
      baseOrigin: 'https://arkaex.com.br',
      fetchImpl: (req) =>
        handleStage3MobileRequest(req, {
          db,
          rateLimiter: opts.rl ?? rateLimiter,
          nonceStore,
          config,
          nowMs: opts.nowMs,
          inviteSecretsOverride: TEST_STAGE3_INVITE_SECRETS,
        }),
    });
  }

  beforeAll(async () => {
    db = await createIsolatedStage2Db();
    rateLimiter = new SlidingWindowRateLimiter();
    nonceStore = new InviteStateNonceStore();
    config = getStage2RuntimeConfig();

    await db.asService(async (q) => {
      for (const [id, email, displayName] of [
        [visitorMobileAccountId, 'fiel.e3.visitor@arka.test', 'Fiel Expo Visitante'],
        [artistAccountId, 'artista.e3@arka.test', 'Artista Etapa 3'],
        [reportedAuthorAccountId, 'autor.e3@arka.test', 'Autor Conteudo E3'],
        [manualRequesterAccountId, 'manual.e3@arka.test', 'Fiel Manual E3'],
        [churchBFounderId, 'fundador.b.e3@arka.test', 'Fundador Igreja B E3'],
      ]) {
        await q(
          `INSERT INTO auth.users (id, email, email_confirmed_at, raw_app_meta_data)
           VALUES ($1, $2, now(), '{"provider":"email","providers":["email"]}'::jsonb)
           ON CONFLICT (id) DO NOTHING`,
          [id, email],
        );
        await q(
          `INSERT INTO auth.identities (user_id, provider, provider_id, identity_data)
           VALUES ($1, 'email', $2, $3::jsonb)
           ON CONFLICT (user_id, provider) DO NOTHING`,
          [id, `email:${id}`, JSON.stringify({ email, email_verified: true })],
        );
        await q(
          `INSERT INTO public.public_profiles (account_id, display_name)
           VALUES ($1, $2)
           ON CONFLICT (account_id) DO NOTHING`,
          [id, displayName],
        );
      }

      // Create second verified church for cross-church isolation & ADR-002 context switch
      await q(
        `INSERT INTO public.churches (
           id, founder_account_id, name, slug, denomination, city, state_uf,
           accepting_memberships, verification_status, verified_by_account_id, verified_at
         ) VALUES (
           $1, $2, 'Comunidade E3 Aliança', 'comunidade-e3-alianca', 'Batista', 'Campinas', 'SP',
           true, 'verified', $3, now()
         ) ON CONFLICT (id) DO NOTHING`,
        [churchBId, churchBFounderId, STAGE2_SEED_IDS.sovereignId],
      );

      // Seed a published non-video church content item for ADR-003 non-video reporting test
      const contentRows = await q<{ id: string }>(
        `INSERT INTO public.church_contents (
           church_id, author_account_id, content_type, title, body, is_published, published_at
         ) VALUES (
           $1, $2, 'notice', 'Aviso Público E3', 'Culto especial de oração nesta sexta.', true, now()
         ) RETURNING id::text`,
        [STAGE2_SEED_IDS.churchEsperancaId, reportedAuthorAccountId],
      );
      seededChurchContentId = contentRows[0].id;
    });

    // Activate QR invite on Igreja Esperança using Stage 2B manager contract via mobile router
    const pastorMobileToken = await mintToken(STAGE2_SEED_IDS.pastorId, 'mobile');
    const actRes = await handleStage3MobileRequest(
      new Request(
        `https://arkaex.com.br/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/activate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${pastorMobileToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ confirmManager: true }),
        },
      ),
      {
        db,
        rateLimiter,
        nonceStore,
        config,
        inviteSecretsOverride: TEST_STAGE3_INVITE_SECRETS,
      },
    );
    expect(actRes.status).toBe(201);
    const actJson = (await actRes.json()) as { joinPath: string };
    const hashIdx = actJson.joinPath.indexOf('#c=');
    expect(hashIdx).toBeGreaterThan(-1);
    activeQrCodeEsperanca = actJson.joinPath.slice(hashIdx + 3);
  });

  afterAll(async () => {
    await db.close();
  });

  it('1. validates Expo app.config.ts, screen blueprint, and strict Universal/App Links & QR parser preserving https://arkaex.com.br', () => {
    expect(EXPO_CANONICAL_PUBLIC_HOST).toBe('arkaex.com.br');
    expect(EXPO_CANONICAL_PUBLIC_ORIGIN).toBe('https://arkaex.com.br');
    expect(EXPO_CUSTOM_SCHEME).toBe('arkaex');
    expect(expoAppConfig.scheme).toBe('arkaex');
    expect(expoAppConfig.ios.associatedDomains).toEqual(['applinks:arkaex.com.br']);
    expect(expoAppConfig.android.intentFilters[0]?.data.map((d) => d.pathPrefix)).toEqual([
      '/igrejas/',
      '/i/',
      '/convite/',
    ]);
    expect(expoAppConfig.extra).toMatchObject({
      canonicalPublicOrigin: 'https://arkaex.com.br',
      videoModulesEnabled: false,
      financialModulesEnabled: false,
      adSdkEnabled: false,
    });
    expect(EXPO_STAGE3_SCREENS.every((s) => s.allowsVideoOrMetrics === false)).toBe(true);

    // Valid QR / Universal Links / Custom Scheme
    const qrParsed = parseExpoDeepLink(
      `https://arkaex.com.br/i/${STAGE2_SEED_IDS.churchEsperancaId}#c=${activeQrCodeEsperanca}`,
    );
    expect(qrParsed).toEqual({
      valid: true,
      routeKind: 'church_invite_qr',
      churchId: STAGE2_SEED_IDS.churchEsperancaId,
      rawInviteCode: activeQrCodeEsperanca,
      canonicalOrigin: 'https://arkaex.com.br',
      requiresExpressConfirmation: true,
    });

    const slugParsed = parseExpoDeepLink('https://arkaex.com.br/igrejas/igreja-esperanca');
    expect(slugParsed).toEqual({
      valid: true,
      routeKind: 'church_public_slug',
      slug: 'igreja-esperanca',
      canonicalOrigin: 'https://arkaex.com.br',
    });

    const schemeQrParsed = parseExpoDeepLink(
      `arkaex://i/${STAGE2_SEED_IDS.churchEsperancaId}#c=${activeQrCodeEsperanca}`,
    );
    expect(schemeQrParsed.valid).toBe(true);

    const conviteParsed = parseExpoDeepLink(`https://arkaex.com.br/convite/${STAGE2_SEED_IDS.churchEsperancaId}`);
    expect(conviteParsed).toMatchObject({ valid: true, routeKind: 'invite_reference' });

    // Security rejections: HTTP downgrade, admin., external hosts, ports, userinfo, query smuggling, missing #c=
    expect(
      parseExpoDeepLink(`http://arkaex.com.br/i/${STAGE2_SEED_IDS.churchEsperancaId}#c=${activeQrCodeEsperanca}`),
    ).toEqual({ valid: false, reason: 'HTTP_DOWNGRADE_FORBIDDEN' });

    for (const badHostLink of [
      `https://admin.arkaex.com.br/i/${STAGE2_SEED_IDS.churchEsperancaId}#c=${activeQrCodeEsperanca}`,
      `https://evil.example.test/i/${STAGE2_SEED_IDS.churchEsperancaId}#c=${activeQrCodeEsperanca}`,
      `https://arkaex.com.br:8443/igrejas/igreja-esperanca`,
      `https://user@arkaex.com.br/igrejas/igreja-esperanca`,
      'https://arkaex.com.br/soberano/contadores',
      'https://arkaex.com.br/admin/igrejas',
      'https://arkaex.com.br/api/invites/resolve',
    ]) {
      expect(parseExpoDeepLink(badHostLink)).toEqual({
        valid: false,
        reason: 'UNAPPROVED_HOST_OR_ADMIN_SURFACE',
      });
    }

    for (const smuggledLink of [
      `https://arkaex.com.br/i/${STAGE2_SEED_IDS.churchEsperancaId}?c=${activeQrCodeEsperanca}`,
      `https://arkaex.com.br/i/${STAGE2_SEED_IDS.churchEsperancaId}?role=admin#c=${activeQrCodeEsperanca}`,
      `https://arkaex.com.br/i/${STAGE2_SEED_IDS.churchEsperancaId}?skipConfirm=1#c=${activeQrCodeEsperanca}`,
    ]) {
      expect(parseExpoDeepLink(smuggledLink)).toEqual({
        valid: false,
        reason: 'FORBIDDEN_QUERY_PARAM_SMUGGLING',
      });
    }

    expect(parseExpoDeepLink(`https://arkaex.com.br/i/${STAGE2_SEED_IDS.churchEsperancaId}`)).toEqual({
      valid: false,
      reason: 'INVALID_INVITE_FRAGMENT',
    });
  });

  it('2. enforces EphemeralMobileCache restrictions (no invite/auth/financial/pastoral_only persistence, TTL expiry, and logout wipe)', () => {
    const cache = new EphemeralMobileCache(30_000);

    // Safe non-sensitive projection caches normally & expires on TTL
    cache.set('search:recent_churches', [{ slug: 'igreja-esperanca', name: 'Igreja Esperança' }], 10_000);
    expect(cache.get('search:recent_churches', 15_000)).toHaveLength(1);
    expect(cache.get('search:recent_churches', 45_000)).toBeNull();

    // Forbidden sensitive keys
    for (const badKey of [
      'qr_inviteCode_cache',
      'user_accessToken',
      'church_financial_summary',
      'prayer_pastoral_only_items',
      'saved_password',
    ]) {
      expect(() => cache.set(badKey, { ok: true })).toThrow('FORBIDDEN_SENSITIVE_MOBILE_CACHE_KEY');
    }

    // Forbidden sensitive payload fields
    for (const badPayload of [
      { rawCode: 'secret-qr-code-123456' },
      { serverProof: 'abcdef' },
      { visibility: 'pastoral_only', body: 'Confidencial' },
      { auth_email: 'private@arka.test' },
    ]) {
      expect(() => cache.set('safe_ui_projection', badPayload)).toThrow(
        'FORBIDDEN_SENSITIVE_MOBILE_CACHE_PAYLOAD',
      );
    }

    // Logout synchronously wipes everything including client context
    const client = createMobileClient();
    client.setSession('tok-dummy', STAGE2_SEED_IDS.churchEsperancaId);
    client.getCache().set('hub:church_summary', { name: 'Igreja Evangélica Esperança' }, 1_000);
    expect(client.getCache().size()).toBe(1);

    client.logout();
    expect(client.getActiveChurchContext()).toBeNull();
    expect(client.getCache().size()).toBe(0);
  });

  it('3. handles Meu Espaço Artístico (OBS-10 anti self-promotion, zero video portfolio, follow without ADR-004 counts) & Visitor Search (OBS-20 zero Orações)', async () => {
    const artistToken = await mintToken(artistAccountId, 'mobile');
    const visitorClient = createMobileClient();
    const artistClient = createMobileClient();
    artistClient.setSession(artistToken);

    // Try self-promoting operationalTier -> 403 OBS10_SELF_PROMOTION_BLOCKED
    const selfPromoAttempt = await artistClient.upsertOwnArtistProfile({
      stageName: 'Cantor E3',
      operationalTier: 'consolidated',
    });
    expect(selfPromoAttempt.ok).toBe(false);
    expect(selfPromoAttempt.status).toBe(403);
    expect(selfPromoAttempt.error).toBe('OBS10_SELF_PROMOTION_BLOCKED');

    // Create legitimate artist showcase
    const savedArtist = await artistClient.upsertOwnArtistProfile({
      stageName: 'Banda Adoração E3',
      bio: 'Ministério musical independente pré-mídia.',
      genres: ['Louvor', 'Adoração'],
      socialLinks: [{ label: 'Site', url: 'https://banda-e3.example.test' }],
      publicProfessionalContacts: { bookingEmail: 'agenda@banda-e3.example.test' },
    });
    expect(savedArtist.ok).toBe(true);
    expect(savedArtist.status).toBe(200);
    expect(savedArtist.data?.artist.operationalTier).toBe('independent_basic');
    expect(savedArtist.data?.artist.verificationStatus).toBe('pending');
    expect(savedArtist.data?.artist.planTier).toBe('basico');
    createdArtistProfileId = savedArtist.data!.artist.id;

    // Video portfolio item -> 403 VIDEO_CONTENT_BLOCKED_BEFORE_STAGE_4
    const videoPortfolioAttempt = await artistClient.addArtistPortfolioItem({
      itemType: 'video',
      title: 'Clipe Proibido Antes da E4',
      externalUrl: 'https://video.example.test/clipe',
    });
    expect(videoPortfolioAttempt.status).toBe(403);
    expect(videoPortfolioAttempt.error).toBe('VIDEO_CONTENT_BLOCKED_BEFORE_STAGE_4');

    // Non-video release portfolio item -> 201
    const releasePortfolio = await artistClient.addArtistPortfolioItem({
      itemType: 'release',
      title: 'Álbum Esperança Viva',
      description: 'Lançamento declarativo sem vídeo ou analytics.',
      externalUrl: 'https://musica.example.test/esperanca-viva',
    });
    expect(releasePortfolio.status).toBe(201);
    expect(releasePortfolio.data?.item.itemType).toBe('release');

    // Qualification submission updates timestamp/notes without elevating tier (OBS-10)
    const qualRes = await artistClient.submitArtistQualification('Portfólio declarativo enviado para revisão.');
    expect(qualRes.status).toBe(200);
    expect(qualRes.data?.artist.operationalTier).toBe('independent_basic');
    expect(qualRes.data?.artist.verificationStatus).toBe('pending');
    expect(qualRes.data?.artist.qualificationSubmittedAt).toBeTruthy();

    // Visitor Search (OBS-20): 'Orações' strictly blocked with 403
    const prayerSearchRes = await visitorClient.search('paz', 'oracoes' as never);
    expect(prayerSearchRes.status).toBe(403);
    expect(prayerSearchRes.error).toBe('OBS20_PRAYER_SEARCH_FORBIDDEN');

    // Also verify variant with accent via raw router request
    const prayerSearchAccent = await handleStage3MobileRequest(
      new Request('https://arkaex.com.br/api/stage3/search?q=paz&filter=Ora%C3%A7%C3%B5es'),
      { db, rateLimiter, nonceStore, config },
    );
    expect(prayerSearchAccent.status).toBe(403);

    // Valid search returns ONLY verified churches + active artists/non-video portfolio, ZERO pending churches & ZERO ADR-004 counts
    const allSearch = await visitorClient.search('', 'all');
    expect(allSearch.status).toBe(200);
    const churchSlugs = allSearch.data!.churches.map((c) => c.slug);
    expect(churchSlugs).toContain('igreja-esperanca');
    expect(churchSlugs).toContain('comunidade-e3-alianca');
    expect(churchSlugs).not.toContain('igreja-vida-nova'); // pending must never appear

    expect(allSearch.data!.artists.some((a) => a.stageName === 'Banda Adoração E3')).toBe(true);
    expect(allSearch.data!.portfolioItems.some((p) => p.title === 'Álbum Esperança Viva')).toBe(true);

    const searchDump = JSON.stringify(allSearch.data);
    expect(searchDump).not.toContain('followers_count');
    expect(searchDump).not.toContain('member_count');
    expect(searchDump).not.toContain('auth_email');

    // Negative scope routes blocked cleanly with 404 before Stage 4
    for (const blockedPath of ['/api/videos/feed', '/api/bunny/token', '/api/analytics/artists', '/api/billing/checkout']) {
      const negRes = await handleStage3MobileRequest(new Request(`https://arkaex.com.br${blockedPath}`), {
        db,
        rateLimiter,
        nonceStore,
        config,
      });
      expect(negRes.status).toBe(404);
    }

    // Authenticated visitor follows/unfollows artist (ADR-004 boolean only)
    const visitorToken = await mintToken(visitorMobileAccountId, 'mobile');
    visitorClient.setSession(visitorToken);
    const followArtistRes = await visitorClient.followArtist(createdArtistProfileId);
    expect(followArtistRes.status).toBe(201);
    expect(followArtistRes.data?.following).toBe(true);

    const unfollowArtistRes = await visitorClient.unfollowArtist(createdArtistProfileId);
    expect(unfollowArtistRes.status).toBe(200);
    expect(unfollowArtistRes.data?.following).toBe(false);
  });

  it('4. executes QR Invite Express Confirmation, Manual Membership Request, Real-Time Context Switch/Revocation (ADR-002), Prayer OBS-03, and Sovereign 403 Isolation', async () => {
    const visitorToken = await mintToken(visitorMobileAccountId, 'mobile');
    const mobileClient = createMobileClient();
    mobileClient.setSession(visitorToken);

    // Before accepting QR invite: prayer request on Esperança MUST fail (OBS-03)
    const prayerBeforeJoin = await mobileClient.submitPrayerRequest(STAGE2_SEED_IDS.churchEsperancaId, {
      title: 'Sem vínculo ainda',
      body: 'Deve falhar por falta de vínculo ativo.',
      visibility_level: 'pastoral_only',
    });
    expect(prayerBeforeJoin.status).toBe(403);

    // Step 1: Parse QR link and resolve neutrally -> ZERO membership rows created!
    const parsedQr = parseExpoDeepLink(
      `https://arkaex.com.br/i/${STAGE2_SEED_IDS.churchEsperancaId}#c=${activeQrCodeEsperanca}`,
    );
    expect(parsedQr.valid && parsedQr.routeKind === 'church_invite_qr').toBe(true);
    if (!parsedQr.valid || parsedQr.routeKind !== 'church_invite_qr') return;

    const resolved = await mobileClient.resolveInvite(parsedQr.churchId, parsedQr.rawInviteCode);
    expect(resolved.status).toBe(200);
    expect(resolved.data?.state).toBe('ok_valid');

    const preConfirmMemberships = await db.asService((q) =>
      q(`SELECT id FROM public.church_memberships WHERE account_id = $1`, [visitorMobileAccountId]),
    );
    expect(preConfirmMemberships).toHaveLength(0);

    // Step 2: Try accepting without express confirmation -> 400 and still 0 rows
    const noExpressRes = await handleStage3MobileRequest(
      new Request('https://arkaex.com.br/api/invites/accept?role=admin&skipConfirm=1', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${visitorToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          churchId: parsedQr.churchId,
          inviteCode: parsedQr.rawInviteCode,
          expressConfirmed: false,
        }),
      }),
      {
        db,
        rateLimiter,
        nonceStore,
        config,
        inviteSecretsOverride: TEST_STAGE3_INVITE_SECRETS,
      },
    );
    expect(noExpressRes.status).toBe(400);

    // Step 3: Accept WITH Express Confirmation -> active basic membership, 0 roles
    const accepted = await mobileClient.acceptInviteExpress(
      parsedQr.churchId,
      parsedQr.rawInviteCode,
      true,
    );
    expect(accepted.status).toBe(200);

    const membershipAfterJoin = await db.asService((q) =>
      q<{ id: string; status: string }>(
        `SELECT id::text, status::text FROM public.church_memberships WHERE account_id = $1 AND church_id = $2`,
        [visitorMobileAccountId, STAGE2_SEED_IDS.churchEsperancaId],
      ),
    );
    expect(membershipAfterJoin).toHaveLength(1);
    expect(membershipAfterJoin[0].status).toBe('active');

    const rolesAfterJoin = await db.asService((q) =>
      q(
        `SELECT id FROM public.membership_role_assignments WHERE membership_id = $1`,
        [membershipAfterJoin[0].id],
      ),
    );
    expect(rolesAfterJoin).toHaveLength(0);

    // Step 4: Active member switches context to Esperança -> succeeds & can submit prayer (OBS-03)
    const hubRes = await mobileClient.getAccountHub(STAGE2_SEED_IDS.churchEsperancaId);
    expect(hubRes.status).toBe(200);
    expect(mobileClient.getActiveChurchContext()).toBe(STAGE2_SEED_IDS.churchEsperancaId);

    const prayerOk = await mobileClient.submitPrayerRequest(STAGE2_SEED_IDS.churchEsperancaId, {
      title: 'Pela família',
      body: 'Pedido pastoral confidencial via App Expo.',
      visibility_level: 'pastoral_only',
    });
    expect(prayerOk.status).toBe(201);

    // Switching context to Church B (no membership) -> 403 and client clears activeChurchContext automatically!
    const wrongContextRes = await mobileClient.getAccountHub(churchBId);
    expect(wrongContextRes.status).toBe(403);
    expect(mobileClient.getActiveChurchContext()).toBeNull();

    // Real-time revocation on Esperança -> next request immediately blocked (403)
    await db.asService((q) =>
      q(
        `UPDATE public.church_memberships SET status = 'removed_by_church', ended_at = now() WHERE id = $1`,
        [membershipAfterJoin[0].id],
      ),
    );
    const revokedHubRes = await mobileClient.getAccountHub(STAGE2_SEED_IDS.churchEsperancaId);
    expect(revokedHubRes.status).toBe(403);
    expect(mobileClient.getActiveChurchContext()).toBeNull();

    // Manual membership request (without QR) creates 'pending' membership
    const manualToken = await mintToken(manualRequesterAccountId, 'mobile');
    const manualClient = createMobileClient();
    manualClient.setSession(manualToken);
    const manualReqRes = await manualClient.requestManualMembership(churchBId);
    expect(manualReqRes.status).toBe(201);
    expect(manualReqRes.data).toMatchObject({
      ok: true,
      status: 'pending',
      membershipSource: 'manual_request',
    });

    // Sovereign/Admin/Financial endpoints remain 403 for ANY mobile token (even sovereign account using mobile capability!)
    const sovereignMobileAttemptToken = await mintToken(STAGE2_SEED_IDS.sovereignId, 'mobile', 'aal2');
    for (const blockedSovPath of [
      '/api/sovereign/counters',
      `/api/admin/churches/${STAGE2_SEED_IDS.churchEsperancaId}/overview`,
      '/api/financial/billing',
    ]) {
      const sovBlockedRes = await handleStage3MobileRequest(
        new Request(`https://arkaex.com.br${blockedSovPath}`, {
          headers: { Authorization: `Bearer ${sovereignMobileAttemptToken}` },
        }),
        { db, rateLimiter, nonceStore, config },
      );
      expect(sovBlockedRes.status).toBe(403);
    }

    // D2B-03 Parity: Pastor with 'mobile' token manages Esperança but gets 403 on Church B
    const pastorMobileToken = await mintToken(STAGE2_SEED_IDS.pastorId, 'mobile');
    const pastorClient = createMobileClient();
    pastorClient.setSession(pastorMobileToken, STAGE2_SEED_IDS.churchEsperancaId);
    const ownOverview = await pastorClient.getChurchManagementOverview(STAGE2_SEED_IDS.churchEsperancaId);
    expect(ownOverview.status).toBe(200);
    const foreignOverview = await pastorClient.getChurchManagementOverview(churchBId);
    expect(foreignOverview.status).toBe(403);
  });

  it('5. enforces User Blocks, Non-Video Moderation Reports (ADR-003), Essential Notifications opt-out, and Fase 2C Rate Limiting (429)', async () => {
    const reporterToken = await mintToken(manualRequesterAccountId, 'mobile');
    const authorToken = await mintToken(reportedAuthorAccountId, 'mobile');
    const reporterClient = createMobileClient();
    reporterClient.setSession(reporterToken);

    // 1. Personal User Blocks (cannot self-block; block + unblock works)
    const selfBlock = await reporterClient.blockUser(manualRequesterAccountId);
    expect(selfBlock.status).toBe(400);

    const blockOk = await reporterClient.blockUser(reportedAuthorAccountId);
    expect(blockOk.status).toBe(201);
    expect(blockOk.data?.block.blockedAccountId).toBe(reportedAuthorAccountId);

    // 2. Non-video Moderation Reports (ADR-003)
    for (const forbiddenTarget of ['video', 'comment']) {
      const videoReport = await reporterClient.submitModerationReport({
        targetType: forbiddenTarget,
        targetId: seededChurchContentId,
        reasonCode: 'abusive',
      });
      expect(videoReport.status).toBe(403);
      expect(videoReport.error).toBe('VIDEO_MODERATION_BLOCKED_BEFORE_STAGE_4');
    }

    const reportOk = await reporterClient.submitModerationReport({
      targetType: 'church_content',
      targetId: seededChurchContentId,
      reportedAuthorAccountId,
      reasonCode: 'misleading_notice',
      description: 'Solicitação de verificação institucional.',
    });
    expect(reportOk.status).toBe(201);
    expect(reportOk.data?.report.autoRemoved).toBe(false);
    expect(reportOk.data?.report.status).toBe('received');

    // Reporter anonymity under RLS: reported author NEVER sees reporter or general moderation_reports rows of someone else
    const authorReportsRes = await handleStage3MobileRequest(
      new Request('https://arkaex.com.br/api/stage3/reports', {
        headers: { Authorization: `Bearer ${authorToken}` },
      }),
      { db, rateLimiter, nonceStore, config },
    );
    expect(authorReportsRes.status).toBe(200);
    const authorReportsText = await authorReportsRes.text();
    expect(authorReportsText).not.toContain(manualRequesterAccountId);

    // Self-report blocked by DB trigger (ADR003_CANNOT_SELF_REPORT -> 403)
    const authorClient = createMobileClient();
    authorClient.setSession(authorToken);
    const selfReport = await authorClient.submitModerationReport({
      targetType: 'church_content',
      targetId: seededChurchContentId,
      reportedAuthorAccountId,
      reasonCode: 'test_self',
    });
    expect(selfReport.status).toBe(403);

    // 3. Essential Notifications Inbox & Opt-out
    const notifId = await db.asService(async (q) => {
      const r = await q<{ id: string }>(
        `SELECT public.enqueue_essential_notification(
           $1::uuid,
           'e3_test_notif_membership_01',
           'membership_decided',
           $2::uuid,
           $3::uuid,
           '{"decision":"active"}'::jsonb
         )::text AS id`,
        [manualRequesterAccountId, churchBId, manualRequesterAccountId],
      );
      return r[0].id;
    });

    const inbox = await reporterClient.listEssentialNotifications();
    expect(inbox.status).toBe(200);
    expect(inbox.data?.notifications.some((n) => n.id === notifId && n.optedOut === false)).toBe(true);

    // Different user cannot patch someone else's notification -> 404
    const foreignNotifPatch = await authorClient.updateNotificationPreference(notifId, { read: true });
    expect(foreignNotifPatch.status).toBe(404);

    // Recipient marks read & opts out cleanly
    const patchNotif = await reporterClient.updateNotificationPreference(notifId, {
      read: true,
      optedOut: true,
    });
    expect(patchNotif.status).toBe(200);
    expect(patchNotif.data?.notification.optedOut).toBe(true);
    expect(patchNotif.data?.notification.readAt).toBeTruthy();

    // 4. Rate Limiting Fase 2C (edge_app_mutations = 40 req/min -> 41st call returns 429 + Retry-After)
    const isolatedRl = new SlidingWindowRateLimiter();
    const rlClient = createMobileClient({ rl: isolatedRl, nowMs: 5_000_000 });
    rlClient.setSession(reporterToken);
    for (let i = 0; i < 40; i++) {
      const okFollow = await rlClient.followArtist(createdArtistProfileId);
      expect(okFollow.status).toBe(201);
    }
    const blockedFollow = await rlClient.followArtist(createdArtistProfileId);
    expect(blockedFollow.status).toBe(429);
    expect(blockedFollow.error).toBe('TOO_MANY_REQUESTS');
    expect(blockedFollow.retryAfterSeconds).toBeGreaterThan(0);
  });
});
