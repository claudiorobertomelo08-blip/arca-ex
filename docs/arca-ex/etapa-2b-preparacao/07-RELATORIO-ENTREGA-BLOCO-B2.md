# Relatório de Entrega e Evidência Executável — Etapa 2B — Bloco B2

**Escopo executado:** Exclusivamente **Bloco B2** (`Capability web_consumer`, paridade `mobile` × `web_consumer` sem privilégio por canal, isolamento soberano `403`, extração da gestão institucional compartilhada `/api/churches/:churchId/*` e camada criptográfica de servidor para convites QR).  
**Base de referência:** `04-PLANO-IMPLEMENTACAO-E-ACEITE-E2B.md` · `03-CONTRATOS-E-INTERFACES-E2B.md` · `05-FLUXO-HASH-CONVITE-E-HARDENING-B1.md` · `06-RELATORIO-VALIDACAO-FINAL-B1.md` · Decisões `D2B-01..D2B-09`, `ADR-001 Rev.1`, `ADR-002 Rev.1`, `ADR-003`, `ADR-004`.  
**Declaração de governança:** **Bloco B3 NÃO iniciado**, **nenhum deploy realizado**, **nenhuma migration aplicada no Supabase remoto**, **nenhuma alteração em produção**, **nenhuma alteração retroativa** nas migrations `000100..001000` (Etapas 1 e 2) nem nas migrations do Bloco B1 (`001100..001300`).

---

## 1. Inventário Completo de Arquivos Criados e Alterados no Bloco B2

| Status | Caminho | Finalidade no Bloco B2 |
|---|---|---|
| Atualizado | `supabase/functions/_shared/security.ts` | Suporte a `web_consumer` (`arka_web_consumer`), classe `church_management` (`mobile`, `web_consumer`, `web_admin`), `mobile_or_web_consumer`, limites de rate B2, expansão de `FORBIDDEN_AUDIT_KEY_PATTERN` + `redactInviteSecrets`, cabeçalhos `no-store`/`no-referrer`, CSRNG `>= 24 bytes`, `ARKA_INVITE_HMAC_PEPPER`, envelope AES-256-GCM (`ARKA_AUTH_STATE_SECRET`), `constantTimeEqual` e `InviteStateNonceStore`. |
| Atualizado | `supabase/functions/admin-gateway/index.ts` | Mapeamento de `/churches/*` para classe `church_management` com suporte a `mobile`, `web_consumer` e `web_admin`, preservando `403` absoluto em `/admin/*`, `/sovereign/*` e `/financial/*` para `mobile` e `web_consumer`. |
| Atualizado | `supabase/functions/essential-notifications-dispatch/index.ts` | Documentação explícita do bloqueio `403` para `mobile` e `web_consumer` via `assertRouteCapability(claims, 'web_admin', jwtConfig)`. |
| Atualizado | `.env.example` | Inclusão das chaves de ambiente `ARKA_WEB_CONSUMER_AUDIENCE="arka_web_consumer"`, `ARKA_INVITE_HMAC_PEPPER=""` e `ARKA_AUTH_STATE_SECRET=""` (sem valores reais/segredos). |
| Atualizado | `src/types/stage2.ts` | Correção do enum de status de vínculo `'left'` → `'ended_by_user'` alinhado ao PostgreSQL (`ADR-002`). |
| Criado | `src/types/stage2b.ts` | Contratos tipados da Etapa 2B (projeção pública, estados de convite, metadados sem segredo e payloads de aceite/gestão). |
| Atualizado | `src/server/stage2/crypto.ts` | Adição de `webConsumerAudience` opcional ao `getJwtValidationConfig()` mantendo compatibilidade integral com Etapas 1 e 2. |
| Atualizado | `src/server/stage2/db.ts` | Adição do executor `asAnon` ao `Stage2Db` para resolução pública estrita com `ROLE anon`. |
| Criado | `src/server/shared/churchManagementHandlers.ts` | Camada compartilhada de gestão institucional (`/api/churches/:churchId/*`) extraída de Stage 2, com paridade `mobile`/`web_consumer`/`web_admin`, validação obrigatória de `x-church-context` (`p_context_church_id`), `authorize_14_links`, revogação imediata `ADR-002` e endpoints de gestão de convites/QR (`/invites`, `/invites/{activate,pause,resume,rotate,revoke}`). |
| Atualizado | `src/server/stage2/router.ts` | Delegação limpa de `/api/admin/churches/:churchId/*` para `handleChurchManagementSubPath` com `allowInviteManagement: false`, preservando `ALLOWED_MODERATION_STATUSES`, `ALLOWED_MODERATION_ACTIONS` e escopo negativo (`qr-code` → `404`). |
| Criado | `src/server/stage2b/router.ts` | Roteador HTTP da Etapa 2B (`/api/churches/*`, `/api/invites/resolve`, `/api/invites/accept`) com bloqueio `403` na superfície restrita (`/api/admin/*`, `/api/auth/session`, `/api/auth/mfa/*`, `/api/sovereign/*`, `/api/financial/*`), checagem CSRF `Origin`, cookie `HttpOnly` AES-GCM e consumo único de nonce. |
| Atualizado | `server.ts` | Instanciação compartilhada de `InviteStateNonceStore` e roteamento de `/api/invites`, `/api/invites/*` e `/api/churches/*` para `handleStage2bRequest`, preservando todas as rotas de Stage 2. |
| Criado | `tests/stage2b/02-capabilities-parity-and-isolation.test.ts` | Suíte executável completa (5 cenários integrados com `PGlite` real) cobrindo fail-closed `503` de segredos, paridade `D2B-03/D2B-05`, isolamento `403` HTTP+Edge, criptografia de convites, anti-replay, `D2B-08`/`D2B-09`, rate limits `429` e revogação imediata `ADR-002`. |
| Atualizado | `tests/deno/edge_functions_real_deno.test.ts` | Adição de casos `web_consumer` (`arka_web_consumer`) validando `403` em `/admin/*`, `/sovereign/*` e `essential-notifications-dispatch` e `200` em `/churches/*`. |

