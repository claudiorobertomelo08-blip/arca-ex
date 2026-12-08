import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sanitizeAuditMetadata } from '../../supabase/functions/_shared/security.ts';
import { createStage1TestDb, LocalSupabaseDb } from '../helpers/supabase_local_harness.ts';

const U_SOVEREIGN = '88881111-1111-4111-8111-111111111111';
const U_PUBLIC_USER = '88882222-2222-4222-8222-222222222222';
const U_OTHER_USER = '88883333-3333-4333-8333-333333333333';

describe('Teste 6 — Proteção de Dados Privados, Auditoria Sem Segredos, ADR-004 & LGPD OBS-24', () => {
  let db: LocalSupabaseDb;
  let churchId: string;

  beforeAll(async () => {
    db = await createStage1TestDb();
    await db.createAuthUser({
      id: U_SOVEREIGN,
      email: 'priv_sov@arka.test',
      phone: '+5511999990001',
      isSovereignAdmin: true,
    });
    await db.createAuthUser({
      id: U_PUBLIC_USER,
      email: 'priv_user@arka.test',
      phone: '+5511999990002',
    });
    await db.createAuthUser({
      id: U_OTHER_USER,
      email: 'priv_other@arka.test',
      phone: '+5511999990003',
    });

    await db.asUser(U_PUBLIC_USER, {}, (q) =>
      q(
        `INSERT INTO public.public_profiles (account_id, display_name, bio, public_contact_email, public_whatsapp)
         VALUES ($1, 'João Público', 'Servo local', 'contato@joaopublico.test', '+5511888880000')`,
        [U_PUBLIC_USER],
      ),
    );

    const [ch] = await db.asUser(U_SOVEREIGN, {}, (q) =>
      q<{ id: string }>(
        `INSERT INTO public.churches (founder_account_id, slug, name) VALUES ($1, 'igreja-6', 'Igreja 6') RETURNING id`,
        [U_SOVEREIGN],
      ),
    );
    churchId = ch.id;

    // D2B-02: public_churches_directory_view strictly exposes verified churches
    await db.asUser(U_SOVEREIGN, { capability: 'web_admin', aal: 'aal2' }, (q) =>
      q(`SELECT public.verify_church_institution($1, 'verified', 'Precondição diretório público D2B-02')`, [
        churchId,
      ]),
    );

    await db.asUser(U_PUBLIC_USER, {}, (q) =>
      q(`INSERT INTO public.follows (follower_account_id, target_type, target_church_id) VALUES ($1, 'church', $2)`, [
        U_PUBLIC_USER,
        churchId,
      ]),
    );
  });

  afterAll(async () => {
    await db.close();
  });

  it('blocks private auth_email and auth_phone from anon, other users, and public directory views', async () => {
    // Anon cannot query accounts directly
    await expect(db.asAnon((q) => q(`SELECT * FROM public.accounts`))).rejects.toThrow(
      /permission denied/,
    );

    // Authenticated users cannot select private auth_email / auth_phone columns directly on accounts
    await expect(
      db.asUser(U_OTHER_USER, {}, (q) => q(`SELECT auth_email FROM public.accounts WHERE id = $1`, [U_PUBLIC_USER])),
    ).rejects.toThrow(/permission denied/);

    await expect(
      db.asUser(U_PUBLIC_USER, {}, (q) => q(`SELECT auth_phone FROM public.accounts WHERE id = $1`, [U_PUBLIC_USER])),
    ).rejects.toThrow(/permission denied/);

    // Public directory view shows ONLY optional public identity/contact fields, never auth_email/auth_phone
    const [pubRow] = await db.asAnon((q) =>
      q<Record<string, unknown>>(`SELECT * FROM public.public_profiles_directory_view WHERE account_id = $1`, [
        U_PUBLIC_USER,
      ]),
    );
    expect(pubRow.display_name).toBe('João Público');
    expect(pubRow.public_contact_email).toBe('contato@joaopublico.test');
    expect(Object.keys(pubRow)).not.toContain('auth_email');
    expect(Object.keys(pubRow)).not.toContain('auth_phone');
    expect(Object.keys(pubRow)).not.toContain('person_ref');
  });

  it('prevents secrets, tokens, or passwords from ever entering security_audit_logs', async () => {
    // DB trigger rejects unsafe keys directly
    await expect(
      db.asService((q) =>
        q(
          `SELECT public.log_security_event($1::uuid, 'test_leak', 'accounts', $1::uuid, NULL, 'denied', $2::jsonb)`,
          [U_PUBLIC_USER, JSON.stringify({ access_token: 'secret-jwt-123' })],
        ),
      ),
    ).rejects.toThrow(/SECURITY_AUDIT_SECRET_LEAK_BLOCKED/);

    await expect(
      db.asService((q) =>
        q(
          `SELECT public.log_security_event($1::uuid, 'test_leak', 'accounts', $1::uuid, NULL, 'denied', $2::jsonb)`,
          [U_PUBLIC_USER, JSON.stringify({ nested: { password: 'plain-password' } })],
        ),
      ),
    ).rejects.toThrow(/SECURITY_AUDIT_SECRET_LEAK_BLOCKED/);

    // App-layer sanitizer strips secrets and excess PII cleanly before DB log
    const clean = sanitizeAuditMetadata({
      obs: 'OBS-38',
      token: 'leaked',
      password: '123',
      email: 'private@user.test',
      nested: { otp_code: '999999', safe_flag: true },
    });
    expect(clean).toEqual({ obs: 'OBS-38', nested: { safe_flag: true } });
  });

  it('ADR-004: hides public follower counts and limits operational counters strictly to sovereign web_admin + aal2', async () => {
    // Anon cannot read follows (no public follower count)
    await expect(db.asAnon((q) => q(`SELECT count(*) FROM public.follows`))).rejects.toThrow(
      /permission denied/,
    );

    // Another authenticated user sees 0 rows of U_PUBLIC_USER's follows
    const otherFollows = await db.asUser(U_OTHER_USER, {}, (q) =>
      q(`SELECT id FROM public.follows WHERE target_church_id = $1`, [churchId]),
    );
    expect(otherFollows).toHaveLength(0);

    // Public views have zero counter/metric columns
    const [churchView] = await db.asAnon((q) =>
      q<Record<string, unknown>>(`SELECT * FROM public.public_churches_directory_view WHERE id = $1`, [
        churchId,
      ]),
    );
    expect(Object.keys(churchView).join(',')).not.toMatch(/\b(count|views|followers|likes|metrics)\b|_count/i);

    // Regular user cannot call sovereign counters
    await expect(
      db.asUser(U_PUBLIC_USER, { capability: 'web_admin', aal: 'aal2' }, (q) =>
        q(`SELECT * FROM public.get_sovereign_operational_counters()`),
      ),
    ).rejects.toThrow(/FORBIDDEN_SOVEREIGN_COUNTERS/);

    // Sovereign owner with web_admin + aal2 gets ONLY the 3 limited operational counters
    const [counters] = await db.asUser(U_SOVEREIGN, { capability: 'web_admin', aal: 'aal2' }, (q) =>
      q<Record<string, unknown>>(`SELECT * FROM public.get_sovereign_operational_counters()`),
    );
    expect(Object.keys(counters).sort()).toEqual([
      'total_active_memberships',
      'total_churches',
      'total_users',
    ]);
    expect(Number(counters.total_users)).toBe(3);
    expect(Number(counters.total_churches)).toBe(1);
    expect(Number(counters.total_active_memberships)).toBe(1);
  });

  it('OBS-24 LGPD: close_my_account revokes access, scrubs private PII, and hides public profile', async () => {
    await db.asUser(U_PUBLIC_USER, {}, (q) => q(`SELECT public.close_my_account('user_requested')`));

    const [closedAcc] = await db.asService((q) =>
      q<{ status: string; auth_phone: string | null; auth_email: string }>(
        `SELECT status::text, auth_phone, auth_email FROM public.accounts WHERE id = $1`,
        [U_PUBLIC_USER],
      ),
    );
    expect(closedAcc.status).toBe('closed');
    expect(closedAcc.auth_phone).toBeNull();
    expect(closedAcc.auth_email).toMatch(/^anonymized\+.*@closed\.local$/);

    const hiddenView = await db.asAnon((q) =>
      q(`SELECT * FROM public.public_profiles_directory_view WHERE account_id = $1`, [U_PUBLIC_USER]),
    );
    expect(hiddenView).toHaveLength(0);
  });

  it('isolates personal user_blocks strictly to the blocker account', async () => {
    await db.asUser(U_OTHER_USER, {}, (q) =>
      q(`INSERT INTO public.user_blocks (blocker_account_id, blocked_account_id) VALUES ($1, $2)`, [
        U_OTHER_USER,
        U_SOVEREIGN,
      ]),
    );

    const sovereignSeesOtherBlocks = await db.asUser(U_SOVEREIGN, {}, (q) =>
      q(`SELECT * FROM public.user_blocks WHERE blocker_account_id = $1`, [U_OTHER_USER]),
    );
    expect(sovereignSeesOtherBlocks).toHaveLength(0);

    await expect(
      db.asUser(U_SOVEREIGN, {}, (q) =>
        q(`INSERT INTO public.user_blocks (blocker_account_id, blocked_account_id) VALUES ($1, $2)`, [
          U_OTHER_USER,
          U_SOVEREIGN,
        ]),
      ),
    ).rejects.toThrow(/row-level security/);
  });
});
