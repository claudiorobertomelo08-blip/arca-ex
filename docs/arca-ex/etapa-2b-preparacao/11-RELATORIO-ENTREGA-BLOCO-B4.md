# ARKA EX — Relatório de Entrega do Bloco B4 (Auth Consumidor, Convergência 1:1, OBS-38, Preservação de Origem e Anti-Open-Redirect)

**Data de conclusão da etapa isolada:** 2026-12-09  
**Escopo autorizado pelo fundador:** Implementação do **Bloco B4** em ambiente isolado de desenvolvimento (`claudiorobertomelo08-blip/arca-ex`), com base na autorização registrada em `10-TRANSICAO-B3-PARA-B4.md` e após o commit `3e9f579b99d3cadf31a3339703d8295ea0ffdccc`.  
**Regra de evidência e honestidade técnica:** Este relatório separa rigorosamente o que foi executado localmente no ambiente isolado (PGlite + Vitest + TypeScript/Next.js) do que permanece pendente de infraestrutura externa ou blocos posteriores (**B5, B6, B7**).

---

## 1. Resumo Executivo

1. **Auth Consumidor unificado (`src/server/stage2b/authConsumerAdapter.ts`):**
   - Contrato tipado `AuthConsumerAdapter` com implementação **produção GoTrue** (`SupabaseGoTrueAuthConsumerAdapter`, via variáveis de ambiente sem segredos hardcoded e com falha segura `503 SUPABASE_GOTRUE_NOT_CONFIGURED` quando não configurada) e implementação **sandbox isolado** (`IsolatedPgliteAuthConsumerAdapter`, operando sobre `PGlite` + triggers `000200` + `auth.stage2_credentials`).
   - Suporte a cadastro e login por **e-mail e senha** (com verificação em duas etapas opcional no sandbox), autenticação **Google OAuth em modo sandbox** (bloqueando e-mails não verificados com `403 UNVERIFIED_OAUTH_EMAIL_BLOCKED`), recuperação de conta respeitando **OBS-38**, convergência **1:1 em `public.accounts (person_ref)`**, e emissão de JWT com **`capability: 'web_consumer'`** e **`aud: 'arka_web_consumer'`**.
