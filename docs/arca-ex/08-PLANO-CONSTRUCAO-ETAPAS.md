# 8. Plano de Construção em Etapas Verificáveis

**Regra de Ouro:** A execução técnica só começa **após o fechamento formal do Portão 0** pelo fundador e auditoria documental correspondente. Cada etapa só avança para a seguinte após satisfazer 100% dos seus critérios de verificação especificados.

> **Estado real do plano neste momento:** **NENHUMA etapa foi iniciada, nenhuma migração SQL foi criada e nenhum teste foi implementado ou executado.** Todos os critérios abaixo representam **especificação planejada**, e não evidência de execução.

---

## Portão 0 — Decisão e Alinhamento (Pré-Etapa 1 / Obrigatório: `D-01` a `D-04` — Sem Pré-Seleções)

Antes de escrever a primeira linha de migração SQL, Edge Function ou interface da **Etapa 1**:
1. Fundador e auditoria validam o pacote documental corrigido (**Categorias A, B, C, D, E**, Arquitetura `07` e este Plano `08`).
2. Fundador decide explicitamente todos os itens obrigatórios do **Portão 0 (`D-01` a `D-04` — Bloco D1)** (nenhuma opção está pré-escolhida):
   - **`D-01` (`Orbital PD-06`):** escolher se a superfície de usuário final/visitante será exclusiva no App Expo (`Opção A`) ou se haverá também interface Web pública complementar em Next.js (`Opção B`).
   - **`D-02` (`OBS-23` / `Governança §9.1`):** aprovar ADR técnica escolhendo entre as alternativas neutras de transporte/validação do contexto institucional em múltiplos vínculos (`Opção A`: parâmetro explícito validado em banco via RLS; `Opção B`: Custom Claims JWT versionados com revogação/refresh; ou `Opção C`: modelo híbrido).
   - **`D-03` (`OBS-27` × `Vídeos Curtos §10`):** definir encaminhamento das denúncias na v1 (`Opção A`: somente fila do proprietário vs `Opção B`: proprietário + autor no caso de vídeos/comentários), além de SLAs, prioridades, urgência e sanções proporcionais. *(Escopo estrito de moderação; não se confunde com `Busca PF-03` — Observador de Uso e Segurança).*
   - **`D-04` (`OBS-25` × `Hub §7` × `Vídeos Curtos §11`):** definir explicitamente os limites separados de: (1) contadores internos soberanos (`Hub §7`), (2) bloqueio de `"Métricas básicas"` no Perfil Artista (`§6`) e métricas de Igreja, e (3) exibição ou ocultação de contagens públicas no feed/perfis (`Vídeos Curtos §11`).
3. Confirmação expressa de que **GX Orbital** (pendente de `PD-01..06`, `PF-01..03` e protótipo), **GX IA EX** (pendente de `PD-01..05`, `PF-01` e `Motores §13.6`) e **Observador de Uso e Segurança (`Busca PF-03`)** permanecem fora da v1 inicial sem autorização expressa.
4. **Separação explícita de `D-05` + `PF-01` (`Portão Pré-Mídia`, pré-Etapa 4) e `Busca PF-04`:**
   - **`D-05` (`GX Vídeos PD-01..06`, `OBS-32`) e `PF-01` (Bunny Stream)** pertencem ao **Portão Pré-Mídia**, obrigatório **antes da Etapa 4**. A ausência de decisão sobre `D-05` **não bloqueia as Etapas 1, 2 e 3**, desde que elas permaneçam integralmente sem vídeo, Bunny Stream, upload ou player. Contudo, `D-05` continua formalmente pendente e **jamais é considerada aprovada por ausência de resposta**, mantendo a **Etapa 4 bloqueada** até sua resolução integral + `PF-01` + `D-03`/`D-04`.
   - A pendência **`Busca PF-04`** sobre composição do Catálogo Interno é específica da Busca na Etapa 3 e expansão na Etapa 4; **não** integra o Portão 0 e **não** bloqueia a fundação.

---

