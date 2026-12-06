# 03 — Relatório de Segurança, RLS, Proteção de Colunas, Revogação e Auditoria

## 1. Modelo de Segurança em Camadas (PostgreSQL + Edge Base)

1. **RLS Forçado e *Default Deny* (`000800`):**
   - Todas as **20 tabelas** possuem `ENABLE ROW LEVEL SECURITY` e `FORCE ROW LEVEL SECURITY`.
   - `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;` garante negação padrão até para tabelas com políticas seletivas.
2. **Proteção em Nível de Coluna e Views (Elo 11):**
   - `public.accounts`: `auth_email` e `auth_phone` foram explicitamente excluídos do `GRANT SELECT` para `authenticated` e são inacessíveis para `anon`. As views públicas (`public_profiles_directory_view`, `public_churches_directory_view`, `public_artists_directory_view`) expõem apenas campos de diretório público.
   - `public.moderation_reports`: `reporter_account_id` é excluído do `GRANT SELECT` amplo; além disso, a política `moderation_reports_select_reporter_or_sovereign` restringe leitura direta da tabela ao próprio denunciante ou ao administrador soberano. O autor denunciado consulta exclusivamente `public.moderation_reports_author_view`, que **nunca projeta `reporter_account_id`**.
   - `public.artist_profiles`: `operational_tier` e `verification_status` não constam no `GRANT INSERT/UPDATE` do usuário autenticado e são ainda protegidos pelo trigger `guard_artist_no_self_promotion()` (`OBS-10`).
3. **Funções `SECURITY DEFINER` com `search_path` Fixo e Zero Recursão de RLS:**
   - Todas as funções privilegiadas (`authorize_14_links`, `is_active_account`, `is_sovereign_admin`, `has_active_church_membership`, `is_blocked_between`, `sync_auth_user_to_account`, `can_use_local_password_recovery`, RPCs de `000900`) usam `SET search_path = public, auth, pg_temp` e `REVOKE ALL FROM PUBLIC`.
   - **Correção validada em teste:** funções de trigger que antes consultavam `public.accounts` diretamente como `SECURITY INVOKER` (`000300` e `000600`) foram migradas para usar `public.is_sovereign_admin()` (`SECURITY DEFINER`), evitando falha de permissão de coluna sob RLS e eliminando risco de recursão.
4. **Identidade Soberana Exclusiva via `auth.uid()`:**
   - Nenhuma função ou política RLS aceita `account_id` fornecido pelo cliente para autorização: `authorize_14_links`, `close_my_account`, `revoke_membership_or_role`, `submit_moderation_decision`, `submit_author_clarification`, `decide_church_membership` e `submit_prayer_response` leem exclusivamente `auth.uid()`.
5. **Bootstrap Seguro de Fundação de Igreja (`trg_churches_bootstrap_founder`):**
   - Na criação de uma igreja (`churches`), o usuário comum não pode auto-aprovar vínculo em `church_memberships` (`status` travado em `'pending'`). O trigger `AFTER INSERT` `bootstrap_church_founder_governance()` inicializa de forma atômica o vínculo `active` do fundador, o cargo `founder_admin`, suas permissões e sua atribuição em `membership_role_assignments` apenas para a nova igreja. Com isso, até o fundador passa pela cadeia `authorize_14_links(...)` e pode ter seu acesso revogado em tempo real (`ADR-002`).
6. **Segregação `mobile` vs `web_admin` (`403`) e 2FA (`aal2`):**
   - `_shared/security.ts` e `admin-gateway/index.ts` validam assinatura e expiração de JWT via WebCrypto HS256 e bloqueiam com **`403 Forbidden`** qualquer token `capability: 'mobile'` em rotas `web_admin`, `sovereign` ou `financial` — **independentemente de `User-Agent`**.
   - Rotas soberanas exigem ainda `aal === 'aal2'`, reforçado também no banco por `get_sovereign_operational_counters()`.
7. **Rate Limiting Fase 1 + Fase 2A (`429 Too Many Requests`):**
   - `supabase/config.toml` configura `[auth.rate_limit]`.
   - `_shared/security.ts`, `auth-recovery`, `admin-gateway` e `essential-notifications-dispatch` aplicam `SlidingWindowRateLimiter` ativo em `auth_login`, `auth_signup`, `auth_recovery` (por IP e por conta normalizada) e `edge_base`, retornando `429` com `Retry-After`, `X-RateLimit-Limit` e `X-RateLimit-Remaining`. As classes de rota `2B` (E2), `2C` (E3) e `2D` (E4) permanecem apenas especificadas e inativas (`activeInStage1: false`).
8. **Auditoria Limpa Sem Segredos (`security_audit_logs` e `moderation_actions_audit`):**
   - Ambas as tabelas possuem trigger `prevent_append_only_mutation()` bloqueando `UPDATE` e `DELETE` (imutabilidade).
   - `guard_security_audit_no_secrets()` bloqueia no nível de banco qualquer chave proibida (recursivamente em JSONB): `password`, `passwd`, `secret`, `token`, `access_token`, `refresh_token`, `jwt`, `authorization`, `cookie`, `private_key`, `api_key`, `service_role_key`, `password_hash`, `otp_code`, `recovery_token`, `bearer`, `email`, `phone`, `auth_email`, `auth_phone`.
   - `sanitizeAuditMetadata()` remove essas chaves ainda na camada Edge antes do envio ao banco.
9. **Encerramento LGPD (`OBS-24` — `close_my_account`):**
   - Encerra imediatamente vínculos e revoga cargos (`ADR-002`), anonimiza `auth_email` (`anonymized+<person_ref>@closed.local`), limpa `auth_phone` e dados do perfil público (`display_name = 'Conta Encerrada'`, `deleted_at = now()`), mantendo trilha de auditoria sem segredos.
