import React, { useState, useMemo } from 'react';
import { Search, BookOpen, ExternalLink, X, AlertCircle, CheckCircle2, Shield, Radio, Cpu, Layers } from 'lucide-react';
import { DMES_DATA } from '../data/dmes';
import { DmeDocument, DmeType } from '../types/gospel_ex';

interface DmeCatalogProps {
  onSelectSimulatorContext?: (contextName: string) => void;
}

export const DmeCatalog: React.FC<DmeCatalogProps> = ({ onSelectSimulatorContext }) => {
  const [selectedType, setSelectedType] = useState<string>('todos');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedDme, setSelectedDme] = useState<DmeDocument | null>(null);

  const filteredDmes = useMemo(() => {
    return DMES_DATA.filter((dme) => {
      const matchesType = selectedType === 'todos' || dme.type === selectedType;
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        dme.title.toLowerCase().includes(q) ||
        dme.code.toLowerCase().includes(q) ||
        dme.summary.toLowerCase().includes(q) ||
        dme.singleSourceOfTruth.toLowerCase().includes(q);
      return matchesType && matchesSearch;
    });
  }, [selectedType, searchQuery]);

  const typeLabels: Record<DmeType | 'todos', string> = {
    todos: 'Todos os DMEs',
    perfil: 'Perfis de Usuário & Entidade',
    motor: 'Motores & Inteligência',
    transversal: 'Transversais & Entrada',
    midia: 'Mídia & Vídeos (Bunny Stream)',
    governanca: 'Governança & RLS',
    economia: 'Monetização & Planos'
  };

  const getTypeIcon = (type: DmeType) => {
    switch (type) {
      case 'perfil':
        return <BookOpen className="w-4 h-4 text-amber-400" />;
      case 'motor':
        return <Cpu className="w-4 h-4 text-cyan-400" />;
      case 'governanca':
        return <Shield className="w-4 h-4 text-emerald-400" />;
      case 'midia':
        return <Radio className="w-4 h-4 text-purple-400" />;
      case 'economia':
        return <CheckCircle2 className="w-4 h-4 text-amber-300" />;
      default:
        return <Layers className="w-4 h-4 text-blue-400" />;
    }
  };

  return (
    <div className="py-12 max-w-7xl mx-auto px-6">
      {/* Section Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-slate-800">
        <div>
          <div className="text-xs font-semibold tracking-wider text-amber-400 uppercase mb-2">
            Repositório Oficial
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Documentos de Modelagem Estrutural (DMEs)
          </h2>
          <p className="mt-2 text-sm text-slate-400 max-w-2xl leading-relaxed">
            Cada perfil, motor sistêmico e tema transversal possui seu próprio DME canônico. Uma regra vive em um único dono; outros documentos apenas referenciam.
          </p>
        </div>

        {/* Live Search */}
        <div className="w-full md:w-80 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por nome, motor, RLS..."
            className="w-full bg-slate-900 border border-slate-800 rounded-lg pl-10 pr-4 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 transition-colors"
          />
        </div>
      </div>

      {/* Filter Tabs - Interactive filter controls are functional buttons */}
      <div className="flex items-center gap-2 overflow-x-auto py-5 no-scrollbar border-b border-slate-800/60">
        {(Object.keys(typeLabels) as Array<DmeType | 'todos'>).map((typeKey) => {
          const isActive = selectedType === typeKey;
          return (
            <button
              key={typeKey}
              onClick={() => setSelectedType(typeKey)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-amber-400 text-slate-950 font-semibold shadow-sm'
                  : 'bg-slate-900/80 text-slate-400 hover:text-slate-200 hover:bg-slate-800 border border-slate-800/70'
              }`}
            >
              {typeLabels[typeKey]}
            </button>
          );
        })}
      </div>

      {/* Grid of DMEs */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mt-8">
        {filteredDmes.map((dme) => (
          <div
            key={dme.id}
            onClick={() => setSelectedDme(dme)}
            className="group cursor-pointer rounded-xl bg-slate-900/60 hover:bg-slate-900 border border-slate-800 hover:border-slate-700/90 p-5 flex flex-col justify-between transition-all duration-200"
          >
            <div>
              {/* Unboxed Metadata (Zero-Pill Discipline) */}
              <div className="flex items-center gap-2 text-xs text-slate-400 mb-3">
                <span className="font-mono text-amber-400 font-semibold">{dme.code}</span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{dme.type}</span>
                <span aria-hidden="true">·</span>
                <span className="text-slate-500">{dme.revision}</span>
              </div>

              {/* Title */}
              <h3 className="text-base font-semibold text-white group-hover:text-amber-400 transition-colors leading-snug">
                {dme.title}
              </h3>

              {/* Summary */}
              <p className="mt-3 text-xs text-slate-400 leading-relaxed line-clamp-3">
                {dme.summary}
              </p>

              {/* Single Source of Truth Highlight */}
              <div className="mt-4 p-2.5 rounded-lg bg-slate-950/70 border border-slate-800/80">
                <div className="text-[10px] font-semibold text-amber-400/90 uppercase tracking-wider mb-1">
                  Fonte Única de Verdade
                </div>
                <div className="text-xs text-slate-300 line-clamp-2 leading-relaxed">
                  {dme.singleSourceOfTruth}
                </div>
              </div>
            </div>

            {/* Card Footer */}
            <div className="mt-5 pt-3.5 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
              <span className="font-medium text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{dme.stateLabel}</span>
              </span>
              <span className="text-slate-400 group-hover:text-white transition-colors flex items-center gap-1 font-medium">
                <span>Ver DME</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </span>
            </div>
          </div>
        ))}
      </div>

      {filteredDmes.length === 0 && (
        <div className="py-16 text-center text-slate-500">
          Nenhum DME encontrado para o termo pesquisado.
        </div>
      )}

      {/* Selected DME Full Modal Reader */}
      {selectedDme && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/80 backdrop-blur-md animate-fade-in">
          <div className="relative w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-5 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
              <div>
                <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
                  <span className="font-mono text-amber-400 font-semibold">{selectedDme.code}</span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{selectedDme.type}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedDme.stateLabel}</span>
                </div>
                <h3 className="text-xl font-bold text-white">{selectedDme.title}</h3>
              </div>
              <button
                onClick={() => setSelectedDme(null)}
                className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body Scrollable */}
            <div className="px-6 py-6 overflow-y-auto space-y-6">
              {/* Ficha do Documento Box */}
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs text-slate-300">
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                  Ficha do Documento Canônico
                </div>
                <div>
                  <span className="text-slate-400">Fonte Única de Verdade: </span>
                  <span className="text-slate-200 font-medium">{selectedDme.singleSourceOfTruth}</span>
                </div>
                <div>
                  <span className="text-slate-400">Dependências: </span>
                  <span className="text-slate-300">{selectedDme.dependsOn.join(' · ')}</span>
                </div>
                <div>
                  <span className="text-slate-400">Última Revisão Estrutural: </span>
                  <span className="font-mono text-slate-300">{selectedDme.revision}</span>
                </div>
              </div>

              {/* Summary */}
              <div>
                <h4 className="text-xs uppercase tracking-wider font-semibold text-slate-400 mb-2">
                  Visão Geral & Finalidade
                </h4>
                <p className="text-sm text-slate-200 leading-relaxed">
                  {selectedDme.summary}
                </p>
              </div>

              {/* Key Rules */}
              <div>
                <h4 className="text-xs uppercase tracking-wider font-semibold text-emerald-400 mb-3 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>Regras Consolidadas & Decisões Aprovadas</span>
                </h4>
                <ul className="space-y-2">
                  {selectedDme.keyRules.map((rule, idx) => (
                    <li key={idx} className="text-xs text-slate-300 flex items-start gap-2 bg-slate-950/40 p-2.5 rounded-lg border border-slate-800/60">
                      <span className="text-amber-400 font-bold shrink-0">·</span>
                      <span className="leading-relaxed">{rule}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Prohibitions */}
              {selectedDme.prohibitions.length > 0 && (
                <div>
                  <h4 className="text-xs uppercase tracking-wider font-semibold text-rose-400 mb-3 flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 text-rose-400" />
                    <span>Travas Arquiteturais & Proibições Expressas</span>
                  </h4>
                  <ul className="space-y-2">
                    {selectedDme.prohibitions.map((p, idx) => (
                      <li key={idx} className="text-xs text-rose-200/90 flex items-start gap-2 bg-rose-950/20 p-2.5 rounded-lg border border-rose-900/30">
                        <span className="text-rose-400 font-bold shrink-0">✕</span>
                        <span className="leading-relaxed">{p}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Detailed Sections */}
              <div className="space-y-4 pt-2">
                <h4 className="text-xs uppercase tracking-wider font-semibold text-slate-400">
                  Estrutura & Especificação Técnica
                </h4>
                {selectedDme.sections.map((sec, idx) => (
                  <div key={idx} className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2">
                    <div className="text-sm font-semibold text-amber-400">{sec.title}</div>
                    {sec.subtitle && (
                      <div className="text-xs text-slate-400">{sec.subtitle}</div>
                    )}
                    <div className="space-y-2 text-xs text-slate-300 leading-relaxed">
                      {sec.content.map((p, pIdx) => (
                        <p key={pIdx}>{p}</p>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-slate-800 bg-slate-950/80 flex items-center justify-between">
              <span className="text-xs text-slate-500">
                Gospel X EX · Arquitetura Canônica 2026
              </span>
              <button
                onClick={() => setSelectedDme(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors"
              >
                Concluir Leitura
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
