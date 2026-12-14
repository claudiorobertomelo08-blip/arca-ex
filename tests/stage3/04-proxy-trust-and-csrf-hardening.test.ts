import http from 'node:http';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStage2App } from '../../server.ts';
import { getStage2RuntimeConfig } from '../../src/server/stage2/crypto.ts';
import { getSharedStage2Db, STAGE2_SEED_IDS } from '../../src/server/stage2/db.ts';
import { handleStage2AdminRequest } from '../../src/server/stage2/router.ts';
import {
  ARK_CONSUMER_SESSION_COOKIE_NAME,
  handleStage2bRequest,
} from '../../src/server/stage2b/router.ts';
import { handleStage3MobileRequest } from '../../src/server/stage3/router.ts';
import {
  assertTrustedProxyConfig,
  isTrustedHttpsRequest,
  isTrustedProxyEnabled,
} from '../../src/server/shared/requestSecurity.ts';
import { ArkaMobileClient } from '../../apps/mobile/src/core/mobileClient.ts';
import {
  InviteStateNonceStore,
  SlidingWindowRateLimiter,
  signHs256Jwt,
} from '../../supabase/functions/_shared/security.ts';

function sendRawHttpRequest(
  port: number,
  options: {
    method: string;
    path: string;
    headers?: Record<string, string>;
    body?: string;
  },
): Promise<{ status: number; headers: http.IncomingHttpHeaders; bodyText: string }> {
  return new Promise((resolve, reject) => {
    const reqHeaders: Record<string, string> = { ...(options.headers ?? {}) };
    if (options.body !== undefined) {
      reqHeaders['Content-Length'] = String(Buffer.byteLength(options.body, 'utf8'));
    }
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        method: options.method,
        path: options.path,
        headers: reqHeaders,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            bodyText: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.on('error', reject);
    if (options.body !== undefined) {
      req.write(options.body);
    }
    req.end();
  });
}

