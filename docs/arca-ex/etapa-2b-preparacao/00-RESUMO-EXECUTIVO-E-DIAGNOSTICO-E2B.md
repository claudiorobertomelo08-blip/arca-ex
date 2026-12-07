# Resumo Executivo e Diagnóstico Técnico Preparatório — Etapa 2B

**Status:** **FASE PREPARATÓRIA CONCLUÍDA — ZERO CÓDIGO, ZERO MIGRAÇÃO SQL E ZERO DEPLOY EXECUTADOS**  
**Data:** 07/12/2026  
**Escopo desta Entrega:** Diagnóstico técnico, levantamento de dependências, mapa de integração, arquitetura proposta, contratos preparatórios, plano de implementação em blocos verificáveis, limitações externas e pendências do fundador para a futura **Etapa 2B (Web Pública, PWA, SEO e QR Code por Igreja)** — estritamente fundamentados no estado real do repositório `claudiorobertomelo08-blip/arca-ex`.

**Referências Obrigatórias:**
- Especificação consolidada da Etapa 2B (`D2B-01` a `D2B-09`): [`00-ESPECIFICACAO-ETAPA-2B.md`](../etapa-2b-especificacao/00-ESPECIFICACAO-ETAPA-2B.md) e [`05-REGISTRO-DECISOES-PENDENTES-E2B.md`](../etapa-2b-especificacao/05-REGISTRO-DECISOES-PENDENTES-E2B.md)
- Governança arquitetural: [`ADR-001 Rev.1`](../adrs/ADR-001-REV1-D01-tres-portas-entrada-v1.md), [`ADR-002`](../adrs/ADR-002-D02-troca-contexto-institucional-rls.md), [`ADR-002 Rev.1`](../adrs/ADR-002-REV1-D02-vinculo-automatico-convite-rls.md), [`ADR-003`](../adrs/ADR-003-D03-moderacao-denuncias-v1.md), [`ADR-004`](../adrs/ADR-004-D04-contagens-e-metricas-v1.md)
- Base construída preservada (sem alteração retroativa): [`entrega-etapa-1/`](../entrega-etapa-1/00-RESUMO-EXECUTIVO-ENTREGA-ETAPA-1.md) e [`entrega-etapa-2/`](../entrega-etapa-2/00-RESUMO-EXECUTIVO-ENTREGA-ETAPA-2.md)

---

## 0. Índice do Pacote Preparatório da Etapa 2B

| Arquivo | Entregáveis Cobertos | Conteúdo Principal |
|---|---|---|
| [`00-RESUMO-EXECUTIVO-E-DIAGNOSTICO-E2B.md`](./00-RESUMO-EXECUTIVO-E-DIAGNOSTICO-E2B.md) | **Entregáveis 1, 8 e 9** | Diagnóstico técnico detalhado das 10 frentes obrigatórias baseado no código/SQL real; limitações de ambiente externo; decisões que permanecem com o fundador |
| [`01-MATRIZ-DEPENDENCIAS-E2B.md`](./01-MATRIZ-DEPENDENCIAS-E2B.md) | **Entregável 2** | Matriz completa de dependências classificadas em `Bloqueadora`, `Preparável`, `Adiada` e `Decisão do fundador`, com os 6 campos obrigatórios em cada item |
| [`02-MAPA-INTEGRACAO-E-ARQUITETURA-E2B.md`](./02-MAPA-INTEGRACAO-E-ARQUITETURA-E2B.md) | **Entregáveis 3 e 4** | Mapa de integração (`Web/PWA` × `Expo` × `Painel Admin` × `Auth` × `RLS`) e arquitetura técnica proposta para a Etapa 2B sob a Estrutura `1A` |
| [`03-CONTRATOS-E-INTERFACES-E2B.md`](./03-CONTRATOS-E-INTERFACES-E2B.md) | **Entregável 5** | Contratos propostos (SQL aditivo, TypeScript `web_consumer`/JWT, Auth `origin`+`invite`, HTTP/SSR/SEO, PWA/SW e QR/convites) — **apenas especificação contratual, sem implementação** |
| [`04-PLANO-IMPLEMENTACAO-E-ACEITE-E2B.md`](./04-PLANO-IMPLEMENTACAO-E-ACEITE-E2B.md) | **Entregáveis 6 e 7** | Plano de implementação em 7 blocos pequenos verificáveis (`B1` a `B7`), estratégia de testes/regressão e critérios objetivos de aceite de cada bloco |

---

## 1. Síntese Executiva do Diagnóstico

