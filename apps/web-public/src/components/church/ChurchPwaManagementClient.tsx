'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { purgePwaClientSessionCaches } from '../pwa/PwaRuntimeBar.tsx';
import { ChurchQrInviteManager } from './ChurchQrInviteManager.tsx';

type TabKey = 'profile' | 'memberships' | 'governance' | 'contents' | 'prayers' | 'invites';

interface OverviewPermissions {
  can_edit_church: boolean;
  can_manage_memberships: boolean;
  can_administer_roles: boolean;
  can_manage_contents: boolean;
  can_read_prayers: boolean;
  can_read_pastoral_prayers: boolean;
}

interface ChurchProfileData {
  id: string;
  slug: string;
  name: string;
  denomination: string | null;
  bio: string | null;
  address_line: string | null;
  city: string | null;
  state_uf: string | null;
  country: string;
  plan_tier: string;
  accepting_memberships: boolean;
  verification_status: 'pending' | 'verified' | 'rejected';
}

interface MembershipRow {
  id: string;
  account_id: string;
  status: string;
  requested_at: string;
  decided_at: string | null;
  ended_at: string | null;
  display_name: string;
  public_bio: string | null;
}

interface GovernanceData {
  units: Array<{ id: string; name: string; is_headquarters: boolean; is_active: boolean }>;
  ministries: Array<{ id: string; unit_id: string | null; name: string; is_active: boolean }>;
  roles: Array<{ id: string; code: string; name: string; is_active: boolean }>;
  assignments: Array<{
    id: string;
    membership_id: string;
    role_id: string;
    scope_type: string;
    context_type: string;
    revoked_at: string | null;
    role_name: string;
    member_name: string;
  }>;
}

interface ContentRow {
  id: string;
  content_type: string;
  title: string;
  body: string | null;
  is_published: boolean;
  published_at: string | null;
  created_at: string;
  author_name: string;
}

interface PrayerRequestRow {
  id: string;
  visibility_level: string;
  status: string;
  title: string;
  body: string;
  created_at: string;
  requester_name: string;
}

interface PrayerResponseRow {
  id: string;
  prayer_request_id: string;
  response_text: string;
  created_at: string;
  responder_name: string;
}

interface ChurchPwaManagementClientProps {
  churchId: string;
}

