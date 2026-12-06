# Entrega da Etapa Inicial — Reconstrução Organizada da Arca EX

**Data:** 06/12/2026  
**Natureza da entrega:** Leitura integral do Notion oficial, classificação rigorosa de escopo (**A, B, C, D, E**), auditoria preliminar do código legado, arquitetura enxuta da v1, plano de construção em etapas e consolidação documental do **Portão 0 (`D-01` a `D-04` aprovadas pelo fundador)**.  
**Regra de fase vigente:** **NENHUMA implementação de código ou Etapa 1 foi iniciada.** O repositório de aplicação (`src/`) permanece intocado até auditoria independente do ChatGPT sobre esta consolidação e posterior autorização formal do fundador para iniciar a Etapa 1.  
**Separação institucional:** `gospelx-ex` (`https://github.com/claudiorobertomelo08-blip/gospelx-ex`) permanece preservado intacto como espelho documental histórico; a reconstrução refere-se exclusivamente à **Arca EX** (`arca-ex`).

---

## Índice dos Entregáveis (Itens 1 a 8 da Diretriz Oficial)

| Entregável | Documento | Conteúdo principal |
|---|---|---|
| **0. Resumo Executivo** | `00-ENTREGA-ETAPA-INICIAL-ARCA-EX.md` | Visão consolidada, critérios conservadores e síntese de decisões |
| **1. Relatório de Leitura** | [`01-RELATORIO-LEITURA-NOTION.md`](./01-RELATORIO-LEITURA-NOTION.md) | Verificação ao vivo das 17 páginas do Notion + 4 anexos v1 + hierarquia "Uma regra, um dono" |
| **2. Matriz Completa A–E** | [`02-MATRIZ-CLASSIFICACAO-A-B-C-D-E.md`](./02-MATRIZ-CLASSIFICACAO-A-B-C-D-E.md) | Rastreabilidade completa de todos os requisitos com decisões `D-01..D-04` consolidadas e `D-05`/`PF-01` no Portão Pré-Mídia |
| **3. Escopo Aprovado v1 (A)** | [`03-ESCOPO-V1-CATEGORIA-A.md`](./03-ESCOPO-V1-CATEGORIA-A.md) | Lista objetiva e travada da V1 (`App Expo` usuário final, `Next.js` admin, moderação `D-03`, ocultação pública `D-04`) |
| **4. Evolução Futura (B)** | [`04-BACKLOG-FUTURO-CATEGORIA-B.md`](./04-BACKLOG-FUTURO-CATEGORIA-B.md) | Backlog preservado de recursos adiados por complexidade/bloqueio/prioridade |
| **5. Pendências, Propostas e Descontinuados (D, C, E)** | [`05-PENDENCIAS-PROPOSTAS-DESCONTINUADOS-C-D-E.md`](./05-PENDENCIAS-PROPOSTAS-DESCONTINUADOS-C-D-E.md) | Registro das decisões aprovadas do Portão 0 (`D-01..D-04`), Portão Pré-Mídia (`D-05` + `PF-01`), `OBS`/`PD`/`PF` restantes (**D**), **C** e **E** |
| **6. Auditoria Preliminar do Código** | [`06-AUDITORIA-CODIGO-ANTIGO.md`](./06-AUDITORIA-CODIGO-ANTIGO.md) | Auditoria arquivo por arquivo do `arca-ex@c4ae8e1` (`/app/applet`) vs Notion |
| **7. Arquitetura Enxuta (v1)** | [`07-ARQUITETURA-ENXUTA-ARCA-EX.md`](./07-ARQUITETURA-ENXUTA-ARCA-EX.md) | Arquitetura **Categoria A**: 24 tabelas, `ADR-001..004`, 14 elos via `auth.uid()` + RLS em tempo real (`D-02`), proteção de colunas e política `D-03`/`D-04` |
| **8. Plano de Construção em Etapas** | [`08-PLANO-CONSTRUCAO-ETAPAS.md`](./08-PLANO-CONSTRUCAO-ETAPAS.md) | Etapas 1–5 com Portão 0 consolidado (`D-01..D-04`), Portão Pré-Mídia pendente (`D-05` + `PF-01`), Rate Limiting coerente e matriz de status |
| **9. Consolidação Auditorias R1, R2 e R3** | [`09-CONSOLIDACAO-REVISAO-CHATGPT-R1.md`](./09-CONSOLIDACAO-REVISAO-CHATGPT-R1.md) | Histórico consolidado das Auditorias #1, #2 e #3 (separação formal Portão 0 vs Portão Pré-Mídia) |
| **10. Consolidação do Portão 0 + ADRs** | [`10-CONSOLIDACAO-PORTAO-0.md`](./10-CONSOLIDACAO-PORTAO-0.md) e [`adrs/`](./adrs/ADR-001-D01-superficie-usuario-final.md) | Consolidação oficial das decisões `D-01` a `D-04` aprovadas pelo fundador (`ADR-001` a `ADR-004`), riscos e verificação de consistência |

---

## Princípio Conservador Aplicado Nesta Classificação

Em cumprimento estrito à Diretriz Oficial:
1. **Autoridade exclusiva do Notion:** Nenhuma tela, mock ou simulador existente em `src/` foi aceito como autorização.
2. **Critério conservador na dúvida:** Todo requisito com `PD` (pendente de decisão), `PF` (pendente de fonte), `OBS` reaberto/parcial, divergência entre DMEs, pré-requisito técnico faltante (`Motores §13.6`) ou estado bloqueado (`GX Analytics §17`) foi **excluído da Categoria A** e registrado em **D** (ou **B/C** quando explicitamente futuro ou proposta).
3. **Destaque dos maiores cortes de falso "pronto" em relação ao código anterior:**
   - As revisões `v1` de **GX Busca & Descoberta** e **GX Vídeos** (14/11/2026) **não** foram aplicadas no Notion e foram rebaixadas de "Decisão Aprovada" (como estavam no app legado) para **C/D**.
   - **GX Analytics Engine** está **bloqueado para todos os perfis sem exceção** (`Analytics §17`, `OBS-25`) — não há métricas ou período experimental de 2 meses ativos na v1.
   - **GX IA EX** e **Motor-Ponte Interno** têm decisão conceitual aprovada, porém possuem **5 PDs + 1 PF + 12 pré-requisitos pré-construção abertos** (`Motores §13.6`, `IA EX §22`) — não entram em execução na v1 sem fechamento prévio; o produto v1 deve funcionar **100% de forma determinística sem IA externa**.
   - **GX Orbital** exige validação prévia de **6 PDs + 3 PFs** (incluindo geometria `OBS-30d`, gestos Web/Mobile, acessibilidade e existência da superfície Web de usuário final `PD-06`) e prototipagem validada antes de produção (`Orbital §12, §15`).
   - **Monetização paga, Plano Premium, split/escrow, Rádio Online, Booster/créditos e anúncios VAST** estão **zero ativos** no lançamento (todos os perfis iniciam no **Plano Básico gratuito**).
