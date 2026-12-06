# 01 — Inventário Técnico: 9 Migrações SQL, 20 Tabelas, Funções, Views e RLS

## 1. Ordem Exata de Execução das 9 Migrações SQL (`supabase/migrations/`)

1. `20261206000100_roles_extensions_helpers.sql` — Extensão `pgcrypto`, tipos enumerados de escopo Etapa 1 (`account_status`, `church_verification_status`, `church_plan_tier`, `artist_operational_tier`, `follow_target_type`, `membership_status`, `role_scope_type`, `context_domain_type`, `permission_action_type`, `prayer_visibility_level`, `church_content_type` restrito a `announcement`/`devotional`/`photo_post`, `moderation_target_type` sem vídeo/comentário, `moderation_priority`, `moderation_report_status`, `moderation_action_type`, `notification_event_type` restrito a `membership_decided`/`prayer_response_received`), e helpers `touch_updated_at()` e `prevent_append_only_mutation()`.
2. `20261206000200_block1_identity_and_auth_convergence.sql` — Bloco 1 (`accounts`, `public_profiles`, `user_blocks`), funções `sync_auth_user_to_account`, `can_use_local_password_recovery`, `guard_accounts_update`, e stubs de `is_active_account` / `is_sovereign_admin`.
3. `20261206000300_block2_profiles_churches_artists.sql` — Bloco 2 (`churches`, `artist_profiles`) + triggers `guard_churches_privileged_fields` e `guard_artist_no_self_promotion` (`OBS-10`).
4. `20261206000400_block3_relationships_and_14_links.sql` — Bloco 3 (`follows`, `church_memberships`, `church_units`, `church_ministries`, `church_roles`, `church_role_permissions`, `membership_role_assignments`), índices `ADR-002` e triggers anti-cross-church `guard_membership_transitions`, `validate_role_permission_church`, `validate_mra_same_church`.
5. `20261206000500_block4_prayer_and_nonvideo_content.sql` — Bloco 4 (`prayer_requests`, `prayer_responses`, `church_contents`, `artist_portfolio_items`) + triggers `guard_prayer_request_active_membership` (`OBS-03`/`OBS-36`), `validate_prayer_response_church` e `validate_artist_portfolio_owner`.
6. `20261206000600_block5_moderation_audit_notifications.sql` — Bloco 5 (`moderation_reports`, `moderation_actions_audit`, `security_audit_logs`, `essential_notifications`) + triggers `guard_moderation_reports_integrity` (`ADR-003`), `trg_moderation_audit_append_only`, `trg_security_audit_append_only` e `guard_security_audit_no_secrets`.
7. `20261206000700_canonical_14_links_and_views.sql` — Funções `is_active_account`, `is_sovereign_admin`, `has_active_church_membership`, `is_blocked_between`, **`authorize_14_links`**, 4 views seguras (`public_profiles_directory_view`, `public_churches_directory_view`, `public_artists_directory_view`, `moderation_reports_author_view`) e `REVOKE/GRANT EXECUTE`.
8. `20261206000800_rls_policies_and_grants.sql` — `ENABLE` + `FORCE ROW LEVEL SECURITY` em todas as 20 tabelas, `REVOKE ALL`, privilégios mínimos por coluna (`GRANT SELECT/INSERT/UPDATE/DELETE`) e todas as políticas RLS (*default deny*).
9. `20261206000900_sovereign_counters_and_stage1_rpcs.sql` — RPCs de negócio e segurança (`log_security_event`, `enqueue_essential_notification`, `close_my_account`, `revoke_membership_or_role`, `get_sovereign_operational_counters`, `submit_moderation_decision`, `submit_author_clarification`, `decide_church_membership`, `submit_prayer_response`) e trigger `bootstrap_church_founder_governance` (`trg_churches_bootstrap_founder`).

---

