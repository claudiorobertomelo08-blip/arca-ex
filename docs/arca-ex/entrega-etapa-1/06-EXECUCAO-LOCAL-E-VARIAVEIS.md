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
| `EDGE_PORT` / `EDGE_HOSTNAME` *(opcional, só testes locais)* | Porta e host opcionais de bind para `Deno.serve` em testes isolados | Quando ausentes no Supabase Edge Runtime, `Deno.serve(handler)` usa o bind padrão do runtime |

---

## 2. Instruções Reproduzíveis de Instalação e Execução Local

1. Instalar dependências (incluindo `@electric-sql/pglite` e `vitest` em `devDependencies`; sem `@google/genai`):
   ```bash
   bun install
   # ou: npm install
   ```
2. Executar todas as 7 suítes da Etapa 1 (35 testes no PostgreSQL local `PGlite` + handlers + loopback HTTP Node):
   ```bash
   npm run test:stage1
   # ou com saída detalhada:
   npx vitest run tests/stage1 --reporter=verbose
   ```
3. Verificar tipagem e executar as **3 Edge Functions no runtime Deno real (`deno 2.9.8`)**, sem conexão com Supabase remoto:
   ```bash
   deno check --config supabase/functions/deno.json \
     supabase/functions/_shared/security.ts \
     supabase/functions/admin-gateway/index.ts \
     supabase/functions/auth-recovery/index.ts \
     supabase/functions/essential-notifications-dispatch/index.ts \
     tests/deno/edge_functions_real_deno.test.ts

   deno test \
     --allow-net=127.0.0.1 \
     --allow-env \
     --allow-run="$(command -v deno)" \
     --config supabase/functions/deno.json \
     tests/deno/edge_functions_real_deno.test.ts
   ```
   *(No sandbox AI Studio, o binário temporário `deno 2.9.8` foi instalado fora do repositório em `/tmp/deno-install/bin/deno` para evitar incluir binários no Git).*
4. Verificar tipagem TypeScript estrita (Node/Vite), build e auditoria de dependências:
   ```bash
   npm run lint && npm run build && bun audit
   ```
   *(Nota: `tsconfig.json` exclui apenas `dist` e `tests/deno`, pois `tests/deno/` é validado diretamente pelo typechecker estrito do Deno `deno check`).*
5. Para execução futura com **Supabase CLI + Docker** em infraestrutura autorizada:
   - Executar `supabase start` para aplicar `supabase/config.toml` e as 9 migrações SQL na ordem cronológica (`000100` a `000900`), e `supabase functions serve` para subir `admin-gateway`, `auth-recovery` e `essential-notifications-dispatch`.

---

## 3. O que Foi Executado vs O que Continua Dependendo de Integração Real

| Camada / Componente | O que FOI efetivamente executado no sandbox AI Studio | O que NÃO foi executado (depende de ambiente externo/remoto) |
|---|---|---|
| **Banco SQL, Triggers, Funções e RLS** | Todas as 9 migrações, 20 tabelas, 16 enums, triggers `trg_auth_users_sync_account` / `trg_auth_identities_sync_account` (simulação com role `supabase_auth_admin`), `authorize_14_links`, `FORCE ROW LEVEL SECURITY` e `GRANT/REVOKE` rodaram em **PostgreSQL 19 real via `PGlite`**. | Aplicação das migrações em instância **Supabase Cloud remota** ou PostgreSQL gerenciado com Docker/`supabase start`. |
| **Edge Functions no Runtime Deno Real** | As 3 Edge Functions (`admin-gateway`, `auth-recovery`, `essential-notifications-dispatch`) foram checadas (`deno check --strict`) e executadas diretamente como subprocessos **`deno 2.9.8` (`Deno.serve`)** em `127.0.0.1`: startup sem env → **`503 EDGE_RUNTIME_ENV_NOT_CONFIGURED`**, JWT `iss`/`aud`/`capability`, `401`, `403`, `404`, `405`, `429 Retry-After`, `OBS-38` anti-enumeração e `200`/`202` contra stub local `127.0.0.1` em memória (além da suíte integrada Node+`PGlite`). | Execução dentro do **Edge Runtime gerenciado do Supabase Cloud** conectado ao PostgREST/GoTrue remoto de produção/staging. |
| **GoTrue, Google OAuth e MFA (`aal2`)** | Regras SQL de convergência 1:1, preservação de `person_ref`, bloqueio de OAuth não verificado, `OBS-38` anti-enumeração e recusa `403` sem `aal2`. | **Handshake OAuth Google ao vivo**, emissão real de tokens e fluxo TOTP/MFA `aal2` via **servidor GoTrue real** (nos testes Deno, GoTrue/PostgREST foi simulado por stub local em `127.0.0.1`). |
| **Manifests, Lockfile e Código** | Inspeção automatizada de `package.json`, `bun.lock`, `.env.example`, `supabase/`, `src/` e `tests/` + `tsc --noEmit` + `deno check` + `vite build` + `bun audit`. | Nenhuma integração externa/produção e **zero implementação da Etapa 2**. |

---

## 4. Pendências e Pontos de Risco Mantidos Isolados

1. **Sincronização Git entre sandbox e remoto:** o repositório remoto `origin/main` encontra-se alinhado em `97d74b0b8840e6f550c86e7078836eddd95af536`; caso o `git push` automático deste container continue bloqueado por ausência de credenciais HTTPS (`exit 128`), o resultado real será reportado explicitamente para sincronização manual pelo fundador com o SHA do commit gerado.
2. **Rate Limiter em memória (`SlidingWindowRateLimiter`):** adequado para borda Fase 1+2A isolada; antes de escalar múltiplas instâncias em produção (Etapa 5), migrar estado do rate limit para armazenamento compartilhado.
3. **Pendências de Produto Mantidas Abertas (Proibido Inventar):** `D-05` + `PF-01` (Portão Pré-Mídia antes da Etapa 4), `Busca PF-04` (Etapas 3–4) e `ADR-003 §4.1` (durações exatas de restrições/suspensões temporárias e existência/rito de contestação).
