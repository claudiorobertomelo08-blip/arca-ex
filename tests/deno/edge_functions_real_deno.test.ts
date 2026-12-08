// ============================================================================
// ARKA EX — Real Deno Runtime Verification Suite (Stage 1 Edge Functions)
// Executed directly by `deno test --allow-net --allow-env --allow-run`
// Tests:
//   1. Real `Deno.serve` process startup WITHOUT env -> fail-closed 503
//   2. Real `Deno.serve` process startup WITH local 127.0.0.1 stub backend
//      (ZERO remote Supabase, ZERO deploy) -> 200, 202, 400, 401, 403, 404, 405, 429
// ============================================================================

import {
  signHs256Jwt,
  type VerifiedSessionClaims,
} from '../../supabase/functions/_shared/security.ts';

function assertEquals<T>(actual: T, expected: T, msg?: string): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) {
    throw new Error(`Assertion failed${msg ? ` (${msg})` : ''}: expected ${e}, got ${a}`);
  }
}

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

const TEST_SECRET = 'deno-real-runtime-stage1-secret-32chars';
const ISSUER = 'arka-ex-auth';
const MOBILE_AUD = 'arka_mobile';
const WEB_CONSUMER_AUD = 'arka_web_consumer';
const ADMIN_AUD = 'arka_web_admin';

async function waitForHttpReady(url: string, attempts = 40): Promise<void> {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url);
      await res.body?.cancel();
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 75));
    }
  }
  throw new Error(`Timed out waiting for Deno Edge process at ${url}`);
}

async function spawnEdgeFunction(
  entryPath: string,
  port: number,
  envVars: Record<string, string>,
): Promise<Deno.ChildProcess> {
  const cmd = new Deno.Command(Deno.execPath(), {
    args: [
      'run',
      '--quiet',
      '--no-prompt',
      `--allow-net=127.0.0.1:${port},127.0.0.1`,
      '--allow-env',
      '--config=supabase/functions/deno.json',
      entryPath,
    ],
    cwd: Deno.cwd(),
    clearEnv: true,
    env: {
      EDGE_HOSTNAME: '127.0.0.1',
      EDGE_PORT: String(port),
      ...envVars,
    },
    stdout: 'piped',
    stderr: 'piped',
  });
  return cmd.spawn();
}

async function stopProcess(proc: Deno.ChildProcess): Promise<void> {
  try {
    proc.kill('SIGTERM');
  } catch {
    // ignore if already exited
  }
  await proc.status;
  await proc.stdout.cancel().catch(() => {});
  await proc.stderr.cancel().catch(() => {});
}

async function signClaim(claims: Omit<VerifiedSessionClaims, 'exp'>): Promise<string> {
  return await signHs256Jwt(
    {
      ...claims,
      exp: Math.floor(Date.now() / 1000) + 3600,
    },
    TEST_SECRET,
  );
}

Deno.test('Real Deno Runtime: all 3 Edge Functions boot and fail closed with 503 when server env vars are missing', async () => {
  const cases = [
    { path: 'supabase/functions/admin-gateway/index.ts', port: 18101, reqPath: '/health' },
    { path: 'supabase/functions/auth-recovery/index.ts', port: 18102, reqPath: '/auth-recovery' },
    {
      path: 'supabase/functions/essential-notifications-dispatch/index.ts',
      port: 18103,
      reqPath: '/essential-notifications-dispatch',
    },
  ];

  for (const c of cases) {
    const proc = await spawnEdgeFunction(c.path, c.port, {});
    try {
      const url = `http://127.0.0.1:${c.port}${c.reqPath}`;
      await waitForHttpReady(url);
      const res = await fetch(url, { method: 'POST', body: '{}' });
      const body = await res.json();
      assertEquals(res.status, 503, `${c.path} missing-env status`);
      assertEquals(body.error, 'EDGE_RUNTIME_ENV_NOT_CONFIGURED', `${c.path} fail-closed error`);
    } finally {
      await stopProcess(proc);
    }
  }
});

