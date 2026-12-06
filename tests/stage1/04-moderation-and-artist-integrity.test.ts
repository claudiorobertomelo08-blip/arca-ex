import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStage1TestDb, LocalSupabaseDb } from '../helpers/supabase_local_harness.ts';

const U_SOVEREIGN = '66661111-1111-4111-8111-111111111111';
const U_ARTIST = '66662222-2222-4222-8222-222222222222';
const U_REPORTER = '66663333-3333-4333-8333-333333333333';

describe('Teste 4 — Integridade de Moderação (ADR-003) & Trava de Autopromoção de Artista (OBS-10)', () => {
  let db: LocalSupabaseDb;
  let artistProfileId: string;
  let reportId: string;

  beforeAll(async () => {
    db = await createStage1TestDb();
    await db.createAuthUser({ id: U_SOVEREIGN, email: 'sov@arka.test', isSovereignAdmin: true });
    await db.createAuthUser({ id: U_ARTIST, email: 'artist@arka.test' });
    await db.createAuthUser({ id: U_REPORTER, email: 'reporter@arka.test' });

    const [ap] = await db.asUser(U_ARTIST, {}, (q) =>
      q<{ id: string }>(
        `INSERT INTO public.artist_profiles (account_id, stage_name, bio)
         VALUES ($1, 'Cantor Teste', 'Bio inicial') RETURNING id`,
        [U_ARTIST],
      ),
    );
    artistProfileId = ap.id;

    // Reporter files a report against the artist profile
    const [rep] = await db.asUser(U_REPORTER, {}, (q) =>
      q<{ id: string; status: string; auto_removed: boolean }>(
        `INSERT INTO public.moderation_reports (
           reporter_account_id, target_type, target_id, reported_author_account_id, reason_code, description, priority
         ) VALUES (
           $1, 'artist_profile', $2, $3, 'inappropriate_content', 'Denúncia isolada de teste', 'normal'
         ) RETURNING id, status::text, auto_removed`,
        [U_REPORTER, artistProfileId, U_ARTIST],
      ),
    );
    reportId = rep.id;
    expect(rep.status).toBe('received');
    expect(rep.auto_removed).toBe(false);
  });

  afterAll(async () => {
    await db.close();
  });

  it('OBS-10: blocks artist self-promotion of operational_tier or verification_status', async () => {
    // Blocked at column GRANT level
    await expect(
      db.asUser(U_ARTIST, {}, (q) =>
        q(`UPDATE public.artist_profiles SET operational_tier = 'consolidated' WHERE id = $1`, [
          artistProfileId,
        ]),
      ),
    ).rejects.toThrow();

    await expect(
      db.asUser(U_ARTIST, {}, (q) =>
        q(`UPDATE public.artist_profiles SET verification_status = 'verified' WHERE id = $1`, [
          artistProfileId,
        ]),
      ),
    ).rejects.toThrow();

    // Allowed: editing non-privileged showcase fields
    const [updated] = await db.asUser(U_ARTIST, {}, (q) =>
      q<{ bio: string; operational_tier: string }>(
        `UPDATE public.artist_profiles SET bio = 'Bio atualizada' WHERE id = $1 RETURNING bio, operational_tier::text`,
        [artistProfileId],
      ),
    );
    expect(updated.bio).toBe('Bio atualizada');
    expect(updated.operational_tier).toBe('independent_basic');
  });

  it('ADR-003: isolated report does NOT auto-remove target content/profile', async () => {
    const [artistRow] = await db.asAnon((q) =>
      q<{ id: string }>(`SELECT id FROM public.public_artists_directory_view WHERE id = $1`, [
        artistProfileId,
      ]),
    );
    expect(artistRow.id).toBe(artistProfileId);
  });

  it('ADR-003: hides reporter_account_id from reported author at privilege, RLS, and view layers', async () => {
    // Privilege level: reporter_account_id cannot be selected directly on moderation_reports
    await expect(
      db.asUser(U_ARTIST, {}, (q) => q(`SELECT reporter_account_id FROM public.moderation_reports`)),
    ).rejects.toThrow(/permission denied/);

    // RLS level: reported author gets 0 rows on direct base table SELECT
    const directRows = await db.asUser(U_ARTIST, {}, (q) =>
      q(`SELECT id FROM public.moderation_reports WHERE id = $1`, [reportId]),
    );
    expect(directRows).toHaveLength(0);

    // Safe author view shows report without reporter_account_id column
    const viewRows = await db.asUser(U_ARTIST, {}, (q) =>
      q<Record<string, unknown>>(`SELECT * FROM public.moderation_reports_author_view WHERE id = $1`, [
        reportId,
      ]),
    );
    expect(viewRows).toHaveLength(1);
    expect(Object.keys(viewRows[0])).not.toContain('reporter_account_id');
  });

  it('ADR-003: blocks reported author from deciding, deleting, or closing own report; allows controlled clarification only in awaiting_clarification', async () => {
    // Author cannot UPDATE status directly (RLS UPDATE USING blocks row -> 0 rows affected, status unchanged)
    const updRows = await db.asUser(U_ARTIST, {}, (q) =>
      q(`UPDATE public.moderation_reports SET status = 'closed' WHERE id = $1 RETURNING id`, [reportId]),
    );
    expect(updRows).toHaveLength(0);

    const [stillReceived] = await db.asUser(U_ARTIST, {}, (q) =>
      q<{ status: string }>(`SELECT status::text FROM public.moderation_reports_author_view WHERE id = $1`, [
        reportId,
      ]),
    );
    expect(stillReceived.status).toBe('received');

    // Author cannot DELETE report
    await expect(
      db.asUser(U_ARTIST, {}, (q) =>
        q(`DELETE FROM public.moderation_reports WHERE id = $1`, [reportId]),
      ),
    ).rejects.toThrow();

    // Sovereign transitions report: received -> in_review -> awaiting_clarification
    await db.asUser(U_SOVEREIGN, { capability: 'web_admin', aal: 'aal2' }, async (q) => {
      await q(
        `SELECT public.submit_moderation_decision($1::uuid, 'triage_opened'::public.moderation_action_type, 'in_review'::public.moderation_report_status, 'Triagem inicial')`,
        [reportId],
      );
      await q(
        `SELECT public.submit_moderation_decision($1::uuid, 'clarification_requested'::public.moderation_action_type, 'awaiting_clarification'::public.moderation_report_status, 'Solicitado esclarecimento')`,
        [reportId],
      );
    });

    // Author submits clarification note via controlled RPC -> status stays awaiting_clarification
    await db.asUser(U_ARTIST, {}, (q) =>
      q(`SELECT public.submit_author_clarification($1::uuid, 'Contexto adicional do perfil.')`, [
        reportId,
      ]),
    );

    const [afterClarif] = await db.asUser(U_ARTIST, {}, (q) =>
      q<{ status: string; author_clarification_note: string }>(
        `SELECT status::text, author_clarification_note FROM public.moderation_reports_author_view WHERE id = $1`,
        [reportId],
      ),
    );
    expect(afterClarif.status).toBe('awaiting_clarification');
    expect(afterClarif.author_clarification_note).toBe('Contexto adicional do perfil.');

    // Sovereign finalizes decision_made -> closed + verifies append-only audit trail
    await db.asUser(U_SOVEREIGN, { capability: 'web_admin', aal: 'aal2' }, async (q) => {
      await q(
        `SELECT public.submit_moderation_decision($1::uuid, 'sanction_guidance_warning'::public.moderation_action_type, 'decision_made'::public.moderation_report_status, 'Advertência registrada')`,
        [reportId],
      );
      await q(
        `SELECT public.submit_moderation_decision($1::uuid, 'closed_resolved'::public.moderation_action_type, 'closed'::public.moderation_report_status, 'Caso encerrado')`,
        [reportId],
      );
    });

    const audit = await db.asUser(U_SOVEREIGN, {}, (q) =>
      q<{ action_type: string; to_status: string }>(
        `SELECT action_type::text, to_status::text FROM public.moderation_actions_audit WHERE report_id = $1 ORDER BY created_at`,
        [reportId],
      ),
    );
    expect(audit.map((a) => `${a.action_type}:${a.to_status}`)).toEqual([
      'triage_opened:in_review',
      'clarification_requested:awaiting_clarification',
      'author_clarification_submitted:awaiting_clarification',
      'sanction_guidance_warning:decision_made',
      'closed_resolved:closed',
    ]);

    // Moderation audit table is strictly append-only (no UPDATE/DELETE even by sovereign)
    await expect(
      db.asService((q) => q(`DELETE FROM public.moderation_actions_audit WHERE report_id = $1`, [reportId])),
    ).rejects.toThrow(/APPEND_ONLY_TABLE/);
  });
});
