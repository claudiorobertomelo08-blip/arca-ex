import http from 'node:http';
import { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  JwtValidationConfig,
  SlidingWindowRateLimiter,
  registerDenoServe,
  signHs256Jwt,
  verifyHs256Jwt,
} from '../../supabase/functions/_shared/security.ts';
import {
  createAdminGatewayEntrypoint,
  handleAdminGatewayRequest,
} from '../../supabase/functions/admin-gateway/index.ts';
import {
  createAuthRecoveryEntrypoint,
  handleAuthRecoveryRequest,
} from '../../supabase/functions/auth-recovery/index.ts';
import {
  createEssentialNotificationsEntrypoint,
  handleEssentialNotificationsDispatch,
} from '../../supabase/functions/essential-notifications-dispatch/index.ts';
import { createStage1TestDb, LocalSupabaseDb } from '../helpers/supabase_local_harness.ts';

const TEST_JWT_SECRET = 'stage1-local-test-secret-do-not-use-in-prod-32bytes';
const JWT_CONFIG: JwtValidationConfig = {
  issuer: 'arka-ex-auth',
  mobileAudience: 'arka_mobile',
  adminAudience: 'arka_web_admin',
};

const U_SOVEREIGN = '77771111-1111-4111-8111-111111111111';
const U_GOOGLE_ONLY = '77772222-2222-4222-8222-222222222222';
const U_EMAIL_USER = '77773333-3333-4333-8333-333333333333';
const U_AUTO_FLOW = '77775555-5555-4555-8555-555555555555';
const U_UNVERIFIED_OAUTH = '77776666-6666-4666-8666-666666666666';
const U_DUPLICATE_ATTEMPT = '77774444-4444-4444-8444-444444444444';

