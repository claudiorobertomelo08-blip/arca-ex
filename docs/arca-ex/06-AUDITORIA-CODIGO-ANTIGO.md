# 6. Auditoria Preliminar do Código Legado (`arca-ex@c4ae8e1` e `gospelx-ex`)

## 6.1 Diagnóstico Geral do Repositório Atual (`/app/applet` = `arca-ex@c4ae8e1`)

Foi realizada auditoria direta de 100% dos arquivos em `/app/applet` e comparação com `https://github.com/claudiorobertomelo08-blip/arca-ex.git` (**0 diferenças** — o workspace é exatamente o commit `c4ae8e1: feat: initialize Gospel X EX architecture hub`).

**O que o código atual realmente é:**
- Uma **SPA de apresentação/simulação client-side** em Vite 8 + React 19 + Tailwind CSS v4, sem nenhuma camada funcional de produção.
- **Zero integração real** com Supabase (PostgreSQL, Auth, RLS, Edge Functions), Bunny Stream (upload/HLS/webhooks), YouTube API ou backend Express (embora `express`, `dotenv` e `@google/genai` estejam listados no `package.json`, nenhum arquivo em `src/` os importa).
- **Incompatível com a trava de stack do `Hub §11`:** não é um Painel Administrativo Next.js nem um aplicativo móvel React Native / Expo.

---

## 6.2 Desvios Graves de Autoridade e Regras Encontrados no Código

1. **Promove Propostas Não Aplicadas ao Status de "Decisão Aprovada":**
   - `src/App.tsx` (linha 133) e `src/data/dmes.ts` (`DME-06`, `DME-07`) tratam as revisões v1 de **14/11/2026** de `GX Busca` e `GX Vídeos` como fonte oficial aprovada, quando o Notion oficial permanece nas versões de `31/10/2026` e os anexos declaram explicitamente *"Nada foi alterado no Notion"*.
2. **Pré-seleciona Decisões que Pertencem Exclusivamente ao Fundador (`DmeRevisionTracker.tsx`):**
   - Linhas 128–137 inicializam `selectedDecisions` já preenchido com 8 respostas arbitrárias (`busca:PD-01`, `busca:PF-04`, `videos:PD-01`, `videos:PD-03`, `orbital:PD-01`, `orbital:PD-02`, `ia_ex:PD-01`, `ia_ex:PD-04`) como se estivessem decididas.
3. **Adultera o Estado Real dos 14 DMEs (`src/data/dmes.ts` e `src/data/dmes_orbital_videos.ts`):**
   - Marca **todos os 14 DMEs** com `state: 'decisao_aprovada'`, ocultando que:
     - `DME-10 GX Analytics Engine` está **BLOQUEADO para todos os perfis (`§17`, `OBS-25`)**;
     - `DME-11 GX Engagement & Booster Engine` está em **proposta em definição**;
     - `DME-09 Monetização` está em **pesquisa e estratégia**;
     - `DME-01 Perfil Igreja` e `DME-04 Governança` têm fichas de **"em definição"**.
   - `DME-08 Vídeos Curtos` (linha 398 de `src/data/dmes.ts`) ainda cita *"até 60-90 segundos"* em vez da regra aprovada de **`até 3:00 inclusive`** (`OBS-22`).
   - `GOVERNANCE_OBS` (linhas 700–741 de `src/data/dmes.ts`) renumera e reescreve observações com IDs trocados (ex.: coloca Planos Comerciais como `OBS-06` quando no Notion é `OBS-16`, e Ponte de IA como `OBS-07` quando no Notion `OBS-07` é Supabase + Bunny Stream).
4. **Cadeia Canônica Incompleta e Fora de Ordem (`src/data/dmes.ts` linhas 743–756 e `CanonicalChainSimulator.tsx`):**
   - Reduz os **14 elos** canônicos de `Governança §3` para **12 elos**, inverte a ordem de `Dados acessíveis` e `Escopo`, funde `Escopo & RLS` no elo 11 e **suprime completamente `Contexto` e `Período`**, violando diretamente a proibição de `Governança §3` (*"Nenhum outro documento deve reescrever esta cadeia com ordem diferente"*).
5. **Simula Funcionalidades Bloqueadas ou Proibidas:**
   - `ProfileSimulator.tsx`: exibe métricas inventadas (`84.200 views`, `42.100 views`) no perfil Cantor, violando o bloqueio total de Analytics (`OBS-25`, `§17`).
   - `GxAiBridgeSimulator.tsx`: simula execução completa do motor-ponte apesar de `IA EX PD-01..05`, `PF-01` e `Motores §13.6` estarem bloqueados/incompletos.
   - `TubeGospelSimulator.tsx`: simula `CTP-01` não aprovado (cota `5` de visitante), resultados mockados do YouTube e referência não especificada ao `Observador` (`PF-03`).
   - `GxVideosSimulator.tsx`: simula upload/webhook Bunny Stream fake com `setTimeout`, aplica `CTP-01..05` não aprovados e trata meta de planejamento `R$150/mês` como Circuit Breaker funcional.

---

## 6.3 Tabela de Auditoria Arquivo por Arquivo (`arca-ex@c4ae8e1` e `gospelx-ex`)

