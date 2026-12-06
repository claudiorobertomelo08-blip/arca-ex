import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStage1TestDb, LocalSupabaseDb } from '../helpers/supabase_local_harness.ts';

const U_CHURCH_FOUNDER = '55551111-1111-4111-8111-111111111111';
const U_NO_LINK = '55552222-2222-4222-8222-222222222222';
const U_PENDING = '55553333-3333-4333-8333-333333333333';
const U_REJECTED = '55554444-4444-4444-8444-444444444444';
const U_ENDED = '55555555-5555-4555-8555-555555555555';
const U_REMOVED = '55556666-6666-4666-8666-666666666666';
const U_BLOCKED = '55557777-7777-4777-8777-777777777777';
const U_ACTIVE = '55558888-8888-4888-8888-888888888888';

describe('Teste 3 — Vínculo Obrigatório para Oração e Interação Institucional (OBS-03 / OBS-36)', () => {
  let db: LocalSupabaseDb;
  let churchId: string;
  const memberships: Record<string, string> = {};

  beforeAll(async () => {
    db = await createStage1TestDb();
    for (const [id, email] of [
      [U_CHURCH_FOUNDER, 'f3@church.test'],
      [U_NO_LINK, 'nolink@user.test'],
      [U_PENDING, 'pending@user.test'],
      [U_REJECTED, 'rejected@user.test'],
      [U_ENDED, 'ended@user.test'],
      [U_REMOVED, 'removed@user.test'],
      [U_BLOCKED, 'blocked@user.test'],
      [U_ACTIVE, 'active@user.test'],
    ]) {
      await db.createAuthUser({ id, email });
    }

    const [ch] = await db.asUser(U_CHURCH_FOUNDER, {}, (q) =>
      q<{ id: string }>(
        `INSERT INTO public.churches (founder_account_id, slug, name) VALUES ($1, 'igreja-teste-3', 'Igreja Teste 3') RETURNING id`,
        [U_CHURCH_FOUNDER],
      ),
    );
    churchId = ch.id;

    // Create memberships in all states except U_NO_LINK
    for (const uid of [U_PENDING, U_REJECTED, U_ENDED, U_REMOVED, U_BLOCKED, U_ACTIVE]) {
      const [m] = await db.asUser(uid, {}, (q) =>
        q<{ id: string }>(
          `INSERT INTO public.church_memberships (account_id, church_id) VALUES ($1, $2) RETURNING id`,
          [uid, churchId],
        ),
      );
      memberships[uid] = m.id;
    }

    // Transitions via founder / user
    await db.asUser(U_CHURCH_FOUNDER, {}, async (q) => {
      await q(`SELECT public.decide_church_membership($1::uuid, $2::uuid, 'rejected'::public.membership_status)`, [
        churchId,
        memberships[U_REJECTED],
      ]);
      await q(`SELECT public.decide_church_membership($1::uuid, $2::uuid, 'active'::public.membership_status)`, [
        churchId,
        memberships[U_ENDED],
      ]);
      await q(`SELECT public.decide_church_membership($1::uuid, $2::uuid, 'removed_by_church'::public.membership_status)`, [
        churchId,
        memberships[U_REMOVED],
      ]);
      await q(`SELECT public.decide_church_membership($1::uuid, $2::uuid, 'blocked'::public.membership_status)`, [
        churchId,
        memberships[U_BLOCKED],
      ]);
      await q(`SELECT public.decide_church_membership($1::uuid, $2::uuid, 'active'::public.membership_status)`, [
        churchId,
        memberships[U_ACTIVE],
      ]);
    });

    // U_ENDED ends own active membership
    await db.asUser(U_ENDED, {}, (q) =>
      q(`UPDATE public.church_memberships SET status = 'ended_by_user' WHERE id = $1`, [
        memberships[U_ENDED],
      ]),
    );
  });

  afterAll(async () => {
    await db.close();
  });

  it('blocks user with NO membership from sending prayer request without creating residual membership or prayer', async () => {
    await expect(
      db.asUser(U_NO_LINK, {}, (q) =>
        q(
          `INSERT INTO public.prayer_requests (church_id, membership_id, requester_account_id, visibility_level, title, body)
           VALUES ($1, $2, $3, 'authorized_team', 'Sem vínculo', 'Deve ser bloqueado')`,
          [churchId, memberships[U_ACTIVE], U_NO_LINK],
        ),
      ),
    ).rejects.toThrow();

    const residualMemberships = await db.asService((q) =>
      q(`SELECT id FROM public.church_memberships WHERE account_id = $1`, [U_NO_LINK]),
    );
    expect(residualMemberships).toHaveLength(0);
  });

  it.each([
    ['pending', U_PENDING],
    ['rejected', U_REJECTED],
    ['ended_by_user', U_ENDED],
    ['removed_by_church', U_REMOVED],
    ['blocked', U_BLOCKED],
  ])('blocks %s membership from creating prayer requests (OBS-03 / OBS-36)', async (_label, uid) => {
    await expect(
      db.asUser(uid, {}, (q) =>
        q(
          `INSERT INTO public.prayer_requests (church_id, membership_id, requester_account_id, visibility_level, title, body)
           VALUES ($1, $2, $3, 'authorized_team', 'Pedido bloqueado', 'Estado não ativo')`,
          [churchId, memberships[uid], uid],
        ),
      ),
    ).rejects.toThrow();

    const prayers = await db.asService((q) =>
      q(`SELECT id FROM public.prayer_requests WHERE requester_account_id = $1`, [uid]),
    );
    expect(prayers).toHaveLength(0);
  });

  it('prevents self-approval of membership (manual approval required in Plano Básico) and allows active membership prayer + idempotent response notification', async () => {
    // Pending user cannot directly set own membership to active
    await expect(
      db.asUser(U_PENDING, {}, (q) =>
        q(`UPDATE public.church_memberships SET status = 'active' WHERE id = $1`, [
          memberships[U_PENDING],
        ]),
      ),
    ).rejects.toThrow();

    // Active member can create prayer request
    const [pr] = await db.asUser(U_ACTIVE, {}, (q) =>
      q<{ id: string }>(
        `INSERT INTO public.prayer_requests (church_id, membership_id, requester_account_id, visibility_level, title, body)
         VALUES ($1, $2, $3, 'authorized_team', 'Pedido Válido', 'Oração pela família')
         RETURNING id`,
        [churchId, memberships[U_ACTIVE], U_ACTIVE],
      ),
    );
    expect(pr.id).toBeTruthy();

    // Church founder responds and triggers idempotent Stage 1 prayer_response_received notification
    const [resp] = await db.asUser(U_CHURCH_FOUNDER, {}, (q) =>
      q<{ id: string }>(
        `SELECT public.submit_prayer_response($1::uuid, 'Estamos orando com vocês.') AS id`,
        [pr.id],
      ),
    );
    expect(resp.id).toBeTruthy();

    const notifs = await db.asUser(U_ACTIVE, {}, (q) =>
      q<{ event_type: string }>(
        `SELECT event_type::text FROM public.essential_notifications WHERE recipient_account_id = $1 ORDER BY created_at`,
        [U_ACTIVE],
      ),
    );
    expect(notifs.map((n) => n.event_type)).toEqual(['membership_decided', 'prayer_response_received']);
  });
});
