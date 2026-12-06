import React, { useEffect, useState } from 'react';
import { ShieldAlert, Copy, Check, KeyRound } from 'lucide-react';
import { adminClient, AdminApiError } from '../../lib/adminClient';

interface TotpChallengeModalProps {
  token: string;
  totpEnrolled: boolean;
  onVerifiedAal2: (upgradedToken: string) => Promise<void>;
  onCancel?: () => void;
}

export const TotpChallengeModal: React.FC<TotpChallengeModalProps> = ({
  token,
  totpEnrolled,
  onVerifiedAal2,
  onCancel,
}) => {
  const [secretBase32, setSecretBase32] = useState<string | null>(null);
  const [otpauthUri, setOtpauthUri] = useState<string | null>(null);
  const [alreadyEnrolled, setAlreadyEnrolled] = useState(totpEnrolled);
  const [code, setCode] = useState('');
  const [loadingEnroll, setLoadingEnroll] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copiedField, setCopiedField] = useState<'secret' | 'uri' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!totpEnrolled) {
      setLoadingEnroll(true);
      adminClient
        .enrollTotp(token)
        .then((res) => {
          if (!active) return;
          setAlreadyEnrolled(res.alreadyEnrolled);
          setSecretBase32(res.secretBase32);
          setOtpauthUri(res.otpauthUri);
        })
        .catch((err) => {
          if (!active) return;
          setErrorMsg(
            err instanceof AdminApiError ? err.message : 'Erro ao preparar fator TOTP.',
          );
        })
        .finally(() => {
          if (active) setLoadingEnroll(false);
        });
    }
    return () => {
      active = false;
    };
  }, [token, totpEnrolled]);

  const handleCopy = async (text: string, field: 'secret' | 'uri') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Clipboard API unavailable in restricted iframe contexts
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleaned = code.replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleaned)) {
      setErrorMsg('Informe o código numérico de 6 dígitos do seu autenticador TOTP.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await adminClient.verifyTotp(token, cleaned);
      await onVerifiedAal2(res.token);
    } catch (err) {
      if (err instanceof AdminApiError) {
        if (err.code === 'TOTP_CODE_ALREADY_USED') {
          setErrorMsg('Código já utilizado nesta janela de 30s. Aguarde o próximo código.');
        } else {
          setErrorMsg('Código TOTP inválido. Verifique o relógio do dispositivo e tente novamente.');
        }
      } else {
        setErrorMsg('Falha ao validar segundo fator TOTP.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="border border-slate-800 rounded-lg bg-[#111622] p-6 max-w-xl mx-auto space-y-5">
      <div className="flex items-start gap-3 pb-4 border-b border-slate-800/80">
        <div className="p-2 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-400">
          <ShieldAlert className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Verificação Obrigatória em Duas Etapas (2FA · aal2)
          </h2>
          <p className="text-xs text-slate-400 mt-1 leading-relaxed">
            O Painel Soberano da Gestão Gospel X exige confirmação TOTP RFC 6238 antes de liberar contadores operacionais, verificação de igrejas, avaliação artística ou moderação.
          </p>
        </div>
      </div>

      {loadingEnroll ? (
        <div className="py-6 text-xs text-slate-400 font-mono">
          Gerando chave TOTP segura...
        </div>
      ) : (
        !alreadyEnrolled &&
        secretBase32 && (
          <div className="rounded-md border border-slate-800 bg-[#0B0F17] p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-medium text-amber-300">
              <KeyRound className="w-4 h-4" />
              <span>Configuração Inicial do Aplicativo Autenticador</span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Adicione esta chave manualmente no seu aplicativo autenticador (Google Authenticator, 1Password, Authy ou compatível TOTP SHA-1 / 6 dígitos / 30s). A chave não será exibida novamente após a ativação.
            </p>

            <div>
              <div className="text-[11px] text-slate-400 mb-1">Chave secreta (Base32)</div>
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded bg-slate-900 border border-slate-800">
                <code className="text-xs font-mono text-amber-300 tracking-wider break-all">
                  {secretBase32}
                </code>
                <button
                  type="button"
                  onClick={() => handleCopy(secretBase32, 'secret')}
                  className="text-xs text-slate-400 hover:text-slate-200 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {copiedField === 'secret' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedField === 'secret' ? 'Copiado' : 'Copiar'}</span>
                </button>
              </div>
            </div>

            {otpauthUri && (
              <div>
                <div className="text-[11px] text-slate-400 mb-1">URI otpauth://</div>
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded bg-slate-900 border border-slate-800">
                  <code className="text-[11px] font-mono text-slate-300 break-all">
                    {otpauthUri}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy(otpauthUri, 'uri')}
                    className="text-xs text-slate-400 hover:text-slate-200 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {copiedField === 'uri' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedField === 'uri' ? 'Copiado' : 'Copiar'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="totp-code"
            className="block text-xs font-medium text-slate-300 mb-1.5"
          >
            Código TOTP de 6 dígitos
          </label>
          <input
            id="totp-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="000000"
            className="w-full px-4 py-2.5 rounded-md bg-[#0B0F17] border border-slate-700 text-lg font-mono tracking-[0.35em] text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-amber-500"
          />
        </div>

        {errorMsg && (
          <div className="p-3 rounded-md bg-rose-950/50 border border-rose-800/70 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-1">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 rounded-md border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              Voltar ao Painel da Igreja
            </button>
          )}
          <button
            type="submit"
            disabled={submitting || code.length !== 6}
            className="px-4 py-2 rounded-md bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-xs font-semibold text-slate-950 transition-colors cursor-pointer"
          >
            {submitting ? 'Validando aal2...' : 'Confirmar Segundo Fator (aal2)'}
          </button>
        </div>
      </form>
    </div>
  );
};
