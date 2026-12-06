# 03 — Relatório de Segurança, Auth Automático, JWT (`iss`/`aud`), RLS e Auditoria

## 1. Sincronização Automática `Auth → public.accounts` (`000200` + `000700`)

- **Mecanismo automático no PostgreSQL:** triggers `trg_auth_users_sync_account` (em `auth.users`, `AFTER INSERT OR UPDATE OF email, email_confirmed_at, phone, raw_app_meta_data`) e `trg_auth_identities_sync_account` (em `auth.identities`, `AFTER INSERT OR UPDATE OF provider`) executam `on_auth_user_sync_account()` e `on_auth_identity_sync_account()` (`SECURITY DEFINER SET search_path = public, auth, pg_temp`).
- **Permissões do Supabase Auth:** `REVOKE ALL FROM PUBLIC, anon, authenticated` sobre `sync_auth_user_to_account`, `on_auth_user_sync_account` e `on_auth_identity_sync_account`; `GRANT EXECUTE` restrito a `service_role` e `supabase_auth_admin` (com `GRANT USAGE ON SCHEMA public TO supabase_auth_admin`). Chamadores `anon` e `authenticated` recebem `permission denied` ao tentar invocar manualmente.
- **Invariantes protegidos automaticamente:** criação 1:1 com `auth.users.id`, geração e imutabilidade de `person_ref`, transição `pending_verification → active` apenas após verificação de e-mail, bloqueio de OAuth Google sem e-mail verificado (`UNVERIFIED_OAUTH_EMAIL_BLOCKED`), bloqueio de senha local paralela para conta Google-only (`OBS-38`) e bloqueio automático contra criação de segunda conta para o mesmo e-mail ativo (`DUPLICATE_IDENTITY_BLOCKED`).

## 2. Validação Estrita de JWT (`_shared/security.ts`, `admin-gateway`, `essential-notifications-dispatch`)

- `verifyHs256Jwt(...)` exige e valida em conjunto:
  1. Assinatura criptográfica `HMAC-SHA256` (WebCrypto);
  2. `sub` obrigatório e `exp` não expirado;
  3. **`iss` obrigatório** igual a `ARKA_JWT_ISSUER` (`arka-ex-auth`);
  4. **`aud` obrigatório** vinculado de forma exata à `capability`:
     - `capability: 'mobile'` exige `aud` contendo `ARKA_MOBILE_AUDIENCE` (`arka_mobile`) **e nunca** `ARKA_ADMIN_AUDIENCE`;
     - `capability: 'web_admin'` exige `aud` contendo `ARKA_ADMIN_AUDIENCE` (`arka_web_admin`) **e nunca** `ARKA_MOBILE_AUDIENCE`.
- `assertRouteCapability(...)` nunca confia isoladamente na claim `capability`: revalida `iss`, a ligação `capability ↔ aud`, bloqueia com **`403 Forbidden`** qualquer token `mobile` em rotas `web_admin`/`sovereign`/`financial` e exige `aal === 'aal2'` em rotas soberanas.

## 3. Modelo de Segurança em Banco e Borda Edge

1. **RLS Forçado e *Default Deny* (`000800`):** `ENABLE ROW LEVEL SECURITY` e `FORCE ROW LEVEL SECURITY` em todas as **20 tabelas**, precedidos de `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated`.
2. **Proteção de Colunas e Views (Elo 11):**
   - `auth_email` e `auth_phone` de `public.accounts` revogados até para `authenticated` direto na tabela; views públicas expõem apenas campos públicos não sensíveis.
   - `reporter_account_id` de `public.moderation_reports` oculto do autor denunciado via privilégio de coluna, política RLS e `moderation_reports_author_view` (`ADR-003`).
   - `operational_tier` e `verification_status` de `public.artist_profiles` bloqueados no `GRANT` e no trigger `guard_artist_no_self_promotion()` (`OBS-10`).
3. **Bootstrap Seguro de Fundação (`trg_churches_bootstrap_founder`):** inicializa vínculo `active`, cargo `founder_admin` e atribuições apenas para a igreja criada, mantendo até o fundador sujeito a `authorize_14_links(...)` e à revogação imediata (`ADR-002`).
4. **Entrypoints Edge Fail-Closed e Rate Limiting (`429`):**
   - `createAuthRecoveryEntrypoint`, `createAdminGatewayEntrypoint` e `createEssentialNotificationsEntrypoint` retornam **`503 EDGE_RUNTIME_ENV_NOT_CONFIGURED`** se as variáveis obrigatórias não estiverem presentes no ambiente de execução, sem credenciais hardcoded, e registram `Deno.serve` via `registerDenoServe(...)` — comportamento verificado tanto no harness Node/`PGlite` quanto em **subprocessos reais no runtime `deno 2.9.8`** (`tests/deno/edge_functions_real_deno.test.ts`).
   - `SlidingWindowRateLimiter` ativo em Fase 1 + Fase 2A (`auth_login`, `auth_signup`, `auth_recovery`, `edge_base`), emitindo `429` com `Retry-After`, `X-RateLimit-Limit` e `X-RateLimit-Remaining` (também comprovado em runtime real Deno `2.9.8`).
5. **Auditoria Sem Segredos e LGPD (`OBS-24`):** triggers `prevent_append_only_mutation()` + `guard_security_audit_no_secrets()` + sanitizador `sanitizeAuditMetadata()` garantem imutabilidade e bloqueio de tokens/senhas/PII em `security_audit_logs`; `close_my_account()` revoga vínculos/cargos imediatamente e anonimiza PII privado.
