# 5. Pendências, Ambiguidades e Riscos (D) + Isolamento de Propostas (C) e Descontinuados (E)

---

## 5.1 Categoria D — Pendências, Ambiguidades e Riscos Que Dependem do Fundador

Nenhuma das questões abaixo pode ser resolvida por suposição técnica. Todas devem passar por decisão expressa do fundador antes da construção dos módulos afetados.

### Bloco D1 — Decisões Estruturais do Portão 0 (**CONSOLIDADAS — Aprovadas pelo Fundador; `D-01` Revisada em 07/12/2026**)

> **Status do Bloco D1:** As 4 decisões estruturais do Portão 0 (`D-01` a `D-04`) foram aprovadas pelo fundador em 06/12/2026 (`ADR-001..004`), fundamentando as Etapas 1 e 2 (não alteradas retroativamente). Em **07/12/2026**, o fundador aprovou formalmente a **revisão da `D-01` ([`ADR-001-REV1`](./adrs/ADR-001-REV1-D01-tres-portas-entrada-v1.md))**, ampliando o acesso para **três portas integradas** (Expo + Web/PWA com páginas públicas indexáveis de igrejas + QR Code exclusivo por igreja), sem implementação de código desta revisão nesta etapa.

| ID | ADR Oficial | Decisão Aprovada pelo Fundador | Riscos, Dependências e Pontos de Atenção |
|---|---|---|---|
| **D-01 (`Rev.1` — `Orbital PD-06`)** | [`ADR-001 Rev.1`](./adrs/ADR-001-REV1-D01-tres-portas-entrada-v1.md) *(histórico: [`ADR-001`](./adrs/ADR-001-D01-superficie-usuario-final.md))* | **Revisão aprovada (07/12/2026) + Consolidação Etapa 2B:** 3 portas integradas — **(1)** App **Expo** Android/iOS; **(2)** **Navegador Web/PWA** (`web_consumer`, Estrutura `1A`, `D2B-02` `2A`, paridade de permissões `D2B-03`/`D2B-05` preservando gestão própria da igreja e soberano isolado em `admin.<dominio>`); **(3)** **QR Code dinâmico exclusivo por igreja `verified`** (`D2B-04`, `D2B-07`), integrado ao convite institucional da `ADR-002 Rev.1`. | **Consolidadas em `05-REGISTRO-DECISOES-PENDENTES-E2B.md`:** `D2B-01 (Estrutura 1A)`, `D2B-02 (2A)`, `D2B-03`, `D2B-04 (A)` e `D2B-05`. **Permanecem pendentes:** apenas escolha/registro DNS do domínio oficial (`D2B-01`) e vídeos Etapa 4 (`D2B-06` / `D-05 PD-03`). |
| **D-02 (`Rev.1` — `OBS-23` / `Governança §9.1`)** | [`ADR-002 Rev.1`](./adrs/ADR-002-REV1-D02-vinculo-automatico-convite-rls.md) *(base histórica: [`ADR-002`](./adrs/ADR-002-D02-troca-contexto-institucional-rls.md))* | **Alternativa A + Revisão 1 + `D2B-07/08/09` (`07/12/2026`):** Contexto institucional validado **em tempo real no PostgreSQL/RLS** com revogação imediata independente de JWT antigo; **QR Code e endereço de convite (igreja `verified`)** criam vínculo **`active` básico** mediante **confirmação expressa** e **5 condições cumulativas** (`D2B-07/09`), respeitando reingresso `8A` (`D2B-08`), sem cargos automáticos, preservando múltiplos vínculos e mantendo aprovação manual fora de convites. | Exige indexação adequada e implementação futura da RPC controlada `accept_church_invite` na Etapa 2B aplicando integralmente as decisões consolidadas `D2B-07` (`verified`), `D2B-08` (`8A`) e `D2B-09` (2 níveis de controle + 5 condições cumulativas). |
| **D-03 (`OBS-27` × `Vídeos Curtos §10`)** | [`ADR-003`](./adrs/ADR-003-D03-moderacao-denuncias-v1.md) | **Alternativa B + Política Operacional aprovadas:** Controle central pela administração; em vídeos e comentários (E4), autor pode ser notificado/participar para esclarecimentos ou correções (sem decidir sozinho, apagar ou encerrar); identidade do denunciante oculta; denúncia isolada não remove conteúdo automaticamente; metas operacionais de primeira análise (**Crítica 2h**, **Alta 24h**, **Normal 3 dias úteis**, **Baixa 5 dias úteis** — **explicitamente não garantias ininterruptas**); 6 sanções proporcionais + medidas preventivas graves; estados `Recebida → Em análise → Aguardando esclarecimentos → Decisão tomada → Encerrada` + histórico auditável. **`Busca PF-03` (Observador) permanece fora da V1.** | Parte específica de vídeos/comentários aguarda liberação da Etapa 4 (`Portão Pré-Mídia`). Capacidade de atendimento das metas `2h`/`24h` recai sobre o proprietário soberano na V1 (equipe delegada é Cat. B). |
| **D-04 (`OBS-25` × `Hub §7` × `Vídeos Curtos §11`)** | [`ADR-004`](./adrs/ADR-004-D04-contagens-e-metricas-v1.md) | **Decisão aprovada:** Liberar **somente contadores operacionais internos e limitados para o proprietário** (totais de usuários, igrejas e vínculos ativos); manter **bloqueadas métricas de igreja e artista na V1**; manter **analytics avançado fora da V1**; **ocultar todas as contagens públicas na V1** (curtidas, visualizações, seguidores e demais números de engajamento). | Payloads/RPCs públicos (inclusive **páginas públicas Web/PWA de igrejas**) devem retornar apenas estado individual do usuário autenticado, nunca totais agregados ou `"Métricas básicas"` (`Perfil Artista §6`). |

