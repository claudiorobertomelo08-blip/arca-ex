# 5. Pendências, Ambiguidades e Riscos (D) + Isolamento de Propostas (C) e Descontinuados (E)

---

## 5.1 Categoria D — Pendências, Ambiguidades e Riscos Que Dependem do Fundador

Nenhuma das questões abaixo pode ser resolvida por suposição técnica. Todas devem passar por decisão expressa do fundador antes da construção dos módulos afetados.

### Bloco D1 — Decisões Estruturais de Portão 0 (Obrigatórias Antes da Etapa 1: `D-01` a `D-04` — Zero Pré-Seleção)

> **Regra de neutralidade:** As opções abaixo apresentam alternativas equivalentes de arquitetura/produto para decisão exclusiva do fundador no **Portão 0** (pré-Etapa 1). Nenhuma alternativa recomendada ou descrita como candidata está aprovada até registro formal de decisão.

| ID | Origem | Questão / Ambiguidade em Aberto | Opções Neutras em Aberto (Sem Resposta Pré-Definida) |
|---|---|---|---|
| **D-01 (`Orbital PD-06`)** | `Hub §11` × `Orbital §7, §14` × `Vídeos Curtos §4.1, §12.2` × `GX Vídeos §4` | **Existe uma superfície Web pública para Usuário Final / Visitante?** O `Hub §11` prevê apenas painéis administrativos em Next.js e app de usuário final/visitante em React Native/Expo; porém `Orbital`, `Vídeos Curtos` e `GX Vídeos` falam em cliques Web, atalhos de teclado e "player web integrado". | **Opção A:** Usuário final/visitante utiliza exclusivamente o App Expo (Web em Next.js restrita a Painel Administrativo da Igreja e Gestão Soberana). <br>**Opção B:** Além do App Expo e Admin Next.js, existe superfície Web pública em Next.js para links compartilhados, Busca e/ou Vídeos. |
| **D-02 (`OBS-23` / `Governança §9.1`)** | `Governança §3.1, §9.1` · `OBS-23` | **Estratégia técnica de troca de contexto em múltiplos vínculos:** A regra de produto está aprovada (1 contexto de igreja por operação), mas `OBS-23` e `Governança §9.1` exigem especificar e testar antes da implementação como o contexto ativo é transportado, validado, renovado ou invalidado após revogação de vínculo/permissão. | **Opção A:** Parâmetro/cabeçalho explícito (`context_church_id`) por operação validado em tempo real no PostgreSQL RLS contra estado ativo em `church_memberships` e `membership_role_assignments`. <br>**Opção B:** Custom Claims versionados no JWT com refresh imediato e invalidação/lista de revogação no backend ao alterar vínculo ou cargo. <br>**Opção C:** Modelo híbrido (claim de sessão combinado com revalidação no PostgreSQL RLS em operações críticas). *(ADR técnica pendente — nenhuma opção escolhida).* |
| **D-03 (`OBS-27` × `Vídeos Curtos §10`)** | `OBS-27` · `Governança §11` · `Vídeos Curtos §10.1–10.2` | **Moderação no lançamento — Encaminhamento de denúncias, SLAs e sanções:** `OBS-27` (31/10) determina que no lançamento todas as denúncias vão ao proprietário do Gospel X, porém `Vídeos Curtos §10` encaminha também ao autor/responsável pelo conteúdo, e `OBS-27` lista pendentes prazos (SLA), critérios de prioridade, urgência e ações proporcionais. *(Escopo exclusivo de moderação; não se confunde com o Observador de Uso e Segurança de `Busca PF-03`)*. | **Opção A (Encaminhamento):** Na v1, toda denúncia vai exclusivamente para a fila do proprietário soberano. <br>**Opção B (Encaminhamento):** Denúncias de vídeo/comentário notificam o proprietário e também o autor/responsável pelo conteúdo. <br>**Pendente complementar obrigatório em ambos os casos:** definição de SLAs, critérios de prioridade/urgência, catálogo de ações proporcionais e acompanhamento pelo denunciante. |
| **D-04 (`OBS-25` × `Hub §7` × `Vídeos Curtos §11`)** | `GX Analytics §17` · `OBS-25` · `Hub §7` · `Perfil Artista §6` · `Vídeos Curtos §11.1` | **Separação e alcance do bloqueio de Analytics sobre contadores e métricas:** Existem 3 categorias distintas no Notion que não podem se confundir nem se desbloquear automaticamente:<br>1. **Contadores operacionais internos soberanos** (`Hub §7`: total de usuários, igrejas, vínculos ativos visíveis apenas ao proprietário soberano);<br>2. **Métricas pessoais/gerenciais de Igrejas e Artistas** (`GX Analytics §17` bloqueia tudo, mas `OBS-25` questiona `"Métricas básicas"` do Artista `§6`);<br>3. **Contagens públicas de feed/perfil** (`Vídeos Curtos §11`: curtidas, comentários, compartilhamentos, views, seguidores — onde `§11.1` atribui a mensuração técnica ao bloqueado `GX Analytics Engine`). | **Opção A (Bloqueio máximo):** Manter apenas contadores operacionais internos soberanos (`Hub §7`, restritos ao Painel Soberano com 2FA); bloquear integralmente "Métricas básicas" de Artista/Igreja e ocultar todas as contagens públicas de feed/seguidores até liberação do `GX Analytics`.<br>**Opção B (Separação estrutural parcial):** Manter bloqueio total de `GX Analytics` e "Métricas básicas" (visitas/views/engajamento/relatórios), mas autorizar contagens estruturais diretas simples de estado (`seguidores`, `curtidas`, `comentários`) desvinculadas do `GX Analytics` (e zero `views`).<br>**Opção C:** Outra delimitação explícita definida pelo fundador para cada uma das 3 categorias (incluindo confirmação se `"Métricas básicas"` de `Perfil Artista §6` permanecem bloqueadas ou separadas). |

