import { DmeDocument, RevisionChange, PendingDecision, SearchResultItem } from '../types/gospel_ex';

export const DMES_DATA: DmeDocument[] = [
  {
    id: '3dee4cae-41fb-81ed-b9c4-e543a08ebc8a',
    slug: 'perfil-igreja',
    code: 'DME-01',
    title: 'DME — Perfil Igreja',
    type: 'perfil',
    state: 'decisao_aprovada',
    stateLabel: 'Decisão Aprovada (Arquitetura)',
    dependsOn: ['Governança', 'Monetização (Básico e Premium)', 'Vínculo Usuário ↔ Igreja', 'Vídeos Curtos'],
    singleSourceOfTruth: 'Identidade e administração do Perfil Igreja, descoberta por busca, aprovação de vínculos, conteúdo e mídia da igreja e estrutura institucional multisede.',
    revision: '13/10/2026',
    summary: 'Representa a igreja como entidade própria no Gospel X. Apresentação pública (Bio da Igreja) e gestão institucional multisede expansível sem imposição de hierarquia religiosa pré-definida.',
    keyRules: [
      'Completo por dentro, controlado por fora: suporta desde pequena comunidade local até grandes estruturas multisede.',
      'A Bio é a vitrine pública (foto/logo, capa, nome, denominação, endereço, cultos, contatos e links).',
      'A estrutura interna (pastores, líderes, ministérios, departamentos, conselhos) é configurada autonomamente pelo gestor da igreja, sem hierarquia universal imposta pela plataforma.',
      'Visibilidade inicial garantida sem exigência de meta mínima de membros ou seguidores (nada de exigências arbitrárias de 15, 3 ou 4 membros).',
      'Vínculo não é perfil: a igreja administra seus próprios vínculos; o Gospel X não aprova cadastros comuns individualmente.'
    ],
    prohibitions: [
      'Proibido criar Perfil Membro como entidade independente universal.',
      'Proibido exigir número mínimo de seguidores para exibição ou indexação na busca.',
      'Proibido fluxo de ingresso institucional por QR Code no escopo atual.'
    ],
    sections: [
      {
        title: '1. Finalidade & Bio Pública',
        content: [
          'O DME — Perfil Igreja representa a igreja como entidade própria dentro do ecossistema Gospel X.',
          'Sua apresentação pública simples denomina-se Bio da Igreja: foto/logo, capa, denominação, endereço geocodificado, horários dos cultos presenciais e online, telefone, e-mail institucional e redes sociais.',
          'A Bio é a apresentação; o Perfil Igreja é a estrutura operacional completa com ministérios e departamentos.'
        ]
      },
      {
        title: '2. Autonomia Organizacional & Multisede',
        content: [
          'O Gospel X fornece a infraestrutura de vínculo, autorização, isolamento, auditoria e governança, mas não prescreve a teologia ou governança eclesiástica.',
          'O gestor/tutor autorizado organiza pastores, líderes, ministérios infantis, jovens, louvor, diaconia e unidades sem que o sistema imponha títulos fixos.',
          'Em modelos multisede, a sede e congregações locais mantêm isolamento de dados com herança configurável para consolidação executiva.'
        ]
      },
      {
        title: '3. Conteúdo, Mídia & Transmissões',
        content: [
          'Igrejas podem publicar avisos institucionais, devocionais em texto, eventos da agenda e vídeos curtos no feed geral.',
          'Avisos urgentes e transmissões podem ser acelerados via GX Engagement & Booster Engine.',
          'No Plano Básico a aprovação de novos membros vinculados é manual; no Plano Premium a aprovação automática pode ser ativada opcionalmente.'
        ]
      }
    ],
    highlightMetrics: [
      { label: 'Estrutura Interna', value: '100% Autônoma' },
      { label: 'Exigência Mínima', value: 'Zero Metas' },
      { label: 'Multisede', value: 'Isolamento RLS' }
    ]
  },
  {
    id: '3dee4cae-41fb-814c-9e9e-d6e761410b63',
    slug: 'vinculo-usuario-igreja',
    code: 'DME-02',
    title: 'DME — Vínculo Usuário ↔ Igreja',
    type: 'transversal',
    state: 'decisao_aprovada',
    stateLabel: 'Decisão Aprovada',
    dependsOn: ['Cadastro e Entrada no Ecossistema', 'Perfil Igreja', 'Governança'],
    singleSourceOfTruth: 'Regras do vínculo Usuário ↔ Igreja, contextos de acesso institucional e gatilhos de relacionamento. Decisão estrutural: não existe Perfil Membro como entidade independente.',
    revision: '31/10/2026',
    summary: 'Define como o Usuário Final se relaciona com igrejas no Gospel X. Usuários podem manter múltiplos vínculos ativos simultâneos com isolamento estrito.',
    keyRules: [
      'Seguir NÃO é vínculo: seguir é interesse e assinatura voluntária de conteúdo; vínculo é relação institucional formal.',
      'Múltiplos vínculos ativos: o usuário pode ser formalmente vinculado a mais de uma igreja simultaneamente (ex: igreja sede e congregação local, ou duas congregações ativas). Cada vínculo é um contexto estanque.',
      'Origem do vínculo: o vínculo começa por solicitação originada na busca interna do Gospel X EX.',
      'Plano Básico: aprovação exclusivamente manual pela equipe da igreja. Plano Premium: aprovação automática configurável opcionalmente pela igreja.',
      'O termo "membro" é vocabulário institucional da igreja, não um papel de sistema universal.'
    ],
    prohibitions: [
      'Proibido criar tabela ou entidade universal "Perfil Membro".',
      'Proibido presumir que o ato de seguir uma igreja crie automaticamente solicitação de vínculo.',
      'Proibido vincular usuários por escaneamento de QR Code nesta versão.'
    ],
    sections: [
      {
        title: '1. Modelo Central de Vínculo',
        content: [
          'O usuário possui sua própria identidade única no Gospel X (Conta Única). A relação com qualquer igreja ocorre mediante uma entidade relacional de Vínculo.',
          'Uma mesma pessoa física pode atuar como líder de jovens em uma comunidade e participante em outra, sem necessidade de criar contas de e-mail duplicadas.',
          'A igreja pode definir a nomenclatura institucional que desejar: membro, congregado, colaborador, voluntário.'
        ]
      },
      {
        title: '2. Jornada de Descoberta e Solicitação',
        content: [
          '1. O usuário localiza a igreja através da busca interna (por nome, bairro, cidade ou denominação).',
          '2. Na página pública da igreja, clica em "Solicitar Vínculo Institucional".',
          '3. O gestor da igreja recebe a solicitação na Central de Vínculos e aprova ou recusa manualmente (Básico) ou mediante regras automáticas (Premium).',
          '4. Uma vez aprovado, o usuário ganha acesso aos canais internos, escalas e devocionais exclusivos daquela comunidade.'
        ]
      },
      {
        title: '3. Pedido de Oração e Privacidade',
        content: [
          'O envio de pedidos de oração pode ser público (comunidade geral) ou confidencial/pastoral (restrito aos líderes e intercessores da igreja vinculada).',
          'A governança e privacidade dos pedidos de oração é governada pelo DME de Governança.'
        ]
      }
    ],
    highlightMetrics: [
      { label: 'Vínculos Ativos', value: 'Múltiplos' },
      { label: 'Entrada Canônica', value: 'Busca Interna' },
      { label: 'Seguir vs Vínculo', value: 'Desacoplados' }
    ]
  },
  {
    id: '3dee4cae-41fb-81cd-8b7c-c76f8d9c2d13',
    slug: 'perfil-artista-cantor',
    code: 'DME-03',
    title: 'DME — Perfil Artista — Cantor',
    type: 'perfil',
    state: 'decisao_aprovada',
    stateLabel: 'Decisão Aprovada',
    dependsOn: ['Governança', 'Monetização', 'GX Analytics Engine', 'Vídeos Curtos'],
    singleSourceOfTruth: 'Perfil Artista (Independente e Profissional/Consolidado), onboarding, reivindicação de perfil, equipe, contratos e riders.',
    revision: '29/09/2026',
    summary: 'Modelo unificado para artistas e cantores gospel sob o ambiente único "Meu Espaço Artístico". Todo cantor inicia como Independente; status Profissional depende de avaliação manual do Gospel X.',
    keyRules: [
      'Ambiente Único: Independente e Profissional utilizam o mesmo painel ("Meu Espaço Artístico"), com recursos liberados progressivamente por permissões e plano, sem salas separadas.',
      'Todo artista entra inicialmente como usuário comum e pode ativar um Perfil de Cantor Independente sem custo.',
      'Classificação Profissional / Consolidado não é auto-atribuída: requer análise e verificação manual da administração Gospel X (legitimidade, presença pública, catálogo).',
      'Independência total de igrejas: ser cantor não exige vínculo institucional com nenhuma igreja, e o perfil de artista não gera vínculo institucional.',
      'Contatos públicos são estritamente opcionais para preservar privacidade (assessoria, booking, WhatsApp profissional).'
    ],
    prohibitions: [
      'Proibido aprovação automática do status Profissional mediante preenchimento de formulário ou pagamento.',
      'Proibido exigir vínculo com igreja para criação ou publicação de músicas/vídeos de artistas.',
      'Proibido criar painéis visuais fragmentados ou concorrentes para Independentes e Profissionais.'
    ],
    sections: [
      {
        title: '1. Entrada & Meu Espaço Artístico',
        content: [
          'Qualquer usuário com conta Gospel X pode reivindicar ou abrir um perfil de Cantor Independente.',
          'No "Meu Espaço Artístico", o cantor gerencia biografia, discografia, links de streaming, agenda de apresentações e vídeos curtos.',
          'Músicas e clipes podem ser indexados pelo Tube Gospel ou carregados diretamente conforme cota do plano.'
        ]
      },
      {
        title: '2. Transição para Artista Profissional',
        content: [
          'O artista submete documentos comprobatórios, canais oficiais e contatos de assessoria técnica.',
          'A curadoria do Gospel X audita os requisitos e concede o selo de Verificação e ferramentas avançadas: relatórios consolidados de audiência (Analytics Engine), gestão de equipe/banda e riders técnicos.',
          'A distribuição de lançamentos pode ser alavancada pelo Booster Engine.'
        ]
      }
    ],
    highlightMetrics: [
      { label: 'Painel', value: 'Meu Espaço Artístico' },
      { label: 'Entrada', value: 'Independente Direto' },
      { label: 'Profissional', value: 'Validação Manual' }
    ]
  },
  {
    id: '79c69609-25c4-4749-b32e-ac6121507d19',
    slug: 'governanca-permissoes-isolamento',
    code: 'DME-04',
    title: 'DME — Governança, Permissões e Isolamento de Dados',
    type: 'governanca',
    state: 'decisao_aprovada',
    stateLabel: 'Decisão Aprovada (Canônica)',
    dependsOn: ['Perfil Igreja', 'Perfil Artista — Cantor', 'Vínculo Usuário ↔ Igreja'],
    singleSourceOfTruth: 'Cadeia técnica canônica de autorização, isolamento RLS, regra "mobile sem dados financeiros", regras de Pedido de Oração, moderação e governança de segredos.',
    revision: '16/10/2026',
    summary: 'A espinha dorsal de segurança do Gospel X EX. Define a cadeia canônica completa de autorização, o isolamento a nível de linha no banco de dados e a blindagem de dados sensíveis fora dos apps mobile.',
    keyRules: [
      'Cadeia Canônica: Pessoa → Conta Gospel X → Perfil → Vínculo → Função/Cargo → Ministério/Depto → Unidade/Local → Recurso → Permissão → Ação → Dados acessíveis → Escopo → Contexto → Período.',
      'Segurança não depende da UI: ocultar botões ou rotas não é segurança. Toda validação é server-side e aplicada no PostgreSQL via Row Level Security (RLS).',
      'A pessoa não é o cargo: funções podem ser assumidas, transferidas e revogadas sem alterar a identidade base da pessoa.',
      'Regra "Mobile sem dados financeiros": dados de faturamento, split financeiro, contratos e relatórios fiscais são PROIBIDOS no aplicativo mobile; restritos ao Painel Web Administrativo em Next.js com 2FA.',
      'Isolamento estrito por ministério: líder do Ministério Infantil não pode acessar dados da Tesouraria nem alterar escalas de Louvor.'
    ],
    prohibitions: [
      'Proibido exibir métricas de receita financeira ou dados bancários em aplicativos móveis (React Native/Expo).',
      'Proibido confiar em cabeçalhos User-Agent ou parâmetros de cliente para autorização.',
      'Proibido criar roles universais estáticas sem validação do contexto do vínculo.'
    ],
    sections: [
      {
        title: '1. Modelo Canônico de Autorização',
        content: [
          'A autorização responde a 10 perguntas fundamentais: Quem é o usuário? A qual organização/vínculo pertence a ação? Qual seu papel naquele departamento? Qual recurso está sendo consultado? Qual a ação (ler, criar, editar, aprovar)? Qual o escopo e validade temporal?',
          'O Supabase e o PostgreSQL aplicam políticas RLS em cada query, garantindo que mesmo requisições diretas à API respeitem o isolamento do tenant e do ministério.'
        ]
      },
      {
        title: '2. Regras de Pedidos de Oração',
        content: [
          'Pedidos de oração contêm informações íntimas e de vulnerabilidade humana.',
          'Classificação: Geral (visível aos membros vinculados da igreja) ou Confidencial/Pastoral (visível estritamente aos pastores e conselheiros credenciados).',
          'Nenhum pedido de oração confidencial é exposto em feeds públicos ou retornado para perfis sem credencial de acolhimento.'
        ]
      },
      {
        title: '3. Moderação de Conteúdo e Integridade',
        content: [
          'Feed de shorts, comentários e posts contam com triagem automatizada e canais de denúncia comunitária com SLA de moderação.',
          'Ações de suspensão ou banimento são registradas em logs de auditoria imutáveis com carimbo de tempo.'
        ]
      }
    ],
    highlightMetrics: [
      { label: 'Camada de Isolamento', value: 'PostgreSQL RLS' },
      { label: 'Regra Mobile', value: 'Zero Dados Financeiros' },
      { label: 'Autenticação', value: 'Contextual Multi-nível' }
    ]
  },
  {
    id: '3f3e4cae-41fb-81c8-a123-e1c152859b49',
    slug: 'cadastro-entrada-ecossistema',
    code: 'DME-05',
    title: 'DME — Cadastro e Entrada no Ecossistema',
    type: 'transversal',
    state: 'decisao_aprovada',
    stateLabel: 'Decisão Aprovada',
    dependsOn: ['Governança', 'GX Orbital', 'DMEs de Perfis'],
    singleSourceOfTruth: 'Entrada no ecossistema, autenticação Google/E-mail com verificação, identidade-base, separação entre dados privados e públicos, e campos de contato.',
    revision: '08/10/2026',
    summary: 'Padroniza o onboarding no Gospel X. Estabelece o Usuário Final como a identidade-base soberana e separa dados civis privados de pseudônimos/identidades públicas.',
    keyRules: [
      'Usuário Final como identidade-base: toda pessoa física no ecossistema possui uma única conta central.',
      'Separação estrita: dados civis de cadastro (e-mail, CPF/documento de validação, telefone principal) são privados por padrão e nunca expostos.',
      'Nome público e avatar são configuráveis independentemente.',
      'Entrada ágil: autenticação via Google OAuth e e-mail com magic link / senha segura.',
      'Visitante sem conta: pode navegar pelo conteúdo aberto e pela busca, mas é bloqueado e convidado ao cadastro em ações interativas.'
    ],
    prohibitions: [
      'Proibido expor e-mail ou telefone de cadastro sem autorização expressa do usuário.',
      'Proibido exigir cadastros separados para cada igreja ou perfil que o usuário administra.'
    ],
    sections: [
      {
        title: '1. Formas de Entrada & Verificação',
        content: [
          'Suporte a login federado (Google) e tradicional (e-mail + senha com confirmação de e-mail obrigatória).',
          'Recuperação de conta segura sem intervenção manual de suporte.'
        ]
      },
      {
        title: '2. Identidade Privada vs Identidade Pública',
        content: [
          'Campos de contato públicos (ex: e-mail de assessoria de cantor ou telefone da secretaria da igreja) são cadastrados separadamente dos contatos pessoais da conta.',
          'O titular escolhe quais canais deseja divulgar publicamente.'
        ]
      }
    ],
    highlightMetrics: [
      { label: 'Conta', value: 'Soberana Única' },
      { label: 'Privacidade', value: 'Privado por Padrão' }
    ]
  },
  {
    id: '3e6e4cae-41fb-81fe-b1da-d8a50a3c052b',
    slug: 'busca-descoberta-tube-gospel',
    code: 'DME-06',
    title: 'DME — GX Busca & Descoberta (Tube Gospel) · Revisão v1',
    type: 'transversal',
    state: 'decisao_aprovada',
    stateLabel: 'Decisão Aprovada (Revisão 14/11/2026)',
    dependsOn: [
      'Governança',
      'Arquitetura de Motores',
      'GX IA EX (classificação e descoberta externa)',
      'GX Orbital',
      'GX Analytics Engine',
      'Cadastro e Entrada no Ecossistema',
      'GX Vídeos (Bunny Stream + Supabase)'
    ],
    singleSourceOfTruth: 'Porta universal de busca e descoberta, regras de apresentação de resultados internos/externos, classificação de intenção, proteção de escopo, observabilidade da jornada e integração do Tube Gospel como fonte especializada.',
    revision: '14/11/2026 (Revisão v1 · Refinamentos 08/10, 10/10, 16/10 e 31/10)',
    summary: 'Porta universal única de Busca & Descoberta do ecossistema Gospel X. Aplica a regra central "resultados internos primeiro" (OBS-12), "buscar não é conceder permissão", filtros estritos (Tudo, Músicas, Pregações, Igrejas — sem filtro Orações), Tube Gospel como fonte especializada do YouTube e Modo Espelho para descoberta externa organizada.',
    keyRules: [
      'Porta Universal Única (§2, §18): A mesma entrada atende visitantes e contas Gospel X, inclusive via item de busca do GX Orbital (CDS-08). QR Code para ingresso/vínculo está fora do escopo (CDS-02).',
      'Resultados Internos Primeiro (§2, §8, §21): Pesquisa primeiro o Catálogo Interno (perfis de Igreja/Artista e vídeos próprios Bunny Stream + Supabase). Só complementa com resultados externos depois dos internos quando faltarem opções ou variedade útil — sem contagem mínima rígida nem pontuação complexa.',
      'Filtros Oficiais (§21, OBS-20): Tudo (padrão), Músicas, Pregações e Igrejas. Não existe filtro independente "Orações"; oração gravada é buscável pelo conteúdo e Pedido de Oração vai diretamente à igreja vinculada.',
      'Buscar Não É Conceder Permissão (§3, §4): Perfil é espaço/contexto; Conta Gospel X ou Visitante é a identidade (CDS-04). Visitante é direcionado ao cadastro ao tentar ação protegida.',
      'Tube Gospel & Bunny Stream (§11, §21, CDS-05): Tube Gospel usa player oficial do YouTube sem contornar anúncios/atribuições; vídeos próprios no Bunny Stream têm anúncios de terceiros desativados no lançamento. Nunca usar YouTube para endereços de igrejas (§21).',
      'Classificação, Rate Limit & Observador (§6, §6.2, §7, CTP-01): Bloqueia alto risco, orienta reformulação fora do contexto, aplica rate limiting em buscas externas de visitantes com degradação silenciosa para resultados internos.'
    ],
    prohibitions: [
      'Proibido criar filtro ou categoria independente "Orações" na busca (OBS-20).',
      'Proibido criar "perfil fantasma" ou "perfil para reivindicar" a partir de descoberta externa (§15).',
      'Proibido usar YouTube como mecanismo padrão para encontrar endereços de igrejas (§21).',
      'Proibido remover publicidade do player oficial do YouTube ou oferecer download indevido (§11).',
      'Proibido transformar o Tube Gospel em navegador ou buscador irrestrito da web (§6.1).'
    ],
    sections: [
      {
        title: '1–5. Finalidade, Regra Central, Identidade & Descobribilidade',
        content: [
          'Uma única porta universal de Busca & Descoberta sem exigir escolha prévia de fonte. Resultados internos vêm sempre primeiro; externos complementam apenas quando ampliam opções úteis, identificados com origem e data.',
          'Visitantes sem conta podem pesquisar conteúdo público e entidades institucionalizadas; interações protegidas redirecionam ao cadastro. A identidade de busca é sempre a Conta Gospel X (ou Visitante), nunca alterada pelo contexto de navegação.'
        ]
      },
      {
        title: '6–10. Classificação, Observador, Modo Espelho & Identidade das Fontes',
        content: [
          'Classificação avalia: Dentro do escopo, Fora do contexto (orienta reformulação, não consulta web) e Alto risco (bloqueio imediato). Buscas externas de visitantes sofrem rate limiting com degradação para catálogo interno (CTP-01).',
          'Modo Espelho (§9.1): organiza cartões externos (ex: Igrejas não cadastradas) com origem e data sem copiar páginas integralmente, sem ocultar atribuição e distinguindo informação não confirmada de perfil verificado.'
        ]
      },
      {
        title: '11–22. Tube Gospel, Analytics, Decisão de 10/10/2026 & Pendências',
        content: [
          'Tube Gospel é fonte especializada de YouTube; vídeos próprios residem no Bunny Stream com metadados/RLS no Supabase. Eventos de busca são coletados de forma pseudonimizada (CDS-06), enquanto o Analytics estratégico aguarda liberação formal do proprietário (PD-02).',
          'Pendências abertas (§22): PD-01 (autorização de pesquisa externa na Governança), PD-02 (Analytics estratégico × bloqueio) e PF-01 a PF-05.'
        ]
      }
    ],
    highlightMetrics: [
      { label: 'Ordem Canônica', value: 'Internos Primeiro' },
      { label: 'Filtros (§21)', value: 'Tudo · Músicas · Pregações · Igrejas' },
      { label: 'Pendências (§22)', value: '2 PD · 5 PF · 1 CTP' }
    ]
  },
  {
    id: '3f5e4cae-41fb-81a9-a9a0-f2ed38fa85ec',
    slug: 'gx-videos-bunny-stream',
    code: 'DME-07',
    title: 'DME — GX Vídeos (Bunny Stream + Supabase) · Revisão v1',
    type: 'midia',
    state: 'decisao_aprovada',
    stateLabel: 'Decisão Imutável Aprovada (Integração Pendente)',
    dependsOn: [
      'Governança (§3, §9.2, §11)',
      'GX Busca & Descoberta (Tube Gospel)',
      'DME — Vídeos Curtos',
      'Perfis Igreja e Artista',
      'GX Analytics Engine',
      'Arquitetura de Motores (§12.1)'
    ],
    singleSourceOfTruth: 'Hospedagem, processamento, entrega, streaming e reprodução técnica dos vídeos próprios do Gospel X (curtos e de maior duração). Regras funcionais de feed pertencem a Vídeos Curtos; busca à Busca; comerciais à Monetização §15.',
    revision: '14/11/2026 (Revisão v1 · Decisão imutável de 13/10/2026)',
    summary: 'Decisão imutável de 13/10/2026: Supabase é o backend oficial (dados, Auth, RLS, metadados, auditoria) e Bunny Stream armazena/entrega os vídeos próprios (curtos até 3:00 inclusive e longos > 3:00). Todo vídeo publicado é público; publicidade de terceiros permanece desativada no lançamento.',
    keyRules: [
      'Decisão Imutável (13/10/2026): Supabase é fonte de verdade (PostgreSQL, Auth, RLS, Edge Functions); Bunny Stream entrega mídia própria. Não autoriza trocar backend nem adicionar fornecedores.',
      'Escopo e Fronteira de 3:00 (§2 CTP-01): Vídeos curtos (<= 3:00 inclusive) e vídeos de maior duração (> 3:00) são classificados pela duração oficial pós-processamento. Classificação não dá elegibilidade automática a anúncios (CDS-03).',
      'Fluxo Seguro (§6 CTP-02): Upload direto com credencial de curta duração emitida após validação server-side; estados rascunho → enviando → processando → publicado | erro com idempotência e reconciliação; preservação do original (CDS-07).',
      'Publicidade & Privacidade (§7 CTP-03): Todo vídeo efetivamente publicado é público (quem precisa de audiência privada mantém fora, ex: YouTube). Retirada/bloqueio deve impedir reprodução mesmo por link direto. Anúncios de terceiros desativados no lançamento.',
      'Custos & Proteções (§8 CTP-04): Alvo econômico de referência ~R$150/mês (sem garantia). Rate limiting em upload/credencial (429) e Circuit Breaker no processamento.'
    ],
    prohibitions: [
      'Proibido expor chaves da biblioteca Bunny ou segredos do Supabase no cliente.',
      'Proibido criar publicação privada ou restrita de vídeos próprios no Gospel X EX (§7).',
      'Proibido ativar VAST ou anúncios de terceiros sem autorização expressa do proprietário (§7, §12).',
      'Proibido inventar cotas/limites antes da auditoria técnica somente de leitura do código do principal (§9).'
    ],
    sections: [
      {
        title: '1–5. Decisão Imutável, Escopo (<= 3:00 vs > 3:00), Camadas & Busca',
        content: [
          'Supabase mantém identidade, permissões, metadados e auditoria; Bunny Stream armazena e faz entrega/streaming. O Gospel X EX não contém código e nada é copiado ao principal sem auditoria de leitura (§4, §9 PD-02).',
          'Vídeos próprios publicados no Bunny Stream integram o Catálogo Interno na Busca & Descoberta (§5 CDS-05), vindo antes de resultados do YouTube e nunca usando YouTube para endereços de igrejas.'
        ]
      },
      {
        title: '6–9. Fluxo de Publicação, Privacidade Pública, Custos (~R$150/mês) & Auditoria',
        content: [
          'Estados canônicos: rascunho → enviando → processando → publicado (+ erro). Sem aprovação humana prévia no lançamento (§6.7 CDS-06).',
          'Retirada, bloqueio e remoção impedem reprodução por link direto (endereços assinados ou desativação no fornecedor, PF-01). Endpoints de upload sofrem rate limiting (§9.3) e processamento segue retry/DLQ/Circuit Breaker (§8 CTP-04).'
        ]
      },
      {
        title: '10–14. Critérios (17), Preparação para Monetização (§15) & Pendências',
        content: [
          'Inclui 10 critérios base e 7 critérios derivados de regras canônicas (§10 CTP-05). Preparação técnica de elegibilidade fail-safe (na dúvida, não exibe anúncio) ligada ao DME Monetização §15 (§12–13).',
          'Pendências (§14): PD-01 (arredondamento 3:00), PD-02 (leitura do código principal), PD-03 (player nativo vs web no app), PD-04 (prazo do original), PD-05 (medidas de proteção), PD-06 (dono de vídeos longos) e PF-01 (recursos do plano Bunny).'
        ]
      }
    ],
    highlightMetrics: [
      { label: 'Arquitetura Imutável', value: 'Supabase + Bunny Stream' },
      { label: 'Alvo Econômico Ref.', value: '~R$150/mês (Conjunto)' },
      { label: 'Pendências (§14)', value: '6 PD · 1 PF · 5 CTP' }
    ]
  },
  {
    id: '3e5e4cae-41fb-8188-94d0-ce22303cb312',
    slug: 'videos-curtos',
    code: 'DME-08',
    title: 'DME — Vídeos Curtos',
    type: 'midia',
    state: 'decisao_aprovada',
    stateLabel: 'Consolidado',
    dependsOn: ['Governança', 'Arquitetura de Motores', 'GX Analytics Engine', 'GX Vídeos', 'Cadastro'],
    singleSourceOfTruth: 'Experiência funcional do feed vertical de Vídeos Curtos, acesso, publicação, visibilidade orgânica, autoria e engajamento.',
    revision: '16/10/2026',
    summary: 'Feed vertical imersivo de vídeos rápidos (até 60-90 segundos). Conteúdo edificado focado em trechos de mensagens bíblicas, lançamentos de louvor e testemunhos.',
    keyRules: [
      'Acesso de visitantes: visitantes podem rolar e assistir a conteúdos no feed aberto com marca d’água discreta.',
      'Interações restritas: curtir, salvar, comentar e seguir o criador exigem conta autenticada.',
      'Seguir a partir do vídeo: o botão Seguir no vídeo assina as atualizações do criador (igreja ou cantor), mas NUNCA cria vínculo institucional com a igreja.',
      'Duração padronizada e controles gestuais verticais fluidos.'
    ],
    prohibitions: [
      'Proibido vincular o espectador a uma igreja apenas por assistir ao vídeo ou clicar em curtir.',
      'Proibido monetização predatória ou anúncios intersticiais no feed de shorts.'
    ],
    sections: [
      {
        title: '1. Experiência de Feed & Gestos',
        content: [
          'Transições verticais instantâneas com pré-carregamento dos próximos 2 itens na fila.',
          'Interface limpa: overlay mínimo com nome do criador, legenda com expansão em 1 toque, áudio original e ações à direita.'
        ]
      }
    ],
    highlightMetrics: [
      { label: 'Formato', value: 'Vertical 9:16' },
      { label: 'Pré-carregamento', value: 'HLS Otimizado' }
    ]
  },
  {
    id: '646fa4c9-b3ad-4718-bc95-807881edb3bc',
    slug: 'arquitetura-motores-servicos',
    code: 'DME-09',
    title: 'DME — Arquitetura de Motores, Serviços e Inteligência',
    type: 'motor',
    state: 'decisao_aprovada',
    stateLabel: 'Decisão Aprovada (DME-Mestre)',
    dependsOn: ['Governança', 'Monetização'],
    singleSourceOfTruth: 'Contrato técnico dos motores sistêmicos, ciclo de vida, políticas de retry, Dead-Letter Queue (DLQ), Circuit Breaker e motor-ponte do GX IA EX.',
    revision: '08/10/2026',
    summary: 'Define a camada transversal de motores de backend. Perfis definem quem usa; módulos o que o usuário faz; motores como o sistema processa; governança quem acessa o resultado.',
    keyRules: [
      'Separação das camadas: Perfil → Módulo → Motor → Governança.',
      'Contrato formal de motor: entrada tipada, saída tipada, auditoria de execução e observabilidade.',
      'Resiliência obrigatória: implementação de Circuit Breaker (pausa automática em caso de anomalia de custos ou erros de API) e Dead-Letter Queue (DLQ) para eventos com falha.',
      'Motor-ponte interno do GX IA EX: abstrai a IA externa, preserva credenciais no backend e nunca expõe chaves ou seleção de modelos aos usuários na UI.'
    ],
    prohibitions: [
      'Proibido acesso direto da interface do cliente a provedores externos ou bancos de dados sem passar pelas regras do motor e da governança.',
      'Proibido motores sem limites de cota e proteção de custo.'
    ],
    sections: [
      {
        title: '1. Ciclo de Vida dos Motores',
        content: [
          'Estados: Conceito → Em Descoberta → Pronto para Validação → Decisão Aprovada → Em Construção → Ativo → Depreciado → Arquivado.',
          'Cada motor publica seus SLAs e tempos médios de resposta no painel de observabilidade técnica.'
        ]
      },
      {
        title: '2. Tolerância a Falhas & Circuit Breaker',
        content: [
          'Se um serviço downstream apresentar latência elevada ou taxa de erro > 5%, o Circuit Breaker abre e aciona degradação graciosa com cache local.'
        ]
      }
    ],
    highlightMetrics: [
      { label: 'Tolerância', value: 'Circuit Breaker + DLQ' },
      { label: 'Isolamento', value: 'Motor-Ponte Server-side' }
    ]
  },
  {
    id: '0c28838d-a6bd-46e5-844e-88b74619c667',
    slug: 'gx-analytics-engine',
    code: 'DME-10',
    title: 'DME — GX Analytics Engine',
    type: 'motor',
    state: 'decisao_aprovada',
    stateLabel: 'Em Arquitetura e Validação',
    dependsOn: ['Governança', 'Monetização', 'Perfil Consumidor'],
    singleSourceOfTruth: 'Classificação de métricas (observado, calculado, estimado, agregado), camadas de dados (brutos, agregados, publicados) e retenção de eventos.',
    revision: '23/09/2026',
    summary: 'Transforma telemetria operacional em inteligência para tomada de decisão de pastores, artistas e administração. Métricas segmentadas com isolamento estrito de dados.',
    keyRules: [
      'Camadas de dados: Bruto (eventos puros, retenção técnica controlada), Agregado (consolidações por dia/mês) e Publicado (visualizações nos painéis).',
      'Métricas por contexto: Cantores recebem audiência musical e alcance; Igrejas recebem frequência média de cultos e engajamento em avisos; Admin recebe integridade e infraestrutura.',
      'Parâmetro de teste: o prazo de 90 dias citado em rascunhos anteriores é estritamente experimental, a retenção definitiva segue a política da Governança.',
      'Números e métricas são sempre apresentados com figuras tabulares (tabular-nums).'
    ],
    prohibitions: [
      'Proibido cruzamento de dados analíticos privados entre igrejas concorrentes ou perfis sem consentimento mútuo.'
    ],
    sections: [
      {
        title: '1. Indicadores por Perfil',
        content: [
          'Cantor Independente: reproduções de canções, novos ouvintes, vídeos salvos.',
          'Cantor Profissional: mapa de calor geográfico de ouvintes para roteirização de turnês e riders.',
          'Igreja: engajamento em transmissões ao vivo, adesão a campanhas de oração, visualização da Bio.'
        ]
      }
    ],
    highlightMetrics: [
      { label: 'Camadas', value: 'Bruto / Agregado / Publicado' },
      { label: 'Precisão', value: 'Tabular Numerals' }
    ]
  },
  {
    id: 'e7505fa3-8cd6-48d2-a1fc-40a1d2b82207',
    slug: 'gx-engagement-booster-engine',
    code: 'DME-11',
    title: 'DME — GX Engagement & Booster Engine',
    type: 'motor',
    state: 'decisao_aprovada',
    stateLabel: 'Decisão Aprovada',
    dependsOn: ['Arquitetura de Motores', 'Governança', 'Monetização', 'GX Analytics Engine'],
    singleSourceOfTruth: 'Elegibilidade e processamento operacional de campanhas de impulsionamento interno, regras de entrega/frequência e proteção contra fadiga de notificação.',
    revision: '16/10/2026',
    summary: 'Acelerador de Distribuição Nativa dentro do Gospel X. Notificações in-app e push push nativo para avisos de culto, eventos ou lançamentos musicais, com blindagem anti-spam.',
    keyRules: [
      'Não é rede de publicidade externa: o impulsionamento ocorre exclusivamente dentro do ecossistema Gospel X.',
      'Canais de entrega: Central de Notificações In-App e Notificações Push nativas no celular.',
      'Proteção contra fadiga: algoritmo impõe limites estritos de frequência de notificações por usuário para evitar sobrecarga.',
      'Origem identificável: o remetente da notificação é sempre explicitamente indicado (nome e avatar da igreja ou cantor).'
    ],
    prohibitions: [
      'Proibido ao motor criar regras de cobrança ou tabelas de preços (responsabilidade exclusiva do DME de Monetização).',
      'Proibido disparo de pushes promocionais aleatórios para usuários sem relação prévia.'
    ],
    sections: [
      {
        title: '1. Tipos de Conteúdo Elegíveis',
        content: [
          'Culto ao vivo iniciando nos próximos 15 minutos.',
          'Conferência ou congresso de jovens da igreja com inscrições abertas.',
          'Lançamento de single/clipe oficial de cantor credenciado.'
        ]
      }
    ],
    highlightMetrics: [
      { label: 'Canais', value: 'In-App + Push Nativo' },
      { label: 'Proteção', value: 'Anti-Fadiga de Notificação' }
    ]
  },
  {
    id: '3e5e4cae-41fb-81db-9186-f31b68f2407b',
    slug: 'gx-orbital',
    code: 'DME-12',
    title: 'DME — GX Orbital · Revisão v1',
    type: 'transversal',
    state: 'decisao_aprovada',
    stateLabel: 'Decisão Aprovada + Arquitetura Estudada',
    dependsOn: [
      'Governança (§3, §8 e Navegação Global)',
      'DME — Vídeos Curtos (§6.3)',
      'DMEs de Perfil (destinos por contexto)',
      'GX Busca & Descoberta (§3, §18)',
      'GX IA EX (apenas se houver ponto de acesso aprovado)'
    ],
    singleSourceOfTruth: 'Comportamento, estados, geometria, gestos, 22 critérios de aceite e contrato mínimo dos itens do botão orbital GX ("Um Dedo, Um Centro").',
    revision: '14/11/2026 (Revisão v1 · Decisões 16/10 e 30/10 preservadas)',
    summary: 'Componente transversal de experiência e navegação contextual ("Um Dedo, Um Centro"): botão flutuante inferior central (56/64px) que abre carrossel orbital contínuo sem limite estrutural fixo (referência inicial 5 visíveis). Todo item selecionado fecha o anel antes da ação (sem keepOpen).',
    keyRules: [
      'Carrossel Orbital Contínuo (§2, §4.2, §14): Sem inércia física nem encaixe automático; segue o ângulo do dedo (Math.atan2, normalização ±π); limiar de 6 px para arraste (hasMoved) e lockout de 180 ms ao soltar.',
      'Geometria & Atenuação (§4.2, §4.3): Raio R = 86 px (Mobile) / 96 px (Desktop); alvo mínimo 44×44 px; conforto >= 48 px entre centros; posY > 25 px atenua para opacidade 0,45 e escala 0,9.',
      'Contrato Mínimo Burro (§10 CDS-09): { id, label, icon, action, badge?, isActive? }. Não calcula permissões, não guarda featureFlag/requiredPermission e nunca expõe destino inacessível (validação server-side).',
      'Busca Universal & Restrições (§3, §11 CDS-03, CDS-08): Item de busca abre Busca & Descoberta universal sem restringir por contexto; ações financeiras só no Painel Web Next.js, nunca no aplicativo mobile.',
      'Exceção Vídeos Curtos (§4.7): Mobile = toque rápido (próximo) / segurar 1–2 s (Orbital); Web = clique (próximo) / duplo clique (Orbital). Fundo captura 100% dos gestos quando aberto (CDS-05).'
    ],
    prohibitions: [
      'Proibido keepOpen no contrato inicial: todo item selecionado fecha o Orbital antes da ação.',
      'Proibido colocar curtir/comentar/seguir/compartilhar no anel fora de Vídeos Curtos (§3, §9).',
      'Proibido rotacionar por distância em pixels ou copiar código Pointer Events web para o app nativo React Native/Expo (§7, §9).',
      'Proibido expor ações financeiras no Orbital do aplicativo mobile (CDS-08) ou item Análises enquanto Analytics §17 estiver bloqueado (CDS-06).'
    ],
    sections: [
      {
        title: '1–4. Finalidade, Geometria (±π, 6px, 180ms), Estados & Vídeos Curtos',
        content: [
          'Estados oficiais (§5): Fechado → Abrindo → Aberto → Arrastando → Escolhendo → Fechando. Teclado Web (§4.6): Escape fecha; Seta Direita gira horário (+π/8) e Seta Esquerda anti-horário (-π/8).',
          'Conflito PD-01 (OBS-30d): distribuição uniforme (360°/total) limita a 11–12 itens; Opção A recomendada usa passo angular fixo (θ₀ = 36°) com renderização em janela visível circular.'
        ]
      },
      {
        title: '5–11. Plataformas, Contrato RadialMenuItem & Governança Canônica',
        content: [
          'Segue a cadeia canônica da Governança §3; o componente é único conceitualmente entre Mobile (React Native/Expo) e Web (Next.js). Classe de tamanho deve seguir espaço e interação reais (§7 CTP-05).',
          'Item GX IA EX deixou de ser garantido a todo perfil e depende de Governança, plano, flag e decisão em IA EX §14 (CDS-02).'
        ]
      },
      {
        title: '12–15. Validação em Aparelho, 22 Critérios de Aceite & Pendências',
        content: [
          'Protótipo obrigatório em 7 categorias de aparelho (§12 CTP-04) antes da produção. 22 critérios de aceite (§8, incluindo CTP-03 para gesture cancel, teclado virtual, landscape < 500px e modo sem desfoque).',
          'Pendências: PD-01 a PD-06 + PF-01 a PF-03 (Partes 4 e 5).'
        ]
      }
    ],
    highlightMetrics: [
      { label: 'Gesto & Lockout', value: '6 px · 180 ms · ±π' },
      { label: 'Raio R (Visíveis)', value: '86 / 96 px (5 ref.)' },
      { label: 'Critérios (§8)', value: '22 Verificáveis' }
    ]
  },
  {
    id: '3f3e4cae-41fb-8176-9275-d7ed5507b30f',
    slug: 'gx-ia-ex',
    code: 'DME-13',
    title: 'DME — GX IA EX — Inteligência Contextual · Revisão v1',
    type: 'motor',
    state: 'decisao_aprovada',
    stateLabel: 'Decisão Canônica Aprovada (14/11/2026)',
    dependsOn: [
      'Arquitetura de Motores (§12.1 e §13)',
      'Governança (§3 e §10)',
      'GX Analytics Engine (§16)',
      'Monetização (custos e cotas comerciais)'
    ],
    singleSourceOfTruth: 'Experiência GX IA EX, contexto funcional, limites de atuação e contrato funcional da inteligência. Não é fonte de contrato técnico da ponte (Motores), egress/auditoria (Governança §10), mensuração (Analytics) nem cotas (Monetização).',
    revision: '14/11/2026 (Revisão documental v1)',
    summary: 'Única inteligência central do Gospel X EX: Uma infraestrutura de inteligência, vários contextos. Regras-mãe: "Sabe ≠ Pode", "O produto funciona sem IA externa" (§2.1 CDS-02) e "Externo não é padrão. Contexto e autorização definem" (§21.3).',
    keyRules: [
      'Princípio Central (§2): CONTEXTO ENTRA → INTELIGÊNCIA RESPONDE → RESPOSTA SAI. SABE ≠ PODE: saber uma informação não concede autoridade para executar ação.',
      'Funciona Sem IA Externa (§2.1 CDS-02): Primeiro resolver sem IA (regra determinística ou dado interno autorizado). Não consultar a internet para o que já está no conhecimento interno.',
      'Governança Soberana no Contexto (§5 CDS-04): A funcionalidade propõe o contexto, mas a Governança classifica (público, privado, sensível, de terceiros) e autoriza o que pode sair pela ponte.',
      '4 Componentes (§7): 7.1 Coletor → 7.2 Montador → 7.3 Conector (ponte) → 7.4 Retorno/Apresentação (saída rotulada como gerada/sugerida com origem, mecanismo, versão e limitações — CDS-05).',
      'Degradação Segura, Retry & Circuit Breaker (§9 CDS-06): Distingue indisponibilidade de autorização insuficiente; retry máximo de 3 tentativas com backoff e idempotência → DLQ; Circuit Breaker (fechado, aberto, semiaberto).',
      'Isolamento & Autoridade (§11, §12 CDS-08, CDS-09): Credenciais só server-side; padrão é negar. IA pode apoiar triagem de denúncias (OBS-27), mas não pune, suspende nem remove conteúdo por conta própria.',
      'Observabilidade vs Auditoria (§13 CDS-10): Prompts e respostas completas não entram em métricas do Analytics (§16). O bloqueio do Analytics (OBS-25) não desativa a telemetria técnica da ponte.'
    ],
    prohibitions: [
      'Proibido criar API, chave ou contratação independente por tela ou funcionalidade (§6, §10).',
      'Proibido apresentar seletor de provedores ou pedir configuração de API ao usuário (§8, §14).',
      'Proibido acesso autônomo ao banco, múltiplos agentes, memória permanente universal ou pesquisa livre na internet (§16, §21).',
      'Proibido transformar resultado externo organizado pela IA em Perfil Igreja cadastrado ou entidade verificada (§21.4 CDS-13).'
    ],
    sections: [
      {
        title: '1–6. Finalidade, Sabe ≠ Pode, Sem IA Externa & Ficha Mínima (CTP-01)',
        content: [
          'Uma única ponte central atende todas as funcionalidades consumidoras. Toda nova funcionalidade que usar inteligência deve preencher a Ficha Mínima do DME Consumidor (§6.1 CTP-01) com 9 itens verificáveis.',
          'O produto determina quem é o usuário, quais dados entram e o que pode ser feito com o resultado. O histórico da interação é apenas o que a funcionalidade fornece na solicitação (retenção pendente em PD-01).'
        ]
      },
      {
        title: '7–13. Componentes da Ponte, Degradação, Segurança & Analytics',
        content: [
          'Coletor, Montador, Conector e Retorno/Apresentação executam o pipeline sem descobrir dados adicionais por conta própria. Em falha ou falta de autorização, aplica-se alternativa determinística e degradação segura.',
          'Segredos existem apenas server-side. Prompts completos são vedados nas métricas do Analytics, cabendo decisão sobre formato de auditoria sem texto integral (PD-03).'
        ]
      },
      {
        title: '14–22. Consumidores (CTP-02), Critérios de Conclusão (13) & Acesso Externo',
        content: [
          'Consumidores mapeados: GX Busca & Descoberta, Contexto de Gestão/Governança (aguardando finalidades PF-01), Apoio à triagem de denúncias (OBS-27) e GX Orbital (ponto de acesso em aberto PD-04).',
          'Regra arquitetural (§21.3): EXTERNO NÃO É PADRÃO. CONTEXTO E AUTORIZAÇÃO DEFINEM. Concluído quando atender aos 13 critérios verificáveis (§18).'
        ]
      }
    ],
    highlightMetrics: [
      { label: 'Axioma Central', value: 'Sabe ≠ Pode' },
      { label: 'Resiliência', value: '3 Retries · DLQ · CB' },
      { label: 'Pendências (§22)', value: '5 PD · 1 PF · 3 CTP' }
    ]
  },
  {
    id: 'ee04af88-aac7-4c3c-aa58-8451a147d5b9',
    slug: 'monetizacao-economia-estrategia',
    code: 'DME-14',
    title: 'DME — Monetização, Economia e Estratégia Empreendedora',
    type: 'economia',
    state: 'decisao_aprovada',
    stateLabel: 'Decisão Aprovada',
    dependsOn: ['Governança', 'Todos os DMEs de Perfil e Motores'],
    singleSourceOfTruth: 'Preços, planos comerciais, cotas, créditos, faturamento e contrato econômico da plataforma.',
    revision: '31/10/2026',
    summary: 'Estrutura comercial clara baseada em apenas dois níveis oficiais: Plano Básico (gratuito) e Plano Premium (único plano pago futuro). Gestão financeira restrita ao Web em Next.js com 2FA.',
    keyRules: [
      'Vocabulário Oficial: existem apenas dois planos — Plano Básico (gratuito) e Plano Premium (único plano pago). Não existem planos intermediários chamados "Free", "Pago Fidelidade" ou "Avançado".',
      'No Perfil Igreja, "recursos essenciais" e "recursos avançados" indicam capacidades do sistema, não planos adicionais.',
      'No Perfil Artista, Independente e Profissional são modelos operacionais com recursos modulados, todos no Meu Espaço Artístico.',
      'Gestão financeira exclusivamente no Web Next.js com autenticação em 2 fatores; proibido no aplicativo mobile.',
      'Sem migração compulsória: igrejas e artistas utilizam o plano básico com autonomia completa no lançamento.'
    ],
    prohibitions: [
      'Proibido inventar planos secundários não homologados.',
      'Proibido transações e dashboards de faturamento financeiro dentro do app móvel.'
    ],
    sections: [
      {
        title: '1. Modelo de Sustentabilidade Cristã',
        content: [
          'O ecossistema é desenhado para empoderar ministérios e artistas independentes sem onerar comunidades com custos abusivos.',
          'O Plano Básico entrega tudo o que uma igreja precisa para ter presença digital ativa e gerenciar seus membros.'
        ]
      }
    ],
    highlightMetrics: [
      { label: 'Planos', value: 'Básico (Grátis) + Premium' },
      { label: 'Gestão Financeira', value: 'Web Next.js + 2FA' }
    ]
  }
];

