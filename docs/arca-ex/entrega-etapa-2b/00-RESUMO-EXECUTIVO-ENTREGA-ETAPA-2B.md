# ARKA EX — Entrega da Etapa 2B: Fundação Web Pública, SEO, Convites QR, PWA e Paridade Consumidor

**Data da conclusão técnica no ambiente isolado:** 10/12/2026  
**Etapa:** Etapa 2B — Fundação Pública Web, SEO, Convites por QR Code, Autenticação Consumidor, PWA Zero-Vazamento e Paridade `mobile` × `web_consumer`  
**Repositório oficial:** `claudiorobertomelo08-blip/arca-ex`  
**Escopo cumprido:** 100% aderente à arquitetura da Etapa 2B (`D2B-01..D2B-09`, `ADR-001 Rev.1`, `ADR-002 Rev.1`, `ADR-003`, `ADR-004`, `OBS-10`, `OBS-38`, Cadeia de 14 Elos) e zero antecipação das Etapas 3, 4 (`video`/Bunny), 5 ou Categorias B/C/E.

> **Declaração explícita de estágio (sem mascaramento de ambiente):**  
> Toda a Etapa 2B (`B1`..`B7`) foi construída e validada sobre o **adaptador isolado `PGlite` (`Stage2Db`)** e **`ARKA_CONSUMER_AUTH_MODE="isolated_pglite"`** para execução local/testes. Em produção, `createAuthConsumerAdapter()` exige `supabase_gotrue` (retornando `503` fail-closed caso GoTrue não esteja configurado, nunca fazendo fallback para `PGlite`). **Não houve deploy, conexão com Supabase Cloud, envio SMTP ou validação OAuth externa.**

---

## 1. Resumo da Construção por Bloco (`B1`..`B7`)

1. **Bloco `B1` — Endurecimento SQL Aditivo, Projeção Pública e Convites (`001100`..`001400`):**
   - Quatro migrações aditivas (`20261206001100`..`20261206001400`) mantendo intactas as 10 migrações originais (`000100`..`001000`).
   - Projeção estrita para `ROLE anon` (`public_churches_directory_view`, `public_churches_sitemap_view`, restrição `verified` em `public.churches` e `public.church_contents`, zero exposição de igrejas `rejected` ou conteúdos de igreja `pending`/`rejected`).
   - Tabela `public.church_invites` (`FORCE RLS`, `invite_code_hash`, `token_prefix`, trava `D2B-07` somente para `verified`), rastreabilidade em `church_memberships` sem texto puro e RPCs `SECURITY DEFINER` (`resolve_public_church_invite`, `accept_church_invite`, `request_church_membership`, `manage_church_invite`).
2. **Bloco `B2` — Capability `web_consumer` & Paridade Institucional (`D2B-03`/`D2B-05`):**
   - `supabase/functions/_shared/security.ts` atualizado com `'web_consumer'` (`arka_web_consumer`), classe `church_management` para `mobile` / `web_consumer` / `web_admin` subordinada aos `14 elos` + `p_context_church_id` no Postgres, e bloqueio absoluto (`403`) de `mobile`/`web_consumer` em rotas `web_admin`/`sovereign`/`financial`.
   - Handlers compartilhados extraídos em [`src/server/shared/churchManagementHandlers.ts`](../../../src/server/shared/churchManagementHandlers.ts).
3. **Bloco `B3` — Aplicação Pública Separada (`apps/web-public`, Next.js 16) & SEO:**
   - Separação física (`Estrutura 1A`) em [`apps/web-public/`](../../../apps/web-public/) com `middleware.ts` bloqueando rotas soberanas (`403`) e módulos fora do escopo (`404`).
   - `/igrejas/[slug]`, `/`, `sitemap.ts` (`verified` only), `robots.ts` (sem `Disallow: /igrejas`), `JSON-LD Schema.org/Church` (zero `ADR-004` e zero PII) e preparação condicional `/.well-known/*` para Etapa 3.
