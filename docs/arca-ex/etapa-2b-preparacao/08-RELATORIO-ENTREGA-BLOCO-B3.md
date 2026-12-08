# Relatório de Entrega e Evidência Executável — Etapa 2B — Bloco B3

**Escopo executado:** Exclusivamente **Bloco B3** (`Fundação independente apps/web-public/ com Next.js 16 App Router conforme Estrutura 1A, middleware com bloqueio soberano/administrativo, SSR público /igrejas/[slug]/page.tsx em ROLE anon, generateMetadata(), JSON-LD Schema.org/Church, sitemap.ts, robots.ts, preparação condicional /.well-known/* para Etapa 3 e atualização de .env.example`).  
**Referências:** `04-PLANO-IMPLEMENTACAO-E-ACEITE-E2B.md` · `03-CONTRATOS-E-INTERFACES-E2B.md` · `07-RELATORIO-ENTREGA-BLOCO-B2.md` · Decisões `D2B-01..D2B-09`, `ADR-001 Rev.1`, `ADR-002 Rev.1`, `ADR-003`, `ADR-004`.  
**Limites rigorosamente respeitados:** **Bloco B4, B5, B6 e B7 NÃO iniciados** (nenhuma página `/entrar`, `/cadastro`, `/recuperar-acesso`, `/auth/callback`, `/i/[churchId]`, `/convite/[inviteRef]`, `/minha-conta`, `/igreja/[churchId]`, `qrcode`, `sw.js`, `manifest.ts` ou botão/gerador QR foi criada); **nenhum deploy realizado**; **nenhuma migration aplicada no Supabase remoto**; **nenhum segredo real configurado**; e **nenhuma alteração retroativa** nas migrations `000100..001300` nem nos módulos das Etapas 1, 2, B1 ou B2.

---

## 1. Inventário de Arquivos Criados e Alterados no Bloco B3

