import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStage1TestDb, LocalSupabaseDb } from '../helpers/supabase_local_harness.ts';

// Simulated server-only pepper (ARKA_INVITE_HMAC_PEPPER; never stored in PostgreSQL)
const TEST_SERVER_INVITE_PEPPER = 'sandbox-b1-server-only-invite-pepper-32bytes!';

function deriveServerInviteProof(churchId: string, rawCode: string, pepper = TEST_SERVER_INVITE_PEPPER): string {
  return crypto
    .createHmac('sha256', pepper)
    .update(`arka-invite-v1:${churchId}:${rawCode}`, 'utf8')
    .digest('hex');
}

function generateCsrngInvite(churchId: string): {
  rawCode: string;
  serverProof: string;
  unsaltedSha256: string;
  prefix: string;
} {
  const rawCode = crypto.randomBytes(24).toString('base64url');
  const serverProof = deriveServerInviteProof(churchId, rawCode);
  const unsaltedSha256 = crypto.createHash('sha256').update(rawCode, 'utf8').digest('hex');
  const prefix = `${rawCode.slice(0, 4)}****`;
  return { rawCode, serverProof, unsaltedSha256, prefix };
}

describe('Etapa 2B — Bloco B1: Projeção Pública D2B-02, Slugs, Convites Hash Duplo, D2B-07/08/09 e ADR-002', () => {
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
      await q(
        `UPDATE public.churches
         SET bio = 'Bio interna pendente que não deve aparecer publicamente',
             denomination = 'Denominação Oculta',
             address_line = 'Rua Pendente, 999',
             logo_url = 'https://cdn.example.org/pending-logo.png',
             service_schedules = '[{"day":"Domingo","time":"19:00"}]'::jsonb,
             public_contacts = '{"email":"pendente@example.org"}'::jsonb,
             official_links = '{"site":"https://pendente.example.org"}'::jsonb
         WHERE id = $1`,
        [churchPendingId],
      );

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
      await q(
        `INSERT INTO public.church_contents (church_id, author_account_id, content_type, title, body, is_published)
         VALUES ($1, $2, 'notice', 'Rascunho Interno Pendente', 'Conteúdo não publicado pendente', false)`,
        [churchPendingId, founderPendingId],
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

  it('1 (D2B-02). Excludes pending/rejected/deleted from directory/sitemap/anon table scans; allows single exact slug resolution with minimal data only for pending', async () => {
    // 1. public_churches_directory_view contains EXCLUSIVELY verified & non-deleted churches
    const dirRows = await db.asAnon((q) =>
      q<{ id: string; slug: string; verification_status: string }>(
        `SELECT id, slug, verification_status FROM public.public_churches_directory_view`,
      ),
    );
    const dirIds = dirRows.map((r) => r.id);
    expect(dirIds).toContain(churchVerifiedAId);
    expect(dirIds).toContain(churchVerifiedBId);
    expect(dirIds).not.toContain(churchPendingId);
    expect(dirIds).not.toContain(churchRejectedId);
    expect(dirIds).not.toContain(churchDeletedId);
    expect(dirRows.every((r) => r.verification_status === 'verified')).toBe(true);

    // 2. public_churches_sitemap_view contains EXCLUSIVELY verified & non-deleted churches
    const sitemapRows = await db.asAnon((q) =>
      q<{ id: string; slug: string }>(`SELECT id, slug FROM public.public_churches_sitemap_view`),
    );
    const sitemapIds = sitemapRows.map((r) => r.id);
    expect(sitemapIds).toContain(churchVerifiedAId);
    expect(sitemapIds).toContain(churchVerifiedBId);
    expect(sitemapIds).not.toContain(churchPendingId);
    expect(sitemapIds).not.toContain(churchRejectedId);
    expect(sitemapIds).not.toContain(churchDeletedId);

    // 3. Direct anon SELECT on public.churches CANNOT enumerate pending, rejected, or deleted rows
    const directAnonRows = await db.asAnon((q) =>
      q<{ id: string; verification_status: string }>(
        `SELECT id, verification_status FROM public.churches`,
      ),
    );
    const directAnonIds = directAnonRows.map((r) => r.id);
    expect(directAnonIds).toContain(churchVerifiedAId);
    expect(directAnonIds).not.toContain(churchPendingId);
    expect(directAnonIds).not.toContain(churchRejectedId);
    expect(directAnonIds).not.toContain(churchDeletedId);

    // Explicitly prove filtering for pending as anon yields 0 rows
    const pendingProbe = await db.asAnon((q) =>
      q<{ id: string }>(`SELECT id FROM public.churches WHERE verification_status = 'pending'`),
    );
    expect(pendingProbe).toHaveLength(0);

    // Anon cannot select private columns on public.churches
    await expect(
      db.asAnon((q) => q(`SELECT founder_account_id FROM public.churches LIMIT 1`)),
    ).rejects.toThrow(/permission denied/i);

    await expect(
      db.asAnon((q) => q(`SELECT verified_by_account_id FROM public.churches LIMIT 1`)),
    ).rejects.toThrow(/permission denied/i);

    await expect(
      db.asAnon((q) => q(`SELECT verified_at FROM public.churches LIMIT 1`)),
    ).rejects.toThrow(/permission denied/i);

    // 4. Unrelated authenticated user also CANNOT enumerate strangers' pending/rejected/deleted churches
    const unrelatedAuthRows = await db.asUser(userFreshId, { capability: 'web_consumer' }, (q) =>
      q<{ id: string }>(`SELECT id FROM public.churches`),
    );
    const unrelatedIds = unrelatedAuthRows.map((r) => r.id);
    expect(unrelatedIds).not.toContain(churchPendingId);
    expect(unrelatedIds).not.toContain(churchRejectedId);
    expect(unrelatedIds).not.toContain(churchDeletedId);

    // Founder & sovereign admin preserve access to their own pending/rejected records
    const founderPendingRows = await db.asUser(founderPendingId, { capability: 'web_consumer' }, (q) =>
      q<{ id: string }>(`SELECT id FROM public.churches WHERE id = $1`, [churchPendingId]),
    );
    expect(founderPendingRows.map((r) => r.id)).toEqual([churchPendingId]);

    const founderRejectedRows = await db.asUser(founderRejectedId, { capability: 'web_consumer' }, (q) =>
      q<{ id: string }>(`SELECT id FROM public.churches WHERE id = $1`, [churchRejectedId]),
    );
    expect(founderRejectedRows.map((r) => r.id)).toEqual([churchRejectedId]);

    const sovereignPendingRows = await db.asUser(sovereignId, { capability: 'web_admin', aal: 'aal2' }, (q) =>
      q<{ id: string }>(`SELECT id FROM public.churches WHERE id = $1`, [churchPendingId]),
    );
    expect(sovereignPendingRows.map((r) => r.id)).toEqual([churchPendingId]);

    // 5. Verified church via single-slug RPC preserves safe public page & published contents (no drafts)
    const resolvedVerified = await db.asAnon((q) =>
      q<{
        res: {
          found: boolean;
          church: Record<string, unknown>;
          contents: Array<{ title: string }>;
          seo: {
            indexable: boolean;
            robots: string;
            inSitemap: boolean;
            inDirectory: boolean;
            verificationNotice: boolean;
            verificationNoticeMessage: string | null;
          };
        };
      }>(`SELECT public.resolve_public_church_by_slug('igreja-verificada-a') AS res`),
    );
    expect(resolvedVerified[0].res.found).toBe(true);
    expect(resolvedVerified[0].res.church.id).toBe(churchVerifiedAId);
    expect(resolvedVerified[0].res.church).not.toHaveProperty('founderAccountId');
    expect(resolvedVerified[0].res.church).not.toHaveProperty('founder_account_id');
    expect(resolvedVerified[0].res.seo).toEqual({
      indexable: true,
      robots: 'index, follow',
      inSitemap: true,
      inDirectory: true,
      verificationNotice: false,
      verificationNoticeMessage: null,
    });
    expect(resolvedVerified[0].res.contents.map((c) => c.title)).toEqual(['Aviso Público A']);
    expect(JSON.stringify(resolvedVerified[0].res)).not.toContain('Rascunho Interno A');

    // 6. Pending church via single-slug RPC:
    //    - Resolves exact slug ONLY
    //    - Returns institutional verification notice & noindex, nofollow
    //    - Returns ZERO church_contents (published or unpublished)
    //    - Returns ONLY minimal identification ({ name, slug, verificationStatus })
    const resolvedPending = await db.asAnon((q) =>
      q<{
        res: {
          found: boolean;
          church: Record<string, unknown>;
          contents: Array<Record<string, unknown>>;
          seo: {
            indexable: boolean;
            robots: string;
            inSitemap: boolean;
            inDirectory: boolean;
            verificationNotice: boolean;
            verificationNoticeMessage: string | null;
          };
        };
      }>(`SELECT public.resolve_public_church_by_slug('igreja-pendente-b1') AS res`),
    );
    expect(resolvedPending[0].res.found).toBe(true);
    expect(resolvedPending[0].res.church).toEqual({
      slug: 'igreja-pendente-b1',
      name: 'Igreja Pendente B1',
      verificationStatus: 'pending',
    });
    expect(Object.keys(resolvedPending[0].res.church).sort()).toEqual([
      'name',
      'slug',
      'verificationStatus',
    ]);
    expect(resolvedPending[0].res.seo.indexable).toBe(false);
    expect(resolvedPending[0].res.seo.robots).toBe('noindex, nofollow');
    expect(resolvedPending[0].res.seo.inSitemap).toBe(false);
    expect(resolvedPending[0].res.seo.inDirectory).toBe(false);
    expect(resolvedPending[0].res.seo.verificationNotice).toBe(true);
    expect(resolvedPending[0].res.seo.verificationNoticeMessage).toMatch(/verificação institucional/i);
    expect(resolvedPending[0].res.contents).toEqual([]);

    const pendingSerialized = JSON.stringify(resolvedPending[0].res);
    expect(pendingSerialized).not.toContain('Aviso Pendente B1');
    expect(pendingSerialized).not.toContain('Rascunho Interno Pendente');
    expect(pendingSerialized).not.toContain('Bio interna pendente');
    expect(pendingSerialized).not.toContain('Denominação Oculta');
    expect(pendingSerialized).not.toContain('Rua Pendente, 999');
    expect(pendingSerialized).not.toContain('pending-logo.png');
    expect(pendingSerialized).not.toContain('pendente@example.org');
    expect(pendingSerialized).not.toContain(churchPendingId);

    // 7. Wildcard, rejected, deleted, and nonexistent slugs return found=false and empty contents
    for (const blockedSlug of ['igreja-rejeitada-b1', 'igreja-deletada-b1', '%', 'igreja-%', 'igreja-*', 'nao-existe']) {
      const res = await db.asAnon((q) =>
        q<{ res: { found: boolean; church: null; contents: unknown[] } }>(
          `SELECT public.resolve_public_church_by_slug($1) AS res`,
          [blockedSlug],
        ),
      );
      expect(res[0].res.found).toBe(false);
      expect(res[0].res.church).toBeNull();
      expect(res[0].res.contents).toEqual([]);
    }
  });

  it('2. Blocks general anon enumeration of church_contents for pending, rejected, deleted churches, and drafts', async () => {
    const anonContents = await db.asAnon((q) =>
      q<{ church_id: string; title: string }>(`SELECT church_id, title FROM public.church_contents`),
    );
    const exposedChurchIds = anonContents.map((r) => r.church_id);
    const exposedTitles = anonContents.map((r) => r.title);
    expect(exposedChurchIds).toContain(churchVerifiedAId);
    expect(exposedChurchIds).not.toContain(churchPendingId);
    expect(exposedChurchIds).not.toContain(churchRejectedId);
    expect(exposedChurchIds).not.toContain(churchDeletedId);
    expect(exposedTitles).not.toContain('Rascunho Interno A');
    expect(exposedTitles).not.toContain('Rascunho Interno Pendente');

    // Authorized founder/staff of pending church STILL sees their own church_contents
    const pendingStaffContents = await db.asUser(founderPendingId, { capability: 'web_consumer' }, (q) =>
      q<{ title: string }>(`SELECT title FROM public.church_contents WHERE church_id = $1`, [churchPendingId]),
    );
    expect(pendingStaffContents.map((r) => r.title)).toContain('Rascunho Interno Pendente');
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
    const pendingInvite = generateCsrngInvite(churchPendingId);

    // Pending church manager cannot activate invite via RPC
    await expect(
      db.asUser(founderPendingId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.manage_church_invite($1, 'activate_initial', true, $2, $3)`, [
          churchPendingId,
          pendingInvite.serverProof,
          pendingInvite.prefix,
        ]),
      ),
    ).rejects.toThrow(/CHURCH_NOT_VERIFIED_FOR_QR/);

    // Direct trigger rejects active/paused invite for pending church
    await expect(
      db.asService((q) =>
        q(
          `INSERT INTO public.church_invites (church_id, invite_code_hash, token_prefix, status, confirmed_by_manager_at, confirmed_by_account_id)
           VALUES ($1, $2, $3, 'active', now(), $4)`,
          [churchPendingId, pendingInvite.serverProof, pendingInvite.prefix, founderPendingId],
        ),
      ),
    ).rejects.toThrow(/CHURCH_NOT_VERIFIED_FOR_QR/);

    // Verified church A activates QR invite only with manager confirmation + 14-link permission
    const inviteA = generateCsrngInvite(churchVerifiedAId);
    await expect(
      db.asUser(founderAId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.manage_church_invite($1, 'activate_initial', false, $2, $3)`, [
          churchVerifiedAId,
          inviteA.serverProof,
          inviteA.prefix,
        ]),
      ),
    ).rejects.toThrow(/MANAGER_CONFIRMATION_REQUIRED/);

    await expect(
      db.asUser(founderBId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.manage_church_invite($1, 'activate_initial', true, $2, $3)`, [
          churchVerifiedAId,
          inviteA.serverProof,
          inviteA.prefix,
        ]),
      ),
    ).rejects.toThrow(/FORBIDDEN_14_LINKS_MANAGE_INVITE/);

    const activated = await db.asUser(founderAId, { capability: 'web_consumer' }, (q) =>
      q<{ res: { status: string; tokenPrefix: string } }>(
        `SELECT public.manage_church_invite($1, 'activate_initial', true, $2, $3) AS res`,
        [churchVerifiedAId, inviteA.serverProof, inviteA.prefix],
      ),
    );
    expect(activated[0].res.status).toBe('active');
    expect(activated[0].res.tokenPrefix).toBe(inviteA.prefix);

    const resolvedBefore = await db.asAnon((q) =>
      q<{ res: { state: string } }>(
        `SELECT public.resolve_public_church_invite($1, $2) AS res`,
        [churchVerifiedAId, inviteA.serverProof],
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
        [churchVerifiedAId, inviteA.serverProof],
      ),
    );
    expect(resolvedDemoted[0].res.state).toBe('church_not_verified');

    await expect(
      db.asUser(userFreshId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.accept_church_invite($1, $2, true)`, [churchVerifiedAId, inviteA.serverProof]),
      ),
    ).rejects.toThrow(/CHURCH_NOT_VERIFIED_FOR_QR/);

    // Restore verified status for remaining tests
    await db.asUser(sovereignId, { capability: 'web_admin', aal: 'aal2' }, (q) =>
      q(`SELECT public.verify_church_institution($1, 'verified', 'reverified')`, [churchVerifiedAId]),
    );

    // Confirm neither rawCode nor serverProof is stored verbatim in DB tables
    const allTablesDump = await db.asService(async (q) => {
      const ci = await q(`SELECT * FROM public.church_invites`);
      const cm = await q(`SELECT * FROM public.church_memberships`);
      const sal = await q(`SELECT * FROM public.security_audit_logs`);
      return JSON.stringify({ ci, cm, sal });
    });
    expect(allTablesDump).not.toContain(inviteA.rawCode);
    expect(allTablesDump).not.toContain(inviteA.serverProof);
  });

  it('5. Enforces double-hashed verifier (anti pass-the-hash & anti cross-church replay), blocks secret audit keys & provenance spoofing', async () => {
    // 1. Authorized church manager cannot directly SELECT invite_code_hash column
    await expect(
      db.asUser(founderAId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT invite_code_hash FROM public.church_invites WHERE church_id = $1`, [churchVerifiedAId]),
      ),
    ).rejects.toThrow(/permission denied/i);

    const mgrRows = await db.asUser(founderAId, { capability: 'web_consumer' }, (q) =>
      q<{ id: string; token_prefix: string; status: string }>(
        `SELECT id, token_prefix, status FROM public.church_invites WHERE church_id = $1`,
        [churchVerifiedAId],
      ),
    );
    expect(mgrRows.length).toBeGreaterThanOrEqual(1);

    // 2. Direct anon SELECT on church_invites is completely blocked
    await expect(
      db.asAnon((q) => q(`SELECT id, token_prefix FROM public.church_invites`)),
    ).rejects.toThrow(/permission denied/i);

    // 3. Pass-the-hash defense: even if DB stored invite_code_hash leaks, replaying it directly to RPC FAILS!
    const storedDbRow = await db.asService((q) =>
      q<{ invite_code_hash: string }>(
        `SELECT invite_code_hash FROM public.church_invites WHERE church_id = $1 AND status = 'active' LIMIT 1`,
        [churchVerifiedAId],
      ),
    );
    const leakedDbVerifier = storedDbRow[0].invite_code_hash;

    const passTheHashResolve = await db.asAnon((q) =>
      q<{ res: { state: string } }>(
        `SELECT public.resolve_public_church_invite($1, $2) AS res`,
        [churchVerifiedAId, leakedDbVerifier],
      ),
    );
    expect(passTheHashResolve[0].res.state).toBe('not_found');

    await expect(
      db.asUser(userFreshId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.accept_church_invite($1, $2, true)`, [churchVerifiedAId, leakedDbVerifier]),
      ),
    ).rejects.toThrow(/INVITE_NOT_FOUND_OR_INVALID/);

    // 4. Plaintext code, unsalted SHA-256 (without server pepper), and cross-church replay are all rejected
    const activeInviteA = generateCsrngInvite(churchVerifiedAId);
    await db.asUser(founderAId, { capability: 'web_consumer' }, (q) =>
      q(`SELECT public.manage_church_invite($1, 'rotate', true, $2, $3)`, [
        churchVerifiedAId,
        activeInviteA.serverProof,
        activeInviteA.prefix,
      ]),
    );

    await expect(
      db.asUser(userFreshId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.accept_church_invite($1, $2, true)`, [churchVerifiedAId, activeInviteA.rawCode]),
      ),
    ).rejects.toThrow(/INVALID_INVITE_CODE_HASH/);

    await expect(
      db.asUser(userFreshId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.accept_church_invite($1, $2, true)`, [churchVerifiedAId, activeInviteA.unsaltedSha256]),
      ),
    ).rejects.toThrow(/INVITE_NOT_FOUND_OR_INVALID/);

    // Cross-church replay of Church A's serverProof on Church B fails
    await expect(
      db.asUser(userFreshId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.accept_church_invite($1, $2, true)`, [churchVerifiedBId, activeInviteA.serverProof]),
      ),
    ).rejects.toThrow(/INVITE_NOT_FOUND_OR_INVALID/);

    // 5. guard_security_audit_no_secrets blocks invite_code / invite_secret / invite_token / invite_code_hash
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

    // 6. Client direct INSERT into church_memberships cannot spoof status='active', provenance, or pending on rejected church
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
    const inviteB = generateCsrngInvite(churchVerifiedBId);
    await db.asUser(founderBId, { capability: 'web_consumer' }, (q) =>
      q(`SELECT public.manage_church_invite($1, 'activate_initial', true, $2, $3)`, [
        churchVerifiedBId,
        inviteB.serverProof,
        inviteB.prefix,
      ]),
    );

    // Unverified account cannot accept invite
    await expect(
      db.asUser(unverifiedUserId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.accept_church_invite($1, $2, true)`, [churchVerifiedBId, inviteB.serverProof]),
      ),
    ).rejects.toThrow(/ACCOUNT_NOT_ACTIVE_OR_UNVERIFIED/);

    // Missing express confirmation throws & creates zero rows
    await expect(
      db.asUser(userFreshId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.accept_church_invite($1, $2, false)`, [churchVerifiedBId, inviteB.serverProof]),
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
      }>(`SELECT public.accept_church_invite($1, $2, true) AS res`, [churchVerifiedBId, inviteB.serverProof]),
    );
    expect(freshAccept[0].res.outcome).toBe('created_active');
    expect(freshAccept[0].res.rolesCreated).toBe(0);

    // Verify membership provenance, ZERO role assignments, and zero leaked secrets/proofs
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
      const storedHashRow = await q<{ invite_code_hash: string }>(
        `SELECT invite_code_hash FROM public.church_invites WHERE id = $1`,
        [m[0].invite_id],
      );
      return {
        m: m[0],
        rolesCount: Number(roles[0].cnt),
        sal,
        storedDbVerifier: storedHashRow[0].invite_code_hash,
      };
    });
    expect(freshCheck.m.status).toBe('active');
    expect(freshCheck.m.membership_source).toBe('institutional_invite_qr');
    expect(freshCheck.m.invite_id).toBeTruthy();
    expect(freshCheck.m.express_confirmed_at).toBeTruthy();
    expect(freshCheck.m.invite_token_fingerprint).not.toContain(inviteB.rawCode);
    expect(freshCheck.m.invite_token_fingerprint).not.toContain(inviteB.serverProof.slice(0, 8));
    expect(freshCheck.rolesCount).toBe(0);
    expect(JSON.stringify(freshCheck.sal)).not.toContain(inviteB.rawCode);
    expect(JSON.stringify(freshCheck.sal)).not.toContain(inviteB.serverProof);
    expect(JSON.stringify(freshCheck.sal)).not.toContain(freshCheck.storedDbVerifier);

    let roleHolderMembershipAId!: string;
    let roleHolderMembershipBId!: string;
    await db.asService(async (q) => {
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

      await q(
        `INSERT INTO public.church_memberships (account_id, church_id, status, decided_at, decided_by_account_id, ended_at)
         VALUES ($1, $2, 'blocked', now(), $3, now())`,
        [userBlockedId, churchVerifiedBId, founderBId],
      );

      await q(
        `INSERT INTO public.church_memberships (account_id, church_id, status, decided_at, decided_by_account_id, ended_at)
         VALUES ($1, $2, 'removed_by_church', now(), $3, now())`,
        [userRemovedId, churchVerifiedBId, founderBId],
      );

      await q(
        `INSERT INTO public.church_memberships (account_id, church_id, status, decided_at, decided_by_account_id)
         VALUES ($1, $2, 'rejected', now(), $3)`,
        [userRejectedId, churchVerifiedBId, founderBId],
      );

      await q(
        `INSERT INTO public.church_memberships (account_id, church_id, status, decided_at, decided_by_account_id, ended_at)
         VALUES ($1, $2, 'ended_by_user', now(), $1, now())`,
        [userEndedId, churchVerifiedBId],
      );
    });

    await db.asUser(userPendingId, { capability: 'web_consumer' }, (q) =>
      q(`SELECT public.request_church_membership($1)`, [churchVerifiedBId]),
    );

    // D2B-08 Case 1: 'active' -> idempotent, preserves roles in Church B AND Church A!
    const idempotentRes = await db.asUser(userRoleHolderId, { capability: 'web_consumer' }, (q) =>
      q<{ res: { outcome: string; rolesPreserved: boolean; rolesCreated: number } }>(
        `SELECT public.accept_church_invite($1, $2, true) AS res`,
        [churchVerifiedBId, inviteB.serverProof],
      ),
    );
    expect(idempotentRes[0].res.outcome).toBe('already_active');
    expect(idempotentRes[0].res.rolesPreserved).toBe(true);
    expect(idempotentRes[0].res.rolesCreated).toBe(0);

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
        q(`SELECT public.accept_church_invite($1, $2, true)`, [churchVerifiedBId, inviteB.serverProof]),
      ),
    ).rejects.toThrow(/MEMBERSHIP_BLOCKED/);

    // D2B-08 Case 3: 'removed_by_church' -> denied (requires manual rehab)
    await expect(
      db.asUser(userRemovedId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.accept_church_invite($1, $2, true)`, [churchVerifiedBId, inviteB.serverProof]),
      ),
    ).rejects.toThrow(/MEMBERSHIP_REMOVED_MANUAL_REHAB_REQUIRED/);

    const rehabReqId = (
      await db.asUser(userRemovedId, { capability: 'web_consumer' }, (q) =>
        q<{ id: string }>(`SELECT public.request_church_membership($1) AS id`, [churchVerifiedBId]),
      )
    )[0].id;
    await expect(
      db.asUser(userRemovedId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.accept_church_invite($1, $2, true)`, [churchVerifiedBId, inviteB.serverProof]),
      ),
    ).rejects.toThrow(/MEMBERSHIP_MANUAL_REVIEW_REQUIRED/);

    await db.asUser(founderBId, { capability: 'web_consumer' }, (q) =>
      q(`SELECT public.decide_church_membership($1, $2, 'active')`, [churchVerifiedBId, rehabReqId]),
    );
    const afterRehabRes = await db.asUser(userRemovedId, { capability: 'web_consumer' }, (q) =>
      q<{ res: { outcome: string } }>(`SELECT public.accept_church_invite($1, $2, true) AS res`, [
        churchVerifiedBId,
        inviteB.serverProof,
      ]),
    );
    expect(afterRehabRes[0].res.outcome).toBe('already_active');

    // D2B-08 Case 4: 'rejected' -> denied
    await expect(
      db.asUser(userRejectedId, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.accept_church_invite($1, $2, true)`, [churchVerifiedBId, inviteB.serverProof]),
      ),
    ).rejects.toThrow(/MEMBERSHIP_REJECTED_MANUAL_REVIEW_REQUIRED/);

    // D2B-08 Case 5: 'pending' -> promoted
    const pendingPromoted = await db.asUser(userPendingId, { capability: 'web_consumer' }, (q) =>
      q<{ res: { outcome: string; rolesCreated: number } }>(
        `SELECT public.accept_church_invite($1, $2, true) AS res`,
        [churchVerifiedBId, inviteB.serverProof],
      ),
    );
    expect(pendingPromoted[0].res.outcome).toBe('promoted_from_pending');
    expect(pendingPromoted[0].res.rolesCreated).toBe(0);

    // D2B-08 Case 6: 'ended_by_user' -> rejoined active
    const endedRejoined = await db.asUser(userEndedId, { capability: 'web_consumer' }, (q) =>
      q<{ res: { outcome: string; rolesCreated: number } }>(
        `SELECT public.accept_church_invite($1, $2, true) AS res`,
        [churchVerifiedBId, inviteB.serverProof],
      ),
    );
    expect(endedRejoined[0].res.outcome).toBe('rejoined_from_ended_by_user');
    expect(endedRejoined[0].res.rolesCreated).toBe(0);

    const freshInA = await db.asUser(userRoleHolderId, { capability: 'web_consumer' }, (q) =>
      q<{ ok: boolean }>(`SELECT public.has_active_church_membership($1) AS ok`, [churchVerifiedAId]),
    );
    expect(freshInA[0].ok).toBe(true);
  });

  it('7 & 8. Enforces accepting_memberships=false and immediate invalidation on pause/resume/rotate/revoke (D2B-09)', async () => {
    const userPausedTestId = 'b1000000-0000-4000-8000-000000000020';
    const userPausedTest2Id = 'b1000000-0000-4000-8000-000000000021';
    await db.createAuthUser({ id: userPausedTestId, email: 'paused1@example.org' });
    await db.createAuthUser({ id: userPausedTest2Id, email: 'paused2@example.org' });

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

    const invite1 = generateCsrngInvite(churchCId);
    await db.asUser(founderCId, { capability: 'web_consumer' }, (q) =>
      q(`SELECT public.manage_church_invite($1, 'activate_initial', true, $2, $3)`, [
        churchCId,
        invite1.serverProof,
        invite1.prefix,
      ]),
    );

    await db.asUser(userPausedTestId, { capability: 'web_consumer' }, (q) =>
      q(`SELECT public.accept_church_invite($1, $2, true)`, [churchCId, invite1.serverProof]),
    );

    // accepting_memberships = false -> blocks QR & manual requests, keeps active member active!
    await db.asUser(founderCId, { capability: 'web_consumer' }, (q) =>
      q(`UPDATE public.churches SET accepting_memberships = false WHERE id = $1`, [churchCId]),
    );

    const resolveClosed = await db.asAnon((q) =>
      q<{ res: { state: string } }>(
        `SELECT public.resolve_public_church_invite($1, $2) AS res`,
        [churchCId, invite1.serverProof],
      ),
    );
    expect(resolveClosed[0].res.state).toBe('not_accepting_memberships');

    await expect(
      db.asUser(userPausedTest2Id, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.accept_church_invite($1, $2, true)`, [churchCId, invite1.serverProof]),
      ),
    ).rejects.toThrow(/CHURCH_NOT_ACCEPTING_MEMBERSHIPS/);

    await expect(
      db.asUser(userPausedTest2Id, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.request_church_membership($1)`, [churchCId]),
      ),
    ).rejects.toThrow(/CHURCH_NOT_ACCEPTING_MEMBERSHIPS/);

    const stillActive = await db.asUser(userPausedTestId, { capability: 'web_consumer' }, (q) =>
      q<{ ok: boolean }>(`SELECT public.has_active_church_membership($1) AS ok`, [churchCId]),
    );
    expect(stillActive[0].ok).toBe(true);

    await db.asUser(founderCId, { capability: 'web_consumer' }, (q) =>
      q(`UPDATE public.churches SET accepting_memberships = true WHERE id = $1`, [churchCId]),
    );

    // PAUSE
    await db.asUser(founderCId, { capability: 'web_consumer' }, (q) =>
      q(`SELECT public.manage_church_invite($1, 'pause')`, [churchCId]),
    );
    const resolvePaused = await db.asAnon((q) =>
      q<{ res: { state: string } }>(
        `SELECT public.resolve_public_church_invite($1, $2) AS res`,
        [churchCId, invite1.serverProof],
      ),
    );
    expect(resolvePaused[0].res.state).toBe('invite_inactive_or_rotated');

    await expect(
      db.asUser(userPausedTest2Id, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.accept_church_invite($1, $2, true)`, [churchCId, invite1.serverProof]),
      ),
    ).rejects.toThrow(/INVITE_INACTIVE_OR_ROTATED/);

    // RESUME
    await db.asUser(founderCId, { capability: 'web_consumer' }, (q) =>
      q(`SELECT public.manage_church_invite($1, 'resume')`, [churchCId]),
    );
    const resolveResumed = await db.asAnon((q) =>
      q<{ res: { state: string } }>(
        `SELECT public.resolve_public_church_invite($1, $2) AS res`,
        [churchCId, invite1.serverProof],
      ),
    );
    expect(resolveResumed[0].res.state).toBe('ok_valid');

    // ROTATE -> invite1 immediately invalidated, invite2 works
    const invite2 = generateCsrngInvite(churchCId);
    const rotRes = await db.asUser(founderCId, { capability: 'web_consumer' }, (q) =>
      q<{ res: { status: string; tokenPrefix: string } }>(
        `SELECT public.manage_church_invite($1, 'rotate', true, $2, $3) AS res`,
        [churchCId, invite2.serverProof, invite2.prefix],
      ),
    );
    expect(rotRes[0].res.status).toBe('active');
    expect(rotRes[0].res.tokenPrefix).toBe(invite2.prefix);

    await expect(
      db.asUser(userPausedTest2Id, { capability: 'web_consumer' }, (q) =>
        q(`SELECT public.accept_church_invite($1, $2, true)`, [churchCId, invite1.serverProof]),
      ),
    ).rejects.toThrow(/INVITE_INACTIVE_OR_ROTATED/);

    const inviteExtra = generateCsrngInvite(churchCId);
    await expect(
      db.asService((q) =>
        q(
          `INSERT INTO public.church_invites (church_id, invite_code_hash, token_prefix, status, confirmed_by_manager_at, confirmed_by_account_id)
           VALUES ($1, $2, $3, 'active', now(), $4)`,
          [churchCId, inviteExtra.serverProof, inviteExtra.prefix, founderCId],
        ),
      ),
    ).rejects.toThrow(/duplicate key|idx_church_invites_one_active/i);

    const accept2 = await db.asUser(userPausedTest2Id, { capability: 'web_consumer' }, (q) =>
      q<{ res: { outcome: string } }>(`SELECT public.accept_church_invite($1, $2, true) AS res`, [
        churchCId,
        invite2.serverProof,
      ]),
    );
    expect(accept2[0].res.outcome).toBe('created_active');

    // REVOKE
    await db.asUser(founderCId, { capability: 'web_consumer' }, (q) =>
      q(`SELECT public.manage_church_invite($1, 'revoke')`, [churchCId]),
    );
    const resolveRevoked = await db.asAnon((q) =>
      q<{ res: { state: string } }>(
        `SELECT public.resolve_public_church_invite($1, $2) AS res`,
        [churchCId, invite2.serverProof],
      ),
    );
    expect(resolveRevoked[0].res.state).toBe('invite_inactive_or_rotated');

    const userManualAfterRevokeId = 'b1000000-0000-4000-8000-000000000023';
    await db.createAuthUser({ id: userManualAfterRevokeId, email: 'manual-after-revoke@example.org' });
    const manualId = await db.asUser(userManualAfterRevokeId, { capability: 'web_consumer' }, (q) =>
      q<{ id: string }>(`SELECT public.request_church_membership($1) AS id`, [churchCId]),
    );
    expect(manualId[0].id).toBeTruthy();

    // Final sweep: neither raw codes nor transmitted serverProofs exist anywhere in DB
    const dump = await db.asService(async (q) => {
      const ci = await q(`SELECT * FROM public.church_invites`);
      const cm = await q(`SELECT * FROM public.church_memberships`);
      const sal = await q(`SELECT * FROM public.security_audit_logs`);
      return JSON.stringify({ ci, cm, sal });
    });
    expect(dump).not.toContain(invite1.rawCode);
    expect(dump).not.toContain(invite1.serverProof);
    expect(dump).not.toContain(invite2.rawCode);
    expect(dump).not.toContain(invite2.serverProof);
  });
});
