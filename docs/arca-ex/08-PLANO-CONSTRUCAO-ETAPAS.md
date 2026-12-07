# 8. Plano de Construção em Etapas Verificáveis

**Regra de Ouro:** A execução técnica só começa **após o fechamento formal do Portão 0** pelo fundador e auditoria documental correspondente. Cada etapa só avança para a seguinte após satisfazer 100% dos seus critérios de verificação especificados.

> **Estado real do plano em 07/12/2026:**
> - **Etapa 1 (Fundação DB/RLS 14 Elos) e Etapa 2 (Painel Admin Web `Next.js` + `2FA TOTP`) concluídas e verificadas no ambiente isolado (`mode: 'isolated_pglite'`, `productionAuthReady: false`)**, com separação explícita em [`entrega-etapa-2/03-EXECUCAO-LIMITACOES-E-PENDENCIAS.md`](./entrega-etapa-2/03-EXECUCAO-LIMITACOES-E-PENDENCIAS.md) entre: **(a)** construção isolada concluída em `PGlite`, **(b)** integração externa futura (Supabase Cloud + GoTrue MFA + `next build`), **(c)** pendências de segurança para produção (segredo TOTP hoje em texto plano no `PGlite` local; desativação de `bootstrap-claim`/`status`; chaves obrigatórias) e **(d)** contratos preservados.
> - **Preservação retroativa:** os escopos executados e entregues nas Etapas 1 e 2 **NÃO são alterados retroativamente**.
> - **Nova `D-01 Rev.1` consolidada documentalmente (07/12/2026 — [`ADR-001 Rev.1`](./adrs/ADR-001-REV1-D01-tres-portas-entrada-v1.md)):** amplia a arquitetura de acesso futura para **3 portas integradas** (`App Expo`, `Navegador Web/PWA com páginas públicas indexáveis de igrejas` e `QR Code exclusivo por igreja`), **sem código novo implementado nesta entrega e sem iniciar a Etapa 3 ou qualquer nova etapa**.

---

## Portão 0 — Decisão e Alinhamento (Pré-Etapa 1: `D-01` a `D-04` — **CONSOLIDADO; `D-01` REVISADA EM 07/12/2026**)

As decisões obrigatórias do **Portão 0 (`D-01` a `D-04`)** foram aprovadas pelo fundador em 06/12/2026 (regendo E1 e E2), com atualização formal da **`D-01` em 07/12/2026**:
1. **`D-01` — Portas de Entrada e Superfícies de Acesso ([`ADR-001 Rev.1`](./adrs/ADR-001-REV1-D01-tres-portas-entrada-v1.md) · histórico em [`ADR-001`](./adrs/ADR-001-D01-superficie-usuario-final.md)):**
   - *(Histórico preservado — 06/12/2026):* Alternativa A original definia usuários finais exclusivamente no Expo e ausência de interface Web pública na V1 (base histórica das Etapas 1 e 2).
   - *(Revisão aprovada — 07/12/2026):* ARKA EX oferecerá **três portas de entrada integradas**: **(1)** Aplicativo **Expo** para Android e iOS; **(2)** **Navegador Web/PWA**, incluindo páginas públicas individuais e indexáveis de igrejas (URL/slug exclusivos, informações públicas, identidade visual, programação, contatos, SEO, metadados dinâmicos, `sitemap`, descoberta pelo Google mesmo sem app, cadastro/autenticação preservando a igreja de origem, redirecionamento pós-auth e instalação PWA); **(3)** **QR Code exclusivo por igreja** dinâmico, com opção de baixar e compartilhar, direcionando à igreja e habilitando convite institucional conforme `ADR-002 Rev.1` (vínculo básico mediante confirmação expressa, sem cargos/permissões automáticas).
2. **`D-02` — Troca de contexto entre igrejas e Convite Institucional ([`ADR-002 Rev.1`](./adrs/ADR-002-REV1-D02-vinculo-automatico-convite-rls.md) · base histórica em [`ADR-002`](./adrs/ADR-002-D02-troca-contexto-institucional-rls.md)) — Aprovada Alternativa A + Revisão 1 (`07/12/2026`):**
   - O contexto institucional será validado **em tempo real no PostgreSQL/RLS**;
   - Cada operação protegida verifica a validade atual do vínculo e do contexto selecionado;
   - Revogações impedem novas operações protegidas imediatamente, sem depender da validade de claims antigos de JWT;
   - **Revisão 1 (`07/12/2026`):** QR Code e endereço de convite da igreja geram vínculo institucional **`active` básico** automaticamente mediante autenticação, **confirmação expressa da pessoa** e validação server-side (sem fila manual, sem duplicação, registrando origem, preservando múltiplos vínculos existentes, sem alterar `verification_status` e com zero cargos/permissões administrativas); solicitações **sem** convite autorizado mantêm aprovação manual (`pending`).