---

### Bloco D1-B — Portão Pré-Mídia (Obrigatório Antes da Etapa 4: `D-05` + `PF-01`)

> **Regra de sequenciamento e não-aprovação tácita:** A ausência de decisão sobre `D-05` e `PF-01` **não bloqueia as Etapas 1, 2 e 3** (nem a frente Web/PWA/QR sem vídeo), desde que estas permaneçam integralmente sem vídeo, sem Bunny Stream, sem upload e sem player. Contudo, **`D-05` continua formalmente pendente e jamais é considerada aprovada por ausência de resposta**, permanecendo a **Etapa 4 bloqueada** até a resolução integral de `D-05` e confirmação de `PF-01` (além das dependências `D-03` e `D-04`).

| ID | Origem | Questão / Ambiguidade em Aberto | Regra de Bloqueio e Isolamento |
|---|---|---|---|
| **D-05 (`GX Vídeos v1 PD-01..06`, `PF-01` + `OBS-32`)** | `GX Vídeos §2, §4, §7–8` · `Vídeos Curtos §19 (ausente), §20` · Anexo v1 `3_31PM` | **Separação e fechamento técnico/contratual de Vídeos (`Etapa 4`):**<br>(1) `PD-01`: frações acima de `180,0s` (`180,1s` é curto ou longo?);<br>(2) `PD-03`: tecnologia/estratégia de player no Expo **e definição se vídeos publicados na Etapa 4 também aparecem na página pública Web/PWA da igreja (`D-01 Rev.1`)**;<br>(3) `PD-04`: retenção ou descarte do arquivo original após transcodificação;<br>(4) `PD-05`: medidas numéricas exatas de proteção anti-abuso e teto/Circuit Breaker (~R$150/mês);<br>(5) `PD-06` + `OBS-32`: definição do DME dono funcional de vídeos `> 3:00` e preenchimento de `Vídeos Curtos §19`;<br>(6) `PF-01`: confirmação contratual/técnica do plano Bunny Stream (upload efêmero, webhooks idempotentes, URLs assinadas e garantia de zero anúncios automáticos). | **Portão Pré-Mídia obrigatório antes da Etapa 4:** Até decisão expressa do fundador sobre `D-05` (`PD-01..06`) e confirmação `PF-01` (além de `D-03` e `D-04`), **zero** tabela de streaming, endpoint de upload, player HLS ou publicação de vídeo pode ser antecipado, construído ou ativado. |

---

