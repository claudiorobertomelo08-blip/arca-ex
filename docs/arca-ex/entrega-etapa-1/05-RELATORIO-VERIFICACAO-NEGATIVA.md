# 05 — Relatório de Verificação Negativa de Escopo (Etapa 1)

Este relatório registra a verificação automatizada (`tests/stage1/07-negative-scope-verification.test.ts`) e estrutural após a rodada de correções da auditoria independente, cobrindo **banco SQL, código Edge/frontend, `package.json`, `bun.lock` e `.env.example`**.

## 1. Verificação de Schema e Tabelas (`pg_tables`)

- O schema `public` contém **exatamente as 20 tabelas autorizadas** para a Etapa 1 (`08` §Etapa 1).
- **Ausência comprovada de tabelas fora de escopo:** zero `videos`, `video_comments`, `video_likes`, `saved_video_refs`, `member_profiles`, `artist_collaborations`, `processed_webhooks`, `analytics_snapshots`, `ai_conversations`, `booster_campaigns`.

## 2. Consistência Exata dos Enums (Migração `000100` vs Documentação vs Testes)

- `church_content_type`: exatamente `['text', 'notice', 'photo', 'gallery']` (**zero `video`**).
- `artist_portfolio_type`: exatamente `['photo', 'release', 'declarative_discography', 'external_link']` (**zero `video`**).
- `moderation_target_type`: exatamente `['account', 'public_profile', 'church', 'artist_profile', 'church_content', 'artist_portfolio_item']` (**zero `video` nem `video_comment`**).
- `notification_event_type`: exatamente `['membership_decided', 'prayer_response_received']` — e `essential-notifications-dispatch` rejeita com **`403`** qualquer outro evento.
- **Zero colunas** contendo padrões `bunny`, `vast`, `qr_code`, `follower_count`, `view_count`, `like_count`, `trial_2_months`, `observador`, `orbital`, `contestation` ou `appeal`.

## 3. Verificação Negativa em Manifests, Lockfile, Variáveis e Código (`package.json`, `bun.lock`, `.env.example`, `supabase/`, `src/`, `tests/`)

- **`@google/genai` removido:** retirado de `package.json` (`dependencies`) e `bun.lock` regenerado (`242` pacotes no audit contra `278` anteriores, zero ocorrência de `@google/genai`).
- **`GEMINI_API_KEY` removido de `.env.example`:** mantidas apenas `APP_URL` e as chaves estruturais Supabase/OAuth/JWT da Etapa 1 com valores vazios/públicos.
- **Varredura de manifests e código:** `07-negative-scope-verification.test.ts` inspeciona `package.json` (`dependencies` + `devDependencies`), `bun.lock`, `.env.example`, `supabase/`, `src/` e `tests/`, comprovando ausência total de `@google/genai`, `openai`, `@anthropic-ai/*`, `langchain`, `bunnycdn`, `mediadelivery.net`, `googleapis.com/youtube`, `stripe`, `asaas`, `pagarme`, `posthog`, `mixpanel` ou `amplitude`.
- **Edge Functions existentes apenas em `supabase/functions/`:** `_shared`, `admin-gateway`, `auth-recovery`, `essential-notifications-dispatch` (e `admin-gateway` bloqueia com `404` qualquer caminho contendo `video`, `bunny`, `analytics` ou `orbital`).
- **Etapas seguintes preservadas fora do escopo:** zero código de Etapa 2 (Next.js Admin), Etapa 3 (App Expo), Etapa 4 (Bunny Stream / vídeos) ou Categorias B/C/E.
