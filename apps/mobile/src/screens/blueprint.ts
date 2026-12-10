// ============================================================================
// ARKA EX — Expo Mobile Screen & Navigation Blueprint (Etapa 3)
// Maps approved Categoria A pre-media user journeys cleanly:
//   - Visitor discovery & public Church/Artist views (zero ADR-004 counts)
//   - Auth preserving origin + express QR invite confirmation (ADR-002 Rev.1)
//   - Active church context switching + Prayer requests (OBS-03)
//   - Meu Espaço Artístico (non-video, OBS-10)
//   - Blocks, Non-video Reports (ADR-003), Essential Notifications & Church Admin 14-links
// ============================================================================

export type ExpoScreenId =
  | 'visitor_search'
  | 'public_church_detail'
  | 'public_artist_detail'
  | 'auth_entry'
  | 'qr_invite_confirm'
  | 'my_church_context_hub'
  | 'church_prayer_box'
  | 'meu_espaco_artistico'
  | 'safety_blocks_and_reports'
  | 'essential_notifications'
  | 'church_management_14_links';

export interface ExpoScreenSpec {
  id: ExpoScreenId;
  route: string;
  title: string;
  requiresAuth: boolean;
  requiresActiveChurchContext: boolean;
  requires14LinksRole: boolean;
  allowsVideoOrMetrics: false;
  note: string;
}

export const EXPO_STAGE3_SCREENS: readonly ExpoScreenSpec[] = [
  {
    id: 'visitor_search',
    route: '/(tabs)/busca',
    title: 'Explorar no ARKA EX',
    requiresAuth: false,
    requiresActiveChurchContext: false,
    requires14LinksRole: false,
    allowsVideoOrMetrics: false,
    note: 'Filtros aprovados: Tudo, Músicas, Pregações, Igrejas (zero Orações — OBS-20).',
  },
  {
    id: 'public_church_detail',
    route: '/igrejas/[slug]',
    title: 'Igreja',
    requiresAuth: false,
    requiresActiveChurchContext: false,
    requires14LinksRole: false,
    allowsVideoOrMetrics: false,
    note: 'Bio, programação, contatos, avisos não-vídeo, Seguir e pedido manual de vínculo.',
  },
  {
    id: 'public_artist_detail',
    route: '/artistas/[id]',
    title: 'Artista',
    requiresAuth: false,
    requiresActiveChurchContext: false,
    requires14LinksRole: false,
    allowsVideoOrMetrics: false,
    note: 'Vitrine pública e portfólio não-vídeo sem contagem de seguidores (ADR-004).',
  },
  {
    id: 'auth_entry',
    route: '/auth',
    title: 'Entrar no ARKA EX',
    requiresAuth: false,
    requiresActiveChurchContext: false,
    requires14LinksRole: false,
    allowsVideoOrMetrics: false,
    note: 'E-mail + Google OAuth preservando igreja/convite de origem sem senha paralela (OBS-38).',
  },
  {
    id: 'qr_invite_confirm',
    route: '/i/[churchId]',
    title: 'Confirmar Convite Institucional',
    requiresAuth: true,
    requiresActiveChurchContext: false,
    requires14LinksRole: false,
    allowsVideoOrMetrics: false,
    note: 'Ativa vínculo básico somente após confirmação expressa (ADR-002 Rev.1). Zero cargos.',
  },
  {
    id: 'my_church_context_hub',
    route: '/(tabs)/minha-igreja',
    title: 'Minha Igreja e Contextos',
    requiresAuth: true,
    requiresActiveChurchContext: false,
    requires14LinksRole: false,
    allowsVideoOrMetrics: false,
    note: 'Seleção em tempo real do vínculo ativo (ADR-002) e saída limpa (ended_by_user).',
  },
  {
    id: 'church_prayer_box',
    route: '/(tabs)/oracao',
    title: 'Pedidos de Oração',
    requiresAuth: true,
    requiresActiveChurchContext: true,
    requires14LinksRole: false,
    allowsVideoOrMetrics: false,
    note: 'Exclusivo com vínculo active (OBS-03) e isolamento de visibilidade pastoral_only.',
  },
  {
    id: 'meu_espaco_artistico',
    route: '/(tabs)/espaco-artistico',
    title: 'Meu Espaço Artístico',
    requiresAuth: true,
    requiresActiveChurchContext: false,
    requires14LinksRole: false,
    allowsVideoOrMetrics: false,
    note: 'Portfólio não-vídeo e formulário de qualificação manual (trava OBS-10, zero métricas ADR-004).',
  },
  {
    id: 'safety_blocks_and_reports',
    route: '/seguranca/denuncias',
    title: 'Bloqueios e Denúncias',
    requiresAuth: true,
    requiresActiveChurchContext: false,
    requires14LinksRole: false,
    allowsVideoOrMetrics: false,
    note: 'Bloqueio pessoal (user_blocks) e denúncias não-vídeo com sigilo do denunciante (ADR-003).',
  },
  {
    id: 'essential_notifications',
    route: '/notificacoes',
    title: 'Notificações Essenciais',
    requiresAuth: true,
    requiresActiveChurchContext: false,
    requires14LinksRole: false,
    allowsVideoOrMetrics: false,
    note: 'Decisão de vínculo e resposta de oração com preferência opt-out.',
  },
  {
    id: 'church_management_14_links',
    route: '/gestao/[churchId]',
    title: 'Gestão Institucional',
    requiresAuth: true,
    requiresActiveChurchContext: true,
    requires14LinksRole: true,
    allowsVideoOrMetrics: false,
    note: 'Paridade D2B-03/D2B-05 via /api/churches/:churchId/*; zero controles soberanos.',
  },
];
