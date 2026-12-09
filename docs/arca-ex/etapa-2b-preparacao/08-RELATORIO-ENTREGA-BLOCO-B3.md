# Relatório de Entrega e Auditoria Complementar — Etapa 2B — Bloco B3

**Status do Bloco B3:** **MIGRATION `001400` CRIADA E VALIDADA EM SANDBOX ISOLADO (`PGlite`) — AGUARDANDO AUDITORIA FINAL DO CHATGPT E APROVAÇÃO DO FUNDADOR** (além da validação HTTP E2E externa e sincronização ao GitHub).  
**Commits de referência publicados no GitHub:** `fa2d332aaa7508d5707ba5d762503abfee2d1026` (`fa2d332`), `bb110f89cf6b45851aa40d0d7757b92ff3abb206` (`bb110f8`), `edaef8844cd5241180b7c17b9519dd2b3d367ff2` (`edaef88`) e `ba65f62d2f262a572cd93704df1b3fdb097392db` (`ba65f62`) no repositório oficial `claudiorobertomelo08-blip/arca-ex` *(arquivos da rodada `001400` salvos no workspace local aguardando sincronização externa ao GitHub)*.  
**Escopo executado:** Bloco B3 (`apps/web-public/` em Next.js 16 App Router conforme Estrutura `1A`, middleware de isolamento soberano/administrativo, consultas SSR em `ROLE anon`, `/igrejas/[slug]/page.tsx`, `generateMetadata()`, `JSON-LD Schema.org/Church`, `sitemap.ts`, `robots.ts`, `/.well-known/*`, `.env.example`) + criação e validação isolada da migration aditiva `supabase/migrations/20261206001400_stage2b_b3_church_contents_hardening.sql` expressamente autorizada pelo fundador (`09-AUDITORIA-P0-CHURCH-CONTENTS-E-PROPOSTA-B3.md`).  
**Limites rigorosamente respeitados:** **Blocos B4, B5, B6 e B7 NÃO iniciados**; **nenhuma migration anterior (`000100..001300`) alterada**; **`001400` executada exclusivamente em banco isolado `PGlite`**; **nenhum acesso ao Supabase remoto, banco oficial, deploy, produção, DNS ou segredos reais realizado**.

---

## 1. Achado de Segurança P0 — Investigação `ROLE anon` × `public.church_contents` (Pendência Aberta)

A auditoria independente identificou possível exposição de conteúdos publicados de igrejas `pending` via leitura direta de `public.church_contents` sob `ROLE anon`, em conflito com `D2B-02`.

**Resultado da investigação e reprodução controlada em `PGlite` (`tests/stage2b/03b-p0-anon-church-contents-repro.test.ts` e `09-AUDITORIA-P0-CHURCH-CONTENTS-E-PROPOSTA-B3.md`):**
1. **Na migration `20261206001100_stage2b_public_seo_invites_qr.sql` avaliada isoladamente:** `public.is_church_publicly_visible(uuid)` aceitava `('verified', 'pending')`, fazendo com que `church_contents_select_public_anon` retornasse conteúdos publicados de igrejas `pending` sob `ROLE anon` (vazamento reproduzido em `PGlite` na cadeia `000100..001100`).
2. **Na cadeia completa atual (`000100..001300`):** a migration `20261206001200_stage2b_b1_pending_hardening.sql` (linhas 66–80) já redefiniu `public.is_church_publicly_visible(uuid)` para exigir estritamente `c.verification_status = 'verified' AND c.deleted_at IS NULL`. Em reprodução no `PGlite`, consultas diretas sob `ROLE anon` a `public.church_contents` retornaram **`0` linhas** para igrejas `pending`, `rejected` e soft-deleted, enquanto o acesso autenticado via `authorize_14_links` da equipe da igreja `pending` permaneceu preservado.
3. **Achado histórico corrigido pela migration `001400` (`20261206000800` linha 90):** a migration `000800` havia concedido `GRANT SELECT ON public.church_contents TO anon, authenticated` em todas as colunas. Em `000100..001300`, `ROLE anon` ainda possuía `SELECT` sobre `author_account_id`, `last_edited_by_account_id`, `unit_id`, `ministry_id`, `is_published`, `deleted_at` e `created_at` em linhas de igrejas `verified`.
4. **Resolução executada após autorização expressa do fundador:** criada a migration estritamente aditiva `supabase/migrations/20261206001400_stage2b_b3_church_contents_hardening.sql` (sem alterar `000100..001300`). Validada sequencialmente em `PGlite` (`000100..001400`), ela revogou `SELECT` irrestrito de `PUBLIC, anon`, restringiu `anon` às 8 colunas públicas (`id, church_id, content_type, title, body, media_urls, published_at, updated_at`), manteve `42501 permission denied` em colunas internas/`SELECT *` e preservou 100% dos privilégios `ROLE authenticated` + `14 Elos`.

