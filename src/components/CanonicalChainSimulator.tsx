import React, { useState } from 'react';
import { ShieldCheck, CheckCircle2, XCircle, ArrowRight, Lock, Database, UserCheck, AlertTriangle } from 'lucide-react';
import { CANONICAL_AUTH_CHAIN_STEPS } from '../data/dmes';

interface SimulatedPersona {
  id: string;
  name: string;
  account: string;
  profile: string;
  churchAffiliation: string;
  role: string;
  department: string;
  unit: string;
  isMobileDevice: boolean;
  twoFactorEnabled: boolean;
}

const PERSONAS: SimulatedPersona[] = [
  {
    id: 'p1',
    name: 'Pastor Geraldo Souza',
    account: 'geraldo.pastor@gospelx.app',
    profile: 'Perfil Igreja',
    churchAffiliation: 'Igreja Batista Central (Sede)',
    role: 'Pastor Titular',
    department: 'Conselho Pastoral & Presidência',
    unit: 'Sede Principal',
    isMobileDevice: false,
    twoFactorEnabled: true
  },
  {
    id: 'p2',
    name: 'Mariana Lima',
    account: 'mariana.lima@gospelx.app',
    profile: 'Usuário Final (Vinculada)',
    churchAffiliation: 'Igreja Batista Central (Sede)',
    role: 'Líder de Ministério',
    department: 'Ministério Infantil (Crianças)',
    unit: 'Sede Principal',
    isMobileDevice: true,
    twoFactorEnabled: false
  },
  {
    id: 'p3',
    name: 'Davi Albuquerque',
    account: 'davi.som@gospelx.app',
    profile: 'Perfil Artista — Cantor',
    churchAffiliation: 'Nenhum Vínculo (Independente)',
    role: 'Cantor Independente',
    department: 'Meu Espaço Artístico',
    unit: 'Gospel X Global',
    isMobileDevice: true,
    twoFactorEnabled: false
  },
  {
    id: 'p4',
    name: 'Carlos Drummond',
    account: 'carlos.membro@gospelx.app',
    profile: 'Usuário Final (Múltiplos Vínculos)',
    churchAffiliation: 'Comunidade da Fé (Congregação Norte) & Igreja Batista Central',
    role: 'Membro Participante',
    department: 'Geral',
    unit: 'Congregação Norte',
    isMobileDevice: true,
    twoFactorEnabled: false
  },
  {
    id: 'p5',
    name: 'Visitante Anônimo',
    account: 'Sem Conta Autenticada',
    profile: 'Visitante Público',
    churchAffiliation: 'Nenhum',
    role: 'Visitante',
    department: 'Público',
    unit: 'Público',
    isMobileDevice: true,
    twoFactorEnabled: false
  }
];

interface ResourceAction {
  id: string;
  resource: string;
  action: string;
  category: 'financeiro' | 'oracao_confidencial' | 'oracao_publica' | 'escala_infantil' | 'video_curto' | 'bio_igreja';
  requiresMobileBlock: boolean;
  description: string;
}

const RESOURCE_ACTIONS: ResourceAction[] = [
  {
    id: 'a1',
    resource: 'Tesouraria & Faturamento Premium',
    action: 'consultar_relatorio_financeiro',
    category: 'financeiro',
    requiresMobileBlock: true,
    description: 'Consultar balanço financeiro, repasses e contratos da igreja.'
  },
  {
    id: 'a2',
    resource: 'Pedidos de Oração Confidenciais (Pastoral)',
    action: 'ler_pedidos_confidenciais',
    category: 'oracao_confidencial',
    requiresMobileBlock: false,
    description: 'Ler pedidos de oração íntimos direcionados exclusivamente ao conselho pastoral.'
  },
  {
    id: 'a3',
    resource: 'Escala do Ministério Infantil',
    action: 'editar_escala_voluntarios',
    category: 'escala_infantil',
    requiresMobileBlock: false,
    description: 'Alterar voluntários e salas de aula das crianças no próximo culto.'
  },
  {
    id: 'a4',
    resource: 'Mural de Avisos & Bio da Igreja',
    action: 'publicar_aviso_institucional',
    category: 'bio_igreja',
    requiresMobileBlock: false,
    description: 'Publicar aviso oficial na Bio da igreja.'
  },
  {
    id: 'a5',
    resource: 'Feed de Vídeos Curtos',
    action: 'assistir_video_curto',
    category: 'video_curto',
    requiresMobileBlock: false,
    description: 'Assistir a um trecho de pregação ou clipe no feed público.'
  }
];

