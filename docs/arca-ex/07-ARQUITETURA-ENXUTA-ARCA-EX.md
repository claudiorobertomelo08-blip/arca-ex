# 7. Proposta de Arquitetura Enxuta da Arca EX (Exclusiva para Categoria A)

Esta arquitetura atende **exclusivamente aos requisitos aprovados na Categoria A**, eliminando simuladores, motores especulativos, cobranças, analytics bloqueados e integrações de IA não autorizadas.

---

## 7.1 Visão de Superfícies e Topologia Oficial (`Hub §11`)

```
+-----------------------------------------------------------------------+
|                       CLIENTES DE SUPERFÍCIE                          |
|                                                                       |
|  [1] App Usuário Final & Visitante       [2] Painel Web Admin (Next)  |
|      (React Native / Expo)                   (Next.js + 2FA Admin)    |
|  - Cadastro / Login / Recuperação        - Gestão Institucional Igreja |
|  - Visitante público + Busca interna     - Aprovação manual vínculos  |
|  - Seguir / Solicitar Vínculo            - Resposta Pedido de Oração   |
|  - Meu Espaço Artístico (Básico)         - Gestão Soberana Gospel X:   |
|  - Pedido de Oração (vínculo ativo)        • Verificar Igrejas         |
|  - Vídeos Curtos (após Portão D-05)        • Aprovar Artista Profiss.  |
|  * NUNCA recebe dados financeiros *        • Fila Denúncias (Dono)     |
+--------------------+----------------------------------+---------------+
                     |                                  |
                     | HTTPS + JWT (Capability/Aud)     | HTTPS + JWT + 2FA
                     v                                  v
+-----------------------------------------------------------------------+
|                 BACKEND OFICIAL ÚNICO — SUPABASE                      |
|                                                                       |
|  - Supabase Auth: E-mail verificado + Google OAuth (Identidade única) |
|  - Edge Middleware / Edge Functions:                                  |
|      • Rate Limiting de Borda (429)                                   |
|      • Validação de Capability/Audience (403 se mobile em rota web)   |
|      • Orquestração segura de Upload / Webhooks Bunny Stream          |
|      • Fila idempotente de Notificações Essenciais                    |
|  - PostgreSQL + Row Level Security (RLS 14 Elos — Default Deny):      |
|      • Isolamento estrito por pessoa, vínculo, igreja, escopo, tempo  |
|      • Auditoria imutável (auth, vínculos, oração, moderação)         |
+------------------------------------+----------------------------------+
                                     | Server-Side Secrets Only
                                     v
+-----------------------------------------------------------------------+
|                 MÍDIA PRÓPRIA — BUNNY STREAM                          |
|  - Armazenamento e Streaming HLS de vídeos próprios (zero anúncios)   |
|  - Upload assinado server-side + webhook idempotente para Supabase    |
+-----------------------------------------------------------------------+
```

> **Ponto de atenção arquitetural (`Portão D-01 / Orbital PD-06`):** O `Hub §11` aprova explicitamente apenas **Painéis Administrativos em Next.js** e **App em React Native/Expo**. Caso o fundador decida que também deve existir uma **superfície Web pública para usuário final/visitante** (ex.: links compartilhados, Busca Web, Player Web), ela será adicionada sobre o mesmo backend Supabase/Next.js após decisão no Portão 0, sem alterar o banco nem a governança.

---

## 7.2 Modelo de Dados Enxuto no PostgreSQL (Apenas Categoria A)

Nenhuma tabela de pagamentos, planos pagos ativos, assinaturas, splits, Booster créditos, Analytics de perfil ou histórico de chat de IA deve existir nesta fase.

### Bloco 1 — Identidade e Segurança (`Cadastro`)
- `accounts` (ligada 1:1 a `auth.users` do Supabase): `id`, `person_ref`, `email_verified_at`, `auth_providers`, `status`, `deleted_at`, `created_at`.
- `public_profiles`: `user_id (FK)`, `public_name` (opcional), `avatar_url`, `bio`, `public_email` (opcional), `public_phone` (opcional), `is_discoverable` (boolean).
  - *Separação privado/público garantida por RLS:* e-mail/telefone de autenticação de `auth.users`/`accounts` nunca são expostos em consultas públicas ou por vínculo.
- `user_blocks`: `blocker_user_id`, `blocked_user_id`, `created_at` (bloqueio pessoal independente de denúncia).

### Bloco 2 — Perfis Aprovados (`Perfil Igreja` e `Perfil Artista`)
- `churches`: `id`, `slug`, `name`, `denomination`, `description`, `logo_url`, `cover_url`, `address_json`, `service_schedules_json`, `public_contacts_json`, `accepts_membership_requests` (boolean), `verification_status` (`pending | verified | suspended`), `plan_tier` (`basico` fixo no lançamento), `deleted_at`.
- `artist_profiles`: `id`, `user_id (unique FK)`, `stage_name`, `bio`, `avatar_url`, `cover_url`, `genres`, `city_base`, `public_contacts_json`, `links_json`, `operational_tier` (`independente | profissional_consolidado`), `verification_status` (`none | pending_review | approved | rejected`), `qualification_payload_json`, `plan_tier` (`basico` fixo no lançamento), `deleted_at`.
  - *Trava `OBS-10`:* `RLS UPDATE` impede que o próprio artista altere `operational_tier` ou `verification_status` — somente a role administrativa Soberana altera após avaliação manual.