---

## 2. Arquitetura de Capabilities, Paridade `D2B-03`/`D2B-05` e Isolamento `403`

### 2.1 Modelo de Capabilities e Binding de Audiência
- **`mobile`** (`aud: arka_mobile`): aplicativo Expo.
- **`web_consumer`** (`aud: arka_web_consumer`): Web/PWA pública (`D2B-03`).
- **`web_admin`** (`aud: arka_web_admin`): painel administrativo separado (`apps/admin-web`).

Na validação JWT (`verifyHs256Jwt` / `assertRouteCapability`), o canal é autenticado com correspondência estrita entre `capability` e `aud`. Nenhum token é rejeitado ou privilegiado apenas por estética de payload: se a claim `capability` divergir da audiência configurada ou se o `aal` exigido (`aal2` para painel soberano/admin) estiver ausente, a requisição falha em `401`/`403`.

### 2.2 Classe `church_management` sem Privilégio pelo Canal
Em `/api/churches/:churchId/*` (`src/server/stage2b/router.ts` → `handleSharedChurchManagementRequest`) e no Edge `admin-gateway` (`/churches/*`):
1. São aceitas as capabilities `'mobile'`, `'web_consumer'` e `'web_admin'` **exclusivamente** como canais de acesso equivalentes.
2. O canal **nunca** concede permissão por si só: cada operação executa sob `db.asAuthenticatedRls(claims, ...)` no PostgreSQL validando `auth.uid()`, conta ativa, `church_memberships.status = 'active'` em tempo real (`ADR-002`), `p_context_church_id` (quando `x-church-context` é enviado, divergência retorna `403` imediato antes da consulta) e os **14 elos** (`authorize_14_links`).
3. Membro ativo sem cargos, líder de outro ministério/unidade fora do escopo ou gestor de outra igreja recebe **`403`** tanto em `'mobile'` quanto em `'web_consumer'`.

### 2.3 Superfície Restrita Soberana e Exclusiva `web_admin` (`403` Determinístico)
Tanto `'mobile'` quanto `'web_consumer'` recebem **`403`** determinístico (HTTP e Edge) em:
- `/api/admin/*`
- `/api/auth/session` e `/api/auth/mfa/*`
- `/api/sovereign/*` e `/sovereign/*` (Edge)
- `/api/financial/*` e `/financial/*` (Edge)
- `/admin/*` (Edge `admin-gateway`)
- `essential-notifications-dispatch` (Edge)

`'web_admin'` permanece integralmente subordinado ao vínculo `aud = arka_web_admin`, `aal2` em rotas sensíveis e `is_sovereign_admin()` para administração da plataforma.

---

## 3. Camada Criptográfica de Convites QR, Gestão de Segredos e Fluxos

