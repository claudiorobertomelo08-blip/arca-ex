import React, { useState } from 'react';
import {
  Play,
  ShieldCheck,
  Database,
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  Ban,
  RefreshCw,
  Clock,
  Lock,
  Film,
  DollarSign,
  Server
} from 'lucide-react';
import { VIDEOS_ACCEPTANCE_CRITERIA, VIDEOS_PUBLISH_PIPELINE } from '../data/dmes';

type VideoPublishState = 'rascunho' | 'enviando' | 'processando' | 'publicado' | 'erro' | 'retirado';
type RoundingRule = 'literal' | 'integer_second';

interface SampleVideoCase {
  id: string;
  title: string;
  authorProfile: string;
  clientDeclaredSec: number;
  officialProcessedSec: number;
  displayDuration: string;
}

const SAMPLE_VIDEOS: SampleVideoCase[] = [
  {
    id: 'v1',
    title: 'Devocional Matinal — Salmo 121',
    authorProfile: 'Perfil Igreja (Batista da Aliança)',
    clientDeclaredSec: 108.0,
    officialProcessedSec: 108.2,
    displayDuration: '01:48,2'
  },
  {
    id: 'v2',
    title: 'Palavra Rápida: Graça Suficiente',
    authorProfile: 'Perfil Artista — Cantor (Davi Albuquerque)',
    clientDeclaredSec: 179.0,
    officialProcessedSec: 180.0,
    displayDuration: '03:00,0'
  },
  {
    id: 'v3',
    title: 'Oração Gravada pela Família (Fronteira PD-01)',
    authorProfile: 'Perfil Igreja (Comunidade Nova Aliança)',
    clientDeclaredSec: 180.0,
    officialProcessedSec: 180.4,
    displayDuration: '03:00,4'
  },
  {
    id: 'v4',
    title: 'Exposição Bíblica: Romanos 8',
    authorProfile: 'Perfil Igreja (Batista da Aliança)',
    clientDeclaredSec: 1850.0,
    officialProcessedSec: 1852.6,
    displayDuration: '30:52,6'
  }
];

