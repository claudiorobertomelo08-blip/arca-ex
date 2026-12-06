import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '../../../../src/index.css';

export const metadata: Metadata = {
  title: 'ARKA EX — Painel Administrativo Web',
  description:
    'Painel Administrativo Institucional da Igreja e Painel Soberano da Gestão Gospel X (Etapa 2 · RLS 14 Elos + 2FA TOTP).',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="bg-[#0B0F17] text-slate-100 antialiased selection:bg-amber-500/20 selection:text-amber-200">
        {children}
      </body>
    </html>
  );
}
