'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import type { SanitizedOriginSummary } from '../../lib/authOriginServer.ts';

interface ConsumerAuthClientProps {
  mode: 'login' | 'signup' | 'recovery';
  originSummary: SanitizedOriginSummary;
  sandboxModeEnabled?: boolean;
}

export function ConsumerAuthClient({
  mode,
  originSummary,
  sandboxModeEnabled = false,
}: ConsumerAuthClientProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [requireVerification, setRequireVerification] = useState(false);

  const [googlePanelOpen, setGooglePanelOpen] = useState(false);
  const [googleEmail, setGoogleEmail] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [sandboxVerifyPath, setSandboxVerifyPath] = useState<string | null>(null);

  const originQuerySuffix = originSummary.originPath
    ? `?origin=${encodeURIComponent(originSummary.originPath)}`
    : '';

  async function handlePrimarySubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    setSandboxVerifyPath(null);

    try {
      if (mode === 'recovery') {
        const res = await fetch('/api/auth/consumer/recover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          message?: string;
          error?: string;
        };
        if (!res.ok) {
          setErrorMessage(data.message || 'Não foi possível processar sua solicitação.');
          return;
        }
        setSuccessMessage(
          data.message ||
            'Se o endereço informado estiver apto para recuperação por senha, as instruções foram encaminhadas.',
        );
        return;
      }

      const endpoint =
        mode === 'signup' ? '/api/auth/consumer/signup' : '/api/auth/consumer/login';

      const payload: Record<string, unknown> = {
        email,
        password,
        ...(originSummary.originPath ? { origin: originSummary.originPath } : {}),
      };

      if (mode === 'signup') {
        if (displayName.trim()) payload.displayName = displayName.trim();
        if (requireVerification) payload.requireEmailVerification = true;
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        outcome?: string;
        message?: string;
        error?: string;
        callbackPath?: string | null;
        sandboxVerificationCode?: string;
      };

      if (!res.ok) {
        setErrorMessage(data.message || 'Credenciais inválidas ou dados incorretos.');
        return;
      }

      if (data.outcome === 'verification_required' && data.sandboxVerificationCode) {
        setSuccessMessage(data.message || 'Conta criada. Confirme o e-mail para ativar.');
        setSandboxVerifyPath(
          `/auth/callback?sandbox_verify=${encodeURIComponent(data.sandboxVerificationCode)}`,
        );
        return;
      }

      if (data.outcome === 'anti_enumeration_accepted') {
        setSuccessMessage(
          data.message ||
            'Se o endereço informado puder ser cadastrado, as instruções de acesso foram preparadas.',
        );
        return;
      }

      setSuccessMessage(data.message || 'Autenticação concluída. Redirecionando...');
      const nextRelative =
        typeof data.callbackPath === 'string' &&
        data.callbackPath.startsWith('/') &&
        !data.callbackPath.startsWith('//')
          ? data.callbackPath
          : '/auth/callback';
      window.location.assign(nextRelative);
    } catch {
      setErrorMessage('Falha de comunicação com o servidor de autenticação.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleButtonClick() {
    if (sandboxModeEnabled) {
      setGooglePanelOpen((prev) => !prev);
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await fetch('/api/auth/consumer/oauth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'start',
          ...(originSummary.originPath ? { origin: originSummary.originPath } : {}),
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        authorizeUrl?: string;
      };

      if (!res.ok || !data.authorizeUrl) {
        setErrorMessage(
          data.message ||
            'Autenticação Google via provedor GoTrue indisponível neste ambiente.',
        );
        return;
      }

      let targetUrl: URL;
      try {
        targetUrl = new URL(data.authorizeUrl);
      } catch {
        setErrorMessage('URL de autorização do provedor inválida.');
        return;
      }

      if (targetUrl.protocol !== 'https:' && targetUrl.protocol !== 'http:') {
        setErrorMessage('Protocolo de redirecionamento OAuth bloqueado.');
        return;
      }

      window.location.assign(targetUrl.toString());
    } catch {
      setErrorMessage('Falha ao iniciar fluxo Google OAuth.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleSandboxSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sandboxModeEnabled) return;
    setSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const normalized = googleEmail.trim().toLowerCase();
      const res = await fetch('/api/auth/consumer/oauth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'google',
          email: normalized,
          emailVerified: true,
          providerSubject: `google-sandbox:${normalized}`,
          ...(originSummary.originPath ? { origin: originSummary.originPath } : {}),
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        callbackPath?: string | null;
      };

      if (!res.ok) {
        setErrorMessage(data.message || 'Não foi possível concluir a simulação Google no sandbox.');
        return;
      }

      setSuccessMessage('Identidade Google simulada no sandbox. Redirecionando...');
      const nextRelative =
        typeof data.callbackPath === 'string' &&
        data.callbackPath.startsWith('/') &&
        !data.callbackPath.startsWith('//')
          ? data.callbackPath
          : '/auth/callback';
      window.location.assign(nextRelative);
    } catch {
      setErrorMessage('Falha ao conectar ao fluxo Google OAuth.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg space-y-6 border border-[#E5E0D5] bg-white/80 p-8">
      <header className="space-y-2 border-b border-[#E5E0D5] pb-5">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#78350F]">
          {mode === 'login' && 'Acesso à Conta'}
          {mode === 'signup' && 'Novo Cadastro'}
          {mode === 'recovery' && 'Recuperação de Acesso'}
        </p>
        <h1 className="font-editorial text-3xl font-semibold text-[#1C1917]">
          {mode === 'login' && 'Entrar no ARKA EX'}
          {mode === 'signup' && 'Criar sua conta no ARKA EX'}
          {mode === 'recovery' && 'Recuperar acesso por e-mail'}
        </h1>
        <p className="text-sm leading-relaxed text-[#57534E]">
          {mode === 'login' &&
            'Identidade única (Elo 1/2) sem vínculos automáticos. Nenhuma membresia é criada sem sua confirmação expressa.'}
          {mode === 'signup' &&
            'Sua conta pessoal é independente de igrejas. Após confirmar sua identidade, você retorna com segurança à página de origem.'}
          {mode === 'recovery' &&
            'Informe o e-mail da sua conta. Por segurança, a resposta é idêntica independentemente de o endereço existir ou usar Google.'}
        </p>
      </header>

      {originSummary.validChurchOrigin && originSummary.churchName && (
        <section
          aria-label="Contexto institucional preservado"
          className="border border-[#1E3A8A]/25 bg-[#F3EFE6]/70 px-4 py-3 text-xs text-[#1C1917]"
        >
          <p className="font-medium text-[#1E3A8A]">Origem preservada com segurança</p>
          <p className="mt-1 text-[#57534E]">
            Após concluir a autenticação, você retornará para{' '}
            <strong className="font-medium text-[#1C1917]">{originSummary.churchName}</strong>.
            Este login não cria vínculo de membresia automaticamente.
          </p>
        </section>
      )}

      {originSummary.rejectedNotice && (
        <section
          aria-label="Aviso de segurança sobre origem"
          className="border border-[#78350F]/30 bg-[#F3EFE6] px-4 py-3 text-xs text-[#78350F]"
        >
          {originSummary.rejectedNotice}
        </section>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="border border-[#991B1B]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
        >
          {errorMessage}
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="space-y-3 border border-[#1E3A8A]/30 bg-[#F3EFE6]/60 px-4 py-3 text-sm text-[#1C1917]"
        >
          <p>{successMessage}</p>
          {sandboxVerifyPath && (
            <Link
              href={sandboxVerifyPath}
              className="inline-block border border-[#1E3A8A] bg-[#1E3A8A] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E3A8A]/90"
            >
              Confirmar e-mail agora (Sandbox) →
            </Link>
          )}
        </div>
      )}

      <form onSubmit={handlePrimarySubmit} className="space-y-4">
        {mode === 'signup' && (
          <div>
            <label
              htmlFor="auth-display-name"
              className="block text-xs font-medium uppercase tracking-[0.1em] text-[#57534E]"
            >
              Nome de exibição (opcional)
            </label>
            <input
              id="auth-display-name"
              name="displayName"
              type="text"
              autoComplete="name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Ex.: Maria Clara"
              className="mt-1.5 w-full border border-[#D6D0C4] bg-[#FBF9F5] px-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>
        )}

        <div>
          <label
            htmlFor="auth-email"
            className="block text-xs font-medium uppercase tracking-[0.1em] text-[#57534E]"
          >
            E-mail
          </label>
          <input
            id="auth-email"
            name="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nome@exemplo.org"
            className="mt-1.5 w-full border border-[#D6D0C4] bg-[#FBF9F5] px-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#1E3A8A] focus:outline-none"
          />
        </div>

        {mode !== 'recovery' && (
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium uppercase tracking-[0.1em] text-[#57534E]"
              >
                Senha
              </label>
              {mode === 'login' && (
                <Link
                  href="/recuperar-acesso"
                  className="text-xs text-[#1E3A8A] hover:underline"
                >
                  Esqueci minha senha
                </Link>
              )}
            </div>
            <input
              id="auth-password"
              name="password"
              type="password"
              required
              minLength={8}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo 8 caracteres"
              className="mt-1.5 w-full border border-[#D6D0C4] bg-[#FBF9F5] px-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>
        )}

        {mode === 'signup' && sandboxModeEnabled && (
          <label className="flex items-center gap-2 text-xs text-[#57534E]">
            <input
              type="checkbox"
              checked={requireVerification}
              onChange={(e) => setRequireVerification(e.target.checked)}
              className="h-4 w-4 border border-[#D6D0C4]"
            />
            Exigir confirmação de e-mail simulada em etapa separada (apenas sandbox)
          </label>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full bg-[#1E3A8A] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1E3A8A]/90 disabled:opacity-60"
        >
          {submitting
            ? 'Processando...'
            : mode === 'login'
              ? 'Entrar com e-mail e senha'
              : mode === 'signup'
                ? 'Criar conta com e-mail'
                : 'Solicitar recuperação de acesso'}
        </button>
      </form>

      {mode !== 'recovery' && (
        <div className="space-y-3 border-t border-[#E5E0D5] pt-5">
          <button
            type="button"
            onClick={handleGoogleButtonClick}
            disabled={submitting}
            className="w-full border border-[#D6D0C4] bg-[#FBF9F5] px-4 py-2.5 text-sm font-medium text-[#1C1917] transition-colors hover:border-[#1C1917] disabled:opacity-60"
          >
            Continuar com Google
          </button>

          {sandboxModeEnabled && googlePanelOpen && (
            <form
              onSubmit={handleGoogleSandboxSubmit}
              className="space-y-3 border border-[#78350F]/40 bg-[#F3EFE6]/80 p-4"
            >
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#78350F]">
                SIMULAÇÃO ISOLADA DE TESTES (NÃO É PRODUÇÃO)
              </p>
              <p className="text-xs leading-relaxed text-[#57534E]">
                Este formulário simula um provedor Google apenas em desenvolvimento/testes locais
                sobre PGlite isolado. Em produção, este painel nunca é renderizado nem aceito pela
                API.
              </p>
              <div>
                <label
                  htmlFor="google-sandbox-email"
                  className="block text-xs font-medium text-[#57534E]"
                >
                  E-mail simulado para teste local (Sandbox)
                </label>
                <input
                  id="google-sandbox-email"
                  type="email"
                  required
                  value={googleEmail}
                  onChange={(e) => setGoogleEmail(e.target.value)}
                  placeholder="conta.google@exemplo.org"
                  className="mt-1 w-full border border-[#D6D0C4] bg-white px-3 py-2 text-sm text-[#1C1917]"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-[#1C1917] px-3 py-2 text-xs font-medium text-white hover:bg-[#1C1917]/90 disabled:opacity-60"
              >
                Executar simulação Google (Sandbox)
              </button>
            </form>
          )}
        </div>
      )}

      {mode === 'recovery' && (
        <div className="border-t border-[#E5E0D5] pt-4 text-xs leading-relaxed text-[#57534E]">
          Contas criadas exclusivamente via Google não possuem senha local paralela (OBS-38) e
          devem utilizar o botão <strong>Continuar com Google</strong> na página de entrada.
        </div>
      )}

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E0D5] pt-4 text-xs text-[#57534E]">
        {mode === 'login' ? (
          <span>
            Ainda não possui conta?{' '}
            <Link href={`/cadastro${originQuerySuffix}`} className="font-medium text-[#1E3A8A] hover:underline">
              Criar conta
            </Link>
          </span>
        ) : (
          <span>
            Já possui conta?{' '}
            <Link href={`/entrar${originQuerySuffix}`} className="font-medium text-[#1E3A8A] hover:underline">
              Entrar
            </Link>
          </span>
        )}
        <Link href="/" className="text-[#57534E] hover:text-[#1C1917] hover:underline">
          ← Diretório público
        </Link>
      </footer>
    </div>
  );
}
