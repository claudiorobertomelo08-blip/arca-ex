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
| `invite_code` | `text NOT NULL UNIQUE` | Código criptográfico aleatório URL-safe (ex.: 16–24 bytes base64url) |
| `status` | `text NOT NULL CHECK (status IN ('active','paused','revoked','rotated'))` | Ciclo de vida independente (`D2B-09`) |
| `confirmed_by_manager_at` | `timestamptz NOT NULL` | Exigência `D2B-07`: só nasce após confirmação explícita do gestor |
| `confirmed_by_account_id` | `uuid NOT NULL REFERENCES public.accounts(id)` | Gestor autorizado (`auth.uid()`) que confirmou ativação |
| `paused_at` / `paused_by_account_id` | `timestamptz NULL` / `uuid NULL` | Controle Nível 2 (`D2B-09`) |
| `revoked_at` / `revoked_by_account_id` | `timestamptz NULL` / `uuid NULL` | Revogação explícita sem alterar `/igrejas/<slug>` |
| `rotated_from_invite_id` | `uuid NULL REFERENCES public.church_invites(id)` | Cadeia auditável de rotação |
| `created_at` / `updated_at` | `timestamptz NOT NULL DEFAULT now()` | Auditoria temporal |

- **Índices obrigatórios:**
  - `UNIQUE INDEX idx_church_invites_one_active ON public.church_invites (church_id) WHERE status = 'active'` *(garante no máximo 1 código ativo por igreja na rotação)*;
  - `INDEX idx_church_invites_lookup ON public.church_invites (church_id, invite_code, status)`.
- **Trigger de integridade `D2B-07`:** antes de `INSERT` ou `UPDATE` com `NEW.status IN ('active', 'paused')`, exige `churches.verification_status = 'verified' AND churches.deleted_at IS NULL` (senão lança `CHURCH_NOT_VERIFIED_FOR_QR`).
- **RLS (`FORCE ROW LEVEL SECURITY`):**
  - `REVOKE ALL ON public.church_invites FROM PUBLIC, anon, authenticated;`
  - Leitura direta restrita a gestores autorizados da própria igreja via `authorize_14_links('church_admin', church_id, NULL, NULL, 'churches', 'manage_church', 'read', 'institutional_admin', 'church', 'church')`.
  - Mutações **exclusivas via RPCs `SECURITY DEFINER`** (nunca `INSERT`/`UPDATE` direto aberto a `anon`).
  - Resolução anônima/pública de um convite na URL `/i/[churchId]?c=[inviteCode]` ocorre por RPC `SECURITY DEFINER` dedicada de leitura (`resolve_public_church_invite`), que nunca expõe lista de códigos nem aceita listagem massiva.

### 1.3 Extensão de Rastreabilidade em `public.church_memberships` (`DEP-03`)
Colunas aditivas (`ALTER TABLE public.church_memberships ADD COLUMN IF NOT EXISTS ...`):
- `membership_source text NOT NULL DEFAULT 'manual_request' CHECK (membership_source IN ('manual_request', 'founder_bootstrap', 'institutional_invite_qr'))`
- `invite_id uuid NULL REFERENCES public.church_invites(id)`
- `invite_code_snapshot text NULL`
- `express_confirmed_at timestamptz NULL`

### 1.4 Contratos das Novas RPCs (`SECURITY DEFINER`)