---

## 2. Inventário de Arquivos do Bloco B3 (Entrega Original + Auditoria Complementar)

| Status | Caminho | Responsabilidade |
|---|---|---|
| Criado *(commit `fa2d332`)* | `src/server/stage2b/publicQueries.ts` | Consultas públicas SSR estritamente em `ROLE anon` (`resolvePublicChurchBySlug`, `listVerifiedSitemapChurches`, `listVerifiedDirectoryChurches`). |
| Criado *(commit `fa2d332`)* | `apps/web-public/package.json` | Pacote independente `@arka-ex/web-public` (Next.js 16 App Router) separado fisicamente de `apps/admin-web/` (Estrutura `1A`). |
| Criado *(commit `fa2d332`)* | `apps/web-public/next.config.ts` | Configuração Next.js 16 (`poweredByHeader: false`, `experimental.externalDir: true`, `images.unoptimized: true`). |
| Atualizado *(pós-build Next)* | `apps/web-public/tsconfig.json` | TypeScript estrito independente (inclui `.next/dev/types/**/*.ts` atualizado por `next build`). |
| Criado *(commit `fa2d332`)* | `apps/web-public/src/lib/seo.ts` | Helpers SEO (`getPublicSiteOrigin`, `buildChurchMetadata`, `buildChurchJsonLd`, `serializeJsonLdSafe`), zero métricas e zero PII (`ADR-004`). |
| Criado *(commit `fa2d332`)* | `apps/web-public/src/middleware.ts` | Bloqueio `403` de `/soberano*`, `/sovereign*`, `/api/sovereign/*`, `/admin*`, `/api/admin/*`, `/financial*`; bloqueio `404` de escopo negativo; headers `no-store`/`no-referrer`/`X-Robots-Tag`. |
| Criado *(commit `fa2d332`)* | `apps/web-public/src/app/globals.css` | Folha global Tailwind v4 (`@import "tailwindcss";`) e tokens visuais. |
| Criado *(commit `fa2d332`)* | `apps/web-public/src/app/layout.tsx` | Layout raiz independente da aplicação pública (`pt-BR`), desacoplado da SPA `src/App.tsx` e de `apps/admin-web/`. |
| Criado *(commit `fa2d332`)* | `apps/web-public/src/app/page.tsx` | Diretório público inicial consumindo apenas igrejas `verified` via `ROLE anon`. |
| Criado *(commit `fa2d332`)* | `apps/web-public/src/app/igrejas/[slug]/page.tsx` | SSR público `verified`/`pending`/`notFound()`, `generateMetadata()` e `Schema.org/Church` JSON-LD somente para `verified`. |
| Criado *(commit `fa2d332`)* | `apps/web-public/src/app/sitemap.ts` | `/sitemap.xml` estritamente limitado a `public.public_churches_sitemap_view` (`verified` + `deleted_at IS NULL`). |
| Criado *(commit `fa2d332`)* | `apps/web-public/src/app/robots.ts` | `/robots.txt` permitindo `/` e `/igrejas/` (sem `Disallow: /igrejas`) e protegendo rotas auth/convite/API/soberanas. |
| Criado *(commit `fa2d332`)* | `apps/web-public/src/app/api/[...path]/route.ts` | Despachante exclusivo `handleStage2bRequest` com guarda `403` em `/api/admin*`, `/api/sovereign*` e `/api/financial*`. |
| Criado *(commit `fa2d332`)* | `apps/web-public/src/app/.well-known/apple-app-site-association/route.ts` | Endpoint condicional de Universal Links (`404` padrão até Etapa 3). |
| Criado *(commit `fa2d332`)* | `apps/web-public/src/app/.well-known/assetlinks.json/route.ts` | Endpoint condicional de Android App Links (`404` padrão até Etapa 3). |
| Atualizado *(commit `fa2d332`)* | `.env.example` | Placeholders `ARKA_PUBLIC_ORIGIN` e `ARKA_STAGE3_*` sem segredos. |
| Criado *(commit `fa2d332`)* | `tests/stage2b/03-ssr-seo-sitemap-robots.test.ts` | 8 testes em nível de componente/módulo (`renderToStaticMarkup` + handlers + `PGlite`). |
| Criado *(commit `bb110f8`)* | `tests/stage2b/03b-p0-anon-church-contents-repro.test.ts` | Reprodução controlada em `PGlite` de `ROLE anon` e `ROLE authenticated` sobre `public.church_contents` (`001100` vs `001200..001300` + `has_column_privilege`). |
| Criado *(commit `bb110f8`; atualizado em `edaef88`, `ba65f62` e pós-`001400`)* | `docs/arca-ex/etapa-2b-preparacao/09-AUDITORIA-P0-CHURCH-CONTENTS-E-PROPOSTA-B3.md` | Evidência SQL/PGlite da investigação P0, especificação da migration `001400` e resultados efetivos pós-criação em `PGlite`. |
| Criado *(commit `edaef88`; atualizado pós-`001400`)* | `tests/stage2b/03c-church-contents-hardening-comparative.test.ts` | Suíte comparativa `000100..001300` vs `000100..001400` em `PGlite` isolado cobrindo privilégios de coluna/tabela (`ROLE anon` e `authenticated`), consultas públicas SSR (`resolvePublicChurchBySlug`), views selecionadas, RPC `resolve_public_church_by_slug`, API `/api/churches/:churchId/contents` e autorização pelos 14 Elos (não substitui `test:all` nem HTTP E2E Next.js). |
| Criado *(rodada `001400` — local)* | `supabase/migrations/20261206001400_stage2b_b3_church_contents_hardening.sql` | Migration aditiva aprovada pelo fundador: `is_church_publicly_visible()` restrita a `verified`, `REVOKE SELECT FROM PUBLIC, anon` + `GRANT SELECT` nas 8 colunas públicas em `church_contents`, e consolidação de `church_contents_select_public_anon` / `church_contents_select_authenticated`. |
| Atualizado *(rodada `001400` — local)* | `src/server/stage2/db.ts` | Adicionado parâmetro opcional `maxMigrationPrefix` em `createStage2Db` / `createIsolatedStage2Db` para permitir comparação fiel entre `000100..001300` e `000100..001400` em `PGlite`. |
| Atualizado *(rodada `001400` — local)* | `tests/stage2b/03b-p0-anon-church-contents-repro.test.ts` | Isolou reprodução histórica `000100..001300` via `maxMigrationPrefix` e adicionou verificação completa da cadeia `000100..001400`. |