export const AMBIGUITY_OBS_RECORDS = [
  {
    code: 'OBS-01',
    topic: 'Vínculo Usuário ↔ Igreja vs Membro',
    resolution: 'APROVADO: Não existe Perfil Membro como entidade independente no Gospel X. A relação é exclusivamente uma entidade de vínculo relacional. A igreja pode usar "membro" como termo institucional.',
    status: 'Resolvido'
  },
  {
    code: 'OBS-02',
    topic: 'Múltiplos Vínculos Ativos',
    resolution: 'APROVADO: Usuários podem manter simultaneamente vínculos ativos com múltiplas igrejas. Cada vínculo opera em um contexto isolado de RLS e permissões.',
    status: 'Resolvido'
  },
  {
    code: 'OBS-03',
    topic: 'Seguir vs Criar Vínculo',
    resolution: 'APROVADO: Seguir uma igreja ou cantor é apenas assinatura voluntária de feed/conteúdo. Não cria solicitação nem vínculo formal institucional.',
    status: 'Resolvido'
  },
  {
    code: 'OBS-04',
    topic: 'Regra Mobile sem Dados Financeiros',
    resolution: 'APROVADO: Dados de faturamento, splits, repasses e contratos são expressamente proibidos em apps móveis (React Native/Expo). A gestão ocorre exclusivamente no Painel Administrativo Web em Next.js com 2FA.',
    status: 'Resolvido'
  },
  {
    code: 'OBS-05',
    topic: 'Infraestrutura de Vídeos Próprios',
    resolution: 'APROVADO E IMUTÁVEL: Bunny Stream para armazenamento, transcodificação e streaming; Supabase como backend oficial de metadados, permissões e RLS.',
    status: 'Imutável'
  },
  {
    code: 'OBS-06',
    topic: 'Vocabulário Oficial de Planos Comerciais',
    resolution: 'APROVADO: Apenas Plano Básico (gratuito) e Plano Premium (único plano pago). "Free", "Pago Fidelidade" ou "Avançado" foram eliminados.',
    status: 'Resolvido'
  },
  {
    code: 'OBS-07',
    topic: 'Motor-Ponte GX IA EX',
    resolution: 'APROVADO: GX IA EX utiliza motor-ponte interno server-side. Não exibe configuração de chaves nem dropdowns de fornecedor de IA na interface do usuário.',
    status: 'Resolvido'
  }
];