### Bloco 3 — Relacionamentos e Cadeia Canônica de 14 Elos (`Vínculo` e `Governança`)
- `follows`: `follower_user_id`, `target_type` (`church | artist`), `target_id`, `created_at` (nunca cria vínculo).
- `church_memberships` (**Vínculo Usuário ↔ Igreja** — zero "Perfil Membro"):
  - `id`, `user_id`, `church_id`, `status` (`pending | active | rejected | ended_by_user | removed_by_church | blocked`), `decided_by`, `decided_at`, `ended_at`, `created_at`.
- `church_units` (sede/congregação para suportar `Perfil Igreja §12` desde a base sem UI complexa) e `church_ministries` (departamentos/ministérios configuráveis pela igreja).
- `church_roles` e `membership_role_assignments` (**14 elos**):
  - `membership_id`, `role_id`, `ministry_id (nullable)`, `unit_id (nullable)`, `resource_code`, `action_code`, `scope_type`, `context_type`, `valid_from`, `valid_until`, `revoked_at`.
  - *Regra `D-02` (`OBS-23`):* função `authorize_church_action(user_id, church_id, resource, action, scope, context)` no PostgreSQL avalia em tempo real vínculo `active`, vigência (`valid_from..valid_until`) e escopo, sem confiar apenas em claim estática do JWT.

### Bloco 4 — Conteúdo, Mídia e Pedido de Oração
- `prayer_requests` (`Governança §4–6`): `id`, `church_id`, `author_user_id`, `visibility_level` (`authorized_team | pastoral_only | church_shared`), `status`, `subject`, `body`, `assigned_to`, `created_at`, `closed_at`.
  - `RLS`: inserção exige `church_memberships.status = 'active'` para `(auth.uid(), church_id)` no contexto ativo; leitura restrita ao autor e aos papéis autorizados daquela igreja no escopo do `visibility_level`; zero leitura em feeds/busca pública.
- `prayer_responses`: `id`, `prayer_request_id`, `responder_user_id`, `body`, `created_at`.
- `church_contents` (avisos/comunicados/fotos da igreja) & `artist_portfolio_items` (portfólio do artista).
- `videos` (unificada para Vídeos Curtos `≤ 3:00` e base Bunny Stream):
  - `id`, `publisher_account_id`, `displayed_profile_type` (`user | church | artist`), `displayed_profile_id`, `bunny_video_id`, `bunny_library_id`, `duration_seconds`, `format_class` (`short | long`), `status` (`draft | uploading | processing | published | withdrawn_by_owner | blocked_by_governance | removed`), `visibility` (`public` obrigatório quando publicado), `title`, `description`, `created_at`.
- `video_comments`, `video_likes`, `saved_video_refs` (apenas referência/link, sem cópia de mídia).

### Bloco 5 — Moderação, Notificações Essenciais e Auditoria
- `moderation_reports`: `id`, `reporter_user_id`, `target_type` (`video | comment | profile`), `target_id`, `reason`, `status` (`open | reviewing | resolved_kept | resolved_removed`), `assigned_owner_id`, `resolved_by`, `resolution_note`, `created_at`.
- `moderation_actions_audit` & `security_audit_logs`: logs append-only de alterações de credenciais/recuperação (`OBS-38`), decisões de vínculo, aprovações de artista, leituras/respostas de oração e remoções de moderação (nunca gravam senhas, tokens ou PII em excesso).
- `essential_notifications`: fila idempotente (`event_key` único) restrita a eventos operacionais da v1 (vínculo decidido, resposta de oração, comentário no próprio vídeo).

---

## 7.3 Separação Estrita de Fronteiras Técnicas

1. **Zero confiança no cliente:** todo endpoint Next.js Route Handler / Supabase Edge Function exige Bearer token válido + validação server-side + RLS ativa no PostgreSQL.
2. **Defesa por Capability Web vs Mobile (`Governança §8`):** tokens emitidos para o cliente mobile Expo nunca carregam capability `web_admin`; rotas administrativas/soberanas verificam capability + MFA/2FA no Supabase Auth.
3. **Zero IA e Zero Analytics na v1:** nenhuma dependência de SDK de LLM (`@google/genai` removido do runtime) e zero endpoint/dashboard analítico exposto a perfis (`OBS-25`).
4. **Zero VAST/Monetização:** player HLS/nativo limpo sem SDK de anúncios nem gateway de pagamento.