| Arquivo / Módulo | O que faz hoje | Problemas / Desvios vs Notion | Veredito na Reconstrução Arca EX |
|---|---|---|---|
| `package.json` / `metadata.json` / `index.html` | Vite SPA com `@google/genai` e `express` não utilizados; `metadata.json` declara capability server-side Gemini. | Stack única SPA viola separação Next.js Admin + Expo Mobile (`Hub §11`); declara dependência Gemini fora do escopo v1 (`IA EX PD-05`). | **NÃO REAPROVEITAR** para produção. Substituir por estrutura limpa compatível com `Hub §11` após Portão 0. |
| `src/types/gospel_ex.ts` | Tipos TS para catálogo de DMEs, revisões v1, busca simulada. | Contém estruturas ligadas a propostas não aplicadas (`RevisionChange`, simuladores). | **DESCARTAR** para app de produção; criar tipos gerados/alinhados ao schema SQL real do Supabase. |
| `src/data/dmes.ts` & `dmes_orbital_videos.ts` | 109 KB de dados mockados de DMEs, OBS falsamente renumerados e catálogo fake. | Estados incorretos (`decisao_aprovada` generalizado), `60-90s` errado, cadeia de 12 elos errada, `OBS` trocados. | **PROIBIDO REAPROVEITAR.** Fonte documental válida passa a ser exclusivamente a nova pasta estruturada / Notion. |
| `src/components/Navbar.tsx`, `HeroSection.tsx`, `Footer.tsx`, `DmeCatalog.tsx` | Vitrine estática / showcase da arquitetura antiga. | Pertence ao antigo app-conceito showcase, não ao produto funcional Arca EX. | **NÃO REAPROVEITAR** como produto. Aproveitar apenas eventual referência visual (paleta escura/âmbar, tipografia tabular) se aplicável ao painel Web Next.js. |
| `src/components/CanonicalChainSimulator.tsx` | Simulador visual com 5 personas fixas e strings SQL ilustrativas (`church_finances`, `prayer_requests`). | Usa cadeia errada de 12 elos, regras hardcoded no client, menciona módulo financeiro fora da v1. | **NÃO REAPROVEITAR lógica.** Apenas conceito pedagógico; autorização real será escrita em SQL/RLS PostgreSQL de 14 elos. |
| `src/components/ProfileSimulator.tsx` | Mock local de Igreja, Cantor, Usuário Final e Visitante. | Hardcoda métricas de views (`OBS-25` violado); aprovação em memória sem validação server-side ou múltiplos contextos reais. | **NÃO REAPROVEITAR código.** Manter apenas inspiração de fluxos básicos (bloqueio de visitante e oração sem vínculo) para especificação real de telas Expo/Next.js. |
| `src/components/GxOrbitalWidget.tsx` | Implementação web prototípica de referência do carrossel circular com `Math.atan2` e Pointer Events. | Web-only (`PointerEvent`, Tailwind `fixed`, `setPointerCapture` proibidos no Expo per `Orbital §7`); usa janela fixa e ainda pende de `PD-01..06` e prototipagem (`Orbital §12`). | **REFERÊNCIA MATEMÁTICA APENAS** (fórmulas de `±π`, threshold `6 px`, lockout `180 ms`, setas esquerda/direita), **sem portar na v1 antes da resolução de `PD-01..06` e prototipagem.** |
| `src/components/TubeGospelSimulator.tsx` | Simulador de busca com catálogos mockados, cota externa `5` e textos de IA. | Implementa revisão v1 não aplicada (`C`), mocks do YouTube e IA bloqueada (`D`). | **DESCARTAR.** Busca v1 será construída sobre queries reais/FTS no Supabase (Catálogo Interno). |
| `src/components/GxAiBridgeSimulator.tsx` | Chat simulado de ponte IA com cenários predefinidos. | Módulo bloqueado em `D` (`IA EX PD-01..05` + `Motores §13.6`). | **DESCARTAR.** Não haverá módulo de IA na v1. |
| `src/components/GxVideosSimulator.tsx` | Simulador fake de upload Bunny Stream, webhook e Circuit Breaker `R$150`. | Implementa revisão v1 não aplicada (`C`) e lógica fake client-side. | **DESCARTAR.** Pipeline real exigirá Edge Function + Bunny Stream autenticado após `D-05`. |
| `src/components/GovernanceAuditMatrix.tsx` & `DmeRevisionTracker.tsx` | Painéis de auditoria documental com respostas `PD` pré-selecionadas no código. | Pré-seleciona escolhas não feitas pelo fundador e exibe `OBS` incompatíveis com o Notion. | **DESCARTAR.** Substituídos por documentação oficial auditável (`docs/arca-ex/`) até o fim da Etapa Inicial. |
| Repositório irmão `gospelx-ex` (`/tmp/gospelx-ex-repo`) | Espelho documental versionado em Markdown das 17 páginas do Notion + matrizes de consolidação. | Sem código de app; permanece íntegro como referência documental espelhada (contém 3 commits locais de consolidação que não puderam ser enviados por falta de credenciais Git no ambiente). | **MANTER INTACTO como referência documental**; não misturar commits/regras de `gospelx-ex` na reconstrução `arca-ex`. |
