# 01 — Inventário Técnico: 9 Migrações SQL, 16 Enums, 20 Tabelas, Funções, Views e Entrypoints Edge

## 1. Ordem Exata de Execução das 9 Migrações SQL (`supabase/migrations/`)

1. `20261206000100_roles_extensions_helpers.sql` — Extensão `pgcrypto`, **16 tipos enumerados reais** do escopo Etapa 1 (zero valores de vídeo/Bunny/Stage 4), e helpers `touch_updated_at()` e `prevent_append_only_mutation()`.
2. `20261206000200_block1_identity_and_auth_convergence.sql` — Bloco 1 (`accounts`, `public_profiles`, `user_blocks`), funções `sync_auth_user_to_account`, `can_use_local_password_recovery`, `guard_accounts_update`, helpers `is_active_account` / `is_sovereign_admin`, e **triggers automáticos `trg_auth_users_sync_account` (`auth.users`) e `trg_auth_identities_sync_account` (`auth.identities`)** com concessão restrita a `service_role` e `supabase_auth_admin`.
3. `20261206000300_block2_profiles_churches_artists.sql` — Bloco 2 (`churches`, `artist_profiles`) + triggers `guard_churches_privileged_fields` e `guard_artist_no_self_promotion` (`OBS-10`).
4. `20261206000400_block3_relationships_and_14_links.sql` — Bloco 3 (`follows`, `church_memberships`, `church_units`, `church_ministries`, `church_roles`, `church_role_permissions`, `membership_role_assignments`), índices `ADR-002` e triggers `guard_membership_transitions`, `validate_role_permission_church`, `validate_mra_same_church`.
5. `20261206000500_block4_prayer_and_nonvideo_content.sql` — Bloco 4 (`prayer_requests`, `prayer_responses`, `church_contents`, `artist_portfolio_items`) + triggers `guard_prayer_request_active_membership` (`OBS-03`/`OBS-36`), `validate_prayer_response_church` e `validate_artist_portfolio_owner`.
6. `20261206000600_block5_moderation_audit_notifications.sql` — Bloco 5 (`moderation_reports`, `moderation_actions_audit`, `security_audit_logs`, `essential_notifications`) + triggers `guard_moderation_reports_integrity` (`ADR-003`), `trg_moderation_audit_append_only`, `trg_security_audit_append_only` e `guard_security_audit_no_secrets`.
7. `20261206000700_canonical_14_links_and_views.sql` — Funções `is_active_account`, `is_sovereign_admin`, `has_active_church_membership`, `is_blocked_between`, **`authorize_14_links`**, 4 views seguras (`public_profiles_directory_view`, `public_churches_directory_view`, `public_artists_directory_view`, `moderation_reports_author_view`) e `REVOKE/GRANT EXECUTE` (incluindo lockdown de `on_auth_user_sync_account` e `on_auth_identity_sync_account`).
8. `20261206000800_rls_policies_and_grants.sql` — `ENABLE` + `FORCE ROW LEVEL SECURITY` em todas as 20 tabelas, `REVOKE ALL`, privilégios mínimos por coluna (`GRANT SELECT/INSERT/UPDATE/DELETE`) e políticas RLS (*default deny*).
9. `20261206000900_sovereign_counters_and_stage1_rpcs.sql` — RPCs de negócio e segurança (`log_security_event`, `enqueue_essential_notification`, `close_my_account`, `revoke_membership_or_role`, `get_sovereign_operational_counters`, `submit_moderation_decision`, `submit_author_clarification`, `decide_church_membership`, `submit_prayer_response`) e trigger `bootstrap_church_founder_governance` (`trg_churches_bootstrap_founder`).

---

## 2. Inventário Exato dos 16 Enums (`000100`)

