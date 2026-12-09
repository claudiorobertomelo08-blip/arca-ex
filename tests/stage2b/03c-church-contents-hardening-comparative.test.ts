import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createIsolatedStage2Db,
  STAGE2_SEED_IDS,
  type Stage2Db,
} from '../../src/server/stage2/db.ts';
import {
  listVerifiedDirectoryChurches,
  listVerifiedSitemapChurches,
  resolvePublicChurchBySlug,
} from '../../src/server/stage2b/publicQueries.ts';
import { handleStage2bRequest } from '../../src/server/stage2b/router.ts';
import { getStage2RuntimeConfig } from '../../src/server/stage2/crypto.ts';
import {
  SlidingWindowRateLimiter,
  signHs256Jwt,
} from '../../supabase/functions/_shared/security.ts';

const MIGRATION_001400_PATH = path.resolve(
  process.cwd(),
  'supabase/migrations/20261206001400_stage2b_b3_church_contents_hardening.sql',
);

async function seedComparativeFixtures(db: Stage2Db): Promise<void> {
  await db.asService(async (q) => {
    await q(
      `INSERT INTO public.church_contents (
         id, church_id, unit_id, ministry_id, author_account_id, last_edited_by_account_id,
         content_type, title, body, media_urls, is_published, published_at
       ) VALUES
         (
           'b3c00000-0000-4000-8000-000000000001',
           $1, $3, $4, $5, $5,
           'notice', 'Culto Público Verificado Comparativo',
           'Conteúdo público oficial da igreja verificada.', '["https://cdn.example.org/banner.webp"]'::jsonb,
           true, now()
         ),
         (
           'b3c00000-0000-4000-8000-000000000002',
           $1, $3, NULL, $5, NULL,
           'text', 'Rascunho Interno Igreja Verificada',
           'Não pode vazar para anon ou sem cargo.', '[]'::jsonb,
           false, NULL
         ),
         (
           'b3c00000-0000-4000-8000-000000000003',
           $2, NULL, NULL, $5, $5,
           'notice', 'Aviso Publicado Igreja Pending Comparativo',
           'Publicado em igreja pendente — invisível para anon e terceiros.', '[]'::jsonb,
           true, now()
         ),
         (
           'b3c00000-0000-4000-8000-000000000004',
           $2, NULL, NULL, $5, NULL,
           'text', 'Rascunho Igreja Pending Comparativo',
           'Visível somente para equipe autorizada pelos 14 Elos.', '[]'::jsonb,
           false, NULL
         )
       ON CONFLICT (id) DO NOTHING`,
      [
        STAGE2_SEED_IDS.churchEsperancaId,
        STAGE2_SEED_IDS.churchVidaNovaId,
        STAGE2_SEED_IDS.unitSedeId,
        STAGE2_SEED_IDS.ministryLouvorId,
        STAGE2_SEED_IDS.pastorId,
      ],
    );
  });
}

async function queryColumnPrivilegesForRole(db: Stage2Db, role: 'anon' | 'authenticated') {
  const rows = await db.asService((q) =>
    q<{
      id: boolean;
      church_id: boolean;
      content_type: boolean;
      title: boolean;
      body: boolean;
      media_urls: boolean;
      published_at: boolean;
      updated_at: boolean;
      author_account_id: boolean;
      last_edited_by_account_id: boolean;
      unit_id: boolean;
      ministry_id: boolean;
      is_published: boolean;
      deleted_at: boolean;
      created_at: boolean;
    }>(
      `SELECT
         has_column_privilege($1, 'public.church_contents', 'id', 'SELECT') AS id,
         has_column_privilege($1, 'public.church_contents', 'church_id', 'SELECT') AS church_id,
         has_column_privilege($1, 'public.church_contents', 'content_type', 'SELECT') AS content_type,
         has_column_privilege($1, 'public.church_contents', 'title', 'SELECT') AS title,
         has_column_privilege($1, 'public.church_contents', 'body', 'SELECT') AS body,
         has_column_privilege($1, 'public.church_contents', 'media_urls', 'SELECT') AS media_urls,
         has_column_privilege($1, 'public.church_contents', 'published_at', 'SELECT') AS published_at,
         has_column_privilege($1, 'public.church_contents', 'updated_at', 'SELECT') AS updated_at,
         has_column_privilege($1, 'public.church_contents', 'author_account_id', 'SELECT') AS author_account_id,
         has_column_privilege($1, 'public.church_contents', 'last_edited_by_account_id', 'SELECT') AS last_edited_by_account_id,
         has_column_privilege($1, 'public.church_contents', 'unit_id', 'SELECT') AS unit_id,
         has_column_privilege($1, 'public.church_contents', 'ministry_id', 'SELECT') AS ministry_id,
         has_column_privilege($1, 'public.church_contents', 'is_published', 'SELECT') AS is_published,
         has_column_privilege($1, 'public.church_contents', 'deleted_at', 'SELECT') AS deleted_at,
         has_column_privilege($1, 'public.church_contents', 'created_at', 'SELECT') AS created_at`,
      [role],
    ),
  );
  return rows[0];
}

