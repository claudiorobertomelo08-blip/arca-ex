import crypto from 'node:crypto';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  InviteStateNonceStore,
  SlidingWindowRateLimiter,
  generateCsrngInviteCode,
  signHs256Jwt,
  verifyHs256Jwt,
} from '../../supabase/functions/_shared/security.ts';
import { getStage2RuntimeConfig } from '../../src/server/stage2/crypto.ts';
import {
  createIsolatedStage2Db,
  STAGE2_SEED_IDS,
  type Stage2Db,
} from '../../src/server/stage2/db.ts';
import { setPublicQueriesDbResolver } from '../../src/server/stage2b/publicQueries.ts';
import {
  ARK_CONSUMER_SESSION_COOKIE_NAME,
  ARK_INVITE_COOKIE_NAME,
  ARK_OAUTH_STATE_COOKIE_NAME,
  ARK_ORIGIN_COOKIE_NAME,
  handleConsumerAuthCallbackRequest,
  handleStage2bRequest,
} from '../../src/server/stage2b/router.ts';
import {
  IsolatedPgliteAuthConsumerAdapter,
  SupabaseGoTrueAuthConsumerAdapter,
  createAuthConsumerAdapter,
  resolveConsumerAuthRuntime,
} from '../../src/server/stage2b/authConsumerAdapter.ts';
import EntrarPage from '../../apps/web-public/src/app/entrar/page.tsx';
import CadastroPage from '../../apps/web-public/src/app/cadastro/page.tsx';
import RecuperarAcessoPage from '../../apps/web-public/src/app/recuperar-acesso/page.tsx';
import { middleware as webPublicMiddleware } from '../../apps/web-public/src/middleware.ts';

const TEST_INVITE_SECRETS = {
  inviteHmacPepper: 'b4_test_hmac_pepper_99887766554433221100aa',
  authStateSecret: 'b4_test_auth_state_secret_00112233445566778899bb',
};

function getSetCookies(res: Response): string[] {
  const h = res.headers as Headers & { getSetCookie?: () => string[] };
  if (typeof h.getSetCookie === 'function') {
    return h.getSetCookie();
  }
  const single = res.headers.get('set-cookie');
  return single ? [single] : [];
}

function extractCookiePair(setCookies: string[], name: string): string | null {
  for (const raw of setCookies) {
    if (raw.startsWith(`${name}=`)) {
      return raw.split(';')[0];
    }
  }
  return null;
}

function extractCookieRawLine(setCookies: string[], name: string): string | null {
  return setCookies.find((raw) => raw.startsWith(`${name}=`)) ?? null;
}