A auditoria direta das **10 migrações SQL (`20261206000100` a `20261206001000`)**, das **3 Edge Functions (`supabase/functions/*`)**, do núcleo **Stage 2 (`src/server/stage2/*`, `src/types/stage2.ts`, `server.ts`)** e do app **`apps/admin-web/`** comprova que a fundação das Etapas 1 e 2 é sólida e compatível com a futura Etapa 2B — **desde que dependências técnicas reais identificadas abaixo sejam resolvidas de forma aditiva e disciplinada antes ou durante os primeiros blocos da Etapa 2B**.

Principais constatações verificadas diretamente no código:
1. **PostgreSQL / 14 Elos já compatível com gestão via PWA e Expo (`D2B-03`/`D2B-05`), e SQL soberano bloqueia corretamente não-`web_admin`:** `authorize_14_links`, `has_active_church_membership`, `decide_church_membership`, `revoke_membership_or_role` e `submit_prayer_response` validam `auth.uid()` + vínculo `active` + 14 elos sem restringir por `capability`, enquanto `get_sovereign_operational_counters`, `verify_church_institution` e `review_artist_qualification` já bloqueiam qualquer capability diferente de `'web_admin'` e exigem `aal = 'aal2'`.
2. **Camada de capabilities em TypeScript e Edge Functions está fechada em `'mobile' | 'web_admin'` e bloqueando `'mobile'` em gestão institucional:** `supabase/functions/_shared/security.ts` rejeita tokens `'web_consumer'`, e trata rotas administrativas sem distinguir a **superfície exclusiva `web_admin` (`admin.<dominio>`)** das **rotas compartilhadas de gestão institucional da própria igreja (`church_management`)**. Na Etapa 2B, tanto `'mobile'` (Expo) quanto `'web_consumer'` (Web/PWA) — além de `'web_admin'` — devem poder gerir **a própria igreja** quando autenticados, com vínculo `active`, cargo/permissões válidos pelos `14 elos` e contexto `p_context_church_id` validados em tempo real no PostgreSQL, mantendo `'sovereign'` e `'financial'` (e rotas exclusivas da superfície `admin.<dominio>`) com **`403`** absoluto para `'mobile'` e `'web_consumer'`.
3. **Vazamentos e lacunas de projeção pública no schema da Etapa 1 (`000700` e `000800`):**
   - `public.public_churches_directory_view` filtra apenas `WHERE c.deleted_at IS NULL` e hoje **expõe igrejas `verification_status = 'rejected'`**;
   - `GRANT SELECT ON public.churches TO anon, authenticated` combinado com `churches_read_public` (`USING (deleted_at IS NULL)`) expõe **todas as colunas** (inclusive `founder_account_id` e `verified_by_account_id`) e linhas `rejected` diretamente via PostgREST;
   - `church_contents_select_public_or_staff` permite leitura `anon` de conteúdos publicados sem conferir se a igreja pai está `deleted_at IS NULL` e `verification_status IN ('verified', 'pending')`.
4. **Ausência de estrutura segura para convites/QR rotacionáveis (`D2B-04`, `D2B-07`, `D2B-08`, `D2B-09`):** não existe ainda tabela de convites rotacionáveis/pausáveis (`church_invites`) com armazenamento exclusivo de **hash criptográfico (`invite_code_hash`)** e comparação em tempo constante, rastreabilidade sem segredo em texto puro em `church_memberships`, cabeçalhos `Referrer-Policy: no-referrer` + `Cache-Control: no-store`, nem RPC `accept_church_invite` (`SECURITY DEFINER`) capaz de cumprir as 5 condições cumulativas e o reingresso `D2B-08` (`8A`) — especialmente porque `idx_memberships_active_pending_blocked_unique` cobre `('pending','active','blocked')` e deixa `'rejected'`, `'ended_by_user'` e `'removed_by_church'` fora do índice único.
5. **Incompatibilidade parcial no runtime local e no código Stage 2 existente:** `apps/admin-web/src/middleware.ts` bloqueia prefixos como `/qr-code` e `/app` (`404`); `src/server/stage2/router.ts` também bloqueia `qr-code` em `isBlockedNegativeScopePath`; `src/server/stage2/db.ts` só cria credenciais locais para contas `adminLoginEligible` e `/api/auth/login` emite apenas `web_admin`; e `src/types/stage2.ts:77` grafa `'left'` em vez do enum SQL real `'ended_by_user'` (`000100:30`).
6. **Ausência total de infraestrutura Web Pública/PWA/SEO:** ainda não há `apps/web-public/`, rotas `/igrejas/[slug]`, `/i/[churchId]`, `/sitemap.ts`, `/robots.ts`, `/manifest.ts`, `Service Worker` restrito, biblioteca local de QR (`SVG`/`PNG`) nem rotas `/.well-known/*` para Universal/App Links.

