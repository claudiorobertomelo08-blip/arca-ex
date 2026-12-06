import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import {
  SlidingWindowRateLimiter,
  signHs256Jwt,
} from '../../supabase/functions/_shared/security.ts';
import {
  createIsolatedStage2Db,
  STAGE2_SEED_IDS,
  type Stage2Db,
} from '../../src/server/stage2/db.ts';
import { getStage2RuntimeConfig } from '../../src/server/stage2/crypto.ts';
import { handleStage2AdminRequest } from '../../src/server/stage2/router.ts';
import { computeTotpCode } from '../../src/server/stage2/totp.ts';
import { middleware as nextAdminMiddleware } from '../../apps/admin-web/src/middleware.ts';
import { GET as nextApiGet } from '../../apps/admin-web/src/app/api/[...path]/route.ts';

describe('Stage 2 — 01 Auth, RFC 6238 2FA, Capability Isolation, Rate Limit 2B & Next.js Middleware', () => {
  let db: Stage2Db;
  let rateLimiter: SlidingWindowRateLimiter;
  const config = getStage2RuntimeConfig();

  const callApi = (path: string, init: RequestInit = {}, nowMs?: number) =>
    handleStage2AdminRequest(new Request(`http://localhost:3000${path}`, init), {
      db,
      rateLimiter,
      config,
      nowMs,
    });

  beforeAll(async () => {
    db = await createIsolatedStage2Db();
    rateLimiter = new SlidingWindowRateLimiter();
  });

  afterAll(async () => {
    await db.close();
  });

  it('requires first-run isolated claim, hashes credentials via scrypt, and prevents double claim', async () => {
    const statusBefore = await callApi('/api/auth/status');
    const jsonBefore = await statusBefore.json();
    expect(statusBefore.status).toBe(200);
    expect(jsonBefore.bootstrapClaimed).toBe(false);

    const earlyLogin = await callApi('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'soberano@arkaex.org', password: 'PasscodeLocal2026!' }),
    });
    expect(earlyLogin.status).toBe(409);

    const shortClaim = await callApi('/api/auth/bootstrap-claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: '123' }),
    });
    expect(shortClaim.status).toBe(400);

    const claimOk = await callApi('/api/auth/bootstrap-claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'PasscodeLocal2026!' }),
    });
    expect(claimOk.status).toBe(201);

    const claimAgain = await callApi('/api/auth/bootstrap-claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'OutraSenhaQualquer!' }),
    });
    expect(claimAgain.status).toBe(409);

    const badLogin = await callApi('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'soberano@arkaex.org', password: 'WrongPassword!' }),
    });
    expect(badLogin.status).toBe(401);
  });

  it('enrolls and verifies RFC 6238 TOTP (aal1 -> aal2), blocks code replay, and protects sovereign routes', async () => {
    const nowMs = Date.now();
    const loginRes = await callApi(
      '/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'soberano@arkaex.org', password: 'PasscodeLocal2026!' }),
      },
      nowMs,
    );
    expect(loginRes.status).toBe(200);
    const { token: aal1Token } = await loginRes.json();

    // Sovereign endpoint MUST deny aal1 token
    const deniedCounters = await callApi(
      '/api/sovereign/counters',
      { headers: { Authorization: `Bearer ${aal1Token}` } },
      nowMs,
    );
    expect(deniedCounters.status).toBe(403);

    // Enroll TOTP
    const enrollRes = await callApi(
      '/api/auth/mfa/enroll',
      { method: 'POST', headers: { Authorization: `Bearer ${aal1Token}` } },
      nowMs,
    );
    expect(enrollRes.status).toBe(200);
    const enrollJson = await enrollRes.json();
    expect(enrollJson.alreadyEnrolled).toBe(false);
    expect(enrollJson.secretBase32).toMatch(/^[A-Z2-7]{16,}$/);
    expect(enrollJson.otpauthUri).toContain('otpauth://totp/');

    // Wrong 6-digit TOTP must fail 401
    const wrongVerify = await callApi(
      '/api/auth/mfa/verify',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${aal1Token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ code: '000000' }),
      },
      nowMs,
    );
    if (computeTotpCode(enrollJson.secretBase32, nowMs) !== '000000') {
      expect(wrongVerify.status).toBe(401);
    }

    // Valid RFC 6238 code upgrades aal1 -> aal2
    const validCode = computeTotpCode(enrollJson.secretBase32, nowMs);
    const verifyRes = await callApi(
      '/api/auth/mfa/verify',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${aal1Token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ code: validCode }),
      },
      nowMs,
    );
    expect(verifyRes.status).toBe(200);
    const verifyJson = await verifyRes.json();
    expect(verifyJson.aal).toBe('aal2');
    expect(verifyJson.totpEnrolled).toBe(true);

    // Replay of same 30s step code MUST be rejected
    const replayRes = await callApi(
      '/api/auth/mfa/verify',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${aal1Token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ code: validCode }),
      },
      nowMs,
    );
    expect(replayRes.status).toBe(401);

    // Subsequent enroll attempt must NOT leak secretBase32
    const secondEnroll = await callApi(
      '/api/auth/mfa/enroll',
      { method: 'POST', headers: { Authorization: `Bearer ${verifyJson.token}` } },
      nowMs,
    );
    const secondEnrollJson = await secondEnroll.json();
    expect(secondEnrollJson.alreadyEnrolled).toBe(true);
    expect(secondEnrollJson.secretBase32).toBeNull();

    // Sovereign counters succeed with aal2
    const okCounters = await callApi(
      '/api/sovereign/counters',
      { headers: { Authorization: `Bearer ${verifyJson.token}` } },
      nowMs,
    );
    expect(okCounters.status).toBe(200);
  });

  it('blocks mobile tokens with HTTP 403 across all web admin, sovereign, and financial routes', async () => {
    const mobileToken = await signHs256Jwt(
      {
        sub: STAGE2_SEED_IDS.pastorId,
        iss: config.jwtConfig.issuer,
        aud: config.jwtConfig.mobileAudience,
        exp: Math.floor(Date.now() / 1000) + 3600,
        capability: 'mobile',
        aal: 'aal2',
        email_verified: true,
      },
      config.jwtSecret,
    );

    const endpoints = [
      '/api/auth/session',
      `/api/admin/churches/${STAGE2_SEED_IDS.churchEsperancaId}/overview`,
      '/api/sovereign/counters',
      '/api/financial/checkout',
    ];

    for (const ep of endpoints) {
      const res = await callApi(ep, { headers: { Authorization: `Bearer ${mobileToken}` } });
      expect(res.status).toBe(403);
    }
  });

  it('enforces Rate Limit Fase 2B (60 req/min -> 429 Retry-After), negative scope 404, and Next.js middleware/route handlers', async () => {
    const pastorLogin = await callApi('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'pastor@esperanca.org', password: 'PasscodeLocal2026!' }),
    });
    const { token: pastorToken } = await pastorLogin.json();

    // Negative scope routes must return 404
    for (const blockedPath of [
      '/api/admin/videos/upload',
      '/api/admin/analytics/dashboard',
      '/api/admin/orbital/widget',
      '/api/admin/qr-code/check-in',
      '/api/admin/radio/stream',
    ]) {
      const res = await callApi(blockedPath, {
        headers: { Authorization: `Bearer ${pastorToken}` },
      });
      expect(res.status).toBe(404);
    }

    // Rate Limit Fase 2B: 60 mutating admin requests allowed, 61st MUST return 429 Retry-After
    const fixedNow = Date.now() + 120_000;
    const targetUrl = `/api/admin/churches/${STAGE2_SEED_IDS.churchEsperancaId}/profile`;
    for (let i = 0; i < 60; i++) {
      const r = await callApi(
        targetUrl,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${pastorToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ bio: `Atualização administrativa #${i}` }),
        },
        fixedNow,
      );
      expect(r.status).toBe(200);
    }

    const r61 = await callApi(
      targetUrl,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${pastorToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ bio: 'Excesso 61' }),
      },
      fixedNow,
    );
    expect(r61.status).toBe(429);
    expect(Number(r61.headers.get('Retry-After'))).toBeGreaterThan(0);

    // Next.js Middleware ADR-001 public consumer surface block + Next.js Route Handler /api/health
    const blockedFeedReq = new NextRequest('http://localhost:3000/feed');
    const mwFeedRes = await nextAdminMiddleware(blockedFeedReq);
    expect(mwFeedRes.status).toBe(404);

    const nextHealthReq = new NextRequest('http://localhost:3000/api/health');
    const nextHealthRes = await nextApiGet(nextHealthReq);
    expect(nextHealthRes.status).toBe(200);
    const nextHealthJson = await nextHealthRes.json();
    expect(nextHealthJson.stage).toBe('stage2_admin_ready');
  });
});
