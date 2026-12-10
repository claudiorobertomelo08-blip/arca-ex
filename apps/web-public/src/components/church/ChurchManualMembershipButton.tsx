'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';

interface ChurchManualMembershipButtonProps {
  churchId: string;
  churchSlug: string;
  acceptingMemberships: boolean;
}

export function ChurchManualMembershipButton({
  churchId,
  churchSlug,
  acceptingMemberships,
}: ChurchManualMembershipButtonProps) {
  const [checkedSession, setCheckedSession] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/consumer/session', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    })
      .then((res) => {
        if (active) {
          setAuthenticated(res.ok);
          setCheckedSession(true);
        }
      })
      .catch(() => {
        if (active) {
          setAuthenticated(false);
          setCheckedSession(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (!acceptingMemberships) {
    return null;
  }

  const originSuffix = `?origin=${encodeURIComponent(`/igrejas/${churchSlug}`)}`;

  async function handleManualRequest() {
    setSubmitting(true);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const res = await fetch(`/api/churches/${encodeURIComponent(churchId)}/request-membership`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => ({}))) as {
        status?: string;
        error?: string;
      };

      if (!res.ok) {
        if (data.error === 'MEMBERSHIP_ALREADY_ACTIVE') {
          setStatusMessage('Você já possui vínculo ativo nesta igreja.');
        } else if (data.error === 'MEMBERSHIP_ALREADY_PENDING') {
          setStatusMessage('Sua solicitação manual já está aguardando aprovação da igreja.');
        } else if (data.error === 'MEMBERSHIP_BLOCKED') {
          setErrorMessage('Sua conta possui restrição de vínculo nesta igreja.');
        } else if (data.error === 'CHURCH_NOT_ACCEPTING_MEMBERSHIPS') {
          setErrorMessage('A igreja suspendeu o recebimento de novas solicitações.');
        } else if (res.status === 401) {
          setAuthenticated(false);
          setErrorMessage('Entre na sua conta pessoal para enviar sua solicitação manual.');
        } else {
          setErrorMessage('Não foi possível registrar a solicitação neste momento.');
        }
        return;
      }

      setStatusMessage(
        'Solicitação manual enviada com sucesso (status pendente). A liderança da igreja realizará a aprovação.',
      );
    } catch {
      setErrorMessage('Falha de comunicação ao enviar solicitação.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-2 pt-2">
      {checkedSession && authenticated ? (
        <button
          type="button"
          onClick={handleManualRequest}
          disabled={submitting}
          className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center bg-[#1E3A8A] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1E3A8A]/90 disabled:opacity-60"
        >
          {submitting ? 'Enviando solicitação...' : 'Solicitar vínculo manual'}
        </button>
      ) : (
        <Link
          href={`/entrar${originSuffix}`}
          className="inline-flex min-h-[44px] w-full items-center justify-center border border-[#1E3A8A] px-3.5 py-2 text-xs font-medium text-[#1E3A8A] transition-colors hover:bg-[#1E3A8A] hover:text-white"
        >
          Solicitar vínculo (entrar na conta)
        </Link>
      )}

      {statusMessage && (
        <p role="status" className="text-[11px] leading-snug text-[#1E3A8A]">
          {statusMessage}
        </p>
      )}
      {errorMessage && (
        <p role="alert" className="text-[11px] leading-snug text-[#991B1B]">
          {errorMessage}
        </p>
      )}
    </div>
  );
}
