# Relatório de Entrega e Auditoria Complementar — Etapa 2B — Bloco B3

**Status do Bloco B3:** **PENDENTE DE APROVAÇÃO — NÃO APROVADO** (aguardando auditoria independente do ChatGPT e deliberação expressa do fundador sobre a pendência de segurança/hardening de `public.church_contents` e sobre as validações HTTP/CI externas).  
**Commits de referência publicados no GitHub:** `fa2d332aaa7508d5707ba5d762503abfee2d1026` (`fa2d332`), `bb110f89cf6b45851aa40d0d7757b92ff3abb206` (`bb110f8`), `edaef8844cd5241180b7c17b9519dd2b3d367ff2` (`edaef88`) e `ba65f62d2f262a572cd93704df1b3fdb097392db` (`ba65f62`) no repositório oficial `claudiorobertomelo08-blip/arca-ex`.  
**Escopo executado:** Exclusivamente **Bloco B3** (`apps/web-public/` em Next.js 16 App Router conforme Estrutura `1A`, middleware de isolamento soberano/administrativo, consultas SSR em `ROLE anon`, `/igrejas/[slug]/page.tsx`, `generateMetadata()`, `JSON-LD Schema.org/Church`, `sitemap.ts`, `robots.ts`, preparação condicional `/.well-known/*` e `.env.example`) + auditoria complementar P0 sobre `ROLE anon` e `public.church_contents` (`09-AUDITORIA-P0-CHURCH-CONTENTS-E-PROPOSTA-B3.md`).  
**Limites rigorosamente respeitados:** **Blocos B4, B5, B6 e B7 NÃO iniciados**; **nenhuma migration (`001100`, `001200`, `001300`) alterada**; **nenhuma migration corretiva criada ou aplicada**; **nenhum deploy, configuração DNS, produção ou acesso ao Supabase remoto realizado**; e **nenhum segredo real alterado**.

---

## 1. Achado de Segurança P0 — Investigação `ROLE anon` × `public.church_contents` (Pendência Aberta)

A auditoria independente identificou possível exposição de conteúdos publicados de igrejas `pending` via leitura direta de `public.church_contents` sob `ROLE anon`, em conflito com `D2B-02`.

**Resultado da investigação e reprodução controlada em `PGlite` (`tests/stage2b/03b-p0-anon-church-contents-repro.test.ts` e `09-AUDITORIA-P0-CHURCH-CONTENTS-E-PROPOSTA-B3.md`):**
1. **Na migration `20261206001100_stage2b_public_seo_invites_qr.sql` avaliada isoladamente:** `public.is_church_publicly_visible(uuid)` aceitava `('verified', 'pending')`, fazendo com que `church_contents_select_public_anon` retornasse conteúdos publicados de igrejas `pending` sob `ROLE anon` (vazamento reproduzido em `PGlite` na cadeia `000100..001100`).
2. **Na cadeia completa atual (`000100..001300`):** a migration `20261206001200_stage2b_b1_pending_hardening.sql` (linhas 66–80) já redefiniu `public.is_church_publicly_visible(uuid)` para exigir estritamente `c.verification_status = 'verified' AND c.deleted_at IS NULL`. Em reprodução no `PGlite`, consultas diretas sob `ROLE anon` a `public.church_contents` retornaram **`0` linhas** para igrejas `pending`, `rejected` e soft-deleted, enquanto o acesso autenticado via `authorize_14_links` da equipe da igreja `pending` permaneceu preservado.
3. **Pendência de segurança remanescente registrada (não corrigida em migration nesta rodada):** a migration `20261206000800` (linha 90) concedeu `GRANT SELECT ON public.church_contents TO anon, authenticated` em **todas as colunas**. Conforme comprovado no `PGlite` (`has_column_privilege('anon', 'public.church_contents', 'author_account_id', 'SELECT') = true`), `ROLE anon` ainda consegue consultar diretamente colunas internas (`author_account_id`, `last_edited_by_account_id`, `unit_id`, `ministry_id`) em conteúdos publicados de igrejas `verified`.
4. **Encaminhamento:** por determinação expressa de não alterar `001100..001300` nem criar migration sem autorização do fundador, o Bloco B3 **não é declarado aprovado**, e uma **proposta técnica de migration estritamente aditiva** foi documentada em `docs/arca-ex/etapa-2b-preparacao/09-AUDITORIA-P0-CHURCH-CONTENTS-E-PROPOSTA-B3.md`.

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
| Criado *(commit `bb110f8`; atualizado em `edaef88` e `ba65f62`)* | `docs/arca-ex/etapa-2b-preparacao/09-AUDITORIA-P0-CHURCH-CONTENTS-E-PROPOSTA-B3.md` | Evidência SQL/PGlite da investigação P0, proposta técnica de migration aditiva (não aplicada), impactos e limites comparativos. |
| Criado *(commit `edaef88`; descrições ajustadas em `ba65f62`)* | `tests/stage2b/03c-church-contents-hardening-comparative.test.ts` | Suíte comparativa antes/depois em `PGlite` isolado cobrindo privilégios de coluna em `public.church_contents`, consultas públicas SSR (`resolvePublicChurchBySlug`), views selecionadas, RPC `resolve_public_church_by_slug`, API de conteúdo (`/api/churches/:churchId/contents`) e cenários de autorização pelos 14 Elos (sem alterar migrations e sem substituir a suíte completa `test:all`). |

