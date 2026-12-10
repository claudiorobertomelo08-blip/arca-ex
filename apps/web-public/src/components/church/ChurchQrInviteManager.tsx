'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { ChurchInviteSummary } from '../../../../../src/types/stage2b.ts';

interface QrAssetsPayload {
  joinUrl: string;
  svg: string;
  pngDataUrl: string;
  svgFilename: string;
  pngFilename: string;
}

interface OverviewPayload {
  church?: {
    id: string;
    slug: string;
    name: string;
    verification_status: 'pending' | 'verified' | 'rejected';
    accepting_memberships: boolean;
  };
  permissions?: {
    can_edit_church: boolean;
  };
  error?: string;
}

interface ChurchQrInviteManagerProps {
  churchId: string;
}

export function ChurchQrInviteManager({ churchId }: ChurchQrInviteManagerProps) {
  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [forbiddenMsg, setForbiddenMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const [churchName, setChurchName] = useState<string>('');
  const [churchSlug, setChurchSlug] = useState<string>('');
  const [verificationStatus, setVerificationStatus] = useState<
    'pending' | 'verified' | 'rejected' | null
  >(null);
  const [acceptingMemberships, setAcceptingMemberships] = useState(true);
  const [canManageChurch, setCanManageChurch] = useState(false);

  const [invites, setInvites] = useState<ChurchInviteSummary[]>([]);
  const [confirmManager, setConfirmManager] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sessionQr, setSessionQr] = useState<{
    joinPath: string;
    qrAssets: QrAssetsPayload;
  } | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    setForbiddenMsg(null);
    setUnauthenticated(false);

    try {
      const overviewRes = await fetch(`/api/churches/${encodeURIComponent(churchId)}/overview`, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (overviewRes.status === 401) {
        setUnauthenticated(true);
        return;
      }
      if (overviewRes.status === 403) {
        setForbiddenMsg(
          'Acesso restrito a gestores com vínculo ativo e permissão na cadeia de 14 elos desta igreja.',
        );
        return;
      }

      const overviewData = (await overviewRes.json().catch(() => ({}))) as OverviewPayload;
      if (!overviewRes.ok || !overviewData.church) {
        setErrorMsg('Não foi possível carregar os dados desta igreja.');
        return;
      }

      setChurchName(overviewData.church.name);
      setChurchSlug(overviewData.church.slug);
      setVerificationStatus(overviewData.church.verification_status);
      setAcceptingMemberships(overviewData.church.accepting_memberships);
      setCanManageChurch(Boolean(overviewData.permissions?.can_edit_church));

      const invRes = await fetch(`/api/churches/${encodeURIComponent(churchId)}/invites`, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (invRes.ok) {
        const invData = (await invRes.json().catch(() => ({}))) as {
          invites?: ChurchInviteSummary[];
        };
        setInvites(invData.invites ?? []);
      } else {
        setInvites([]);
      }
    } catch {
      setErrorMsg('Falha de comunicação ao consultar convites da igreja.');
    } finally {
      setLoading(false);
    }
  }, [churchId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  async function runInviteAction(action: 'activate' | 'pause' | 'resume' | 'rotate' | 'revoke') {
    setBusy(true);
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      const publicOrigin = typeof window !== 'undefined' ? window.location.origin : undefined;
      const res = await fetch(
        `/api/churches/${encodeURIComponent(churchId)}/invites/${action}`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            confirmManager: action === 'activate' || action === 'rotate' ? confirmManager : undefined,
            publicOrigin,
          }),
        },
      );
      const data = (await res.json().catch(() => ({}))) as {
        joinPath?: string;
        qrAssets?: QrAssetsPayload;
        error?: string;
        message?: string;
      };

      if (!res.ok) {
        setErrorMsg(data.message || data.error || 'Operação recusada pelo servidor.');
        return;
      }

      if ((action === 'activate' || action === 'rotate') && data.joinPath && data.qrAssets) {
        setSessionQr({ joinPath: data.joinPath, qrAssets: data.qrAssets });
        setConfirmManager(false);
      } else if (action === 'pause' || action === 'revoke') {
        setSessionQr(null);
      }

      setFeedbackMsg('Estado do convite atualizado com sucesso.');
      await loadWorkspace();
    } catch {
      setErrorMsg('Falha ao atualizar convite institucional.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDownload(format: 'svg' | 'png') {
    if (!sessionQr) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const publicOrigin = typeof window !== 'undefined' ? window.location.origin : undefined;
      const res = await fetch(`/api/churches/${encodeURIComponent(churchId)}/invites/qr`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          joinPath: sessionQr.joinPath,
          format,
          publicOrigin,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorMsg(`Falha ao baixar QR (${data.error || res.status}).`);
        return;
      }
      const disposition = res.headers.get('Content-Disposition') || '';
      const match = /filename="([^"]+)"/.exec(disposition);
      const filename = match?.[1] ?? `church-qr.${format}`;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setFeedbackMsg(`Arquivo ${filename} baixado.`);
    } catch {
      setErrorMsg('Erro ao gerar download local do QR Code.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy() {
    if (!sessionQr) return;
    try {
      await navigator.clipboard.writeText(sessionQr.qrAssets.joinUrl);
      setFeedbackMsg('Endereço de convite da igreja copiado.');
    } catch {
      setErrorMsg('Não foi possível copiar para a área de transferência.');
    }
  }

  async function handleShare() {
    if (!sessionQr) return;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Convite — ${churchName}`,
          text: `Acesse o convite oficial de ${churchName}:`,
          url: sessionQr.qrAssets.joinUrl,
        });
        setFeedbackMsg('Endereço oficial compartilhado.');
        return;
      } catch {
        // Fallback to clipboard copy
      }
    }
    await handleCopy();
  }

  const originPath = encodeURIComponent(`/igreja/${churchId}/convites`);

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl border border-[#E5E0D5] bg-white/80 p-6 text-sm text-[#57534E]">
        Validando sessão e permissões institucionais em tempo real...
      </div>
    );
  }

  if (unauthenticated) {
    return (
      <section className="mx-auto max-w-2xl space-y-4 border border-[#E5E0D5] bg-white/85 p-8">
        <h1 className="font-editorial text-2xl font-semibold text-[#1C1917]">
          Gestão de QR Code e Convite da Igreja
        </h1>
        <p className="text-sm leading-relaxed text-[#57534E]">
          Entre com sua conta pessoal autorizada na cadeia de 14 elos desta igreja para gerenciar o convite oficial via Web/PWA.
        </p>
        <Link
          href={`/entrar?origin=${originPath}`}
          className="inline-flex min-h-[44px] items-center justify-center bg-[#1E3A8A] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1E3A8A]/90"
        >
          Entrar para gerenciar convites →
        </Link>
      </section>
    );
  }

  if (forbiddenMsg) {
    return (
      <section className="mx-auto max-w-2xl space-y-4 border border-[#991B1B]/30 bg-[#FEF2F2] p-8 text-sm text-[#991B1B]">
        <h1 className="font-editorial text-2xl font-semibold">Acesso não autorizado</h1>
        <p>{forbiddenMsg}</p>
        <Link href="/" className="inline-block font-medium text-[#1E3A8A] hover:underline">
          ← Voltar ao diretório público
        </Link>
      </section>
    );
  }

  const activeInvite = invites.find((i) => i.status === 'active') ?? null;
  const pausedInvite = invites.find((i) => i.status === 'paused') ?? null;
  const currentInvite = activeInvite ?? pausedInvite;

  return (
    <article className="mx-auto max-w-3xl space-y-6 border border-[#E5E0D5] bg-white/85 p-6 sm:p-8">
      <header className="space-y-2 border-b border-[#E5E0D5] pb-5">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#78350F]">
          Gestão Institucional Web/PWA · Paridade 14 Elos
        </p>
        <h1 className="font-editorial text-2xl font-semibold text-[#1C1917] sm:text-3xl">
          {churchName || 'Igreja'} — QR Code & Convite Oficial
        </h1>
        <p className="text-xs text-[#57534E]">
          Verificação: {verificationStatus} · Solicitações (Nível 1):{' '}
          {acceptingMemberships ? 'ativas' : 'suspensas'}
        </p>
      </header>

      {feedbackMsg && (
        <div role="status" className="border border-[#1E3A8A]/35 bg-[#F3EFE6] px-4 py-3 text-sm text-[#1E3A8A]">
          {feedbackMsg}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="border border-[#991B1B]/35 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
          {errorMsg}
        </div>
      )}

      {verificationStatus !== 'verified' ? (
        <div className="border border-[#E5E0D5] bg-[#F3EFE6]/70 p-5 text-sm leading-relaxed text-[#1C1917]">
          Esta igreja ainda não concluiu a verificação institucional (<code className="font-mono">verified</code>). Conforme D2B-07, a ativação e o compartilhamento de QR Code permanecem bloqueados até a confirmação oficial.
        </div>
      ) : !canManageChurch ? (
        <div className="border border-[#E5E0D5] bg-[#F3EFE6]/70 p-5 text-sm text-[#57534E]">
          Seu vínculo ativo não possui permissão <code className="font-mono">churches:manage_church</code> para gerenciar convites desta igreja.
        </div>
      ) : (
        <div className="space-y-6">
          <div className="space-y-4 border border-[#E5E0D5] bg-[#F3EFE6]/60 p-5">
            <p className="text-sm font-medium text-[#1C1917]">
              Estado do Convite (Nível 2):{' '}
              {currentInvite ? `${currentInvite.status} (${currentInvite.tokenPrefix})` : 'Nenhum ativo'}
            </p>

            <label className="flex min-h-[44px] cursor-pointer items-start gap-3 border border-[#D6D0C4] bg-[#FBF9F5] p-3 text-xs text-[#1C1917]">
              <input
                type="checkbox"
                checked={confirmManager}
                onChange={(e) => setConfirmManager(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0"
              />
              <span>
                Confirmo expressamente a ativação ou rotação do código de convite institucional (gera vínculo básico imediato sem cargos).
              </span>
            </label>

            <div className="flex flex-wrap gap-3">
              {!currentInvite && (
                <button
                  type="button"
                  disabled={!confirmManager || busy}
                  onClick={() => void runInviteAction('activate')}
                  className="inline-flex min-h-[44px] cursor-pointer items-center justify-center bg-[#1E3A8A] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E3A8A]/90 disabled:opacity-50"
                >
                  Ativar QR Code Institucional
                </button>
              )}

              {activeInvite && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runInviteAction('pause')}
                  className="inline-flex min-h-[44px] cursor-pointer items-center justify-center border border-[#78350F] px-4 py-2 text-xs font-medium text-[#78350F] hover:bg-[#78350F] hover:text-white"
                >
                  Pausar Convite
                </button>
              )}

              {pausedInvite && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runInviteAction('resume')}
                  className="inline-flex min-h-[44px] cursor-pointer items-center justify-center bg-[#1E3A8A] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E3A8A]/90"
                >
                  Reativar Convite
                </button>
              )}

              {currentInvite && (
                <>
                  <button
                    type="button"
                    disabled={!confirmManager || busy}
                    onClick={() => void runInviteAction('rotate')}
                    className="inline-flex min-h-[44px] cursor-pointer items-center justify-center border border-[#1C1917] px-4 py-2 text-xs font-medium text-[#1C1917] hover:bg-[#1C1917] hover:text-white disabled:opacity-50"
                  >
                    Rotacionar Código
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runInviteAction('revoke')}
                    className="inline-flex min-h-[44px] cursor-pointer items-center justify-center border border-[#991B1B] px-4 py-2 text-xs font-medium text-[#991B1B] hover:bg-[#991B1B] hover:text-white"
                  >
                    Revogar
                  </button>
                </>
              )}
            </div>
          </div>

          {sessionQr && activeInvite && (
            <div className="grid gap-6 border border-[#E5E0D5] bg-[#FBF9F5] p-5 sm:grid-cols-[200px_1fr]">
              <div className="flex items-center justify-center border border-[#D6D0C4] bg-white p-3">
                <img
                  src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(sessionQr.qrAssets.svg)}`}
                  alt={`QR Code de ${churchName}`}
                  referrerPolicy="no-referrer"
                  className="h-44 w-44 object-contain"
                />
              </div>

              <div className="space-y-3">
                <p className="font-mono text-xs break-all border border-[#E5E0D5] bg-white p-2.5 text-[#1C1917]">
                  {sessionQr.qrAssets.joinUrl}
                </p>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDownload('svg')}
                    className="inline-flex min-h-[44px] cursor-pointer items-center justify-center bg-[#1E3A8A] px-3.5 py-2 text-xs font-medium text-white"
                  >
                    Baixar SVG
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDownload('png')}
                    className="inline-flex min-h-[44px] cursor-pointer items-center justify-center border border-[#1E3A8A] px-3.5 py-2 text-xs font-medium text-[#1E3A8A]"
                  >
                    Baixar PNG 1024×1024
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="inline-flex min-h-[44px] cursor-pointer items-center justify-center border border-[#D6D0C4] px-3.5 py-2 text-xs font-medium text-[#1C1917]"
                  >
                    Copiar endereço de convite da igreja
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleShare()}
                    className="inline-flex min-h-[44px] cursor-pointer items-center justify-center border border-[#D6D0C4] px-3.5 py-2 text-xs font-medium text-[#1C1917]"
                  >
                    Compartilhar
                  </button>
                </div>
              </div>
            </div>
          )}

          {churchSlug && (
            <div className="border-t border-[#E5E0D5] pt-4 text-xs">
              <Link href={`/igrejas/${churchSlug}`} className="font-medium text-[#1E3A8A] hover:underline">
                ← Ver página pública da igreja
              </Link>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