---

## 2. Entregável 1 — Diagnóstico Técnico Detalhado nas 10 Áreas Obrigatórias

### Área 1 — Autenticação, Sessões e Retorno à Igreja de Origem
- **Base aproveitável encontrada:**
  - `supabase/migrations/20261206000200_block1_identity_and_auth_convergence.sql` implementa 1:1 `auth.users ↔ public.accounts` (`person_ref` imutável, `auth_providers`) via triggers `trg_auth_users_sync_account` e `trg_auth_identities_sync_account`, com `GRANT` ao papel `supabase_auth_admin`.
  - `supabase/functions/auth-recovery/index.ts` implementa `OBS-38` (anti-enumeração + bloqueio de criação de senha local paralela para contas `google`-only + rate limit `auth_recovery`).
- **Lacunas e incompatibilidades encontradas:**
  - `supabase/config.toml` define apenas `site_url = "http://localhost:3000"` sem `additional_redirect_urls` para `/auth/callback`, domínio raiz (`https://<dominio>/*`) ou painel separado (`https://admin.<dominio>/*`).
  - `src/server/stage2/crypto.ts`, `db.ts` e `router.ts` operam exclusivamente o adaptador isolado `isolated_pglite_local_auth`: `db.ts` semeia `auth.stage2_credentials` apenas para as 3 contas administrativas (`adminLoginEligible: true`), sem fluxo de cadastro/login para contas consumidoras (`memberSilva`, novas contas e-mail ou simulação Google OAuth) nem emissão de JWT com `capability = 'web_consumer'`.
  - Não existe pacote `@supabase/supabase-js` nem `@supabase/ssr` instalado em `package.json`, nem handler `/auth/callback` com preservação segura (anti-*Open-Redirect*, cookie `HttpOnly` selado sem vazar `invite_code` na URL de retorno nem em `Referer`) de `origin` (`church_slug`/`church_uuid`) e contexto do convite.
  - Em produção com **Supabase GoTrue real**, os JWTs padrão do GoTrue trazem `aud = "authenticated"` e não contêm `claims.capability` nem `aud = "arka_web_consumer"` nativamente sem **Custom Access Token Hook** (ou emissão/troca controlada via BFF/Edge), o que impactaria `verifyHs256Jwt` em `_shared/security.ts`.

### Área 2 — Capabilities e Autorização (`mobile`, `web_consumer`, `web_admin`)
- **Base aproveitável encontrada:**
  - `supabase/migrations/20261206000900` (`get_sovereign_operational_counters`) e `20261206001000` (`verify_church_institution`, `review_artist_qualification`) checam `v_capability <> 'web_admin'` + `v_aal <> 'aal2'` no próprio PostgreSQL (`FORBIDDEN_403_CAPABILITY` / `FORBIDDEN_2FA_REQUIRED`). Logo, tanto `web_consumer` quanto `mobile` já são barrados no banco em qualquer RPC soberana.
  - `supabase/functions/admin-gateway/index.ts` e `_shared/security.ts` já aplicam validação rigorosa de `iss`, `aud`, `exp`, `capability` e `aal` no servidor antes do banco.
- **Lacunas e incompatibilidades encontradas:**
  - `_shared/security.ts:10` define `ClientCapability = 'mobile' | 'web_admin'`, sem `'web_consumer'`.
  - `_shared/security.ts:253-268` (`isAudienceValidForCapability`) e `:365` (`verifyHs256Jwt`) rejeitam `'web_consumer'`.
  - `_shared/security.ts:376-429` (`assertRouteCapability`) precisa distinguir claramente:
    1. **`'church_management'` (gestão institucional da própria igreja):** aceita **`mobile` (Expo), `web_consumer` (Web/PWA) OU `web_admin`**, **sempre** sem conceder privilégio pelo canal e exigindo validação síncrona em tempo real no PostgreSQL de `auth.uid()` + vínculo institucional `active` + cargo e permissões efetivas (`authorize_14_links`) + `p_context_church_id` (`ADR-002`) — retornando `403` para quem não tiver autorização ou tentar atuar em outra igreja;
    2. **`'web_admin'` (rotas exclusivas da superfície separada `admin.<dominio>`, `/api/admin/*`, `/admin/*`, sessão/MFA admin):** restrita a `'web_admin'` (`403` para `'mobile'` e `'web_consumer'`), preservando integralmente a separação de superfícies e os testes de regressão das Etapas 1 e 2;
    3. **`'sovereign'` e `'financial'` (`/api/sovereign/*`, `/sovereign/*`, `/soberano/*`, RPCs soberanas, `/financial/*`):** **exclusivas de `'web_admin' + 'aal2'`** (`403` absoluto para **`'mobile'` e `'web_consumer'`**).
  - `supabase/functions/essential-notifications-dispatch/index.ts:83` restringe disparo HTTP a `'web_admin'`. Embora `decide_church_membership` e `submit_prayer_response` já enfileirem notificações dentro do PostgreSQL (`SECURITY DEFINER`), chamadas HTTP diretas de gestão da igreja devem usar as RPCs `SECURITY DEFINER` ou respeitar exatamente a fronteira `church_management` × `web_admin`.
  - `src/types/stage2.ts:38` fixa `capability: 'web_admin'` em `AdminSession`.