/**
 * Escopo desta suíte comparativa (PGlite isolado, aplicando sequencialmente as migrations em disco):
 * - dbBefore: cadeia 000100..001300 (antes da 001400);
 * - dbAfter: cadeia completa 000100..001400 incluindo supabase/migrations/20261206001400_stage2b_b3_church_contents_hardening.sql;
 * - Valida privilégios de coluna/tabela (ROLE anon / authenticated), políticas RLS,
 *   consultas públicas SSR (resolvePublicChurchBySlug), views públicas selecionadas
 *   (directory/sitemap/profiles/artists), RPC resolve_public_church_by_slug, API de conteúdo
 *   (/api/churches/:churchId/contents) e cenários de autorização pelos 14 Elos.
 * - NÃO substitui a suíte completa `npm run test:all` (Etapas 1, 2 e 2B) nem constitui teste HTTP E2E do Next.js.
 */
describe('Etapa 2B — Bloco B3: Validação da Migration 001400 (Hardening de public.church_contents)', () => {
  let dbBefore: Stage2Db;
  let dbAfter: Stage2Db;

  beforeAll(async () => {
    expect(fs.existsSync(MIGRATION_001400_PATH)).toBe(true);

    // dbBefore aplica estritamente 000100..001300; dbAfter aplica 000100..001400 sequencialmente
    dbBefore = await createIsolatedStage2Db({ maxMigrationPrefix: '20261206001300' });
    dbAfter = await createIsolatedStage2Db();

    await seedComparativeFixtures(dbBefore);
    await seedComparativeFixtures(dbAfter);
  });

  afterAll(async () => {
    await dbBefore.close();
    await dbAfter.close();
  });

  it('1. Compares ROLE anon column/table privileges and blocks internal columns & SELECT * after migration 001400', async () => {
    const privBefore = await queryColumnPrivilegesForRole(dbBefore, 'anon');
    const privAfter = await queryColumnPrivilegesForRole(dbAfter, 'anon');

    expect(privBefore.author_account_id).toBe(true);
    expect(privBefore.last_edited_by_account_id).toBe(true);
    expect(privBefore.unit_id).toBe(true);
    expect(privBefore.ministry_id).toBe(true);

    expect(privAfter).toEqual({
      id: true,
      church_id: true,
      content_type: true,
      title: true,
      body: true,
      media_urls: true,
      published_at: true,
      updated_at: true,
      author_account_id: false,
      last_edited_by_account_id: false,
      unit_id: false,
      ministry_id: false,
      is_published: false,
      deleted_at: false,
      created_at: false,
    });

    const anonWritePrivs = await dbAfter.asService((q) =>
      q<{ ins: boolean; upd: boolean; del: boolean }>(
        `SELECT
           has_table_privilege('anon', 'public.church_contents', 'INSERT') AS ins,
           has_table_privilege('anon', 'public.church_contents', 'UPDATE') AS upd,
           has_table_privilege('anon', 'public.church_contents', 'DELETE') AS del`,
      ),
    );
    expect(anonWritePrivs[0]).toEqual({ ins: false, upd: false, del: false });

    // BEFORE: ROLE anon leaks author_account_id and last_edited_by_account_id on verified rows
    const beforeSensitive = await dbBefore.asAnon((q) =>
      q<{ author_account_id: string; last_edited_by_account_id: string | null }>(
        `SELECT author_account_id::text, last_edited_by_account_id::text
         FROM public.church_contents
         WHERE id = 'b3c00000-0000-4000-8000-000000000001'`,
      ),
    );
    expect(beforeSensitive[0]?.author_account_id).toBe(STAGE2_SEED_IDS.pastorId);

    // AFTER: direct selects on sensitive/internal columns and SELECT * fail with permission denied (42501)
    await expect(
      dbAfter.asAnon((q) => q(`SELECT author_account_id FROM public.church_contents`)),
    ).rejects.toThrow(/permission denied/i);

    await expect(
      dbAfter.asAnon((q) =>
        q(`SELECT last_edited_by_account_id, unit_id, ministry_id FROM public.church_contents`),
      ),
    ).rejects.toThrow(/permission denied/i);

    await expect(
      dbAfter.asAnon((q) => q(`SELECT * FROM public.church_contents`)),
    ).rejects.toThrow(/permission denied/i);

    // AFTER: public column projection still works AND RLS (deleted_at IS NULL AND is_published = true) still evaluates cleanly
    const afterPublicCols = await dbAfter.asAnon((q) =>
      q<{
        id: string;
        church_id: string;
        content_type: string;
        title: string;
        body: string | null;
      }>(
        `SELECT id::text, church_id::text, content_type::text, title, body
         FROM public.church_contents
         WHERE church_id = $1
         ORDER BY title ASC`,
        [STAGE2_SEED_IDS.churchEsperancaId],
      ),
    );
    expect(afterPublicCols.some((r) => r.title === 'Culto Público Verificado Comparativo')).toBe(true);
    expect(afterPublicCols.some((r) => r.title === 'Rascunho Interno Igreja Verificada')).toBe(false);
  });

  it('2. Keeps ROLE anon strictly blocked on pending church_contents and unpublished drafts before and after 001400', async () => {
    const beforePending = await dbBefore.asAnon((q) =>
      q<{ id: string }>(
        `SELECT id::text FROM public.church_contents WHERE church_id = $1`,
        [STAGE2_SEED_IDS.churchVidaNovaId],
      ),
    );
    const afterPending = await dbAfter.asAnon((q) =>
      q<{ id: string }>(
        `SELECT id::text FROM public.church_contents WHERE church_id = $1`,
        [STAGE2_SEED_IDS.churchVidaNovaId],
      ),
    );

    expect(beforePending).toEqual([]);
    expect(afterPending).toEqual([]);
  });

  it('3. Preserves full ROLE authenticated privileges and 14-links access to published and draft contents of pending church while blocking outsiders', async () => {
    const authPrivBefore = await queryColumnPrivilegesForRole(dbBefore, 'authenticated');
    const authPrivAfter = await queryColumnPrivilegesForRole(dbAfter, 'authenticated');
    expect(authPrivAfter).toEqual(authPrivBefore);
    expect(authPrivAfter.author_account_id).toBe(true);
    expect(authPrivAfter.last_edited_by_account_id).toBe(true);
    expect(authPrivAfter.created_at).toBe(true);

    const authTablePrivs = await dbAfter.asService((q) =>
      q<{ sel: boolean; ins: boolean; upd: boolean }>(
        `SELECT
           has_table_privilege('authenticated', 'public.church_contents', 'SELECT') AS sel,
           has_table_privilege('authenticated', 'public.church_contents', 'INSERT') AS ins,
           has_table_privilege('authenticated', 'public.church_contents', 'UPDATE') AS upd`,
      ),
    );
    expect(authTablePrivs[0]).toEqual({ sel: true, ins: true, upd: true });

    const pastorClaims = {
      sub: STAGE2_SEED_IDS.pastorId,
      aud: 'arka_web_consumer',
      iss: 'arka-ex-auth',
      aal: 'aal1' as const,
      capability: 'web_consumer' as const,
      exp: 9999999999,
    };
    const outsiderClaims = {
      sub: STAGE2_SEED_IDS.artistMateusId,
      aud: 'arka_web_consumer',
      iss: 'arka-ex-auth',
      aal: 'aal1' as const,
      capability: 'web_consumer' as const,
      exp: 9999999999,
    };

    const staffBefore = await dbBefore.asAuthenticatedRls(pastorClaims, (q) =>
      q<{ id: string; title: string; is_published: boolean; author_account_id: string }>(
        `SELECT id::text, title, is_published, author_account_id::text
         FROM public.church_contents
         WHERE church_id = $1
         ORDER BY id`,
        [STAGE2_SEED_IDS.churchVidaNovaId],
      ),
    );
    const staffAfter = await dbAfter.asAuthenticatedRls(pastorClaims, (q) =>
      q<{ id: string; title: string; is_published: boolean; author_account_id: string }>(
        `SELECT id::text, title, is_published, author_account_id::text
         FROM public.church_contents
         WHERE church_id = $1
         ORDER BY id`,
        [STAGE2_SEED_IDS.churchVidaNovaId],
      ),
    );

    expect(staffAfter).toEqual(staffBefore);
    expect(staffAfter).toHaveLength(2);
    expect(staffAfter.map((r) => r.title)).toContain('Aviso Publicado Igreja Pending Comparativo');
    expect(staffAfter.map((r) => r.title)).toContain('Rascunho Igreja Pending Comparativo');

    // Authorized ministry leader on Igreja Esperança retains unit/ministry scoped access
    const leaderAfter = await dbAfter.asAuthenticatedRls(
      {
        ...pastorClaims,
        sub: STAGE2_SEED_IDS.louvorLeaderId,
        capability: 'mobile',
        aud: 'arka_mobile',
      },
      (q) =>
        q<{ title: string }>(
          `SELECT title FROM public.church_contents
           WHERE church_id = $1 AND is_published = false`,
          [STAGE2_SEED_IDS.churchEsperancaId],
        ),
    );
    expect(leaderAfter).toEqual([]); // unit/ministry mismatch on draft (unitSedeId without ministry) respected!

    const outsiderBefore = await dbBefore.asAuthenticatedRls(outsiderClaims, (q) =>
      q<{ id: string }>(
        `SELECT id::text FROM public.church_contents WHERE church_id = $1`,
        [STAGE2_SEED_IDS.churchVidaNovaId],
      ),
    );
    const outsiderAfter = await dbAfter.asAuthenticatedRls(outsiderClaims, (q) =>
      q<{ id: string }>(
        `SELECT id::text FROM public.church_contents WHERE church_id = $1`,
        [STAGE2_SEED_IDS.churchVidaNovaId],
      ),
    );
    expect(outsiderBefore).toEqual([]);
    expect(outsiderAfter).toEqual([]);

    // Also prove outsider cannot read unpublished drafts of VERIFIED church
    const outsiderVerifiedDraft = await dbAfter.asAuthenticatedRls(outsiderClaims, (q) =>
      q<{ id: string }>(
        `SELECT id::text FROM public.church_contents
         WHERE church_id = $1 AND is_published = false`,
        [STAGE2_SEED_IDS.churchEsperancaId],
      ),
    );
    expect(outsiderVerifiedDraft).toEqual([]);
  });

  it('4. Verifies SSR public queries, SECURITY DEFINER RPC, selected public views, and /api/churches/:churchId/contents authorization remain functional after hardening', async () => {
    // Public SSR query parity (before vs after)
    const verifiedBefore = await resolvePublicChurchBySlug('igreja-esperanca', dbBefore);
    const verifiedAfter = await resolvePublicChurchBySlug('igreja-esperanca', dbAfter);
    expect(verifiedAfter.found).toBe(true);
    expect(verifiedAfter.contents.map((c) => c.title)).toEqual(
      verifiedBefore.contents.map((c) => c.title),
    );
    expect(verifiedAfter.contents.some((c) => c.title === 'Culto Público Verificado Comparativo')).toBe(
      true,
    );
    expect(verifiedAfter.contents.some((c) => c.title === 'Rascunho Interno Igreja Verificada')).toBe(
      false,
    );

    const pendingBefore = await resolvePublicChurchBySlug('comunidade-vida-nova', dbBefore);
    const pendingAfter = await resolvePublicChurchBySlug('comunidade-vida-nova', dbAfter);
    expect(pendingAfter).toEqual(pendingBefore);
    expect(pendingAfter.found).toBe(true);
    expect(pendingAfter.church?.verificationStatus).toBe('pending');
    expect(pendingAfter.contents).toEqual([]);

    // Views remain intact under ROLE anon
    const dirBefore = await listVerifiedDirectoryChurches(dbBefore);
    const dirAfter = await listVerifiedDirectoryChurches(dbAfter);
    expect(dirAfter).toEqual(dirBefore);

    const mapBefore = await listVerifiedSitemapChurches(dbBefore);
    const mapAfter = await listVerifiedSitemapChurches(dbAfter);
    expect(mapAfter.map((e) => ({ id: e.id, slug: e.slug }))).toEqual(
      mapBefore.map((e) => ({ id: e.id, slug: e.slug })),
    );

    // Other Stage 1/2 public views remain accessible under ROLE anon
    const otherViewsCount = await dbAfter.asAnon(async (q) => {
      const profiles = await q(`SELECT count(*)::int AS c FROM public.public_profiles_directory_view`);
      const artists = await q(`SELECT count(*)::int AS c FROM public.public_artists_directory_view`);
      return { profiles: profiles[0]?.c, artists: artists[0]?.c };
    });
    expect(Number(otherViewsCount.profiles)).toBeGreaterThanOrEqual(1);
    expect(Number(otherViewsCount.artists)).toBeGreaterThanOrEqual(1);

    // Authenticated API content mutation & read check (/api/churches/:churchId/contents) on hardened dbAfter
    const config = getStage2RuntimeConfig();
    const rateLimiter = new SlidingWindowRateLimiter();
    const pastorToken = await signHs256Jwt(
      {
        sub: STAGE2_SEED_IDS.pastorId,
        aud: config.jwtConfig.webConsumerAudience!,
        iss: config.jwtConfig.issuer,
        aal: 'aal1',
        capability: 'web_consumer',
        exp: Math.floor(Date.now() / 1000) + 3600,
      },
      config.jwtSecret,
    );

    const postContentRes = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/churches/${STAGE2_SEED_IDS.churchVidaNovaId}/contents`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${pastorToken}`,
            'Content-Type': 'application/json',
            'x-church-context': STAGE2_SEED_IDS.churchVidaNovaId,
          },
          body: JSON.stringify({
            content_type: 'notice',
            title: 'Conteúdo Criado Pós-Hardening Comparativo',
            body: 'Fluxo de gestor em igreja pending segue funcional.',
            is_published: false,
          }),
        },
      ),
      { db: dbAfter, rateLimiter, config },
    );
    expect(postContentRes.status).toBe(201);

    const listContentsRes = await handleStage2bRequest(
      new Request(
        `http://localhost:3000/api/churches/${STAGE2_SEED_IDS.churchVidaNovaId}/contents`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${pastorToken}`,
            'x-church-context': STAGE2_SEED_IDS.churchVidaNovaId,
          },
        },
      ),
      { db: dbAfter, rateLimiter, config },
    );
    expect(listContentsRes.status).toBe(200);
    const listJson = (await listContentsRes.json()) as {
      contents: Array<{ title: string }>;
    };
    expect(listJson.contents.some((c) => c.title === 'Conteúdo Criado Pós-Hardening Comparativo')).toBe(
      true,
    );
  });
});