| Assinatura SQL | Papel Autorizado | Regras Obrigatórias Garantidas no Banco |
|---|---|---|
| `public.resolve_public_church_invite(p_church_id uuid, p_invite_code text) RETURNS jsonb` | `anon, authenticated, service_role` | Verifica `churches` + `church_invites` sem vazar PII/contagens. Retorna estado neutro: `ok_valid`, `not_found` (`rejected`/`deleted`), `church_not_verified` (`D2B-07`), `not_accepting_memberships` (`D2B-09` Nível 1), ou `invite_inactive_or_rotated` (`D2B-09` Nível 2). Se `auth.uid()` presente, informa estado prévio do usuário na igreja (`active`, `blocked`, `removed_by_church`, `rejected`, `pending`, `ended_by_user`, `none`). |
| `public.accept_church_invite(p_church_id uuid, p_invite_code text, p_express_confirmed boolean) RETURNS jsonb` | `authenticated, service_role` | Aplica lock transacional (`pg_advisory_xact_lock`); valida as **5 condições cumulativas (`D2B-07/09`)**: (1) `auth.uid()` + conta `active` verificada, (2) `churches.verification_status = 'verified' AND deleted_at IS NULL`, (3) `churches.accepting_memberships = true`, (4) `church_invites` compatível com `status = 'active'`, (5) `p_express_confirmed = true`. Aplica matriz **`D2B-08` (`8A`)**: `active` retorna `{ outcome: 'already_active', rolesPreserved: true }`; `blocked` lança `MEMBERSHIP_BLOCKED`; `removed_by_church` lança `MEMBERSHIP_REMOVED_MANUAL_REHAB_REQUIRED`; `rejected` lança `MEMBERSHIP_REJECTED_MANUAL_REVIEW_REQUIRED`; `pending` atualiza para `'active'` com origem/confirmação; `ended_by_user` ou `NULL` insere `'active'` básico com `membership_source = 'institutional_invite_qr'`, `invite_id`, `express_confirmed_at = now()`. **Zero** inserção em `membership_role_assignments`; **zero** alteração em vínculos de outras igrejas; grava `log_security_event`. |
| `public.request_church_membership(p_church_id uuid) RETURNS uuid` | `authenticated, service_role` | Fluxo manual (`ADR-002 Rev.1 §4`): exige conta `active`, igreja `deleted_at IS NULL` e `verification_status <> 'rejected'` e `accepting_memberships = true`; bloqueia se `blocked`/`active`/`pending`; insere `'pending'` com `membership_source = 'manual_request'`. |
| `public.manage_church_invite(p_church_id uuid, p_action text, p_confirm_manager boolean DEFAULT false) RETURNS jsonb` | `authenticated, service_role` | `p_action IN ('activate_initial', 'pause', 'resume', 'rotate', 'revoke')`. Valida `authorize_14_links('church_admin', p_church_id, NULL, NULL, 'churches', 'manage_church', 'edit', 'institutional_admin', 'church', 'church')`. Exige `churches.verification_status = 'verified'` (`D2B-07`) e `p_confirm_manager = true` para ativar/rotacionar. Rotação invalida o código anterior (`status = 'rotated'`) e cria novo código criptográfico atomicamente. Grava `log_security_event`. |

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
  | 'church_management'      // gestão institucional da própria igreja: aceita 'web_admin' OU 'web_consumer' (exige 14 elos no Postgres!)
  | 'web_admin'              // superfície exclusiva admin.<dominio>
  | 'sovereign'              // EXCLUSIVO 'web_admin' + 'aal2'
  | 'financial';             // EXCLUSIVO 'web_admin' + 'aal2' (permanece 501 em V1)
```

**Regras obrigatórias de `isAudienceValidForCapability` e `assertRouteCapability`:**
- `'mobile'` exige `mobileAudience` e **proíbe** `adminAudience` e `webConsumerAudience` → retorna **`403`** em `'church_management'`, `'web_admin'`, `'sovereign'` e `'financial'`. *(Preserva integralmente os testes `ADR-001` e `Governança §8` das Etapas 1 e 2.)*
- `'web_consumer'` exige `webConsumerAudience` e **proíbe** `adminAudience` e `mobileAudience`:
  - Permitido em `'public'`, `'mobile_or_web_consumer'` e `'church_management'` *(neste último, sempre subordinado à verificação síncrona de `auth.uid()` + `has_active_church_membership` + `authorize_14_links` + `p_context_church_id` no PostgreSQL)*;
  - Retorna **`403`** absoluto em `'web_admin'` (rotas exclusivas `admin.<dominio>`), `'sovereign'` e `'financial'`.
- `'web_admin'` exige `adminAudience` e **proíbe** `mobileAudience` e `webConsumerAudience`; continua exigindo `aal === 'aal2'` em `'sovereign'` e `'financial'`.

### 2.2 Correção e Extensão de Tipos Compartilhados (`DEP-11`)
- Em `src/types/stage2.ts:77`, corrigir `'left'` → `'ended_by_user'` para refletir o enum `public.membership_status` (`000100:30`).
- Em futuro `src/types/stage2b.ts`: definir `ChurchInviteSummary`, `PublicChurchProjection`, `InviteResolutionState`, `AcceptInviteResult`, `WebConsumerSession`.

---

## 3. Contratos de Autenticação, Origem e Anti-Open-Redirect (`DEP-06`)

### 3.1 Payload Assinado de Preservação de Origem (`ark_origin_ctx`)
Quando o usuário inicia login (`/entrar`) ou cadastro (`/cadastro`) a partir de uma igreja ou convite:

```ts
// CONTRATO PROPOSTO (NÃO IMPLEMENTADO AINDA)
export interface PreservedOriginContext {
  churchId: string;           // UUID validado contra public.churches (deleted_at IS NULL, status <> 'rejected')
  churchSlug: string;         // slug atual no banco na abertura do fluxo
  inviteCode?: string | null; // código sanitizado quando veio por /i/<churchId>?c=...
  flow: 'seo_public' | 'institutional_invite_qr';
  nonce: string;              // anti-CSRF / binding com PKCE
  issuedAt: number;           // TTL curto (ex.: 30 min)
}
```

**Regras obrigatórias de segurança do retorno:**
1. O cliente nunca fornece uma URL livre `?redirectTo=https://...`; envia apenas identificadores (`origin=<slug_ou_uuid>`, `invite=<code_opcional>`).
2. O servidor valida `origin` contra o banco antes de gravar o cookie `HttpOnly; SameSite=Lax; Path=/` assinado em HMAC-SHA256 (`ARKA_AUTH_STATE_SECRET`).
3. No `/auth/callback` (e-mail confirmado ou Google OAuth):
   - Verifica sessão válida (`web_consumer`);
   - Revalida o contexto assinado + estado atual da igreja no PostgreSQL;
   - **Nunca** cria vínculo automaticamente no callback;
   - Se `flow === 'institutional_invite_qr'` e `inviteCode` presente → redireciona **apenas para caminho relativo interno** `/i/${churchId}?c=${encodeURIComponent(inviteCode)}&step=confirm`;
   - Se `flow === 'seo_public'` → redireciona para `/igrejas/${currentSlug}`;
   - Se `origin` ausente, expirado ou de igreja removida/rejeitada → redireciona com segurança para `/`.