export const CANONICAL_AUTH_CHAIN_STEPS = [
  { step: 1, name: 'Pessoa', desc: 'Indivíduo físico soberano no mundo real.' },
  { step: 2, name: 'Conta Gospel X', desc: 'Identidade autenticada única (e-mail verificado / Google OAuth).' },
  { step: 3, name: 'Perfil', desc: 'Papel ativo selecionado no momento (Usuário Final, Cantor, Igreja).' },
  { step: 4, name: 'Vínculo', desc: 'Relação formal com uma igreja específica (ex: Comunidade Betel).' },
  { step: 5, name: 'Função / Cargo', desc: 'Papel atribuído pela igreja (ex: Líder de Ministério, Voluntário, Membro).' },
  { step: 6, name: 'Ministério / Depto', desc: 'Escopo departamental interno (ex: Louvor, Infantil, Diaconia).' },
  { step: 7, name: 'Unidade / Local', desc: 'Sede central ou Congregação regional.' },
  { step: 8, name: 'Recurso', desc: 'Entidade de dados (Escalas, Pedidos de Oração, Avisos, Finanças).' },
  { step: 9, name: 'Permissão', desc: 'Direito operacional concedido (Read, Write, Approve, Admin).' },
  { step: 10, name: 'Ação', desc: 'Operação solicitada (ex: `read:prayer_requests`).' },
  { step: 11, name: 'Escopo & RLS', desc: 'Filtro aplicado via Row Level Security no PostgreSQL.' },
  { step: 12, name: 'Dados Acessíveis', desc: 'Payload estritamente higienizado retornado ao cliente.' }
];