3. **`D-03` — Moderação e denúncias ([`ADR-003`](./adrs/ADR-003-D03-moderacao-denuncias-v1.md)) — Aprovada Alternativa B + Política Operacional:**
   - Administração central recebe e controla todas as denúncias; em vídeos/comentários (E4), autor pode ser notificado e participar apenas para esclarecimentos/correções (sem decidir sozinho, apagar ou encerrar); identidade do denunciante oculta; denúncia isolada não remove conteúdo automaticamente;
   - Prioridades, exemplos orientativos de classificação e **metas iniciais para primeira análise** *(explicitamente **metas operacionais, não garantias de atendimento ininterrupto**)*: Crítica (`até 2h` — ameaças, risco imediato à segurança ou exposição grave de dados pessoais), Alta (`até 24h` — assédio grave, conteúdo perigoso ou violação séria), Normal (`até 3 dias úteis` — ofensas, spam e conteúdo inadequado), Baixa (`até 5 dias úteis` — problemas menores e conflitos de regras);
   - 6 sanções proporcionais (orientação/advertência, solicitação de correção, remoção/ocultação, restrição temporária de publicação/comentários, suspensão temporária da conta, suspensão definitiva em casos graves/reincidência) + medidas preventivas imediatas em situações graves;
   - Acompanhamento auditável: `Recebida` → `Em análise` → `Aguardando esclarecimentos` → `Decisão tomada` → `Encerrada`;
   - **Pendências de definição futura (`ADR-003` §4.1 — proibido fixar prazos ou regras por decisão técnica):** duração exata das restrições temporárias, duração exata das suspensões temporárias, e existência, condições e procedimento de contestação ou revisão de sanções;
   - **Exclusão expressa:** `Observador de Uso e Segurança (Busca PF-03)` permanece **fora da V1** sem autorização específica.
4. **`D-04` — Contagens e métricas ([`ADR-004`](./adrs/ADR-004-D04-contagens-e-metricas-v1.md)) — Decisão Aprovada:**
   - Liberar **somente contadores operacionais internos e limitados para o proprietário** (totais de usuários, igrejas e vínculos ativos);
   - Manter **bloqueadas as métricas de igreja e artista na V1**;
   - Manter **analytics avançado (`GX Analytics Engine`) fora da V1**;
   - **Ocultar todas as contagens públicas na V1** (curtidas, visualizações, seguidores e demais números de engajamento).
5. **Pendências mantidas isoladas (não aprovadas por omissão):**
   - **`D-05` + `PF-01` (`Portão Pré-Mídia`, pré-Etapa 4):** permanecem **pendentes**. A ausência de decisão sobre `D-05` não bloqueia as Etapas 1, 2 e 3 (100% sem vídeo, Bunny Stream, upload ou player), mas mantém a Etapa 4 bloqueada e `D-05` nunca aprovada por ausência de resposta;
   - **`Busca PF-04`:** específica da Busca (Etapa 3/Etapa 4); não bloqueia Etapas 1–2;
   - **`GX Orbital`, `GX IA EX`, `Observador PF-03`, Busca externa YouTube/IA:** estritamente fora da V1.

---

## Etapa 1 — Fundação de Banco, Auth e RLS de 14 Elos (Supabase)

- **Pré-requisito de entrada:** Auditoria independente do ChatGPT sobre esta consolidação do Portão 0 + autorização formal do fundador para iniciar a Etapa 1 (com `D-01` a `D-04` consolidados em `ADR-001` a `ADR-004`). A ausência de decisão sobre `D-05` / `PF-01` **não** impede a Etapa 1, desde que nenhuma estrutura ou funcionalidade de vídeo seja antecipada.
- **Escopo exato de migrações (20 tabelas sincronizadas com `07` §7.2 — zero tabelas de vídeo Bunny Stream e zero tabelas B/C/E):**
  - *Bloco 1 (Identidade):* `accounts`, `public_profiles`, `user_blocks`
  - *Bloco 2 (Perfis):* `churches`, `artist_profiles`
  - *Bloco 3 (Relacionamentos e 14 Elos):* `follows`, `church_memberships`, `church_units`, `church_ministries`, `church_roles`, `church_role_permissions`, `membership_role_assignments`
  - *Bloco 4 (Oração e Conteúdo não-vídeo):* `prayer_requests`, `prayer_responses`, `church_contents` *(restrito a textos/avisos/fotos)*, `artist_portfolio_items` *(restrito a vitrine/portfólio não-vídeo)*
  - *Bloco 5 (Moderação base, Auditoria e Notificações):* `moderation_reports` *(restrito inicialmente a alvos não-vídeo até E4)*, `moderation_actions_audit`, `security_audit_logs`, `essential_notifications` *(apenas eventos de vínculo/oração até E4)*