## Etapa 1 — Fundação de Banco, Auth e RLS de 14 Elos (Supabase)

- **Pré-requisito de entrada:** Portão 0 fechado com **`D-01` a `D-04`** resolvidos (incluindo ADR aprovada para `D-02` e escopo `D-01`, `D-03`, `D-04`). A ausência de decisão sobre `D-05` / `PF-01` **não** impede a Etapa 1, desde que nenhuma estrutura ou funcionalidade de vídeo seja antecipada.
- **Escopo exato de migrações (20 tabelas sincronizadas com `07` §7.2 — zero tabelas de vídeo Bunny Stream e zero tabelas B/C/E):**
  - *Bloco 1 (Identidade):* `accounts`, `public_profiles`, `user_blocks`
  - *Bloco 2 (Perfis):* `churches`, `artist_profiles`
  - *Bloco 3 (Relacionamentos e 14 Elos):* `follows`, `church_memberships`, `church_units`, `church_ministries`, `church_roles`, `church_role_permissions`, `membership_role_assignments`
  - *Bloco 4 (Oração e Conteúdo não-vídeo):* `prayer_requests`, `prayer_responses`, `church_contents` *(restrito a textos/avisos/fotos)*, `artist_portfolio_items` *(restrito a vitrine/portfólio não-vídeo)*
  - *Bloco 5 (Moderação base, Auditoria e Notificações):* `moderation_reports` *(restrito inicialmente a alvos não-vídeo até E4)*, `moderation_actions_audit`, `security_audit_logs`, `essential_notifications` *(apenas eventos de vínculo/oração até E4)*
- **Auth, Governança, Proteção de Campos e Rate Limiting nesta etapa:**
  - Configuração limpa do Supabase Auth (E-mail verificado + Google OAuth convergindo via `auth.identities` em único `Usuário Final` 1:1 com `accounts.person_ref`) e fluxo de recuperação segura (`OBS-38`, sem senha paralela para conta Google).
  - Implementação da função `authorize_14_links(...)` (resolvendo conta exclusivamente via `auth.uid()`, nunca por ID fornecido pelo cliente), políticas RLS (*default deny* por linha) e privilégios de coluna/`views`/projeções explícitas cobrindo **todos os 14 elos na ordem exata de `Governança §3`**.
  - Segregação de `capability/audience` Web Admin vs Mobile (`403 Forbidden`) na camada de Edge Middleware/Functions.
  - **Rate Limiting (`Governança §9.3` — Fase 1 e 2A):** definição arquitetural da política de limites por classe de rota + **ativação efetiva** do rate limit em Auth (login/verificação/recuperação) e borda base das Edge Functions.
- **Critérios de verificação especificados (todos com status `Implementado: Não | Executado: Não`):**
  1. *Cadeia completa dos 14 elos:* suíte de testes unitários/RLS SQL cobrindo individualmente cada elo de `1. Pessoa` a `14. Período` (incluindo obtenção de conta exclusivamente via `auth.uid()`, expiração de `valid_until`, `revoked_at`, isolamento por `ministry_id`, `unit_id`, `scope_type`, `context_type` e combinação RLS + projeção/privilégios de coluna em `Dados acessíveis`).
  2. *Isolamento entre igrejas e múltiplos vínculos:* usuário com vínculo `active` nas Igrejas A e B nunca lê/edita dados ou pedidos da Igreja B enquanto opera no contexto da Igreja A, e vice-versa; troca/revogação de vínculo reflete imediatamente conforme ADR `D-02`.
  3. *Bloqueio sem vínculo ativo:* usuário sem vínculo ou com vínculo `pending/rejected/ended/removed/blocked` recebe erro server-side ao tentar enviar Pedido de Oração ou mensagem institucional, sem criar vínculo nem pedido residual.
  4. *Trava de autopromoção do Artista (`OBS-10`):* chamada direta REST/RPC autenticada como artista tentando alterar `operational_tier` para `profissional_consolidado` ou `verification_status` para `approved` é bloqueada pelo RLS.
  5. *Segregação Web vs Mobile (`Governança §8`):* token com capability `mobile` recebe `403 Forbidden` em rotas administrativas/soberanas/financeiras; recuperação de conta Google não cria credencial de senha local nem transfere cargo.
  6. *Proteção de dados privados e auditoria limpa:* privilégios de coluna/`views`/projeções + RLS garantem que consultas públicas ou por vínculo nunca retornam e-mail/telefone privados de `accounts`/`auth.users`; registros em `security_audit_logs` nunca gravam senhas, tokens, hashes secretos ou PII desnecessário.
  7. *Verificação negativa de ausência:* conferência do schema confirma zero tabelas/rotas de Cat. B, C ou E, zero `@google/genai`/IA, zero `GX Analytics` exposto, zero `videos`/Bunny Stream ativados e zero fluxo de vínculo por QR Code.