### Área 3 — 14 Elos e RLS em Tempo Real (`ADR-002`)
- **Base aproveitável encontrada:**
  - `supabase/migrations/20261206000700` (`authorize_14_links`, `has_active_church_membership`, `is_active_account`, `is_sovereign_admin`) e `20261206000800` (`FORCE ROW LEVEL SECURITY` nas 20 tabelas) derivam identidade exclusivamente via `auth.uid()` e checam em tempo real vínculo `active`, cargo, ministério, unidade, recurso, permissão, ação, data tier, escopo, contexto (`p_context_church_id`) e validade temporal.
  - `000900` já garante revogação imediata (`revoke_membership_or_role`) e isolamento entre igrejas (`ADR-002`).
- **Lacunas e limitações encontradas:**
  - Não existe ainda RPC `SECURITY DEFINER` dedicada ao fluxo de **aceite de convite institucional** (`accept_church_invite`) nem RPC opcional padronizada `request_church_membership` (hoje pedidos manuais usam `INSERT` direto sujeito a `memberships_insert_request_own` + `guard_membership_transitions`).
  - `guard_membership_transitions()` (`000400:75-80`) verifica `accepting_memberships`, mas **não impede** `INSERT status = 'pending'` em igreja com `verification_status = 'rejected'`.
  - `src/server/stage2/router.ts:587` já consulta `has_active_church_membership(churchId)` em tempo real; para o Web/PWA (`web_consumer`), toda rota de gestão da igreja e de consumo contextualizado (`prayer_requests`, `church_memberships`, `churches`) deverá exigir `p_context_church_id` explícito e executar dentro de transação `SET LOCAL ROLE authenticated` com `request.jwt.claim.sub` e `request.jwt.claims` reais — **nunca** `service_role`.
  - **Bug de tipagem encontrado:** `src/types/stage2.ts:77` declara `'left'` no lugar de `'ended_by_user'` (`000100:30`).

### Área 4 — Projeção Pública (`Elo 11` × `ADR-004` × `D2B-02`)
- **Base aproveitável encontrada:**
  - `000400` + `000800:76,188` blindam completamente `public.follows` contra `anon` e terceiros (cumprindo `ADR-004` — zero contagem de seguidores).
  - `000700:264-283` (`public.public_churches_directory_view`) já projeta apenas colunas públicas sem contadores (`id`, `slug`, `name`, `denomination`, `bio`, `logo_url`, `cover_url`, `address_line`, `city`, `state_uf`, `country`, `service_schedules`, `public_contacts`, `official_links`, `accepting_memberships`, `verification_status`).
- **Vazamentos reais encontrados que BLOQUEIAM exposição pública direta sem correção na Etapa 2B:**
  1. **`public_churches_directory_view` (`000700:283`):** tem `WHERE c.deleted_at IS NULL`, expondo também igrejas **`rejected`**.
  2. **`GRANT SELECT ON public.churches TO anon, authenticated` (`000800:65`) + `churches_read_public` (`000800:151-153`):** permitem que qualquer cliente `anon` consulte diretamente `public.churches` via PostgREST lendo `founder_account_id`, `verified_by_account_id`, `verified_at` e igrejas `rejected`.
  3. **`church_contents_select_public_or_staff` (`000800:420-443`):** permite que `anon` leia linhas com `is_published = true AND deleted_at IS NULL` **sem verificar se a igreja pai está `deleted_at IS NULL` e `verification_status IN ('verified', 'pending')`**, podendo vazar comunicados de igrejas rejeitadas ou removidas.