### 3.1 Geração, Derivação e Armazenamento Sem Texto Puro (`Fail-Closed`)
1. **Segredos de servidor obrigatórios (`getInviteServerSecrets`):**
   - `ARKA_INVITE_HMAC_PEPPER` e `ARKA_AUTH_STATE_SECRET` devem ter no mínimo **32 caracteres**, não podem corresponder a placeholders conhecidos (`replace`, `changeme`, `dev`, etc.) e devem ser **distintos entre si**.
   - Se qualquer segredo estiver ausente, curto, fraco ou repetido, todas as rotas de emissão, gestão, resolução e aceite de convites falham fechadas com **`503 SERVICE_UNAVAILABLE`** (`SERVER_SECRET_MISCONFIGURED`).
2. **Emissão/Rotação pelo gestor (`POST /api/churches/:churchId/invites/{activate,rotate}`):**
   - Exige `confirmManager: true`, conta/vínculo ativo, `14 elos` no contexto da igreja e `verification_status = 'verified'` (`D2B-07`).
   - Gera código aleatório via CSRNG (`generateCsrngInviteCode`, 24 bytes = 192 bits em Base64URL) + `tokenPrefix` mascarado de 8 caracteres.
   - Deriva `serverProof = HMAC-SHA256(ARKA_INVITE_HMAC_PEPPER, "arka-invite-v1:" + churchId + ":" + rawCode)` e envia ao RPC B1 `manage_church_invite(...)`, onde o PostgreSQL aplica um segundo SHA-256 (`digest`) antes de persistir `invite_code_hash`.
   - O código bruto e o `serverProof` **nunca** são gravados em banco nem em `security_audit_logs`.

### 3.2 Fluxo de Resolução (`GET/POST /api/invites/resolve`) e Envelope Selado
1. Recebe `churchId` + `c` (código bruto). Rejeita qualquer payload cliente contendo `p_invite_code_hash`, `invite_code_hash`, `serverProof`, `invite_code_proof` ou `pepper` com **`400`**.
2. Quando o código atende ao formato mínimo e `churchId` é UUID válido, computa `serverProof` e consulta `ROLE anon` via `resolve_public_church_invite(p_church_id, p_invite_code_hash)`.
3. Respostas retornam sempre `Cache-Control: no-store` e `Referrer-Policy: no-referrer` (e `expiresAt` com zero exposição de PII, contadores `ADR-004`, código bruto ou hash).
4. **Quando `state === 'valid'`:** emite envelope selado com **AES-256-GCM** (`sealInviteStateEnvelope` usando `ARKA_AUTH_STATE_SECRET`), contendo `{ v: 1, nonce, churchId, serverProof, boundSub?, iat, exp }`, entregue exclusivamente em cookie **`ark_invite_ctx`** com flags `HttpOnly; SameSite=Lax; Path=/` (e `; Secure` em HTTPS/produção). O `joinPath`/`redirectTo` não carrega `serverProof`, token de sessão nem cargos.

### 3.3 Fluxo de Aceite (`POST /api/invites/accept`)
1. Exige `Origin` válido contra `Host` permitido (proteção CSRF quando `Origin` está presente), token autenticado válido (`mobile` ou `web_consumer`), e `expressConfirmed === true` (parâmetros falsificados como `?role=admin` ou `?skipConfirm=1` são ignorados e não criam vínculos nem cargos).
2. **Canal `web_consumer`:** o cookie `ark_invite_ctx` é **obrigatório**, deve decifrar autenticamente via AES-256-GCM, não pode estar expirado (`ttl` máx. 15 min), precisa coincidir com o `churchId` solicitado (e com `boundSub` se vinculado), e o `nonce` é consumido **uma única vez** em `InviteStateNonceStore` (reuso retorna `409 INVITE_STATE_REPLAY`).
3. **Canal `mobile`:** pode usar `ark_invite_ctx` ou `c` direto (validado com `ARKA_INVITE_HMAC_PEPPER` no servidor); cliente **não** pode injetar hash/prova pré-calculada (`400`).
4. Chama a RPC `accept_church_invite(churchId, dbVerifier, true)` aplicando toda a matriz `D2B-08` (`active` idempotente mantendo cargos, `pending` promovido, `ended_by_user` reativado, `blocked`/`removed_by_church`/`rejected` bloqueados exigindo fluxo manual, zero linhas em `membership_role_assignments`).
5. **Toda resposta de `/api/invites/accept`** (sucesso ou erro) limpa `ark_invite_ctx` (`Max-Age=0`) e reforça `Cache-Control: no-store` + `Referrer-Policy: no-referrer`.

