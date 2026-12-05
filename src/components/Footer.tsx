import React from 'react';

interface FooterProps {
  onSelectTab: (tab: string) => void;
}

export const Footer: React.FC<FooterProps> = ({ onSelectTab }) => {
  return (
    <footer className="border-t border-slate-800/80 bg-slate-950 py-12 px-6">
      <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6">
        <div>
          <div className="text-white font-bold text-sm tracking-wide uppercase">
            Gospel X EX
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Referência Canônica: DME — GX Busca & Descoberta (Tube Gospel) · Revisão v1
          </div>
        </div>

        {/* Links */}
        <div className="flex flex-wrap items-center gap-6 text-xs text-slate-400">
          <button
            onClick={() => onSelectTab('busca')}
            className="hover:text-amber-400 transition-colors"
          >
            Busca & Tube Gospel
          </button>
          <button
            onClick={() => onSelectTab('dmes')}
            className="hover:text-amber-400 transition-colors"
          >
            Repositório de DMEs
          </button>
          <button
            onClick={() => onSelectTab('perfis')}
            className="hover:text-amber-400 transition-colors"
          >
            Perfis & Vínculos
          </button>
          <button
            onClick={() => onSelectTab('governanca')}
            className="hover:text-amber-400 transition-colors"
          >
            Cadeia Canônica (RLS)
          </button>
          <button
            onClick={() => onSelectTab('pendencias')}
            className="hover:text-amber-400 transition-colors"
          >
            Pendências & Decisões
          </button>
        </div>

        <div className="text-xs text-slate-600 font-mono tabular-nums">
          Revisão Documental v1 · 14/11/2026
        </div>
      </div>
    </footer>
  );
};
