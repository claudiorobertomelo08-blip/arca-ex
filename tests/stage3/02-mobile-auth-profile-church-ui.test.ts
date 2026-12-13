import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  InviteStateNonceStore,
  SlidingWindowRateLimiter,
  signHs256Jwt,
  verifyHs256Jwt,
} from '../../supabase/functions/_shared/security.ts';
import { getStage2RuntimeConfig, type Stage2RuntimeConfig } from '../../src/server/stage2/crypto.ts';
import {
  createIsolatedStage2Db,
  STAGE2_SEED_IDS,
  type Stage2Db,
} from '../../src/server/stage2/db.ts';
import { handleStage3MobileRequest } from '../../src/server/stage3/router.ts';
import expoAppConfig from '../../apps/mobile/app.config.ts';
import { ArkaMobileClient } from '../../apps/mobile/src/core/mobileClient.ts';

const TEST_STAGE3_INVITE_SECRETS = {
  inviteHmacPepper: 'stage3_sandbox_hmac_pepper_secret_00112233445566',
  authStateSecret: 'stage3_sandbox_auth_state_secret_fedcba9876543210',
};

describe('Etapa 3 — Autenticação Mobile, Perfil/LGPD, Igreja Pública, Gestão 14 Elos e Pacote Android APK', () => {
  let db: Stage2Db;
  let rateLimiter: SlidingWindowRateLimiter;
  let nonceStore: InviteStateNonceStore;
  let config: Stage2RuntimeConfig;

  const pendingChurchId = 'e3222222-2222-4222-8222-222222222201';
  const applicantAccountId = 'e3222222-2222-4222-8222-222222222202';

  function createClient(extraCtx: { nodeEnvOverride?: string } = {}): ArkaMobileClient {
    return new ArkaMobileClient({
      baseOrigin: 'https://arkaex.com.br',
      fetchImpl: (req) =>
        handleStage3MobileRequest(req, {
          db,
          rateLimiter,
          nonceStore,
          config,
          inviteSecretsOverride: TEST_STAGE3_INVITE_SECRETS,
          ...extraCtx,
        }),
    });
  }

  beforeAll(async () => {
    db = await createIsolatedStage2Db();
    rateLimiter = new SlidingWindowRateLimiter();
    nonceStore = new InviteStateNonceStore();
    config = getStage2RuntimeConfig();

    await db.asService(async (q) => {
      await q(
        `INSERT INTO public.churches (
           id, founder_account_id, name, slug, denomination, city, state_uf,
           accepting_memberships, verification_status
         ) VALUES (
           $1, $2, 'Igreja Pendente E3', 'igreja-pendente-e3', 'Batista', 'Recife', 'PE',
           true, 'pending'
         ) ON CONFLICT (id) DO NOTHING`,
        [pendingChurchId, STAGE2_SEED_IDS.pastorId],
      );

      await q(
        `INSERT INTO public.church_contents (
           church_id, author_account_id, content_type, title, body, is_published, published_at
         ) VALUES (
           $1, $2, 'notice', 'Culto de Domingo 19h', 'Transmissão presencial para toda família.', true, now()
         )`,
        [STAGE2_SEED_IDS.churchEsperancaId, STAGE2_SEED_IDS.pastorId],
      );

      await q(
        `INSERT INTO auth.users (id, email, email_confirmed_at, raw_app_meta_data)
         VALUES ($1, 'solicitante.mobile@arka.test', now(), '{"provider":"email","providers":["email"]}'::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [applicantAccountId],
      );
      await q(
        `INSERT INTO public.public_profiles (account_id, display_name)
         VALUES ($1, 'Solicitante Mobile')
         ON CONFLICT (account_id) DO NOTHING`,
        [applicantAccountId],
      );
    });
  });

  afterAll(async () => {
    await db.close();
  });

  it('1. issues mobile-capability JWT (aud: arka_mobile) via signup/verify/login/Google OAuth and blocks sandbox shortcuts in production', async () => {
    const client = createClient();

    // Email signup requiring verification
    const signup = await client.signupConsumer({
      email: 'fiel.novo.mobile@arka.test',
      password: 'SenhaForte!2026',
      displayName: 'Fiel Novo Mobile',
      requireEmailVerification: true,
    });
    expect(signup.status).toBe(202);
    expect(signup.data?.outcome).toBe('verification_required');
    expect(signup.data?.sandboxVerificationCode).toBeTruthy();

    const verified = await client.verifyConsumerEmailSandbox(
      signup.data!.sandboxVerificationCode!,
    );
    expect(verified.status).toBe(200);
    expect(verified.data?.capability).toBe('mobile');
    expect(verified.data?.accessToken).toBeTruthy();

    const claims = await verifyHs256Jwt(verified.data!.accessToken!, config.jwtSecret, {
      jwtConfig: config.jwtConfig,
    });
    expect(claims.capability).toBe('mobile');
    expect(claims.aud).toBe('arka_mobile');

    const sessionRes = await client.getConsumerSession();
    expect(sessionRes.status).toBe(200);
    expect(sessionRes.data?.authenticated).toBe(true);
    expect(sessionRes.data?.capability).toBe('mobile');

    // Login again with email + password
    client.logout();
    const loginRes = await client.loginConsumer({
      email: 'fiel.novo.mobile@arka.test',
      password: 'SenhaForte!2026',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.data?.capability).toBe('mobile');
    expect(loginRes.data?.accessToken).toBeTruthy();

    // Google OAuth in sandbox mode converges 1:1
    const googleClient = createClient();
    const googleRes = await googleClient.authenticateGoogleOAuth({
      action: 'sandbox_google',
      email: 'google.mobile.e3@arka.test',
      emailVerified: true,
      providerSubject: 'google_sub_e3_001',
      displayName: 'Google Mobile E3',
    });
    expect(googleRes.status).toBe(200);
    expect(googleRes.data?.capability).toBe('mobile');
    expect(googleRes.data?.account?.authProviders).toContain('google');

    // Production guards: block sandbox OAuth / verify-email outside sandbox
    const prodClient = createClient({ nodeEnvOverride: 'production' });
    const blockedVerify = await prodClient.verifyConsumerEmailSandbox('any-code');
    expect(blockedVerify.status).toBe(403);
    const blockedGoogleSpoof = await prodClient.authenticateGoogleOAuth({
      action: 'sandbox_google',
      email: 'attacker@arka.test',
      emailVerified: true,
      providerSubject: 'spoof',
    });
    expect(blockedGoogleSpoof.status).toBe(403);

    // Reject a 'mobile' token placed inside a web session cookie
    const cookieAttemptRes = await handleStage3MobileRequest(
      new Request('https://arkaex.com.br/api/auth/consumer/session', {
        headers: {
          cookie: `ark_consumer_session=${verified.data!.accessToken!}`,
        },
      }),
      { db, rateLimiter, nonceStore, config },
    );
    expect(cookieAttemptRes.status).toBe(403);
  });

  it('2. exposes verified church public detail without pending churches or ADR-004 counts, updates account profile, supports clean leave & LGPD closure (OBS-24)', async () => {
    const client = createClient();
    const login = await client.loginConsumer({
      email: 'fiel.novo.mobile@arka.test',
      password: 'SenhaForte!2026',
    });
    expect(login.status).toBe(200);

    // Pending church must NOT leak on public endpoint -> 404
    const pendingRes = await client.getPublicChurchDetail('igreja-pendente-e3');
    expect(pendingRes.status).toBe(404);

    // Verified church detail works + returns non-video notices
    const esperancaRes = await client.getPublicChurchDetail('igreja-esperanca');
    expect(esperancaRes.status).toBe(200);
    expect(esperancaRes.data?.church.slug).toBe('igreja-esperanca');
    expect(esperancaRes.data?.contents.some((c) => c.title === 'Culto de Domingo 19h')).toBe(true);
    expect(JSON.stringify(esperancaRes.data)).not.toContain('followers_count');

    // Profile GET + PUT
    const profBefore = await client.getAccountProfile();
    expect(profBefore.status).toBe(200);
    expect(profBefore.data?.profile.displayName).toBe('Fiel Novo Mobile');

    const profUpdated = await client.updateAccountProfile({
      displayName: 'Fiel Mobile Atualizado',
      bio: 'Membro ativo na Etapa 3.',
      publicContactEmail: 'contato.publico@arka.test',
    });
    expect(profUpdated.status).toBe(200);
    expect(profUpdated.data?.profile.displayName).toBe('Fiel Mobile Atualizado');
    expect(profUpdated.data?.profile.bio).toBe('Membro ativo na Etapa 3.');

    // Follow & manual membership request -> leave cleanly (ended_by_user)
    const followRes = await client.followChurch(STAGE2_SEED_IDS.churchEsperancaId);
    expect(followRes.status).toBe(201);

    const reqMem = await client.requestManualMembership(STAGE2_SEED_IDS.churchEsperancaId);
    expect(reqMem.status).toBe(201);

    const leaveRes = await client.leaveChurch(STAGE2_SEED_IDS.churchEsperancaId);
    expect(leaveRes.status).toBe(200);
    expect(leaveRes.data?.status).toBe('ended_by_user');

    // LGPD close account requires explicit confirm: true and locks session afterward
    const closeWithoutConfirm = await handleStage3MobileRequest(
      new Request('https://arkaex.com.br/api/stage3/account/close', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${client.getAccessToken()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ confirm: false }),
      }),
      { db, rateLimiter, nonceStore, config },
    );
    expect(closeWithoutConfirm.status).toBe(400);

    const savedTokenBeforeClose = client.getAccessToken()!;
    const closeOk = await client.closeMyAccount('encerramento_teste_e3');
    expect(closeOk.status).toBe(200);
    expect(client.getAccessToken()).toBeNull();

    // Closed account token is immediately rejected
    const afterCloseClient = createClient();
    afterCloseClient.setSession(savedTokenBeforeClose);
    const closedProfileRes = await afterCloseClient.getAccountProfile();
    expect(closedProfileRes.status).toBe(403);
  });

  it('3. exercises full mobile Church Management (14 links), blocks/unblocks, moderation report listing, and validates Android APK workspace config', async () => {
    const pastorMobileToken = await signHs256Jwt(
      {
        sub: STAGE2_SEED_IDS.pastorId,
        iss: config.jwtConfig.issuer,
        aud: config.jwtConfig.mobileAudience,
        exp: Math.floor(Date.now() / 1000) + 3600,
        capability: 'mobile',
        aal: 'aal1',
        email_verified: true,
      },
      config.jwtSecret,
    );

    const applicantMobileToken = await signHs256Jwt(
      {
        sub: applicantAccountId,
        iss: config.jwtConfig.issuer,
        aud: config.jwtConfig.mobileAudience,
        exp: Math.floor(Date.now() / 1000) + 3600,
        capability: 'mobile',
        aal: 'aal1',
        email_verified: true,
      },
      config.jwtSecret,
    );

    const applicantClient = createClient();
    applicantClient.setSession(applicantMobileToken);
    const reqRes = await applicantClient.requestManualMembership(STAGE2_SEED_IDS.churchEsperancaId);
    expect(reqRes.status).toBe(201);

    const pastorClient = createClient();
    pastorClient.setSession(pastorMobileToken, STAGE2_SEED_IDS.churchEsperancaId);

    const membershipsRes = await pastorClient.listChurchMemberships(STAGE2_SEED_IDS.churchEsperancaId);
    expect(membershipsRes.status).toBe(200);
    const pendingRow = membershipsRes.data?.memberships.find(
      (m) => m.account_id === applicantAccountId && m.status === 'pending',
    );
    expect(pendingRow).toBeTruthy();

    const approveRes = await pastorClient.decideChurchMembership(
      STAGE2_SEED_IDS.churchEsperancaId,
      pendingRow!.id,
      'active',
    );
    expect(approveRes.status).toBe(200);

    // Approved member submits a prayer and pastor responds via mobile client
    const prayerSubmit = await applicantClient.submitPrayerRequest(
      STAGE2_SEED_IDS.churchEsperancaId,
      {
        title: 'Direção para nova semana',
        body: 'Oração pela família.',
        visibility_level: 'authorized_team',
      },
    );
    expect(prayerSubmit.status).toBe(201);

    const prayersList = await pastorClient.listChurchPrayers(STAGE2_SEED_IDS.churchEsperancaId);
    expect(prayersList.status).toBe(200);
    const createdPrayer = prayersList.data?.requests.find((p) => p.title === 'Direção para nova semana');
    expect(createdPrayer).toBeTruthy();

    const respondRes = await pastorClient.respondChurchPrayer(
      STAGE2_SEED_IDS.churchEsperancaId,
      createdPrayer!.id,
      'Estaremos orando com você hoje.',
    );
    expect(respondRes.status).toBe(201);

    // Block + List + Unblock user
    const blockRes = await applicantClient.blockUser(STAGE2_SEED_IDS.pastorId);
    expect(blockRes.status).toBe(201);
    const blocksList = await applicantClient.listUserBlocks();
    expect(blocksList.data?.blocks.some((b) => b.blockedAccountId === STAGE2_SEED_IDS.pastorId)).toBe(
      true,
    );
    const unblockRes = await applicantClient.unblockUser(STAGE2_SEED_IDS.pastorId);
    expect(unblockRes.status).toBe(200);

    // Non-video church report + list own reports
    const reportRes = await applicantClient.submitModerationReport({
      targetType: 'church',
      targetId: STAGE2_SEED_IDS.churchEsperancaId,
      reasonCode: 'outdated_schedule',
      description: 'Horário divergente.',
    });
    expect(reportRes.status).toBe(201);
    const ownReports = await applicantClient.listOwnModerationReports();
    expect(ownReports.data?.reports.some((r) => r.reasonCode === 'outdated_schedule')).toBe(true);

    // Android APK workspace & policy checks (no video/ads/billing/AI, internal APK profiles only)
    expect(expoAppConfig.android.package).toBe('br.com.arkaex.app');
    expect(expoAppConfig.ios.bundleIdentifier).toBe('br.com.arkaex.app');
    expect(expoAppConfig.android.permissions).toEqual(['CAMERA', 'POST_NOTIFICATIONS']);

    const mobilePkg = JSON.parse(
      readFileSync(resolve(process.cwd(), 'apps/mobile/package.json'), 'utf8'),
    ) as { dependencies: Record<string, string>; scripts: Record<string, string> };
    expect(mobilePkg.dependencies['expo-camera']).toBeTruthy();
    expect(mobilePkg.dependencies['expo-notifications']).toBeTruthy();
    expect(mobilePkg.dependencies['expo-secure-store']).toBeTruthy();
    expect(mobilePkg.scripts['eas:build:android-apk']).toContain('--profile preview');
    expect(mobilePkg.dependencies['@google/genai']).toBeUndefined();
    expect(mobilePkg.dependencies['expo-av']).toBeUndefined();
    expect(mobilePkg.dependencies['expo-video']).toBeUndefined();

    const easJson = JSON.parse(
      readFileSync(resolve(process.cwd(), 'apps/mobile/eas.json'), 'utf8'),
    ) as { build: Record<string, { distribution?: string; android?: { buildType?: string } }> };
    expect(easJson.build.development?.android?.buildType).toBe('apk');
    expect(easJson.build.preview?.android?.buildType).toBe('apk');
    expect(easJson.build.preview?.distribution).toBe('internal');
    expect(easJson.build.production).toBeUndefined();
  });
});