---

## 3. Evidências Declaradas pela Gemini vs Verificações Independentes e Lacunas Reais

### 3.1 Classificação Estrita das Verificações

| Categoria | Verificação / Escopo | Origem | Resultado Real Observado | Limitações e Ressalvas |
|---|---|---|---|---|
| **Suíte comparativa `03c` (`tests/stage2b/03c-church-contents-hardening-comparative.test.ts`, 4 testes)** | Comparação `dbBefore` (`000100..001300`) vs `dbAfter` (+ SQL proposta apenas em memória `PGlite`) | **Declarado pela Gemini** (executado no sandbox) | **4 aprovados** no sandbox | Cobre especificamente privilégios de coluna (`ROLE anon` / `authenticated`), bloqueio `pending`, cenários de autorização (`14 Elos`), consultas SSR (`resolvePublicChurchBySlug`), 4 views públicas selecionadas, RPC `resolve_public_church_by_slug` e API `/api/churches/:churchId/contents`. **NÃO** executa isoladamente toda a regressão das Etapas 1 e 2 e **NÃO** realiza teste HTTP E2E real do Next.js. |
| **Suíte completa `npm run test:all` (`Vitest` + `PGlite`)** | `tests/stage1/` (35), `tests/stage2/` (12), `tests/stage2b/` (`01`, `02`, `03`, `03b`, `03c` = 28) | **Declarado pela Gemini** (executado no sandbox) | **15 arquivos / 75 testes aprovados** no sandbox (0 falhos, 0 ignorados) | Execução local em `PGlite` (não contra Postgres remoto hospedado). Os testes de página (`03-ssr-seo-sitemap-robots.test.ts`) invocam funções de módulo React (`renderToStaticMarkup`) e funções de rota/middleware **em processo Node** — **validação HTTP E2E real contra servidor Next.js em execução continua pendente**. |
| **Build de Produção Next.js (`apps/web-public`)** | `env -u NODE_ENV npm --prefix apps/web-public run build` (`next build` com Turbopack) | **Declarado pela Gemini** (executado na entrega B3) | **APROVADO** — compilação e geração de rotas concluídas em `7.9s` + TypeScript em `1992ms` + 3 páginas estáticas geradas (`/` e `/igrejas/[slug]` marcados como `ƒ Dynamic`, `/_not-found` estático) | Quando executado sem `env -u NODE_ENV` no container (`NODE_ENV=development`), o `next build` emite aviso e exige ambiente de produção padrão. Ainda falta validação HTTP E2E real via `next start` contra porta de teste em ambiente/CI externo. |
| **Checagem TypeScript e Build Vite** | `apps/web-public` e `apps/admin-web` (`next typegen && tsc --noEmit`), raiz `tsc --noEmit` e `vite build` | **Declarado pela Gemini** | **0 erros** | Valida tipagem estática e bundle Vite; não substitui testes E2E HTTP em servidor Next.js real. |
| **Runtime Deno (Edge Functions)** | `tests/deno/edge_functions_real_deno.test.ts` | **NÃO EXECUTADO** | `which deno` → `DENO_NOT_INSTALLED` | Pendente de execução em host/CI com runtime Deno instalado. |
| **Verificações Independentes no GitHub / CI** | GitHub Actions / status checks para os commits `fa2d332`, `bb110f8`, `edaef88` e `ba65f62` | **Verificação Independente (GitHub)** | **INEXISTENTE** — não há execuções de GitHub Actions nem status CI configurados/executados para `fa2d332`, `bb110f8`, `edaef88` ou `ba65f62` no repositório oficial. | Todos os resultados listados acima baseiam-se exclusivamente na execução declarada do sandbox da Gemini e não constituem evidência de CI independente; aguardam auditoria independente e eventual validação em CI. |

