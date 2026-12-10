'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { purgePwaClientSessionCaches } from '../pwa/PwaRuntimeBar.tsx';

interface MembershipItem {
  id: string;
  church_id: string;
  church_slug: string;
  church_name: string;
  church_denomination: string | null;
  church_city: string | null;
  church_state_uf: string | null;
  verification_status: string;
  accepting_memberships: boolean;
  status: string;
  membership_source: string;
  can_manage_church: boolean;
}

interface FollowedChurchItem {
  follow_id: string;
  church_id: string;
  slug: string;
  name: string;
  denomination: string | null;
  city: string | null;
  state_uf: string | null;
}

interface DirectoryChurchItem {
  id: string;
  slug: string;
  name: string;
  denomination: string | null;
  city: string | null;
  state_uf: string | null;
}

interface ContextContentItem {
  id: string;
  content_type: string;
  title: string;
  body: string | null;
  published_at: string | null;
}

interface PrayerResponseItem {
  id: string;
  response_text: string;
  created_at: string;
  responder_name: string;
}

interface ContextPrayerItem {
  id: string;
  church_id: string;
  visibility_level: string;
  status: string;
  title: string;
  body: string;
  created_at: string;
  is_own: boolean;
  responses: PrayerResponseItem[];
}

interface AccountHubPayload {
  account: {
    id: string;
    displayName: string;
    capability: string;
  };
  activeContextChurchId: string | null;
  memberships: MembershipItem[];
  followedChurches: FollowedChurchItem[];
  verifiedDirectory: DirectoryChurchItem[];
  contextContents: ContextContentItem[];
  contextPrayers: ContextPrayerItem[];
}

const VISIBILITY_LABELS: Record<string, string> = {
  authorized_team: 'Equipe de oração autorizada',
  pastoral_only: 'Somente pastoral',
  church_shared: 'Compartilhado na igreja',
  own_records: 'Registro pessoal',
};