describe('Etapa 3 — Hardening de Confiança em Proxy (x-forwarded-host) e CSRF em Mutações Autenticadas por Cookie', () => {
  let defaultServer: Server | null = null;
  let defaultPort = 0;
  let trustedProxyServer: Server | null = null;
  let trustedProxyPort = 0;

  let webConsumerToken = '';
  let mobileToken = '';
  let adminToken = '';

  const rateLimiter = new SlidingWindowRateLimiter();
  const nonceStore = new InviteStateNonceStore();

  beforeAll(async () => {
    process.env.ARKA_CONSUMER_AUTH_MODE = 'isolated_pglite';
    process.env.ARKA_INVITE_HMAC_PEPPER = 'stage3_csrf_hardening_pepper_0123456789';
    process.env.ARKA_AUTH_STATE_SECRET = 'stage3_csrf_hardening_state_secret_987654';
    delete process.env.ARKA_TRUST_PROXY;
    delete process.env.ARKA_TRUSTED_HOSTS;

    const db = await getSharedStage2Db();
    const config = getStage2RuntimeConfig();

    const consumerId = '33330000-0000-4000-8000-000000000044';
    const consumerEmail = 'csrf.hardening@arka.test';
    await db.asService(async (q) => {
      await q(
        `INSERT INTO auth.users (id, email, email_confirmed_at, raw_app_meta_data)
         VALUES ($1, $2, now(), '{"provider":"email","providers":["email"]}'::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [consumerId, consumerEmail],
      );
      await q(
        `INSERT INTO auth.identities (user_id, provider, provider_id, identity_data)
         VALUES ($1, 'email', $2, $3::jsonb)
         ON CONFLICT (user_id, provider) DO NOTHING`,
        [consumerId, `email:${consumerId}`, JSON.stringify({ email: consumerEmail, email_verified: true })],
      );
      await q(
        `INSERT INTO public.public_profiles (account_id, display_name)
         VALUES ($1, 'Usuário Hardening')
         ON CONFLICT (account_id) DO NOTHING`,
        [consumerId],
      );
    });

    const exp = Math.floor(Date.now() / 1000) + 3600;
    webConsumerToken = await signHs256Jwt(
      {
        sub: consumerId,
        iss: config.jwtConfig.issuer,
        aud: config.jwtConfig.webConsumerAudience!,
        exp,
        capability: 'web_consumer',
        aal: 'aal1',
        email_verified: true,
      },
      config.jwtSecret,
    );
    mobileToken = await signHs256Jwt(
      {
        sub: consumerId,
        iss: config.jwtConfig.issuer,
        aud: config.jwtConfig.mobileAudience,
        exp,
        capability: 'mobile',
        aal: 'aal1',
        email_verified: true,
      },
      config.jwtSecret,
    );
    adminToken = await signHs256Jwt(
      {
        sub: STAGE2_SEED_IDS.sovereignId,
        iss: config.jwtConfig.issuer,
        aud: config.jwtConfig.adminAudience,
        exp,
        capability: 'web_admin',
        aal: 'aal2',
        email_verified: true,
      },
      config.jwtSecret,
    );

    const defaultApp = await createStage2App();
    await new Promise<void>((resolve) => {
      defaultServer = defaultApp.listen(0, '127.0.0.1', () => resolve());
    });
    const addr1 = defaultServer!.address();
    if (!addr1 || typeof addr1 === 'string') throw new Error('Expected TCP port 1');
    defaultPort = addr1.port;

    const trustedApp = await createStage2App({
      trustProxy: true,
      trustedHosts: ['arkaex.com.br'],
    });
    await new Promise<void>((resolve) => {
      trustedProxyServer = trustedApp.listen(0, '127.0.0.1', () => resolve());
    });
    const addr2 = trustedProxyServer!.address();
    if (!addr2 || typeof addr2 === 'string') throw new Error('Expected TCP port 2');
    trustedProxyPort = addr2.port;
  });

  afterAll(async () => {
    if (defaultServer) {
      await new Promise<void>((resolve) => defaultServer!.close(() => resolve()));
    }
    if (trustedProxyServer) {
      await new Promise<void>((resolve) => trustedProxyServer!.close(() => resolve()));
    }
  });

  it('1. rejeita manipulação direta de X-Forwarded-Host / X-Forwarded-Proto no Express, Stage 2, 2B e 3', async () => {
    const cookieHeader = `${ARK_CONSUMER_SESSION_COOKIE_NAME}=${webConsumerToken}`;

    // A) Direct Express HTTP request attempting X-Forwarded-Host spoofing to match evil Origin
    const spoofExpressStage2b = await sendRawHttpRequest(defaultPort, {
      method: 'POST',
      path: '/api/consumer/follows',
      headers: {
        Host: 'arkaex.com.br',
        'X-Forwarded-Host': 'evil-proxy.example.test',
        'X-Forwarded-Proto': 'https',
        Origin: 'https://evil-proxy.example.test',
        Cookie: cookieHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId }),
    });
    expect(spoofExpressStage2b.status).toBe(403);
    expect(JSON.parse(spoofExpressStage2b.bodyText)).toMatchObject({
      error: 'FORBIDDEN_ORIGIN_MISMATCH',
    });

    // B) Spoofed X-Forwarded-Host on Stage 3 endpoint via Express
    const spoofExpressStage3 = await sendRawHttpRequest(defaultPort, {
      method: 'PUT',
      path: '/api/stage3/account/profile',
      headers: {
        Host: 'arkaex.com.br',
        'X-Forwarded-Host': 'evil-proxy.example.test',
        Origin: 'https://evil-proxy.example.test',
        Cookie: cookieHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ displayName: 'Spoof Attempt' }),
    });
    expect(spoofExpressStage3.status).toBe(403);
    expect(JSON.parse(spoofExpressStage3.bodyText)).toMatchObject({
      error: 'FORBIDDEN_ORIGIN_MISMATCH',
    });

    // C) Direct router calls (Stage 2 Admin, Stage 2B, Stage 3) ALSO ignore untrusted X-Forwarded-Host
    const db = await getSharedStage2Db();
    const config = getStage2RuntimeConfig();

    const adminSpoof = await handleStage2AdminRequest(
      new Request('https://arkaex.com.br/api/admin/users/fake/suspend', {
        method: 'POST',
        headers: {
          Host: 'admin.arkaex.com.br',
          'X-Forwarded-Host': 'evil-proxy.example.test',
          Origin: 'https://evil-proxy.example.test',
          Authorization: `Bearer ${adminToken}`,
          Cookie: 'ark_admin_ctx=dummy',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      }),
      { db, rateLimiter, config },
    );
    expect(adminSpoof.status).toBe(403);
    expect(await adminSpoof.json()).toMatchObject({ error: 'FORBIDDEN_ORIGIN_MISMATCH' });

    const stage2bSpoof = await handleStage2bRequest(
      new Request('https://arkaex.com.br/api/consumer/follows', {
        method: 'POST',
        headers: {
          Host: 'arkaex.com.br',
          'X-Forwarded-Host': 'evil-proxy.example.test',
          Origin: 'https://evil-proxy.example.test',
          Cookie: cookieHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId }),
      }),
      { db, rateLimiter, nonceStore, config },
    );
    expect(stage2bSpoof.status).toBe(403);
    expect(await stage2bSpoof.json()).toMatchObject({ error: 'FORBIDDEN_ORIGIN_MISMATCH' });

    const stage3Spoof = await handleStage3MobileRequest(
      new Request('https://arkaex.com.br/api/stage3/account/close', {
        method: 'POST',
        headers: {
          Host: 'arkaex.com.br',
          'X-Forwarded-Host': 'evil-proxy.example.test',
          Origin: 'https://evil-proxy.example.test',
          Cookie: cookieHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ confirm: true }),
      }),
      { db, rateLimiter, nonceStore, config },
    );
    expect(stage3Spoof.status).toBe(403);
    expect(await stage3Spoof.json()).toMatchObject({ error: 'FORBIDDEN_ORIGIN_MISMATCH' });

    // D) Malformed Host header (comma injection / credentials) fails closed with 400
    const badHostRes = await sendRawHttpRequest(defaultPort, {
      method: 'GET',
      path: '/api/health',
      headers: {
        Host: 'arkaex.com.br, evil.example.test',
      },
    });
    expect(badHostRes.status).toBe(400);
    expect(JSON.parse(badHostRes.bodyText)).toMatchObject({ error: 'INVALID_HOST_HEADER' });

    // E) Spoofed X-Forwarded-Proto: https on insecure HTTP does NOT mark cookie as Secure when untrusted
    const untrustedProtoRes = await sendRawHttpRequest(defaultPort, {
      method: 'POST',
      path: '/api/auth/consumer/origin',
      headers: {
        Host: `127.0.0.1:${defaultPort}`,
        'X-Forwarded-Proto': 'https',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ origin: '/igrejas/igreja-esperanca' }),
    });
    expect(untrustedProtoRes.status).toBe(200);
    const setCookiesUntrusted = untrustedProtoRes.headers['set-cookie'] ?? [];
    expect(setCookiesUntrusted.join('; ')).not.toContain('Secure');
  });

  it('2. valida allowlist e formato estrito de proxy quando trustProxy está habilitado', async () => {
    const cookieHeader = `${ARK_CONSUMER_SESSION_COOKIE_NAME}=${webConsumerToken}`;

    // Multi-host comma-chained X-Forwarded-Host rejected 403 even behind trusted proxy
    const multiXfhRes = await sendRawHttpRequest(trustedProxyPort, {
      method: 'POST',
      path: '/api/consumer/follows',
      headers: {
        Host: 'internal-upstream:3000',
        'X-Forwarded-Host': 'arkaex.com.br, evil.example.test',
        'X-Forwarded-Proto': 'https',
        Origin: 'https://arkaex.com.br',
        Cookie: cookieHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId }),
    });
    expect(multiXfhRes.status).toBe(403);
    expect(JSON.parse(multiXfhRes.bodyText)).toMatchObject({
      error: 'FORBIDDEN_INVALID_FORWARDED_HOST',
    });

    // Unapproved X-Forwarded-Host rejected 403 against trustedHosts allowlist
    const unapprovedXfhRes = await sendRawHttpRequest(trustedProxyPort, {
      method: 'POST',
      path: '/api/consumer/follows',
      headers: {
        Host: 'internal-upstream:3000',
        'X-Forwarded-Host': 'attacker.example.test',
        'X-Forwarded-Proto': 'https',
        Origin: 'https://attacker.example.test',
        Cookie: cookieHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId }),
    });
    expect(unapprovedXfhRes.status).toBe(403);
    expect(JSON.parse(unapprovedXfhRes.bodyText)).toMatchObject({
      error: 'FORBIDDEN_INVALID_FORWARDED_HOST',
    });

    // Invalid X-Forwarded-Proto rejected 403
    const invalidXfpRes = await sendRawHttpRequest(trustedProxyPort, {
      method: 'POST',
      path: '/api/consumer/follows',
      headers: {
        Host: 'internal-upstream:3000',
        'X-Forwarded-Host': 'arkaex.com.br',
        'X-Forwarded-Proto': 'ftp',
        Origin: 'https://arkaex.com.br',
        Cookie: cookieHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId }),
    });
    expect(invalidXfpRes.status).toBe(403);
    expect(JSON.parse(invalidXfpRes.bodyText)).toMatchObject({
      error: 'FORBIDDEN_INVALID_FORWARDED_PROTO',
    });

    // Clean trusted proxy header + HTTPS + matching Origin succeeds cleanly
    const validTrustedRes = await sendRawHttpRequest(trustedProxyPort, {
      method: 'POST',
      path: '/api/consumer/follows',
      headers: {
        Host: 'internal-upstream:3000',
        'X-Forwarded-Host': 'arkaex.com.br',
        'X-Forwarded-Proto': 'https',
        Origin: 'https://arkaex.com.br',
        Cookie: cookieHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId }),
    });
    expect(validTrustedRes.status).toBe(201);
  });

  it('3. bloqueia mutações autenticadas por cookie sem Origin, com Origin: null, Sec-Fetch-Site: cross-site ou Referer inválido', async () => {
    const db = await getSharedStage2Db();
    const config = getStage2RuntimeConfig();
    const cookieHeader = `${ARK_CONSUMER_SESSION_COOKIE_NAME}=${webConsumerToken}`;

    // A) Missing BOTH Origin and Referer on cookie-authenticated POST/PATCH/PUT/DELETE -> 403 FORBIDDEN_MISSING_ORIGIN
    for (const target of [
      { method: 'POST', path: '/api/consumer/follows' },
      { method: 'DELETE', path: `/api/consumer/follows/${STAGE2_SEED_IDS.churchEsperancaId}` },
      { method: 'PUT', path: '/api/stage3/account/profile' },
      { method: 'PATCH', path: '/api/stage3/notifications/00000000-0000-4000-8000-000000000001' },
    ]) {
      const missingRes = await sendRawHttpRequest(defaultPort, {
        method: target.method,
        path: target.path,
        headers: {
          Host: 'arkaex.com.br',
          Cookie: cookieHeader,
          ...(target.method === 'DELETE' ? {} : { 'Content-Type': 'application/json' }),
        },
        body:
          target.method === 'DELETE'
            ? undefined
            : JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId, displayName: 'NoOrigin' }),
      });
      expect(missingRes.status, `${target.method} ${target.path}`).toBe(403);
      expect(JSON.parse(missingRes.bodyText)).toMatchObject({
        error: 'FORBIDDEN_MISSING_ORIGIN',
      });
    }

    // Also on Stage 2 Admin router without Origin/Referer
    const adminMissingOrigin = await handleStage2AdminRequest(
      new Request('https://admin.arkaex.com.br/api/admin/users/fake/suspend', {
        method: 'POST',
        headers: {
          Host: 'admin.arkaex.com.br',
          Authorization: `Bearer ${adminToken}`,
          Cookie: 'ark_admin_ctx=dummy',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      }),
      { db, rateLimiter, config },
    );
    expect(adminMissingOrigin.status).toBe(403);
    expect(await adminMissingOrigin.json()).toMatchObject({ error: 'FORBIDDEN_MISSING_ORIGIN' });

    // B) Origin: null (sandboxed iframe / privacy-redirected form post) -> 403 FORBIDDEN_INVALID_ORIGIN
    const nullOriginRes = await sendRawHttpRequest(defaultPort, {
      method: 'POST',
      path: '/api/consumer/follows',
      headers: {
        Host: 'arkaex.com.br',
        Origin: 'null',
        Cookie: cookieHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId }),
    });
    expect(nullOriginRes.status).toBe(403);
    expect(JSON.parse(nullOriginRes.bodyText)).toMatchObject({
      error: 'FORBIDDEN_INVALID_ORIGIN',
    });

    // C) Sec-Fetch-Site: cross-site rejected 403 even without Origin or with matching header
    const secFetchCrossRes = await sendRawHttpRequest(defaultPort, {
      method: 'POST',
      path: '/api/consumer/follows',
      headers: {
        Host: 'arkaex.com.br',
        'Sec-Fetch-Site': 'cross-site',
        Origin: 'https://arkaex.com.br',
        Cookie: cookieHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId }),
    });
    expect(secFetchCrossRes.status).toBe(403);
    expect(JSON.parse(secFetchCrossRes.bodyText)).toMatchObject({
      error: 'FORBIDDEN_CROSS_SITE_REQUEST',
    });

    // D) Missing Origin + mismatched cross-site Referer -> 403 FORBIDDEN_ORIGIN_MISMATCH
    const badRefererRes = await sendRawHttpRequest(defaultPort, {
      method: 'POST',
      path: '/api/consumer/follows',
      headers: {
        Host: 'arkaex.com.br',
        Referer: 'https://evil.example.test/form',
        Cookie: cookieHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId }),
    });
    expect(badRefererRes.status).toBe(403);
    expect(JSON.parse(badRefererRes.bodyText)).toMatchObject({
      error: 'FORBIDDEN_ORIGIN_MISMATCH',
    });

    // E) Missing Origin + HTTP downgrade Referer when request URL is HTTPS -> 403 FORBIDDEN_ORIGIN_MISMATCH
    const downgradeRefererRes = await handleStage2bRequest(
      new Request('https://arkaex.com.br/api/consumer/follows', {
        method: 'POST',
        headers: {
          Host: 'arkaex.com.br',
          Referer: 'http://arkaex.com.br/igrejas/igreja-esperanca',
          Cookie: cookieHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId }),
      }),
      { db, rateLimiter, nonceStore, config },
    );
    expect(downgradeRefererRes.status).toBe(403);
    expect(await downgradeRefererRes.json()).toMatchObject({ error: 'FORBIDDEN_ORIGIN_MISMATCH' });

    // F) Missing Origin + valid same-origin HTTPS Referer + Sec-Fetch-Site: same-origin succeeds
    const validRefererRes = await handleStage2bRequest(
      new Request('https://arkaex.com.br/api/consumer/follows', {
        method: 'POST',
        headers: {
          Host: 'arkaex.com.br',
          Referer: 'https://arkaex.com.br/igrejas/igreja-esperanca',
          'Sec-Fetch-Site': 'same-origin',
          Cookie: cookieHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId }),
      }),
      { db, rateLimiter, nonceStore, config },
    );
    expect(validRefererRes.status).toBe(201);

    // G) Safe GET with Cookie and no Origin/Referer succeeds cleanly
    const safeGetRes = await sendRawHttpRequest(defaultPort, {
      method: 'GET',
      path: '/api/auth/consumer/session',
      headers: {
        Host: 'arkaex.com.br',
        Cookie: cookieHeader,
      },
    });
    expect(safeGetRes.status).toBe(200);

    // H) Native ArkaMobileClient sends Bearer WITHOUT Cookie (credentials: 'omit') and no Origin -> succeeds cleanly
    const capturedRequests: Request[] = [];
    const client = new ArkaMobileClient({
      baseOrigin: `http://127.0.0.1:${defaultPort}`,
      fetchImpl: async (req) => {
        capturedRequests.push(req);
        return fetch(req);
      },
    });
    client.setSession(mobileToken);
    const mobileProfileUpdate = await client.updateAccountProfile({
      displayName: 'Usuário Mobile Bearer',
    });
    expect(mobileProfileUpdate.ok).toBe(true);
    expect(capturedRequests[0]?.credentials).toBe('omit');
    expect(capturedRequests[0]?.headers.get('cookie')).toBeNull();
  });

  it('4. exige allowlist de hosts não vazia quando ARKA_TRUST_PROXY=true e mantém false como padrão', async () => {
    const prevTrustProxy = process.env.ARKA_TRUST_PROXY;
    const prevTrustedHosts = process.env.ARKA_TRUSTED_HOSTS;
    const db = await getSharedStage2Db();
    const config = getStage2RuntimeConfig();
    const cookieHeader = `${ARK_CONSUMER_SESSION_COOKIE_NAME}=${webConsumerToken}`;

    try {
      // A) Default when ARKA_TRUST_PROXY is unset or 'false' -> false
      delete process.env.ARKA_TRUST_PROXY;
      delete process.env.ARKA_TRUSTED_HOSTS;
      expect(isTrustedProxyEnabled()).toBe(false);
      expect(assertTrustedProxyConfig()).toEqual({
        ok: true,
        trustedProxyActive: false,
        allowlist: null,
      });

      // B) createStage2App fails fast when trustProxy=true without non-empty allowlist
      await expect(createStage2App({ trustProxy: true })).rejects.toThrow(
        'PROXY_TRUSTED_HOSTS_ALLOWLIST_REQUIRED',
      );
      await expect(
        createStage2App({ trustProxy: true, trustedHosts: ['*', 'bad host/path', ''] }),
      ).rejects.toThrow('PROXY_TRUSTED_HOSTS_ALLOWLIST_REQUIRED');

      // C) ARKA_TRUST_PROXY=true with empty or invalid-only ARKA_TRUSTED_HOSTS fails closed (503) across routers
      process.env.ARKA_TRUST_PROXY = 'true';
      for (const badHosts of ['', '   ', '*, https://arkaex.com.br, bad host/path']) {
        process.env.ARKA_TRUSTED_HOSTS = badHosts;

        expect(assertTrustedProxyConfig()).toEqual({
          ok: false,
          status: 503,
          error: 'PROXY_TRUSTED_HOSTS_ALLOWLIST_REQUIRED',
        });

        expect(
          isTrustedHttpsRequest(
            new Request('http://internal:3000/api/auth/consumer/session', {
              headers: { 'x-forwarded-proto': 'https' },
            }),
            new URL('http://internal:3000/api/auth/consumer/session'),
          ),
        ).toBe(false);

        for (const res of [
          await handleStage2AdminRequest(
            new Request('https://arkaex.com.br/api/admin/users/fake/suspend', {
              method: 'POST',
              headers: {
                Host: 'internal:3000',
                'X-Forwarded-Host': 'arkaex.com.br',
                Origin: 'https://arkaex.com.br',
                Authorization: `Bearer ${adminToken}`,
                Cookie: 'ark_admin_ctx=dummy',
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({}),
            }),
            { db, rateLimiter, config },
          ),
          await handleStage2bRequest(
            new Request('https://arkaex.com.br/api/consumer/follows', {
              method: 'POST',
              headers: {
                Host: 'internal:3000',
                'X-Forwarded-Host': 'arkaex.com.br',
                Origin: 'https://arkaex.com.br',
                Cookie: cookieHeader,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId }),
            }),
            { db, rateLimiter, nonceStore, config },
          ),
          await handleStage3MobileRequest(
            new Request('https://arkaex.com.br/api/stage3/account/profile', {
              method: 'PUT',
              headers: {
                Host: 'internal:3000',
                'X-Forwarded-Host': 'arkaex.com.br',
                Origin: 'https://arkaex.com.br',
                Cookie: cookieHeader,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ displayName: 'Proxy Allowlist Guard' }),
            }),
            { db, rateLimiter, nonceStore, config },
          ),
        ]) {
          expect(res.status).toBe(503);
          expect(await res.json()).toMatchObject({
            error: 'PROXY_TRUSTED_HOSTS_ALLOWLIST_REQUIRED',
          });
        }
      }

      // D) When ARKA_TRUST_PROXY=true AND ARKA_TRUSTED_HOSTS has valid allowlist, allowlisted host succeeds and outsider is 403
      process.env.ARKA_TRUSTED_HOSTS = 'arkaex.com.br';
      expect(assertTrustedProxyConfig()).toMatchObject({
        ok: true,
        trustedProxyActive: true,
      });

      const allowedByEnv = await handleStage2bRequest(
        new Request('http://internal:3000/api/consumer/follows', {
          method: 'POST',
          headers: {
            Host: 'internal:3000',
            'X-Forwarded-Host': 'arkaex.com.br',
            'X-Forwarded-Proto': 'https',
            Origin: 'https://arkaex.com.br',
            Cookie: cookieHeader,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId }),
        }),
        { db, rateLimiter, nonceStore, config },
      );
      expect(allowedByEnv.status).toBe(201);

      const rejectedByEnv = await handleStage2bRequest(
        new Request('http://internal:3000/api/consumer/follows', {
          method: 'POST',
          headers: {
            Host: 'internal:3000',
            'X-Forwarded-Host': 'untrusted.example.test',
            'X-Forwarded-Proto': 'https',
            Origin: 'https://untrusted.example.test',
            Cookie: cookieHeader,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId }),
        }),
        { db, rateLimiter, nonceStore, config },
      );
      expect(rejectedByEnv.status).toBe(403);
      expect(await rejectedByEnv.json()).toMatchObject({
        error: 'FORBIDDEN_INVALID_FORWARDED_HOST',
      });
    } finally {
      if (prevTrustProxy === undefined) {
        delete process.env.ARKA_TRUST_PROXY;
      } else {
        process.env.ARKA_TRUST_PROXY = prevTrustProxy;
      }
      if (prevTrustedHosts === undefined) {
        delete process.env.ARKA_TRUSTED_HOSTS;
      } else {
        process.env.ARKA_TRUSTED_HOSTS = prevTrustedHosts;
      }
    }
  });
});
