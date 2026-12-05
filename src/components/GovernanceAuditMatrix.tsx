import React from 'react';
import { Shield, CheckCircle2, Lock, FileText, AlertCircle, Sparkles } from 'lucide-react';
import { AMBIGUITY_OBS_RECORDS } from '../data/dmes';

export const GovernanceAuditMatrix: React.FC = () => {
  const domainOwners = [
    { domain: 'Identidade-base, cadastro, autenticação e dados privados/públicos', owner: 'DME — Cadastro e Entrada no Ecossistema' },
    { domain: 'Acesso, permissões, RLS, regra "mobile sem dados financeiros", oração e moderação', owner: 'DME — Governança, Permissões e Isolamento de Dados' },
    { domain: 'Métricas, fórmulas, retenção técnica e camadas analíticas', owner: 'DME — GX Analytics Engine' },
    { domain: 'Preços, planos comerciais (Básico/Premium), cotas e faturamento web', owner: 'DME — Monetização, Economia e Estratégia Empreendedora' },
    { domain: 'Elegibilidade de impulsionamento e proteção contra fadiga de notificação', owner: 'DME — GX Engagement & Booster Engine' },
    { domain: 'Contrato de motores, ciclo de vida, retry, DLQ e Circuit Breaker', owner: 'DME — Arquitetura de Motores, Serviços e Inteligência' },
    { domain: 'Vínculo Usuário ↔ Igreja e aprovação de vínculos', owner: 'DME — Vínculo Usuário ↔ Igreja' },
    { domain: 'Feed, publicação e experiência funcional de Vídeos Curtos', owner: 'DME — Vídeos Curtos' },
    { domain: 'Hospedagem, entrega e streaming técnico de vídeos (Bunny Stream + Supabase)', owner: 'DME — GX Vídeos' },
    { domain: 'Busca interna/externa e catálogo Tube Gospel', owner: 'DME — GX Busca & Descoberta' },
    { domain: 'Navegação contextual radial ("Um Dedo, Um Centro")', owner: 'DME — GX Orbital' },
    { domain: 'Inteligência central e contrato do assistente', owner: 'DME — GX IA EX' }
  ];

  return (
    <div className="py-12 max-w-7xl mx-auto px-6">
      {/* Section Header */}
      <div className="pb-8 border-b border-slate-800">
        <div className="text-xs font-semibold tracking-wider text-amber-400 uppercase mb-2">
          Governança & Resolução de Ambiguidades
        </div>
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
          Matriz Canônica: "Uma Regra, Um Dono"
        </h2>
        <p className="mt-2 text-sm text-slate-400 max-w-3xl leading-relaxed">
          No Gospel X EX, para evitar descompasso arquitetural, cada regra pertence a um único documento. Todos os demais DMEs referenciam sem criar versões concorrentes.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 mt-8">
        {/* Left Side: Directory of Rule Owners */}
        <div className="lg:col-span-7 space-y-4">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Diretório Canônico de Responsabilidades
          </div>

          <div className="space-y-2.5">
            {domainOwners.map((item, index) => (
              <div
                key={index}
                className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="text-slate-300 font-medium">{item.domain}</div>
                <div className="font-mono text-amber-400 shrink-0 text-[11px] sm:text-right">
                  {item.owner}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Side: Ambiguity Observations (OBS) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Registro de Deliberações do Proprietário (OBS)
          </div>

          <div className="space-y-3">
            {AMBIGUITY_OBS_RECORDS.map((obs) => (
              <div
                key={obs.code}
                className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-bold text-amber-400">{obs.code}</span>
                  <span className="text-[11px] font-mono text-emerald-400 bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-800/40">
                    {obs.status}
                  </span>
                </div>
                <div className="text-sm font-semibold text-white">{obs.topic}</div>
                <div className="text-xs text-slate-300 leading-relaxed">{obs.resolution}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