---

## Etapa 2 — Painel Administrativo Web (Next.js + 2FA)

- **Pré-requisito de entrada:** 100% dos critérios da Etapa 1 executados e aprovados; definições `D-01` a `D-04` do Portão 0 aplicadas. *(Não depende de decisão sobre vídeos `D-05`/`PF-01`, mantendo zero vídeo, Bunny Stream, upload ou player).*
- **Escopo exato:** Construção do painel web em Next.js com duas visões estritamente isoladas:
  1. **Painel Institucional da Igreja:** cadastro/Bio pública da igreja, controle de aceitação de solicitações, aprovação/recusa manual de vínculos (`Plano Básico`), gestão autônoma de funções (`church_roles`), permissões (`church_role_permissions`), ministérios (`church_ministries`) e unidades (`church_units`), publicação de comunicados/fotos não-vídeo (`church_contents`) e caixa de entrada/resposta de Pedidos de Oração (`prayer_responses`) respeitando `visibility_level`.
  2. **Painel Soberano da Gestão Gospel X (com 2FA obrigatório):** verificação institucional de igrejas, fila de avaliação e aprovação manual de **Artista Profissional / Consolidado** (`OBS-10`), fila de denúncias conforme decisão **`D-03`**, remoção auditável (`moderation_actions_audit`) e **contadores operacionais internos soberanos simples** (`Hub §7`: total de usuários, perfis de igreja e vínculos ativos — estritamente internos ao proprietário e separados de Analytics conforme **`D-04`**).
  3. **Rate Limiting (`Fase 2B`):** aplicação da política de rate limit nos endpoints/Server Actions/Route Handlers administrativos do painel Web.
- **Critérios de verificação especificados:**
  1. Nenhuma mutação administrativa funciona sem validação server-side + RLS + 2FA no painel soberano.
  2. Token `mobile` tentando acessar endpoints/API routes do Next.js Admin recebe `403 Forbidden`.
  3. Líder de ministério/departamento restrito não lê pedidos marcados `pastoral_only` nem registros de outro ministério/unidade ou de outra igreja.
  4. Aprovações de vínculo, alterações de cargo/permissão, verificações de igreja, aprovações de artista e intervenções de moderação gravam auditoria sem vazar tokens/PII em claro.
  5. Painel não exibe métricas de perfil (`GX Analytics §17`), módulo financeiro/gateway/split, Rádio Online, IA ou gestão de vídeos (enquanto Etapa 4 não for liberada).

---

## Etapa 3 — Aplicativo Usuário Final & Visitante (React Native / Expo) *(+ eventual Web pública apenas se `D-01 = B`)*

