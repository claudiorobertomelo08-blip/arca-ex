import React, { useState, useMemo } from 'react';
import { CheckCircle2, AlertCircle, BookOpen } from 'lucide-react';
import {
  BUSCA_REVISION_CHANGES,
  BUSCA_PENDING_DECISIONS,
  IA_EX_REVISION_CHANGES,
  IA_EX_PENDING_DECISIONS,
  ORBITAL_REVISION_CHANGES,
  ORBITAL_PENDING_DECISIONS,
  VIDEOS_REVISION_CHANGES,
  VIDEOS_PENDING_DECISIONS
} from '../data/dmes';
import { PendingDecision, RevisionChange, RevisionTag } from '../types/gospel_ex';

type RevisedDmeKey = 'busca' | 'videos' | 'orbital' | 'ia_ex';

interface DmeTrackerMeta {
  title: string;
  subtitle: string;
  changes: RevisionChange[];
  decisions: PendingDecision[];
  sources: string[];
  remaining: string[];
}

const DME_META_MAP: Record<RevisedDmeKey, DmeTrackerMeta> = {
  busca: {
    title: 'DME-06 · GX Busca & Descoberta (Tube Gospel) · v1',
    subtitle:
      'Preservadas sem alteração: “resultados internos primeiro” (OBS-12), “buscar não é conceder permissão”, filtro “Orações” removido (OBS-20) e decisão de 10/10/2026 (§21).',
    changes: BUSCA_REVISION_CHANGES,
    decisions: BUSCA_PENDING_DECISIONS,
    sources: [
      'DME — GX Busca & Descoberta (31/10/2026) · Página-base',
      'DME — GX IA EX (20/10/2026) · §10 e §21',
      'DME — Governança (31/10/2026) · §9.2, §9.3, §10, §11 e Navegação Global',
      'DME — GX Analytics Engine (31/10/2026) · §2, §4, §15.4 e §17',
      'DME — GX Vídeos (31/10/2026) · §5 e §7',
      'DME — Arquitetura de Motores (20/10/2026) · §13.3',
      'DME — GX Orbital (31/10/2026) · §3 + Hub §7, §14 + OBS-02, 12, 18–21, 25, 26'
    ],
    remaining: [
      '1. Governança registrar Busca como contexto autorizado (PD-01) e definir Observador (PF-03).',
      '2. GX Orbital §3 alinhado à correção CDS-08 (Busca Universal).',
      '3. GX Vídeos §5 aplicado em conjunto com este DME (§21).',
      '4. Listas formais de propósito permitido e alto risco (PF-02) como pré-requisito de teste.',
      '5. Cotas e custos de YouTube/localização (PF-05) na auditoria técnica pré-código.',
      '6. Alinhamento do “player web” com decisão mobile (GX Vídeos PD-03).'
    ]
  },
  videos: {
    title: 'DME-07 · GX Vídeos (Bunny Stream + Supabase) · v1',
    subtitle:
      'Decisão aprovada e imutável de 13/10/2026 preservada: Supabase é fonte de verdade dos dados/RLS; Bunny Stream armazena e entrega vídeos próprios (<= 3:00 curtos e > 3:00 longos) sem anúncios no lançamento.',
    changes: VIDEOS_REVISION_CHANGES,
    decisions: VIDEOS_PENDING_DECISIONS,
    sources: [
      'DME — GX Vídeos (31/10/2026) · Página-base',
      'DME — Vídeos Curtos (31/10/2026) · §3, §13.1, §13.4 e §20',
      'DME — GX Busca & Descoberta (31/10/2026) · §2, §8 e §21',
      'DME — Governança (31/10/2026) · §7, §9.2, §9.3 e §11',
      'DME — Arquitetura de Motores (20/10/2026) · §12.1',
      'Hub Gospel X EX (14/11/2026) · §1, §8, §11 e §14',
      'Observações de ambiguidades (31/10/2026) · OBS-05, 06, 07, 12, 20, 22'
    ],
    remaining: [
      '1. Vídeos Curtos §20 e Busca devem ser alinhados depois da decisão sobre player mobile (PD-03).',
      '2. Hub §14 não lista dono das regras funcionais dos vídeos de maior duração (PD-06).',
      '3. Monetização §15 não foi reconferida nesta etapa contra as seções 12 e 13.',
      '4. Lista formal das “medidas de proteção previamente autorizadas” (PD-05).',
      '5. Prazo, custo e forma de preservação do vídeo original (PD-04).',
      '6. Nada foi contratado, configurado, integrado ou testado; checklist PF-01 antes do §9.'
    ]
  },
  orbital: {
    title: 'DME-12 · GX Orbital (“Um Dedo, Um Centro”) · v1',
    subtitle:
      'Preservadas todas as decisões fechadas do §14 (16/10 e 30/10/2026): carrossel contínuo sem limite estrutural, sem keepOpen, contrato mínimo RadialMenuItem, e acionamento específico em Vídeos Curtos.',
    changes: ORBITAL_REVISION_CHANGES,
    decisions: ORBITAL_PENDING_DECISIONS,
    sources: [
      'DME — GX Orbital (31/10/2026) · Página-base',
      'DME — Vídeos Curtos (31/10/2026) · §4.1, §6.3, §8, §12.2 e §16',
      'DME — GX Busca & Descoberta (31/10/2026) · §2, §3, §5 e §18',
      'DME — Governança (31/10/2026) · §3, §4, §8 e Navegação Global',
      'DME — GX Analytics Engine (§17) & DME — GX IA EX (§14)',
      'DME — Arquitetura de Motores (§15) & Hub Gospel X EX (§11, §14)',
      'Observações de ambiguidades (31/10/2026) · OBS-03, 09, 25, 30, 37, 40'
    ],
    remaining: [
      '1. OBS-30(d) continua aberta até decisão PD-01 (sem ela, protótipo não fixa espaçamento).',
      '2. Vídeos Curtos §6.3 deve ser atualizado após PD-03 e PD-04 para manter coerência.',
      '3. Vídeos Curtos §16 pede integração “sem cobrir conteúdo ou ações” (pendência 3).',
      '4. Hub §7 e Governança §3.3 ainda citam “painel Profissional” (OBS-40).',
      '5. Pendências 1, 3, 4, 5 e 7 do §14 seguem abertas por falta de fonte (destinos por perfil e gravação).',
      '6. Nada foi validado em aparelho real, em Web nem com pessoas reais (§12).'
    ]
  },
  ia_ex: {
    title: 'DME-13 · GX IA EX — Inteligência Contextual · v1',
    subtitle:
      'Preservados sem alteração: decisão canônica do proprietário, princípio “Sabe ≠ Pode” e regra arquitetural “Externo não é padrão”.',
    changes: IA_EX_REVISION_CHANGES,
    decisions: IA_EX_PENDING_DECISIONS,
    sources: [
      'DME — GX IA EX — Inteligência Contextual (20/10/2026) · Página-base',
      'DME — Arquitetura de Motores (20/10/2026) · §12.1 (retry, DLQ, CB) e §13 (ponte)',
      'DME — Governança (31/10/2026) · §3, §9.1–9.3, §10, §11',
      'DME — GX Analytics Engine (31/10/2026) · §16 e §17',
      'DME — GX Busca & Descoberta (31/10/2026) · §1, §6, §7, §9, §10, §11, §19, §21',
      'DME — GX Orbital (31/10/2026) · §3 (ponto de acesso)',
      'Hub Gospel X EX (14/11/2026) · §9, §13, §14 + OBS-08, 19, 25, 27, 34'
    ],
    remaining: [
      '1. Orbital §3 cita IA “disponível a qualquer perfil”, conflitando com Governança §3/§10 e §14 deste DME.',
      '2. Motores §13.6 exige contrato de entrada/saída, matriz de roteamento, egress e testes de isolamento antes de construir.',
      '3. Governança §11 registrar decisão da OBS-27 (denúncias ao proprietário, IA só como apoio).',
      '4. Hub §13 ajustar status para aprovado (OBS-34) e corrigir erro de digitação (“escolh oia”).',
      '5. Conciliar Governança §10.4 (prompts auditáveis) × Analytics §16–17 (prompts fora de métricas) em PD-03.',
      '6. Proposta Técnica v0.1 (§7.3) ajustar frase sobre gravação de prompts conforme decisão em PD-03.'
    ]
  }
};

