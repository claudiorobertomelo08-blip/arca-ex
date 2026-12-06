# 07 — Resultados Reais dos Testes da Etapa 1 e Registro de Correções da Auditoria

## 1. Comandos Executados e Resultados Obtidos (06/12/2026)

| Verificação | Tipo de Ambiente | Comando Executado | Resultado Real |
|---|---|---|---|
| **Checagem Deno Estrita** | Runtime `deno 2.9.8` (TS `6.0.3`, `strict: true`) | `deno check --config supabase/functions/deno.json supabase/functions/_shared/security.ts supabase/functions/{admin-gateway,auth-recovery,essential-notifications-dispatch}/index.ts tests/deno/edge_functions_real_deno.test.ts` | **Exit code `0` (`0` erros)** |
| **Execução Real das 3 Edge Functions em Deno** | Subprocessos **`deno 2.9.8` (`Deno.serve`)** em `127.0.0.1` + stub local PostgREST/GoTrue em memória (zero rede externa) | `deno test --allow-net=127.0.0.1 --allow-env --allow-run=... --config supabase/functions/deno.json tests/deno/edge_functions_real_deno.test.ts` | **`2 passed (2)`, `0 failed` (`~485ms`), exit code `0`** |
| **Suítes Etapa 1 (`01` a `07`)** | PostgreSQL 19 embarcado (`PGlite`) + Handlers Edge + Loopback HTTP Node + Verificação Estática | `npx vitest run tests/stage1 --reporter=verbose` | **`7 passed (7)` suítes, `35 passed (35)` testes, exit code `0`** |
| **Checagem TypeScript (Node/Vite)** | Estático (`tsc`, excluindo `dist` e `tests/deno`) | `npm run lint` (`tsc --noEmit`) | **Exit code `0` (`0` erros)** |
| **Build do Projeto** | Estático / Bundler (`vite`) | `npm run build` (`vite build`) | **Build concluído sem erros** |
| **Auditoria de Dependências** | Lockfile `bun.lock` (`bun`) | `bun audit` | **`0` vulnerabilidades em `242` pacotes** *(sem `@google/genai`)* |
| **GoTrue / Google OAuth / MFA ao vivo / Supabase Cloud** | Runtime externo real + Docker CLI | *Não executado neste sandbox* | **Pendente de infraestrutura Supabase real** (explicitamente separado dos testes `PGlite` e `deno 2.9.8`) |

---

## 2. Detalhamento da Suíte Deno Real (`2/2`) e das 7 Suítes Vitest (`35/35`)

### Suíte Deno Real — `tests/deno/edge_functions_real_deno.test.ts` (`2/2` em `deno 2.9.8`)
*Nota de transparência:* esta suíte executa os arquivos reais das 3 Edge Functions diretamente pelo binário `deno` (`Deno.Command` + `Deno.serve` em `127.0.0.1`), completamente separada dos testes Node HTTP/Vitest.
1. `Real Deno Runtime: all 3 Edge Functions boot and fail closed with 503 when server env vars are missing` — **PASSED** (`deno 2.9.8`): sobe `admin-gateway/index.ts` (`:18101`), `auth-recovery/index.ts` (`:18102`) e `essential-notifications-dispatch/index.ts` (`:18103`) com `clearEnv: true` e confirma inicialização HTTP + resposta `503 EDGE_RUNTIME_ENV_NOT_CONFIGURED` nas 3 funções.
2. `Real Deno Runtime: admin-gateway, auth-recovery & essential-notifications-dispatch enforce JWT iss/aud, 403, 404, 429, OBS-38 & 200/202 over real Deno HTTP` — **PASSED** (`deno 2.9.8`): sobe as 3 funções (`:18111`–`:18113`) apontadas para um servidor stub Deno em `127.0.0.1:18190` (sem Supabase remoto) e comprova:
   - `admin-gateway`: `401` sem bearer / `iss` inválido / `aud` forjada, `403` para `mobile` em `/admin/church` e para `web_admin` `aal1` em `/sovereign/counters`, `200` com `web_admin` + `aal2` em `/sovereign/counters` e `/admin/context/verify`, e `404` em `/admin/bunny-video`.
   - `auth-recovery`: `405` em `GET`, `202` idêntico entre conta Google-only e desconhecida com `0` chamadas ao stub `/auth/v1/recover` (`OBS-38`), `4` chamadas permitidas para email-only e **`429 Too Many Requests` + `Retry-After`** na 5ª tentativa.
   - `essential-notifications-dispatch`: `403` para token `mobile`, `403` para evento Stage 4 (`video_comment_received`) e `200` para evento aprovado Etapa 1 (`prayer_response_received`), registrando evento em `log_security_event`.