---

## 3. Evidências Declaradas pela Gemini vs Verificações Independentes e Lacunas Reais

### 3.1 Classificação Estrita das Verificações

| Categoria | Verificação / Escopo | Origem | Resultado Real Observado | Limitações e Ressalvas |
|---|---|---|---|---|
| **Suíte `03b` (`tests/stage2b/03b-p0-anon-church-contents-repro.test.ts`)** | `000100..001100` (histórico), `000100..001300` (histórico) e cadeia completa `000100..001400` | **Declarado pela Gemini** (executado no sandbox) | **3 aprovados** (0 falhos, 0 ignorados) | Execução local em `PGlite`. |
| **Suíte comparativa `03c` (`tests/stage2b/03c-church-contents-hardening-comparative.test.ts`)** | Comparação `dbBefore` (`000100..001300`) vs `dbAfter` (`000100..001400` sequencial em disco) | **Declarado pela Gemini** (executado no sandbox) | **4 aprovados** (0 falhos, 0 ignorados) | Cobre privilégios de coluna/tabela (`anon`/`authenticated`), bloqueio `pending`, autorização `14 Elos`, SSR (`resolvePublicChurchBySlug`), 4 views públicas selecionadas, RPC e `/api/churches/:churchId/contents`. **NÃO** substitui `test:all` nem constitui HTTP E2E Next.js. |
| **Suíte completa `npm run test:all` (`Vitest` + `PGlite`)** | `tests/stage1/` (35), `tests/stage2/` (12), `tests/stage2b/` (`01`, `02`, `03`, `03b`, `03c` = 28) sobre `000100..001400` | **Declarado pela Gemini** (executado no sandbox) | **15 arquivos / 75 testes aprovados** (0 falhos, 0 ignorados) | Execução local em `PGlite` (não contra Postgres remoto hospedado). Os testes de página (`03-ssr-seo-sitemap-robots.test.ts`) executam em processo Node — **validação HTTP E2E real contra servidor Next.js em execução continua pendente**. |
| **Build de Produção Next.js (`apps/web-public`)** | `env -u NODE_ENV npm --prefix apps/web-public run build` (`next build` com Turbopack) | **Declarado pela Gemini** (reexecutado pós-`001400`) | **APROVADO** — compilação em `888ms` + TypeScript em `1029ms` + 3 páginas estáticas em `240ms` (`/` e `/igrejas/[slug]` `ƒ Dynamic`) | Quando executado sem `env -u NODE_ENV` no container (`NODE_ENV=development`), o `next build` exige ambiente de produção padrão. Falta validação HTTP E2E via `next start` em ambiente/CI externo. |
| **Checagem TypeScript e Build Vite** | `apps/web-public` e `apps/admin-web` (`next typegen && tsc --noEmit`), raiz `tsc --noEmit` e `vite build` | **Declarado pela Gemini** | **0 erros** | Valida tipagem estática e bundle Vite; não substitui testes E2E HTTP em servidor Next.js real. |
| **Runtime Deno (Edge Functions)** | `tests/deno/edge_functions_real_deno.test.ts` | **NÃO EXECUTADO** | `which deno` → `DENO_NOT_INSTALLED` | Pendente de execução em host/CI com runtime Deno instalado. |
| **Verificações Independentes no GitHub / CI** | GitHub Actions / status checks para `fa2d332`, `bb110f8`, `edaef88`, `ba65f62` e rodada `001400` | **Verificação Independente (GitHub)** | **INEXISTENTE** — não há execuções de GitHub Actions nem status CI configurados/executados no repositório oficial. | Resultados acima são estritamente locais (sandbox Gemini) e **NÃO constituem evidência de CI independente**. |

