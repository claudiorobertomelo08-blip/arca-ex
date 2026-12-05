import { PendingDecision, RevisionChange } from '../types/gospel_ex';

export const ORBITAL_REVISION_CHANGES: RevisionChange[] = [
  { id: 'CDS-01', section: 'Ficha', tag: 'CDS', typeLabel: 'Correção segura', change: 'Estado, datas (31/10) e dependências atualizados na escala do Hub', justification: 'A ficha citava revisão de 24/09 apesar das decisões de 16/10 e 30/10 já presentes', sources: 'Hub §14; Orbital §14; OBS-09, OBS-37' },
  { id: 'CDS-02', section: '§3', tag: 'CDS', typeLabel: 'Correção segura', change: 'Item de IA passa a depender de Governança, plano, feature flag e ponto de acesso aprovado', justification: 'Conflitava com Governança §3/§10; IA EX §14 não define o ponto de acesso', sources: 'Governança §3, §10; IA EX §14' },
  { id: 'CDS-03', section: '§3, §11', tag: 'CDS', typeLabel: 'Correção segura', change: 'Busca do anel é porta da Busca & Descoberta universal; badges seguem privacidade da origem', justification: '“Busca dentro do contexto” era ambíguo e contrariava Busca §5', sources: 'Busca §2, §5, §18; Governança' },
  { id: 'CTP-01', section: '§4.1', tag: 'CTP', typeLabel: 'Complementação proposta', change: 'Fórmula proposta: borda inferior = max(safeArea, gestos) + 16 px', justification: 'O texto afirmava que 16 px não bastam, sem explicitar fórmula', sources: 'Orbital §4.1; Consolidação técnica' },
  { id: 'PF-01', section: '§4.1, §4.2', tag: 'PF', typeLabel: 'Pendente de fonte', change: 'Inconsistência sobre metade inferior fora da tela e centralização com 1–5 itens indefinida', justification: 'Depende da distância real à borda medida em aparelho', sources: 'Orbital §4.1, §4.3' },
  { id: 'PD-01', section: '§4.2, §8 (12)', tag: 'PD', typeLabel: 'Pendente de decisão', change: 'Conflito entre distribuição uniforme pelo total (360°/N) e regra “sem limite estrutural” (OBS-30d)', justification: 'Contas mostram teto de 11–12 itens com 360°/N e menos de 5 visíveis quando há poucos itens', sources: 'OBS-30; Orbital §4.2, §14' },
  { id: 'CTP-02', section: '§4.2', tag: 'CTP', typeLabel: 'Complementação proposta', change: 'Contas explícitas de capacidade sobre a fórmula 2·R·sen(π/N) ≥ 48 px', justification: 'Torna o conflito de geometria verificável numericamente', sources: 'Orbital §4.2' },
  { id: 'CDS-04', section: '§4', tag: 'CDS', typeLabel: 'Correção segura', change: 'Nomes JS/CSS marcados como referência da implementação web', justification: 'Seção vale para qualquer tecnologia, mas citava hasMoved e touch-action', sources: 'Orbital §4, §7' },
  { id: 'CDS-05', section: '§4.3, 4.5, 4.7, §8', tag: 'CDS', typeLabel: 'Correção segura', change: 'Critérios 8 e 13 ligados a regras propostas; fundo captura todos os gestos do feed', justification: 'Evita exigir validação não fechada como requisito fechado e blinda feed abaixo do anel', sources: 'Orbital §4.3, §4.5, §8' },
  { id: 'CTP-03', section: '§4.4, 4.5, §8', tag: 'CTP', typeLabel: 'Complementação proposta', change: 'Cancelamento de gesto, teclado virtual, paisagem (<500 px) e fallback sem desfoque promovidos a critérios 19–22', justification: 'Estavam apenas na consolidação técnica e não seriam testados', sources: 'Consolidação técnica; Orbital §7' },
  { id: 'CDS-06', section: '§4.7', tag: 'CDS', typeLabel: 'Correção segura', change: 'Exemplo “Análises” marcado indisponível (OBS-25) e terminologia “Perfil Artista — Cantor / Meu Espaço Artístico” adotada', justification: 'Analytics está bloqueado para todos os perfis e existe ambiente único artístico', sources: 'OBS-25, OBS-40; Analytics §17; Hub §14' },
  { id: 'CDS-07', section: '§4.7', tag: 'CDS', typeLabel: 'Correção segura', change: 'Item “Oração” exige vínculo ativo; pedido sem vínculo é bloqueado antes do envio', justification: 'Cumpre OBS-03 e Governança §4', sources: 'OBS-03; Governança §4' },
  { id: 'PD-02', section: '§4.7, §11', tag: 'PD', typeLabel: 'Pendente de decisão', change: 'Item “Oração” visível (levando à orientação de vínculo) vs oculto para não vinculados', justification: 'Conciliar §11 (não ver destino inacessível) com fluxo de orientação da OBS-03', sources: 'Orbital §11; OBS-03' },
  { id: 'PD-03', section: '§4.7', tag: 'PD', typeLabel: 'Pendente de decisão', change: 'Web: 1º clique do duplo clique já muda vídeo; Mobile: faixa “1–2 s” sem limite de toque rápido', justification: 'Decisão de 30/10/2026 deixou ambiguidade temporal na distinção dos gestos', sources: 'Orbital §4.7, §14; Vídeos Curtos §6.3' },
  { id: 'PD-04', section: '§4.7', tag: 'PD', typeLabel: 'Pendente de decisão', change: 'Inclusão da ação “bloquear” no anel de Vídeos Curtos', justification: 'Vídeos Curtos §8 prevê bloquear quando disponível no contexto', sources: 'Vídeos Curtos §8' },
  { id: 'CDS-08', section: '§11, §14', tag: 'CDS', typeLabel: 'Correção segura', change: 'Ações financeiras permitidas apenas no Painel Web Next.js, nunca no aplicativo mobile', justification: 'Texto anterior permitia ações financeiras sem restringir plataforma', sources: 'Governança §8; Hub §11' },
  { id: 'CDS-09', section: '§10', tag: 'CDS', typeLabel: 'Correção segura', change: 'Interface TS é referência web; contrato aprovado são os campos e significados', justification: 'className pertence ao web; nativo usa props próprias de tamanho e cor', sources: 'Orbital §7, §10' },
  { id: 'PF-02', section: '§10', tag: 'PF', typeLabel: 'Pendente de fonte', change: 'Significado visual e posição de badge e isActive em aberto', justification: 'Sem definição em nenhum DME consultado', sources: 'Orbital §6, §10' },
  { id: 'PD-05', section: '§12', tag: 'PD', typeLabel: 'Pendente de decisão', change: 'Mecanismo de acessibilidade para leitor de tela no celular sem girar o anel', justification: 'Apenas o teclado web estava descrito e menu linear alternativo foi adiado', sources: 'Orbital §12, §14' },
  { id: 'PD-06', section: '§7', tag: 'PD', typeLabel: 'Pendente de decisão', change: 'Existência formal de superfície Web para usuário final', justification: 'Orbital e Vídeos Curtos citam mouse/Web, mas Hub §11 só prevê painéis Next.js e app Expo', sources: 'Vídeos Curtos §4.1, §12.2; Hub §11' },
  { id: 'CTP-04', section: '§12', tag: 'CTP', typeLabel: 'Complementação proposta', change: '7 categorias de aparelho e campos de registro por tentativa no plano de validação', justification: 'Critério 17 remetia a um plano de testes inexistente', sources: 'Orbital §8 (17), §12' },
  { id: 'PF-03', section: '§12', tag: 'PF', typeLabel: 'Pendente de fonte', change: 'Metas numéricas de acerto, erro de seleção e abandono indefinidas', justification: 'Texto diz apenas “metas a definir”', sources: 'Orbital §12' },
  { id: 'CTP-05', section: '§7', tag: 'CTP', typeLabel: 'Complementação proposta', change: 'Classe de tamanho (44/48 px) definida por espaço e interação reais, não por nome do dispositivo', justification: 'Concilia §7 (não impor por nome) com §6 (Mobile vs Tablet/Desktop)', sources: 'Orbital §6, §7' },
  { id: 'CDS-10', section: '§14', tag: 'CDS', typeLabel: 'Correção segura', change: 'Pendências em tabela; item 6 (IA EX) removido; item 2 respondido por Busca §5', justification: 'Ponto de acesso da IA é decisão do DME GX IA EX §14', sources: 'Orbital §14; IA EX §14; Busca §5' },
  { id: 'CDS-11', section: '§15', tag: 'CDS', typeLabel: 'Correção segura', change: 'Classificação de estado na escala única do Hub §14', justification: 'Padronização documental', sources: 'Hub §14' }
];

