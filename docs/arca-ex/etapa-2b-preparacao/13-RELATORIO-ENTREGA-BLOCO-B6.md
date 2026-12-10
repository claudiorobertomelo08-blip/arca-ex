# ARKA EX — Relatório de Entrega e Verificação Isolada do Bloco B6 (PWA Zero-Vazamento, Hub Minha Conta, Contexto ADR-002 e Gestão da Igreja)

**Status do Bloco B6:** **CONSTRUÇÃO ISOLADA DO BLOCO B6 CONCLUÍDA (com ressalvas de validação externa mantidas)** — *este encerramento da construção isolada NÃO declara o produto pronto para produção nem equivale à aprovação de deploy.*  
**Protocolo de Governança:** Gemini constrói, testa e documenta · ChatGPT revisa e orienta · GitHub registra · O fundador decide.  
**Repositório oficial:** `claudiorobertomelo08-blip/arca-ex`  
**Base sincronizada anterior:** Commit **`8e296689157dc760f8015f10ae6b369b9a5f67a1`** (`8e29668` — consolidação do Bloco B5).  
**Rastreabilidade de publicação:** As correções pós-B5 (decisão temporária de origem QR `https://arkaex.com.br` + proteção contra manipulação de origem) e todos os arquivos do **Bloco B6** encontram-se **neste workspace isolado para revisão e sincronização manual pelo fundador** (não há alegação de commit ou push externo).

---

## 1. Decisão Aplicada Pós-B5 sobre Origem dos QR Codes

Conforme diretriz expressa do fundador após o commit `8e296689157dc760f8015f10ae6b369b9a5f67a1`:
- **`src/server/stage2b/qrGenerator.ts`:** mantido temporariamente `TEMPORARY_CANONICAL_QR_ORIGIN = 'https://arkaex.com.br'` como endereço canônico dos QR Codes, removendo prefixo `admin.` quando presente e rejeitando origens externas arbitrárias (`assertTrustedPublicOriginCandidateForQr`).
- **`src/server/shared/churchManagementHandlers.ts`:** validação explícita de `body.publicOrigin` **antes** da mutação em banco em `/invites/activate`, `/invites/rotate` e `/invites/qr`, retornando **`403 FORBIDDEN_QR_ORIGIN_MANIPULATION`** caso uma origem externa maliciosa seja informada, sem criar nem rotacionar convite no PostgreSQL.

---

## 2. Escopo Efetivamente Construído no Bloco B6

### 2.1. Fundação PWA e Service Worker Zero-Vazamento (`apps/web-public`)
- **`apps/web-public/src/app/manifest.ts`:** manifesto Next.js (`/manifest.webmanifest`) com `id: '/'`, `short_name: 'ARKA EX'`, `start_url: '/'`, `scope: '/'`, `display: 'standalone'` e ícones locais `192x192`, `512x512` e `512x512` (`maskable`).
- **Ícones PNG lossless e SVG locais:** `public/icon.svg`, `public/apple-touch-icon.png` (`180×180`), `public/icons/pwa-192x192.png`, `public/icons/pwa-512x512.png` e `public/icons/pwa-maskable-512x512.png`.
- **`apps/web-public/public/offline.html`:** página estática offline sem dados pessoais nem tokens de sessão.
- **`apps/web-public/public/sw.js`:** política estrita de whitelist para estáticos (`/_next/static/`, `/icons/`, `/icon.svg`, `/apple-touch-icon.png`, `/offline.html`, `/manifest.webmanifest`) e **`NetworkOnly` obrigatório** para `/api/`, `/entrar`, `/cadastro`, `/recuperar-acesso`, `/auth/`, `/i/`, `/convite/`, `/igreja/`, `/minha-conta`, `/soberano`, `/sovereign`, `/admin`, `/financial`, cabeçalho `Authorization`, requisições `RSC`/`_rsc`, URLs com `#c=` e métodos não-`GET`, além de expurgo imediato de caches via mensagem `ARKA_PURGE_CACHES`.
- **`apps/web-public/src/components/pwa/PwaRuntimeBar.tsx` e `apps/web-public/src/app/layout.tsx`:** registro do `/sw.js`, captura de `beforeinstallprompt` + instrução iOS, indicador offline, link para `/minha-conta` e helper `purgePwaClientSessionCaches()` acionado em todo logout.
- **`apps/web-public/src/middleware.ts`:** headers `Cache-Control: no-store`, `Referrer-Policy: no-referrer` e `X-Robots-Tag: noindex, nofollow` estendidos a `/minha-conta` e `/api/consumer*`.