4. **Bloco `B4` — Autenticação Consumidor, Origem Selada e Anti-Open-Redirect:**
   - [`src/server/stage2b/authConsumerAdapter.ts`](../../../src/server/stage2b/authConsumerAdapter.ts) com separação obrigatória entre `supabase_gotrue` (produção fail-closed `503` se ausente) e `isolated_pglite` (dev/testes apenas), convergência `1:1` em `public.accounts (person_ref)` e regra `OBS-38`.
   - Páginas `/entrar`, `/cadastro`, `/recuperar-acesso` e `/auth/callback` com selagem criptográfica `ark_origin_ctx` (`HttpOnly`, anti-Open-Redirect, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`).
5. **Bloco `B5` — Experiência QR Code, Confirmação Expressa e Gerador Local `SVG`/`PNG`:**
   - [`src/server/stage2b/qrGenerator.ts`](../../../src/server/stage2b/qrGenerator.ts) gerando `SVG` e `PNG 1024×1024` localmente via `qrcode`, com origem canônica temporária aprovada **`https://arkaex.com.br`** sob validação estrita HTTPS e bloqueio de downgrade HTTP / spoofing de `Host` (`403 FORBIDDEN_QR_ORIGIN_MANIPULATION`).
   - Páginas `/i/[churchId]` e `/convite/[inviteRef]` (extração client-side do fragmento `#c=`, remoção via `history.replaceState`, confirmação expressa `Fluxo 6A`, fallback `Fluxo 6B`) e painel de gestão QR com download/pausa/reativação/rotação/revogação.
6. **Bloco `B6` — PWA Zero-Vazamento, Hub `/minha-conta` e Gestão `/igreja/[churchId]`:**
   - `manifest.webmanifest`, ícones locais lossless, `offline.html` e [`apps/web-public/public/sw.js`](../../../apps/web-public/public/sw.js) em whitelist estática (`NetworkOnly` para `/api/*`, auth, convites, gestão e `_rsc`), expurgando exclusivamente caches `arka-ex-*` no `activate`, `ARKA_PURGE_CACHES` e logout.
   - `/minha-conta` (contexto `ADR-002` em tempo real, seguir/deixar de seguir, orações com `OBS-03`) e `/igreja/[churchId]` (gestão institucional completa no PWA sem controles soberanos).
7. **Bloco `B7` — Hardening Final, Verificação dos 8 Critérios Globais e Documentação de Transição:**
   - Suíte integrada [`tests/stage2b/07-b7-final-hardening-and-acceptance.test.ts`](../../../tests/stage2b/07-b7-final-hardening-and-acceptance.test.ts) aprovando todos os **8 Critérios Obrigatórios** e auditoria completa de escopo negativo e imutabilidade das entregas anteriores (`entrega-etapa-1/` e `entrega-etapa-2/`).

---

## 2. Resultado Consolidado da Verificação Local

- **`npm run test:all`:** **19/19 arquivos, 99/99 testes aprovados** (Etapas 1, 2 e 2B completas).
- **`npm run lint` (`tsc --noEmit`) & `npm run build` (`vite build`):** saída `0`.
- **Sub-aplicações Next.js 16 (`apps/web-public` e `apps/admin-web`):** `next typegen`, `tsc --noEmit` e `next build` aprovados com saída `0`.

---

## 3. Documentos da Entrega da Etapa 2B

- [`00-RESUMO-EXECUTIVO-ENTREGA-ETAPA-2B.md`](./00-RESUMO-EXECUTIVO-ENTREGA-ETAPA-2B.md)
- [`01-EXECUCAO-LIMITACOES-E-TRANSICAO-EXTERNA.md`](./01-EXECUCAO-LIMITACOES-E-TRANSICAO-EXTERNA.md)
- Relatórios por bloco em [`../etapa-2b-preparacao/`](../etapa-2b-preparacao/04-PLANO-IMPLEMENTACAO-E-ACEITE-E2B.md) (documentos `08` a `14`).