- **Pré-requisito de entrada:** Etapas 1 e 2 aprovadas; decisões `D-01` a `D-04` do Portão 0 aplicadas. *(Não depende de decisão sobre vídeos `D-05`/`PF-01`, desde que permaneça integralmente sem vídeo, Bunny Stream, upload ou player. Nota sobre Busca `PF-04`: se a composição exata do Catálogo Interno ainda não estiver confirmada até aqui, a busca opera exclusivamente sobre o escopo documental já aprovado para E3 — Igrejas e Artistas públicos).*
- **Escopo exato:** Construção do app nativo em Expo (zero WebView/PWA como app, zero dados financeiros):
  - **Visitante:** busca interna determinística no escopo documental aprovado (`Tudo/Músicas/Pregações/Igrejas`, zero `"Orações"`), leitura de Bio da Igreja e vitrine do Artista; qualquer ação protegida redireciona ao login/cadastro sem gerar registro no banco.
  - **Usuário Autenticado:** identidade pública opcional separada dos dados privados; **Seguir** Igrejas/Artistas; solicitação manual de **Vínculo** via busca interna (zero QR); troca explícita de contexto entre múltiplas igrejas vinculadas conforme ADR **`D-02`**; envio/histórico de **Pedido de Oração** apenas com vínculo ativo; bloqueio pessoal (`user_blocks`) e denúncia (`moderation_reports` para perfis/conteúdos não-vídeo conforme **`D-03`**).
  - **Meu Espaço Artístico (Núcleo Básico não-vídeo):** criação/edição da vitrine pública, portfólio não-vídeo (`artist_portfolio_items`) e envio do formulário de qualificação manual (sem alteração automática de `operational_tier` e sem "Métricas básicas" salvo decisão expressa contrária em **`D-04`**).
  - **Central de Notificações Essenciais + Rate Limiting (`Fase 2C`):** vínculo decidido e resposta de oração (via `essential_notifications`) com preferência e opt-out; aplicação do rate limit nos endpoints de busca, solicitação de vínculo, envio de oração e denúncias.
- **Critérios de verificação especificados:**
  1. Isolamento multi-igreja no app: trocar entre Igreja A e Igreja B isola pedidos, avisos e permissões no servidor.
  2. Tentativa de pedir oração sem vínculo ativo é bloqueada na UI e rejeitada no backend/RLS sem criar vínculo nem pedido.
  3. Artista no *Meu Espaço Artístico* não possui caminho de UI nem API para autopromoção de `operational_tier`.
  4. Nenhum payload, tela ou cache offline armazena dados financeiros, PII privado de terceiros ou métricas analíticas bloqueadas (`OBS-25`), e o cache local é limpo integralmente no logout (`Governança §8`).
  5. Visitante não executa mutações autenticadas; contagens públicas só aparecem se e conforme autorizado explicitamente em `D-04`.
  6. Ausência verificada de: upload/player Bunny Stream (antes da Etapa 4), GX Orbital em produção, GX IA EX, `Observador PF-03` não autorizado, QR de vínculo e Booster.

---

## Etapa 4 — Mídia Própria (Bunny Stream + Vídeos) *(Estritamente Condicionada ao Portão Pré-Mídia: `D-05` + `PF-01`, além de `D-03` e `D-04`)*

- **Pré-requisito obrigatório de entrada (Portão Pré-Mídia — antes da Etapa 4):** Etapa 3 aprovada **E** fechamento formal do **Portão Pré-Mídia** pelo fundador + validação Bunny Stream cobrindo:
  - `D-05` completo: `PD-01` (`180,0s`), `PD-03` (player mobile Expo), `PD-04` (retenção original), `PD-05` (tetos anti-abuso e Circuit Breaker ~R$150/mês), `PD-06` + `OBS-32` (dono funcional `> 3:00` e `Vídeos Curtos §19`);
  - `PF-01`: confirmação contratual/técnica do plano Bunny Stream (upload efêmero, webhooks idempotentes, URLs assinadas e zero anúncios automáticos);
  - `D-03` (regra de denúncia de vídeo/comentário) e `D-04` (contagens públicas em vídeos).
  - *Regra de bloqueio:* Enquanto o Portão Pré-Mídia não for resolvido, a Etapa 4 permanece bloqueada e a pendência `D-05` **não é considerada aprovada por ausência de resposta**.
