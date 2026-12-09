# ARKA EX — Relatório de Entrega e Revisão P0 de Segurança do Bloco B4 (Auth Consumidor, PKCE/GoTrue, Convergência 1:1, OBS-38, Origem & Anti-Open-Redirect)

**Data da revisão P0 de segurança:** 2026-12-09  
**Base auditada:** Commit `2990f9193c0c3f0a38e83a4bec5ed94e2fc79dce` (`claudiorobertomelo08-blip/arca-ex`)  
**Escopo autorizado pelo fundador:** Conclusão corretiva do **Bloco B4** em ambiente isolado de desenvolvimento (**sem** avançar para B5, B6 ou B7, e **sem** criar ou alterar migrations).  
**Status de sincronização externa:** Alterações desta rodada aplicadas no workspace local isolado, aguardando conferência e commit/push manual do fundador para o repositório oficial.

---

## 1. Classificação Honesta do Estado Atual (Obrigatório)

### 1.1. Autenticação realmente implementada (controle efetivo no servidor)
- **Separação explícita de runtime (`resolveConsumerAuthRuntime` e `createAuthConsumerAdapter`):**
  - Modo selecionado explicitamente por configuração de ambiente (`NODE_ENV` e `ARKA_CONSUMER_AUTH_MODE`), alinhado em todos os pontos de entrada (`apps/web-public/src/app/api/[...path]/route.ts`, `apps/web-public/src/app/auth/callback/route.ts`, `server.ts`, `src/server/stage2b/router.ts`).
  - Quando `NODE_ENV=production`, o modo selecionado é **sempre `supabase_gotrue`**. Qualquer tentativa de habilitar `isolated_pglite` em produção falha fechado com **`503 SANDBOX_FORBIDDEN_IN_PRODUCTION`** (além de o construtor `IsolatedPgliteAuthConsumerAdapter` lançar erro em `NODE_ENV=production`).
  - Quando GoTrue ou segredos obrigatórios estão ausentes em produção, todas as rotas falham fechado com **`503 SUPABASE_GOTRUE_NOT_CONFIGURED`** ou **`503 OAUTH_STATE_SECRET_NOT_CONFIGURED`**, sem fallback silencioso para PGlite ou simulação.
- **Bloqueio de identidade Google declarada pelo navegador:**
  - Fora do sandbox isolado, `POST /api/auth/consumer/oauth` **rejeita com `403 SANDBOX_OAUTH_FORBIDDEN_OUTSIDE_SANDBOX`** qualquer payload contendo `email`, `emailVerified`, `providerSubject`, `sub` ou ação de simulação, sem criar conta nem sessão e registrando evento sanitizado em `public.security_audit_logs`.
- **Início OAuth PKCE (`S256`) + CSRF State (`ark_oauth_state`) + Troca e Convergência no Callback:**
  - `POST /api/auth/consumer/oauth` (`action: 'start'` em modo `supabase_gotrue`) gera `state` CSRNG e `code_verifier`/`code_challenge` (`S256`), sela ambos com AES-256-GCM (`ARKA_AUTH_STATE_SECRET`) no cookie `HttpOnly; SameSite=Lax; Path=/` `ark_oauth_state` e devolve URL de autorização GoTrue.
  - `GET /auth/callback` valida `state` contra `ark_oauth_state`, consome `nonce` em uso único via `InviteStateNonceStore` (anti-replay), executa troca `POST /auth/v1/token?grant_type=pkce` com `code_verifier`, valida assinatura/issuer/audience/expiração do token externo contra `SUPABASE_JWT_SECRET`, confirma identidade autoritativa em `GET /auth/v1/user` (bloqueando divergência de `sub` com `403`, e-mail não verificado com `403` e provedor incompatível com `403`), bloqueia `is_sovereign_admin` (`403`), converge 1:1 em `public.accounts (person_ref)` sem criar vínculos silenciosos em `church_memberships`, e somente então emite o cookie interno **`ark_consumer_session`** (`capability: 'web_consumer'`, `aud: 'arka_web_consumer'`).
- **Isolamento de sessão e capacidade:**
  - Tokens externos do GoTrue (`aud: 'authenticated'` ou assinados apenas com `SUPABASE_JWT_SECRET`) não são aceitos diretamente como `ark_consumer_session` em `/api/auth/consumer/session` nem em `/auth/callback`. `ARKA_INTERNAL_JWT_SECRET` permite separação criptográfica explícita da chave de sessão interna.
  - Tokens `web_consumer` continuam bloqueados com `403` em `/api/admin/*`, `/api/sovereign/*`, `/api/financial/*`, e contas soberanas são bloqueadas na superfície pública.
