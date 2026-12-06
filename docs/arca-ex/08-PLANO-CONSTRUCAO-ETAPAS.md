# 8. Plano de Construção em Etapas Verificáveis

**Regra de Ouro:** A execução técnica só começa **após o fechamento formal do Portão 0** pelo fundador e auditoria documental correspondente. Cada etapa só avança para a seguinte após satisfazer 100% dos seus critérios de verificação especificados.

> **Estado real do plano neste momento:** **Portão 0 consolidado (`ADR-001` a `ADR-004`), Etapa 1 concluída tecnicamente e Etapa 2 (Painel Administrativo Web `Next.js` + `2FA TOTP`) construída e verificada no ambiente isolado do Google AI Studio em 06/12/2026.** O pacote da Etapa 2 inclui 10 migrações SQL (mantendo as 20 tabelas e 16 enums da E1 + RPCs soberanas em `001000`), roteamento real em `apps/admin-web/` (`Next.js 16 App Router`) + servidor unificado em `:3000`, `2FA` RFC 6238 (`aal1 → aal2`), isolamento de 14 elos e revogação imediata (`ADR-002`), remoção integral dos simuladores legados de `arca-ex@c4ae8e1`, Rate Limiting Fase 2B (`429`), **`46/46` testes Vitest (`35/35` E1 + `11/11` E2) + `2/2` Deno `2.9.8` + `0` vulnerabilidades no `bun audit`**, documentado em [`entrega-etapa-2/`](./entrega-etapa-2/00-RESUMO-EXECUTIVO-ENTREGA-ETAPA-2.md). **Etapas 3, 4 e 5 permanecem NÃO iniciadas, e nenhuma migração ou teste ao vivo em Supabase Cloud/GoTrue remoto foi executado.** Aguarda auditoria independente do ChatGPT e autorização expressa do fundador para a **Etapa 3 (App Expo)**.

---

## Portão 0 — Decisão e Alinhamento (Pré-Etapa 1: `D-01` a `D-04` — **CONSOLIDADO DOCUMENTALMENTE**)

As decisões obrigatórias do **Portão 0 (`D-01` a `D-04`)** foram expressamente aprovadas pelo fundador em 06/12/2026:
1. **`D-01` — Superfície do usuário final ([`ADR-001`](./adrs/ADR-001-D01-superficie-usuario-final.md)) — Aprovada Alternativa A:**
   - Usuários finais e visitantes utilizarão **exclusivamente o aplicativo Expo (Android/iOS)**;
   - Painéis administrativos permanecem em **Next.js**;
   - **Não haverá interface pública Web para usuários finais na V1.**
2. **`D-02` — Troca de contexto entre igrejas ([`ADR-002`](./adrs/ADR-002-D02-troca-contexto-institucional-rls.md)) — Aprovada Alternativa A:**
   - O contexto institucional será validado **em tempo real no PostgreSQL/RLS**;
   - Cada operação protegida verifica a validade atual do vínculo e do contexto selecionado;
   - Revogações impedem novas operações protegidas imediatamente, sem depender da validade de claims antigos de JWT.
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
  7. *Verificação negativa de ausência:* conferência do schema confirma zero tabelas/rotas de Cat. B, C ou E, zero `@google/genai`/IA, zero `GX Analytics`/métricas de perfil, zero `Observador PF-03`, zero `videos`/Bunny Stream ativados e zero fluxo de vínculo por QR Code.

---

## Etapa 2 — Painel Administrativo Web (Next.js + 2FA) — **CONSTRUÍDA E VERIFICADA NO SANDBOX ISOLADO**