- **Escopo exato:**
  - Criação das 4 tabelas de mídia (`videos`, `video_comments`, `video_likes`, `saved_video_refs`);
  - Edge Function de autorização e emissão de upload seguro para Bunny Stream (segredos apenas server-side) com enforcement e rate limiting (`Fase 2D`) dos tetos `PD-05`;
  - Webhook idempotente Bunny Stream → Supabase (`draft → uploading → processing → published`);
  - Experiência vertical 9:16 de Vídeos Curtos (`≤ 3:00`) + suporte estrutural `> 3:00` conforme `PD-06`, 1 áudio ativo por vez, liberação de recursos fora da janela, zero anúncios VAST;
  - Atualização da busca interna *(incorporando vídeos próprios na expansão da Etapa 4; eventual ampliação adicional pende apenas de `Busca PF-04`)*, notificações (`essential_notifications` para comentário em vídeo) e anonimização de autor em encerramento de conta (`OBS-24`).
- **Critérios de verificação especificados:**
  1. Vídeos em `draft`, `uploading` ou `processing` jamais aparecem no feed, perfil ou busca pública.
  2. Nenhuma chave privada ou token de escrita do Bunny Stream está presente no bundle Expo ou Next.js client.
  3. Encerramento de conta (`OBS-24`) preserva vídeo público sem expor nome/foto/PII do ex-titular e apaga dados pessoais sem base legal.
  4. Zero VAST ou anúncio de terceiros carregado no player; retirada de circulação vs moderação gravam auditoria distinta (`moderation_actions_audit`).

---

## Etapa 5 — Endurecimento de Borda, Auditoria Final de Segurança e Aceite v1

- **Escopo exato:**
  - **Rate Limiting (`Fase 3` — validação e aceite final):** Testes de carga, simulação de abuso e validação objetiva de respostas `429` e cabeçalhos/limiares em todas as rotas ativas implementadas nas Etapas 1–4 (`auth`, mutações Web/Mobile e emissão de upload se a Etapa 4 estiver ativa);
  - Verificação transversal de `deleted_at`, convergência/unicidade `Pessoa ↔ Conta` e fluxos LGPD (`OBS-24`);
  - Auditoria de logs (`security_audit_logs` e `moderation_actions_audit`) garantindo ausência de tokens, senhas em claro ou PII em excesso;
  - Remoção/arquivamento dos simuladores legados de `arca-ex@c4ae8e1` e bateria completa de regressão dos 14 elos (derivando `auth.uid()` exclusivamente server-side), isolamento RLS em linhas e proteção de colunas (`GRANT`/`REVOKE`, `views` e projeções explícitas).
- **Critérios de saída para produção controlada:**
  1. **Zero pendências de Categoria D em aberto nos módulos efetivamente liberados nesta v1** (nenhum módulo pode entrar em produção com decisão estrutural pendente dentro do próprio escopo liberado).
  2. **Zero funcionalidades das Categorias B, C ou E implementadas indevidamente** (zero `GX Analytics Engine`, zero `GX IA EX`, zero `GX Orbital` em produção, zero busca externa YouTube/IA, zero `Observador PF-03` sem autorização expressa, zero QR de vínculo, zero cobrança/VAST e zero mídia/vídeo caso `D-05`/`PF-01` não tenha sido liberado).
  3. **Todas as decisões obrigatórias referentes aos módulos efetivamente liberados na v1 devidamente resolvidas** (`Portão 0` completo com `D-01` a `D-04` + `Portão Pré-Mídia` com `D-05`/`PF-01` caso a Etapa 4 integre a entrega; mantendo `D-05`/`PF-01` formalmente registradas como pendentes e não-aprovadas caso a entrega ocorra sem vídeo após E1–E3, além de manter isoladas e documentadas fora da v1 inicial as pendências de fases futuras: `GX Orbital`, `GX IA EX`, busca externa YouTube/IA, `Observador PF-03` e eventual ampliação futura além de `PF-04`).
  4. **Evidência objetiva de 100% dos testes obrigatórios executados e aprovados** (matriz completa de RLS em linhas + proteção de colunas sensíveis, cadeia canônica de 14 elos resolvendo `auth.uid()` exclusivamente no servidor, testes de carga `429` da Fase 3 de Rate Limiting, fluxos LGPD `OBS-24` e verificação negativa B/C/E).
  5. Termos jurídicos mínimos de LGPD (`OBS-24`) e responsabilidade de mídia validados pelo fundador.