export const ORBITAL_PENDING_DECISIONS: PendingDecision[] = [
  {
    id: 'PD-01',
    tag: 'PD',
    title: 'Geometria dos itens no anel (OBS-30d)',
    description: 'Distribuição uniforme (360°/total) limita o anel a 11–12 itens e exibe menos de 5 itens com listas pequenas, contrariando “sem limite estrutural”.',
    recommendation: 'Opção A: Passo angular fixo (ponto de partida θ₀ = 36°), renderizando só os itens na janela visível de forma circular.',
    options: [
      'A) Passo angular fixo (θ₀ = 36°, lista circular com janela visível)',
      'B) Manter distribuição uniforme com limite máximo (~11 itens por contexto)'
    ]
  },
  {
    id: 'PD-02',
    tag: 'PD',
    title: 'Exibição do item “Oração” para quem não tem vínculo ativo',
    description: '§11 determina que nenhum perfil vê destino inacessível, enquanto a OBS-03 prevê orientar o usuário a solicitar vínculo com a igreja.',
    recommendation: 'B) Exibir o item levando à tela de orientação para localizar igreja e solicitar vínculo, mantendo envio bloqueado sem vínculo.',
    options: [
      'A) Ocultar totalmente o item “Oração” sem vínculo ativo',
      'B) Exibir item apontando para orientação de vínculo (sem envio direto)'
    ]
  },
  {
    id: 'PD-03',
    tag: 'PD',
    title: 'Desambiguação de gestos em Vídeos Curtos (Web e Mobile)',
    description: 'Na Web, o 1º clique do duplo clique já dispara “próximo vídeo”. No Mobile, “1–2 s” é faixa sem limiar exato nem feedback visual/tátil de espera.',
    recommendation: 'Web: janela de ~250 ms no clique simples. Mobile: validar valores menores que 1–2 s no protótipo com feedback de progresso.',
    options: [
      'A) Web ~250 ms de espera + Mobile validar tempo menor com feedback tátil',
      'B) Web desfazer avanço no duplo clique + Mobile manter 1,5 s fixo',
      'C) Usar entrada alternativa na Web para abrir o Orbital em Vídeos Curtos'
    ]
  },
  {
    id: 'PD-04',
    tag: 'PD',
    title: 'Ação “Bloquear” no anel de Vídeos Curtos',
    description: 'A decisão de 30/10 enumera curtir, comentar, seguir, compartilhar, salvar, denunciar e ver informações, omitindo “bloquear” (Vídeos Curtos §8).',
    recommendation: 'A) Incluir “bloquear (quando disponível no contexto)” para paridade funcional com Vídeos Curtos §8.',
    options: [
      'A) Incluir “bloquear” no anel de Vídeos Curtos',
      'B) Manter “bloquear” apenas nos controles diretos da tela'
    ]
  },
  {
    id: 'PD-05',
    tag: 'PD',
    title: 'Acessibilidade de leitor de tela no celular',
    description: 'Apenas atalhos de teclado na web estavam descritos; usuários de leitor de tela no mobile não giram o anel por gesto contínuo.',
    recommendation: 'A) Quando leitor de tela estiver ativo, expor os mesmos itens como lista ordenada acionável no próprio componente, sem menu alternativo separado.',
    options: [
      'A) Lista ordenada acessível quando leitor de tela estiver ativo',
      'B) Adiar definição até resultados iniciais do protótipo em aparelho'
    ]
  },
  {
    id: 'PD-06',
    tag: 'PD',
    title: 'Existência de superfície Web de usuário final',
    description: 'Orbital e Vídeos Curtos pressupõem usuário final na Web (mouse/duplo clique), mas o Hub §11 só prevê painéis em Next.js e app em Expo.',
    recommendation: 'Decidir em conjunto com a questão D2 da Proposta Técnica (páginas públicas mínimas para links compartilhados).',
    options: [
      'Confirmar Web de usuário final (atualizar Hub §11)',
      'Restringir usuário final ao App Expo (painéis Web apenas administrativos)'
    ]
  },
  {
    id: 'PF-01',
    tag: 'PF',
    title: 'Medições pendentes: borda inferior, poucos itens, badge/isActive e metas (PF-01..03)',
    description: 'Falta medir em aparelho a distância acima da barra de gestos (PF-01), centralização com 1–5 itens, visual de badge/isActive (PF-02) e metas numéricas de validação (PF-03).',
    recommendation: 'Registrar no plano do protótipo interativo antes de liberar feature flag.',
    options: [
      'Medir e fechar valores no protótipo navegável em aparelho real',
      'Definir especificação visual preliminar de badge e metas antes do protótipo'
    ]
  }
];