| # | Enum SQL (`public.*`) | Valores Exatos Permitidos na Etapa 1 |
|---|---|---|
| 1 | `account_status` | `pending_verification`, `active`, `suspended_temp`, `suspended_permanent`, `closed` |
| 2 | `membership_status` | `pending`, `active`, `rejected`, `ended_by_user`, `removed_by_church`, `blocked` |
| 3 | `artist_operational_tier` | `independent_basic`, `professional_qualified`, `consolidated` |
| 4 | `verification_status` | `pending`, `verified`, `rejected` |
| 5 | `prayer_visibility_level` | `authorized_team`, `pastoral_only`, `church_shared` |
| 6 | `prayer_status` | `open`, `in_prayer`, `answered`, `archived` |
| 7 | `church_content_type` | `text`, `notice`, `photo`, `gallery` *(zero `video`)* |
| 8 | `artist_portfolio_type` | `photo`, `release`, `declarative_discography`, `external_link` *(zero `video`)* |
| 9 | `moderation_target_type` | `account`, `public_profile`, `church`, `artist_profile`, `church_content`, `artist_portfolio_item` *(zero `video`/`video_comment`)* |
| 10 | `moderation_report_status` | `received`, `in_review`, `awaiting_clarification`, `decision_made`, `closed` |
| 11 | `moderation_priority` | `critical`, `high`, `normal`, `low` |
| 12 | `moderation_action_type` | `triage_opened`, `clarification_requested`, `author_clarification_submitted`, `preventive_measure`, `sanction_guidance_warning`, `sanction_correction_requested`, `sanction_content_removed_or_hidden`, `sanction_temp_posting_restriction`, `sanction_temp_account_suspension`, `sanction_permanent_suspension`, `closed_no_violation`, `closed_resolved` |
| 13 | `notification_event_type` | `membership_decided`, `prayer_response_received` *(zero eventos de vídeo)* |
| 14 | `scope_type` | `church`, `unit`, `ministry`, `team`, `own_records` |
| 15 | `context_type` | `global`, `church`, `group`, `content`, `relationship` |
| 16 | `action_verb` | `read`, `create`, `publish`, `edit`, `remove`, `respond`, `approve`, `administer`, `execute` |

---

## 3. Inventário das 20 Tabelas (5 Blocos Oficiais)

| # | Bloco | Tabela | Finalidade na Etapa 1 | RLS Forçado |
|---|---|---|---|---|
| 1 | Bloco 1 — Identidade | `public.accounts` | Conta única 1:1 com `auth.users.id`, `person_ref` imutável, status, `auth_email`/`auth_phone` protegidos por coluna e ciclo LGPD (`OBS-24`) | Sim |
| 2 | Bloco 1 — Identidade | `public.public_profiles` | Identidade pública opcional do usuário (desacoplada de dados privados) | Sim |
| 3 | Bloco 1 — Identidade | `public.user_blocks` | Bloqueio pessoal unidirecional entre contas (`blocker_account_id` = `auth.uid()`) | Sim |
| 4 | Bloco 2 — Perfis | `public.churches` | Cadastro institucional, verificação soberana e controle de aceitação de vínculos (`Plano Básico` na V1) | Sim |
| 5 | Bloco 2 — Perfis | `public.artist_profiles` | Vitrine pública artística com trava contra autopromoção de `operational_tier` e `verification_status` (`OBS-10`) | Sim |
| 6 | Bloco 3 — Relacionamentos | `public.follows` | Seguimento privado de igrejas/artistas (invisível a `anon` e terceiros conforme `ADR-004`) | Sim |
| 7 | Bloco 3 — Relacionamentos | `public.church_memberships` | Vínculo institucional por igreja (`pending` inicial, aprovação manual, encerramento/remoção imediata `ADR-002`) | Sim |
| 8 | Bloco 3 — Relacionamentos | `public.church_units` | Unidades/congregações vinculadas a uma igreja (Elo 7) | Sim |
| 9 | Bloco 3 — Relacionamentos | `public.church_ministries` | Ministérios/departamentos por igreja/unidade (Elo 6) | Sim |
| 10 | Bloco 3 — Relacionamentos | `public.church_roles` | Funções/cargos autônomos da igreja (Elo 5) | Sim |
| 11 | Bloco 3 — Relacionamentos | `public.church_role_permissions` | Matriz `recurso + permissão + ação + allowed_data_tier` (Elos 8–11) | Sim |
| 12 | Bloco 3 — Relacionamentos | `public.membership_role_assignments` | Atribuição de cargo a vínculo com `ministry_id`, `unit_id`, `scope_type`, `context_type`, `valid_from/until`, `revoked_at` (Elos 4–7, 12–14) | Sim |
| 13 | Bloco 4 — Oração / Não-Vídeo | `public.prayer_requests` | Pedidos de oração institucional (`church_shared`, `authorized_team`, `pastoral_only`), exigindo vínculo `active` (`OBS-03`/`OBS-36`) | Sim |
| 14 | Bloco 4 — Oração / Não-Vídeo | `public.prayer_responses` | Respostas institucionais a pedidos de oração autorizadas via 14 elos | Sim |
| 15 | Bloco 4 — Oração / Não-Vídeo | `public.church_contents` | Conteúdos institucionais **exclusivamente não-vídeo** (`text`, `notice`, `photo`, `gallery`) | Sim |
| 16 | Bloco 4 — Oração / Não-Vídeo | `public.artist_portfolio_items` | Vitrine/portfólio artístico **exclusivamente não-vídeo** (`photo`, `release`, `declarative_discography`, `external_link`) | Sim |
| 17 | Bloco 5 — Moderação / Auditoria / Notif. | `public.moderation_reports` | Denúncias centralizadas `ADR-003` sobre alvos não-vídeo (`account`, `public_profile`, `church`, `artist_profile`, `church_content`, `artist_portfolio_item`), 5 estados, 4 prioridades, `reporter_account_id` oculto do denunciado, zero auto-remoção | Sim |
| 18 | Bloco 5 — Moderação / Auditoria / Notif. | `public.moderation_actions_audit` | Trilha imutável (*append-only*) das ações e 6 sanções de moderação | Sim |
| 19 | Bloco 5 — Moderação / Auditoria / Notif. | `public.security_audit_logs` | Log imutável (*append-only*) de segurança com trigger anti-vazamento de segredos/tokens/senhas | Sim |
| 20 | Bloco 5 — Moderação / Auditoria / Notif. | `public.essential_notifications` | Fila idempotente (`event_key` único) restrita na E1 a `membership_decided` e `prayer_response_received`, com `opted_out` | Sim |

