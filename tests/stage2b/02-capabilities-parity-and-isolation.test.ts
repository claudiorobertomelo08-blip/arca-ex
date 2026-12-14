import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SlidingWindowRateLimiter,
  InviteStateNonceStore,
  getJwtValidationConfig,
  sanitizeAuditMetadata,
  signHs256Jwt,
  type InviteServerSecrets,
} from '../../supabase/functions/_shared/security.ts';
import { handleAdminGatewayRequest } from '../../supabase/functions/admin-gateway/index.ts';
import { handleEssentialNotificationsDispatch } from '../../supabase/functions/essential-notifications-dispatch/index.ts';
import {
  createStage2Db,
  STAGE2_SEED_IDS,
  type Stage2Db,
} from '../../src/server/stage2/db.ts';
import { getStage2RuntimeConfig, type Stage2RuntimeConfig } from '../../src/server/stage2/crypto.ts';
import { handleStage2AdminRequest } from '../../src/server/stage2/router.ts';
import { handleStage2bRequest } from '../../src/server/stage2b/router.ts';
import {
  extractAndScrubInviteFragment,
  extractInitialHttpPathFromJoinLink,
} from '../../src/lib/inviteFragment.ts';

// Sandbox-only test secrets (NEVER real production secrets)
const TEST_SANDBOX_INVITE_SECRETS: InviteServerSecrets = {
  inviteHmacPepper: 'sandbox-only-b2-hmac-pepper-secret-0123456789abcdef',
  authStateSecret: 'sandbox-only-b2-auth-state-secret-fedcba9876543210',
};

function extractSetCookiePair(setCookieHeader: string | null): string {
  if (!setCookieHeader) return '';
  return setCookieHeader.split(';')[0]?.trim() ?? '';
}

function extractRawCodeFromFragmentJoinPath(joinPath: string): string {
  const parsed = new URL(`https://arkaex.example.test${joinPath}`);
  expect(parsed.search).toBe('');
  expect(parsed.hash.startsWith('#c=')).toBe(true);
  const code = new URLSearchParams(parsed.hash.slice(1)).get('c');
  expect(code).toBeTruthy();
  return code!;
}