### Bloco D2 — Pendências Que Travam o Componente GX Orbital (`DME — GX Orbital §14` e `OBS-30d`)

*Nota:* O próprio `GX Orbital §12 e §15` proíbe lançamento direto em produção sem prototipagem validada em aparelhos e `feature flag`.

| Código | Origem | Questão Pendente |
|---|---|---|
| **`Orbital PD-01` (`OBS-30d`)** | `Orbital §4.2` · `OBS-30d` | **Conflito de geometria:** `§4.2` distribui itens por `360° / totalItens` (só cabem 11–12 itens sem sobreposição), contradizendo "sem limite estrutural de opções" e "5 visíveis". Escolher: **Opção A** (passo angular fixo ex.: `36°` com janela visível e lista circular) ou **Opção B** (teto fixo ~11 itens). |
| **`Orbital PD-02`** | `Orbital §4.7, §11` | **Exibição de "Oração" sem vínculo ativo:** Ocultar o item do Orbital quando o usuário não tem vínculo (`§11`), ou exibir redirecionando apenas para tela de orientação de vínculo via busca (`OBS-03`)? |
| **`Orbital PD-03`** | `Orbital §4.7` · `OBS-37` | **Desambiguação de gestos em Vídeos Curtos:** Web: primeiro clique de um duplo clique dispara "próximo vídeo" — definir atraso/rollback/outra entrada. Mobile: substituir faixa vaga `"1–2s"` por limiar único exato entre toque rápido e pressionar-e-segurar + feedback visual/háptico. |
| **`Orbital PD-04`** | `Orbital §4.7` × `Vídeos Curtos §8` | **Paridade de ação "bloquear" no anel de Vídeos Curtos:** Incluir ação "bloquear autor" no Orbital durante Vídeos Curtos ou manter somente na UI da tela? |
| **`Orbital PD-05`** | `Orbital §12` | **Acessibilidade móvel para leitores de tela:** Definir como VoiceOver/TalkBack percorre e aciona o Orbital sem criar menu linear alternativo separado (`§14`). |
| **`Orbital PF-01, PF-02, PF-03` + `§14 itens 1,3,4,5,7`** | `Orbital §4.1–4.2, §10, §12, §14` | Faltam fontes/definições de engenharia e UX: distância exata da borda inferior e centralização com `<5` itens (`PF-01`), contrato visual de `badge` e `isActive` (`PF-02`), metas quantitativas do teste de usabilidade (`PF-03`), listas padrão por perfil, posicionamento sem cobrir feed e vídeo de referência (`§14`). |

---

### Bloco D3 — Pendências Que Travam o GX IA EX e Motor-Ponte (`IA EX §22` e `Motores §13.6`)

| Código | Origem | Questão Pendente |
|---|---|---|
| **`IA EX PD-01`** | `IA EX §5, §22` | **Retenção de histórico de conversa:** Sem retenção no motor além da requisição atual ou retenção limitada com prazo/finalidade (`Governança §9.2`)? |
| **`IA EX PD-02`** | `IA EX §10, §19 (#12)` | **Limite de uso por usuário:** Conciliar Princípio 12 ("sem limitar experimentação") com exigência de cotas e Circuit Breaker econômico (`Motores §13.3`) e rate limit (`Governança §9.3`). |
| **`IA EX PD-03`** | `IA EX §13` · `Governança §10.4` × `Analytics §16` | **Conflito auditoria vs privacidade de prompts:** `Governança §10.4` exige prompts auditáveis; `Analytics §16` proíbe prompts em métricas. Definir se auditoria guarda apenas metadados/hash ou texto curto com expurgo. |
| **`IA EX PD-04`** | `IA EX §14` × `Orbital §3` | **Ponto de acesso na interface:** Entrada global no Orbital para qualquer perfil vs acesso restrito apenas dentro de funcionalidades consumidoras específicas autorizadas. |
| **`IA EX PD-05`** | `IA EX §8, §22` | **Provedor, modelo e teto mensal de custo:** Nenhum provedor, modelo ou orçamento máximo está aprovado para contratação/execução. |
| **`IA EX PF-01`** | `IA EX §21.2` | **Finalidades do contexto Gestão/Governança:** Pesquisa externa administrativa não possui nenhuma finalidade concreta documentada. |
| **`Motores §13.6` (12 Pré-Requisitos)** | `Motores §13.6` | Faltam os 12 artefatos formais antes da construção: contrato E/S, matriz de roteamento, classificação de dados, regras de egress, tratamento de indisponibilidade, auditoria, limites/custos, testes de isolamento, retenção, critérios de qualidade, versionamento, feature flags e aprovação formal. |