- **Auth, Governança, Proteção de Campos e Rate Limiting nesta etapa:**
  - Configuração limpa do Supabase Auth (E-mail verificado + Google OAuth convergindo via `auth.identities` em único `Usuário Final` 1:1 com `accounts.person_ref`) e fluxo de recuperação segura (`OBS-38`, sem senha paralela para conta Google).
  - Implementação da função `authorize_14_links(...)` (resolvendo conta exclusivamente via `auth.uid()`, validando `p_context_church_id` **em tempo real no PostgreSQL/RLS** conforme `ADR-002` — `D-02` Alt. A), políticas RLS (*default deny* por linha) e privilégios de coluna/`views`/projeções explícitas cobrindo **todos os 14 elos na ordem exata de `Governança §3`**.
  - Estruturação das tabelas `moderation_reports` e `moderation_actions_audit` com os 5 estados (`Recebida`, `Em análise`, `Aguardando esclarecimentos`, `Decisão tomada`, `Encerrada`), 4 prioridades, 6 sanções + medidas preventivas, proteção contra exclusão/decisão unilateral pelo denunciado e sigilo do denunciante (`ADR-003`), **sem fixar prazos rígidos para restrições/suspensões temporárias nem fluxo de contestação/revisão** enquanto pendentes em `ADR-003` §4.1.
  - Segregação de `capability/audience` Web Admin vs Mobile (`403 Forbidden`) na camada de Edge Middleware/Functions.
  - **Rate Limiting (`Governança §9.3` — Fase 1 e 2A):** definição arquitetural da política de limites por classe de rota + **ativação efetiva** do rate limit em Auth (login/verificação/recuperação) e borda base das Edge Functions.
- **Critérios de verificação especificados (Etapa 1 implementada, corrigida e verificada no AI Studio em `PGlite` `35/35` + runtime real `deno 2.9.8` `2/2`; pendente integração ao vivo em GoTrue/OAuth/MFA/Supabase remoto):**
  1. *Cadeia completa dos 14 elos:* suíte de testes unitários/RLS SQL cobrindo individualmente cada elo de `1. Pessoa` a `14. Período` (incluindo obtenção de conta exclusivamente via `auth.uid()`, validação em tempo real de `p_context_church_id` via `ADR-002`, expiração de `valid_until`, `revoked_at`, isolamento por `ministry_id`, `unit_id`, `scope_type`, `context_type` e combinação RLS + projeção/privilégios de coluna em `Dados acessíveis`).
  2. *Isolamento entre igrejas e efeito imediato de revogações (`ADR-002`):* usuário com vínculo `active` nas Igrejas A e B nunca lê/edita dados ou pedidos da Igreja B enquanto opera no contexto da Igreja A, e vice-versa; revogar vínculo, cargo ou permissão impede imediatamente novas operações protegidas **mesmo quando o cliente ainda apresenta JWT antigo não expirado**.
  3. *Bloqueio sem vínculo ativo:* usuário sem vínculo ou com vínculo `pending/rejected/ended/removed/blocked` recebe erro server-side ao tentar enviar Pedido de Oração ou mensagem institucional, sem criar vínculo nem pedido residual.
  4. *Trava de autopromoção e integridade de moderação (`OBS-10`, `ADR-003`):* chamada direta REST/RPC autenticada como artista tentando alterar `operational_tier` ou `verification_status` é bloqueada pelo RLS; autor denunciado não consegue decidir, apagar nem encerrar denúncia nem ler identidade do denunciante; denúncia isolada não dispara remoção automática.
  5. *Segregação Web vs Mobile (`Governança §8`, `ADR-001`):* token com capability `mobile` recebe `403 Forbidden` em rotas administrativas/soberanas/financeiras; recuperação de conta Google não cria credencial de senha local nem transfere cargo.
  6. *Proteção de dados privados, auditoria limpa e zero contagens públicas (`ADR-004`):* privilégios de coluna/`views`/projeções + RLS garantem que consultas públicas ou por vínculo nunca retornam e-mail/telefone privados de `accounts`/`auth.users` nem totais agregados públicos de seguidores; registros em `security_audit_logs` nunca gravam senhas, tokens, hashes secretos ou PII desnecessário.
  7. *Verificação negativa de ausência (referente ao escopo histórico da Etapa 1 em `06/12/2026`):* conferência do schema confirma zero tabelas/rotas de Cat. B, C ou E, zero `@google/genai`/IA, zero `GX Analytics`/métricas de perfil, zero `Observador PF-03`, zero `videos`/Bunny Stream ativados e zero fluxo de vínculo por QR Code antecipado nesta fundação *(o fluxo de convite QR/link da `ADR-002 Rev.1` pertence à migração aditiva futura da `Etapa 2B`)*.

---

## Etapa 2 — Painel Administrativo Web (Next.js + 2FA) — **CONSTRUÍDA NO SANDBOX ISOLADO (`isolated_pglite` — Preservação Não-Retroativa)**

