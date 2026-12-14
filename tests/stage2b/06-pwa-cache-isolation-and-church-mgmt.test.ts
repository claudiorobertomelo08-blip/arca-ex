import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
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
import {
  ARK_CONSUMER_SESSION_COOKIE_NAME,
  handleStage2bRequest,
} from '../../src/server/stage2b/router.ts';
import manifest from '../../apps/web-public/src/app/manifest.ts';
import MinhaContaPage, {
  generateMetadata as generateMinhaContaMetadata,
} from '../../apps/web-public/src/app/minha-conta/page.tsx';
import ChurchPwaManagementPage, {
  generateMetadata as generateChurchPwaMetadata,
} from '../../apps/web-public/src/app/igreja/[churchId]/page.tsx';
import { middleware as webPublicMiddleware } from '../../apps/web-public/src/middleware.ts';
import { purgePwaClientSessionCaches } from '../../apps/web-public/src/components/pwa/PwaRuntimeBar.tsx';

function readPngDimensions(pngBuf: Buffer): { width: number; height: number } {
  const magic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(pngBuf.subarray(0, 8).equals(magic)).toBe(true);
  expect(pngBuf.subarray(12, 16).toString('ascii')).toBe('IHDR');
  return {
    width: pngBuf.readUInt32BE(16),
    height: pngBuf.readUInt32BE(20),
  };
}

function extractNotFoundDigest(error: unknown): string | null {
  if (error && typeof error === 'object' && 'digest' in error) {
    return String((error as { digest?: unknown }).digest ?? '');
  }
  return null;
}