---

## 4. Contratos HTTP, SSR, SEO, PWA e QR Code

### 4.1 Rotas de Superfície Pública (`apps/web-public` — Domínio Raiz `https://<dominio>`)

| Rota | Método / Tipo | Regra de Dados & Cache | Status / SEO |
|---|---|---|---|
| `/igrejas/[slug]` | Page SSR (`Server Component`) | Consulta `public_churches_directory_view` + `church_contents` (`is_published=true`) via `ROLE anon` | `200` + `index, follow` se `verified`; `200` + banner + `noindex, nofollow` se `pending`; `404` + `noindex` se `rejected`/`deleted` |
| `/i/[churchId]` | Page SSR + Client Confirm | Valida UUID; chama `resolve_public_church_invite`; exibe convite ou bloqueio neutro conforme `D2B-07`/`08`/`09` | `noindex, nofollow` · `Cache-Control: no-store` |
| `/convite/[inviteRef]` | Page/Redirect SSR | Resolve `inviteRef` ativo no banco e redireciona internamente para `/i/<church_uuid>?c=<invite_code>` | `noindex, nofollow` · `Cache-Control: no-store` |
| `/sitemap.xml` | Route (`sitemap.ts`) | Lê exclusivamente `public_churches_sitemap_view` (`verified AND deleted_at IS NULL`) | `200 application/xml` |
| `/robots.txt` | Route (`robots.ts`) | **Permite `/igrejas/`**; `Disallow` apenas em `/api/`, `/entrar`, `/cadastro`, `/recuperar-acesso`, `/auth/`, `/i/`, `/convite/`, `/minha-conta/`, `/igreja/` | `200 text/plain` |
| `/manifest.webmanifest` | Route (`manifest.ts`) | `start_url: '/'`, `scope: '/'`, `display: 'standalone'`, ícones oficiais | `200 application/manifest+json` |
| `/.well-known/apple-app-site-association` & `assetlinks.json` | Route Handlers | Só emitem JSON se credenciais Stage 3 estiverem configuradas; incluem `/igrejas/*`, `/i/*`, `/convite/*`; excluem rotas admin/soberanas | `404` até Stage 3; `200 application/json` na Stage 3 |
| `/api/auth/consumer/login` / `signup` / `oauth` / `logout` | API Route (`no-store`) | GoTrue em produção; extensão explícita `isolated_pglite` em sandbox; emite `web_consumer` | `Cache-Control: no-store` |
| `/api/invites/accept` | `POST` (`web_consumer`) | Rate limit + `accept_church_invite` em `ROLE authenticated` | `200`/`403`/`409`/`429` · `no-store` |
| `/api/churches/[churchId]/request-membership` | `POST` (`web_consumer`) | Rate limit + `request_church_membership` em `ROLE authenticated` | `201`/`403`/`409` · `no-store` |
| `/api/churches/[churchId]/invites` & `/qr.svg` & `/qr.png` | `GET`/`POST` (`web_consumer` ou `web_admin`) | Valida `authorize_14_links` + `p_context_church_id` + `verification_status = 'verified'` (`D2B-07`) + rate limit | `200`/`201`/`403`/`429` · `Cache-Control: no-store` |
| `/api/churches/[churchId]/*` (gestão via PWA) | `GET`/`POST`/`PATCH` | Reutiliza `churchManagementHandlers` (`14 elos`); suporta `web_consumer` autorizado | `Cache-Control: no-store` |
| `/api/sovereign/*`, `/soberano*` | Bloqueados em `apps/web-public` | Rejeitados no middleware e router do domínio raiz | **`403` / `404`** |

### 4.2 Política do Service Worker (`apps/web-public/public/sw.js` — `DEP-07`)
- **Permitido cachear (`CacheFirst` / `StaleWhileRevalidate` seguro):** exclusivamente `/_next/static/*`, `/icons/*`, `/offline.html`.
- **Proibido cachear (`NetworkOnly` explícito):** qualquer requisição com método `!= GET`, cabeçalho `Authorization`, cookie de sessão para rotas `/api/*`, `/entrar`, `/cadastro`, `/recuperar-acesso`, `/auth/*`, `/i/*`, `/convite/*`, `/igreja/*`, `/minha-conta/*` e requisições Next RSC (`RSC: 1` ou `?_rsc=`).
- **Logout obrigatório:** o cliente executa `await caches.delete(...)` em todos os caches do SW e limpa estado React antes de concluir a saída.
