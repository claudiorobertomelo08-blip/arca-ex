import React from 'react';
import { Layers, ShieldCheck, Compass, Radio, Users } from 'lucide-react';

interface NavbarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onPrimaryActionClick: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  onPrimaryActionClick,
}) => {
  return (
    <header className="sticky top-0 z-50 flex items-center justify-between gap-8 px-6 py-4 bg-slate-950/90 border-b border-slate-800/80 backdrop-blur-md">
      {/* Zone 1: Single text element wordmark */}
      <button
        onClick={() => setActiveTab('busca')}
        className="text-left text-base font-bold tracking-wider uppercase text-white hover:text-amber-400 transition-colors whitespace-nowrap shrink-0"
      >
        Gospel X EX
      </button>

      {/* Zone 2: 5 concise single-line nav links */}
      <nav className="hidden lg:flex items-center gap-7 text-sm font-medium text-slate-300">
        <button
          onClick={() => setActiveTab('busca')}
          className={`flex items-center gap-2 hover:text-white transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
            activeTab === 'busca' ? 'text-amber-400 border-amber-400' : 'border-transparent text-slate-400'
          }`}
        >
          <Radio className="w-4 h-4" />
          <span>Busca & Tube</span>
        </button>

        <button
          onClick={() => setActiveTab('dmes')}
          className={`flex items-center gap-2 hover:text-white transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
            activeTab === 'dmes' ? 'text-amber-400 border-amber-400' : 'border-transparent text-slate-400'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>DMEs</span>
        </button>

        <button
          onClick={() => setActiveTab('perfis')}
          className={`flex items-center gap-2 hover:text-white transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
            activeTab === 'perfis' ? 'text-amber-400 border-amber-400' : 'border-transparent text-slate-400'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Perfis</span>
        </button>

        <button
          onClick={() => setActiveTab('governanca')}
          className={`flex items-center gap-2 hover:text-white transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
            activeTab === 'governanca' ? 'text-amber-400 border-amber-400' : 'border-transparent text-slate-400'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>Governança</span>
        </button>

        <button
          onClick={() => setActiveTab('orbital')}
          className={`flex items-center gap-2 hover:text-white transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
            activeTab === 'orbital' ? 'text-amber-400 border-amber-400' : 'border-transparent text-slate-400'
          }`}
        >
          <Compass className="w-4 h-4" />
          <span>GX Orbital</span>
        </button>
      </nav>

      {/* Zone 3: 1 primary action */}
      <div className="flex items-center shrink-0">
        <button
          onClick={onPrimaryActionClick}
          className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors shadow-sm whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          Decisões & Pendências
        </button>
      </div>
    </header>
  );
};