## 2. Inventário das 20 Tabelas (5 Blocos Oficiais)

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
| 15 | Bloco 4 — Oração / Não-Vídeo | `public.church_contents` | Conteúdos institucionais **exclusivamente não-vídeo** (`announcement`, `devotional`, `photo_post`) | Sim |
| 16 | Bloco 4 — Oração / Não-Vídeo | `public.artist_portfolio_items` | Vitrine/portfólio artístico **exclusivamente não-vídeo** (`release_text`, `photo`, `external_audio_ref`) | Sim |
| 17 | Bloco 5 — Moderação / Auditoria / Notif. | `public.moderation_reports` | Denúncias centralizadas `ADR-003` (5 estados, 4 prioridades, `reporter_account_id` oculto do denunciado, zero auto-remoção) | Sim |
| 18 | Bloco 5 — Moderação / Auditoria / Notif. | `public.moderation_actions_audit` | Trilha imutável (*append-only*) das ações e 6 sanções de moderação | Sim |
| 19 | Bloco 5 — Moderação / Auditoria / Notif. | `public.security_audit_logs` | Log imutável (*append-only*) de segurança com trigger anti-vazamento de segredos/tokens/senhas | Sim |
| 20 | Bloco 5 — Moderação / Auditoria / Notif. | `public.essential_notifications` | Fila idempotente (`event_key` único) restrita na E1 a `membership_decided` e `prayer_response_received`, com `opted_out` | Sim |

---

## 3. Views, Funções SQL, Triggers e Edge Functions

### 3.1 Views Seguras (`000700`)
- `public.public_profiles_directory_view` (omite `auth_email`, `auth_phone` e `person_ref`; filtra `deleted_at IS NULL` e `status = 'active'`)
- `public.public_churches_directory_view` (zero contadores/métricas)
- `public.public_artists_directory_view` (zero contadores/métricas)
- `public.moderation_reports_author_view` (filtra `reported_author_account_id = auth.uid()` e **nunca projeta `reporter_account_id`**)

### 3.2 Funções SQL e RPCs (`SECURITY DEFINER` com `SET search_path`)
- `public.authorize_14_links(...)` — motor canônico dos 14 elos (`auth.uid()` + `ADR-002` tempo real)
- `public.is_active_account()`, `public.is_sovereign_admin()`, `public.has_active_church_membership(uuid)`, `public.is_blocked_between(uuid, uuid)`
- `public.sync_auth_user_to_account(...)`, `public.can_use_local_password_recovery(uuid)` (`OBS-38`)
- `public.log_security_event(...)`, `public.enqueue_essential_notification(...)` (somente `service_role`)
- `public.close_my_account(text)` (`OBS-24` LGPD)
- `public.revoke_membership_or_role(...)` (`ADR-002`)
- `public.get_sovereign_operational_counters()` (`ADR-004` — exige `is_sovereign_admin()`, bloqueia `capability='mobile'` e exige `aal='aal2'`)
- `public.submit_moderation_decision(...)`, `public.submit_author_clarification(...)` (`ADR-003`)
- `public.decide_church_membership(...)`, `public.submit_prayer_response(...)`

### 3.3 Edge Functions Web-Standard (`supabase/functions/`)
- `_shared/security.ts` — verificação HS256 WebCrypto, matriz de `capability/aal` (`403`), `SlidingWindowRateLimiter` Fase 1+2A (`429`), sanitizador de metadados de auditoria.
- `auth-recovery/index.ts` — fluxo `OBS-38` anti-enumeração (`202` genérico), bloqueio de senha paralela para conta Google e rate limit (`429`).
- `admin-gateway/index.ts` — gateway administrativo/soberano com bloqueio `403` de tokens `mobile`, exigência `aal2` em `/sovereign/*`, rejeição explícita de rotas fora de escopo (`/video`, `/bunny`, `/analytics`, `/orbital`) e validação em tempo real de contexto (`ADR-002`).
- `essential-notifications-dispatch/index.ts` — despacho restrito a `membership_decided` e `prayer_response_received` (rejeita eventos de vídeo E4 com `403`).
