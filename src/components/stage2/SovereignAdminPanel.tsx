import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  Building,
  Mic2,
  Scale,
  ScrollText,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { adminClient, AdminApiError } from '../../lib/adminClient';
import type {
  AuthLevel,
  ModerationAuditItem,
  ModerationReportItem,
  SecurityAuditLogItem,
  SovereignArtistItem,
  SovereignChurchItem,
  SovereignOperationalCounters,
} from '../../types/stage2';
import { TotpChallengeModal } from './TotpChallengeModal';

export type SovereignTabId = 'counters' | 'churches' | 'artists' | 'moderation' | 'audit';

interface SovereignAdminPanelProps {
  token: string;
  aal: AuthLevel;
  totpEnrolled: boolean;
  activeTab: SovereignTabId;
  onSelectTab: (tab: SovereignTabId) => void;
  onUpgradedAal2: (upgradedToken: string) => Promise<void>;
  onReturnToChurch?: () => void;
}

const PRIORITY_BADGES: Record<string, { label: string; style: string }> = {
  critical: { label: 'Crítica · meta 2h', style: 'border-rose-500/50 bg-rose-500/10 text-rose-300' },
  high: { label: 'Alta · meta 24h', style: 'border-amber-500/50 bg-amber-500/10 text-amber-300' },
  normal: { label: 'Normal · meta 3du', style: 'border-slate-600 bg-slate-800 text-slate-300' },
  low: { label: 'Baixa · meta 5du', style: 'border-slate-700 bg-slate-900 text-slate-400' },
};

const MODERATION_ACTIONS = [
  { value: 'triage_opened', label: 'Abrir triagem (em análise)' },
  { value: 'clarification_requested', label: 'Solicitar esclarecimento ao autor' },
  { value: 'preventive_measure', label: 'Medida preventiva (ocultar provisoriamente)' },
  { value: 'sanction_guidance_warning', label: 'Sanção 1: Advertência / orientação' },
  { value: 'sanction_correction_requested', label: 'Sanção 2: Correção ou edição' },
  { value: 'sanction_content_removed_or_hidden', label: 'Sanção 3: Remoção ou ocultação' },
  { value: 'sanction_temp_posting_restriction', label: 'Sanção 4: Restrição temporária' },
  { value: 'sanction_temp_account_suspension', label: 'Sanção 5: Suspensão temporária' },
  { value: 'sanction_permanent_suspension', label: 'Sanção 6: Suspensão definitiva' },
  { value: 'closed_no_violation', label: 'Encerrar: Sem violação' },
  { value: 'closed_resolved', label: 'Encerrar: Resolvido' },
];

const MODERATION_STATUSES = [
  { value: 'in_review', label: 'Em análise' },
  { value: 'awaiting_clarification', label: 'Aguardando esclarecimento' },
  { value: 'decision_made', label: 'Decisão aplicada' },
  { value: 'closed', label: 'Encerrada' },
];

