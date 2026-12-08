# Contratos e Interfaces de Integração — Etapa 2B (Especificação Preparatória)

**Status:** **CONTRATOS PROPOSTOS PARA IMPLEMENTAÇÃO FUTURA DA ETAPA 2B — NÃO APLICADOS NO BANCO NEM NO CÓDIGO**  
**Entregável Coberto:** **Entregável 5** (Contratos e Interfaces Necessários para Integração)  
**Referências:** [`00-RESUMO-EXECUTIVO-E-DIAGNOSTICO-E2B.md`](./00-RESUMO-EXECUTIVO-E-DIAGNOSTICO-E2B.md) · [`02-MAPA-INTEGRACAO-E-ARQUITETURA-E2B.md`](./02-MAPA-INTEGRACAO-E-ARQUITETURA-E2B.md)

> **Aviso de Escopo:** Os blocos SQL e TypeScript abaixo definem os **contratos exatos recomendados** para a futura fase de construção da Etapa 2B. **Nenhuma migração, tabela, função ou interface abaixo foi criada ainda no código-fonte ou em `supabase/migrations/`.**

---

## 1. Contratos SQL Aditivos (`20261206001100_stage2b_public_seo_invites_qr.sql`)

### 1.1 Correção de Projeção Pública & Proteção de Colunas (`DEP-02`, `D2B-02`, `Elo 11`, `ADR-004`)
Sem modificar os arquivos `000700` e `000800`, a migração aditiva da Etapa 2B aplica:
1. **`public.public_churches_directory_view`** (`CREATE OR REPLACE VIEW`):
   - Mantém exatamente as colunas públicas atuais (sem `founder_account_id`, sem `verified_by_account_id`, sem contadores), restringindo o filtro para:
     `WHERE c.deleted_at IS NULL AND c.verification_status IN ('verified', 'pending')` *(exclui `'rejected'`)*.
2. **`public.public_churches_sitemap_view`** (`CREATE OR REPLACE VIEW`, `GRANT SELECT ... TO anon, authenticated`):
   - Projeta estritamente `id`, `slug`, `updated_at` com filtro:
     `WHERE c.deleted_at IS NULL AND c.verification_status = 'verified'`.
3. **Endurecimento de `GRANT` e `POLICY` em `public.churches`:**
   - `REVOKE SELECT ON public.churches FROM anon;`
   - `GRANT SELECT (id, slug, name, denomination, bio, logo_url, cover_url, address_line, city, state_uf, country, service_schedules, public_contacts, official_links, accepting_memberships, verification_status, updated_at) ON public.churches TO anon;` *(nunca expõe `founder_account_id` nem `verified_by_account_id` para `anon`)*;
   - Substituição de `churches_read_public` por políticas distintas:
     - `anon`: `deleted_at IS NULL AND verification_status IN ('verified', 'pending')`
     - `authenticated`: `deleted_at IS NULL AND (verification_status IN ('verified', 'pending') OR founder_account_id = auth.uid() OR public.is_sovereign_admin() OR EXISTS (SELECT 1 FROM public.church_memberships cm WHERE cm.church_id = id AND cm.account_id = auth.uid() AND cm.deleted_at IS NULL))`.
4. **Endurecimento de `church_contents_select_public_or_staff` (`000800:420`):**
   - Condição pública (`is_published = true`) passa a exigir:
     `EXISTS (SELECT 1 FROM public.churches c WHERE c.id = church_id AND c.deleted_at IS NULL AND c.verification_status IN ('verified', 'pending'))`.
5. **Trava de `slug` reservado (`DEP-10`):**
   - Trigger/Check em `public.churches` bloqueando formato inválido (`^[a-z0-9]+(?:-[a-z0-9]+)*$`, 3..80 chars) e slugs reservados (`admin`, `soberano`, `igreja`, `igrejas`, `api`, `auth`, `entrar`, `cadastro`, `recuperar-acesso`, `sitemap`, `sitemap.xml`, `robots`, `robots.txt`, `manifest`, `well-known`, `static`, `app`, `qr`, `i`, `convite`, `minha-conta`, `offline`).

### 1.2 Tabela de Convites Institucionais (`public.church_invites` · `D2B-04`, `D2B-07`, `D2B-09`)

