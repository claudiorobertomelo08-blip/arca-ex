# Relatório Consolidado de Entrega e Fechamento Técnico — Etapa 2B — Bloco B3

**Status do Bloco B3:** **CONSTRUÇÃO ISOLADA DO BLOCO B3 CONCLUÍDA (com ressalvas de validação externa mantidas)** — *este encerramento da construção isolada NÃO declara o produto pronto para produção nem equivale à aprovação de deploy.* O fundador autorizou expressamente o início da construção do **Bloco B4** no ambiente isolado de desenvolvimento.  
**Protocolo de Governança:** Gemini constrói, testa e documenta · ChatGPT revisa e orienta · GitHub registra · O fundador decide.  
**Repositório oficial:** `claudiorobertomelo08-blip/arca-ex`  
**Linha do tempo confirmada de commits publicados no GitHub:**
- `fa2d332aaa7508d5707ba5d762503abfee2d1026` (`fa2d332`) — entrega inicial do Bloco B3 (`apps/web-public/`, `src/server/stage2b/publicQueries.ts`, `tests/stage2b/03-ssr-seo-sitemap-robots.test.ts`, `.env.example`, docs iniciais);
- `bb110f89cf6b45851aa40d0d7757b92ff3abb206` (`bb110f8`) — investigação P0 de `ROLE anon` × `public.church_contents`, reprodução `03b` em `PGlite` e documento `09` inicial;
- `edaef8844cd5241180b7c17b9519dd2b3d367ff2` (`edaef88`) — suíte comparativa `03c` e atualização da proposta de hardening B3 + relatório `08`;
- `ba65f62d2f262a572cd93704df1b3fdb097392db` (`ba65f62`) — ajuste de rastreabilidade documental pré-`001400` (sem alterar SQL nem código funcional);
- `0cebea17c437b664dae5eee6cf27d673302790d4` (`0cebea1`) — **publicação confirmada da rodada da migration `001400` (6 arquivos listados na Seção 2.2)**;
- `98009db269d7e62aad27208980a6b7683cdf8dca` (`98009db`) — **publicação confirmada dos 3 documentos de consolidação B3 e transição B3 → B4** (`08`, `09` e `10-TRANSICAO-B3-PARA-B4.md`);
- `3e9f579b99d3cadf31a3339703d8295ea0ffdccc` (`3e9f579`) — **publicação confirmada do ajuste final de rastreabilidade do Bloco B3 em `08` e `09`**.

**Situação consolidada do Bloco B3:** toda a entrega técnica e documental do B3 está concluída e publicada até o commit `3e9f579b99d3cadf31a3339703d8295ea0ffdccc` (`3e9f579`). As verificações externas (CI independente, HTTP E2E real contra `next start`, runtime Deno e validação remota em Supabase) permanecem registradas como **pendências de validação pré-produção**, sem impedir o avanço da construção isolada para o Bloco B4 autorizado pelo fundador.  
**Limites rigorosamente respeitados no fechamento do B3:** **nenhuma migration anterior (`000100..001300`) alterada**; **`001400` validada exclusivamente em banco isolado `PGlite`**; **nenhum acesso ao Supabase remoto, banco oficial, deploy, produção, DNS ou segredos reais realizado**.

---

## 1. Síntese Técnica do Escopo B3 e Fechamento da Auditoria P0 (`church_contents` + `D2B-02`)

### 1.1 Fundação Pública Web/PWA Independente (`Estrutura 1A`)
1. Criação de `apps/web-public/` (`@arka-ex/web-public`, Next.js 16 App Router + React 19 + Tailwind CSS v4) fisicamente separado da aplicação administrativa `apps/admin-web/` e da SPA administrativa `src/App.tsx`.
2. Isolamento de borda via `apps/web-public/src/middleware.ts` e `apps/web-public/src/app/api/[...path]/route.ts`:
   - bloqueio explícito **`403`** para rotas soberanas/administrativas/financeiras (`/soberano*`, `/sovereign*`, `/api/sovereign/*`, `/admin*`, `/api/admin/*`, `/financial*`, `/api/financial/*`);
   - bloqueio **`404`** para escopo negativo herdado (Etapa 4 / vídeo / Bunny / financeiro não autorizado);
   - emissão de `Referrer-Policy: no-referrer`, `Cache-Control: no-store` e `X-Robots-Tag` restritivo nas rotas protegidas.
