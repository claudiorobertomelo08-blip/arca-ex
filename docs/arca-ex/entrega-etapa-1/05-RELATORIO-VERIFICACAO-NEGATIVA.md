# 05 — Relatório de Verificação Negativa de Escopo (Etapa 1)

Este relatório registra a verificação automatizada (`07-negative-scope-verification.test.ts`) e estrutural garantindo que **nenhum item fora do escopo da Etapa 1** foi antecipado ou implementado.

## 1. Verificação de Schema e Tabelas (`pg_tables`)

- O schema `public` criado pelas 9 migrações contém **exatamente as 20 tabelas autorizadas** para a Etapa 1 (`08` §Etapa 1).
- **Ausência comprovada de tabelas fora de escopo (Etapa 4 e Categorias B/C/E):**
  - Zero `videos`, `video_comments`, `video_likes`, `saved_video_refs` *(Etapa 4 — bloqueadas pelo Portão Pré-Mídia `D-05`/`PF-01`)*;
  - Zero `member_profiles` *(descontinuado)*, `artist_collaborations` *(Cat. B)*, `analytics_snapshots` *(Cat. E / `ADR-004`)*, `ai_conversations` *(Cat. E)*, `booster_campaigns` *(Cat. B)*, `processed_webhooks` *(Etapa 4 Bunny)*.

## 2. Verificação de Enums, Colunas e Edge Functions

- `church_content_type` contém apenas `announcement`, `devotional`, `photo_post` — **sem `video`**.
- `moderation_target_type` contém apenas `profile`, `church`, `artist`, `church_content`, `artist_portfolio`, `prayer_request` — **sem `video` nem `video_comment`**.
- `notification_event_type` contém apenas `membership_decided` e `prayer_response_received` — e `essential-notifications-dispatch` rejeita com **`403`** qualquer evento fora desses dois.
- **Zero colunas** contendo padrões `bunny`, `vast`, `qr_code`, `follower_count`, `view_count`, `like_count`, `trial_2_months`, `observador`, `orbital`, `contestation` ou `appeal`.
- **Edge Functions existentes apenas na pasta `supabase/functions/`:** `_shared`, `admin-gateway`, `auth-recovery`, `essential-notifications-dispatch` (e `admin-gateway` retorna `404 SCOPE_BLOCKED_IN_STAGE_1` para rotas `/video`, `/bunny`, `/analytics` ou `/orbital`).
- **Zero importações ou SDKs proibidos nos arquivos da Etapa 1 (`supabase/`):** zero `@google/genai`, zero `bunnycdn` / `mediadelivery.net`, zero YouTube API, zero gateways de pagamento (`stripe`/`asaas`/`pagarme`).
- **Não foi iniciada nenhuma implementação de:** Painel Next.js (Etapa 2), App Expo (Etapa 3), Mídia/Bunny Stream (Etapa 4), GX Orbital, GX Analytics, GX IA EX, `Observador PF-03`, Rádio Online ou vínculo por QR Code.
- **Legado visual (`src/`):** Os arquivos visuais preexistentes do template em `src/` não foram convertidos em UI da Etapa 2/3 e seguem programados para remoção/arquivamento apenas na **Etapa 5** conforme previsto em `08-PLANO-CONSTRUCAO-ETAPAS.md`.