| Campo | Tipo / Constraint | Finalidade e Regra |
|---|---|---|
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` | Identificador interno do convite |
| `church_id` | `uuid NOT NULL REFERENCES public.churches(id) ON DELETE RESTRICT` | Identidade imutável da igreja (`church_uuid` — `D2B-04`) |
| `invite_code_hash` | `text NOT NULL UNIQUE` | **Hash criptográfico (HMAC-SHA256 com pepper do servidor ou SHA-256)** de token aleatório de alta entropia (CSRNG ≥ 24 bytes / 192 bits base64url). **O segredo completo nunca é salvo em texto puro no banco.** |
| `token_prefix` | `text NOT NULL` | Referência visual mascarada não secreta (ex.: últimos 4 chars ou prefixo curto de identificação para auditoria) — **nunca** permite reconstruir o segredo |
| `status` | `text NOT NULL CHECK (status IN ('active','paused','revoked','rotated'))` | Ciclo de vida independente (`D2B-09`) |
| `confirmed_by_manager_at` | `timestamptz NOT NULL` | Exigência `D2B-07`: só nasce após confirmação explícita do gestor |
| `confirmed_by_account_id` | `uuid NOT NULL REFERENCES public.accounts(id)` | Gestor autorizado (`auth.uid()`) que confirmou ativação |
| `paused_at` / `paused_by_account_id` | `timestamptz NULL` / `uuid NULL` | Controle Nível 2 (`D2B-09`) |
| `revoked_at` / `revoked_by_account_id` | `timestamptz NULL` / `uuid NULL` | Revogação explícita sem alterar `/igrejas/<slug>` |
| `rotated_from_invite_id` | `uuid NULL REFERENCES public.church_invites(id)` | Cadeia auditável de rotação |
| `created_at` / `updated_at` | `timestamptz NOT NULL DEFAULT now()` | Auditoria temporal |

- **Índices obrigatórios:**
  - `UNIQUE INDEX idx_church_invites_one_active ON public.church_invites (church_id) WHERE status = 'active'` *(garante no máximo 1 código ativo por igreja na rotação)*;
  - `INDEX idx_church_invites_lookup ON public.church_invites (church_id, invite_code_hash, status)`.
- **Trigger de integridade `D2B-07`:** antes de `INSERT` ou `UPDATE` com `NEW.status IN ('active', 'paused')`, exige `churches.verification_status = 'verified' AND churches.deleted_at IS NULL` (senão lança `CHURCH_NOT_VERIFIED_FOR_QR`).
- **RLS (`FORCE ROW LEVEL SECURITY`):**
  - `REVOKE ALL ON public.church_invites FROM PUBLIC, anon, authenticated;`
  - Leitura direta restrita a gestores autorizados da própria igreja via `authorize_14_links('church_admin', church_id, NULL, NULL, 'churches', 'manage_church', 'read', 'institutional_admin', 'church', 'church')` (retornando apenas metadados de estado, `id` e `token_prefix`, **nunca** o segredo).
  - Mutações **exclusivas via RPCs `SECURITY DEFINER`** (nunca `INSERT`/`UPDATE` direto aberto a `anon`).
  - Resolução anônima/pública de um convite aberto via fragmento `/i/[churchId]#c=[inviteCode]` *(refinamento de segurança pós-auditoria B2 substituindo o antigo `?c=` em query string)* ocorre com leitura do fragmento no cliente, remoção imediata via `history.replaceState`, envio no corpo JSON de `POST /api/invites/resolve` (`GET` rejeitado com `405`), cálculo do hash no servidor e comparação segura via RPC `SECURITY DEFINER` dedicada (`resolve_public_church_invite`), sem expor lista de códigos nem retornar segredos em respostas ou erros.

### 1.3 Extensão de Rastreabilidade em `public.church_memberships` (`DEP-03`)
Colunas aditivas (`ALTER TABLE public.church_memberships ADD COLUMN IF NOT EXISTS ...`):
- `membership_source text NOT NULL DEFAULT 'manual_request' CHECK (membership_source IN ('manual_request', 'founder_bootstrap', 'institutional_invite_qr'))`
- `invite_id uuid NULL REFERENCES public.church_invites(id)`
- `invite_token_fingerprint text NULL` *(apenas referência/digest mascarado derivado de `invite_id`/`token_prefix` para trilha de auditoria — **nunca** armazenar o segredo completo em texto puro)*
- `express_confirmed_at timestamptz NULL`