### Suíte 1 — `tests/stage1/01-canonical-14-links.test.ts` (`7/7` — `PGlite / PostgreSQL 19 real`)
1. `validates links 1-14 positively when all 14 criteria match via auth.uid()` — **PASSED** (`PGlite`)
2. `Elo 1 & 2 (Pessoa / Conta): denies anon (NULL auth.uid()), unverified account, and outsider` — **PASSED** (`PGlite`)
3. `Elo 3 (Perfil) & Elo 4 (Vínculo): blocks invalid profile type (visitor/artist) and non-active membership` — **PASSED** (`PGlite`)
4. `Elos 5-10 (Cargo, Ministério, Unidade, Recurso, Permissão, Ação): isolates every dimension strictly` — **PASSED** (`PGlite`)
5. `Elos 11-13 (Dados acessíveis, Escopo, Contexto): blocks pastoral_only tier, church-wide scope, and wrong context_type` — **PASSED** (`PGlite`)
6. `end-to-end RLS on prayer_requests hides pastoral_only, other ministry, and other unit rows from ministry-scoped leader` — **PASSED** (`PGlite`)
7. `Elo 14 (Período) & Default Deny: blocks expired valid_until, revoked_at, and disabled permission` — **PASSED** (`PGlite`)

### Suíte 2 — `tests/stage1/02-church-isolation-and-realtime-revocation.test.ts` (`2/2` — `PGlite / PostgreSQL 19 real`)
1. `isolates Church A authority strictly from Church B even with active membership in both` — **PASSED** (`PGlite`)
2. `ADR-002: blocks immediately when role, permission, or membership is revoked even with unexpired old JWT claims` — **PASSED** (`PGlite`)

### Suíte 3 — `tests/stage1/03-mandatory-membership-for-prayer.test.ts` (`7/7` — `PGlite / PostgreSQL 19 real`)
1. `blocks user with NO membership from sending prayer request without creating residual membership or prayer` — **PASSED** (`PGlite`)
2. `blocks pending membership from creating prayer requests (OBS-03 / OBS-36)` — **PASSED** (`PGlite`)
3. `blocks rejected membership from creating prayer requests (OBS-03 / OBS-36)` — **PASSED** (`PGlite`)
4. `blocks ended_by_user membership from creating prayer requests (OBS-03 / OBS-36)` — **PASSED** (`PGlite`)
5. `blocks removed_by_church membership from creating prayer requests (OBS-03 / OBS-36)` — **PASSED** (`PGlite`)
6. `blocks blocked membership from creating prayer requests (OBS-03 / OBS-36)` — **PASSED** (`PGlite`)
7. `prevents self-approval of membership (manual approval required in Plano Básico) and allows active membership prayer + idempotent response notification` — **PASSED** (`PGlite`)

### Suíte 4 — `tests/stage1/04-moderation-and-artist-integrity.test.ts` (`4/4` — `PGlite / PostgreSQL 19 real`)
1. `OBS-10: blocks artist self-promotion of operational_tier or verification_status` — **PASSED** (`PGlite`)
2. `ADR-003: isolated report does NOT auto-remove target content/profile` — **PASSED** (`PGlite`)
3. `ADR-003: hides reporter_account_id from reported author at privilege, RLS, and view layers` — **PASSED** (`PGlite`)
4. `ADR-003: blocks reported author from deciding, deleting, or closing own report; allows controlled clarification only in awaiting_clarification` — **PASSED** (`PGlite`)

### Suíte 5 — `tests/stage1/05-mobile-admin-separation-and-google-obs38.test.ts` (`7/7` — `PGlite` + `Edge Handlers` + `HTTP Loopback Node`)
1. `automatically syncs auth.users & auth.identities -> public.accounts preserving person_ref 1:1 and blocking unverified OAuth/duplicates` — **PASSED** (`PGlite` executando DML sob role `supabase_auth_admin` sem chamada manual do harness)
2. `validates JWT signature, expiry, iss, aud, and capability-audience binding (positive and negative mobile/web_admin tests)` — **PASSED** (`Edge Security Core`)
3. `rejects mobile capability with 403, enforces web_admin+aal2 on sovereign/admin gateways, and rejects invalid iss/aud with 401` — **PASSED** (`Edge Handler` + `PGlite`)
4. `executes Edge Function entrypoints over local HTTP loopback, fails closed without env (503), and verifies Deno.serve hook` — **PASSED** (`HTTP Loopback Node 127.0.0.1` + `PGlite` + simulação `globalThis.Deno.serve`)
5. `enforces Stage 1 Edge & Auth recovery rate limiting (429 Too Many Requests)` — **PASSED** (`Edge Handler`)
6. `OBS-38: automatically blocks parallel local password on Google-only identity insert, prevents enumeration, and blocks duplicate email split` — **PASSED** (`PGlite` triggers automáticos + `Edge Handler`)
7. `rejects mobile capability (403) and Stage 4 notification events (403) on Stage 1 notification dispatcher` — **PASSED** (`Edge Handler`)