- **Preservação de origem (`ark_origin_ctx`) e Anti-Open-Redirect:**
  - Mantida integralmente com AES-256-GCM, uso único, revalidação de `public.churches` no callback contra TOCTOU, e bloqueio de URLs externas, `//`, `javascript:`, parâmetros brutos (`?c=`, `?inviteCode=`) e igrejas rejeitadas/deletadas.

### 1.2. Autenticação simulada apenas em sandbox isolado (dev/test)
- `IsolatedPgliteAuthConsumerAdapter` opera exclusivamente fora de `production` (`NODE_ENV !== 'production'` e `ARKA_CONSUMER_AUTH_MODE !== 'supabase_gotrue'`), exercitando triggers reais SQL da migration `000200` no `PGlite` local.
- `?sandbox_verify=...` no `/auth/callback` é aceito apenas no sandbox isolado e bloqueado com **`403 SANDBOX_VERIFY_FORBIDDEN_IN_PRODUCTION`** em produção ou modo `supabase_gotrue`.
- `requestRecovery` no adapter PGlite **não envia e-mail SMTP real** (registra auditoria sanitizada com `sandbox_simulated_no_smtp: true` e mantém resposta HTTP `202` anti-enumeração).
- Na interface (`apps/web-public/src/components/auth/ConsumerAuthClient.tsx`), o formulário de simulação Google só é renderizado quando o servidor resolve `sandboxModeEnabled === true` e exibe o aviso explícito **`SIMULAÇÃO ISOLADA DE TESTES (NÃO É PRODUÇÃO)`**. Em produção (`sandboxModeEnabled === false`), o botão **"Continuar com Google"** inicia redirecionamento PKCE via servidor e nunca renderiza campos simulados.

### 1.3. Integração GoTrue preparada (com mock/contrato validado localmente)
- `SupabaseGoTrueAuthConsumerAdapter` implementa os contratos HTTP reais do Supabase Auth (`POST /auth/v1/signup`, `POST /auth/v1/token?grant_type=password`, `GET /auth/v1/authorize` PKCE `S256`, `POST /auth/v1/token?grant_type=pkce`, `GET /auth/v1/user`, `POST /auth/v1/recover`, além da pré-checagem `OBS-38` via `service_role` em `/rest/v1/accounts`).
- **Correção OBS-38 no GoTrue:** Pré-checagem `OBS-38` agora falha fechado (`503`) se indisponível; contas `google`-only nunca disparam `/auth/v1/recover` e respondem `202` anti-enumeração; contas `email` disparam `POST /auth/v1/recover` real e falhas de rede/HTTP `5xx` no provedor retornam **`503 GOTRUE_RECOVERY_DISPATCH_FAILED`** sem simular envio bem-sucedido.
- **Higiene de domínio:** Removida a URL hardcoded `https://arkaex.org/auth/callback` de `supabase/config.toml` e ajustado `.env.example` para não assumir domínio público definitivo sem decisão do fundador.

### 1.4. Integração real ainda não validada
- Autenticação real ponta a ponta contra projeto **Supabase Cloud / GoTrue remoto** e provedor **Google OAuth real** com credenciais OAuth reais.
- Disparo real de e-mails transacionais / recuperação via provedor SMTP configurado no Supabase.
- Execução HTTP E2E contra processo externo `next start` e validação em esteira **CI externa**.

### 1.5. Riscos e limitações arquiteturais restantes
- **`InviteStateNonceStore` em memória de instância única:** Tanto `ark_origin_ctx` quanto `ark_oauth_state` dependem atualmente do store em memória (`InviteStateNonceStore`). Em implantação com múltiplas réplicas horizontais ou funções serverless sem afinidade de instância, é obrigatório substituir por store distribuído atômico (Redis `SET NX PX` ou tabela PostgreSQL com `INSERT ... ON CONFLICT DO NOTHING`) antes de escalar em produção.
- **Domínio público definitivo pendente de decisão do fundador:** `ARKA_PUBLIC_ORIGIN`, `ARKA_PUBLIC_CALLBACK_URL` e `additional_redirect_urls` de produção em `supabase/config.toml` devem ser preenchidos explicitamente após definição oficial do domínio público pelo fundador.
- **Persistência da convergência `public.accounts` em produção GoTrue:** No ambiente remoto real, o gateway `/auth/callback` assume acesso direto ao banco PostgreSQL (ou triggers `000200` já sincronizados com `auth.users` / `auth.identities`) para emitir a sessão interna `ark_consumer_session`.

---

## 2. Arquivos Alterados nesta Revisão P0 do Bloco B4