### 1.4 Contratos das Novas RPCs (`SECURITY DEFINER`)

| Assinatura SQL | Papel Autorizado | Regras Obrigatórias Garantidas no Banco |
|---|---|---|
| `public.resolve_public_church_invite(p_church_id uuid, p_invite_code_hash text) RETURNS jsonb` | `anon, authenticated, service_role` | Verifica `churches` + `church_invites` usando `invite_code_hash` (nunca texto puro nem vaza PII/contagens/códigos). Retorna apenas estado neutro (`ok_valid`, `not_found`, `church_not_verified`, `not_accepting_memberships`, `invite_inactive_or_rotated`), metadados públicos básicos da igreja e, se `auth.uid()` presente, estado prévio do usuário (`active`, `blocked`, `removed_by_church`, `rejected`, `pending`, `ended_by_user`, `none`). |
| `public.accept_church_invite(p_church_id uuid, p_invite_code_hash text, p_express_confirmed boolean) RETURNS jsonb` | `authenticated, service_role` | Aplica lock transacional (`pg_advisory_xact_lock`); compara `invite_code_hash` em tempo constante no servidor e valida as **5 condições cumulativas (`D2B-07/09`)**: (1) `auth.uid()` + conta `active` verificada, (2) `churches.verification_status = 'verified' AND deleted_at IS NULL`, (3) `churches.accepting_memberships = true`, (4) `church_invites` compatível com `status = 'active'`, (5) `p_express_confirmed = true`. Aplica matriz **`D2B-08` (`8A`)**: `active` retorna `{ outcome: 'already_active', rolesPreserved: true }`; `blocked` lança `MEMBERSHIP_BLOCKED`; `removed_by_church` lança `MEMBERSHIP_REMOVED_MANUAL_REHAB_REQUIRED`; `rejected` lança `MEMBERSHIP_REJECTED_MANUAL_REVIEW_REQUIRED`; `pending` atualiza para `'active'` com origem/confirmação; `ended_by_user` ou `NULL` insere `'active'` básico com `membership_source = 'institutional_invite_qr'`, `invite_id`, `invite_token_fingerprint`, `express_confirmed_at = now()`. **Zero** inserção em `membership_role_assignments`; **zero** alteração em vínculos de outras igrejas; grava `log_security_event` **sem registrar código completo de convite**. |
| `public.request_church_membership(p_church_id uuid) RETURNS uuid` | `authenticated, service_role` | Fluxo manual (`ADR-002 Rev.1 §4`): exige conta `active`, igreja `deleted_at IS NULL` e `verification_status <> 'rejected'` e `accepting_memberships = true`; bloqueia se `blocked`/`active`/`pending`; insere `'pending'` com `membership_source = 'manual_request'`. |
| `public.manage_church_invite(p_church_id uuid, p_action text, p_confirm_manager boolean DEFAULT false, p_new_invite_code_hash text DEFAULT NULL, p_new_token_prefix text DEFAULT NULL) RETURNS jsonb` | `authenticated, service_role` | `p_action IN ('activate_initial', 'pause', 'resume', 'rotate', 'revoke')`. Valida `authorize_14_links('church_admin', p_church_id, NULL, NULL, 'churches', 'manage_church', 'edit', 'institutional_admin', 'church', 'church')`. Exige `churches.verification_status = 'verified'` (`D2B-07`) e `p_confirm_manager = true` para ativar/rotacionar. Recebe do servidor o `invite_code_hash` do novo token CSRNG (sem nunca persistir o segredo em texto puro no banco). Rotação/pausa/revogação invalida o código anterior (`status = 'rotated' | 'paused' | 'revoked'`) atomicamente e grava `log_security_event` apenas com `invite_id` e `action` (sem código). |

*(Reforço adicional em `001100`: `CREATE OR REPLACE FUNCTION public.guard_membership_transitions()` mantém 100% da lógica da Etapa 1 e adiciona bloqueio contra `INSERT` direto `status = 'pending'` quando `churches.verification_status = 'rejected'`.)*

---

## 2. Contratos TypeScript de Capabilities, JWT e Sessão (`_shared/security.ts` + `stage2/types`)

### 2.1 Extensão de `supabase/functions/_shared/security.ts` (`DEP-01`)