export const ORBITAL_ACCEPTANCE_CRITERIA = [
  { id: 1, text: 'Tocar no GX abre o anel e o botão vira X com giro de cerca de 90°.', tag: 'Base' },
  { id: 2, text: 'O botão fica no mesmo ponto fechado e aberto.', tag: 'Base' },
  { id: 3, text: 'Arrastar em círculo gira nos dois sentidos, sem limite e sem salto ao cruzar ±π.', tag: 'Base' },
  { id: 4, text: 'Arrastar nunca seleciona item, mesmo terminando sobre um item.', tag: 'Base' },
  { id: 5, text: 'Um toque parado (até 6 px de movimento) num item fecha o anel e executa a ação exatamente uma vez.', tag: 'Base' },
  { id: 6, text: 'Depois de um arraste, cliques são ignorados por cerca de 180 ms.', tag: 'Base' },
  { id: 7, text: 'Tocar no X ou no fundo fecha sem executar nada, e o toque no fundo não atinge a tela de baixo.', tag: 'Base' },
  { id: 8, text: 'Escape fecha em web. Botão voltar do sistema fecha o anel primeiro (regra proposta 4.5).', tag: 'Base · CDS-05' },
  { id: 9, text: 'Botão nunca fica sob barra de gestos ou área segura (iPhone/Android gestos ou 3 botões).', tag: 'Base' },
  { id: 10, text: 'Itens na metade inferior (posY > 25 px) têm opacidade 0,45 e escala 0,9; os demais, 1.', tag: 'Base' },
  { id: 11, text: 'Seta direita gira no sentido horário e seta esquerda no anti-horário, em passos de π/8.', tag: 'Base' },
  { id: 12, text: 'Com 1, 2, 8 e 11 itens (e >= 12 se Opção A), os alvos de toque (44×44 px) não se sobrepõem.', tag: 'Base · PD-01' },
  { id: 13, text: 'Itens fora da área visível não são tocáveis nem lidos por leitores de tela (regra proposta 4.3).', tag: 'Base · CDS-05' },
  { id: 14, text: 'Nenhum item aparece se a pessoa não pode acessá-lo, e o servidor valida o acesso mesmo assim.', tag: 'Base' },
  { id: 15, text: 'Abrir e fechar o anel não interrompe a mídia em reprodução.', tag: 'Base' },
  { id: 16, text: 'Com “reduzir movimento” ativo, as animações são reduzidas.', tag: 'Base' },
  { id: 17, text: 'Animações e arraste não travam nos aparelhos de referência registrados no plano de testes.', tag: 'Base' },
  { id: 18, text: 'Arrastar o anel nunca rola a tela por baixo, em nenhuma plataforma.', tag: 'Base' },
  { id: 19, text: 'Se o sistema cancelar o gesto (pointercancel/interrupção), encerra sem selecionar item nem estado inconsistente.', tag: 'CTP-03' },
  { id: 20, text: 'Com teclado virtual aberto ou foco em campo editável, o anel fecha para não cobrir campo/teclado.', tag: 'CTP-03' },
  { id: 21, text: 'Em viewport < 500 px de altura (paisagem), raio/escala reduzem para não colidir com o topo.', tag: 'CTP-03' },
  { id: 22, text: 'Em aparelhos modestos, existe alternativa ao desfoque de fundo sem perda de função.', tag: 'CTP-03' }
];