---

## Controle Formal de Status: Especificação vs Implementação vs Execução vs Comprovação

| Domínio / Controle Obrigatório | Etapas Alvo | Especificação | Teste Implementado | Teste Executado | Resultado Comprovado |
|---|---|---|---|---|---|---|
| **1. Isolamento entre igrejas e múltiplos vínculos (`OBS-23` / `D-02`)** | E1, E2, E3, E5 | Definida neste plano | **NÃO** *(0 arquivos)* | **NÃO** | **Pendente** *(fase documental)* |
| **2. Bloqueio de pedido de oração/interação sem vínculo ativo (`OBS-03`, `OBS-36`)** | E1, E3, E5 | Definida neste plano | **NÃO** *(0 arquivos)* | **NÃO** | **Pendente** *(fase documental)* |
| **3. Impedimento de autopromoção do artista (`OBS-10` — `operational_tier`)** | E1, E2, E3 | Definida neste plano | **NÃO** *(0 arquivos)* | **NÃO** | **Pendente** *(fase documental)* |
| **4. Separação Web Admin vs Mobile (`403 Forbidden` por capability + 2FA)** | E1, E2, E3, E5 | Definida neste plano | **NÃO** *(0 arquivos)* | **NÃO** | **Pendente** *(fase documental)* |
| **5. Proteção de dados privados e campos sensíveis (RLS em linhas + `GRANT`/`REVOKE`, `views` e projeções explícitas em `accounts` / perfis / busca)** | E1, E3, E5 | Definida neste plano (`07` §7.3) | **NÃO** *(0 arquivos)* | **NÃO** | **Pendente** *(fase documental)* |
| **6. Auditoria sem exposição de tokens, senhas em claro ou PII em excesso** | E1, E2, E4, E5 | Definida neste plano | **NÃO** *(0 arquivos)* | **NÃO** | **Pendente** *(fase documental)* |
| **7. Validação integral da cadeia de 14 elos (`Governança §3`) resolvendo `auth.uid()` exclusivamente no servidor (sem ID do cliente)** | E1, E5 | Definida neste plano (`07` §7.3) | **NÃO** *(0 arquivos)* | **NÃO** | **Pendente** *(fase documental)* |
| **8. Rate Limiting em 3 fases coerentes (E1 política+auth/borda → E2/E3/E4 aplicação por rota → E5 testes de carga e aceite `429`)** | E1, E2, E3, E4, E5 | Definida neste plano (`03`, `07` §7.6) | **NÃO** *(0 arquivos)* | **NÃO** | **Pendente** *(fase documental)* |
| **9. Verificação negativa: zero B/C/E e zero `D` aberta nos módulos efetivamente liberados (Analytics, IA, Orbital, Observador PF-03, Busca externa, QR, VAST, Vídeo pré-`D-05`)** | E1, E2, E3, E4, E5 | Definida neste plano | **NÃO** *(0 arquivos)* | **NÃO** | **Pendente** *(fase documental)* |

---

## Etapas Posteriores (Pós-v1, Estritamente Fora da Construção Inicial)

Somente após v1 estável em produção e novas decisões formais do fundador:
- **Fase Futura P1:** Prototipagem e teste em aparelhos do **GX Orbital** (após fechar `PD-01..06` e `PF-01..03`).
- **Fase Futura P2:** Especificação dos 12 pré-requisitos de `Motores §13.6` + `IA EX PD-01..05` antes de habilitar ponte de IA ou busca externa Tube Gospel/YouTube.
- **Fase Futura P3:** Liberação controlada de `GX Analytics Engine`, estruturas multisede completas da Igreja, expansão profissional do Artista, `Booster Engine`, `Rádio Online` e `Plano Premium` conforme aprovações comerciais e jurídicas.