describe('Teste 5 — Auth Automático, JWT (iss/aud/capability), Entrypoints Edge, 403/429 & OBS-38', () => {
  let db: LocalSupabaseDb;
  let churchId: string;

  beforeAll(async () => {
    db = await createStage1TestDb();
    await db.createAuthUser({
      id: U_SOVEREIGN,
      email: 'sov5@arka.test',
      provider: 'email',
      isSovereignAdmin: true,
    });
    await db.createAuthUser({
      id: U_GOOGLE_ONLY,
      email: 'googleonly@arka.test',
      provider: 'google',
    });
    await db.createAuthUser({
      id: U_EMAIL_USER,
      email: 'emailuser@arka.test',
      provider: 'email',
    });

    const [ch] = await db.asUser(U_SOVEREIGN, { capability: 'web_admin' }, (q) =>
      q<{ id: string }>(
        `INSERT INTO public.churches (founder_account_id, slug, name) VALUES ($1, 'igreja-edge-5', 'Igreja Edge 5') RETURNING id`,
        [U_SOVEREIGN],
      ),
    );
    churchId = ch.id;
  });

  afterAll(async () => {
    await db.close();
  });

  it('automatically syncs auth.users & auth.identities -> public.accounts preserving person_ref 1:1 and blocking unverified OAuth/duplicates', async () => {
    // 1. Direct supabase_auth_admin INSERT on auth.users (unverified email) creates pending_verification account automatically
    await db.pg.exec('BEGIN');
    await db.pg.exec('SET LOCAL ROLE supabase_auth_admin');
    await db.pg.query(
      `INSERT INTO auth.users (id, email, email_confirmed_at, phone, raw_app_meta_data)
       VALUES ($1, 'autosync@arka.test', NULL, '+5511977770001', '{"provider":"email","providers":["email"]}'::jsonb)`,
      [U_AUTO_FLOW],
    );
    await db.pg.exec('COMMIT');

    const [accPending] = await db.asService((q) =>
      q<{ person_ref: string; status: string; auth_providers: string[]; email_verified_at: string | null }>(
        `SELECT person_ref, status::text, auth_providers, email_verified_at FROM public.accounts WHERE id = $1`,
        [U_AUTO_FLOW],
      ),
    );
    expect(accPending.status).toBe('pending_verification');
    expect(accPending.auth_providers).toEqual(['email']);
    expect(accPending.email_verified_at).toBeNull();

    // 2. Email verification UPDATE on auth.users transitions status -> active automatically while keeping person_ref immutable
    await db.pg.exec('BEGIN');
    await db.pg.exec('SET LOCAL ROLE supabase_auth_admin');
    await db.pg.query(`UPDATE auth.users SET email_confirmed_at = now() WHERE id = $1`, [U_AUTO_FLOW]);
    await db.pg.exec('COMMIT');

    const [accVerified] = await db.asService((q) =>
      q<{ person_ref: string; status: string; email_verified_at: string | null }>(
        `SELECT person_ref, status::text, email_verified_at FROM public.accounts WHERE id = $1`,
        [U_AUTO_FLOW],
      ),
    );
    expect(accVerified.status).toBe('active');
    expect(accVerified.email_verified_at).not.toBeNull();
    expect(accVerified.person_ref).toBe(accPending.person_ref);

    // 3. Linking Google identity on auth.identities converges into the SAME 1:1 account & person_ref automatically
    await db.pg.exec('BEGIN');
    await db.pg.exec('SET LOCAL ROLE supabase_auth_admin');
    await db.pg.query(
      `INSERT INTO auth.identities (user_id, provider, provider_id, identity_data)
       VALUES ($1, 'google', $2, '{"email":"autosync@arka.test","email_verified":true}'::jsonb)`,
      [U_AUTO_FLOW, `google:${U_AUTO_FLOW}`],
    );
    await db.pg.exec('COMMIT');

    const [accConverged] = await db.asService((q) =>
      q<{ person_ref: string; auth_providers: string[] }>(
        `SELECT person_ref, auth_providers FROM public.accounts WHERE id = $1`,
        [U_AUTO_FLOW],
      ),
    );
    expect(accConverged.person_ref).toBe(accPending.person_ref);
    expect(accConverged.auth_providers.sort()).toEqual(['email', 'google']);

    // 4. Unverified Google OAuth user inserted into auth.users is blocked automatically
    await expect(
      db.asService((q) =>
        q(
          `INSERT INTO auth.users (id, email, email_confirmed_at, raw_app_meta_data)
           VALUES ($1, 'unverified_google@arka.test', NULL, '{"provider":"google"}'::jsonb)`,
          [U_UNVERIFIED_OAUTH],
        ),
      ),
    ).rejects.toThrow(/UNVERIFIED_OAUTH_EMAIL_BLOCKED/);

    // 5. Authenticated / anon callers cannot invoke sync_auth_user_to_account directly
    await expect(
      db.asUser(U_EMAIL_USER, {}, (q) =>
        q(`SELECT public.sync_auth_user_to_account($1::uuid, 'x@y.test', true, 'email', NULL)`, [
          U_EMAIL_USER,
        ]),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it('validates JWT signature, expiry, iss, aud, and capability-audience binding (positive and negative mobile/web_admin tests)', async () => {
    const exp = Math.floor(Date.now() / 1000) + 3600;

    // Positive mobile & web_admin verification
    const validMobile = await signHs256Jwt(
      {
        sub: U_EMAIL_USER,
        iss: JWT_CONFIG.issuer,
        aud: JWT_CONFIG.mobileAudience,
        capability: 'mobile',
        aal: 'aal1',
        exp,
      },
      TEST_JWT_SECRET,
    );
    const verifiedMobile = await verifyHs256Jwt(validMobile, TEST_JWT_SECRET, { jwtConfig: JWT_CONFIG });
    expect(verifiedMobile.capability).toBe('mobile');
    expect(verifiedMobile.aud).toBe('arka_mobile');

    const validAdmin = await signHs256Jwt(
      {
        sub: U_SOVEREIGN,
        iss: JWT_CONFIG.issuer,
        aud: JWT_CONFIG.adminAudience,
        capability: 'web_admin',
        aal: 'aal2',
        exp,
      },
      TEST_JWT_SECRET,
    );
    const verifiedAdmin = await verifyHs256Jwt(validAdmin, TEST_JWT_SECRET, { jwtConfig: JWT_CONFIG });
    expect(verifiedAdmin.capability).toBe('web_admin');
    expect(verifiedAdmin.aud).toBe('arka_web_admin');

    // Negative: wrong issuer (even with web_admin capability)
    const wrongIssuer = await signHs256Jwt(
      {
        sub: U_SOVEREIGN,
        iss: 'https://rogue-issuer.example',
        aud: JWT_CONFIG.adminAudience,
        capability: 'web_admin',
        aal: 'aal2',
        exp,
      },
      TEST_JWT_SECRET,
    );
    await expect(
      verifyHs256Jwt(wrongIssuer, TEST_JWT_SECRET, { jwtConfig: JWT_CONFIG }),
    ).rejects.toThrow(/INVALID_JWT_ISSUER/);

    // Negative: generic/wrong audience (e.g. 'authenticated') even with web_admin capability
    const wrongAud = await signHs256Jwt(
      {
        sub: U_SOVEREIGN,
        iss: JWT_CONFIG.issuer,
        aud: 'authenticated',
        capability: 'web_admin',
        aal: 'aal2',
        exp,
      },
      TEST_JWT_SECRET,
    );
    await expect(
      verifyHs256Jwt(wrongAud, TEST_JWT_SECRET, { jwtConfig: JWT_CONFIG }),
    ).rejects.toThrow(/INVALID_JWT_AUDIENCE/);

    // Negative: cross-audience forgery (capability='web_admin' paired with aud='arka_mobile')
    const forgedAdminWithMobileAud = await signHs256Jwt(
      {
        sub: U_SOVEREIGN,
        iss: JWT_CONFIG.issuer,
        aud: JWT_CONFIG.mobileAudience,
        capability: 'web_admin',
        aal: 'aal2',
        exp,
      },
      TEST_JWT_SECRET,
    );
    await expect(
      verifyHs256Jwt(forgedAdminWithMobileAud, TEST_JWT_SECRET, { jwtConfig: JWT_CONFIG }),
    ).rejects.toThrow(/INVALID_JWT_AUDIENCE/);

    // Negative: capability='mobile' paired with aud='arka_web_admin'
    const forgedMobileWithAdminAud = await signHs256Jwt(
      {
        sub: U_EMAIL_USER,
        iss: JWT_CONFIG.issuer,
        aud: JWT_CONFIG.adminAudience,
        capability: 'mobile',
        aal: 'aal1',
        exp,
      },
      TEST_JWT_SECRET,
    );
    await expect(
      verifyHs256Jwt(forgedMobileWithAdminAud, TEST_JWT_SECRET, { jwtConfig: JWT_CONFIG }),
    ).rejects.toThrow(/INVALID_JWT_AUDIENCE/);
  });

  it('rejects mobile capability with 403, enforces web_admin+aal2 on sovereign/admin gateways, and rejects invalid iss/aud with 401', async () => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const mobileToken = await signHs256Jwt(
      {
        sub: U_SOVEREIGN,
        iss: JWT_CONFIG.issuer,
        aud: JWT_CONFIG.mobileAudience,
        capability: 'mobile',
        aal: 'aal2',
        exp,
      },
      TEST_JWT_SECRET,
    );
    const validAdminAal2 = await signHs256Jwt(
      {
        sub: U_SOVEREIGN,
        iss: JWT_CONFIG.issuer,
        aud: JWT_CONFIG.adminAudience,
        capability: 'web_admin',
        aal: 'aal2',
        exp,
      },
      TEST_JWT_SECRET,
    );
    const wrongIssuerAdmin = await signHs256Jwt(
      {
        sub: U_SOVEREIGN,
        iss: 'wrong-iss',
        aud: JWT_CONFIG.adminAudience,
        capability: 'web_admin',
        aal: 'aal2',
        exp,
      },
      TEST_JWT_SECRET,
    );

    const limiter = new SlidingWindowRateLimiter();
    const deps = {
      jwtSecret: TEST_JWT_SECRET,
      jwtConfig: JWT_CONFIG,
      rateLimiter: limiter,
      getSovereignCountersFromDb: async () => ({
        total_users: 4,
        total_churches: 1,
        total_active_memberships: 1,
      }),
      verifyChurchContextFromDb: async () => true,
      writeSecurityAudit: async (entry: {
        actorAccountId: string | null;
        eventType: string;
        outcome: 'allowed' | 'denied' | 'error';
        safeMetadata: Record<string, unknown>;
      }) => {
        await db.asService((q) =>
          q(
            `SELECT public.log_security_event($1::uuid, $2::text, 'edge_gateway', NULL, NULL, $3::text, $4::jsonb)`,
            [entry.actorAccountId, entry.eventType, entry.outcome, JSON.stringify(entry.safeMetadata)],
          ),
        );
      },
    };

    // Positive mobile on mobile_or_admin route
    const mobileAllowed = await handleAdminGatewayRequest(
      new Request('https://edge.local/health', {
        method: 'GET',
        headers: { Authorization: `Bearer ${mobileToken}`, 'x-forwarded-for': '203.0.113.5' },
      }),
      deps,
    );
    expect(mobileAllowed.status).toBe(200);

    // Negative mobile -> 403 on admin/sovereign/financial even with Desktop User-Agent
    for (const path of ['/admin/church', '/sovereign/counters', '/financial/ledger']) {
      const res = await handleAdminGatewayRequest(
        new Request(`https://edge.local${path}`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${mobileToken}`,
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
            'x-forwarded-for': '203.0.113.10',
          },
        }),
        deps,
      );
      expect(res.status).toBe(403);
    }

    // Wrong issuer rejected with 401
    const wrongIssRes = await handleAdminGatewayRequest(
      new Request('https://edge.local/sovereign/counters', {
        method: 'GET',
        headers: { Authorization: `Bearer ${wrongIssuerAdmin}`, 'x-forwarded-for': '203.0.113.12' },
      }),
      deps,
    );
    expect(wrongIssRes.status).toBe(401);

    // Positive web_admin + aal2 -> 200 on sovereign counters
    const adminOk = await handleAdminGatewayRequest(
      new Request('https://edge.local/sovereign/counters', {
        method: 'GET',
        headers: { Authorization: `Bearer ${validAdminAal2}`, 'x-forwarded-for': '203.0.113.13' },
      }),
      deps,
    );
    expect(adminOk.status).toBe(200);

    // Sovereign route requires aal2 even for valid web_admin
    const aal1AdminToken = await signHs256Jwt(
      {
        sub: U_SOVEREIGN,
        iss: JWT_CONFIG.issuer,
        aud: JWT_CONFIG.adminAudience,
        capability: 'web_admin',
        aal: 'aal1',
        exp,
      },
      TEST_JWT_SECRET,
    );
    const sovereignNo2fa = await handleAdminGatewayRequest(
      new Request('https://edge.local/sovereign/counters', {
        method: 'GET',
        headers: { Authorization: `Bearer ${aal1AdminToken}`, 'x-forwarded-for': '203.0.113.11' },
      }),
      deps,
    );
    expect(sovereignNo2fa.status).toBe(403);

    // DB RPC also rejects mobile capability with 403 error
    await expect(
      db.asUser(U_SOVEREIGN, { capability: 'mobile', aal: 'aal2' }, (q) =>
        q(`SELECT * FROM public.get_sovereign_operational_counters()`),
      ),
    ).rejects.toThrow(/FORBIDDEN_403_CAPABILITY/);
  });

  it('executes Edge Function entrypoints over local HTTP loopback, fails closed without env (503), and verifies Deno.serve hook', async () => {
    // 1. Verify Deno.serve registration helper registers cleanly when Deno runtime global is present
    let servedHandler: ((req: Request) => Promise<Response> | Response) | null = null;
    (globalThis as { Deno?: { serve?: (fn: (req: Request) => Promise<Response> | Response) => void } }).Deno = {
      serve: (fn) => {
        servedHandler = fn;
      },
    };
    try {
      const registered = registerDenoServe(createAdminGatewayEntrypoint(() => null));
      expect(registered).toBe(true);
      expect(servedHandler).not.toBeNull();
      // Without configured runtime env vars, entrypoint fails closed cleanly with 503
      const failClosedRes = await servedHandler!(new Request('http://127.0.0.1/admin/context/verify'));
      expect(failClosedRes.status).toBe(503);
    } finally {
      delete (globalThis as { Deno?: unknown }).Deno;
    }

    // 2. Real Node HTTP loopback server exercising all 3 Edge entrypoints with live PGlite queries
    const limiter = new SlidingWindowRateLimiter();
    const adminEntrypoint = createAdminGatewayEntrypoint({
      jwtSecret: TEST_JWT_SECRET,
      jwtConfig: JWT_CONFIG,
      rateLimiter: limiter,
      getSovereignCountersFromDb: async (claims) => {
        const [row] = await db.asUser(
          claims.sub,
          { capability: claims.capability, aal: claims.aal },
          (q) =>
            q<{ total_users: number; total_churches: number; total_active_memberships: number }>(
              `SELECT * FROM public.get_sovereign_operational_counters()`,
            ),
        );
        return {
          total_users: Number(row.total_users),
          total_churches: Number(row.total_churches),
          total_active_memberships: Number(row.total_active_memberships),
        };
      },
      verifyChurchContextFromDb: async (accountId, cId) => {
        const [row] = await db.asUser(accountId, {}, (q) =>
          q<{ ok: boolean }>(`SELECT public.has_active_church_membership($1::uuid) AS ok`, [cId]),
        );
        return row.ok;
      },
      writeSecurityAudit: async () => {},
    });

    const recoveryEntrypoint = createAuthRecoveryEntrypoint({
      rateLimiter: limiter,
      findAccountByEmail: async (email) => {
        const rows = await db.asService((q) =>
          q<{ id: string; person_ref: string; status: string; auth_providers: Array<'email' | 'google'> }>(
            `SELECT id, person_ref::text, status::text, auth_providers FROM public.accounts WHERE auth_email = $1`,
            [email],
          ),
        );
        if (!rows[0]) return null;
        return {
          id: rows[0].id,
          personRef: rows[0].person_ref,
          status: rows[0].status,
          authProviders: rows[0].auth_providers,
        };
      },
      issueEmailRecoveryLink: async () => {},
      writeSecurityAudit: async () => {},
    });

    const notifEntrypoint = createEssentialNotificationsEntrypoint({
      jwtSecret: TEST_JWT_SECRET,
      jwtConfig: JWT_CONFIG,
      rateLimiter: limiter,
      enqueueIdempotentNotification: async (input) => {
        const [res] = await db.asService((q) =>
          q<{ id: string }>(
            `SELECT public.enqueue_essential_notification($1::uuid, $2::text, $3::public.notification_event_type, $4::uuid, $5::uuid, $6::jsonb) AS id`,
            [
              input.recipientAccountId,
              input.eventKey,
              input.eventType,
              input.churchId,
              input.referenceId,
              JSON.stringify(input.payload),
            ],
          ),
        );
        return { id: res.id, optedOut: false };
      },
    });

    const server = http.createServer(async (nodeReq, nodeRes) => {
      const chunks: Buffer[] = [];
      for await (const c of nodeReq) chunks.push(Buffer.from(c));
      const bodyStr = Buffer.concat(chunks).toString('utf8');
      const fullUrl = `http://127.0.0.1${nodeReq.url ?? '/'}`;
      const webReq = new Request(fullUrl, {
        method: nodeReq.method,
        headers: nodeReq.headers as Record<string, string>,
        body: nodeReq.method === 'GET' || nodeReq.method === 'HEAD' ? undefined : bodyStr,
      });

      let webRes: Response;
      if (nodeReq.url?.startsWith('/auth-recovery')) {
        webRes = await recoveryEntrypoint(webReq);
      } else if (nodeReq.url?.startsWith('/essential-notifications-dispatch')) {
        webRes = await notifEntrypoint(webReq);
      } else {
        webRes = await adminEntrypoint(webReq);
      }

      nodeRes.statusCode = webRes.status;
      webRes.headers.forEach((v: string, k: string) => nodeRes.setHeader(k, v));
      nodeRes.end(await webRes.text());
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;

    try {
      const adminToken = await signHs256Jwt(
        {
          sub: U_SOVEREIGN,
          iss: JWT_CONFIG.issuer,
          aud: JWT_CONFIG.adminAudience,
          capability: 'web_admin',
          aal: 'aal2',
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
        TEST_JWT_SECRET,
      );

      // HTTP call -> admin-gateway -> PGlite get_sovereign_operational_counters()
      const countersRes = await fetch(`${base}/sovereign/counters`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(countersRes.status).toBe(200);
      const countersJson = (await countersRes.json()) as { counters: { total_churches: number } };
      expect(countersJson.counters.total_churches).toBe(1);

      // HTTP call -> admin-gateway -> ADR-002 context verification -> PGlite has_active_church_membership()
      const ctxRes = await fetch(`${base}/admin/context/verify`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ church_id: churchId }),
      });
      expect(ctxRes.status).toBe(200);

      // HTTP call -> Stage 4 route rejected 404
      const videoRouteRes = await fetch(`${base}/admin/video-upload`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(videoRouteRes.status).toBe(404);

      // HTTP call -> auth-recovery -> 202 anti-enumeration
      const recRes = await fetch(`${base}/auth-recovery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'googleonly@arka.test' }),
      });
      expect(recRes.status).toBe(202);

      // HTTP call -> essential-notifications-dispatch -> 200 -> PGlite essential_notifications
      const notifRes = await fetch(`${base}/essential-notifications-dispatch`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event_type: 'membership_decided',
          recipient_account_id: U_EMAIL_USER,
          event_key: 'http-loopback-test-1',
          church_id: churchId,
          reference_id: churchId,
        }),
      });
      expect(notifRes.status).toBe(200);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('enforces Stage 1 Edge & Auth recovery rate limiting (429 Too Many Requests)', async () => {
    const limiter = new SlidingWindowRateLimiter();
    let issuedCount = 0;

    const deps = {
      rateLimiter: limiter,
      findAccountByEmail: async () => ({
        id: U_EMAIL_USER,
        personRef: 'p1',
        status: 'active',
        authProviders: ['email'] as Array<'email' | 'google'>,
      }),
      issueEmailRecoveryLink: async () => {
        issuedCount += 1;
      },
      writeSecurityAudit: async () => {},
    };

    const now = 1_700_000_000_000;
    for (let i = 0; i < 4; i++) {
      const res = await handleAuthRecoveryRequest(
        new Request('https://edge.local/auth-recovery', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.7' },
          body: JSON.stringify({ email: 'emailuser@arka.test' }),
        }),
        deps,
        now + i * 100,
      );
      expect(res.status).toBe(202);
    }
    expect(issuedCount).toBe(4);

    // 5th attempt within window returns 429
    const blocked = await handleAuthRecoveryRequest(
      new Request('https://edge.local/auth-recovery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.7' },
        body: JSON.stringify({ email: 'emailuser@arka.test' }),
      }),
      deps,
      now + 500,
    );
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('Retry-After')).toBeTruthy();
  });

  it('OBS-38: automatically blocks parallel local password on Google-only identity insert, prevents enumeration, and blocks duplicate email split', async () => {
    const [canGoogle] = await db.asService((q) =>
      q<{ ok: boolean }>(`SELECT public.can_use_local_password_recovery($1::uuid) AS ok`, [
        U_GOOGLE_ONLY,
      ]),
    );
    expect(canGoogle.ok).toBe(false);

    const [canEmail] = await db.asService((q) =>
      q<{ ok: boolean }>(`SELECT public.can_use_local_password_recovery($1::uuid) AS ok`, [
        U_EMAIL_USER,
      ]),
    );
    expect(canEmail.ok).toBe(true);

    // Automatic auth.identities trigger blocks adding 'email' password provider to Google-only account
    await expect(
      db.asService((q) =>
        q(
          `INSERT INTO auth.identities (user_id, provider, provider_id)
           VALUES ($1, 'email', $2)`,
          [U_GOOGLE_ONLY, `email:${U_GOOGLE_ONLY}`],
        ),
      ),
    ).rejects.toThrow(/OBS38_NO_PARALLEL_PASSWORD_FOR_GOOGLE_ACCOUNT/);

    // Edge auth-recovery returns identical 202 payload for Google-only and unknown email (zero enumeration!)
    let googleLinkIssued = false;
    const limiter = new SlidingWindowRateLimiter();
    const makeRecoveryDeps = (
      record: { id: string; personRef: string; status: string; authProviders: Array<'email' | 'google'> } | null,
    ) => ({
      rateLimiter: limiter,
      findAccountByEmail: async () => record,
      issueEmailRecoveryLink: async () => {
        googleLinkIssued = true;
      },
      writeSecurityAudit: async (entry: {
        actorAccountId: string | null;
        eventType: string;
        outcome: 'allowed' | 'denied' | 'error';
        safeMetadata: Record<string, unknown>;
      }) => {
        await db.asService((q) =>
          q(
            `SELECT public.log_security_event($1::uuid, $2::text, 'accounts', $1::uuid, NULL, $3::text, $4::jsonb)`,
            [entry.actorAccountId, entry.eventType, entry.outcome, JSON.stringify(entry.safeMetadata)],
          ),
        );
      },
    });

    const resGoogle = await handleAuthRecoveryRequest(
      new Request('https://edge.local/auth-recovery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.20' },
        body: JSON.stringify({ email: 'googleonly@arka.test' }),
      }),
      makeRecoveryDeps({
        id: U_GOOGLE_ONLY,
        personRef: 'p-google',
        status: 'active',
        authProviders: ['google'],
      }),
    );
    const resUnknown = await handleAuthRecoveryRequest(
      new Request('https://edge.local/auth-recovery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.21' },
        body: JSON.stringify({ email: 'doesnotexist@arka.test' }),
      }),
      makeRecoveryDeps(null),
    );
    expect(googleLinkIssued).toBe(false);
    expect(resGoogle.status).toBe(202);
    expect(resUnknown.status).toBe(202);
    expect(await resGoogle.text()).toEqual(await resUnknown.text());

    // Duplicate identity split on INSERT INTO auth.users for already registered email is blocked AUTOMATICALLY by trigger
    await expect(
      db.asService((q) =>
        q(
          `INSERT INTO auth.users (id, email, email_confirmed_at, raw_app_meta_data)
           VALUES ($1, 'emailuser@arka.test', now(), '{"provider":"google"}'::jsonb)`,
          [U_DUPLICATE_ATTEMPT],
        ),
      ),
    ).rejects.toThrow(/DUPLICATE_IDENTITY_BLOCKED/);
  });

  it('rejects mobile capability (403) and Stage 4 notification events (403) on Stage 1 notification dispatcher', async () => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const mobileToken = await signHs256Jwt(
      {
        sub: U_EMAIL_USER,
        iss: JWT_CONFIG.issuer,
        aud: JWT_CONFIG.mobileAudience,
        capability: 'mobile',
        aal: 'aal1',
        exp,
      },
      TEST_JWT_SECRET,
    );
    const adminToken = await signHs256Jwt(
      {
        sub: U_SOVEREIGN,
        iss: JWT_CONFIG.issuer,
        aud: JWT_CONFIG.adminAudience,
        capability: 'web_admin',
        aal: 'aal2',
        exp,
      },
      TEST_JWT_SECRET,
    );

    const mobileRes = await handleEssentialNotificationsDispatch(
      new Request('https://edge.local/essential-notifications-dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mobileToken}` },
        body: JSON.stringify({
          event_type: 'membership_decided',
          recipient_account_id: U_EMAIL_USER,
          event_key: 'm:1',
          church_id: churchId,
          reference_id: churchId,
        }),
      }),
      {
        jwtSecret: TEST_JWT_SECRET,
        jwtConfig: JWT_CONFIG,
        rateLimiter: new SlidingWindowRateLimiter(),
        enqueueIdempotentNotification: async () => ({ id: 'never', optedOut: false }),
      },
    );
    expect(mobileRes.status).toBe(403);

    const stage4Res = await handleEssentialNotificationsDispatch(
      new Request('https://edge.local/essential-notifications-dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          event_type: 'video_comment_received',
          recipient_account_id: U_EMAIL_USER,
          event_key: 'vid:1',
          church_id: churchId,
          reference_id: churchId,
        }),
      }),
      {
        jwtSecret: TEST_JWT_SECRET,
        jwtConfig: JWT_CONFIG,
        rateLimiter: new SlidingWindowRateLimiter(),
        enqueueIdempotentNotification: async () => ({ id: 'never', optedOut: false }),
      },
    );
    expect(stage4Res.status).toBe(403);
  });
});