### Área 5 — SEO e Publicação (`D2B-02`)
- **Situação atual:** Inexistente na base de código. `apps/admin-web/src/app/layout.tsx` define metadados estáticos administrativos e `apps/admin-web/src/middleware.ts` bloqueia prefixos públicos (`404`). Não existem `sitemap.ts`, `robots.ts`, rotas `/igrejas/[slug]`, `generateMetadata`, nem JSON-LD.
- **Requisitos técnicos levantados:**
  - Separar host/app público (`apps/web-public/`) do painel `apps/admin-web/` (`Estrutura 1A`).
  - `apps/web-public/src/app/igrejas/[slug]/page.tsx` via **Server Components (SSR)** com `generateMetadata()`:
    - `verified` (`deleted_at IS NULL`): `200 OK`, `robots: { index: true, follow: true }`, `<link rel="canonical">`, `OpenGraph`, `JSON-LD Schema.org/Church` (zero PII e zero métricas), incluída em `/sitemap.xml`.
    - `pending` (`deleted_at IS NULL`): `200 OK` por endereço direto, banner transparente de cadastro em análise, `robots: { index: false, follow: false }` + `X-Robots-Tag: noindex, nofollow`, **fora** do `/sitemap.xml`, sem QR Code ativo (`D2B-07`).
    - `rejected` ou `deleted_at IS NOT NULL`: `notFound()` (`404`) ou `410 Gone` + `X-Robots-Tag: noindex, nofollow`, **fora** do `/sitemap.xml`, sem vazar motivo de rejeição.
  - `robots.ts`: **proibido bloquear `/igrejas/` com `Disallow`** no `robots.txt` público (para permitir leitura da diretiva `noindex` em igrejas `pending`); bloquear apenas `/api/`, `/entrar`, `/cadastro`, `/recuperar-acesso`, `/auth/`, `/i/`, `/convite/`. Já em `admin.<dominio>`, manter `noindex, nofollow` + `Disallow: /`.
  - Reserva de slugs reservados no cadastro de igrejas para evitar colisão de roteamento (`/igrejas/admin`, `/igrejas/api`, etc.).

### Área 6 — PWA e Política Estrita de Cache (`Zero Vazamento`)
- **Situação atual:** Não há `manifest.ts`, `manifest.webmanifest`, ícones PWA (`192x192`, `512x512`, `maskable`), nem `Service Worker` em nenhuma pasta do repositório.
- **Riscos técnicos identificados:**
  - Se um Service Worker com estratégia *Stale-While-Revalidate* ou *Cache-First* interceptar rotas `/api/*`, payloads SSR autenticados, cookies ou painéis de gestão no celular, pode ocorrer vazamento local entre sessões no mesmo dispositivo ou exibição de estado revogado (`ADR-002`).
  - Se `apps/web-public` e `apps/admin-web` dividissem a mesma origem (`1B`), o escopo `/` do SW público interceptaria rotas soberanas — risco já mitigado pela escolha da **Estrutura `1A`** (`D2B-01`).
- **Solução necessária:** Service Worker minimalista registrado **exclusivamente no domínio raiz (`<dominio>`)**, com política explícita:
  - Cache apenas de assets estáticos (`/_next/static/*`, `/icons/*`, `/offline.html`);
  - **`NetworkOnly` estrito** (bypass completo do Cache API + `Cache-Control: no-store` e `Referrer-Policy: no-referrer` nas rotas de convite/auth/API) para `/api/*`, `/entrar`, `/cadastro`, `/recuperar-acesso`, `/auth/*`, `/i/*`, `/convite/*`, ações autenticadas, gestão institucional da igreja e payloads RSC dinâmicos;
  - Limpeza ativa de memória e `caches.delete(...)` no logout.

