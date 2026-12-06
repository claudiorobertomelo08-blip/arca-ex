# 06 — Execução Local, Variáveis de Ambiente, Limitações e Riscos

## 1. Variáveis de Ambiente Necessárias (`.env.example` — Sem Segredos)

Todas as variáveis necessárias estão documentadas em `.env.example` apenas com placeholders vazios ou identificadores públicos de audiência:

| Variável | Finalidade | Observação de Segurança |
|---|---|---|
| `SUPABASE_URL` | URL do projeto Supabase | Preencher apenas ao provisionar ambiente Supabase dedicado |
| `SUPABASE_ANON_KEY` | Chave pública `anon` do Supabase | Segura apenas com `FORCE ROW LEVEL SECURITY` e `GRANT` mínimo |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave privilegiada de servidor/Edge | **Uso estrito server-side** (nunca expor em Expo ou Next.js client) |
| `SUPABASE_JWT_SECRET` | Segredo HS256 para validação de tokens nas Edge Functions | **Uso estrito server-side** |
| `GOOGLE_OAUTH_CLIENT_ID` | Client ID do provedor Google no Supabase Auth | Referenciado via `env(GOOGLE_OAUTH_CLIENT_ID)` em `supabase/config.toml` |
| `GOOGLE_OAUTH_CLIENT_SECRET` | Client Secret do provedor Google | **Uso estrito server-side** (`env(GOOGLE_OAUTH_CLIENT_SECRET)`) |
| `ARKA_JWT_ISSUER` | Emissor esperado (`arka-ex-auth`) | Identificador público |
| `ARKA_MOBILE_AUDIENCE` | Audiência de tokens Mobile (`arka_mobile`) | Identificador público (`ADR-001`) |
| `ARKA_ADMIN_AUDIENCE` | Audiência de tokens Admin (`arka_web_admin`) | Identificador público (`ADR-001`) |

---

## 2. Instruções Reproduzíveis de Instalação e Execução Local

1. Instalar dependências (inclui `@electric-sql/pglite` e `vitest` em `devDependencies`):
   ```bash
   npm install
   ```
2. Executar todas as 7 suítes da Etapa 1 sobre o motor PostgreSQL local embarcado (`PGlite`):
   ```bash
   npm run test:stage1
   ```
   Ou com saída detalhada por caso de teste:
   ```bash
   npx vitest run tests/stage1 --reporter=verbose
   ```
3. Verificar tipagem TypeScript estrita e build sem erros:
   ```bash
   npm run lint && npm run build
   ```
4. Caso o ambiente possua **Supabase CLI + Docker** disponíveis em infraestrutura autorizada:
   - Iniciar stack local (`supabase start`), o que aplicará `supabase/config.toml` e as 9 migrações em `supabase/migrations/` na ordem cronológica exata (`000100` a `000900`).

---

## 3. Pendências, Limitações do Ambiente e Pontos de Risco Conhecidos

1. **Execução em `PGlite` (PostgreSQL 19 embarcado) vs Supabase Cloud / GoTrue vivo:**
   - **O que foi testado de verdade:** todas as 9 migrações SQL reais, constraints, índices, triggers, funções `SECURITY DEFINER`, `FORCE ROW LEVEL SECURITY`, `GRANT/REVOKE` por coluna, roles `anon`/`authenticated`/`service_role` (`NOBYPASSRLS` em `anon` e `authenticated`) e os handlers TypeScript das Edge Functions.
   - **Limitação do sandbox AI Studio:** este container não possui Docker daemon nem Supabase Cloud autorizado; portanto, **as migrações NÃO foram aplicadas em instância Supabase remota** e o fluxo real de OAuth Google no GoTrue + emissão real de sessão MFA/2FA (`aal2`) pelo GoTrue permanecem dependentes de testes de integração quando um projeto Supabase real for provisionado pelo fundador.
   - **Boundary das Edge Functions:** `auth-recovery`, `admin-gateway` e `essential-notifications-dispatch` exportam handlers Web-Standard testados com criptografia HS256 real e `SlidingWindowRateLimiter` real, porém recebendo dependências de banco/GoTrue por injeção (ainda sem `Deno.serve(...)` ligado a `SUPABASE_SERVICE_ROLE_KEY` em runtime Deno em nuvem).
2. **Rate Limiter em memória (`SlidingWindowRateLimiter`):**
   - Na Fase 1+2A isolada da Etapa 1, o rate limiter de borda funciona em memória por instância do worker (`SlidingWindowRateLimiter`) combinado com `[auth.rate_limit]` em `supabase/config.toml`. Antes da Etapa 5 em produção multi-instância, recomenda-se respaldar o estado do rate limit distribuído em armazenamento compartilhado (ex.: tabela/RPC dedicada ou Redis/Upstash autorizado).
3. **Bootstrap de `auth.users` → `public.accounts` em Produção:**
   - A função `public.sync_auth_user_to_account(...)` implementa a convergência 1:1 `auth.users ↔ accounts` com preservação de `person_ref` e trava `OBS-38`. Em instância Supabase real, seu acionamento via hook de Auth ou trigger em `auth.users` deve ser habilitado com privilégio `supabase_auth_admin`/`service_role` no provisionamento do projeto.
4. **Pendências de Produto Mantidas Abertas (Proibido Inventar):**
   - **`D-05` + `PF-01`** (Portão Pré-Mídia antes da Etapa 4);
   - **`Busca PF-04`** (composição definitiva do Catálogo Interno para Etapas 3–4);
   - **`ADR-003 §4.1`** (duração exata de restrições/suspensões temporárias e existência/rito de contestação).
5. **Restrição de Rede no Sandbox para `git push`:**
   - Se o push remoto via HTTPS a partir do sandbox falhar por ausência de credencial Git configurada no ambiente isolado, o commit local será gerado com SHA verificável para sincronização pelo fundador.
