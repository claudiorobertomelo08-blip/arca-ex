import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Compass,
  Sparkles,
  Church,
  Mic2,
  User,
  Play,
  Calendar,
  Heart,
  Shield,
  Radio,
  Layers,
  RotateCcw,
  Search,
  ArrowUpRight,
  X,
  ThumbsUp,
  MessageSquare,
  Share2,
  Bookmark,
  Flag,
  Info,
  DollarSign,
  CheckCircle2,
  Sliders
} from 'lucide-react';
import { ORBITAL_ACCEPTANCE_CRITERIA } from '../data/dmes';

type OrbitalContextType = 'igreja' | 'cantor' | 'usuario' | 'videos_curtos';
type GeometryMode = 'uniforme' | 'passo_fixo_36';
type PlatformSurface = 'mobile' | 'web_nextjs';

interface OrbitalItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  category: string;
  description: string;
  opensUniversalSearch?: boolean;
  isFinancial?: boolean;
  requiresAffiliation?: boolean;
  requiresAiAccess?: boolean;
  isActive?: boolean;
  badge?: string;
}

interface GxOrbitalWidgetProps {
  onOpenUniversalSearch?: () => void;
}

const CONTEXT_ITEMS: Record<OrbitalContextType, OrbitalItem[]> = {
  igreja: [
    {
      id: 'i-search',
      label: 'Busca Universal',
      icon: <Search className="w-5 h-5" />,
      category: 'Função Global · CDS-03',
      description:
        'Porta para a Busca & Descoberta universal. O contexto da Igreja influencia relevância, mas nunca restringe a busca nem amplia permissões.',
      opensUniversalSearch: true
    },
    {
      id: 'i1',
      label: 'Cultos & Agenda',
      icon: <Calendar className="w-5 h-5" />,
      category: 'Navegação Contextual',
      description: 'Programação semanal de cultos presenciais e transmissões online.',
      isActive: true
    },
    {
      id: 'i2',
      label: 'Mural de Avisos',
      icon: <Radio className="w-5 h-5" />,
      category: 'Comunicação',
      description: 'Avisos pastorais e comunicados institucionais respeitando isolamento do perfil.',
      badge: '3'
    },
    {
      id: 'i3',
      label: 'Oração (Vínculo)',
      icon: <Heart className="w-5 h-5" />,
      category: 'Pastoral · CDS-07 / PD-02',
      description:
        'Exige vínculo ativo com a igreja (OBS-03). Sem vínculo, o pedido é bloqueado antes do envio; em PD-02 decide-se entre ocultar ou orientar vínculo.',
      requiresAffiliation: true
    },
    {
      id: 'i4',
      label: 'Escalas & Deptos',
      icon: <Layers className="w-5 h-5" />,
      category: 'Ministérios',
      description: 'Escalas isoladas por departamento e unidade na cadeia canônica da Governança §3.'
    },
    {
      id: 'i-fin',
      label: 'Painel Financeiro',
      icon: <DollarSign className="w-5 h-5" />,
      category: 'Restrito Web · CDS-08',
      description:
        'Ações financeiras existem SOMENTE no Painel Web Next.js com 2FA — nunca no aplicativo mobile React Native/Expo (§11 CDS-08).',
      isFinancial: true
    }
  ],
  cantor: [
    {
      id: 'c-search',
      label: 'Busca Universal',
      icon: <Search className="w-5 h-5" />,
      category: 'Função Global · CDS-03',
      description: 'Mesma porta universal de Busca & Descoberta sem criar identidade artística paralela.',
      opensUniversalSearch: true
    },
    {
      id: 'c1',
      label: 'Meu Espaço Artístico',
      icon: <Mic2 className="w-5 h-5" />,
      category: 'Ambiente Único · CDS-06',
      description: 'Painel único para Independente e Profissional/Consolidado (terminologia corrigida em CDS-06).',
      isActive: true
    },
    {
      id: 'c2',
      label: 'Catálogo & Mídia',
      icon: <Play className="w-5 h-5" />,
      category: 'Mídia (Bunny)',
      description: 'Gestão de faixas e vídeos publicados no Bunny Stream + Supabase.'
    },
    {
      id: 'c4',
      label: 'Agenda & Riders',
      icon: <Calendar className="w-5 h-5" />,
      category: 'Operacional',
      description: 'Agendamento de apresentações e riders técnicos.'
    },
    {
      id: 'c-ia',
      label: 'GX IA EX (Condicional)',
      icon: <Sparkles className="w-5 h-5" />,
      category: 'Feature Flag · CDS-02',
      description:
        'Não é garantido a qualquer perfil: depende de Governança, plano, feature flag e decisão do ponto de acesso em IA EX §14 (CDS-02).',
      requiresAiAccess: true
    },
    {
      id: 'c-fin',
      label: 'Repasses & Planos',
      icon: <DollarSign className="w-5 h-5" />,
      category: 'Restrito Web · CDS-08',
      description: 'Visível apenas no Painel Web Next.js; bloqueado e ausente no aplicativo mobile.',
      isFinancial: true
    }
  ],
  usuario: [
    {
      id: 'u-search',
      label: 'Busca Universal',
      icon: <Search className="w-5 h-5" />,
      category: 'Função Global · CDS-03',
      description: 'Aciona a Busca Universal com Catálogo Interno primeiro e complemento Tube Gospel.',
      opensUniversalSearch: true,
      isActive: true
    },
    {
      id: 'u1',
      label: 'Minhas Igrejas',
      icon: <Church className="w-5 h-5" />,
      category: 'Vínculos Ativos',
      description: 'Acesso aos contextos isolados das igrejas com vínculo ativo.'
    },
    {
      id: 'u2',
      label: 'Devocional Diário',
      icon: <Compass className="w-5 h-5" />,
      category: 'Edificação',
      description: 'Versículo do dia e leituras devocionais públicas.'
    },
    {
      id: 'u4',
      label: 'Pedidos de Oração',
      icon: <Heart className="w-5 h-5" />,
      category: 'Pastoral · CDS-07',
      description: 'Envio direto para a igreja com vínculo ativo (nunca é categoria de busca).'
    },
    {
      id: 'u5',
      label: 'Seguindo',
      icon: <User className="w-5 h-5" />,
      category: 'Assinaturas',
      description: 'Criadores e igrejas seguidos (seguir não cria vínculo institucional).'
    }
  ],
  videos_curtos: [
    {
      id: 'vc-like',
      label: 'Curtir',
      icon: <ThumbsUp className="w-5 h-5" />,
      category: 'Exceção Vídeos Curtos §4.7',
      description: 'No feed de Vídeos Curtos, curtir entra no anel como porta adicional aos gestos diretos da tela.'
    },
    {
      id: 'vc-comment',
      label: 'Comentar',
      icon: <MessageSquare className="w-5 h-5" />,
      category: 'Exceção Vídeos Curtos §4.7',
      description: 'Abre comentários do vídeo em foco. Ao navegar para outra tela, o anel recalcula o novo contexto.'
    },
    {
      id: 'vc-follow',
      label: 'Seguir Criador',
      icon: <User className="w-5 h-5" />,
      category: 'Exceção Vídeos Curtos §4.7',
      description: 'Assina conteúdo do criador sem criar vínculo institucional.'
    },
    {
      id: 'vc-share',
      label: 'Compartilhar',
      icon: <Share2 className="w-5 h-5" />,
      category: 'Exceção Vídeos Curtos §4.7',
      description: 'Gera link compartilhado público.'
    },
    {
      id: 'vc-save',
      label: 'Salvar',
      icon: <Bookmark className="w-5 h-5" />,
      category: 'Exceção Vídeos Curtos §4.7',
      description: 'Salva o vídeo na lista pessoal da Conta Gospel X.'
    },
    {
      id: 'vc-report',
      label: 'Denunciar',
      icon: <Flag className="w-5 h-5" />,
      category: 'Exceção Vídeos Curtos §4.7',
      description: 'Encaminha à moderação com apoio de triagem (OBS-27).'
    },
    {
      id: 'vc-info',
      label: 'Ver Informações',
      icon: <Info className="w-5 h-5" />,
      category: 'Exceção Vídeos Curtos §4.7',
      description: 'Metadados oficiais, origem e créditos do vídeo.'
    }
  ]
};

