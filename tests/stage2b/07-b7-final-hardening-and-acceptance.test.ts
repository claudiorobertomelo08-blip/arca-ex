import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  InviteStateNonceStore,
  SlidingWindowRateLimiter,
  signHs256Jwt,
} from '../../supabase/functions/_shared/security.ts';
import { getStage2RuntimeConfig } from '../../src/server/stage2/crypto.ts';
import {
  createIsolatedStage2Db,
  STAGE2_SEED_IDS,
  type Stage2Db,
} from '../../src/server/stage2/db.ts';
import { handleStage2AdminRequest } from '../../src/server/stage2/router.ts';
import {
  ARK_CONSUMER_SESSION_COOKIE_NAME,
  handleStage2bRequest,
} from '../../src/server/stage2b/router.ts';
import { setPublicQueriesDbResolver } from '../../src/server/stage2b/publicQueries.ts';
import { middleware as webPublicMiddleware } from '../../apps/web-public/src/middleware.ts';
import { middleware as adminWebMiddleware } from '../../apps/admin-web/src/middleware.ts';
import robots from '../../apps/web-public/src/app/robots.ts';
import sitemap from '../../apps/web-public/src/app/sitemap.ts';
import ChurchPublicPage from '../../apps/web-public/src/app/igrejas/[slug]/page.tsx';
import InviteChurchPage from '../../apps/web-public/src/app/i/[churchId]/page.tsx';

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.next' || entry.name === 'node_modules' || entry.name === 'dist') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx|js|mjs|cjs)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

const TEST_INVITE_SECRETS = {
  inviteHmacPepper: 'b7_test_hmac_pepper_00112233445566778899aa',
  authStateSecret: 'b7_test_auth_state_secret_ffeeddccbbaa998877',
};

