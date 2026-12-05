import React, { useState } from 'react';
import { Church, Mic2, User, Eye, CheckCircle2, Clock, MapPin, Phone, Mail, Calendar, Users, HeartHandshake, Plus, AlertCircle, ArrowRight } from 'lucide-react';

export const ProfileSimulator: React.FC = () => {
  const [activePersona, setActivePersona] = useState<'igreja' | 'cantor' | 'usuario' | 'visitante'>('igreja');
  
  // Church state
  const [pendingRequests, setPendingRequests] = useState([
    { id: 'req-1', name: 'Lucas Gabriel', date: 'Hoje, 10:14', email: 'lucas.g@email.com', status: 'pendente' },
    { id: 'req-2', name: 'Sara Vasconcelos', date: 'Ontem, 16:30', email: 'sara.v@email.com', status: 'pendente' }
  ]);
  const [approvedMembers, setApprovedMembers] = useState([
    { id: 'm-1', name: 'Carlos Drummond', role: 'Voluntário', dept: 'Recepção' },
    { id: 'm-2', name: 'Mariana Lima', role: 'Líder', dept: 'Ministério Infantil' }
  ]);

  // Prayer state
  const [prayerVisibility, setPrayerVisibility] = useState<'public' | 'pastoral'>('pastoral');
  const [prayerSubject, setPrayerSubject] = useState('');
  const [prayerSubmitted, setPrayerSubmitted] = useState(false);

  // Visitor block modal & inline action feedbacks
  const [visitorBlockOpen, setVisitorBlockOpen] = useState(false);
  const [artistVerificationSent, setArtistVerificationSent] = useState(false);
  const [visitorFeedPlaying, setVisitorFeedPlaying] = useState(false);

  const handleApproveRequest = (id: string) => {
    const target = pendingRequests.find(r => r.id === id);
    if (!target) return;
    setPendingRequests(pendingRequests.filter(r => r.id !== id));
    setApprovedMembers([...approvedMembers, { id: target.id, name: target.name, role: 'Membro Vinculado', dept: 'Geral' }]);
  };

  const handleRejectRequest = (id: string) => {
    setPendingRequests(pendingRequests.filter(r => r.id !== id));
  };

  return (
    <div className="py-12 max-w-7xl mx-auto px-6">
      {/* Section Header */}
      <div className="pb-8 border-b border-slate-800">
        <div className="text-xs font-semibold tracking-wider text-amber-400 uppercase mb-2">
          Ambiente de Experiência
        </div>
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
          Simulador Interativo de Perfis & Vínculos
        </h2>
        <p className="mt-2 text-sm text-slate-400 max-w-3xl leading-relaxed">
          Experimente na prática as diretrizes canônicas dos DMEs: autonomia da Igreja, o ambiente único do Cantor (Meu Espaço Artístico), múltiplos vínculos ativos simultâneos do Usuário Final e a proteção de ações para Visitantes.
        </p>
      </div>

      {/* Profile Persona Segmented Switcher */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 bg-slate-900 border border-slate-800 rounded-xl mt-8 max-w-2xl">
        <button
          onClick={() => setActivePersona('igreja')}
          className={`flex-1 min-w-[130px] flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
            activePersona === 'igreja'
              ? 'bg-amber-400 text-slate-950 font-bold shadow-sm'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <Church className="w-4 h-4" />
          <span>Perfil Igreja</span>
        </button>

        <button
          onClick={() => setActivePersona('cantor')}
          className={`flex-1 min-w-[130px] flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
            activePersona === 'cantor'
              ? 'bg-amber-400 text-slate-950 font-bold shadow-sm'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <Mic2 className="w-4 h-4" />
          <span>Perfil Cantor</span>
        </button>

        <button
          onClick={() => setActivePersona('usuario')}
          className={`flex-1 min-w-[130px] flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
            activePersona === 'usuario'
              ? 'bg-amber-400 text-slate-950 font-bold shadow-sm'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <User className="w-4 h-4" />
          <span>Usuário Final</span>
        </button>

        <button
          onClick={() => setActivePersona('visitante')}
          className={`flex-1 min-w-[130px] flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
            activePersona === 'visitante'
              ? 'bg-amber-400 text-slate-950 font-bold shadow-sm'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <Eye className="w-4 h-4" />
          <span>Visitante (Sem Conta)</span>
        </button>
      </div>

      {/* Dynamic Persona Container */}
      <div className="mt-8">
        {/* VIEW 1: PERFIL IGREJA */}
        {activePersona === 'igreja' && (
          <div className="space-y-8 animate-fade-in">
            {/* Header / Bio Banner */}
            <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
              <div className="relative h-48 sm:h-64 w-full">
                <img
                  src="/src/assets/images/church_profile_sanctuary_1793473398247.jpg"
                  alt="Igreja Batista da Aliança"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/50 to-transparent" />
                <div className="absolute bottom-5 left-6 right-6 flex flex-wrap items-end justify-between gap-4">
                  <div>
                    {/* Unboxed Metadata (Zero-Pill Discipline) */}
                    <div className="flex items-center gap-2 text-xs text-amber-300 font-medium mb-1">
                      <span>Denominação Batista Reformada</span>
                      <span aria-hidden="true">·</span>
                      <span>Sede Regional</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-400">Plano Básico Ativo</span>
                    </div>
                    <h3 className="text-2xl sm:text-3xl font-extrabold text-white">
                      Primeira Igreja Batista da Aliança
                    </h3>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-300 font-mono">1.280 Vínculos Ativos</span>
                  </div>
                </div>
              </div>

              {/* Bio Details Row */}
              <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-6 text-xs text-slate-300 border-t border-slate-800/80 bg-slate-950/40">
                <div className="space-y-1.5">
                  <div className="font-semibold text-white flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-amber-400" />
                    <span>Localização & Endereço</span>
                  </div>
                  <div className="text-slate-400">Av. das Américas, 4.500 — Barra da Tijuca, Rio de Janeiro - RJ</div>
                </div>

                <div className="space-y-1.5">
                  <div className="font-semibold text-white flex items-center gap-2">
                    <Clock className="w-4 h-4 text-amber-400" />
                    <span>Horários dos Cultos</span>
                  </div>
                  <div className="text-slate-400">Domingo: 10h (Ensino) e 19h (Celebração) · Quarta: 19h30 (Oração)</div>
                </div>

                <div className="space-y-1.5">
                  <div className="font-semibold text-white flex items-center gap-2">
                    <Phone className="w-4 h-4 text-amber-400" />
                    <span>Secretaria & Redes</span>
                  </div>
                  <div className="text-slate-400">secretaria@pibalanca.org · @pibalanca.oficial</div>
                </div>
              </div>
            </div>

            {/* Management Strip: Autonomia & Vínculos */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              {/* Internal Structure (Autonomous) */}
              <div className="lg:col-span-6 p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <Users className="w-4 h-4 text-amber-400" />
                    <span>Estrutura Departamental Autônoma</span>
                  </h4>
                  <span className="text-xs text-slate-400 font-mono">DME-01</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Conforme a regra canônica, o Gospel X não impõe hierarquia religiosa prévia. A liderança configura ministérios e permissões de acordo com sua realidade.
                </p>

                <div className="space-y-2.5 pt-2">
                  <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-semibold text-white">Conselho Pastoral</span>
                      <span className="text-slate-400 block text-[11px]">3 Pastores Ordenados · Acesso a Oração Confidencial</span>
                    </div>
                    <span className="text-slate-400 text-[11px] font-mono">Sede</span>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-semibold text-white">Ministério Infantil (Geração Kids)</span>
                      <span className="text-slate-400 block text-[11px]">Mariana Lima (Líder) + 14 Voluntários · Isolamento RLS</span>
                    </div>
                    <span className="text-slate-400 text-[11px] font-mono">Regional</span>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-semibold text-white">Ministério de Louvor & Adoração</span>
                      <span className="text-slate-400 block text-[11px]">Escalas, repertório musical e ensaios</span>
                    </div>
                    <span className="text-slate-400 text-[11px] font-mono">Geral</span>
                  </div>
                </div>
              </div>

              {/* Solicitations & Members (Manual Approval on Basic Plan) */}
              <div className="lg:col-span-6 p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <HeartHandshake className="w-4 h-4 text-amber-400" />
                    <span>Aprovação de Vínculos (Plano Básico)</span>
                  </h4>
                  <span className="text-xs text-amber-400 font-mono">Aprovação Manual</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Usuários solicitam vínculo pela busca interna. No Plano Básico, a equipe da igreja aprova ou recusa manualmente.
                </p>

                {/* Pending requests */}
                <div className="space-y-2.5 pt-2">
                  {pendingRequests.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-500 bg-slate-950/40 rounded-xl border border-slate-800/60">
                      Nenhuma solicitação de vínculo pendente no momento.
                    </div>
                  ) : (
                    pendingRequests.map(req => (
                      <div key={req.id} className="p-3 rounded-xl bg-slate-950/90 border border-slate-800 flex items-center justify-between gap-4 text-xs">
                        <div>
                          <div className="font-semibold text-white">{req.name}</div>
                          <div className="text-[11px] text-slate-400">{req.email} · {req.date}</div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            onClick={() => handleApproveRequest(req.id)}
                            className="px-2.5 py-1 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-md transition-colors"
                          >
                            Aprovar
                          </button>
                          <button
                            onClick={() => handleRejectRequest(req.id)}
                            className="px-2.5 py-1 text-xs font-medium text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-md transition-colors"
                          >
                            Recusar
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Approved members preview */}
                <div className="pt-3 border-t border-slate-800/80">
                  <div className="text-xs font-semibold text-slate-300 mb-2">Vínculos Aprovados Recentemente</div>
                  <div className="flex flex-wrap gap-2 text-xs">
                    {approvedMembers.map(m => (
                      <span key={m.id} className="px-2.5 py-1 rounded bg-slate-950 border border-slate-800 text-slate-300">
                        {m.name} · <span className="text-amber-400">{m.dept}</span>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 2: PERFIL ARTISTA — CANTOR */}
        {activePersona === 'cantor' && (
          <div className="space-y-8 animate-fade-in">
            {/* Artist Showcase */}
            <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
              <div className="grid grid-cols-1 md:grid-cols-12 items-center">
                <div className="md:col-span-5 h-64 md:h-80 relative">
                  <img
                    src="/src/assets/images/gospel_artist_acoustic_1793473398775.jpg"
                    alt="Davi Albuquerque"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-slate-950/20 to-slate-900 hidden md:block" />
                </div>

                <div className="md:col-span-7 p-6 md:p-8 space-y-4">
                  {/* Unboxed Metadata */}
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span className="text-amber-400 font-semibold">Meu Espaço Artístico</span>
                    <span aria-hidden="true">·</span>
                    <span>Cantor Independente</span>
                    <span aria-hidden="true">·</span>
                    <span>Gospel Acústico & Worship</span>
                  </div>

                  <h3 className="text-2xl sm:text-3xl font-extrabold text-white">
                    Davi Albuquerque
                  </h3>

                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                    Cantor e compositor independente. No Gospel X, o perfil do artista opera com independência total: criar um perfil de cantor não exige vínculo com igreja e não cria vínculo institucional.
                  </p>

                  {/* Manual verification highlight */}
                  <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-amber-400 uppercase tracking-wide">
                        Classificação: Artista Independente
                      </span>
                      <span className="text-[11px] text-slate-400 font-mono">DME-03 Canônico</span>
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      A classificação <strong className="text-slate-200">Profissional / Consolidado</strong> não é concedida automaticamente por cadastro ou pagamento. Somente a gestão do Gospel X pode atribuí-la após avaliação e verificação manual de legitimidade pública e presença oficial.
                    </p>
                    <button
                      onClick={() => setArtistVerificationSent(true)}
                      className="mt-2 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors"
                    >
                      {artistVerificationSent ? 'Solicitação Enviada para Curadoria' : 'Solicitar Avaliação Profissional ao Gospel X'}
                    </button>
                    {artistVerificationSent && (
                      <div className="mt-2 p-2.5 rounded-lg bg-emerald-950/40 border border-emerald-800/60 text-emerald-300 text-xs flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>Solicitação registrada para auditoria manual. O artista permanece como Independente até aprovação formal.</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Discography & Riders */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
                <h4 className="text-sm font-bold text-white uppercase tracking-wider">
                  Músicas & Catálogo Tube Gospel
                </h4>
                <div className="space-y-2.5">
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-semibold text-white">Graça Inabalável (Ao Vivo)</div>
                      <div className="text-[11px] text-slate-400">Single 2026 · Tube Gospel Integrado</div>
                    </div>
                    <span className="text-emerald-400 font-mono text-[11px]">84.200 views</span>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-semibold text-white">Refúgio Seguro</div>
                      <div className="text-[11px] text-slate-400">EP Acústico · Bunny Stream HLS</div>
                    </div>
                    <span className="text-emerald-400 font-mono text-[11px]">42.100 views</span>
                  </div>
                </div>
              </div>

              <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
                <h4 className="text-sm font-bold text-white uppercase tracking-wider">
                  Contatos Públicos Opcionais & Booking
                </h4>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Para proteger a privacidade do artista, os contatos profissionais são estritamente opcionais e separados do e-mail da conta civil.
                </p>
                <div className="space-y-2 text-xs">
                  <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-300 flex items-center justify-between">
                    <span className="text-slate-400">Assessoria Técnica:</span>
                    <span className="font-mono text-white">contato@davialbuquerque.art.br</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-300 flex items-center justify-between">
                    <span className="text-slate-400">Rider Técnico:</span>
                    <span className="text-amber-400 font-medium">Disponível para Igrejas Parceiras</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 3: USUÁRIO FINAL (COM MÚLTIPLOS VÍNCULOS) */}
        {activePersona === 'usuario' && (
          <div className="space-y-8 animate-fade-in">
            {/* Decisão Canônica de Múltiplos Vínculos */}
            <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs uppercase font-bold tracking-wider text-amber-400 mb-1">
                    Decisão Canônica Aprovada (31/10/2026)
                  </div>
                  <h3 className="text-xl font-bold text-white">
                    Múltiplos Vínculos Ativos Simultâneos
                  </h3>
                </div>
                <span className="text-xs font-mono text-emerald-400 bg-emerald-950/40 border border-emerald-800/60 px-2.5 py-1 rounded-md">
                  Vínculos Ativos: 2
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-3xl">
                Um Usuário Final pode manter múltiplos vínculos ativos simultaneamente com diferentes igrejas. Cada vínculo é um contexto independente com permissões e dados isolados por RLS.
              </p>

              {/* Multi-Affiliations List */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3">
                <div className="p-4 rounded-xl bg-slate-950 border border-amber-500/40 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-amber-400">Vínculo 1 (Igreja Principal)</span>
                    <span className="text-[11px] text-emerald-400 font-mono">Ativo</span>
                  </div>
                  <div className="text-base font-bold text-white">Primeira Igreja Batista da Aliança</div>
                  <div className="text-xs text-slate-400">Função: Voluntário de Recepção · Barra da Tijuca, RJ</div>
                </div>

                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-300">Vínculo 2 (Comunidade Afiliada)</span>
                    <span className="text-[11px] text-emerald-400 font-mono">Ativo</span>
                  </div>
                  <div className="text-base font-bold text-white">Comunidade Cristã Monte Sião</div>
                  <div className="text-xs text-slate-400">Função: Membro Participante · Niterói, RJ</div>
                </div>
              </div>
            </div>

            {/* Seguir ≠ Vínculo Demonstration */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
                <div className="text-xs uppercase font-bold tracking-wider text-slate-400">
                  Seguir ≠ Vínculo Institucional
                </div>
                <h4 className="text-sm font-semibold text-white">
                  Artistas & Ministérios Seguidos
                </h4>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Seguir é uma relação voluntária de interesse/assinatura de conteúdo. Não cria solicitação de membro e não gera compromisso administrativo.
                </p>
                <div className="space-y-2">
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">Davi Albuquerque (Cantor)</span>
                    <button className="text-xs text-slate-400 hover:text-rose-400 transition-colors">Deixar de Seguir</button>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">Igreja Batista da Lagoinha (Canal)</span>
                    <button className="text-xs text-slate-400 hover:text-rose-400 transition-colors">Deixar de Seguir</button>
                  </div>
                </div>
              </div>

              {/* Prayer Requests with Privacy Control */}
              <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
                <div className="text-xs uppercase font-bold tracking-wider text-slate-400">
                  DME — Governança (Seção 4 a 6)
                </div>
                <h4 className="text-sm font-semibold text-white">
                  Enviar Pedido de Oração com Proteção
                </h4>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Pedidos íntimos podem ser marcados como <strong className="text-slate-300">Confidencial/Pastoral</strong> (restritos exclusivamente aos pastores) ou <strong className="text-slate-300">Geral</strong> (compartilhados com os membros vinculados).
                </p>

                <div className="space-y-3">
                  <input
                    type="text"
                    value={prayerSubject}
                    onChange={(e) => setPrayerSubject(e.target.value)}
                    placeholder="Motivo de oração (ex: saúde da família, discernimento...)"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                  />

                  <div className="flex items-center gap-3 text-xs">
                    <label className="flex items-center gap-2 cursor-pointer text-slate-300">
                      <input
                        type="radio"
                        checked={prayerVisibility === 'pastoral'}
                        onChange={() => setPrayerVisibility('pastoral')}
                        className="text-amber-500 focus:ring-amber-400"
                      />
                      <span>Confidencial / Pastoral</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer text-slate-300">
                      <input
                        type="radio"
                        checked={prayerVisibility === 'public'}
                        onChange={() => setPrayerVisibility('public')}
                        className="text-amber-500 focus:ring-amber-400"
                      />
                      <span>Geral da Comunidade</span>
                    </label>
                  </div>

                  <button
                    onClick={() => {
                      if (!prayerSubject.trim()) return;
                      setPrayerSubmitted(true);
                      setPrayerSubject('');
                      setTimeout(() => setPrayerSubmitted(false), 4000);
                    }}
                    className="w-full py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors"
                  >
                    Enviar Pedido Protegido
                  </button>

                  {prayerSubmitted && (
                    <div className="p-2.5 rounded-lg bg-emerald-950/40 border border-emerald-800 text-emerald-300 text-xs flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Pedido registrado com sucesso sob regras RLS de isolamento.</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 4: VISITANTE (SEM CONTA) */}
        {activePersona === 'visitante' && (
          <div className="space-y-6 animate-fade-in">
            <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
              <div className="flex items-center gap-2 text-xs text-amber-400 font-semibold uppercase tracking-wider">
                <span>Estado: Visitante Público</span>
                <span aria-hidden="true">·</span>
                <span>Sem Conta Gospel X</span>
              </div>
              <h3 className="text-xl font-bold text-white">
                Navegação Descoberta & Ações Protegidas
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-3xl">
                O visitante pode buscar igrejas, assistir a ministrações abertas e ver biografias públicas. Porém, ao tentar executar qualquer ação institucional ou de engajamento, é acionada a trava de proteção.
              </p>

              {/* Action test triggers */}
              <div className="pt-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <div className="font-semibold text-xs text-white">Assistir Vídeo Aberto</div>
                  <div className="text-[11px] text-slate-400">Permitido para visitantes sem conta.</div>
                  <button
                    onClick={() => setVisitorFeedPlaying(!visitorFeedPlaying)}
                    className="mt-2 w-full py-1.5 text-xs font-medium text-emerald-400 bg-emerald-950/30 border border-emerald-800/40 rounded-lg hover:bg-emerald-900/30 transition-colors"
                  >
                    {visitorFeedPlaying ? 'Reproduzindo (Feed Aberto)' : 'Assistir no Feed'}
                  </button>
                  {visitorFeedPlaying && (
                    <div className="text-[11px] text-emerald-300 pt-1">
                      Reprodução pública ativa com marca d’água discreta (sem conta).
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <div className="font-semibold text-xs text-white">Solicitar Vínculo com Igreja</div>
                  <div className="text-[11px] text-slate-400">Requer autenticação soberana.</div>
                  <button
                    onClick={() => setVisitorBlockOpen(true)}
                    className="mt-2 w-full py-1.5 text-xs font-medium text-rose-400 bg-rose-950/30 border border-rose-800/40 rounded-lg hover:bg-rose-900/30 transition-colors"
                  >
                    Testar Bloqueio
                  </button>
                </div>

                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <div className="font-semibold text-xs text-white">Enviar Pedido de Oração</div>
                  <div className="text-[11px] text-slate-400">Requer identidade autenticada.</div>
                  <button
                    onClick={() => setVisitorBlockOpen(true)}
                    className="mt-2 w-full py-1.5 text-xs font-medium text-rose-400 bg-rose-950/30 border border-rose-800/40 rounded-lg hover:bg-rose-900/30 transition-colors"
                  >
                    Testar Bloqueio
                  </button>
                </div>
              </div>
            </div>

            {/* Modal de Trava de Visitante */}
            {visitorBlockOpen && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
                <div className="max-w-md w-full p-6 rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl space-y-4">
                  <div className="w-10 h-10 rounded-xl bg-amber-400/10 text-amber-400 flex items-center justify-center">
                    <AlertCircle className="w-6 h-6" />
                  </div>
                  <div>
                    <h4 className="text-base font-bold text-white">Ação Protegida no Gospel X</h4>
                    <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                      Conforme a decisão canônica da Governança (seção 3.0), visitantes sem conta não podem solicitar vínculos, interagir com perfis institucionais ou registrar pedidos de oração.
                    </p>
                  </div>
                  <div className="pt-2 flex items-center justify-end gap-3">
                    <button
                      onClick={() => setVisitorBlockOpen(false)}
                      className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors"
                    >
                      Entendi a Regra
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