export const SovereignAdminPanel: React.FC<SovereignAdminPanelProps> = ({
  token,
  aal,
  totpEnrolled,
  activeTab,
  onSelectTab,
  onUpgradedAal2,
  onReturnToChurch,
}) => {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const [counters, setCounters] = useState<SovereignOperationalCounters | null>(null);
  const [counterPolicy, setCounterPolicy] = useState('');
  const [churches, setChurches] = useState<SovereignChurchItem[]>([]);
  const [artists, setArtists] = useState<SovereignArtistItem[]>([]);
  const [reports, setReports] = useState<ModerationReportItem[]>([]);
  const [modAudit, setModAudit] = useState<ModerationAuditItem[]>([]);
  const [operationalTargetsNotice, setOperationalTargetsNotice] = useState('');
  const [auditLogs, setAuditLogs] = useState<SecurityAuditLogItem[]>([]);

  // Per-row decision draft states
  const [artistTierDrafts, setArtistTierDrafts] = useState<
    Record<string, 'independent_basic' | 'professional_qualified' | 'consolidated'>
  >({});
  const [modDecisionDrafts, setModDecisionDrafts] = useState<
    Record<string, { action_type: string; next_status: string; notes: string }>
  >({});

  const loadSovereignData = useCallback(async () => {
    if (aal !== 'aal2') return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [cRes, chRes, artRes, modRes, logRes] = await Promise.all([
        adminClient.getSovereignCounters(token),
        adminClient.getSovereignChurches(token),
        adminClient.getSovereignArtists(token),
        adminClient.getModerationReports(token),
        adminClient.getAuditLogs(token),
      ]);
      setCounters(cRes.counters);
      setCounterPolicy(cRes.policyNotice);
      setChurches(chRes.churches);
      setArtists(artRes.artists);
      setReports(modRes.reports);
      setModAudit(modRes.audit);
      setOperationalTargetsNotice(modRes.operationalTargetsNotice);
      setAuditLogs(logRes.logs);
    } catch (err) {
      setErrorMsg(
        err instanceof AdminApiError
          ? err.message
          : 'Erro ao carregar dados do Painel Soberano.',
      );
    } finally {
      setLoading(false);
    }
  }, [token, aal]);

  useEffect(() => {
    void loadSovereignData();
  }, [loadSovereignData]);

  if (aal !== 'aal2') {
    return (
      <div className="py-6">
        <TotpChallengeModal
          token={token}
          totpEnrolled={totpEnrolled}
          onVerifiedAal2={onUpgradedAal2}
          onCancel={onReturnToChurch}
        />
      </div>
    );
  }

  const runMutation = async (fn: () => Promise<unknown>, message: string) => {
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      await fn();
      setFeedbackMsg(message);
      await loadSovereignData();
    } catch (err) {
      setErrorMsg(err instanceof AdminApiError ? err.message : 'Falha na operação soberana.');
    }
  };

  const tabs: Array<{ id: SovereignTabId; label: string; icon: React.ReactNode }> = [
    { id: 'counters', label: 'Contadores (ADR-004)', icon: <ShieldCheck className="w-4 h-4" /> },
    { id: 'churches', label: 'Verificação de Igrejas', icon: <Building className="w-4 h-4" /> },
    { id: 'artists', label: 'Artistas (OBS-10)', icon: <Mic2 className="w-4 h-4" /> },
    { id: 'moderation', label: 'Moderação (ADR-003)', icon: <Scale className="w-4 h-4" /> },
    { id: 'audit', label: 'Logs de Auditoria', icon: <ScrollText className="w-4 h-4" /> },
  ];

  return (
    <div className="space-y-6">
      <div className="border border-slate-800 rounded-lg bg-[#111622] px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-semibold text-slate-100">
              Painel Soberano da Gestão Gospel X
            </h2>
            <span className="rounded px-2 py-0.5 text-[11px] font-mono border border-emerald-500/40 bg-emerald-500/10 text-emerald-300">
              2FA aal2 verificado
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Supervisão proprietária exclusiva com auditoria imutável em PostgreSQL.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                  : 'border-slate-800 bg-[#0B0F17] text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      {feedbackMsg && (
        <div className="px-4 py-3 rounded-md border border-emerald-700/60 bg-emerald-950/40 text-xs text-emerald-200">
          {feedbackMsg}
        </div>
      )}
      {errorMsg && (
        <div className="px-4 py-3 rounded-md border border-rose-700/60 bg-rose-950/40 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {loading && !counters && (
        <div className="text-xs font-mono text-slate-400">Carregando dados soberanos...</div>
      )}

      {/* TAB 1: Sovereign Operational Counters (ADR-004) */}
      {activeTab === 'counters' && counters && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="border border-slate-800 rounded-lg bg-[#111622] p-5">
              <p className="text-xs font-medium text-slate-400">Total de Usuários (Contas Ativas)</p>
              <p className="text-3xl font-semibold text-slate-50 font-mono tabular-nums mt-2">
                {counters.total_users}
              </p>
            </div>
            <div className="border border-slate-800 rounded-lg bg-[#111622] p-5">
              <p className="text-xs font-medium text-slate-400">Total de Igrejas Cadastradas</p>
              <p className="text-3xl font-semibold text-slate-50 font-mono tabular-nums mt-2">
                {counters.total_churches}
              </p>
            </div>
            <div className="border border-slate-800 rounded-lg bg-[#111622] p-5">
              <p className="text-xs font-medium text-slate-400">Vínculos Institucionais Ativos</p>
              <p className="text-3xl font-semibold text-slate-50 font-mono tabular-nums mt-2">
                {counters.total_active_memberships}
              </p>
            </div>
          </div>

          <div className="border border-slate-800/90 rounded-lg bg-[#111622] px-5 py-3.5 text-xs text-slate-400">
            {counterPolicy}
          </div>
        </div>
      )}

      {/* TAB 2: Church Institutional Verification */}
      {activeTab === 'churches' && (
        <div className="border border-slate-800 rounded-lg bg-[#111622] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800">
            <h3 className="text-sm font-semibold text-slate-100">
              Verificação Institucional de Igrejas
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Aprovação ou rejeição executada exclusivamente via função <span className="font-mono">verify_church_institution</span> (exige <span className="font-mono">aal2</span>).
            </p>
          </div>

          <div className="divide-y divide-slate-800/80">
            {churches.map((ch) => (
              <div
                key={ch.id}
                className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="text-sm font-semibold text-slate-100">{ch.name}</span>
                    <span className="font-mono text-[11px] text-slate-400">/{ch.slug}</span>
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] border ${
                        ch.verification_status === 'verified'
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                          : ch.verification_status === 'rejected'
                            ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                            : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                      }`}
                    >
                      {ch.verification_status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    Responsável: {ch.founder_name} · {ch.city ?? '—'}
                    {ch.state_uf ? `/${ch.state_uf}` : ''} · {ch.denomination ?? 'Denominação não informada'}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      void runMutation(
                        () =>
                          adminClient.verifyChurch(
                            token,
                            ch.id,
                            'verified',
                            'Verificação institucional aprovada pela Gestão Soberana',
                          ),
                        `Igreja ${ch.name} marcada como verified.`,
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-emerald-600/20 border border-emerald-500/40 text-xs text-emerald-300 hover:bg-emerald-600/30 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Aprovar Verificação</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void runMutation(
                        () =>
                          adminClient.verifyChurch(
                            token,
                            ch.id,
                            'rejected',
                            'Pendência documental institucional',
                          ),
                        `Verificação da igreja ${ch.name} recusada.`,
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-rose-950/60 border border-rose-500/40 text-xs text-rose-300 hover:bg-rose-900/60 cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Recusar</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: OBS-10 Manual Artist Qualification Review */}
      {activeTab === 'artists' && (
        <div className="border border-slate-800 rounded-lg bg-[#111622] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800">
            <h3 className="text-sm font-semibold text-slate-100">
              Avaliação Manual de Qualificação Artística (OBS-10)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Nenhum artista altera o próprio nível operacional. A evolução ocorre somente por avaliação manual da Gestão Soberana.
            </p>
          </div>

          <div className="divide-y divide-slate-800/80">
            {artists.map((artist) => {
              const selectedTier = artistTierDrafts[artist.id] ?? artist.operational_tier;
              return (
                <div
                  key={artist.id}
                  className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="text-sm font-semibold text-slate-100">
                        {artist.stage_name}
                      </span>
                      <span className="rounded px-2 py-0.5 text-[11px] font-mono border border-slate-700 bg-slate-900 text-amber-300">
                        {artist.operational_tier}
                      </span>
                      <span className="rounded px-2 py-0.5 text-[11px] font-mono border border-slate-700 text-slate-300">
                        {artist.verification_status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">{artist.bio ?? 'Sem bio'}</p>
                    {artist.qualification_notes && (
                      <p className="text-xs text-slate-300 font-mono">
                        Observações enviadas: {artist.qualification_notes}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <select
                      value={selectedTier}
                      onChange={(e) =>
                        setArtistTierDrafts((prev) => ({
                          ...prev,
                          [artist.id]: e.target.value as
                            | 'independent_basic'
                            | 'professional_qualified'
                            | 'consolidated',
                        }))
                      }
                      className="px-3 py-1.5 rounded bg-[#0B0F17] border border-slate-700 text-xs text-slate-100"
                    >
                      <option value="independent_basic">independent_basic</option>
                      <option value="professional_qualified">professional_qualified</option>
                      <option value="consolidated">consolidated</option>
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        void runMutation(
                          () =>
                            adminClient.reviewArtist(token, artist.id, {
                              operational_tier: selectedTier,
                              verification_status: 'verified',
                              notes: 'Avaliação manual concluída pela Gestão Soberana',
                            }),
                          `Qualificação de ${artist.stage_name} atualizada para ${selectedTier}.`,
                        )
                      }
                      className="px-3 py-1.5 rounded bg-emerald-600/20 border border-emerald-500/40 text-xs text-emerald-300 hover:bg-emerald-600/30 cursor-pointer"
                    >
                      Aprovar Nível
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void runMutation(
                          () =>
                            adminClient.reviewArtist(token, artist.id, {
                              operational_tier: 'independent_basic',
                              verification_status: 'rejected',
                              notes: 'Portfólio técnico insuficiente nesta etapa',
                            }),
                          `Solicitação de ${artist.stage_name} mantida em independent_basic (rejected).`,
                        )
                      }
                      className="px-3 py-1.5 rounded bg-rose-950/60 border border-rose-500/40 text-xs text-rose-300 hover:bg-rose-900/60 cursor-pointer"
                    >
                      Recusar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: ADR-003 Centralized Moderation Queue + Append-Only Audit */}
      {activeTab === 'moderation' && (
        <div className="space-y-6">
          <div className="border border-amber-500/30 rounded-lg bg-[#111622] px-5 py-3.5 text-xs text-amber-200/90 leading-relaxed">
            {operationalTargetsNotice}
          </div>

          <div className="border border-slate-800 rounded-lg bg-[#111622] divide-y divide-slate-800/80">
            {reports.map((rep) => {
              const prio = PRIORITY_BADGES[rep.priority] ?? PRIORITY_BADGES.normal;
              const draft = modDecisionDrafts[rep.id] ?? {
                action_type: 'triage_opened',
                next_status: rep.status === 'received' ? 'in_review' : rep.status,
                notes: '',
              };

              return (
                <div key={rep.id} className="p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`rounded px-2 py-0.5 text-[11px] border ${prio.style}`}>
                          {prio.label}
                        </span>
                        <span className="rounded px-2 py-0.5 text-[11px] font-mono border border-slate-700 bg-slate-900 text-slate-200">
                          status: {rep.status}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          alvo: {rep.target_type} · motivo: {rep.reason_code}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-slate-100">
                        Autor reportado: {rep.reported_author_name}
                      </p>
                      <p className="text-xs text-slate-300">
                        {rep.description ?? 'Sem descrição adicional.'}
                      </p>
                      {rep.author_clarification_note && (
                        <p className="text-xs text-amber-200 font-mono">
                          Esclarecimento do autor: {rep.author_clarification_note}
                        </p>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 shrink-0">
                      Identidade do denunciante protegida por ADR-003
                    </div>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runMutation(
                        () => adminClient.decideModerationReport(token, rep.id, draft),
                        `Decisão registrada na auditoria de moderação (${draft.next_status}).`,
                      );
                    }}
                    className="grid grid-cols-1 md:grid-cols-4 gap-2.5 pt-2 border-t border-slate-800/70"
                  >
                    <select
                      value={draft.action_type}
                      onChange={(e) =>
                        setModDecisionDrafts((prev) => ({
                          ...prev,
                          [rep.id]: { ...draft, action_type: e.target.value },
                        }))
                      }
                      className="px-2.5 py-1.5 rounded bg-[#0B0F17] border border-slate-700 text-xs text-slate-100"
                    >
                      {MODERATION_ACTIONS.map((a) => (
                        <option key={a.value} value={a.value}>
                          {a.label}
                        </option>
                      ))}
                    </select>

                    <select
                      value={draft.next_status}
                      onChange={(e) =>
                        setModDecisionDrafts((prev) => ({
                          ...prev,
                          [rep.id]: { ...draft, next_status: e.target.value },
                        }))
                      }
                      className="px-2.5 py-1.5 rounded bg-[#0B0F17] border border-slate-700 text-xs text-slate-100"
                    >
                      {MODERATION_STATUSES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>

                    <input
                      type="text"
                      placeholder="Justificativa / registro interno..."
                      value={draft.notes}
                      onChange={(e) =>
                        setModDecisionDrafts((prev) => ({
                          ...prev,
                          [rep.id]: { ...draft, notes: e.target.value },
                        }))
                      }
                      className="px-3 py-1.5 rounded bg-[#0B0F17] border border-slate-700 text-xs text-slate-100"
                    />

                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-slate-950 cursor-pointer"
                    >
                      Aplicar & Registrar Auditoria
                    </button>
                  </form>
                </div>
              );
            })}
          </div>

          <div className="border border-slate-800 rounded-lg bg-[#111622] p-5 space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Trilha Imutável de Moderação (<span className="font-mono">moderation_actions_audit</span>)
            </h4>
            <div className="space-y-2 text-xs">
              {modAudit.length === 0 ? (
                <p className="text-slate-500">Nenhuma decisão registrada ainda.</p>
              ) : (
                modAudit.map((entry) => (
                  <div
                    key={entry.id}
                    className="px-3 py-2 rounded border border-slate-800 bg-[#0B0F17] flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="font-mono text-slate-200">
                      {entry.action_type} ({entry.from_status ?? '—'} → {entry.to_status})
                    </div>
                    <div className="text-slate-400">{entry.notes ?? 'Sem notas'}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {new Date(entry.created_at).toLocaleString('pt-BR')}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Clean Security Audit Logs */}
      {activeTab === 'audit' && (
        <div className="border border-slate-800 rounded-lg bg-[#111622] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800">
            <h3 className="text-sm font-semibold text-slate-100">
              Logs de Auditoria de Segurança (<span className="font-mono">security_audit_logs</span>)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Eventos append-only higienizados (sem segredos, tokens ou senhas).
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0F1420] text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-4 font-medium">Evento</th>
                  <th className="py-3 px-4 font-medium">Resultado</th>
                  <th className="py-3 px-4 font-medium">Recurso</th>
                  <th className="py-3 px-4 font-medium">Horário</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-xs font-mono">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-900/40">
                    <td className="py-2.5 px-4 text-slate-200">{log.event_type}</td>
                    <td className="py-2.5 px-4">
                      <span
                        className={
                          log.outcome === 'allowed'
                            ? 'text-emerald-300'
                            : log.outcome === 'denied'
                              ? 'text-rose-300'
                              : 'text-amber-300'
                        }
                      >
                        {log.outcome}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-400">{log.resource_type ?? '—'}</td>
                    <td className="py-2.5 px-4 text-slate-500">
                      {new Date(log.created_at).toLocaleString('pt-BR')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