export const VIDEOS_REVISION_CHANGES: RevisionChange[] = [
  { id: 'CDS-01', section: 'Ficha', tag: 'CDS', typeLabel: 'Correção segura', change: 'Dependências ampliadas e donos das regras vizinhas explícitos (Busca, Governança, Monetização)', justification: 'Aplica princípio “uma regra, um dono” do Hub §14', sources: 'Hub §14' },
  { id: 'CDS-02', section: '§1', tag: 'CDS', typeLabel: 'Correção segura', change: 'Removida sentença duplicada sobre aprovação documental', justification: 'Repetição literal da frase anterior', sources: 'GX Vídeos §1' },
  { id: 'CDS-03', section: '§2', tag: 'CDS', typeLabel: 'Correção segura', change: 'Registrada fronteira de duração e que classe curto/longo não dá elegibilidade automática a anúncios', justification: 'Decisão de 31/10/2026 já registrada em outros DMEs', sources: 'Vídeos Curtos §20; OBS-22' },
  { id: 'CTP-01', section: '§2', tag: 'CTP', typeLabel: 'Complementação proposta', change: 'Classificação curto/longo calculada pela duração oficial após o processamento, não pelo cliente', justification: 'Metadados declarados pelo cliente podem divergir do vídeo processado', sources: 'Vídeos Curtos §20' },
  { id: 'PD-01', section: '§2', tag: 'PD', typeLabel: 'Pendente de decisão', change: 'Regra de arredondamento exata na fronteira de 3:00 inclusive (ex: 3:00,4)', justification: 'Duração medida no processamento contém frações de segundo', sources: 'Vídeos Curtos §20' },
  { id: 'CDS-04', section: '§3, §4', tag: 'CDS', typeLabel: 'Correção segura', change: 'Esclarecido que “Tube Gospel existente” pertence ao Gospel X principal e player inclui aplicativo', justification: 'O EX não contém código nem sincronização automática com o principal', sources: 'Hub §1, §8, §11' },
  { id: 'PD-02', section: '§4', tag: 'PD', typeLabel: 'Pendente de decisão', change: 'Autorização de acesso somente de leitura ao código do principal para cumprir auditoria do §9', justification: 'Protocolo exige auditar player/feed que não existem no repositório EX', sources: 'GX Vídeos §4, §9; Hub §8' },
  { id: 'PD-03', section: '§4', tag: 'PD', typeLabel: 'Pendente de decisão', change: 'Definição de player nativo vs player web incorporado no aplicativo React Native/Expo', justification: 'Hub §11 evita WebView por padrão; Vídeos Curtos §20 citava player web integrado', sources: 'Hub §11; Vídeos Curtos §20' },
  { id: 'CDS-05', section: '§5', tag: 'CDS', typeLabel: 'Correção segura', change: 'Regras de busca substituídas por remissão única ao DME — GX Busca & Descoberta', justification: 'Elimina terceira cópia divergente da mesma regra de busca', sources: 'Hub §14; Busca §2, §8, §21; OBS-12, 20' },
  { id: 'CDS-06', section: '§6', tag: 'CDS', typeLabel: 'Correção segura', change: 'Passos 5 e 6 fundidos; estados alinhados a Vídeos Curtos + erro; “aprovado” sem revisão humana', justification: 'Elimina duplicação e explicita que não há aprovação humana prévia no lançamento', sources: 'Vídeos Curtos §13.1; Governança §11' },
  { id: 'CTP-02', section: '§6', tag: 'CTP', typeLabel: 'Complementação proposta', change: 'Upload direto com credencial de curta duração; webhook de estado idempotente + reconciliação', justification: 'Evita tráfego pesado no backend e protege contra perda/duplicação de eventos', sources: 'Governança §7; Motores §12' },
  { id: 'PF-01', section: '§6, §7', tag: 'PF', typeLabel: 'Pendente de fonte', change: 'Recursos exatos do plano contratado no Bunny Stream a confirmar', justification: 'O próprio DME proíbe presumir recursos não confirmados no fornecedor', sources: 'GX Vídeos §3, §7' },
  { id: 'CDS-07', section: '§6', tag: 'CDS', typeLabel: 'Correção segura', change: 'Referenciada obrigação de preservar vídeo original conforme Governança §11 e §9.2', justification: 'Exigência da Governança estava omitida no fluxo de publicação', sources: 'Governança §9.2, §11' },
  { id: 'PD-04', section: '§6', tag: 'PD', typeLabel: 'Pendente de decisão', change: 'Prazo e custo de conservação do arquivo original não definidos', justification: 'Governança §9.2 exige definição de prazo por categoria de dado', sources: 'Governança §9.2, §11' },
  { id: 'CTP-03', section: '§7', tag: 'CTP', typeLabel: 'Complementação proposta', change: 'Retirada, bloqueio e remoção devem bloquear reprodução direta (não apenas ocultar da busca)', justification: 'URL pública permanente manteria vídeo removido acessível por link direto', sources: 'GX Vídeos §7; Vídeos Curtos §13.4; Governança §11' },
  { id: 'CTP-04', section: '§8', tag: 'CTP', typeLabel: 'Complementação proposta', change: 'Rate limiting (429) nos endpoints de upload/credencial e Circuit Breaker no processamento', justification: 'Sem cota de publicação no lançamento (OBS-05), upload é vetor crítico de custo', sources: 'OBS-05; Governança §9.3; Motores §12.1' },
  { id: 'PD-05', section: '§8', tag: 'PD', typeLabel: 'Pendente de decisão', change: 'Lista formal das “medidas de proteção previamente autorizadas”', justification: 'OBS-05, OBS-07 e §8 citam essas medidas, mas nenhuma lista existe nos DMEs', sources: 'OBS-05, OBS-07; GX Vídeos §8' },
  { id: 'CTP-05', section: '§10', tag: 'CTP', typeLabel: 'Complementação proposta', change: '7 critérios de aceite adicionais derivados de regras já canônicas', justification: 'Assegura verificabilidade de 429, idempotência, 3:00 e bloqueio de link direto', sources: 'Vídeos Curtos §13, §20; Governança §9.3' },
  { id: 'PD-06', section: 'Ficha', tag: 'PD', typeLabel: 'Pendente de decisão', change: 'Definição do DME dono das regras funcionais dos vídeos de maior duração (> 3:00)', justification: 'Vídeos Curtos cobre o feed curto; GX Vídeos cobre a camada técnica', sources: 'Vídeos Curtos §20; Hub §14' },
  { id: 'CDS-08', section: '§14', tag: 'CDS', typeLabel: 'Correção segura', change: 'Nova seção 14 consolidando pendências abertas do documento', justification: 'Padronização estrutural das revisões do Hub §14', sources: 'Hub §14' }
];

