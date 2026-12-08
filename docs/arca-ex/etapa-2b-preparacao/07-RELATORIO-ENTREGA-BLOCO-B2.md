# Relatório de Entrega e Evidência Executável — Etapa 2B — Bloco B2 (Pós-Auditoria & Verificação Web/PWA)

**Escopo executado:** Exclusivamente **Bloco B2** (`Capability web_consumer`, paridade `mobile` × `web_consumer` sem privilégio por canal, isolamento soberano `403`, extração da gestão institucional compartilhada `/api/churches/:churchId/*`, camada criptográfica de convites QR, correções pós-auditoria de `b317c8a852f37947ca42365aca574029a434da85` e verificação de integração Web/PWA sobre o commit de referência `fd088abe97f87678229941bae01db6672adc5db7`).  
**Estado real do fluxo Web/PWA no B2:** O Bloco B2 conclui a camada de backend, segurança criptográfica, APIs (`/api/invites/*`, `/api/churches/:churchId/*`), paridade de canal e o utilitário cliente isolado `src/lib/inviteFragment.ts`, **porém o fluxo completo de interface Web/PWA NÃO está integralmente concluído neste bloco** devido à **pendência explícita** da criação de `apps/web-public` (`Bloco B3`) e da página/componente `/i/[churchId]` (`Bloco B5`).  
**Base de referência:** `04-PLANO-IMPLEMENTACAO-E-ACEITE-E2B.md` · `03-CONTRATOS-E-INTERFACES-E2B.md` · `05-FLUXO-HASH-CONVITE-E-HARDENING-B1.md` · `06-RELATORIO-VALIDACAO-FINAL-B1.md` · Decisões `D2B-01..D2B-09`, `ADR-001 Rev.1`, `ADR-002 Rev.1`, `ADR-003`, `ADR-004`.  
**Limites de autorização:** **Bloco B3 NÃO iniciado**, **nenhum deploy realizado**, **nenhuma migration aplicada no Supabase remoto**, **nenhum segredo real configurado**, **nenhuma alteração em produção**, **nenhuma integração externa com credenciais reais**, e **nenhuma alteração retroativa** nas migrations `000100..001000` (Etapas 1 e 2) nem nas migrations do Bloco B1 (`001100..001300`).

---

## 1. Inventário de Arquivos Criados e Alterados no Bloco B2 (Incluindo Correções Pós-Auditoria)

