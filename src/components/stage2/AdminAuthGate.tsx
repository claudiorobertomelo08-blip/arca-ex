import React, { useState } from 'react';
import { ShieldCheck, KeyRound, Lock, Smartphone, ArrowRight } from 'lucide-react';
import { adminClient, AdminApiError } from '../../lib/adminClient';
import type { AuthStatusResponse } from '../../types/stage2';

interface AdminAuthGateProps {
  authStatus: AuthStatusResponse;
  onRefreshStatus: () => Promise<void>;
  onLoginSuccess: (token: string) => Promise<void>;
}

export const AdminAuthGate: React.FC<AdminAuthGateProps> = ({
  authStatus,
  onRefreshStatus,
  onLoginSuccess,
}) => {
  const [claimPasscode, setClaimPasscode] = useState('');
  const [claimConfirm, setClaimConfirm] = useState('');
  const [email, setEmail] = useState(authStatus.accounts[0]?.email ?? 'pastor@esperanca.org');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (claimPasscode.length < 8) {
      setErrorMsg('Defina uma senha inicial com pelo menos 8 caracteres.');
      return;
    }
    if (claimPasscode !== claimConfirm) {
      setErrorMsg('A confirmação da senha não confere.');
      return;
    }

    setBusy(true);
    try {
      await adminClient.claimBootstrap(claimPasscode);
      setInfoMsg('Credenciais locais inicializadas. Utilize o login administrativo ao lado.');
      setPassword(claimPasscode);
      setClaimPasscode('');
      setClaimConfirm('');
      await onRefreshStatus();
    } catch (err) {
      setErrorMsg(
        err instanceof AdminApiError ? err.message : 'Falha ao inicializar credenciais.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await adminClient.login(email, password);
      await onLoginSuccess(res.token);
    } catch (err) {
      if (err instanceof AdminApiError) {
        if (err.code === 'BOOTSTRAP_REQUIRED') {
          setErrorMsg('Reivindique a senha inicial do ambiente antes do primeiro acesso.');
        } else if (err.status === 429) {
          setErrorMsg('Muitas tentativas de autenticação. Aguarde antes de tentar novamente.');
        } else {
          setErrorMsg('Credenciais inválidas para acesso administrativo.');
        }
      } else {
        setErrorMsg('Não foi possível autenticar no servidor administrativo.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100 flex flex-col justify-between">
      <header className="border-b border-slate-800/80 bg-[#0F1420]">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-md bg-amber-600/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <span className="font-semibold tracking-tight text-slate-100">ARKA EX</span>
              <span className="ml-2 text-xs text-slate-400">Administração Web</span>
            </div>
          </div>
          <span className="text-xs font-mono text-slate-400 border border-slate-800 rounded px-2.5 py-1 bg-slate-900/70">
            web_admin · TLS / RLS 14 Elos
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-5 gap-8 items-start">
          {/* Left Context Column */}
          <div className="lg:col-span-2 space-y-5">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-amber-400 mb-2">
                Acesso Exclusivo Administrativo
              </p>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-50 leading-snug">
                Painéis Institucionais e Gestão Soberana
              </h1>
              <p className="mt-3 text-sm text-slate-400 leading-relaxed">
                Ambiente web restrito à administração de igrejas, governança de 14 elos, moderação centralizada e avaliação soberana.
              </p>
            </div>

            <div className="border border-slate-800/90 rounded-lg bg-[#111622] p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
                <Smartphone className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Superfície de Usuários Finais (V1)</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Membros, artistas e visitantes acessam a plataforma exclusivamente pelo aplicativo móvel Expo (Android e iOS). Contas sem perfil administrativo não operam nesta interface web.
              </p>
            </div>

            {authStatus.bootstrapClaimed && (
              <div className="border border-slate-800/90 rounded-lg bg-[#111622] p-4 space-y-2">
                <p className="text-xs font-medium text-slate-300">
                  Contas administrativas configuradas
                </p>
                <div className="space-y-1.5">
                  {authStatus.accounts.map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => setEmail(acc.email)}
                      className={`w-full text-left px-3 py-2 rounded-md border text-xs transition-colors ${
                        email === acc.email
                          ? 'border-amber-500/50 bg-amber-500/10 text-slate-100'
                          : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="font-medium flex items-center justify-between gap-2">
                        <span className="truncate">{acc.displayLabel}</span>
                        {acc.isSovereignAdmin && (
                          <span className="font-mono text-[10px] text-amber-400 shrink-0">
                            2FA
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400 truncate mt-0.5">
                        {acc.email}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Auth Form Column */}
          <div className="lg:col-span-3 border border-slate-800 rounded-lg bg-[#111622] p-6 sm:p-7">
            {!authStatus.bootstrapClaimed ? (
              <form onSubmit={handleClaim} className="space-y-5">
                <div className="flex items-start gap-3 pb-4 border-b border-slate-800/80">
                  <div className="p-2 rounded-md bg-amber-500/10 border border-amber-500/20 text-amber-400">
                    <KeyRound className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-slate-100">
                      Inicialização de Acesso Administrativo Local
                    </h2>
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                      Nenhuma credencial fixa foi gravada no código. Defina a senha inicial desta sessão isolada para habilitar as contas administrativas de teste.
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="claim-passcode"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      Nova senha administrativa inicial (mínimo 8 caracteres)
                    </label>
                    <input
                      id="claim-passcode"
                      type="password"
                      required
                      minLength={8}
                      value={claimPasscode}
                      onChange={(e) => setClaimPasscode(e.target.value)}
                      placeholder="Digite uma senha forte para o ambiente local"
                      className="w-full px-3.5 py-2.5 rounded-md bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="claim-confirm"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      Confirmar senha inicial
                    </label>
                    <input
                      id="claim-confirm"
                      type="password"
                      required
                      minLength={8}
                      value={claimConfirm}
                      onChange={(e) => setClaimConfirm(e.target.value)}
                      placeholder="Repita a senha definida"
                      className="w-full px-3.5 py-2.5 rounded-md bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                {errorMsg && (
                  <div className="p-3 rounded-md bg-rose-950/50 border border-rose-800/70 text-xs text-rose-200">
                    {errorMsg}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-sm font-medium text-slate-950 transition-colors cursor-pointer"
                >
                  <span>{busy ? 'Inicializando...' : 'Inicializar Credenciais do Ambiente'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-5">
                <div className="flex items-start gap-3 pb-4 border-b border-slate-800/80">
                  <div className="p-2 rounded-md bg-slate-800 border border-slate-700 text-amber-400">
                    <Lock className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-slate-100">
                      Autenticação Administrativa
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Sessão protegida com capability <span className="font-mono text-slate-300">web_admin</span> e validação de vínculo em tempo real.
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="login-email"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      E-mail institucional ou soberano
                    </label>
                    <input
                      id="login-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-md bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      Senha
                    </label>
                    <input
                      id="login-password"
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Digite sua senha de acesso"
                      className="w-full px-3.5 py-2.5 rounded-md bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                {infoMsg && (
                  <div className="p-3 rounded-md bg-emerald-950/50 border border-emerald-800/70 text-xs text-emerald-200">
                    {infoMsg}
                  </div>
                )}

                {errorMsg && (
                  <div className="p-3 rounded-md bg-rose-950/50 border border-rose-800/70 text-xs text-rose-200">
                    {errorMsg}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-sm font-medium text-slate-950 transition-colors cursor-pointer"
                >
                  <span>{busy ? 'Autenticando...' : 'Entrar no Painel Administrativo'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-800/80 py-4 px-6">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>ARKA EX · Painel Administrativo Web (Etapa 2)</span>
          <span className="font-mono">Sem exposição de rotas públicas de consumo na Web (ADR-001)</span>
        </div>
      </footer>
    </div>
  );
};