describe('Etapa 2B — Bloco B7: Hardening Final, Escopo Negativo e Aceite Global (8 Critérios Obrigatórios)', () => {
  let db: Stage2Db;
  let rateLimiter: SlidingWindowRateLimiter;
  let nonceStore: InviteStateNonceStore;
  const config = getStage2RuntimeConfig();

  const churchAId = STAGE2_SEED_IDS.churchEsperancaId;
  const churchBId = 'b7000000-0000-4000-8000-000000000002';
  const churchPendingId = 'b7000000-0000-4000-8000-000000000003';
  const churchRejectedId = 'b7000000-0000-4000-8000-000000000004';
  const churchDeletedId = 'b7000000-0000-4000-8000-000000000005';

  const accountManagerAId = STAGE2_SEED_IDS.pastorId;
  const accountPastorBId = 'b7100000-0000-4000-8000-000000000001';
  const accountPlainMemberId = 'b7100000-0000-4000-8000-000000000002';
  const accountNewJoinerId = 'b7100000-0000-4000-8000-000000000003';

  async function mintToken(params: {
    sub: string;
    capability: 'mobile' | 'web_consumer' | 'web_admin';
    aal?: 'aal1' | 'aal2';
    audOverride?: string;
  }): Promise<string> {
    const defaultAud =
      params.capability === 'mobile'
        ? config.jwtConfig.mobileAudience
        : params.capability === 'web_consumer'
          ? config.jwtConfig.webConsumerAudience!
          : config.jwtConfig.adminAudience;

    return signHs256Jwt(
      {
        sub: params.sub,
        iss: config.jwtConfig.issuer,
        aud: params.audOverride ?? defaultAud,
        exp: Math.floor(Date.now() / 1000) + 60 * 30,
        capability: params.capability,
        aal: params.aal ?? 'aal1',
        email_verified: true,
      },
      config.jwtSecret,
    );
  }

  beforeAll(async () => {
    db = await createIsolatedStage2Db();
    setPublicQueriesDbResolver(async () => db);
    rateLimiter = new SlidingWindowRateLimiter();
    nonceStore = new InviteStateNonceStore();

    await db.asService(async (q) => {
      const users = [
        [accountPastorBId, 'pastor.b.b7@arka.test', 'Pastor Igreja B B7'],
        [accountPlainMemberId, 'membro.comum.b7@arka.test', 'Membro Comum B7'],
        [accountNewJoinerId, 'entrante.b7@arka.test', 'Entrante QR B7'],
      ];

      for (const [id, email, name] of users) {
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
          [id, name],
        );
      }

      await q(
        `INSERT INTO public.churches (
           id, founder_account_id, name, slug, denomination, city, state_uf,
           accepting_memberships, verification_status, verified_by_account_id, verified_at
         ) VALUES (
           $1, $2, 'Igreja B7 Verificada B', 'igreja-b7-verificada-b', 'Presbiteriana', 'Belo Horizonte', 'MG',
           true, 'verified', $3, now()
         ) ON CONFLICT (id) DO NOTHING`,
        [churchBId, accountPastorBId, STAGE2_SEED_IDS.sovereignId],
      );

      await q(
        `INSERT INTO public.churches (
           id, founder_account_id, name, slug, accepting_memberships, verification_status
         ) VALUES ($1, $2, 'Igreja B7 Pendente', 'igreja-b7-pendente', true, 'pending')
         ON CONFLICT (id) DO NOTHING`,
        [churchPendingId, accountPastorBId],
      );

      await q(
        `INSERT INTO public.churches (
           id, founder_account_id, name, slug, accepting_memberships, verification_status
         ) VALUES ($1, $2, 'Igreja B7 Rejeitada', 'igreja-b7-rejeitada', false, 'rejected')
         ON CONFLICT (id) DO NOTHING`,
        [churchRejectedId, accountPastorBId],
      );

      await q(
        `INSERT INTO public.churches (
           id, founder_account_id, name, slug, accepting_memberships, verification_status,
           verified_by_account_id, verified_at, deleted_at
         ) VALUES (
           $1, $2, 'Igreja B7 Deletada', 'igreja-b7-deletada', false, 'verified',
           $3, now(), now()
         ) ON CONFLICT (id) DO NOTHING`,
        [churchDeletedId, accountPastorBId, STAGE2_SEED_IDS.sovereignId],
      );

      await q(
        `INSERT INTO public.church_memberships (church_id, account_id, status, decided_at, membership_source)
         VALUES ($1, $2, 'active', now(), 'manual_request')
         ON CONFLICT DO NOTHING`,
        [churchAId, accountPlainMemberId],
      );
    });
  });

  afterAll(async () => {
    setPublicQueriesDbResolver(null);
    await db.close();
  });

  it('Critérios 1, 2 e 3: Paridade Expo (mobile) × PWA (web_consumer) na gestão própria e bloqueio 403 sem cargo/igreja/contexto', async () => {
    const mobileManagerToken = await mintToken({ sub: accountManagerAId, capability: 'mobile' });
    const webConsumerManagerToken = await mintToken({
      sub: accountManagerAId,
      capability: 'web_consumer',
    });
    const plainMobileToken = await mintToken({ sub: accountPlainMemberId, capability: 'mobile' });
    const plainWebToken = await mintToken({
      sub: accountPlainMemberId,
      capability: 'web_consumer',
    });

    // 1) mobile token manages own church
    const mobileOverview = await handleStage2bRequest(
      new Request(`https://arkaex.com.br/api/churches/${churchAId}/overview`, {
        method: 'GET',
        headers: {
          authorization: `Bearer ${mobileManagerToken}`,
          'x-church-context': churchAId,
        },
      }),
      { db, rateLimiter, nonceStore },
    );
    expect(mobileOverview.status).toBe(200);
    expect(mobileOverview.headers.get('cache-control')).toBe('no-store');

    const mobileContentRes = await handleStage2bRequest(
      new Request(`https://arkaex.com.br/api/churches/${churchAId}/contents`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${mobileManagerToken}`,
          'x-church-context': churchAId,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          content_type: 'notice',
          title: 'Aviso B7 via Mobile',
          body: 'Conteúdo não-vídeo publicado via Expo capability mobile.',
          is_published: true,
        }),
      }),
      { db, rateLimiter, nonceStore, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(mobileContentRes.status).toBe(201);

    // 2) web_consumer token (via HttpOnly cookie) manages own church with parity
    const webOverview = await handleStage2bRequest(
      new Request(`https://arkaex.com.br/api/churches/${churchAId}/overview`, {
        method: 'GET',
        headers: {
          cookie: `${ARK_CONSUMER_SESSION_COOKIE_NAME}=${webConsumerManagerToken}`,
          'x-church-context': churchAId,
        },
      }),
      { db, rateLimiter, nonceStore },
    );
    expect(webOverview.status).toBe(200);

    const webProfileRes = await handleStage2bRequest(
      new Request(`https://arkaex.com.br/api/churches/${churchAId}/profile`, {
        method: 'PATCH',
        headers: {
          host: 'arkaex.com.br',
          origin: 'https://arkaex.com.br',
          cookie: `${ARK_CONSUMER_SESSION_COOKIE_NAME}=${webConsumerManagerToken}`,
          'x-church-context': churchAId,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          bio: 'Bio institucional atualizada com paridade D2B-03/D2B-05 no B7.',
        }),
      }),
      { db, rateLimiter, nonceStore },
    );
    expect(webProfileRes.status).toBe(200);

    // 3) 403 when missing 14-links role, mismatched context, or targeting Church B
    for (const [label, tok] of [
      ['plain_mobile', plainMobileToken],
      ['plain_web', plainWebToken],
    ] as const) {
      const noRoleRes = await handleStage2bRequest(
        new Request(`https://arkaex.com.br/api/churches/${churchAId}/contents`, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${tok}`,
            'x-church-context': churchAId,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            content_type: 'notice',
            title: `Tentativa sem cargo ${label}`,
            body: 'Deve ser bloqueada pelos 14 elos.',
            is_published: true,
          }),
        }),
        { db, rateLimiter, nonceStore, inviteSecretsOverride: TEST_INVITE_SECRETS },
      );
      expect(noRoleRes.status).toBe(403);
    }

    for (const tok of [mobileManagerToken, webConsumerManagerToken]) {
      // Mismatched context header vs target church
      const mismatchCtx = await handleStage2bRequest(
        new Request(`https://arkaex.com.br/api/churches/${churchAId}/overview`, {
          method: 'GET',
          headers: {
            authorization: `Bearer ${tok}`,
            'x-church-context': churchBId,
          },
        }),
        { db, rateLimiter, nonceStore },
      );
      expect(mismatchCtx.status).toBe(403);

      // Cross-church Church B management
      const otherChurchRes = await handleStage2bRequest(
        new Request(`https://arkaex.com.br/api/churches/${churchBId}/overview`, {
          method: 'GET',
          headers: {
            authorization: `Bearer ${tok}`,
            'x-church-context': churchBId,
          },
        }),
        { db, rateLimiter, nonceStore },
      );
      expect(otherChurchRes.status).toBe(403);
    }
  });

  it('Critérios 4 e 5: Bloqueio soberano absoluto para mobile/web_consumer (403) e preservação de web_admin + aal2', async () => {
    const mobileToken = await mintToken({ sub: STAGE2_SEED_IDS.sovereignId, capability: 'mobile', aal: 'aal2' });
    const webConsumerToken = await mintToken({
      sub: STAGE2_SEED_IDS.sovereignId,
      capability: 'web_consumer',
      aal: 'aal2',
    });
    const adminAal1 = await mintToken({
      sub: STAGE2_SEED_IDS.sovereignId,
      capability: 'web_admin',
      aal: 'aal1',
    });
    const adminAal2 = await mintToken({
      sub: STAGE2_SEED_IDS.sovereignId,
      capability: 'web_admin',
      aal: 'aal2',
    });
    const nonSovereignAdminAal2 = await mintToken({
      sub: accountManagerAId,
      capability: 'web_admin',
      aal: 'aal2',
    });
    const wrongAudToken = await mintToken({
      sub: STAGE2_SEED_IDS.sovereignId,
      capability: 'web_admin',
      aal: 'aal2',
      audOverride: config.jwtConfig.webConsumerAudience,
    });

    // Criterion 4: both mobile & web_consumer receive 403 across sovereign/admin/financial routes & middleware
    for (const tok of [mobileToken, webConsumerToken]) {
      for (const pathItem of [
        '/api/sovereign/overview',
        '/api/admin/overview',
        '/api/financial/ledger',
      ]) {
        const res2b = await handleStage2bRequest(
          new Request(`https://arkaex.com.br${pathItem}`, {
            headers: { authorization: `Bearer ${tok}` },
          }),
          { db, rateLimiter, nonceStore },
        );
        expect(res2b.status).toBe(403);

        const resAdmin = await handleStage2AdminRequest(
          new Request(`https://admin.arkaex.com.br${pathItem}`, {
            headers: { authorization: `Bearer ${tok}` },
          }),
          { db, rateLimiter },
        );
        expect(resAdmin.status).toBe(403);
      }
    }

    for (const mwPath of ['/soberano', '/sovereign', '/admin', '/financial', '/api/sovereign/counters']) {
      const mwRes = await webPublicMiddleware(new NextRequest(`https://arkaex.com.br${mwPath}`));
      expect(mwRes.status).toBe(403);
      expect(mwRes.headers.get('cache-control')).toBe('no-store');
      expect(mwRes.headers.get('referrer-policy')).toBe('no-referrer');
    }

    // Even direct DB call by non-sovereign authenticated user to get_sovereign_operational_counters fails
    await expect(
      db.asAuthenticatedRls(
        {
          sub: accountManagerAId,
          iss: config.jwtConfig.issuer,
          aud: config.jwtConfig.webConsumerAudience!,
          exp: Math.floor(Date.now() / 1000) + 300,
          capability: 'web_consumer',
          aal: 'aal2',
          email_verified: true,
        },
        (q) => q(`SELECT * FROM public.get_sovereign_operational_counters()`),
      ),
    ).rejects.toThrow();

    // Criterion 5: web_admin sovereign controls intact
    const adminMwWrongAud = await adminWebMiddleware(
      new NextRequest('https://admin.arkaex.com.br/api/sovereign/overview', {
        headers: { authorization: `Bearer ${wrongAudToken}` },
      }),
    );
    expect(adminMwWrongAud.status).toBe(401);

    const sovereignWithAal1 = await handleStage2AdminRequest(
      new Request('https://admin.arkaex.com.br/api/sovereign/counters', {
        headers: { authorization: `Bearer ${adminAal1}` },
      }),
      { db, rateLimiter },
    );
    expect(sovereignWithAal1.status).toBe(403);

    const nonSovereignWithAal2 = await handleStage2AdminRequest(
      new Request('https://admin.arkaex.com.br/api/sovereign/counters', {
        headers: { authorization: `Bearer ${nonSovereignAdminAal2}` },
      }),
      { db, rateLimiter },
    );
    expect(nonSovereignWithAal2.status).toBe(403);

    const sovereignWithAal2 = await handleStage2AdminRequest(
      new Request('https://admin.arkaex.com.br/api/sovereign/counters', {
        headers: { authorization: `Bearer ${adminAal2}` },
      }),
      { db, rateLimiter },
    );
    expect(sovereignWithAal2.status).toBe(200);
    const sovBody = (await sovereignWithAal2.json()) as {
      counters?: { total_users: number; total_churches: number; total_active_memberships: number };
    };
    expect(sovBody.counters?.total_churches).toBeGreaterThanOrEqual(2);
  });

  it('Critérios 6 e 7: Zero exposição de código de convite, QR HTTPS lock e invalidação imediata por pausa, rotação e revogação', async () => {
    const managerToken = await mintToken({ sub: accountManagerAId, capability: 'web_consumer' });
    const joinerToken = await mintToken({ sub: accountNewJoinerId, capability: 'mobile' });

    // Host spoof / HTTP downgrade blocked BEFORE DB mutation
    const downgradeRes = await handleStage2bRequest(
      new Request(`https://arkaex.com.br/api/churches/${churchAId}/invites/activate`, {
        method: 'POST',
        headers: {
          host: 'arkaex.com.br',
          'x-forwarded-proto': 'http',
          authorization: `Bearer ${managerToken}`,
          'x-church-context': churchAId,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ confirmManager: true }),
      }),
      { db, rateLimiter, nonceStore, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(downgradeRes.status).toBe(403);
    expect((await downgradeRes.json()) as { error: string }).toMatchObject({
      error: 'FORBIDDEN_QR_ORIGIN_MANIPULATION',
    });

    // Activate valid invite via canonical HTTPS host
    const activateRes = await handleStage2bRequest(
      new Request(`https://arkaex.com.br/api/churches/${churchAId}/invites/activate`, {
        method: 'POST',
        headers: {
          host: 'arkaex.com.br',
          'x-forwarded-proto': 'https',
          authorization: `Bearer ${managerToken}`,
          'x-church-context': churchAId,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ confirmManager: true }),
      }),
      { db, rateLimiter, nonceStore, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(activateRes.status).toBe(201);
    expect(activateRes.headers.get('cache-control')).toBe('no-store');
    expect(activateRes.headers.get('referrer-policy')).toBe('no-referrer');

    const activateBody = (await activateRes.json()) as {
      joinPath: string;
      qrAssets: { joinUrl: string; svg: string; pngDataUrl: string };
    };
    expect(
      activateBody.qrAssets.joinUrl.startsWith(`https://arkaex.com.br/i/${churchAId}#c=`),
    ).toBe(true);
    const codeV1 = activateBody.joinPath.split('#c=')[1] ?? '';
    expect(codeV1.length).toBeGreaterThanOrEqual(24);

    // Pause -> resolve fails cleanly without creating membership
    const pauseRes = await handleStage2bRequest(
      new Request(`https://arkaex.com.br/api/churches/${churchAId}/invites/pause`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${managerToken}`,
          'x-church-context': churchAId,
          'content-type': 'application/json',
        },
        body: JSON.stringify({}),
      }),
      { db, rateLimiter, nonceStore, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(pauseRes.status).toBe(200);

    const resolvePaused = await handleStage2bRequest(
      new Request('https://arkaex.com.br/api/invites/resolve', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ churchId: churchAId, inviteCode: codeV1 }),
      }),
      { db, rateLimiter, nonceStore, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(resolvePaused.status).toBe(200);
    expect(resolvePaused.headers.get('referrer-policy')).toBe('no-referrer');
    expect(resolvePaused.headers.get('cache-control')).toBe('no-store');
    const resolvePausedText = await resolvePaused.text();
    expect(resolvePausedText).not.toContain(codeV1);
    expect(JSON.parse(resolvePausedText) as { state: string; stateEnvelopeSealed: boolean }).toMatchObject({
      state: 'invite_inactive_or_rotated',
      stateEnvelopeSealed: false,
    });

    // Resume -> Rotate -> old codeV1 permanently invalidated, new codeV2 active
    const resumeRes = await handleStage2bRequest(
      new Request(`https://arkaex.com.br/api/churches/${churchAId}/invites/resume`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${managerToken}`,
          'x-church-context': churchAId,
          'content-type': 'application/json',
        },
        body: JSON.stringify({}),
      }),
      { db, rateLimiter, nonceStore, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(resumeRes.status).toBe(200);

    const rotateRes = await handleStage2bRequest(
      new Request(`https://arkaex.com.br/api/churches/${churchAId}/invites/rotate`, {
        method: 'POST',
        headers: {
          host: 'arkaex.com.br',
          'x-forwarded-proto': 'https',
          authorization: `Bearer ${managerToken}`,
          'x-church-context': churchAId,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ confirmManager: true }),
      }),
      { db, rateLimiter, nonceStore, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(rotateRes.status).toBe(200);
    const rotateBody = (await rotateRes.json()) as { joinPath: string };
    const codeV2 = rotateBody.joinPath.split('#c=')[1] ?? '';
    expect(codeV2.length).toBeGreaterThanOrEqual(24);
    expect(codeV2).not.toBe(codeV1);

    const resolveOldAfterRotate = await handleStage2bRequest(
      new Request('https://arkaex.com.br/api/invites/resolve', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ churchId: churchAId, inviteCode: codeV1 }),
      }),
      { db, rateLimiter, nonceStore, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(resolveOldAfterRotate.status).toBe(200);
    expect((await resolveOldAfterRotate.json()) as { state: string; stateEnvelopeSealed: boolean }).toMatchObject({
      state: 'invite_inactive_or_rotated',
      stateEnvelopeSealed: false,
    });

    // Revoke -> codeV2 invalidated immediately and accept creates zero membership rows
    const revokeRes = await handleStage2bRequest(
      new Request(`https://arkaex.com.br/api/churches/${churchAId}/invites/revoke`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${managerToken}`,
          'x-church-context': churchAId,
          'content-type': 'application/json',
        },
        body: JSON.stringify({}),
      }),
      { db, rateLimiter, nonceStore, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(revokeRes.status).toBe(200);

    const resolveAfterRevoke = await handleStage2bRequest(
      new Request('https://arkaex.com.br/api/invites/resolve', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ churchId: churchAId, inviteCode: codeV2 }),
      }),
      { db, rateLimiter, nonceStore, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(resolveAfterRevoke.status).toBe(200);
    expect((await resolveAfterRevoke.json()) as { state: string; stateEnvelopeSealed: boolean }).toMatchObject({
      state: 'invite_inactive_or_rotated',
      stateEnvelopeSealed: false,
    });

    const acceptWithoutActive = await handleStage2bRequest(
      new Request('https://arkaex.com.br/api/invites/accept', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${joinerToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          churchId: churchAId,
          inviteCode: codeV2,
          expressConfirmed: true,
        }),
      }),
      { db, rateLimiter, nonceStore, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(acceptWithoutActive.status).toBeGreaterThanOrEqual(400);
    expect(await acceptWithoutActive.text()).not.toContain(codeV2);

    // Verify SSR /i/[churchId] HTML and DB tables hold zero plaintext codeV1/codeV2
    const inviteHtml = renderToStaticMarkup(
      await InviteChurchPage({ params: Promise.resolve({ churchId: churchAId }) }),
    );
    expect(inviteHtml).not.toContain(codeV1);
    expect(inviteHtml).not.toContain(codeV2);

    await db.asService(async (q) => {
      const joinerRows = await q<{ id: string }>(
        `SELECT id FROM public.church_memberships WHERE account_id = $1`,
        [accountNewJoinerId],
      );
      expect(joinerRows).toHaveLength(0);

      const invitesDump = await q<{ dump: string }>(
        `SELECT row_to_json(t)::text AS dump FROM public.church_invites t`,
      );
      const logsDump = await q<{ dump: string }>(
        `SELECT row_to_json(t)::text AS dump FROM public.security_audit_logs t`,
      );
      const membershipsDump = await q<{ dump: string }>(
        `SELECT row_to_json(t)::text AS dump FROM public.church_memberships t`,
      );

      for (const row of [...invitesDump, ...logsDump, ...membershipsDump]) {
        expect(row.dump).not.toContain(codeV1);
        expect(row.dump).not.toContain(codeV2);
      }
    });
  });

  it('Critério 8 & Escopo Negativo: Auditoria estrutural, SEO/SSR sem ADR-004, 14 migrações e imutabilidade', async () => {
    // 1) Verify exact 14 SQL migrations
    const migrationFiles = fs.readdirSync(path.resolve('supabase/migrations')).sort();
    expect(migrationFiles).toEqual([
      '20261206000100_roles_extensions_helpers.sql',
      '20261206000200_block1_identity_and_auth_convergence.sql',
      '20261206000300_block2_profiles_churches_artists.sql',
      '20261206000400_block3_relationships_and_14_links.sql',
      '20261206000500_block4_prayer_and_nonvideo_content.sql',
      '20261206000600_block5_moderation_audit_notifications.sql',
      '20261206000700_canonical_14_links_and_views.sql',
      '20261206000800_rls_policies_and_grants.sql',
      '20261206000900_sovereign_counters_and_stage1_rpcs.sql',
      '20261206001000_stage2_sovereign_review_rpcs.sql',
      '20261206001100_stage2b_public_seo_invites_qr.sql',
      '20261206001200_stage2b_b1_pending_hardening.sql',
      '20261206001300_stage2b_b1_pending_minimal_projection.sql',
      '20261206001400_stage2b_b3_church_contents_hardening.sql',
    ]);

    // 2) Verify Stage 1 & Stage 2 delivery docs remain present and intact
    expect(fs.readdirSync(path.resolve('docs/arca-ex/entrega-etapa-1'))).toHaveLength(9);
    expect(fs.readdirSync(path.resolve('docs/arca-ex/entrega-etapa-2'))).toHaveLength(4);

    // 3) Negative scope code & import boundary scan in apps/web-public/src & src/server/stage2b
    const webPublicFiles = collectSourceFiles(path.resolve('apps/web-public/src'));
    for (const file of webPublicFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toMatch(/apps\/admin-web/);
      expect(content).not.toMatch(/handleStage2AdminRequest/);
      expect(content).not.toMatch(/asServiceRole/);
      expect(content).not.toMatch(/get_sovereign_operational_counters/);
    }

    // 4) Negative scope routes return 404 in webPublicMiddleware, adminWebMiddleware & router
    for (const forbiddenRoute of [
      '/videos',
      '/bunny',
      '/analytics',
      '/orbital',
      '/observador',
      '/pf-03',
      '/radio',
      '/ia-ex',
      '/public-feed',
    ]) {
      const webMwRes = await webPublicMiddleware(new NextRequest(`https://arkaex.com.br${forbiddenRoute}`));
      expect(webMwRes.status).toBe(404);

      const apiRes = await handleStage2bRequest(
        new Request(`https://arkaex.com.br/api${forbiddenRoute}`),
        { db, rateLimiter, nonceStore },
      );
      expect(apiRes.status).toBe(404);
    }

    // 5) Public SSR + Sitemap + Robots invariants (verified only, zero ADR-004 counts)
    const verifiedHtml = renderToStaticMarkup(
      await ChurchPublicPage({ params: Promise.resolve({ slug: 'igreja-b7-verificada-b' }) }),
    );
    expect(verifiedHtml).toContain('Igreja B7 Verificada B');
    expect(verifiedHtml).not.toMatch(/follower_count|followers_count|member_count|members_count|subscriber_count/i);

    const sitemapEntries = await sitemap();
    const urls = sitemapEntries.map((entry) => entry.url);
    expect(urls.some((u) => u.endsWith('/igrejas/igreja-b7-verificada-b'))).toBe(true);
    expect(urls.some((u) => u.includes('igreja-b7-pendente'))).toBe(false);
    expect(urls.some((u) => u.includes('igreja-b7-rejeitada'))).toBe(false);
    expect(urls.some((u) => u.includes('igreja-b7-deletada'))).toBe(false);

    const robotsConfig = robots();
    const rule = Array.isArray(robotsConfig.rules) ? robotsConfig.rules[0] : robotsConfig.rules;
    expect(rule.allow).toContain('/igrejas/');
    expect(rule.disallow).not.toContain('/igrejas');
    expect(rule.disallow).not.toContain('/igrejas/');
    expect(rule.disallow).toContain('/api/');
    expect(rule.disallow).toContain('/i/');
    expect(rule.disallow).toContain('/convite/');
    expect(rule.disallow).toContain('/minha-conta/');
    expect(rule.disallow).toContain('/igreja/');
    expect(rule.disallow).toContain('/soberano/');
  });
});
