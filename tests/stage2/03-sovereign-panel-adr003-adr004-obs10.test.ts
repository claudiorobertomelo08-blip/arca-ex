import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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

describe('Stage 2 — 03 Sovereign Panel, ADR-004 Counters, OBS-10 Artist Locks & ADR-003 Central Moderation', () => {
  let db: Stage2Db;
  let rateLimiter: SlidingWindowRateLimiter;
  const config = getStage2RuntimeConfig();

  let sovereignAal2Token: string;
  let pastorToken: string;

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

    await callApi('/api/auth/bootstrap-claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'SoberanoMaster2026!' }),
    });

    const pastorRes = await callApi('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'pastor@esperanca.org', password: 'SoberanoMaster2026!' }),
    });
    pastorToken = (await pastorRes.json()).token;

    const nowMs = Date.now();
    const sovLogin = await callApi(
      '/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'soberano@arkaex.org', password: 'SoberanoMaster2026!' }),
      },
      nowMs,
    );
    const { token: aal1 } = await sovLogin.json();
    const enroll = await callApi(
      '/api/auth/mfa/enroll',
      { method: 'POST', headers: { Authorization: `Bearer ${aal1}` } },
      nowMs,
    );
    const { secretBase32 } = await enroll.json();
    const code = computeTotpCode(secretBase32, nowMs);
    const verify = await callApi(
      '/api/auth/mfa/verify',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${aal1}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      },
      nowMs,
    );
    sovereignAal2Token = (await verify.json()).token;
  });

  afterAll(async () => {
    await db.close();
  });

  it('returns strictly 3 owner-only operational counters (ADR-004) and blocks non-sovereign accounts', async () => {
    const pastorAttempt = await callApi('/api/sovereign/counters', {
      headers: { Authorization: `Bearer ${pastorToken}` },
    });
    expect(pastorAttempt.status).toBe(403);

    // Even if a non-sovereign account holds an aal2 JWT, DB-level is_sovereign_admin blocks it
    const fakePastorAal2 = await signHs256Jwt(
      {
        sub: STAGE2_SEED_IDS.pastorId,
        iss: config.jwtConfig.issuer,
        aud: config.jwtConfig.adminAudience,
        exp: Math.floor(Date.now() / 1000) + 3600,
        capability: 'web_admin',
        aal: 'aal2',
        email_verified: true,
      },
      config.jwtSecret,
    );
    const spoofAttempt = await callApi('/api/sovereign/counters', {
      headers: { Authorization: `Bearer ${fakePastorAal2}` },
    });
    expect(spoofAttempt.status).toBe(403);

    const res = await callApi('/api/sovereign/counters', {
      headers: { Authorization: `Bearer ${sovereignAal2Token}` },
    });
    expect(res.status).toBe(200);
    const payload = await res.json();
    expect(Object.keys(payload.counters).sort()).toEqual([
      'total_active_memberships',
      'total_churches',
      'total_users',
    ]);
    expect(payload.counters.total_churches).toBe(2);
    expect(payload.counters.total_users).toBe(6);
    expect(payload.counters.total_active_memberships).toBe(3);
  });

  it('verifies churches institutionally and enforces OBS-10 artist self-promotion lock vs manual sovereign evaluation', async () => {
    const verifyChurchRes = await callApi(
      `/api/sovereign/churches/${STAGE2_SEED_IDS.churchVidaNovaId}/verify`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sovereignAal2Token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          verification_status: 'verified',
          notes: 'Documentação da Igreja Vida Nova conferida.',
        }),
      },
    );
    expect(verifyChurchRes.status).toBe(200);

    // OBS-10: Artist cannot self-promote operational_tier or verification_status directly in PostgreSQL
    const artistClaims = {
      sub: STAGE2_SEED_IDS.artistMateusId,
      iss: config.jwtConfig.issuer,
      aud: config.jwtConfig.mobileAudience,
      exp: Math.floor(Date.now() / 1000) + 3600,
      capability: 'mobile' as const,
      aal: 'aal1' as const,
      email_verified: true,
    };

    await expect(
      db.asAuthenticatedRls(artistClaims, (q) =>
        q(
          `UPDATE public.artist_profiles
           SET operational_tier = 'consolidated'::public.artist_operational_tier
           WHERE id = $1`,
          [STAGE2_SEED_IDS.artistProfileId],
        ),
      ),
    ).rejects.toThrow(/permission denied for table artist_profiles|OBS10_SELF_PROMOTION_BLOCKED/);

    // Sovereign manual evaluation succeeds cleanly
    const reviewRes = await callApi(
      `/api/sovereign/artists/${STAGE2_SEED_IDS.artistProfileId}/review`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sovereignAal2Token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          operational_tier: 'professional_qualified',
          verification_status: 'verified',
          notes: 'Portfólio e comprovação profissional aprovados manualmente.',
        }),
      },
    );
    expect(reviewRes.status).toBe(200);

    const artistsRes = await callApi('/api/sovereign/artists', {
      headers: { Authorization: `Bearer ${sovereignAal2Token}` },
    });
    const artistsJson = await artistsRes.json();
    expect(artistsJson.artists[0].operational_tier).toBe('professional_qualified');
    expect(artistsJson.artists[0].verification_status).toBe('verified');
  });

  it('executes ADR-003 central moderation workflow, preserves reporter anonymity, and records clean audit logs', async () => {
    const queueRes = await callApi('/api/sovereign/moderation/reports', {
      headers: { Authorization: `Bearer ${sovereignAal2Token}` },
    });
    expect(queueRes.status).toBe(200);
    const queue = await queueRes.json();

    // Critical priority comes first, reporter identity is NOT exposed in queue response
    expect(queue.reports[0].id).toBe(STAGE2_SEED_IDS.reportContentId);
    expect(queue.reports[0].priority).toBe('critical');
    expect(queue.reports[0].reporter_account_id).toBeUndefined();
    expect(queue.operationalTargetsNotice).toContain('não garantias');

    // Complete ADR-003 state workflow
    const transitions = [
      {
        action_type: 'triage_opened',
        next_status: 'in_review',
        notes: 'Triagem inicial iniciada dentro da meta operacional.',
      },
      {
        action_type: 'clarification_requested',
        next_status: 'awaiting_clarification',
        notes: 'Solicitado esclarecimento complementar antes da decisão.',
      },
      {
        action_type: 'sanction_content_removed_or_hidden',
        next_status: 'decision_made',
        notes: 'Conteúdo ocultado de forma proporcional.',
      },
      {
        action_type: 'closed_resolved',
        next_status: 'closed',
        notes: 'Ocorrência encerrada com registro completo.',
      },
    ];

    for (const step of transitions) {
      const decRes = await callApi(
        `/api/sovereign/moderation/reports/${STAGE2_SEED_IDS.reportContentId}/decide`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${sovereignAal2Token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(step),
        },
      );
      expect(decRes.status).toBe(200);
    }

    const afterQueueRes = await callApi('/api/sovereign/moderation/reports', {
      headers: { Authorization: `Bearer ${sovereignAal2Token}` },
    });
    const afterQueue = await afterQueueRes.json();
    const updatedReport = afterQueue.reports.find(
      (r: { id: string }) => r.id === STAGE2_SEED_IDS.reportContentId,
    );
    expect(updatedReport.status).toBe('closed');
    expect(afterQueue.audit.length).toBeGreaterThanOrEqual(4);

    // Clean security_audit_logs must never expose secrets/tokens/passwords
    const logsRes = await callApi('/api/sovereign/audit-logs', {
      headers: { Authorization: `Bearer ${sovereignAal2Token}` },
    });
    expect(logsRes.status).toBe(200);
    const logsText = JSON.stringify(await logsRes.json());
    expect(logsText).not.toMatch(/Passcode|SoberanoMaster2026|eyJ/);
  });
});