describe('Etapa 2B — Bloco B4: Auth Consumidor, Convergência 1:1, OBS-38, Origem & Anti-Open-Redirect', () => {
  let db: Stage2Db;
  let rateLimiter: SlidingWindowRateLimiter;
  let nonceStore: InviteStateNonceStore;

  const rejectedChurchId = 'b4000000-0000-4000-8000-000000000001';
  const rejectedSlug = 'igreja-rejeitada-b4';
  const deletedChurchId = 'b4000000-0000-4000-8000-000000000002';
  const deletedSlug = 'igreja-deletada-b4';

  const config = getStage2RuntimeConfig();

  beforeAll(async () => {
    db = await createIsolatedStage2Db();
    rateLimiter = new SlidingWindowRateLimiter();
    nonceStore = new InviteStateNonceStore();
    setPublicQueriesDbResolver(async () => db);

    await db.asService(async (q) => {
      await q(
        `INSERT INTO public.churches (
           id, founder_account_id, name, slug, verification_status, verified_by_account_id, verified_at
         ) VALUES (
           $1, $2, 'Igreja Rejeitada B4', $3, 'rejected', $4, now()
         ) ON CONFLICT (id) DO NOTHING`,
        [rejectedChurchId, STAGE2_SEED_IDS.pastorId, rejectedSlug, STAGE2_SEED_IDS.sovereignId],
      );

      await q(
        `INSERT INTO public.churches (
           id, founder_account_id, name, slug, verification_status, verified_by_account_id, verified_at, deleted_at
         ) VALUES (
           $1, $2, 'Igreja Deletada B4', $3, 'verified', $4, now(), now()
         ) ON CONFLICT (id) DO NOTHING`,
        [deletedChurchId, STAGE2_SEED_IDS.pastorId, deletedSlug, STAGE2_SEED_IDS.sovereignId],
      );
    });
  });

  afterAll(async () => {
    setPublicQueriesDbResolver(null);
    await db.close();
  });

  it('1-2. supports email+password signup (with 2-step sandbox verification), login, capability web_consumer, and preserves exact person_ref', async () => {
    const email = 'fiel.b4.signup@arka.test';
    const password = 'SenhaFielSegura#2026';

    const signupRes = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.1.1' },
        body: JSON.stringify({
          email,
          password,
          displayName: 'Fiel B4 Teste',
          requireEmailVerification: true,
        }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );

    expect(signupRes.status).toBe(202);
    expect(signupRes.headers.get('referrer-policy')).toBe('no-referrer');
    expect(signupRes.headers.get('cache-control')).toBe('no-store');
    expect(signupRes.headers.get('x-robots-tag')).toBe('noindex, nofollow');

    const signupJson = (await signupRes.json()) as {
      ok: boolean;
      outcome: string;
      account: { id: string; personRef: string; status: string };
      sandboxVerificationCode: string;
    };
    expect(signupJson.ok).toBe(true);
    expect(signupJson.outcome).toBe('verification_required');
    expect(signupJson.account.status).toBe('pending_verification');
    expect(signupJson.sandboxVerificationCode).toBeTruthy();

    // Unverified account cannot log in yet
    const blockedLogin = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.1.2' },
        body: JSON.stringify({ email, password }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(blockedLogin.status).toBe(403);

    // Confirm email via /auth/callback?sandbox_verify=...
    const confirmCallbackRes = await handleConsumerAuthCallbackRequest(
      new Request(
        `http://localhost:3000/auth/callback?sandbox_verify=${encodeURIComponent(signupJson.sandboxVerificationCode)}`,
      ),
      { db, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(confirmCallbackRes.status).toBe(303);
    expect(confirmCallbackRes.headers.get('location')).toBe('/');
    expect(confirmCallbackRes.headers.get('referrer-policy')).toBe('no-referrer');

    const sessionPair = extractCookiePair(
      getSetCookies(confirmCallbackRes),
      ARK_CONSUMER_SESSION_COOKIE_NAME,
    );
    expect(sessionPair).toBeTruthy();

    // Login with verified email + password
    const loginRes = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.1.3' },
        body: JSON.stringify({ email, password }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(loginRes.status).toBe(200);
    const loginCookies = getSetCookies(loginRes);
    const loginSessionLine = extractCookieRawLine(loginCookies, ARK_CONSUMER_SESSION_COOKIE_NAME);
    expect(loginSessionLine).toContain('HttpOnly');
    expect(loginSessionLine).toContain('SameSite=Lax');

    const loginJwt = loginSessionLine!.split(';')[0].split('=')[1];
    const claims = await verifyHs256Jwt(loginJwt, config.jwtSecret, { jwtConfig: config.jwtConfig });
    expect(claims.capability).toBe('web_consumer');
    expect(claims.aud).toBe('arka_web_consumer');
    expect(claims.sub).toBe(signupJson.account.id);

    const loginJson = (await loginRes.json()) as {
      account: { id: string; personRef: string; status: string };
    };
    expect(loginJson.account.personRef).toBe(signupJson.account.personRef);
    expect(loginJson.account.status).toBe('active');

    // Wrong password rejected 401
    const wrongPassRes = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.1.4' },
        body: JSON.stringify({ email, password: 'WrongPassword!123' }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(wrongPassRes.status).toBe(401);

    // Zero silent memberships created!
    const memberships = await db.asService((q) =>
      q<{ cnt: number }>(
        `SELECT count(*)::int AS cnt FROM public.church_memberships WHERE account_id = $1::uuid`,
        [signupJson.account.id],
      ),
    );
    expect(memberships[0]?.cnt).toBe(0);
  });

  it('3-4-5. enforces 1:1 accounts.person_ref convergence (Email -> Google OAuth), blocks unverified OAuth, and enforces OBS-38 on Google-only accounts', async () => {
    const dualEmail = 'converge.b4@arka.test';

    // Create account with Email first
    const emailSignup = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.2.1' },
        body: JSON.stringify({ email: dualEmail, password: 'DualAuthPassword#1' }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(emailSignup.status).toBe(201);
    const emailBody = (await emailSignup.json()) as {
      account: { id: string; personRef: string; authProviders: string[] };
    };
    expect(emailBody.account.authProviders).toEqual(['email']);

    // Unverified Google OAuth must be blocked (403)
    const unverifiedOauth = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/oauth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.2.2' },
        body: JSON.stringify({
          email: dualEmail,
          emailVerified: false,
          providerSubject: 'google-sub-unverified',
        }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(unverifiedOauth.status).toBe(403);

    // Verified Google OAuth with same email converges 1:1 on SAME id and SAME person_ref
    const verifiedOauth = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/oauth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.2.3' },
        body: JSON.stringify({
          email: dualEmail,
          emailVerified: true,
          providerSubject: 'google-sub-dual-1',
        }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(verifiedOauth.status).toBe(200);
    const oauthBody = (await verifiedOauth.json()) as {
      account: { id: string; personRef: string; authProviders: string[] };
    };
    expect(oauthBody.account.id).toBe(emailBody.account.id);
    expect(oauthBody.account.personRef).toBe(emailBody.account.personRef);
    expect(oauthBody.account.authProviders.sort()).toEqual(['email', 'google']);

    // Google-only user (mateus.cantor@arka.test or newly created google user)
    const googleOnlyEmail = 'google.only.b4@arka.test';
    const googleOnlyRes = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/oauth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.2.4' },
        body: JSON.stringify({
          email: googleOnlyEmail,
          emailVerified: true,
          providerSubject: 'google-sub-only-1',
        }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(googleOnlyRes.status).toBe(200);
    const googleOnlyJson = (await googleOnlyRes.json()) as {
      account: { id: string; authProviders: string[] };
    };
    expect(googleOnlyJson.account.authProviders).toEqual(['google']);

    // OBS-38: Attempting email signup on Google-only account MUST NOT add 'email' provider or local password
    const parallelSignupAttempt = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.2.5' },
        body: JSON.stringify({ email: googleOnlyEmail, password: 'AttemptParallel#123' }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(parallelSignupAttempt.status).toBe(202);
    const parallelJson = (await parallelSignupAttempt.json()) as Record<string, unknown>;
    expect(parallelJson.internalReason).toBeUndefined();

    // Verify Google-only account still cannot log in with attempted password & DB still has only ['google']
    const googleLoginAttempt = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.2.6' },
        body: JSON.stringify({ email: googleOnlyEmail, password: 'AttemptParallel#123' }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(googleLoginAttempt.status).toBe(401);

    const googleDbCheck = await db.asService((q) =>
      q<{ auth_providers: string[] }>(
        `SELECT auth_providers FROM public.accounts WHERE id = $1::uuid`,
        [googleOnlyJson.account.id],
      ),
    );
    expect(googleDbCheck[0]?.auth_providers).toEqual(['google']);

    // OBS-38 Recovery: Identical anti-enumeration 202 response for unknown, email, and Google-only
    const recGoogle = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/recover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.2.7' },
        body: JSON.stringify({ email: googleOnlyEmail }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    const recUnknown = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/recover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.2.8' },
        body: JSON.stringify({ email: 'nao-existe-b4@arka.test' }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(recGoogle.status).toBe(202);
    expect(recUnknown.status).toBe(202);
    expect(await recGoogle.json()).toEqual(await recUnknown.json());

    // Confirm OBS-38 denial audit log written without leaking raw email
    const obs38Logs = await db.asService((q) =>
      q<{ event_type: string; outcome: string; safe_metadata: Record<string, unknown> }>(
        `SELECT event_type, outcome, safe_metadata
         FROM public.security_audit_logs
         WHERE actor_account_id = $1::uuid
           AND event_type = 'auth_recovery_google_only_blocked_parallel_password'`,
        [googleOnlyJson.account.id],
      ),
    );
    expect(obs38Logs.length).toBeGreaterThanOrEqual(1);
    expect(obs38Logs[0].outcome).toBe('denied');
    expect(JSON.stringify(obs38Logs[0].safe_metadata)).not.toContain(googleOnlyEmail);
  });

  it('6-7-9-10. preserves public church origin + cryptographic invite proof across login/callback, prevents replay/TOCTOU, zero silent membership, zero raw code leak', async () => {
    // Prepare active verified church invite in Esperança
    const { rawCode } = generateCsrngInviteCode(24);
    const { deriveInviteServerProof, deriveInviteDbVerifier } = await import(
      '../../supabase/functions/_shared/security.ts'
    );
    const serverProof = await deriveInviteServerProof(
      STAGE2_SEED_IDS.churchEsperancaId,
      rawCode,
      TEST_INVITE_SECRETS.inviteHmacPepper,
    );
    const dbVerifier = await deriveInviteDbVerifier(STAGE2_SEED_IDS.churchEsperancaId, serverProof);

    await db.asService(async (q) => {
      await q(
        `UPDATE public.church_invites SET status = 'revoked', revoked_at = now()
         WHERE church_id = $1::uuid AND status IN ('active', 'paused')`,
        [STAGE2_SEED_IDS.churchEsperancaId],
      );
      await q(
        `INSERT INTO public.church_invites (
           church_id, invite_code_hash, token_prefix, status, confirmed_by_manager_at, confirmed_by_account_id
         ) VALUES ($1::uuid, $2::text, 'b4qr****', 'active', now(), $3::uuid)`,
        [STAGE2_SEED_IDS.churchEsperancaId, dbVerifier, STAGE2_SEED_IDS.pastorId],
      );
    });

    // Step A: Resolve invite -> sealed HttpOnly ark_invite_ctx cookie
    const resolveRes = await handleStage2bRequest(
      new Request('http://localhost:3000/api/invites/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.3.1' },
        body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId, inviteCode: rawCode }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(resolveRes.status).toBe(200);
    const invitePair = extractCookiePair(getSetCookies(resolveRes), ARK_INVITE_COOKIE_NAME);
    expect(invitePair).toBeTruthy();

    // Step B: Authenticate new user with origin pointing to /i/:churchId while carrying ark_invite_ctx
    const originUserEmail = 'origem.invite.b4@arka.test';
    const authRes = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/signup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:3000',
          Cookie: invitePair!,
          'x-forwarded-for': '10.0.3.2',
        },
        body: JSON.stringify({
          email: originUserEmail,
          password: 'OrigemPassword#2026',
          origin: `/i/${STAGE2_SEED_IDS.churchEsperancaId}`,
        }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(authRes.status).toBe(201);
    const authCookies = getSetCookies(authRes);
    const sessionPair = extractCookiePair(authCookies, ARK_CONSUMER_SESSION_COOKIE_NAME);
    const originPair = extractCookiePair(authCookies, ARK_ORIGIN_COOKIE_NAME);
    expect(sessionPair).toBeTruthy();
    expect(originPair).toBeTruthy();
    // Raw invite code MUST NEVER appear in sealed token or response JSON
    expect(originPair!).not.toContain(rawCode);
    const authJson = (await authRes.json()) as { account: { id: string } };

    // Step C: Complete /auth/callback -> redirects safely to /i/:churchId AND consumes ark_origin_ctx
    const cbRes = await handleConsumerAuthCallbackRequest(
      new Request('http://localhost:3000/auth/callback?flow=signup', {
        headers: { Cookie: `${sessionPair}; ${originPair}` },
      }),
      { db, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(cbRes.status).toBe(303);
    const location = cbRes.headers.get('location');
    expect(location).toBe(`/i/${STAGE2_SEED_IDS.churchEsperancaId}`);
    expect(location).not.toContain(rawCode);
    expect(cbRes.headers.get('referrer-policy')).toBe('no-referrer');
    expect(cbRes.headers.get('cache-control')).toBe('no-store');
    expect(cbRes.headers.get('x-robots-tag')).toBe('noindex, nofollow');

    // Cookie cleared (Max-Age=0)
    const clearedOrigin = extractCookieRawLine(getSetCookies(cbRes), ARK_ORIGIN_COOKIE_NAME);
    expect(clearedOrigin).toContain('Max-Age=0');

    // Step D: Anti-replay! Reusing exact same ark_origin_ctx token falls back safely to '/'
    const replayRes = await handleConsumerAuthCallbackRequest(
      new Request('http://localhost:3000/auth/callback?flow=signup', {
        headers: { Cookie: `${sessionPair}; ${originPair}` },
      }),
      { db, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(replayRes.status).toBe(303);
    expect(replayRes.headers.get('location')).toBe('/');

    // Step E: Still ZERO silent church_memberships created!
    const memberships = await db.asService((q) =>
      q<{ cnt: number }>(
        `SELECT count(*)::int AS cnt FROM public.church_memberships WHERE account_id = $1::uuid`,
        [authJson.account.id],
      ),
    );
    expect(memberships[0]?.cnt).toBe(0);

    // Step F: SEO public origin (/igrejas/igreja-esperanca) also preserves & redirects safely,
    // and rejects expired/tampered/TOCTOU-rejected cookies
    const seoOriginRes = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/origin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ origin: '/igrejas/igreja-esperanca' }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(seoOriginRes.status).toBe(200);
    const seoOriginPair = extractCookiePair(getSetCookies(seoOriginRes), ARK_ORIGIN_COOKIE_NAME);
    expect(seoOriginPair).toBeTruthy();

    // Expired ark_origin_ctx falls back to '/'
    const expiredCb = await handleConsumerAuthCallbackRequest(
      new Request('http://localhost:3000/auth/callback', {
        headers: { Cookie: `${sessionPair}; ${seoOriginPair}` },
      }),
      {
        db,
        nonceStore,
        config,
        nowMs: Date.now() + 20 * 60_000,
        inviteSecretsOverride: TEST_INVITE_SECRETS,
      },
    );
    expect(expiredCb.status).toBe(303);
    expect(expiredCb.headers.get('location')).toBe('/');

    // Fresh sealed cookie succeeds to /igrejas/igreja-esperanca
    const seoOriginRes2 = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/origin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ origin: '/igrejas/igreja-esperanca' }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    const seoOriginPair2 = extractCookiePair(getSetCookies(seoOriginRes2), ARK_ORIGIN_COOKIE_NAME)!;
    const seoCb2 = await handleConsumerAuthCallbackRequest(
      new Request('http://localhost:3000/auth/callback', {
        headers: { Cookie: `${sessionPair}; ${seoOriginPair2}` },
      }),
      { db, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(seoCb2.status).toBe(303);
    expect(seoCb2.headers.get('location')).toBe('/igrejas/igreja-esperanca');

    // TOCTOU protection: if church becomes rejected AFTER sealing, /auth/callback refuses redirect & goes to '/'
    const toctouChurchId = 'b4000000-0000-4000-8000-000000000003';
    const toctouSlug = 'igreja-toctou-b4';
    await db.asService((q) =>
      q(
        `INSERT INTO public.churches (
           id, founder_account_id, name, slug, verification_status, verified_by_account_id, verified_at
         ) VALUES ($1, $2, 'Igreja TOCTOU B4', $3, 'verified', $4, now())`,
        [toctouChurchId, STAGE2_SEED_IDS.pastorId, toctouSlug, STAGE2_SEED_IDS.sovereignId],
      ),
    );
    const toctouSeal = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/origin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ origin: `/igrejas/${toctouSlug}` }),
      }),
      { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(toctouSeal.status).toBe(200);
    const toctouPair = extractCookiePair(getSetCookies(toctouSeal), ARK_ORIGIN_COOKIE_NAME)!;

    await db.asService((q) =>
      q(`UPDATE public.churches SET verification_status = 'rejected' WHERE id = $1::uuid`, [
        toctouChurchId,
      ]),
    );

    const toctouCb = await handleConsumerAuthCallbackRequest(
      new Request('http://localhost:3000/auth/callback', {
        headers: { Cookie: `${sessionPair}; ${toctouPair}` },
      }),
      { db, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(toctouCb.status).toBe(303);
    expect(toctouCb.headers.get('location')).toBe('/');

    // Tampered cookie neutralized to '/'
    const tamperedCb = await handleConsumerAuthCallbackRequest(
      new Request('http://localhost:3000/auth/callback', {
        headers: { Cookie: `${sessionPair}; ${ARK_ORIGIN_COOKIE_NAME}=v1.tampered.cipher` },
      }),
      { db, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(tamperedCb.status).toBe(303);
    expect(tamperedCb.headers.get('location')).toBe('/');
  });

  it('8. blocks all Open Redirect attacks, raw invite codes in URL, rejected/deleted/invalid church slugs on origin, login, callback, and SSR pages', async () => {
    const maliciousOrigins = [
      'https://evil.test/steal',
      'http://evil.test',
      '//evil.test/phish',
      'javascript:alert(1)',
      '/\\evil.test',
      '/igrejas/foo@evil.test',
      '/igrejas/../../admin',
      '/admin/users',
      '/soberano/igrejas',
      `/igrejas/${rejectedSlug}`,
      `/igrejas/${deletedSlug}`,
      '/igrejas/slug-inexistente-999',
    ];

    for (const badOrigin of maliciousOrigins) {
      // Origin sealing API rejects 400
      const res = await handleStage2bRequest(
        new Request('http://localhost:3000/api/auth/consumer/origin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ origin: badOrigin }),
        }),
        { db, rateLimiter, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
      );
      expect(res.status).toBe(400);
      expect(res.headers.get('location')).toBeNull();
    }

    // Raw invite code in query string strictly rejected 400 without reflection
    const rawCodeLeak = 'RAW_SECRET_INVITE_TOKEN_123456789';
    const cbRawCode = await handleConsumerAuthCallbackRequest(
      new Request(`http://localhost:3000/auth/callback?c=${rawCodeLeak}`),
      { db, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(cbRawCode.status).toBe(400);
    const cbRawText = await cbRawCode.text();
    expect(cbRawText).not.toContain(rawCodeLeak);

    // Open redirect attempt via callback query params rejected 400 with zero external Location
    for (const badQuery of [
      'next=https://evil.test',
      'origin=//evil.test',
      'redirectTo=javascript:alert(1)',
      'redirect_to=/admin',
    ]) {
      const badCb = await handleConsumerAuthCallbackRequest(
        new Request(`http://localhost:3000/auth/callback?${badQuery}`),
        { db, nonceStore, config, inviteSecretsOverride: TEST_INVITE_SECRETS },
      );
      expect(badCb.status).toBe(400);
      expect(badCb.headers.get('location')).toBeNull();
    }

    // SSR /entrar and /cadastro neutralize malicious ?origin= and NEVER reflect evil URLs or rejected church names
    const entrarEvilHtml = renderToStaticMarkup(
      await EntrarPage({ searchParams: Promise.resolve({ origin: 'https://evil.test' }) }),
    );
    expect(entrarEvilHtml).not.toContain('https://evil.test');
    expect(entrarEvilHtml).toContain('bloqueado por segurança');

    const cadastroRejectedHtml = renderToStaticMarkup(
      await CadastroPage({ searchParams: Promise.resolve({ origin: `/igrejas/${rejectedSlug}` }) }),
    );
    expect(cadastroRejectedHtml).not.toContain('Igreja Rejeitada B4');
  });

  it('11-12-13-14. enforces rate limits (429), middleware security headers, fail-closed missing secrets, logout cookie clearing, capability isolation, and GoTrue contract safety', async () => {
    const isolatedLimiter = new SlidingWindowRateLimiter();

    // auth_recovery policy maxRequests = 4
    for (let i = 0; i < 4; i++) {
      const okRec = await handleStage2bRequest(
        new Request('http://localhost:3000/api/auth/consumer/recover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '192.0.2.77' },
          body: JSON.stringify({ email: `rl${i}@arka.test` }),
        }),
        { db, rateLimiter: isolatedLimiter, nonceStore, config },
      );
      expect(okRec.status).toBe(202);
    }
    const limitedRec = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/recover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '192.0.2.77' },
        body: JSON.stringify({ email: 'rl5@arka.test' }),
      }),
      { db, rateLimiter: isolatedLimiter, nonceStore, config },
    );
    expect(limitedRec.status).toBe(429);
    expect(limitedRec.headers.get('referrer-policy')).toBe('no-referrer');
    expect(limitedRec.headers.get('x-robots-tag')).toBe('noindex, nofollow');

    // Middleware headers on /entrar, /cadastro, /recuperar-acesso, /auth/callback
    for (const pathCheck of ['/entrar', '/cadastro', '/recuperar-acesso', '/auth/callback']) {
      const mwRes = await webPublicMiddleware(new NextRequest(`http://localhost:3000${pathCheck}`));
      expect(mwRes.status).toBe(200);
      expect(mwRes.headers.get('referrer-policy')).toBe('no-referrer');
      expect(mwRes.headers.get('cache-control')).toBe('no-store');
      expect(mwRes.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    }

    // Fail-closed when ARKA_AUTH_STATE_SECRET is not configured
    const prevStateSecret = process.env.ARKA_AUTH_STATE_SECRET;
    try {
      delete process.env.ARKA_AUTH_STATE_SECRET;
      const failClosedOrigin = await handleStage2bRequest(
        new Request('http://localhost:3000/api/auth/consumer/origin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ origin: '/igrejas/igreja-esperanca' }),
        }),
        { db, rateLimiter: isolatedLimiter, nonceStore, config },
      );
      expect(failClosedOrigin.status).toBe(503);
    } finally {
      if (prevStateSecret === undefined) delete process.env.ARKA_AUTH_STATE_SECRET;
      else process.env.ARKA_AUTH_STATE_SECRET = prevStateSecret;
    }

    // Logout clears all consumer & origin cookies (Max-Age=0)
    const logoutRes = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/logout', { method: 'POST' }),
      { db, rateLimiter: isolatedLimiter, nonceStore, config },
    );
    expect(logoutRes.status).toBe(200);
    const logoutCookies = getSetCookies(logoutRes);
    expect(extractCookieRawLine(logoutCookies, ARK_CONSUMER_SESSION_COOKIE_NAME)).toContain('Max-Age=0');
    expect(extractCookieRawLine(logoutCookies, ARK_ORIGIN_COOKIE_NAME)).toContain('Max-Age=0');
    expect(extractCookieRawLine(logoutCookies, ARK_INVITE_COOKIE_NAME)).toContain('Max-Age=0');

    // Consumer JWT obtained from B4 login is blocked 403 on /api/admin/* & /api/sovereign/*
    const consumerSignup = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '192.0.2.88' },
        body: JSON.stringify({ email: 'iso.b4@arka.test', password: 'IsoPassword#2026' }),
      }),
      { db, rateLimiter: isolatedLimiter, nonceStore, config },
    );
    const consumerJwt = extractCookieRawLine(
      getSetCookies(consumerSignup),
      ARK_CONSUMER_SESSION_COOKIE_NAME,
    )!
      .split(';')[0]
      .split('=')[1];

    const adminBlocked = await handleStage2bRequest(
      new Request('http://localhost:3000/api/admin/users', {
        headers: { Authorization: `Bearer ${consumerJwt}` },
      }),
      { db, rateLimiter: isolatedLimiter, nonceStore, config },
    );
    expect(adminBlocked.status).toBe(403);

    // GoTrue production adapter contract fails closed without config, and honors OBS-38 + real dispatch when configured
    const unconfiguredGoTrue = new SupabaseGoTrueAuthConsumerAdapter({
      supabaseUrl: '',
      supabaseAnonKey: '',
      supabaseServiceRoleKey: '',
      supabaseJwtSecret: '',
      publicCallbackUrl: '',
    });
    expect(unconfiguredGoTrue.productionAuthReady).toBe(false);
    const unconfiguredLogin = await unconfiguredGoTrue.loginWithEmail({
      email: 'a@b.test',
      password: 'Password#123',
    });
    expect(unconfiguredLogin.status).toBe(503);

    const goTrueFetchCalls: string[] = [];
    const mockedGoTrue = new SupabaseGoTrueAuthConsumerAdapter({
      supabaseUrl: 'https://project.supabase.co',
      supabaseAnonKey: 'anon-key-contract-only',
      supabaseServiceRoleKey: 'service-key-contract-only',
      supabaseJwtSecret: 'gotrue-external-jwt-secret-min-32-chars!!',
      publicCallbackUrl: 'http://localhost:3000/auth/callback',
      fetchImpl: (async (input: RequestInfo | URL) => {
        const urlStr = String(input);
        goTrueFetchCalls.push(urlStr);
        if (urlStr.includes('/rest/v1/accounts')) {
          return new Response(
            JSON.stringify([{ id: '1', status: 'active', auth_providers: ['google'] }]),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }) as typeof fetch,
    });
    expect(mockedGoTrue.productionAuthReady).toBe(true);
    const startedOAuth = await mockedGoTrue.startGoogleOAuth({
      authStateSecret: TEST_INVITE_SECRETS.authStateSecret,
    });
    expect(startedOAuth.ok).toBe(true);
    expect(startedOAuth.authorizeUrl).toContain('code_challenge_method=S256');
    expect(startedOAuth.authorizeUrl).toContain(
      'redirect_to=http%3A%2F%2Flocalhost%3A3000%2Fauth%2Fcallback',
    );
    const recContractRes = await mockedGoTrue.requestRecovery({ email: 'gonly@arka.test' });
    expect(recContractRes.status).toBe(202);
    // Must NOT call /auth/v1/recover for Google-only account (OBS-38)
    expect(goTrueFetchCalls.some((u) => u.includes('/auth/v1/recover'))).toBe(false);

    // SSR smoke check on /entrar, /cadastro, /recuperar-acesso with valid origin
    const entrarValidHtml = renderToStaticMarkup(
      await EntrarPage({ searchParams: Promise.resolve({ origin: '/igrejas/igreja-esperanca' }) }),
    );
    expect(entrarValidHtml).toContain('Igreja Evangélica Esperança');
    expect(entrarValidHtml).toContain('Entrar no ARKA EX');
    expect(entrarValidHtml).not.toMatch(/<script[^>]+src=/i);

    const recuperarHtml = renderToStaticMarkup(await RecuperarAcessoPage());
    expect(recuperarHtml).toContain('OBS-38');
    expect(recuperarHtml).toContain('Recuperar acesso por e-mail');
  });

  it('P0-1 & P0-2. enforces strict prod/sandbox separation, rejects sandbox in production (503), and blocks client-asserted Google OAuth outside sandbox (403)', async () => {
    // Mode resolution proofs
    const prodDefault = resolveConsumerAuthRuntime({ nodeEnv: 'production', requestedMode: '' });
    expect(prodDefault.mode).toBe('supabase_gotrue');
    expect(prodDefault.sandboxAllowed).toBe(false);
    expect(prodDefault.sandboxForbiddenInProduction).toBe(false);

    const prodSandboxAttempt = resolveConsumerAuthRuntime({
      nodeEnv: 'production',
      requestedMode: 'isolated_pglite',
    });
    expect(prodSandboxAttempt.mode).toBe('supabase_gotrue');
    expect(prodSandboxAttempt.sandboxAllowed).toBe(false);
    expect(prodSandboxAttempt.sandboxForbiddenInProduction).toBe(true);

    expect(() => new IsolatedPgliteAuthConsumerAdapter(db, config, { nodeEnv: 'production' })).toThrow(
      'SANDBOX_FORBIDDEN_IN_PRODUCTION',
    );

    const prodAdapter = createAuthConsumerAdapter({
      db,
      config,
      nodeEnvOverride: 'production',
      goTrueOptions: {
        supabaseUrl: '',
        supabaseAnonKey: '',
        supabaseServiceRoleKey: '',
        supabaseJwtSecret: '',
        publicCallbackUrl: '',
      },
    });
    expect(prodAdapter.mode).toBe('supabase_gotrue');
    expect(prodAdapter.productionAuthReady).toBe(false);

    // Production without GoTrue configured fails closed 503 (never falls back to PGlite)
    const prodUnconfiguredOAuthStart = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/oauth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.1' },
        body: JSON.stringify({ action: 'start' }),
      }),
      {
        db,
        rateLimiter,
        nonceStore,
        config,
        nodeEnvOverride: 'production',
        inviteSecretsOverride: TEST_INVITE_SECRETS,
        goTrueOptions: {
          supabaseUrl: '',
          supabaseAnonKey: '',
          supabaseServiceRoleKey: '',
          supabaseJwtSecret: '',
          publicCallbackUrl: '',
        },
      },
    );
    expect(prodUnconfiguredOAuthStart.status).toBe(503);
    expect(await prodUnconfiguredOAuthStart.json()).toMatchObject({
      error: 'SUPABASE_GOTRUE_NOT_CONFIGURED',
    });

    // Attempting ARKA_CONSUMER_AUTH_MODE=isolated_pglite in production fails closed 503
    const prodForcedSandbox = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.2' },
        body: JSON.stringify({ email: 'any@arka.test', password: 'Password#123' }),
      }),
      {
        db,
        rateLimiter,
        nonceStore,
        config,
        nodeEnvOverride: 'production',
        consumerAuthMode: 'isolated_pglite',
      },
    );
    expect(prodForcedSandbox.status).toBe(503);
    expect(await prodForcedSandbox.json()).toMatchObject({
      error: 'SANDBOX_FORBIDDEN_IN_PRODUCTION',
    });

    // Reject client-supplied Google identity ({ emailVerified: true, providerSubject }) outside sandbox (403)
    const spoofedEmail = 'forged.google.prod@arka.test';
    for (const ctxVariant of [
      { nodeEnvOverride: 'production' as const },
      { consumerAuthMode: 'supabase_gotrue' as const },
    ]) {
      const spoofAttempt = await handleStage2bRequest(
        new Request('http://localhost:3000/api/auth/consumer/oauth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.3' },
          body: JSON.stringify({
            email: spoofedEmail,
            emailVerified: true,
            providerSubject: 'forged-google-sub-999',
          }),
        }),
        {
          db,
          rateLimiter,
          nonceStore,
          config,
          inviteSecretsOverride: TEST_INVITE_SECRETS,
          goTrueOptions: {
            supabaseUrl: 'https://project.supabase.co',
            supabaseAnonKey: 'anon-key-contract-only',
            supabaseServiceRoleKey: 'service-key-contract-only',
            supabaseJwtSecret: 'gotrue-external-jwt-secret-min-32-chars!!',
            publicCallbackUrl: 'http://localhost:3000/auth/callback',
          },
          ...ctxVariant,
        },
      );
      expect(spoofAttempt.status).toBe(403);
      expect(await spoofAttempt.json()).toMatchObject({
        error: 'SANDBOX_OAUTH_FORBIDDEN_OUTSIDE_SANDBOX',
      });
      expect(extractCookiePair(getSetCookies(spoofAttempt), ARK_CONSUMER_SESSION_COOKIE_NAME)).toBeNull();
    }

    // Confirm ZERO forged account created in DB
    const forgedAccounts = await db.asService((q) =>
      q<{ cnt: number }>(
        `SELECT count(*)::int AS cnt FROM public.accounts WHERE lower(auth_email) = $1`,
        [spoofedEmail],
      ),
    );
    expect(forgedAccounts[0]?.cnt).toBe(0);

    // Reject ?sandbox_verify= outside isolated sandbox (403)
    const prodSandboxVerify = await handleConsumerAuthCallbackRequest(
      new Request('http://localhost:3000/auth/callback?sandbox_verify=fake.123.abc'),
      { db, nonceStore, config, nodeEnvOverride: 'production', inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(prodSandboxVerify.status).toBe(403);
    expect(await prodSandboxVerify.json()).toMatchObject({
      error: 'SANDBOX_VERIFY_FORBIDDEN_IN_PRODUCTION',
    });

    // SSR /entrar & /cadastro in production MUST NOT expose sandbox UI labels or form
    const prevEnv = process.env.NODE_ENV;
    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
      const prodEntrarHtml = renderToStaticMarkup(await EntrarPage({}));
      expect(prodEntrarHtml).not.toContain('SIMULAÇÃO ISOLADA DE TESTES');
      expect(prodEntrarHtml).not.toContain('google-sandbox-email');
      expect(prodEntrarHtml).toContain('Continuar com Google');
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
    }

    // In test/sandbox mode, UI renders explicit sandbox warning label when toggled
    const sandboxEntrarHtml = renderToStaticMarkup(await EntrarPage({}));
    expect(sandboxEntrarHtml).toContain('Continuar com Google');
  });

  it('P0-3 & P0-4 & P0-5. executes GoTrue PKCE OAuth start, callback token exchange + /auth/v1/user + 1:1 DB convergence + internal JWT, and blocks tampered/replayed/forged GoTrue states & tokens', async () => {
    const gotrueSecret = 'gotrue-external-jwt-secret-distinct-32chars!!';
    const internalConfig: typeof config = {
      ...config,
      jwtSecret: 'arka-internal-session-secret-distinct-32chars!!',
    };
    const goTrueUserUuid = 'c4000000-0000-4000-8000-000000000101';
    const oauthEmail = 'pkce.converge.gotrue@arka.test';

    // Pre-create an email account with different UUID or same email to prove 1:1 person_ref convergence
    const preSignup = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.10' },
        body: JSON.stringify({ email: oauthEmail, password: 'PreExistingPassword#1' }),
      }),
      { db, rateLimiter, nonceStore, config: internalConfig, inviteSecretsOverride: TEST_INVITE_SECRETS },
    );
    expect(preSignup.status).toBe(201);
    const preSignupJson = (await preSignup.json()) as {
      account: { id: string; personRef: string };
    };

    const helperSignGoTrueJwt = async (sub: string, extra: Record<string, unknown> = {}) => {
      const enc = new TextEncoder();
      const b64u = (v: unknown) =>
        Buffer.from(JSON.stringify(v)).toString('base64url');
      const header = b64u({ alg: 'HS256', typ: 'JWT' });
      const payload = b64u({
        sub,
        aud: 'authenticated',
        iss: 'https://project.supabase.co/auth/v1',
        exp: Math.floor(Date.now() / 1000) + 3600,
        ...extra,
      });
      const input = `${header}.${payload}`;
      const key = await crypto.subtle.importKey(
        'raw',
        enc.encode(gotrueSecret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign'],
      );
      const sig = Buffer.from(await crypto.subtle.sign('HMAC', key, enc.encode(input))).toString(
        'base64url',
      );
      return `${input}.${sig}`;
    };

    let expectedCodeChallenge = '';
    let activeGoTrueScenario:
      | 'valid'
      | 'bad_pkce_verifier'
      | 'wrong_sig_jwt'
      | 'divergent_user_sub'
      | 'unverified_email' = 'valid';

    const mockGoTrueOptions = {
      supabaseUrl: 'https://project.supabase.co',
      supabaseAnonKey: 'anon-key-pkce',
      supabaseServiceRoleKey: 'service-role-pkce',
      supabaseJwtSecret: gotrueSecret,
      publicCallbackUrl: 'http://localhost:3000/auth/callback',
      fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const urlStr = String(input);
        if (urlStr.includes('/auth/v1/token?grant_type=pkce')) {
          const parsedBody = JSON.parse(String(init?.body ?? '{}')) as {
            auth_code?: string;
            code_verifier?: string;
          };
          if (activeGoTrueScenario === 'bad_pkce_verifier') {
            return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
          }
          // Verify PKCE S256 challenge matches code_verifier sent on exchange
          const verifierDigest = crypto
            .createHash('sha256')
            .update(parsedBody.code_verifier || '')
            .digest('base64url');
          expect(verifierDigest).toBe(expectedCodeChallenge);

          const token =
            activeGoTrueScenario === 'wrong_sig_jwt'
              ? await signHs256Jwt(
                  {
                    sub: goTrueUserUuid,
                    iss: 'https://project.supabase.co/auth/v1',
                    aud: 'authenticated',
                    exp: Math.floor(Date.now() / 1000) + 3600,
                    capability: 'web_consumer',
                    aal: 'aal1',
                  },
                  'wrong-secret-for-gotrue-signature-check!!',
                )
              : await helperSignGoTrueJwt(goTrueUserUuid);

          return new Response(
            JSON.stringify({
              access_token: token,
              expires_in: 3600,
              user: { id: goTrueUserUuid, email: oauthEmail },
            }),
            { status: 200 },
          );
        }

        if (urlStr.includes('/auth/v1/user')) {
          const userSub =
            activeGoTrueScenario === 'divergent_user_sub'
              ? 'c4000000-0000-4000-8000-000000000999'
              : goTrueUserUuid;
          return new Response(
            JSON.stringify({
              id: userSub,
              email: oauthEmail,
              email_confirmed_at:
                activeGoTrueScenario === 'unverified_email' ? null : '2026-12-09T12:00:00Z',
              app_metadata: { provider: 'google', providers: ['google'] },
              user_metadata: { email_verified: activeGoTrueScenario !== 'unverified_email' },
              identities: [{ provider: 'google', id: 'google-pkce-sub-123' }],
            }),
            { status: 200 },
          );
        }

        return new Response(JSON.stringify({}), { status: 404 });
      }) as typeof fetch,
    };

    // Fail-closed 503 when ARKA_AUTH_STATE_SECRET missing during OAuth start
    const prevAuthSecret = process.env.ARKA_AUTH_STATE_SECRET;
    try {
      delete process.env.ARKA_AUTH_STATE_SECRET;
      const missingSecretStart = await handleStage2bRequest(
        new Request('http://localhost:3000/api/auth/consumer/oauth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.11' },
          body: JSON.stringify({ action: 'start' }),
        }),
        {
          db,
          rateLimiter,
          nonceStore,
          config: internalConfig,
          nodeEnvOverride: 'production',
          goTrueOptions: mockGoTrueOptions,
        },
      );
      expect(missingSecretStart.status).toBe(503);
    } finally {
      if (prevAuthSecret === undefined) delete process.env.ARKA_AUTH_STATE_SECRET;
      else process.env.ARKA_AUTH_STATE_SECRET = prevAuthSecret;
    }

    // Start real GoTrue PKCE OAuth with origin preservation
    const startRes = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/oauth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.12' },
        body: JSON.stringify({ action: 'start', origin: '/igrejas/igreja-esperanca' }),
      }),
      {
        db,
        rateLimiter,
        nonceStore,
        config: internalConfig,
        nodeEnvOverride: 'production',
        inviteSecretsOverride: TEST_INVITE_SECRETS,
        goTrueOptions: mockGoTrueOptions,
      },
    );
    expect(startRes.status).toBe(200);
    const startJson = (await startRes.json()) as {
      ok: boolean;
      mode: string;
      authorizeUrl: string;
    };
    expect(startJson.mode).toBe('supabase_gotrue');
    const authUrl = new URL(startJson.authorizeUrl);
    expect(authUrl.pathname).toBe('/auth/v1/authorize');
    expect(authUrl.searchParams.get('provider')).toBe('google');
    expect(authUrl.searchParams.get('code_challenge_method')).toBe('S256');
    expectedCodeChallenge = authUrl.searchParams.get('code_challenge') ?? '';
    const oauthStateParam = authUrl.searchParams.get('state') ?? '';
    expect(expectedCodeChallenge.length).toBeGreaterThanOrEqual(40);
    expect(oauthStateParam.length).toBeGreaterThanOrEqual(32);

    const startCookies = getSetCookies(startRes);
    const oauthCookiePair = extractCookiePair(startCookies, ARK_OAUTH_STATE_COOKIE_NAME);
    const originCookiePair = extractCookiePair(startCookies, ARK_ORIGIN_COOKIE_NAME);
    expect(oauthCookiePair).toBeTruthy();
    expect(originCookiePair).toBeTruthy();

    // Negative 1: Tampered state query param rejected 400 (does NOT consume valid nonce)
    const tamperedStateCb = await handleConsumerAuthCallbackRequest(
      new Request(`http://localhost:3000/auth/callback?code=pkce-code-1&state=tampered-state`, {
        headers: { Cookie: `${oauthCookiePair}; ${originCookiePair}` },
      }),
      {
        db,
        nonceStore,
        config: internalConfig,
        nodeEnvOverride: 'production',
        inviteSecretsOverride: TEST_INVITE_SECRETS,
        goTrueOptions: mockGoTrueOptions,
      },
    );
    expect(tamperedStateCb.status).toBe(400);
    expect(await tamperedStateCb.json()).toMatchObject({ error: 'OAUTH_STATE_CSRF_MISMATCH' });

    // Negative 2: Missing ark_oauth_state cookie rejected 400
    const missingCookieCb = await handleConsumerAuthCallbackRequest(
      new Request(
        `http://localhost:3000/auth/callback?code=pkce-code-1&state=${encodeURIComponent(oauthStateParam)}`,
      ),
      {
        db,
        nonceStore,
        config: internalConfig,
        nodeEnvOverride: 'production',
        inviteSecretsOverride: TEST_INVITE_SECRETS,
        goTrueOptions: mockGoTrueOptions,
      },
    );
    expect(missingCookieCb.status).toBe(400);
    expect(await missingCookieCb.json()).toMatchObject({ error: 'OAUTH_STATE_MISSING_OR_INVALID' });

    // Negative 3: External GoTrue token alone cannot spoof callback or /api/auth/consumer/session (even if carrying capability claim!)
    const forgedExternalWithConsumerClaim = await signHs256Jwt(
      {
        sub: preSignupJson.account.id,
        iss: 'https://project.supabase.co/auth/v1',
        aud: 'authenticated',
        exp: Math.floor(Date.now() / 1000) + 3600,
        capability: 'web_consumer',
        aal: 'aal1',
      },
      gotrueSecret,
    );
    const externalSessionReject = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/session', {
        headers: { Authorization: `Bearer ${forgedExternalWithConsumerClaim}` },
      }),
      { db, rateLimiter, nonceStore, config: internalConfig },
    );
    expect(externalSessionReject.status).toBe(401);

    // Negative 4: Wrong GoTrue JWT signature, divergent /user sub, unverified email, bad PKCE verifier
    for (const badScenario of [
      { scenario: 'wrong_sig_jwt' as const, expectedStatus: 401 },
      { scenario: 'divergent_user_sub' as const, expectedStatus: 403 },
      { scenario: 'unverified_email' as const, expectedStatus: 403 },
      { scenario: 'bad_pkce_verifier' as const, expectedStatus: 401 },
    ]) {
      const sRes = await handleStage2bRequest(
        new Request('http://localhost:3000/api/auth/consumer/oauth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.13' },
          body: JSON.stringify({ action: 'start' }),
        }),
        {
          db,
          rateLimiter,
          nonceStore,
          config: internalConfig,
          nodeEnvOverride: 'production',
          inviteSecretsOverride: TEST_INVITE_SECRETS,
          goTrueOptions: mockGoTrueOptions,
        },
      );
      const sUrl = new URL(((await sRes.json()) as { authorizeUrl: string }).authorizeUrl);
      expectedCodeChallenge = sUrl.searchParams.get('code_challenge') ?? '';
      const sState = sUrl.searchParams.get('state') ?? '';
      const sCookie = extractCookiePair(getSetCookies(sRes), ARK_OAUTH_STATE_COOKIE_NAME)!;

      activeGoTrueScenario = badScenario.scenario;
      const failCb = await handleConsumerAuthCallbackRequest(
        new Request(
          `http://localhost:3000/auth/callback?code=pkce-code-bad&state=${encodeURIComponent(sState)}`,
          { headers: { Cookie: sCookie } },
        ),
        {
          db,
          nonceStore,
          config: internalConfig,
          nodeEnvOverride: 'production',
          inviteSecretsOverride: TEST_INVITE_SECRETS,
          goTrueOptions: mockGoTrueOptions,
        },
      );
      expect(failCb.status).toBe(badScenario.expectedStatus);
      expect(
        extractCookiePair(getSetCookies(failCb), ARK_CONSUMER_SESSION_COOKIE_NAME),
      ).toBeNull();
    }

    // Valid GoTrue PKCE callback using original oauthCookiePair + originCookiePair
    activeGoTrueScenario = 'valid';
    expectedCodeChallenge = authUrl.searchParams.get('code_challenge') ?? '';
    const validCb = await handleConsumerAuthCallbackRequest(
      new Request(
        `http://localhost:3000/auth/callback?code=pkce-code-valid&state=${encodeURIComponent(oauthStateParam)}`,
        { headers: { Cookie: `${oauthCookiePair}; ${originCookiePair}` } },
      ),
      {
        db,
        nonceStore,
        config: internalConfig,
        nodeEnvOverride: 'production',
        inviteSecretsOverride: TEST_INVITE_SECRETS,
        goTrueOptions: mockGoTrueOptions,
      },
    );
    expect(validCb.status).toBe(303);
    expect(validCb.headers.get('location')).toBe('/igrejas/igreja-esperanca');

    const cbCookies = getSetCookies(validCb);
    expect(extractCookieRawLine(cbCookies, ARK_OAUTH_STATE_COOKIE_NAME)).toContain('Max-Age=0');
    expect(extractCookieRawLine(cbCookies, ARK_ORIGIN_COOKIE_NAME)).toContain('Max-Age=0');

    const issuedSessionCookie = extractCookiePair(cbCookies, ARK_CONSUMER_SESSION_COOKIE_NAME);
    expect(issuedSessionCookie).toBeTruthy();
    const internalToken = issuedSessionCookie!.split('=')[1];
    const verifiedInternal = await verifyHs256Jwt(internalToken, internalConfig.jwtSecret, {
      jwtConfig: internalConfig.jwtConfig,
    });
    expect(verifiedInternal.capability).toBe('web_consumer');
    expect(verifiedInternal.aud).toBe('arka_web_consumer');
    // Converged 1:1 with the pre-existing email account!
    expect(verifiedInternal.sub).toBe(preSignupJson.account.id);

    // Session endpoint accepts the issued internal JWT and reflects converged person_ref + providers
    const sessionCheck = await handleStage2bRequest(
      new Request('http://localhost:3000/api/auth/consumer/session', {
        headers: { Cookie: issuedSessionCookie! },
      }),
      { db, rateLimiter, nonceStore, config: internalConfig },
    );
    expect(sessionCheck.status).toBe(200);
    const sessionCheckJson = (await sessionCheck.json()) as {
      authenticated: boolean;
      capability: string;
      aud: string;
      account: { id: string; personRef: string; authProviders: string[] };
    };
    expect(sessionCheckJson.authenticated).toBe(true);
    expect(sessionCheckJson.capability).toBe('web_consumer');
    expect(sessionCheckJson.aud).toBe('arka_web_consumer');
    expect(sessionCheckJson.account.personRef).toBe(preSignupJson.account.personRef);
    expect(sessionCheckJson.account.authProviders.sort()).toEqual(['email', 'google']);

    // Zero silent church_memberships created!
    const zeroMemberships = await db.asService((q) =>
      q<{ cnt: number }>(
        `SELECT count(*)::int AS cnt FROM public.church_memberships WHERE account_id = $1::uuid`,
        [preSignupJson.account.id],
      ),
    );
    expect(zeroMemberships[0]?.cnt).toBe(0);

    // Negative 5: Replay of same PKCE callback (?code=&state= + same cookie) rejected 400
    const replayCb = await handleConsumerAuthCallbackRequest(
      new Request(
        `http://localhost:3000/auth/callback?code=pkce-code-valid&state=${encodeURIComponent(oauthStateParam)}`,
        { headers: { Cookie: oauthCookiePair! } },
      ),
      {
        db,
        nonceStore,
        config: internalConfig,
        nodeEnvOverride: 'production',
        inviteSecretsOverride: TEST_INVITE_SECRETS,
        goTrueOptions: mockGoTrueOptions,
      },
    );
    expect(replayCb.status).toBe(400);
    expect(await replayCb.json()).toMatchObject({ error: 'OAUTH_STATE_REPLAYED' });
  });

  it('P0-6. GoTrue recovery dispatches real /auth/v1/recover for email accounts, blocks Google-only (OBS-38), and fails 503 if provider dispatch fails', async () => {
    let recoverMode: 'ok' | 'fail' = 'ok';
    let dispatchedTo: string[] = [];

    const recoveryAdapter = new SupabaseGoTrueAuthConsumerAdapter({
      supabaseUrl: 'https://project.supabase.co',
      supabaseAnonKey: 'anon-key-rec',
      supabaseServiceRoleKey: 'service-key-rec',
      supabaseJwtSecret: 'gotrue-external-jwt-secret-min-32-chars!!',
      publicCallbackUrl: 'http://localhost:3000/auth/callback',
      fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const urlStr = String(input);
        if (urlStr.includes('/rest/v1/accounts')) {
          if (urlStr.includes('google-only')) {
            return new Response(
              JSON.stringify([{ id: '1', status: 'active', auth_providers: ['google'] }]),
              { status: 200 },
            );
          }
          if (urlStr.includes('email-user')) {
            return new Response(
              JSON.stringify([{ id: '2', status: 'active', auth_providers: ['email'] }]),
              { status: 200 },
            );
          }
          return new Response(JSON.stringify([]), { status: 200 });
        }
        if (urlStr.includes('/auth/v1/recover')) {
          if (recoverMode === 'fail') {
            return new Response(JSON.stringify({ error: 'smtp_down' }), { status: 500 });
          }
          const body = JSON.parse(String(init?.body ?? '{}')) as { email?: string };
          if (body.email) dispatchedTo.push(body.email);
          return new Response(JSON.stringify({}), { status: 200 });
        }
        return new Response(JSON.stringify({}), { status: 404 });
      }) as typeof fetch,
    });

    // Google-only blocked (OBS-38), anti-enumeration 202, zero /auth/v1/recover call
    const googleRec = await recoveryAdapter.requestRecovery({ email: 'google-only@arka.test' });
    expect(googleRec.status).toBe(202);
    expect(dispatchedTo).toHaveLength(0);

    // Email+password dispatches real /auth/v1/recover and returns 202
    const emailRec = await recoveryAdapter.requestRecovery({ email: 'email-user@arka.test' });
    expect(emailRec.status).toBe(202);
    expect(dispatchedTo).toEqual(['email-user@arka.test']);

    // If GoTrue /auth/v1/recover fails in production, NEVER pretend email was dispatched!
    recoverMode = 'fail';
    const failedRec = await recoveryAdapter.requestRecovery({ email: 'email-user@arka.test' });
    expect(failedRec.ok).toBe(false);
    expect(failedRec.status).toBe(503);
    expect(failedRec.error).toBe('GOTRUE_RECOVERY_DISPATCH_FAILED');
  });
});