```ts
// CONTRATO PROPOSTO (NÃO IMPLEMENTADO AINDA)
export type ClientCapability = 'mobile' | 'web_consumer' | 'web_admin';
export type AuthAssuranceLevel = 'aal1' | 'aal2';

export interface JwtValidationConfig {
  issuer: string;
  mobileAudience: string;       // default: 'arka_mobile'
  webConsumerAudience: string;  // default: 'arka_web_consumer'
  adminAudience: string;        // default: 'arka_web_admin'
}

export type RouteSecurityClass =
  | 'public'
  | 'mobile_or_web_consumer' // ações de membro/usuário (seguir, oração própria, aceitar convite)
  | 'church_management'      // gestão institucional da própria igreja: aceita 'mobile' (Expo), 'web_consumer' (PWA) OU 'web_admin' — sem privilégio automático, sempre validando 14 elos + p_context_church_id em tempo real no Postgres!
  | 'web_admin'              // superfície exclusiva do painel separado admin.<dominio> (/api/admin/*, /admin/*, /api/auth/mfa/*)
  | 'sovereign'              // EXCLUSIVO 'web_admin' + 'aal2' (403 para 'mobile' e 'web_consumer')
  | 'financial';             // EXCLUSIVO 'web_admin' + 'aal2' (permanece 501/403 em V1; 403 para 'mobile' e 'web_consumer')
```

**Regras obrigatórias de `isAudienceValidForCapability`, `assertRouteCapability` e `sanitizeAuditMetadata`:**
- **`'mobile'` (Expo):** exige `mobileAudience` (`arka_mobile`) e **proíbe** `adminAudience` e `webConsumerAudience`:
  - Permitido em `'public'`, `'mobile_or_web_consumer'` e `'church_management'` *(sempre subordinado no PostgreSQL à validação em tempo real de `auth.uid()` + `has_active_church_membership` + cargo/permissões efetivas via `authorize_14_links` + `p_context_church_id`)*;
  - Retorna **`403`** absoluto em `'web_admin'` (rotas exclusivas da superfície `admin.<dominio>`, preservando os testes das Etapas 1 e 2), `'sovereign'` e `'financial'`.
- **`'web_consumer'` (Web/PWA):** exige `webConsumerAudience` (`arka_web_consumer`) e **proíbe** `adminAudience` e `mobileAudience`:
  - Permitido em `'public'`, `'mobile_or_web_consumer'` e `'church_management'` *(sempre subordinado à validação em tempo real de `auth.uid()` + `has_active_church_membership` + `authorize_14_links` + `p_context_church_id` no PostgreSQL)*;
  - Retorna **`403`** absoluto em `'web_admin'` (rotas exclusivas da superfície `admin.<dominio>`), `'sovereign'` e `'financial'`.
- **`'web_admin'` (Painel Separado):** exige `adminAudience` (`arka_web_admin`) e **proíbe** `mobileAudience` e `webConsumerAudience`; exige `aal === 'aal2'` em `'sovereign'` e `'financial'`.
- **Sanitização e comparação segura no servidor (`_shared/security.ts`):**
  - Estender `FORBIDDEN_AUDIT_KEY_PATTERN` para bloquear também `invite_code`, `inviteCode`, `invite_secret` e chaves equivalentes em `sanitizeAuditMetadata`, garantindo que nenhum segredo de convite seja persistido em `security_audit_logs` ou logs de servidor;
  - Prover helper criptográfico de derivação HMAC/SHA-256 e comparação em tempo constante (`crypto.timingSafeEqual` / WebCrypto HMAC verification) para códigos de convite.

### 2.2 Correção e Extensão de Tipos Compartilhados (`DEP-11`)
- Em `src/types/stage2.ts:77`, corrigir `'left'` → `'ended_by_user'` para refletir o enum `public.membership_status` (`000100:30`).
- Em futuro `src/types/stage2b.ts`: definir `ChurchInviteSummary` *(sem segredo em texto puro salvo)*, `PublicChurchProjection`, `InviteResolutionState`, `AcceptInviteResult`, `WebConsumerSession`.

---

## 3. Contratos de Autenticação, Origem e Anti-Open-Redirect (`DEP-06`)

### 3.1 Payload Assinado e Selado de Preservação de Origem (`ark_origin_ctx`)
Quando o usuário inicia login (`/entrar`) ou cadastro (`/cadastro`) a partir de uma igreja ou convite:

