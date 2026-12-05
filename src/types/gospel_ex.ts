export type DmeType = 
  | 'perfil' 
  | 'motor' 
  | 'transversal' 
  | 'midia' 
  | 'governanca' 
  | 'economia';

export type DmeState = 
  | 'conceito' 
  | 'hipotese' 
  | 'arquitetura_estudada' 
  | 'decisao_aprovada' 
  | 'feature_flag' 
  | 'implementacao' 
  | 'producao';

export interface DmeSection {
  title: string;
  subtitle?: string;
  content: string[];
}

export interface DmeDocument {
  id: string;
  slug: string;
  code: string;
  title: string;
  type: DmeType;
  state: DmeState;
  stateLabel: string;
  dependsOn: string[];
  singleSourceOfTruth: string;
  revision: string;
  summary: string;
  sections: DmeSection[];
  keyRules: string[];
  prohibitions: string[];
  highlightMetrics?: { label: string; value: string }[];
}

export interface UserProfileContext {
  id: string;
  role: 'visitante' | 'usuario_final' | 'cantor_independente' | 'cantor_profissional' | 'gestor_igreja' | 'admin_plataforma';
  name: string;
  avatarUrl?: string;
  accountEmail?: string;
  activeAffiliations: Array<{
    churchId: string;
    churchName: string;
    isPrimary: boolean;
    roleInChurch: string;
    department?: string;
    unit?: string;
  }>;
  followingArtists: string[];
  followingChurches: string[];
  prayerRequestsCount: number;
}

export type RevisionTag = 'CDS' | 'CTP' | 'PF' | 'PD';

export interface RevisionChange {
  id: string;
  section: string;
  tag: RevisionTag;
  typeLabel: string;
  change: string;
  justification: string;
  sources: string;
}

export interface PendingDecision {
  id: string;
  tag: 'PD' | 'PF';
  title: string;
  description: string;
  recommendation: string;
  options: string[];
  selectedOption?: string;
}

export type SearchFilter = 'tudo' | 'musicas' | 'pregacoes' | 'igrejas';

export type SearchScopeStatus = 'dentro_escopo' | 'ambiguo' | 'fora_contexto' | 'alto_risco';

export type SearchActorContext =
  | 'visitante'
  | 'conta_geral'
  | 'conta_em_perfil_igreja'
  | 'conta_em_perfil_artista';

export interface SearchResultItem {
  id: string;
  title: string;
  subtitle: string;
  creator: string;
  filterGroup: Exclude<SearchFilter, 'tudo'>;
  subtype: 'musica' | 'pregacao' | 'oracao_gravada' | 'testemunho' | 'perfil_igreja' | 'perfil_artista' | 'espelho_igreja';
  origin: 'interno_bunny' | 'interno_cadastro' | 'externo_tube_gospel' | 'externo_web_espelho';
  originLabel: string;
  consultedAt?: string;
  duration?: string;
  location?: string;
  verifiedInGospelX: boolean;
  description: string;
  keywords: string[];
  externalUrl?: string;
}

export interface ObserverLogEntry {
  id: string;
  timestamp: string;
  actorHash: string;
  actorType: 'visitante' | 'conta_gospel_x';
  query: string;
  scopeStatus: SearchScopeStatus;
  internalCount: number;
  externalTriggered: boolean;
  degradedByRateLimit: boolean;
  note: string;
}