export const BUSCA_REVISION_CHANGES: RevisionChange[] = [
  { id: 'CDS-01', section: 'Ficha', tag: 'CDS', typeLabel: 'Correção segura', change: 'Estado reflete refinamentos de 08/10, 10/10, 16/10 e 31/10; dependências incluem GX IA EX e GX Vídeos', justification: 'A ficha só citava 08/10 e omitia DMEs relacionados', sources: 'Hub §14; OBS-12, 18 a 21' },
  { id: 'CDS-02', section: '§2', tag: 'CDS', typeLabel: 'Correção segura', change: '“QR” deixa de aparecer como porta direta genérica; QR de ingresso/vínculo fora do escopo', justification: 'Redação anterior contradizia decisão de não haver fluxo por QR nesta versão', sources: 'Hub §7; OBS-02, OBS-26' },
  { id: 'PF-01', section: '§2', tag: 'PF', typeLabel: 'Pendente de fonte', change: 'QR como atalho de compartilhamento não está especificado', justification: 'OBS-26 admite conceito, mas nenhum DME o define', sources: 'OBS-26' },
  { id: 'CDS-03', section: '§6', tag: 'CDS', typeLabel: 'Correção segura', change: 'Pesquisa externa da IA é capacidade da Busca nos termos do GX IA EX §21', justification: 'Fecha referência cruzada entre os dois DMEs', sources: 'IA EX §21; Busca §9' },
  { id: 'PD-01', section: '§6', tag: 'PD', typeLabel: 'Pendente de decisão', change: 'Governança ainda não autoriza o contexto de Busca para pesquisa externa', justification: 'IA EX §21 exige DME da funcionalidade + autorização da Governança', sources: 'IA EX §21; Governança §10' },
  { id: 'PF-02', section: '§6.1', tag: 'PF', typeLabel: 'Pendente de fonte', change: 'Não existem listas formais de propósito permitido e alto risco, apenas exemplos', justification: 'Sem lista explícita, a classificação não é testável em produção', sources: 'Busca §6.1' },
  { id: 'CTP-01', section: '§6.2', tag: 'CTP', typeLabel: 'Complementação proposta', change: 'Rate limiting e degradação para resultados internos em buscas de visitantes que acionam IA/externas', justification: 'Visitantes sem conta podem gerar custo e abuso operacional', sources: 'Governança §9.3; IA EX §10; Motores §13.3' },
  { id: 'PF-03', section: '§7', tag: 'PF', typeLabel: 'Pendente de fonte', change: 'Observador de Uso e Segurança ainda não consta no texto da Governança nem do Hub', justification: 'OBS-21 cita alinhamento, mas Governança precisa registrar critérios e limiares', sources: 'OBS-21; Governança; Hub' },
  { id: 'PF-04', section: '§1', tag: 'PF', typeLabel: 'Pendente de fonte', change: 'Composição do Catálogo Interno e objetos “evento, ministério, tema”', justification: 'Só perfis e vídeos próprios têm fonte; os filtros previstos são três', sources: 'Busca §1, §21; GX Vídeos §5' },
  { id: 'PF-05', section: '§9', tag: 'PF', typeLabel: 'Pendente de fonte', change: 'Cotas e custos das fontes externas (YouTube Data API e serviços de localização)', justification: 'Necessário levantamento técnico antes da integração em código', sources: 'Busca §9, §17' },
  { id: 'CDS-04', section: '§18, §20', tag: 'CDS', typeLabel: 'Correção segura', change: 'Identidade de quem busca é a Conta Gospel X ou o Visitante', justification: '“Usuário Final” excluía visitante, autorizado pela OBS-18 a pesquisar', sources: 'OBS-18; Busca §3; Hub §14' },
  { id: 'CDS-05', section: '§11', tag: 'CDS', typeLabel: 'Correção segura', change: 'Não contornar publicidade vale para YouTube; vídeos próprios têm anúncios desativados', justification: 'Concilia regras de player externo vs Bunny Stream próprio', sources: 'Busca §11; GX Vídeos §7' },
  { id: 'CDS-06', section: '§13', tag: 'CDS', typeLabel: 'Correção segura', change: 'Termo de busca tratado como dado potencialmente pessoal; pseudonimização e consentimento', justification: 'Termos de busca podem revelar nomes ou dados sensíveis', sources: 'Analytics §4, §15.4; Governança §9.2' },
  { id: 'PD-02', section: '§14', tag: 'PD', typeLabel: 'Pendente de decisão', change: 'Analytics estratégico da gestão × bloqueio total do Analytics (§17)', justification: '§14 depende de dados agregados para parcerias, mas §17 diz “sem exceção”', sources: 'Analytics §2, §17; OBS-25' },
  { id: 'CDS-07', section: '§16', tag: 'CDS', typeLabel: 'Correção segura', change: 'Nota explícita de que GX Ranking Intelligence está descontinuado', justification: 'Evita implementar regras de documento descontinuado', sources: 'Hub (índice)' },
  { id: 'CDS-08', section: '§18', tag: 'CDS', typeLabel: 'Correção segura', change: 'Item de busca do GX Orbital abre a Busca universal', justification: 'Orbital §3 citava busca restrita; corrigido para porta universal', sources: 'Orbital §3; Busca §5; Governança' },
  { id: 'CDS-09', section: '§20', tag: 'CDS', typeLabel: 'Correção segura', change: 'Estado padronizado na escala única do Hub (§14)', justification: 'Consistência documental entre DMEs', sources: 'Hub §14' },
  { id: 'CDS-10', section: '§22', tag: 'CDS', typeLabel: 'Correção segura', change: 'Inclusão da seção 22 de pendências abertas do DME', justification: 'Padrão estrutural das demais revisões', sources: 'Hub §14' }
];