- **Pré-requisito de entrada:** 100% dos critérios da Etapa 1 executados e aprovados + autorização expressa do fundador, mantendo escopo administrativo estritamente preservado sem alteração retroativa pela `D-01 Rev.1`. *(Zero vídeo, Bunny Stream, upload ou player).*
- **Escopo construído no adaptador isolado (`entrega-etapa-2/`):**
  1. **Painel Institucional da Igreja:** cadastro/Bio pública da igreja, controle de aceitação de solicitações, aprovação/recusa manual e revogação imediata de vínculos (`ADR-002`), gestão autônoma de funções (`church_roles`), permissões (`church_role_permissions`), ministérios (`church_ministries`) e unidades (`church_units`), publicação de comunicados/fotos não-vídeo (`church_contents`) e caixa de entrada/resposta de Pedidos de Oração (`prayer_responses`) respeitando `visibility_level` — **sem métricas de igreja (`D-04`)**.
  2. **Painel Soberano da Gestão Gospel X (com 2FA RFC 6238 obrigatório `aal2`):** verificação institucional de igrejas (`verify_church_institution`), fila de avaliação e aprovação manual de **Artista Profissional / Consolidado** (`review_artist_qualification` / `OBS-10`), fila central de denúncias conforme **`ADR-003` (`D-03`)** (5 estados, prioridades com exemplos orientativos e metas operacionais explícitas de `2h/24h/3du/5du` sem promessa de atendimento ininterrupto, 6 sanções proporcionais + medidas preventivas e auditoria em `moderation_actions_audit`), e **exclusivamente contadores operacionais internos limitados do proprietário** conforme **`ADR-004` (`D-04`)**.
  3. **Rate Limiting (`Fase 2B`):** aplicado nos endpoints administrativos e soberanos (`60 req/min → 429 Retry-After`), em conjunto com `apps/admin-web/` (`Next.js 16 App Router`) e `server.ts`.
  4. **Transparência e Limites de Produção (`entrega-etapa-2/03`):** o runtime reporta explicitamente `mode: 'isolated_pglite'` (`productionAuthReady: false`); login via `auth.stage2_credentials`, JWT local e armazenamento de `totp_secret_base32` **sem criptografia no `PGlite`** pertencem estritamente ao adaptador isolado de construção e não substituem o Supabase Auth/GoTrue MFA definitivo.
- **Critérios de verificação executados:** `tests/stage2` + regressão `tests/stage1` (`35/35`), Runtime Deno `2.9.8` (`2/2` na entrega original), `next typegen`, `tsc --noEmit` e `bun audit` (`0` vulnerabilidades). *(Integração ao vivo com GoTrue MFA, cifragem/remoção da tabela local TOTP e Supabase remoto permanecem como pendências obrigatórias da fase de adaptação externa).*

---

## Proposta de Organização para as Próximas Etapas (Impacto da Nova `D-01 Rev.1` — **NÃO INICIADA**)

Em respeito à regra de não alterar retroativamente as Etapas 1 e 2 e não iniciar código antes da resolução das dependências, consolida-se abaixo o impacto da **`D-01 Rev.1`** no sequenciamento futuro para aprovação do fundador:

### Dependências a Resolver Antes de Codificar a Nova `D-01`
1. **Domínio público e associação nativa (`D2B-01 Estrutura 1A aprovada` · escolha/registro do domínio pendentes):** estrutura de hosts consolidada na **Estrutura `1A`** (domínio raiz canônico para páginas públicas `/igrejas/<slug>`, PWA e endereços distintos de convite institucional `/i/...` ou `/convite/...` + subdomínio `admin.<dominio>` separado para Painel Admin/Soberano); restam pendentes a **escolha do nome e registro DNS do domínio pelo fundador** e a configuração futura de Universal Links (iOS) / App Links (Android).
2. **Fluxo de entrada ao abrir URL/QR no navegador mobile:** exibição da página pública ou tela de convite da igreja com oferta explícita *"Instalar PWA"* e/ou *"Abrir no App Expo"* após sua entrega.
3. **Regra de exibição e indexação SEO para `verification_status` (`D2B-02` e `D2B-07` — pendentes):** definir se igrejas com status `pending` já geram página pública acessível (com `noindex`) e/ou aceitam convite automático via QR, ou se somente igrejas `verified` liberam esses fluxos.
4. **Escopo no Web/PWA, identificador de QR/rotação e capability (`D2B-03`, `D2B-04`, `D2B-05`, `D2B-08`, `D2B-09` — pendentes):** confirmar ações autenticadas no próprio PWA (`D2B-03`), identificador imutável do QR (`D2B-04`), capability `web_consumer` (`D2B-05`), regras de reingresso para estados prévios (`D2B-08`) e rotação/revogação de convites (`D2B-09`), mantendo `403` absoluto em rotas `web_admin`.
5. **Impacto na Etapa 4 (`D2B-06` · `D-01 Rev.1 × D-05 PD-03` — pendente para E4):** definir no Portão Pré-Mídia se vídeos futuros também serão reproduzidos na página pública Web/PWA da igreja ou apenas no App Expo.

