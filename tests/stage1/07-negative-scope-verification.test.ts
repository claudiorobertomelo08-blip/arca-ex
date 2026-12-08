import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStage1TestDb, LocalSupabaseDb } from '../helpers/supabase_local_harness.ts';

const EXPECTED_20_TABLES = [
  'accounts',
  'public_profiles',
  'user_blocks',
  'churches',
  'artist_profiles',
  'follows',
  'church_memberships',
  'church_units',
  'church_ministries',
  'church_roles',
  'church_role_permissions',
  'membership_role_assignments',
  'prayer_requests',
  'prayer_responses',
  'church_contents',
  'artist_portfolio_items',
  'moderation_reports',
  'moderation_actions_audit',
  'security_audit_logs',
  'essential_notifications',
].sort();

describe('Teste 7 — Verificação Negativa de Escopo da Etapa 1 (Enums, Manifests/Lockfiles, Zero Vídeo/Bunny, IA, Analytics, Orbital, PF-03, QR, B/C/E)', () => {
  let db: LocalSupabaseDb;

  beforeAll(async () => {
    // Stage 1-2 baseline ends at 20261206001000 (20 tables).
    // Additive Stage 2B (20261206001100+) is verified in tests/stage2b/ while Stage 1 tests 01..06 still run with 001100 applied.
    db = await createStage1TestDb({ maxMigrationPrefix: '20261206001000' });
  });

  afterAll(async () => {
    await db.close();
  });

  it('contains strictly the 20 authorized Stage 1 tables and ZERO Stage 4 or B/C/E tables', async () => {
    const tables = await db.asService((q) =>
      q<{ tablename: string }>(
        `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
      ),
    );
    expect(tables.map((t) => t.tablename)).toEqual(EXPECTED_20_TABLES);

    const forbidden = [
      'videos',
      'video_comments',
      'video_likes',
      'saved_video_refs',
      'member_profiles',
      'artist_collaborations',
      'processed_webhooks',
      'analytics_snapshots',
      'ai_conversations',
      'booster_campaigns',
    ];
    for (const f of forbidden) {
      expect(tables.map((t) => t.tablename)).not.toContain(f);
    }
  });

  it('enforces exact authorized Stage 1 enums (church_content_type, artist_portfolio_type, moderation_target_type, notification_event_type) and excludes Bunny/QR/metric columns', async () => {
    const fetchEnumLabels = async (typeName: string) => {
      const rows = await db.asService((q) =>
        q<{ enumlabel: string }>(
          `SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = $1 ORDER BY e.enumlabel`,
          [typeName],
        ),
      );
      return rows.map((r) => r.enumlabel);
    };

    // Exact consistency check against official Stage 1 scope (zero 'video' / 'video_comment' / 'prayer_request' targets)
    expect(await fetchEnumLabels('church_content_type')).toEqual([
      'gallery',
      'notice',
      'photo',
      'text',
    ]);

    expect(await fetchEnumLabels('artist_portfolio_type')).toEqual([
      'declarative_discography',
      'external_link',
      'photo',
      'release',
    ]);

    expect(await fetchEnumLabels('moderation_target_type')).toEqual([
      'account',
      'artist_portfolio_item',
      'artist_profile',
      'church',
      'church_content',
      'public_profile',
    ]);

    expect(await fetchEnumLabels('notification_event_type')).toEqual([
      'membership_decided',
      'prayer_response_received',
    ]);

    expect(await fetchEnumLabels('moderation_report_status')).toEqual([
      'awaiting_clarification',
      'closed',
      'decision_made',
      'in_review',
      'received',
    ]);

    expect(await fetchEnumLabels('moderation_priority')).toEqual([
      'critical',
      'high',
      'low',
      'normal',
    ]);

    expect(await fetchEnumLabels('action_verb')).toEqual([
      'administer',
      'approve',
      'create',
      'edit',
      'execute',
      'publish',
      'read',
      'remove',
      'respond',
    ]);

    const columns = await db.asService((q) =>
      q<{ table_name: string; column_name: string }>(
        `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'`,
      ),
    );
    const colList = columns.map((c) => `${c.table_name}.${c.column_name}`);
    for (const badColPattern of [
      /bunny/i,
      /vast/i,
      /qr_code/i,
      /follower_count/i,
      /view_count/i,
      /like_count/i,
      /trial_2_months/i,
      /observador/i,
      /orbital/i,
      /contestation/i,
      /appeal/i,
    ]) {
      expect(colList.filter((c) => badColPattern.test(c))).toEqual([]);
    }
  });

  it('has ZERO prohibited AI, Bunny Stream, Analytics, Orbital, PF-03, YouTube, or payment dependencies across package.json, bun.lock, .env.example, supabase/, src/, and tests/', () => {
    const rootDir = process.cwd();

    // 1. Inspect package.json (dependencies & devDependencies)
    const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const allDeps = [
      ...Object.keys(pkg.dependencies ?? {}),
      ...Object.keys(pkg.devDependencies ?? {}),
    ];
    for (const badDepPattern of [
      /@google\/genai/i,
      /^openai$/i,
      /@anthropic-ai/i,
      /langchain/i,
      /bunny/i,
      /stripe/i,
      /asaas/i,
      /pagarme/i,
      /posthog|mixpanel|amplitude/i,
    ]) {
      expect(allDeps.filter((d) => badDepPattern.test(d))).toEqual([]);
    }

    // 2. Inspect bun.lock (and package-lock.json if present) for transitive or lingering AI/video/payment packages
    const lockPath = path.join(rootDir, 'bun.lock');
    expect(fs.existsSync(lockPath)).toBe(true);
    const lockContent = fs.readFileSync(lockPath, 'utf8');
    expect(lockContent).not.toMatch(/@google\/genai/);
    expect(lockContent).not.toMatch(/bunnycdn|mediadelivery|stripe|asaas|pagarme/i);

    // 3. Inspect .env.example for forbidden AI / Bunny keys
    const envExample = fs.readFileSync(path.join(rootDir, '.env.example'), 'utf8');
    expect(envExample).not.toMatch(/GEMINI_API_KEY|OPENAI_API_KEY|BUNNY_/i);

    // 4. Inspect supabase/, src/, and tests/ source files for forbidden SDK imports/endpoints
    const scanRoots = ['supabase', 'src', 'tests'];
    const files: string[] = [];
    const walk = (target: string) => {
      const full = path.resolve(rootDir, target);
      if (!fs.existsSync(full)) return;
      const stat = fs.statSync(full);
      if (stat.isDirectory()) {
        for (const entry of fs.readdirSync(full)) {
          walk(path.join(target, entry));
        }
      } else {
        files.push(full);
      }
    };
    for (const r of scanRoots) walk(r);

    for (const file of files) {
      // Skip checking this test file's own regex literal strings
      if (file.endsWith('07-negative-scope-verification.test.ts')) continue;
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toMatch(/@google\/genai/);
      expect(content).not.toMatch(/bunnycdn|mediadelivery\.net|video\.bunnycdn/i);
      expect(content).not.toMatch(/googleapis\.com\/youtube/i);
      expect(content).not.toMatch(/stripe|asaas|pagarme/i);
    }

    // 5. Confirm strictly Stage 1 Edge Functions exist
    const funcDirs = fs
      .readdirSync(path.join(rootDir, 'supabase/functions'), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
    expect(funcDirs.sort()).toEqual([
      '_shared',
      'admin-gateway',
      'auth-recovery',
      'essential-notifications-dispatch',
    ]);
  });
});