### 3.4 Políticas de Rate Limiting B2 (`SlidingWindowRateLimiter`)
| Política | Janela | Limite | Erro |
|---|---|---|---|
| `church_management_mutations` | 60s | 60 req | `429` + `Retry-After` |
| `invite_resolve` | 60s | 30 req | `429` + `Retry-After` |
| `invite_accept` | 60s | 10 req | `429` + `Retry-After` |
| `invite_manage` | 60s | 20 req | `429` + `Retry-After` |

---

## 4. Matriz de Ameaças e Controles Implementados

| Ameaça / Vetor | Controle no Bloco B2 | Evidência em Teste |
|---|---|---|
| **Pass-the-Hash / Injeção de `p_invite_code_hash`** | Servidor deriva `serverProof` via HMAC-SHA256 com `ARKA_INVITE_HMAC_PEPPER`; payloads com `p_invite_code_hash`/`serverProof` retornam `400`. | `02-capabilities-parity-and-isolation.test.ts` (Teste 3) |
| **Replay / Duplo uso do estado de login/QR** | Envelope `ark_invite_ctx` AES-256-GCM inclui `nonce` único consumido atomicamente em `InviteStateNonceStore`; 2ª tentativa retorna `409`. | `02-capabilities-parity-and-isolation.test.ts` (Teste 3) |
| **Troca de igreja entre cookie e aceite (`cross-church swap`)** | Verificação estrita `envelope.churchId === body.churchId`; divergência retorna `403 INVITE_CONTEXT_CHURCH_MISMATCH`. | `02-capabilities-parity-and-isolation.test.ts` (Teste 3) |
| **Roubo/troca de cookie entre usuários (`boundSub`)** | Quando `boundSub` presente no envelope, divergência com `claims.sub` retorna `403 INVITE_CONTEXT_ACCOUNT_MISMATCH`. | `02-capabilities-parity-and-isolation.test.ts` (Teste 3) |
| **CSRF em aceite/gestão Web** | Checagem estrita `Origin` vs `Host` em mutações `/api/invites/accept` e `/api/churches/*` (`403 CSRF_ORIGIN_MISMATCH`). | `02-capabilities-parity-and-isolation.test.ts` (Teste 3) |
| **Vazamento em logs, `Referer`, cache ou JSON** | `FORBIDDEN_AUDIT_KEY_PATTERN` + `redactInviteSecrets`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, cookie `HttpOnly` nunca refletido em body. | `02-capabilities-parity-and-isolation.test.ts` (Teste 3) |
| **Escalonamento por canal (`mobile` / `web_consumer`) ou query (`?role=admin`)** | `403` em `/api/admin/*`, `/api/auth/session`, `/api/auth/mfa/*`, `/api/sovereign/*`, `/api/financial/*`, Edge admin/sovereign/dispatch; query params ignorados; `14 elos` + `ADR-002` obrigatórios. | `02-capabilities-parity-and-isolation.test.ts` (Testes 2, 3, 5) |
| **Uso após revogação de vínculo (`ADR-002`)** | Mesmo JWT válido e não expirado (`mobile` e `web_consumer`) falha com `403` na requisição imediatamente posterior à revogação. | `02-capabilities-parity-and-isolation.test.ts` (Teste 5) |
| **Segredos ausentes/fracos/idênticos em produção** | Bloqueio `503` antes de processar qualquer convite ou derivação HMAC/GCM. | `02-capabilities-parity-and-isolation.test.ts` (Teste 1) |

---

## 5. Resultados Reais da Bateria de Testes e Build

Execução realizada no ambiente isolado em `2026-12-08T14:01:06Z` – `14:03:02Z` (`2026-12-08T06:01:04-08:00` – `06:03:02-08:00`) após a última edição de código/teste:

| # | Comando / Verificação | Arquivos | Aprovados | Falhos | Ignorados | Duração | Status |
|---|---|---|---|---|---|---|---|
| 1 | `npm run test:stage2b` | 2 | **13** | **0** | **0** | `9.03s` | **APROVADO** |
| 2 | `npm run test:stage1` | 7 | **35** | **0** | **0** | `29.02s` | **APROVADO** |
| 3 | `npm run test:stage2` | 3 | **12** | **0** | **0** | `15.45s` | **APROVADO** |
| 4 | `npm run test:all` | 12 | **60** | **0** | **0** | `52.02s` | **APROVADO** |
| 5 | `npm run lint` (`tsc --noEmit`) | — | — | **0 erros** | — | — | **APROVADO** |
| 6 | `compile_applet` (`vite build`) | — | — | **0 erros** | — | — | **APROVADO** |

