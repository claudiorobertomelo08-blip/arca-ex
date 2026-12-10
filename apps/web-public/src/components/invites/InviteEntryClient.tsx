'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { extractAndScrubInviteFragment } from '../../../../../src/lib/inviteFragment.ts';
import type { PublicInviteChurchSummary } from '../../lib/publicChurchInviteServer.ts';

interface InviteEntryClientProps {
  initialChurch: PublicInviteChurchSummary;
}

type InviteUiState =
  | 'ok_valid'
  | 'not_found'
  | 'church_not_verified'
  | 'not_accepting_memberships'
  | 'invite_inactive_or_rotated';

interface AcceptanceSummary {
  outcome:
    | 'created_active'
    | 'promoted_from_pending'
    | 'rejoined_from_ended_by_user'
    | 'already_active';
  membershipId: string;
  churchId: string;
  churchSlug: string;
  rolesPreserved: boolean;
  rolesCreated: number;
}

function safeLogoUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function InviteEntryClient({ initialChurch }: InviteEntryClientProps) {
  const [loading, setLoading] = useState(true);
  const [inviteState, setInviteState] = useState<InviteUiState>('not_found');
  const [church, setChurch] = useState<PublicInviteChurchSummary>(initialChurch);
  const [authenticated, setAuthenticated] = useState(false);
  const [membershipStatus, setMembershipStatus] = useState<string | null>(null);
  const [stateEnvelopeSealed, setStateEnvelopeSealed] = useState(false);

  const [expressConsentChecked, setExpressConsentChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [acceptance, setAcceptance] = useState<AcceptanceSummary | null>(null);

  useEffect(() => {
    let active = true;

    async function bootstrapInviteFlow() {
      setLoading(true);
      setErrorMsg(null);

      try {
        // Read #c=<rawCode> client-side only & scrub URL immediately via history.replaceState.
        // Spoofed query params (?role=admin, ?skipConfirm=1) are never forwarded or trusted.
        const rawCode = extractAndScrubInviteFragment(window.location, window.history);

        if (rawCode) {
          const res = await fetch('/api/invites/resolve', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({
              churchId: initialChurch.id,
              inviteCode: rawCode,
            }),
          });
          const data = (await res.json().catch(() => ({}))) as {
            state?: InviteUiState;
            church?: PublicInviteChurchSummary | null;
            membershipStatus?: string | null;
            stateEnvelopeSealed?: boolean;
          };

          if (!active) return;

          if (res.ok && data.state) {
            setInviteState(data.state);
            if (data.church) setChurch(data.church);
            setMembershipStatus(data.membershipStatus ?? null);
            setStateEnvelopeSealed(Boolean(data.stateEnvelopeSealed));
          }
        }

        // Always confirm live session/sealed invite state cleanly via HttpOnly cookies
        const sessionStateRes = await fetch(
          `/api/invites/session-state?churchId=${encodeURIComponent(initialChurch.id)}`,
          {
            method: 'GET',
            credentials: 'same-origin',
            cache: 'no-store',
          },
        );
        const sessionData = (await sessionStateRes.json().catch(() => ({}))) as {
          authenticated?: boolean;
          stateEnvelopeSealed?: boolean;
          state?: InviteUiState;
          church?: PublicInviteChurchSummary | null;
          membershipStatus?: string | null;
        };

        if (!active) return;

        if (sessionStateRes.ok) {
          setAuthenticated(Boolean(sessionData.authenticated));
          setStateEnvelopeSealed(Boolean(sessionData.stateEnvelopeSealed));
          if (sessionData.state) setInviteState(sessionData.state);
          if (sessionData.church) setChurch(sessionData.church);
          if (sessionData.membershipStatus !== undefined) {
            setMembershipStatus(sessionData.membershipStatus);
          }
        }
      } catch {
        if (active) {
          setErrorMsg('Não foi possível validar o convite institucional neste momento.');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void bootstrapInviteFlow();

    return () => {
      active = false;
    };
  }, [initialChurch.id]);

  async function handleConfirmJoin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!expressConsentChecked || submitting) return;

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/invites/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          churchId: church.id,
          expressConfirmed: true,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        acceptance?: AcceptanceSummary;
        error?: string;
      };

      if (!res.ok || !data.acceptance) {
        const code = data.error || 'INVITE_ACCEPT_FAILED';
        if (code === 'MEMBERSHIP_BLOCKED') {
          setMembershipStatus('blocked');
          setErrorMsg('Sua conta está bloqueada nesta igreja. Não é possível ingressar via convite.');
        } else if (code === 'MEMBERSHIP_REMOVED_MANUAL_REHAB_REQUIRED') {
          setMembershipStatus('removed_by_church');
          setErrorMsg(
            'Vínculo encerrado anteriormente pela igreja. É necessária reabilitação manual pela liderança.',
          );
        } else if (code === 'MEMBERSHIP_REJECTED_MANUAL_REVIEW_REQUIRED') {
          setMembershipStatus('rejected');
          setErrorMsg(
            'Sua solicitação anterior foi recusada. É necessária nova avaliação manual da igreja.',
          );
        } else if (code === 'MEMBERSHIP_MANUAL_REVIEW_REQUIRED') {
          setErrorMsg(
            'Este vínculo exige análise manual pela liderança da igreja antes de ser ativado.',
          );
        } else if (code === 'INVITE_INACTIVE_OR_ROTATED' || code === 'INVITE_NOT_FOUND_OR_INVALID') {
          setInviteState('invite_inactive_or_rotated');
          setErrorMsg('Este QR Code foi pausado, rotacionado ou revogado pela igreja.');
        } else if (code === 'CHURCH_NOT_ACCEPTING_MEMBERSHIPS') {
          setInviteState('not_accepting_memberships');
          setErrorMsg('A igreja suspendeu temporariamente o recebimento de novos vínculos.');
        } else if (code === 'INVITE_STATE_MISSING' || code === 'INVITE_STATE_EXPIRED') {
          setStateEnvelopeSealed(false);
          setErrorMsg('A sessão deste convite expirou. Leia o QR Code da igreja novamente.');
        } else {
          setErrorMsg('Não foi possível confirmar o ingresso nesta igreja.');
        }
        return;
      }

      setAcceptance(data.acceptance);
      setMembershipStatus('active');
    } catch {
      setErrorMsg('Falha de comunicação ao confirmar o ingresso.');
    } finally {
      setSubmitting(false);
    }
  }

  const logoSrc = safeLogoUrl(church.logoUrl);
  const locationLabel = [church.city, church.stateUf].filter(Boolean).join(' · ');
  const originParam = encodeURIComponent(`/i/${church.id}`);

  const isBlockedOrRestricted =
    membershipStatus === 'blocked' ||
    membershipStatus === 'removed_by_church' ||
    membershipStatus === 'rejected';

  const canConfirmExpress =
    !acceptance &&
    inviteState === 'ok_valid' &&
    stateEnvelopeSealed &&
    authenticated &&
    !isBlockedOrRestricted &&
    membershipStatus !== 'active';

  return (
    <article className="mx-auto max-w-xl space-y-6 border border-[#E5E0D5] bg-white/85 p-6 sm:p-8">
      <header className="flex items-start gap-4 border-b border-[#E5E0D5] pb-5">
        {logoSrc && (
          <img
            src={logoSrc}
            alt={`Emblema de ${church.name}`}
            referrerPolicy="no-referrer"
            className="h-14 w-14 shrink-0 border border-[#E5E0D5] bg-white object-cover"
          />
        )}
        <div className="space-y-1">
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#78350F]">
            Convite Institucional ARKA EX
          </p>
          <h1 className="font-editorial text-2xl font-semibold text-[#1C1917] sm:text-3xl">
            {church.name}
          </h1>
          {(church.denomination || locationLabel) && (
            <p className="text-xs text-[#57534E]">
              {[church.denomination, locationLabel].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
      </header>

      {errorMsg && (
        <div
          role="alert"
          className="border border-[#991B1B]/35 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
        >
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="py-6 text-sm text-[#57534E]">
          Verificando elegibilidade do convite institucional...
        </div>
      ) : acceptance ? (
        <section aria-label="Ingresso confirmado" className="space-y-5">
          <div className="space-y-2 border border-[#1E3A8A]/30 bg-[#F3EFE6]/70 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1E3A8A]">
              Vínculo Institucional Ativo
            </p>
            <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
              {acceptance.outcome === 'already_active'
                ? 'Seu vínculo já estava ativo nesta igreja.'
                : acceptance.outcome === 'promoted_from_pending'
                  ? 'Solicitação pendente ativada pelo convite oficial.'
                  : acceptance.outcome === 'rejoined_from_ended_by_user'
                    ? 'Seu retorno à igreja foi confirmado com sucesso.'
                    : 'Você agora participa desta igreja como membro básico.'}
            </h2>
            <p className="text-sm leading-relaxed text-[#57534E]">
              Vínculo básico registrado sem concessão automática de cargos ou permissões administrativas (
              {acceptance.rolesCreated} cargos criados), preservando integralmente seus vínculos anteriores em
              outras igrejas.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              href={`/igrejas/${acceptance.churchSlug || church.slug}`}
              className="inline-flex min-h-[44px] items-center justify-center bg-[#1E3A8A] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1E3A8A]/90"
            >
              Ir para a página da igreja →
            </Link>
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center justify-center border border-[#D6D0C4] px-4 py-2.5 text-sm text-[#1C1917] hover:border-[#1C1917]"
            >
              Diretório público
            </Link>
          </div>
        </section>
      ) : inviteState === 'church_not_verified' ? (
        <section aria-label="Igreja em verificação" className="space-y-4">
          <div className="border border-[#E5E0D5] bg-[#F3EFE6]/60 p-5 text-sm leading-relaxed text-[#1C1917]">
            Esta instituição ainda está em processo de verificação ou com verificação suspensa. O ingresso
            automático por QR Code permanece desativado até a confirmação oficial (D2B-07).
          </div>
          <Link
            href={`/igrejas/${church.slug}`}
            className="inline-flex min-h-[44px] items-center text-sm font-medium text-[#1E3A8A] hover:underline"
          >
            Ver situação pública da igreja →
          </Link>
        </section>
      ) : inviteState === 'not_accepting_memberships' ? (
        <section aria-label="Igreja sem novas adesões" className="space-y-4">
          <div className="border border-[#E5E0D5] bg-[#F3EFE6]/60 p-5 text-sm leading-relaxed text-[#1C1917]">
            No momento, {church.name} não está aceitando novas adesões via convite ou solicitação pública.
            Vínculos ativos existentes permanecem preservados.
          </div>
          <Link
            href={`/igrejas/${church.slug}`}
            className="inline-flex min-h-[44px] items-center text-sm font-medium text-[#1E3A8A] hover:underline"
          >
            Visitar página pública da igreja →
          </Link>
        </section>
      ) : inviteState !== 'ok_valid' || !stateEnvelopeSealed ? (
        <section aria-label="Convite indisponível" className="space-y-4">
          <div className="border border-[#E5E0D5] bg-[#F3EFE6]/60 p-5 text-sm leading-relaxed text-[#1C1917]">
            {inviteState === 'invite_inactive_or_rotated'
              ? 'Este código de convite foi pausado, substituído (rotacionado) ou revogado pela igreja e não é mais válido.'
              : 'Nenhum código de convite válido foi detectado nesta sessão. Se preferir, você pode solicitar ingresso manual na página da igreja.'}
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href={`/igrejas/${church.slug}`}
              className="inline-flex min-h-[44px] items-center justify-center bg-[#1E3A8A] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1E3A8A]/90"
            >
              Ir para {church.name} (Solicitação manual) →
            </Link>
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center justify-center border border-[#D6D0C4] px-4 py-2.5 text-sm text-[#1C1917] hover:border-[#1C1917]"
            >
              Diretório público
            </Link>
          </div>
        </section>
      ) : !authenticated ? (
        <section aria-label="Autenticação necessária antes da confirmação" className="space-y-5">
          <div className="space-y-2 border border-[#E5E0D5] bg-[#F3EFE6]/70 p-5 text-sm leading-relaxed text-[#1C1917]">
            <p className="font-medium text-[#1C1917]">
              Nenhum vínculo é criado apenas ao abrir este convite.
            </p>
            <p className="text-[#57534E]">
              Para participar de <strong className="text-[#1C1917]">{church.name}</strong>, entre na sua
              conta pessoal ou crie um cadastro gratuito. Em seguida, exibiremos a tela de confirmação expressa.
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <Link
              href={`/cadastro?origin=${originParam}`}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center bg-[#1E3A8A] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1E3A8A]/90"
            >
              Participar da igreja — Criar conta
            </Link>
            <Link
              href={`/entrar?origin=${originParam}`}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center border border-[#D6D0C4] bg-[#FBF9F5] px-5 py-2.5 text-sm font-medium text-[#1C1917] hover:border-[#1C1917]"
            >
              Já tenho conta — Entrar
            </Link>
          </div>
        </section>
      ) : membershipStatus === 'active' ? (
        <section aria-label="Vínculo já ativo" className="space-y-5">
          <div className="border border-[#1E3A8A]/30 bg-[#F3EFE6]/70 p-5 text-sm leading-relaxed text-[#1C1917]">
            <p className="font-medium text-[#1E3A8A]">Você já possui vínculo ativo nesta igreja.</p>
            <p className="mt-1 text-[#57534E]">
              Seu histórico, vínculo e eventuais funções ministeriais atuais permanecem preservados sem
              duplicidade (D2B-08).
            </p>
          </div>
          <Link
            href={`/igrejas/${church.slug}`}
            className="inline-flex min-h-[44px] items-center justify-center bg-[#1E3A8A] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1E3A8A]/90"
          >
            Acessar página de {church.name} →
          </Link>
        </section>
      ) : isBlockedOrRestricted ? (
        <section aria-label="Restrição de ingresso" className="space-y-4">
          <div className="border border-[#78350F]/35 bg-[#F3EFE6] p-5 text-sm leading-relaxed text-[#1C1917]">
            {membershipStatus === 'blocked' && (
              <p>
                Sua conta possui restrição ativa de vínculo nesta igreja. O ingresso por QR Code não está
                disponível.
              </p>
            )}
            {membershipStatus === 'removed_by_church' && (
              <p>
                Seu vínculo anterior foi encerrado pela liderança desta igreja. O retorno exige análise e
                reabilitação manual pela igreja (o QR Code não reativa automaticamente).
              </p>
            )}
            {membershipStatus === 'rejected' && (
              <p>
                Sua solicitação anterior não foi aprovada pela igreja. O ingresso automático por QR Code
                não contorna a decisão anterior; caso cabível, solicite nova análise manual.
              </p>
            )}
          </div>
          <Link
            href={`/igrejas/${church.slug}`}
            className="inline-flex min-h-[44px] items-center text-sm font-medium text-[#1E3A8A] hover:underline"
          >
            Voltar para {church.name} →
          </Link>
        </section>
      ) : canConfirmExpress ? (
        <form onSubmit={handleConfirmJoin} className="space-y-5">
          <div className="space-y-2 border border-[#E5E0D5] bg-[#F3EFE6]/70 p-5 text-sm leading-relaxed text-[#1C1917]">
            <p className="font-medium text-[#1E3A8A]">Confirmação Expressa Obrigatória (Fluxo 6A)</p>
            {membershipStatus === 'pending' && (
              <p className="text-[#1C1917]">
                Você possui uma solicitação pendente nesta igreja. Ao confirmar abaixo com este convite oficial,
                seu vínculo será ativado imediatamente.
              </p>
            )}
            {membershipStatus === 'ended_by_user' && (
              <p className="text-[#1C1917]">
                Você encerrou voluntariamente sua participação anterior nesta igreja. Ao confirmar abaixo,
                seu novo vínculo básico será ativado mantendo a rastreabilidade do convite.
              </p>
            )}
            <ul className="list-disc space-y-1 pl-5 text-xs text-[#57534E]">
              <li>Cria somente vínculo institucional básico de membro (sem cargos ou permissões administrativas).</li>
              <li>Seus vínculos e funções em outras igrejas serão 100% preservados (ADR-002).</li>
              <li>Se você fechar esta tela sem confirmar, nenhum vínculo será criado.</li>
            </ul>
          </div>

          <label className="flex min-h-[44px] cursor-pointer items-start gap-3 border border-[#D6D0C4] bg-[#FBF9F5] p-3.5 text-sm text-[#1C1917]">
            <input
              type="checkbox"
              required
              checked={expressConsentChecked}
              onChange={(e) => setExpressConsentChecked(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 border border-[#D6D0C4]"
            />
            <span>
              Confirmo expressamente meu desejo de ingressar como membro básico em{' '}
              <strong>{church.name}</strong>.
            </span>
          </label>

          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              type="submit"
              disabled={!expressConsentChecked || submitting}
              className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center bg-[#1E3A8A] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1E3A8A]/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Confirmando vínculo...' : 'Confirmar meu ingresso nesta igreja'}
            </button>
            <Link
              href={`/igrejas/${church.slug}`}
              className="inline-flex min-h-[44px] items-center justify-center border border-[#D6D0C4] px-4 py-2.5 text-sm text-[#57534E] hover:border-[#1C1917] hover:text-[#1C1917]"
            >
              Cancelar
            </Link>
          </div>
        </form>
      ) : null}
    </article>
  );
}