export const BUSCA_PENDING_DECISIONS: PendingDecision[] = [
  {
    id: 'PD-01',
    tag: 'PD',
    title: 'Autorizar pesquisa externa assistida por IA na Busca',
    description: 'Registrar na Governança que a Busca & Descoberta é contexto autorizado para pesquisa externa via ponte do GX IA EX, definindo o limite exato do que pode sair.',
    recommendation: 'Autorizar enviando apenas o termo de busca e a classe de intenção, sem dados da conta, do vínculo ou do perfil.',
    options: [
      'Aprovar envio mínimo (termo + intenção, sem dados pessoais)',
      'Manter bloqueado até revisão geral da Governança'
    ]
  },
  {
    id: 'PD-02',
    tag: 'PD',
    title: 'Analytics estratégico da gestão × bloqueio total',
    description: 'As seções 14 e 15 da Busca usam dados agregados de demanda para parcerias/convites, mas o Analytics §17 bloqueia acesso “sem exceção”.',
    recommendation: 'B) Liberar somente para a gestão da plataforma, com dados agregados, mantendo bloqueados os demais perfis.',
    options: [
      'A) Permanece bloqueado junto com todo o Analytics',
      'B) Liberar apenas para a gestão da plataforma (agregado)'
    ]
  },
  {
    id: 'PF-01',
    tag: 'PF',
    title: 'QR Code como atalho de compartilhamento',
    description: 'QR para ingresso/vínculo já está fora do escopo (OBS-02). Resta decidir se haverá QR apenas como atalho visual de link compartilhado.',
    recommendation: 'Não construir no lançamento; links compartilhados cobrem a necessidade.',
    options: [
      'Não construir no lançamento (usar links compartilhados)',
      'Especificar em revisão futura de UX'
    ]
  },
  {
    id: 'PF-02',
    tag: 'PF',
    title: 'Listas formais de propósito permitido e de alto risco',
    description: 'A seção 6.1 traz exemplos, mas sem lista formal de categorias permitidas e proibidas o classificador não é testável.',
    recommendation: 'Preparar lista inicial na revisão da Governança para aprovação formal do proprietário.',
    options: [
      'Delegar rascunho inicial para revisão na Governança',
      'Definir taxonomia fixa diretamente neste DME'
    ]
  },
  {
    id: 'PF-03',
    tag: 'PF',
    title: 'Especificação do Observador de Uso e Segurança',
    description: 'Definir campos observados, limiares numéricos, retenção e ações educativas autorizadas na Governança.',
    recommendation: 'Tratar na revisão do DME — Governança em alinhamento com Analytics Engine.',
    options: [
      'Especificar na próxima revisão do DME — Governança',
      'Manter apenas registro passivo sem ações automáticas'
    ]
  },
  {
    id: 'PF-04',
    tag: 'PF',
    title: 'Composição do Catálogo Interno',
    description: 'Definir o escopo exato do que compõe o Catálogo Interno além de perfis de Igreja, perfis de Artista e vídeos próprios Bunny Stream.',
    recommendation: '(i) Perfis de Igreja, Artista e vídeos próprios no lançamento. Confirmar se cache de YouTube compõe o catálogo.',
    options: [
      '(i) Perfis de Igreja/Artista + vídeos próprios (Lançamento)',
      '(ii) Incluir curadoria selecionada do YouTube em cache',
      '(iii) Incluir eventos e ministérios como objetos pesquisáveis'
    ]
  },
  {
    id: 'PF-05',
    tag: 'PF',
    title: 'Cotas e custos das fontes externas',
    description: 'Levantar limites de cota da API oficial do YouTube e serviços de localização antes da integração em código.',
    recommendation: 'Incluir no plano de auditoria técnica e prever Circuit Breaker de custo.',
    options: [
      'Auditoria técnica + Circuit Breaker de custo obrigatório',
      'Usar apenas cache pré-indexado no lançamento'
    ]
  }
];

