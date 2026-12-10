# ARKA EX — Execução, Limitações Externas (`LIM-01..LIM-06`) e Transição Pós-Etapa 2B

**Commit sincronizado da consolidação Etapa 2B (`B1`..`B7`):** **`ac6bbdbd89e5b1d9e8c5a47cefe91d02763bb7d2`** (`claudiorobertomelo08-blip/arca-ex`).

Este documento distingue com rigor o que **já foi construído e sincronizado no GitHub** na Etapa 2B (`B1`..`B7`), as **limitações remanescentes que dependem de validação ou infraestrutura externa (`LIM-01..LIM-06`)** e os **pré-requisitos obrigatórios antes de produção ou liberação externa da Etapa 3 (App Expo)**.

---

## 1. O que Já Foi Sincronizado no GitHub vs O que Depende de Validação Externa

| Camada | Já Sincronizado no GitHub (`ac6bbdbd89e5b1d9e8c5a47cefe91d02763bb7d2`) | Ainda Depende de Validação / Infraestrutura Externa |
| :--- | :--- | :--- |
| **Código e Migrações B1..B7** | 14 migrações SQL (`000100`..`001400`), `apps/web-public`, `apps/admin-web`, `churchManagementHandlers.ts`, `consumerHubHandlers.ts`, `authConsumerAdapter.ts`, `qrGenerator.ts` (`https://arkaex.com.br` HTTPS lock), `sw.js` (expurgo `arka-ex-*`) e `tests/stage2b/01..07` | Execução de **GitHub Actions CI** independente e teste CLI direto no binário **Deno** real (`LIM-04`, `LIM-05`) |
| **Testes e Builds Locais** | 19/19 arquivos e 99/99 testes aprovados em `PGlite`, `tsc --noEmit`, `vite build` e `next typegen` + `next build` (`apps/web-public` e `apps/admin-web`) | Navegador real + Playwright / Service Worker E2E sob HTTPS real (`LIM-05`) |
| **Banco, Auth & Domínio** | Separação fail-closed `isolated_pglite` vs `supabase_gotrue` (`503` se ausente), endpoints `/.well-known/*` condicionais preparados | Supabase Cloud (`db push`), GoTrue + Google OAuth + Custom Access Token Hook/JWKS + SMTP reais (`LIM-01`, `LIM-02`), store distribuído (`LIM-03`) e DNS/hosts físicos definitivos (`LIM-06`) |

---

## 2. Limitações Externas Registradas (`LIM-01..LIM-06`)

| ID | Limitação no Sandbox Atual | Impacto | Ação Obrigatória na Transição Externa |
| :--- | :--- | :--- | :--- |
| `LIM-01` | **`Stage2Db` em `PGlite` em memória** (`src/server/stage2/db.ts`) | Dados não persistem entre reinícios nem validam conexões reais de pool PostgreSQL gerenciado | Conectar adaptador PostgreSQL persistente ao Supabase Cloud e aplicar `supabase db push` para as **14 migrações** (`000100`..`001400`) |
| `LIM-02` | **GoTrue, Google OAuth e SMTP reais não conectados** | Fluxo consumidor executa em `ARKA_CONSUMER_AUTH_MODE="isolated_pglite"` apenas em dev/testes; Google OAuth em sandbox é bloqueado (`503`) | Configurar `ARKA_CONSUMER_AUTH_MODE="supabase_gotrue"`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, Google OAuth (Supabase Auth) e SMTP transacional; validar Custom Access Token Hook / JWKS para claims `capability` e `aal` |
| `LIM-03` | **`InviteStateNonceStore` e `SlidingWindowRateLimiter` em memória** | Proteções anti-replay e `429` valem por instância única | Substituir por store distribuído compartilhado (Redis/Upstash ou PostgreSQL/Edge gateway) em produção horizontal |
| `LIM-04` | **Runtime `deno` ausente no container (`DENO_NOT_FOUND`)** | Edge Functions (`admin-gateway`, `auth-recovery`, `essential-notifications-dispatch`) testadas via Vitest em Node, sem execução CLI direta no binário Deno | Executar suíte Deno real e `deno check` em pipeline externo/CI antes do deploy das Edge Functions |
| `LIM-05` | **CI independente (GitHub Actions) e HTTP E2E com browser real ausentes no container** | Playwright / Service Worker em browser real e CI externo não rodaram dentro do sandbox | Validar pipeline GitHub Actions no repositório oficial + teste E2E em navegador real (incluindo ciclo SW `install`/`activate`/`ARKA_PURGE_CACHES`, fragmento `#c=` e cookies `Secure` em HTTPS) |
| `LIM-06` | **Domínio/DNS definitivo (`D2B-01`) com origem temporária `https://arkaex.com.br`** | QR Codes atuais fixam estritamente `https://arkaex.com.br` com bloqueio HTTPS/Host spoofing; implantação dual-host real ainda não publicada | Provisionar DNS real para `<dominio>` (`apps/web-public`) e `admin.<domínio>` (`apps/admin-web`), configurar `ARKA_PUBLIC_ORIGIN` / `ARKA_PUBLIC_CALLBACK_URL` e, se o fundador definir outro domínio definitivo, atualizar `APPROVED_CANONICAL_QR_HOSTS` em `qrGenerator.ts` antes de gerar QR impressos definitivos |

---

## 3. Checklist de Transição Externa Antes de Produção (Preservando Construção Isolada da Etapa 3)

1. **Validação CI e Deno no Repositório Sincronizado (`ac6bbdb`):**
   - Executar pipeline **GitHub Actions CI** independente sobre `ac6bbdbd89e5b1d9e8c5a47cefe91d02763bb7d2` + runtime **Deno** real.
2. **Banco de Dados e Segredos de Produção:**
   - Configurar segredos fortes (≥ 32 chars) para `ARKA_INVITE_HMAC_PEPPER`, `ARKA_AUTH_STATE_SECRET`, `SUPABASE_JWT_SECRET` (ou JWKS) e credenciais Supabase; nunca reutilizar valores de `.env.example`.
   - Aplicar as migrações `20261206000100` a `20261206001400` no Supabase Cloud remoto e auditar `ROLE anon` / `authenticated` diretamente no banco hospedado.
3. **Autenticação e Separação de Superfícies (`Estrutura 1A`):**
   - Definir `ARKA_CONSUMER_AUTH_MODE="supabase_gotrue"` em produção (o sistema já falha de forma segura em `503` se GoTrue estiver incompleto).
   - Implantar `apps/web-public` e `apps/admin-web` em hosts físicos/domínios distintos (`https://arkaex.com.br` e `https://admin.arkaex.com.br` ou domínio final `D2B-01`).
   - Revisar a dependência `node:crypto` no middleware de `apps/admin-web` (garantindo runtime Node.js ou substituição por Web Crypto caso implantado em Edge Runtime puro).
4. **Etapa 3 (App Expo) — Continuidade Isolada Autorizada:**
   - Os contratos de consumo e paridade institucional (`mobile` × `web_consumer`), convite QR (`https://arkaex.com.br/i/<church_uuid>#c=<code>`), `/.well-known/*` e `authorize_14_links` em tempo real (`ADR-002`) permanecem preservados como base para o planejamento e os componentes isolados da **Etapa 3**, sem acionar deploy ou infraestrutura remota.