export function ChurchPwaManagementClient({ churchId }: ChurchPwaManagementClientProps) {
  const [activeTab, setActiveTab] = useState<TabKey>('profile');
  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [forbiddenMessage, setForbiddenMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [church, setChurch] = useState<ChurchProfileData | null>(null);
  const [permissions, setPermissions] = useState<OverviewPermissions | null>(null);

  // Editable profile fields
  const [name, setName] = useState('');
  const [denomination, setDenomination] = useState('');
  const [bio, setBio] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [city, setCity] = useState('');
  const [stateUf, setStateUf] = useState('');
  const [acceptingMemberships, setAcceptingMemberships] = useState(true);

  // Tab datasets
  const [memberships, setMemberships] = useState<MembershipRow[]>([]);
  const [governance, setGovernance] = useState<GovernanceData | null>(null);
  const [contents, setContents] = useState<ContentRow[]>([]);
  const [prayerRequests, setPrayerRequests] = useState<PrayerRequestRow[]>([]);
  const [prayerResponses, setPrayerResponses] = useState<PrayerResponseRow[]>([]);

  // Governance forms
  const [unitName, setUnitName] = useState('');
  const [unitHq, setUnitHq] = useState(false);
  const [ministryName, setMinistryName] = useState('');
  const [roleCode, setRoleCode] = useState('');
  const [roleName, setRoleName] = useState('');
  const [assignMembershipId, setAssignMembershipId] = useState('');
  const [assignRoleId, setAssignRoleId] = useState('');

  // Content form (non-video only)
  const [contentType, setContentType] = useState<'notice' | 'text' | 'photo' | 'gallery'>('notice');
  const [contentTitle, setContentTitle] = useState('');
  const [contentBody, setContentBody] = useState('');

  // Prayer response drafts keyed by prayer id
  const [responseDrafts, setResponseDrafts] = useState<Record<string, string>>({});

  const churchHeaders = {
    'x-church-context': churchId,
  };

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    setForbiddenMessage(null);
    setUnauthenticated(false);

    try {
      const res = await fetch(`/api/churches/${encodeURIComponent(churchId)}/overview`, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: churchHeaders,
      });

      if (res.status === 401) {
        setUnauthenticated(true);
        return;
      }

      if (res.status === 403) {
        setForbiddenMessage(
          'Acesso institucional recusado em tempo real (ADR-002). Verifique se seu vínculo nesta igreja está ativo ou autorizado na cadeia de 14 elos.',
        );
        return;
      }

      const data = (await res.json().catch(() => ({}))) as {
        church?: ChurchProfileData;
        permissions?: OverviewPermissions;
        message?: string;
      };

      if (!res.ok || !data.church) {
        setErrorMessage(data.message || 'Igreja não encontrada ou indisponível.');
        return;
      }

      setChurch(data.church);
      setPermissions(data.permissions ?? null);
      setName(data.church.name);
      setDenomination(data.church.denomination ?? '');
      setBio(data.church.bio ?? '');
      setAddressLine(data.church.address_line ?? '');
      setCity(data.church.city ?? '');
      setStateUf(data.church.state_uf ?? '');
      setAcceptingMemberships(data.church.accepting_memberships);
    } catch {
      setErrorMessage('Falha ao conectar ao servidor de gestão institucional.');
    } finally {
      setLoading(false);
    }
  }, [churchId]);

  const loadMemberships = useCallback(async () => {
    const res = await fetch(`/api/churches/${encodeURIComponent(churchId)}/memberships`, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: churchHeaders,
    });
    if (res.status === 403) {
      setForbiddenMessage('Permissão insuficiente ou contexto revogado para membros.');
      return;
    }
    if (res.ok) {
      const data = (await res.json()) as { memberships?: MembershipRow[] };
      setMemberships(data.memberships ?? []);
    }
  }, [churchId]);

  const loadGovernance = useCallback(async () => {
    const res = await fetch(`/api/churches/${encodeURIComponent(churchId)}/governance`, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: churchHeaders,
    });
    if (res.ok) {
      const data = (await res.json()) as GovernanceData;
      setGovernance(data);
    }
  }, [churchId]);

  const loadContents = useCallback(async () => {
    const res = await fetch(`/api/churches/${encodeURIComponent(churchId)}/contents`, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: churchHeaders,
    });
    if (res.ok) {
      const data = (await res.json()) as { contents?: ContentRow[] };
      setContents(data.contents ?? []);
    }
  }, [churchId]);

  const loadPrayers = useCallback(async () => {
    const res = await fetch(`/api/churches/${encodeURIComponent(churchId)}/prayers`, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: churchHeaders,
    });
    if (res.ok) {
      const data = (await res.json()) as {
        requests?: PrayerRequestRow[];
        responses?: PrayerResponseRow[];
      };
      setPrayerRequests(data.requests ?? []);
      setPrayerResponses(data.responses ?? []);
    }
  }, [churchId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (!church) return;
    if (activeTab === 'memberships') {
      void loadMemberships();
    } else if (activeTab === 'governance') {
      void Promise.all([loadMemberships(), loadGovernance()]);
    } else if (activeTab === 'contents') {
      void loadContents();
    } else if (activeTab === 'prayers') {
      void loadPrayers();
    }
  }, [activeTab, church, loadContents, loadGovernance, loadMemberships, loadPrayers]);

  async function handleSaveProfile(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/churches/${encodeURIComponent(churchId)}/profile`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          ...churchHeaders,
        },
        body: JSON.stringify({
          name,
          denomination: denomination || null,
          bio: bio || null,
          address_line: addressLine || null,
          city: city || null,
          state_uf: stateUf || null,
          accepting_memberships: acceptingMemberships,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        church?: ChurchProfileData;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setErrorMessage(data.message || data.error || 'Não foi possível salvar os dados.');
        return;
      }
      if (data.church) {
        setChurch(data.church);
      }
      setStatusMessage('Dados institucionais atualizados.');
    } finally {
      setBusy(false);
    }
  }

  async function handleMembershipDecision(
    membershipId: string,
    decision: 'active' | 'rejected' | 'removed_by_church' | 'blocked',
  ) {
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch(
        `/api/churches/${encodeURIComponent(churchId)}/memberships/${encodeURIComponent(membershipId)}/decide`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', ...churchHeaders },
          body: JSON.stringify({ decision }),
        },
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
        setErrorMessage(data.message || data.error || 'Falha ao atualizar status do membro.');
        return;
      }
      setStatusMessage('Situação do vínculo atualizada.');
      await loadMemberships();
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeMembership(membershipId: string) {
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch(
        `/api/churches/${encodeURIComponent(churchId)}/memberships/${encodeURIComponent(membershipId)}/revoke`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', ...churchHeaders },
          body: JSON.stringify({ reason: 'revoked_by_church_manager_pwa' }),
        },
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
        setErrorMessage(data.message || data.error || 'Falha ao revogar vínculo.');
        return;
      }
      setStatusMessage('Vínculo e papéis revogados imediatamente (ADR-002).');
      await loadMemberships();
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateUnit(event: React.FormEvent) {
    event.preventDefault();
    if (!unitName.trim()) return;
    setBusy(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/churches/${encodeURIComponent(churchId)}/units`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...churchHeaders },
        body: JSON.stringify({ name: unitName.trim(), is_headquarters: unitHq }),
      });
      if (!res.ok) {
        setErrorMessage('Não foi possível criar unidade.');
        return;
      }
      setUnitName('');
      setUnitHq(false);
      setStatusMessage('Unidade registrada.');
      await loadGovernance();
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateMinistry(event: React.FormEvent) {
    event.preventDefault();
    if (!ministryName.trim()) return;
    setBusy(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/churches/${encodeURIComponent(churchId)}/ministries`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...churchHeaders },
        body: JSON.stringify({ name: ministryName.trim() }),
      });
      if (!res.ok) {
        setErrorMessage('Não foi possível criar ministério.');
        return;
      }
      setMinistryName('');
      setStatusMessage('Ministério registrado.');
      await loadGovernance();
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateRole(event: React.FormEvent) {
    event.preventDefault();
    if (!roleCode.trim() || !roleName.trim()) return;
    setBusy(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/churches/${encodeURIComponent(churchId)}/roles`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...churchHeaders },
        body: JSON.stringify({
          code: roleCode.trim(),
          name: roleName.trim(),
          resource_code: 'church_contents',
          permission_code: 'manage_contents',
          action_code: 'create',
          allowed_data_tier: 'authorized_team',
        }),
      });
      if (!res.ok) {
        setErrorMessage('Não foi possível criar papel institucional.');
        return;
      }
      setRoleCode('');
      setRoleName('');
      setStatusMessage('Papel institucional criado.');
      await loadGovernance();
    } finally {
      setBusy(false);
    }
  }

  async function handleAssignRole(event: React.FormEvent) {
    event.preventDefault();
    if (!assignMembershipId || !assignRoleId) return;
    setBusy(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/churches/${encodeURIComponent(churchId)}/assignments`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...churchHeaders },
        body: JSON.stringify({
          membership_id: assignMembershipId,
          role_id: assignRoleId,
          scope_type: 'church',
          context_type: 'church',
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
        setErrorMessage(data.message || data.error || 'Falha ao atribuir papel.');
        return;
      }
      setStatusMessage('Papel atribuído ao vínculo ativo.');
      await loadGovernance();
    } finally {
      setBusy(false);
    }
  }

  async function handlePublishContent(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/churches/${encodeURIComponent(churchId)}/contents`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...churchHeaders },
        body: JSON.stringify({
          content_type: contentType,
          title: contentTitle,
          body: contentBody,
          is_published: true,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
        setErrorMessage(data.message || data.error || 'Não foi possível publicar conteúdo.');
        return;
      }
      setContentTitle('');
      setContentBody('');
      setStatusMessage('Conteúdo institucional publicado.');
      await loadContents();
    } finally {
      setBusy(false);
    }
  }

  async function handleRespondPrayer(prayerId: string) {
    const responseText = (responseDrafts[prayerId] ?? '').trim();
    if (!responseText) return;
    setBusy(true);
    setErrorMessage(null);
    try {
      const res = await fetch(
        `/api/churches/${encodeURIComponent(churchId)}/prayers/${encodeURIComponent(prayerId)}/respond`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', ...churchHeaders },
          body: JSON.stringify({ response_text: responseText }),
        },
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
        setErrorMessage(data.message || data.error || 'Não foi possível registrar resposta.');
        return;
      }
      setResponseDrafts((prev) => ({ ...prev, [prayerId]: '' }));
      setStatusMessage('Resposta registrada na caixa de oração.');
      await loadPrayers();
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await fetch('/api/auth/consumer/logout', {
      method: 'POST',
      credentials: 'same-origin',
    }).catch(() => {});
    await purgePwaClientSessionCaches();
    window.location.assign('/');
  }

  if (loading) {
    return (
      <section className="border border-[#E5E0D5] bg-white/80 p-8 text-sm text-[#57534E]">
        Verificando vínculo ativo, contexto da igreja e permissões de 14 elos...
      </section>
    );
  }

  if (unauthenticated) {
    return (
      <section className="mx-auto max-w-xl space-y-4 border border-[#E5E0D5] bg-white/90 p-8">
        <p className="text-xs uppercase tracking-[0.14em] text-[#78350F]">Gestão da Igreja (PWA)</p>
        <h1 className="font-editorial text-2xl font-semibold text-[#1C1917]">
          Entre com sua conta para acessar a gestão desta igreja
        </h1>
        <p className="text-sm text-[#57534E]">
          O acesso é protegido em tempo real por vínculo ativo, contexto único e cadeia de 14 elos.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            href={`/entrar?origin=${encodeURIComponent(`/igreja/${churchId}`)}`}
            className="inline-flex min-h-[44px] items-center bg-[#1E3A8A] px-5 py-2 text-sm font-medium text-white"
          >
            Entrar na conta
          </Link>
          <Link
            href="/minha-conta"
            className="inline-flex min-h-[44px] items-center border border-[#D6D0C4] px-4 py-2 text-sm text-[#1C1917]"
          >
            Minha Conta
          </Link>
        </div>
      </section>
    );
  }

  if (forbiddenMessage) {
    return (
      <section className="mx-auto max-w-xl space-y-4 border border-[#991B1B]/30 bg-[#FEF2F2] p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#991B1B]">
          Bloqueio em tempo real (ADR-002 / 14 Elos)
        </p>
        <h1 className="font-editorial text-2xl font-semibold text-[#1C1917]">
          Gestão institucional indisponível para este contexto
        </h1>
        <p className="text-sm text-[#57534E]">{forbiddenMessage}</p>
        <Link
          href="/minha-conta"
          className="inline-flex min-h-[44px] items-center border border-[#1C1917] bg-white px-4 py-2 text-xs font-medium text-[#1C1917]"
        >
          ← Voltar para Minha Conta
        </Link>
      </section>
    );
  }

  if (!church) {
    return (
      <section className="border border-[#E5E0D5] bg-white/80 p-8 text-sm text-[#991B1B]">
        {errorMessage || 'Igreja não encontrada.'}
      </section>
    );
  }

  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: 'profile', label: 'Dados Públicos' },
    { key: 'memberships', label: 'Membros' },
    { key: 'governance', label: '14 Elos' },
    { key: 'contents', label: 'Conteúdos' },
    { key: 'prayers', label: 'Oração' },
    { key: 'invites', label: 'QR & Convites' },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5E0D5] pb-5">
        <div className="space-y-1.5">
          <p className="text-xs uppercase tracking-[0.14em] text-[#78350F]">
            Gestão da Igreja no PWA (Elo 3–14 · Zero Controle Soberano)
          </p>
          <h1 className="font-editorial text-3xl font-semibold text-[#1C1917]">{church.name}</h1>
          <p className="text-xs text-[#57534E]">
            Verificação institucional (somente leitura):{' '}
            <strong>{church.verification_status}</strong> · Contexto ativo obrigatório (ADR-002)
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/minha-conta"
            className="inline-flex min-h-[44px] items-center border border-[#D6D0C4] px-3.5 py-2 text-xs font-medium text-[#1C1917] hover:border-[#1E3A8A]"
          >
            Minha Conta
          </Link>
          <Link
            href={`/igrejas/${church.slug}`}
            className="inline-flex min-h-[44px] items-center border border-[#D6D0C4] px-3.5 py-2 text-xs font-medium text-[#1C1917] hover:border-[#1E3A8A]"
          >
            Página Pública
          </Link>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex min-h-[44px] cursor-pointer items-center border border-[#991B1B]/40 px-3.5 py-2 text-xs font-medium text-[#991B1B] hover:bg-[#FEF2F2]"
          >
            Sair
          </button>
        </div>
      </header>

      <nav aria-label="Abas de gestão da igreja" className="flex flex-wrap gap-2">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`min-h-[44px] cursor-pointer px-4 py-2 text-xs font-medium transition-colors ${
              activeTab === tab.key
                ? 'bg-[#1E3A8A] text-white'
                : 'border border-[#D6D0C4] bg-white text-[#1C1917] hover:border-[#1E3A8A]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {errorMessage && (
        <div role="alert" className="border border-[#991B1B]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
          {errorMessage}
        </div>
      )}
      {statusMessage && (
        <div role="status" className="border border-[#1E3A8A]/30 bg-[#F3EFE6]/70 px-4 py-3 text-sm text-[#1C1917]">
          {statusMessage}
        </div>
      )}

      {activeTab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="space-y-4 border border-[#E5E0D5] bg-white/85 p-6">
          <h2 className="font-editorial text-xl font-semibold text-[#1C1917]">
            Perfil Público Institucional
          </h2>
          <p className="text-xs text-[#57534E]">
            Permissão <code>can_edit_church</code>: {permissions?.can_edit_church ? 'Ativa' : 'Somente leitura'}.
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ch-name" className="block text-xs font-medium text-[#57534E]">
                Nome da Igreja
              </label>
              <input
                id="ch-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!permissions?.can_edit_church}
                className="mt-1 w-full border border-[#D6D0C4] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
              />
            </div>
            <div>
              <label htmlFor="ch-denom" className="block text-xs font-medium text-[#57534E]">
                Denominação
              </label>
              <input
                id="ch-denom"
                type="text"
                value={denomination}
                onChange={(e) => setDenomination(e.target.value)}
                disabled={!permissions?.can_edit_church}
                className="mt-1 w-full border border-[#D6D0C4] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
              />
            </div>
            <div>
              <label htmlFor="ch-city" className="block text-xs font-medium text-[#57534E]">
                Cidade
              </label>
              <input
                id="ch-city"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                disabled={!permissions?.can_edit_church}
                className="mt-1 w-full border border-[#D6D0C4] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
              />
            </div>
            <div>
              <label htmlFor="ch-uf" className="block text-xs font-medium text-[#57534E]">
                UF
              </label>
              <input
                id="ch-uf"
                type="text"
                maxLength={4}
                value={stateUf}
                onChange={(e) => setStateUf(e.target.value)}
                disabled={!permissions?.can_edit_church}
                className="mt-1 w-full border border-[#D6D0C4] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="ch-addr" className="block text-xs font-medium text-[#57534E]">
              Endereço
            </label>
            <input
              id="ch-addr"
              type="text"
              value={addressLine}
              onChange={(e) => setAddressLine(e.target.value)}
              disabled={!permissions?.can_edit_church}
              className="mt-1 w-full border border-[#D6D0C4] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
            />
          </div>

          <div>
            <label htmlFor="ch-bio" className="block text-xs font-medium text-[#57534E]">
              Apresentação Institucional
            </label>
            <textarea
              id="ch-bio"
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              disabled={!permissions?.can_edit_church}
              className="mt-1 w-full border border-[#D6D0C4] bg-[#FBF9F5] px-3 py-2 text-sm text-[#1C1917]"
            />
          </div>

          <label className="flex items-center gap-2 text-sm text-[#1C1917]">
            <input
              type="checkbox"
              checked={acceptingMemberships}
              onChange={(e) => setAcceptingMemberships(e.target.checked)}
              disabled={!permissions?.can_edit_church}
              className="h-4 w-4"
            />
            Aceitar novos pedidos e entradas por QR Code nesta igreja (D2B-09)
          </label>

          {permissions?.can_edit_church && (
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] cursor-pointer bg-[#1E3A8A] px-5 py-2 text-xs font-medium text-white disabled:opacity-60"
            >
              Salvar Alterações
            </button>
          )}
        </form>
      )}

      {activeTab === 'memberships' && (
        <section className="space-y-4 border border-[#E5E0D5] bg-white/85 p-6">
          <h2 className="font-editorial text-xl font-semibold text-[#1C1917]">
            Membros e Aprovações (Sem E-mail/Telefone Privado — Elo 11)
          </h2>
          {memberships.length === 0 ? (
            <p className="text-sm text-[#57534E]">Nenhum vínculo visível para o seu escopo.</p>
          ) : (
            <div className="space-y-3">
              {memberships.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-3 border border-[#E5E0D5] bg-[#FBF9F5] p-4"
                >
                  <div>
                    <p className="font-medium text-[#1C1917]">{m.display_name}</p>
                    <p className="text-xs text-[#57534E]">Status: {m.status}</p>
                  </div>
                  {permissions?.can_manage_memberships && (
                    <div className="flex flex-wrap gap-2">
                      {m.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleMembershipDecision(m.id, 'active')}
                            className="min-h-[40px] cursor-pointer bg-[#1E3A8A] px-3 py-1.5 text-xs font-medium text-white"
                          >
                            Aprovar
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleMembershipDecision(m.id, 'rejected')}
                            className="min-h-[40px] cursor-pointer border border-[#991B1B] px-3 py-1.5 text-xs font-medium text-[#991B1B]"
                          >
                            Recusar
                          </button>
                        </>
                      )}
                      {m.status === 'active' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRevokeMembership(m.id)}
                          className="min-h-[40px] cursor-pointer border border-[#991B1B] px-3 py-1.5 text-xs font-medium text-[#991B1B]"
                        >
                          Revogar Vínculo (ADR-002)
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === 'governance' && (
        <section className="space-y-6 border border-[#E5E0D5] bg-white/85 p-6">
          <h2 className="font-editorial text-xl font-semibold text-[#1C1917]">
            Governança da Cadeia de 14 Elos
          </h2>

          <div className="grid gap-4 md:grid-cols-2">
            <form onSubmit={handleCreateUnit} className="space-y-3 border border-[#E5E0D5] bg-[#FBF9F5] p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#78350F]">
                Unidades ({governance?.units.length ?? 0})
              </p>
              <input
                type="text"
                value={unitName}
                onChange={(e) => setUnitName(e.target.value)}
                placeholder="Nome da unidade"
                className="w-full border border-[#D6D0C4] bg-white px-3 py-2 text-sm"
              />
              <label className="flex items-center gap-2 text-xs text-[#57534E]">
                <input type="checkbox" checked={unitHq} onChange={(e) => setUnitHq(e.target.checked)} />
                Unidade sede
              </label>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[40px] cursor-pointer bg-[#1E3A8A] px-4 py-1.5 text-xs font-medium text-white"
              >
                Criar Unidade
              </button>
            </form>

            <form onSubmit={handleCreateMinistry} className="space-y-3 border border-[#E5E0D5] bg-[#FBF9F5] p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#78350F]">
                Ministérios ({governance?.ministries.length ?? 0})
              </p>
              <input
                type="text"
                value={ministryName}
                onChange={(e) => setMinistryName(e.target.value)}
                placeholder="Nome do ministério"
                className="w-full border border-[#D6D0C4] bg-white px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={busy}
                className="min-h-[40px] cursor-pointer bg-[#1E3A8A] px-4 py-1.5 text-xs font-medium text-white"
              >
                Criar Ministério
              </button>
            </form>

            <form onSubmit={handleCreateRole} className="space-y-3 border border-[#E5E0D5] bg-[#FBF9F5] p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#78350F]">
                Papéis ({governance?.roles.length ?? 0})
              </p>
              <input
                type="text"
                value={roleCode}
                onChange={(e) => setRoleCode(e.target.value)}
                placeholder="Código (ex.: editor_avisos)"
                className="w-full border border-[#D6D0C4] bg-white px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={roleName}
                onChange={(e) => setRoleName(e.target.value)}
                placeholder="Nome do papel"
                className="w-full border border-[#D6D0C4] bg-white px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={busy}
                className="min-h-[40px] cursor-pointer bg-[#1E3A8A] px-4 py-1.5 text-xs font-medium text-white"
              >
                Criar Papel
              </button>
            </form>

            <form onSubmit={handleAssignRole} className="space-y-3 border border-[#E5E0D5] bg-[#FBF9F5] p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#78350F]">
                Atribuir Papel a Membro Ativo
              </p>
              <select
                value={assignMembershipId}
                onChange={(e) => setAssignMembershipId(e.target.value)}
                className="w-full border border-[#D6D0C4] bg-white px-3 py-2 text-sm"
              >
                <option value="">Selecione o membro ativo...</option>
                {memberships
                  .filter((m) => m.status === 'active')
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.display_name}
                    </option>
                  ))}
              </select>
              <select
                value={assignRoleId}
                onChange={(e) => setAssignRoleId(e.target.value)}
                className="w-full border border-[#D6D0C4] bg-white px-3 py-2 text-sm"
              >
                <option value="">Selecione o papel...</option>
                {(governance?.roles ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.code})
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={busy || !assignMembershipId || !assignRoleId}
                className="min-h-[40px] cursor-pointer bg-[#1E3A8A] px-4 py-1.5 text-xs font-medium text-white disabled:opacity-60"
              >
                Atribuir Papel
              </button>
            </form>
          </div>
        </section>
      )}

      {activeTab === 'contents' && (
        <section className="space-y-6 border border-[#E5E0D5] bg-white/85 p-6">
          <div>
            <h2 className="font-editorial text-xl font-semibold text-[#1C1917]">
              Conteúdos Institucionais (Apenas Não-Vídeo na Etapa 2B)
            </h2>
            <p className="text-xs text-[#57534E]">
              Permitido: <code>notice</code>, <code>text</code>, <code>photo</code>, <code>gallery</code>. Vídeo entra somente na Etapa 4.
            </p>
          </div>

          {permissions?.can_manage_contents && (
            <form onSubmit={handlePublishContent} className="space-y-3 border border-[#E5E0D5] bg-[#FBF9F5] p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <select
                  value={contentType}
                  onChange={(e) =>
                    setContentType(e.target.value as 'notice' | 'text' | 'photo' | 'gallery')
                  }
                  className="border border-[#D6D0C4] bg-white px-3 py-2 text-sm"
                >
                  <option value="notice">Aviso (notice)</option>
                  <option value="text">Texto (text)</option>
                  <option value="photo">Foto (photo)</option>
                  <option value="gallery">Galeria (gallery)</option>
                </select>
                <input
                  type="text"
                  required
                  value={contentTitle}
                  onChange={(e) => setContentTitle(e.target.value)}
                  placeholder="Título do comunicado"
                  className="border border-[#D6D0C4] bg-white px-3 py-2 text-sm"
                />
              </div>
              <textarea
                rows={3}
                value={contentBody}
                onChange={(e) => setContentBody(e.target.value)}
                placeholder="Texto do comunicado ou aviso"
                className="w-full border border-[#D6D0C4] bg-white px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] cursor-pointer bg-[#1E3A8A] px-5 py-2 text-xs font-medium text-white"
              >
                Publicar Conteúdo
              </button>
            </form>
          )}

          <div className="space-y-3">
            {contents.map((item) => (
              <article key={item.id} className="border border-[#E5E0D5] bg-[#FBF9F5] p-4">
                <p className="text-[11px] uppercase tracking-[0.12em] text-[#78350F]">
                  {item.content_type} · {item.author_name}
                </p>
                <h3 className="mt-1 font-medium text-[#1C1917]">{item.title}</h3>
                {item.body && <p className="mt-1 text-sm text-[#57534E]">{item.body}</p>}
              </article>
            ))}
          </div>
        </section>
      )}

      {activeTab === 'prayers' && (
        <section className="space-y-4 border border-[#E5E0D5] bg-white/85 p-6">
          <h2 className="font-editorial text-xl font-semibold text-[#1C1917]">
            Caixa de Oração (Isolada por RLS & Tier de 14 Elos)
          </h2>
          {prayerRequests.length === 0 ? (
            <p className="text-sm text-[#57534E]">Nenhum pedido de oração visível para o seu nível de sigilo.</p>
          ) : (
            <div className="space-y-4">
              {prayerRequests.map((req) => {
                const replies = prayerResponses.filter((r) => r.prayer_request_id === req.id);
                return (
                  <article key={req.id} className="space-y-3 border border-[#E5E0D5] bg-[#FBF9F5] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#78350F]">
                        {req.visibility_level} · {req.requester_name}
                      </p>
                      <span className="text-xs text-[#57534E]">{req.status}</span>
                    </div>
                    <h3 className="font-medium text-[#1C1917]">{req.title}</h3>
                    <p className="text-sm text-[#57534E]">{req.body}</p>

                    {replies.map((rep) => (
                      <div key={rep.id} className="border-l-2 border-[#1E3A8A] pl-3 text-xs text-[#1C1917]">
                        <strong>{rep.responder_name}:</strong> {rep.response_text}
                      </div>
                    ))}

                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={responseDrafts[req.id] ?? ''}
                        onChange={(e) =>
                          setResponseDrafts((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        placeholder="Responder pedido de oração..."
                        className="min-w-[220px] flex-1 border border-[#D6D0C4] bg-white px-3 py-2 text-xs"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRespondPrayer(req.id)}
                        className="min-h-[40px] cursor-pointer bg-[#1E3A8A] px-4 py-1.5 text-xs font-medium text-white"
                      >
                        Enviar Resposta
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {activeTab === 'invites' && <ChurchQrInviteManager churchId={churchId} />}
    </div>
  );
}