| Status | Caminho | Responsabilidade no Bloco B3 |
|---|---|---|
| Criado | `src/server/stage2b/publicQueries.ts` | Camada de consulta pública SSR executando estritamente dentro de transações `ROLE anon` (`db.asAnon`), expondo `resolvePublicChurchBySlug`, `listVerifiedSitemapChurches` e `listVerifiedDirectoryChurches` sobre `resolve_public_church_by_slug(text)`, `public_churches_sitemap_view` e `public_churches_directory_view`, sem privilégio administrativo, sem PII e sem contagens `ADR-004`. |
| Criado | `apps/web-public/package.json` | Pacote independente `@arka-ex/web-public` (Next.js 16 App Router) separado fisicamente de `apps/admin-web/` conforme Estrutura `1A` (`dev`, `build`, `start`, `typegen`, `lint`). |
| Criado | `apps/web-public/next.config.ts` | Configuração Next.js 16 (`poweredByHeader: false`, `experimental.externalDir: true`, `images.unoptimized: true`). |
| Criado | `apps/web-public/tsconfig.json` | Configuração TypeScript estrita independente (`next-env.d.ts`, `.next/types/**/*.ts`, `strict: true`). |
| Criado | `apps/web-public/src/lib/seo.ts` | Utilitários determinísticos de SEO (`getPublicSiteOrigin`, `buildChurchMetadata`, `buildChurchJsonLd` para `Schema.org/Church` estritamente em igrejas `verified`, `serializeJsonLdSafe` contra XSS). Zero métricas de membros e zero PII. |
| Criado | `apps/web-public/src/middleware.ts` | Middleware de isolamento bloqueando `/soberano*`, `/sovereign*`, `/api/sovereign/*`, `/admin*`, `/api/admin/*` e `/financial*` com **`403`** (`no-store`, `no-referrer`, `noindex, nofollow`), bloqueando escopo negativo (`/feed`, `/videos`, `/bunny`, `/analytics`, `/orbital`, `/observador`, `/radio`, `/pf-03`, `/ia-ex`) com **`404`**, e aplicando `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` e `X-Robots-Tag: noindex, nofollow` nas rotas sensíveis. |
| Criado | `apps/web-public/src/app/globals.css` | Folha global Tailwind v4 (`@import "tailwindcss";`) e paleta editorial institucional. |
| Criado | `apps/web-public/src/app/layout.tsx` | Root Layout independente da superfície pública (`pt-BR`, cabeçalho e rodapé institucionais), completamente desacoplado da SPA administrativa `src/App.tsx` e de `apps/admin-web/`. |
| Criado | `apps/web-public/src/app/page.tsx` | Página inicial pública (Server Component `force-dynamic`) renderizando exclusivamente o diretório de igrejas `verified` via `public_churches_directory_view` em `ROLE anon`, sem contagens `ADR-004` e sem interface QR. |
| Criado | `apps/web-public/src/app/igrejas/[slug]/page.tsx` | Server Component SSR consumindo exclusivamente `resolvePublicChurchBySlug(slug)` via `ROLE anon`, com `generateMetadata()` e `<script type="application/ld+json">` (`Schema.org/Church`) somente para `verified`. |
| Criado | `apps/web-public/src/app/sitemap.ts` | Sitemap dinâmico `/sitemap.xml` lendo exclusivamente `public.public_churches_sitemap_view` (`verified` + `deleted_at IS NULL`) via `ROLE anon`. |
| Criado | `apps/web-public/src/app/robots.ts` | Configuração `/robots.txt` permitindo explicitamente `/` e `/igrejas/` (jamais `Disallow: /igrejas`), bloqueando `/api/`, `/entrar`, `/cadastro`, `/recuperar-acesso`, `/auth/`, `/i/`, `/convite/`, `/minha-conta/`, `/igreja/`, `/soberano/`, `/sovereign/`, `/admin/` e `/financial/`. |
| Criado | `apps/web-public/src/app/api/[...path]/route.ts` | Despachante exclusivo de API pública delegando a `handleStage2bRequest` e reforçando bloqueio `403` em `/api/admin*`, `/api/sovereign*` e `/api/financial*`, sem importar `handleStage2AdminRequest`. |
| Criado | `apps/web-public/src/app/.well-known/apple-app-site-association/route.ts` | Endpoint condicional de Universal Links preparado para a Etapa 3 (`404` por padrão; retorna `application/json` quando configurado na Etapa 3, cobrindo `/igrejas/*`, `/i/*`, `/convite/*` e excluindo `/admin/*`, `/soberano/*`, `/api/*`). |
| Criado | `apps/web-public/src/app/.well-known/assetlinks.json/route.ts` | Endpoint condicional de Android App Links preparado para a Etapa 3 (`404` por padrão até configuração de pacote e SHA-256 na Etapa 3). |
| Atualizado | `.env.example` | Adicionados placeholders não secretos `ARKA_PUBLIC_ORIGIN` e `ARKA_STAGE3_*` (`DEP-17`). |
| Criado | `tests/stage2b/03-ssr-seo-sitemap-robots.test.ts` | Suíte automatizada de 8 cenários validando SSR `verified`/`pending`/`rejected`/deletada, `generateMetadata()`, `JSON-LD`, `sitemap.ts`, `robots.ts`, middleware `403`/`404`, API `403`, `/.well-known/*` e separação física Estrutura `1A`. |

---

## 2. Conformidade `D2B-02`, `ADR-004` e Estrutura `1A` (`D2B-01`)

### 2.1 Comportamento SSR e SEO de `/igrejas/[slug]/page.tsx`
| Estado da Igreja | Comportamento SSR | `robots` (`generateMetadata`) | Conteúdos / Dados | `sitemap.xml` / Diretório | JSON-LD `Schema.org/Church` |
|---|---|---|---|---|---|
| **`verified`** (`deleted_at IS NULL`) | Renderização `200` completa | `index, follow` + `canonical` + OG/Twitter | Dados públicos seguros e `church_contents` publicados (não-vídeo), zero contagens `ADR-004`, zero botão QR (reservado ao B5) | **Incluída** | **Emitido** (zero métricas/PII) |
| **`pending`** (`deleted_at IS NULL`) | Renderização `200` mínima com aviso institucional transparente | `noindex, nofollow` (sem `canonical` público) | **Somente** `name`, `@slug` e aviso de verificação; **ZERO** bio/horários/contatos, **ZERO** `church_contents`, **ZERO** QR | **Excluída** | **Não emitido** |
| **`rejected`**, deletada (`deleted_at IS NOT NULL`), inexistente ou slug inválido | `notFound()` (`NEXT_HTTP_ERROR_FALLBACK;404`) | `noindex, nofollow` | **Zero vazamento** (nem título nem existência exposta) | **Excluída** | **Não emitido** |