export const INTERNAL_CATALOG_ITEMS: SearchResultItem[] = [
  {
    id: 'int-1',
    title: 'Primeira Igreja Batista da Aliança',
    subtitle: 'Igreja Cadastrada · Barra da Tijuca, RJ',
    creator: 'Igreja Batista da Aliança',
    filterGroup: 'igrejas',
    subtype: 'perfil_igreja',
    origin: 'interno_cadastro',
    originLabel: 'Catálogo Interno Gospel X · Perfil Igreja',
    location: 'Av. das Américas, 4.500 · Rio de Janeiro, RJ',
    verifiedInGospelX: true,
    description: 'Cultos presenciais e ao vivo aos domingos (10h e 19h) e quartas (19h30). Ministério infantil, jovens e louvor.',
    keywords: ['aliança', 'batista', 'igreja', 'rio', 'barra', 'culto', 'comunidade']
  },
  {
    id: 'int-2',
    title: 'Comunidade Cristã Nova Aliança',
    subtitle: 'Igreja Cadastrada · Niterói, RJ',
    creator: 'Comunidade Nova Aliança',
    filterGroup: 'igrejas',
    subtype: 'perfil_igreja',
    origin: 'interno_cadastro',
    originLabel: 'Catálogo Interno Gospel X · Perfil Igreja',
    location: 'Rua Moreira César, 210 · Niterói, RJ',
    verifiedInGospelX: true,
    description: 'Comunidade acolhedora focada no ensino expositivo das Escrituras e discipulado em pequenos grupos.',
    keywords: ['aliança', 'nova', 'igreja', 'niterói', 'comunidade', 'cristã']
  },
  {
    id: 'int-3',
    title: 'Graça Inabalável (Sessão Acústica)',
    subtitle: 'Música · Davi Albuquerque (Cantor Independente)',
    creator: 'Davi Albuquerque',
    filterGroup: 'musicas',
    subtype: 'musica',
    origin: 'interno_bunny',
    originLabel: 'Catálogo Interno · Bunny Stream HLS',
    duration: '04:20',
    verifiedInGospelX: true,
    description: 'Canção autoral de adoração acústica hospedada no Bunny Stream com anúncios de terceiros desativados (§11 CDS-05).',
    keywords: ['graça', 'inabalável', 'davi', 'albuquerque', 'música', 'louvor', 'adoraçao', 'acústica']
  },
  {
    id: 'int-4',
    title: 'Salmo 23 — O Bom Pastor (Ao Vivo na Aliança)',
    subtitle: 'Música · Ministério de Louvor Aliança',
    creator: 'Ministério Aliança',
    filterGroup: 'musicas',
    subtype: 'musica',
    origin: 'interno_bunny',
    originLabel: 'Catálogo Interno · Bunny Stream HLS',
    duration: '06:12',
    verifiedInGospelX: true,
    description: 'Registro congregacional oficial em alta definição sem interrupções publicitárias.',
    keywords: ['salmo', 'pastor', 'aliança', 'louvor', 'música', 'congregacional', 'graça']
  },
  {
    id: 'int-5',
    title: 'O Fundamento da Rocha Inabalável',
    subtitle: 'Pregação · Pastor Geraldo Souza',
    creator: 'Primeira Igreja Batista da Aliança',
    filterGroup: 'pregacoes',
    subtype: 'pregacao',
    origin: 'interno_bunny',
    originLabel: 'Catálogo Interno · Bunny Stream HLS',
    duration: '48:15',
    verifiedInGospelX: true,
    description: 'Exposição bíblica em Mateus 7 sobre edificar a vida e a família sobre a Palavra de Deus.',
    keywords: ['pregação', 'fundamento', 'rocha', 'aliança', 'geraldo', 'mateus', 'graça', 'culto']
  },
  {
    id: 'int-6',
    title: 'Oração Gravada pela Restauração das Famílias',
    subtitle: 'Oração Gravada (Pesquisável por conteúdo · §21)',
    creator: 'Pastor Geraldo Souza',
    filterGroup: 'pregacoes',
    subtype: 'oracao_gravada',
    origin: 'interno_bunny',
    originLabel: 'Catálogo Interno · Bunny Stream HLS',
    duration: '05:40',
    verifiedInGospelX: true,
    description: 'Ministração devocional gravada em áudio e vídeo. Nota (§21): oração gravada é buscável no catálogo sem filtro independente; pedidos pessoais vão à igreja vinculada.',
    keywords: ['oração', 'família', 'restauração', 'devocional', 'gravada', 'pregação']
  },
  {
    id: 'int-7',
    title: 'Testemunho: De Volta à Casa do Pai',
    subtitle: 'Testemunho · Comunidade Nova Aliança',
    creator: 'Comunidade Nova Aliança',
    filterGroup: 'pregacoes',
    subtype: 'testemunho',
    origin: 'interno_bunny',
    originLabel: 'Catálogo Interno · Bunny Stream HLS',
    duration: '09:18',
    verifiedInGospelX: true,
    description: 'Relato real de reconciliação e fé compartilhado durante o culto de celebração.',
    keywords: ['testemunho', 'aliança', 'fé', 'reconciliação', 'pregação']
  },
  {
    id: 'int-8',
    title: 'Hino 15 — Conversão (Versão Violão e Voz)',
    subtitle: 'Música · Davi Albuquerque',
    creator: 'Davi Albuquerque',
    filterGroup: 'musicas',
    subtype: 'musica',
    origin: 'interno_bunny',
    originLabel: 'Catálogo Interno · Bunny Stream HLS',
    duration: '03:54',
    verifiedInGospelX: true,
    description: 'Releitura acústica de hino clássico cristão no catálogo próprio Gospel X.',
    keywords: ['harpa', 'cristã', 'hino', 'conversão', 'davi', 'música', 'louvor']
  }
];

