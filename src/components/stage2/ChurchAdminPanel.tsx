import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Users,
  Shield,
  FileText,
  HeartHandshake,
  Save,
  UserCheck,
  UserX,
  Ban,
  Plus,
  Send,
  QrCode,
  Download,
  Copy,
  Share2,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import {
  adminClient,
  AdminApiError,
  type InviteQrAssetsPayload,
} from '../../lib/adminClient';
import type {
  ChurchContentItem,
  ChurchMembershipRow,
  ChurchMinistry,
  ChurchPermissions,
  ChurchProfile,
  ChurchRole,
  ChurchRolePermission,
  ChurchUnit,
  MembershipRoleAssignment,
  PrayerRequestItem,
  PrayerResponseItem,
} from '../../types/stage2';
import type { ChurchInviteSummary } from '../../types/stage2b';

export type ChurchTabId =
  | 'profile'
  | 'memberships'
  | 'governance'
  | 'contents'
  | 'prayers'
  | 'invites';

interface ChurchAdminPanelProps {
  token: string;
  churchId: string;
  activeTab: ChurchTabId;
  onSelectTab: (tab: ChurchTabId) => void;
  onContextInvalidated: () => Promise<void>;
}

const MEMBERSHIP_STATUS_LABELS: Record<string, { label: string; style: string }> = {
  pending: { label: 'Pendente', style: 'border-amber-500/40 bg-amber-500/10 text-amber-300' },
  active: { label: 'Ativo', style: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' },
  rejected: { label: 'Recusado', style: 'border-slate-700 bg-slate-800 text-slate-400' },
  removed_by_church: {
    label: 'Removido',
    style: 'border-rose-500/40 bg-rose-500/10 text-rose-300',
  },
  blocked: { label: 'Bloqueado', style: 'border-rose-600/50 bg-rose-950/60 text-rose-300' },
  left: { label: 'Saiu', style: 'border-slate-700 bg-slate-800 text-slate-400' },
};

const CONTENT_TYPE_LABELS: Record<string, string> = {
  text: 'Texto Pastoral',
  notice: 'Aviso Oficial',
  photo: 'Foto',
  gallery: 'Galeria',
};

export const ChurchAdminPanel: React.FC<ChurchAdminPanelProps> = ({
  token,
  churchId,
  activeTab,
  onSelectTab,
  onContextInvalidated,
}) => {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const [church, setChurch] = useState<ChurchProfile | null>(null);
  const [permissions, setPermissions] = useState<ChurchPermissions | null>(null);
  const [memberships, setMemberships] = useState<ChurchMembershipRow[]>([]);
  const [units, setUnits] = useState<ChurchUnit[]>([]);
  const [ministries, setMinistries] = useState<ChurchMinistry[]>([]);
  const [roles, setRoles] = useState<ChurchRole[]>([]);
  const [rolePermissions, setRolePermissions] = useState<ChurchRolePermission[]>([]);
  const [assignments, setAssignments] = useState<MembershipRoleAssignment[]>([]);
  const [contents, setContents] = useState<ChurchContentItem[]>([]);
  const [prayers, setPrayers] = useState<PrayerRequestItem[]>([]);
  const [prayerResponses, setPrayerResponses] = useState<PrayerResponseItem[]>([]);
  const [invites, setInvites] = useState<ChurchInviteSummary[]>([]);
  const [confirmManagerInvite, setConfirmManagerInvite] = useState(false);
  const [inviteActionBusy, setInviteActionBusy] = useState(false);
  const [activeQrSession, setActiveQrSession] = useState<{
    churchId: string;
    joinPath: string;
    qrAssets: InviteQrAssetsPayload;
  } | null>(null);

  // Form states
  const [profileForm, setProfileForm] = useState({
    name: '',
    denomination: '',
    bio: '',
    address_line: '',
    city: '',
    state_uf: '',
    accepting_memberships: true,
  });
  const [newUnitName, setNewUnitName] = useState('');
  const [newUnitHq, setNewUnitHq] = useState(false);
  const [newMinistryName, setNewMinistryName] = useState('');
  const [newMinistryUnitId, setNewMinistryUnitId] = useState('');
  const [newRole, setNewRole] = useState({
    code: '',
    name: '',
    resource_code: 'prayer_requests',
    permission_code: 'read_prayers',
    action_code: 'read',
    allowed_data_tier: 'authorized_team',
  });
  const [newAssignment, setNewAssignment] = useState({
    membership_id: '',
    role_id: '',
    unit_id: '',
    ministry_id: '',
    scope_type: 'ministry',
    context_type: 'group',
  });
  const [newContent, setNewContent] = useState<{
    content_type: 'text' | 'notice' | 'photo' | 'gallery';
    title: string;
    body: string;
    unit_id: string;
    ministry_id: string;
  }>({
    content_type: 'notice',
    title: '',
    body: '',
    unit_id: '',
    ministry_id: '',
  });
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const loadChurchWorkspace = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const overview = await adminClient.getChurchOverview(token, churchId);
      setChurch(overview.church);
      setPermissions(overview.permissions);
      setProfileForm({
        name: overview.church.name,
        denomination: overview.church.denomination ?? '',
        bio: overview.church.bio ?? '',
        address_line: overview.church.address_line ?? '',
        city: overview.church.city ?? '',
        state_uf: overview.church.state_uf ?? '',
        accepting_memberships: overview.church.accepting_memberships,
      });

      const [memRes, govRes, contRes, prayRes, invRes] = await Promise.all([
        adminClient.getMemberships(token, churchId).catch(() => ({ memberships: [] })),
        adminClient
          .getGovernance(token, churchId)
          .catch(() => ({ units: [], ministries: [], roles: [], permissions: [], assignments: [] })),
        adminClient.getContents(token, churchId).catch(() => ({ contents: [] })),
        adminClient.getPrayers(token, churchId).catch(() => ({ requests: [], responses: [] })),
        adminClient.getChurchInvites(token, churchId).catch(() => ({ invites: [] })),
      ]);

      setMemberships(memRes.memberships);
      setUnits(govRes.units);
      setMinistries(govRes.ministries);
      setRoles(govRes.roles);
      setRolePermissions(govRes.permissions);
      setAssignments(govRes.assignments);
      setContents(contRes.contents);
      setPrayers(prayRes.requests);
      setPrayerResponses(prayRes.responses);
      setInvites(invRes.invites);
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 403) {
        await onContextInvalidated();
        setErrorMsg('Contexto institucional revogado ou sem permissão ativa.');
      } else {
        setErrorMsg(
          err instanceof AdminApiError ? err.message : 'Erro ao carregar dados da igreja.',
        );
      }
    } finally {
      setLoading(false);
    }
  }, [token, churchId, onContextInvalidated]);

  useEffect(() => {
    setActiveQrSession((prev) => (prev?.churchId === churchId ? prev : null));
    setConfirmManagerInvite(false);
    void loadChurchWorkspace();
  }, [loadChurchWorkspace, churchId]);

  const runMutation = async (fn: () => Promise<unknown>, successMessage: string) => {
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      await fn();
      setFeedbackMsg(successMessage);
      await loadChurchWorkspace();
    } catch (err) {
      if (err instanceof AdminApiError && err.code === 'FORBIDDEN_CHURCH_CONTEXT_OR_REVOKED') {
        await onContextInvalidated();
      }
      setErrorMsg(err instanceof AdminApiError ? err.message : 'Operação recusada pelo servidor.');
    }
  };

  if (loading && !church) {
    return (
      <div className="p-8 text-xs font-mono text-slate-400">
        Carregando contexto institucional com RLS em tempo real...
      </div>
    );
  }

  if (!church) {
    return (
      <div className="p-8 border border-rose-800/70 rounded-lg bg-rose-950/30 text-sm text-rose-200">
        {errorMsg ?? 'Contexto de igreja indisponível.'}
      </div>
    );
  }

  const tabs: Array<{ id: ChurchTabId; label: string; icon: React.ReactNode }> = [
    { id: 'profile', label: 'Bio & Perfil', icon: <Building2 className="w-4 h-4" /> },
    { id: 'memberships', label: 'Vínculos & Revogação', icon: <Users className="w-4 h-4" /> },
    { id: 'governance', label: 'Governança 14 Elos', icon: <Shield className="w-4 h-4" /> },
    { id: 'contents', label: 'Conteúdos Não-Vídeo', icon: <FileText className="w-4 h-4" /> },
    { id: 'prayers', label: 'Pedidos de Oração', icon: <HeartHandshake className="w-4 h-4" /> },
    { id: 'invites', label: 'QR Code & Convites', icon: <QrCode className="w-4 h-4" /> },
  ];

  const activeMembers = memberships.filter((m) => m.status === 'active');

  return (
    <div className="space-y-6">
      {/* Header strip without metrics (ADR-004) */}
      <div className="border border-slate-800 rounded-lg bg-[#111622] px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-lg font-semibold text-slate-100">{church.name}</h2>
            <span
              className={`rounded px-2 py-0.5 text-[11px] font-medium border ${
                church.verification_status === 'verified'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : church.verification_status === 'rejected'
                    ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
              }`}
            >
              Verificação: {church.verification_status}
            </span>
            <span className="rounded px-2 py-0.5 text-[11px] font-mono border border-slate-700 bg-slate-900 text-slate-300">
              {church.plan_tier}
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            {church.city ?? 'Cidade não informada'}
            {church.state_uf ? ` · ${church.state_uf}` : ''} · Administração institucional sem métricas ou contagens públicas (ADR-004)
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

      {/* TAB 1: Profile & Bio */}
      {activeTab === 'profile' && (
        <div className="border border-slate-800 rounded-lg bg-[#111622] p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Identidade Institucional e Bio da Igreja
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Edição direta controlada por RLS (<span className="font-mono">can_edit_church</span>). Selo de verificação e plano são imutáveis por este painel.
              </p>
            </div>
            {!permissions?.can_edit_church && (
              <span className="text-xs font-mono text-amber-300 border border-amber-500/30 bg-amber-500/10 rounded px-2.5 py-1">
                Somente leitura para seu cargo
              </span>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runMutation(async () => {
                await adminClient.updateChurchProfile(token, churchId, profileForm);
              }, 'Dados institucionais atualizados no PostgreSQL.');
            }}
            className="grid grid-cols-1 md:grid-cols-2 gap-4"
          >
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Nome oficial da igreja
              </label>
              <input
                type="text"
                disabled={!permissions?.can_edit_church}
                value={profileForm.name}
                onChange={(e) => setProfileForm((p) => ({ ...p, name: e.target.value }))}
                className="w-full px-3 py-2 rounded-md bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Denominação / Rede
              </label>
              <input
                type="text"
                disabled={!permissions?.can_edit_church}
                value={profileForm.denomination}
                onChange={(e) => setProfileForm((p) => ({ ...p, denomination: e.target.value }))}
                className="w-full px-3 py-2 rounded-md bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 disabled:opacity-60"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Bio institucional
              </label>
              <textarea
                rows={3}
                disabled={!permissions?.can_edit_church}
                value={profileForm.bio}
                onChange={(e) => setProfileForm((p) => ({ ...p, bio: e.target.value }))}
                className="w-full px-3 py-2 rounded-md bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Cidade</label>
              <input
                type="text"
                disabled={!permissions?.can_edit_church}
                value={profileForm.city}
                onChange={(e) => setProfileForm((p) => ({ ...p, city: e.target.value }))}
                className="w-full px-3 py-2 rounded-md bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">UF</label>
              <input
                type="text"
                maxLength={4}
                disabled={!permissions?.can_edit_church}
                value={profileForm.state_uf}
                onChange={(e) => setProfileForm((p) => ({ ...p, state_uf: e.target.value }))}
                className="w-full px-3 py-2 rounded-md bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 disabled:opacity-60"
              />
            </div>

            <div className="md:col-span-2 flex items-center justify-between pt-2 border-t border-slate-800/80">
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!permissions?.can_edit_church}
                  checked={profileForm.accepting_memberships}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, accepting_memberships: e.target.checked }))
                  }
                  className="rounded border-slate-700 bg-[#0B0F17]"
                />
                <span>Aceitar novas solicitações de vínculo pelo app Expo</span>
              </label>

              {permissions?.can_edit_church && (
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-slate-950 transition-colors cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Salvar Perfil da Igreja</span>
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* TAB 2: Memberships & Immediate Revocation (ADR-002) */}
      {activeTab === 'memberships' && (
        <div className="border border-slate-800 rounded-lg bg-[#111622] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Solicitações e Vínculos Institucionais (ADR-002)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Aprovação manual ou revogação imediata verificada em tempo real no PostgreSQL/RLS.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0F1420] text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-5 font-medium">Pessoa</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Solicitado em</th>
                  <th className="py-3 px-5 font-medium text-right">Decisão / Revogação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-xs">
                {memberships.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 px-5 text-slate-400">
                      Nenhum registro de vínculo visível para o seu nível de permissão.
                    </td>
                  </tr>
                ) : (
                  memberships.map((m) => {
                    const badge = MEMBERSHIP_STATUS_LABELS[m.status] ?? {
                      label: m.status,
                      style: 'border-slate-700 bg-slate-800 text-slate-300',
                    };
                    return (
                      <tr key={m.id} className="hover:bg-slate-900/40">
                        <td className="py-3 px-5">
                          <div className="font-medium text-slate-100">{m.display_name}</div>
                          {m.public_bio && (
                            <div className="text-[11px] text-slate-400 truncate max-w-md">
                              {m.public_bio}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span className={`rounded px-2 py-0.5 text-[11px] border ${badge.style}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-400">
                          {new Date(m.requested_at).toLocaleDateString('pt-BR')}
                        </td>
                        <td className="py-3 px-5 text-right">
                          {permissions?.can_manage_memberships ? (
                            <div className="inline-flex items-center gap-2">
                              {m.status === 'pending' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void runMutation(
                                        () =>
                                          adminClient.decideMembership(
                                            token,
                                            churchId,
                                            m.id,
                                            'active',
                                          ),
                                        `Vínculo de ${m.display_name} aprovado manualmente.`,
                                      )
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/30 cursor-pointer"
                                  >
                                    <UserCheck className="w-3.5 h-3.5" />
                                    <span>Aprovar</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void runMutation(
                                        () =>
                                          adminClient.decideMembership(
                                            token,
                                            churchId,
                                            m.id,
                                            'rejected',
                                          ),
                                        `Solicitação de ${m.display_name} recusada.`,
                                      )
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 border border-slate-700 text-slate-300 hover:bg-slate-700 cursor-pointer"
                                  >
                                    <UserX className="w-3.5 h-3.5" />
                                    <span>Recusar</span>
                                  </button>
                                </>
                              )}
                              {m.status === 'active' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runMutation(
                                      () =>
                                        adminClient.revokeMembershipOrRole(token, churchId, m.id, {
                                          reason: 'revogado_painel_igreja',
                                        }),
                                      `Vínculo de ${m.display_name} revogado em tempo real (ADR-002).`,
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-950/60 border border-rose-500/40 text-rose-300 hover:bg-rose-900/60 cursor-pointer"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                  <span>Revogar Vínculo Agora</span>
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-500">Sem permissão</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: 14-Link Governance */}
      {activeTab === 'governance' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Units */}
            <div className="border border-slate-800 rounded-lg bg-[#111622] p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-100">Unidades / Campus</h3>
              <ul className="divide-y divide-slate-800/70 text-xs">
                {units.map((u) => (
                  <li key={u.id} className="py-2.5 flex items-center justify-between">
                    <span className="text-slate-200 font-medium">{u.name}</span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {u.is_headquarters ? 'Sede' : 'Unidade'}
                    </span>
                  </li>
                ))}
              </ul>
              {permissions?.can_administer_roles && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runMutation(async () => {
                      await adminClient.createUnit(token, churchId, {
                        name: newUnitName,
                        is_headquarters: newUnitHq,
                      });
                      setNewUnitName('');
                      setNewUnitHq(false);
                    }, 'Unidade cadastrada na igreja.');
                  }}
                  className="pt-3 border-t border-slate-800/80 flex items-center gap-2"
                >
                  <input
                    type="text"
                    required
                    placeholder="Nova unidade (ex: Campus Norte)"
                    value={newUnitName}
                    onChange={(e) => setNewUnitName(e.target.value)}
                    className="flex-1 px-3 py-1.5 rounded bg-[#0B0F17] border border-slate-700 text-xs text-slate-100"
                  />
                  <label className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={newUnitHq}
                      onChange={(e) => setNewUnitHq(e.target.checked)}
                    />
                    Sede
                  </label>
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-slate-950 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </form>
              )}
            </div>

            {/* Ministries */}
            <div className="border border-slate-800 rounded-lg bg-[#111622] p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-100">Ministérios e Equipes</h3>
              <ul className="divide-y divide-slate-800/70 text-xs">
                {ministries.map((m) => (
                  <li key={m.id} className="py-2.5 flex items-center justify-between">
                    <span className="text-slate-200 font-medium">{m.name}</span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {units.find((u) => u.id === m.unit_id)?.name ?? 'Geral'}
                    </span>
                  </li>
                ))}
              </ul>
              {permissions?.can_administer_roles && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runMutation(async () => {
                      await adminClient.createMinistry(token, churchId, {
                        name: newMinistryName,
                        unit_id: newMinistryUnitId || null,
                      });
                      setNewMinistryName('');
                    }, 'Ministério criado.');
                  }}
                  className="pt-3 border-t border-slate-800/80 flex items-center gap-2"
                >
                  <input
                    type="text"
                    required
                    placeholder="Novo ministério"
                    value={newMinistryName}
                    onChange={(e) => setNewMinistryName(e.target.value)}
                    className="flex-1 px-3 py-1.5 rounded bg-[#0B0F17] border border-slate-700 text-xs text-slate-100"
                  />
                  <select
                    value={newMinistryUnitId}
                    onChange={(e) => setNewMinistryUnitId(e.target.value)}
                    className="px-2 py-1.5 rounded bg-[#0B0F17] border border-slate-700 text-xs text-slate-200"
                  >
                    <option value="">Sem unidade</option>
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-slate-950 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Roles + Permissions */}
          <div className="border border-slate-800 rounded-lg bg-[#111622] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-100">
              Cargos e Matriz de Permissões (Elo 6 a Elo 12)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {roles.map((role) => {
                const perms = rolePermissions.filter((p) => p.role_id === role.id);
                return (
                  <div key={role.id} className="border border-slate-800 rounded bg-[#0B0F17] p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-100">{role.name}</span>
                      <span className="font-mono text-[11px] text-slate-400">{role.code}</span>
                    </div>
                    <div className="mt-2 space-y-1">
                      {perms.length === 0 ? (
                        <p className="text-[11px] text-slate-500">Sem regras granulares listadas.</p>
                      ) : (
                        perms.map((p) => (
                          <div key={p.id} className="font-mono text-[11px] text-slate-300">
                            {p.resource_code} · {p.action_code} ·{' '}
                            <span className="text-amber-300">{p.allowed_data_tier}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {permissions?.can_administer_roles && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runMutation(async () => {
                    await adminClient.createRole(token, churchId, newRole);
                    setNewRole((prev) => ({ ...prev, code: '', name: '' }));
                  }, 'Cargo e permissão cadastrados na cadeia de 14 elos.');
                }}
                className="pt-4 border-t border-slate-800 grid grid-cols-1 md:grid-cols-6 gap-2 items-center"
              >
                <input
                  type="text"
                  required
                  placeholder="Código (ex: secretario)"
                  value={newRole.code}
                  onChange={(e) => setNewRole((p) => ({ ...p, code: e.target.value }))}
                  className="px-3 py-1.5 rounded bg-[#0B0F17] border border-slate-700 text-xs text-slate-100"
                />
                <input
                  type="text"
                  required
                  placeholder="Nome do cargo"
                  value={newRole.name}
                  onChange={(e) => setNewRole((p) => ({ ...p, name: e.target.value }))}
                  className="px-3 py-1.5 rounded bg-[#0B0F17] border border-slate-700 text-xs text-slate-100"
                />
                <select
                  value={newRole.resource_code}
                  onChange={(e) => setNewRole((p) => ({ ...p, resource_code: e.target.value }))}
                  className="px-2 py-1.5 rounded bg-[#0B0F17] border border-slate-700 text-xs text-slate-200"
                >
                  <option value="prayer_requests">prayer_requests</option>
                  <option value="church_contents">church_contents</option>
                  <option value="church_memberships">church_memberships</option>
                  <option value="churches">churches</option>
                </select>
                <select
                  value={newRole.action_code}
                  onChange={(e) => setNewRole((p) => ({ ...p, action_code: e.target.value }))}
                  className="px-2 py-1.5 rounded bg-[#0B0F17] border border-slate-700 text-xs text-slate-200"
                >
                  <option value="read">read</option>
                  <option value="create">create</option>
                  <option value="edit">edit</option>
                  <option value="respond">respond</option>
                  <option value="approve">approve</option>
                </select>
                <select
                  value={newRole.allowed_data_tier}
                  onChange={(e) =>
                    setNewRole((p) => ({ ...p, allowed_data_tier: e.target.value }))
                  }
                  className="px-2 py-1.5 rounded bg-[#0B0F17] border border-slate-700 text-xs text-slate-200"
                >
                  <option value="authorized_team">authorized_team</option>
                  <option value="pastoral_only">pastoral_only</option>
                  <option value="institutional_admin">institutional_admin</option>
                </select>
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-slate-950 cursor-pointer"
                >
                  Criar Cargo
                </button>
              </form>
            )}
          </div>

          {/* Role Assignments + Single-Role Instant Revocation */}
          <div className="border border-slate-800 rounded-lg bg-[#111622] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-100">
              Atribuições Temporais de Cargo (Elo 10 · Vigência & Revogação)
            </h3>
            <div className="space-y-2 text-xs">
              {assignments.map((a) => (
                <div
                  key={a.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded border border-slate-800 bg-[#0B0F17]"
                >
                  <div>
                    <span className="font-medium text-slate-100">{a.member_name}</span>
                    <span className="mx-2 text-slate-600">·</span>
                    <span className="text-amber-300">{a.role_name}</span>
                    <span className="ml-2 font-mono text-[11px] text-slate-400">
                      [{a.scope_type} / {a.context_type}]
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    {a.revoked_at ? (
                      <span className="text-[11px] font-mono text-rose-400">
                        Revogado em {new Date(a.revoked_at).toLocaleDateString('pt-BR')}
                      </span>
                    ) : (
                      permissions?.can_administer_roles && (
                        <button
                          type="button"
                          onClick={() =>
                            void runMutation(
                              () =>
                                adminClient.revokeMembershipOrRole(
                                  token,
                                  churchId,
                                  a.membership_id,
                                  { role_id: a.role_id, reason: 'revogacao_cargo_especifico' },
                                ),
                              `Cargo ${a.role_name} revogado para ${a.member_name}.`,
                            )
                          }
                          className="px-2.5 py-1 rounded border border-rose-500/40 text-rose-300 hover:bg-rose-950/60 cursor-pointer"
                        >
                          Revogar Cargo
                        </button>
                      )
                    )}
                  </div>
                </div>
              ))}
            </div>

            {permissions?.can_administer_roles && activeMembers.length > 0 && roles.length > 0 && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runMutation(async () => {
                    await adminClient.createAssignment(token, churchId, {
                      membership_id: newAssignment.membership_id || activeMembers[0].id,
                      role_id: newAssignment.role_id || roles[0].id,
                      unit_id: newAssignment.unit_id || null,
                      ministry_id: newAssignment.ministry_id || null,
                      scope_type: newAssignment.scope_type,
                      context_type: newAssignment.context_type,
                    });
                  }, 'Atribuição de cargo gravada com vigência em tempo real.');
                }}
                className="pt-4 border-t border-slate-800 grid grid-cols-1 md:grid-cols-5 gap-2"
              >
                <select
                  value={newAssignment.membership_id || activeMembers[0].id}
                  onChange={(e) =>
                    setNewAssignment((p) => ({ ...p, membership_id: e.target.value }))
                  }
                  className="px-2 py-1.5 rounded bg-[#0B0F17] border border-slate-700 text-xs text-slate-200"
                >
                  {activeMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.display_name}
                    </option>
                  ))}
                </select>
                <select
                  value={newAssignment.role_id || roles[0].id}
                  onChange={(e) => setNewAssignment((p) => ({ ...p, role_id: e.target.value }))}
                  className="px-2 py-1.5 rounded bg-[#0B0F17] border border-slate-700 text-xs text-slate-200"
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
                <select
                  value={newAssignment.ministry_id}
                  onChange={(e) =>
                    setNewAssignment((p) => ({ ...p, ministry_id: e.target.value }))
                  }
                  className="px-2 py-1.5 rounded bg-[#0B0F17] border border-slate-700 text-xs text-slate-200"
                >
                  <option value="">Sem ministério</option>
                  {ministries.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <select
                  value={newAssignment.scope_type}
                  onChange={(e) =>
                    setNewAssignment((p) => ({ ...p, scope_type: e.target.value }))
                  }
                  className="px-2 py-1.5 rounded bg-[#0B0F17] border border-slate-700 text-xs text-slate-200"
                >
                  <option value="church">church</option>
                  <option value="unit">unit</option>
                  <option value="ministry">ministry</option>
                  <option value="team">team</option>
                </select>
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-slate-950 cursor-pointer"
                >
                  Atribuir Cargo
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Strictly Non-Video Contents */}
      {activeTab === 'contents' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 border border-slate-800 rounded-lg bg-[#111622] p-5 space-y-4">
            <div className="border-b border-slate-800 pb-3">
              <h3 className="text-sm font-semibold text-slate-100">
                Publicações Institucionais Não-Vídeo
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Permitidos na Etapa 2: <span className="font-mono text-slate-300">text · notice · photo · gallery</span>. Upload e streaming de vídeo permanecem bloqueados até a Etapa 4 (D-05/PF-01).
              </p>
            </div>
            <div className="space-y-3">
              {contents.length === 0 ? (
                <p className="text-xs text-slate-400">Nenhum conteúdo publicado até o momento.</p>
              ) : (
                contents.map((item) => (
                  <article
                    key={item.id}
                    className="border border-slate-800 rounded-md bg-[#0B0F17] p-4 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-semibold text-slate-100">{item.title}</h4>
                      <span className="rounded px-2 py-0.5 text-[11px] font-mono border border-slate-700 text-amber-300">
                        {CONTENT_TYPE_LABELS[item.content_type] ?? item.content_type}
                      </span>
                    </div>
                    {item.body && <p className="text-xs text-slate-300 leading-relaxed">{item.body}</p>}
                    <div className="text-[11px] font-mono text-slate-500 pt-1">
                      Autor: {item.author_name} ·{' '}
                      {new Date(item.created_at).toLocaleDateString('pt-BR')}
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>

          <div className="border border-slate-800 rounded-lg bg-[#111622] p-5 space-y-4 h-fit">
            <h3 className="text-sm font-semibold text-slate-100">Nova Publicação</h3>
            {permissions?.can_manage_contents ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runMutation(async () => {
                    await adminClient.createContent(token, churchId, {
                      content_type: newContent.content_type,
                      title: newContent.title,
                      body: newContent.body,
                      unit_id: newContent.unit_id || null,
                      ministry_id: newContent.ministry_id || null,
                    });
                    setNewContent((p) => ({ ...p, title: '', body: '' }));
                  }, 'Conteúdo não-vídeo publicado.');
                }}
                className="space-y-3"
              >
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Tipo permitido (Etapa 2)</label>
                  <select
                    value={newContent.content_type}
                    onChange={(e) =>
                      setNewContent((p) => ({
                        ...p,
                        content_type: e.target.value as 'text' | 'notice' | 'photo' | 'gallery',
                      }))
                    }
                    className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-slate-700 text-xs text-slate-100"
                  >
                    <option value="notice">Aviso Oficial (notice)</option>
                    <option value="text">Texto Pastoral (text)</option>
                    <option value="photo">Foto (photo)</option>
                    <option value="gallery">Galeria (gallery)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">Título</label>
                  <input
                    type="text"
                    required
                    value={newContent.title}
                    onChange={(e) => setNewContent((p) => ({ ...p, title: e.target.value }))}
                    className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-slate-700 text-xs text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">Conteúdo</label>
                  <textarea
                    rows={4}
                    required
                    value={newContent.body}
                    onChange={(e) => setNewContent((p) => ({ ...p, body: e.target.value }))}
                    className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-slate-700 text-xs text-slate-100"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full px-4 py-2 rounded bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-slate-950 cursor-pointer"
                >
                  Publicar Conteúdo Não-Vídeo
                </button>
              </form>
            ) : (
              <p className="text-xs text-slate-400">
                Seu cargo não possui permissão <span className="font-mono">church_contents:create</span>.
              </p>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: Prayer Requests (RLS Pastoral-Only Protection) */}
      {activeTab === 'prayers' && (
        <div className="border border-slate-800 rounded-lg bg-[#111622] p-5 space-y-4">
          <div className="border-b border-slate-800 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Pedidos de Oração Autorizados por RLS
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Pedidos <span className="font-mono text-slate-300">pastoral_only</span> permanecem invisíveis para líderes ministeriais sem nível pastoral no PostgreSQL.
              </p>
            </div>
            <span className="text-[11px] font-mono border border-slate-700 rounded px-2.5 py-1 text-slate-300">
              {permissions?.can_read_pastoral_prayers
                ? 'Escopo: pastoral_only + equipe'
                : 'Escopo: apenas equipe autorizada'}
            </span>
          </div>

          <div className="space-y-3">
            {prayers.length === 0 ? (
              <p className="text-xs text-slate-400">
                Nenhum pedido de oração visível para o seu nível de permissão atual.
              </p>
            ) : (
              prayers.map((pr) => {
                const resps = prayerResponses.filter((r) => r.prayer_request_id === pr.id);
                return (
                  <div
                    key={pr.id}
                    className="border border-slate-800 rounded-md bg-[#0B0F17] p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h4 className="text-sm font-semibold text-slate-100">{pr.title}</h4>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Solicitante: {pr.requester_name} ·{' '}
                          {new Date(pr.created_at).toLocaleDateString('pt-BR')}
                        </p>
                      </div>
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-mono border ${
                          pr.visibility_level === 'pastoral_only'
                            ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                            : 'border-slate-700 bg-slate-900 text-slate-300'
                        }`}
                      >
                        {pr.visibility_level}
                      </span>
                    </div>

                    <p className="text-xs text-slate-200 leading-relaxed">{pr.body}</p>

                    {resps.length > 0 && (
                      <div className="border-t border-slate-800/80 pt-2.5 space-y-1.5">
                        {resps.map((r) => (
                          <div key={r.id} className="text-xs text-emerald-200/90">
                            <span className="font-medium text-emerald-400">
                              {r.responder_name}:
                            </span>{' '}
                            {r.response_text}
                          </div>
                        ))}
                      </div>
                    )}

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const txt = replyDrafts[pr.id] ?? '';
                        if (!txt.trim()) return;
                        void runMutation(async () => {
                          await adminClient.respondPrayer(token, churchId, pr.id, txt);
                          setReplyDrafts((prev) => ({ ...prev, [pr.id]: '' }));
                        }, 'Resposta pastoral registrada.');
                      }}
                      className="flex items-center gap-2 pt-1"
                    >
                      <input
                        type="text"
                        placeholder="Registrar acompanhamento / resposta pastoral..."
                        value={replyDrafts[pr.id] ?? ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [pr.id]: e.target.value }))
                        }
                        className="flex-1 px-3 py-1.5 rounded bg-[#111622] border border-slate-700 text-xs text-slate-100"
                      />
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-slate-950 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Responder</span>
                      </button>
                    </form>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 6: QR Code & Institutional Invites (D2B-04, D2B-07, D2B-09) */}
      {activeTab === 'invites' && (
        <div className="space-y-6">
          <div className="border border-slate-800 rounded-lg bg-[#111622] p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  QR Code Institucional e Convite de Ingresso (D2B-04 · D2B-07 · D2B-09)
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  O QR Code usa o ID imutável da igreja (<span className="font-mono">/i/&lt;uuid&gt;#c=...</span>), nunca depende do slug público e cria somente vínculo básico sem cargos.
                </p>
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-300 space-y-0.5 md:text-right">
                <div>Verificação: {church.verification_status}</div>
                <div>
                  Nível 1 (accepting_memberships):{' '}
                  {church.accepting_memberships ? 'ativo' : 'suspenso'}
                </div>
              </div>
            </div>

            {church.verification_status !== 'verified' ? (
              <div className="border border-amber-500/30 rounded-md bg-amber-950/20 p-5 space-y-2">
                <p className="text-sm font-semibold text-amber-200">
                  Geração e ativação de QR Code bloqueadas (D2B-07)
                </p>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Cadastro não equivale a reconhecimento institucional. Somente igrejas com{' '}
                  <span className="font-mono">verification_status = &apos;verified&apos;</span> pelo Painel Soberano podem ativar, gerar ou compartilhar QR Code oficial.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {(() => {
                  const activeInvite = invites.find((i) => i.status === 'active') ?? null;
                  const pausedInvite = invites.find((i) => i.status === 'paused') ?? null;
                  const currentInvite = activeInvite ?? pausedInvite;
                  const sessionQr =
                    activeQrSession?.churchId === churchId && activeInvite ? activeQrSession : null;

                  const triggerInviteAction = async (
                    action: 'activate' | 'pause' | 'resume' | 'rotate' | 'revoke',
                  ) => {
                    setInviteActionBusy(true);
                    setErrorMsg(null);
                    setFeedbackMsg(null);
                    try {
                      const publicOrigin =
                        typeof window !== 'undefined' ? window.location.origin : undefined;
                      const res = await adminClient.manageChurchInvite(token, churchId, action, {
                        confirmManager: action === 'activate' || action === 'rotate' ? confirmManagerInvite : undefined,
                        publicOrigin,
                      });
                      if ((action === 'activate' || action === 'rotate') && res.joinPath && res.qrAssets) {
                        setActiveQrSession({
                          churchId,
                          joinPath: res.joinPath,
                          qrAssets: res.qrAssets,
                        });
                        setConfirmManagerInvite(false);
                      } else if (action === 'pause' || action === 'revoke') {
                        setActiveQrSession(null);
                      }
                      const labels: Record<typeof action, string> = {
                        activate: 'QR Code institucional ativado com sucesso (hash armazenado sem texto puro).',
                        pause: 'Convite pausado (Nível 2). A página pública da igreja permanece inalterada.',
                        resume: 'Convite reativado com sucesso.',
                        rotate: 'Código rotacionado: o QR anterior foi imediatamente invalidado.',
                        revoke: 'Convite revogado permanentemente.',
                      };
                      setFeedbackMsg(labels[action]);
                      await loadChurchWorkspace();
                    } catch (err) {
                      if (
                        err instanceof AdminApiError &&
                        err.code === 'FORBIDDEN_CHURCH_CONTEXT_OR_REVOKED'
                      ) {
                        await onContextInvalidated();
                      }
                      setErrorMsg(
                        err instanceof AdminApiError
                          ? err.message
                          : 'Erro ao gerenciar convite da igreja.',
                      );
                    } finally {
                      setInviteActionBusy(false);
                    }
                  };

                  const handleDownload = async (format: 'svg' | 'png') => {
                    if (!sessionQr) return;
                    setInviteActionBusy(true);
                    setErrorMsg(null);
                    try {
                      const publicOrigin =
                        typeof window !== 'undefined' ? window.location.origin : undefined;
                      const { blob, filename } = await adminClient.downloadChurchQrBlob(
                        token,
                        churchId,
                        sessionQr.joinPath,
                        format,
                        publicOrigin,
                      );
                      const objectUrl = URL.createObjectURL(blob);
                      const anchor = document.createElement('a');
                      anchor.href = objectUrl;
                      anchor.download = filename;
                      document.body.appendChild(anchor);
                      anchor.click();
                      anchor.remove();
                      URL.revokeObjectURL(objectUrl);
                      setFeedbackMsg(`Arquivo ${filename} baixado com segurança.`);
                    } catch (err) {
                      setErrorMsg(
                        err instanceof AdminApiError
                          ? err.message
                          : 'Erro ao gerar download do QR Code.',
                      );
                    } finally {
                      setInviteActionBusy(false);
                    }
                  };

                  const handleCopyUrl = async () => {
                    if (!sessionQr) return;
                    try {
                      await navigator.clipboard.writeText(sessionQr.qrAssets.joinUrl);
                      setFeedbackMsg('Endereço oficial de convite copiado para a área de transferência.');
                    } catch {
                      setErrorMsg('Não foi possível acessar a área de transferência do navegador.');
                    }
                  };

                  const handleShare = async () => {
                    if (!sessionQr) return;
                    const shareUrl = sessionQr.qrAssets.joinUrl;
                    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                      try {
                        await navigator.share({
                          title: `Convite — ${church.name}`,
                          text: `Acesse o convite institucional de ${church.name} no ARKA EX:`,
                          url: shareUrl,
                        });
                        setFeedbackMsg('Endereço oficial de convite compartilhado.');
                        return;
                      } catch {
                        // Fall back cleanly to clipboard copy when share sheet is canceled or unavailable
                      }
                    }
                    await handleCopyUrl();
                  };

                  return (
                    <>
                      {/* Control block */}
                      {!permissions?.can_edit_church ? (
                        <div className="border border-slate-800 rounded bg-[#0B0F17] p-4 text-xs text-slate-400">
                          Seu cargo atual não possui permissão <span className="font-mono">churches:manage_church</span> nos 14 elos para gerenciar convites/QR.
                        </div>
                      ) : (
                        <div className="border border-slate-800 rounded-md bg-[#0B0F17] p-5 space-y-4">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="text-xs text-slate-300 space-y-1">
                              <div className="font-semibold text-slate-100">
                                Estado Atual (Nível 2 — Convite Específico)
                              </div>
                              {currentInvite ? (
                                <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                                  Prefixo: {currentInvite.tokenPrefix} · Status:{' '}
                                  <span
                                    className={
                                      currentInvite.status === 'active'
                                        ? 'text-emerald-300'
                                        : 'text-amber-300'
                                    }
                                  >
                                    {currentInvite.status}
                                  </span>{' '}
                                  · Confirmado em{' '}
                                  {new Date(currentInvite.confirmedByManagerAt).toLocaleDateString('pt-BR')}
                                </div>
                              ) : (
                                <div className="text-slate-400">
                                  Nenhum convite institucional ativo ou pausado no momento.
                                </div>
                              )}
                            </div>
                          </div>

                          <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer border border-slate-800 rounded p-3 bg-[#111622]">
                            <input
                              type="checkbox"
                              checked={confirmManagerInvite}
                              onChange={(e) => setConfirmManagerInvite(e.target.checked)}
                              className="mt-0.5 rounded border-slate-700 bg-[#0B0F17]"
                            />
                            <span>
                              Confirmo expressamente, como gestor autorizado da igreja, a emissão ou rotação do código de convite QR (cria apenas vínculo básico sem cargos).
                            </span>
                          </label>

                          <div className="flex flex-wrap items-center gap-2.5">
                            {!currentInvite && (
                              <button
                                type="button"
                                disabled={!confirmManagerInvite || inviteActionBusy}
                                onClick={() => void triggerInviteAction('activate')}
                                className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-xs font-semibold text-slate-950 transition-colors cursor-pointer"
                              >
                                <QrCode className="w-4 h-4" />
                                <span>Ativar QR Code Institucional</span>
                              </button>
                            )}

                            {activeInvite && (
                              <button
                                type="button"
                                disabled={inviteActionBusy}
                                onClick={() => void triggerInviteAction('pause')}
                                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-xs font-medium text-amber-200 transition-colors cursor-pointer"
                              >
                                <PauseCircle className="w-4 h-4" />
                                <span>Pausar Convite</span>
                              </button>
                            )}

                            {pausedInvite && (
                              <button
                                type="button"
                                disabled={inviteActionBusy}
                                onClick={() => void triggerInviteAction('resume')}
                                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-xs font-medium text-emerald-200 transition-colors cursor-pointer"
                              >
                                <PlayCircle className="w-4 h-4" />
                                <span>Reativar Convite</span>
                              </button>
                            )}

                            {currentInvite && (
                              <>
                                <button
                                  type="button"
                                  disabled={!confirmManagerInvite || inviteActionBusy}
                                  onClick={() => void triggerInviteAction('rotate')}
                                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md border border-slate-700 bg-slate-800/80 hover:bg-slate-700 disabled:opacity-50 text-xs font-medium text-slate-100 transition-colors cursor-pointer"
                                >
                                  <RefreshCw className="w-4 h-4" />
                                  <span>Rotacionar Código</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={inviteActionBusy}
                                  onClick={() => void triggerInviteAction('revoke')}
                                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md border border-rose-500/40 bg-rose-950/50 hover:bg-rose-900/60 text-xs font-medium text-rose-200 transition-colors cursor-pointer"
                                >
                                  <XCircle className="w-4 h-4" />
                                  <span>Revogar</span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Active QR Preview & Download/Share */}
                      {sessionQr ? (
                        <div className="border border-slate-800 rounded-md bg-[#0B0F17] p-5 grid grid-cols-1 md:grid-cols-[240px_1fr] gap-6 items-start">
                          <div className="bg-white p-3 rounded border border-slate-300 flex items-center justify-center">
                            <img
                              src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(sessionQr.qrAssets.svg)}`}
                              alt={`QR Code institucional de ${church.name}`}
                              referrerPolicy="no-referrer"
                              className="w-52 h-52 object-contain"
                            />
                          </div>

                          <div className="space-y-4">
                            <div>
                              <h4 className="text-sm font-semibold text-slate-100">
                                QR Code Pronto para Impressão e Compartilhamento
                              </h4>
                              <p className="text-xs text-slate-400 mt-1">
                                Este endereço e os arquivos abaixo ficam mantidos somente na memória desta sessão e nunca são gravados em disco ou localStorage.
                              </p>
                            </div>

                            <div className="border border-slate-800 rounded bg-[#111622] px-3 py-2 font-mono text-xs text-slate-200 break-all">
                              {sessionQr.qrAssets.joinUrl}
                            </div>

                            <div className="flex flex-wrap gap-2.5">
                              <button
                                type="button"
                                disabled={inviteActionBusy}
                                onClick={() => void handleDownload('svg')}
                                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-slate-950 cursor-pointer"
                              >
                                <Download className="w-4 h-4" />
                                <span>Baixar SVG Vetorial</span>
                              </button>
                              <button
                                type="button"
                                disabled={inviteActionBusy}
                                onClick={() => void handleDownload('png')}
                                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-100 cursor-pointer"
                              >
                                <Download className="w-4 h-4" />
                                <span>Baixar PNG 1024×1024</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleCopyUrl()}
                                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md border border-slate-700 bg-[#111622] hover:bg-slate-800 text-xs font-medium text-slate-200 cursor-pointer"
                              >
                                <Copy className="w-4 h-4" />
                                <span>Copiar endereço de convite da igreja</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleShare()}
                                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md border border-slate-700 bg-[#111622] hover:bg-slate-800 text-xs font-medium text-slate-200 cursor-pointer"
                              >
                                <Share2 className="w-4 h-4" />
                                <span>Compartilhar</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : activeInvite ? (
                        <div className="border border-slate-800 rounded-md bg-[#0B0F17] p-4 text-xs text-slate-300 leading-relaxed">
                          Existe um convite ativo (<span className="font-mono">{activeInvite.tokenPrefix}</span>), mas por segurança o segredo bruto não é armazenado nem reexibido após fechar ou recarregar a sessão. Caso precise de um novo arquivo SVG/PNG para impressão, marque a confirmação acima e clique em <strong>Rotacionar Código</strong>.
                        </div>
                      ) : null}

                      {/* Audit history list without secrets */}
                      <div className="border-t border-slate-800/80 pt-4 space-y-2">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Histórico de Convites (somente metadados seguros)
                        </h4>
                        {invites.length === 0 ? (
                          <p className="text-xs text-slate-500">
                            Nenhum registro de convite emitido até o momento.
                          </p>
                        ) : (
                          <div className="divide-y divide-slate-800/70 border border-slate-800 rounded bg-[#0B0F17] text-xs">
                            {invites.map((inv) => (
                              <div
                                key={inv.id}
                                className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums"
                              >
                                <span className="text-slate-200">{inv.tokenPrefix}</span>
                                <span className="text-slate-400">
                                  {inv.status} · criado em{' '}
                                  {new Date(inv.createdAt).toLocaleDateString('pt-BR')}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  );
                })()}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