---

## 4. Views, Funções SQL, Triggers e Entrypoints Edge

### 4.1 Views Seguras (`000700`)
- `public.public_profiles_directory_view` (omite `auth_email`, `auth_phone` e `person_ref`; filtra `deleted_at IS NULL` e `status = 'active'`)
- `public.public_churches_directory_view` (zero contadores/métricas)
- `public.public_artists_directory_view` (zero contadores/métricas)
- `public.moderation_reports_author_view` (filtra `reported_author_account_id = auth.uid()` e **nunca projeta `reporter_account_id`**)

### 4.2 Funções SQL, Triggers de Auth e RPCs (`SECURITY DEFINER` com `SET search_path`)
- `public.on_auth_user_sync_account()` (`trg_auth_users_sync_account` em `auth.users`) e `public.on_auth_identity_sync_account()` (`trg_auth_identities_sync_account` em `auth.identities`) — sincronização automática Auth → `accounts`
- `public.authorize_14_links(...)` — motor canônico dos 14 elos (`auth.uid()` + `ADR-002` tempo real)
- `public.is_active_account()`, `public.is_sovereign_admin()`, `public.has_active_church_membership(uuid)`, `public.is_blocked_between(uuid, uuid)`
- `public.sync_auth_user_to_account(...)`, `public.can_use_local_password_recovery(uuid)` (`OBS-38`)
- `public.log_security_event(...)`, `public.enqueue_essential_notification(...)` (somente `service_role`)
- `public.close_my_account(text)` (`OBS-24` LGPD)
- `public.revoke_membership_or_role(...)` (`ADR-002`)
- `public.get_sovereign_operational_counters()` (`ADR-004` — exige `is_sovereign_admin()`, bloqueia `capability='mobile'` e exige `aal='aal2'`)
- `public.submit_moderation_decision(...)`, `public.submit_author_clarification(...)` (`ADR-003`)
- `public.decide_church_membership(...)`, `public.submit_prayer_response(...)`

### 4.3 Edge Functions Web-Standard + Entrypoints `Deno.serve` (`supabase/functions/`)
- `deno.json` — configuração estrita (`"strict": true`) para checagem e execução nativa em Deno 2.9.8 / TypeScript 6.
- `_shared/security.ts` — `verifyHs256Jwt` (assinatura HS256, `exp`, `iss`, `aud` e vinculação estrita `capability ↔ aud`), `assertRouteCapability` (`403`), `SlidingWindowRateLimiter` Fase 1+2A (`429`), `sanitizeAuditMetadata`, `registerDenoServe` (com suporte opcional a `EDGE_PORT`/`EDGE_HOSTNAME` para testes isolados em `127.0.0.1` e padrão `Deno.serve(handler)` no Supabase Edge Runtime).
- `auth-recovery/index.ts` — `handleAuthRecoveryRequest`, `createAuthRecoveryDepsFromEnv`, `createAuthRecoveryEntrypoint` + `registerDenoServe` (verificado em runtime real `deno 2.9.8`).
- `admin-gateway/index.ts` — `handleAdminGatewayRequest`, `createAdminGatewayDepsFromEnv`, `createAdminGatewayEntrypoint` + `registerDenoServe` (verificado em runtime real `deno 2.9.8`).
- `essential-notifications-dispatch/index.ts` — `handleEssentialNotificationsDispatch`, `createNotificationDispatchDepsFromEnv`, `createEssentialNotificationsEntrypoint` + `registerDenoServe` (verificado em runtime real `deno 2.9.8`).
