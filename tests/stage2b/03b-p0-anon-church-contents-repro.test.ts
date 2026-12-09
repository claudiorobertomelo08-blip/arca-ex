import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createIsolatedStage2Db,
  STAGE2_SEED_IDS,
  type Stage2Db,
} from '../../src/server/stage2/db.ts';

/**
 * Reprodução controlada da Auditoria Complementar de Segurança do Bloco B3 (D2B-02):
 *   1. Verifica o comportamento isolado de `001100` (antes de `001200`), onde
 *      `is_church_publicly_visible()` aceitava `('verified', 'pending')` e expunha
 *      `church_contents` publicados de igrejas `pending` para `ROLE anon`.
 *   2. Verifica o comportamento histórico com `000100..001300` (antes da `001400`):
 *      - `001200` já havia sobrescrito `is_church_publicly_visible()` para `'verified'` apenas,
 *        bloqueando linhas de igrejas `pending`, `rejected` e deletadas para `ROLE anon`;
 *      - PORÉM, `000800` concedeu `GRANT SELECT ON public.church_contents TO anon` em TODAS
 *        as colunas, permitindo leitura direta por `anon` de `author_account_id`,
 *        `last_edited_by_account_id`, `unit_id` e `ministry_id` em igrejas `verified`.
 *   3. Verifica o comportamento atual com TODA a cadeia `000100..001400` aplicada:
 *      - A migration `001400` revoga `SELECT` amplo de `PUBLIC, anon` e restringe `anon`
 *        às 8 colunas públicas, bloqueando colunas internas e `SELECT *` com `42501`,
 *        enquanto preserva acesso `ROLE authenticated` autorizado via `authorize_14_links`.
 */
