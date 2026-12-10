import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import './globals.css';
import { getPublicSiteOrigin } from '../lib/seo.ts';
import { PwaRuntimeBar } from '../components/pwa/PwaRuntimeBar.tsx';

export const viewport: Viewport = {
  themeColor: '#1E3A8A',
  width: 'device-width',
  initialScale: 1,
};

export function generateMetadata(): Metadata {
  const origin = getPublicSiteOrigin();
  return {
    metadataBase: new URL(origin),
    title: {
      default: 'ARKA EX — Diretório Institucional de Igrejas',
      template: '%s',
    },
    description:
      'Portal público institucional do ARKA EX para consulta verificada de igrejas, horários de cultos, avisos e documentos oficiais.',
    appleWebApp: {
      capable: true,
      statusBarStyle: 'default',
      title: 'ARKA EX',
    },
    icons: {
      icon: '/icon.svg',
      apple: '/apple-touch-icon.png',
    },
    openGraph: {
      type: 'website',
      locale: 'pt_BR',
      siteName: 'ARKA EX',
    },
  };
}

export default function PublicRootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="min-h-screen bg-[#FBF9F5] text-[#1C1917] antialiased selection:bg-[#1E3A8A]/15 selection:text-[#1E3A8A]">
        <header className="border-b border-[#E5E0D5] bg-[#FBF9F5]/95">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-4">
            <Link
              href="/"
              className="font-editorial text-lg font-semibold tracking-tight text-[#1C1917] hover:text-[#1E3A8A] transition-colors"
            >
              ARKA EX
            </Link>
            <nav aria-label="Navegação institucional" className="flex flex-wrap items-center gap-4 text-sm">
              <Link
                href="/"
                className="text-[#57534E] hover:text-[#1C1917] transition-colors"
              >
                Diretório Verificado
              </Link>
              <Link
                href="/minha-conta"
                className="text-[#57534E] hover:text-[#1C1917] transition-colors"
              >
                Minha Conta
              </Link>
              <Link
                href="/entrar"
                className="text-[#1E3A8A] font-medium hover:underline"
              >
                Entrar
              </Link>
              <Link
                href="/cadastro"
                className="border border-[#D6D0C4] px-3 py-1.5 text-xs font-medium text-[#1C1917] hover:border-[#1E3A8A] transition-colors"
              >
                Criar conta
              </Link>
              <PwaRuntimeBar />
            </nav>
            <span className="hidden text-xs uppercase tracking-[0.14em] text-[#78350F] sm:inline">
              Registro Público
            </span>
          </div>
        </header>

        <main className="mx-auto max-w-5xl px-6 py-10">{children}</main>

        <footer className="mt-16 border-t border-[#E5E0D5] bg-[#F3EFE6]/60">
          <div className="mx-auto flex max-w-5xl flex-col gap-2 px-6 py-8 text-xs text-[#57534E] sm:flex-row sm:items-center sm:justify-between">
            <p>
              ARKA EX — Superfície pública institucional separada da administração soberana (D2B-01 / Estrutura 1A).
            </p>
            <p>
              Projeção pública estrita (ROLE anon) · Zero contagens de membros (ADR-004).
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