3. Consultas SSR públicas estritas em `ROLE anon` (`src/server/stage2b/publicQueries.ts`) atendendo `D2B-02` e `ADR-004`:
   - `resolvePublicChurchBySlug`: retorna `verified` (perfil público + conteúdos publicados em `church_contents`), `pending` com projeção mínima segura + banner institucional + `noindex, nofollow` + **zero conteúdos** (`church_contents: []`), e `null` (`notFound()`) para `rejected` ou `deleted_at IS NOT NULL`;
   - `/igrejas/[slug]/page.tsx` com `generateMetadata()` dinâmico, `<link rel="canonical">` e `JSON-LD Schema.org/Church` apenas para igrejas `verified` (sem métricas, sem PII de membros, sem contagem pública);
   - `apps/web-public/src/app/sitemap.ts` consultando exclusivamente `public.public_churches_sitemap_view` (`verified` + `deleted_at IS NULL`);
   - `apps/web-public/src/app/robots.ts` permitindo `/` e `/igrejas/` (sem `Disallow: /igrejas` para permitir leitura de `noindex` em páginas `pending`) e bloqueando `/api/`, `/entrar`, `/cadastro`, `/recuperar-acesso`, `/auth/`, `/i/`, `/convite/`, `/soberano/`, `/admin/`;
   - `/.well-known/apple-app-site-association` e `/.well-known/assetlinks.json` respondendo `404` por padrão até habilitação futura da Etapa 3 (`ARKA_STAGE3_ENABLE_APP_LINKS="false"` em `.env.example`).

### 1.2 Investigação P0 (`ROLE anon` × `public.church_contents`) e Migration Aditiva `001400`
1. **Contexto da auditoria P0:** a auditoria independente apontou que, na migration `20261206001100_stage2b_public_seo_invites_qr.sql`, `public.is_church_publicly_visible(uuid)` aceitava `('verified', 'pending')`, expondo conteúdos publicados de igrejas `pending` sob `ROLE anon` caso avaliada isoladamente (fato reproduzido em `PGlite` na cadeia `000100..001100` em `tests/stage2b/03b-p0-anon-church-contents-repro.test.ts`).
2. **Estado após `001200..001300`:** na cadeia completa `000100..001300`, `20261206001200_stage2b_b1_pending_hardening.sql` já havia redefinido `public.is_church_publicly_visible(uuid)` para exigir estritamente `c.verification_status = 'verified' AND c.deleted_at IS NULL`, bloqueando leitura anônima de linhas em igrejas `pending` (`0` linhas). Contudo, `20261206000800_rls_policies_and_grants.sql` (linha 90) mantinha `GRANT SELECT ON public.church_contents TO anon, authenticated` em **todas as 15 colunas** da tabela, expondo `author_account_id`, `last_edited_by_account_id`, `unit_id`, `ministry_id`, `is_published`, `deleted_at` e `created_at` para `ROLE anon` em linhas de igrejas `verified`.
3. **Objetivo e efeito da migration `20261206001400_stage2b_b3_church_contents_hardening.sql` (aprovada pelo fundador e publicada em `0cebea1`):**
   - Mantém `000100..001300` intactas (estritamente aditiva);
   - Reafirma `public.is_church_publicly_visible(uuid)` estritamente para `c.deleted_at IS NULL AND c.verification_status = 'verified'`;
   - Executa `REVOKE SELECT ON public.church_contents FROM PUBLIC, anon;` e concede `GRANT SELECT` exclusivamente nas **8 colunas públicas mínimas** (`id, church_id, content_type, title, body, media_urls, published_at, updated_at`);
   - Bloqueia por privilégio de coluna (`42501 permission denied`) qualquer consulta direta de `ROLE anon` a colunas internas (`author_account_id`, `last_edited_by_account_id`, `unit_id`, `ministry_id`, `is_published`, `deleted_at`, `created_at`) ou `SELECT *`;
   - Consolida as policies `church_contents_select_public_anon` e `church_contents_select_authenticated`, **preservando integralmente** `SELECT` (15 colunas), `INSERT`, `UPDATE` de `ROLE authenticated` e a autorização institucional pelos `14 Elos` (`authorize_14_links`), inclusive para equipe autorizada de igreja `pending`.

---

## 2. Inventário Completo de Arquivos e Rastreabilidade de Commits

### 2.1 Arquivos Publicados nas Rodadas Iniciais de B3 e Auditoria Complementar (`fa2d332`, `bb110f8`, `edaef88`, `ba65f62`)