- **Pré-requisito de entrada:** 100% dos critérios da Etapa 1 executados e aprovados + autorização expressa do fundador (concedida para execução integral em ambiente isolado), aplicando `ADR-001` a `ADR-004`. *(Mantém zero vídeo, Bunny Stream, upload ou player).*
- **Escopo construído (`entrega-etapa-2/`):**
  1. **Painel Institucional da Igreja:** cadastro/Bio pública da igreja, controle de aceitação de solicitações, aprovação/recusa manual e revogação imediata de vínculos (`ADR-002`), gestão autônoma de funções (`church_roles`), permissões (`church_role_permissions`), ministérios (`church_ministries`) e unidades (`church_units`), publicação de comunicados/fotos não-vídeo (`church_contents`) e caixa de entrada/resposta de Pedidos de Oração (`prayer_responses`) respeitando `visibility_level` — **sem métricas de igreja (`D-04`)**.
  2. **Painel Soberano da Gestão Gospel X (com 2FA RFC 6238 obrigatório `aal2`):** verificação institucional de igrejas (`verify_church_institution`), fila de avaliação e aprovação manual de **Artista Profissional / Consolidado** (`review_artist_qualification` / `OBS-10`), fila central de denúncias conforme **`ADR-003` (`D-03`)** (5 estados, prioridades com exemplos orientativos de classificação e metas operacionais explícitas de `2h/24h/3du/5du` sem promessa de atendimento ininterrupto, 6 sanções proporcionais + medidas preventivas graves e auditoria imutável em `moderation_actions_audit` — sem inventar durações fixas ou rito de contestação pendentes em `ADR-003` §4.1), e **exclusivamente contadores operacionais internos limitados do proprietário** conforme **`ADR-004` (`D-04`)** (`totais de usuários`, `igrejas` e `vínculos ativos`).
  3. **Rate Limiting (`Fase 2B`):** aplicado nos endpoints administrativos e soberanos (`60 req/min → 429 Retry-After`), em conjunto com `apps/admin-web/` (`Next.js 16 App Router`) e `server.ts`.
  4. **Remoção de simuladores legados (`arca-ex@c4ae8e1`):** 15 módulos e 4 imagens antigas removidos integralmente.
- **Critérios de verificação executados (`tests/stage2` `11/11` + regressão `tests/stage1` `35/35`):**
  1. Nenhuma mutação administrativa funciona sem validação server-side + RLS + 2FA `aal2` no painel soberano (`tests/stage2/01` e `03`).
  2. Token `mobile` tentando acessar endpoints/middleware do Painel Web recebe `403 Forbidden` (`tests/stage2/01`).
  3. Líder de ministério/departamento restrito não lê pedidos marcados `pastoral_only` nem registros de outra igreja, e é bloqueado imediatamente após revogação (`tests/stage2/02`).
  4. Aprovações de vínculo, alterações de cargo/permissão, verificações de igreja, aprovações de artista e intervenções de moderação (`D-03`) gravam auditoria sem vazar tokens/PII em claro nem identidade do denunciante (`tests/stage2/03`).
  5. Painel não exibe métricas de igreja/artista (`D-04` / `GX Analytics §17`), contagens públicas, módulo financeiro/gateway/split, Rádio Online, `Observador PF-03`, IA ou gestão de vídeos (`tests/stage1/07` + `tests/stage2/02` e `03`). *(Integração ao vivo com GoTrue MFA e Supabase remoto permanece pendente para fase de implantação).*

---

## Etapa 3 — Aplicativo Usuário Final & Visitante (Expo Android/iOS — Exclusivo na V1 conforme `ADR-001`)

- **Pré-requisito de entrada:** Etapas 1 e 2 aprovadas, aplicando `ADR-001` a `ADR-004` (`D-01` Alt. A: exclusivamente Expo, sem Web pública na V1). *(Não depende de decisão sobre vídeos `D-05`/`PF-01`, desde que permaneça integralmente sem vídeo, Bunny Stream, upload ou player. Nota sobre Busca `PF-04`: se a composição exata do Catálogo Interno ainda não estiver confirmada até aqui, a busca opera exclusivamente sobre o escopo documental já aprovado para E3 — Igrejas e Artistas públicos).*
- **Escopo exato:** Construção do app nativo em Expo (Android/iOS — único cliente de usuário final/visitante na V1, zero WebView/PWA como app, zero dados financeiros):
  - **Visitante:** busca interna determinística no escopo documental aprovado (`Tudo/Músicas/Pregações/Igrejas`, zero `"Orações"`), leitura de Bio da Igreja e vitrine do Artista (**zero contagens públicas de seguidores/engajamento conforme `D-04`**); qualquer ação protegida redireciona ao login/cadastro sem gerar registro no banco.
  - **Usuário Autenticado:** identidade pública opcional separada dos dados privados; **Seguir** Igrejas/Artistas (sem exibir contagem pública de seguidores); solicitação manual de **Vínculo** via busca interna (zero QR); troca explícita de contexto entre múltiplas igrejas vinculadas validada em tempo real no PostgreSQL/RLS (`ADR-002`); envio/histórico de **Pedido de Oração** apenas com vínculo ativo; bloqueio pessoal (`user_blocks`) e denúncia/acompanhamento (`moderation_reports` para perfis/conteúdos não-vídeo conforme **`ADR-003`**).
  - **Meu Espaço Artístico (Núcleo Básico não-vídeo):** criação/edição da vitrine pública, portfólio não-vídeo (`artist_portfolio_items`) e envio do formulário de qualificação manual (sem alteração automática de `operational_tier`, **sem métricas de artista/"Métricas básicas" e sem contagens públicas conforme `ADR-004`**).
  - **Central de Notificações Essenciais + Rate Limiting (`Fase 2C`):** vínculo decidido e resposta de oração (via `essential_notifications`) com preferência e opt-out; aplicação do rate limit nos endpoints de busca, solicitação de vínculo, envio de oração e denúncias.