```ts
// CONTRATO PROPOSTO (NÃO IMPLEMENTADO AINDA)
export interface PreservedOriginContext {
  churchId: string;               // UUID validado contra public.churches (deleted_at IS NULL, status <> 'rejected')
  churchSlug: string;             // slug atual no banco na abertura do fluxo
  inviteCodeHash?: string | null; // hash para verificação contínua; se necessário concluir confirmação pós-callback, mantido exclusivamente em envelope criptografado dentro do cookie HttpOnly (nunca em URL pública/logs)
  flow: 'seo_public' | 'institutional_invite_qr';
  nonce: string;                  // anti-CSRF / binding com PKCE
  issuedAt: number;               // TTL curto (ex.: 30 min)
}
```

**Regras obrigatórias de segurança do retorno:**
1. O cliente nunca fornece uma URL livre `?redirectTo=https://...`; envia apenas identificadores (`origin=<slug_ou_uuid>`). O código de convite transportado no fragmento `/i/<churchId>#c=...` *(evitando envio na requisição HTTP GET inicial)* é extraído no cliente, removido do endereço visível via `history.replaceState`, enviado no corpo JSON de `POST /api/invites/resolve`, validado no servidor via HMAC/hash em tempo constante e encapsulado em cookie `HttpOnly; SameSite=Lax; Path=/` (`Secure` em produção) autenticado/cifrado (`ARKA_AUTH_STATE_SECRET`), evitando propagar o segredo em URLs de redirecionamento de login/OAuth, logs de servidor ou cabeçalhos `Referer`.
2. O servidor valida `origin` contra o banco antes de gravar o cookie e emite **`Referrer-Policy: no-referrer`** e **`Cache-Control: no-store`** nas rotas `/i/*`, `/convite/*`, `/entrar`, `/cadastro`, `/auth/callback` e `/api/invites/*`.
3. No `/auth/callback` (e-mail confirmado ou Google OAuth):
   - Verifica sessão válida (`web_consumer`);
   - Revalida o contexto selado + estado atual da igreja e do convite no PostgreSQL;
   - **Nunca** cria vínculo automaticamente no callback;
   - Se `flow === 'institutional_invite_qr'` e contexto válido → redireciona **apenas para caminho relativo interno** `/i/${churchId}?step=confirm` (consumindo o contexto do cookie `HttpOnly` selado e descartando-o após o aceite, sem vazar `#c=`/`?c=` em histórico/Referer);
   - Se `flow === 'seo_public'` → redireciona para `/igrejas/${currentSlug}`;
   - Se `origin` ausente, expirado ou de igreja removida/rejeitada → redireciona com segurança para `/`.

---

## 4. Contratos HTTP, SSR, SEO, PWA e QR Code

### 4.1 Rotas de Superfície Pública (`apps/web-public` — Domínio Raiz `https://<dominio>`)