### Frente Adicional Proposta — Etapa 2B: Páginas Públicas de Igrejas, Web/PWA, SEO e QR Code no Painel (**NÃO INICIADA**)
- **Escopo estritamente isolado (100% sem vídeo, sem Bunny Stream, sem cargos automáticos via QR):**
  1. **Projeção pública estrita por igreja (`/igrejas/[slug]`):** identidade visual, nome, denominação, descrição, programação/horários, contatos e links públicos — **proibição absoluta** de expor PII de membros, pedidos de oração, dados financeiros, dados administrativos ou contagens públicas (`ADR-004`).
  2. **SEO Técnico:** metadados dinâmicos (`title`, `description`, `OpenGraph`, URL canônica) e `sitemap` dinâmico para indexação orgânica no Google.
  3. **PWA Instalável:** manifesto Web App + experiência instalável no navegador, garantindo cache offline seguro **apenas** de ativos públicos estáticos (jamais cacheando dados privados ou administrativos).
  4. **Autenticação com Preservação de Igreja/Convite de Origem:** fluxos de cadastro/login preservando `origin_church` e `invite_ref`; via QR Code/convite autorizado, exige **confirmação expressa** para ativar vínculo básico automático (`ADR-002 Rev.1`); sem convite autorizado, mantém aprovação manual (`pending`).
  5. **QR Code e Endereço de Convite Exclusivo no Painel da Igreja:** geração dinâmica do QR Code e endereço de convite da igreja com opções de baixar (`SVG`/`PNG`) e compartilhar no painel administrativo — permitindo vínculo básico automático pós-confirmação expressa (registrando origem, impedindo duplicidades, preservando vínculos existentes e mantendo zero cargos/permissões automáticas e verificação institucional independente).
- **Pacote completo de especificação funcional, fluxogramas, matrizes e pendências (`D2B-01` a `D2B-09`):** [`etapa-2b-especificacao/00-ESPECIFICACAO-ETAPA-2B.md`](./etapa-2b-especificacao/00-ESPECIFICACAO-ETAPA-2B.md) e [`05-REGISTRO-DECISOES-PENDENTES-E2B.md`](./etapa-2b-especificacao/05-REGISTRO-DECISOES-PENDENTES-E2B.md).

---

## Etapa 3 — Aplicativo Usuário Final & Visitante (Expo Android/iOS — Integrado às Três Portas da `D-01 Rev.1`)

- **Pré-requisito de entrada:** Etapas 1 e 2 aprovadas + definição do encaixe entre **Etapa 2B (`Web/PWA/QR`)** e **Etapa 3 (`Expo`)**, aplicando `ADR-001 Rev.1` a `ADR-004`. *(Não depende de decisão sobre vídeos `D-05`/`PF-01`, desde que permaneça 100% sem vídeo).*
- **Escopo exato:** Construção do app nativo obrigatório em **React Native / Expo** (Android/iOS — zero WebView substituindo o app, zero dados financeiros, integrado às URLs públicas de igrejas e QR Code via Universal/App Links):
  - **Visitante:** busca interna determinística no escopo documental aprovado (`Tudo/Músicas/Pregações/Igrejas`, zero `"Orações"`), leitura de Bio da Igreja e vitrine do Artista (**zero contagens públicas de seguidores/engajamento conforme `D-04`**); qualquer ação protegida redireciona ao login/cadastro preservando a igreja de origem.
  - **Usuário Autenticado:** identidade pública opcional separada dos dados privados; **Seguir** Igrejas/Artistas (sem exibir contagem pública de seguidores); solicitação **manual** de **Vínculo** via busca interna (sem convite); **aceite de vínculo básico automático** apenas quando ingressar via QR Code / endereço de convite oficial mediante **confirmação expressa** (`ADR-002 Rev.1`); troca explícita de contexto entre múltiplas igrejas vinculadas validada em tempo real no PostgreSQL/RLS (`ADR-002`); envio/histórico de **Pedido de Oração** apenas com vínculo ativo; bloqueio pessoal (`user_blocks`) e denúncia/acompanhamento (`moderation_reports` para perfis/conteúdos não-vídeo conforme **`ADR-003`**).
  - **Meu Espaço Artístico (Núcleo Básico não-vídeo):** criação/edição da vitrine pública, portfólio não-vídeo (`artist_portfolio_items`) e envio do formulário de qualificação manual (sem alteração automática de `operational_tier`, **sem métricas de artista/"Métricas básicas" e sem contagens públicas conforme `ADR-004`**).
  - **Central de Notificações Essenciais + Rate Limiting (`Fase 2C`):** vínculo decidido e resposta de oração (via `essential_notifications`) com preferência e opt-out; aplicação do rate limit nos endpoints de busca, solicitação de vínculo, envio de oração e denúncias.