### Área 7 — QR Code e Convites Institucionais (`D2B-04`, `D2B-07`, `D2B-08`, `D2B-09`)
- **Situação atual:** Não há tabela `church_invites`, nem colunas de origem/confirmação em `church_memberships`, nem biblioteca geradora de QR em `package.json`, e `router.ts:115` + `middleware.ts:18` bloqueiam `qr-code` com `404` (correto na Etapa 2).
- **Dependências técnicas e controles de segurança obrigatórios identificados:**
  1. **Schema aditivo de convites sem segredo em texto puro (`public.church_invites`):** gera códigos criptograficamente aleatórios e imprevisíveis de alta entropia (CSRNG ≥ 128–192 bits base64url) e **não armazena o segredo do convite em texto puro no banco**: persiste **`invite_code_hash`** (hash criptográfico com chave/sal no servidor para validação) + prefixo/referência não sensível para auditoria, `id`, `church_id` (`churches.id` imutável `D2B-04`), `status` (`active | paused | revoked | rotated`), `confirmed_by_manager_at`, `confirmed_by_account_id`, `created_at`, `paused_at`, `revoked_at`, `rotated_from_invite_id`, permitindo exatamente **um** convite ativo vigente por igreja via índice único parcial (`WHERE status = 'active'`). Na criação/rotação, o token compartilhável e os artefatos QR são entregues ao gestor na resposta imediata (`Cache-Control: no-store`); reemissão sem manter texto puro no banco ocorre via rotação controlada (ou KMS/Vault em produção, nunca coluna texto puro no PostgreSQL).
  2. **Rastreabilidade de vínculo sem vazamento do código (`public.church_memberships`):** colunas aditivas `membership_source` (`'manual_request' | 'founder_bootstrap' | 'institutional_invite_qr'`), `invite_id` (`REFERENCES church_invites(id)`), `invite_token_fingerprint` *(apenas referência/digest mascarado de auditoria — **zero** código completo em texto puro)*, `express_confirmed_at`.
  3. **Comparação segura, zero logs e proteção de `Referer`/cache:**
     - Comparação do código recebido sempre no servidor em tempo constante (`crypto.timingSafeEqual` / verificação criptográfica de `invite_code_hash`);
     - **Proibição absoluta** de registrar códigos completos de convite (ou query `?c=...`) em `security_audit_logs`, logs de servidor, mensagens de erro ou respostas desnecessárias da API (estendendo `FORBIDDEN_AUDIT_KEY_PATTERN` em `_shared/security.ts`);
     - Cabeçalhos obrigatórios **`Referrer-Policy: no-referrer`** e **`Cache-Control: no-store`** em `/i/*`, `/convite/*`, `/entrar`, `/cadastro`, `/auth/callback` e `/api/invites/*` (impedindo vazamento via `Referer` e cache de navegador/SW), além de **zero scripts externos ou ferramentas de analytics** nessas páginas.
  4. **RPC atômica `public.accept_church_invite(p_church_id, p_invite_code, p_express_confirmed)` (`SECURITY DEFINER`):**
     - Valida o hash em tempo constante e as **5 condições cumulativas (`D2B-09`)**: conta ativa/verificada (`auth.uid()`), igreja `verification_status = 'verified' AND deleted_at IS NULL` (`D2B-07`), `accepting_memberships = true`, convite existente pertencente àquela igreja e `status = 'active'`, e `p_express_confirmed = true`.
     - Executa a matriz completa **`D2B-08` (`8A`)**: bloqueia `'blocked'`, recusa auto-ativação para `'removed_by_church'` e `'rejected'` (exigindo fluxo manual), preserva `'active'` idempotentemente sem tocar em cargos (`membership_role_assignments`), promove `'pending'` → `'active'` e permite retorno após `'ended_by_user'` com novo registro/origem — sem nunca gravar em `membership_role_assignments` e preservando todos os vínculos em outras igrejas (`ADR-002`).
     - Pausa, revogação e rotação invalidam imediatamente o `invite_code_hash` anterior.
  5. **Geração local sem terceiros:** adicionar pacote `qrcode` (com `@types/qrcode`) para renderização `SVG` e `PNG` `1024x1024` localmente, sem chamadas externas.
  6. **Rate limiting:** adicionar políticas dedicadas em `_shared/security.ts` para resolução pública `/i/*`, download QR e `accept_church_invite`.

### Área 8 — Painel Institucional da Igreja no PWA e Expo vs Painel Soberano (`D2B-03`, `D2B-05`)
- **Base aproveitável encontrada:**
  - `src/server/stage2/router.ts:578-1091` já implementa toda a lógica de gestão institucional (`/overview`, `/profile`, `/memberships`, `/decide`, `/revoke`, `/governance`, `/units`, `/ministries`, `/roles`, `/assignments`, `/contents`, `/prayers`, `/respond`) executando via `asAuthenticatedRls` com `has_active_church_membership` e `authorize_14_links`.
  - `src/server/stage2/router.ts:1094-136` isola `/api/sovereign/*` atrás de `web_admin` + `aal2` + `public.is_sovereign_admin()`.
- **Lacunas identificadas:**
  - Hoje os handlers institucionais vivem em `/api/admin/churches/:churchId/*`, classificados em `classifyStage2Route` como `'web_admin'`, rejeitando tanto `'web_consumer'` quanto `'mobile'`.
  - Os componentes UI (`src/components/stage2/*`) assumem navegação interna em `src/App.tsx` sob SPA Vite / `apps/admin-web`. Para assegurar **paridade real (`D2B-03`)** entre **Expo (`mobile`)** e **Web/PWA (`web_consumer`)**, a lógica compartilhada de `router.ts` deve extrair os handlers institucionais para um contrato compartilhado (`/api/churches/:churchId/*`, classe `'church_management'`) que aceite **`'mobile'`, `'web_consumer'` ou `'web_admin'`** — sempre exigindo no servidor e no PostgreSQL identidade autenticada (`auth.uid()`), vínculo institucional `active`, cargo/permissões efetivas (`authorize_14_links` — todos os 14 elos) e contexto (`p_context_church_id`) —, além dos novos endpoints de gestão de QR/convite (bloqueados quando `verification_status <> 'verified'`). As rotas exclusivas da superfície `admin.<dominio>` (`/api/admin/*`, mantendo regressão da Etapa 2) e toda rota soberana (`/api/sovereign/*` e `apps/admin-web/src/app/soberano/`) permanecem **estritamente inacessíveis (`403`/`404`)** para `'mobile'` e `'web_consumer'`.

