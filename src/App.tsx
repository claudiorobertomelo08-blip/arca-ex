import React, { useCallback, useEffect, useState } from 'react';
import { adminClient } from './lib/adminClient';
import type { AdminSession, AuthStatusResponse } from './types/stage2';
import { AdminAuthGate } from './components/stage2/AdminAuthGate';
import { AdminShell, type ActiveWorkspaceSurface } from './components/stage2/AdminShell';

export interface AppProps {
  initialSurface?: ActiveWorkspaceSurface;
}

export default function App({ initialSurface }: AppProps) {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [session, setSession] = useState<AdminSession | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);

  const loadAuthStatus = useCallback(async () => {
    try {
      const status = await adminClient.getAuthStatus();
      setAuthStatus(status);
      setBootError(null);
    } catch {
      setBootError('Não foi possível conectar ao backend administrativo da Etapa 2.');
    }
  }, []);

  useEffect(() => {
    void loadAuthStatus();
  }, [loadAuthStatus]);

  const refreshSession = useCallback(
    async (overrideToken?: string) => {
      const activeToken = overrideToken ?? token;
      if (!activeToken) return;
      if (overrideToken) {
        setToken(overrideToken);
      }
      const nextSession = await adminClient.getSession(activeToken);
      setSession(nextSession);
    },
    [token],
  );

  const handleSignOut = () => {
    setToken(null);
    setSession(null);
    void loadAuthStatus();
  };

  if (bootError) {
    return (
      <div className="min-h-screen bg-[#0B0F17] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md border border-rose-800/70 rounded-lg bg-[#111622] p-6 space-y-3">
          <h1 className="text-base font-semibold text-rose-200">
            Falha de inicialização administrativa
          </h1>
          <p className="text-xs text-slate-300 leading-relaxed">{bootError}</p>
          <button
            type="button"
            onClick={() => void loadAuthStatus()}
            className="px-4 py-2 rounded bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-slate-950 cursor-pointer"
          >
            Tentar novamente
          </button>
        </div>
      </div>
    );
  }

  if (!authStatus) {
    return (
      <div className="min-h-screen bg-[#0B0F17] text-slate-400 flex items-center justify-center text-xs font-mono">
        Inicializando ambiente administrativo ARKA EX...
      </div>
    );
  }

  if (!token || !session) {
    return (
      <AdminAuthGate
        authStatus={authStatus}
        onRefreshStatus={loadAuthStatus}
        onLoginSuccess={async (newToken) => {
          await refreshSession(newToken);
        }}
      />
    );
  }

  return (
    <AdminShell
      token={token}
      session={session}
      initialSurface={initialSurface}
      onRefreshSession={refreshSession}
      onSignOut={handleSignOut}
    />
  );
}