| Commit no GitHub | Caminho | Responsabilidade |
|---|---|---|
| `fa2d332` | `src/server/stage2b/publicQueries.ts` | Consultas públicas SSR estritamente em `ROLE anon` (`resolvePublicChurchBySlug`, `listVerifiedSitemapChurches`, `listVerifiedDirectoryChurches`). |
| `fa2d332` | `apps/web-public/package.json` | Pacote independente `@arka-ex/web-public` (Next.js 16 App Router) separado de `apps/admin-web/` (`Estrutura 1A`). |
| `fa2d332` | `apps/web-public/next.config.ts` | Configuração Next.js 16 (`poweredByHeader: false`, `experimental.externalDir: true`, `images.unoptimized: true`). |
| `fa2d332` | `apps/web-public/tsconfig.json` | TypeScript estrito independente (ajustado com `.next/dev/types/**/*.ts` após `next build`). |
| `fa2d332` | `apps/web-public/src/lib/seo.ts` | Helpers SEO (`getPublicSiteOrigin`, `buildChurchMetadata`, `buildChurchJsonLd`, `serializeJsonLdSafe`), zero métricas e zero PII (`ADR-004`). |
| `fa2d332` | `apps/web-public/src/middleware.ts` | Bloqueio `403` de `/soberano*`, `/sovereign*`, `/api/sovereign/*`, `/admin*`, `/api/admin/*`, `/financial*`; `404` de escopo negativo; headers `no-store`/`no-referrer`/`X-Robots-Tag`. |
| `fa2d332` | `apps/web-public/src/app/globals.css` | Folha global Tailwind v4 (`@import "tailwindcss";`) e tokens visuais. |
| `fa2d332` | `apps/web-public/src/app/layout.tsx` | Layout raiz independente da aplicação pública (`pt-BR`), desacoplado de `src/App.tsx` e `apps/admin-web/`. |
| `fa2d332` | `apps/web-public/src/app/page.tsx` | Diretório público inicial consumindo apenas igrejas `verified` via `ROLE anon`. |
| `fa2d332` | `apps/web-public/src/app/igrejas/[slug]/page.tsx` | SSR público `verified`/`pending`/`notFound()`, `generateMetadata()` e `Schema.org/Church` JSON-LD somente para `verified`. |
| `fa2d332` | `apps/web-public/src/app/sitemap.ts` | `/sitemap.xml` estritamente limitado a `public.public_churches_sitemap_view` (`verified` + `deleted_at IS NULL`). |
| `fa2d332` | `apps/web-public/src/app/robots.ts` | `/robots.txt` permitindo `/` e `/igrejas/` (sem `Disallow: /igrejas`) e protegendo rotas auth/convite/API/soberanas. |
| `fa2d332` | `apps/web-public/src/app/api/[...path]/route.ts` | Despachante exclusivo `handleStage2bRequest` com guarda `403` em `/api/admin*`, `/api/sovereign*` e `/api/financial*`. |
| `fa2d332` | `apps/web-public/src/app/.well-known/apple-app-site-association/route.ts` | Endpoint condicional de Universal Links (`404` padrão até Etapa 3). |
| `fa2d332` | `apps/web-public/src/app/.well-known/assetlinks.json/route.ts` | Endpoint condicional de Android App Links (`404` padrão até Etapa 3). |
| `fa2d332` | `.env.example` | Placeholders `ARKA_PUBLIC_ORIGIN` e `ARKA_STAGE3_*` sem segredos. |
| `fa2d332` | `tests/stage2b/03-ssr-seo-sitemap-robots.test.ts` | 8 testes em nível de componente/módulo (`renderToStaticMarkup` + handlers + `PGlite`). |

### 2.2 Arquivos da Rodada `001400` Confirmados Publicados no Commit `0cebea1`

Os **6 arquivos** produzidos/atualizados na rodada da migration `001400` já constam como **publicados no repositório oficial `claudiorobertomelo08-blip/arca-ex` pelo commit `0cebea17c437b664dae5eee6cf27d673302790d4` (`0cebea1`)**:

1. `supabase/migrations/20261206001400_stage2b_b3_church_contents_hardening.sql` *(novo em `0cebea1`)* — migration aditiva com hardening de colunas (`8` colunas públicas para `ROLE anon`), `is_church_publicly_visible()` restrita a `verified` e consolidação RLS preservando `ROLE authenticated` + `14 Elos`;
2. `src/server/stage2/db.ts` *(atualizado em `0cebea1`)* — suporte opcional a `maxMigrationPrefix` em `createStage2Db` / `createIsolatedStage2Db` para comparar com exatidão `000100..001300` vs `000100..001400` em `PGlite`;
3. `tests/stage2b/03b-p0-anon-church-contents-repro.test.ts` *(criado em `bb110f8`, atualizado em `0cebea1`)* — 3 testes em `PGlite` cobrindo cadeia histórica `000100..001100`, cadeia histórica `000100..001300` e cadeia atual `000100..001400`;
4. `tests/stage2b/03c-church-contents-hardening-comparative.test.ts` *(criado em `edaef88`, atualizado em `ba65f62` e `0cebea1`)* — 4 testes comparativos em `PGlite` (`dbBefore` `000100..001300` vs `dbAfter` `000100..001400` sequencial em disco);
5. `docs/arca-ex/etapa-2b-preparacao/08-RELATORIO-ENTREGA-BLOCO-B3.md` *(criado em `fa2d332`, atualizado em `bb110f8`, `edaef88`, `ba65f62`, `0cebea1`, `98009db` e `3e9f579`)*;
6. `docs/arca-ex/etapa-2b-preparacao/09-AUDITORIA-P0-CHURCH-CONTENTS-E-PROPOSTA-B3.md` *(criado em `bb110f8`, atualizado em `edaef88`, `ba65f62`, `0cebea1`, `98009db` e `3e9f579`)*.

### 2.3 Documentos de Consolidação B3 e Transição B3 → B4 Publicados nos Commits `98009db` e `3e9f579`

| Status | Caminho | Marco publicado no GitHub |
|---|---|---|
| Publicado (`98009db`, `3e9f579`) | `docs/arca-ex/etapa-2b-preparacao/08-RELATORIO-ENTREGA-BLOCO-B3.md` | Consolidação final da construção isolada do B3, separação em 3 níveis de evidência e rastreabilidade completa até `3e9f579`. |
| Publicado (`98009db`, `3e9f579`) | `docs/arca-ex/etapa-2b-preparacao/09-AUDITORIA-P0-CHURCH-CONTENTS-E-PROPOSTA-B3.md` | Auditoria P0 `church_contents` + migration `001400` (publicada, não aplicada remotamente) e rastreabilidade até `3e9f579`. |
| Publicado (`98009db`; atualizado para registrar autorização do B4) | `docs/arca-ex/etapa-2b-preparacao/10-TRANSICAO-B3-PARA-B4.md` | Documento de transição B3 → B4 atualizado com a autorização expressa do fundador para implementação isolada do B4. |

---

## 3. Separação Rigorosa de Evidências (3 Níveis Obrigatórios)

### 3.1 Nível 1 — Comprovado pela Inspeção do Código e dos Documentos
- A estrutura física separada `apps/web-public/` (`Estrutura 1A`) existe e está desacoplada de `apps/admin-web/` e de `src/App.tsx`.
- A cadeia completa `supabase/migrations/` contém exatamente 14 arquivos numerados sequencialmente de `20261206000100` a `20261206001400`, sem edições retroativas em `000100..001300`.
- A migration `001400` revoga `SELECT` de `PUBLIC, anon` sobre `public.church_contents`, concede `GRANT SELECT` exatamente sobre `id, church_id, content_type, title, body, media_urls, published_at, updated_at`, reafirma `is_church_publicly_visible(uuid)` restrita a `verified` e não altera os privilégios de `ROLE authenticated` nem o motor `authorize_14_links`.
- `apps/web-public/src/middleware.ts`, `robots.ts`, `sitemap.ts`, `igrejas/[slug]/page.tsx`, `src/lib/seo.ts` e `src/server/stage2b/publicQueries.ts` implementam estritamente `D2B-02` e `ADR-004` em código-fonte.
- Os commits `fa2d332`, `bb110f8`, `edaef88`, `ba65f62`, `0cebea1`, `98009db` e `3e9f579` formam a trilha publicada informada pelo repositório oficial `claudiorobertomelo08-blip/arca-ex`.

### 3.2 Nível 2 — Executado e Declarado pelo Ambiente Isolado de Desenvolvimento (Sandbox)
Todos os testes e builds abaixo foram executados **localmente no sandbox de desenvolvimento** sobre a base de código idêntica ao commit `0cebea1` (sem alterações posteriores em código, migrations ou testes):

