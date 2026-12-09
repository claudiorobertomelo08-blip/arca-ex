# ARKA EX — Relatório Consolidado de Entrega e Fechamento Isolado do Bloco B4 (Auth Consumidor, PKCE/GoTrue, Convergência 1:1, OBS-38, Origem & Anti-Open-Redirect)

**Status do Bloco B4:** **CONSTRUÇÃO ISOLADA DO BLOCO B4 CONCLUÍDA (com ressalvas de validação externa mantidas)** — *este encerramento da construção isolada NÃO declara o produto pronto para produção nem equivale à aprovação de deploy.*  
**Protocolo de Governança:** Gemini constrói, testa e documenta · ChatGPT revisa e orienta · GitHub registra · O fundador decide.  
**Repositório oficial:** `claudiorobertomelo08-blip/arca-ex`  
**Base auditada:** Commit **`f8b22df895cc00f33339c4407fad30f02783be86`** (`f8b22df` — revisão direta do ChatGPT confirmando que os achados P0 identificados no commit anterior `2990f9193c0c3f0a38e83a4bec5ed94e2fc79dce` foram corrigidos no código).  
**Escopo autorizado pelo fundador:** Conclusão do **Bloco B4** em ambiente isolado de desenvolvimento (**sem** avançar para B5, B6 ou B7, **sem** criar ou alterar migrations `000100..001400`, **sem** acesso ao Supabase/PostgreSQL remoto e **sem** deploy).  
**Rastreabilidade de publicação:** As correções P0 de código, configuração e suíte de testes do Bloco B4 encontram-se **publicadas no repositório oficial pelo commit `f8b22df895cc00f33339c4407fad30f02783be86` (`f8b22df`)**; esta consolidação documental final é entregue no workspace isolado para conferência e sincronização manual pelo fundador.

---

## 1. Achados P0 da Revisão Anterior (`2990f91`) e Respectivas Correções Publicadas em `f8b22df`

| Código | Achado P0 na Revisão de `2990f91` | Correção Implementada e Auditada em `f8b22df` |
|---|---|---|
| **P0-1** | `createAuthConsumerAdapter()` selecionava `IsolatedPgliteAuthConsumerAdapter` sempre que `preferRemoteGoTrue` não era explicitamente verdadeiro, e os entrypoints não impunham seleção explícita por ambiente, permitindo fallback implícito para sandbox. | Criado `resolveConsumerAuthRuntime()` aplicado explicitamente em todos os entrypoints (`apps/web-public/src/app/api/[...path]/route.ts`, `apps/web-public/src/app/auth/callback/route.ts`, `server.ts`, `src/server/stage2b/router.ts`). Em `NODE_ENV=production`, o modo selecionado é sempre `supabase_gotrue`: tentativas de habilitar sandbox falham fechado com `503 SANDBOX_FORBIDDEN_IN_PRODUCTION` (inclusive no construtor do adapter PGlite) e ausência de GoTrue/segredos falha fechado com `503 SUPABASE_GOTRUE_NOT_CONFIGURED` ou `503 OAUTH_STATE_SECRET_NOT_CONFIGURED`. |
| **P0-2** | O fluxo Google OAuth aceitava payload com identidade declarada pelo cliente (`{ email, emailVerified, providerSubject }`) sem bloqueio estrito fora do sandbox. | Fora do sandbox isolado, `POST /api/auth/consumer/oauth` bloqueia com `403 SANDBOX_OAUTH_FORBIDDEN_OUTSIDE_SANDBOX` qualquer identidade declarada pelo navegador e implementa fluxo real GoTrue PKCE (`S256`) com cookie `HttpOnly` cifrado (`ark_oauth_state`) e troca `POST /auth/v1/token?grant_type=pkce` em `GET /auth/callback`. |
| **P0-3** | Necessidade de verificação criptográfica autoritativa de tokens externos GoTrue antes de qualquer convergência ou emissão de sessão interna isolada. | No callback GoTrue e login por e-mail, o servidor verifica assinatura/claims do token externo com `SUPABASE_JWT_SECRET`, confirma identidade em `GET /auth/v1/user` (bloqueando com `403` divergência de `sub`, e-mail não verificado ou provedor diferente de `google`), bloqueia contas `is_sovereign_admin`, realiza convergência 1:1 em `public.accounts (person_ref)` sem criar registro em `church_memberships`, e só então emite o cookie interno `ark_consumer_session` (`web_consumer`, `aud: arka_web_consumer`), com suporte a `ARKA_INTERNAL_JWT_SECRET` para separação criptográfica da chave externa. |
| **P0-4** | Superfície pública UI (`/entrar`, `/cadastro`) e `?sandbox_verify=` precisavam de bloqueio estrito por ambiente resolvido no servidor. | `getConsumerAuthUiRuntime()` expõe `sandboxModeEnabled` exclusivamente via servidor para `ConsumerAuthClient`. Fora do sandbox (`false`), o botão Google aciona PKCE real via servidor, a simulação é ocultada e `?sandbox_verify=` retorna `403 SANDBOX_VERIFY_FORBIDDEN_IN_PRODUCTION`; no sandbox (`true`), a UI exibe o aviso explícito `SIMULAÇÃO ISOLADA DE TESTES (NÃO É PRODUÇÃO)`. |
| **P0-5** | URL hardcoded `https://arkaex.org/auth/callback` em `supabase/config.toml` e `ARKA_PUBLIC_ORIGIN="https://arkaex.org"` em `.env.example` antes da definição do domínio oficial pelo fundador (`D2B-01`). | Removida a URL `https://arkaex.org/auth/callback` de `supabase/config.toml` e removida a origem hardcoded de `.env.example`, mantendo apenas desenvolvimento local e variáveis vazias/parametrizadas até decisão do fundador. |
| **P0-6** | Tratamento fail-closed de `OBS-38` no adapter GoTrue sem falso positivo de disparo de recuperação. | Pré-checagem `OBS-38` falha fechado (`503`) em erro de consulta; contas `google`-only nunca chamam `/auth/v1/recover` e retornam `202` anti-enumeração; contas `email` disparam `POST /auth/v1/recover` real e falhas de rede/HTTP `5xx` retornam `503 GOTRUE_RECOVERY_DISPATCH_FAILED` sem simular entrega bem-sucedida. |