export const VIDEOS_PENDING_DECISIONS: PendingDecision[] = [
  {
    id: 'PD-01',
    tag: 'PD',
    title: 'Arredondamento na fronteira de 3:00 inclusive',
    description: 'Classificação curto vs maior duração usa 3:00 inclusive pós-processamento, mas a duração oficial tem frações (ex: 3:00,4).',
    recommendation: 'A) Leitura literal: <= 180,0 s é vídeo curto; > 180,0 s (como 3:00,4) é vídeo de maior duração.',
    options: [
      'A) Literal: <= 180,0 s é curto; qualquer fração acima é longo',
      'B) Arredondar para o segundo inteiro (3:00,9 ainda curto)'
    ]
  },
  {
    id: 'PD-02',
    tag: 'PD',
    title: 'Acesso somente de leitura ao código do Gospel X principal (§9)',
    description: 'O protocolo obrigatório do §9 exige auditar o player e Tube Gospel existentes no principal antes de propor o plano de integração.',
    recommendation: 'Permitir auditoria somente de leitura do código principal; sem ela, o reuso do Tube Gospel não pode ser avaliado.',
    options: [
      'Autorizar acesso somente de leitura ao código principal para auditoria',
      'Construir integração técnica isolada no EX sem leitura do principal'
    ]
  },
  {
    id: 'PD-03',
    tag: 'PD',
    title: 'Reprodução no aplicativo mobile (React Native / Expo)',
    description: 'Hub §11 não aprova WebView/PWA como padrão, enquanto Vídeos Curtos §20 citava “player web integrado”.',
    recommendation: 'A) Player nativo no aplicativo consumindo streaming do Bunny Stream, reservando player web para a superfície Web.',
    options: [
      'A) Player nativo no aplicativo React Native/Expo',
      'B) Player web incorporado via WebView no aplicativo'
    ]
  },
  {
    id: 'PD-04',
    tag: 'PD',
    title: 'Prazo e política de preservação do vídeo original',
    description: 'Governança §11 cita preservação do original e §9.2 exige prazo definido por categoria.',
    recommendation: 'B) Preservar por prazo definido (a calibrar após levantamento de custos do §9); confirmar se opção C é aceitável.',
    options: [
      'A) Preservar o original enquanto o vídeo existir',
      'B) Preservar por prazo definido após transcodificação',
      'C) Manter apenas registro e arquivo processado (requer ajuste na Governança §11)'
    ]
  },
  {
    id: 'PD-05',
    tag: 'PD',
    title: 'Lista de “medidas de proteção previamente autorizadas” (§8 / OBS-05)',
    description: 'Sem cota de publicação no lançamento, o sistema precisa de travas técnicas de proteção contra abuso e estouro dos ~R$150/mês.',
    recommendation: 'Autorizar as 4 proteções técnicas (rate limit de upload, teto técnico de arquivo, limite de envios simultâneos e Circuit Breaker por orçamento).',
    options: [
      'Autorizar as 4 travas técnicas de proteção desde o lançamento',
      'Autorizar apenas rate limit de upload e alerta manual de custo'
    ]
  },
  {
    id: 'PD-06',
    tag: 'PD',
    title: 'Dono das regras funcionais dos vídeos de maior duração (> 3:00)',
    description: 'Este DME define a camada técnica e Vídeos Curtos define curtir, comentar, seguir, salvar e denunciar apenas para curtos.',
    recommendation: 'A) Ampliar Vídeos Curtos §20 para estender regras de interação aos vídeos longos, evitando novo DME.',
    options: [
      'A) Estender Vídeos Curtos §20 para cobrir interações de vídeos longos',
      'B) Criar seção funcional própria dentro do DME GX Vídeos',
      'C) Criar um novo DME específico para Vídeos de Maior Duração'
    ]
  },
  {
    id: 'PF-01',
    tag: 'PF',
    title: 'Confirmação técnica e contratual do plano Bunny Stream (6 itens)',
    description: 'Validar antes do plano do §9: upload direto com token curto, webhooks de estado, URLs assinadas com expiração, ausência de anúncios automáticos, custo de original e egress.',
    recommendation: 'Executar verificação formal do plano Bunny Stream antes de qualquer contratação ou código.',
    options: [
      'Checklist obrigatório de fornecedor concluído antes da auditoria §9',
      'Adiar recursos dependentes de URL assinada para fase posterior'
    ]
  }
];

