import { existsSync, readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { resolve } from 'node:path';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createStage2App } from '../../server.ts';
import { GET as webPublicApiGet, POST as webPublicApiPost } from '../../apps/web-public/src/app/api/[...path]/route.ts';
import { middleware as webPublicMiddleware } from '../../apps/web-public/src/middleware.ts';
import { getSharedStage2Db, STAGE2_SEED_IDS } from '../../src/server/stage2/db.ts';
import { getStage2RuntimeConfig } from '../../src/server/stage2/crypto.ts';
import { signHs256Jwt } from '../../supabase/functions/_shared/security.ts';
import expoAppConfig from '../../apps/mobile/app.config.ts';

vi.mock('../../apps/mobile/node_modules/expo-secure-store/build/SecureStore.js', () => ({
  getItemAsync: vi.fn(async () => {
    throw new Error('SecureStore unavailable in current runtime');
  }),
  setItemAsync: vi.fn(async () => {
    throw new Error('SecureStore unavailable in current runtime');
  }),
  deleteItemAsync: vi.fn(async () => {
    throw new Error('SecureStore unavailable in current runtime');
  }),
}));

import {
  clearPersistedSession,
  loadPersistedSession,
  savePersistedActiveChurch,
  savePersistedSession,
} from '../../apps/mobile/src/core/sessionStorage.ts';