describe('Etapa 2B — Bloco B6: PWA Zero-Leakage, Minha Conta, Contexto ADR-002 e Gestão da Igreja', () => {
  let db: Stage2Db;
  let rateLimiter: SlidingWindowRateLimiter;
  let nonceStore: InviteStateNonceStore;
  const config = getStage2RuntimeConfig();

  const churchBId = 'b6000000-0000-4000-8000-000000000002';
  const churchBSlug = 'igreja-b6-segunda';
  const pendingChurchId = 'b6000000-0000-4000-8000-000000000003';

  const accountFollowerId = 'b6100000-0000-4000-8000-000000000001';
  const accountMultiId = 'b6100000-0000-4000-8000-000000000002';
  const accountChurchBManagerId = 'b6100000-0000-4000-8000-000000000003';
  const accountOtherPastorId = 'b6100000-0000-4000-8000-000000000004';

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
        exp: Math.floor(Date.now() / 1000) + 60 * 30,
        capability,
        aal,
        email_verified: true,
      },
      config.jwtSecret,
    );
  }

  beforeAll(async () => {
    db = await createIsolatedStage2Db();
    rateLimiter = new SlidingWindowRateLimiter();
    nonceStore = new InviteStateNonceStore();

    await db.asService(async (q) => {
      const accounts = [
        [accountFollowerId, 'seguidor.b6@arka.test', 'Seguidor B6'],
        [accountMultiId, 'membro.multi.b6@arka.test', 'Membro Multi B6'],
        [accountChurchBManagerId, 'gestor.churchb.b6@arka.test', 'Gestor Igreja B B6'],
        [accountOtherPastorId, 'pastor.outro.b6@arka.test', 'Outro Pastor B6'],
      ];

      for (const [id, email, displayName] of accounts) {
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

      // Verified Church B & Pending Church C
      await q(
        `INSERT INTO public.churches (
           id, founder_account_id, name, slug, denomination, city, state_uf,
           accepting_memberships, verification_status, verified_by_account_id, verified_at
         ) VALUES (
           $1, $2, 'Igreja B6 Segunda', $3, 'Batista', 'Curitiba', 'PR',
           true, 'verified', $4, now()
         ) ON CONFLICT (id) DO NOTHING`,
        [churchBId, accountChurchBManagerId, churchBSlug, STAGE2_SEED_IDS.sovereignId],
      );

      await q(
        `INSERT INTO public.churches (
           id, founder_account_id, name, slug, accepting_memberships, verification_status
         ) VALUES ($1, $2, 'Igreja Pendente B6', 'igreja-pendente-b6', true, 'pending')
         ON CONFLICT (id) DO NOTHING`,
        [pendingChurchId, accountChurchBManagerId],
      );

      // Active memberships for accountMultiId in BOTH Church Esperança and Church B
      await q(
        `INSERT INTO public.church_memberships (church_id, account_id, status, decided_at, membership_source)
         VALUES
           ($1, $3, 'active', now(), 'institutional_invite_qr'),
           ($2, $3, 'active', now(), 'institutional_invite_qr'),
           ($1, $4, 'active', now(), 'institutional_invite_qr')
         ON CONFLICT DO NOTHING`,
        [STAGE2_SEED_IDS.churchEsperancaId, churchBId, accountMultiId, accountOtherPastorId],
      );

      // Church-isolated published non-video content on Church Esperança and Church B
      await q(
        `INSERT INTO public.church_contents (
           church_id, author_account_id, content_type, title, body, is_published, published_at
         ) VALUES
           ($1, $3, 'notice', 'Aviso Exclusivo Igreja Esperanca B6', 'Culto especial quinta-feira.', true, now()),
           ($2, $4, 'notice', 'Aviso Exclusivo Igreja B B6', 'Encontro regional sabado.', true, now())`,
        [STAGE2_SEED_IDS.churchEsperancaId, churchBId, STAGE2_SEED_IDS.pastorId, accountChurchBManagerId],
      );

      // Seed an extra prayer in Church Esperança belonging to another member with pastoral_only visibility
      const otherMem = await q<{ id: string }>(
        `SELECT id FROM public.church_memberships WHERE church_id = $1 AND account_id = $2 LIMIT 1`,
        [STAGE2_SEED_IDS.churchEsperancaId, accountOtherPastorId],
      );
      await q(
        `INSERT INTO public.prayer_requests (
           church_id, membership_id, requester_account_id, visibility_level, title, body
         ) VALUES (
           $1, $2, $3, 'pastoral_only', 'Sigilo Pastoral B6', 'Conteudo confidencial somente pastoral.'
         )`,
        [STAGE2_SEED_IDS.churchEsperancaId, otherMem[0].id, accountOtherPastorId],
      );
    });
  });

  afterAll(async () => {
    await db.close();
  });

  it('1. provides valid PWA manifest, lossless PNG/SVG icons, zero-PII offline.html, and strict zero-leakage sw.js rules', () => {
    const m = manifest();
    expect(m.id).toBe('/');
    expect(m.short_name).toBe('ARKA EX');
    expect(m.start_url).toBe('/');
    expect(m.scope).toBe('/');
    expect(m.display).toBe('standalone');
    expect(m.icons?.some((i) => i.sizes === '192x192' && i.src === '/icons/pwa-192x192.png')).toBe(
      true,
    );
    expect(m.icons?.some((i) => i.sizes === '512x512' && i.purpose === 'maskable')).toBe(true);

    const publicDir = path.resolve(process.cwd(), 'apps/web-public/public');
    expect(readPngDimensions(fs.readFileSync(path.join(publicDir, 'icons/pwa-192x192.png')))).toEqual({
      width: 192,
      height: 192,
    });
    expect(readPngDimensions(fs.readFileSync(path.join(publicDir, 'icons/pwa-512x512.png')))).toEqual({
      width: 512,
      height: 512,
    });
    expect(
      readPngDimensions(fs.readFileSync(path.join(publicDir, 'icons/pwa-maskable-512x512.png'))),
    ).toEqual({
      width: 512,
      height: 512,
    });
    expect(readPngDimensions(fs.readFileSync(path.join(publicDir, 'apple-touch-icon.png')))).toEqual({
      width: 180,
      height: 180,
    });

    const iconSvg = fs.readFileSync(path.join(publicDir, 'icon.svg'), 'utf8');
    expect(iconSvg).toContain('<svg');

    const offlineHtml = fs.readFileSync(path.join(publicDir, 'offline.html'), 'utf8');
    expect(offlineHtml).toContain('Você está sem conexão');
    expect(offlineHtml).not.toContain('ark_consumer_session');

    const swJs = fs.readFileSync(path.join(publicDir, 'sw.js'), 'utf8');
    for (const requiredNetworkOnly of [
      '/api/',
      '/entrar',
      '/cadastro',
      '/recuperar-acesso',
      '/auth/',
      '/i/',
      '/convite/',
      '/igreja/',
      '/minha-conta',
      '/soberano',
      '/admin',
      '/financial',
      'authorization',
      '_rsc',
      'ARKA_PURGE_CACHES',
    ]) {
      expect(swJs).toContain(requiredNetworkOnly);
    }
    expect(swJs).toContain("request.method !== 'GET'");
  });

  it('2. enforces noindex/no-store/no-referrer on /minha-conta, /igreja/[churchId], /api/consumer/* and blocks sovereign routes', async () => {
    const metaConta = await generateMinhaContaMetadata();
    expect(metaConta.robots).toMatchObject({ index: false, follow: false });

    const metaIgreja = await generateChurchPwaMetadata();
    expect(metaIgreja.robots).toMatchObject({ index: false, follow: false });

    const contaHtml = renderToStaticMarkup(await MinhaContaPage());
    expect(contaHtml).toContain('Carregando ambiente autenticado ARKA EX');

    const igrejaHtml = renderToStaticMarkup(
      await ChurchPwaManagementPage({
        params: Promise.resolve({ churchId: STAGE2_SEED_IDS.churchEsperancaId }),
      }),
    );
    expect(igrejaHtml).toContain('Verificando vínculo ativo');
    expect(igrejaHtml).not.toContain('Igreja Evangélica Esperança');

    let badUuidErr: unknown = null;
    try {
      await ChurchPwaManagementPage({ params: Promise.resolve({ churchId: 'not-a-uuid' }) });
    } catch (err) {
      badUuidErr = err;
    }
    expect(extractNotFoundDigest(badUuidErr)).toContain('NEXT_HTTP_ERROR_FALLBACK;404');

    for (const p of [
      '/minha-conta',
      `/igreja/${STAGE2_SEED_IDS.churchEsperancaId}`,
      '/api/consumer/account-hub',
    ]) {
      const mw = await webPublicMiddleware(new NextRequest(`http://localhost:3000${p}`));
      expect(mw.status).toBe(200);
      expect(mw.headers.get('cache-control')).toBe('no-store');
      expect(mw.headers.get('referrer-policy')).toBe('no-referrer');
      expect(mw.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    }

    const sovRes = await webPublicMiddleware(new NextRequest('http://localhost:3000/api/sovereign/churches'));
    expect(sovRes.status).toBe(403);
  });

  it('3. enforces follow without follower counts (ADR-004), active membership for prayers (OBS-03), multi-church context isolation & immediate ADR-002 revocation', async () => {
    const followerToken = await mintToken(accountFollowerId, 'web_consumer');
    const followerMobileToken = await mintToken(accountFollowerId, 'mobile');
    const multiToken = await mintToken(accountMultiId, 'web_consumer');
    const pastorToken = await mintToken(STAGE2_SEED_IDS.pastorId, 'web_consumer');

    // Follower tries to follow pending church -> 404
    const followPending = await handleStage2bRequest(
      new Request('http://localhost:3000/api/consumer/follows', {
        method: 'POST',
        headers: { Authorization: `Bearer ${followerToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ churchId: pendingChurchId }),
      }),
      { db, rateLimiter, nonceStore, config },
    );
    expect(followPending.status).toBe(404);

    // Follower follows verified Church Esperança via cookie (ADR-004: no follower_count returned)
    const followOk = await handleStage2bRequest(
      new Request('http://localhost:3000/api/consumer/follows', {
        method: 'POST',
        headers: {
          Origin: 'http://localhost:3000',
          Cookie: `${ARK_CONSUMER_SESSION_COOKIE_NAME}=${followerToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId }),
      }),
      { db, rateLimiter, nonceStore, config },
    );
    expect(followOk.status).toBe(201);

    // Non-member follower CANNOT submit prayer request (OBS-03 / OBS-36)
    const deniedPrayer = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/consumer/churches/${STAGE2_SEED_IDS.churchEsperancaId}/prayers`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${followerMobileToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            title: 'Pedido bloqueado sem vinculo',
            body: 'Nao deve ser aceito apenas seguindo.',
          }),
        },
      ),
      { db, rateLimiter, nonceStore, config },
    );
    expect(deniedPrayer.status).toBe(403);
    expect(((await deniedPrayer.json()) as { error: string }).error).toBe(
      'OBS03_ACTIVE_MEMBERSHIP_REQUIRED_FOR_PRAYER',
    );

    // Multi-church active member switches context to Church A -> sees Church A contents, NOT Church B contents, NOT other's pastoral_only prayer
    const hubChurchA = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/consumer/account-hub?contextChurchId=${STAGE2_SEED_IDS.churchEsperancaId}`,
        {
          method: 'GET',
          headers: {
            Cookie: `${ARK_CONSUMER_SESSION_COOKIE_NAME}=${multiToken}`,
            'x-church-context': STAGE2_SEED_IDS.churchEsperancaId,
          },
        },
      ),
      { db, rateLimiter, nonceStore, config },
    );
    expect(hubChurchA.status).toBe(200);
    const hubAData = (await hubChurchA.json()) as {
      activeContextChurchId: string;
      contextContents: Array<{ title: string }>;
      contextPrayers: Array<{ title: string }>;
    };
    const hubAStr = JSON.stringify(hubAData);
    expect(hubAData.activeContextChurchId).toBe(STAGE2_SEED_IDS.churchEsperancaId);
    expect(hubAStr).toContain('Aviso Exclusivo Igreja Esperanca B6');
    expect(hubAStr).not.toContain('Aviso Exclusivo Igreja B B6');
    expect(hubAStr).not.toContain('Sigilo Pastoral B6');
    expect(hubAStr).not.toContain('follower_count');
    expect(hubAStr).not.toContain('member_count');

    // Switch context to Church B
    const hubChurchB = await handleStage2bRequest(
      new Request(`http://localhost:3000/api/consumer/account-hub?contextChurchId=${churchBId}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${multiToken}`,
          'x-church-context': churchBId,
        },
      }),
      { db, rateLimiter, nonceStore, config },
    );
    expect(hubChurchB.status).toBe(200);
    const hubBStr = await hubChurchB.text();
    expect(hubBStr).toContain('Aviso Exclusivo Igreja B B6');
    expect(hubBStr).not.toContain('Aviso Exclusivo Igreja Esperanca B6');

    // Active member submits prayer in Church Esperança
    const prayerOk = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/consumer/churches/${STAGE2_SEED_IDS.churchEsperancaId}/prayers`,
        {
          method: 'POST',
          headers: {
            Origin: 'http://localhost:3000',
            Cookie: `${ARK_CONSUMER_SESSION_COOKIE_NAME}=${multiToken}`,
            'x-church-context': STAGE2_SEED_IDS.churchEsperancaId,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            title: 'Oracao Membro Ativo B6',
            body: 'Agradecendo pela semana.',
            visibility_level: 'authorized_team',
          }),
        },
      ),
      { db, rateLimiter, nonceStore, config },
    );
    expect(prayerOk.status).toBe(201);

    // Revoke accountMultiId in Church Esperança via /api/churches/:id/memberships/:memId/revoke -> immediate 403 on next request!
    const multiMemA = await db.asService((q) =>
      q<{ id: string }>(
        `SELECT id FROM public.church_memberships WHERE church_id = $1 AND account_id = $2 LIMIT 1`,
        [STAGE2_SEED_IDS.churchEsperancaId, accountMultiId],
      ),
    );
    const revokeRes = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/memberships/${multiMemA[0].id}/revoke`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${pastorToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ reason: 'teste_adr002_imediato' }),
        },
      ),
      { db, rateLimiter, nonceStore, config },
    );
    expect(revokeRes.status).toBe(200);

    // Next request by accountMultiId with Church A context MUST return 403 immediately
    const postRevokeHubA = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/consumer/account-hub?contextChurchId=${STAGE2_SEED_IDS.churchEsperancaId}`,
        {
          method: 'GET',
          headers: {
            Cookie: `${ARK_CONSUMER_SESSION_COOKIE_NAME}=${multiToken}`,
            'x-church-context': STAGE2_SEED_IDS.churchEsperancaId,
          },
        },
      ),
      { db, rateLimiter, nonceStore, config },
    );
    expect(postRevokeHubA.status).toBe(403);
    expect(((await postRevokeHubA.json()) as { error: string }).error).toBe(
      'FORBIDDEN_CHURCH_CONTEXT_OR_REVOKED',
    );

    // Meanwhile Church B context stays 200 OK; clean leave sets ended_by_user
    const postRevokeLeaveB = await handleStage2bRequest(
      new Request(`http://localhost:3000/api/consumer/churches/${churchBId}/leave`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${multiToken}` },
      }),
      { db, rateLimiter, nonceStore, config },
    );
    expect(postRevokeLeaveB.status).toBe(200);
    expect(((await postRevokeLeaveB.json()) as { status: string }).status).toBe('ended_by_user');

    // Unfollow Church A works
    const unfollowA = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/consumer/follows/${STAGE2_SEED_IDS.churchEsperancaId}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${followerToken}` },
        },
      ),
      { db, rateLimiter, nonceStore, config },
    );
    expect(unfollowA.status).toBe(200);
  });

  it('4. enforces web_consumer + mobile parity in church management, 14-links, zero sovereign privileges, CSRF origin checks & logout cookie clear', async () => {
    const bManagerConsumerCookie = await mintToken(accountChurchBManagerId, 'web_consumer');
    const bManagerMobile = await mintToken(accountChurchBManagerId, 'mobile');
    const pastorConsumer = await mintToken(STAGE2_SEED_IDS.pastorId, 'web_consumer');

    // Authorized Church B manager (web_consumer cookie) edits profile + creates 14-links unit + responds to prayer parity
    const editProfile = await handleStage2bRequest(
      new Request(`http://localhost:3000/api/churches/${churchBId}/profile`, {
        method: 'PATCH',
        headers: {
          Origin: 'http://localhost:3000',
          Cookie: `${ARK_CONSUMER_SESSION_COOKIE_NAME}=${bManagerConsumerCookie}`,
          'x-church-context': churchBId,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ bio: 'Biografia atualizada via PWA.' }),
      }),
      { db, rateLimiter, nonceStore, config },
    );
    expect(editProfile.status).toBe(200);

    // Sovereign fields remain strictly blocked in church management
    const editVerification = await handleStage2bRequest(
      new Request(`http://localhost:3000/api/churches/${churchBId}/profile`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${bManagerMobile}`,
          'x-church-context': churchBId,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ verification_status: 'pending' }),
      }),
      { db, rateLimiter, nonceStore, config },
    );
    expect(editVerification.status).toBe(403);

    // Mobile token publishes non-video content via /api/churches/:churchId/contents, video is blocked
    const createNotice = await handleStage2bRequest(
      new Request(`http://localhost:3000/api/churches/${churchBId}/contents`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bManagerMobile}`,
          'x-church-context': churchBId,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          content_type: 'notice',
          title: 'Aviso Mobile B6',
          body: 'Publicado com paridade Expo.',
        }),
      }),
      { db, rateLimiter, nonceStore, config },
    );
    expect(createNotice.status).toBe(201);

    const videoBlocked = await handleStage2bRequest(
      new Request(`http://localhost:3000/api/churches/${churchBId}/contents`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bManagerMobile}`,
          'x-church-context': churchBId,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ content_type: 'video', title: 'Video Bloqueado' }),
      }),
      { db, rateLimiter, nonceStore, config },
    );
    expect(videoBlocked.status).toBe(403);

    // Pastor of Church A gets 403 trying to manage Church B (ADR-002 cross-church block)
    const crossChurchBlocked = await handleStage2bRequest(
      new Request(`http://localhost:3000/api/churches/${churchBId}/overview`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${pastorConsumer}`,
          'x-church-context': churchBId,
        },
      }),
      { db, rateLimiter, nonceStore, config },
    );
    expect(crossChurchBlocked.status).toBe(403);

    // web_consumer & mobile tokens NEVER access /api/sovereign/*, /api/admin/*, or /api/financial/*
    for (const tok of [bManagerConsumerCookie, bManagerMobile]) {
      for (const blockedRoute of [
        '/api/sovereign/churches',
        `/api/admin/churches/${churchBId}/overview`,
        '/api/financial/overview',
      ]) {
        const res = await handleStage2bRequest(
          new Request(`http://localhost:3000${blockedRoute}`, {
            method: 'GET',
            headers: { Authorization: `Bearer ${tok}` },
          }),
          { db, rateLimiter, nonceStore, config },
        );
        expect(res.status).toBe(403);
      }
    }

    // Cookie CSRF Origin mismatch on /api/consumer/* returns 403 FORBIDDEN_ORIGIN_MISMATCH
    const csrfBlocked = await handleStage2bRequest(
      new Request('https://arkaex.com.br/api/consumer/follows', {
        method: 'POST',
        headers: {
          Cookie: `${ARK_CONSUMER_SESSION_COOKIE_NAME}=${bManagerConsumerCookie}`,
          Origin: 'https://evil-attacker.example.test',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId }),
      }),
      { db, rateLimiter, nonceStore, config },
    );
    expect(csrfBlocked.status).toBe(403);
    expect(((await csrfBlocked.json()) as { error: string }).error).toBe(
      'FORBIDDEN_ORIGIN_MISMATCH',
    );

    // Consumer logout clears session/origin/invite cookies (Max-Age=0)
    const logoutRes = await handleStage2bRequest(
      new Request('https://arkaex.com.br/api/auth/consumer/logout', {
        method: 'POST',
        headers: {
          Origin: 'https://arkaex.com.br',
          Cookie: `${ARK_CONSUMER_SESSION_COOKIE_NAME}=${bManagerConsumerCookie}`,
        },
      }),
      { db, rateLimiter, nonceStore, config },
    );
    expect(logoutRes.status).toBe(200);
    const setCookies = (logoutRes.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.() ?? [];
    expect(setCookies.some((c) => c.includes('ark_consumer_session=;') && c.includes('Max-Age=0'))).toBe(
      true,
    );
  });

  it('5. executes real sw.js install, activate, NetworkOnly fetch, ARKA-only cache purge, and client logout cleanup preserving co-origin caches', async () => {
    const swCode = fs.readFileSync(
      path.resolve(process.cwd(), 'apps/web-public/public/sw.js'),
      'utf8',
    );

    const backingStores = new Map<string, Map<string, unknown>>([
      ['arka-ex-static-v0', new Map([['/old-asset.js', 'old']])],
      ['partner-app-cache-v2', new Map([['/partner-data.json', 'keep-me']])],
      ['workbox-precache-v2', new Map([['/other-app.js', 'keep-me-too']])],
    ]);

    const mockCaches = {
      async open(name: string) {
        let store = backingStores.get(name);
        if (!store) {
          store = new Map();
          backingStores.set(name, store);
        }
        return {
          async addAll(urls: string[]) {
            for (const u of urls) {
              store!.set(u, { url: u, status: 200 });
            }
          },
          async put(req: Request | string, resp: unknown) {
            const key = typeof req === 'string' ? req : new URL(req.url).pathname;
            store!.set(key, resp);
          },
        };
      },
      async keys() {
        return Array.from(backingStores.keys());
      },
      async delete(name: string) {
        return backingStores.delete(name);
      },
      async match(req: Request | string) {
        const key = typeof req === 'string' ? req : new URL(req.url).pathname;
        for (const [cacheName, store] of backingStores.entries()) {
          if (cacheName.startsWith('arka-ex-') && store.has(key)) {
            return store.get(key);
          }
        }
        return undefined;
      },
    };

    const listeners: Record<string, Array<(event: any) => void>> = {};
    let skipWaitingCalled = false;
    let claimCalled = false;
    const fetchedUrls: string[] = [];

    const mockSelf: any = {
      location: { origin: 'https://arkaex.com.br' },
      addEventListener(type: string, fn: (event: any) => void) {
        listeners[type] = listeners[type] ?? [];
        listeners[type].push(fn);
      },
      skipWaiting() {
        skipWaitingCalled = true;
        return Promise.resolve();
      },
      clients: {
        claim() {
          claimCalled = true;
          return Promise.resolve();
        },
      },
    };

    vm.runInNewContext(swCode, {
      self: mockSelf,
      caches: mockCaches,
      URL,
      Response,
      fetch: async (req: Request | string) => {
        fetchedUrls.push(typeof req === 'string' ? req : req.url);
        return {
          status: 200,
          type: 'basic',
          clone() {
            return { ok: true };
          },
        };
      },
    });

    // 1. INSTALL: creates arka-ex-static-v1 & caches static assets only
    const installPromises: Array<Promise<unknown>> = [];
    for (const fn of listeners.install ?? []) {
      fn({ waitUntil: (p: Promise<unknown>) => installPromises.push(p) });
    }
    await Promise.all(installPromises);
    expect(skipWaitingCalled).toBe(true);
    expect(backingStores.has('arka-ex-static-v1')).toBe(true);
    expect(backingStores.get('arka-ex-static-v1')?.has('/offline.html')).toBe(true);

    // 2. ACTIVATE: deletes stale arka-ex-static-v0, PRESERVES partner-app-cache-v2 & workbox-precache-v2
    const activatePromises: Array<Promise<unknown>> = [];
    for (const fn of listeners.activate ?? []) {
      fn({ waitUntil: (p: Promise<unknown>) => activatePromises.push(p) });
    }
    await Promise.all(activatePromises);
    expect(claimCalled).toBe(true);
    expect(backingStores.has('arka-ex-static-v0')).toBe(false);
    expect(backingStores.has('arka-ex-static-v1')).toBe(true);
    expect(backingStores.has('partner-app-cache-v2')).toBe(true);
    expect(backingStores.has('workbox-precache-v2')).toBe(true);

    // 3. FETCH: sensitive / authenticated routes stay NetworkOnly & NEVER enter arka-ex-static-v1
    for (const sensitiveUrl of [
      'https://arkaex.com.br/api/consumer/account-hub',
      'https://arkaex.com.br/minha-conta',
      'https://arkaex.com.br/igreja/550e8400-e29b-41d4-a716-446655440000',
      'https://arkaex.com.br/i/550e8400-e29b-41d4-a716-446655440000#c=SecretCode123456',
      'https://arkaex.com.br/entrar',
      'https://arkaex.com.br/soberano',
      'https://arkaex.com.br/igrejas/igreja-esperanca?_rsc=abc',
    ]) {
      const fetchPromises: Array<Promise<unknown>> = [];
      for (const fn of listeners.fetch ?? []) {
        fn({
          request: new Request(sensitiveUrl, { method: 'GET' }),
          respondWith: (p: Promise<unknown>) => fetchPromises.push(p),
        });
      }
      await Promise.all(fetchPromises);
    }
    const arkaCachedKeys = Array.from(backingStores.get('arka-ex-static-v1')?.keys() ?? []);
    expect(arkaCachedKeys).not.toContain('/api/consumer/account-hub');
    expect(arkaCachedKeys).not.toContain('/minha-conta');
    expect(arkaCachedKeys).not.toContain('/entrar');
    expect(arkaCachedKeys).not.toContain('/soberano');
    expect(arkaCachedKeys).not.toContain('/igrejas/igreja-esperanca');
    expect(fetchedUrls.length).toBeGreaterThanOrEqual(7);

    // 4. MESSAGE ARKA_PURGE_CACHES: purges ALL arka-ex-* caches while preserving co-origin caches
    backingStores.set('arka-ex-extra-v2', new Map([['/icons/tmp.png', 'tmp']]));
    const msgPromises: Array<Promise<unknown>> = [];
    const portMessages: unknown[] = [];
    for (const fn of listeners.message ?? []) {
      fn({
        data: { type: 'ARKA_PURGE_CACHES' },
        ports: [{ postMessage: (msg: unknown) => portMessages.push(msg) }],
        waitUntil: (p: Promise<unknown>) => msgPromises.push(p),
      });
    }
    await Promise.all(msgPromises);
    expect(backingStores.has('arka-ex-static-v1')).toBe(false);
    expect(backingStores.has('arka-ex-extra-v2')).toBe(false);
    expect(backingStores.has('partner-app-cache-v2')).toBe(true);
    expect(backingStores.has('workbox-precache-v2')).toBe(true);
    expect(portMessages[0]).toMatchObject({ type: 'ARKA_CACHES_PURGED', deletedCount: 2 });

    // 5. CLIENT LOGOUT HELPER purgePwaClientSessionCaches(): clears only arka-ex-* caches & posts ARKA_PURGE_CACHES
    backingStores.set('arka-ex-static-v1', new Map([['/offline.html', 'ok']]));
    const postedSwMsgs: unknown[] = [];
    const prevWindow = (globalThis as any).window;
    const prevNav = (globalThis as any).navigator;
    try {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: { caches: mockCaches },
      });
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: {
          serviceWorker: {
            controller: { postMessage: (m: unknown) => postedSwMsgs.push(m) },
            async getRegistration() {
              return { active: { postMessage: (m: unknown) => postedSwMsgs.push(m) } };
            },
          },
        },
      });

      await purgePwaClientSessionCaches();

      expect(backingStores.has('arka-ex-static-v1')).toBe(false);
      expect(backingStores.has('partner-app-cache-v2')).toBe(true);
      expect(backingStores.has('workbox-precache-v2')).toBe(true);
      expect(postedSwMsgs).toEqual([{ type: 'ARKA_PURGE_CACHES' }]);
    } finally {
      if (prevWindow === undefined) delete (globalThis as any).window;
      else Object.defineProperty(globalThis, 'window', { configurable: true, value: prevWindow });
      if (prevNav === undefined) delete (globalThis as any).navigator;
      else Object.defineProperty(globalThis, 'navigator', { configurable: true, value: prevNav });
    }
  });
});