- **Critérios de verificação especificados:**
  1. Isolamento multi-igreja e revogação imediata no app (`ADR-002`): trocar entre Igreja A e Igreja B isola pedidos, avisos e permissões no servidor em tempo real, bloqueando imediatamente sessões cujo vínculo/cargo foi revogado.
  2. Tentativa de pedir oração sem vínculo ativo é bloqueada na UI e rejeitada no backend/RLS sem criar vínculo nem pedido.
  3. Artista no *Meu Espaço Artístico* não possui caminho de UI nem API para autopromoção de `operational_tier`.
  4. Nenhum payload, tela ou cache offline armazena dados financeiros, PII privado de terceiros, **métricas de igreja/artista** ou **contagens públicas** (`ADR-004`: curtidas, visualizações, seguidores e engajamentos ocultos), e o cache local é limpo integralmente no logout (`Governança §8`).
  5. Visitante não executa mutações autenticadas nem cria vínculo apenas ao ler QR Code sem confirmação expressa; a superfície Web Pública/PWA (`ADR-001 Rev.1`) permanece estritamente separada do Painel Admin/Soberano (`403` para tokens `mobile` e `web_consumer`), sem substituir o App Expo nativo por WebView.
  6. Ausência verificada de: upload/player Bunny Stream (antes da Etapa 4), GX Orbital em produção, GX IA EX, `Observador PF-03`, vínculo silencioso sem confirmação expressa via QR, concessão de cargos/permissões via QR Code e Booster.

---

## Etapa 4 — Mídia Própria (Bunny Stream + Vídeos) *(Estritamente Condicionada ao Portão Pré-Mídia: `D-05` + `PF-01`)*

- **Pré-requisito obrigatório de entrada (Portão Pré-Mídia — antes da Etapa 4):** Etapa 3 aprovada **E** fechamento formal do **Portão Pré-Mídia** pelo fundador + validação Bunny Stream cobrindo:
  - `D-05` completo: `PD-01` (`180,0s`), `PD-03` (player no **Expo** **e definição explícita sobre exibição ou não de vídeos na página pública Web/PWA da igreja** pós-`D-01 Rev.1`), `PD-04` (retenção original), `PD-05` (tetos anti-abuso e Circuit Breaker ~R$150/mês), `PD-06` + `OBS-32` (dono funcional `> 3:00` e `Vídeos Curtos §19`);
  - `PF-01`: confirmação contratual/técnica do plano Bunny Stream (upload efêmero, webhooks idempotentes, URLs assinadas e zero anúncios automáticos).
  - *Decisões já consolidadas do Portão 0 aplicadas automaticamente na Etapa 4:* **`ADR-001 Rev.1`**, **`ADR-003`** (notificação/participação do autor para esclarecimentos ou correções em vídeos/comentários sem poder decidir/apagar/encerrar, com denunciante sigiloso e zero remoção automática por denúncia única) e **`ADR-004`** (ocultação de todas as contagens públicas: curtidas, visualizações, seguidores e engajamento).
  - *Regra de bloqueio:* Enquanto o Portão Pré-Mídia não for resolvido, a Etapa 4 permanece bloqueada e a pendência `D-05` **não é considerada aprovada por ausência de resposta**.
- **Escopo exato:**
  - Criação das 4 tabelas de mídia (`videos`, `video_comments`, `video_likes`, `saved_video_refs`);
  - Edge Function de autorização e emissão de upload seguro para Bunny Stream (segredos apenas server-side) com enforcement e rate limiting (`Fase 2D`) dos tetos `PD-05`;
  - Webhook idempotente Bunny Stream → Supabase (`draft → uploading → processing → published`);
  - Experiência vertical 9:16 de Vídeos Curtos (`≤ 3:00`) no App Expo + suporte estrutural `> 3:00` conforme `PD-06`, 1 áudio ativo por vez, liberação de recursos fora da janela, zero anúncios VAST e **zero contagens públicas (`D-04`)**;
  - Atualização da busca interna *(incorporando vídeos próprios na expansão da Etapa 4; eventual ampliação adicional pende apenas de `Busca PF-04`)*, notificações (`essential_notifications` para comentário em vídeo e solicitação de esclarecimento ao autor `D-03`) e anonimização de autor em encerramento de conta (`OBS-24`).
- **Critérios de verificação especificados:**
  1. Vídeos em `draft`, `uploading` ou `processing` jamais aparecem no feed, perfil ou busca pública.
  2. Nenhuma chave privada ou token de escrita do Bunny Stream está presente no bundle Expo ou Next.js client.
  3. Encerramento de conta (`OBS-24`) preserva vídeo público sem expor nome/foto/PII do ex-titular e apaga dados pessoais sem base legal.
  4. Zero VAST ou anúncio de terceiros carregado no player; zero contador numérico público de visualizações/curtidas/seguidores exibido ou retornado (`ADR-004`); denúncia de vídeo/comentário permite esclarecimento do autor sem revelar denunciante nem permitir decisão/exclusão unilateral (`ADR-003`).

---

## Etapa 5 — Endurecimento de Borda, Auditoria Final de Segurança e Aceite v1