| Verificação | Escopo real executado | Resultado observado no sandbox | Ressalva metodológica obrigatória |
|---|---|---|---|
| `tests/stage2b/03b-p0-anon-church-contents-repro.test.ts` | `000100..001100`, `000100..001300` e `000100..001400` em `PGlite` | **3 aprovados** (0 falhos, 0 ignorados) | Execução local em `PGlite` (Postgres em memória/WASM). |
| `tests/stage2b/03c-church-contents-hardening-comparative.test.ts` | Comparação `dbBefore` (`000100..001300`) vs `dbAfter` (`000100..001400` real em disco) | **4 aprovados** (0 falhos, 0 ignorados) | Verifica todas as 15 colunas + `INSERT/UPDATE/DELETE` para `anon` e `authenticated`, `pending`, `14 Elos`, SSR (`resolvePublicChurchBySlug`), 4 views públicas, RPC e `/api/churches/:churchId/contents`. **Não** substitui `test:all` nem é HTTP E2E Next.js. |
| `npm run test:all` (`Vitest` + `PGlite`) | `tests/stage1/` (`35`), `tests/stage2/` (`12`), `tests/stage2b/` (`01`, `02`, `03`, `03b`, `03c` = `28`) sobre `000100..001400` | **15 arquivos / 75 testes aprovados** (0 falhos, 0 ignorados) | Em `03-ssr-seo-sitemap-robots.test.ts`, páginas e handlers são testados em processo Node (`renderToStaticMarkup` + chamadas diretas), **NÃO equivalendo a HTTP E2E contra `next start`**. |
| `env -u NODE_ENV npm --prefix apps/web-public run build` | Build de produção Next.js 16 (`next build` com Turbopack) | **APROVADO** — compilação em `888ms`, TypeScript em `1029ms`, 3 páginas estáticas em `240ms` (`/` e `/igrejas/[slug]` `ƒ Dynamic`) | Requer `env -u NODE_ENV` no container onde `NODE_ENV=development` vem pré-definido; valida build estático/SSR, não runtime HTTP ativo. |
| TypeScript & Vite (`apps/web-public`, `apps/admin-web`, raiz) | `next typegen && tsc --noEmit` (ambos Next.js), `npm run lint` (`tsc --noEmit`) e `npm run build` (`vite build`) | **0 erros** | Tipagem estática e bundle Vite; não substitui teste HTTP E2E nem CI externo. |

### 3.3 Nível 3 — Ainda Não Comprovado Independentemente
1. **CI / GitHub Actions:** não há workflows configurados ou execuções/status checks independentes no GitHub para os commits `fa2d332`, `bb110f8`, `edaef88`, `ba65f62`, `0cebea1`, `98009db` ou `3e9f579`.
2. **Teste HTTP E2E real com servidor Next.js em execução:** não houve execução de suíte E2E via HTTP real contra `next start` (middleware em tráfego HTTP real, headers na rede, SSR completo em socket TCP, comportamento real de crawler em `/sitemap.xml` e `/robots.txt`).
3. **Execução em runtime `deno` real:** `tests/deno/edge_functions_real_deno.test.ts` permanece não executado no runtime Deno porque o container retorna `which deno -> DENO_NOT_INSTALLED`.
4. **Execução contra PostgreSQL/Supabase remoto:** propositalmente não executada conforme bloqueio expresso do fundador até conclusão das etapas e autorização específica de implantação.

---

## 4. Riscos Residuais, Limites e Continuidade Autorizada

1. **Riscos técnicos já mapeados para B4 e pré-produção:**
   - Adaptação de autenticação do consumidor para GoTrue real + remoção da limitação de instância única de `InviteStateNonceStore` em produção multi-instância (ver detalhes em `07-RELATORIO-ENTREGA-BLOCO-B2.md` §3 e `10-TRANSICAO-B3-PARA-B4.md`).
   - Domínio oficial (`D2B-01`) ainda pendente de escolha e configuração DNS pelo fundador antes de deploy público e emissão de QRs impressos definitivos.
2. **Encerramento da construção isolada do B3:** o Bloco B3 está concluído no ambiente isolado e devidamente publicado no GitHub (`fa2d332` até `3e9f579b99d3cadf31a3339703d8295ea0ffdccc`), mantendo as pendências de validação externa (CI independente, HTTP E2E real, Deno e banco remoto) explicitamente separadas, sem declarar prontidão para produção ou deploy.
3. **Próximo marco em execução:** mediante autorização expressa do fundador, inicia-se exclusivamente a implementação do **Bloco B4** no ambiente isolado de desenvolvimento (sem antecipar B5, B6, B7 nem deploy remoto).
