import React, { useState, useEffect } from 'react';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { DmeCatalog } from './components/DmeCatalog';
import { CanonicalChainSimulator } from './components/CanonicalChainSimulator';
import { ProfileSimulator } from './components/ProfileSimulator';
import { GxOrbitalWidget } from './components/GxOrbitalWidget';
import { TubeGospelSimulator } from './components/TubeGospelSimulator';
import { GxAiBridgeSimulator } from './components/GxAiBridgeSimulator';
import { GxVideosSimulator } from './components/GxVideosSimulator';
import { GovernanceAuditMatrix } from './components/GovernanceAuditMatrix';
import { DmeRevisionTracker } from './components/DmeRevisionTracker';
import { Footer } from './components/Footer';
import { Layers, ShieldCheck, Users, Radio, Compass, Cpu, Film, FileCheck, ClipboardList } from 'lucide-react';

export default function App() {
  const [activeTab, setActiveTab] = useState<string>('busca');

  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  const scrollToDmes = () => {
    setActiveTab('dmes');
    window.scrollTo({ top: 400, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100 selection:bg-amber-500/20 selection:text-amber-200">
      {/* Universal Top Bar (Strict 3-Zone Contract) */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onPrimaryActionClick={() => setActiveTab('pendencias')}
      />

      {/* Workspace Toolbar Strip */}
      <div className="bg-slate-900/60 border-b border-slate-800/80 px-6 py-2.5 overflow-x-auto no-scrollbar">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              onClick={() => setActiveTab('busca')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'busca' ? 'bg-amber-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>Busca & Tube Gospel</span>
            </button>

            <button
              onClick={() => setActiveTab('dmes')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'dmes' ? 'bg-amber-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>DMEs (14)</span>
            </button>

            <button
              onClick={() => setActiveTab('perfis')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'perfis' ? 'bg-amber-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Perfis & Vínculos</span>
            </button>

            <button
              onClick={() => setActiveTab('governanca')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'governanca' ? 'bg-amber-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-white'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Cadeia Canônica (RLS)</span>
            </button>

            <button
              onClick={() => setActiveTab('orbital')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'orbital' ? 'bg-amber-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>GX Orbital</span>
            </button>

            <button
              onClick={() => setActiveTab('ia_bridge')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'ia_bridge' ? 'bg-amber-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>Motor-Ponte GX IA</span>
            </button>

            <button
              onClick={() => setActiveTab('videos')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'videos' ? 'bg-amber-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              <span>GX Vídeos</span>
            </button>

            <button
              onClick={() => setActiveTab('matriz')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'matriz' ? 'bg-amber-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-white'
              }`}
            >
              <FileCheck className="w-3.5 h-3.5" />
              <span>Matriz & OBS</span>
            </button>

            <button
              onClick={() => setActiveTab('pendencias')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'pendencias' ? 'bg-amber-400 text-slate-950 font-semibold' : 'text-slate-400 hover:text-white'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>Pendências (Parte 2–5)</span>
            </button>
          </div>

          <div className="hidden md:flex items-center gap-2 text-slate-400 font-mono text-[11px] shrink-0">
            <span>Fontes Oficiais: DME-06, 07, 12 &amp; 13 (v1)</span>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <main className="flex-1">
        {activeTab === 'busca' && (
          <TubeGospelSimulator onNavigateToPendencias={() => setActiveTab('pendencias')} />
        )}

        {activeTab === 'dmes' && (
          <>
            <HeroSection
              onExploreDmes={scrollToDmes}
              onOpenSimulator={() => setActiveTab('governanca')}
            />
            <DmeCatalog />
          </>
        )}

        {activeTab === 'perfis' && <ProfileSimulator />}

        {activeTab === 'governanca' && <CanonicalChainSimulator />}

        {activeTab === 'orbital' && (
          <GxOrbitalWidget onOpenUniversalSearch={() => setActiveTab('busca')} />
        )}

        {activeTab === 'ia_bridge' && <GxAiBridgeSimulator />}

        {activeTab === 'videos' && <GxVideosSimulator />}

        {activeTab === 'matriz' && <GovernanceAuditMatrix />}

        {activeTab === 'pendencias' && <DmeRevisionTracker />}
      </main>

      {/* Universal Footer */}
      <Footer onSelectTab={(tab) => setActiveTab(tab)} />
    </div>
  );
}
