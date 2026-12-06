# 9. Consolidação Documental — Resposta à Auditoria Independente #1 (ChatGPT)

**Data:** 05/12/2026  
**Escopo desta rodada:** Exclusivamente correção e consolidação documental sobre `docs/arca-ex/`.  
**Autorização vigente:** **ZERO implementação de código de produto, migração SQL ou interface.**

---

## 9.1 Declaração Explícita de Ausência de Implementação de Código

Declara-se formalmente que, nesta rodada documental:
- **Nenhum código de produto** (`src/`, Next.js, Expo, Express ou Edge Functions) foi criado, alterado ou executado;
- **Nenhuma migração SQL, tabela PostgreSQL ou política RLS** foi aplicada no Supabase;
- **Nenhum teste automatizado ou manual** foi implementado ou executado (todos permanecem no estado `Especificação Definida | Implementado: NÃO | Executado: NÃO | Comprovado: Pendente`);
- O repositório irmão `gospelx-ex`, a base oficial no Notion e ambientes externos permanecem **100% intocados**.

---

## 9.2 Resposta Ponto a Ponto à Auditoria Independente (Pontos 1 a 8)

| Ponto | Exigência da Auditoria | Como Foi Tratado | Documentos Atualizados |
|---|---|---|---|
| **1. Coerência entre escopo, arquitetura e etapas** | Conferência cruzada entre `02`, `03`, `07` e `08` garantindo destino exato para toda Categoria A, exclusão de B/C/D/E e bloqueio de itens condicionados. | Todos os requisitos #1–#23 de `02` e #1–#12 de `03` receberam mapeamento explícito por etapa (`Etapas 1–5`), adicionou-se o **Mapa Resumido de Destino por Etapa (`03` §3.4)**, separou-se explicitamente conteúdo não-vídeo (`Etapas 2–3`) de mídia condicionada (`Etapa 4`) e corrigiu-se o disparo de notificação de comentários em vídeo para ocorrer somente após a `Etapa 4`. | `02`, `03`, `07`, `08` |
| **2. Modelo de dados e etapas de implementação** | Reconciliar todas as tabelas citadas em `07` com a lista reduzida anterior da Etapa 1 em `08` por meio de uma matriz de rastreabilidade tabela por tabela. | Criada em `07` §7.2 a **Matriz Completa de Rastreabilidade de Tabelas (24 tabelas)** com finalidade, requisito aprovado, etapa de criação, dependências e situação (`Liberada pós-Portão 0` vs `Depende de Decisão`). Todas as **20 tabelas estruturais** (`accounts`, `public_profiles`, `user_blocks`, `churches`, `artist_profiles`, `follows`, `church_memberships`, `church_units`, `church_ministries`, `church_roles`, `church_role_permissions`, `membership_role_assignments`, `prayer_requests`, `prayer_responses`, `church_contents`, `artist_portfolio_items`, `moderation_reports`, `moderation_actions_audit`, `security_audit_logs`, `essential_notifications`) foram explicitadas na **Etapa 1** de `08`, e as **4 tabelas de vídeo** (`videos`, `video_comments`, `video_likes`, `saved_video_refs`) foram travadas exclusivamente na **Etapa 4**. | `07` (§7.2), `08` (Etapas 1 e 4) |
| **3. Cadeia canônica de autorização de 14 elos** | Preservar ordem exata de `Governança §3` e demonstrar mapeamento explícito dos 14 elos no PostgreSQL, RLS e testes, sem redução, fusão ou omissão. | Criada em `07` §7.3 a **Tabela de Mapeamento Relacional, RLS e Verificação dos 14 Elos** mantendo rigorosamente a ordem canônica (`1. Pessoa` a `14. Período`), incluindo `church_roles` (elo 5), `church_role_permissions` (elos 8–11: `Recurso`, `Permissão`, `Ação`, `Dados acessíveis`), `Escopo` (elo 12), `Contexto` (elo 13) e `Período` (elo 14: `valid_from`, `valid_until`, `revoked_at`), além de assinatura conceitual da função `authorize_14_links(...)` e testes exigidos na Etapa 1 e Etapa 5 de `08`. | `07` (§7.3), `08` (Etapas 1 e 5) |
| **4. Separação entre vídeos e fundação inicial (`D-05`)** | Separar o que é fundação inicial sem vídeo, o que só pode ser construído após decisões do fundador (`D-05`, `D-03`) e o que depende de confirmação do Bunny Stream (`PF-01`). | Criada em `07` §7.4 a **Separação em 3 Camadas (`D-05` + `PF-01`)**: Camada A (Etapas 1–3 não-vídeo), Camada B (construção de schema/player condicionada a `PD-01`, `PD-03`, `PD-04`, `PD-05`, `PD-06`/`OBS-32`, `D-03`, `D-04`) e Camada C (ativação dependente de confirmação contratual/técnica Bunny Stream `PF-01`). Reforçado que presença na Categoria A não autoriza ativar upload/reprodução antes do Portão pré-Etapa 4. | `02`, `03`, `05`, `07` (§7.4), `08` (Etapa 4) |
| **5. Contadores e métricas — `D-04` (`OBS-25` × `Hub §7`)** | Separar explicitamente contadores operacionais internos soberanos, métricas pessoais/gerenciais de igrejas e artistas e contagens públicas de curtidas/comentários/seguidores sem presumir desbloqueio automático. | Criada em `07` §7.5 a matriz de **Separação Estrita de Contadores e Métricas (`D-04`)** e atualizadas as descrições em `02` (#16, #31), `03` (#5, #8, #9, #11), `05` (`D-04`) e `08` (Portão 0, Etapas 2 e 3). Ressaltado que `Vídeos Curtos §11.1` vincula métricas públicas ao `GX Analytics Engine`, mantendo `"Métricas básicas"` (`Perfil Artista §6`) e contagens públicas estritamente dependentes da decisão do fundador em `D-04`. | `02`, `03`, `05`, `07` (§7.5), `08` |
| **6. Decisões `D-01` a `D-05` estritamente pendentes** | Garantir zero resposta pré-selecionada, zero padrão presumido e nenhuma recomendação de engenharia tratada como decisão aprovada. | Removida toda redação que tratava Opção A de `D-02` como ADR definida (`05`, `07` §7.2/§7.6, `08` Portão 0) ou encaminhamento de `D-03` como fechado (`03` #12). Todas as cinco decisões (`D-01` a `D-05`) em `05` Bloco D1 e `08` Portão 0 agora apresentam alternativas neutras e equivalentes aguardando deliberação exclusiva do fundador. | `02`, `03`, `05`, `07`, `08` |
| **7. Critérios de aceite e testes** | Garantir critérios verificáveis por etapa (isolamento multi-igreja/vínculos, oração sem vínculo, autopromoção artista, Web vs Mobile `403`/2FA, dados privados, auditoria limpa, ausência de bloqueados) separando especificação, implementação, execução e resultado. | Todas as Etapas 1–5 em `08` receberam critérios objetivos explícitos para cada um dos controles obrigatórios, culminando na **Tabela Formal de Controle de Status (`08`)** que separa explicitamente `Especificação` (Definida) de `Teste Implementado: NÃO`, `Teste Executado: NÃO` e `Resultado Comprovado: Pendente`. | `08` |
| **8. Entrega desta rodada e publicação no GitHub** | Publicar correções, parecer ponto a ponto, lista de divergências resolvidas, pendências do fundador, declaração de zero código e resumo de arquivos/commit. | Consolidado neste documento (`09`) e registrado no índice executivo (`00`), com sincronização preparada para `claudiorobertomelo08-blip/arca-ex`. | `00`, `09` |

---

## 9.3 Lista de Divergências Encontradas e Resolvidas

1. **Divergência `07` × `08` na contagem e lista de tabelas da Etapa 1:** `07` listava 23 tabelas e `08` Etapa 1 listava apenas 13 (omitindo `user_blocks`, `church_roles`, `prayer_responses`, `church_contents`, `artist_portfolio_items` e `moderation_actions_audit`, além de misturar tabelas de vídeo no mesmo bloco). **Resolução:** catálogo unificado de 24 tabelas com inclusão de `church_role_permissions` (para explicitar elos 8–11), fixando **20 tabelas na Etapa 1** e **4 tabelas de vídeo na Etapa 4**.
2. **Elos da cadeia canônica sub-representados em SQL (`07` §7.2 anterior):** a assinatura anterior `authorize_church_action(...)` omitia parâmetros/mapeamento explícito para `Pessoa`, `Conta`, `Perfil`, `Permissão`, `Dados acessíveis` (projeção por nível de sigilo) e `Período` (`valid_from`, `valid_until`, `revoked_at`). **Resolução:** mapeamento completo dos **14 elos** em `07` §7.3 e assinatura `authorize_14_links(...)`.
3. **Pré-julgamento implícito de `D-02` (`OBS-23`) e `D-03` (`OBS-27`):** `05` (linha 14), `07` (linha 74) e `08` (linha 13) redigiam a validação por parâmetro `active_church_id` como se já fosse a decisão aprovada; `03` (#12) afirmava fila exclusiva do proprietário sem ressalvar a pendência `D-03`. **Resolução:** opções neutras A/B/C restauradas para `D-02` e A/B para `D-03` em `02`, `03`, `05`, `07` e `08`.
4. **Acoplamento implícito de vídeo antes da Etapa 4 (`03` #6, #8, #10, #12):** `03` citava portfólio de vídeos, busca de vídeos próprios e notificação de comentário em vídeo sem separar o que ocorre antes vs depois de `D-05`. **Resolução:** escopo das Etapas 2–3 restringido a conteúdos/portfólio não-vídeo e eventos de vínculo/oração; qualquer funcionalidade ou tabela de vídeo travada exclusivamente na **Etapa 4**.
5. **Sobreposição entre contadores soberanos (`Hub §7`), Analytics (`OBS-25`) e métricas de feed (`Vídeos Curtos §11`):** faltava explicitação de que contadores operacionais do proprietário não destravam `"Métricas básicas"` do Artista nem contagens de `views` ligadas ao `GX Analytics`. **Resolução:** matriz tripartida de `D-04` em `05` e `07` §7.5.
6. **Ausência de distinção formal entre critério especificado e teste executado (`08`):** critérios de etapas podiam ser confundidos com testes já criados. **Resolução:** aviso explícito de fase e matriz quádrupla (`Especificação | Implementado | Executado | Comprovado`) em `08`.

---

## 9.4 Lista Consolidada de Pendências Dependentes do Fundador

### A. Portão 0 — Obrigatórias antes da Etapa 1 (e para desenho final de E2/E3)
1. **`D-01` (`Orbital PD-06`):** Definir se usuário final/visitante atua exclusivamente no App Expo ou também terá interface Web pública em Next.js.
2. **`D-02` (`OBS-23` / `Governança §9.1`):** Aprovar ADR técnica para troca e invalidação de contexto em múltiplos vínculos (parâmetro explícito validado em banco vs JWT Custom Claim versionado vs híbrido).
3. **`D-03` (`OBS-27` × `Vídeos Curtos §10` + `Busca PF-03`):** Definir destino da denúncia no lançamento (só proprietário vs proprietário + autor), SLAs, prioridades, sanções proporcionais e escopo do Observador de Uso e Segurança.
4. **`D-04` (`OBS-25` × `Hub §7` × `Vídeos Curtos §11`):** Delimitar separadamente contadores soberanos internos, bloqueio/liberação de `"Métricas básicas"` (`Perfil Artista §6`) e exibição/ocultação de contagens públicas no feed/perfis.
5. **`Busca PF-04`:** Confirmar composição exata do Catálogo Interno para busca determinística na Etapa 3 (não-vídeo) e Etapa 4 (com vídeos).

### B. Portão Pré-Mídia — Obrigatórias antes da Etapa 4 (Vídeos)
6. **`D-05` (`GX Vídeos PD-01, 03, 04, 05, 06` + `OBS-32`):** Decidir fronteira literal `180,0s`, estratégia de player mobile Expo, retenção do arquivo original, tetos numéricos anti-abuso/Circuit Breaker (~R$150/mês) e dono funcional de vídeos `> 3:00` (além de preencher `Vídeos Curtos §19`).
7. **`PF-01` (Bunny Stream):** Confirmação contratual/técnica no plano escolhido do Bunny Stream (upload efêmero, webhooks idempotentes, URLs assinadas e garantia de zero anúncios automáticos).

### C. Blocos Pós-v1 / Limpeza Documental (Não entram na construção inicial)
8. **Bloco D2 (`GX Orbital`):** `PD-01` (`OBS-30d`), `PD-02..05`, `PF-01..03`, itens `§14` e prototipagem validada em aparelhos (`§12`).
9. **Bloco D3 (`GX IA EX`):** `PD-01..05`, `PF-01` e os 12 artefatos pré-construção de `Motores §13.6`.
10. **Bloco D4 (`Busca Externa / Limpeza Notion`):** `Busca PD-01..02`, `PF-01, 02, 05` (YouTube API) e correções redacionais no Notion (`OBS-39`, `OBS-40`, `OBS-16`, `OBS-33`, `OBS-34`, typo `"escolh oia"` em `Hub §13`).

---

## 9.5 Arquivos Alterados e Criados Nesta Rodada

| Arquivo | Ação | Finalidade da Alteração |
|---|---|---|
| `docs/arca-ex/00-ENTREGA-ETAPA-INICIAL-ARCA-EX.md` | Atualizado | Inclusão do documento `09` no índice executivo e alinhamento descritivo de `07`/`08`. |
| `docs/arca-ex/02-MATRIZ-CLASSIFICACAO-A-B-C-D-E.md` | Atualizado | Destino exato por etapa (`E1–E5`), neutralização de `D-02`/`D-03`, separação `D-04` e condicionamento explícito de mídia em `D-05`. |
| `docs/arca-ex/03-ESCOPO-V1-CATEGORIA-A.md` | Atualizado | Alinhamento por etapa, separação não-vídeo (`E2–3`) vs mídia (`E4`), separação dos 3 tipos de contadores (`D-04`) e novo mapa resumido §3.4. |
| `docs/arca-ex/05-PENDENCIAS-PROPOSTAS-DESCONTINUADOS-C-D-E.md` | Atualizado | Opções estritamente neutras sem pré-seleção para `D-01` a `D-05`, detalhando `D-04` e `D-05`. |
| `docs/arca-ex/07-ARQUITETURA-ENXUTA-ARCA-EX.md` | Reescrito | Matriz de rastreabilidade das 24 tabelas (`E1` vs `E4`), mapeamento explícito dos 14 elos canônicos (`§7.3`), separação de vídeos (`§7.4`), separação de métricas (`§7.5`) e neutralidade `D-01`/`D-02`. |
| `docs/arca-ex/08-PLANO-CONSTRUCAO-ETAPAS.md` | Reescrito | Sincronização de 20 tabelas em E1 e 4 em E4, Portão 0 neutro, critérios obrigatórios completos e tabela formal separando `Especificação / Implementado / Executado / Comprovado`. |
| `docs/arca-ex/09-CONSOLIDACAO-REVISAO-CHATGPT-R1.md` | Criado | Parecer consolidado desta rodada (resposta 1–8, divergências, pendências, declaração de zero código e inventário de arquivos). |

---

## 9.6 Complemento — Auditoria Independente #2 (Após Commit `97ea96e` — 6 Ajustes Finais)

**Data:** 05/12/2026  
**Commit base auditado:** `97ea96e8c875b608203063c5d3ebb375294b9333`  
**Autorização vigente:** **Correções documentais complementares. ZERO implementação de código, migração SQL ou teste. Esta rodada não constitui aprovação do Portão 0.**

### 9.6.1 Confirmação Explícita de Zero Código e Zero Execução

Confirma-se formalmente que também nesta segunda rodada:
- **Nenhum código de produto** (`src/`, Next.js, Expo, Express ou Edge Functions) foi criado ou alterado;
- **Nenhuma migração SQL ou política RLS** foi criada ou aplicada;
- **Nenhum teste de produto** foi implementado ou executado;
- O repositório `gospelx-ex`, o Notion oficial e ambientes reais permanecem **100% intocados**.

### 9.6.2 Resposta aos Seis Pontos da Auditoria #2

| # | Ajuste Solicitado | Correção Aplicada | Documentos Atualizados |
|---|---|---|---|
| **1** | **PF-04 — Composição do Catálogo Interno:** retirar do Portão 0; não bloquear a fundação; manter busca limitada ao escopo aprovado na E3 e expansão na E4. | `Busca PF-04` removida do Portão 0 (`08`), reclassificada no Bloco D4 (`05`) e vinculada exclusivamente à **Etapa 3** (busca limitada ao escopo já aprovado enquanto não confirmada) e expansão na **Etapa 4**. | `02`, `03`, `05`, `08` |
| **2** | **Separação entre `D-03` e `Busca PF-03` (Observador):** não misturar moderação com Observador de Uso e Segurança; registrar `PF-03` separadamente com finalidade, dependência e etapa. | `D-03` ficou restrita a denúncias, SLAs, prioridades e sanções de moderação. `Busca PF-03` foi separada em item próprio (`02` #44b e `05` Bloco D4) especificando finalidade, dependência (`Governança` + `GX Analytics`) e condição de ficar fora da v1 inicial sem autorização expressa. | `02`, `03`, `05`, `08` |
| **3** | **Correção técnica sobre RLS, proteção de colunas e `auth.uid()` (`07` §7.3):** distinguir RLS de linha vs proteção de colunas; remover ID de conta fornecido pelo cliente da assinatura `authorize_14_links(...)`. | Elo 11 reescrito: **PostgreSQL RLS controla acesso a linhas**, enquanto colunas/campos sensíveis são protegidos por privilégios de coluna (`GRANT/REVOKE`), `views` restritas, funções controladas ou projeções explícitas combinadas com RLS. Na assinatura `authorize_14_links(...)`, `p_account_id` foi removido dos parâmetros e substituído por obtenção exclusiva via `auth.uid()` no servidor, preservando todos os **14 elos na ordem canônica**. | `07` (§7.3), `08` (Etapa 1) |
| **4** | **Distinção entre `Pessoa` (`accounts.person_ref`) e `Conta` (`accounts.id`):** explicar unicidade, convergência e-mail/Google, prevenção de duplicidade/associação indevida e recuperação sem inventar tabela extra. | Incluída subseção específica em `07` §7.3 demonstrando: `person_ref` imutável 1:1 com `accounts.id`, convergência via `auth.identities` no Supabase Auth após e-mail verificado, travas `UNIQUE` e pré-verificação de posse de e-mail, adequação integral do modelo atual aos requisitos aprovados da v1 (registrando apenas como hipótese futura não aprovada eventual suporte a múltiplos e-mails por pessoa) e preservação de `person_ref`/vínculos na recuperação (`OBS-38`). | `07` (§7.3) |
| **5** | **Critério de aceite da Etapa 5 (`08`):** não bloquear v1 por pendências futuras (`Orbital`, `IA EX`, busca externa). | Critério reescrito exigindo: **(a)** nenhuma pendência **D** aberta nos módulos efetivamente liberados da v1; **(b)** todas as decisões obrigatórias desses módulos resolvidas; **(c)** zero funcionalidade **B, C ou E** implementada; e **(d)** evidências dos testes obrigatórios executados e aprovados — mantendo pendências futuras documentadas e isoladas. | `08` (Etapa 5 e tabela de controle) |
| **6** | **Rate Limiting — distribuição única coerente (`03`, `07`, `08`):** diferenciar preparação arquitetural, implementação efetiva por camada e validação de carga `429`. | Alinhada distribuição única em 3 fases nos três documentos: **Fase 1 (Etapa 1):** política/contratos de borda; **Fase 2 (Etapas 1–4):** implementação efetiva (Auth/borda base na E1, painel Web na E2, App na E3, upload Bunny pós-`D-05` na E4); **Fase 3 (Etapa 5):** testes de carga e validação final de respostas `429`. | `02` (#10), `03` (#3, §3.4), `07` (§7.1, §7.6), `08` (Etapas 1–5) |

### 9.6.3 Divergências Corrigidas na Rodada 2
1. `08` Portão 0 e `09` §9.4.A listavam `Busca PF-04` junto a `D-01..D-05` como bloqueio pré-Etapa 1 → removida do Portão 0 e restrita às Etapas 3–4.
2. `02` (#42), `08` (`D-03`) e `09` (§9.4.A) misturavam `Busca PF-03` (Observador) na decisão `D-03` (Moderação) → separados em domínios independentes.
3. `07` §7.3 atribuía controle de sensibilidade de campo apenas a "RLS" e recebia `p_account_id` como parâmetro de entrada → corrigido para RLS de linha + privilégios de coluna/`views`/projeções + resolução exclusiva por `auth.uid()` no servidor.
4. `07` §7.3 citava `accounts.person_ref` sem detalhar convergência e-mail/Google, prevenção de duplicidade e recuperação → documentado integralmente sem inventar tabela extra.
5. `08` Etapa 5 exigia ausência genérica de "D em aberto" → refinado para pendências **D** ligadas aos módulos efetivamente liberados na v1.
6. `03`, `07` e `08` citavam Rate Limiting de forma dispersa → consolidado em ciclo único de 3 fases coerentes.

### 9.6.4 Pendências Que Continuam Dependendo do Fundador (Estado Atualizado após Auditoria #3)
- **Portão 0 (pré-Etapa 1 — estritamente `D-01` a `D-04`):**
  - `D-01` (`Orbital PD-06`): superfície Web pública para usuário final/visitante (sim/não).
  - `D-02` (`OBS-23` / `Governança §9.1`): ADR técnica de contexto em múltiplos vínculos (opções neutras A/B/C).
  - `D-03` (`OBS-27` × `Vídeos Curtos §10`): encaminhamento de denúncias, SLAs, prioridades e ações proporcionais *(sem incluir `Busca PF-03`)*.
  - `D-04` (`OBS-25` × `Hub §7` × `Vídeos Curtos §11`): fronteiras entre contadores internos soberanos, `"Métricas básicas"` e contagens públicas.
- **Portão Pré-Mídia (obrigatório antes da Etapa 4 — não bloqueia Etapas 1, 2 e 3 sem vídeo):**
  - `D-05` (`GX Vídeos PD-01..06` + `OBS-32`) e `PF-01` (Bunny Stream), além do cumprimento das dependências `D-03` e `D-04` aplicadas a vídeos/comentários/contagens. *(A pendência `D-05` continua registrada e nunca é aprovada por ausência de resposta).*
- **Específica da Busca nas Etapas 3–4 (não bloqueia Portão 0 nem Etapas 1–2):**
  - `Busca PF-04`: confirmação da composição ampliada do Catálogo Interno.
- **Fora da v1 inicial / Pós-v1 (isoladas para não bloquear a v1):**
  - `Busca PF-03` (`OBS-21` — Observador de Uso e Segurança), Bloco `D2` (`GX Orbital`), Bloco `D3` (`GX IA EX` + `Motores §13.6`), Bloco `D4` restante (Busca Externa/YouTube + limpeza redacional no Notion).

### 9.6.5 Arquivos Alterados nesta Rodada 2
- `docs/arca-ex/00-ENTREGA-ETAPA-INICIAL-ARCA-EX.md`
- `docs/arca-ex/02-MATRIZ-CLASSIFICACAO-A-B-C-D-E.md`
- `docs/arca-ex/03-ESCOPO-V1-CATEGORIA-A.md`
- `docs/arca-ex/05-PENDENCIAS-PROPOSTAS-DESCONTINUADOS-C-D-E.md`
- `docs/arca-ex/07-ARQUITETURA-ENXUTA-ARCA-EX.md`
- `docs/arca-ex/08-PLANO-CONSTRUCAO-ETAPAS.md`
- `docs/arca-ex/09-CONSOLIDACAO-REVISAO-CHATGPT-R1.md` *(preserva histórico R1 em `9.1–9.5` e acrescenta complemento R2 em `9.6`)*

---

## 9.7 Complemento — Auditoria Independente #3 (Após Commit `cc60bb8` — Separação Formal entre Portão 0 e Portão Pré-Mídia)

**Data:** 06/12/2026  
**Commit base auditado:** `cc60bb83422a014ae9901df237fa757687807443`  
**Autorização vigente:** **Único ajuste documental complementar. ZERO implementação de código, migração SQL ou teste. Não representa aprovação do Portão 0 nem autorização para iniciar a Etapa 1.**

### 9.7.1 Correção de Governança Aplicada
Eliminada a contradição entre `08` (que listava `D-05` dentro do Portão 0 pré-Etapa 1) e `09` §9.6.4 (que admitia decidir `D-05` no Portão 0 ou antes da Etapa 4), além do Bloco D1 de `05`. A sequência oficial unificada em **`00`, `02`, `03`, `05`, `07`, `08` e `09`** passa a ser:
- **Portão 0 (obrigatório antes da Etapa 1):** estritamente **`D-01`, `D-02`, `D-03` e `D-04`**.
- **Portão Pré-Mídia (obrigatório antes da Etapa 4):** **`D-05` e `PF-01`**, além do cumprimento das dependências **`D-03`** e **`D-04`** aplicadas a vídeos, comentários e contagens.

### 9.7.2 Confirmação Expressa dos 5 Critérios de Consistência
1. **Etapa 1 pode começar após Portão 0, com `D-01` a `D-04` resolvidos** (incluindo ADR aprovada para `D-02` e definições `D-01`, `D-03` e `D-04`).
2. **Etapas 2 e 3 não dependem da decisão sobre vídeos** (`D-05` e `PF-01`), desde que permaneçam integralmente sem vídeo, sem Bunny Stream, sem upload e sem player.
3. **Nenhuma estrutura ou funcionalidade de vídeo é antecipada** nas Etapas 1, 2 ou 3 (tabelas `videos`, `video_comments`, `video_likes`, `saved_video_refs`, Edge Functions de upload/webhook e player permanecem exclusivas da Etapa 4).
4. **Etapa 4 somente começa após o fechamento formal do Portão Pré-Mídia** (`D-05` integralmente decidido + `PF-01` Bunny Stream confirmado, além das dependências `D-03` e `D-04`).
5. **A pendência `D-05` continua formalmente registrada como pendente e nunca é considerada aprovada por ausência de resposta.**

### 9.7.3 Declaração de Zero Código e Integridade Externa
Confirma-se que também nesta rodada:
- Nenhum código (`src/`), migração SQL, regra RLS ou teste foi criado ou executado;
- O repositório `gospelx-ex`, o Notion oficial e o Supabase permanecem **100% intocados**.

### 9.7.4 Arquivos Alterados nesta Rodada 3
- `docs/arca-ex/00-ENTREGA-ETAPA-INICIAL-ARCA-EX.md`
- `docs/arca-ex/02-MATRIZ-CLASSIFICACAO-A-B-C-D-E.md`
- `docs/arca-ex/03-ESCOPO-V1-CATEGORIA-A.md`
- `docs/arca-ex/05-PENDENCIAS-PROPOSTAS-DESCONTINUADOS-C-D-E.md`
- `docs/arca-ex/07-ARQUITETURA-ENXUTA-ARCA-EX.md`
- `docs/arca-ex/08-PLANO-CONSTRUCAO-ETAPAS.md`
- `docs/arca-ex/09-CONSOLIDACAO-REVISAO-CHATGPT-R1.md`

---

## 9.8 Consolidação Posterior — Decisões do Portão 0 Aprovadas pelo Fundador (`06/12/2026`)

Após o encerramento da Rodada 3 (`3ffb66d`), o fundador aprovou expressamente as decisões **`D-01` (Alternativa A)**, **`D-02` (Alternativa A)**, **`D-03` (Alternativa B + política operacional)** e **`D-04`**. As seções `9.1` a `9.7` acima permanecem preservadas como histórico fiel das auditorias #1, #2 e #3; a consolidação vigente do Portão 0 encontra-se formalizada em:
- [`10-CONSOLIDACAO-PORTAO-0.md`](./10-CONSOLIDACAO-PORTAO-0.md)
- [`ADR-001`](./adrs/ADR-001-D01-superficie-usuario-final.md) · [`ADR-002`](./adrs/ADR-002-D02-troca-contexto-institucional-rls.md) · [`ADR-003`](./adrs/ADR-003-D03-moderacao-denuncias-v1.md) · [`ADR-004`](./adrs/ADR-004-D04-contagens-e-metricas-v1.md)

*(Mantendo `D-05` e `PF-01` pendentes no **Portão Pré-Mídia**, `Busca PF-03` fora da V1, zero código implementado e Etapa 1 ainda não iniciada).*