- **Critérios de verificação especificados:**
  1. Isolamento multi-igreja e revogação imediata no app (`ADR-002`): trocar entre Igreja A e Igreja B isola pedidos, avisos e permissões no servidor em tempo real, bloqueando imediatamente sessões cujo vínculo/cargo foi revogado.
  2. Tentativa de pedir oração sem vínculo ativo é bloqueada na UI e rejeitada no backend/RLS sem criar vínculo nem pedido.
  3. Artista no *Meu Espaço Artístico* não possui caminho de UI nem API para autopromoção de `operational_tier`.
  4. Nenhum payload, tela ou cache offline armazena dados financeiros, PII privado de terceiros, **métricas de igreja/artista** ou **contagens públicas** (`ADR-004`: curtidas, visualizações, seguidores e engajamentos ocultos), e o cache local é limpo integralmente no logout (`Governança §8`).
  5. Visitante não executa mutações autenticadas; nenhuma interface Web pública de usuário final existe na V1 (`ADR-001`).
  6. Ausência verificada de: upload/player Bunny Stream (antes da Etapa 4), GX Orbital em produção, GX IA EX, `Observador PF-03`, QR de vínculo e Booster.

---

## Etapa 4 — Mídia Própria (Bunny Stream + Vídeos) *(Estritamente Condicionada ao Portão Pré-Mídia: `D-05` + `PF-01`)*

- **Pré-requisito obrigatório de entrada (Portão Pré-Mídia — antes da Etapa 4):** Etapa 3 aprovada **E** fechamento formal do **Portão Pré-Mídia** pelo fundador + validação Bunny Stream cobrindo:
  - `D-05` completo: `PD-01` (`180,0s`), `PD-03` (player mobile no **Expo** conforme `D-01 = A`), `PD-04` (retenção original), `PD-05` (tetos anti-abuso e Circuit Breaker ~R$150/mês), `PD-06` + `OBS-32` (dono funcional `> 3:00` e `Vídeos Curtos §19`);
  - `PF-01`: confirmação contratual/técnica do plano Bunny Stream (upload efêmero, webhooks idempotentes, URLs assinadas e zero anúncios automáticos).
  - *Decisões já consolidadas do Portão 0 aplicadas automaticamente na Etapa 4:* **`ADR-001`** (consumo apenas no App Expo), **`ADR-003`** (notificação/participação do autor para esclarecimentos ou correções em vídeos/comentários sem poder decidir/apagar/encerrar, com denunciante sigiloso e zero remoção automática por denúncia única) e **`ADR-004`** (ocultação de todas as contagens públicas: curtidas, visualizações, seguidores e engajamento).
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
  - **Rate Limiting (`Fase 3` — validação e aceite final):** Testes de carga, simulação de abuso e validação objetiva de respostas `429` e cabeçalhos/limiares em todas as rotas ativas implementadas nas Etapas 1–4 (`auth`, mutações Web/Mobile e emissão de upload se a Etapa 4 estiver ativa);
  - Verificação transversal de `deleted_at`, convergência/unicidade `Pessoa ↔ Conta` e fluxos LGPD (`OBS-24`);
  - Validação completa das políticas aprovadas no Portão 0: superfície exclusivamente Expo para usuários finais/visitantes sem web pública (`ADR-001`), revogação imediata de contexto institucional via PostgreSQL/RLS independente de claims antigos de JWT (`ADR-002`), fluxo centralizado de denúncias/moderação com 5 estados auditáveis, 6 sanções, sigilo do denunciante e metas operacionais sem remoção automática (`ADR-003`), e ausência absoluta de métricas de igreja/artista ou contagens públicas (`ADR-004`);
  - Auditoria de logs (`security_audit_logs` e `moderation_actions_audit`) garantindo ausência de tokens, senhas em claro ou PII em excesso;
  - Remoção/arquivamento dos simuladores legados de `arca-ex@c4ae8e1` e bateria completa de regressão dos 14 elos (derivando `auth.uid()` exclusivamente server-side), isolamento RLS em linhas e proteção de colunas (`GRANT`/`REVOKE`, `views` e projeções explícitas).