| Status | Caminho | Finalidade no Bloco B2 |
|---|---|---|
| Atualizado | `supabase/functions/_shared/security.ts` | Suporte a `web_consumer` (`arka_web_consumer`), classe `church_management` (`mobile`, `web_consumer`, `web_admin`), `mobile_or_web_consumer`, rate limits B2, `FORBIDDEN_AUDIT_KEY_PATTERN` + `redactInviteSecrets` (cobrindo também `#c=` em fragmentos), cabeçalhos `no-store`/`no-referrer`, CSRNG `>= 24 bytes`, `ARKA_INVITE_HMAC_PEPPER`, envelope AES-256-GCM (`ARKA_AUTH_STATE_SECRET`), `constantTimeEqual` e aviso formal de instância única em `InviteStateNonceStore`. |
| Atualizado | `supabase/functions/admin-gateway/index.ts` | Roteamento de `/churches/*` para classe `church_management` (`mobile`, `web_consumer`, `web_admin`) mantendo `403` absoluto em `/admin/*`, `/sovereign/*` e `/financial/*` para `mobile` e `web_consumer`. |
| Atualizado | `supabase/functions/essential-notifications-dispatch/index.ts` | Documentação explícita do bloqueio `403` para `mobile` e `web_consumer` via `assertRouteCapability(claims, 'web_admin', jwtConfig)`. |
| Atualizado | `.env.example` | Chaves de ambiente `ARKA_WEB_CONSUMER_AUDIENCE="arka_web_consumer"`, `ARKA_INVITE_HMAC_PEPPER=""` e `ARKA_AUTH_STATE_SECRET=""` (placeholders vazios; zero segredos reais). |
| Atualizado | `src/types/stage2.ts` | Correção de enum de vínculo `'left'` → `'ended_by_user'` alinhado ao PostgreSQL (`ADR-002`). |
| Criado | `src/types/stage2b.ts` | Contratos tipados da Etapa 2B, incluindo `ResolveInviteRequestBody` e `AcceptInviteRequestBody` (POST JSON body). |
| Criado *(pós-auditoria)* | `src/lib/inviteFragment.ts` | Utilitário puro Web-Standard (`extractInitialHttpPathFromJoinLink` e `extractAndScrubInviteFragment`) pronto e testado isoladamente, **ainda não conectado** a página/componente Web/PWA (pendência explícita B3/B5). |
| Atualizado | `src/server/stage2/crypto.ts` | Adição de `webConsumerAudience` opcional em `getJwtValidationConfig()` sem quebrar Etapas 1 e 2. |
| Atualizado | `src/server/stage2/db.ts` | Executor `asAnon` para resolução pública com `ROLE anon`. |
| Criado + Atualizado *(pós-auditoria)* | `src/server/shared/churchManagementHandlers.ts` | Camada compartilhada `/api/churches/:churchId/*` (`14 elos` + `ADR-002` + `x-church-context`) e gestão de convites; corrigido para emitir `joinPath: "/i/{churchId}#c={rawCode}"` (fragmento `#c=`, exibido uma única vez em `activate`/`rotate` com `no-store` e `no-referrer`; nunca retornado em `GET /invites`). |
| Atualizado | `src/server/stage2/router.ts` | Delegação limpa de `/api/admin/churches/:churchId/*` para `handleChurchManagementSubPath` (`allowInviteManagement: false`), preservando escopo negativo Stage 2 (`qr-code` → `404`). |
| Criado + Atualizado *(pós-auditoria)* | `src/server/stage2b/router.ts` | Roteador Stage 2B com isolamento `403` (`/api/admin/*`, `/api/auth/session`, `/api/auth/mfa/*`, `/api/sovereign/*`, `/api/financial/*`); corrigido para restringir `/api/invites/resolve` exclusivamente a **`POST`** (corpo JSON, rejeitando `GET` com **`405 Allow: POST`**) e bloquear qualquer código bruto na query string (`?c=`, `?inviteCode=`, `?code=`) com **`400 FORBIDDEN_RAW_CODE_IN_QUERY_STRING`** em `/api/invites/resolve` e `/api/invites/accept`. |
| Atualizado | `server.ts` | Instanciação compartilhada de `InviteStateNonceStore` e roteamento de `/api/invites`, `/api/invites/*` e `/api/churches/*` para `handleStage2bRequest`. |
| Criado + Atualizado *(pós-auditoria)* | `tests/stage2b/02-capabilities-parity-and-isolation.test.ts` | 5 suítes executáveis em `PGlite` cobrindo `503` fail-closed, paridade `D2B-03/D2B-05`, link QR em fragmento `#c=`, prova de URL HTTP inicial sem código, remoção cliente com `history.replaceState`, bloqueio `405`/`400` de `GET` e query string, `POST` Web e Mobile sem `GET`, criptografia HMAC + AES-GCM + `HttpOnly`, anti-replay `409`, matriz `D2B-08`/`D2B-09`, rate limit `429` e revogação imediata `ADR-002`. |
| Atualizado *(não executado por falta de `deno`)* | `tests/deno/edge_functions_real_deno.test.ts` | Casos `web_consumer` (`403` em `/admin/*`, `/sovereign/*`, `essential-notifications-dispatch`; `200` em `/churches/*`). |
| Atualizado *(pós-auditoria)* | `docs/arca-ex/etapa-2b-preparacao/{03,04,05,07}*.md` | Harmonização documental do fluxo de convite com fragmento `#c=`, `history.replaceState`, `POST /api/invites/resolve`, limitação de `InviteStateNonceStore` em instância única e clareza de evidências/Git. |

---

## 2. Correção Pós-Auditoria do Fluxo de Convite QR (`#c=` + `history.replaceState` + `POST`)

### 2.1 Problema Corrigido
Na revisão do commit `b317c8a852f37947ca42365aca574029a434da85`, `joinPath` usava query string (`/i/{churchId}?c={rawCode}`) e `/api/invites/resolve` aceitava `GET ?c=`, fazendo o código bruto circular na requisição HTTP inicial, URL de navegador e possíveis logs de proxy/acesso.