### Detalhamento da suíte `stage2b`
- `tests/stage2b/01-sql-projection-invites-and-reentry.test.ts` — **8/8 aprovados** (`PGlite` real com roles `anon` e `authenticated`).
- `tests/stage2b/02-capabilities-parity-and-isolation.test.ts` — **5/5 aprovados**:
  1. Fail-closed `503` para `ARKA_INVITE_HMAC_PEPPER` e `ARKA_AUTH_STATE_SECRET` ausentes, curtos, placeholders ou iguais;
  2. Paridade `D2B-03/D2B-05` (`mobile` e `web_consumer` gerenciam a própria igreja com `14 elos`; `403` sem permissão, com `x-church-context` divergente ou em outra igreja; `403` em `/api/admin/*`, `/api/auth/session`, `/api/auth/mfa/*`, `/api/sovereign/*`, `/api/financial/*`, Edge `admin-gateway` e `essential-notifications-dispatch`; `ADR-004` sem contadores públicos);
  3. Fluxo criptográfico completo de convite (`activate`, `resolve`, cookie `HttpOnly` AES-GCM, `accept`, anti-replay `409`, `boundSub`, cross-church `403`, expiração, CSRF `Origin`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, rejeição de `p_invite_code_hash` cliente, matriz `D2B-08`, `pause`/`resume`/`rotate`/`revoke` e `sanitizeAuditMetadata`);
  4. Rate limiting `429 Retry-After` em `invite_resolve` (30/min), `invite_accept` (10/min), `invite_manage` (20/min) e `church_management_mutations` (60/min);
  5. Bloqueio HTTP `accepting_memberships = false` (`not_accepting_memberships`) e revogação imediata `ADR-002` bloqueando `mobile` e `web_consumer` na requisição seguinte (`201` → `403`).

---

## 6. Limitações do Ambiente, Riscos Residuais e Pré-Requisitos para Produção / Bloco B3

1. **Runtime `deno` ausente no sandbox:** A verificação `which deno` confirmou `DENO_NOT_INSTALLED` neste container. Por esse motivo, `tests/deno/edge_functions_real_deno.test.ts` foi atualizado com os cenários `web_consumer` e verificado em tipagem, mas o binário `deno test` **não foi executado localmente** — os mesmos handlers Web-Standard compartilhados (`supabase/functions/_shared/security.ts`, `admin-gateway/index.ts` e `essential-notifications-dispatch/index.ts`) foram executados diretamente via Vitest na suíte `stage2b` (`13/13`) e `stage2` (`12/12`). Recomenda-se rodar `deno test` no ambiente CI/host antes do deploy Edge.
2. **Publicação Git / GitHub:** O ambiente isolado `/app/applet` não possui diretório `.git` nem credenciais/CLI `gh`, não sendo possível criar commits ou enviar `push` direto ao repositório `claudiorobertomelo08-blip/arca-ex` a partir deste sandbox. Os arquivos permanecem prontos no workspace para sincronização/commit pelo operador.
3. **Armazenamento de `InviteStateNonceStore` em múltiplas réplicas:** Em desenvolvimento e single-instance Node/Edge, `InviteStateNonceStore` opera em memória com limpeza por TTL. Antes de escalar produção com múltiplas instâncias paralelas de API sem afinidade de sessão, migrar o registro de `nonce` consumido para backend compartilhado (Redis/PostgreSQL) mantendo o mesmo contrato `consume(nonce, expMs)`.
4. **Checklist obrigatório pré-produção (GoTrue & Variáveis):**
   - Configurar `ARKA_INVITE_HMAC_PEPPER` (`>= 32` bytes aleatórios) e `ARKA_AUTH_STATE_SECRET` (`>= 32` bytes aleatórios, distinto do pepper) apenas no servidor/Edge Secrets;
   - Configurar Custom Access Token Hook no Supabase GoTrue emitindo `app_metadata.capability` (`mobile` / `web_consumer` / `web_admin`) e `aud` correspondente (`arka_mobile` / `arka_web_consumer` / `arka_web_admin`);
   - Servir exclusivamente sob HTTPS para ativação automática da flag `; Secure` no cookie `ark_invite_ctx`.
5. **Próximo passo condicionado:** Aguardar auditoria independente desta entrega B2 e autorização expressa do fundador antes de iniciar o **Bloco B3** (`apps/web-public`, SSR público e SEO).
