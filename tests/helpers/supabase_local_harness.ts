import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';

export interface LocalSupabaseDb {
  pg: PGlite;
  close: () => Promise<void>;
  createAuthUser: (opts: {
    id: string;
    email: string;
    emailVerified?: boolean;
    provider?: 'email' | 'google';
    phone?: string | null;
    isSovereignAdmin?: boolean;
  }) => Promise<void>;
  asAnon: <T>(fn: (q: <R = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<R[]>) => Promise<T>) => Promise<T>;
  asUser: <T>(
    accountId: string,
    jwtClaims: Record<string, unknown>,
    fn: (q: <R = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<R[]>) => Promise<T>,
  ) => Promise<T>;
  asService: <T>(fn: (q: <R = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<R[]>) => Promise<T>) => Promise<T>;
}

const LOCAL_AUTH_BOOTSTRAP_SQL = `
  DO $$
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      CREATE ROLE anon NOLOGIN NOINHERIT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      CREATE ROLE authenticated NOLOGIN NOINHERIT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS;
    END IF;
  END $$;

  CREATE SCHEMA IF NOT EXISTS auth;
  GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
  GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

  CREATE TABLE IF NOT EXISTS auth.users (
    id uuid PRIMARY KEY,
    email text NOT NULL,
    email_confirmed_at timestamptz NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS auth.identities (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    provider text NOT NULL,
    provider_id text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, provider)
  );

  GRANT ALL ON ALL TABLES IN SCHEMA auth TO service_role;

  CREATE OR REPLACE FUNCTION auth.uid()
  RETURNS uuid
  LANGUAGE sql
  STABLE
  AS $$
    SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;

  CREATE OR REPLACE FUNCTION auth.jwt()
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  AS $$
    SELECT COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
  $$;
`;

export function listOrderedMigrationFiles(): string[] {
  const dir = path.resolve(process.cwd(), 'supabase/migrations');
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => path.join(dir, f));
}

export async function createStage1TestDb(): Promise<LocalSupabaseDb> {
  const pg = new PGlite();
  await pg.exec(LOCAL_AUTH_BOOTSTRAP_SQL);

  for (const file of listOrderedMigrationFiles()) {
    const sql = fs.readFileSync(file, 'utf8');
    await pg.exec(sql);
  }

  async function runWithRole<T>(
    role: 'anon' | 'authenticated' | 'service_role',
    accountId: string | null,
    jwtClaims: Record<string, unknown>,
    fn: (q: <R = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<R[]>) => Promise<T>,
  ): Promise<T> {
    await pg.exec('BEGIN');
    try {
      await pg.exec(`SET LOCAL ROLE ${role}`);
      await pg.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [accountId ?? '']);
      await pg.query("SELECT set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: accountId ?? null, ...jwtClaims }),
      ]);

      const queryFn = async <R = Record<string, unknown>>(
        sql: string,
        params: unknown[] = [],
      ): Promise<R[]> => {
        const res = await pg.query<R>(sql, params);
        return res.rows;
      };

      const result = await fn(queryFn);
      await pg.exec('COMMIT');
      return result;
    } catch (err) {
      await pg.exec('ROLLBACK');
      throw err;
    }
  }

  return {
    pg,
    close: async () => {
      await pg.close();
    },
    createAuthUser: async ({
      id,
      email,
      emailVerified = true,
      provider = 'email',
      phone = null,
      isSovereignAdmin = false,
    }) => {
      await pg.query(
        `INSERT INTO auth.users (id, email, email_confirmed_at)
         VALUES ($1, $2, $3)
         ON CONFLICT (id) DO NOTHING`,
        [id, email, emailVerified ? new Date().toISOString() : null],
      );
      await pg.query(
        `INSERT INTO auth.identities (user_id, provider, provider_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, provider) DO NOTHING`,
        [id, provider, `${provider}:${id}`],
      );
      await pg.query(
        `SELECT public.sync_auth_user_to_account($1::uuid, $2::text, $3::boolean, $4::text, $5::text)`,
        [id, email, emailVerified, provider, phone],
      );
      if (isSovereignAdmin) {
        await pg.query(`UPDATE public.accounts SET is_sovereign_admin = true WHERE id = $1`, [id]);
      }
    },
    asAnon: (fn) => runWithRole('anon', null, {}, fn),
    asUser: (accountId, jwtClaims, fn) => runWithRole('authenticated', accountId, jwtClaims, fn),
    asService: (fn) => runWithRole('service_role', null, {}, fn),
  };
}