export const GxOrbitalWidget: React.FC<GxOrbitalWidgetProps> = ({ onOpenUniversalSearch }) => {
  const [activeContext, setActiveContext] = useState<OrbitalContextType>('igreja');
  const [platformSurface, setPlatformSurface] = useState<PlatformSurface>('mobile');
  const [geometryMode, setGeometryMode] = useState<GeometryMode>('passo_fixo_36');
  const [hasActiveAffiliation, setHasActiveAffiliation] = useState(true);
  const [aiFlagEnabled, setAiFlagEnabled] = useState(false);

  const [isOpen, setIsOpen] = useState(true);
  const [rotationAngle, setRotationAngle] = useState(0); // radians
  const [selectedItem, setSelectedItem] = useState<OrbitalItem | null>(null);
  const [lastExecutionNote, setLastExecutionNote] = useState(
    'Arraste o anel (limiar 6 px, lockout 180 ms, normalização ±π) ou use as setas ← / → (passo π/8).'
  );
  const [activeSubView, setActiveSubView] = useState<'simulador' | 'criterios'>('simulador');

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; lastAngle: number } | null>(null);
  const hasMovedRef = useRef(false);
  const preventClickUntilRef = useRef(0);

  // Filter items strictly by Governance + Context + Surface (CDS-02, CDS-06, CDS-07, CDS-08)
  const rawItems = CONTEXT_ITEMS[activeContext];
  const visibleContextItems = rawItems.filter((item) => {
    if (item.isFinancial && platformSurface === 'mobile') return false;
    if (item.requiresAffiliation && !hasActiveAffiliation) return false;
    if (item.requiresAiAccess && !aiFlagEnabled) return false;
    return true;
  });

  const radius = platformSurface === 'mobile' ? 86 : 96;
  const thetaZero = (36 * Math.PI) / 180; // Opção A PD-01 (36°)

  // Compute comfort distance check for current mode
  const minCenterDistance =
    geometryMode === 'passo_fixo_36'
      ? Math.round(2 * radius * Math.sin(thetaZero / 2) * 10) / 10
      : Math.round(2 * radius * Math.sin(Math.PI / Math.max(visibleContextItems.length, 2)) * 10) / 10;

  const getPointerAngle = (clientX: number, clientY: number) => {
    if (!stageRef.current) return 0;
    const rect = stageRef.current.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    return Math.atan2(-(clientY - centerY), clientX - centerX);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isOpen) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    hasMovedRef.current = false;
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      lastAngle: getPointerAngle(e.clientX, e.clientY)
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || !isOpen) return;
    const dist = Math.hypot(e.clientX - dragStartRef.current.x, e.clientY - dragStartRef.current.y);
    if (dist > 6) {
      hasMovedRef.current = true;
    }

    const currentAngle = getPointerAngle(e.clientX, e.clientY);
    let delta = currentAngle - dragStartRef.current.lastAngle;
    if (delta > Math.PI) delta -= 2 * Math.PI;
    if (delta < -Math.PI) delta += 2 * Math.PI;

    dragStartRef.current.lastAngle = currentAngle;
    setRotationAngle((prev) => prev + delta);
  };

  const endGesture = (cancelled: boolean) => {
    if (hasMovedRef.current && !cancelled) {
      preventClickUntilRef.current = Date.now() + 180;
    }
    dragStartRef.current = null;
    hasMovedRef.current = false;
  };

  const handleSelectSatellite = (item: OrbitalItem) => {
    if (Date.now() < preventClickUntilRef.current || hasMovedRef.current) {
      return;
    }
    // Contrato §2.4 & §5: todo item selecionado fecha o orbital antes da ação (sem keepOpen)
    setSelectedItem(item);
    setIsOpen(false);
    setLastExecutionNote(
      `Toque parado aceito: Orbital fechado antes de executar "${item.label}" (sem keepOpen no contrato inicial).`
    );
  };

  const handleStepRotate = useCallback((direction: 'cw' | 'ccw') => {
    const step = Math.PI / 8; // §4.6 Seta direita horário, esquerda anti-horário
    setRotationAngle((prev) => prev + (direction === 'cw' ? -step : step));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
        setLastExecutionNote('Tecla Escape detectada (§4.6): GX Orbital fechado sem acionar item.');
      } else if (e.key === 'ArrowRight' && isOpen) {
        e.preventDefault();
        handleStepRotate('cw');
      } else if (e.key === 'ArrowLeft' && isOpen) {
        e.preventDefault();
        handleStepRotate('ccw');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleStepRotate]);

  return (
    <div className="py-10 max-w-7xl mx-auto px-6 space-y-8">
      {/* Header */}
      <div className="pb-6 border-b border-slate-800 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold tracking-wider text-amber-400 uppercase mb-2">
            DME-12 · GX Orbital · Revisão Documental v1 (14/11/2026)
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Navegação Contextual: &ldquo;Um Dedo, Um Centro&rdquo;
          </h2>
          <p className="mt-2 text-sm text-slate-400 max-w-3xl leading-relaxed">
            Carrossel orbital contínuo baseado no contrato revisado: R = 86 px (Mobile) / 96 px (Desktop), limiar 6 px, lockout 180 ms, atenuação posY &gt; 25 px, sem ações financeiras no mobile (CDS-08) e sem keepOpen.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg self-start shrink-0 text-xs">
          <button
            onClick={() => setActiveSubView('simulador')}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
              activeSubView === 'simulador'
                ? 'bg-amber-400 text-slate-950 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Simulador Geométrico
          </button>
          <button
            onClick={() => setActiveSubView('criterios')}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
              activeSubView === 'criterios'
                ? 'bg-amber-400 text-slate-950 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            22 Critérios (§8 + CTP-03)
          </button>
        </div>
      </div>

      {activeSubView === 'simulador' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Stage: Interactive Orbital Ring */}
          <div className="lg:col-span-7 space-y-4">
            {/* Controls Bar */}
            <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
                  {(
                    [
                      { id: 'igreja', label: 'Igreja' },
                      { id: 'cantor', label: 'Artista — Cantor' },
                      { id: 'usuario', label: 'Usuário' },
                      { id: 'videos_curtos', label: 'Vídeos Curtos (§4.7)' }
                    ] as Array<{ id: OrbitalContextType; label: string }>
                  ).map((ctx) => (
                    <button
                      key={ctx.id}
                      onClick={() => {
                        setActiveContext(ctx.id);
                        setSelectedItem(null);
                        setIsOpen(true);
                      }}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                        activeContext === ctx.id
                          ? 'bg-amber-400 text-slate-950 font-bold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {ctx.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
                  <button
                    onClick={() => setPlatformSurface('mobile')}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                      platformSurface === 'mobile'
                        ? 'bg-amber-400 text-slate-950 font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    App Mobile (R=86)
                  </button>
                  <button
                    onClick={() => setPlatformSurface('web_nextjs')}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                      platformSurface === 'web_nextjs'
                        ? 'bg-amber-400 text-slate-950 font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Painel Web (R=96)
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80 text-[11px]">
                <div className="flex items-center gap-2">
                  <Sliders className="w-3.5 h-3.5 text-amber-400" />
                  <span className="text-slate-400">Geometria (PD-01):</span>
                  <button
                    onClick={() => setGeometryMode('passo_fixo_36')}
                    className={`px-2 py-0.5 rounded border ${
                      geometryMode === 'passo_fixo_36'
                        ? 'bg-amber-400/15 border-amber-400 text-amber-300 font-semibold'
                        : 'border-slate-800 text-slate-400'
                    }`}
                  >
                    Opção A: Passo 36°
                  </button>
                  <button
                    onClick={() => setGeometryMode('uniforme')}
                    className={`px-2 py-0.5 rounded border ${
                      geometryMode === 'uniforme'
                        ? 'bg-amber-400/15 border-amber-400 text-amber-300 font-semibold'
                        : 'border-slate-800 text-slate-400'
                    }`}
                  >
                    Uniforme (360°/N)
                  </button>
                </div>

                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasActiveAffiliation}
                      onChange={(e) => setHasActiveAffiliation(e.target.checked)}
                      className="accent-amber-400"
                    />
                    <span>Vínculo ativo (PD-02)</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={aiFlagEnabled}
                      onChange={(e) => setAiFlagEnabled(e.target.checked)}
                      className="accent-amber-400"
                    />
                    <span>Flag IA (CDS-02)</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Interactive Orbital Wheel */}
            <div className="p-6 sm:p-10 rounded-3xl bg-slate-900/60 border border-slate-800 flex flex-col items-center justify-center relative overflow-hidden">
              <div className="w-full flex items-center justify-between text-[11px] font-mono text-slate-400 mb-4 tabular-nums">
                <span>
                  Estado: <strong className="text-amber-400">{isOpen ? 'ABERTO / ARRASTÁVEL' : 'FECHADO'}</strong>
                </span>
                <span>
                  R = {radius} px · Dist. centros: {minCenterDistance} px ({minCenterDistance >= 48 ? 'Conforto >= 48px OK' : 'Abaixo de 48px!'})
                </span>
              </div>

              <div
                ref={stageRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={() => endGesture(false)}
                onPointerCancel={() => endGesture(true)}
                style={{ touchAction: 'none' }}
                className="relative w-[300px] h-[300px] flex items-center justify-center select-none cursor-grab active:cursor-grabbing"
              >
                {/* Ring Background */}
                {isOpen && (
                  <div
                    className="absolute rounded-full border border-dashed border-amber-500/30 bg-slate-950/80 backdrop-blur-md pointer-events-none"
                    style={{ width: 260, height: 260 }}
                  />
                )}

                {/* Center Button (56px / 64px fixed) */}
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen((prev) => !prev);
                    setLastExecutionNote(
                      isOpen
                        ? 'Botão central X acionado: Orbital fechado sem executar ação (§2.5).'
                        : 'Botão GX acionado: Anel aberto concêntrico ao centro (§4.1).'
                    );
                  }}
                  aria-label={isOpen ? 'Fechar GX Orbital' : 'Abrir GX Orbital'}
                  className={`z-30 rounded-full bg-gradient-to-tr from-amber-500 to-amber-300 shadow-[0_0_28px_rgba(245,158,11,0.35)] flex flex-col items-center justify-center text-slate-950 border-2 border-white/40 transition-transform duration-200 ${
                    platformSurface === 'mobile' ? 'w-14 h-14' : 'w-16 h-16'
                  }`}
                >
                  <div className={`transition-transform duration-200 ${isOpen ? 'rotate-90' : 'rotate-0'}`}>
                    {isOpen ? <X className="w-6 h-6" /> : <Compass className="w-6 h-6" />}
                  </div>
                </button>

                {/* Satellites */}
                {isOpen &&
                  visibleContextItems.map((item, index) => {
                    const step =
                      geometryMode === 'passo_fixo_36'
                        ? thetaZero
                        : (2 * Math.PI) / visibleContextItems.length;
                    const baseAngle = Math.PI - index * step;
                    const currentAngle = baseAngle + rotationAngle;
                    const posX = radius * Math.cos(currentAngle);
                    const posY = -radius * Math.sin(currentAngle);
                    const isLowerHalf = posY > 25;
                    const isSelected = selectedItem?.id === item.id;

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectSatellite(item)}
                        style={{
                          transform: `translate(${Math.round(posX)}px, ${Math.round(posY)}px) scale(${
                            isLowerHalf ? 0.9 : 1
                          })`,
                          opacity: isLowerHalf ? 0.45 : 1,
                          transition: 'opacity 150ms ease'
                        }}
                        title={item.label}
                        aria-label={item.label}
                        className={`absolute z-20 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                          platformSurface === 'mobile' ? 'w-11 h-11' : 'w-12 h-12'
                        } ${
                          isSelected
                            ? 'bg-amber-400 text-slate-950 ring-2 ring-white'
                            : item.opensUniversalSearch
                            ? 'bg-slate-900 text-amber-400 border border-amber-400/60 hover:bg-amber-400 hover:text-slate-950'
                            : 'bg-slate-950 text-slate-200 border border-slate-700 hover:border-amber-400 hover:text-white'
                        }`}
                      >
                        {item.icon}
                      </button>
                    );
                  })}
              </div>

              {/* Keyboard / Button Step Controls */}
              <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-xs">
                <button
                  onClick={() => handleStepRotate('ccw')}
                  disabled={!isOpen}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 disabled:opacity-40 text-slate-300 hover:text-white transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>&larr; Anti-horário (&pi;/8)</span>
                </button>
                <button
                  onClick={() => handleStepRotate('cw')}
                  disabled={!isOpen}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 disabled:opacity-40 text-slate-300 hover:text-white transition-colors"
                >
                  <span>&rarr; Horário (&pi;/8)</span>
                  <RotateCcw className="w-3.5 h-3.5 rotate-180" />
                </button>
              </div>

              <div className="mt-4 w-full p-3 rounded-xl bg-slate-950/90 border border-slate-800 text-[11px] text-slate-400 leading-relaxed">
                <span className="text-amber-400 font-semibold">Telemetria de Gesto: </span>
                {lastExecutionNote}
              </div>
            </div>
          </div>

          {/* Right Column: Inspector, Contract & Governance Rules */}
          <div className="lg:col-span-5 space-y-6">
            <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
              <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
                Item Executado &amp; Regra de Negócio
              </div>
              <h3 className="text-xl font-bold text-white">
                {selectedItem ? selectedItem.label : 'Toque em um satélite ou arraste o anel'}
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {selectedItem
                  ? selectedItem.description
                  : 'Teste alternar App Mobile vs Painel Web Next.js para observar as ações financeiras sumirem no mobile (CDS-08), ou desative o Vínculo Ativo para ver o comportamento da Oração (CDS-07 / PD-02).'}
              </p>

              {selectedItem?.opensUniversalSearch && onOpenUniversalSearch && (
                <button
                  onClick={onOpenUniversalSearch}
                  className="w-full py-2.5 px-4 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
                >
                  <span>Abrir Porta Universal de Busca &amp; Descoberta</span>
                  <ArrowUpRight className="w-4 h-4" />
                </button>
              )}

              <div className="pt-3 border-t border-slate-800 space-y-2 text-xs tabular-nums">
                <div className="flex items-center justify-between text-slate-400">
                  <span>Itens visíveis autorizados:</span>
                  <span className="font-mono text-white font-semibold">{visibleContextItems.length}</span>
                </div>
                <div className="flex items-center justify-between text-slate-400">
                  <span>Atenuação inferior (posY &gt; 25 px):</span>
                  <span className="font-mono text-slate-300">opacity 0.45 · scale 0.9</span>
                </div>
                <div className="flex items-center justify-between text-slate-400">
                  <span>Item Análises no Cantor (CDS-06):</span>
                  <span className="font-mono text-rose-400">Bloqueado (OBS-25)</span>
                </div>
              </div>
            </div>

            {/* Contrato Burro RadialMenuItem */}
            <div className="p-5 rounded-2xl bg-slate-950 border border-slate-800 space-y-3 text-xs">
              <div className="font-bold uppercase tracking-wider text-amber-400">
                Contrato Mínimo dos Itens (§10 CDS-09)
              </div>
              <pre className="p-3 rounded-xl bg-slate-900 border border-slate-800 font-mono text-[11px] text-slate-300 overflow-x-auto leading-relaxed">
{`export interface RadialMenuItem {
  id: string;
  label: string;       // nome acessível
  icon: IconComponent; // props nativas no app
  badge?: string;      // PF-02 em aberto
  action: () => void;  // fecha antes (sem keepOpen)
  isActive?: boolean;
}`}
              </pre>
              <p className="text-slate-400 leading-relaxed">
                O GX Orbital é deliberadamente burro: não calcula permissões nem recebe <span className="font-mono text-slate-300">requiredPermission</span> ou <span className="font-mono text-slate-300">featureFlag</span>. A Governança monta a lista autorizada e o servidor valida na execução.
              </p>
            </div>

            {/* Vídeos Curtos Special Trigger Note */}
            <div className="p-5 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs text-slate-400">
              <div className="font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
                <Shield className="w-4 h-4 text-amber-400" />
                <span>Acionamento Específico em Vídeos Curtos (§4.7)</span>
              </div>
              <p className="leading-relaxed">
                Mobile: toque rápido = próximo vídeo · segurar 1–2 s = Orbital (limiar em PD-03). Web: clique simples = próximo · duplo clique = Orbital. Com o anel aberto, o fundo captura 100% dos gestos (CDS-05).
              </p>
            </div>
          </div>
        </div>
      ) : (
        /* 22 Acceptance Criteria Table */
        <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-lg font-bold text-white">
                Critérios de Aceite Verificáveis (§8 + 4 CTP-03)
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                Inclui os 18 critérios originais + critérios 19 a 22 promovidos da consolidação técnica (cancelamento, teclado virtual, landscape &lt; 500 px e modo sem desfoque).
              </p>
            </div>
            <span className="font-mono text-xs text-amber-400 tabular-nums">22 / 22 mapeados</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {ORBITAL_ACCEPTANCE_CRITERIA.map((c) => (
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
        </div>
      )}
    </div>
  );
};