---

### Bloco D1-B — Portão Pré-Mídia (Obrigatório Antes da Etapa 4: `D-05` + `PF-01`)

> **Regra de sequenciamento e não-aprovação tácita:** A ausência de decisão sobre `D-05` e `PF-01` **não bloqueia as Etapas 1, 2 e 3**, desde que estas permaneçam integralmente sem vídeo, sem Bunny Stream, sem upload e sem player. Contudo, **`D-05` continua formalmente pendente e jamais é considerada aprovada por ausência de resposta**, permanecendo a **Etapa 4 bloqueada** até a resolução integral de `D-05` e confirmação de `PF-01` (além das dependências `D-03` e `D-04`).

| ID | Origem | Questão / Ambiguidade em Aberto | Regra de Bloqueio e Isolamento |
|---|---|---|---|
| **D-05 (`GX Vídeos v1 PD-01..06`, `PF-01` + `OBS-32`)** | `GX Vídeos §2, §4, §7–8` · `Vídeos Curtos §19 (ausente), §20` · Anexo v1 `3_31PM` | **Separação e fechamento técnico/contratual de Vídeos (`Etapa 4`):**<br>(1) `PD-01`: frações acima de `180,0s` (`180,1s` é curto ou longo?);<br>(2) `PD-03`: player mobile no Expo (player nativo vs player web incorporado vs outro);<br>(3) `PD-04`: retenção ou descarte do arquivo original após transcodificação;<br>(4) `PD-05`: medidas numéricas exatas de proteção anti-abuso e teto/Circuit Breaker (~R$150/mês);<br>(5) `PD-06` + `OBS-32`: definição do DME dono funcional de vídeos `> 3:00` e preenchimento de `Vídeos Curtos §19`;<br>(6) `PF-01`: confirmação contratual/técnica do plano Bunny Stream (upload efêmero, webhooks idempotentes, URLs assinadas e garantia de zero anúncios automáticos). | **Portão Pré-Mídia obrigatório antes da Etapa 4:** Até decisão expressa do fundador sobre `D-05` (`PD-01..06`) e confirmação `PF-01` (além de `D-03` e `D-04`), **zero** tabela de streaming, endpoint de upload, player HLS ou publicação de vídeo pode ser antecipado, construído ou ativado (Etapas 1–3 permanecem 100% não-vídeo). |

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
| **`Busca v1 PD-01, PD-02` + `PF-01, PF-02, PF-05`** | `Busca §6–9, §11, §14–15` · Anexo v1 `3_23PM` | (1) `PD-01`: contexto de Busca externa via `IA EX`; (2) `PD-02`: conciliar `Busca §14–15` com `Analytics §17`; (3) `PF-01`: confirmar ausência de QR visual de compartilhamento; (4) `PF-02`: listas de propósito permitido e alto risco; (5) `PF-05`: auditoria de cotas/custos da YouTube Data API e API de localização. *(Todos bloqueados para pós-v1 / Fase P2).* |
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
3. **Fluxos de entrada, ativação ou vínculo por QR Code (inclusive QR administrativo/oficial)** — excluídos do escopo (`OBS-02`, `OBS-26`).
4. **Módulo `Querubim / Kids` e regras específicas de idade mínima / autorização de responsáveis ligadas a esse módulo** — excluídos por decisão de 13/10/2026 (`OBS-04`).
5. **Metas mínimas de comunidade (15, 3 ou 4 membros/seguidores) para liberar visibilidade ou uso** — revogadas por decisão de 16/10/2026 (`OBS-11`).
6. **Planos denominados `"Free"`, `"Pago"`, `"Pago Fidelidade"` e `"Avançado"`** — substituídos por **Plano Básico** e **Plano Premium** (`OBS-16`).
7. **Filtro/categoria de busca `"Orações"`** — removido definitivamente em 31/10/2026 (`OBS-20`).
8. **Arbitragem de sucessão pastoral pelo Gospel X e fluxo de `"Pastor avulso"`** — substituídos por autonomia administrativa da Igreja (`OBS-35`, `Perfil Igreja §10`).
9. **Salas/painéis separados para Cantor Independente vs Profissional** — substituídos pelo ambiente único **Meu Espaço Artístico** (`OBS-40`, `Perfil Artista §0.10`).
10. **Termos `"GX Radial"` e `"bolinha GX"`** — substituídos oficialmente por **GX Orbital** (`OBS-09`, `OBS-37`).
11. **"Braços e dedos do GX IA original", agente autônomo com acesso irrestrito a banco/web e seletor de API pelo usuário** — proibidos (`GX IA EX §10, §16, §19`).
12. **Vínculo administrativo formal `Artista ↔ Artista`** — descartado (`OBS-29`).
13. **Substituição do aplicativo nativo (React Native/Expo) por WebView, PWA empacotada ou atalho de navegador** — proibida (`Hub §11`, `Perfil Igreja §6`).