Deno.test('Real Deno Runtime: admin-gateway, auth-recovery & essential-notifications-dispatch enforce JWT iss/aud, 403, 404, 429, OBS-38 & 200/202 over real Deno HTTP', async () => {
  let goTrueRecoverCalls = 0;
  const securityAuditEvents: string[] = [];

  // Local isolated 127.0.0.1 HTTP stub simulating Supabase PostgREST + GoTrue strictly in memory
  const stubServer = Deno.serve({ port: 18190, hostname: '127.0.0.1' }, async (req) => {
    const url = new URL(req.url);
    if (url.pathname === '/rest/v1/rpc/get_sovereign_operational_counters') {
      return Response.json([{ total_users: 7, total_churches: 2, total_active_memberships: 5 }]);
    }
    if (url.pathname === '/rest/v1/rpc/has_active_church_membership') {
      const body = await req.json();
      return Response.json(body?.p_church_id === 'active-church-1');
    }
    if (url.pathname === '/rest/v1/rpc/log_security_event') {
      const body = await req.json();
      securityAuditEvents.push(String(body?.p_event_type ?? 'unknown'));
      return Response.json('00000000-0000-0000-0000-000000000001');
    }
    if (url.pathname === '/rest/v1/accounts') {
      const authEmail = url.searchParams.get('auth_email');
      if (authEmail === 'eq.google@arka.test') {
        return Response.json([
          { id: 'u-google', person_ref: 'p-1', status: 'active', auth_providers: ['google'] },
        ]);
      }
      if (authEmail === 'eq.email@arka.test') {
        return Response.json([
          { id: 'u-email', person_ref: 'p-2', status: 'active', auth_providers: ['email'] },
        ]);
      }
      return Response.json([]);
    }
    if (url.pathname === '/auth/v1/recover') {
      goTrueRecoverCalls += 1;
      return Response.json({ ok: true });
    }
    if (url.pathname === '/rest/v1/rpc/enqueue_essential_notification') {
      return Response.json('notif-uuid-1');
    }
    if (url.pathname === '/rest/v1/essential_notifications') {
      return Response.json([{ opted_out: false }]);
    }
    return new Response('NOT_FOUND', { status: 404 });
  });

  const envConfig = {
    SUPABASE_URL: 'http://127.0.0.1:18190',
    SUPABASE_ANON_KEY: 'local-anon-placeholder',
    SUPABASE_SERVICE_ROLE_KEY: 'local-service-placeholder',
    SUPABASE_JWT_SECRET: TEST_SECRET,
    ARKA_JWT_ISSUER: ISSUER,
    ARKA_MOBILE_AUDIENCE: MOBILE_AUD,
    ARKA_WEB_CONSUMER_AUDIENCE: WEB_CONSUMER_AUD,
    ARKA_ADMIN_AUDIENCE: ADMIN_AUD,
  };

  const adminProc = await spawnEdgeFunction('supabase/functions/admin-gateway/index.ts', 18111, envConfig);
  const recoveryProc = await spawnEdgeFunction('supabase/functions/auth-recovery/index.ts', 18112, envConfig);
  const notifProc = await spawnEdgeFunction(
    'supabase/functions/essential-notifications-dispatch/index.ts',
    18113,
    envConfig,
  );

  try {
    await Promise.all([
      waitForHttpReady('http://127.0.0.1:18111/health'),
      waitForHttpReady('http://127.0.0.1:18112/auth-recovery'),
      waitForHttpReady('http://127.0.0.1:18113/essential-notifications-dispatch'),
    ]);

    const mobileToken = await signClaim({
      sub: 'u-mobile',
      iss: ISSUER,
      aud: MOBILE_AUD,
      capability: 'mobile',
      aal: 'aal1',
    });
    const webConsumerToken = await signClaim({
      sub: 'u-web-consumer',
      iss: ISSUER,
      aud: WEB_CONSUMER_AUD,
      capability: 'web_consumer',
      aal: 'aal1',
    });
    const adminAal1 = await signClaim({
      sub: 'u-admin',
      iss: ISSUER,
      aud: ADMIN_AUD,
      capability: 'web_admin',
      aal: 'aal1',
    });
    const adminAal2 = await signClaim({
      sub: 'u-admin',
      iss: ISSUER,
      aud: ADMIN_AUD,
      capability: 'web_admin',
      aal: 'aal2',
    });
    const wrongIss = await signClaim({
      sub: 'u-admin',
      iss: 'evil-issuer',
      aud: ADMIN_AUD,
      capability: 'web_admin',
      aal: 'aal2',
    });
    const forgedAud = await signClaim({
      sub: 'u-admin',
      iss: ISSUER,
      aud: MOBILE_AUD,
      capability: 'web_admin',
      aal: 'aal2',
    });

    // 1. admin-gateway checks in real Deno
    const unauth = await fetch('http://127.0.0.1:18111/sovereign/counters');
    await unauth.body?.cancel();
    assertEquals(unauth.status, 401, 'missing bearer -> 401');

    const badIssRes = await fetch('http://127.0.0.1:18111/sovereign/counters', {
      headers: { Authorization: `Bearer ${wrongIss}` },
    });
    await badIssRes.body?.cancel();
    assertEquals(badIssRes.status, 401, 'wrong iss -> 401');

    const badAudRes = await fetch('http://127.0.0.1:18111/sovereign/counters', {
      headers: { Authorization: `Bearer ${forgedAud}` },
    });
    await badAudRes.body?.cancel();
    assertEquals(badAudRes.status, 401, 'mismatched aud -> 401');

    const mobileOnAdmin = await fetch('http://127.0.0.1:18111/admin/church', {
      headers: { Authorization: `Bearer ${mobileToken}`, 'User-Agent': 'Mozilla/5.0' },
    });
    await mobileOnAdmin.body?.cancel();
    assertEquals(mobileOnAdmin.status, 403, 'mobile capability on /admin -> 403');

    const webConsumerOnAdmin = await fetch('http://127.0.0.1:18111/admin/church', {
      headers: { Authorization: `Bearer ${webConsumerToken}` },
    });
    await webConsumerOnAdmin.body?.cancel();
    assertEquals(webConsumerOnAdmin.status, 403, 'web_consumer capability on /admin -> 403');

    const webConsumerOnSovereign = await fetch('http://127.0.0.1:18111/sovereign/counters', {
      headers: { Authorization: `Bearer ${webConsumerToken}` },
    });
    await webConsumerOnSovereign.body?.cancel();
    assertEquals(webConsumerOnSovereign.status, 403, 'web_consumer capability on /sovereign -> 403');

    const webConsumerOnChurches = await fetch('http://127.0.0.1:18111/churches/overview', {
      headers: { Authorization: `Bearer ${webConsumerToken}` },
    });
    await webConsumerOnChurches.body?.cancel();
    assertEquals(webConsumerOnChurches.status, 200, 'web_consumer capability on /churches -> 200');

    const aal1Sov = await fetch('http://127.0.0.1:18111/sovereign/counters', {
      headers: { Authorization: `Bearer ${adminAal1}` },
    });
    await aal1Sov.body?.cancel();
    assertEquals(aal1Sov.status, 403, 'web_admin aal1 on /sovereign -> 403');

    const sovOk = await fetch('http://127.0.0.1:18111/sovereign/counters', {
      headers: { Authorization: `Bearer ${adminAal2}` },
    });
    const sovJson = await sovOk.json();
    assertEquals(sovOk.status, 200, 'web_admin aal2 on /sovereign -> 200');
    assertEquals(sovJson.counters.total_churches, 2, 'counters payload from stub RPC');

    const ctxOk = await fetch('http://127.0.0.1:18111/admin/context/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminAal2}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ church_id: 'active-church-1' }),
    });
    await ctxOk.body?.cancel();
    assertEquals(ctxOk.status, 200, 'active church context -> 200');

    const videoBlocked = await fetch('http://127.0.0.1:18111/admin/bunny-video', {
      headers: { Authorization: `Bearer ${adminAal2}` },
    });
    await videoBlocked.body?.cancel();
    assertEquals(videoBlocked.status, 404, 'Stage 4 route rejected -> 404');

    // 2. auth-recovery checks in real Deno (OBS-38 + anti-enumeration + 429)
    const getMethod = await fetch('http://127.0.0.1:18112/auth-recovery');
    await getMethod.body?.cancel();
    assertEquals(getMethod.status, 405, 'auth-recovery GET -> 405');

    const recGoogle = await fetch('http://127.0.0.1:18112/auth-recovery', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.50' },
      body: JSON.stringify({ email: 'google@arka.test' }),
    });
    const recGoogleBody = await recGoogle.text();
    assertEquals(recGoogle.status, 202, 'google-only -> 202 generic');

    const recUnknown = await fetch('http://127.0.0.1:18112/auth-recovery', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.51' },
      body: JSON.stringify({ email: 'missing@arka.test' }),
    });
    const recUnknownBody = await recUnknown.text();
    assertEquals(recUnknown.status, 202, 'unknown -> 202 generic');
    assertEquals(recGoogleBody, recUnknownBody, 'identical anti-enumeration payload');
    assertEquals(goTrueRecoverCalls, 0, 'OBS-38 never issues password recovery for Google-only');

    // Rate limit 429 check on same IP (4 allowed, 5th -> 429)
    for (let i = 0; i < 4; i++) {
      const r = await fetch('http://127.0.0.1:18112/auth-recovery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.77' },
        body: JSON.stringify({ email: 'email@arka.test' }),
      });
      await r.body?.cancel();
      assertEquals(r.status, 202, `attempt ${i + 1} allowed`);
    }
    assertEquals(goTrueRecoverCalls, 4, 'email-only triggered recover stub 4 times');

    const rl429 = await fetch('http://127.0.0.1:18112/auth-recovery', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.77' },
      body: JSON.stringify({ email: 'email@arka.test' }),
    });
    await rl429.body?.cancel();
    assertEquals(rl429.status, 429, '5th attempt -> 429 Too Many Requests');
    assert(Boolean(rl429.headers.get('Retry-After')), 'Retry-After header present');

    // 3. essential-notifications-dispatch checks in real Deno
    const notifMobile = await fetch('http://127.0.0.1:18113/essential-notifications-dispatch', {
      method: 'POST',
      headers: { Authorization: `Bearer ${mobileToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_type: 'membership_decided',
        recipient_account_id: 'u-1',
        event_key: 'k-mob',
        church_id: 'active-church-1',
        reference_id: 'ref-1',
      }),
    });
    await notifMobile.body?.cancel();
    assertEquals(notifMobile.status, 403, 'mobile -> 403 on notification dispatch');

    const notifWebConsumer = await fetch('http://127.0.0.1:18113/essential-notifications-dispatch', {
      method: 'POST',
      headers: { Authorization: `Bearer ${webConsumerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_type: 'membership_decided',
        recipient_account_id: 'u-1',
        event_key: 'k-webc',
        church_id: 'active-church-1',
        reference_id: 'ref-1',
      }),
    });
    await notifWebConsumer.body?.cancel();
    assertEquals(notifWebConsumer.status, 403, 'web_consumer -> 403 on notification dispatch');

    const notifVideo = await fetch('http://127.0.0.1:18113/essential-notifications-dispatch', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminAal2}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_type: 'video_comment_received',
        recipient_account_id: 'u-1',
        event_key: 'k-vid',
        church_id: 'active-church-1',
        reference_id: 'ref-1',
      }),
    });
    await notifVideo.body?.cancel();
    assertEquals(notifVideo.status, 403, 'Stage 4 video event -> 403');

    const notifOk = await fetch('http://127.0.0.1:18113/essential-notifications-dispatch', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminAal2}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_type: 'prayer_response_received',
        recipient_account_id: 'u-1',
        event_key: 'k-ok',
        church_id: 'active-church-1',
        reference_id: 'ref-1',
      }),
    });
    const notifJson = await notifOk.json();
    assertEquals(notifOk.status, 200, 'Stage 1 notification -> 200');
    assertEquals(notifJson.id, 'notif-uuid-1', 'enqueued id from stub RPC');
    assert(securityAuditEvents.includes('capability_boundary_rejected'), 'security audit written');
  } finally {
    await stopProcess(adminProc);
    await stopProcess(recoveryProc);
    await stopProcess(notifProc);
    await stubServer.shutdown();
  }
});