- **Critérios de saída para produção controlada:**
  1. **Zero pendências de Categoria D em aberto nos módulos efetivamente liberados nesta v1** (nenhum módulo pode entrar em produção com decisão estrutural pendente dentro do próprio escopo liberado).
  2. **Zero funcionalidades das Categorias B, C ou E implementadas indevidamente** (zero `GX Analytics Engine`, zero métricas de igreja ou artista, zero contagens públicas de curtidas/visualizações/seguidores/engajamento, zero interface pública web de usuário final, zero `GX IA EX`, zero `GX Orbital` em produção, zero busca externa YouTube/IA, zero `Observador PF-03` sem autorização expressa, zero QR de vínculo, zero cobrança/VAST e zero mídia/vídeo caso `D-05`/`PF-01` não tenha sido liberado).
  3. **Todas as decisões obrigatórias referentes aos módulos efetivamente liberados na v1 cumpridas integralmente** (`Portão 0` consolidado via `ADR-001` a `ADR-004` para `D-01` a `D-04` + `Portão Pré-Mídia` com `D-05`/`PF-01` caso a Etapa 4 integre a entrega; mantendo `D-05`/`PF-01` formalmente registradas como pendentes e não-aprovadas caso a entrega ocorra sem vídeo após E1–E3, além de manter isoladas e documentadas fora da v1 inicial as pendências de fases futuras: `GX Orbital`, `GX IA EX`, busca externa YouTube/IA, `Observador PF-03` e eventual ampliação futura além de `PF-04`).
  4. **Evidência objetiva de 100% dos testes obrigatórios executados e aprovados** (matriz completa de RLS em linhas + proteção de colunas sensíveis, revogação imediata `D-02`, moderação e sigilo `D-03`, bloqueio de métricas/contagens `D-04`, cadeia canônica de 14 elos resolvendo `auth.uid()` exclusivamente no servidor, testes de carga `429` da Fase 3 de Rate Limiting, fluxos LGPD `OBS-24` e verificação negativa B/C/E).
  5. Termos jurídicos mínimos de LGPD (`OBS-24`), explicitação operacional das metas de primeira análise da moderação (`ADR-003` — metas operacionais, não garantias ininterruptas) e responsabilidade de mídia validados pelo fundador.

---

## Controle Formal de Status: Especificação vs Implementação vs Execução vs Comprovação

| Domínio / Controle Obrigatório | Etapas Alvo | Especificação | Teste Implementado | Teste Executado | Resultado Comprovado |
|---|---|---|---|---|---|
| **1. Isolamento entre igrejas, validação em tempo real e revogação imediata independente de JWT (`OBS-23` / `ADR-002`)** | E1, E2, E3, E5 | Definida (`ADR-002`) | **SIM (E1 + E2)** *(Teste 2 E1 + Teste 02 E2)* | **SIM (`PGlite` + API E2)** | **Aprovado em E1 (2/2) e E2 (4/4)** *(pendente E3/E5 e Supabase remoto)* |
| **2. Bloqueio de pedido de oração/interação sem vínculo ativo (`OBS-03`, `OBS-36`)** | E1, E3, E5 | Definida neste plano | **SIM (E1)** *(Teste 3)* | **SIM (E1 local `PGlite`)** | **Aprovado em E1 (7/7)** *(pendente E3/E5)* |
| **3. Impedimento de autopromoção do artista (`OBS-10` — `operational_tier`)** | E1, E2, E3 | Definida neste plano | **SIM (E1 + E2)** *(Teste 4 E1 + Teste 03 E2)* | **SIM (`PGlite` + RPC E2)** | **Aprovado em E1 (`OBS-10`) e E2 (`review_artist_qualification`)** *(pendente E3)* |
| **4. Separação exclusiva Expo Usuário Final/Visitante vs Next.js Admin (`ADR-001` — `403 Forbidden`, JWT `iss`/`aud`, `2FA` e `OBS-38`)** | E1, E2, E3, E5 | Definida (`ADR-001`) | **SIM (E1 + E2)** *(Teste 5 + Deno + Teste 01 E2)* | **SIM (`PGlite` + Edge + `deno 2.9.8` + Next Middleware)** | **Aprovado em E1 (`7/7` + `2/2` Deno) e E2 (`4/4` TOTP `aal2` + `403`)** *(pendente GoTrue/MFA ao vivo e E3/E5)* |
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