### 3.2 Situação de Publicação no GitHub (`claudiorobertomelo08-blip/arca-ex`)
- **Commits publicados no GitHub:** `fa2d332` (entrega inicial B3), `bb110f8` (auditoria inicial P0), `edaef88` (testes comparativos + proposta B3) e `ba65f62` (fechamento documental).
- **Arquivos criados/modificados localmente nesta rodada (`001400`) — NÃO PUBLICADOS NO GITHUB:**
  - `supabase/migrations/20261206001400_stage2b_b3_church_contents_hardening.sql` (novo)
  - `src/server/stage2/db.ts` (modificado)
  - `tests/stage2b/03b-p0-anon-church-contents-repro.test.ts` (modificado)
  - `tests/stage2b/03c-church-contents-hardening-comparative.test.ts` (modificado)
  - `docs/arca-ex/etapa-2b-preparacao/08-RELATORIO-ENTREGA-BLOCO-B3.md` (modificado)
  - `docs/arca-ex/etapa-2b-preparacao/09-AUDITORIA-P0-CHURCH-CONTENTS-E-PROPOSTA-B3.md` (modificado)
- **Pendência para sincronização do fundador:** este container isolado não possui `.git` nem CLI `gh`, portanto os 6 arquivos acima estão salvos apenas no workspace local e precisam ser commitados e enviados pelo fundador para `claudiorobertomelo08-blip/arca-ex` antes da auditoria final do ChatGPT e eventual deliberação de aprovação do Bloco B3.