export const VIDEOS_ACCEPTANCE_CRITERIA = [
  { id: 1, text: 'Vídeos curtos (<= 3:00) e de maior duração (> 3:00) podem ser enviados e reproduzidos no Gospel X.', tag: 'Base' },
  { id: 2, text: 'O player está integrado ao Tube Gospel existente e é responsivo.', tag: 'Base' },
  { id: 3, text: 'Conteúdo em processamento não aparece como publicado na descoberta pública.', tag: 'Base' },
  { id: 4, text: 'Permissões de autoria, perfil e visibilidade são validadas no backend (Supabase RLS).', tag: 'Base' },
  { id: 5, text: 'Segredos e chaves administrativas do Supabase e Bunny nunca aparecem no frontend.', tag: 'Base' },
  { id: 6, text: 'Não há anúncios de terceiros nem VAST ativados no player no lançamento.', tag: 'Base' },
  { id: 7, text: 'A busca distingue corretamente vídeos de buscas por igrejas e endereços.', tag: 'Base' },
  { id: 8, text: 'Custos (~R$150/mês ref.), erros, armazenamento e entregas têm observabilidade adequada.', tag: 'Base' },
  { id: 9, text: 'Testes confirmam ausência de regressões nos fluxos atuais do produto.', tag: 'Base' },
  { id: 10, text: 'Documentação técnica registra configuração, recuperação de falhas e procedimento de desligamento.', tag: 'Base' },
  { id: 11, text: 'Classe curto/longo definida pela duração oficial pós-processamento (3:00 exato = curto).', tag: 'CTP-05' },
  { id: 12, text: 'Evento repetido de webhook do fornecedor é idempotente e não duplica publicação.', tag: 'CTP-05' },
  { id: 13, text: 'Vídeo retirado, bloqueado ou removido deixa de reproduzir inclusive por link direto.', tag: 'CTP-05' },
  { id: 14, text: 'Rascunho e vídeo em processamento não são reproduzíveis por terceiros (apenas dono em prévia).', tag: 'CTP-05' },
  { id: 15, text: 'Endpoints de upload e emissão de credencial respondem HTTP 429 ao exceder limite.', tag: 'CTP-05' },
  { id: 16, text: 'Vídeo original é preservado conforme política de retenção definida (Governança §9.2 / PD-04).', tag: 'CTP-05' },
  { id: 17, text: 'Reprodução no aplicativo mobile opera pelo mecanismo aprovado em PD-03.', tag: 'CTP-05' }
];