describe('Etapa 3 — Roteador Runtime Real, Catch-all Next, Fallback SecureStore e Compatibilidade APK', () => {
  let httpServer: Server | null = null;
  let baseUrl = '';

  beforeAll(async () => {
    process.env.ARKA_CONSUMER_AUTH_MODE = 'isolated_pglite';
    process.env.ARKA_INVITE_HMAC_PEPPER = 'stage3_http_runtime_pepper_00112233445566';
    process.env.ARKA_AUTH_STATE_SECRET = 'stage3_http_runtime_state_secret_6655443322';
    const app = await createStage2App();
    await new Promise<void>((resolvePromise) => {
      httpServer = app.listen(0, '127.0.0.1', () => resolvePromise());
    });
    const addr = httpServer!.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Expected ephemeral TCP port');
    }
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    if (httpServer) {
      await new Promise<void>((resolvePromise) => {
        httpServer!.close(() => resolvePromise());
      });
    }
  });

  it('1. dispatches /api/stage3/* through real HTTP server.ts, enforces CSRF Origin, portfolio DELETE RLS, and 14-links governance', async () => {
    // Search verified churches via real Express HTTP server
    const searchRes = await fetch(`${baseUrl}/api/stage3/search?q=Esperan%C3%A7a&filter=igrejas`);
    expect(searchRes.status).toBe(200);
    const searchJson = (await searchRes.json()) as {
      churches: Array<{ id: string; name: string; slug: string }>;
    };
    expect(searchJson.churches.some((c) => c.slug === 'igreja-esperanca')).toBe(true);

    // OBS-20: Orações filter remains blocked over real HTTP
    const prayerBlocked = await fetch(`${baseUrl}/api/stage3/search?filter=Oracoes`);
    expect(prayerBlocked.status).toBe(403);

    // CSRF Origin vs Host mismatch blocked before /api/stage3/* execution
    const csrfBlocked = await fetch(`${baseUrl}/api/stage3/artist-space`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        cookie: 'ark_consumer_session=dummy',
        origin: 'https://evil-attacker.example',
      },
      body: JSON.stringify({ stageName: 'Hack' }),
    });
    expect(csrfBlocked.status).toBe(403);
    expect((await csrfBlocked.json()).error).toBe('FORBIDDEN_ORIGIN_MISMATCH');

    // Signup mobile artist via HTTP
    const artistSignup = await fetch(`${baseUrl}/api/auth/consumer/signup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'artista.http.e3@arka.test',
        password: 'SenhaForte!2026',
        displayName: 'Ministério Som Vivo',
        clientChannel: 'mobile',
        requireEmailVerification: false,
      }),
    });
    expect(artistSignup.status).toBe(201);
    const artistToken = ((await artistSignup.json()) as { accessToken: string }).accessToken;
    expect(artistToken).toBeTruthy();

    // Upsert artist profile with publicProfessionalContacts
    const upsertRes = await fetch(`${baseUrl}/api/stage3/artist-space`, {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${artistToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        stageName: 'Ministério Som Vivo',
        bio: 'Louvor congregacional pré-mídia',
        genres: ['Louvor'],
        publicProfessionalContacts: { bookingEmail: 'agenda@somvivo.org' },
      }),
    });
    expect(upsertRes.status).toBe(200);
    const artistId = ((await upsertRes.json()) as { artist: { id: string } }).artist.id;

    // Add portfolio item and verify delete + cross-account RLS isolation
    const addItemRes = await fetch(`${baseUrl}/api/stage3/artist-space/portfolio`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${artistToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        itemType: 'release',
        title: 'Single Graça Viva',
        description: 'Lançamento declarativo',
      }),
    });
    expect(addItemRes.status).toBe(201);
    const itemId = ((await addItemRes.json()) as { item: { id: string } }).item.id;

    // Another mobile user tries to delete the artist's portfolio item -> 404 under RLS
    const otherSignup = await fetch(`${baseUrl}/api/auth/consumer/signup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'outro.mobile.e3@arka.test',
        password: 'SenhaForte!2026',
        displayName: 'Outro Usuário',
        clientChannel: 'mobile',
        requireEmailVerification: false,
      }),
    });
    const otherToken = ((await otherSignup.json()) as { accessToken: string }).accessToken;
    const crossDeleteRes = await fetch(`${baseUrl}/api/stage3/artist-space/portfolio/${itemId}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${otherToken}` },
    });
    expect(crossDeleteRes.status).toBe(404);

    // Owner soft-deletes portfolio item -> 200 and item disappears from public showcase
    const ownDeleteRes = await fetch(`${baseUrl}/api/stage3/artist-space/portfolio/${itemId}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${artistToken}` },
    });
    expect(ownDeleteRes.status).toBe(200);

    const publicArtistRes = await fetch(`${baseUrl}/api/stage3/artists/${artistId}`);
    expect(publicArtistRes.status).toBe(200);
    const publicArtistJson = (await publicArtistRes.json()) as { portfolioItems: unknown[] };
    expect(publicArtistJson.portfolioItems).toHaveLength(0);

    // Pastor with mobile capability operates 14-links governance + QR SVG endpoint over HTTP
    const config = getStage2RuntimeConfig();
    const pastorMobileJwt = await signHs256Jwt(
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

    const govRes = await fetch(
      `${baseUrl}/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/governance`,
      {
        headers: {
          authorization: `Bearer ${pastorMobileJwt}`,
          'x-church-context': STAGE2_SEED_IDS.churchEsperancaId,
        },
      },
    );
    expect(govRes.status).toBe(200);

    const roleRes = await fetch(
      `${baseUrl}/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/roles`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${pastorMobileJwt}`,
          'x-church-context': STAGE2_SEED_IDS.churchEsperancaId,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          code: 'recepcao_mobile_e3',
          name: 'Recepção Mobile',
          resource_code: 'church_contents',
          permission_code: 'manage_contents',
          action_code: 'create',
          allowed_data_tier: 'authorized_team',
        }),
      },
    );
    expect(roleRes.status).toBe(201);

    // Non-member mobile token rejected by 14 links
    const nonMemberGov = await fetch(
      `${baseUrl}/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/governance`,
      {
        headers: {
          authorization: `Bearer ${otherToken}`,
          'x-church-context': STAGE2_SEED_IDS.churchEsperancaId,
        },
      },
    );
    expect(nonMemberGov.status).toBe(403);
  });

  it('2. wires apps/web-public catch-all route to handleStage3MobileRequest with security headers in middleware', async () => {
    // Ensure shared DB singleton is warm
    await getSharedStage2Db();

    const searchReq = new NextRequest('https://arkaex.com.br/api/stage3/search?q=Esperan%C3%A7a&filter=igrejas');
    const searchRes = await webPublicApiGet(searchReq);
    expect(searchRes.status).toBe(200);
    const payload = (await searchRes.json()) as { churches: Array<{ slug: string }> };
    expect(payload.churches.some((c) => c.slug === 'igreja-esperanca')).toBe(true);

    // Sovereign remains blocked 403 on public web catch-all
    const sovReq = new NextRequest('https://arkaex.com.br/api/sovereign/overview');
    const sovRes = await webPublicApiPost(sovReq);
    expect(sovRes.status).toBe(403);

    // Middleware applies no-referrer, no-store, noindex on /api/stage3/*
    const mwRes = await webPublicMiddleware(new NextRequest('https://arkaex.com.br/api/stage3/search'));
    expect(mwRes.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(mwRes.headers.get('Cache-Control')).toBe('no-store');
    expect(mwRes.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
  });

  it('3. handles SecureStore unavailability with volatile memory fallback and blocks invite secret persistence', async () => {
    await savePersistedSession('jwt-mobile-e3-token', STAGE2_SEED_IDS.churchEsperancaId);
    const loaded = await loadPersistedSession();
    expect(loaded).toEqual({
      accessToken: 'jwt-mobile-e3-token',
      activeChurchId: STAGE2_SEED_IDS.churchEsperancaId,
    });

    await savePersistedActiveChurch(null);
    const afterClearChurch = await loadPersistedSession();
    expect(afterClearChurch).toEqual({
      accessToken: 'jwt-mobile-e3-token',
      activeChurchId: null,
    });

    await expect(
      savePersistedSession('https://arkaex.com.br/i/123#c=SECRET_RAW_CODE', null),
    ).rejects.toThrow('FORBIDDEN_INVITE_SECRET_PERSISTENCE');

    await clearPersistedSession();
    expect(await loadPersistedSession()).toBeNull();
  });

  it('4. validates Expo SDK 52 native entrypoint, Android permissions, tsconfig completeness, and APK profiles', () => {
    const mobilePkg = JSON.parse(
      readFileSync(resolve(process.cwd(), 'apps/mobile/package.json'), 'utf-8'),
    ) as {
      main: string;
      dependencies: Record<string, string>;
    };
    expect(mobilePkg.main).toBe('index.ts');
    expect(mobilePkg.dependencies['expo-asset']).toBeTruthy();
    expect(existsSync(resolve(process.cwd(), 'apps/mobile/index.ts'))).toBe(true);
    const indexSrc = readFileSync(resolve(process.cwd(), 'apps/mobile/index.ts'), 'utf-8');
    expect(indexSrc).toContain('registerRootComponent(App)');

    const tsconfig = JSON.parse(
      readFileSync(resolve(process.cwd(), 'apps/mobile/tsconfig.json'), 'utf-8'),
    ) as {
      include?: string[];
      exclude?: string[];
    };
    expect(tsconfig.exclude).toBeUndefined();
    expect(tsconfig.include).toContain('index.ts');
    expect(tsconfig.include).toContain('App.tsx');

    const easJson = JSON.parse(
      readFileSync(resolve(process.cwd(), 'apps/mobile/eas.json'), 'utf-8'),
    ) as {
      build: {
        development: { android: { buildType: string }; developmentClient: boolean };
        preview: { android: { buildType: string }; distribution: string };
      };
    };
    expect(easJson.build.development.android.buildType).toBe('apk');
    expect(easJson.build.development.developmentClient).toBe(true);
    expect(easJson.build.preview.android.buildType).toBe('apk');
    expect(easJson.build.preview.distribution).toBe('internal');

    // expo-camera disables unneeded audio recording permission on Android
    const camPlugin = expoAppConfig.plugins.find(
      (p) => Array.isArray(p) && p[0] === 'expo-camera',
    ) as readonly [string, Record<string, unknown>] | undefined;
    expect(camPlugin?.[1]?.microphonePermission).toBe(false);
    expect(camPlugin?.[1]?.recordAudioAndroid).toBe(false);
    expect(expoAppConfig.android.package).toBe('br.com.arkaex.app');
    expect(expoAppConfig.extra.canonicalPublicOrigin).toBe('https://arkaex.com.br');
    expect(expoAppConfig.extra.videoModulesEnabled).toBe(false);
    expect(expoAppConfig.extra.financialModulesEnabled).toBe(false);
    expect(expoAppConfig.extra.adSdkEnabled).toBe(false);
  });
});
