import React, { useState } from 'react';
import {
  Cpu,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Lock,
  RefreshCw,
  Database,
  Layers,
  Activity,
  XCircle
} from 'lucide-react';
import { IA_EX_CONSUMERS_TABLE, IA_EX_COMPLETION_CRITERIA } from '../data/dmes';

type ConsumerKey = 'busca' | 'denuncias' | 'gestao' | 'modulo_comum';
type BridgeScenario =
  | 'normal'
  | 'deterministico'
  | 'sem_autorizacao'
  | 'indisponivel_dlq'
  | 'circuit_breaker';

interface ConsumerProfile {
  key: ConsumerKey;
  title: string;
  sectionRef: string;
  defaultPrompt: string;
  proposedFields: Array<{ name: string; classification: 'público' | 'privado' | 'sensível'; allowedOut: boolean }>;
  externalAllowed: boolean;
  externalNote: string;
  deterministicAnswer: string;
  normalResponse: string;
  authorityNotice: string;
}

const CONSUMERS: Record<ConsumerKey, ConsumerProfile> = {
  busca: {
    key: 'busca',
    title: 'GX Busca & Descoberta (Tube Gospel)',
    sectionRef: '§15, §21.1 · Busca §6, §9',
    defaultPrompt: 'Classificar intenção e organizar descoberta externa para "Igreja Batista de São Leopoldo".',
    proposedFields: [
      { name: 'termo_busca', classification: 'público', allowedOut: true },
      { name: 'classe_intencao', classification: 'público', allowedOut: true },
      { name: 'email_conta_usuario', classification: 'privado', allowedOut: false },
      { name: 'vinculos_igreja_id', classification: 'sensível', allowedOut: false }
    ],
    externalAllowed: true,
    externalNote: 'Capacidade definida em Busca §9 e §21.1 (autorização formal na Governança pendente em PD-01).',
    deterministicAnswer:
      'Resolvido sem IA (§2.1): Correspondência exata encontrada no Catálogo Interno (Supabase). Nenhuma consulta externa necessária.',
    normalResponse:
      'Classificação: Intenção "Igrejas / Localização". Resultados externos organizados em Modo Espelho com origem web e data 15/11/2026, sem criar Perfil Igreja cadastrado (§21.4).',
    authorityNotice: 'SABE ≠ PODE: A IA organiza cartões informativos, mas não cria perfis verificados nem vínculos institucionais.'
  },
  denuncias: {
    key: 'denuncias',
    title: 'Apoio à Triagem de Denúncias',
    sectionRef: '§12 CDS-09 · OBS-27',
    defaultPrompt: 'Classificar prioridade e categoria de denúncia recebida em vídeo curto público.',
    proposedFields: [
      { name: 'texto_denuncia_sanitizado', classification: 'privado', allowedOut: true },
      { name: 'motivo_categoria', classification: 'público', allowedOut: true },
      { name: 'cpf_denunciante', classification: 'sensível', allowedOut: false }
    ],
    externalAllowed: false,
    externalNote: 'Processamento restrito ao contexto interno fornecido; sem pesquisa livre externa.',
    deterministicAnswer:
      'Resolvido sem IA (§2.1): Regra determinística detectou palavra-chave bloqueada e encaminhou diretamente à fila de moderação humana.',
    normalResponse:
      'Sugestão de Triagem [Gerada por GX IA EX · v1]: Categoria provável "Desvio de Escopo" · Prioridade sugerida "Média". Encaminhado para revisão humana.',
    authorityNotice: 'SABE ≠ PODE (§12 CDS-09): A IA nunca pune, suspende contas ou remove conteúdos por conta própria; a decisão pertence ao moderador autorizado.'
  },
  gestao: {
    key: 'gestao',
    title: 'Contexto de Gestão / Governança',
    sectionRef: '§21.2 PF-01',
    defaultPrompt: 'Pesquisar presença pública externa de entidade musical muito procurada no Analytics.',
    proposedFields: [
      { name: 'nome_entidade_agregada', classification: 'público', allowedOut: true },
      { name: 'metricas_financeiras_internas', classification: 'sensível', allowedOut: false }
    ],
    externalAllowed: false,
    externalNote: 'BLOQUEADO POR PF-01: Nenhuma finalidade concreta definida no DME para pesquisa externa administrativa (§21.2).',
    deterministicAnswer:
      'Resolvido sem IA (§2.1): Exibindo apenas contadores agregados internos já armazenados no sistema.',
    normalResponse:
      'Negado por padrão (§11 CDS-08 e §21.2 PF-01): O Contexto de Gestão ainda não possui finalidades aprovadas para pesquisa externa. Aplicada degradação segura.',
    authorityNotice: 'EXTERNO NÃO É PADRÃO (§21.3): Sem finalidade documentada e autorização da Governança, o conector bloqueia a saída externa.'
  },
  modulo_comum: {
    key: 'modulo_comum',
    title: 'Funcionalidade Comum (Sem Acesso Externo)',
    sectionRef: '§21, §21.3',
    defaultPrompt: 'Sugerir esboço de resumo pastoral baseado no texto fornecido pelo próprio pastor.',
    proposedFields: [
      { name: 'rascunho_pastoral', classification: 'privado', allowedOut: true },
      { name: 'pedidos_oracao_confidenciais', classification: 'sensível', allowedOut: false }
    ],
    externalAllowed: false,
    externalNote: 'Usuário comum trabalha estritamente com o contexto fornecido; proibido buscar na web por conta própria (§21).',
    deterministicAnswer:
      'Resolvido sem IA (§2.1): Aplicado modelo estruturado de boletim pastoral da própria igreja sem acionar motor externo.',
    normalResponse:
      'Sugestão de Resumo [Sugerida por GX IA EX · Adaptador Simulado v1]: Texto estruturado com base exclusiva no rascunho fornecido, sem consulta web e sem acesso a dados confidenciais.',
    authorityNotice: 'SABE ≠ PODE: A funcionalidade recebe a sugestão textual; somente o pastor autorizado decide publicar no mural.'
  }
};

