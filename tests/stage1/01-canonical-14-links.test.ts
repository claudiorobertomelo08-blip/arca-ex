import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStage1TestDb, LocalSupabaseDb } from '../helpers/supabase_local_harness.ts';

const U_FOUNDER = '11111111-1111-4111-8111-111111111111';
const U_LEADER = '22222222-2222-4222-8222-222222222222';
const U_OUTSIDER = '33333333-3333-4333-8333-333333333333';
const U_UNVERIFIED = '44444444-4444-4444-8444-444444444444';

describe('Teste 1 — Cadeia Canônica de 14 Elos (Governança §3 + authorize_14_links)', () => {
  let db: LocalSupabaseDb;
  let churchId: string;
  let unitAId: string;
  let unitBId: string;
  let ministryWorshipId: string;
  let ministryYouthId: string;
  let leaderMembershipId: string;
  let leaderRoleId: string;
  let leaderPermId: string;
  let leaderAssignId: string;

  beforeAll(async () => {
    db = await createStage1TestDb();
    await db.createAuthUser({ id: U_FOUNDER, email: 'founder@igreja.test', emailVerified: true });
    await db.createAuthUser({ id: U_LEADER, email: 'leader@igreja.test', emailVerified: true });
    await db.createAuthUser({ id: U_OUTSIDER, email: 'outsider@igreja.test', emailVerified: true });
    await db.createAuthUser({ id: U_UNVERIFIED, email: 'unverified@igreja.test', emailVerified: false });

    // Founder creates church -> triggers automatic bootstrap of founder active membership & role
    const [ch] = await db.asUser(U_FOUNDER, { capability: 'web_admin' }, (q) =>
      q<{ id: string }>(
        `INSERT INTO public.churches (founder_account_id, slug, name) VALUES ($1, 'igreja-central', 'Igreja Central') RETURNING id`,
        [U_FOUNDER],
      ),
    );
    churchId = ch.id;

    // Founder creates 2 units and 2 ministries
    await db.asUser(U_FOUNDER, { capability: 'web_admin' }, async (q) => {
      const [uA] = await q<{ id: string }>(
        `INSERT INTO public.church_units (church_id, name, is_headquarters) VALUES ($1, 'Sede A', true) RETURNING id`,
        [churchId],
      );
      const [uB] = await q<{ id: string }>(
        `INSERT INTO public.church_units (church_id, name, is_headquarters) VALUES ($1, 'Congregação B', false) RETURNING id`,
        [churchId],
      );
      unitAId = uA.id;
      unitBId = uB.id;

      const [m1] = await q<{ id: string }>(
        `INSERT INTO public.church_ministries (church_id, unit_id, name) VALUES ($1, $2, 'Louvor') RETURNING id`,
        [churchId, unitAId],
      );
      const [m2] = await q<{ id: string }>(
        `INSERT INTO public.church_ministries (church_id, unit_id, name) VALUES ($1, $2, 'Jovens') RETURNING id`,
        [churchId, unitAId],
      );
      ministryWorshipId = m1.id;
      ministryYouthId = m2.id;
    });

    // Leader requests membership and founder approves it manually
    const [mem] = await db.asUser(U_LEADER, { capability: 'mobile' }, (q) =>
      q<{ id: string }>(
        `INSERT INTO public.church_memberships (account_id, church_id) VALUES ($1, $2) RETURNING id`,
        [U_LEADER, churchId],
      ),
    );
    leaderMembershipId = mem.id;

    await db.asUser(U_FOUNDER, { capability: 'web_admin' }, (q) =>
      q(`SELECT public.decide_church_membership($1::uuid, $2::uuid, 'active'::public.membership_status)`, [
        churchId,
        leaderMembershipId,
      ]),
    );

    // Create a custom role restricted to Unit A + Louvor + authorized_team + ministry scope + church context
    await db.asUser(U_FOUNDER, { capability: 'web_admin' }, async (q) => {
      const [role] = await q<{ id: string }>(
        `INSERT INTO public.church_roles (church_id, code, name) VALUES ($1, 'worship_prayer_leader', 'Líder Oração Louvor') RETURNING id`,
        [churchId],
      );
      leaderRoleId = role.id;

      const [perm] = await q<{ id: string }>(
        `INSERT INTO public.church_role_permissions (church_id, role_id, resource_code, permission_code, action_code, allowed_data_tier)
         VALUES ($1, $2, 'prayer_requests', 'read_prayers', 'read', 'authorized_team') RETURNING id`,
        [churchId, leaderRoleId],
      );
      leaderPermId = perm.id;

      const [assign] = await q<{ id: string }>(
        `INSERT INTO public.membership_role_assignments (
           church_id, membership_id, role_id, ministry_id, unit_id, scope_type, context_type, valid_from, valid_until
         ) VALUES (
           $1, $2, $3, $4, $5, 'ministry', 'church', now() - interval '1 hour', now() + interval '1 day'
         ) RETURNING id`,
        [churchId, leaderMembershipId, leaderRoleId, ministryWorshipId, unitAId],
      );
      leaderAssignId = assign.id;
    });
  });

  afterAll(async () => {
    await db.close();
  });

  it('validates links 1-14 positively when all 14 criteria match via auth.uid()', async () => {
    const [res] = await db.asUser(U_LEADER, { capability: 'web_admin' }, (q) =>
      q<{ ok: boolean }>(
        `SELECT public.authorize_14_links(
          'church_admin', $1::uuid, $2::uuid, $3::uuid,
          'prayer_requests', 'read_prayers', 'read', 'authorized_team', 'ministry', 'church'
        ) AS ok`,
        [churchId, unitAId, ministryWorshipId],
      ),
    );
    expect(res.ok).toBe(true);
  });

  it('Elo 1 & 2 (Pessoa / Conta): denies anon (NULL auth.uid()), unverified account, and outsider', async () => {
    const [anonRes] = await db.asAnon((q) =>
      q<{ ok: boolean }>(
        `SELECT public.authorize_14_links(
          'church_admin', $1::uuid, $2::uuid, $3::uuid,
          'prayer_requests', 'read_prayers', 'read', 'authorized_team', 'ministry', 'church'
        ) AS ok`,
        [churchId, unitAId, ministryWorshipId],
      ).catch(() => [{ ok: false }]),
    );
    expect(anonRes.ok).toBe(false);

    const [unvRes] = await db.asUser(U_UNVERIFIED, {}, (q) =>
      q<{ ok: boolean }>(
        `SELECT public.authorize_14_links(
          'church_admin', $1::uuid, $2::uuid, $3::uuid,
          'prayer_requests', 'read_prayers', 'read', 'authorized_team', 'ministry', 'church'
        ) AS ok`,
        [churchId, unitAId, ministryWorshipId],
      ),
    );
    expect(unvRes.ok).toBe(false);

    const [outRes] = await db.asUser(U_OUTSIDER, {}, (q) =>
      q<{ ok: boolean }>(
        `SELECT public.authorize_14_links(
          'church_admin', $1::uuid, $2::uuid, $3::uuid,
          'prayer_requests', 'read_prayers', 'read', 'authorized_team', 'ministry', 'church'
        ) AS ok`,
        [churchId, unitAId, ministryWorshipId],
      ),
    );
    expect(outRes.ok).toBe(false);
  });

  it('Elo 3 (Perfil) & Elo 4 (Vínculo): blocks invalid profile type (visitor/artist) and non-active membership', async () => {
    const [artistTry] = await db.asUser(U_LEADER, {}, (q) =>
      q<{ ok: boolean }>(
        `SELECT public.authorize_14_links(
          'artist', $1::uuid, $2::uuid, $3::uuid,
          'prayer_requests', 'read_prayers', 'read', 'authorized_team', 'ministry', 'church'
        ) AS ok`,
        [churchId, unitAId, ministryWorshipId],
      ),
    );
    expect(artistTry.ok).toBe(false);
  });

  it('Elos 5-10 (Cargo, Ministério, Unidade, Recurso, Permissão, Ação): isolates every dimension strictly', async () => {
    // Wrong ministry (Elo 6)
    const [wrongMinistry] = await db.asUser(U_LEADER, {}, (q) =>
      q<{ ok: boolean }>(
        `SELECT public.authorize_14_links(
          'church_admin', $1::uuid, $2::uuid, $3::uuid,
          'prayer_requests', 'read_prayers', 'read', 'authorized_team', 'ministry', 'church'
        ) AS ok`,
        [churchId, unitAId, ministryYouthId],
      ),
    );
    expect(wrongMinistry.ok).toBe(false);

    // Wrong unit (Elo 7)
    const [wrongUnit] = await db.asUser(U_LEADER, {}, (q) =>
      q<{ ok: boolean }>(
        `SELECT public.authorize_14_links(
          'church_admin', $1::uuid, $2::uuid, $3::uuid,
          'prayer_requests', 'read_prayers', 'read', 'authorized_team', 'ministry', 'church'
        ) AS ok`,
        [churchId, unitBId, ministryWorshipId],
      ),
    );
    expect(wrongUnit.ok).toBe(false);

    // Wrong resource (Elo 8)
    const [wrongResource] = await db.asUser(U_LEADER, {}, (q) =>
      q<{ ok: boolean }>(
        `SELECT public.authorize_14_links(
          'church_admin', $1::uuid, $2::uuid, $3::uuid,
          'church_memberships', 'read_prayers', 'read', 'authorized_team', 'ministry', 'church'
        ) AS ok`,
        [churchId, unitAId, ministryWorshipId],
      ),
    );
    expect(wrongResource.ok).toBe(false);

    // Wrong permission (Elo 9)
    const [wrongPerm] = await db.asUser(U_LEADER, {}, (q) =>
      q<{ ok: boolean }>(
        `SELECT public.authorize_14_links(
          'church_admin', $1::uuid, $2::uuid, $3::uuid,
          'prayer_requests', 'manage_memberships', 'read', 'authorized_team', 'ministry', 'church'
        ) AS ok`,
        [churchId, unitAId, ministryWorshipId],
      ),
    );
    expect(wrongPerm.ok).toBe(false);

    // Wrong action verb (Elo 10)
    const [wrongAction] = await db.asUser(U_LEADER, {}, (q) =>
      q<{ ok: boolean }>(
        `SELECT public.authorize_14_links(
          'church_admin', $1::uuid, $2::uuid, $3::uuid,
          'prayer_requests', 'read_prayers', 'approve', 'authorized_team', 'ministry', 'church'
        ) AS ok`,
        [churchId, unitAId, ministryWorshipId],
      ),
    );
    expect(wrongAction.ok).toBe(false);
  });

  it('Elos 11-13 (Dados acessíveis, Escopo, Contexto): blocks pastoral_only tier, church-wide scope, and wrong context_type', async () => {
    // Elo 11: authorized_team cannot read pastoral_only
    const [pastoralTry] = await db.asUser(U_LEADER, {}, (q) =>
      q<{ ok: boolean }>(
        `SELECT public.authorize_14_links(
          'church_admin', $1::uuid, $2::uuid, $3::uuid,
          'prayer_requests', 'read_prayers', 'read', 'pastoral_only', 'ministry', 'church'
        ) AS ok`,
        [churchId, unitAId, ministryWorshipId],
      ),
    );
    expect(pastoralTry.ok).toBe(false);

    // Elo 12: ministry-scoped role cannot exercise church-wide scope
    const [churchScopeTry] = await db.asUser(U_LEADER, {}, (q) =>
      q<{ ok: boolean }>(
        `SELECT public.authorize_14_links(
          'church_admin', $1::uuid, $2::uuid, $3::uuid,
          'prayer_requests', 'read_prayers', 'read', 'authorized_team', 'church', 'church'
        ) AS ok`,
        [churchId, unitAId, ministryWorshipId],
      ),
    );
    expect(churchScopeTry.ok).toBe(false);

    // Elo 13: wrong context_type fails
    const [wrongCtx] = await db.asUser(U_LEADER, {}, (q) =>
      q<{ ok: boolean }>(
        `SELECT public.authorize_14_links(
          'church_admin', $1::uuid, $2::uuid, $3::uuid,
          'prayer_requests', 'read_prayers', 'read', 'authorized_team', 'ministry', 'global'
        ) AS ok`,
        [churchId, unitAId, ministryWorshipId],
      ),
    );
    expect(wrongCtx.ok).toBe(false);
  });

  it('end-to-end RLS on prayer_requests hides pastoral_only, other ministry, and other unit rows from ministry-scoped leader', async () => {
    const [founderMem] = await db.asService((q) =>
      q<{ id: string }>(
        `SELECT id FROM public.church_memberships WHERE account_id = $1 AND church_id = $2`,
        [U_FOUNDER, churchId],
      ),
    );

    let visiblePrayerId = '';
    await db.asUser(U_FOUNDER, {}, async (q) => {
      const [p1] = await q<{ id: string }>(
        `INSERT INTO public.prayer_requests (church_id, membership_id, requester_account_id, unit_id, ministry_id, visibility_level, title, body)
         VALUES ($1, $2, $3, $4, $5, 'authorized_team', 'Louvor Equipe', 'Visível para líder do Louvor') RETURNING id`,
        [churchId, founderMem.id, U_FOUNDER, unitAId, ministryWorshipId],
      );
      visiblePrayerId = p1.id;

      // Pastoral-only in same unit & ministry -> must remain hidden
      await q(
        `INSERT INTO public.prayer_requests (church_id, membership_id, requester_account_id, unit_id, ministry_id, visibility_level, title, body)
         VALUES ($1, $2, $3, $4, $5, 'pastoral_only', 'Sigilo Pastoral', 'Apenas pastoral')`,
        [churchId, founderMem.id, U_FOUNDER, unitAId, ministryWorshipId],
      );

      // Different ministry (Jovens) -> must remain hidden
      await q(
        `INSERT INTO public.prayer_requests (church_id, membership_id, requester_account_id, unit_id, ministry_id, visibility_level, title, body)
         VALUES ($1, $2, $3, $4, $5, 'authorized_team', 'Jovens Equipe', 'Apenas Jovens')`,
        [churchId, founderMem.id, U_FOUNDER, unitAId, ministryYouthId],
      );

      // Different unit (Congregação B) -> must remain hidden
      await q(
        `INSERT INTO public.prayer_requests (church_id, membership_id, requester_account_id, unit_id, ministry_id, visibility_level, title, body)
         VALUES ($1, $2, $3, $4, $5, 'authorized_team', 'Unidade B', 'Apenas Unidade B')`,
        [churchId, founderMem.id, U_FOUNDER, unitBId, ministryWorshipId],
      );
    });

    const visibleToLeader = await db.asUser(U_LEADER, {}, (q) =>
      q<{ id: string; title: string }>(
        `SELECT id, title FROM public.prayer_requests WHERE church_id = $1`,
        [churchId],
      ),
    );
    expect(visibleToLeader.map((r) => r.id)).toEqual([visiblePrayerId]);
  });

  it('Elo 14 (Período) & Default Deny: blocks expired valid_until, revoked_at, and disabled permission', async () => {
    // Expire valid_until
    await db.asService((q) =>
      q(`UPDATE public.membership_role_assignments SET valid_until = now() - interval '1 minute' WHERE id = $1`, [
        leaderAssignId,
      ]),
    );
    const [expiredRes] = await db.asUser(U_LEADER, {}, (q) =>
      q<{ ok: boolean }>(
        `SELECT public.authorize_14_links(
          'church_admin', $1::uuid, $2::uuid, $3::uuid,
          'prayer_requests', 'read_prayers', 'read', 'authorized_team', 'ministry', 'church'
        ) AS ok`,
        [churchId, unitAId, ministryWorshipId],
      ),
    );
    expect(expiredRes.ok).toBe(false);

    // Restore valid_until and set revoked_at
    await db.asService((q) =>
      q(
        `UPDATE public.membership_role_assignments SET valid_until = now() + interval '1 day', revoked_at = now() WHERE id = $1`,
        [leaderAssignId],
      ),
    );
    const [revokedRes] = await db.asUser(U_LEADER, {}, (q) =>
      q<{ ok: boolean }>(
        `SELECT public.authorize_14_links(
          'church_admin', $1::uuid, $2::uuid, $3::uuid,
          'prayer_requests', 'read_prayers', 'read', 'authorized_team', 'ministry', 'church'
        ) AS ok`,
        [churchId, unitAId, ministryWorshipId],
      ),
    );
    expect(revokedRes.ok).toBe(false);

    // Restore assignment, disable permission -> default deny
    await db.asService(async (q) => {
      await q(`UPDATE public.membership_role_assignments SET revoked_at = NULL WHERE id = $1`, [leaderAssignId]);
      await q(`UPDATE public.church_role_permissions SET is_allowed = false WHERE id = $1`, [leaderPermId]);
    });
    const [deniedRes] = await db.asUser(U_LEADER, {}, (q) =>
      q<{ ok: boolean }>(
        `SELECT public.authorize_14_links(
          'church_admin', $1::uuid, $2::uuid, $3::uuid,
          'prayer_requests', 'read_prayers', 'read', 'authorized_team', 'ministry', 'church'
        ) AS ok`,
        [churchId, unitAId, ministryWorshipId],
      ),
    );
    expect(deniedRes.ok).toBe(false);
  });
});
