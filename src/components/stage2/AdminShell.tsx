import React, { useState } from 'react';
import {
  ShieldCheck,
  Building2,
  Users,
  Shield,
  FileText,
  HeartHandshake,
  Crown,
  Building,
  Mic2,
  Scale,
  ScrollText,
  LogOut,
  Lock,
  QrCode,
} from 'lucide-react';
import type { AdminSession } from '../../types/stage2';
import { ChurchAdminPanel, type ChurchTabId } from './ChurchAdminPanel';
import { SovereignAdminPanel, type SovereignTabId } from './SovereignAdminPanel';

export type ActiveWorkspaceSurface = 'church' | 'sovereign';

interface AdminShellProps {
  token: string;
  session: AdminSession;
  initialSurface?: ActiveWorkspaceSurface;
  onRefreshSession: (nextToken?: string) => Promise<void>;
  onSignOut: () => void;
}

export const AdminShell: React.FC<AdminShellProps> = ({
  token,
  session,
  initialSurface,
  onRefreshSession,
  onSignOut,
}) => {
  const defaultSurface: ActiveWorkspaceSurface =
    initialSurface ??
    (session.isSovereignAdmin && session.churches.length === 0 ? 'sovereign' : 'church');

  const [surface, setSurface] = useState<ActiveWorkspaceSurface>(defaultSurface);
  const [selectedChurchId, setSelectedChurchId] = useState<string>(
    session.churches[0]?.id ?? '',
  );
  const [churchTab, setChurchTab] = useState<ChurchTabId>('profile');
  const [sovereignTab, setSovereignTab] = useState<SovereignTabId>('counters');

  const activeChurchId = session.churches.some((c) => c.id === selectedChurchId)
    ? selectedChurchId
    : (session.churches[0]?.id ?? '');

  const churchNav: Array<{ id: ChurchTabId; label: string; icon: React.ReactNode }> = [
    { id: 'profile', label: 'Bio & Perfil', icon: <Building2 className="w-4 h-4" /> },
    { id: 'memberships', label: 'Vínculos & Revogação', icon: <Users className="w-4 h-4" /> },
    { id: 'governance', label: 'Governança 14 Elos', icon: <Shield className="w-4 h-4" /> },
    { id: 'contents', label: 'Conteúdos Não-Vídeo', icon: <FileText className="w-4 h-4" /> },
    { id: 'prayers', label: 'Pedidos de Oração', icon: <HeartHandshake className="w-4 h-4" /> },
    { id: 'invites', label: 'QR Code & Convites', icon: <QrCode className="w-4 h-4" /> },
  ];

  const sovereignNav: Array<{ id: SovereignTabId; label: string; icon: React.ReactNode }> = [
    { id: 'counters', label: 'Contadores (ADR-004)', icon: <ShieldCheck className="w-4 h-4" /> },
    { id: 'churches', label: 'Verificação de Igrejas', icon: <Building className="w-4 h-4" /> },
    { id: 'artists', label: 'Artistas (OBS-10)', icon: <Mic2 className="w-4 h-4" /> },
    { id: 'moderation', label: 'Moderação (ADR-003)', icon: <Scale className="w-4 h-4" /> },
    { id: 'audit', label: 'Logs de Segurança', icon: <ScrollText className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100 flex flex-col lg:flex-row">
      {/* Fixed 260px Institutional Sidebar */}
      <aside className="w-full lg:w-[260px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800/80 bg-[#0F1420] flex flex-col justify-between">
        <div className="p-4 space-y-6">
          <div className="flex items-center gap-3 px-2 py-1">
            <div className="w-8 h-8 rounded-md bg-amber-600/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-semibold tracking-tight text-slate-100">ARKA EX</div>
              <div className="text-[11px] font-mono text-slate-400">Admin Web · Etapa 2</div>
            </div>
          </div>

          {/* Surface Switcher */}
          <div className="space-y-1">
            <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Painéis Administrativos
            </p>
            {session.churches.length > 0 && (
              <button
                type="button"
                onClick={() => setSurface('church')}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  surface === 'church'
                    ? 'bg-amber-500/15 border border-amber-500/40 text-amber-200'
                    : 'text-slate-300 hover:bg-slate-900 border border-transparent'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <Building2 className="w-4 h-4" />
                  <span>Painel da Igreja</span>
                </span>
              </button>
            )}

            {session.isSovereignAdmin && (
              <button
                type="button"
                onClick={() => setSurface('sovereign')}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  surface === 'sovereign'
                    ? 'bg-amber-500/15 border border-amber-500/40 text-amber-200'
                    : 'text-slate-300 hover:bg-slate-900 border border-transparent'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <Crown className="w-4 h-4" />
                  <span>Painel Soberano</span>
                </span>
                <span className="font-mono text-[10px] text-slate-400">{session.aal}</span>
              </button>
            )}
          </div>

          {/* Church Selector (ADR-002 Context Switching) */}
          {surface === 'church' && session.churches.length > 0 && (
            <div className="space-y-1.5">
              <label
                htmlFor="church-context-select"
                className="block px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500"
              >
                Contexto da Igreja (ADR-002)
              </label>
              <select
                id="church-context-select"
                value={activeChurchId}
                onChange={(e) => setSelectedChurchId(e.target.value)}
                className="w-full px-3 py-2 rounded-md bg-[#0B0F17] border border-slate-700 text-xs text-slate-100"
              >
                {session.churches.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Contextual Navigation */}
          <nav className="space-y-1">
            <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {surface === 'church' ? 'Gestão da Igreja' : 'Gestão Gospel X'}
            </p>
            {surface === 'church'
              ? churchNav.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setChurchTab(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs transition-colors cursor-pointer ${
                      churchTab === item.id
                        ? 'bg-slate-800/90 text-slate-50 font-medium'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))
              : sovereignNav.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSovereignTab(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs transition-colors cursor-pointer ${
                      sovereignTab === item.id
                        ? 'bg-slate-800/90 text-slate-50 font-medium'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-800/80 space-y-3">
          <div className="px-2">
            <div className="text-xs font-medium text-slate-200 truncate">{session.displayName}</div>
            <div className="text-[11px] font-mono text-slate-400 mt-0.5 flex items-center gap-1.5">
              <Lock className="w-3 h-3 text-amber-400" />
              <span>
                {session.capability} · {session.aal}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-md border border-slate-700 bg-[#0B0F17] hover:bg-slate-800 text-xs text-slate-300 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Encerrar Sessão</span>
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 border-b border-slate-800/80 bg-[#0F1420] px-6 flex items-center justify-between gap-4">
          <div className="text-xs font-medium text-slate-300 truncate">
            {surface === 'sovereign'
              ? 'Superfície Soberana · Gestão Gospel X'
              : `Superfície Institucional · ${
                  session.churches.find((c) => c.id === activeChurchId)?.name ?? 'Sem igreja ativa'
                }`}
          </div>
          <div className="text-[11px] font-mono text-slate-400 hidden sm:block">
            Validação em tempo real no PostgreSQL / RLS 14 Elos
          </div>
        </header>

        <main className="flex-1 p-6 max-w-6xl w-full mx-auto">
          {surface === 'sovereign' && session.isSovereignAdmin ? (
            <SovereignAdminPanel
              token={token}
              aal={session.aal}
              totpEnrolled={session.totpEnrolled}
              activeTab={sovereignTab}
              onSelectTab={setSovereignTab}
              onUpgradedAal2={async (nextToken) => {
                await onRefreshSession(nextToken);
              }}
              onReturnToChurch={
                session.churches.length > 0 ? () => setSurface('church') : undefined
              }
            />
          ) : activeChurchId ? (
            <ChurchAdminPanel
              token={token}
              churchId={activeChurchId}
              activeTab={churchTab}
              onSelectTab={setChurchTab}
              onContextInvalidated={async () => {
                await onRefreshSession();
              }}
            />
          ) : (
            <div className="border border-slate-800 rounded-lg bg-[#111622] p-8 text-sm text-slate-300">
              Nenhum vínculo institucional ativo encontrado para esta conta administrativa.
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