describe('Etapa 2B — Bloco B2: Capabilities (web_consumer/mobile parity), Isolamento Soberano (403) e Criptografia de Convites QR', () => {
  let db: Stage2Db;
  let rateLimiter: SlidingWindowRateLimiter;
  let nonceStore: InviteStateNonceStore;
  let config: Stage2RuntimeConfig;

  const extraFreshUserId = 'b2000000-0000-4000-8000-000000000001';
  const extraMemberChurchBOnlyId = 'b2000000-0000-4000-8000-000000000002';
  const extraBlockedUserId = 'b2000000-0000-4000-8000-000000000003';
  const extraRemovedUserId = 'b2000000-0000-4000-8000-000000000004';
  const extraRejectedUserId = 'b2000000-0000-4000-8000-000000000005';
  const extraPendingUserId = 'b2000000-0000-4000-8000-000000000006';
  const extraEndedUserId = 'b2000000-0000-4000-8000-000000000007';
  const extraUnverifiedUserId = 'b2000000-0000-4000-8000-000000000008';
  const founderBId = 'b2000000-0000-4000-8000-000000000009';
  const churchVerifiedBId = 'b2111111-1111-4111-8111-111111111101';

  const makeToken = async (
    sub: string,
    capability: 'mobile' | 'web_consumer' | 'web_admin',
    aal: 'aal1' | 'aal2' = 'aal1',
  ) => {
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
  };

  const call2b = (
    path: string,
    init: RequestInit = {},
    opts?: {
      nowMs?: number;
      secrets?: Partial<InviteServerSecrets>;
      ttlMs?: number;
      rl?: SlidingWindowRateLimiter;
    },
  ) =>
    handleStage2bRequest(new Request(`https://arkaex.example.test${path}`, init), {
      db,
      rateLimiter: opts?.rl ?? rateLimiter,
      nonceStore,
      config,
      nowMs: opts?.nowMs,
      inviteSecretsOverride: opts?.secrets ?? TEST_SANDBOX_INVITE_SECRETS,
      inviteStateTtlMs: opts?.ttlMs,
    });

  beforeAll(async () => {
    db = await createStage2Db({ seedData: true });
    rateLimiter = new SlidingWindowRateLimiter();
    nonceStore = new InviteStateNonceStore();
    config = getStage2RuntimeConfig();

    await db.asService(async (q) => {
      for (const u of [
        { id: extraFreshUserId, email: 'fresh-b2@arka.test', verified: true },
        { id: extraMemberChurchBOnlyId, email: 'member-b-only@arka.test', verified: true },
        { id: extraBlockedUserId, email: 'blocked-b2@arka.test', verified: true },
        { id: extraRemovedUserId, email: 'removed-b2@arka.test', verified: true },
        { id: extraRejectedUserId, email: 'rejected-b2@arka.test', verified: true },
        { id: extraPendingUserId, email: 'pending-b2@arka.test', verified: true },
        { id: extraEndedUserId, email: 'ended-b2@arka.test', verified: true },
        { id: extraUnverifiedUserId, email: 'unverified-b2@arka.test', verified: false },
        { id: founderBId, email: 'founder-b-b2@arka.test', verified: true },
      ]) {
        await q(
          `INSERT INTO auth.users (id, email, email_confirmed_at, raw_app_meta_data)
           VALUES ($1, $2, $3, '{"provider":"email","providers":["email"]}'::jsonb)
           ON CONFLICT (id) DO NOTHING`,
          [u.id, u.email, u.verified ? new Date().toISOString() : null],
        );
        await q(
          `INSERT INTO auth.identities (user_id, provider, provider_id, identity_data)
           VALUES ($1, 'email', $2, $3::jsonb)
           ON CONFLICT (user_id, provider) DO NOTHING`,
          [u.id, `email:${u.id}`, JSON.stringify({ email: u.email, email_verified: u.verified })],
        );
        await q(
          `INSERT INTO public.public_profiles (account_id, display_name)
           VALUES ($1, $2)
           ON CONFLICT (account_id) DO NOTHING`,
          [u.id, u.email.split('@')[0]],
        );
      }

      // Create second verified church (B) owned by founderBId
      await q(
        `INSERT INTO public.churches (
           id, founder_account_id, slug, name, city, state_uf, verification_status, verified_by_account_id, verified_at
         ) VALUES (
           $1, $2, 'igreja-verificada-b2', 'Igreja Verificada B2', 'Curitiba', 'PR', 'verified', $3, now()
         ) ON CONFLICT (id) DO NOTHING`,
        [churchVerifiedBId, founderBId, STAGE2_SEED_IDS.sovereignId],
      );

      // Basic active member in Church B (no admin role) & another basic active member in Esperança
      await q(
        `INSERT INTO public.church_memberships (account_id, church_id, status, decided_at, decided_by_account_id)
         VALUES
           ($1, $2, 'active', now(), $3),
           ($1, $4, 'active', now(), $5)
         ON CONFLICT DO NOTHING`,
        [
          extraMemberChurchBOnlyId,
          churchVerifiedBId,
          founderBId,
          STAGE2_SEED_IDS.churchEsperancaId,
          STAGE2_SEED_IDS.pastorId,
        ],
      );

      // D2B-08 preconditions on Esperança
      await q(
        `INSERT INTO public.church_memberships (account_id, church_id, status, decided_at, decided_by_account_id, ended_at)
         VALUES
           ($1, $6, 'blocked', now(), $7, now()),
           ($2, $6, 'removed_by_church', now(), $7, now()),
           ($3, $6, 'rejected', now(), $7, NULL),
           ($4, $6, 'pending', NULL, NULL, NULL),
           ($5, $6, 'ended_by_user', now(), $5, now())
         ON CONFLICT DO NOTHING`,
        [
          extraBlockedUserId,
          extraRemovedUserId,
          extraRejectedUserId,
          extraPendingUserId,
          extraEndedUserId,
          STAGE2_SEED_IDS.churchEsperancaId,
          STAGE2_SEED_IDS.pastorId,
        ],
      );
    });
  });

  afterAll(async () => {
    await db.close();
  });

  it('fails closed (503) when invite server secrets are missing, weak, placeholder, or identical', async () => {
    const pastorWebToken = await makeToken(STAGE2_SEED_IDS.pastorId, 'web_consumer');
    const freshWebToken = await makeToken(extraFreshUserId, 'web_consumer');

    const badSecretConfigs: Array<Partial<InviteServerSecrets>> = [
      { inviteHmacPepper: '', authStateSecret: TEST_SANDBOX_INVITE_SECRETS.authStateSecret },
      { inviteHmacPepper: 'too-short', authStateSecret: TEST_SANDBOX_INVITE_SECRETS.authStateSecret },
      {
        inviteHmacPepper: 'CHANGE_ME_placeholder_secret_value_over_32_chars',
        authStateSecret: TEST_SANDBOX_INVITE_SECRETS.authStateSecret,
      },
      {
        inviteHmacPepper: TEST_SANDBOX_INVITE_SECRETS.inviteHmacPepper,
        authStateSecret: TEST_SANDBOX_INVITE_SECRETS.inviteHmacPepper,
      },
    ];

    const prevPepper = process.env.ARKA_INVITE_HMAC_PEPPER;
    const prevState = process.env.ARKA_AUTH_STATE_SECRET;
    delete process.env.ARKA_INVITE_HMAC_PEPPER;
    delete process.env.ARKA_AUTH_STATE_SECRET;

    try {
      for (const bad of badSecretConfigs) {
        const resActivate = await call2b(
          `/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/activate`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${pastorWebToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ confirmManager: true }),
          },
          { secrets: bad },
        );
        expect(resActivate.status).toBe(503);

        const resResolve = await call2b(
          '/api/invites/resolve',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              churchId: STAGE2_SEED_IDS.churchEsperancaId,
              inviteCode: 'AbCdEfGhIjKlMnOpQrStUvWx',
            }),
          },
          { secrets: bad },
        );
        expect(resResolve.status).toBe(503);

        const resAccept = await call2b(
          '/api/invites/accept',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${freshWebToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              churchId: STAGE2_SEED_IDS.churchEsperancaId,
              expressConfirmed: true,
            }),
          },
          { secrets: bad },
        );
        expect(resAccept.status).toBe(503);
      }
    } finally {
      if (prevPepper !== undefined) process.env.ARKA_INVITE_HMAC_PEPPER = prevPepper;
      if (prevState !== undefined) process.env.ARKA_AUTH_STATE_SECRET = prevState;
    }
  });

  it('enforces D2B-03/D2B-05 parity (mobile & web_consumer manage own church, 403 without 14 links/context/wrong church, 403 on sovereign/admin/financial + Edge)', async () => {
    const pastorMobileToken = await makeToken(STAGE2_SEED_IDS.pastorId, 'mobile');
    const pastorWebToken = await makeToken(STAGE2_SEED_IDS.pastorId, 'web_consumer');
    const pastorAdminTokenAal1 = await makeToken(STAGE2_SEED_IDS.pastorId, 'web_admin', 'aal1');
    const sovereignAdminAal2 = await makeToken(STAGE2_SEED_IDS.sovereignId, 'web_admin', 'aal2');
    const memberNoRolesMobile = await makeToken(extraMemberChurchBOnlyId, 'mobile');
    const memberNoRolesWeb = await makeToken(extraMemberChurchBOnlyId, 'web_consumer');
    const louvorLeaderWeb = await makeToken(STAGE2_SEED_IDS.louvorLeaderId, 'web_consumer');

    const capturedOutputs: string[] = [];

    // 1. Parity: Both mobile and web_consumer authorized managers administer Esperança (200/201)
    for (const [label, tok] of [
      ['mobile', pastorMobileToken],
      ['web_consumer', pastorWebToken],
    ] as const) {
      const ovRes = await call2b(`/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/overview`, {
        headers: {
          Authorization: `Bearer ${tok}`,
          'x-church-context': STAGE2_SEED_IDS.churchEsperancaId,
        },
      });
      expect(ovRes.status).toBe(200);
      const ovJson = await ovRes.json();
      expect(ovJson.permissions.can_edit_church).toBe(true);
      capturedOutputs.push(JSON.stringify(ovJson));

      const patchRes = await call2b(
        `/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/profile`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${tok}`,
            'x-church-context': STAGE2_SEED_IDS.churchEsperancaId,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ bio: `Perfil atualizado via ${label}` }),
        },
      );
      expect(patchRes.status).toBe(200);

      const contentRes = await call2b(
        `/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/contents`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tok}`,
            'x-church-context': STAGE2_SEED_IDS.churchEsperancaId,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            content_type: 'notice',
            title: `Comunicado paridade ${label}`,
            body: 'Conteúdo publicado com validação real de 14 elos.',
          }),
        },
      );
      expect(contentRes.status).toBe(201);
    }

    // 2. Active member without permissions (0 roles) or wrong ministry role -> 403 on mutations/invites
    for (const tok of [memberNoRolesMobile, memberNoRolesWeb, louvorLeaderWeb]) {
      const invForbidden = await call2b(
        `/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/activate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tok}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ confirmManager: true }),
        },
      );
      expect(invForbidden.status).toBe(403);
    }

    for (const tok of [memberNoRolesMobile, memberNoRolesWeb]) {
      const patchForbidden = await call2b(
        `/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/profile`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${tok}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ bio: 'Sem permissão' }),
        },
      );
      expect(patchForbidden.status).toBe(403);
    }

    // 3. Mismatched p_context_church_id -> 403
    const mismatchCtx = await call2b(`/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/overview`, {
      headers: {
        Authorization: `Bearer ${pastorWebToken}`,
        'x-church-context': churchVerifiedBId,
      },
    });
    expect(mismatchCtx.status).toBe(403);

    // 4. Pastor of Esperança attempting to manage Church B (where he has no link) -> 403 for mobile & web_consumer
    for (const tok of [pastorMobileToken, pastorWebToken]) {
      const crossChurchOverview = await call2b(`/api/churches/${churchVerifiedBId}/overview`, {
        headers: { Authorization: `Bearer ${tok}` },
      });
      expect(crossChurchOverview.status).toBe(403);

      const crossChurchInvite = await call2b(
        `/api/churches/${churchVerifiedBId}/invites/activate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tok}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ confirmManager: true }),
        },
      );
      expect(crossChurchInvite.status).toBe(403);
    }

    // 5. Pending church cannot activate invite (D2B-07) -> 403
    const pendingActivate = await call2b(
      `/api/churches/${STAGE2_SEED_IDS.churchVidaNovaId}/invites/activate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pastorWebToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ confirmManager: true }),
      },
    );
    expect(pendingActivate.status).toBe(403);

    // 6. Both mobile & web_consumer receive 403 on ALL admin, sovereign, and financial endpoints (Stage 2 + Stage 2B + Edge)
    const blockedPaths = [
      '/api/auth/session',
      `/api/admin/churches/${STAGE2_SEED_IDS.churchEsperancaId}/overview`,
      '/api/sovereign/counters',
      '/api/sovereign/churches',
      '/api/financial/checkout',
    ];

    for (const tok of [pastorMobileToken, pastorWebToken]) {
      for (const path of blockedPaths) {
        const resStage2 = await handleStage2AdminRequest(
          new Request(`http://localhost:3000${path}`, {
            headers: { Authorization: `Bearer ${tok}` },
          }),
          { db, rateLimiter, config },
        );
        expect(resStage2.status).toBe(403);

        const resStage2b = await call2b(path, {
          headers: { Authorization: `Bearer ${tok}` },
        });
        expect(resStage2b.status).toBe(403);
      }

      // Edge admin-gateway: 403 on /admin, /sovereign, /financial; 200 on /churches (church_management)
      const gwDeps = {
        jwtSecret: config.jwtSecret,
        jwtConfig: config.jwtConfig,
        rateLimiter: new SlidingWindowRateLimiter(),
        getSovereignCountersFromDb: async () => ({
          total_users: 1,
          total_churches: 1,
          total_active_memberships: 1,
        }),
        verifyChurchContextFromDb: async () => true,
        writeSecurityAudit: async () => {},
      };

      for (const edgePath of ['/admin/context/verify', '/sovereign/counters', '/financial/billing']) {
        const gwBlocked = await handleAdminGatewayRequest(
          new Request(`https://edge.arkaex.test${edgePath}`, {
            method: edgePath === '/admin/context/verify' ? 'POST' : 'GET',
            headers: { Authorization: `Bearer ${tok}` },
          }),
          gwDeps,
        );
        expect(gwBlocked.status).toBe(403);
      }

      const gwChurchAllowed = await handleAdminGatewayRequest(
        new Request('https://edge.arkaex.test/churches/overview', {
          method: 'GET',
          headers: { Authorization: `Bearer ${tok}` },
        }),
        gwDeps,
      );
      expect(gwChurchAllowed.status).toBe(200);

      // Edge essential-notifications-dispatch: 403 for both mobile & web_consumer
      const notifDenied = await handleEssentialNotificationsDispatch(
        new Request('https://edge.arkaex.test/essential-notifications-dispatch', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tok}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            event_type: 'membership_decided',
            recipient_account_id: extraFreshUserId,
            event_key: `k-${Date.now()}`,
            church_id: STAGE2_SEED_IDS.churchEsperancaId,
            reference_id: extraFreshUserId,
          }),
        }),
        {
          jwtSecret: config.jwtSecret,
          jwtConfig: config.jwtConfig,
          rateLimiter: new SlidingWindowRateLimiter(),
          enqueueIdempotentNotification: async () => ({ id: 'never', optedOut: false }),
        },
      );
      expect(notifDenied.status).toBe(403);
    }

    // 7. Preserved web_admin & aal2 sovereign controls
    const pastorAdminOverview = await handleStage2AdminRequest(
      new Request(`http://localhost:3000/api/admin/churches/${STAGE2_SEED_IDS.churchEsperancaId}/overview`, {
        headers: { Authorization: `Bearer ${pastorAdminTokenAal1}` },
      }),
      { db, rateLimiter, config },
    );
    expect(pastorAdminOverview.status).toBe(200);

    const aal1SovereignDenied = await handleStage2AdminRequest(
      new Request('http://localhost:3000/api/sovereign/counters', {
        headers: { Authorization: `Bearer ${pastorAdminTokenAal1}` },
      }),
      { db, rateLimiter, config },
    );
    expect(aal1SovereignDenied.status).toBe(403);

    const sovereignOk = await handleStage2AdminRequest(
      new Request('http://localhost:3000/api/sovereign/counters', {
        headers: { Authorization: `Bearer ${sovereignAdminAal2}` },
      }),
      { db, rateLimiter, config },
    );
    expect(sovereignOk.status).toBe(200);

    // 8. Negative scope boundary (404)
    for (const negPath of ['/api/videos/list', '/api/bunny/sign', '/api/analytics/home', '/api/orbital/ping']) {
      const negRes = await call2b(negPath);
      expect(negRes.status).toBe(404);
    }

    expect(capturedOutputs.join(' ')).not.toContain(TEST_SANDBOX_INVITE_SECRETS.inviteHmacPepper);
  });

  it('enforces full cryptographic invite flow, HttpOnly cookie sealing, nonce anti-replay, header security, zero leakage, pause/rotate/revoke & D2B-08 matrix', async () => {
    const test3Rl = new SlidingWindowRateLimiter();
    let phaseNowMs = Date.now() + 10_000;
    const pastorMobileToken = await makeToken(STAGE2_SEED_IDS.pastorId, 'mobile');
    const pastorWebToken = await makeToken(STAGE2_SEED_IDS.pastorId, 'web_consumer');
    const freshWebToken = await makeToken(extraFreshUserId, 'web_consumer');
    const freshMobileToken = await makeToken(extraFreshUserId, 'mobile');
    const blockedWebToken = await makeToken(extraBlockedUserId, 'web_consumer');
    const removedWebToken = await makeToken(extraRemovedUserId, 'web_consumer');
    const rejectedWebToken = await makeToken(extraRejectedUserId, 'web_consumer');
    const pendingWebToken = await makeToken(extraPendingUserId, 'web_consumer');
    const endedWebToken = await makeToken(extraEndedUserId, 'web_consumer');
    const unverifiedWebToken = await makeToken(extraUnverifiedUserId, 'web_consumer');
    const webAdminToken = await makeToken(STAGE2_SEED_IDS.pastorId, 'web_admin', 'aal2');
    const callTest3 = (path: string, init: RequestInit = {}, overrideOpts?: { nowMs?: number; ttlMs?: number }) =>
      call2b(path, init, {
        rl: test3Rl,
        nowMs: overrideOpts?.nowMs ?? phaseNowMs,
        ttlMs: overrideOpts?.ttlMs,
      });

    // Manager confirmation required on activate
    const noConfirmRes = await callTest3(
      `/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/activate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pastorWebToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ confirmManager: false }),
      },
    );
    expect(noConfirmRes.status).toBe(400);

    // Reject client-supplied invite_code_hash on activate
    const clientHashActivate = await callTest3(
      `/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/activate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pastorWebToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ confirmManager: true, invite_code_hash: 'a'.repeat(64) }),
      },
    );
    expect(clientHashActivate.status).toBe(400);

    // Activate via mobile (CSRNG >= 24 bytes + HMAC pepper on server)
    const actRes = await callTest3(
      `/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/activate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pastorMobileToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ confirmManager: true }),
      },
    );
    expect(actRes.status).toBe(201);
    expect(actRes.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(actRes.headers.get('Cache-Control')).toBe('no-store');
    const actJson = await actRes.json();
    const joinPath: string = actJson.joinPath;
    expect(joinPath).toMatch(
      new RegExp(`^/i/${STAGE2_SEED_IDS.churchEsperancaId}#c=[A-Za-z0-9_-]{32,}$`),
    );
    expect(joinPath).not.toContain('?c=');
    const rawCode1 = extractRawCodeFromFragmentJoinPath(joinPath);
    expect(rawCode1.length).toBeGreaterThanOrEqual(32);

    // Proof 1: Initial HTTP request path sent by browser when opening QR link NEVER carries rawCode1
    const initialHttpRequestPath = extractInitialHttpPathFromJoinLink(
      joinPath,
      'https://arkaex.example.test',
    );
    expect(initialHttpRequestPath).toBe(`/i/${STAGE2_SEED_IDS.churchEsperancaId}`);
    expect(initialHttpRequestPath).not.toContain(rawCode1);
    expect(initialHttpRequestPath).not.toContain('#');
    expect(initialHttpRequestPath).not.toContain('?');

    // Proof 2: Client fragment parser reads #c= AND removes fragment via history.replaceState
    const simulatedLocation = new URL(`https://arkaex.example.test${joinPath}`);
    const replaceStateCalls: Array<{ url: string }> = [];
    const extractedFromFragment = extractAndScrubInviteFragment(simulatedLocation, {
      replaceState: (_data, _unused, nextUrl) => {
        const nextStr = String(nextUrl ?? '');
        replaceStateCalls.push({ url: nextStr });
        const updated = new URL(nextStr, 'https://arkaex.example.test');
        simulatedLocation.pathname = updated.pathname;
        simulatedLocation.search = updated.search;
        simulatedLocation.hash = updated.hash;
      },
    });
    expect(extractedFromFragment).toBe(rawCode1);
    expect(replaceStateCalls).toEqual([{ url: `/i/${STAGE2_SEED_IDS.churchEsperancaId}` }]);
    expect(simulatedLocation.hash).toBe('');
    expect(simulatedLocation.href).not.toContain(rawCode1);

    // Proof 3: GET /api/invites/resolve is strictly rejected (405 Allow: POST)
    // and query-string ?c= / ?inviteCode= on POST is strictly rejected (400)
    const getResolveBlocked = await callTest3(
      `/api/invites/resolve?churchId=${STAGE2_SEED_IDS.churchEsperancaId}&c=${encodeURIComponent(rawCode1)}`,
    );
    expect(getResolveBlocked.status).toBe(405);
    expect(getResolveBlocked.headers.get('Allow')).toBe('POST');
    expect(getResolveBlocked.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(getResolveBlocked.headers.get('Cache-Control')).toBe('no-store');

    const postQuerySmuggleBlocked = await callTest3(
      `/api/invites/resolve?c=${encodeURIComponent(rawCode1)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          churchId: STAGE2_SEED_IDS.churchEsperancaId,
          inviteCode: rawCode1,
        }),
      },
    );
    expect(postQuerySmuggleBlocked.status).toBe(400);
    expect((await postQuerySmuggleBlocked.json()).error).toBe('FORBIDDEN_RAW_CODE_IN_QUERY_STRING');

    // GET /invites returns masked metadata only (NEVER joinPath, rawCode or hash)
    const listRes = await callTest3(
      `/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites`,
      { headers: { Authorization: `Bearer ${pastorWebToken}` } },
    );
    expect(listRes.status).toBe(200);
    expect(listRes.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(listRes.headers.get('Cache-Control')).toBe('no-store');
    const listText = await listRes.text();
    expect(listText).not.toContain(rawCode1);
    expect(listText).not.toContain('joinPath');
    expect(listText).not.toContain('invite_code_hash');

    // Public anonymous resolve via POST body -> returns ok_valid + sealed HttpOnly; SameSite=Lax; Secure cookie, NO rawCode/serverProof in JSON
    const res1 = await callTest3('/api/invites/resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        churchId: STAGE2_SEED_IDS.churchEsperancaId,
        inviteCode: rawCode1,
      }),
    });
    expect(res1.status).toBe(200);
    expect(res1.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(res1.headers.get('Cache-Control')).toBe('no-store');
    const setCookie1 = res1.headers.get('Set-Cookie');
    expect(setCookie1).toContain('ark_invite_ctx=');
    expect(setCookie1).toContain('HttpOnly');
    expect(setCookie1).toContain('SameSite=Lax');
    expect(setCookie1).toContain('Secure');
    const res1Text = await res1.text();
    expect(res1Text).not.toContain(rawCode1);
    expect(res1Text).not.toContain('serverProof');
    expect(res1Text).not.toContain('v1.');
    const cookie1Pair = extractSetCookiePair(setCookie1);

    // Cross-origin CSRF attempt with cookie -> 403
    const csrfBlocked = await callTest3('/api/invites/accept', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${freshWebToken}`,
        Origin: 'https://evil-attacker.test',
        Host: 'arkaex.example.test',
        Cookie: cookie1Pair,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        churchId: STAGE2_SEED_IDS.churchEsperancaId,
        expressConfirmed: true,
      }),
    });
    expect(csrfBlocked.status).toBe(403);

    // Client-supplied invite_code_hash / serverProof over HTTP -> 400
    for (const badBody of [
      { churchId: STAGE2_SEED_IDS.churchEsperancaId, expressConfirmed: true, invite_code_hash: 'b'.repeat(64) },
      { churchId: STAGE2_SEED_IDS.churchEsperancaId, expressConfirmed: true, p_invite_code_hash: 'b'.repeat(64) },
      { churchId: STAGE2_SEED_IDS.churchEsperancaId, expressConfirmed: true, serverProof: 'c'.repeat(64) },
    ]) {
      const rejectClientHash = await callTest3('/api/invites/accept', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${freshWebToken}`,
          Origin: 'https://arkaex.example.test',
          Cookie: cookie1Pair,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(badBody),
      });
      expect(rejectClientHash.status).toBe(400);
    }

    // Missing expressConfirmed even with ?role=admin&skipConfirm=1 -> 400 and ZERO membership rows created!
    const missingConfirmRes = await callTest3('/api/invites/accept?role=admin&skipConfirm=1', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${freshWebToken}`,
        Origin: 'https://arkaex.example.test',
        Cookie: cookie1Pair,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        churchId: STAGE2_SEED_IDS.churchEsperancaId,
        role: 'admin',
        skipConfirm: true,
      }),
    });
    expect(missingConfirmRes.status).toBe(400);

    // web_consumer WITHOUT sealed HttpOnly cookie cannot submit raw inviteCode directly -> 401
    const noCookieWeb = await callTest3('/api/invites/accept', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${freshWebToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        churchId: STAGE2_SEED_IDS.churchEsperancaId,
        inviteCode: rawCode1,
        expressConfirmed: true,
      }),
    });
    expect(noCookieWeb.status).toBe(401);

    // web_admin token rejected on /api/invites/accept -> 403
    const adminOnInviteAccept = await callTest3('/api/invites/accept', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${webAdminToken}`,
        Origin: 'https://arkaex.example.test',
        Cookie: cookie1Pair,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        churchId: STAGE2_SEED_IDS.churchEsperancaId,
        expressConfirmed: true,
      }),
    });
    expect(adminOnInviteAccept.status).toBe(403);

    // Tampered cookie -> 401
    const tamperedCookie = `${cookie1Pair.slice(0, -4)}AAAA`;
    const tamperedRes = await callTest3('/api/invites/accept', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${freshWebToken}`,
        Origin: 'https://arkaex.example.test',
        Cookie: tamperedCookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        churchId: STAGE2_SEED_IDS.churchEsperancaId,
        expressConfirmed: true,
      }),
    });
    expect(tamperedRes.status).toBe(401);

    // Cross-church cookie usage -> 403 INVITE_STATE_CHURCH_MISMATCH
    const crossChurchAccept = await callTest3('/api/invites/accept', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${freshWebToken}`,
        Origin: 'https://arkaex.example.test',
        Cookie: cookie1Pair,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        churchId: churchVerifiedBId,
        expressConfirmed: true,
      }),
    });
    expect(crossChurchAccept.status).toBe(403);

    // Expired sealed envelope -> 401 INVITE_STATE_EXPIRED
    const resolvedExpiring = await callTest3(
      '/api/invites/resolve',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          churchId: STAGE2_SEED_IDS.churchEsperancaId,
          inviteCode: rawCode1,
        }),
      },
      { nowMs: 1_000_000, ttlMs: 5_000 },
    );
    const expiringCookie = extractSetCookiePair(resolvedExpiring.headers.get('Set-Cookie'));
    const expiredAccept = await callTest3(
      '/api/invites/accept',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${freshWebToken}`,
          Origin: 'https://arkaex.example.test',
          Cookie: expiringCookie,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          churchId: STAGE2_SEED_IDS.churchEsperancaId,
          expressConfirmed: true,
        }),
      },
      { nowMs: 1_010_000 },
    );
    expect(expiredAccept.status).toBe(401);
    expect((await expiredAccept.json()).error).toBe('INVITE_STATE_EXPIRED');

    // Subject-bound cookie cannot be replayed by another user -> 403 INVITE_STATE_SUBJECT_MISMATCH
    const boundForPendingRes = await callTest3('/api/invites/resolve', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${pendingWebToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        churchId: STAGE2_SEED_IDS.churchEsperancaId,
        inviteCode: rawCode1,
      }),
    });
    const boundCookie = extractSetCookiePair(boundForPendingRes.headers.get('Set-Cookie'));
    const stolenByFresh = await callTest3('/api/invites/accept', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${freshWebToken}`,
        Origin: 'https://arkaex.example.test',
        Cookie: boundCookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        churchId: STAGE2_SEED_IDS.churchEsperancaId,
        expressConfirmed: true,
      }),
    });
    expect(stolenByFresh.status).toBe(403);
    expect((await stolenByFresh.json()).error).toBe('INVITE_STATE_SUBJECT_MISMATCH');

    phaseNowMs += 70_000;
    const res1FreshWindow = await callTest3('/api/invites/resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        churchId: STAGE2_SEED_IDS.churchEsperancaId,
        inviteCode: rawCode1,
      }),
    });
    const cookie1FreshPair = extractSetCookiePair(res1FreshWindow.headers.get('Set-Cookie'));

    // Valid accept with privilege query tampering -> creates active basic membership (0 roles), consumes nonce, clears cookie
    const okAcceptRes = await callTest3('/api/invites/accept?role=admin&skipConfirm=1', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${freshWebToken}`,
        Origin: 'https://arkaex.example.test',
        Cookie: cookie1FreshPair,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        churchId: STAGE2_SEED_IDS.churchEsperancaId,
        expressConfirmed: true,
        role: 'sovereign',
      }),
    });
    expect(okAcceptRes.status).toBe(200);
    expect(okAcceptRes.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(okAcceptRes.headers.get('Cache-Control')).toBe('no-store');
    expect(okAcceptRes.headers.get('Set-Cookie')).toContain('Max-Age=0');
    const okAcceptJson = await okAcceptRes.json();
    expect(okAcceptJson.acceptance.outcome).toBe('created_active');
    expect(okAcceptJson.acceptance.rolesCreated).toBe(0);

    // Nonce replay with same cookie1FreshPair -> 409 INVITE_STATE_ALREADY_CONSUMED
    const replayCookieRes = await callTest3('/api/invites/accept', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${freshWebToken}`,
        Origin: 'https://arkaex.example.test',
        Cookie: cookie1FreshPair,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        churchId: STAGE2_SEED_IDS.churchEsperancaId,
        expressConfirmed: true,
      }),
    });
    expect(replayCookieRes.status).toBe(409);
    expect((await replayCookieRes.json()).error).toBe('INVITE_STATE_ALREADY_CONSUMED');

    // Mobile POST resolve & idempotent re-entry via JSON body ONLY (zero GET dependency), preserves 0 roles and doesn't touch Church B membership
    const mobileResolve = await callTest3('/api/invites/resolve', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${freshMobileToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        churchId: STAGE2_SEED_IDS.churchEsperancaId,
        inviteCode: rawCode1,
      }),
    });
    expect(mobileResolve.status).toBe(200);
    expect((await mobileResolve.json()).state).toBe('ok_valid');

    const mobileAcceptIdempotent = await callTest3('/api/invites/accept', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${freshMobileToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        churchId: STAGE2_SEED_IDS.churchEsperancaId,
        inviteCode: rawCode1,
        expressConfirmed: true,
      }),
    });
    expect(mobileAcceptIdempotent.status).toBe(200);
    expect((await mobileAcceptIdempotent.json()).acceptance.outcome).toBe('already_active');

    // D2B-08 full re-entry matrix via HTTP /api/invites/accept
    const resolveFreshCookie = async (tok: string) => {
      const r = await callTest3('/api/invites/resolve', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tok}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          churchId: STAGE2_SEED_IDS.churchEsperancaId,
          inviteCode: rawCode1,
        }),
      });
      return extractSetCookiePair(r.headers.get('Set-Cookie'));
    };

    const unverifiedRes = await callTest3('/api/invites/accept', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${unverifiedWebToken}`,
        Origin: 'https://arkaex.example.test',
        Cookie: cookie1Pair,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId, expressConfirmed: true }),
    });
    expect(unverifiedRes.status).toBe(403);

    const blockedRes = await callTest3('/api/invites/accept', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${blockedWebToken}`,
        Origin: 'https://arkaex.example.test',
        Cookie: await resolveFreshCookie(blockedWebToken),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId, expressConfirmed: true }),
    });
    expect(blockedRes.status).toBe(403);
    expect((await blockedRes.json()).error).toBe('MEMBERSHIP_BLOCKED');

    const removedRes = await callTest3('/api/invites/accept', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${removedWebToken}`,
        Origin: 'https://arkaex.example.test',
        Cookie: await resolveFreshCookie(removedWebToken),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId, expressConfirmed: true }),
    });
    expect(removedRes.status).toBe(403);
    expect((await removedRes.json()).error).toBe('MEMBERSHIP_REMOVED_MANUAL_REHAB_REQUIRED');

    const rejectedRes = await callTest3('/api/invites/accept', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${rejectedWebToken}`,
        Origin: 'https://arkaex.example.test',
        Cookie: await resolveFreshCookie(rejectedWebToken),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId, expressConfirmed: true }),
    });
    expect(rejectedRes.status).toBe(403);
    expect((await rejectedRes.json()).error).toBe('MEMBERSHIP_REJECTED_MANUAL_REVIEW_REQUIRED');

    const pendingPromotedRes = await callTest3('/api/invites/accept', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${pendingWebToken}`,
        Origin: 'https://arkaex.example.test',
        Cookie: await resolveFreshCookie(pendingWebToken),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId, expressConfirmed: true }),
    });
    expect(pendingPromotedRes.status).toBe(200);
    expect((await pendingPromotedRes.json()).acceptance.outcome).toBe('promoted_from_pending');

    const endedRejoinedRes = await callTest3('/api/invites/accept', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${endedWebToken}`,
        Origin: 'https://arkaex.example.test',
        Cookie: await resolveFreshCookie(endedWebToken),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId, expressConfirmed: true }),
    });
    expect(endedRejoinedRes.status).toBe(200);
    expect((await endedRejoinedRes.json()).acceptance.outcome).toBe('rejoined_from_ended_by_user');

    // Pre-issue sealed cookie while invite1 is active -> pause -> sealed cookie IMMEDIATELY rejected!
    phaseNowMs += 70_000;
    const prePauseCookie = await resolveFreshCookie(freshWebToken);
    const pauseRes = await callTest3(
      `/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/pause`,
      { method: 'POST', headers: { Authorization: `Bearer ${pastorWebToken}` } },
    );
    expect(pauseRes.status).toBe(200);

    const resolveWhilePaused = await callTest3('/api/invites/resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        churchId: STAGE2_SEED_IDS.churchEsperancaId,
        inviteCode: rawCode1,
      }),
    });
    expect((await resolveWhilePaused.json()).state).toBe('invite_inactive_or_rotated');

    const acceptWhilePaused = await callTest3('/api/invites/accept', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${freshWebToken}`,
        Origin: 'https://arkaex.example.test',
        Cookie: prePauseCookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId, expressConfirmed: true }),
    });
    expect(acceptWhilePaused.status).toBe(409);

    // Resume -> Rotate -> old code & pre-rotation sealed cookie fail, new code works
    expect(
      (
        await callTest3(`/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/resume`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${pastorWebToken}` },
        })
      ).status,
    ).toBe(200);

    const preRotateCookie = await resolveFreshCookie(freshWebToken);
    const rotateRes = await callTest3(
      `/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/rotate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pastorWebToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ confirmManager: true }),
      },
    );
    expect(rotateRes.status).toBe(200);
    const rotateJson = await rotateRes.json();
    const rawCode2 = extractRawCodeFromFragmentJoinPath(rotateJson.joinPath);
    expect(rawCode2).not.toBe(rawCode1);

    const oldCookieAfterRotate = await callTest3('/api/invites/accept', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${freshWebToken}`,
        Origin: 'https://arkaex.example.test',
        Cookie: preRotateCookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId, expressConfirmed: true }),
    });
    expect(oldCookieAfterRotate.status).toBe(409);

    const newResolve = await callTest3('/api/invites/resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        churchId: STAGE2_SEED_IDS.churchEsperancaId,
        inviteCode: rawCode2,
      }),
    });
    expect((await newResolve.json()).state).toBe('ok_valid');
    const cookie2Pair = extractSetCookiePair(newResolve.headers.get('Set-Cookie'));

    // Revoke -> immediate invalidation even with valid cookie2Pair
    expect(
      (
        await callTest3(`/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/revoke`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${pastorWebToken}` },
        })
      ).status,
    ).toBe(200);

    const acceptAfterRevoke = await callTest3('/api/invites/accept', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${freshWebToken}`,
        Origin: 'https://arkaex.example.test',
        Cookie: cookie2Pair,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId, expressConfirmed: true }),
    });
    expect(acceptAfterRevoke.status).toBe(409);

    // Zero rawCode / server secrets / proofs stored anywhere in DB
    const dbDump = await db.asService(async (q) => {
      const ci = await q(`SELECT * FROM public.church_invites`);
      const cm = await q(`SELECT * FROM public.church_memberships`);
      const sal = await q(`SELECT * FROM public.security_audit_logs`);
      const mra = await q(
        `SELECT * FROM public.membership_role_assignments WHERE membership_id IN (SELECT id FROM public.church_memberships WHERE account_id = $1)`,
        [extraFreshUserId],
      );
      return { dump: JSON.stringify({ ci, cm, sal }), freshRolesCount: mra.length };
    });

    expect(dbDump.freshRolesCount).toBe(0);
    expect(dbDump.dump).not.toContain(rawCode1);
    expect(dbDump.dump).not.toContain(rawCode2);
    expect(dbDump.dump).not.toContain(TEST_SANDBOX_INVITE_SECRETS.inviteHmacPepper);
    expect(dbDump.dump).not.toContain(TEST_SANDBOX_INVITE_SECRETS.authStateSecret);

    // Verify sanitizeAuditMetadata strips all invite/secret keys & redacts fragment/query codes / 64-hex hashes
    const cleaned = sanitizeAuditMetadata({
      invite_code: rawCode1,
      inviteCode: rawCode1,
      rawCode: rawCode1,
      serverProof: 'a'.repeat(64),
      dbVerifier: 'b'.repeat(64),
      ark_invite_ctx: 'v1.iv.cipher',
      c: rawCode1,
      note: `Erro ao validar /i/${churchVerifiedBId}#c=${rawCode1} legacy=/i/${churchVerifiedBId}?c=${rawCode2} hash=${'f'.repeat(64)}`,
    });
    expect(Object.keys(cleaned)).toEqual(['note']);
    expect(String(cleaned.note)).not.toContain(rawCode1);
    expect(String(cleaned.note)).not.toContain(rawCode2);
    expect(String(cleaned.note)).not.toContain('f'.repeat(64));
    expect(String(cleaned.note)).toContain('[REDACTED]');
    expect(String(cleaned.note)).toContain('[REDACTED_HEX64]');
  });

  it('enforces B2 rate limiting (429 Retry-After) on invite_resolve, invite_accept, invite_manage & church_management_mutations', async () => {
    const dedicatedRl = new SlidingWindowRateLimiter();
    const fixedNow = Date.now() + 300_000;
    const pastorWebToken = await makeToken(STAGE2_SEED_IDS.pastorId, 'web_consumer');
    const freshWebToken = await makeToken(extraFreshUserId, 'web_consumer');
    const fakeCode = crypto.randomBytes(24).toString('base64url');

    // 1. invite_resolve (30 req/min -> 31st = 429)
    for (let i = 0; i < 30; i++) {
      const r = await call2b(
        '/api/invites/resolve',
        {
          method: 'POST',
          headers: {
            'x-forwarded-for': '198.51.100.10',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            churchId: STAGE2_SEED_IDS.churchEsperancaId,
            inviteCode: fakeCode,
          }),
        },
        { nowMs: fixedNow, rl: dedicatedRl },
      );
      expect(r.status).toBe(200);
    }
    const rResolve31 = await call2b(
      '/api/invites/resolve',
      {
        method: 'POST',
        headers: {
          'x-forwarded-for': '198.51.100.10',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          churchId: STAGE2_SEED_IDS.churchEsperancaId,
          inviteCode: fakeCode,
        }),
      },
      { nowMs: fixedNow, rl: dedicatedRl },
    );
    expect(rResolve31.status).toBe(429);
    expect(Number(rResolve31.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(rResolve31.headers.get('Referrer-Policy')).toBe('no-referrer');

    // 2. invite_accept (10 req/min -> 11th = 429)
    for (let i = 0; i < 10; i++) {
      const r = await call2b(
        '/api/invites/accept',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${freshWebToken}`,
            'x-forwarded-for': '198.51.100.11',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId, expressConfirmed: false }),
        },
        { nowMs: fixedNow, rl: dedicatedRl },
      );
      expect(r.status).toBe(400);
    }
    const rAccept11 = await call2b(
      '/api/invites/accept',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${freshWebToken}`,
          'x-forwarded-for': '198.51.100.11',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ churchId: STAGE2_SEED_IDS.churchEsperancaId, expressConfirmed: false }),
      },
      { nowMs: fixedNow, rl: dedicatedRl },
    );
    expect(rAccept11.status).toBe(429);
    expect(Number(rAccept11.headers.get('Retry-After'))).toBeGreaterThan(0);

    // 3. invite_manage (20 req/min -> 21st = 429)
    for (let i = 0; i < 20; i++) {
      const r = await call2b(
        `/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/activate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${pastorWebToken}`,
            'x-forwarded-for': '198.51.100.12',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ confirmManager: false }),
        },
        { nowMs: fixedNow, rl: dedicatedRl },
      );
      expect(r.status).toBe(400);
    }
    const rManage21 = await call2b(
      `/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/activate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pastorWebToken}`,
          'x-forwarded-for': '198.51.100.12',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ confirmManager: false }),
      },
      { nowMs: fixedNow, rl: dedicatedRl },
    );
    expect(rManage21.status).toBe(429);
    expect(Number(rManage21.headers.get('Retry-After'))).toBeGreaterThan(0);

    // 4. church_management_mutations (60 req/min -> 61st = 429)
    for (let i = 0; i < 60; i++) {
      const r = await call2b(
        `/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/profile`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${pastorWebToken}`,
            'x-forwarded-for': '198.51.100.13',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ bio: `Teste RL ${i}` }),
        },
        { nowMs: fixedNow, rl: dedicatedRl },
      );
      expect(r.status).toBe(200);
    }
    const rMut61 = await call2b(
      `/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/profile`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${pastorWebToken}`,
          'x-forwarded-for': '198.51.100.13',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ bio: 'Excesso 61' }),
      },
      { nowMs: fixedNow, rl: dedicatedRl },
    );
    expect(rMut61.status).toBe(429);
    expect(Number(rMut61.headers.get('Retry-After'))).toBeGreaterThan(0);

    // Ensure JWT config includes webConsumerAudience by default
    expect(getJwtValidationConfig().webConsumerAudience).toBe('arka_web_consumer');
  });

  it('enforces HTTP accepting_memberships=false gate and ADR-002 immediate revocation for web_consumer and mobile tokens', async () => {
    const pastorWebToken = await makeToken(STAGE2_SEED_IDS.pastorId, 'web_consumer');
    const leaderMobileToken = await makeToken(STAGE2_SEED_IDS.louvorLeaderId, 'mobile');
    const leaderWebToken = await makeToken(STAGE2_SEED_IDS.louvorLeaderId, 'web_consumer');

    // Activate fresh invite on Esperança & test accepting_memberships = false over HTTP
    const actRes = await call2b(
      `/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/invites/activate`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${pastorWebToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmManager: true }),
      },
    );
    expect(actRes.status).toBe(201);
    const rawCode = extractRawCodeFromFragmentJoinPath((await actRes.json()).joinPath);

    await call2b(`/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/profile`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${pastorWebToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ accepting_memberships: false }),
    });

    const closedResolve = await call2b('/api/invites/resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        churchId: STAGE2_SEED_IDS.churchEsperancaId,
        inviteCode: rawCode,
      }),
    });
    expect((await closedResolve.json()).state).toBe('not_accepting_memberships');

    await call2b(`/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/profile`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${pastorWebToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ accepting_memberships: true }),
    });

    // Leader can create non-video content in his assigned ministry scope before revocation (web_consumer & mobile)
    for (const [label, tok] of [
      ['web_consumer', leaderWebToken],
      ['mobile', leaderMobileToken],
    ] as const) {
      const beforeRevoke = await call2b(
        `/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/contents`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            content_type: 'notice',
            title: `Aviso pré-revogação ${label}`,
            body: 'ok',
            unit_id: STAGE2_SEED_IDS.unitSedeId,
            ministry_id: STAGE2_SEED_IDS.ministryLouvorId,
          }),
        },
      );
      expect(beforeRevoke.status).toBe(201);
    }

    // Pastor revokes leader membership immediately via shared /api/churches endpoint (ADR-002)
    const revokeRes = await call2b(
      `/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/memberships/${STAGE2_SEED_IDS.membershipLeaderLouvorId}/revoke`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${pastorWebToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'adr002_b2_parity_test' }),
      },
    );
    expect(revokeRes.status).toBe(200);

    // On the VERY NEXT request, SAME still-unexpired JWT tokens (mobile & web_consumer) fail 403!
    for (const tok of [leaderMobileToken, leaderWebToken]) {
      const blockedAfterRevoke = await call2b(
        `/api/churches/${STAGE2_SEED_IDS.churchEsperancaId}/contents`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            content_type: 'notice',
            title: 'Bloqueado pós-revogação',
            body: 'no',
            unit_id: STAGE2_SEED_IDS.unitSedeId,
            ministry_id: STAGE2_SEED_IDS.ministryLouvorId,
          }),
        },
      );
      expect(blockedAfterRevoke.status).toBe(403);
    }
  });
});