### 2.2 Separação Física (`apps/web-public/` × `apps/admin-web/`)
- `apps/web-public/` possui `package.json`, `next.config.ts`, `tsconfig.json`, `middleware.ts`, `layout.tsx` e `api/[...path]/route.ts` próprios.
- Nenhuma rota de `apps/web-public/` importa componentes de `apps/admin-web/`, `src/App.tsx`, `handleStage2AdminRequest` ou `asServiceRole`.
- Tentativas em `/soberano*`, `/api/sovereign/*`, `/admin*`, `/api/admin/*` e `/financial*` são bloqueadas com **`403`** tanto no `middleware.ts` quanto no despachante `/api/[...path]/route.ts`.

---

## 3. Evidências Executáveis e Limitações do Ambiente

### 3.1 Classificação Honesta das Verificações (`2026-12-08T14:30:35Z–14:32:55Z`)

| Verificação | Escopo Real Executado | Resultado Observado | Status |
|---|---|---|---|
| `npm run test:stage1` | 7 arquivos em `tests/stage1/` (`PGlite` real) | **35 aprovados · 0 falhos · 0 ignorados** (`32.13s`) | **APROVADO** |
| `npm run test:stage2` | 3 arquivos em `tests/stage2/` (`PGlite` + TOTP + Next admin middleware) | **12 aprovados · 0 falhos · 0 ignorados** (`13.95s`) | **APROVADO** |
| `npm run test:stage2b` | 3 arquivos em `tests/stage2b/` (`B1`, `B2` e `B3 SSR/SEO`) | **21 aprovados · 0 falhos · 0 ignorados** (`12.49s`) | **APROVADO** |
| `npm run test:all` | Todos os 13 arquivos (`stage1` + `stage2` + `stage2b`) | **68 aprovados · 0 falhos · 0 ignorados** (`57.91s`) | **APROVADO** |
| `npm --prefix apps/web-public run typegen && lint` | `next typegen` + `tsc --noEmit -p tsconfig.json` em `apps/web-public` | **0 erros** (route types gerados com sucesso) | **APROVADO** |
| `npm --prefix apps/admin-web run typegen && lint` | `next typegen` + `tsc --noEmit -p tsconfig.json` em `apps/admin-web` | **0 erros** (route types gerados com sucesso) | **APROVADO** |
| `npm run lint` (`tsc --noEmit` raiz) | Checagem TypeScript global do repositório | **0 erros** | **APROVADO** |
| `npm run build` (`vite build`) | Empacotamento Vite do applet raiz | **Build succeeded — 0 erros** | **APROVADO** |
| `deno test` (Edge Functions reais) | `tests/deno/edge_functions_real_deno.test.ts` | **`which deno` → `DENO_NOT_INSTALLED`** | **NÃO EXECUTADO NO SANDBOX** |
| Sincronização Git / GitHub (`claudiorobertomelo08-blip/arca-ex`) | Repositório `.git` local e CLI GitHub | **`NO_GIT_REPO_IN_SANDBOX`** (container isolado sem `.git` nem credenciais) | **PENDENTE DE SINCRONIZAÇÃO EXTERNA** |

### 3.2 Situação de Git/GitHub (Declaração Estrita)
- O container isolado de execução **não possui diretório `.git` nem autenticação GitHub**.
- Portanto, nenhum hash de commit ou push remoto foi executado ou simulado por este ambiente.
- Todos os arquivos do Bloco B3 residem integralmente no workspace local para inspeção, sincronização e commit externo no repositório `claudiorobertomelo08-blip/arca-ex`, devendo aguardar auditoria independente e autorização expressa do fundador antes de iniciar o **Bloco B4**.
