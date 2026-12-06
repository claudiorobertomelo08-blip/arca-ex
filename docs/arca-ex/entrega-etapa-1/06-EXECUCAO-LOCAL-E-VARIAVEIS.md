# 06 — Execução Local, Variáveis de Ambiente, Matriz de Ambientes e Limitações

## 1. Variáveis de Ambiente Necessárias (`.env.example` — Sem Segredos)

Todas as variáveis necessárias estão declaradas em `.env.example` exclusivamente com placeholders vazios ou identificadores públicos de JWT:

| Variável | Finalidade | Observação de Segurança |
|---|---|---|
| `APP_URL` | URL base da aplicação quando hospedada | Placeholder em `.env.example` |
| `SUPABASE_URL` | URL do projeto Supabase | Preencher apenas em ambiente Supabase provisionado pelo fundador |
| `SUPABASE_ANON_KEY` | Chave pública `anon` do Supabase | Segura apenas com `FORCE ROW LEVEL SECURITY` e `GRANT` mínimo |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave privilegiada server-side / Edge | **Uso estrito server-side** (nunca expor em Expo ou Next.js client) |
| `SUPABASE_JWT_SECRET` | Segredo HS256 para validação de tokens nas Edge Functions | **Uso estrito server-side** |
| `GOOGLE_OAUTH_CLIENT_ID` | Client ID do provedor Google no Supabase Auth | Referenciado via `env(GOOGLE_OAUTH_CLIENT_ID)` em `supabase/config.toml` |
| `GOOGLE_OAUTH_CLIENT_SECRET` | Client Secret do provedor Google | **Uso estrito server-side** (`env(GOOGLE_OAUTH_CLIENT_SECRET)`) |
| `ARKA_JWT_ISSUER` | Emissor JWT exigido (`arka-ex-auth`) | Validado obrigatoriamente em `verifyHs256Jwt` e `assertRouteCapability` |
| `ARKA_MOBILE_AUDIENCE` | Audiência exigida para tokens Mobile (`arka_mobile`) | Vinculada à claim `capability = 'mobile'` |
| `ARKA_ADMIN_AUDIENCE` | Audiência exigida para tokens Web Admin (`arka_web_admin`) | Vinculada à claim `capability = 'web_admin'` |

---

## 2. Instruções Reproduzíveis de Instalação e Execução Local

1. Instalar dependências (incluindo `@electric-sql/pglite` e `vitest` em `devDependencies`; sem `@google/genai`):
   ```bash
   bun install
   # ou: npm install
   ```
2. Executar todas as 7 suítes da Etapa 1 (35 testes no PostgreSQL local `PGlite` + handlers + loopback HTTP):
   ```bash
   npm run test:stage1
   ```
   Ou com saída detalhada por caso de teste:
   ```bash
   npx vitest run tests/stage1 --reporter=verbose
   ```
3. Verificar tipagem TypeScript estrita, build e auditoria de dependências:
   ```bash
   npm run lint && npm run build && bun audit
   ```
4. Para execução futura com **Supabase CLI + Docker** em infraestrutura autorizada:
   - Executar `supabase start` para aplicar `supabase/config.toml` e as 9 migrações SQL na ordem cronológica (`000100` a `000900`), e `supabase functions serve` para subir `admin-gateway`, `auth-recovery` e `essential-notifications-dispatch` no runtime Deno.

---

## 3. O que Foi Executado vs O que Continua Dependendo de Integração Real

| Camada / Componente | O que FOI efetivamente executado no sandbox AI Studio | O que NÃO foi executado (depende de ambiente externo/remoto) |
|---|---|---|
| **Banco SQL, Triggers, Funções e RLS** | Todas as 9 migrações, 20 tabelas, 16 enums, triggers `trg_auth_users_sync_account` / `trg_auth_identities_sync_account` (simulação com role `supabase_auth_admin`), `authorize_14_links`, `FORCE ROW LEVEL SECURITY` e `GRANT/REVOKE` rodaram em **PostgreSQL 19 real via `PGlite`**. | Aplicação das migrações em instância **Supabase Cloud remota** ou PostgreSQL gerenciado com Docker/Supabase CLI. |
| **Edge Functions e Entrypoints** | Validação HS256 (`iss`, `aud`, `exp`, `capability`), `assertRouteCapability`, `SlidingWindowRateLimiter`, fail-closed `503` sem env, callback de `registerDenoServe` (`Deno.serve`) simulando `globalThis.Deno.serve`, e servidor **HTTP loopback real (`127.0.0.1`)** em Node integrado ao `PGlite`. | Execução dentro do binário **`deno` / Supabase Edge Runtime nativo** (`deno` CLI não está instalado neste container Linux). |
| **GoTrue, Google OAuth e MFA (`aal2`)** | Regras SQL de convergência 1:1, preservação de `person_ref`, bloqueio de OAuth não verificado, `OBS-38` anti-enumeração e recusa `403` sem `aal2`. | **Handshake OAuth Google ao vivo**, emissão real de tokens e fluxo TOTP/MFA `aal2` via **servidor GoTrue real** (não declarado como executado). |
| **Manifests, Lockfile e Código** | Inspeção automatizada de `package.json`, `bun.lock`, `.env.example`, `supabase/`, `src/` e `tests/` + `tsc --noEmit` + `vite build` + `bun audit`. | Nenhuma integração externa/produção. |

---

## 4. Pendências e Pontos de Risco Mantidos Isolados

1. **Divergência histórica anterior (`9864d1c` vs `a4ad76d`):** o sandbox AI Studio não possui credenciais HTTPS para `git push` automático; caso o `git push` desta rodada também retorne `exit 128`, o fundador deve publicar/sincronizar o novo commit exatamente a partir da árvore registrada.
2. **Rate Limiter em memória (`SlidingWindowRateLimiter`):** adequado para borda Fase 1+2A isolada; antes de escalar múltiplas instâncias em produção (Etapa 5), migrar estado do rate limit para armazenamento compartilhado.
3. **Pendências de Produto Mantidas Abertas (Proibido Inventar):** `D-05` + `PF-01` (Portão Pré-Mídia antes da Etapa 4), `Busca PF-04` (Etapas 3–4) e `ADR-003 §4.1` (durações exatas de restrições/suspensões temporárias e existência/rito de contestação).