### 2.2 Novo Contrato Validado no Bloco B2
1. **Emissão/Rotação (uma única vez ao gestor autorizado):** `POST /api/churches/:churchId/invites/{activate,rotate}` retorna `joinPath: "/i/{churchId}#c={rawCode}"` sob `Cache-Control: no-store` e `Referrer-Policy: no-referrer`. `GET /api/churches/:churchId/invites` retorna somente metadados mascarados (`tokenPrefix`, `status`, datas) sem `joinPath`, `rawCode` ou hash.
2. **Abertura do QR/Link no navegador:** por definição de URI, o fragmento `#c={rawCode}` **não é enviado pelo navegador na requisição HTTP inicial** para `/i/{churchId}` (`extractInitialHttpPathFromJoinLink` produz exclusivamente `/i/{churchId}`).
3. **Processamento cliente (contrato pronto para B3/Web):** `extractAndScrubInviteFragment(location, history)` lê `#c={rawCode}` da memória do navegador e chama imediatamente `history.replaceState(null, '', '/i/{churchId}')`, removendo o fragmento da barra de endereços e do histórico antes de seguir o fluxo.
4. **Resolução (`POST /api/invites/resolve` exclusivo):**
   - Cliente Web/PWA e cliente Mobile enviam `{ churchId, inviteCode }` no corpo JSON de `POST /api/invites/resolve`;
   - `GET /api/invites/resolve` (ou qualquer método ≠ `POST`) é rejeitado com **`405 METHOD_NOT_ALLOWED`** e `Allow: POST`;
   - Qualquer tentativa de enviar `?c=`, `?inviteCode=` ou `?code=` na query string de `/api/invites/resolve` ou `/api/invites/accept` é rejeitada com **`400 FORBIDDEN_RAW_CODE_IN_QUERY_STRING`**;
   - Preserva integralmente `ARKA_INVITE_HMAC_PEPPER`, double-verifier PostgreSQL (`001200`), cookie `HttpOnly; SameSite=Lax; Path=/` (`Secure` em HTTPS/produção) cifrado com AES-256-GCM (`ARKA_AUTH_STATE_SECRET`), consumo único de `nonce`, expiração, proteção CSRF `Origin`, `expressConfirmed === true`, `Referrer-Policy: no-referrer` e `Cache-Control: no-store`.
5. **Fluxo Mobile (`capability: 'mobile'`):** envia `{ churchId, inviteCode }` em `POST /api/invites/resolve` e `POST /api/invites/accept` no corpo JSON, sem depender de `GET`.
6. **Sanitização de logs e auditoria:** `FORBIDDEN_AUDIT_KEY_PATTERN` e `redactInviteSecrets` bloqueiam e mascaram chaves sensíveis, hex-64 e URLs tanto com `?c=` quanto com `#c=`.

### 2.3 Verificação da Integração Web/PWA (`/i/:churchId`) — Pendência Explícita de B3/B5

A inspeção completa da árvore atual do repositório (`apps/`, `src/`, `server.ts`) confirmou objetivamente que:
1. **Não existe interface pública Web/PWA nem rota `/i/:churchId` no código atual:**
   - `apps/` contém exclusivamente `apps/admin-web/` (Painel Administrativo da Etapa 2); `apps/web-public/` **não existe** ainda (sua criação pertence ao **Bloco B3**, não autorizado nesta rodada).
   - `src/App.tsx` e `src/components/stage2/*` (`AdminAuthGate`, `AdminShell`, `ChurchAdminPanel`, `SovereignAdminPanel`, `TotpChallengeModal`) pertencem exclusivamente à SPA administrativa da Etapa 2 (`web_admin`), não devendo abrigar rotas de consumidor público (`web_consumer`) nem contornar a separação `Estrutura 1A`.