export const CanonicalChainSimulator: React.FC = () => {
  const [selectedPersonaId, setSelectedPersonaId] = useState<string>('p2');
  const [selectedActionId, setSelectedActionId] = useState<string>('a1');

  const persona = PERSONAS.find((p) => p.id === selectedPersonaId)!;
  const action = RESOURCE_ACTIONS.find((a) => a.id === selectedActionId)!;

  // Evaluate permission logic based on canonical Gospel X EX rules
  const evaluatePermission = () => {
    // Rule 1: Visitor
    if (persona.id === 'p5') {
      if (action.category === 'video_curto') {
        return {
          allowed: true,
          failedStep: null,
          reason: 'Visitantes possuem permissão para assistir a vídeos abertos e buscar igrejas.',
          rlsPolicy: 'SELECT ON public_short_videos USING (visibility = \'public\')'
        };
      }
      return {
        allowed: false,
        failedStep: 2, // Conta Gospel X
        reason: 'Ação protegida requer conta autenticada. Visitante é direcionado ao fluxo de cadastro/login.',
        rlsPolicy: 'auth.uid() IS NOT NULL — negado para anon'
      };
    }

    // Rule 2: Regra Mobile sem dados financeiros
    if (action.requiresMobileBlock && persona.isMobileDevice) {
      return {
        allowed: false,
        failedStep: 8, // Recurso
        reason: 'Trava canônica: "Mobile sem dados financeiros". Dados financeiros, repasses e contratos são proibidos no app mobile. Restrito ao Painel Web Next.js com 2FA.',
        rlsPolicy: 'SECURITY VIOLATION: device_capability != \'web_admin_authenticated\''
      };
    }

    // Rule 3: Financeiro no Web
    if (action.category === 'financeiro') {
      if (persona.id === 'p1' && !persona.isMobileDevice && persona.twoFactorEnabled) {
        return {
          allowed: true,
          failedStep: null,
          reason: 'Acesso autorizado: Pastor Titular da sede no Painel Web com 2FA ativo.',
          rlsPolicy: 'SELECT ON church_finances WHERE church_id = current_church_id() AND user_role = \'pastor_titular\' AND mfa_verified = true'
        };
      }
      return {
        allowed: false,
        failedStep: 5, // Função / Cargo
        reason: 'Função ou departamento não possui privilégio sobre finanças da sede.',
        rlsPolicy: 'DENIED: user lacks financial_admin permission in RLS scope'
      };
    }

    // Rule 4: Oração Confidencial
    if (action.category === 'oracao_confidencial') {
      if (persona.id === 'p1') {
        return {
          allowed: true,
          failedStep: null,
          reason: 'Autorizado: Pastor Titular / Conselho Pastoral credenciado para acolhimento confidencial.',
          rlsPolicy: 'SELECT ON prayer_requests WHERE confidentiality = \'pastoral\' AND church_id = current_church_id()'
        };
      }
      return {
        allowed: false,
        failedStep: 6, // Ministério / Depto
        reason: 'Isolamento estrito: pedidos pastorais confidenciais não são acessíveis por líderes de outros departamentos ou membros comuns.',
        rlsPolicy: 'DENIED: prayer_requests.confidentiality = \'pastoral\' requires pastoral_council scope'
      };
    }

    // Rule 5: Escala Infantil
    if (action.category === 'escala_infantil') {
      if (persona.id === 'p2') {
        return {
          allowed: true,
          failedStep: null,
          reason: 'Autorizado: Mariana é a Líder credenciada no Ministério Infantil daquela sede.',
          rlsPolicy: 'UPDATE ON ministry_schedules WHERE department_id = \'infantil\' AND manager_user_id = auth.uid()'
        };
      }
      if (persona.id === 'p1') {
        return {
          allowed: true,
          failedStep: null,
          reason: 'Autorizado: Pastor Titular possui supervisão sobre escalas ministeriais da congregação.',
          rlsPolicy: 'UPDATE ON ministry_schedules WHERE church_id = current_church_id()'
        };
      }
      return {
        allowed: false,
        failedStep: 6, // Ministério / Depto
        reason: 'Isolamento departamental: apenas voluntários e líderes do Ministério Infantil podem editar esta escala.',
        rlsPolicy: 'DENIED: department_id mismatch in RLS policy'
      };
    }

    // Rule 6: Bio da Igreja
    if (action.category === 'bio_igreja') {
      if (persona.id === 'p1') {
        return {
          allowed: true,
          failedStep: null,
          reason: 'Autorizado: Gestor formal da igreja pode publicar no mural oficial.',
          rlsPolicy: 'INSERT INTO church_bulletins WHERE church_id = current_church_id()'
        };
      }
      return {
        allowed: false,
        failedStep: 5,
        reason: 'Apenas administradores institucionais aprovados pelo Perfil Igreja podem publicar avisos oficiais.',
        rlsPolicy: 'DENIED: missing church_publisher permission'
      };
    }

    // Rule 7: Vídeo Curto
    return {
      allowed: true,
      failedStep: null,
      reason: 'Ação pública permitida.',
      rlsPolicy: 'SELECT ON shorts_feed'
    };
  };

  const result = evaluatePermission();

  return (
    <div className="py-12 max-w-7xl mx-auto px-6">
      {/* Section Header */}
      <div className="pb-8 border-b border-slate-800">
        <div className="text-xs font-semibold tracking-wider text-amber-400 uppercase mb-2">
          Motor de Governança
        </div>
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
          Simulador da Cadeia Canônica de Autorização
        </h2>
        <p className="mt-2 text-sm text-slate-400 max-w-3xl leading-relaxed">
          No Gospel X EX, segurança não depende da interface. A autorização é avaliada em 12 elos relacionais canônicos e executada diretamente via PostgreSQL Row Level Security (RLS) no Supabase.
        </p>
      </div>

      {/* Simulator Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 mt-8">
        {/* Left Side: Configuration (Persona & Action) */}
        <div className="lg:col-span-5 space-y-6">
          {/* Persona Selector */}
          <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between">
              <span>1. Escolha a Persona Simulada</span>
              <span className="text-[11px] font-mono text-amber-400 font-normal">Identidade</span>
            </div>

            <div className="space-y-2">
              {PERSONAS.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setSelectedPersonaId(p.id)}
                  className={`w-full text-left p-3 rounded-xl transition-all border ${
                    selectedPersonaId === p.id
                      ? 'bg-amber-400/10 border-amber-400/80 text-white'
                      : 'bg-slate-950/60 border-slate-800/80 text-slate-300 hover:border-slate-700 hover:bg-slate-950'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm">{p.name}</span>
                    <span className="text-[11px] font-mono text-slate-400">{p.profile}</span>
                  </div>
                  <div className="text-xs text-slate-400 mt-1 flex flex-wrap gap-x-2">
                    <span>{p.churchAffiliation}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-300/80">{p.role}</span>
                  </div>
                </button>
              ))}
            </div>

            {/* Device / Context Toggle for Selected Persona */}
            <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
              <span className="flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-slate-400" />
                <span>Dispositivo simulado:</span>
              </span>
              <span className={`font-mono font-medium ${persona.isMobileDevice ? 'text-amber-400' : 'text-cyan-400'}`}>
                {persona.isMobileDevice ? 'App Mobile (React Native)' : 'Painel Web Admin (Next.js)'}
              </span>
            </div>
          </div>

          {/* Action Selector */}
          <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between">
              <span>2. Escolha o Recurso & Ação</span>
              <span className="text-[11px] font-mono text-amber-400 font-normal">Operação</span>
            </div>

            <div className="space-y-2">
              {RESOURCE_ACTIONS.map((a) => (
                <button
                  key={a.id}
                  onClick={() => setSelectedActionId(a.id)}
                  className={`w-full text-left p-3 rounded-xl transition-all border ${
                    selectedActionId === a.id
                      ? 'bg-amber-400/10 border-amber-400/80 text-white'
                      : 'bg-slate-950/60 border-slate-800/80 text-slate-300 hover:border-slate-700 hover:bg-slate-950'
                  }`}
                >
                  <div className="font-semibold text-sm">{a.resource}</div>
                  <div className="text-xs text-slate-400 mt-0.5">{a.description}</div>
                  <div className="mt-2 text-[10px] font-mono text-slate-500">
                    Ação: {a.action}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Side: Execution Result & Chain Stepper */}
        <div className="lg:col-span-7 space-y-6">
          {/* Real-time Verdict Card */}
          <div
            className={`p-6 rounded-2xl border transition-all ${
              result.allowed
                ? 'bg-emerald-950/20 border-emerald-800/60 text-emerald-100'
                : 'bg-rose-950/20 border-rose-800/60 text-rose-100'
            }`}
          >
            <div className="flex items-start gap-4">
              <div
                className={`p-3 rounded-xl shrink-0 ${
                  result.allowed ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'
                }`}
              >
                {result.allowed ? <ShieldCheck className="w-8 h-8" /> : <Lock className="w-8 h-8" />}
              </div>

              <div className="space-y-2 flex-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs uppercase tracking-wider font-bold">
                    Resultado da Validação Canônica
                  </span>
                  <span
                    className={`text-xs font-mono font-bold px-2.5 py-0.5 rounded ${
                      result.allowed ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {result.allowed ? 'AUTORIZADO (200 OK)' : 'NEGADO (403 FORBIDDEN)'}
                  </span>
                </div>

                <div className="text-lg font-bold text-white">
                  {result.allowed ? 'Acesso Concedido ao Recurso' : 'Acesso Bloqueado pelo Isolamento'}
                </div>

                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {result.reason}
                </p>

                {/* Simulated RLS SQL */}
                <div className="mt-3 p-3 rounded-lg bg-slate-950/90 border border-slate-800/80 font-mono text-xs text-amber-300/90">
                  <div className="text-[10px] text-slate-500 uppercase font-semibold mb-1">
                    Política RLS PostgreSQL Executada
                  </div>
                  <code>{result.rlsPolicy}</code>
                </div>
              </div>
            </div>
          </div>

          {/* 12-Step Visual Chain Trace */}
          <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <span className="text-xs uppercase font-bold tracking-wider text-slate-400">
                Trajetória na Cadeia Canônica (12 Elos)
              </span>
              <span className="text-xs text-slate-400">
                DME — Governança (Fonte Única)
              </span>
            </div>

            <div className="space-y-2 max-h-[420px] overflow-y-auto pr-2">
              {CANONICAL_AUTH_CHAIN_STEPS.map((step) => {
                const isFailed = result.failedStep === step.step;
                const isPassed = !result.allowed && result.failedStep !== null ? step.step < result.failedStep : true;

                return (
                  <div
                    key={step.step}
                    className={`p-3 rounded-xl border text-xs flex items-center justify-between transition-colors ${
                      isFailed
                        ? 'bg-rose-950/40 border-rose-800 text-rose-200'
                        : isPassed
                        ? 'bg-slate-950/60 border-slate-800/80 text-slate-300'
                        : 'bg-slate-950/20 border-slate-900 text-slate-600'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center font-mono font-bold text-[11px] shrink-0 ${
                          isFailed
                            ? 'bg-rose-500 text-white'
                            : isPassed
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : 'bg-slate-800 text-slate-500'
                        }`}
                      >
                        {step.step}
                      </span>
                      <div>
                        <span className="font-semibold text-slate-200">{step.name}</span>
                        <div className="text-[11px] text-slate-400">{step.desc}</div>
                      </div>
                    </div>

                    <div className="shrink-0 pl-2">
                      {isFailed ? (
                        <span className="flex items-center gap-1 text-rose-400 font-semibold text-[11px]">
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Falhou</span>
                        </span>
                      ) : isPassed ? (
                        <span className="flex items-center gap-1 text-emerald-400 text-[11px]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>OK</span>
                        </span>
                      ) : (
                        <span className="text-slate-600 text-[11px]">Ignorado</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