### Suíte 6 — `tests/stage1/06-data-protection-audit-and-d04.test.ts` (`5/5` — `PGlite / PostgreSQL 19 real` + `Edge Sanitizador`)
1. `blocks private auth_email and auth_phone from anon, other users, and public directory views` — **PASSED** (`PGlite`)
2. `prevents secrets, tokens, or passwords from ever entering security_audit_logs` — **PASSED** (`PGlite` + `Edge Sanitizador`)
3. `ADR-004: hides public follower counts and limits operational counters strictly to sovereign web_admin + aal2` — **PASSED** (`PGlite`)
4. `OBS-24 LGPD: close_my_account revokes access, scrubs private PII, and hides public profile` — **PASSED** (`PGlite`)
5. `isolates personal user_blocks strictly to the blocker account` — **PASSED** (`PGlite`)

### Suíte 7 — `tests/stage1/07-negative-scope-verification.test.ts` (`3/3` — `PGlite Schema` + `Manifests/Lockfile/Código`)
1. `contains strictly the 20 authorized Stage 1 tables and ZERO Stage 4 or B/C/E tables` — **PASSED** (`PGlite`)
2. `enforces exact authorized Stage 1 enums (church_content_type, artist_portfolio_type, moderation_target_type, notification_event_type) and excludes Bunny/QR/metric columns` — **PASSED** (`PGlite`)
3. `has ZERO prohibited AI, Bunny Stream, Analytics, Orbital, PF-03, YouTube, or payment dependencies across package.json, bun.lock, .env.example, supabase/, src/, and tests/` — **PASSED** (`Estático / Manifests & Lockfile`)

---

## 3. Correções Aplicadas Nesta Rodada de Auditoria Independente

| # | Ponto da Auditoria | Correção Aplicada | Arquivos Alterados |
|---|---|---|---|
| **1** | **Integração automática `Auth → accounts`** | Criação dos triggers automáticos `trg_auth_users_sync_account` (`auth.users`) e `trg_auth_identities_sync_account` (`auth.identities`) em `SECURITY DEFINER`, com permissões restritas a `service_role` e `supabase_auth_admin`; remoção da chamada manual `sync_auth_user_to_account` do harness de testes e inclusão de prova automática completa em Teste 5. | `supabase/migrations/20261206000200_*.sql`, `20261206000700_*.sql`, `tests/helpers/supabase_local_harness.ts`, `tests/stage1/05-*.test.ts` |
| **2** | **Validação efetiva de JWT (`iss`, `aud`, `capability`)** | Obrigatoriedade de `iss` (`ARKA_JWT_ISSUER`), `aud` (`ARKA_MOBILE_AUDIENCE` / `ARKA_ADMIN_AUDIENCE`) e ligação estrita `capability ↔ aud` em `verifyHs256Jwt` e `assertRouteCapability`; propagação em `admin-gateway` e `essential-notifications-dispatch`; testes positivos e negativos para `mobile` e `web_admin`. | `supabase/functions/_shared/security.ts`, `admin-gateway/index.ts`, `essential-notifications-dispatch/index.ts`, `tests/stage1/05-*.test.ts` |
| **3** | **Remoção de `@google/genai` e verificação de manifests/lockfile** | Remoção de `@google/genai` do `package.json`, regeneração do `bun.lock` (`278 → 242` pacotes), limpeza de `GEMINI_API_KEY` em `.env.example`, e ampliação do Teste 7 para varrer `package.json`, `bun.lock`, `.env.example`, `src/`, `supabase/` e `tests/`. | `package.json`, `bun.lock`, `.env.example`, `tests/stage1/07-*.test.ts` |
| **4** | **Consistência exata dos enums** | Alinhamento completo de documentação e testes com os 16 enums reais de `000100` (`church_content_type`, `artist_portfolio_type`, `moderation_target_type`, `action_verb`, etc.) + asserção exata dos rótulos permitidos no Teste 7. | `tests/stage1/07-*.test.ts`, `docs/arca-ex/entrega-etapa-1/{01,02,05}-*.md` |
| **5** | **Entrypoints executáveis + `Deno.serve`** | Adição de `create*DepsFromEnv()`, `create*Entrypoint()` (fail-closed `503` sem env) e registro automático `registerDenoServe(...)` (`Deno.serve`) nas 3 Edge Functions + testes reais em HTTP loopback (`127.0.0.1`) e simulação do hook `Deno.serve`. | `supabase/functions/{_shared/security.ts, admin-gateway/index.ts, auth-recovery/index.ts, essential-notifications-dispatch/index.ts}`, `tests/stage1/05-*.test.ts` |
| **6** | **Documentação, evidências e divergência Git** | Esclarecimento da divergência `9864d1c` vs `a4ad76d`, distinção explícita entre `PGlite`, handlers Edge, loopback HTTP local e verificações não executadas (GoTrue/OAuth/MFA ao vivo, `deno` CLI, Supabase remoto). | `docs/arca-ex/08-PLANO-CONSTRUCAO-ETAPAS.md`, `docs/arca-ex/entrega-etapa-1/{00,01,02,03,05,06,07}-*.md` |
