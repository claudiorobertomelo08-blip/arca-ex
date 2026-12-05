import React from 'react';
import { ArrowRight, Layers, ShieldCheck, Compass, CheckCircle2 } from 'lucide-react';

interface HeroSectionProps {
  onExploreDmes: () => void;
  onOpenSimulator: () => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  onExploreDmes,
  onOpenSimulator,
}) => {
  return (
    <section className="relative overflow-hidden border-b border-slate-800/80 bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950">
      {/* Background subtle radial glow */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1000px] h-[350px] bg-amber-500/5 blur-[120px] pointer-events-none rounded-full" />

      <div className="max-w-7xl mx-auto px-6 pt-12 pb-16">
        {/* Core Law Kicker - Clean unboxed text with typographic separator */}
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-400 mb-6">
          <span className="text-amber-400 font-semibold tracking-wide uppercase">Hub de Arquitetura Canônica</span>
          <span aria-hidden="true">·</span>
          <span>Pesquisa & Governança Funcional</span>
          <span aria-hidden="true">·</span>
          <span className="text-slate-300">Decisões Consolidadas em 31/10/2026</span>
        </div>

        {/* 2-Column Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          {/* Left Column: Headlines & Callouts */}
          <div className="lg:col-span-7 flex flex-col justify-between">
            <div>
              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white text-balance leading-[1.15]">
                Gospel X EX — Projeto de Perfis, Funcionalidades e Fluxos
              </h1>

              <p className="mt-5 text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl">
                O ambiente de pesquisa e desenho funcional para testar e refinar perfis, relações, motores e governança com isolamento estrito antes de qualquer incorporação ao Gospel X principal.
              </p>

              {/* Central Axiom Quote Callout */}
              <div className="mt-6 p-4 rounded-xl bg-slate-900/90 border border-slate-800/80">
                <div className="text-xs uppercase tracking-wider font-semibold text-amber-400 mb-2">
                  Regra Central de Arquitetura
                </div>
                <div className="text-sm text-slate-200 font-medium space-y-1">
                  <p className="flex items-center gap-2">
                    <span className="text-amber-400 font-bold">Gospel X</span>
                    <span className="text-slate-400">=</span>
                    <span>Produto em operação.</span>
                  </p>
                  <p className="flex items-center gap-2">
                    <span className="text-amber-400 font-bold">Gospel X EX</span>
                    <span className="text-slate-400">=</span>
                    <span>Pesquisa, arquitetura, experiência, funcionalidades e fluxos.</span>
                  </p>
                </div>
                <div className="mt-3 text-xs text-slate-400 leading-normal">
                  Nada criado no Gospel X EX é automaticamente aprovado para o produto principal. Cada ideia passa por definição de DME, análise de isolamento RLS e deliberação soberana.
                </div>
              </div>
            </div>

            {/* CTAs */}
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                onClick={onExploreDmes}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors shadow-sm whitespace-nowrap shrink-0"
              >
                <Layers className="w-4 h-4" />
                <span>Explorar os 14 DMEs</span>
                <ArrowRight className="w-4 h-4 ml-0.5" />
              </button>

              <button
                onClick={onOpenSimulator}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-800 hover:bg-slate-700 border border-slate-700/80 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-4 h-4 text-amber-400" />
                <span>Testar Simulador Canônico</span>
              </button>
            </div>
          </div>

          {/* Right Column: Visual Focal Anchor Asset */}
          <div className="lg:col-span-5 flex flex-col">
            <div className="relative rounded-2xl overflow-hidden border border-slate-800/90 bg-slate-900 shadow-2xl group flex-1 min-h-[320px]">
              {/* Generated Hero Image */}
              <img
                src="/src/assets/images/hero_gospel_ex_architecture_1793473396994.jpg"
                alt="Visualização conceitual da rede de arquitetura Gospel X EX"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-700"
              />
              
              {/* Scrim Overlay */}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent pointer-events-none" />

              {/* Inset Badge Overlay */}
              <div className="absolute bottom-4 left-4 right-4 p-3 rounded-xl bg-slate-950/80 backdrop-blur-md border border-slate-800/80">
                <div className="flex items-center justify-between text-xs text-slate-300">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="font-semibold text-white">Ecossistema Relacional Gospel X</span>
                  </div>
                  <span className="font-mono text-slate-400 text-[11px]">v.31-10-2026</span>
                </div>
                <div className="mt-1 text-[11px] text-slate-400 truncate">
                  Pessoa → Conta → Perfil → Vínculo → Função → Ministério → Recurso
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 4-Column KPI Strip in a full-width row below the hero split */}
        <div className="mt-12 pt-8 border-t border-slate-800/70 grid grid-cols-2 md:grid-cols-4 gap-6">
          <div className="space-y-1">
            <div className="text-xs uppercase tracking-wider font-semibold text-slate-400">DMEs Canônicos</div>
            <div className="text-2xl sm:text-3xl font-extrabold text-white font-mono tabular-nums">14 DMEs</div>
            <div className="text-xs text-slate-400">Perfis, Motores e Governança</div>
          </div>

          <div className="space-y-1">
            <div className="text-xs uppercase tracking-wider font-semibold text-slate-400">Autonomia das Igrejas</div>
            <div className="text-2xl sm:text-3xl font-extrabold text-white font-mono tabular-nums">100% Livre</div>
            <div className="text-xs text-slate-400">Sem taxonomia universal imposta</div>
          </div>

          <div className="space-y-1">
            <div className="text-xs uppercase tracking-wider font-semibold text-slate-400">Backend & RLS</div>
            <div className="text-2xl sm:text-3xl font-extrabold text-white font-mono tabular-nums">Supabase</div>
            <div className="text-xs text-slate-400">Row Level Security no PostgreSQL</div>
          </div>

          <div className="space-y-1">
            <div className="text-xs uppercase tracking-wider font-semibold text-slate-400">Streaming de Vídeo</div>
            <div className="text-2xl sm:text-3xl font-extrabold text-white font-mono tabular-nums">Bunny Stream</div>
            <div className="text-xs text-slate-400">Decisão canônica imutável</div>
          </div>
        </div>
      </div>
    </section>
  );
};