export const EXTERNAL_FALLBACK_ITEMS: SearchResultItem[] = [
  {
    id: 'ext-1',
    title: 'Igreja Batista de São Leopoldo (Centro)',
    subtitle: 'Descoberta Externa (Modo Espelho §9.1 · Não Cadastrada)',
    creator: 'Fonte Web Institucional / Localização',
    filterGroup: 'igrejas',
    subtype: 'espelho_igreja',
    origin: 'externo_web_espelho',
    originLabel: 'Fonte Externa Web / Localização',
    consultedAt: '15/11/2026',
    location: 'São Leopoldo, RS (Endereço público consultado na web)',
    verifiedInGospelX: false,
    description: 'Resultado organizado em Modo Espelho (§9.1). Esta congregação ainda não possui Perfil Igreja cadastrado no Gospel X e não recebeu perfil fantasma (§15).',
    keywords: ['são leopoldo', 'leopoldo', 'batista', 'igreja', 'rs'],
    externalUrl: 'https://exemplo-institucional.org.br/pib-saoleopoldo'
  },
  {
    id: 'ext-2',
    title: 'Segunda Igreja Batista em São Leopoldo — Scharlau',
    subtitle: 'Descoberta Externa (Modo Espelho §9.1 · Não Cadastrada)',
    creator: 'Fonte Web / Diretório de Localização',
    filterGroup: 'igrejas',
    subtype: 'espelho_igreja',
    origin: 'externo_web_espelho',
    originLabel: 'Fonte Externa Web / Localização',
    consultedAt: '15/11/2026',
    location: 'Bairro Scharlau, São Leopoldo, RS',
    verifiedInGospelX: false,
    description: 'Informação pública não confirmada oficialmente pela igreja no Gospel X. Nunca usa YouTube para localizar endereços de igrejas (§21).',
    keywords: ['são leopoldo', 'leopoldo', 'batista', 'igreja', 'scharlau'],
    externalUrl: 'https://exemplo-diretorio.org.br/sib-scharlau'
  },
  {
    id: 'ext-3',
    title: 'Harpa Cristã Completa — Coletânea Clássica (Áudio Oficial)',
    subtitle: 'Tube Gospel · Player Oficial YouTube',
    creator: 'Canal Oficial Hinário Cristão (YouTube)',
    filterGroup: 'musicas',
    subtype: 'musica',
    origin: 'externo_tube_gospel',
    originLabel: 'Tube Gospel · YouTube Oficial',
    consultedAt: '15/11/2026',
    duration: '52:10',
    verifiedInGospelX: false,
    description: 'Complemento externo do Tube Gospel exibido após o Catálogo Interno. Utiliza o player oficial do YouTube preservando anúncios e atribuições (§11).',
    keywords: ['harpa', 'cristã', 'hino', 'louvor', 'música', 'clássica'],
    externalUrl: 'https://www.youtube.com'
  },
  {
    id: 'ext-4',
    title: 'Alvo Mais que a Neve (Harpa Cristã 39) — Coral Clássico',
    subtitle: 'Tube Gospel · Player Oficial YouTube',
    creator: 'Acervo Coral Evangélico (YouTube)',
    filterGroup: 'musicas',
    subtype: 'musica',
    origin: 'externo_tube_gospel',
    originLabel: 'Tube Gospel · YouTube Oficial',
    consultedAt: '15/11/2026',
    duration: '04:45',
    verifiedInGospelX: false,
    description: 'Complemento externo curado pelo Tube Gospel quando o catálogo interno oferece pouca variedade para o termo pesquisado.',
    keywords: ['harpa', 'cristã', 'alvo', 'neve', 'música', 'coral'],
    externalUrl: 'https://www.youtube.com'
  },
  {
    id: 'ext-5',
    title: 'Série Romanos — A Justiça pela Fé (Exposição Bíblica)',
    subtitle: 'Tube Gospel · Player Oficial YouTube',
    creator: 'Ministério Palavra Viva (YouTube)',
    filterGroup: 'pregacoes',
    subtype: 'pregacao',
    origin: 'externo_tube_gospel',
    originLabel: 'Tube Gospel · YouTube Oficial',
    consultedAt: '15/11/2026',
    duration: '41:22',
    verifiedInGospelX: false,
    description: 'Pregação externa complementar identificada via Tube Gospel após resultados do catálogo interno.',
    keywords: ['romanos', 'pregação', 'estudo', 'fé', 'justiça', 'bíblia'],
    externalUrl: 'https://www.youtube.com'
  },
  {
    id: 'ext-6',
    title: 'Oração da Manhã — Salmo 91 (Ministração Oficial)',
    subtitle: 'Tube Gospel · Player Oficial YouTube',
    creator: 'Canal Devocional Cristão (YouTube)',
    filterGroup: 'pregacoes',
    subtype: 'oracao_gravada',
    origin: 'externo_tube_gospel',
    originLabel: 'Tube Gospel · YouTube Oficial',
    consultedAt: '15/11/2026',
    duration: '08:15',
    verifiedInGospelX: false,
    description: 'Oração gravada externa exibida como complemento na categoria geral/pregações (sem criar filtro Orações).',
    keywords: ['oração', 'salmo', 'família', 'manhã', 'devocional'],
    externalUrl: 'https://www.youtube.com'
  }
];