export const VIDEOS_PUBLISH_PIPELINE = [
  { step: 1, title: 'Seleção & Perfil', desc: 'Usuário autenticado seleciona vídeo e perfil em nome do qual publica (Usuário, Cantor ou Igreja).' },
  { step: 2, title: 'Validação Server-Side', desc: 'Supabase valida sessão, permissão no perfil, tipo, política e rate limit (§6.2 / §8 CTP-04).' },
  { step: 3, title: 'Credencial de Curta Duração', desc: 'Backend emite autorização restrita para upload direto; chave da biblioteca Bunny nunca vai ao cliente.' },
  { step: 4, title: 'Upload Direto ao Bunny', desc: 'Arquivo trafega direto do cliente para o Bunny Stream sem onerar o servidor de aplicação (estado: enviando).' },
  { step: 5, title: 'Registro no Supabase', desc: 'Supabase grava IDs, autoria, perfil exibido, permissão vigente, estado, data/hora e auditoria.' },
  { step: 6, title: 'Processamento Idempotente', desc: 'Bunny processa vídeo; webhook muda estado de forma idempotente com reconciliação de eventos perdidos (processando).' },
  { step: 7, title: 'Classificação & Publicação', desc: 'Duração oficial pós-processamento define curto (<=3:00) vs longo (>3:00). Sem revisão humana prévia no lançamento → publicado.' },
  { step: 8, title: 'Tratamento de Falha', desc: 'Falhas geram estado "erro" compreensível e nova tentativa segura controlada.' },
  { step: 9, title: 'Retenção do Original', desc: 'Original preservado conforme prazo e política da Governança §9.2 / §11 (PD-04).' }
];