| Arquivo | Tipo | Finalidade na Revisão P0 |
| --- | --- | --- |
| `supabase/functions/_shared/security.ts` | Alterado | Adicionado `ark_oauth_state` e `code_challenge` em `FORBIDDEN_AUDIT_KEY_PATTERN`; helpers `generatePkcePair`, `sealOAuthStateEnvelope`, `verifyAndUnsealOAuthStateEnvelope`, `verifyExternalSupabaseJwt`; validação obrigatória de `expectedSub` quando `boundSub` presente. |
| `src/types/stage2b.ts` | Alterado | Extensão de `ConsumerAuthResult` (`redirect_required`, `authorizeUrl`, `sealedOAuthStateToken`, `sandboxSimulation`). |
| `src/server/stage2/crypto.ts` | Alterado | Suporte opcional a `ARKA_INTERNAL_JWT_SECRET` para separação criptográfica da assinatura de sessão interna em relação a `SUPABASE_JWT_SECRET`. |
| `src/server/stage2b/authConsumerAdapter.ts` | Alterado | `resolveConsumerAuthRuntime()`, bloqueio de sandbox em `NODE_ENV=production`, PKCE start + troca + verificação `SUPABASE_JWT_SECRET` + `/auth/v1/user` + convergência 1:1 `public.accounts` + emissão interna `web_consumer`, e `OBS-38` fail-closed sem falso envio em `requestRecovery`. |
| `src/server/stage2b/router.ts` | Alterado | Resolução explícita de modo em `handleStage2bRequest` e `handleConsumerAuthCallbackRequest`, bloqueio `403` de spoof Google OAuth fora do sandbox, PKCE start/callback com `ark_oauth_state`, e validação da conta ativa não-soberana no callback. |
| `apps/web-public/src/app/api/[...path]/route.ts` | Alterado | Seleção explícita de modo via `resolveConsumerAuthRuntime()` com rejeição `503` se sandbox forçado em produção. |
| `apps/web-public/src/app/auth/callback/route.ts` | Alterado | Seleção explícita de modo via `resolveConsumerAuthRuntime()` com rejeição `503` se sandbox forçado em produção. |
| `server.ts` | Alterado | Seleção explícita de modo via `resolveConsumerAuthRuntime()` para rotas `/api/auth/consumer/*`, `/api/invites/*` e `/api/churches/*`. |
| `apps/web-public/src/lib/authOriginServer.ts` | Alterado | Helper `getConsumerAuthUiRuntime()` expondo `sandboxModeEnabled` estritamente via ambiente servidor. |
| `apps/web-public/src/app/entrar/page.tsx`, `cadastro/page.tsx`, `recuperar-acesso/page.tsx` | Alterados | Passagem server-side de `sandboxModeEnabled` para `ConsumerAuthClient`. |
| `apps/web-public/src/components/auth/ConsumerAuthClient.tsx` | Alterado | Botão **"Continuar com Google"** inicia fluxo PKCE real via servidor fora do sandbox; painel sandbox oculto fora de dev/testes e rotulado `SIMULAÇÃO ISOLADA DE TESTES (NÃO É PRODUÇÃO)`. |
| `supabase/config.toml` e `.env.example` | Alterados | Remoção de `https://arkaex.org` hardcoded; inclusão de `ARKA_CONSUMER_AUTH_MODE` e `ARKA_INTERNAL_JWT_SECRET`. |
| `tests/stage2b/04-auth-origin-and-open-redirect.test.ts` | Alterado | Novos testes P0 cobrindo separação prod/sandbox, bloqueio de spoof Google OAuth, PKCE/state, troca e validação GoTrue + casos negativos, incompatibilidade de token externo, recuperação OBS-38 real vs falha `503`, e renderização SSR prod vs sandbox. |

---

## 3. Evidências Reais Executadas nesta Rodada

- **`npm run test:all` (`vitest run tests/stage1/ tests/stage2/ tests/stage2b/`):**
  - **16/16 arquivos aprovados, 83/83 testes aprovados** (sendo `04-auth-origin-and-open-redirect.test.ts`: **8/8 testes aprovados**).
- **`npm --prefix apps/web-public run typegen && lint && build`:**
  - `next typegen`, `tsc --noEmit` e `next build` concluídos com sucesso (rotas `/entrar`, `/cadastro`, `/recuperar-acesso`, `/auth/callback`, `/api/[...path]` compiladas).
- **`npm --prefix apps/admin-web run typegen && lint`:**
  - `next typegen` e `tsc --noEmit` concluídos sem erros; nenhum arquivo de `apps/admin-web/` alterado.
- **Integridade de escopo verificada:**
  - `supabase/migrations/` preservado intacto com exatamente `20261206000100` até `20261206001400`.
  - Nenhuma rota ou asset de **B5** (`/i/[churchId]`, `/convite/[inviteRef]`, `qrcode`), **B6** (`/minha-conta`, `/igreja/[churchId]`) ou **B7** (`sw.js`, `manifest.ts`, `offline.html`) criado.
