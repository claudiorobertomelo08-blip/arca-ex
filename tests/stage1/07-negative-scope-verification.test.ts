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

describe('Teste 7 — Verificação Negativa de Escopo da Etapa 1 (Zero Vídeo/Bunny, IA, Analytics, Orbital, PF-03, QR, B/C/E)', () => {
  let db: LocalSupabaseDb;

  beforeAll(async () => {
    db = await createStage1TestDb();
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

    // Forbidden tables must not exist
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

  it('excludes Stage 4 video enum values, Bunny columns, QR columns, and forbidden metric/trial columns', async () => {
    const contentTypes = await db.asService((q) =>
      q<{ enumlabel: string }>(
        `SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'church_content_type'`,
      ),
    );
    expect(contentTypes.map((r) => r.enumlabel)).not.toContain('video');

    const modTargets = await db.asService((q) =>
      q<{ enumlabel: string }>(
        `SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'moderation_target_type'`,
      ),
    );
    expect(modTargets.map((r) => r.enumlabel)).not.toContain('video');
    expect(modTargets.map((r) => r.enumlabel)).not.toContain('video_comment');

    const notifEvents = await db.asService((q) =>
      q<{ enumlabel: string }>(
        `SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'notification_event_type'`,
      ),
    );
    expect(notifEvents.map((r) => r.enumlabel).sort()).toEqual([
      'membership_decided',
      'prayer_response_received',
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

  it('has ZERO Bunny Stream, external AI SDK (@google/genai), Analytics, Orbital, PF-03, YouTube, or payment dependencies in Stage 1 code', () => {
    const stage1Roots = ['supabase/functions', 'supabase/migrations', 'tests/stage1', 'supabase/config.toml'];
    const files: string[] = [];

    const walk = (target: string) => {
      const full = path.resolve(process.cwd(), target);
      const stat = fs.statSync(full);
      if (stat.isDirectory()) {
        for (const entry of fs.readdirSync(full)) {
          walk(path.join(target, entry));
        }
      } else {
        files.push(full);
      }
    };
    for (const r of stage1Roots) walk(r);

    // Check production Edge Functions & migrations specifically for forbidden imports/endpoints
    const prodFiles = files.filter(
      (f) => f.includes(`${path.sep}supabase${path.sep}`),
    );
    for (const pf of prodFiles) {
      const content = fs.readFileSync(pf, 'utf8');
      expect(content).not.toMatch(/@google\/genai/);
      expect(content).not.toMatch(/bunnycdn|mediadelivery\.net|video\.bunnycdn/i);
      expect(content).not.toMatch(/googleapis\.com\/youtube/i);
      expect(content).not.toMatch(/stripe|asaas|pagarme/i);
    }

    // Confirm no Stage 4 video upload Edge Function directory exists
    const funcDirs = fs.readdirSync(path.resolve(process.cwd(), 'supabase/functions'));
    expect(funcDirs.sort()).toEqual([
      '_shared',
      'admin-gateway',
      'auth-recovery',
      'essential-notifications-dispatch',
    ]);
  });
});