2. **Situação de `src/lib/inviteFragment.ts`:** o utilitário (`extractAndScrubInviteFragment` e `extractInitialHttpPathFromJoinLink`) está implementado e validado em teste unitário + contrato HTTP de API em `tests/stage2b/02-capabilities-parity-and-isolation.test.ts`, **mas ainda não possui conexão real com página ou componente Web/PWA em execução**.
3. **Componentes/páginas exatos que precisam ser criados para concluir a integração na UI Web/PWA (escopo futuro autorizado em B3/B5):**
   - **No Bloco B3 (`apps/web-public`):** fundação da aplicação pública separada (`apps/web-public/package.json`, `next.config.ts`, `src/middleware.ts`, `src/app/layout.tsx`, `src/app/api/[...path]/route.ts`).
   - **No Bloco B5 (`apps/web-public` — rota `/i/[churchId]`):**
     - `apps/web-public/src/app/i/[churchId]/page.tsx` (*Server Component* emitindo `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, `noindex, nofollow` e zero scripts/analytics externos);
     - `apps/web-public/src/components/invites/InviteResolverClient.tsx` *(Client Component conectado em `/i/[churchId]/page.tsx`)* responsável por:
       1. Chamar `extractAndScrubInviteFragment(window.location, window.history)` na montagem para ler `#c=<rawCode>` e removê-lo imediatamente via `history.replaceState(null, '', '/i/' + churchId)`;
       2. Enviar `{ churchId, inviteCode }` no corpo JSON de `POST /api/invites/resolve` (`credentials: 'include'`);
       3. Tratar em tela todos os estados (`ok_valid`, `not_found`, `church_not_verified`, `not_accepting_memberships`, `invite_inactive_or_rotated` para convite expirado/pausado/rotacionado/revogado, além de `401`/`403`/`409`/`429` no aceite);
       4. Exibir e exigir clique em confirmação expressa (`expressConfirmed: true`) antes de chamar `POST /api/invites/accept`;
       5. Garantir zero escrita de código/prova HMAC em `localStorage`, `sessionStorage` ou `Cache Storage` (`sw.js`).
4. **Classificação oficial:** esta integração de UI Web/PWA fica registrada como **pendência explícita pós-B2 (dependente de B3/B5)**; portanto, **o fluxo Web/PWA ponta a ponta na interface NÃO é declarado integralmente concluído no Bloco B2** — o Bloco B2 entrega integralmente apenas o backend/API, a segurança criptográfica, o modelo de capabilities/paridade e o helper isolado pronto para conexão futura.

---

## 3. Limitação Formalizada do Armazenamento de Nonce (`InviteStateNonceStore`)

- **Implementação atual no Bloco B2:** `InviteStateNonceStore` (`supabase/functions/_shared/security.ts`) utiliza um `Map<string, number>` em memória local com limpeza por `exp`.
- **Escopo real da garantia:** no ambiente isolado e em implantações de **única instância/processo**, garante consumo atômico e bloqueio anti-replay (`409 INVITE_STATE_ALREADY_CONSUMED`). **NÃO oferece proteção anti-replay distribuída entre múltiplas réplicas horizontais ou funções serverless sem afinidade de estado.**
- **Pré-requisito obrigatório de produção e escala:** antes de operar com múltiplas instâncias paralelas em produção, é **obrigatório** substituir o armazenamento em memória por registro atômico compartilhado (por exemplo Redis `SET NX PX` ou tabela PostgreSQL com `INSERT ... ON CONFLICT DO NOTHING`), mantendo o contrato `consume(nonce, expMs)`.
- **Regra de integridade desta entrega:** nenhuma proteção distribuída de nonce é declarada como implementada no Bloco B2, e nenhuma migration ou integração remota foi criada nesta etapa para esse fim.

---

## 4. Separação Rigorosa das Evidências de Validação e Logs Brutos

### 4.1 Classificação Honesta por Tipo de Verificação

| Categoria | Itens | Status Real | Escopo / Observação |
|---|---|---|---|
| **Testes efetivamente executados no sandbox (`PGlite` + Vitest)** | `npm run test:stage2b` (`13/13`), `npm run test:stage1` (`35/35`), `npm run test:stage2` (`12/12`), `npm run test:all` (`60/60`) | **EXECUTADO E APROVADO (60/60)** | Executados localmente em `2026-12-08T14:10:58Z–14:12:45Z` contra PostgreSQL real simulado via `@electric-sql/pglite` com `ROLE anon`, `ROLE authenticated`, HMAC/AES-GCM e handlers Web-Standard. |
| **Verificações de tipagem e bundle no sandbox** | `npm run lint` (`tsc --noEmit`), `npm run build` (`vite build`) | **EXECUTADO E APROVADO (0 erros)** | Executados localmente após a última edição de código/teste (`1666` módulos transformados em `609ms`). |
| **Testes apenas escritos/atualizados — NÃO executados por ausência de runtime** | `tests/deno/edge_functions_real_deno.test.ts` | **NÃO EXECUTADO NO RUNTIME DENO** | Atualizado com cobertura `web_consumer`, porém `which deno` retornou `DENO_NOT_INSTALLED` no container. As funções Edge compartilhadas (`_shared/security.ts`, `admin-gateway/index.ts`, `essential-notifications-dispatch/index.ts`) foram executadas via Vitest em `test:stage2b` e `test:stage2`, mas o comando `deno test` real **ainda precisa rodar em host/CI com Deno**. |
| **CI independente (GitHub Actions)** | Workflows remotos no GitHub | **NÃO CONFIRMADO / NÃO EXECUTADO POR ESTE SANDBOX** | Este sandbox não executa nem consulta GitHub Actions; nenhuma execução de CI independente é declarada neste relatório. |

### 4.2 Tabela Consolidada de Resultados Declarados pelo Ambiente Isolado

| # | Comando executado no sandbox | Arquivos | Aprovados | Falhos | Ignorados | Duração | Status |
|---|---|---|---|---|---|---|---|
| 1 | `npm run test:stage2b` | 2 | **13** | **0** | **0** | `8.56s` | **APROVADO** |
| 2 | `npm run test:stage1` | 7 | **35** | **0** | **0** | `29.66s` | **APROVADO** |
| 3 | `npm run test:stage2` | 3 | **12** | **0** | **0** | `14.32s` | **APROVADO** |
| 4 | `npm run test:all` | 12 | **60** | **0** | **0** | `52.15s` | **APROVADO** |
| 5 | `npm run lint` (`tsc --noEmit`) | — | — | **0 erros** | — | — | **APROVADO** |
| 6 | `npm run build` (`vite build`) | — | — | **0 erros** | — | `609ms` | **APROVADO** |
| 7 | `which deno` | — | — | — | — | — | `DENO_NOT_INSTALLED` |

### 4.3 Logs Brutos Registrados no Ambiente Isolado (`2026-12-08T14:10:58Z–14:12:48Z`)

```text
=== 1. npm run test:stage2b ===
> react-example@0.0.0 test:stage2b
> vitest run tests/stage2b/
 RUN  v5.1.2 /app/applet
 ✓ tests/stage2b/01-sql-projection-invites-and-reentry.test.ts (8 tests) 7303ms
 ✓ tests/stage2b/02-capabilities-parity-and-isolation.test.ts (5 tests) 8066ms
   ✓ Etapa 2B — Bloco B2: Capabilities (web_consumer/mobile parity), Isolamento Soberano (403) e Criptografia de Convites QR (5)
     ✓ enforces D2B-03/D2B-05 parity (mobile & web_consumer manage own church, 403 without 14 links/context/wrong church, 403 on sovereign/admin/financial + Edge) 403ms
     ✓ enforces B2 rate limiting (429 Retry-After) on invite_resolve, invite_accept, invite_manage & church_management_mutations 436ms
 Test Files  2 passed (2)
      Tests  13 passed (13)
   Start at  14:10:58
   Duration  8.56s (tests 99%, import 1%)

=== 2. npm run test:stage1 ===
> react-example@0.0.0 test:stage1
> vitest run tests/stage1/
 RUN  v5.1.2 /app/applet
 ✓ tests/stage1/06-data-protection-audit-and-d04.test.ts (5 tests) 11709ms
 ✓ tests/stage1/04-moderation-and-artist-integrity.test.ts (4 tests) 11984ms
 ✓ tests/stage1/02-church-isolation-and-realtime-revocation.test.ts (2 tests) 12301ms
 ✓ tests/stage1/07-negative-scope-verification.test.ts (3 tests) 11673ms
 ✓ tests/stage1/05-mobile-admin-separation-and-google-obs38.test.ts (7 tests) 12106ms
 ✓ tests/stage1/03-mandatory-membership-for-prayer.test.ts (7 tests) 12404ms
 ✓ tests/stage1/01-canonical-14-links.test.ts (7 tests) 3426ms
 Test Files  7 passed (7)
      Tests  35 passed (35)
   Start at  14:11:08
   Duration  29.66s (tests 99%, import 1%)

=== 3. npm run test:stage2 ===
> react-example@0.0.0 test:stage2
> vitest run tests/stage2/
 RUN  v5.1.2 /app/applet
 ✓ tests/stage2/02-church-admin-14links-rls-and-revocation.test.ts (4 tests) 11178ms
 ✓ tests/stage2/03-sovereign-panel-adr003-adr004-obs10.test.ts (3 tests) 11393ms
 ✓ tests/stage2/01-auth-2fa-and-capability.test.ts (5 tests) 13583ms
   ✓ Stage 2 — 01 Auth, RFC 6238 2FA, Capability Isolation, Rate Limit 2B & Next.js Middleware (5)
     ✓ requires first-run isolated claim, hashes credentials via scrypt, and prevents double claim 403ms
     ✓ enrolls and verifies RFC 6238 TOTP (aal1 -> aal2), blocks code replay, and protects sovereign routes 300ms
     ✓ enforces Rate Limit Fase 2B (60 req/min -> 429 Retry-After), negative scope 404, and Next.js middleware/route handlers 2281ms
 Test Files  3 passed (3)
      Tests  12 passed (12)
   Start at  14:11:38
   Duration  14.32s (tests 99%, import 1%)

=== 4. npm run test:all ===
> react-example@0.0.0 test:all
> vitest run tests/stage1/ tests/stage2/ tests/stage2b/
 RUN  v5.1.2 /app/applet
 ✓ tests/stage1/02-church-isolation-and-realtime-revocation.test.ts (2 tests) 10770ms
 ✓ tests/stage1/03-mandatory-membership-for-prayer.test.ts (7 tests) 11063ms
 ✓ tests/stage2/01-auth-2fa-and-capability.test.ts (5 tests) 21603ms
 ✓ tests/stage1/04-moderation-and-artist-integrity.test.ts (4 tests) 10293ms
 ✓ tests/stage1/05-mobile-admin-separation-and-google-obs38.test.ts (7 tests) 10904ms
 ✓ tests/stage1/06-data-protection-audit-and-d04.test.ts (5 tests) 10815ms
 ✓ tests/stage1/07-negative-scope-verification.test.ts (3 tests) 10604ms
 ✓ tests/stage2/03-sovereign-panel-adr003-adr004-obs10.test.ts (3 tests) 11306ms
 ✓ tests/stage2/02-church-admin-14links-rls-and-revocation.test.ts (4 tests) 12285ms
 ✓ tests/stage2b/01-sql-projection-invites-and-reentry.test.ts (8 tests) 11817ms
 ✓ tests/stage2b/02-capabilities-parity-and-isolation.test.ts (5 tests) 13807ms
 ✓ tests/stage1/01-canonical-14-links.test.ts (7 tests) 3683ms
 Test Files  12 passed (12)
      Tests  60 passed (60)
   Start at  14:11:53
   Duration  52.15s (tests 99%, import 1%)

=== 5. npm run lint ===
> react-example@0.0.0 lint
> tsc --noEmit
(exit code 0)

=== 6. npm run build (vite build) ===
> react-example@0.0.0 build
> vite build
vite v8.4.1 building client environment for production...
transforming...
✓ 1666 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                   1.34 kB │ gzip:   0.62 kB
dist/assets/index-BxCVaekK.css   28.72 kB │ gzip:   5.74 kB
dist/assets/index-vPksmwZJ.js   540.66 kB │ gzip: 151.29 kB
✓ built in 609ms

=== 7. which deno ===
DENO_NOT_INSTALLED
```

---

## 5. Esclarecimento Documental sobre Git, Sincronização e Repositório Oficial

Para evitar qualquer contradição entre a capacidade técnica do sandbox e o histórico real de commits do repositório `claudiorobertomelo08-blip/arca-ex`:

1. **Impossibilidade técnica direta dentro do sandbox:** `git status` executado em `/app/applet` retorna `fatal: not a git repository (or any of the parent directories): .git`, e não há CLI `gh` nem credenciais Git instaladas neste container. Portanto, `git commit` e `git push` **nunca** são executados diretamente de dentro do sandbox.
2. **Sincronização posterior externa:** o ambiente de hospedagem/operador sincroniza externamente os arquivos do workspace `/app/applet` para o repositório oficial no GitHub após cada rodada (como ocorreu na publicação dos commits anteriores no GitHub, inclusive `b317c8a852f37947ca42365aca574029a434da85` e o commit de referência `fd088abe97f87678229941bae01db6672adc5db7`).
3. **Estado no momento da geração deste relatório:** todas as atualizações descritas nesta verificação final estão gravadas no workspace local do sandbox e **aguardam sincronização/commit externo** no repositório `claudiorobertomelo08-blip/arca-ex` (este documento **não** reivindica nem antecipa hash de commit de saída antes da publicação efetiva no GitHub).

---

## 6. Checklist de Preservação das Decisões e Regressão

| Requisito / Decisão | Evidência Verificada após as Correções |
|---|---|
| `D2B-01..D2B-09` & `ADR-001 Rev.1` & `ADR-002 Rev.1` | 100% preservados nas migrations B1 (`001100..001300`) e nos testes `stage2b` (`13/13`). |
| Paridade `mobile` × `web_consumer` (`D2B-03`/`D2B-05`) | Testada ponta a ponta em `/api/churches/:churchId/*` + Edge `admin-gateway` exigindo `14 elos`, conta ativa, vínculo ativo e `x-church-context`. |
| Isolamento soberano `web_admin` (`403`) | `mobile` e `web_consumer` bloqueados com `403` em `/api/admin/*`, `/api/auth/session`, `/api/auth/mfa/*`, `/api/sovereign/*`, `/api/financial/*`, Edge admin/sovereign/dispatch. |
| Igreja `verified` + `accepting_memberships` | Igrejas `pending`/`rejected` bloqueadas para convite QR (`403`); `accepting_memberships=false` bloqueia `resolve` e `accept` via HTTP sem alterar vínculos ativos. |
| Confirmação expressa + vínculo básico sem cargos | `expressConfirmed === true` obrigatório; `?role=admin&skipConfirm=1` ignorados; `membership_role_assignments` com `0` linhas criadas pelo convite. |
| Matriz `D2B-08` + Pausa/Reativação/Rotação/Revogação (`D2B-09`) | Validada por RPC (`01-...`) e por HTTP (`02-...`: `active`, `blocked`, `removed_by_church`, `rejected`, `pending`, `ended_by_user`, pause/resume/rotate/revoke). |
| Privacidade de igrejas `pending` | Presença excluída de listagens/sitemap; apenas resolução individual por slug com projeção mínima e zero conteúdos (`01-...`). |
| Segurança do fluxo de convite (`#c=` + `POST`) | Backend `POST /api/invites/resolve` (`405` em GET, `400` em query `?c=`) + `src/lib/inviteFragment.ts` (`#c=` + `history.replaceState`) testados em nível de API/unitário; **integração real em página Web/PWA `/i/[churchId]` classificada como pendência explícita para B3/B5**. |
| Regressão das Etapas 1 e 2 | `test:stage1` (`35/35`) e `test:stage2` (`12/12`) 100% aprovados; zero alterações retroativas nas migrations `000100..001000`. |

---

## 7. Riscos Residuais e Próximos Passos Autorizados

1. **Pendência explícita de UI Web/PWA (escopo B3/B5):** `apps/web-public/src/app/i/[churchId]/page.tsx` e seu Client Component (`InviteResolverClient.tsx`) ainda não existem dentro do Bloco B2; `src/lib/inviteFragment.ts` está pronto e testado isoladamente, mas ainda **não conectado** a uma página pública real nem testado em integração de UI (logo, o fluxo Web/PWA ponta a ponta na interface não está concluído no B2).
2. **Demais riscos residuais registrados:** (a) `InviteStateNonceStore` em memória local limitado a instância única (pré-requisito obrigatório de produção multi-instância: armazenamento atômico compartilhado via Redis/PostgreSQL); (b) `tests/deno/edge_functions_real_deno.test.ts` não executado neste sandbox por ausência do binário `deno` (`DENO_NOT_INSTALLED`); (c) configuração obrigatória de `ARKA_INVITE_HMAC_PEPPER`, `ARKA_AUTH_STATE_SECRET`, HTTPS (`Secure`) e Custom Access Token Hook GoTrue antes de produção.
3. **Próximo passo:** Encerrar esta verificação do **Bloco B2** e aguardar nova auditoria independente do ChatGPT e decisão expressa do fundador antes de autorizar o **Bloco B3**.