### 2.2. APIs de Consumo (`mobile` & `web_consumer`) e Contexto em Tempo Real (`ADR-002`)
- **`supabase/functions/_shared/security.ts`:** política de rate limit `consumer_actions` (`60 req/min`).
- **`src/server/stage2b/consumerHubHandlers.ts` e `src/server/stage2b/router.ts`:**
  - `GET /api/consumer/account-hub`: retorna vínculos, igrejas seguidas (zero contagens `ADR-004`), diretório verificado, conteúdos e orações do contexto ativo com checagem em tempo real (`has_active_church_membership`) retornando **`403 FORBIDDEN_CHURCH_CONTEXT_OR_REVOKED`** imediatamente após revogação, respeitando `authorize_14_links` para sinalizar elegibilidade ao painel de gestão e isolando `pastoral_only` por RLS.
  - `POST /api/consumer/follows` & `DELETE /api/consumer/follows/:churchId`: seguir/deixar de seguir apenas igrejas `verified` (respeitando grants `SELECT, INSERT, DELETE` em `public.follows` sem `UPDATE` e zero contadores públicos).
  - `POST /api/consumer/churches/:churchId/prayers`: submissão de pedido de oração estritamente condicionada a vínculo `active` (`OBS-03` / `OBS-36` — `403 OBS03_ACTIVE_MEMBERSHIP_REQUIRED_FOR_PRAYER` para meros seguidores).
  - `POST /api/consumer/churches/:churchId/leave`: saída limpa do membro definindo `status = 'ended_by_user'`.
  - Proteção CSRF (`Origin` contra `Host`/`url.host`) em mutações baseadas em cookie (`403 FORBIDDEN_ORIGIN_MISMATCH`).

### 2.3. Superfícies PWA Autenticadas (`apps/web-public`)
- **`/minha-conta` (`src/app/minha-conta/page.tsx` + `src/components/consumer/MinhaContaClient.tsx`):** hub do fiel com troca de contexto `ADR-002` em tempo real, seguir/deixar de seguir igrejas verificadas, envio/leitura de pedidos de oração, saída limpa, atalho direto para `/igreja/[churchId]` quando autorizado nos `14 elos` e botão de logout com expurgo de cache PWA.
- **`/igreja/[churchId]` (`src/app/igreja/[churchId]/page.tsx` + `src/components/church/ChurchPwaManagementClient.tsx`):** painel mobile/web completo de gestão da própria igreja via `web_consumer` (`/api/churches/:churchId/*`, `p_context_church_id` e `14 elos`), cobrindo Dados Públicos, Membros/Aprovações + Revogação `ADR-002`, Governança `14 elos`, Conteúdos exclusivamente não-vídeo (`notice`/`text`/`photo`/`gallery`), Caixa de Oração e `<ChurchQrInviteManager />`, sem controles soberanos e sem métricas `ADR-004`.

---

## 3. Verificação Executada no Ambiente Isolado

- **`npm run test:all`:** **18/18 arquivos aprovados, 94/94 testes aprovados** (incluindo `tests/stage2b/06-pwa-cache-isolation-and-church-mgmt.test.ts` e o teste endurecido em `05-qr-invite-e2e-and-security.test.ts` + atualização de guarda em `03-ssr-seo-sitemap-robots.test.ts`).
- **Typecheck e build Vite (`npm run lint && npm run build`):** `tsc --noEmit` e `vite build` aprovados sem erros.
- **Sub-aplicações Next.js (`apps/web-public` e `apps/admin-web`):** `next typegen`, `tsc --noEmit` e `NODE_ENV=production npx next build` aprovados com saída `0` e geração das novas rotas `/manifest.webmanifest`, `/minha-conta` e `/igreja/[churchId]`.
- **Integridade preservada:** `supabase/migrations/20261206000100..001400` inalteradas; Bloco `B7` ainda não iniciado.

---

## 4. Limitações Mantidas Abertas Antes de Produção

1. `Stage2Db` permanece em `PGlite` isolado em testes/desenvolvimento (sem conexão PostgreSQL remota nem execução contra Supabase Cloud).
2. Runtime `deno` ausente neste container para validação direta das Edge Functions fora da suíte Vitest; sem navegador E2E real ou GitHub Actions CI nesta execução.
3. `InviteStateNonceStore` em memória (`Map`) ainda requer store distribuído antes de produção multi-instância.