---

### Bloco D4 — Pendências Específicas de Busca (`PF-03`, `PF-04` e Expansão Externa) + Limpeza Documental

> **Aviso de escopo:** As pendências deste bloco **não pertencem ao Portão 0 da fundação (`D-01` a `D-04`) nem ao Portão Pré-Mídia (`D-05` + `PF-01`)** e **não bloqueiam as Etapas 1 e 2**.

| Código | Origem | Questão Pendente, Finalidade, Dependência e Etapa |
|---|---|---|
| **`Busca PF-03` (`OBS-21` — Observador de Uso e Segurança)** | `Busca §7` · `OBS-21` · Anexo v1 `3_23PM` | **Finalidade:** mecanismo interno de monitoramento, diagnóstico e alerta de sinais técnicos e padrões anômalos na Busca & Descoberta (sem autonomia para punir ou bloquear). **Dependência:** especificação prévia conjunta em `Governança` e `GX Analytics Engine` (campos observados, limiares numéricos, retenção e ações permitidas). **Etapa/Situação:** **fora da v1 inicial** (só seria avaliado após especificação documental para Busca avançada/expansão). Proibido incluir na v1 sem autorização. |
| **`Busca PF-04` (Composição do Catálogo Interno)** | `Busca §2, §8, §16` · Anexo v1 `3_23PM` | **Finalidade:** confirmar se o Catálogo Interno da busca inclui apenas perfis + vídeos próprios ou também eventos/ministérios/itens adicionais. **Etapa:** pendência **específica da Busca na Etapa 3 e expansão na Etapa 4** (não bloqueia a fundação nem Portão 0). Enquanto não confirmada, a busca permanece estritamente limitada ao escopo documental já aprovado (`Igrejas/Artistas` na E3; vídeos próprios na E4 pós-`D-05`). |
| **`Busca v1 PD-01, PD-02` + `PF-01, PF-02, PF-05`** | `Busca §6–9, §11, §14–15` · Anexo v1 `3_23PM` | (1) `PD-01`: contexto de Busca externa via `IA EX`; (2) `PD-02`: conciliar `Busca §14–15` com `Analytics §17`; (3) `PF-01`: QR visual para compartilhamento genérico de resultados de busca (distinto do **QR Code exclusivo da igreja aprovado em `D-01 Rev.1`**); (4) `PF-02`: listas de propósito permitido e alto risco; (5) `PF-05`: auditoria de cotas/custos da YouTube Data API e API de localização. *(Todos bloqueados para pós-v1 / Fase P2).* |
| **`OBS-39`, `OBS-40`, `OBS-16 (resto)`, `OBS-17 (resto)`, `OBS-33 (resto)`, `OBS-34`, `Hub §13 typo`** | `OBS.md` conferência 31/10 | Correções textuais no Notion: `Governança §11` (`6.6` → `6.5` Rádio Online), `Hub §7` e `Governança §3.3` (`"painel Profissional"` → `"recursos profissionais no Meu Espaço Artístico"`), `Perfil Igreja §3` (rótulos "Básico/Avançado" → "Recursos essenciais/avançados"), `Vídeos Curtos §19` ausente, ficha deslocada em `Perfil Artista`, mistura de rótulos de estado (`OBS-34`) e `"escolh oia"` em `Hub §13`. |

---

## 5.2 Categoria C — Propostas e Alternativas Não Aprovadas (Não Implementar)