export const IA_EX_REVISION_CHANGES: RevisionChange[] = [
  { id: 'CDS-01', section: 'Ficha', tag: 'CDS', typeLabel: 'Correção segura', change: 'Estado na escala do Hub; “depende de” e “não é fonte de” explícitos', justification: 'A ficha deve dizer quem é dono de cada regra', sources: 'Hub §14' },
  { id: 'CDS-02', section: '§2.1', tag: 'CDS', typeLabel: 'Correção segura', change: 'Inclui “o produto funciona sem IA externa” e “primeiro resolver sem IA”', justification: 'Regras canônicas já existentes em outros DMEs, ausentes aqui', sources: 'Hub §13; Motores §13.4' },
  { id: 'CDS-03', section: '§3, §7', tag: 'CDS', typeLabel: 'Correção segura', change: 'Separa os donos: Motores (ponte), Governança §10 (autorização/egress/auditoria), Analytics §16, Monetização', justification: 'Evita duas versões da mesma regra sobre o contrato da ponte', sources: 'Hub §14; Governança §10; Motores §13; Analytics §16' },
  { id: 'CDS-04', section: '§5', tag: 'CDS', typeLabel: 'Correção segura', change: 'A funcionalidade propõe o contexto; a Governança classifica e autoriza o que pode sair', justification: 'O original atribuía à funcionalidade a decisão de envio, contrariando Governança §10.1–10.2', sources: 'Governança §10.1, §10.2; Hub §9; Motores §13.6' },
  { id: 'PD-01', section: '§5', tag: 'PD', typeLabel: 'Pendente de decisão', change: 'Sinaliza que a retenção do histórico de conversa não está definida', justification: '§5 inclui histórico, §16 exclui memória permanente e Governança §9.2 exige prazo', sources: 'IA EX §5, §16; Governança §9.2' },
  { id: 'CTP-01', section: '§6.1', tag: 'CTP', typeLabel: 'Complementação proposta', change: 'Ficha mínima do DME consumidor (9 itens verificáveis)', justification: 'Torna a regra do §6 verificável antes do desenvolvimento', sources: 'IA EX §15, §21; Governança §10; Motores §5, §13' },
  { id: 'CDS-05', section: '§7.4', tag: 'CDS', typeLabel: 'Correção segura', change: 'Saída identificada como gerada ou sugerida, com origem, mecanismo e versão', justification: 'Exigido em Governança §10.4 e Motores §13.4, ausente anteriormente', sources: 'Governança §10.4; Motores §13.4' },
  { id: 'CDS-06', section: '§9', tag: 'CDS', typeLabel: 'Correção segura', change: 'Distingue indisponibilidade de falta de autorização; 3 retries, backoff, DLQ, Circuit Breaker e fallback determinístico', justification: 'O original citava “evitar repetição infinita” sem parâmetro e tratava só indisponibilidade', sources: 'Motores §12.1, §13.2, §13.4' },
  { id: 'CDS-07', section: '§10', tag: 'CDS', typeLabel: 'Correção segura', change: 'Custo externo passa por política, autorização, cota e Circuit Breaker; sem cobrança por IA', justification: 'Alinhado ao motor de arquitetura e bloqueio comercial do Analytics §17', sources: 'Motores §13.3; Analytics §17' },
  { id: 'PD-02', section: '§10, §19.12', tag: 'PD', typeLabel: 'Pendente de decisão', change: 'Marca em aberto o limite de uso por usuário', justification: 'Princípio 12 (“sem limitar experimentação”) convive sem definição com cota de Motores §13.3', sources: 'IA EX §19.12; Motores §13.3; Governança §9.3' },
  { id: 'CDS-08', section: '§11', tag: 'CDS', typeLabel: 'Correção segura', change: 'Segredos só server-side; padrão é negar; RLS e egress válidos em todas as etapas', justification: 'Conformidade com Governança §10.3 e §10.4', sources: 'Governança §10.3, §10.4' },
  { id: 'CDS-09', section: '§12', tag: 'CDS', typeLabel: 'Correção segura', change: 'A IA não aplica punições nem remove conteúdo; pode apoiar triagem de denúncias', justification: 'Decisão do proprietário sobre moderação humana (OBS-27)', sources: 'OBS-27; Busca §19' },
  { id: 'CDS-10', section: '§13', tag: 'CDS', typeLabel: 'Correção segura', change: 'Prompts e respostas fora das métricas; bloqueio do Analytics não elimina telemetria técnica', justification: 'Já definido em Analytics §16–17 e OBS-25', sources: 'Analytics §16, §17; OBS-25' },
  { id: 'PD-03', section: '§13', tag: 'PD', typeLabel: 'Pendente de decisão', change: 'Conflito entre “prompts auditáveis” (Governança §10.4) e “prompts fora de métricas” (Analytics §16)', justification: 'Auditoria × métrica exigem definição de como auditar sem guardar texto integral', sources: 'Governança §10.4; Analytics §16, §17' },
  { id: 'PD-04', section: '§14', tag: 'PD', typeLabel: 'Pendente de decisão', change: 'Ponto de acesso do usuário ao GX IA EX na interface', justification: 'O Orbital pressupõe um item global, mas este DME ainda não define entrada global', sources: 'Orbital §3' },
  { id: 'CDS-11', section: '§15', tag: 'CDS', typeLabel: 'Correção segura', change: 'Exemplo atualizado de “Tube Gospel” para “GX Busca & Descoberta (inclui Tube Gospel)”', justification: 'Tube Gospel agora é fonte especializada dentro da Busca', sources: 'Busca §1, §6, §9; Hub §14' },
  { id: 'CTP-02', section: '§15', tag: 'CTP', typeLabel: 'Complementação proposta', change: 'Tabela consolidada de consumidores identificados na documentação atual', justification: 'Reúne referências espalhadas em Busca, OBS-27, IA EX §21.2 e Orbital §3', sources: 'Busca; OBS-27; Orbital §3' },
  { id: 'CTP-03', section: '§18', tag: 'CTP', typeLabel: 'Complementação proposta', change: 'Critérios verificáveis 9 a 13 de conclusão do motor', justification: 'Motores §13.6 exige testes de isolamento, rotulagem e ausência de segredos antes de construir', sources: 'Governança §10; Motores §13.6; Analytics §16' },
  { id: 'CDS-12', section: '§19.14, §20, §22', tag: 'CDS', typeLabel: 'Correção segura', change: 'Princípio 14, estado na escala do Hub e seção 22 de pendências', justification: 'Padronização estrutural com Hub §14 e demais revisões', sources: 'Hub §14' },
  { id: 'CDS-13', section: '§21.1, §21.4', tag: 'CDS', typeLabel: 'Correção segura', change: 'Exemplo atualizado para Busca; resultado externo nunca vira entidade Gospel X', justification: 'Coerência com Busca §6.1, §9, §10 e OBS-19', sources: 'Busca §6.1, §9, §10, §11, §21; OBS-19' },
  { id: 'PF-01', section: '§21.2', tag: 'PF', typeLabel: 'Pendente de fonte', change: 'Contexto de Gestão/Governança sem finalidades concretas documentadas', justification: 'O próprio texto exige finalidade definida para liberar pesquisa externa administrativa', sources: 'IA EX §21.2' },
  { id: 'PD-05', section: '§8', tag: 'PD', typeLabel: 'Pendente de decisão', change: 'Definição formal de provedor, modelo e custo-teto mensal', justification: 'Tratados como decisão futura em IA EX §14 e Motores §13.5', sources: 'IA EX §14; Motores §13.5' }
];

export const IA_EX_PENDING_DECISIONS: PendingDecision[] = [
  {
    id: 'PD-01',
    tag: 'PD',
    title: 'Retenção do histórico de conversa',
    description: '§5 inclui histórico no contexto, §16 exclui memória permanente universal e Governança §9.2 exige finalidade e prazo por categoria.',
    recommendation: 'A) Sem retenção além da solicitação no lançamento, coerente com minimização e exclusão de memória permanente universal.',
    options: [
      'A) Sem retenção além da solicitação (funcionalidade reenvia se precisar)',
      'B) Retenção limitada por funcionalidade com finalidade e prazo (Governança §9.2)'
    ]
  },
  {
    id: 'PD-02',
    tag: 'PD',
    title: 'Limite de uso por usuário para o GX IA EX',
    description: 'O princípio 12 busca não limitar a experimentação, mas Motores §13.3 exige cota e proteção contra abuso. Quando o Circuit Breaker abre por custo, afeta todos.',
    recommendation: 'A) Sem limite individual por usuário no lançamento, mantendo rate limiting e Circuit Breaker, com revisão após medir consumo.',
    options: [
      'A) Sem limite por usuário no lançamento (apenas rate limit e Circuit Breaker)',
      'B) Limite diário fixo por usuário (cota individual)'
    ]
  },
  {
    id: 'PD-03',
    tag: 'PD',
    title: 'Auditoria de prompts sem guardar texto integral',
    description: 'Governança §10.4 exige auditabilidade de prompts/contexto, enquanto Analytics §16 proíbe prompts e respostas completas em métricas.',
    recommendation: 'A) Guardar metadados, classificação dos dados e referência/hash do contexto sem texto integral; B apenas para investigação com base legal.',
    options: [
      'A) Guardar metadados, classificação e hash do contexto (sem texto integral)',
      'B) Guardar texto integral em cofre de auditoria com acesso restrito e prazo curto'
    ]
  },
  {
    id: 'PD-04',
    tag: 'PD',
    title: 'Ponto de acesso do usuário ao GX IA EX na interface',
    description: 'GX Orbital §3 cita um item global “se e quando existir e for autorizado”, mas este DME ainda não define ponto de entrada global.',
    recommendation: 'C) Somente dentro das funcionalidades consumidoras no início, por coerência com “uma infraestrutura, vários contextos” e controle de custo.',
    options: [
      'A) Item global do GX Orbital',
      'B) Entrada própria dedicada na interface',
      'C) Somente dentro das funcionalidades consumidoras (sem entrada global inicial)'
    ]
  },
  {
    id: 'PD-05',
    tag: 'PD',
    title: 'Provedor, modelo e custo-teto mensal',
    description: 'Provedor nomeado, modelo, avaliação de privacidade e teto mensal ainda não estão autorizados para execução.',
    recommendation: 'Não ligar nenhum provedor real até deliberação formal; o DME e a arquitetura operam com adaptador simulado.',
    options: [
      'Manter adaptador simulado até aprovação formal de provedor e teto de custo',
      'Iniciar avaliação de provedor homologado para ADR técnica'
    ]
  },
  {
    id: 'PF-01',
    tag: 'PF',
    title: 'Finalidades concretas do Contexto de Gestão (§21.2)',
    description: 'Pesquisa externa de apoio administrativo exige finalidade definida; nenhuma finalidade concreta está documentada até o momento.',
    recommendation: 'Bloquear implementação desta capacidade até que a administração defina finalidades explícitas.',
    options: [
      'Manter bloqueado até definição formal de finalidades de gestão',
      'Documentar finalidades administrativas em nova revisão da Governança'
    ]
  }
];

export const IA_EX_CONSUMERS_TABLE = [
  {
    consumer: 'GX Busca & Descoberta (inclui Tube Gospel)',
    usage: 'IA auxilia a classificar intenção; organiza descoberta externa',
    source: 'Busca §6, §9, §21; IA EX §21',
    status: 'Documentado'
  },
  {
    consumer: 'Contexto de Gestão / Governança',
    usage: 'Pesquisa externa de apoio à administração do ecossistema',
    source: 'IA EX §21.2',
    status: 'Finalidades não definidas (PF-01)'
  },
  {
    consumer: 'Apoio à Triagem de Denúncias',
    usage: 'Organização, classificação e prioridade; decisão permanece humana',
    source: 'OBS-27; Busca §19',
    status: 'Decisão aprovada; Governança §11 pendente'
  },
  {
    consumer: 'GX Orbital',
    usage: 'Não é consumidor; pode oferecer o ponto de acesso global se autorizado',
    source: 'Orbital §3; IA EX §14',
    status: 'Em aberto (PD-04)'
  }
];

export const IA_EX_COMPLETION_CRITERIA = [
  { id: 1, text: 'Funcionalidade prepara seu próprio contexto mínimo autorizado', tag: 'Base' },
  { id: 2, text: 'Contexto enviado exclusivamente ao motor central GX IA EX', tag: 'Base' },
  { id: 3, text: 'Motor encaminha pela ponte interna autorizada sem expor provedor', tag: 'Base' },
  { id: 4, text: 'Recebe resposta estruturada pela conexão controlada', tag: 'Base' },
  { id: 5, text: 'Devolve resultado à funcionalidade consumidora', tag: 'Base' },
  { id: 6, text: 'Funcionalidade controla apresentação e ação autorizada ao usuário', tag: 'Base' },
  { id: 7, text: 'Registra sinais técnicos operacionais no GX Analytics Engine', tag: 'Base' },
  { id: 8, text: 'Aplica degradação segura quando a conexão estiver indisponível', tag: 'Base' },
  { id: 9, text: 'Com classificação/autorização insuficientes, nega externo e aplica fallback', tag: 'CTP-03' },
  { id: 10, text: 'Saída chega identificada como gerada ou sugerida (origem/versão)', tag: 'CTP-03' },
  { id: 11, text: 'Nenhuma credencial da ponte existe no cliente, logs ou banco em texto aberto', tag: 'CTP-03' },
  { id: 12, text: 'Testes garantem isolamento: sem dados de outro usuário, igreja ou escopo', tag: 'CTP-03' },
  { id: 13, text: 'Nenhum prompt ou resposta completa aparece em métricas do Analytics', tag: 'CTP-03' }
];

export * from './dmes_orbital_videos';