| Rota | Método / Tipo | Regra de Dados, Cabeçalhos & Cache | Status / SEO |
|---|---|---|---|
| `/igrejas/[slug]` | Page SSR (`Server Component`) | Consulta `public_churches_directory_view` + `church_contents` (`is_published=true`) via `ROLE anon`; `0` scripts externos/analytics de terceiros | `200` + `index, follow` se `verified`; `200` + banner + `noindex, nofollow` se `pending`; `404` + `noindex` se `rejected`/`deleted` |
| `/i/[churchId]` | Page SSR + Client Confirm | Valida UUID; cliente lê `#c=` do fragmento, limpa com `history.replaceState` e envia em `POST /api/invites/resolve` (corpo JSON); servidor calcula HMAC e chama `resolve_public_church_invite` em tempo constante; exibe convite ou bloqueio neutro conforme `D2B-07`/`08`/`09`; **`0` scripts externos/analytics** | `noindex, nofollow` · **`Referrer-Policy: no-referrer`** · **`Cache-Control: no-store`** |
| `/convite/[inviteRef]` | Page/Redirect SSR | Resolve `inviteRef` ativo por hash no banco e encaminha internamente com contexto protegido sem vazar código em logs/`Referer` | `noindex, nofollow` · **`Referrer-Policy: no-referrer`** · **`Cache-Control: no-store`** |
| `/entrar`, `/cadastro`, `/auth/callback` | Páginas Auth + Callback | Preservação segura via cookie `HttpOnly` (`ark_origin_ctx`); `0` scripts de terceiros/analytics | `noindex, nofollow` · **`Referrer-Policy: no-referrer`** · **`Cache-Control: no-store`** |
| `/sitemap.xml` | Route (`sitemap.ts`) | Lê exclusivamente `public_churches_sitemap_view` (`verified AND deleted_at IS NULL`) | `200 application/xml` |
| `/robots.txt` | Route (`robots.ts`) | **Permite `/igrejas/`**; `Disallow` apenas em `/api/`, `/entrar`, `/cadastro`, `/recuperar-acesso`, `/auth/`, `/i/`, `/convite/`, `/minha-conta/`, `/igreja/` | `200 text/plain` |
| `/manifest.webmanifest` | Route (`manifest.ts`) | `start_url: '/'`, `scope: '/'`, `display: 'standalone'`, ícones oficiais | `200 application/manifest+json` |
| `/.well-known/apple-app-site-association` & `assetlinks.json` | Route Handlers | Só emitem JSON se credenciais Stage 3 estiverem configuradas; incluem `/igrejas/*`, `/i/*`, `/convite/*`; excluem rotas admin/soberanas | `404` até Stage 3; `200 application/json` na Stage 3 |
| `/api/auth/consumer/login` / `signup` / `oauth` / `logout` | API Route (`no-store`) | GoTrue em produção; extensão explícita `isolated_pglite` em sandbox; emite `web_consumer` | **`Referrer-Policy: no-referrer`** · **`Cache-Control: no-store`** |
| `/api/invites/accept` | `POST` (`web_consumer` ou `mobile`) | Rate limit + comparação constante de hash + `accept_church_invite` em `ROLE authenticated`; nunca devolve nem loga código completo | `200`/`403`/`409`/`429` · **`Referrer-Policy: no-referrer`** · **`Cache-Control: no-store`** |
| `/api/churches/[churchId]/request-membership` | `POST` (`web_consumer` ou `mobile`) | Rate limit + `request_church_membership` em `ROLE authenticated` | `201`/`403`/`409` · `Cache-Control: no-store` |
| `/api/churches/[churchId]/invites` & `/invites/qr` | `GET`/`POST` (`mobile`, `web_consumer` ou `web_admin`) | Valida `authorize_14_links` + `p_context_church_id` + `verification_status = 'verified'` (`D2B-07`) + rate limit; `GET` retorna apenas metadados/status (`token_prefix`, sem segredo em texto puro); `POST` ativar/rotacionar gera token CSRNG + `SVG`/`PNG 1024×1024` localmente e persiste apenas `invite_code_hash` | `200`/`201`/`403`/`429` · **`Referrer-Policy: no-referrer`** · **`Cache-Control: no-store`** |
| `/api/churches/[churchId]/*` (gestão compartilhada `church_management`) | `GET`/`POST`/`PATCH` | Reutiliza `churchManagementHandlers` (`14 elos` + `p_context_church_id`); suporta **`mobile` (Expo), `web_consumer` (PWA) e `web_admin` autorizados** | **`Cache-Control: no-store`** |
| `/api/sovereign/*`, `/soberano*`, `/api/admin/*`, `/financial/*` | Bloqueados em `apps/web-public` e para `mobile`/`web_consumer` | Rejeitados com `403` (`assertRouteCapability`) / `404` no middleware do domínio raiz | **`403` / `404`** |

### 4.2 Política do Service Worker (`apps/web-public/public/sw.js` — `DEP-07`)
- **Permitido cachear (`CacheFirst` / `StaleWhileRevalidate` seguro):** exclusivamente `/_next/static/*`, `/icons/*`, `/offline.html`.
- **Proibido cachear (`NetworkOnly` explícito):** qualquer requisição com método `!= GET`, cabeçalho `Authorization`, cookie de sessão para rotas `/api/*`, `/entrar`, `/cadastro`, `/recuperar-acesso`, `/auth/*`, `/i/*`, `/convite/*`, `/igreja/*`, `/minha-conta/*` e requisições Next RSC (`RSC: 1` ou `?_rsc=`).
- **Logout obrigatório:** o cliente executa `await caches.delete(...)` em todos os caches do SW e limpa estado React e memória temporária de convite antes de concluir a saída.