- **Escopo exato:**
  - **Rate Limiting (`Fase 3` — validação e aceite final):** Testes de carga, simulação de abuso e validação objetiva de respostas `429` e cabeçalhos/limiares em todas as rotas ativas implementadas nas Etapas 1–4 (`auth`, páginas públicas/QR, mutações Web/Mobile e emissão de upload se a Etapa 4 estiver ativa);
  - Verificação transversal de `deleted_at`, convergência/unicidade `Pessoa ↔ Conta` e fluxos LGPD (`OBS-24`), além de auditoria SEO/privacidade nas páginas públicas de igrejas e política de cache seguro do PWA;
  - Validação completa das políticas aprovadas no Portão 0 e revisões: três portas integradas (`ADR-001 Rev.1`), vínculo básico automático por convite/QR exclusivamente mediante confirmação expressa e zero cargos (mantendo aprovação manual fora de convites) + revogação imediata de contexto institucional via PostgreSQL/RLS independente de claims antigos de JWT (`ADR-002` / `ADR-002 Rev.1`), fluxo centralizado de denúncias/moderação com 5 estados auditáveis, 6 sanções, sigilo do denunciante e metas operacionais sem remoção automática (`ADR-003`), e ausência absoluta de métricas de igreja/artista ou contagens públicas (`ADR-004`);
  - Auditoria de logs (`security_audit_logs` e `moderation_actions_audit`) garantindo ausência de tokens, senhas em claro ou PII em excesso;
  - Bateria completa de regressão dos 14 elos (derivando `auth.uid()` exclusivamente server-side), isolamento RLS em linhas e proteção de colunas (`GRANT`/`REVOKE`, `views` e projeções explícitas).
- **Critérios de saída para produção controlada:**
  1. **Zero pendências de Categoria D em aberto nos módulos efetivamente liberados nesta v1** (nenhum módulo pode entrar em produção com decisão estrutural pendente dentro do próprio escopo liberado).
  2. **Zero funcionalidades das Categorias B, C ou E implementadas indevidamente** (zero `GX Analytics Engine`, zero métricas de igreja ou artista, zero contagens públicas de curtidas/visualizações/seguidores/engajamento, zero `GX IA EX`, zero `GX Orbital` em produção, zero busca externa YouTube/IA, zero `Observador PF-03` sem autorização expressa, zero vínculo silencioso sem confirmação expressa ou concessão de cargo via QR Code, zero substituição do App Expo por WebView, zero cobrança/VAST e zero mídia/vídeo caso `D-05`/`PF-01` não tenha sido liberado).
  3. **Todas as decisões obrigatórias referentes aos módulos efetivamente liberados na v1 cumpridas integralmente** (`Portão 0` consolidado via `ADR-001 Rev.1`, `ADR-002 Rev.1`, `ADR-003` e `ADR-004` + adaptação definitiva ao Supabase GoTrue MFA e remoção integral do adaptador `PGlite` antes de produção aberta + `Portão Pré-Mídia` com `D-05`/`PF-01` caso a Etapa 4 integre a entrega).
  4. **Evidência objetiva de 100% dos testes obrigatórios executados e aprovados** (matriz completa de RLS em linhas + proteção de colunas sensíveis, revogação imediata `D-02`, convite/QR com confirmação expressa e permissões básicas + manutenção da aprovação manual fora de convite `ADR-002 Rev.1`, moderação e sigilo `D-03`, bloqueio de métricas/contagens `D-04`, separação de página pública/PWA/QR `D-01 Rev.1`, cadeia canônica de 14 elos resolvendo `auth.uid()` exclusivamente no servidor, testes de carga `429` da Fase 3 de Rate Limiting, fluxos LGPD `OBS-24` e verificação negativa B/C/E).
  5. Termos jurídicos mínimos de LGPD (`OBS-24`), explicitação operacional das metas de primeira análise da moderação (`ADR-003` — metas operacionais, não garantias ininterruptas) e responsabilidade de mídia validados pelo fundador.

---

## Controle Formal de Status: Especificação vs Implementação vs Execução vs Comprovação