---

## 2. Classificação Honesta do Estado Atual do B4

### 2.1. O que está efetivamente implementado no código (`f8b22df`)
- **Separação runtime e fail-closed (`resolveConsumerAuthRuntime` e `createAuthConsumerAdapter`):** seleção explícita entre `isolated_pglite` (exclusivo de desenvolvimento/testes) e `supabase_gotrue` (obrigatório em `production`), sem fallback silencioso em nenhum entrypoint.
- **PKCE (`S256`) + `ark_oauth_state` + verificação externa GoTrue + convergência 1:1:** início OAuth selado com AES-256-GCM (`ARKA_AUTH_STATE_SECRET`), consumo em uso único via `InviteStateNonceStore`, troca PKCE + validação `SUPABASE_JWT_SECRET` + `GET /auth/v1/user`, convergência 1:1 em `public.accounts (person_ref)` sem vínculo silencioso em `church_memberships`, e emissão isolada do cookie `ark_consumer_session` (`web_consumer`).
- **Isolamento de capacidades:** tokens externos do Supabase (`aud: authenticated`) não são aceitos diretamente como sessão interna; `web_consumer` recebe `403` em `/api/admin/*`, `/api/sovereign/*`, `/api/financial/*`; contas soberanas são bloqueadas na superfície pública.
- **Preservação de origem (`ark_origin_ctx`) e Anti-Open-Redirect:** cookie `HttpOnly; SameSite=Lax; Path=/` cifrado em AES-256-GCM, revalidação de `public.churches` no callback (contra TOCTOU), bloqueio de URLs externas, `//`, `javascript:`, parâmetros brutos de convite na URL e igrejas `rejected`/`deleted_at`.
- **Páginas `/entrar`, `/cadastro`, `/recuperar-acesso` (`OBS-38`) e `/auth/callback`** em `apps/web-public/`, com `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, `noindex, nofollow` e zero scripts externos.

### 2.2. O que permanece baseado em `PGlite` isolado e simulação local de sandbox
- **`Stage2Db` (`src/server/stage2/db.ts`) continua baseado em `PGlite` isolado:** toda a persistência usada pela camada Stage 2 / Stage 2B neste momento executa sobre PostgreSQL em memória/WASM (`PGlite`). **A conexão persistente com PostgreSQL remoto ainda precisa ser implementada e validada antes de qualquer implantação real.**
- `IsolatedPgliteAuthConsumerAdapter` opera exclusivamente fora de `production` (`NODE_ENV !== 'production'` e `ARKA_CONSUMER_AUTH_MODE !== 'supabase_gotrue'`), exercitando triggers da migration `000200` no `PGlite` local, `?sandbox_verify=` restrito ao sandbox e `requestRecovery` sem envio SMTP real (apenas registro sanitizado em auditoria e resposta `202`).
- Na UI (`ConsumerAuthClient.tsx`), o formulário de simulação Google só aparece quando `sandboxModeEnabled === true` no servidor, rotulado como `SIMULAÇÃO ISOLADA DE TESTES (NÃO É PRODUÇÃO)`.

### 2.3. O que está apenas preparado / validado via contrato local (não validado ponta a ponta)
- `SupabaseGoTrueAuthConsumerAdapter` implementa os contratos HTTP reais do GoTrue (`/auth/v1/signup`, `/auth/v1/token?grant_type=password`, `/auth/v1/authorize` PKCE, `/auth/v1/token?grant_type=pkce`, `/auth/v1/user`, `/auth/v1/recover` e pré-checagem `OBS-38`), porém esses fluxos foram verificados **apenas localmente com mocks HTTP de GoTrue em Vitest/Node**.
- **Não houve validação ponta a ponta com Supabase Cloud e Google OAuth reais**, nem disparo real de e-mails de confirmação ou recuperação via servidor SMTP real.

---

## 3. Inventário de Arquivos da Entrega do Bloco B4 (Publicados até `f8b22df`)

| Arquivo | Origem / Atualização | Finalidade Consolidada no B4 |
| --- | --- | --- |
| `supabase/functions/_shared/security.ts` | Atualizado (`f8b22df`) | `FORBIDDEN_AUDIT_KEY_PATTERN` ampliado (`ark_oauth_state`, `code_challenge`), `generatePkcePair`, `sealOAuthStateEnvelope`, `verifyAndUnsealOAuthStateEnvelope`, `verifyExternalSupabaseJwt`, validação estrita de `expectedSub` quando `boundSub` presente. |
| `src/types/stage2b.ts` | Atualizado (`f8b22df`) | Contratos de auth consumidor (`ConsumerAuthResult` incluindo `redirect_required`, `authorizeUrl`, `sealedOAuthStateToken`, `sandboxSimulation`). |
| `src/server/stage2/crypto.ts` | Atualizado (`f8b22df`) | Suporte opcional a `ARKA_INTERNAL_JWT_SECRET` separando assinatura de sessão interna de `SUPABASE_JWT_SECRET`. |
| `src/server/stage2b/authConsumerAdapter.ts` | Criado + Atualizado (`f8b22df`) | `resolveConsumerAuthRuntime()`, bloqueio de sandbox em produção, `SupabaseGoTrueAuthConsumerAdapter` (PKCE, troca, `/auth/v1/user`, convergência 1:1 `public.accounts`, `OBS-38` fail-closed) e `IsolatedPgliteAuthConsumerAdapter` restrito a dev/test. |
| `src/server/stage2b/authOrigin.ts` | Criado (`2990f91` / mantido em `f8b22df`) | Selagem/consumo de `ark_origin_ctx`, anti-open-redirect e reconstrução segura de destino a partir de `public.churches`. |
| `src/server/stage2b/router.ts` | Atualizado (`f8b22df`) | Roteamento `/api/auth/consumer/*` e `/auth/callback`, bloqueio de spoof Google OAuth fora do sandbox (`403`), bloqueio de `?sandbox_verify=` em prod/GoTrue (`403`) e validação de conta ativa não-soberana. |
| `apps/web-public/src/app/api/[...path]/route.ts`, `apps/web-public/src/app/auth/callback/route.ts`, `server.ts` | Atualizados (`f8b22df`) | Resolução explícita de modo via `resolveConsumerAuthRuntime()` com falha `503` se sandbox forçado em produção. |
| `apps/web-public/src/lib/authOriginServer.ts`, `src/app/entrar/page.tsx`, `cadastro/page.tsx`, `recuperar-acesso/page.tsx`, `src/components/auth/ConsumerAuthClient.tsx` | Criados + Atualizados (`f8b22df`) | Páginas públicas de autenticação sem scripts externos e gating server-side (`sandboxModeEnabled`) para PKCE real vs simulação isolada dev/test. |
| `supabase/config.toml` e `.env.example` | Atualizados (`f8b22df`) | Remoção de `https://arkaex.org` hardcoded; adição de `ARKA_CONSUMER_AUTH_MODE` e `ARKA_INTERNAL_JWT_SECRET`. |
| `tests/stage2b/04-auth-origin-and-open-redirect.test.ts` | Criado + Atualizado (`f8b22df`) | 8 testes em ambiente isolado cobrindo separação prod/sandbox, anti-spoof OAuth, PKCE/state, validação GoTrue e negativos, isolamento de token externo, `OBS-38`, anti-open-redirect, SSR prod vs sandbox e ausência de vínculo silencioso. |

---

## 4. Resultados Declarados no Ambiente Isolado (Sem Validação Externa Independente)

Todas as execuções abaixo ocorreram **exclusivamente no ambiente isolado de desenvolvimento** sobre a árvore de código publicada no commit **`f8b22df895cc00f33339c4407fad30f02783be86`**, **não havendo validação independente pelo GitHub Actions (CI)** nem execução contra infraestrutura externa:

- **`npm run test:all` (`vitest run tests/stage1/ tests/stage2/ tests/stage2b/`):**
  - **16/16 arquivos aprovados, 83/83 testes aprovados** no ambiente isolado (`04-auth-origin-and-open-redirect.test.ts`: **8/8** aprovados utilizando `PGlite` em memória, mocks HTTP de contrato GoTrue e execução Node em processo).
- **Typecheck e Builds no ambiente isolado:**
  - `npm --prefix apps/web-public run typegen && lint && build` (`next typegen`, `tsc --noEmit` e `next build`) aprovado no ambiente isolado.
  - `npm --prefix apps/admin-web run typegen && lint` aprovado no ambiente isolado (sem alterações em `apps/admin-web/`).
  - Verificação de compilação e typecheck da raiz (`tsc --noEmit` e build do applet) aprovada no ambiente isolado.
- **Integridade de escopo verificada:**
  - `supabase/migrations/` preservado intacto com exatamente `20261206000100` até `20261206001400`.
  - Nenhuma rota, dependência ou asset dos Blocos **B5** (`/i/[churchId]`, `/convite/[inviteRef]`, `qrcode`), **B6** (`/minha-conta`, `/igreja/[churchId]`) ou **B7** (`sw.js`, `manifest.ts`, `offline.html`) foi criado.

---

## 5. Pendências Obrigatórias Preservadas Antes de Produção / Implantação Real

As pendências abaixo permanecem **expressamente abertas** e impedem declarar prontidão de produção ou deploy:

1. **Store distribuído e atômico para nonces antes de escalar em produção:** `InviteStateNonceStore` (`ark_origin_ctx`, `ark_oauth_state` e nonces de convite) opera hoje apenas em `Map` de memória de instância única; implantação com múltiplas réplicas ou serverless exige persistência distribuída atômica (Redis `SET NX PX` ou PostgreSQL com `INSERT ... ON CONFLICT DO NOTHING`).
2. **Configuração definitiva do domínio e callback após decisão do fundador (`D2B-01`):** escolha do domínio oficial, apontamento DNS (`Estrutura 1A`) e preenchimento definitivo de `ARKA_PUBLIC_ORIGIN`, `ARKA_PUBLIC_CALLBACK_URL` e `additional_redirect_urls` em `supabase/config.toml`.
3. **Validação real de GoTrue, Google OAuth e recuperação de e-mail:** testes ponta a ponta contra projeto Supabase Cloud real, credenciais Google OAuth reais, Custom Access Token Hook ou estratégia definitiva `DEP-24`, e provedor SMTP real.
4. **Integração persistente com PostgreSQL remoto:** **`Stage2Db` continua baseado em `PGlite` isolado**; a conexão persistente com PostgreSQL remoto e a execução real das migrations `000100..001400` precisam ser implementadas e validadas antes de qualquer implantação real.
5. **CI independente e testes HTTP E2E externos:** ausência de pipeline executada no GitHub Actions para os commits publicados, ausência de suíte HTTP E2E externa contra servidor `next start` ativo e ausência de execução em runtime `deno` real no container isolado.