export const GxAiBridgeSimulator: React.FC = () => {
  const [selectedConsumer, setSelectedConsumer] = useState<ConsumerKey>('busca');
  const [scenario, setScenario] = useState<BridgeScenario>('normal');
  const [promptInput, setPromptInput] = useState<string>(CONSUMERS.busca.defaultPrompt);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [executionResult, setExecutionResult] = useState<{
    statusLabel: string;
    isBlockedOrDegraded: boolean;
    outputText: string;
    retriesUsed: number;
    dlqEnqueued: boolean;
    circuitBreakerState: 'Fechado' | 'Aberto' | 'Semiaberto';
    analyticsRecord: string;
    auditRecord: string;
  } | null>(null);

  const consumer = CONSUMERS[selectedConsumer];

  const handleConsumerChange = (key: ConsumerKey) => {
    setSelectedConsumer(key);
    setPromptInput(CONSUMERS[key].defaultPrompt);
    setExecutionResult(null);
  };

  const handleRunBridge = () => {
    setIsProcessing(true);
    setExecutionResult(null);

    setTimeout(() => {
      setIsProcessing(false);

      // Case 1: Resolve without AI (§2.1 CDS-02)
      if (scenario === 'deterministico') {
        setExecutionResult({
          statusLabel: 'Resolvido Sem IA Externa (§2.1 CDS-02)',
          isBlockedOrDegraded: false,
          outputText: consumer.deterministicAnswer,
          retriesUsed: 0,
          dlqEnqueued: false,
          circuitBreakerState: 'Fechado',
          analyticsRecord: `{ consumer: "${consumer.key}", ai_called: false, deterministic_hit: true, cost_est: 0, prompt_stored: false }`,
          auditRecord: 'Nenhuma saída externa executada; resolução local registrada sem exposição de contexto.'
        });
        return;
      }

      // Case 2: Insufficient authorization or PF-01 blocked (§9 CDS-06 & §21.2)
      if (scenario === 'sem_autorizacao' || consumer.key === 'gestao') {
        setExecutionResult({
          statusLabel: 'Negado + Degradação Segura (§9 CDS-06 / §11 CDS-08)',
          isBlockedOrDegraded: true,
          outputText:
            consumer.key === 'gestao'
              ? consumer.normalResponse
              : 'Degradação Segura: Classificação ou autorização da Governança insuficiente para enviar o contexto solicitado. Nenhum dado sensível saiu da infraestrutura; utilizando alternativa local.',
          retriesUsed: 0,
          dlqEnqueued: false,
          circuitBreakerState: 'Fechado',
          analyticsRecord: `{ consumer: "${consumer.key}", outcome: "denied_insufficient_auth", external_cost: 0, prompt_stored: false }`,
          auditRecord: 'Decisão: NEGADO na etapa 7.2 Montador (egress bloqueado). Hash de contexto registrado sem texto integral (PD-03).'
        });
        return;
      }

      // Case 3: Unavailability -> 3 Retries + Backoff -> DLQ (§9 CDS-06)
      if (scenario === 'indisponivel_dlq') {
        setExecutionResult({
          statusLabel: 'Indisponível → 3 Retries → DLQ + Fallback (§9 CDS-06)',
          isBlockedOrDegraded: true,
          outputText:
            'Capacidade de inteligência indisponível no momento. O sistema executou 3 tentativas controladas com backoff exponencial, encaminhou o evento à Dead-Letter Queue (DLQ) e aplicou alternativa determinística sem pedir configuração de API.',
          retriesUsed: 3,
          dlqEnqueued: true,
          circuitBreakerState: 'Semiaberto',
          analyticsRecord: `{ consumer: "${consumer.key}", outcome: "unavailable_dlq", retries: 3, degraded: true, prompt_stored: false }`,
          auditRecord: 'Falha de conector registrada (timeout). Evento enfileirado na DLQ (Motores §12.1).'
        });
        return;
      }

      // Case 4: Circuit Breaker Open (§9 & §10)
      if (scenario === 'circuit_breaker') {
        setExecutionResult({
          statusLabel: 'Circuit Breaker Aberto · Custo Protegido (§9 & §10)',
          isBlockedOrDegraded: true,
          outputText:
            'Circuit Breaker ABERTO por limite de custo/latência. Nenhuma chamada externa autorizada para evitar consumo pago indevido; o Gospel X EX continua operando com seus recursos nativos determinísticos.',
          retriesUsed: 0,
          dlqEnqueued: false,
          circuitBreakerState: 'Aberto',
          analyticsRecord: `{ consumer: "${consumer.key}", outcome: "circuit_breaker_open", external_cost: 0, prompt_stored: false }`,
          auditRecord: 'Circuit Breaker em estado ABERTO. Alerta técnico disparado sem interromper o produto.'
        });
        return;
      }

      // Case 5: Normal authorized flow
      setExecutionResult({
        statusLabel: 'Saída Identificada: Gerada/Sugerida · Adaptador Simulado v1 (§7.4 CDS-05)',
        isBlockedOrDegraded: false,
        outputText: consumer.normalResponse,
        retriesUsed: 0,
        dlqEnqueued: false,
        circuitBreakerState: 'Fechado',
        analyticsRecord: `{ consumer: "${consumer.key}", outcome: "success", latency_ms: 420, label: "sugerida", prompt_stored: false }`,
        auditRecord: 'Egress autorizado para campos públicos. Contrato v1 · Hash do contexto auditado sem salvar prompt em métricas (CDS-10 / PD-03).'
      });
    }, 550);
  };

  return (
    <div className="py-12 max-w-7xl mx-auto px-6 space-y-12">
      {/* Section Header */}
      <div className="pb-6 border-b border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-400">
          <span className="text-amber-400 font-semibold uppercase tracking-wider">DME-13 · Revisão Documental v1 (14/11/2026)</span>
          <span aria-hidden="true">·</span>
          <span>Uma infraestrutura de inteligência, vários contextos</span>
        </div>
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
          GX IA EX — Inteligência Contextual & Ponte Interna
        </h2>
        <p className="text-sm text-slate-300 max-w-3xl leading-relaxed">
          Arquitetura única sem APIs por tela: <strong className="text-white">CONTEXTO ENTRA → INTELIGÊNCIA RESPONDE → RESPOSTA SAI</strong>. Regida pelos axiomas <strong className="text-amber-400">SABE ≠ PODE</strong>, <strong className="text-white">o produto funciona sem IA externa (§2.1)</strong> e <strong className="text-white">EXTERNO NÃO É PADRÃO (§21.3)</strong>.
        </p>
      </div>

      {/* Main Interactive Bridge Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Consumer & Scenario Controls */}
        <div className="lg:col-span-5 space-y-6">
          {/* 1. Consumer Selector (§15 CTP-02) */}
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
              1. Funcionalidade Consumidora (§15 CTP-02)
            </div>
            <div className="space-y-2">
              {(Object.keys(CONSUMERS) as ConsumerKey[]).map((key) => {
                const c = CONSUMERS[key];
                const active = selectedConsumer === key;
                return (
                  <button
                    key={key}
                    onClick={() => handleConsumerChange(key)}
                    className={`w-full text-left p-3 rounded-xl border transition-colors ${
                      active
                        ? 'bg-amber-400/10 border-amber-400/80 text-white'
                        : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                      <span>{c.title}</span>
                      <span className="font-mono text-[11px] text-amber-400/90 shrink-0">{c.sectionRef}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Prompt & Operational Scenario (§9 CDS-06) */}
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
              2. Solicitação & Cenário Técnico (§2.1 e §9 CDS-06)
            </div>

            <textarea
              rows={2}
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
            />

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-400">Simular comportamento da ponte:</div>
              <select
                value={scenario}
                onChange={(e) => setScenario(e.target.value as BridgeScenario)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              >
                <option value="normal">Fluxo Autorizado (Adaptador Simulado v1)</option>
                <option value="deterministico">Primeiro Resolver Sem IA (Determinístico §2.1)</option>
                <option value="sem_autorizacao">Autorização/Classificação Insuficiente (§9 CDS-06)</option>
                <option value="indisponivel_dlq">Indisponível → 3 Retries + Backoff → DLQ (§9 CDS-06)</option>
                <option value="circuit_breaker">Circuit Breaker Aberto — Custo Protegido (§9 & §10)</option>
              </select>
            </div>

            <button
              disabled={isProcessing}
              onClick={handleRunBridge}
              className="w-full py-2.5 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 rounded-lg transition-colors flex items-center justify-center gap-2"
            >
              {isProcessing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Cpu className="w-4 h-4" />}
              <span>Executar Ponte Interna GX IA EX</span>
            </button>
          </div>

          {/* Provedor / Segredos Rule */}
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5 text-xs text-slate-400">
            <div className="text-slate-200 font-semibold flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-emerald-400" />
              <span>Sem API Keys na UI · PD-05 Adaptador Simulado</span>
            </div>
            <p className="leading-relaxed">
              Credenciais ficam apenas server-side (§11 CDS-08). Provedor, modelo e custo-teto permanecem sem execução contratada até decisão em <span className="font-mono text-amber-400">PD-05</span>.
            </p>
          </div>
        </div>

        {/* Right: 4 Components Pipeline (§7.1 - §7.4) & Output */}
        <div className="lg:col-span-7 space-y-6">
          <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-white">
                Componentes Funcionais do Motor (§7.1 a §7.4)
              </span>
              <span className="text-xs font-mono text-amber-400">
                {consumer.externalAllowed ? 'Pesquisa externa prevista' : 'Apenas contexto interno'}
              </span>
            </div>

            {/* 7.1 Coletor & 7.2 Montador (Field classification) */}
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white">7.1 Coletor → 7.2 Montador (Classificação Governança §5 CDS-04)</span>
                  <span className="text-[11px] font-mono text-slate-400">Não consulta DB por conta própria</span>
                </div>
                <div className="text-[11px] text-slate-400">
                  A funcionalidade propõe os campos; a Governança classifica e bloqueia saída de dados sensíveis/privados:
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {consumer.proposedFields.map((f) => (
                    <div
                      key={f.name}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between text-[11px]"
                    >
                      <span className="font-mono text-slate-200">{f.name}</span>
                      <span className={f.allowedOut ? 'text-emerald-400 font-medium' : 'text-rose-400 font-medium'}>
                        {f.classification} · {f.allowedOut ? 'Egress OK' : 'Bloqueado'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* 7.3 Conector */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white">7.3 Conector (Ponte Central Única)</span>
                  <span className="font-mono text-[11px] text-amber-400">
                    CB: {executionResult ? executionResult.circuitBreakerState : 'Fechado'} · Max 3 Retries
                  </span>
                </div>
                <div className="text-[11px] text-slate-400">{consumer.externalNote}</div>
              </div>

              {/* 7.4 Retorno / Apresentação */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white">7.4 Retorno / Apresentação (§7.4 CDS-05)</span>
                  <span className="font-mono text-[11px] text-emerald-400">SABE ≠ PODE</span>
                </div>
                <div className="text-[11px] text-slate-400">{consumer.authorityNotice}</div>
              </div>
            </div>

            {/* Execution Output Box */}
            {executionResult && (
              <div
                className={`p-4 rounded-xl border space-y-3 text-xs ${
                  executionResult.isBlockedOrDegraded
                    ? 'bg-amber-950/20 border-amber-800/70 text-amber-100'
                    : 'bg-emerald-950/20 border-emerald-800/70 text-emerald-100'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                  <span className="flex items-center gap-1.5">
                    {executionResult.isBlockedOrDegraded ? (
                      <AlertTriangle className="w-4 h-4 text-amber-400" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    )}
                    <span>{executionResult.statusLabel}</span>
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-300">
                    Retries: {executionResult.retriesUsed}/3 · DLQ: {executionResult.dlqEnqueued ? 'Sim' : 'Não'}
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-slate-950/85 border border-slate-800 text-slate-200 leading-relaxed">
                  {executionResult.outputText}
                </div>

                {/* Analytics vs Audit separation (§13 CDS-10 & PD-03) */}
                <div className="grid grid-cols-1 gap-2 pt-1 text-[11px]">
                  <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800/80">
                    <div className="font-semibold text-cyan-400 mb-0.5">
                      Métricas (Analytics §16 · Prompts proibidos em métricas — CDS-10)
                    </div>
                    <code className="font-mono text-slate-300 break-all">{executionResult.analyticsRecord}</code>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800/80">
                    <div className="font-semibold text-amber-400 mb-0.5">
                      Auditoria (Governança §10.4 · Conciliação pendente em PD-03)
                    </div>
                    <div className="text-slate-300">{executionResult.auditRecord}</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* §15 CTP-02 Consumers Table & §18 13 Completion Criteria */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-6 border-t border-slate-800">
        {/* Table of Consumers (§15 CTP-02) */}
        <div className="lg:col-span-6 space-y-4">
          <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
            §15 Consumidores Identificados na Documentação (CTP-02)
          </div>
          <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/50">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/70 text-slate-400 text-[11px] uppercase">
                  <th className="py-3 px-4 font-semibold">Consumidor</th>
                  <th className="py-3 px-4 font-semibold">Uso Previsto</th>
                  <th className="py-3 px-4 font-semibold">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {IA_EX_CONSUMERS_TABLE.map((row) => (
                  <tr key={row.consumer}>
                    <td className="py-3 px-4 font-semibold text-white">{row.consumer}</td>
                    <td className="py-3 px-4 text-slate-300 leading-relaxed">{row.usage}</td>
                    <td className="py-3 px-4 font-mono text-[11px] text-amber-400">{row.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* 13 Completion Criteria (§18 & CTP-03) */}
        <div className="lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold uppercase tracking-wider text-amber-400">
              §18 Critérios Verificáveis de Conclusão (13 Itens · CTP-03)
            </span>
            <span className="font-mono text-slate-400 tabular-nums">1–8 Base · 9–13 Segurança</span>
          </div>
          <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-2 max-h-[320px] overflow-y-auto">
            {IA_EX_COMPLETION_CRITERIA.map((c) => (
              <div
                key={c.id}
                className="flex items-start justify-between gap-3 text-xs p-2 rounded-lg bg-slate-950/70 border border-slate-800/70"
              >
                <div className="flex items-start gap-2.5">
                  <span className="font-mono tabular-nums font-bold text-amber-400 shrink-0">
                    {String(c.id).padStart(2, '0')}.
                  </span>
                  <span className="text-slate-300 leading-relaxed">{c.text}</span>
                </div>
                <span className="font-mono text-[10px] text-slate-500 shrink-0">{c.tag}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