| Domínio / Controle Obrigatório | Etapas Alvo | Especificação | Teste Implementado | Teste Executado | Resultado Comprovado |
|---|---|---|---|---|---|
| **1. Isolamento entre igrejas, validação em tempo real e revogação imediata independente de JWT (`OBS-23` / `ADR-002`)** | E1, E2, E3, E5 | Definida (`ADR-002`) | **SIM (E1 + E2)** *(Teste 2 E1 + Teste 02 E2)* | **SIM (`PGlite` + API E2)** | **Aprovado em E1 (2/2) e E2 (4/4)** *(pendente E3/E5 e Supabase remoto)* |
| **2. Bloqueio de pedido de oração/interação sem vínculo ativo (`OBS-03`, `OBS-36`)** | E1, E3, E5 | Definida neste plano | **SIM (E1)** *(Teste 3)* | **SIM (E1 local `PGlite`)** | **Aprovado em E1 (7/7)** *(pendente E3/E5)* |
| **3. Impedimento de autopromoção do artista (`OBS-10` — `operational_tier`)** | E1, E2, E3 | Definida neste plano | **SIM (E1 + E2)** *(Teste 4 E1 + Teste 03 E2)* | **SIM (`PGlite` + RPC E2)** | **Aprovado em E1 (`OBS-10`) e E2 (`review_artist_qualification`)** *(pendente E3)* |
| **4. Separação de capabilities (`web_admin` vs `mobile`), Três Portas (`ADR-001 Rev.1`), `2FA`, `OBS-38` e honestidade `isolated_pglite`** | E1, E2, E2B, E3, E5 | Definida (`ADR-001 Rev.1`) | **SIM (E1 + E2)** *(Teste 5 + Deno + Teste 01 E2)* | **SIM (`PGlite` + Edge + `deno 2.9.8` + Next Middleware)** | **Aprovado em E1 (`7/7` + `2/2` Deno) e E2 (`5/5` TOTP `aal2`, `403`, guarda `isolated_pglite`)** *(pendente GoTrue/MFA ao vivo, E2B e E3/E5)* |
| **5. Proteção de dados privados e campos sensíveis (RLS em linhas + `GRANT`/`REVOKE`, `views` e projeções explícitas em `accounts` / perfis / busca)** | E1, E2, E3, E5 | Definida neste plano (`07` §7.3) | **SIM (E1 + E2)** *(Teste 6 E1 + `pastoral_only` Teste 02 E2)* | **SIM (E1/E2 `PGlite`)** | **Aprovado em E1 (5/5) e E2 (`pastoral_only` oculto para líder)** *(pendente E3/E5)* |
| **6. Moderação centralizada (`ADR-003`): 5 estados, 6 sanções, sigilo do denunciante, zero remoção automática e zero decisão/exclusão pelo autor** | E1, E2, E3, E4, E5 | Definida (`ADR-003`) | **SIM (E1 + E2)** *(Teste 4 E1 + Teste 03 E2)* | **SIM (`PGlite` + Fila Soberana E2)** | **Aprovado em E1 (4/4) e E2 (fluxo completo 5 estados + auditoria)** *(pendente E3–E5)* |
| **7. Bloqueio de métricas/contagens (`ADR-004`): contadores operacionais apenas ao proprietário, zero métricas igreja/artista e zero contagens públicas** | E2, E3, E4, E5 | Definida (`ADR-004`) | **SIM (E1 + E2)** *(Teste 6 E1 + Teste 03 E2)* | **SIM (`PGlite` + API E2)** | **Aprovado em E1 e E2 (UI/API soberana com 3 totais; zero métricas em igreja/artista)** *(pendente E3–E5)* |
| **8. Auditoria sem exposição de tokens, senhas em claro ou PII em excesso** | E1, E2, E4, E5 | Definida neste plano | **SIM (E1 + E2)** *(Teste 6 E1 + Teste 03 E2)* | **SIM (`PGlite` + Edge + API E2)** | **Aprovado em E1 e E2** *(trigger + sanitizador + logs limpos no Painel Soberano)* |
| **9. Validação integral da cadeia de 14 elos (`Governança §3`) resolvendo `auth.uid()` exclusivamente no servidor (sem ID do cliente)** | E1, E2, E5 | Definida neste plano (`07` §7.3) | **SIM (E1 + E2)** *(Teste 1 E1 + CRUD Teste 02 E2)* | **SIM (E1/E2 `PGlite`)** | **Aprovado em E1 (7/7 elos 1–14) e E2 (Painel Igreja 14 elos)** *(regressão final na E5)* |
| **10. Rate Limiting em 3 fases coerentes (E1 política+auth/borda → E2/E3/E4 aplicação por rota → E5 testes de carga e aceite `429`)** | E1, E2, E3, E4, E5 | Definida neste plano (`03`, `07` §7.6) | **SIM (E1 Fase 1+2A + E2 Fase 2B)** *(Teste 5 E1 + Deno + Teste 01 E2)* | **SIM (Edge + `deno 2.9.8` + API Admin E2)** | **Aprovado em E1 e E2 (`60/min → 429 Retry-After` em mutações `/api/admin/*`)** *(pendente E3–E5)* |
| **11. Verificação negativa: zero B/C/E, zero `@google/genai` em manifests/lockfile e enums estritos E1** | E1, E2, E3, E4, E5 | Definida neste plano | **SIM (E1 + E2)** *(Teste 7 E1 + Teste 01/02 E2)* | **SIM (`PGlite` + Estático + `bun audit`)** | **Aprovado em E1 (3/3) e E2 (`404` rotas bloqueadas + `403` vídeo + `0` vulns)** *(repetir em E3–E5)* |

---

## Etapas Posteriores (Pós-v1, Estritamente Fora da Construção Inicial)

Somente após v1 estável em produção e novas decisões formais do fundador:
- **Fase Futura P1:** Prototipagem e teste em aparelhos do **GX Orbital** (após fechar `PD-01..06` e `PF-01..03`).
- **Fase Futura P2:** Especificação dos 12 pré-requisitos de `Motores §13.6` + `IA EX PD-01..05` antes de habilitar ponte de IA ou busca externa Tube Gospel/YouTube.
- **Fase Futura P3:** Liberação controlada de `GX Analytics Engine`, estruturas multisede completas da Igreja, expansão profissional do Artista, `Booster Engine`, `Rádio Online` e `Plano Premium` conforme aprovações comerciais e jurídicas.
