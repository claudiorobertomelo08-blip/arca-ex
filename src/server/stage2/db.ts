// ============================================================================
// ARKA EX — Stage 2 PostgreSQL Database Engine (Isolated PGlite Build Adapter)
// Executes all Stage 1 + Stage 2 migrations (000100..001000) inside PGlite,
// preserves 20 tables / 16 enums / FORCE RLS / authorize_14_links, and runs
// all Web Admin queries & mutations inside real ROLE authenticated transactions.
//
// IMPORTANT ARCHITECTURAL BOUNDARY:
//   - This module (plus auth.stage2_credentials & seeded demo accounts) is an
//     ISOLATED SANDBOX BUILD ADAPTER ONLY.
//   - It does NOT connect to remote Supabase and does NOT replace production
//     Supabase Auth / GoTrue or GoTrue MFA.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import type { VerifiedSessionClaims } from '../../../supabase/functions/_shared/security.ts';
import { getStage2RuntimeConfig, hashPasswordScrypt, verifyPasswordScrypt } from './crypto.ts';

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
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin') THEN
      CREATE ROLE supabase_auth_admin NOLOGIN NOINHERIT;
    END IF;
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

  -- ISOLATED SANDBOX BUILD ADAPTER ONLY (NOT PRODUCTION AUTH / NOT GOTRUE):
  -- Simulates local credential lookup and TOTP state strictly inside ephemeral PGlite.
  -- WARNING (SECURITY PENDING PRODUCTION): totp_secret_base32 is stored UNENCRYPTED
  -- in local PGlite memory. Production adaptation MUST use Supabase GoTrue MFA
  -- (auth.mfa_factors) or KMS/Vault-encrypted secret storage and MUST NOT deploy this table.
  CREATE TABLE IF NOT EXISTS auth.stage2_credentials (
    account_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    display_label text NOT NULL,
    role_summary text NOT NULL,
    password_hash text NULL,
    totp_secret_base32 text NULL, -- UNENCRYPTED IN ISOLATED PGLITE ONLY; NOT PRODUCTION-READY
    totp_enrolled_at timestamptz NULL,
    totp_last_used_step bigint NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS auth.stage2_bootstrap_state (
    id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    claimed boolean NOT NULL DEFAULT false,
    claimed_at timestamptz NULL
  );

  INSERT INTO auth.stage2_bootstrap_state (id, claimed)
  VALUES (1, false)
  ON CONFLICT (id) DO NOTHING;

  REVOKE ALL ON TABLE auth.stage2_credentials FROM PUBLIC, anon, authenticated;
  REVOKE ALL ON TABLE auth.stage2_bootstrap_state FROM PUBLIC, anon, authenticated;
  GRANT ALL ON ALL TABLES IN SCHEMA auth TO service_role, supabase_auth_admin;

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

export const STAGE2_SEED_IDS = {
  sovereignId: '11111111-1111-4111-8111-111111111101',
  pastorId: '11111111-1111-4111-8111-111111111102',
  louvorLeaderId: '11111111-1111-4111-8111-111111111103',
  memberSilvaId: '11111111-1111-4111-8111-111111111104',
  artistMateusId: '11111111-1111-4111-8111-111111111105',
  reporterId: '11111111-1111-4111-8111-111111111106',
  churchEsperancaId: '22222222-2222-4222-8222-222222222201',
  churchVidaNovaId: '22222222-2222-4222-8222-222222222202',
  unitSedeId: '33333333-3333-4333-8333-333333333301',
  unitZonaSulId: '33333333-3333-4333-8333-333333333302',
  ministryLouvorId: '44444444-4444-4444-8444-444444444401',
  ministryIntercessaoId: '44444444-4444-4444-8444-444444444402',
  roleLouvorLeaderId: '55555555-5555-4555-8555-555555555501',
  membershipPendingSilvaId: '66666666-6666-4666-8666-666666666604',
  membershipLeaderLouvorId: '66666666-6666-4666-8666-666666666603',
  prayerPastoralId: '77777777-7777-4777-8777-777777777701',
  prayerLouvorId: '77777777-7777-4777-8777-777777777702',
  prayerVidaNovaId: '77777777-7777-4777-8777-777777777703',
  artistProfileId: '88888888-8888-4888-8888-888888888801',
  reportContentId: '99999999-9999-4999-8999-999999999901',
  reportArtistId: '99999999-9999-4999-8999-999999999902',
  contentNoticeId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01',
} as const;

export type QueryFn = <R = Record<string, unknown>>(
  sql: string,
  params?: unknown[],
) => Promise<R[]>;

export interface LocalAuthAccountSummary {
  id: string;
  email: string;
  displayLabel: string;
  roleSummary: string;
  isSovereignAdmin: boolean;
  totpEnrolled: boolean;
}

export interface Stage2Db {
  pg: PGlite;
  close: () => Promise<void>;
  asAnon: <T>(fn: (q: QueryFn) => Promise<T>) => Promise<T>;
  asAuthenticatedRls: <T>(claims: VerifiedSessionClaims, fn: (q: QueryFn) => Promise<T>) => Promise<T>;
  asService: <T>(fn: (q: QueryFn) => Promise<T>) => Promise<T>;
  getBootstrapStatus: () => Promise<{
    claimed: boolean;
    accounts: LocalAuthAccountSummary[];
  }>;
  claimBootstrapPasscode: (passcode: string) => Promise<void>;
  verifyCredentials: (email: string, passcode: string) => Promise<{
    ok: boolean;
    accountId?: string;
    email?: string;
    isSovereignAdmin?: boolean;
    totpEnrolled?: boolean;
    reason?: string;
  }>;
  getTotpState: (accountId: string) => Promise<{
    enrolled: boolean;
    secretBase32: string | null;
    email: string | null;
  }>;
  saveTotpSecret: (accountId: string, secretBase32: string) => Promise<void>;
  markTotpEnrolled: (accountId: string, step: number) => Promise<boolean>;
}

function getOrderedMigrationFiles(maxMigrationPrefix?: string): string[] {
  const dir = path.resolve(process.cwd(), 'supabase/migrations');
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql') && (!maxMigrationPrefix || f <= `${maxMigrationPrefix}~`))
    .sort()
    .map((f) => path.join(dir, f));
}

async function seedIsolatedStage2Data(pg: PGlite): Promise<void> {
  const config = getStage2RuntimeConfig();
  const initialHash = config.configuredAdminPasscode
    ? hashPasswordScrypt(config.configuredAdminPasscode)
    : null;

  const authUsers: Array<{
    id: string;
    email: string;
    label: string;
    roleSummary: string;
    provider: 'email' | 'google';
    isSovereign?: boolean;
    adminLoginEligible?: boolean;
  }> = [
    {
      id: STAGE2_SEED_IDS.sovereignId,
      email: 'soberano@arkaex.org',
      label: 'Gestão Soberana ARKA EX',
      roleSummary: 'Gestão Soberana Gospel X (exige 2FA TOTP aal2)',
      provider: 'email',
      isSovereign: true,
      adminLoginEligible: true,
    },
    {
      id: STAGE2_SEED_IDS.pastorId,
      email: 'pastor@esperanca.org',
      label: 'Pr. Daniel Oliveira · Esperança',
      roleSummary: 'Administrador Responsável — Igreja Esperança (Sede) + Igreja Vida Nova',
      provider: 'email',
      adminLoginEligible: true,
    },
    {
      id: STAGE2_SEED_IDS.louvorLeaderId,
      email: 'lider.louvor@esperanca.org',
      label: 'Ana Beatriz · Líder Louvor',
      roleSummary: 'Líder restrita ao Ministério de Louvor (sem acesso pastoral_only)',
      provider: 'email',
      adminLoginEligible: true,
    },
    {
      id: STAGE2_SEED_IDS.memberSilvaId,
      email: 'membro.silva@arka.test',
      label: 'Lucas Silva',
      roleSummary: 'Solicitante de vínculo na Igreja Esperança',
      provider: 'email',
    },
    {
      id: STAGE2_SEED_IDS.artistMateusId,
      email: 'mateus.cantor@arka.test',
      label: 'Mateus Alencar',
      roleSummary: 'Artista independente aguardando avaliação manual (OBS-10)',
      provider: 'google',
    },
    {
      id: STAGE2_SEED_IDS.reporterId,
      email: 'denunciante@arka.test',
      label: 'Usuário Denunciante',
      roleSummary: 'Identidade protegida em moderation_reports (ADR-003)',
      provider: 'email',
    },
  ];

  // Insert via auth.users + auth.identities so Stage 1 triggers automatically create public.accounts
  for (const u of authUsers) {
    await pg.query(
      `INSERT INTO auth.users (id, email, email_confirmed_at, raw_app_meta_data)
       VALUES ($1, $2, now(), $3::jsonb)
       ON CONFLICT (id) DO NOTHING`,
      [u.id, u.email, JSON.stringify({ provider: u.provider, providers: [u.provider] })],
    );
    await pg.query(
      `INSERT INTO auth.identities (user_id, provider, provider_id, identity_data)
       VALUES ($1, $2, $3, $4::jsonb)
       ON CONFLICT (user_id, provider) DO NOTHING`,
      [u.id, u.provider, `${u.provider}:${u.id}`, JSON.stringify({ email: u.email, email_verified: true })],
    );
    await pg.query(
      `INSERT INTO public.public_profiles (account_id, display_name, bio)
       VALUES ($1, $2, $3)
       ON CONFLICT (account_id) DO NOTHING`,
      [u.id, u.label, u.roleSummary],
    );
    if (u.isSovereign) {
      await pg.query(`UPDATE public.accounts SET is_sovereign_admin = true WHERE id = $1`, [u.id]);
    }
    if (u.adminLoginEligible) {
      await pg.query(
        `INSERT INTO auth.stage2_credentials (account_id, display_label, role_summary, password_hash)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (account_id) DO NOTHING`,
        [u.id, u.label, u.roleSummary, initialHash],
      );
    }
  }

  if (initialHash) {
    await pg.query(
      `UPDATE auth.stage2_bootstrap_state SET claimed = true, claimed_at = now() WHERE id = 1`,
    );
  }

  // Churches (triggers trg_churches_bootstrap_founder automatically)
  await pg.query(
    `INSERT INTO public.churches (
       id, founder_account_id, slug, name, denomination, bio, city, state_uf,
       service_schedules, public_contacts, official_links, verification_status, verified_by_account_id, verified_at
     ) VALUES
     (
       $1, $2, 'igreja-esperanca', 'Igreja Evangélica Esperança', 'Evangélica Comunitária',
       'Comunidade cristã focada em acolhimento, estudo bíblico e ação social local.',
       'São Paulo', 'SP',
       '[{"day":"Domingo","time":"10:00 e 18:30"},{"day":"Quarta","time":"19:30"}]'::jsonb,
       '{"email":"contato@esperanca.org","phone":"+55 11 99999-0001"}'::jsonb,
       '[{"label":"Site Oficial","url":"https://esperanca.org.example"}]'::jsonb,
       'verified', $3, now()
     ),
     (
       $4, $2, 'comunidade-vida-nova', 'Comunidade Vida Nova', 'Batista Renovada',
       'Igreja em processo de verificação institucional pelo Painel Soberano.',
       'Campinas', 'SP',
       '[{"day":"Domingo","time":"19:00"}]'::jsonb,
       '{"email":"secretaria@vidanova.org"}'::jsonb,
       '[]'::jsonb,
       'pending', NULL, NULL
     )
     ON CONFLICT (id) DO NOTHING`,
    [
      STAGE2_SEED_IDS.churchEsperancaId,
      STAGE2_SEED_IDS.pastorId,
      STAGE2_SEED_IDS.sovereignId,
      STAGE2_SEED_IDS.churchVidaNovaId,
    ],
  );

  // Units & Ministries in Igreja Esperança
  await pg.query(
    `INSERT INTO public.church_units (id, church_id, name, is_headquarters)
     VALUES
       ($1, $3, 'Sede Central — Bela Vista', true),
       ($2, $3, 'Congregação Zona Sul', false)
     ON CONFLICT (id) DO NOTHING`,
    [STAGE2_SEED_IDS.unitSedeId, STAGE2_SEED_IDS.unitZonaSulId, STAGE2_SEED_IDS.churchEsperancaId],
  );

  await pg.query(
    `INSERT INTO public.church_ministries (id, church_id, unit_id, name)
     VALUES
       ($1, $3, $4, 'Louvor e Adoração'),
       ($2, $3, $4, 'Intercessão Pastoral')
     ON CONFLICT (id) DO NOTHING`,
    [
      STAGE2_SEED_IDS.ministryLouvorId,
      STAGE2_SEED_IDS.ministryIntercessaoId,
      STAGE2_SEED_IDS.churchEsperancaId,
      STAGE2_SEED_IDS.unitSedeId,
    ],
  );

  // Ministry-scoped role & assignment for Ana Beatriz (Líder Louvor)
  await pg.query(
    `INSERT INTO public.church_roles (id, church_id, code, name)
     VALUES ($1, $2, 'lider_louvor', 'Líder de Ministério (Louvor)')
     ON CONFLICT (id) DO NOTHING`,
    [STAGE2_SEED_IDS.roleLouvorLeaderId, STAGE2_SEED_IDS.churchEsperancaId],
  );

  await pg.query(
    `INSERT INTO public.church_role_permissions (church_id, role_id, resource_code, permission_code, action_code, allowed_data_tier)
     VALUES
       ($1, $2, 'prayer_requests', 'read_prayers', 'read', 'authorized_team'),
       ($1, $2, 'prayer_requests', 'respond_prayers', 'respond', 'authorized_team'),
       ($1, $2, 'church_contents', 'manage_contents', 'read', 'authorized_team'),
       ($1, $2, 'church_contents', 'manage_contents', 'create', 'authorized_team'),
       ($1, $2, 'church_contents', 'manage_contents', 'edit', 'authorized_team')
     ON CONFLICT DO NOTHING`,
    [STAGE2_SEED_IDS.churchEsperancaId, STAGE2_SEED_IDS.roleLouvorLeaderId],
  );

  await pg.query(
    `INSERT INTO public.church_memberships (id, account_id, church_id, status, decided_at, decided_by_account_id)
     VALUES
       ($1, $2, $3, 'active', now(), $4),
       ($5, $6, $3, 'pending', NULL, NULL)
     ON CONFLICT (id) DO NOTHING`,
    [
      STAGE2_SEED_IDS.membershipLeaderLouvorId,
      STAGE2_SEED_IDS.louvorLeaderId,
      STAGE2_SEED_IDS.churchEsperancaId,
      STAGE2_SEED_IDS.pastorId,
      STAGE2_SEED_IDS.membershipPendingSilvaId,
      STAGE2_SEED_IDS.memberSilvaId,
    ],
  );

  await pg.query(
    `INSERT INTO public.membership_role_assignments (
       church_id, membership_id, role_id, unit_id, ministry_id, scope_type, context_type, assigned_by_account_id
     ) VALUES ($1, $2, $3, $4, $5, 'ministry', 'church', $6)`,
    [
      STAGE2_SEED_IDS.churchEsperancaId,
      STAGE2_SEED_IDS.membershipLeaderLouvorId,
      STAGE2_SEED_IDS.roleLouvorLeaderId,
      STAGE2_SEED_IDS.unitSedeId,
      STAGE2_SEED_IDS.ministryLouvorId,
      STAGE2_SEED_IDS.pastorId,
    ],
  );

  const pastorEsperancaMembershipId = (
    await pg.query<{ id: string }>(
      `SELECT id FROM public.church_memberships WHERE church_id = $1 AND account_id = $2 LIMIT 1`,
      [STAGE2_SEED_IDS.churchEsperancaId, STAGE2_SEED_IDS.pastorId],
    )
  ).rows[0].id;

  const pastorVidaNovaMembershipId = (
    await pg.query<{ id: string }>(
      `SELECT id FROM public.church_memberships WHERE church_id = $1 AND account_id = $2 LIMIT 1`,
      [STAGE2_SEED_IDS.churchVidaNovaId, STAGE2_SEED_IDS.pastorId],
    )
  ).rows[0].id;

  // Prayer Requests showcasing isolation: pastoral_only vs ministry/authorized_team vs cross-church
  await pg.query(
    `INSERT INTO public.prayer_requests (
       id, church_id, membership_id, requester_account_id, unit_id, ministry_id, visibility_level, title, body
     ) VALUES
       (
         $1, $4, $13, $12, $7, $8, 'pastoral_only',
         'Acompanhamento pastoral confidencial',
         'Solicito oração reservada exclusivamente ao conselho pastoral por questão familiar sensível.'
       ),
       (
         $2, $4, $5, $6, $7, $9, 'authorized_team',
         'Fortalecimento da equipe de Louvor',
         'Oração pela saúde vocal e unidade da equipe antes do culto de domingo.'
       ),
       (
         $3, $10, $11, $12, NULL, NULL, 'church_shared',
         'Abertura dos cultos na Comunidade Vida Nova',
         'Pedido institucional da congregação de Campinas.'
       )
     ON CONFLICT (id) DO NOTHING`,
    [
      STAGE2_SEED_IDS.prayerPastoralId,
      STAGE2_SEED_IDS.prayerLouvorId,
      STAGE2_SEED_IDS.prayerVidaNovaId,
      STAGE2_SEED_IDS.churchEsperancaId,
      STAGE2_SEED_IDS.membershipLeaderLouvorId,
      STAGE2_SEED_IDS.louvorLeaderId,
      STAGE2_SEED_IDS.unitSedeId,
      STAGE2_SEED_IDS.ministryIntercessaoId,
      STAGE2_SEED_IDS.ministryLouvorId,
      STAGE2_SEED_IDS.churchVidaNovaId,
      pastorVidaNovaMembershipId,
      STAGE2_SEED_IDS.pastorId,
      pastorEsperancaMembershipId,
    ],
  );

  // Non-video church contents
  await pg.query(
    `INSERT INTO public.church_contents (
       id, church_id, unit_id, author_account_id, content_type, title, body, is_published, published_at
     ) VALUES (
       $1, $2, $3, $4, 'notice',
       'Culto de Oração — Quarta-feira às 19h30',
       'Reunião presencial na Sede Central com transmissão apenas presencial e leitura bíblica.',
       true, now()
     ) ON CONFLICT (id) DO NOTHING`,
    [
      STAGE2_SEED_IDS.contentNoticeId,
      STAGE2_SEED_IDS.churchEsperancaId,
      STAGE2_SEED_IDS.unitSedeId,
      STAGE2_SEED_IDS.pastorId,
    ],
  );

  // Artist Profile awaiting manual qualification evaluation (OBS-10)
  await pg.query(
    `INSERT INTO public.artist_profiles (
       id, account_id, stage_name, bio, genres, operational_tier, verification_status,
       qualification_submitted_at, qualification_notes
     ) VALUES (
       $1, $2, 'Mateus Alencar',
       'Compositor e intérprete independente com atuação em encontros congregacionais.',
       ARRAY['Louvor', 'Acústico'],
       'independent_basic',
       'pending',
       now(),
       'Portfólio declarado com 4 lançamentos autorais e histórico de agenda regional.'
     ) ON CONFLICT (id) DO NOTHING`,
    [STAGE2_SEED_IDS.artistProfileId, STAGE2_SEED_IDS.artistMateusId],
  );

  // Centralized moderation reports (ADR-003 non-video targets; reporter_account_id strictly protected)
  await pg.query(
    `INSERT INTO public.moderation_reports (
       id, reporter_account_id, target_type, target_id, reported_author_account_id,
       reason_code, description, priority, status
     ) VALUES
       (
         $1, $3, 'church_content', $4, $5,
         'exposicao_dados_critica',
         'Comunicado denunciado para revisão imediata de exposição indevida.',
         'critical', 'received'
       ),
       (
         $2, $3, 'artist_profile', $6, $7,
         'dados_divulgacao_incorretos',
         'Solicitação de revisão manual em informações profissionais declaradas.',
         'high', 'in_review'
       )
     ON CONFLICT (id) DO NOTHING`,
    [
      STAGE2_SEED_IDS.reportContentId,
      STAGE2_SEED_IDS.reportArtistId,
      STAGE2_SEED_IDS.reporterId,
      STAGE2_SEED_IDS.contentNoticeId,
      STAGE2_SEED_IDS.pastorId,
      STAGE2_SEED_IDS.artistProfileId,
      STAGE2_SEED_IDS.artistMateusId,
    ],
  );
}

export async function createStage2Db(opts?: {
  seedData?: boolean;
  maxMigrationPrefix?: string;
}): Promise<Stage2Db> {
  const pg = new PGlite();
  await pg.exec(LOCAL_AUTH_BOOTSTRAP_SQL);

  for (const file of getOrderedMigrationFiles(opts?.maxMigrationPrefix)) {
    const sql = fs.readFileSync(file, 'utf8');
    await pg.exec(sql);
  }

  if (opts?.seedData !== false) {
    await seedIsolatedStage2Data(pg);
  }

  async function runWithRole<T>(
    role: 'anon' | 'authenticated' | 'service_role',
    claims: VerifiedSessionClaims | null,
    fn: (q: QueryFn) => Promise<T>,
  ): Promise<T> {
    await pg.exec('BEGIN');
    try {
      await pg.exec(`SET LOCAL ROLE ${role}`);
      if (claims) {
        await pg.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [claims.sub]);
        await pg.query("SELECT set_config('request.jwt.claims', $1, true)", [
          JSON.stringify(claims),
        ]);
      } else {
        await pg.query("SELECT set_config('request.jwt.claim.sub', '', true)", []);
        await pg.query("SELECT set_config('request.jwt.claims', '{}', true)", []);
      }

      const q: QueryFn = async <R = Record<string, unknown>>(
        sql: string,
        params: unknown[] = [],
      ): Promise<R[]> => {
        const res = await pg.query<R>(sql, params);
        return res.rows;
      };

      const result = await fn(q);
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
    asAnon: (fn) => runWithRole('anon', null, fn),
    asAuthenticatedRls: (claims, fn) => runWithRole('authenticated', claims, fn),
    asService: (fn) => runWithRole('service_role', null, fn),
    getBootstrapStatus: async () => {
      const stateRes = await pg.query<{ claimed: boolean }>(
        `SELECT claimed FROM auth.stage2_bootstrap_state WHERE id = 1`,
      );
      const accountsRes = await pg.query<{
        id: string;
        email: string;
        display_label: string;
        role_summary: string;
        is_sovereign_admin: boolean;
        totp_enrolled: boolean;
      }>(
        `SELECT sc.account_id AS id, u.email, sc.display_label, sc.role_summary,
                a.is_sovereign_admin, (sc.totp_enrolled_at IS NOT NULL) AS totp_enrolled
         FROM auth.stage2_credentials sc
         JOIN auth.users u ON u.id = sc.account_id
         JOIN public.accounts a ON a.id = sc.account_id
         ORDER BY a.is_sovereign_admin DESC, u.email ASC`,
      );
      return {
        claimed: stateRes.rows[0]?.claimed === true,
        accounts: accountsRes.rows.map((r) => ({
          id: r.id,
          email: r.email,
          displayLabel: r.display_label,
          roleSummary: r.role_summary,
          isSovereignAdmin: r.is_sovereign_admin,
          totpEnrolled: r.totp_enrolled,
        })),
      };
    },
    claimBootstrapPasscode: async (passcode: string) => {
      const stateRes = await pg.query<{ claimed: boolean }>(
        `SELECT claimed FROM auth.stage2_bootstrap_state WHERE id = 1`,
      );
      if (stateRes.rows[0]?.claimed) {
        throw new Error('BOOTSTRAP_ALREADY_CLAIMED');
      }
      const hashed = hashPasswordScrypt(passcode);
      await pg.exec('BEGIN');
      try {
        await pg.query(
          `UPDATE auth.stage2_credentials SET password_hash = $1, updated_at = now()`,
          [hashed],
        );
        await pg.query(
          `UPDATE auth.stage2_bootstrap_state SET claimed = true, claimed_at = now() WHERE id = 1`,
        );
        await pg.exec('COMMIT');
      } catch (err) {
        await pg.exec('ROLLBACK');
        throw err;
      }
    },
    verifyCredentials: async (email: string, passcode: string) => {
      const normalized = email.trim().toLowerCase();
      const res = await pg.query<{
        account_id: string;
        email: string;
        password_hash: string | null;
        is_sovereign_admin: boolean;
        status: string;
        deleted_at: string | null;
        email_verified_at: string | null;
        totp_enrolled_at: string | null;
      }>(
        `SELECT sc.account_id, u.email, sc.password_hash, a.is_sovereign_admin,
                a.status::text, a.deleted_at::text, a.email_verified_at::text, sc.totp_enrolled_at::text
         FROM auth.stage2_credentials sc
         JOIN auth.users u ON u.id = sc.account_id
         JOIN public.accounts a ON a.id = sc.account_id
         WHERE lower(u.email) = $1
         LIMIT 1`,
        [normalized],
      );
      const row = res.rows[0];
      if (!row) return { ok: false, reason: 'INVALID_CREDENTIALS' };
      if (!row.password_hash) return { ok: false, reason: 'BOOTSTRAP_REQUIRED' };
      if (row.status !== 'active' || row.deleted_at !== null || !row.email_verified_at) {
        return { ok: false, reason: 'ACCOUNT_INACTIVE_OR_CLOSED' };
      }
      if (!verifyPasswordScrypt(passcode, row.password_hash)) {
        return { ok: false, reason: 'INVALID_CREDENTIALS' };
      }
      return {
        ok: true,
        accountId: row.account_id,
        email: row.email,
        isSovereignAdmin: row.is_sovereign_admin,
        totpEnrolled: row.totp_enrolled_at !== null,
      };
    },
    getTotpState: async (accountId: string) => {
      const res = await pg.query<{
        totp_secret_base32: string | null;
        totp_enrolled_at: string | null;
        email: string;
      }>(
        `SELECT sc.totp_secret_base32, sc.totp_enrolled_at::text, u.email
         FROM auth.stage2_credentials sc
         JOIN auth.users u ON u.id = sc.account_id
         WHERE sc.account_id = $1`,
        [accountId],
      );
      const row = res.rows[0];
      if (!row) return { enrolled: false, secretBase32: null, email: null };
      return {
        enrolled: row.totp_enrolled_at !== null,
        secretBase32: row.totp_secret_base32,
        email: row.email,
      };
    },
    saveTotpSecret: async (accountId: string, secretBase32: string) => {
      await pg.query(
        `UPDATE auth.stage2_credentials
         SET totp_secret_base32 = $1, updated_at = now()
         WHERE account_id = $2`,
        [secretBase32, accountId],
      );
    },
    markTotpEnrolled: async (accountId: string, step: number) => {
      const current = await pg.query<{ totp_last_used_step: number | null }>(
        `SELECT totp_last_used_step FROM auth.stage2_credentials WHERE account_id = $1`,
        [accountId],
      );
      const lastUsed = current.rows[0]?.totp_last_used_step;
      if (lastUsed !== null && lastUsed !== undefined && step <= lastUsed) {
        return false; // Anti-replay protection within same 30s TOTP step
      }
      await pg.query(
        `UPDATE auth.stage2_credentials
         SET totp_enrolled_at = COALESCE(totp_enrolled_at, now()),
             totp_last_used_step = $1,
             updated_at = now()
         WHERE account_id = $2`,
        [step, accountId],
      );
      return true;
    },
  };
}

export function createIsolatedStage2Db(opts?: {
  maxMigrationPrefix?: string;
}): Promise<Stage2Db> {
  return createStage2Db({
    seedData: true,
    maxMigrationPrefix: opts?.maxMigrationPrefix,
  });
}

let sharedDbPromise: Promise<Stage2Db> | null = null;

export function getSharedStage2Db(): Promise<Stage2Db> {
  if (!sharedDbPromise) {
    sharedDbPromise = createStage2Db({ seedData: true });
  }
  return sharedDbPromise;
}