export const GxVideosSimulator: React.FC = () => {
  const [selectedVideo, setSelectedVideo] = useState<SampleVideoCase>(SAMPLE_VIDEOS[2]);
  const [roundingRule, setRoundingRule] = useState<RoundingRule>('literal');
  const [publishState, setPublishState] = useState<VideoPublishState>('rascunho');
  const [viewerRole, setViewerRole] = useState<'dono' | 'visitante'>('visitante');
  const [webhookCount, setWebhookCount] = useState(0);
  const [uploadRequestsInWindow, setUploadRequestsInWindow] = useState(1);
  const [budgetCircuitOpen, setBudgetCircuitOpen] = useState(false);
  const [lastSystemMessage, setLastSystemMessage] = useState(
    'Rascunho criado no Supabase. Nenhum dado enviado ao Bunny Stream ainda.'
  );
  const [activeSubView, setActiveSubView] = useState<'pipeline' | 'criterios'>('pipeline');

  const isShortVideo =
    roundingRule === 'literal'
      ? selectedVideo.officialProcessedSec <= 180.0
      : Math.floor(selectedVideo.officialProcessedSec) <= 180;

  const canPlayback =
    publishState === 'publicado' ||
    (viewerRole === 'dono' && (publishState === 'rascunho' || publishState === 'processando'));

  const handleRequestDirectUpload = () => {
    if (budgetCircuitOpen) {
      setPublishState('erro');
      setLastSystemMessage(
        'Circuit Breaker aberto (§8 CTP-04): proteção de orçamento (~R$150/mês ref.) pausou novas emissões de credencial.'
      );
      return;
    }

    if (uploadRequestsInWindow >= 4) {
      setLastSystemMessage(
        'HTTP 429 Too Many Requests (§8 CTP-04 / §10.15): Rate limiting de Governança §9.3 bloqueou emissão repetida de token.'
      );
      return;
    }

    setUploadRequestsInWindow((prev) => prev + 1);
    setPublishState('enviando');
    setWebhookCount(0);
    setLastSystemMessage(
      'Backend Supabase validou sessão/permissão e emitiu credencial curta restrita. Cliente enviando mídia direto ao Bunny Stream (sem chave no frontend).'
    );
  };

  const handleStartProcessing = () => {
    setPublishState('processando');
    setLastSystemMessage(
      'Upload concluído. Bunny Stream processando HLS enquanto vídeo continua oculto da descoberta pública (§6.7 & §10.3).'
    );
  };

  const handleWebhookProcessed = () => {
    setWebhookCount((prev) => {
      const next = prev + 1;
      if (next > 1) {
        setLastSystemMessage(
          `Webhook repetido (#${next}) ignorado de forma idempotente (§6.6 CTP-02 / §10.12): nenhuma duplicação de registro ou publicação.`
        );
      } else {
        setPublishState('publicado');
        setLastSystemMessage(
          `Processamento concluído (${selectedVideo.displayDuration}). Classificação oficial pós-processamento aplicada; vídeo publicado como público no Catálogo Interno (sem anúncios de terceiros).`
        );
      }
      return next;
    });
  };

  const handleSimulateError = () => {
    setPublishState('erro');
    setLastSystemMessage(
      'Falha de upload/processamento registrada com estado compreensível (§6.8). Original preservado para nova tentativa segura.'
    );
  };

  const handleWithdrawVideo = () => {
    setPublishState('retirado');
    setLastSystemMessage(
      'Vídeo retirado/bloqueado (§7 CTP-03 / §10.13): endereço assinado revogado/desativado no Bunny Stream para impedir reprodução inclusive por link direto.'
    );
  };

  const handleReset = () => {
    setPublishState('rascunho');
    setWebhookCount(0);
    setUploadRequestsInWindow(1);
    setBudgetCircuitOpen(false);
    setLastSystemMessage('Fluxo reiniciado em estado Rascunho. Metadados e auditoria isolados no Supabase.');
  };

  return (
    <div className="py-10 max-w-7xl mx-auto px-6 space-y-8">
      {/* Header */}
      <div className="pb-6 border-b border-slate-800 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold tracking-wider text-amber-400 uppercase mb-2">
            DME-07 · GX Vídeos (Bunny Stream + Supabase) · Revisão v1
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Mídia Própria, Fronteira 3:00 &amp; Fluxo Seguro de Publicação
          </h2>
          <p className="mt-2 text-sm text-slate-400 max-w-3xl leading-relaxed">
            Decisão aprovada e imutável de 13/10/2026: Supabase permanece como fonte de verdade (dados, Auth, RLS, auditoria) e Bunny Stream armazena e entrega vídeos curtos e de maior duração, sem anúncios de terceiros no lançamento.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg self-start shrink-0 text-xs">
          <button
            onClick={() => setActiveSubView('pipeline')}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
              activeSubView === 'pipeline'
                ? 'bg-amber-400 text-slate-950 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Simulador Técnico
          </button>
          <button
            onClick={() => setActiveSubView('criterios')}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
              activeSubView === 'criterios'
                ? 'bg-amber-400 text-slate-950 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            17 Critérios (§10)
          </button>
        </div>
      </div>

      {activeSubView === 'pipeline' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Duration Classifier + Secure Upload State Machine */}
          <div className="lg:col-span-7 space-y-6">
            {/* Section 2: Fronteira 3:00 */}
            <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Escopo &amp; Fronteira 3:00 (§2 CTP-01 · PD-01)</span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    Classificação ocorre pela duração oficial pós-processamento (nunca pela declarada no cliente).
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800 text-[11px] shrink-0">
                  <button
                    onClick={() => setRoundingRule('literal')}
                    className={`px-2.5 py-1 rounded transition-colors ${
                      roundingRule === 'literal'
                        ? 'bg-amber-400 text-slate-950 font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    PD-01 A: Literal (&le; 180,0s)
                  </button>
                  <button
                    onClick={() => setRoundingRule('integer_second')}
                    className={`px-2.5 py-1 rounded transition-colors ${
                      roundingRule === 'integer_second'
                        ? 'bg-amber-400 text-slate-950 font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    PD-01 B: Segundo Inteiro
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SAMPLE_VIDEOS.map((vid) => {
                  const active = vid.id === selectedVideo.id;
                  return (
                    <button
                      key={vid.id}
                      onClick={() => setSelectedVideo(vid)}
                      className={`p-3.5 rounded-xl border text-left transition-colors ${
                        active
                          ? 'bg-amber-400/10 border-amber-400 text-white'
                          : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                        <span className="truncate">{vid.title}</span>
                        <span className="font-mono text-amber-400 tabular-nums shrink-0">{vid.displayDuration}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1 truncate">{vid.authorProfile}</div>
                    </button>
                  );
                })}
              </div>

              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="space-y-1">
                  <div className="text-slate-400">
                    Declarado cliente: <span className="font-mono text-slate-300 tabular-nums">{selectedVideo.clientDeclaredSec.toFixed(1)}s</span> · Oficial pós-processamento:{' '}
                    <span className="font-mono text-white font-semibold tabular-nums">{selectedVideo.officialProcessedSec.toFixed(1)}s</span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Elegibilidade automática para anúncios (CDS-03 / OBS-22):{' '}
                    <span className="text-rose-400 font-semibold">NÃO (desativada no lançamento · regra no DME Monetização §15)</span>
                  </div>
                </div>
                <div className="font-mono font-bold text-sm px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-amber-400 shrink-0">
                  {isShortVideo ? 'Vídeo Curto (Feed)' : 'Maior Duração (Tube Gospel)'}
                </div>
              </div>
            </div>

            {/* Section 6: State Machine Simulator */}
            <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-5">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                  <UploadCloud className="w-3.5 h-3.5" />
                  <span>Fluxo Seguro de Publicação &amp; Reprodução (§6 CTP-02 · §7 CTP-03)</span>
                </div>
                <span className="font-mono text-xs text-slate-300">
                  Estado atual: <strong className="text-amber-400 uppercase">{publishState}</strong>
                </span>
              </div>

              {/* State Transition Buttons */}
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={handleRequestDirectUpload}
                  className="px-3 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs transition-colors"
                >
                  1. Pedir Credencial &amp; Enviar (Direct Upload)
                </button>
                <button
                  onClick={handleStartProcessing}
                  disabled={publishState !== 'enviando'}
                  className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white font-medium text-xs transition-colors"
                >
                  2. Processar no Bunny
                </button>
                <button
                  onClick={handleWebhookProcessed}
                  disabled={publishState !== 'processando' && publishState !== 'publicado'}
                  className="px-3 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 disabled:opacity-40 text-emerald-300 font-medium text-xs transition-colors"
                >
                  3. Webhook Concluído {webhookCount > 0 ? `(Idempotente #${webhookCount})` : ''}
                </button>
                <button
                  onClick={handleSimulateError}
                  className="px-3 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 font-medium text-xs transition-colors"
                >
                  Simular Falha
                </button>
                <button
                  onClick={handleWithdrawVideo}
                  disabled={publishState !== 'publicado'}
                  className="px-3 py-2 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 disabled:opacity-40 text-slate-200 font-medium text-xs transition-colors"
                >
                  Retirar / Bloquear
                </button>
                <button
                  onClick={handleReset}
                  className="px-3 py-2 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-400 text-xs flex items-center gap-1 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>

              {/* Rate limit + Circuit breaker controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-200">Rate Limit Upload (§8 CTP-04)</div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      Tentativas na janela: {uploadRequestsInWindow - 1}/3 permitidas
                    </div>
                  </div>
                  <span
                    className={`font-mono font-bold ${
                      uploadRequestsInWindow >= 4 ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {uploadRequestsInWindow >= 4 ? 'HTTP 429' : 'OK'}
                  </span>
                </div>

                <button
                  onClick={() => setBudgetCircuitOpen((prev) => !prev)}
                  className={`p-3.5 rounded-xl border text-left transition-colors flex items-center justify-between gap-2 ${
                    budgetCircuitOpen
                      ? 'bg-rose-500/10 border-rose-500/40 text-rose-300'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div>
                    <div className="font-semibold">Circuit Breaker (~R$150/mês)</div>
                    <div className="text-[11px] text-slate-400">Clique para simular proteção PD-05</div>
                  </div>
                  <span className="font-mono font-bold uppercase">
                    {budgetCircuitOpen ? 'Aberto' : 'Fechado'}
                  </span>
                </button>
              </div>

              {/* Playback Authorization Gate Preview */}
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-white flex items-center gap-1.5">
                    <Film className="w-4 h-4 text-amber-400" />
                    <span>Teste de Acesso ao Player (Link Direto · §7 CTP-03 / §10.13–14)</span>
                  </span>
                  <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-900 border border-slate-800">
                    <button
                      onClick={() => setViewerRole('visitante')}
                      className={`px-2.5 py-1 rounded text-[11px] ${
                        viewerRole === 'visitante' ? 'bg-amber-400 text-slate-950 font-bold' : 'text-slate-400'
                      }`}
                    >
                      Terceiro / Link Direto
                    </button>
                    <button
                      onClick={() => setViewerRole('dono')}
                      className={`px-2.5 py-1 rounded text-[11px] ${
                        viewerRole === 'dono' ? 'bg-amber-400 text-slate-950 font-bold' : 'text-slate-400'
                      }`}
                    >
                      Dono (Prévia)
                    </button>
                  </div>
                </div>

                <div
                  className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-3 ${
                    canPlayback
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {canPlayback ? <Play className="w-4 h-4 shrink-0" /> : <Ban className="w-4 h-4 shrink-0" />}
                    <span>
                      {canPlayback
                        ? publishState === 'publicado'
                          ? 'Reprodução liberada: vídeo público publicado (sem VAST/anúncios no player; todo vídeo publicado no EX é público).'
                          : 'Pré-visualização liberada apenas para o dono autenticado (invisível na busca pública).'
                        : publishState === 'retirado'
                        ? 'BLOQUEADO: endereço de streaming desativado/expirado — vídeo retirado não reproduz nem por link direto.'
                        : 'BLOQUEADO: rascunho, envio ou processamento não reproduzível por terceiros.'}
                    </span>
                  </div>
                  <span className="font-mono font-bold shrink-0">{canPlayback ? '200 OK' : '403 DENIED'}</span>
                </div>

                <div className="text-[11px] text-slate-400 leading-relaxed border-t border-slate-800/80 pt-2.5">
                  <span className="text-amber-400 font-semibold">Log de Execução: </span>
                  {lastSystemMessage}
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Layer Split, 9 Steps, Cost & Monetization Prep */}
          <div className="lg:col-span-5 space-y-6">
            {/* Layer Responsibility */}
            <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
              <div className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-2">
                <Server className="w-4 h-4" />
                <span>Separação de Responsabilidades (§3)</span>
              </div>
              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                  <div className="font-semibold text-white flex items-center gap-1.5">
                    <Database className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Supabase (Fonte de Verdade)</span>
                  </div>
                  <p className="text-slate-400 leading-relaxed">
                    PostgreSQL, Auth, RLS, metadados, autoria, perfil exibido, auditoria, proteção de segredos e validação server-side.
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                  <div className="font-semibold text-white flex items-center gap-1.5">
                    <UploadCloud className="w-3.5 h-3.5 text-amber-400" />
                    <span>Bunny Stream (Armazenamento &amp; Entrega)</span>
                  </div>
                  <p className="text-slate-400 leading-relaxed">
                    Armazenamento, processamento e streaming HLS de vídeos próprios (curtos e longos). Não substitui identidade, perfis ou Governança.
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                  <div className="font-semibold text-white flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-sky-400" />
                    <span>Gospel X Principal vs EX (§4 &amp; §9 PD-02)</span>
                  </div>
                  <p className="text-slate-400 leading-relaxed">
                    EX não contém código do principal. Qualquer reuso do Tube Gospel ou player exige auditoria somente de leitura prévia (§9).
                  </p>
                </div>
              </div>
            </div>

            {/* 9-step Pipeline Compact */}
            <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
                Os 9 Passos do Fluxo Seguro (§6)
              </div>
              <ol className="space-y-2 text-xs">
                {VIDEOS_PUBLISH_PIPELINE.map((item) => (
                  <li key={item.step} className="flex items-start gap-2.5 text-slate-300 leading-relaxed">
                    <span className="font-mono font-bold text-amber-400 tabular-nums shrink-0">
                      0{item.step}.
                    </span>
                    <div>
                      <span className="font-semibold text-white">{item.title}: </span>
                      <span className="text-slate-400">{item.desc}</span>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            {/* Monetization Prep (§12-13) */}
            <div className="p-5 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs">
              <div className="font-bold uppercase tracking-wider text-slate-200 flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-amber-400" />
                <span>Monetização Futura (§12–13 · Desativada no Lançamento)</span>
              </div>
              <p className="text-slate-400 leading-relaxed">
                Regras comerciais vivem exclusivamente no DME Monetização §15. Na dúvida sobre elegibilidade, plano ou contrato sem anúncios, proteção fail-safe proíbe exibir anúncio. VAST permanece desligado sem autorização expressa.
              </p>
            </div>
          </div>
        </div>
      ) : (
        /* 17 Acceptance Criteria View */
        <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-amber-400" />
                <span>Critérios de Aceite Verificáveis (§10 + 7 CTP-05)</span>
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                10 critérios originais + 7 critérios derivados das regras canônicas de idempotência, bloqueio por link direto e rate limit 429.
              </p>
            </div>
            <span className="font-mono text-xs text-amber-400 tabular-nums">17 / 17 mapeados</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {VIDEOS_ACCEPTANCE_CRITERIA.map((c) => (
              <div
                key={c.id}
                className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-start gap-3 text-xs"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-amber-400 tabular-nums">#{c.id}</span>
                    <span className="font-mono text-[11px] text-slate-400">{c.tag}</span>
                  </div>
                  <p className="text-slate-200 leading-relaxed">{c.text}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              Estado documental: Decisão aprovada e imutável de 13/10/2026 registrada; contratação Bunny Stream (PF-01), auditoria do código principal (PD-02) e integração permanecem pendentes antes da execução.
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