1. **Revisão documental v1 de `GX Busca & Descoberta` (14/11/2026)** — Anexo `Paste_November_15__2026_-_3_23PM_13d55f60` (não aplicada ao Notion; contém `CTP-01` de quota/rate limit específico de visitante em IA externa).
2. **Revisão documental v1 de `GX Vídeos` (14/11/2026)** — Anexo `Paste_November_15__2026_-_3_31PM_f2ca60b3` (não aplicada ao Notion; contém `CTP-01..05`).
3. **Proposta Transversal de Inteligência Híbrida (`Hub §13`)** enquanto texto em conflito de estado (`OBS-34`) sem escolha de provedor/preço/cota.
4. **Lotes e hipóteses comerciais do `GX Engagement & Booster Engine`** (Bronze 1.000, Prata 5.000, Ouro 15.000 unidades de alcance) — explicitamente classificados como hipóteses não aprovadas (`Booster §4`).
5. **Modelos de receita em pesquisa (`Monetização §6.2–6.6, §10–14`):** comissões de marketplace, split/escrow, faixa de preço do Rádio Online, valores e benefícios finais do Plano Premium.
6. **Novos motores listados apenas no catálogo inicial (`Motores §4`):** `Discovery`, `Recommendation`, `Workflow`, `Trust & Safety`, `Monetization Engines` sem DME individual nem aprovação formal (`Motores §2`).

---

## 5.3 Categoria E — Superado ou Descontinuado (Nunca Recuperar)

1. **`DME — GX Ranking Intelligence`** — descontinuado em 30/09/2026; página vazia no Notion; proibido criar rankings públicos/algorítmicos de relevância de artistas.
2. **`Perfil Membro` independente** — eliminado definitivamente (`OBS-01`, `OBS-17`). Só existe `Usuário Final` + `Vínculo Usuário ↔ Igreja`.
3. **Antiga vedação absoluta a vínculo automático por QR (`OBS-02`/`OBS-26` originais — *HISTÓRICO SUPERADO*) e desvios que permanecem proibidos (vínculo silencioso sem confirmação expressa, concessão de cargos/funções/permissões via QR e auto-aprovação em solicitações orgânicas sem convite):** o vínculo automático básico por **QR Code ou endereço de convite institucional válido + autenticação + confirmação expressa** **não** é proibido nem Categoria E — constitui regra vigente aprovada em **Categoria A** pela **`ADR-002 Rev.1` (07/12/2026)**. Permanecem proibidos na Categoria E apenas o vínculo silencioso sem confirmação expressa, concessão de cargos/permissões via QR e auto-aprovação fora de convite autorizado.
4. **Módulo `Querubim / Kids` e regras específicas de idade mínima / autorização de responsáveis ligadas a esse módulo** — excluídos por decisão de 13/10/2026 (`OBS-04`).
5. **Metas mínimas de comunidade (15, 3 ou 4 membros/seguidores) para liberar visibilidade ou uso** — revogadas por decisão de 16/10/2026 (`OBS-11`).
6. **Planos denominados `"Free"`, `"Pago"`, `"Pago Fidelidade"` e `"Avançado"`** — substituídos por **Plano Básico** e **Plano Premium** (`OBS-16`).
7. **Filtro/categoria de busca `"Orações"`** — removido definitivamente em 31/10/2026 (`OBS-20`).
8. **Arbitragem de sucessão pastoral pelo Gospel X e fluxo de `"Pastor avulso"`** — substituídos por autonomia administrativa da Igreja (`OBS-35`, `Perfil Igreja §10`).
9. **Salas/painéis separados para Cantor Independente vs Profissional** — substituídos pelo ambiente único **Meu Espaço Artístico** (`OBS-40`, `Perfil Artista §0.10`).
10. **Termos `"GX Radial"` e `"bolinha GX"`** — substituídos oficialmente por **GX Orbital** (`OBS-09`, `OBS-37`).
11. **"Braços e dedos do GX IA original", agente autônomo com acesso irrestrito a banco/web e seletor de API pelo usuário** — proibidos (`GX IA EX §10, §16, §19`).
12. **Vínculo administrativo formal `Artista ↔ Artista`** — descartado (`OBS-29`).
13. **Substituição do aplicativo nativo (React Native/Expo) por WebView ou PWA empacotada** — proibida (`Hub §11`, `Perfil Igreja §6`; a porta **Web/PWA** aprovada em `D-01 Rev.1` complementa o acesso em navegador sem substituir o App Expo nativo).