describe('Etapa 2B — Bloco B3 Auditoria P0: Reprodução Controlada ROLE anon e church_contents', () => {
  let db1300: Stage2Db;
  let dbFull1400: Stage2Db;

  const pendingChurchId = STAGE2_SEED_IDS.churchVidaNovaId;
  const verifiedChurchId = STAGE2_SEED_IDS.churchEsperancaId;
  const rejectedChurchId = 'b3a00000-0000-4000-8000-000000000102';
  const deletedChurchId = 'b3a00000-0000-4000-8000-000000000103';

  async function seedReproFixtures(targetDb: Stage2Db) {
    await targetDb.asService(async (q) => {
      await q(
        `INSERT INTO public.churches (
           id, founder_account_id, name, slug, verification_status, verified_by_account_id, verified_at
         ) VALUES (
           $1, $2, 'Igreja Rejeitada Repro P0', 'igreja-rejeitada-repro-p0', 'rejected', $3, now()
         )
         ON CONFLICT (id) DO NOTHING`,
        [rejectedChurchId, STAGE2_SEED_IDS.pastorId, STAGE2_SEED_IDS.sovereignId],
      );

      await q(
        `INSERT INTO public.churches (
           id, founder_account_id, name, slug, verification_status, verified_by_account_id, verified_at, deleted_at
         ) VALUES (
           $1, $2, 'Igreja Deletada Repro P0', 'igreja-deletada-repro-p0', 'verified', $3, now(), now()
         )
         ON CONFLICT (id) DO NOTHING`,
        [deletedChurchId, STAGE2_SEED_IDS.pastorId, STAGE2_SEED_IDS.sovereignId],
      );

      await q(
        `INSERT INTO public.church_contents (
           id, church_id, author_account_id, content_type, title, body, is_published, published_at
         ) VALUES
           ('b3a10000-0000-4000-8000-000000000001', $1, $2, 'notice',
            'Aviso Publicado Igreja Pending P0', 'Corpo publicado em igreja pendente', true, now()),
           ('b3a10000-0000-4000-8000-000000000002', $1, $2, 'notice',
            'Rascunho Interno Igreja Pending P0', 'Corpo rascunho em igreja pendente', false, NULL),
           ('b3a10000-0000-4000-8000-000000000003', $3, $2, 'notice',
            'Aviso Publicado Igreja Verified P0', 'Corpo publicado em igreja verificada', true, now()),
           ('b3a10000-0000-4000-8000-000000000004', $4, $2, 'notice',
            'Aviso Publicado Igreja Rejected P0', 'Corpo publicado em igreja rejeitada', true, now()),
           ('b3a10000-0000-4000-8000-000000000005', $5, $2, 'notice',
            'Aviso Publicado Igreja Deleted P0', 'Corpo publicado em igreja deletada', true, now())
         ON CONFLICT (id) DO NOTHING`,
        [
          pendingChurchId,
          STAGE2_SEED_IDS.pastorId,
          verifiedChurchId,
          rejectedChurchId,
          deletedChurchId,
        ],
      );
    });
  }

  beforeAll(async () => {
    db1300 = await createIsolatedStage2Db({ maxMigrationPrefix: '20261206001300' });
    dbFull1400 = await createIsolatedStage2Db();

    await seedReproFixtures(db1300);
    await seedReproFixtures(dbFull1400);
  });

  afterAll(async () => {
    await db1300.close();
    await dbFull1400.close();
  });

  it('reproduces historical pending leak when only 000100..001100 are applied (before 001200 overrides is_church_publicly_visible)', async () => {
    const pg1100 = new PGlite();
    try {
      await pg1100.exec(`
        DO $$
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN NOINHERIT; END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN NOINHERIT; END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS; END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin') THEN CREATE ROLE supabase_auth_admin NOLOGIN NOINHERIT; END IF;
        END $$;
        CREATE SCHEMA IF NOT EXISTS auth;
        GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role, supabase_auth_admin;
        GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
        CREATE TABLE IF NOT EXISTS auth.users (
          id uuid PRIMARY KEY,
          email text NOT NULL,
          phone text NULL,
          email_confirmed_at timestamptz NULL,
          raw_app_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb,
          created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE TABLE IF NOT EXISTS auth.identities (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
          provider text NOT NULL,
          provider_id text NOT NULL,
          identity_data jsonb NOT NULL DEFAULT '{}'::jsonb,
          created_at timestamptz NOT NULL DEFAULT now(),
          UNIQUE (user_id, provider)
        );
        CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
          SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
        $$;
        CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
          SELECT COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
        $$;
      `);

      const migDir = path.resolve(process.cwd(), 'supabase/migrations');
      const files1100 = fs
        .readdirSync(migDir)
        .filter((f) => f.endsWith('.sql') && f <= '20261206001100_stage2b_public_seo_invites_qr.sql')
        .sort();
      for (const file of files1100) {
        await pg1100.exec(fs.readFileSync(path.join(migDir, file), 'utf8'));
      }

      await pg1100.query(
        `INSERT INTO auth.users (id, email, email_confirmed_at)
         VALUES ('11111111-1111-4111-8111-111111111102', 'pastor@esperanca.org', now())`,
      );
      await pg1100.query(
        `INSERT INTO public.churches (id, founder_account_id, name, slug, verification_status)
         VALUES ('b3a00000-0000-4000-8000-000000000999', '11111111-1111-4111-8111-111111111102', 'Pendente 001100', 'pendente-001100', 'pending')`,
      );
      await pg1100.query(
        `INSERT INTO public.church_contents (id, church_id, author_account_id, content_type, title, body, is_published, published_at)
         VALUES ('b3a10000-0000-4000-8000-000000000999', 'b3a00000-0000-4000-8000-000000000999', '11111111-1111-4111-8111-111111111102', 'notice', 'Vazamento 001100 Pending', 'Corpo', true, now())`,
      );

      await pg1100.exec('BEGIN; SET LOCAL ROLE anon;');
      const leakedRows = await pg1100.query<{ id: string; title: string }>(
        `SELECT id, title FROM public.church_contents WHERE church_id = 'b3a00000-0000-4000-8000-000000000999'`,
      );
      await pg1100.exec('ROLLBACK;');

      expect(leakedRows.rows).toHaveLength(1);
      expect(leakedRows.rows[0]?.title).toBe('Vazamento 001100 Pending');
    } finally {
      await pg1100.close();
    }
  });

  it('verifies historical 000100..001300 blocked pending/rejected/deleted rows under ROLE anon but still exposed internal columns before 001400', async () => {
    const anonPending = await db1300.asAnon((q) =>
      q<{ id: string; title: string }>(
        `SELECT id, title FROM public.church_contents WHERE church_id = $1`,
        [pendingChurchId],
      ),
    );
    expect(anonPending).toEqual([]);

    const anonRejected = await db1300.asAnon((q) =>
      q<{ id: string; title: string }>(
        `SELECT id, title FROM public.church_contents WHERE church_id = $1`,
        [rejectedChurchId],
      ),
    );
    expect(anonRejected).toEqual([]);

    const anonDeleted = await db1300.asAnon((q) =>
      q<{ id: string; title: string }>(
        `SELECT id, title FROM public.church_contents WHERE church_id = $1`,
        [deletedChurchId],
      ),
    );
    expect(anonDeleted).toEqual([]);

    const anonVerified = await db1300.asAnon((q) =>
      q<{ id: string; title: string; author_account_id: string }>(
        `SELECT id, title, author_account_id
         FROM public.church_contents
         WHERE church_id = $1
         ORDER BY id`,
        [verifiedChurchId],
      ),
    );
    expect(anonVerified.length).toBeGreaterThanOrEqual(2);
    expect(anonVerified.some((r) => r.title === 'Aviso Publicado Igreja Verified P0')).toBe(true);

    const privCheck = await db1300.asService((q) =>
      q<{
        can_select_author: boolean;
        can_select_editor: boolean;
        can_select_unit: boolean;
        can_select_ministry: boolean;
      }>(
        `SELECT
           has_column_privilege('anon', 'public.church_contents', 'author_account_id', 'SELECT') AS can_select_author,
           has_column_privilege('anon', 'public.church_contents', 'last_edited_by_account_id', 'SELECT') AS can_select_editor,
           has_column_privilege('anon', 'public.church_contents', 'unit_id', 'SELECT') AS can_select_unit,
           has_column_privilege('anon', 'public.church_contents', 'ministry_id', 'SELECT') AS can_select_ministry`,
      ),
    );
    expect(privCheck[0]).toEqual({
      can_select_author: true,
      can_select_editor: true,
      can_select_unit: true,
      can_select_ministry: true,
    });
  });

  it('verifies full sequential chain 000100..001400 closes anon column exposure while keeping pending/rejected/deleted blocked and preserving 14-links authenticated access', async () => {
    expect(await dbFull1400.asAnon((q) => q(`SELECT id FROM public.church_contents WHERE church_id = $1`, [pendingChurchId]))).toEqual([]);
    expect(await dbFull1400.asAnon((q) => q(`SELECT id FROM public.church_contents WHERE church_id = $1`, [rejectedChurchId]))).toEqual([]);
    expect(await dbFull1400.asAnon((q) => q(`SELECT id FROM public.church_contents WHERE church_id = $1`, [deletedChurchId]))).toEqual([]);

    await expect(
      dbFull1400.asAnon((q) => q(`SELECT author_account_id FROM public.church_contents`)),
    ).rejects.toThrow(/permission denied/i);

    const privAfter1400 = await dbFull1400.asService((q) =>
      q<{
        can_select_author: boolean;
        can_select_editor: boolean;
        can_select_unit: boolean;
        can_select_ministry: boolean;
      }>(
        `SELECT
           has_column_privilege('anon', 'public.church_contents', 'author_account_id', 'SELECT') AS can_select_author,
           has_column_privilege('anon', 'public.church_contents', 'last_edited_by_account_id', 'SELECT') AS can_select_editor,
           has_column_privilege('anon', 'public.church_contents', 'unit_id', 'SELECT') AS can_select_unit,
           has_column_privilege('anon', 'public.church_contents', 'ministry_id', 'SELECT') AS can_select_ministry`,
      ),
    );
    expect(privAfter1400[0]).toEqual({
      can_select_author: false,
      can_select_editor: false,
      can_select_unit: false,
      can_select_ministry: false,
    });

    const staffRows = await dbFull1400.asAuthenticatedRls(
      {
        sub: STAGE2_SEED_IDS.pastorId,
        aud: 'arka_web_consumer',
        iss: 'arka-ex-auth',
        aal: 'aal1',
        capability: 'web_consumer',
        exp: 9999999999,
      },
      (q) =>
        q<{ id: string; title: string; is_published: boolean }>(
          `SELECT id::text, title, is_published
           FROM public.church_contents
           WHERE church_id = $1
           ORDER BY id`,
          [pendingChurchId],
        ),
    );
    expect(staffRows).toHaveLength(2);
    expect(staffRows.map((r) => r.title)).toContain('Aviso Publicado Igreja Pending P0');
    expect(staffRows.map((r) => r.title)).toContain('Rascunho Interno Igreja Pending P0');

    const outsiderRows = await dbFull1400.asAuthenticatedRls(
      {
        sub: STAGE2_SEED_IDS.artistMateusId,
        aud: 'arka_web_consumer',
        iss: 'arka-ex-auth',
        aal: 'aal1',
        capability: 'web_consumer',
        exp: 9999999999,
      },
      (q) =>
        q<{ id: string; title: string }>(
          `SELECT id::text, title
           FROM public.church_contents
           WHERE church_id = $1`,
          [pendingChurchId],
        ),
    );
    expect(outsiderRows).toEqual([]);
  });
});
