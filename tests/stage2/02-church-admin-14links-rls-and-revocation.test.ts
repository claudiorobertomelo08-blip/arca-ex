import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SlidingWindowRateLimiter } from '../../supabase/functions/_shared/security.ts';
import {
  createIsolatedStage2Db,
  STAGE2_SEED_IDS,
  type Stage2Db,
} from '../../src/server/stage2/db.ts';
import { getStage2RuntimeConfig } from '../../src/server/stage2/crypto.ts';
import { handleStage2AdminRequest } from '../../src/server/stage2/router.ts';

describe('Stage 2 — 02 Church Admin Panel, Multi-Church Switch, pastoral_only RLS, Non-Video & Immediate Revocation (ADR-002)', () => {
  let db: Stage2Db;
  let rateLimiter: SlidingWindowRateLimiter;
  const config = getStage2RuntimeConfig();

  let pastorToken: string;
  let louvorToken: string;

  const callApi = (path: string, init: RequestInit = {}) =>
    handleStage2AdminRequest(new Request(`http://localhost:3000${path}`, init), {
      db,
      rateLimiter,
      config,
    });

  beforeAll(async () => {
    db = await createIsolatedStage2Db();
    rateLimiter = new SlidingWindowRateLimiter();

    await callApi('/api/auth/bootstrap-claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'IgrejaSegura2026!' }),
    });

    const pastorRes = await callApi('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'pastor@esperanca.org', password: 'IgrejaSegura2026!' }),
    });
    pastorToken = (await pastorRes.json()).token;

    const louvorRes = await callApi('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'lider.louvor@esperanca.org', password: 'IgrejaSegura2026!' }),
    });
    louvorToken = (await louvorRes.json()).token;
  });

  afterAll(async () => {
    await db.close();
  });

  it('supports legitimate multi-church context switching for Pastor and blocks unauthorized church access for Leader', async () => {
    const sessionRes = await callApi('/api/auth/session', {
      headers: { Authorization: `Bearer ${pastorToken}` },
    });
    const session = await sessionRes.json();
    expect(session.churches.map((c: { slug: string }) => c.slug).sort()).toEqual([
      'comunidade-vida-nova',
      'igreja-esperanca',
    ]);

    const vidaNovaPastorRes = await callApi(
      `/api/admin/churches/${STAGE2_SEED_IDS.churchVidaNovaId}/overview`,
      { headers: { Authorization: `Bearer ${pastorToken}` } },
    );
    expect(vidaNovaPastorRes.status).toBe(200);

    // Leader of Esperança has NO membership at Vida Nova -> 403
    const vidaNovaLouvorRes = await callApi(
      `/api/admin/churches/${STAGE2_SEED_IDS.churchVidaNovaId}/overview`,
      { headers: { Authorization: `Bearer ${louvorToken}` } },
    );
    expect(vidaNovaLouvorRes.status).toBe(403);
  });

  it('hides pastoral_only prayers from ministry leaders in PostgreSQL RLS while allowing pastoral oversight', async () => {
    const pastorPrayersRes = await callApi(
      `/api/admin/churches/${STAGE2_SEED_IDS.churchEsperancaId}/prayers`,
      { headers: { Authorization: `Bearer ${pastorToken}` } },
    );
    expect(pastorPrayersRes.status).toBe(200);
    const pastorData = await pastorPrayersRes.json();
    const pastorPrayerIds = pastorData.requests.map((r: { id: string }) => r.id);
    expect(pastorPrayerIds).toContain(STAGE2_SEED_IDS.prayerPastoralId);
    expect(pastorPrayerIds).toContain(STAGE2_SEED_IDS.prayerLouvorId);
    expect(pastorPrayerIds).not.toContain(STAGE2_SEED_IDS.prayerVidaNovaId);

    const louvorPrayersRes = await callApi(
      `/api/admin/churches/${STAGE2_SEED_IDS.churchEsperancaId}/prayers`,
      { headers: { Authorization: `Bearer ${louvorToken}` } },
    );
    expect(louvorPrayersRes.status).toBe(200);
    const louvorData = await louvorPrayersRes.json();
    const louvorPrayerIds = louvorData.requests.map((r: { id: string }) => r.id);
    expect(louvorPrayerIds).toContain(STAGE2_SEED_IDS.prayerLouvorId);
    expect(louvorPrayerIds).not.toContain(STAGE2_SEED_IDS.prayerPastoralId);
  });

  it('edits church profile without allowing verification tampering and strictly enforces non-video contents', async () => {
    const tamperRes = await callApi(
      `/api/admin/churches/${STAGE2_SEED_IDS.churchEsperancaId}/profile`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${pastorToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ verification_status: 'verified', bio: 'Tentativa' }),
      },
    );
    expect(tamperRes.status).toBe(403);

    const profileOk = await callApi(
      `/api/admin/churches/${STAGE2_SEED_IDS.churchEsperancaId}/profile`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${pastorToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ bio: 'Bio atualizada pelo painel da Etapa 2' }),
      },
    );
    expect(profileOk.status).toBe(200);
    expect((await profileOk.json()).church.bio).toBe('Bio atualizada pelo painel da Etapa 2');

    // Leader without churches:edit permission must be blocked by PostgreSQL RLS
    const louvorEditProfile = await callApi(
      `/api/admin/churches/${STAGE2_SEED_IDS.churchEsperancaId}/profile`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${louvorToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ bio: 'Sem permissão' }),
      },
    );
    expect(louvorEditProfile.status).toBe(403);

    // Non-video content allowed; video content strictly blocked
    const noticeOk = await callApi(
      `/api/admin/churches/${STAGE2_SEED_IDS.churchEsperancaId}/contents`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pastorToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          content_type: 'notice',
          title: 'Ensaio Geral de Domingo',
          body: 'Confirmado para sábado às 18h no templo sede.',
        }),
      },
    );
    expect(noticeOk.status).toBe(201);

    const videoBlocked = await callApi(
      `/api/admin/churches/${STAGE2_SEED_IDS.churchEsperancaId}/contents`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pastorToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          content_type: 'video',
          title: 'Culto Gravado',
          body: 'Bloqueado antes da Etapa 4.',
        }),
      },
    );
    expect(videoBlocked.status).toBe(403);
  });

  it('approves pending memberships, administers 14-link roles, and invalidates an unexpired JWT immediately upon revocation (ADR-002)', async () => {
    const approveRes = await callApi(
      `/api/admin/churches/${STAGE2_SEED_IDS.churchEsperancaId}/memberships/${STAGE2_SEED_IDS.membershipPendingSilvaId}/decide`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pastorToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ decision: 'active' }),
      },
    );
    expect(approveRes.status).toBe(200);

    const unitRes = await callApi(
      `/api/admin/churches/${STAGE2_SEED_IDS.churchEsperancaId}/units`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pastorToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: 'Campus Leste', is_headquarters: false }),
      },
    );
    expect(unitRes.status).toBe(201);

    // Before revocation: louvorToken succeeds on Esperança
    const beforeRevoke = await callApi(
      `/api/admin/churches/${STAGE2_SEED_IDS.churchEsperancaId}/overview`,
      { headers: { Authorization: `Bearer ${louvorToken}` } },
    );
    expect(beforeRevoke.status).toBe(200);

    // Pastor revokes leader's membership immediately in PostgreSQL
    const revokeRes = await callApi(
      `/api/admin/churches/${STAGE2_SEED_IDS.churchEsperancaId}/memberships/${STAGE2_SEED_IDS.membershipLeaderLouvorId}/revoke`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pastorToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reason: 'encerramento_mandato_teste' }),
      },
    );
    expect(revokeRes.status).toBe(200);

    // Immediately after revocation, the SAME unexpired louvorToken MUST fail 403!
    const afterRevoke = await callApi(
      `/api/admin/churches/${STAGE2_SEED_IDS.churchEsperancaId}/overview`,
      { headers: { Authorization: `Bearer ${louvorToken}` } },
    );
    expect(afterRevoke.status).toBe(403);
    expect((await afterRevoke.json()).error).toBe('FORBIDDEN_CHURCH_CONTEXT_OR_REVOKED');
  });
});
