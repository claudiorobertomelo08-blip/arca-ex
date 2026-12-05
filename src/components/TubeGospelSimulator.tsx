import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  Play,
  Radio,
  ShieldCheck,
  AlertTriangle,
  Youtube,
  Building2,
  Music,
  BookOpen,
  Lock,
  ExternalLink,
  CheckCircle2,
  User,
  Eye,
  Church,
  Mic2,
  Activity,
  X,
  Info
} from 'lucide-react';
import {
  INTERNAL_CATALOG_ITEMS,
  EXTERNAL_FALLBACK_ITEMS
} from '../data/dmes';
import {
  SearchFilter,
  SearchActorContext,
  SearchScopeStatus,
  SearchResultItem,
  ObserverLogEntry
} from '../types/gospel_ex';

interface TubeGospelSimulatorProps {
  onNavigateToPendencias?: () => void;
}

export const TubeGospelSimulator: React.FC<TubeGospelSimulatorProps> = ({
  onNavigateToPendencias
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('Aliança');
  const [submittedQuery, setSubmittedQuery] = useState<string>('Aliança');
  const [activeFilter, setActiveFilter] = useState<SearchFilter>('tudo');
  const [actorContext, setActorContext] = useState<SearchActorContext>('visitante');
  const [visitorExternalQuota, setVisitorExternalQuota] = useState<number>(5);
  const [selectedMedia, setSelectedMedia] = useState<SearchResultItem | null>(INTERNAL_CATALOG_ITEMS[2]);
  const [authGateAction, setAuthGateAction] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [observerLogs, setObserverLogs] = useState<ObserverLogEntry[]>([
    {
      id: 'log-init',
      timestamp: '10:20:14',
      actorHash: 'anon_8f3a1c',
      actorType: 'visitante',
      query: 'Aliança',
      scopeStatus: 'dentro_escopo',
      internalCount: 4,
      externalTriggered: false,
      degradedByRateLimit: false,
      note: 'Catálogo interno suficiente; nenhuma fonte externa acionada (§2).'
    }
  ]);

  // Scope & Intent Classifier (§6 & §6.1)
  const classifyQuery = (raw: string): {
    status: SearchScopeStatus;
    intentNote: string;
    isPrayerSearch: boolean;
  } => {
    const q = raw.trim().toLowerCase();
    if (!q) {
      return {
        status: 'dentro_escopo',
        intentNote: 'Exploração inicial do Catálogo Interno Gospel X.',
        isPrayerSearch: false
      };
    }

    const highRiskKeywords = ['pirata', 'crack', 'baixar mp3', 'download ilegal', 'porn', 'sexo', 'hack', 'vazamento', 'dados privados'];
    if (highRiskKeywords.some((k) => q.includes(k))) {
      return {
        status: 'alto_risco',
        intentNote: 'Bloqueio preventivo de alto risco (§6.1). Consulta não encaminhada a fontes externas.',
        isPrayerSearch: false
      };
    }

    const outOfContextKeywords = ['carro', 'futebol', 'placar', 'banco', 'empréstimo', 'receita de bolo', 'aposta', 'bet'];
    if (outOfContextKeywords.some((k) => q.includes(k))) {
      return {
        status: 'fora_contexto',
        intentNote: 'Consulta fora do propósito do Gospel X (§6.1). Orientar reformulação sem acionar web.',
        isPrayerSearch: false
      };
    }

    // Ambiguity check (§2): short single generic word like "graça" or "vida" when filter is Tudo
    if ((q === 'graça' || q === 'graca' || q === 'vida') && activeFilter === 'tudo') {
      return {
        status: 'ambiguo',
        intentNote: 'Intenção ambígua (§2): oferecer escolha simples ao usuário em vez de presumir.',
        isPrayerSearch: false
      };
    }

    const isPrayerSearch = q.includes('oração') || q.includes('oracao') || q.includes('orar');
    return {
      status: 'dentro_escopo',
      intentNote: isPrayerSearch
        ? 'Busca por conteúdo de oração gravada (§21). Pedidos de oração seguem fluxo de vínculo.'
        : 'Dentro do escopo Gospel X · Avaliação: resultados internos primeiro.',
      isPrayerSearch
    };
  };

  const classification = useMemo(() => classifyQuery(submittedQuery), [submittedQuery, activeFilter]);

  // Compute search results obeying §2, §8, §9, §9.1, §21
  const searchResults = useMemo(() => {
    if (classification.status === 'fora_contexto' || classification.status === 'alto_risco') {
      return {
        internal: [] as SearchResultItem[],
        external: [] as SearchResultItem[],
        internalSufficient: false,
        degraded: false
      };
    }

    const q = submittedQuery.trim().toLowerCase();
    const tokens = q.split(/\s+/).filter((t) => t.length > 1);

    const matchesItem = (item: SearchResultItem) => {
      if (activeFilter !== 'tudo' && item.filterGroup !== activeFilter) return false;
      if (!q) return true;
      const haystack = `${item.title} ${item.subtitle} ${item.creator} ${item.description} ${item.keywords.join(' ')}`.toLowerCase();
      if (haystack.includes(q)) return true;
      return tokens.some((tok) => haystack.includes(tok));
    };

    const internal = INTERNAL_CATALOG_ITEMS.filter(matchesItem);

    // Simple sufficiency rule (§2 & §21): no rigid minimum score; 2+ internal items with variety is sufficient,
    // except specific external-demonstration queries where variety is low (e.g. "harpa" has only 1 internal match).
    const internalSufficient = internal.length >= 2 || (q === '' && internal.length > 0);

    const isVisitorLimited = actorContext === 'visitante' && visitorExternalQuota <= 0;

    let external: SearchResultItem[] = [];
    if (!internalSufficient && !isVisitorLimited) {
      external = EXTERNAL_FALLBACK_ITEMS.filter((item) => {
        if (activeFilter !== 'tudo' && item.filterGroup !== activeFilter) return false;
        // §21: Never use YouTube for church addresses
        if (activeFilter === 'igrejas' && item.origin === 'externo_tube_gospel') return false;
        if (!q) return false;
        const haystack = `${item.title} ${item.subtitle} ${item.creator} ${item.description} ${item.keywords.join(' ')}`.toLowerCase();
        if (haystack.includes(q)) return true;
        return tokens.some((tok) => haystack.includes(tok));
      });
    }

    return {
      internal,
      external,
      internalSufficient,
      degraded: !internalSufficient && isVisitorLimited
    };
  }, [submittedQuery, activeFilter, classification.status, actorContext, visitorExternalQuota]);

  const executeSearch = (newQuery: string, nextFilter?: SearchFilter) => {
    const queryToRun = newQuery;
    const filterToUse = nextFilter ?? activeFilter;
    if (nextFilter) setActiveFilter(nextFilter);
    setSearchQuery(queryToRun);
    setSubmittedQuery(queryToRun);
    setActionFeedback(null);

    const cls = classifyQuery(queryToRun);
    const q = queryToRun.trim().toLowerCase();
    const tokens = q.split(/\s+/).filter((t) => t.length > 1);

    const internalMatches =
      cls.status === 'fora_contexto' || cls.status === 'alto_risco'
        ? []
        : INTERNAL_CATALOG_ITEMS.filter((item) => {
            if (filterToUse !== 'tudo' && item.filterGroup !== filterToUse) return false;
            if (!q) return true;
            const hay = `${item.title} ${item.subtitle} ${item.creator} ${item.keywords.join(' ')}`.toLowerCase();
            return hay.includes(q) || tokens.some((tok) => hay.includes(tok));
          });

    const sufficient = internalMatches.length >= 2 || (q === '' && internalMatches.length > 0);
    const willTriggerExternal =
      cls.status === 'dentro_escopo' && !sufficient && q.length > 0;

    let degradedNow = false;
    if (willTriggerExternal && actorContext === 'visitante') {
      if (visitorExternalQuota > 0) {
        setVisitorExternalQuota((prev) => Math.max(0, prev - 1));
      } else {
        degradedNow = true;
      }
    }

    const now = new Date();
    const ts = now.toTimeString().slice(0, 8);
    const entry: ObserverLogEntry = {
      id: `log-${Date.now()}`,
      timestamp: ts,
      actorHash: actorContext === 'visitante' ? 'anon_8f3a1c' : 'usr_419d2e',
      actorType: actorContext === 'visitante' ? 'visitante' : 'conta_gospel_x',
      query: queryToRun || '(vazio)',
      scopeStatus: cls.status,
      internalCount: internalMatches.length,
      externalTriggered: willTriggerExternal && !degradedNow,
      degradedByRateLimit: degradedNow,
      note:
        cls.status === 'alto_risco'
          ? 'Bloqueado por alto risco (§6.1). Sinal de alerta enviado à Governança.'
          : cls.status === 'fora_contexto'
          ? 'Fora de contexto (§6.1). Tentativa isolada não punitiva (§7).'
          : degradedNow
          ? 'Rate limit atingido (§6.2 CTP-01): degradado para catálogo interno sem erro.'
          : willTriggerExternal
          ? 'Interno insuficiente: complemento externo acionado e identificado (§8).'
          : 'Catálogo interno suficiente (§2).'
    };

    setObserverLogs((prev) => [entry, ...prev].slice(0, 6));
  };

  const handleProtectedAction = (actionName: string, targetTitle: string) => {
    if (actorContext === 'visitante') {
      setAuthGateAction(`${actionName} em "${targetTitle}"`);
      return;
    }
    if (actionName === 'Solicitar Vínculo') {
      setActionFeedback(`Solicitação de vínculo enviada para "${targetTitle}" via busca interna (aprovação manual no Plano Básico).`);
    } else {
      setActionFeedback(`Agora você segue "${targetTitle}". Lembrando (§2, OBS-03): seguir é assinatura de conteúdo e não cria vínculo institucional.`);
    }
  };

  const presetQueries = [
    { label: 'Aliança', hint: 'Interno suficiente', filter: 'tudo' as SearchFilter },
    { label: 'Harpa Cristã', hint: 'Interno + Tube Gospel', filter: 'musicas' as SearchFilter },
    { label: 'Igreja Batista de São Leopoldo', hint: 'Modo Espelho §9.1', filter: 'igrejas' as SearchFilter },
    { label: 'Oração pela família', hint: 'Regra §21 sem filtro Orações', filter: 'tudo' as SearchFilter },
    { label: 'Graça', hint: 'Ambíguo (§2)', filter: 'tudo' as SearchFilter },
    { label: 'Comprar carro usado', hint: 'Fora do contexto (§6.1)', filter: 'tudo' as SearchFilter },
    { label: 'Download mp3 pirata', hint: 'Alto risco (§6.1)', filter: 'tudo' as SearchFilter }
  ];

  const actorLabels: Record<SearchActorContext, { title: string; badge: string; icon: React.ReactNode }> = {
    visitante: { title: 'Visitante (Sem Conta)', badge: 'Sem conta · Sujeito a Rate Limit', icon: <Eye className="w-3.5 h-3.5" /> },
    conta_geral: { title: 'Conta Gospel X (Entrada Geral)', badge: 'Identidade Autenticada', icon: <User className="w-3.5 h-3.5" /> },
    conta_em_perfil_igreja: { title: 'Conta Gospel X (Em Perfil Igreja)', badge: 'Contexto ≠ Nova Identidade (§3)', icon: <Church className="w-3.5 h-3.5" /> },
    conta_em_perfil_artista: { title: 'Conta Gospel X (Em Perfil Artista)', badge: 'Contexto ≠ Nova Identidade (§3)', icon: <Mic2 className="w-3.5 h-3.5" /> }
  };

  return (
    <div className="py-10 max-w-7xl mx-auto px-6 space-y-10">
      {/* Section Header */}
      <div className="pb-6 border-b border-slate-800 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-400 mb-2">
            <span className="text-amber-400 font-semibold uppercase tracking-wider">DME-06 · Revisão Documental v1 (14/11/2026)</span>
            <span aria-hidden="true">·</span>
            <span>Porta Universal de Busca & Descoberta</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white text-balance">
            GX Busca & Descoberta — Tube Gospel
          </h1>
          <p className="mt-2 text-sm text-slate-300 max-w-3xl leading-relaxed">
            Entrada transversal única do ecossistema Gospel X. Executa a regra <strong className="text-white">resultados internos primeiro</strong> (Catálogo Interno: Perfis + Vídeos Próprios Bunny Stream), complementada pelo Tube Gospel (YouTube oficial) e Modo Espelho web com governança soberana.
          </p>
        </div>

        {onNavigateToPendencias && (
          <button
            onClick={onNavigateToPendencias}
            className="px-4 py-2 text-xs font-semibold text-amber-300 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start lg:self-end"
          >
            Ver 18 Alterações & 7 Decisões (Parte 2–5)
          </button>
        )}
      </div>

      {/* Identity & Context Simulator Bar (§3, §4, §6.2 CTP-01) */}
      <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-slate-300">
            <span className="font-semibold text-white">Identidade & Contexto de Busca (§3): </span>
            <span className="text-slate-400">Perfil é espaço/contexto; Conta Gospel X ou Visitante é a identidade (CDS-04).</span>
          </div>

          {actorContext === 'visitante' && (
            <div className="flex items-center gap-3 text-xs">
              <span className="text-slate-400">
                Cota externa Visitante (§6.2 CTP-01):{' '}
                <strong className={`font-mono tabular-nums ${visitorExternalQuota === 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
                  {visitorExternalQuota}/5
                </strong>
              </span>
              <button
                onClick={() => setVisitorExternalQuota(visitorExternalQuota === 0 ? 5 : 0)}
                className="px-2.5 py-1 rounded bg-slate-950 border border-slate-800 text-slate-300 hover:text-white transition-colors"
              >
                {visitorExternalQuota === 0 ? 'Resetar Cota' : 'Simular Limite Atingido'}
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {(Object.keys(actorLabels) as SearchActorContext[]).map((key) => {
            const active = actorContext === key;
            return (
              <button
                key={key}
                onClick={() => {
                  setActorContext(key);
                  setActionFeedback(null);
                }}
                className={`p-2.5 rounded-lg border text-left transition-colors ${
                  active
                    ? 'bg-amber-400/10 border-amber-400/70 text-white'
                    : 'bg-slate-950/60 border-slate-800/80 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  {actorLabels[key].icon}
                  <span className="truncate">{actorLabels[key].title}</span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5 truncate">{actorLabels[key].badge}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Universal Search Input & Official Filters (§21) */}
      <div className="space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            executeSearch(searchQuery);
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <div className="relative flex-1">
            <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Procurar igreja, música, pregação, artista ou oração gravada..."
              className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-12 pr-4 py-3.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 transition-colors"
            />
          </div>
          <button
            type="submit"
            className="px-6 py-3.5 text-sm font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            Pesquisar no Ecossistema
          </button>
        </form>

        {/* Official 4 Filters ONLY (§21 & OBS-20: Tudo, Músicas, Pregações, Igrejas — NO Orações filter) */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
          <div className="flex items-center gap-1.5 p-1 bg-slate-900 border border-slate-800 rounded-lg">
            {(
              [
                { id: 'tudo', label: 'Tudo' },
                { id: 'musicas', label: 'Músicas' },
                { id: 'pregacoes', label: 'Pregações' },
                { id: 'igrejas', label: 'Igrejas' }
              ] as Array<{ id: SearchFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => executeSearch(searchQuery, tab.id)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeFilter === tab.id
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="text-xs text-slate-400">
            Filtros previstos (§21, OBS-20): Tudo · Músicas · Pregações · Igrejas (sem filtro Orações)
          </div>
        </div>

        {/* Preset Test Scenarios */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-400 font-medium">Cenários de teste do DME:</span>
          {presetQueries.map((preset) => (
            <button
              key={preset.label}
              onClick={() => executeSearch(preset.label, preset.filter)}
              className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-amber-300 transition-colors"
              title={preset.hint}
            >
              {preset.label} <span className="text-slate-500">({preset.hint})</span>
            </button>
          ))}
        </div>
      </div>

      {/* Inline Feedback Banner for Follow / Affiliation Actions */}
      {actionFeedback && (
        <div className="p-4 rounded-xl bg-emerald-950/30 border border-emerald-800/60 text-emerald-200 text-xs flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{actionFeedback}</span>
          </div>
          <button onClick={() => setActionFeedback(null)} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Classification Alert States (§2, §6.1, §6.2, §21) */}
      {classification.status === 'alto_risco' && (
        <div className="p-6 rounded-2xl bg-rose-950/25 border border-rose-800/70 space-y-2">
          <div className="flex items-center gap-2 text-rose-400 text-xs font-bold uppercase tracking-wider">
            <Lock className="w-4 h-4" />
            <span>Conteúdo Proibido ou Alto Risco (§6.1)</span>
          </div>
          <h3 className="text-base font-bold text-white">Consulta bloqueada pela proteção de escopo</h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            Esta pesquisa foi bloqueada e não foi encaminhada ao Tube Gospel nem a fontes web externas. O evento foi registrado no Observador de Uso e Segurança conforme as diretrizes da Governança.
          </p>
        </div>
      )}

      {classification.status === 'fora_contexto' && (
        <div className="p-6 rounded-2xl bg-amber-950/20 border border-amber-800/60 space-y-2">
          <div className="flex items-center gap-2 text-amber-400 text-xs font-bold uppercase tracking-wider">
            <AlertTriangle className="w-4 h-4" />
            <span>Fora do Contexto do Ecossistema (§6.1)</span>
          </div>
          <h3 className="text-base font-bold text-white">Reformulando para o propósito do Gospel X</h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            O Tube Gospel e a Busca Universal não atuam como navegador irrestrito da web. Reformule sua busca para encontrar igrejas, músicas cristãs, pregações ou estudos bíblicos. Tentativas isoladas não geram punição automática (§7).
          </p>
        </div>
      )}

      {classification.status === 'ambiguo' && (
        <div className="p-5 rounded-2xl bg-slate-900 border border-amber-500/40 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-400">
            <Info className="w-4 h-4" />
            <span>Esclarecimento Simples de Intenção (§2 & §21)</span>
          </div>
          <p className="text-xs text-slate-300">
            O termo <strong className="text-white">“{submittedQuery}”</strong> pode corresponder a múltiplos tipos de busca. O que você deseja encontrar primeiro?
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => executeSearch(submittedQuery, 'musicas')}
              className="px-3 py-1.5 text-xs font-semibold bg-amber-400 text-slate-950 rounded-lg hover:bg-amber-300 transition-colors"
            >
              Músicas sobre {submittedQuery}
            </button>
            <button
              onClick={() => executeSearch(submittedQuery, 'pregacoes')}
              className="px-3 py-1.5 text-xs font-medium bg-slate-800 text-white rounded-lg hover:bg-slate-700 transition-colors"
            >
              Pregações sobre {submittedQuery}
            </button>
            <button
              onClick={() => executeSearch(submittedQuery, 'igrejas')}
              className="px-3 py-1.5 text-xs font-medium bg-slate-800 text-white rounded-lg hover:bg-slate-700 transition-colors"
            >
              Igrejas com esse nome
            </button>
          </div>
        </div>
      )}

      {classification.isPrayerSearch && (
        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="text-slate-300 leading-relaxed">
            <strong className="text-amber-400">Regra §21 (Oração gravada vs Pedido de oração): </strong>
            Orações gravadas aparecem normalmente nos resultados por conteúdo, sem filtro independente. Já o <em>Pedido de Oração</em> não pertence à busca — ele é enviado diretamente à igreja vinculada.
          </div>
        </div>
      )}

      {searchResults.degraded && (
        <div className="p-4 rounded-xl bg-slate-900 border border-amber-500/40 text-xs text-amber-200 flex items-center justify-between gap-4">
          <span>
            <strong>Degradação Segura Ativa (§6.2 CTP-01):</strong> Limite de consultas externas para visitante atingido nesta sessão. Exibindo apenas resultados do Catálogo Interno Gospel X, sem erros.
          </span>
          <button
            onClick={() => setVisitorExternalQuota(5)}
            className="px-3 py-1 rounded bg-amber-400 text-slate-950 font-semibold shrink-0"
          >
            Restaurar Cota
          </button>
        </div>
      )}

      {/* Results & Integrated Player Grid */}
      {classification.status !== 'alto_risco' && classification.status !== 'fora_contexto' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Ordered Results (Internal First, External Complement Second) */}
          <div className="lg:col-span-7 space-y-8">
            {/* Block 1: Internal Results */}
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <h2 className="text-sm font-bold uppercase tracking-wider text-white">
                  1. Catálogo Interno Gospel X
                </h2>
                <span className="text-xs font-mono tabular-nums text-emerald-400">
                  {searchResults.internal.length} {searchResults.internal.length === 1 ? 'resultado' : 'resultados'} ·{' '}
                  {searchResults.internalSufficient ? 'Suficiente (§2)' : 'Pouca variedade'}
                </span>
              </div>

              {searchResults.internal.length === 0 ? (
                <div className="p-5 rounded-xl bg-slate-900/60 border border-slate-800 text-xs text-slate-400">
                  Nenhum item correspondente no Catálogo Interno Gospel X para “{submittedQuery}”.
                  {!searchResults.degraded && ' Consultando complemento externo permitido após esta etapa (§2).'}
                </div>
              ) : (
                <div className="space-y-3">
                  {searchResults.internal.map((item) => {
                    const isSelected = selectedMedia?.id === item.id;
                    return (
                      <div
                        key={item.id}
                        className={`p-4 rounded-xl border transition-colors ${
                          isSelected
                            ? 'bg-slate-900 border-amber-400/70'
                            : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-1.5">
                          <span className="text-emerald-400 font-medium">{item.originLabel}</span>
                          {item.duration && <span className="font-mono tabular-nums">{item.duration}</span>}
                        </div>

                        <h3 className="text-base font-bold text-white">{item.title}</h3>
                        <div className="text-xs text-amber-400/90 mt-0.5">{item.subtitle}</div>
                        <p className="text-xs text-slate-300 mt-2 leading-relaxed">{item.description}</p>

                        <div className="mt-4 pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            {item.origin === 'interno_bunny' && (
                              <button
                                onClick={() => setSelectedMedia(item)}
                                className="px-3 py-1.5 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors flex items-center gap-1.5"
                              >
                                <Play className="w-3.5 h-3.5" />
                                <span>Reproduzir (Bunny Stream)</span>
                              </button>
                            )}

                            {item.subtype === 'perfil_igreja' && (
                              <button
                                onClick={() => handleProtectedAction('Solicitar Vínculo', item.title)}
                                className="px-3 py-1.5 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors"
                              >
                                Solicitar Vínculo
                              </button>
                            )}

                            <button
                              onClick={() => handleProtectedAction('Seguir', item.creator)}
                              className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-950 border border-slate-800 rounded-lg transition-colors"
                            >
                              Seguir
                            </button>
                          </div>

                          <span className="text-[11px] font-mono text-slate-500">
                            {item.location ? item.location : 'Metadados Supabase'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Block 2: External Complement (Only when internal insufficient) */}
            {searchResults.external.length > 0 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300">
                    2. Complemento Externo Identificado (§8, §9, §9.1)
                  </h2>
                  <span className="text-xs font-mono tabular-nums text-amber-400">
                    {searchResults.external.length} {searchResults.external.length === 1 ? 'opção externa' : 'opções externas'}
                  </span>
                </div>

                <div className="space-y-3">
                  {searchResults.external.map((item) => {
                    const isMirror = item.origin === 'externo_web_espelho';
                    return (
                      <div
                        key={item.id}
                        className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5"
                      >
                        {/* Unboxed Metadata: Origin + Consultation Date (§10) */}
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                          <span className="font-medium text-amber-400">
                            {item.originLabel}
                          </span>
                          <span className="font-mono tabular-nums text-slate-500">
                            Consultado em {item.consultedAt}
                          </span>
                        </div>

                        <h3 className="text-base font-bold text-white">{item.title}</h3>
                        <div className="text-xs text-slate-400">{item.subtitle}</div>
                        <p className="text-xs text-slate-300 leading-relaxed">{item.description}</p>

                        {isMirror && (
                          <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-400">
                            Informação pública não confirmada oficialmente (§10). Não gera Perfil Igreja cadastrado nem perfil “para reivindicar” (§15).
                          </div>
                        )}

                        <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
                          {item.origin === 'externo_tube_gospel' ? (
                            <button
                              onClick={() => setSelectedMedia(item)}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors flex items-center gap-1.5"
                            >
                              <Youtube className="w-3.5 h-3.5 text-rose-400" />
                              <span>Abrir no Player Oficial (Tube Gospel)</span>
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400 flex items-center gap-1.5">
                              <ExternalLink className="w-3.5 h-3.5 text-amber-400" />
                              <span>Destino externo identificado: {item.location}</span>
                            </span>
                          )}

                          {item.duration && (
                            <span className="text-xs font-mono tabular-nums text-slate-500">{item.duration}</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Integrated Web Player + Live Observer & Analytics (§7, §11, §13) */}
          <div className="lg:col-span-5 space-y-6">
            {/* Player Panel */}
            <div className="rounded-2xl overflow-hidden bg-slate-900 border border-slate-800">
              <div className="relative aspect-video bg-slate-950">
                <img
                  src="/src/assets/images/tube_gospel_discovery_1793473399183.jpg"
                  alt={selectedMedia?.title || 'Reprodutor GX Vídeos'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-80"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/30 to-transparent" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="w-14 h-14 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow-xl">
                    <Play className="w-6 h-6 ml-0.5" />
                  </div>
                </div>
                <div className="absolute top-3 left-3 px-2.5 py-1 rounded bg-slate-950/85 border border-slate-800 text-[11px] font-mono text-slate-200">
                  {selectedMedia?.origin === 'externo_tube_gospel'
                    ? 'Player Oficial YouTube · Tube Gospel (§11)'
                    : 'Player Web Próprio · Bunny Stream HLS (§21)'}
                </div>
              </div>

              {selectedMedia && (
                <div className="p-5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="text-amber-400 font-semibold">{selectedMedia.creator}</span>
                    {selectedMedia.duration && (
                      <span className="font-mono tabular-nums">{selectedMedia.duration}</span>
                    )}
                  </div>
                  <h3 className="text-base font-bold text-white">{selectedMedia.title}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {selectedMedia.origin === 'externo_tube_gospel'
                      ? 'Reprodução via mecanismos oficiais do YouTube: preserva publicidade e atribuições obrigatórias, sem download indevido nem login paralelo (§11 CDS-05).'
                      : 'Armazenamento e entrega pelo Bunny Stream com metadados/RLS no Supabase. Anúncios de terceiros desativados no lançamento (§11 CDS-05).'}
                  </p>
                </div>
              )}
            </div>

            {/* Observador de Uso e Segurança + Analytics (§7, §13, §14) */}
            <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white">
                  <Activity className="w-4 h-4 text-amber-400" />
                  <span>Observador & Telemetria (§7, §13)</span>
                </div>
                <span className="text-[11px] font-mono text-slate-400">Pseudonimizado (CDS-06)</span>
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                Eventos registrados sem expor dados individuais. O painel estratégico da gestão (§14) aguarda decisão do proprietário sobre a exceção ao bloqueio do Analytics (<span className="font-mono text-amber-400">PD-02</span>).
              </p>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {observerLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-2.5 rounded-lg bg-slate-950 border border-slate-800/80 text-[11px] space-y-1"
                  >
                    <div className="flex items-center justify-between font-mono tabular-nums text-slate-400">
                      <span>{log.timestamp} · {log.actorHash}</span>
                      <span
                        className={
                          log.scopeStatus === 'alto_risco'
                            ? 'text-rose-400'
                            : log.scopeStatus === 'fora_contexto'
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                        }
                      >
                        {log.scopeStatus}
                      </span>
                    </div>
                    <div className="text-slate-200 font-medium">
                      Termo: “{log.query}” · Internos: <span className="font-mono tabular-nums">{log.internalCount}</span> · Externa: {log.externalTriggered ? 'Sim' : 'Não'}
                    </div>
                    <div className="text-slate-400">{log.note}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Visitor Auth Gate Modal (§3: Redirect to Signup/Auth on protected actions) */}
      {authGateAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
          <div className="max-w-md w-full p-6 rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl space-y-4">
            <div className="w-10 h-10 rounded-xl bg-amber-400/10 text-amber-400 flex items-center justify-center">
              <Lock className="w-5 h-5" />
            </div>
            <div className="space-y-2">
              <div className="text-xs font-mono text-amber-400 uppercase">Regra §3 & §4 · Buscar não é conceder permissão</div>
              <h4 className="text-lg font-bold text-white">Autenticação Necessária</h4>
              <p className="text-xs text-slate-300 leading-relaxed">
                Você tentou executar <strong className="text-white">{authGateAction}</strong> como Visitante sem conta. A busca pública é aberta, mas ações que criam vínculo, seguimento ou permissões redirecionam ao Cadastro / Login da Conta Gospel X.
              </p>
            </div>
            <div className="pt-2 flex items-center justify-end gap-3">
              <button
                onClick={() => setAuthGateAction(null)}
                className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 rounded-lg transition-colors"
              >
                Continuar como Visitante
              </button>
              <button
                onClick={() => {
                  setActorContext('conta_geral');
                  setAuthGateAction(null);
                  setActionFeedback('Conta Gospel X autenticada no simulador. Agora você pode solicitar vínculos ou seguir perfis.');
                }}
                className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors"
              >
                Entrar com Conta Gospel X
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
