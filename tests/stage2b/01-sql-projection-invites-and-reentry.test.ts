import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStage1TestDb, LocalSupabaseDb } from '../helpers/supabase_local_harness.ts';

function generateCsrngInvite(): {
  rawCode: string;
  hash: string;
  prefix: string;
} {
  const rawCode = crypto.randomBytes(24).toString('base64url');
  const hash = crypto.createHash('sha256').update(rawCode, 'utf8').digest('hex');
  const prefix = `${rawCode.slice(0, 4)}****`;
  return { rawCode, hash, prefix };
}

describe('Etapa 2B — Bloco B1: Projeção Pública, Slugs, Convites Hash-Only, D2B-07/08/09 e ADR-002', () => {
  let db: LocalSupabaseDb;

  const sovereignId = 'b1000000-0000-4000-8000-000000000001';
  const founderAId = 'b1000000-0000-4000-8000-000000000002';
  const founderBId = 'b1000000-0000-4000-8000-000000000003';
  const founderPendingId = 'b1000000-0000-4000-8000-000000000004';
  const founderRejectedId = 'b1000000-0000-4000-8000-000000000005';

  const userFreshId = 'b1000000-0000-4000-8000-000000000010';
  const userBlockedId = 'b1000000-0000-4000-8000-000000000011';
  const userRemovedId = 'b1000000-0000-4000-8000-000000000012';
  const userRejectedId = 'b1000000-0000-4000-8000-000000000013';
  const userPendingId = 'b1000000-0000-4000-8000-000000000014';
  const userEndedId = 'b1000000-0000-4000-8000-000000000015';
  const userRoleHolderId = 'b1000000-0000-4000-8000-000000000016';
  const unverifiedUserId = 'b1000000-0000-4000-8000-000000000017';

  let churchVerifiedAId: string;
  let churchVerifiedBId: string;
  let churchPendingId: string;
  let churchRejectedId: string;
  let churchDeletedId: string;

  beforeAll(async () => {
    db = await createStage1TestDb();

    await db.createAuthUser({
      id: sovereignId,
      email: 'sovereign-b1@example.org',
      isSovereignAdmin: true,
    });
    await db.createAuthUser({ id: founderAId, email: 'founder-a@example.org' });
    await db.createAuthUser({ id: founderBId, email: 'founder-b@example.org' });
    await db.createAuthUser({ id: founderPendingId, email: 'founder-pending@example.org' });
    await db.createAuthUser({ id: founderRejectedId, email: 'founder-rejected@example.org' });
    await db.createAuthUser({ id: userFreshId, email: 'fresh@example.org' });
    await db.createAuthUser({ id: userBlockedId, email: 'blocked@example.org' });
    await db.createAuthUser({ id: userRemovedId, email: 'removed@example.org' });
    await db.createAuthUser({ id: userRejectedId, email: 'rejected@example.org' });
    await db.createAuthUser({ id: userPendingId, email: 'pending@example.org' });
    await db.createAuthUser({ id: userEndedId, email: 'ended@example.org' });
    await db.createAuthUser({ id: userRoleHolderId, email: 'roleholder@example.org' });
    await db.createAuthUser({
      id: unverifiedUserId,
      email: 'unverified@example.org',
      emailVerified: false,
    });

    const createChurch = async (founderId: string, slug: string, name: string): Promise<string> => {
      const rows = await db.asUser(founderId, { capability: 'web_consumer', aal: 'aal1' }, (q) =>
        q<{ id: string }>(
          `INSERT INTO public.churches (founder_account_id, slug, name, city, state_uf)
           VALUES ($1, $2, $3, 'São Paulo', 'SP')
           RETURNING id`,
          [founderId, slug, name],
        ),
      );
      return rows[0].id;
    };

    churchVerifiedAId = await createChurch(founderAId, 'igreja-verificada-a', 'Igreja Verificada A');
    churchVerifiedBId = await createChurch(founderBId, 'igreja-verificada-b', 'Igreja Verificada B');
    churchPendingId = await createChurch(founderPendingId, 'igreja-pendente-b1', 'Igreja Pendente B1');
    churchRejectedId = await createChurch(founderRejectedId, 'igreja-rejeitada-b1', 'Igreja Rejeitada B1');
    churchDeletedId = await createChurch(founderAId, 'igreja-deletada-b1', 'Igreja Deletada B1');

    // Verify A and B, reject Rejected, soft-delete Deleted via sovereign RPC / service
    await db.asUser(sovereignId, { capability: 'web_admin', aal: 'aal2' }, async (q) => {
      await q(`SELECT public.verify_church_institution($1, 'verified', 'ok A')`, [churchVerifiedAId]);
      await q(`SELECT public.verify_church_institution($1, 'verified', 'ok B')`, [churchVerifiedBId]);
      await q(`SELECT public.verify_church_institution($1, 'rejected', 'rejected test')`, [churchRejectedId]);
      await q(`SELECT public.verify_church_institution($1, 'verified', 'ok before delete')`, [churchDeletedId]);
    });

    await db.asService(async (q) => {
      await q(`UPDATE public.churches SET deleted_at = now() WHERE id = $1`, [churchDeletedId]);

      // Published contents for each church to test parent church state enforcement
      for (const [cId, title] of [
        [churchVerifiedAId, 'Aviso Público A'],
        [churchPendingId, 'Aviso Pendente B1'],
        [churchRejectedId, 'Aviso Rejeitado Proibido'],
        [churchDeletedId, 'Aviso Deletado Proibido'],
      ] as const) {
        await q(
          `INSERT INTO public.church_contents (church_id, author_account_id, content_type, title, body, is_published, published_at)
           VALUES ($1, $2, 'notice', $3, 'Conteúdo de teste', true, now())`,
          [cId, sovereignId, title],
        );
      }
      await q(
        `INSERT INTO public.church_contents (church_id, author_account_id, content_type, title, body, is_published)
         VALUES ($1, $2, 'notice', 'Rascunho Interno A', 'Conteúdo não publicado', false)`,
        [churchVerifiedAId, founderAId],
      );
    });
  });

  afterAll(async () => {
    await db.close();
  });

  it('1 & 11. Preserves strict Stage 2B table set (20 Stage 1 tables + church_invites) and zero forbidden columns', async () => {
    const tables = await db.asService((q) =>
      q<{ tablename: string }>(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`),
    );
    expect(tables.map((t) => t.tablename)).toHaveLength(21);
    expect(tables.map((t) => t.tablename)).toContain('church_invites');

    const columns = await db.asService((q) =>
      q<{ table_name: string; column_name: string }>(
        `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'`,
      ),
    );
    const colList = columns.map((c) => `${c.table_name}.${c.column_name}`);
    expect(colList.filter((c) => /qr_code/i.test(c))).toEqual([]);
  });

  it('1. Blocks anon from seeing rejected/deleted churches or private columns, and limits sitemap_view strictly to verified', async () => {
    // public_churches_directory_view allows verified + pending, excludes rejected and deleted
    const dirRows = await db.asAnon((q) =>
      q<{ id: string; slug: string; verification_status: string }>(
        `SELECT id, slug, verification_status FROM public.public_churches_directory_view`,
      ),
    );
    const dirIds = dirRows.map((r) => r.id);
    expect(dirIds).toContain(churchVerifiedAId);
    expect(dirIds).toContain(churchVerifiedBId);
    expect(dirIds).toContain(churchPendingId);
    expect(dirIds).not.toContain(churchRejectedId);
    expect(dirIds).not.toContain(churchDeletedId);

    // public_churches_sitemap_view strictly verified and non-deleted
    const sitemapRows = await db.asAnon((q) =>
      q<{ id: string; slug: string }>(`SELECT id, slug FROM public.public_churches_sitemap_view`),
    );
    const sitemapIds = sitemapRows.map((r) => r.id);
    expect(sitemapIds).toContain(churchVerifiedAId);
    expect(sitemapIds).toContain(churchVerifiedBId);
    expect(sitemapIds).not.toContain(churchPendingId);
    expect(sitemapIds).not.toContain(churchRejectedId);
    expect(sitemapIds).not.toContain(churchDeletedId);

    // anon direct SELECT on safe columns excludes rejected and deleted
    const directPublicRows = await db.asAnon((q) =>
      q<{ id: string }>(`SELECT id, slug, name FROM public.churches`),
    );
    expect(directPublicRows.map((r) => r.id)).not.toContain(churchRejectedId);
    expect(directPublicRows.map((r) => r.id)).not.toContain(churchDeletedId);

    // anon cannot select private columns on public.churches
    await expect(
      db.asAnon((q) => q(`SELECT founder_account_id FROM public.churches LIMIT 1`)),
    ).rejects.toThrow(/permission denied/i);

    await expect(
      db.asAnon((q) => q(`SELECT verified_by_account_id FROM public.churches LIMIT 1`)),
    ).rejects.toThrow(/permission denied/i);

    await expect(
      db.asAnon((q) => q(`SELECT verified_at FROM public.churches LIMIT 1`)),
    ).rejects.toThrow(/permission denied/i);

    // Unrelated authenticated user also does not see rejected church
    const authPublicRows = await db.asUser(userFreshId, { capability: 'web_consumer' }, (q) =>
      q<{ id: string }>(`SELECT id FROM public.churches`),
    );
    expect(authPublicRows.map((r) => r.id)).not.toContain(churchRejectedId);
    expect(authPublicRows.map((r) => r.id)).not.toContain(churchDeletedId);

    // Founder of rejected church can still inspect their own rejected church
    const founderRejectedRows = await db.asUser(founderRejectedId, { capability: 'web_consumer' }, (q) =>
      q<{ id: string }>(`SELECT id FROM public.churches WHERE id = $1`, [churchRejectedId]),
    );
    expect(founderRejectedRows.map((r) => r.id)).toEqual([churchRejectedId]);
  });

  it('2. Blocks public exposure of church_contents from rejected or deleted churches', async () => {
    const anonContents = await db.asAnon((q) =>
      q<{ church_id: string; title: string }>(`SELECT church_id, title FROM public.church_contents`),
    );
    const exposedChurchIds = anonContents.map((r) => r.church_id);
    const exposedTitles = anonContents.map((r) => r.title);
    expect(exposedChurchIds).toContain(churchVerifiedAId);
    expect(exposedChurchIds).toContain(churchPendingId);
    expect(exposedChurchIds).not.toContain(churchRejectedId);
    expect(exposedChurchIds).not.toContain(churchDeletedId);
    expect(exposedTitles).not.toContain('Rascunho Interno A');
  });

  it('Enforces reserved slugs and canonical format validation on public.churches', async () => {
    for (const reservedSlug of ['admin', 'soberano', 'api', 'entrar', 'cadastro', 'qr', 'convite', 'minha-conta']) {
      await expect(
        db.asUser(founderAId, { capability: 'web_consumer' }, (q) =>
          q(
            `INSERT INTO public.churches (founder_account_id, slug, name) VALUES ($1, $2, 'Igreja Reservada')`,
            [founderAId, reservedSlug],
          ),
        ),
      ).rejects.toThrow(/RESERVED_CHURCH_SLUG_FORBIDDEN|INVALID_CHURCH_SLUG_FORMAT/);
    }

    for (const badSlug of ['IgrejaMaiuscula', 'ab', 'igreja--dupla', 'sitemap.xml']) {
      await expect(
        db.asUser(founderAId, { capability: 'web_consumer' }, (q) =>
          q(
            `INSERT INTO public.churches (founder_account_id, slug, name) VALUES ($1, $2, 'Igreja Invalida')`,
            [founderAId, badSlug],
          ),
        ),
      ).rejects.toThrow(/INVALID_CHURCH_SLUG_FORMAT/);
    }
  });

  it('3 & 4. D2B-07: Pending church cannot create or activate invite; losing verification immediately blocks resolve & accept', async () => {
    const pendingInvite = generateCsrngInvite();

    // Pending church manager cannot activate invite via RPC
    await expect(
      db.asUser(founderPendingId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.manage_church_invite($1, 'activate_initial', true, $2, $3)`, [
          churchPendingId,
          pendingInvite.hash,
          pendingInvite.prefix,
        ]),
      ),
    ).rejects.toThrow(/CHURCH_NOT_VERIFIED_FOR_QR/);

    // Even direct trigger rejects active/paused invite for pending church
    await expect(
      db.asService((q) =>
        q(
          `INSERT INTO public.church_invites (church_id, invite_code_hash, token_prefix, status, confirmed_by_manager_at, confirmed_by_account_id)
           VALUES ($1, $2, $3, 'active', now(), $4)`,
          [churchPendingId, pendingInvite.hash, pendingInvite.prefix, founderPendingId],
        ),
      ),
    ).rejects.toThrow(/CHURCH_NOT_VERIFIED_FOR_QR/);

    // Verified church A activates QR invite only with manager confirmation + 14-link permission
    const inviteA = generateCsrngInvite();
    await expect(
      db.asUser(founderAId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.manage_church_invite($1, 'activate_initial', false, $2, $3)`, [
          churchVerifiedAId,
          inviteA.hash,
          inviteA.prefix,
        ]),
      ),
    ).rejects.toThrow(/MANAGER_CONFIRMATION_REQUIRED/);

    // Unauthorized user (even from another church) cannot manage church A invite
    await expect(
      db.asUser(founderBId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.manage_church_invite($1, 'activate_initial', true, $2, $3)`, [
          churchVerifiedAId,
          inviteA.hash,
          inviteA.prefix,
        ]),
      ),
    ).rejects.toThrow(/FORBIDDEN_14_LINKS_MANAGE_INVITE/);

    // Authorized founder activates invite on verified church A
    const activated = await db.asUser(founderAId, { capability: 'web_consumer' }, (q) =>
      q<{ res: { status: string; tokenPrefix: string } }>(
        `SELECT public.manage_church_invite($1, 'activate_initial', true, $2, $3) AS res`,
        [churchVerifiedAId, inviteA.hash, inviteA.prefix],
      ),
    );
    expect(activated[0].res.status).toBe('active');
    expect(activated[0].res.tokenPrefix).toBe(inviteA.prefix);

    // Public anon resolution succeeds
    const resolvedBefore = await db.asAnon((q) =>
      q<{ res: { state: string } }>(
        `SELECT public.resolve_public_church_invite($1, $2) AS res`,
        [churchVerifiedAId, inviteA.hash],
      ),
    );
    expect(resolvedBefore[0].res.state).toBe('ok_valid');

    // Sovereign Admin revokes verification back to 'pending' -> immediate block!
    await db.asUser(sovereignId, { capability: 'web_admin', aal: 'aal2' }, (q) =>
      q(`SELECT public.verify_church_institution($1, 'pending', 'reverificação')`, [churchVerifiedAId]),
    );

    const resolvedDemoted = await db.asAnon((q) =>
      q<{ res: { state: string } }>(
        `SELECT public.resolve_public_church_invite($1, $2) AS res`,
        [churchVerifiedAId, inviteA.hash],
      ),
    );
    expect(resolvedDemoted[0].res.state).toBe('church_not_verified');

    await expect(
      db.asUser(userFreshId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.accept_church_invite($1, $2, true)`, [churchVerifiedAId, inviteA.hash]),
      ),
    ).rejects.toThrow(/CHURCH_NOT_VERIFIED_FOR_QR/);

    // Restore verified status for remaining tests
    await db.asUser(sovereignId, { capability: 'web_admin', aal: 'aal2' }, (q) =>
      q(`SELECT public.verify_church_institution($1, 'verified', 'reverified')`, [churchVerifiedAId]),
    );

    // Confirm raw invite secret NEVER appeared anywhere in DB tables
    const allTablesDump = await db.asService(async (q) => {
      const ci = await q(`SELECT * FROM public.church_invites`);
      const cm = await q(`SELECT * FROM public.church_memberships`);
      const sal = await q(`SELECT * FROM public.security_audit_logs`);
      return JSON.stringify({ ci, cm, sal });
    });
    expect(allTablesDump).not.toContain(inviteA.rawCode);
  });

  it('5. Never stores plaintext invite secrets; blocks secret keys in audit logs and client spoofing of provenance', async () => {
    // 1. Authorized church manager cannot directly SELECT invite_code_hash column
    await expect(
      db.asUser(founderAId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT invite_code_hash FROM public.church_invites WHERE church_id = $1`, [churchVerifiedAId]),
      ),
    ).rejects.toThrow(/permission denied/i);

    // Direct SELECT on non-secret metadata IS allowed for authorized manager
    const mgrRows = await db.asUser(founderAId, { capability: 'web_consumer' }, (q) =>
      q<{ token_prefix: string; status: string }>(
        `SELECT token_prefix, status FROM public.church_invites WHERE church_id = $1`,
        [churchVerifiedAId],
      ),
    );
    expect(mgrRows.length).toBeGreaterThanOrEqual(1);

    // 2. Direct anon SELECT on church_invites is completely blocked
    await expect(
      db.asAnon((q) => q(`SELECT id, token_prefix FROM public.church_invites`)),
    ).rejects.toThrow(/permission denied/i);

    // 3. guard_security_audit_no_secrets blocks invite_code / invite_secret / invite_token / invite_code_hash
    await expect(
      db.asService((q) =>
        q(
          `SELECT public.log_security_event($1, 'test_leak', 'church_invites', NULL, $2, 'denied', $3::jsonb)`,
          [founderAId, churchVerifiedAId, JSON.stringify({ invite_code: 'plaintext-should-fail' })],
        ),
      ),
    ).rejects.toThrow(/SECURITY_AUDIT_SECRET_LEAK_BLOCKED/);

    await expect(
      db.asService((q) =>
        q(
          `SELECT public.log_security_event($1, 'test_leak_hash', 'church_invites', NULL, $2, 'denied', $3::jsonb)`,
          [founderAId, churchVerifiedAId, JSON.stringify({ invite_code_hash: 'a'.repeat(64) })],
        ),
      ),
    ).rejects.toThrow(/SECURITY_AUDIT_SECRET_LEAK_BLOCKED/);

    // 4. Client direct INSERT into church_memberships cannot spoof status='active', provenance, or pending on rejected church
    await expect(
      db.asUser(userFreshId, { capability: 'web_consumer' }, (q) =>
        q(
          `INSERT INTO public.church_memberships (account_id, church_id, status) VALUES ($1, $2, 'active')`,
          [userFreshId, churchVerifiedAId],
        ),
      ),
    ).rejects.toThrow(/new row violates row-level security|MANUAL_APPROVAL_REQUIRED/i);

    await expect(
      db.asUser(userFreshId, { capability: 'web_consumer' }, (q) =>
        q(
          `INSERT INTO public.church_memberships (account_id, church_id, status) VALUES ($1, $2, 'pending')`,
          [userFreshId, churchRejectedId],
        ),
      ),
    ).rejects.toThrow(/CHURCH_UNAVAILABLE_FOR_MEMBERSHIP/);

    // Even if client inserts pending with membership_source='institutional_invite_qr', trigger resets to manual_request
    const spoofAttempt = await db.asUser(userFreshId, { capability: 'web_consumer' }, (q) =>
      q<{ membership_source: string; invite_id: string | null }>(
        `INSERT INTO public.church_memberships (account_id, church_id, status, membership_source)
         VALUES ($1, $2, 'pending', 'institutional_invite_qr')
         RETURNING membership_source, invite_id`,
        [userFreshId, churchPendingId],
      ),
    );
    expect(spoofAttempt[0].membership_source).toBe('manual_request');
    expect(spoofAttempt[0].invite_id).toBeNull();
  });

  it('6, 9 & 10. Enforces full D2B-08 (8A) matrix, requires express confirmation, creates zero roles, and preserves other churches (ADR-002)', async () => {
    const inviteB = generateCsrngInvite();
    await db.asUser(founderBId, { capability: 'web_consumer' }, (q) =>
      q(`SELECT public.manage_church_invite($1, 'activate_initial', true, $2, $3)`, [
        churchVerifiedBId,
        inviteB.hash,
        inviteB.prefix,
      ]),
    );

    // Unverified account cannot accept invite
    await expect(
      db.asUser(unverifiedUserId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.accept_church_invite($1, $2, true)`, [churchVerifiedBId, inviteB.hash]),
      ),
    ).rejects.toThrow(/ACCOUNT_NOT_ACTIVE_OR_UNVERIFIED/);

    // Missing express confirmation throws & creates zero rows
    await expect(
      db.asUser(userFreshId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.accept_church_invite($1, $2, false)`, [churchVerifiedBId, inviteB.hash]),
      ),
    ).rejects.toThrow(/EXPRESS_CONFIRMATION_REQUIRED/);

    // Fresh user ('none') accepts with express confirmation -> active basic membership, zero roles
    const freshAccept = await db.asUser(userFreshId, { capability: 'web_consumer' }, (q) =>
      q<{
        res: {
          outcome: string;
          membershipId: string;
          rolesCreated: number;
          churchId: string;
        };
      }>(`SELECT public.accept_church_invite($1, $2, true) AS res`, [churchVerifiedBId, inviteB.hash]),
    );
    expect(freshAccept[0].res.outcome).toBe('created_active');
    expect(freshAccept[0].res.rolesCreated).toBe(0);

    // Verify membership provenance & ZERO role assignments in Church B
    const freshCheck = await db.asService(async (q) => {
      const m = await q<{
        status: string;
        membership_source: string;
        invite_id: string;
        invite_token_fingerprint: string;
        express_confirmed_at: string;
      }>(
        `SELECT status, membership_source, invite_id, invite_token_fingerprint, express_confirmed_at
         FROM public.church_memberships WHERE id = $1`,
        [freshAccept[0].res.membershipId],
      );
      const roles = await q<{ cnt: string }>(
        `SELECT count(*)::text AS cnt FROM public.membership_role_assignments WHERE membership_id = $1`,
        [freshAccept[0].res.membershipId],
      );
      const sal = await q<{ safe_metadata: Record<string, unknown> }>(
        `SELECT safe_metadata FROM public.security_audit_logs WHERE resource_id = $1`,
        [freshAccept[0].res.membershipId],
      );
      return { m: m[0], rolesCount: Number(roles[0].cnt), sal };
    });
    expect(freshCheck.m.status).toBe('active');
    expect(freshCheck.m.membership_source).toBe('institutional_invite_qr');
    expect(freshCheck.m.invite_id).toBeTruthy();
    expect(freshCheck.m.express_confirmed_at).toBeTruthy();
    expect(freshCheck.m.invite_token_fingerprint).not.toContain(inviteB.rawCode);
    expect(freshCheck.rolesCount).toBe(0);
    expect(JSON.stringify(freshCheck.sal)).not.toContain(inviteB.rawCode);

    // Prepare D2B-08 states on Church B:
    // - userRoleHolderId: already active in Church A WITH admin role AND already active in Church B with a custom role
    // - userBlockedId: blocked in Church B
    // - userRemovedId: removed_by_church in Church B
    // - userRejectedId: rejected in Church B
    // - userPendingId: pending in Church B (via request_church_membership)
    // - userEndedId: ended_by_user in Church B
    let roleHolderMembershipAId!: string;
    let roleHolderMembershipBId!: string;
    await db.asService(async (q) => {
      // Role holder active + role in Church A (ADR-002 preservation test)
      const [mA] = await q<{ id: string }>(
        `INSERT INTO public.church_memberships (account_id, church_id, status, decided_at, decided_by_account_id)
         VALUES ($1, $2, 'active', now(), $3) RETURNING id`,
        [userRoleHolderId, churchVerifiedAId, founderAId],
      );
      roleHolderMembershipAId = mA.id;
      const [roleA] = await q<{ id: string }>(
        `INSERT INTO public.church_roles (church_id, code, name) VALUES ($1, 'pastor_a', 'Pastor A') RETURNING id`,
        [churchVerifiedAId],
      );
      await q(
        `INSERT INTO public.church_role_permissions (church_id, role_id, resource_code, permission_code, action_code, allowed_data_tier)
         VALUES ($1, $2, 'churches', 'manage_church', 'edit', 'institutional_admin')`,
        [churchVerifiedAId, roleA.id],
      );
      await q(
        `INSERT INTO public.membership_role_assignments (church_id, membership_id, role_id, scope_type, context_type, assigned_by_account_id)
         VALUES ($1, $2, $3, 'church', 'church', $4)`,
        [churchVerifiedAId, roleHolderMembershipAId, roleA.id, founderAId],
      );

      // Role holder also active with role in Church B (idempotent preservation test)
      const [mB] = await q<{ id: string }>(
        `INSERT INTO public.church_memberships (account_id, church_id, status, decided_at, decided_by_account_id)
         VALUES ($1, $2, 'active', now(), $3) RETURNING id`,
        [userRoleHolderId, churchVerifiedBId, founderBId],
      );
      roleHolderMembershipBId = mB.id;
      const [roleB] = await q<{ id: string }>(
        `INSERT INTO public.church_roles (church_id, code, name) VALUES ($1, 'lider_b', 'Líder B') RETURNING id`,
        [churchVerifiedBId],
      );
      await q(
        `INSERT INTO public.membership_role_assignments (church_id, membership_id, role_id, scope_type, context_type, assigned_by_account_id)
         VALUES ($1, $2, $3, 'church', 'church', $4)`,
        [churchVerifiedBId, roleHolderMembershipBId, roleB.id, founderBId],
      );

      // userBlockedId -> blocked in Church B
      await q(
        `INSERT INTO public.church_memberships (account_id, church_id, status, decided_at, decided_by_account_id, ended_at)
         VALUES ($1, $2, 'blocked', now(), $3, now())`,
        [userBlockedId, churchVerifiedBId, founderBId],
      );

      // userRemovedId -> removed_by_church in Church B
      await q(
        `INSERT INTO public.church_memberships (account_id, church_id, status, decided_at, decided_by_account_id, ended_at)
         VALUES ($1, $2, 'removed_by_church', now(), $3, now())`,
        [userRemovedId, churchVerifiedBId, founderBId],
      );

      // userRejectedId -> rejected in Church B
      await q(
        `INSERT INTO public.church_memberships (account_id, church_id, status, decided_at, decided_by_account_id)
         VALUES ($1, $2, 'rejected', now(), $3)`,
        [userRejectedId, churchVerifiedBId, founderBId],
      );

      // userEndedId -> ended_by_user in Church B
      await q(
        `INSERT INTO public.church_memberships (account_id, church_id, status, decided_at, decided_by_account_id, ended_at)
         VALUES ($1, $2, 'ended_by_user', now(), $1, now())`,
        [userEndedId, churchVerifiedBId],
      );
    });

    // userPendingId submits manual request via request_church_membership
    await db.asUser(userPendingId, { capability: 'web_consumer' }, (q) =>
      q(`SELECT public.request_church_membership($1)`, [churchVerifiedBId]),
    );

    // Also make userFreshId (now active basic in Church B) STILL hold an admin role in Church A to test cross-church ADR-002
    const inviteA = (
      await db.asUser(founderAId, { capability: 'web_consumer' }, (q) =>
        q<{ res: { status: string } }>(
          `SELECT public.manage_church_invite($1, 'rotate', true, $2, $3) AS res`,
          [churchVerifiedAId, ...(() => {
            const x = generateCsrngInvite();
            return [x.hash, x.prefix] as const;
          })()],
        ),
      )
    )[0].res;
    expect(inviteA.status).toBe('active');

    // D2B-08 Case 1: 'active' -> idempotent, preserves roles in Church B AND Church A!
    const idempotentRes = await db.asUser(userRoleHolderId, { capability: 'web_consumer' }, (q) =>
      q<{ res: { outcome: string; rolesPreserved: boolean; rolesCreated: number } }>(
        `SELECT public.accept_church_invite($1, $2, true) AS res`,
        [churchVerifiedBId, inviteB.hash],
      ),
    );
    expect(idempotentRes[0].res.outcome).toBe('already_active');
    expect(idempotentRes[0].res.rolesPreserved).toBe(true);
    expect(idempotentRes[0].res.rolesCreated).toBe(0);

    // Check Church A role & Church B role both preserved intact
    const canManageA = await db.asUser(userRoleHolderId, { capability: 'web_consumer' }, (q) =>
      q<{ ok: boolean }>(
        `SELECT public.authorize_14_links('church_admin', $1, NULL, NULL, 'churches', 'manage_church', 'edit', 'institutional_admin', 'church', 'church') AS ok`,
        [churchVerifiedAId],
      ),
    );
    expect(canManageA[0].ok).toBe(true);
    const rolesCountB = await db.asService((q) =>
      q<{ cnt: string }>(
        `SELECT count(*)::text AS cnt FROM public.membership_role_assignments WHERE membership_id = $1 AND revoked_at IS NULL`,
        [roleHolderMembershipBId],
      ),
    );
    expect(Number(rolesCountB[0].cnt)).toBe(1);

    // Also verify userFreshId (joined via QR into Church B) has ZERO admin permission in Church B
    const freshCanManageB = await db.asUser(userFreshId, { capability: 'web_consumer' }, (q) =>
      q<{ ok: boolean }>(
        `SELECT public.authorize_14_links('church_admin', $1, NULL, NULL, 'churches', 'manage_church', 'edit', 'institutional_admin', 'church', 'church') AS ok`,
        [churchVerifiedBId],
      ),
    );
    expect(freshCanManageB[0].ok).toBe(false);

    // D2B-08 Case 2: 'blocked' -> denied
    await expect(
      db.asUser(userBlockedId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.accept_church_invite($1, $2, true)`, [churchVerifiedBId, inviteB.hash]),
      ),
    ).rejects.toThrow(/MEMBERSHIP_BLOCKED/);

    // D2B-08 Case 3: 'removed_by_church' -> denied (requires manual rehab)
    await expect(
      db.asUser(userRemovedId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.accept_church_invite($1, $2, true)`, [churchVerifiedBId, inviteB.hash]),
      ),
    ).rejects.toThrow(/MEMBERSHIP_REMOVED_MANUAL_REHAB_REQUIRED/);

    // Even submitting manual request (pending) cannot bypass un-rehabilitated removal via QR
    const rehabReqId = (
      await db.asUser(userRemovedId, { capability: 'web_consumer' }, (q) =>
        q<{ id: string }>(`SELECT public.request_church_membership($1) AS id`, [churchVerifiedBId]),
      )
    )[0].id;
    await expect(
      db.asUser(userRemovedId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.accept_church_invite($1, $2, true)`, [churchVerifiedBId, inviteB.hash]),
      ),
    ).rejects.toThrow(/MEMBERSHIP_MANUAL_REVIEW_REQUIRED/);

    // Once founder B manually approves rehabilitation, membership becomes active
    await db.asUser(founderBId, { capability: 'web_consumer' }, (q) =>
      q(`SELECT public.decide_church_membership($1, $2, 'active')`, [churchVerifiedBId, rehabReqId]),
    );
    const afterRehabRes = await db.asUser(userRemovedId, { capability: 'web_consumer' }, (q) =>
      q<{ res: { outcome: string } }>(`SELECT public.accept_church_invite($1, $2, true) AS res`, [
        churchVerifiedBId,
        inviteB.hash,
      ]),
    );
    expect(afterRehabRes[0].res.outcome).toBe('already_active');

    // D2B-08 Case 4: 'rejected' -> denied (requires manual review)
    await expect(
      db.asUser(userRejectedId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.accept_church_invite($1, $2, true)`, [churchVerifiedBId, inviteB.hash]),
      ),
    ).rejects.toThrow(/MEMBERSHIP_REJECTED_MANUAL_REVIEW_REQUIRED/);

    // D2B-08 Case 5: 'pending' (clean manual request) -> promoted to active
    const pendingPromoted = await db.asUser(userPendingId, { capability: 'web_consumer' }, (q) =>
      q<{ res: { outcome: string; rolesCreated: number } }>(
        `SELECT public.accept_church_invite($1, $2, true) AS res`,
        [churchVerifiedBId, inviteB.hash],
      ),
    );
    expect(pendingPromoted[0].res.outcome).toBe('promoted_from_pending');
    expect(pendingPromoted[0].res.rolesCreated).toBe(0);

    // D2B-08 Case 6: 'ended_by_user' -> rejoined active
    const endedRejoined = await db.asUser(userEndedId, { capability: 'web_consumer' }, (q) =>
      q<{ res: { outcome: string; rolesCreated: number } }>(
        `SELECT public.accept_church_invite($1, $2, true) AS res`,
        [churchVerifiedBId, inviteB.hash],
      ),
    );
    expect(endedRejoined[0].res.outcome).toBe('rejoined_from_ended_by_user');
    expect(endedRejoined[0].res.rolesCreated).toBe(0);

    // ADR-002 multi-church check: userRoleHolderId joins ChurchVerifiedB cleanly WITHOUT disturbing ChurchVerifiedAId
    const freshInA = await db.asUser(userRoleHolderId, { capability: 'web_consumer' }, (q) =>
      q<{ ok: boolean }>(`SELECT public.has_active_church_membership($1) AS ok`, [churchVerifiedAId]),
    );
    expect(freshInA[0].ok).toBe(true);
  });

  it('7 & 8. Enforces accepting_memberships=false and immediate invalidation on pause/resume/rotate/revoke (D2B-09)', async () => {
    const invite1 = generateCsrngInvite();
    const userPausedTestId = 'b1000000-0000-4000-8000-000000000020';
    const userPausedTest2Id = 'b1000000-0000-4000-8000-000000000021';
    await db.createAuthUser({ id: userPausedTestId, email: 'paused1@example.org' });
    await db.createAuthUser({ id: userPausedTest2Id, email: 'paused2@example.org' });

    // Create fresh verified Church C for clean lifecycle test
    const founderCId = 'b1000000-0000-4000-8000-000000000022';
    await db.createAuthUser({ id: founderCId, email: 'founder-c@example.org' });
    const churchCId = (
      await db.asUser(founderCId, { capability: 'web_consumer' }, (q) =>
        q<{ id: string }>(
          `INSERT INTO public.churches (founder_account_id, slug, name) VALUES ($1, 'igreja-ciclo-c', 'Igreja Ciclo C') RETURNING id`,
          [founderCId],
        ),
      )
    )[0].id;
    await db.asUser(sovereignId, { capability: 'web_admin', aal: 'aal2' }, (q) =>
      q(`SELECT public.verify_church_institution($1, 'verified', 'ok C')`, [churchCId]),
    );

    await db.asUser(founderCId, { capability: 'web_consumer' }, (q) =>
      q(`SELECT public.manage_church_invite($1, 'activate_initial', true, $2, $3)`, [
        churchCId,
        invite1.hash,
        invite1.prefix,
      ]),
    );

    // Pre-existing active member (founderCId) & userPausedTestId accepts before closing
    await db.asUser(userPausedTestId, { capability: 'web_consumer' }, (q) =>
      q(`SELECT public.accept_church_invite($1, $2, true)`, [churchCId, invite1.hash]),
    );

    // Set accepting_memberships = false -> blocks QR & manual requests, keeps active member active!
    await db.asUser(founderCId, { capability: 'web_consumer' }, (q) =>
      q(`UPDATE public.churches SET accepting_memberships = false WHERE id = $1`, [churchCId]),
    );

    const resolveClosed = await db.asAnon((q) =>
      q<{ res: { state: string } }>(
        `SELECT public.resolve_public_church_invite($1, $2) AS res`,
        [churchCId, invite1.hash],
      ),
    );
    expect(resolveClosed[0].res.state).toBe('not_accepting_memberships');

    await expect(
      db.asUser(userPausedTest2Id, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.accept_church_invite($1, $2, true)`, [churchCId, invite1.hash]),
      ),
    ).rejects.toThrow(/CHURCH_NOT_ACCEPTING_MEMBERSHIPS/);

    await expect(
      db.asUser(userPausedTest2Id, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.request_church_membership($1)`, [churchCId]),
      ),
    ).rejects.toThrow(/CHURCH_NOT_ACCEPTING_MEMBERSHIPS/);

    // Existing active membership remains active!
    const stillActive = await db.asUser(userPausedTestId, { capability: 'web_consumer' }, (q) =>
      q<{ ok: boolean }>(`SELECT public.has_active_church_membership($1) AS ok`, [churchCId]),
    );
    expect(stillActive[0].ok).toBe(true);

    // Re-open accepting_memberships
    await db.asUser(founderCId, { capability: 'web_consumer' }, (q) =>
      q(`UPDATE public.churches SET accepting_memberships = true WHERE id = $1`, [churchCId]),
    );

    // PAUSE invite -> immediately blocks QR, while manual request STILL works
    await db.asUser(founderCId, { capability: 'web_consumer' }, (q) =>
      q(`SELECT public.manage_church_invite($1, 'pause')`, [churchCId]),
    );
    const resolvePaused = await db.asAnon((q) =>
      q<{ res: { state: string } }>(
        `SELECT public.resolve_public_church_invite($1, $2) AS res`,
        [churchCId, invite1.hash],
      ),
    );
    expect(resolvePaused[0].res.state).toBe('invite_inactive_or_rotated');

    await expect(
      db.asUser(userPausedTest2Id, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.accept_church_invite($1, $2, true)`, [churchCId, invite1.hash]),
      ),
    ).rejects.toThrow(/INVITE_INACTIVE_OR_ROTATED/);

    // RESUME invite -> same code works again
    await db.asUser(founderCId, { capability: 'web_consumer' }, (q) =>
      q(`SELECT public.manage_church_invite($1, 'resume')`, [churchCId]),
    );
    const resolveResumed = await db.asAnon((q) =>
      q<{ res: { state: string } }>(
        `SELECT public.resolve_public_church_invite($1, $2) AS res`,
        [churchCId, invite1.hash],
      ),
    );
    expect(resolveResumed[0].res.state).toBe('ok_valid');

    // ROTATE invite -> invite1 immediately invalid, invite2 works
    const invite2 = generateCsrngInvite();
    const rotRes = await db.asUser(founderCId, { capability: 'web_consumer' }, (q) =>
      q<{ res: { status: string; tokenPrefix: string } }>(
        `SELECT public.manage_church_invite($1, 'rotate', true, $2, $3) AS res`,
        [churchCId, invite2.hash, invite2.prefix],
      ),
    );
    expect(rotRes[0].res.status).toBe('active');
    expect(rotRes[0].res.tokenPrefix).toBe(invite2.prefix);

    await expect(
      db.asUser(userPausedTest2Id, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.accept_church_invite($1, $2, true)`, [churchCId, invite1.hash]),
      ),
    ).rejects.toThrow(/INVITE_INACTIVE_OR_ROTATED/);

    // Partial unique index idx_church_invites_one_active allows at most 1 active invite per church
    const inviteExtra = generateCsrngInvite();
    await expect(
      db.asService((q) =>
        q(
          `INSERT INTO public.church_invites (church_id, invite_code_hash, token_prefix, status, confirmed_by_manager_at, confirmed_by_account_id)
           VALUES ($1, $2, $3, 'active', now(), $4)`,
          [churchCId, inviteExtra.hash, inviteExtra.prefix, founderCId],
        ),
      ),
    ).rejects.toThrow(/duplicate key|idx_church_invites_one_active/i);

    // New invite2 succeeds
    const accept2 = await db.asUser(userPausedTest2Id, { capability: 'web_consumer' }, (q) =>
      q<{ res: { outcome: string } }>(`SELECT public.accept_church_invite($1, $2, true) AS res`, [
        churchCId,
        invite2.hash,
      ]),
    );
    expect(accept2[0].res.outcome).toBe('created_active');

    // REVOKE invite2 -> immediately blocks QR, while manual request for another user STILL works
    await db.asUser(founderCId, { capability: 'web_consumer' }, (q) =>
      q(`SELECT public.manage_church_invite($1, 'revoke')`, [churchCId]),
    );
    const resolveRevoked = await db.asAnon((q) =>
      q<{ res: { state: string } }>(
        `SELECT public.resolve_public_church_invite($1, $2) AS res`,
        [churchCId, invite2.hash],
      ),
    );
    expect(resolveRevoked[0].res.state).toBe('invite_inactive_or_rotated');

    const userManualAfterRevokeId = 'b1000000-0000-4000-8000-000000000023';
    await db.createAuthUser({ id: userManualAfterRevokeId, email: 'manual-after-revoke@example.org' });
    const manualId = await db.asUser(userManualAfterRevokeId, { capability: 'web_consumer' }, (q) =>
      q<{ id: string }>(`SELECT public.request_church_membership($1) AS id`, [churchCId]),
    );
    expect(manualId[0].id).toBeTruthy();

    // Final sweep: neither raw invite1 nor invite2 exists anywhere in DB
    const dump = await db.asService(async (q) => {
      const ci = await q(`SELECT * FROM public.church_invites`);
      const cm = await q(`SELECT * FROM public.church_memberships`);
      const sal = await q(`SELECT * FROM public.security_audit_logs`);
      return JSON.stringify({ ci, cm, sal });
    });
    expect(dump).not.toContain(invite1.rawCode);
    expect(dump).not.toContain(invite2.rawCode);
  });
});