export const DmeRevisionTracker: React.FC = () => {
  const [selectedDme, setSelectedDme] = useState<RevisedDmeKey>('orbital');
  const [selectedTag, setSelectedTag] = useState<'TODOS' | RevisionTag>('TODOS');
  const [selectedDecisions, setSelectedDecisions] = useState<Record<string, string>>({
    'busca:PD-01': 'Aprovar envio mínimo (termo + intenção, sem dados pessoais)',
    'busca:PF-04': '(i) Perfis de Igreja/Artista + vídeos próprios (Lançamento)',
    'videos:PD-01': 'A) Literal: <= 180,0 s é curto; qualquer fração acima é longo',
    'videos:PD-03': 'A) Player nativo no aplicativo React Native/Expo',
    'orbital:PD-01': 'A) Passo angular fixo (θ₀ = 36°, lista circular com janela visível)',
    'orbital:PD-02': 'B) Exibir item apontando para orientação de vínculo (sem envio direto)',
    'ia_ex:PD-01': 'A) Sem retenção além da solicitação (funcionalidade reenvia se precisar)',
    'ia_ex:PD-04': 'C) Somente dentro das funcionalidades consumidoras (sem entrada global inicial)'
  });

  const meta = DME_META_MAP[selectedDme];
  const activeChanges = meta.changes;
  const activeDecisions = meta.decisions;

  const filteredChanges = useMemo(() => {
    if (selectedTag === 'TODOS') return activeChanges;
    return activeChanges.filter((c) => c.tag === selectedTag);
  }, [activeChanges, selectedTag]);

  const counts = useMemo(() => {
    return {
      total: activeChanges.length,
      CDS: activeChanges.filter((c) => c.tag === 'CDS').length,
      CTP: activeChanges.filter((c) => c.tag === 'CTP').length,
      PD: activeChanges.filter((c) => c.tag === 'PD').length,
      PF: activeChanges.filter((c) => c.tag === 'PF').length
    };
  }, [activeChanges]);

  const decidedCount = activeDecisions.filter(
    (d) => Boolean(selectedDecisions[`${selectedDme}:${d.id}`])
  ).length;

  return (
    <div className="py-12 max-w-7xl mx-auto px-6 space-y-10">
      {/* Header */}
      <div className="pb-6 border-b border-slate-800 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div>
          <div className="text-xs font-semibold tracking-wider text-amber-400 uppercase mb-2">
            Partes 2, 3, 4 e 5 · Revisões Documentais v1 (14/11/2026)
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            {meta.title}
          </h2>
          <p className="mt-2 text-sm text-slate-400 max-w-3xl leading-relaxed">
            {meta.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-6 text-xs font-mono tabular-nums shrink-0">
          <div>
            <div className="text-slate-500">Alterações</div>
            <div className="text-lg font-bold text-white">{counts.total}</div>
          </div>
          <div>
            <div className="text-slate-500">Decisões registradas</div>
            <div className="text-lg font-bold text-amber-400">
              {decidedCount}/{activeDecisions.length}
            </div>
          </div>
        </div>
      </div>

      {/* Switcher across all 4 revised DMEs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 p-1.5 bg-slate-900 border border-slate-800 rounded-xl">
        {(
          [
            { id: 'busca', label: `DME-06 · Busca (${BUSCA_REVISION_CHANGES.length})` },
            { id: 'videos', label: `DME-07 · GX Vídeos (${VIDEOS_REVISION_CHANGES.length})` },
            { id: 'orbital', label: `DME-12 · GX Orbital (${ORBITAL_REVISION_CHANGES.length})` },
            { id: 'ia_ex', label: `DME-13 · GX IA EX (${IA_EX_REVISION_CHANGES.length})` }
          ] as Array<{ id: RevisedDmeKey; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => {
              setSelectedDme(tab.id);
              setSelectedTag('TODOS');
            }}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              selectedDme === tab.id
                ? 'bg-amber-400 text-slate-950 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Parte 5: Mesa de Decisões do Proprietário */}
      <div className="space-y-6">
        <div>
          <h3 className="text-lg font-bold text-white">
            Parte 5 — Decisões que Dependem do Proprietário ({activeDecisions.length})
          </h3>
          <p className="text-xs text-slate-400 mt-1">
            Delibere sobre cada pendência aberta antes de autorizar protótipo ou implementação técnica.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {activeDecisions.map((item) => {
            const storageKey = `${selectedDme}:${item.id}`;
            const currentSelection = selectedDecisions[storageKey];
            return (
              <div
                key={storageKey}
                className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4 flex flex-col justify-between"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-bold text-amber-400">
                      {item.id} · {item.tag === 'PD' ? 'Decisão do Proprietário' : 'Pendente de Fonte'}
                    </span>
                    <span className={`text-[11px] font-mono ${currentSelection ? 'text-emerald-400' : 'text-slate-500'}`}>
                      {currentSelection ? 'Deliberado' : 'Aguardando'}
                    </span>
                  </div>

                  <h4 className="text-base font-bold text-white">{item.title}</h4>
                  <p className="text-xs text-slate-300 leading-relaxed">{item.description}</p>

                  <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800/80 text-xs text-slate-300 leading-relaxed">
                    <span className="text-amber-400 font-semibold">Recomendação Técnica: </span>
                    <span>{item.recommendation}</span>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-800/80">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Opções de deliberação
                  </div>
                  <div className="space-y-1.5">
                    {item.options.map((opt) => {
                      const isChosen = currentSelection === opt;
                      return (
                        <button
                          key={opt}
                          onClick={() =>
                            setSelectedDecisions((prev) => ({ ...prev, [storageKey]: opt }))
                          }
                          className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition-colors flex items-center justify-between gap-2 ${
                            isChosen
                              ? 'bg-amber-400/15 border-amber-400 text-white font-medium'
                              : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                          }`}
                        >
                          <span>{opt}</span>
                          {isChosen && <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Parte 2: Quadro Completo de Alterações */}
      <div className="space-y-5 pt-4 border-t border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-white">
              Parte 2 — Registro de Alterações Documentais
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              [CDS] Correção documental segura · [CTP] Complementação técnica proposta · [PF] Pendente de fonte · [PD] Pendente de decisão.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg self-start">
            {(
              [
                { id: 'TODOS', label: `Todos (${counts.total})` },
                { id: 'CDS', label: `CDS (${counts.CDS})` },
                { id: 'CTP', label: `CTP (${counts.CTP})` },
                { id: 'PD', label: `PD (${counts.PD})` },
                { id: 'PF', label: `PF (${counts.PF})` }
              ] as Array<{ id: 'TODOS' | RevisionTag; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setSelectedTag(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  selectedTag === tab.id
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/50">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/70 text-slate-400 uppercase tracking-wider text-[11px]">
                <th className="py-3 px-4 font-semibold">ID</th>
                <th className="py-3 px-4 font-semibold">Seção</th>
                <th className="py-3 px-4 font-semibold">Classificação</th>
                <th className="py-3 px-4 font-semibold">Alteração</th>
                <th className="py-3 px-4 font-semibold">Justificativa Técnica</th>
                <th className="py-3 px-4 font-semibold">Fontes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filteredChanges.map((row) => (
                <tr key={row.id} className="hover:bg-slate-900/80 transition-colors">
                  <td className="py-3.5 px-4 font-mono font-bold text-amber-400 whitespace-nowrap">{row.id}</td>
                  <td className="py-3.5 px-4 font-mono text-slate-300 whitespace-nowrap">{row.section}</td>
                  <td className="py-3.5 px-4 text-slate-300 whitespace-nowrap">{row.typeLabel}</td>
                  <td className="py-3.5 px-4 text-white font-medium leading-relaxed min-w-[220px]">{row.change}</td>
                  <td className="py-3.5 px-4 text-slate-400 leading-relaxed min-w-[200px]">{row.justification}</td>
                  <td className="py-3.5 px-4 font-mono text-[11px] text-slate-400 whitespace-nowrap">{row.sources}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Parte 3 & 4 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-800">
        <div className="p-6 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-2">
            <BookOpen className="w-4 h-4" />
            <span>Parte 3 — Fontes &amp; Referências Cruzadas</span>
          </div>
          <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
            {meta.sources.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>

        <div className="p-6 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-2">
            <AlertCircle className="w-4 h-4" />
            <span>Parte 4 — Pendências Cruzadas Restantes</span>
          </div>
          <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
            {meta.remaining.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};