export function MinhaContaClient() {
  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [hub, setHub] = useState<AccountHubPayload | null>(null);
  const [selectedChurchId, setSelectedChurchId] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [prayerTitle, setPrayerTitle] = useState('');
  const [prayerBody, setPrayerBody] = useState('');
  const [prayerVisibility, setPrayerVisibility] = useState('authorized_team');
  const [submittingPrayer, setSubmittingPrayer] = useState(false);
  const [busyFollowId, setBusyFollowId] = useState<string | null>(null);
  const [busyLeaveId, setBusyLeaveId] = useState<string | null>(null);

  const loadHub = useCallback(async (contextChurchId?: string) => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const qs = contextChurchId
        ? `?contextChurchId=${encodeURIComponent(contextChurchId)}`
        : '';
      const res = await fetch(`/api/consumer/account-hub${qs}`, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: contextChurchId ? { 'x-church-context': contextChurchId } : undefined,
      });

      if (res.status === 401) {
        setUnauthenticated(true);
        setHub(null);
        return;
      }

      const data = (await res.json().catch(() => ({}))) as Partial<AccountHubPayload> & {
        error?: string;
        message?: string;
      };

      if (!res.ok) {
        if (res.status === 403 && data.error === 'FORBIDDEN_CHURCH_CONTEXT_OR_REVOKED') {
          setErrorMessage(
            data.message ||
              'Seu vínculo nesta igreja foi revogado ou encerrado. Contexto atualizado em tempo real.',
          );
          if (contextChurchId) {
            const fallbackRes = await fetch('/api/consumer/account-hub', {
              method: 'GET',
              credentials: 'same-origin',
              cache: 'no-store',
            });
            if (fallbackRes.ok) {
              const fallbackData = (await fallbackRes.json()) as AccountHubPayload;
              setHub(fallbackData);
              setSelectedChurchId(fallbackData.activeContextChurchId ?? '');
              setUnauthenticated(false);
              return;
            }
          }
        }
        setErrorMessage(data.message || 'Não foi possível carregar sua conta neste momento.');
        return;
      }

      const payload = data as AccountHubPayload;
      setUnauthenticated(false);
      setHub(payload);
      setSelectedChurchId(payload.activeContextChurchId ?? '');
    } catch {
      setErrorMessage('Falha de conexão ao consultar sua conta.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  const followedIds = useMemo(() => {
    return new Set((hub?.followedChurches ?? []).map((f) => f.church_id));
  }, [hub]);

  const activeMemberships = useMemo(() => {
    return (hub?.memberships ?? []).filter((m) => m.status === 'active');
  }, [hub]);

  const activeChurch = useMemo(() => {
    return activeMemberships.find((m) => m.church_id === selectedChurchId) ?? null;
  }, [activeMemberships, selectedChurchId]);

  async function handleContextChange(nextChurchId: string) {
    setStatusMessage(null);
    setSelectedChurchId(nextChurchId);
    await loadHub(nextChurchId);
  }

  async function handleToggleFollow(churchId: string, currentlyFollowing: boolean) {
    setBusyFollowId(churchId);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = currentlyFollowing
        ? await fetch(`/api/consumer/follows/${encodeURIComponent(churchId)}`, {
            method: 'DELETE',
            credentials: 'same-origin',
          })
        : await fetch('/api/consumer/follows', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ churchId }),
          });
      if (!res.ok) {
        setErrorMessage('Não foi possível atualizar a lista de igrejas seguidas.');
        return;
      }
      setStatusMessage(
        currentlyFollowing
          ? 'Você deixou de seguir esta igreja.'
          : 'Igreja adicionada à sua lista de acompanhamentos.',
      );
      await loadHub(selectedChurchId || undefined);
    } catch {
      setErrorMessage('Erro de comunicação ao atualizar acompanhamento.');
    } finally {
      setBusyFollowId(null);
    }
  }

  async function handleSubmitPrayer(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedChurchId) return;
    setSubmittingPrayer(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const res = await fetch(
        `/api/consumer/churches/${encodeURIComponent(selectedChurchId)}/prayers`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'x-church-context': selectedChurchId,
          },
          body: JSON.stringify({
            title: prayerTitle,
            body: prayerBody,
            visibility_level: prayerVisibility,
          }),
        },
      );
      const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      if (!res.ok) {
        setErrorMessage(
          data.message ||
            'Não foi possível registrar o pedido de oração. Verifique seu vínculo ativo.',
        );
        if (res.status === 403) {
          await loadHub();
        }
        return;
      }
      setPrayerTitle('');
      setPrayerBody('');
      setStatusMessage('Pedido de oração enviado com sigilo institucional (ADR-002).');
      await loadHub(selectedChurchId);
    } catch {
      setErrorMessage('Falha de rede ao enviar pedido de oração.');
    } finally {
      setSubmittingPrayer(false);
    }
  }

  async function handleLeaveChurch(churchId: string) {
    setBusyLeaveId(churchId);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch(
        `/api/consumer/churches/${encodeURIComponent(churchId)}/leave`,
        {
          method: 'POST',
          credentials: 'same-origin',
        },
      );
      if (!res.ok) {
        setErrorMessage('Não foi possível encerrar este vínculo.');
        return;
      }
      setStatusMessage('Vínculo encerrado. Suas permissões nesta igreja foram revogadas.');
      await loadHub();
    } catch {
      setErrorMessage('Falha de rede ao encerrar vínculo.');
    } finally {
      setBusyLeaveId(null);
    }
  }

  async function handleLogout() {
    await fetch('/api/auth/consumer/logout', {
      method: 'POST',
      credentials: 'same-origin',
    }).catch(() => {});
    await purgePwaClientSessionCaches();
    setHub(null);
    setUnauthenticated(true);
    setSelectedChurchId('');
    setPrayerTitle('');
    setPrayerBody('');
  }

  if (loading && !hub) {
    return (
      <div className="border border-[#E5E0D5] bg-[#F3EFE6]/60 p-8 text-sm text-[#57534E]">
        Carregando ambiente autenticado ARKA EX...
      </div>
    );
  }

  if (unauthenticated || !hub) {
    return (
      <section className="mx-auto max-w-xl space-y-5 border border-[#E5E0D5] bg-[#F3EFE6]/70 p-8">
        <div className="space-y-2 border-b border-[#E5E0D5] pb-4">
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#78350F]">
            Conta Pessoal · PWA
          </p>
          <h1 className="font-editorial text-2xl font-semibold text-[#1C1917]">
            Entre na sua conta para acompanhar sua igreja
          </h1>
        </div>
        <p className="text-sm leading-relaxed text-[#57534E]">
          Aqui você acompanha suas igrejas seguidas, alterna seu contexto institucional ativo (ADR-002), envia pedidos de oração e acessa a gestão da sua igreja quando autorizado.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Link
            href="/entrar?origin=/minha-conta"
            className="inline-flex min-h-[44px] items-center bg-[#1E3A8A] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1E3A8A]/90"
          >
            Entrar na conta
          </Link>
          <Link
            href="/cadastro?origin=/minha-conta"
            className="inline-flex min-h-[44px] items-center border border-[#D6D0C4] bg-[#FBF9F5] px-5 py-2.5 text-sm font-medium text-[#1C1917] hover:border-[#1E3A8A]"
          >
            Criar conta
          </Link>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 border-b border-[#E5E0D5] pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#78350F]">
            Minha Conta · Canal Web/PWA ({hub.account.capability})
          </p>
          <h1 className="font-editorial text-3xl font-semibold text-[#1C1917]">
            {hub.account.displayName}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {activeChurch?.can_manage_church && (
            <Link
              href={`/igreja/${activeChurch.church_id}`}
              className="inline-flex min-h-[40px] items-center bg-[#1E3A8A] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E3A8A]/90"
            >
              Gerenciar Igreja →
            </Link>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex min-h-[40px] cursor-pointer items-center border border-[#D6D0C4] bg-[#FBF9F5] px-4 py-2 text-xs font-medium text-[#1C1917] hover:border-[#991B1B] hover:text-[#991B1B]"
          >
            Sair da conta e limpar cache
          </button>
        </div>
      </header>

      {errorMessage && (
        <div role="alert" className="border border-[#991B1B]/40 bg-[#FEF2F2] p-4 text-xs text-[#991B1B]">
          {errorMessage}
        </div>
      )}
      {statusMessage && (
        <div role="status" className="border border-[#1E3A8A]/30 bg-[#EFF6FF] p-4 text-xs text-[#1E3A8A]">
          {statusMessage}
        </div>
      )}

      {/* 1. Contexto Institucional Ativo (ADR-002) & Pedidos de Oração */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <div className="border border-[#E5E0D5] bg-[#F3EFE6]/70 p-6 space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-editorial text-xl font-semibold text-[#1C1917]">
                  Contexto Institucional Ativo (ADR-002)
                </h2>
                <p className="text-xs text-[#57534E]">
                  Alterna seu ambiente entre igrejas com vínculo ativo validado em tempo real no servidor.
                </p>
              </div>
              {activeMemberships.length > 0 && (
                <select
                  aria-label="Selecionar igreja do contexto ativo"
                  value={selectedChurchId}
                  onChange={(e) => void handleContextChange(e.target.value)}
                  className="border border-[#D6D0C4] bg-[#FBF9F5] px-3 py-2 text-xs font-medium text-[#1C1917]"
                >
                  {activeMemberships.map((m) => (
                    <option key={m.church_id} value={m.church_id}>
                      {m.church_name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {activeChurch ? (
              <div className="space-y-4 border-t border-[#E5E0D5] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[#1C1917]">
                    {activeChurch.church_name}
                    {activeChurch.church_city ? ` · ${activeChurch.church_city}/${activeChurch.church_state_uf ?? ''}` : ''}
                  </span>
                  <div className="flex flex-wrap gap-3">
                    <Link
                      href={`/igrejas/${activeChurch.church_slug}`}
                      className="text-[#1E3A8A] hover:underline"
                    >
                      Página pública →
                    </Link>
                    {activeChurch.can_manage_church && (
                      <Link
                        href={`/igreja/${activeChurch.church_id}`}
                        className="font-medium text-[#78350F] hover:underline"
                      >
                        Abrir Gestão (14 Elos) →
                      </Link>
                    )}
                  </div>
                </div>

                {/* Enviar Pedido de Oração */}
                <form onSubmit={handleSubmitPrayer} className="space-y-3 border border-[#E5E0D5] bg-[#FBF9F5] p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#78350F]">
                    Enviar Pedido de Oração ({activeChurch.church_name})
                  </h3>
                  <input
                    type="text"
                    required
                    minLength={2}
                    placeholder="Assunto do pedido de oração"
                    value={prayerTitle}
                    onChange={(e) => setPrayerTitle(e.target.value)}
                    className="w-full border border-[#D6D0C4] bg-white px-3 py-2 text-xs text-[#1C1917]"
                  />
                  <textarea
                    required
                    minLength={2}
                    rows={3}
                    placeholder="Compartilhe seu pedido com a igreja ou equipe pastoral..."
                    value={prayerBody}
                    onChange={(e) => setPrayerBody(e.target.value)}
                    className="w-full border border-[#D6D0C4] bg-white px-3 py-2 text-xs text-[#1C1917]"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <select
                      aria-label="Visibilidade do pedido de oração"
                      value={prayerVisibility}
                      onChange={(e) => setPrayerVisibility(e.target.value)}
                      className="border border-[#D6D0C4] bg-white px-3 py-1.5 text-xs text-[#1C1917]"
                    >
                      <option value="authorized_team">Equipe autorizada</option>
                      <option value="pastoral_only">Somente pastoral</option>
                      <option value="church_shared">Compartilhado na igreja</option>
                      <option value="own_records">Registro privado</option>
                    </select>
                    <button
                      type="submit"
                      disabled={submittingPrayer}
                      className="cursor-pointer bg-[#1E3A8A] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E3A8A]/90 disabled:opacity-60"
                    >
                      {submittingPrayer ? 'Enviando...' : 'Enviar pedido'}
                    </button>
                  </div>
                </form>

                {/* Pedidos Visíveis no Contexto Atual */}
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#57534E]">
                    Pedidos de Oração no Contexto Ativo
                  </h3>
                  {hub.contextPrayers.length === 0 ? (
                    <p className="text-xs text-[#57534E]">
                      Nenhum pedido de oração registrado neste contexto ainda.
                    </p>
                  ) : (
                    hub.contextPrayers.map((p) => (
                      <article key={p.id} className="border border-[#E5E0D5] bg-[#FBF9F5] p-4 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-sm font-semibold text-[#1C1917]">{p.title}</h4>
                          <span className="border border-[#D6D0C4] px-2 py-0.5 text-[11px] text-[#57534E]">
                            {VISIBILITY_LABELS[p.visibility_level] ?? p.visibility_level}
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-[#57534E]">{p.body}</p>
                        {p.responses.length > 0 && (
                          <div className="border-t border-[#E5E0D5] pt-2 space-y-1.5">
                            {p.responses.map((resp) => (
                              <p key={resp.id} className="text-xs text-[#1E3A8A]">
                                <strong>{resp.responder_name}:</strong> {resp.response_text}
                              </p>
                            ))}
                          </div>
                        )}
                      </article>
                    ))
                  )}
                </div>

                {/* Comunicados Não-Vídeo da Igreja Ativa */}
                {hub.contextContents.length > 0 && (
                  <div className="space-y-2 border-t border-[#E5E0D5] pt-4">
                    <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#57534E]">
                      Comunicados Oficiais da Igreja
                    </h3>
                    {hub.contextContents.map((c) => (
                      <div key={c.id} className="border border-[#E5E0D5] bg-[#FBF9F5] p-3">
                        <div className="text-xs font-semibold text-[#1C1917]">{c.title}</div>
                        {c.body && <p className="mt-1 text-xs text-[#57534E]">{c.body}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs leading-relaxed text-[#57534E]">
                Você ainda não possui vínculo institucional ativo. Escaneie o QR Code da sua igreja ou solicite vínculo manual na página pública de uma igreja verificada.
              </p>
            )}
          </div>
        </div>

        {/* 2. Meus Vínculos & Seguir Igrejas (ADR-004 Zero Contagens) */}
        <div className="space-y-6 lg:col-span-5">
          <div className="border border-[#E5E0D5] bg-[#F3EFE6]/70 p-6 space-y-4">
            <h2 className="font-editorial text-xl font-semibold text-[#1C1917]">
              Meus Vínculos Institucionais
            </h2>
            {hub.memberships.length === 0 ? (
              <p className="text-xs text-[#57534E]">Nenhum vínculo registrado até o momento.</p>
            ) : (
              <ul className="space-y-3">
                {hub.memberships.map((m) => (
                  <li key={m.id} className="border border-[#E5E0D5] bg-[#FBF9F5] p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-medium text-[#1C1917]">{m.church_name}</div>
                        <div className="text-[11px] text-[#57534E]">
                          Status: <strong>{m.status}</strong> · Origem: {m.membership_source}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-3 text-xs">
                      <Link
                        href={`/igrejas/${m.church_slug}`}
                        className="text-[#1E3A8A] hover:underline"
                      >
                        Página pública
                      </Link>
                      {m.can_manage_church && (
                        <Link
                          href={`/igreja/${m.church_id}`}
                          className="font-medium text-[#78350F] hover:underline"
                        >
                          Gerenciar igreja
                        </Link>
                      )}
                      {(m.status === 'active' || m.status === 'pending') && (
                        <button
                          type="button"
                          disabled={busyLeaveId === m.church_id}
                          onClick={() => void handleLeaveChurch(m.church_id)}
                          className="cursor-pointer text-[#991B1B] hover:underline disabled:opacity-50"
                        >
                          {busyLeaveId === m.church_id ? 'Encerrando...' : 'Encerrar vínculo'}
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="border border-[#E5E0D5] bg-[#F3EFE6]/70 p-6 space-y-4">
            <div>
              <h2 className="font-editorial text-xl font-semibold text-[#1C1917]">
                Igrejas Seguidas & Diretório Verificado
              </h2>
              <p className="text-xs text-[#57534E]">
                Acompanhe igrejas verificadas (sem contagens públicas de seguidores — ADR-004).
              </p>
            </div>
            <ul className="space-y-2.5">
              {hub.verifiedDirectory.map((ch) => {
                const isFollowing = followedIds.has(ch.id);
                return (
                  <li
                    key={ch.id}
                    className="flex items-center justify-between gap-3 border border-[#E5E0D5] bg-[#FBF9F5] p-3"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/igrejas/${ch.slug}`}
                        className="block truncate text-xs font-semibold text-[#1C1917] hover:text-[#1E3A8A]"
                      >
                        {ch.name}
                      </Link>
                      {ch.city && (
                        <span className="text-[11px] text-[#57534E]">
                          {ch.city}/{ch.state_uf ?? ''}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={busyFollowId === ch.id}
                      onClick={() => void handleToggleFollow(ch.id, isFollowing)}
                      className={`shrink-0 cursor-pointer border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                        isFollowing
                          ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                          : 'border-[#D6D0C4] bg-white text-[#1C1917] hover:border-[#1E3A8A]'
                      }`}
                    >
                      {busyFollowId === ch.id
                        ? '...'
                        : isFollowing
                          ? 'Seguindo'
                          : 'Seguir'}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