2. **Preservação segura de origem (`ark_origin_ctx`) e Anti-Open-Redirect:**
   - Selagem criptográfica AES-256-GCM com `ARKA_AUTH_STATE_SECRET` (reaproveitando `sealInviteStateEnvelope` / `verifyAndUnsealInviteStateEnvelope` e `InviteStateNonceStore`), cookie `HttpOnly; SameSite=Lax; Path=/` (`Secure` quando HTTPS/produção) e falha fechada (`503`) se segredos obrigatórios estiverem ausentes ou fracos.
   - Validação estrita do destino contra `public.churches` (`deleted_at IS NULL`, rejeição obrigatória de igrejas `rejected` ou deletadas — inclusive contra TOCTOU entre selagem e `/auth/callback`), além de bloqueio integral de `https://`, `http://`, `//evil.test`, `javascript:`, `@`, `\`, `..`, rotas administrativas/soberanas e códigos brutos (`?c=`, `?inviteCode=`).
   - Ponte segura para prova criptográfica de convite (`ark_invite_ctx` -> `ark_origin_ctx`) mantendo a prova selada exclusivamente em cookie `HttpOnly`, **sem nunca expor código bruto ou hash na URL, query string, erros ou logs** e **sem nunca criar `public.church_memberships` silenciosamente** durante login, signup, OAuth ou callback.
3. **Páginas reais de produto em `apps/web-public/`:**
   - `/entrar` (`apps/web-public/src/app/entrar/page.tsx`)
   - `/cadastro` (`apps/web-public/src/app/cadastro/page.tsx`)
   - `/recuperar-acesso` (`apps/web-public/src/app/recuperar-acesso/page.tsx`)
   - `/auth/callback` (`apps/web-public/src/app/auth/callback/route.ts`)
   - Cliente interativo acessível (`apps/web-public/src/components/auth/ConsumerAuthClient.tsx`) alinhado ao tema editorial do portal público, zero scripts/trackers externos, zero armazenamento de tokens em `localStorage`, e headers `Referrer-Policy: no-referrer`, `Cache-Control: no-store` e `X-Robots-Tag: noindex, nofollow`.

---

## 2. Arquivos Criados e Alterados no Bloco B4

| Arquivo | Tipo | Finalidade no Bloco B4 |
| --- | --- | --- |
| `src/types/stage2b.ts` | Alterado | Tipos de contrato para auth consumidor (`ConsumerAuthResult`, `OriginValidationResult`, inputs). |
| `supabase/functions/_shared/security.ts` | Alterado | Inclusão de `ark_origin_ctx`, `ark_consumer_session`, `oauth_state`, `code_verifier`, `signup_token`, `sandbox_verify` em `FORBIDDEN_AUDIT_KEY_PATTERN`. |
| `src/server/stage2b/authConsumerAdapter.ts` | Criado | Adaptadores `IsolatedPgliteAuthConsumerAdapter` + `SupabaseGoTrueAuthConsumerAdapter`, validação anti-Open-Redirect e selagem/consumo de `ark_origin_ctx`. |
| `src/server/stage2b/publicQueries.ts` | Alterado | Exportação de `getPublicStage2bDb` para reuso nos handlers e páginas B4 respeitando resolver de teste. |
| `src/server/stage2b/router.ts` | Alterado | Endpoints `/api/auth/consumer/{origin,session,signup,login,oauth,recover,logout,callback}` + `handleConsumerAuthCallbackRequest` com rate limit, CSRF e headers de segurança. |
| `server.ts` | Alterado | Roteamento de `/api/auth/consumer/*` para `handleStage2bRequest` e suporte a múltiplos headers `Set-Cookie` via `getSetCookie()`. |
| `supabase/config.toml` | Alterado | Configuração de `additional_redirect_urls` (`DEP-06` / `D2B-01`) apontando para `/auth/callback` local e público. |
| `.env.example` | Alterado | Placeholder não-secreto `ARKA_PUBLIC_CALLBACK_URL="http://localhost:3000/auth/callback"`. |
| `apps/web-public/src/app/api/[...path]/route.ts` | Alterado | Uso compartilhado de `getPublicStage2bDb()` e `getSharedStage2bNonceStore()`. |
| `apps/web-public/src/lib/authOriginServer.ts` | Criado | Sanitização e validação server-side de `?origin=` nas páginas SSR `/entrar` e `/cadastro`. |
| `apps/web-public/src/components/auth/ConsumerAuthClient.tsx` | Criado | Formulários client-side acessíveis de login, cadastro, OAuth Google sandbox e recuperação `OBS-38`. |
| `apps/web-public/src/app/entrar/page.tsx` | Criado | Página SSR `/entrar` com `noindex, nofollow` e contexto de origem validado. |
| `apps/web-public/src/app/cadastro/page.tsx` | Criado | Página SSR `/cadastro` com `noindex, nofollow` e preservação segura de origem. |
| `apps/web-public/src/app/recuperar-acesso/page.tsx` | Criado | Página SSR `/recuperar-acesso` com orientação transparente sobre `OBS-38`. |
| `apps/web-public/src/app/auth/callback/route.ts` | Criado | Route Handler `/auth/callback` consumindo `ark_origin_ctx` em uso único e bloqueando Open Redirect. |
| `apps/web-public/src/app/layout.tsx` | Alterado | Links discretos de navegação para `/entrar` e `/cadastro`. |
| `apps/web-public/src/app/igrejas/[slug]/page.tsx` | Alterado | Link contextual `/entrar?origin=/igrejas/<slug>` apenas em igrejas verificadas (sem elementos de QR/B5). |
| `tests/stage2b/03-ssr-seo-sitemap-robots.test.ts` | Alterado | Atualização das linhas 370-374 para permitir rotas autorizadas do B4 mantendo bloqueio estrito contra B5/B6/B7. |
| `tests/stage2b/04-auth-origin-and-open-redirect.test.ts` | Criado | Suíte obrigatória cobrindo auth consumidor, convergência 1:1, `OBS-38`, `ark_origin_ctx`, anti-Open-Redirect, headers, rate limit e contrato GoTrue. |

---

## 3. Verificação das Garantias Críticas (Provas e Controles)

### 3.1. Ausência de criação silenciosa de membresia (`public.church_memberships`)
- **Mecanismo:** Nenhum fluxo de `signupWithEmail`, `confirmEmailVerification`, `loginWithEmail`, `authenticateWithGoogleOAuth`, `/api/auth/consumer/*` ou `/auth/callback` insere ou ativa linhas em `public.church_memberships`.
- **Comprovação automatizada (`04-auth-origin-and-open-redirect.test.ts`):** Os testes consultam `SELECT count(*)::int FROM public.church_memberships WHERE account_id = $1` após cadastro, verificação de e-mail, login, OAuth e conclusão de `/auth/callback` (incluindo origem de convite `/i/:churchId`), confirmando **`0` vínculos criados**.

### 3.2. Política `OBS-38` e convergência `1:1` em `public.accounts (person_ref)`
- **Convergência:** Usuário cadastrado por `email` que autentica posteriormente via Google OAuth (e-mail verificado) converge para o **mesmo `accounts.id`** e **mesmo `person_ref` imutável**, atualizando `auth_providers` para `['email', 'google']` via triggers da migration `000200`.
- **OBS-38:** Contas `google`-only são impedidas de criar ou redefinir senha local paralela tanto no endpoint `/api/auth/consumer/recover` (usando `public.can_use_local_password_recovery(id)` e emitindo resposta genérica `202` anti-enumeração com log sanitizado `auth_recovery_google_only_blocked_parallel_password`) quanto no `/api/auth/consumer/signup` e `/api/auth/consumer/login`.

### 3.3. Proteção contra Open Redirect e integridade de `ark_origin_ctx`
- **Bloqueios testados:** `https://evil.test`, `http://evil.test`, `//evil.test/phish`, `javascript:alert(1)`, `/\evil.test`, `/igrejas/foo@evil.test`, `/igrejas/../../admin`, `/admin/users`, `/soberano/igrejas`, slugs `rejected`, `deleted_at IS NOT NULL`, inexistentes e parâmetros brutos (`?c=`, `?inviteCode=`).
- **Anti-replay e TOCTOU:** `InviteStateNonceStore` consome o `nonce` de `ark_origin_ctx` em uso único em `/auth/callback`, limpa o cookie (`Max-Age=0`) e revalida o status da igreja no PostgreSQL no momento do callback (redirecionando com segurança para `/` se a igreja tiver sido rejeitada após a selagem).

### 3.4. Preservação estrita de escopo (zero migrations e zero antecipação B5/B6/B7)
- As migrations permanecem **estritamente `20261206000100` até `20261206001400`** (nenhuma migration criada ou alterada no B4).
- **Não implementados (fora do escopo B4):** `/i/[churchId]`, `/convite/[inviteRef]`, geração de QR SVG/PNG (`qrcode`), conexão de `inviteFragment.ts` à UI (**B5**); `/minha-conta` e `/igreja/[churchId]` (**B6**); `sw.js`, `manifest.ts` e `offline.html` (**B7**).
- Nenhum arquivo de `apps/admin-web/` ou rotas soberanas foi alterado.

---

## 4. Resultados Executados e Limitações Declaradas

### Nível A — Executado neste workspace local isolado
- `npm run test:stage2b`: **6/6 arquivos, 33/33 testes aprovados** (inclui `04-auth-origin-and-open-redirect.test.ts` 5/5 e `03-ssr-seo-sitemap-robots.test.ts` 8/8).
- `npm run test:all`: **16/16 arquivos, 80/80 testes aprovados** (`tests/stage1/`, `tests/stage2/`, `tests/stage2b/`).
- `npm --prefix apps/web-public run typegen && lint && build`: executado e validado sem erros após geração das rotas `/entrar`, `/cadastro`, `/recuperar-acesso` e `/auth/callback`.
- `npm --prefix apps/admin-web run typegen && lint`: sem erros (`apps/admin-web` preservado).
- `compile_applet` e `lint_applet`: verificados no encerramento da entrega.

### Nível B — Pendente de ambiente externo (não executado nesta rodada isolada)
- **GoTrue real remoto (Supabase Auth Cloud):** `SupabaseGoTrueAuthConsumerAdapter` teve contrato validado via mock unitário sem chamadas externas; não houve autenticação real contra projeto Supabase remoto nem fluxo Google OAuth com credenciais reais.
- **Limitação arquitetural conhecida (`InviteStateNonceStore`):** A loja de nonces anti-replay em memória (`src/server/stage2b/router.ts` / `supabase/functions/_shared/security.ts`) garante uso único **em instância única**. Antes de escalar horizontalmente em múltiplas réplicas ou Edge/Serverless em produção, exige substituição por store distribuído atômico (Redis `SET NX PX` ou tabela PostgreSQL com `ON CONFLICT DO NOTHING`).
- **CI remoto, runtime Deno real e HTTP E2E contra `next start` em processo externo:** permanecem pendentes de validação em esteira externa antes de produção.
