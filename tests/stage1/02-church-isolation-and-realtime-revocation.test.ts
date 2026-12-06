import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStage1TestDb, LocalSupabaseDb } from '../helpers/supabase_local_harness.ts';

const U_FOUNDER_A = 'aaaa1111-1111-4111-8111-111111111111';
const U_FOUNDER_B = 'bbbb1111-1111-4111-8111-111111111111';
const U_MULTI_USER = 'cccc1111-1111-4111-8111-111111111111';

describe('Teste 2 — Isolamento entre Igrejas & Revogação em Tempo Real (ADR-002)', () => {
  let db: LocalSupabaseDb;
  let churchA: string;
  let churchB: string;
  let memA: string;
  let memB: string;
  let roleA: string;
  let prayerB: string;

  beforeAll(async () => {
    db = await createStage1TestDb();
    await db.createAuthUser({ id: U_FOUNDER_A, email: 'fa@church.test' });
    await db.createAuthUser({ id: U_FOUNDER_B, email: 'fb@church.test' });
    await db.createAuthUser({ id: U_MULTI_USER, email: 'multi@user.test' });

    const [cA] = await db.asUser(U_FOUNDER_A, { capability: 'web_admin' }, (q) =>
      q<{ id: string }>(
        `INSERT INTO public.churches (founder_account_id, slug, name) VALUES ($1, 'igreja-a', 'Igreja A') RETURNING id`,
        [U_FOUNDER_A],
      ),
    );
    churchA = cA.id;

    const [cB] = await db.asUser(U_FOUNDER_B, { capability: 'web_admin' }, (q) =>
      q<{ id: string }>(
        `INSERT INTO public.churches (founder_account_id, slug, name) VALUES ($1, 'igreja-b', 'Igreja B') RETURNING id`,
        [U_FOUNDER_B],
      ),
    );
    churchB = cB.id;

    // Multi-user gets active memberships in both Church A and Church B
    const [mA] = await db.asUser(U_MULTI_USER, {}, (q) =>
      q<{ id: string }>(
        `INSERT INTO public.church_memberships (account_id, church_id) VALUES ($1, $2) RETURNING id`,
        [U_MULTI_USER, churchA],
      ),
    );
    memA = mA.id;

    const [mB] = await db.asUser(U_MULTI_USER, {}, (q) =>
      q<{ id: string }>(
        `INSERT INTO public.church_memberships (account_id, church_id) VALUES ($1, $2) RETURNING id`,
        [U_MULTI_USER, churchB],
      ),
    );
    memB = mB.id;

    await db.asUser(U_FOUNDER_A, {}, (q) =>
      q(`SELECT public.decide_church_membership($1::uuid, $2::uuid, 'active'::public.membership_status)`, [
        churchA,
        memA,
      ]),
    );
    await db.asUser(U_FOUNDER_B, {}, (q) =>
      q(`SELECT public.decide_church_membership($1::uuid, $2::uuid, 'active'::public.membership_status)`, [
        churchB,
        memB,
      ]),
    );

    // Multi-user receives church_admin role ONLY in Church A (NOT in Church B)
    await db.asUser(U_FOUNDER_A, {}, async (q) => {
      const [rA] = await q<{ id: string }>(
        `INSERT INTO public.church_roles (church_id, code, name) VALUES ($1, 'prayer_team_a', 'Equipe Oração A') RETURNING id`,
        [churchA],
      );
      roleA = rA.id;
      await q(
        `INSERT INTO public.church_role_permissions (church_id, role_id, resource_code, permission_code, action_code, allowed_data_tier)
         VALUES ($1, $2, 'prayer_requests', 'read_prayers', 'read', 'authorized_team')`,
        [churchA, roleA],
      );
      await q(
        `INSERT INTO public.membership_role_assignments (church_id, membership_id, role_id, scope_type, context_type)
         VALUES ($1, $2, $3, 'church', 'church')`,
        [churchA, memA, roleA],
      );
    });

    // Founder B creates an authorized_team prayer in Church B (never readable by multi-user)
    const [bFounderMem] = await db.asService((q) =>
      q<{ id: string }>(
        `SELECT id FROM public.church_memberships WHERE account_id = $1 AND church_id = $2`,
        [U_FOUNDER_B, churchB],
      ),
    );
    const [pB] = await db.asUser(U_FOUNDER_B, {}, (q) =>
      q<{ id: string }>(
        `INSERT INTO public.prayer_requests (church_id, membership_id, requester_account_id, visibility_level, title, body)
         VALUES ($1, $2, $3, 'authorized_team', 'Pedido Privado B', 'Conteúdo restrito à equipe da Igreja B')
         RETURNING id`,
        [churchB, bFounderMem.id, U_FOUNDER_B],
      ),
    );
    prayerB = pB.id;
  });

  afterAll(async () => {
    await db.close();
  });

  it('isolates Church A authority strictly from Church B even with active membership in both', async () => {
    // Authorized in Church A
    const [authA] = await db.asUser(
      U_MULTI_USER,
      { stale_active_church: churchA, stale_role: 'prayer_team_a' },
      (q) =>
        q<{ ok: boolean }>(
          `SELECT public.authorize_14_links('church_admin', $1::uuid, NULL, NULL, 'prayer_requests', 'read_prayers', 'read', 'authorized_team', 'church', 'church') AS ok`,
          [churchA],
        ),
    );
    expect(authA.ok).toBe(true);

    // Denied in Church B
    const [authB] = await db.asUser(
      U_MULTI_USER,
      { stale_active_church: churchB, stale_role: 'prayer_team_a' },
      (q) =>
        q<{ ok: boolean }>(
          `SELECT public.authorize_14_links('church_admin', $1::uuid, NULL, NULL, 'prayer_requests', 'read_prayers', 'read', 'authorized_team', 'church', 'church') AS ok`,
          [churchB],
        ),
    );
    expect(authB.ok).toBe(false);

    // Cannot read Church B's authorized_team prayer via RLS
    const rowsB = await db.asUser(U_MULTI_USER, {}, (q) =>
      q(`SELECT id FROM public.prayer_requests WHERE id = $1`, [prayerB]),
    );
    expect(rowsB).toHaveLength(0);
  });

  it('ADR-002: blocks immediately when role, permission, or membership is revoked even with unexpired old JWT claims', async () => {
    const unexpiredStaleJwtClaims = {
      capability: 'web_admin',
      stale_church_id: churchA,
      stale_role: 'prayer_team_a',
      exp: Math.floor(Date.now() / 1000) + 3600,
    };

    // 1. Revoke role in real time -> next query with SAME unexpired JWT claims fails immediately
    await db.asUser(U_FOUNDER_A, { capability: 'web_admin' }, (q) =>
      q(`SELECT public.revoke_membership_or_role($1::uuid, $2::uuid, $3::uuid, 'role_revoked_test')`, [
        churchA,
        memA,
        roleA,
      ]),
    );

    const [afterRoleRevoke] = await db.asUser(U_MULTI_USER, unexpiredStaleJwtClaims, (q) =>
      q<{ ok: boolean }>(
        `SELECT public.authorize_14_links('church_admin', $1::uuid, NULL, NULL, 'prayer_requests', 'read_prayers', 'read', 'authorized_team', 'church', 'church') AS ok`,
        [churchA],
      ),
    );
    expect(afterRoleRevoke.ok).toBe(false);

    // 2. Re-grant new assignment, then revoke permission -> immediate block
    await db.asUser(U_FOUNDER_A, {}, async (q) => {
      await q(
        `INSERT INTO public.membership_role_assignments (church_id, membership_id, role_id, scope_type, context_type)
         VALUES ($1, $2, $3, 'church', 'church')`,
        [churchA, memA, roleA],
      );
      await q(
        `UPDATE public.church_role_permissions SET revoked_at = now() WHERE church_id = $1 AND role_id = $2`,
        [churchA, roleA],
      );
    });

    const [afterPermRevoke] = await db.asUser(U_MULTI_USER, unexpiredStaleJwtClaims, (q) =>
      q<{ ok: boolean }>(
        `SELECT public.authorize_14_links('church_admin', $1::uuid, NULL, NULL, 'prayer_requests', 'read_prayers', 'read', 'authorized_team', 'church', 'church') AS ok`,
        [churchA],
      ),
    );
    expect(afterPermRevoke.ok).toBe(false);

    // 3. Revoke entire membership -> blocks even basic prayer_request insertion on next request with same JWT claims
    await db.asUser(U_FOUNDER_A, {}, (q) =>
      q(`SELECT public.revoke_membership_or_role($1::uuid, $2::uuid, NULL, 'membership_revoked_test')`, [
        churchA,
        memA,
      ]),
    );

    await expect(
      db.asUser(U_MULTI_USER, unexpiredStaleJwtClaims, (q) =>
        q(
          `INSERT INTO public.prayer_requests (church_id, membership_id, requester_account_id, visibility_level, title, body)
           VALUES ($1, $2, $3, 'authorized_team', 'Tentativa pós-revogação', 'Deve falhar imediatamente')`,
          [churchA, memA, U_MULTI_USER],
        ),
      ),
    ).rejects.toThrow();
  });
});
