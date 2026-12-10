'use client';

import React, { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export const ARKA_CACHE_PREFIX = 'arka-ex-';

export function isArkaOwnedCacheKey(key: string): boolean {
  return typeof key === 'string' && key.startsWith(ARKA_CACHE_PREFIX);
}

/**
 * Mandatory logout cache purge (03-CONTRATOS §4.2 / Governança §8):
 * Deletes ONLY Cache Storage namespaces belonging to ARKA EX (`arka-ex-*`)
 * while preserving third-party/co-origin app caches, and signals the active SW.
 */
export async function purgePwaClientSessionCaches(): Promise<void> {
  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(
        keys.filter((key) => isArkaOwnedCacheKey(key)).map((key) => window.caches.delete(key)),
      );
    }
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      const target = navigator.serviceWorker.controller ?? registration?.active;
      target?.postMessage({ type: 'ARKA_PURGE_CACHES' });
    }
  } catch {
    // Non-blocking fallback when Cache API / SW is disabled in private browser modes
  }
}

export function PwaRuntimeBar() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    setIsOnline(window.navigator.onLine);

    if ('serviceWorker' in window.navigator) {
      window.navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .catch(() => {
          // Ignore unsupported SW registration in local test runners
        });
    }

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  async function handleInstallClick() {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
    }
  }

  return (
    <>
      {!isInstalled && (deferredPrompt || isIOS) && (
        <div className="flex items-center">
          {deferredPrompt ? (
            <button
              type="button"
              onClick={handleInstallClick}
              className="inline-flex cursor-pointer items-center gap-1.5 border border-[#1E3A8A] px-2.5 py-1 text-xs font-medium text-[#1E3A8A] transition-colors hover:bg-[#1E3A8A] hover:text-white"
            >
              Instalar App
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 border border-[#D6D0C4] px-2.5 py-1 text-xs font-medium text-[#1C1917] transition-colors hover:border-[#1E3A8A]"
            >
              Instalar no iOS
            </button>
          )}
        </div>
      )}

      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-sm border border-[#D6D0C4] bg-[#FBF9F5] p-6 shadow-xl">
            <h2 id="ios-install-title" className="font-editorial text-lg font-semibold text-[#1C1917]">
              Instalar ARKA EX no iPhone / iPad
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#57534E]">
              1. Toque no ícone de <strong>Compartilhar</strong> na barra do Safari.
              <br />
              2. Escolha <strong>Adicionar à Tela de Início</strong>.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 w-full cursor-pointer border border-[#D6D0C4] bg-[#F3EFE6] py-2 text-xs font-medium text-[#1C1917] hover:border-[#1E3A8A]"
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-4 left-4 z-50 border border-[#78350F] bg-[#78350F] px-3 py-1.5 text-xs font-medium text-white shadow-lg"
        >
          Sem conexão — recursos autenticados aguardam rede.
        </div>
      )}
    </>
  );
}