### 3.2 Situação de Publicação no GitHub (`claudiorobertomelo08-blip/arca-ex`)
- **Commit `fa2d332aaa7508d5707ba5d762503abfee2d1026` (`fa2d332`):** publicou a entrega inicial do Bloco B3 no GitHub (`apps/web-public/`, `src/server/stage2b/publicQueries.ts`, `tests/stage2b/03-ssr-seo-sitemap-robots.test.ts`, `.env.example` e versão inicial de `08-RELATORIO-ENTREGA-BLOCO-B3.md`).
- **Commit `bb110f89cf6b45851aa40d0d7757b92ff3abb206` (`bb110f8`):** publicou no GitHub os arquivos iniciais da auditoria complementar P0 — `docs/arca-ex/etapa-2b-preparacao/08-RELATORIO-ENTREGA-BLOCO-B3.md`, `docs/arca-ex/etapa-2b-preparacao/09-AUDITORIA-P0-CHURCH-CONTENTS-E-PROPOSTA-B3.md`, `tests/stage2b/03b-p0-anon-church-contents-repro.test.ts` e `apps/web-public/tsconfig.json`.
- **Commit `edaef8844cd5241180b7c17b9519dd2b3d367ff2` (`edaef88`):** publicou no GitHub `tests/stage2b/03c-church-contents-hardening-comparative.test.ts`, a atualização de `docs/arca-ex/etapa-2b-preparacao/08-RELATORIO-ENTREGA-BLOCO-B3.md` e a proposta consolidada em `docs/arca-ex/etapa-2b-preparacao/09-AUDITORIA-P0-CHURCH-CONTENTS-E-PROPOSTA-B3.md` (sem criar ou aplicar migrations reais).
- **Commit `ba65f62d2f262a572cd93704df1b3fdb097392db` (`ba65f62`):** publicou a rodada de fechamento documental da auditoria complementar P0 (`docs/arca-ex/etapa-2b-preparacao/08-RELATORIO-ENTREGA-BLOCO-B3.md`, `docs/arca-ex/etapa-2b-preparacao/09-AUDITORIA-P0-CHURCH-CONTENTS-E-PROPOSTA-B3.md` e os ajustes descritivos em `tests/stage2b/03c-church-contents-hardening-comparative.test.ts`), **sem alterar migrations ou código funcional da aplicação**.
- **Rodada atual de rastreabilidade (pós-`ba65f62`):** registra exclusivamente a referência ao commit `ba65f62d2f262a572cd93704df1b3fdb097392db` em `08-RELATORIO-ENTREGA-BLOCO-B3.md` e `09-AUDITORIA-P0-CHURCH-CONTENTS-E-PROPOSTA-B3.md`, mantendo intactas a proposta SQL, as migrations (`000100..001300`) e todo o código funcional, aguardando a auditoria final do ChatGPT e a decisão expressa do fundador.

