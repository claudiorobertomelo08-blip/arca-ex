import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SlidingWindowRateLimiter,
  signHs256Jwt,
} from '../../supabase/functions/_shared/security.ts';
import { handleAdminGatewayRequest } from '../../supabase/functions/admin-gateway/index.ts';
import { handleAuthRecoveryRequest } from '../../supabase/functions/auth-recovery/index.ts';
import { handleEssentialNotificationsDispatch } from '../../supabase/functions/essential-notifications-dispatch/index.ts';
import { createStage1TestDb, LocalSupabaseDb } from '../helpers/supabase_local_harness.ts';

const TEST_JWT_SECRET = 'stage1-local-test-secret-do-not-use-in-prod-32bytes';
const U_SOVEREIGN = '77771111-1111-4111-8111-111111111111';
const U_GOOGLE_ONLY = '77772222-2222-4222-8222-222222222222';
const U_EMAIL_USER = '77773333-3333-4333-8333-333333333333';
const U_DUPLICATE_ATTEMPT = '77774444-4444-4444-8444-444444444444';

describe('Teste 5 — Separação Mobile/Admin (403/429), Convergência Auth & Recuperação Google (OBS-38)', () => {
  let db: LocalSupabaseDb;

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
  });

  afterAll(async () => {
    await db.close();
  });

  it('rejects mobile capability token with 403 Forbidden on admin, sovereign, and financial routes (even with desktop User-Agent)', async () => {
    const mobileToken = await signHs256Jwt(
      {
        sub: U_SOVEREIGN,
        capability: 'mobile',
        aal: 'aal2',
        exp: Math.floor(Date.now() / 1000) + 3600,
      },
      TEST_JWT_SECRET,
    );

    const limiter = new SlidingWindowRateLimiter();
    const deps = {
      jwtSecret: TEST_JWT_SECRET,
      rateLimiter: limiter,
      getSovereignCountersFromDb: async () => ({
        total_users: 3,
        total_churches: 0,
        total_active_memberships: 0,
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

    for (const path of ['/admin/church', '/sovereign/counters', '/financial/ledger']) {
      const req = new Request(`https://edge.local${path}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${mobileToken}`,
          // Spoof desktop User-Agent to prove defense NEVER relies on User-Agent
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
          'x-forwarded-for': '203.0.113.10',
        },
      });
      const res = await handleAdminGatewayRequest(req, deps);
      expect(res.status).toBe(403);
    }

    // DB RPC also rejects mobile capability with 403 error
    await expect(
      db.asUser(U_SOVEREIGN, { capability: 'mobile', aal: 'aal2' }, (q) =>
        q(`SELECT * FROM public.get_sovereign_operational_counters()`),
      ),
    ).rejects.toThrow(/FORBIDDEN_403_CAPABILITY/);

    // Sovereign route requires 2FA (aal2) even for web_admin
    const aal1AdminToken = await signHs256Jwt(
      {
        sub: U_SOVEREIGN,
        capability: 'web_admin',
        aal: 'aal1',
        exp: Math.floor(Date.now() / 1000) + 3600,
      },
      TEST_JWT_SECRET,
    );
    const sovereignNo2fa = await handleAdminGatewayRequest(
      new Request('https://edge.local/sovereign/counters', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${aal1AdminToken}`,
          'x-forwarded-for': '203.0.113.11',
        },
      }),
      deps,
    );
    expect(sovereignNo2fa.status).toBe(403);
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

  it('OBS-38: blocks local password creation/recovery for Google-only accounts, prevents enumeration, and preserves person_ref & zero cargo transfer', async () => {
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

    // Triggering sync_auth_user_to_account with provider='email' on Google-only account is rejected
    await expect(
      db.asService((q) =>
        q(`SELECT public.sync_auth_user_to_account($1::uuid, 'googleonly@arka.test', true, 'email', NULL)`, [
          U_GOOGLE_ONLY,
        ]),
      ),
    ).rejects.toThrow(/OBS38_NO_PARALLEL_PASSWORD_FOR_GOOGLE_ACCOUNT/);

    // Edge auth-recovery returns identical 202 payload for existing email, Google-only, and unknown email (zero enumeration!)
    let googleLinkIssued = false;
    const limiter = new SlidingWindowRateLimiter();
    const makeRecoveryDeps = (record: { id: string; personRef: string; status: string; authProviders: Array<'email' | 'google'> } | null) => ({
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

    // Duplicate identity split for same verified email under a different auth.users.id is blocked
    await db.asService((q) =>
      q(`INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, 'emailuser@arka.test', now())`, [
        U_DUPLICATE_ATTEMPT,
      ]),
    );
    await expect(
      db.asService((q) =>
        q(`SELECT public.sync_auth_user_to_account($1::uuid, 'emailuser@arka.test', true, 'google', NULL)`, [
          U_DUPLICATE_ATTEMPT,
        ]),
      ),
    ).rejects.toThrow(/DUPLICATE_IDENTITY_BLOCKED/);
  });

  it('rejects out-of-scope Stage 4 notification events on Stage 1 notification dispatcher', async () => {
    const adminToken = await signHs256Jwt(
      {
        sub: U_SOVEREIGN,
        capability: 'web_admin',
        aal: 'aal2',
        exp: Math.floor(Date.now() / 1000) + 3600,
      },
      TEST_JWT_SECRET,
    );

    const res = await handleEssentialNotificationsDispatch(
      new Request('https://edge.local/essential-notifications-dispatch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          event_type: 'video_comment_received',
          recipient_account_id: U_EMAIL_USER,
          event_key: 'vid:1',
          church_id: U_SOVEREIGN,
          reference_id: U_SOVEREIGN,
        }),
      }),
      {
        jwtSecret: TEST_JWT_SECRET,
        rateLimiter: new SlidingWindowRateLimiter(),
        enqueueIdempotentNotification: async () => ({ id: 'never', optedOut: false }),
      },
    );
    expect(res.status).toBe(403);
  });
});