### Área 9 — Integração Futura com App Expo (`Etapa 3` — Universal Links / App Links)
- **Situação atual:** Não há projeto Expo no repositório (`Etapa 3` futura), nem manifestos `/.well-known/apple-app-site-association` ou `/.well-known/assetlinks.json`.
- **Separação clara entre Etapa 2B e Etapa 3:**
  - **Cabe à Etapa 2B (`Preparável`):** garantir que as rotas públicas `/igrejas/[slug]`, `/i/[churchId]` e `/convite/[inviteRef]` no domínio raiz tenham semântica estável baseada em `church_uuid` (`D2B-04`), infraestrutura preparada de placeholders/rotas para `/.well-known/*` e separação de host (`admin.<dominio>` fora dos manifestos), além de contratos compartilhados (`accept_church_invite`, classe `'church_management'` para paridade entre `mobile` e `web_consumer`) que o Expo consumirá na Etapa 3 sem duplicar regras nem burlar os 14 elos.
  - **Fica adiado para a Etapa 3 (`Adiada`):** preenchimento real de `appID` (`TEAM_ID.bundleIdentifier`) no AASA e `sha256_cert_fingerprints` + `package_name` no `assetlinks.json`, deep linking nativo `expo-router` e fluxos internos do app.

### Área 10 — Domínio, DNS, Hospedagem e Ambiente Local vs Produção (`D2B-01`)
- **Situação atual no repositório:**
  - `server.ts` roda Express + Vite middlewares na porta `3000` (apenas desenvolvimento/preview do sandbox AI Studio).
  - `apps/admin-web/` possui `next` `16.5.0` e passou em `next typegen` + `tsc` na Etapa 2, mas não executa `next build`/`next start` como processo único na porta `3000` do sandbox atual.
  - `.env.example` lista apenas `APP_URL`, `SUPABASE_*`, `GOOGLE_OAUTH_CLIENT_*`, `ARKA_JWT_ISSUER`, `ARKA_MOBILE_AUDIENCE`, `ARKA_ADMIN_AUDIENCE` e `ADMIN_BOOTSTRAP_PASSCODE` — faltam variáveis da Etapa 2B (`ARKA_WEB_CONSUMER_AUDIENCE`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_ADMIN_URL`, `ARKA_AUTH_STATE_SECRET`, etc.).
- **Dependências pendentes:**
  - Escolha do nome oficial e registro/apontamento DNS do domínio canônico (`<dominio>` + `admin.<dominio>`) pertencem exclusivamente ao fundador (`D2B-01`).
  - Implantação em dois apps/origens reais (`https://<dominio>` e `https://admin.<dominio>`), TLS/HTTPS obrigatório para PWA instalável/Universal Links e substituição do adaptador `isolated_pglite` pelo projeto Supabase real com GoTrue + MFA pertencem ao ambiente hospedado externo.

---

## 3. Entregável 8 — Registro das Limitações Dependentes de Ambientes Externos

As limitações abaixo são **reais do ambiente atual** e **não podem ser falsificadas nem resolvidas apenas em código local**:

| ID | Limitação Externa | Impacto Real na Etapa 2B | Como Testar Localmente Sem Falsificar | O que Fica Para o Ambiente Externo |
|---|---|---|---|---|
| **LIM-01** | **Domínio oficial e DNS não registrados (`D2B-01`)** | Impede publicação de URLs canônicas definitivas, `sitemap.xml` produtivo, Google Search Console, cookies multi-subdomínio reais e impressão definitiva de QR Codes físicos | Usar base URL configurável por env (`http://localhost:3000` / fixture `https://igrejas.arkaex.test`) em testes de SSR, `canonical`, `sitemap` e geração QR | Escolha do domínio pelo fundador, registro DNS (`@` e `admin`), emissão de certificados TLS |
| **LIM-02** | **Ausência de conexão operacional ao Supabase Cloud + GoTrue real** | O banco local atual é `PGlite` em memória; não há emissão real de JWT por GoTrue, envio real de e-mail de confirmação (`auth/v1/signup`), OAuth Google real nem GoTrue MFA (`auth.mfa_factors`) | Executar todas as migrações (`000100..001100`), triggers e RPCs (`accept_church_invite`, `authorize_14_links`) dentro do `PGlite` com `ROLE anon`/`authenticated` + adaptador isolado de auth consumidor para testes E2E locais | `supabase db push`, configuração de Auth Redirect URLs, Custom Access Token Hook (ou BFF de troca/validação JWKS), chaves Google OAuth reais e remoção do adaptador `isolated_pglite_local_auth` |
| **LIM-03** | **Sandbox AI Studio não executa dois hosts Next.js standalone com HTTPS público** | `server.ts` na porta `3000` serve Vite; `HTTPS` real, cabeçalhos HSTS/CSP de borda, instalação real do PWA no navegador móvel e captura de `Googlebot` real exigem servidor HTTP/HTTPS externo | Validar `next typegen`, `tsc --noEmit`, `next build` (se suportado sem rede externa) e testes HTTP diretos contra routers/handlers Next.js e Express simulando cabeçalhos `Host`/`X-Forwarded-Host` | Deploy separado em infraestrutura Node/Next (`https://<dominio>` para `apps/web-public` e `https://admin.<dominio>` para `apps/admin-web`) com proxy reverso/WAF e HTTPS |
| **LIM-04** | **Credenciais de build nativo Expo inexistentes (`Etapa 3`)** | Não existem `Apple Team ID`, `Bundle ID` publicado nem `SHA-256` da keystore Android para preencher `/.well-known/apple-app-site-association` e `assetlinks.json` | Validar rotas estruturais e exclusão de rotas administrativas/soberanas dos manifestos de links | Publicação/assinatura do App Expo na Etapa 3 e atualização das variáveis de manifesto |
| **LIM-05** | **Rate limiting distribuído e SMTP/Push transacional reais** | `SlidingWindowRateLimiter` em memória protege apenas uma instância; e-mails de verificação e notificações não saem para provedores reais | Testar política de `429 Retry-After` em memória e persistência em `essential_notifications` | Store distribuído (Redis/Upstash/API Gateway) e provedor SMTP/Push no Supabase |
| **LIM-06** | **Push/Pull remoto do GitHub nesta sandbox** | A sandbox atual não possui credencial interativa de escrita (`git push`) no remoto `claudiorobertomelo08-blip/arca-ex` | Preparar diffs validados e sincronizar clone local limpo para execução pelo fundador | `git push` autenticado com PAT/SSH pelo fundador quando aprovar |

---

## 4. Entregável 9 — Lista de Decisões Que Ainda Precisam de Aprovação do Fundador

Nenhuma das decisões abaixo foi presumida ou decidida por esta análise técnica. Permanecem sob deliberação exclusiva do fundador:

### 4.1 Decisões Bloqueantes para Exposição Pública / Produção (Já Registradas em `D2B-01`)
1. **Escolha do nome do domínio canônico oficial do ARKA EX** *(ex.: `.com.br`, `.app`, `.org`, etc.)* e **registro + configuração DNS** da **Estrutura `1A`** (`<dominio>` e `admin.<dominio>`).

### 4.2 Autorização de Execução e Escopo de Código
2. **Aprovação formal desta Fase Preparatória após auditoria independente** e **autorização explícita para iniciar a Etapa 2B em código** (bloco por bloco ou integralmente em ambiente isolado).

### 4.3 Decisões de Infraestrutura/Produto para Fases Posteriores (Não Bloqueiam a Construção Isolada da Etapa 2B, Mas Precisam de Definição Antes dos Respectivos Marcos)
3. **Modelo de autenticação de produção para `capability` em GoTrue (Decisão técnica/arquitetural a confirmar antes do go-live):** adotar **Supabase Custom Access Token Hook (PostgreSQL)** injetando `capability` (`mobile` / `web_consumer` / `web_admin`) e `aud` esperado conforme cliente/origem **OU** BFF server-side que valida o JWT do GoTrue (JWKS) e emite/valida sessão de canal dedicada mantendo `auth.uid()` no Postgres. *(Ambas mantêm a mesma semântica no servidor; a definição é necessária na fase de conexão ao Supabase hospedado.)*
4. **Identificadores de loja Apple/Google (`Etapa 3`):** `Bundle ID` iOS, `Apple Team ID`, `applicationId` Android e `SHA-256` da assinatura para ativação definitiva de `/.well-known/*`.
5. **Políticas abertas de entregas adjacentes (inalteradas nesta fase):**
   - **`ADR-003 §4.1`:** duração exata das restrições/suspensões temporárias e fluxo de contestação;
   - **`D2B-06` (`D-05 PD-03` + `PF-01`):** presença de vídeos nas páginas públicas Web/PWA (reservado exclusivamente para a **Etapa 4**).
