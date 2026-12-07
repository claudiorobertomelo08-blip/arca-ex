# Matriz Completa de Dependências — Preparação da Etapa 2B

**Status:** **PREPARAÇÃO TÉCNICA — ZERO CÓDIGO ALTERADO**  
**Referência:** [`00-RESUMO-EXECUTIVO-E-DIAGNOSTICO-E2B.md`](./00-RESUMO-EXECUTIVO-E-DIAGNOSTICO-E2B.md)

> **Critério de Classificação Obrigatório:**
> - **`Bloqueadora`**: impede construir com segurança, gera risco direto de vazamento/regressão ou conflito de contrato com as Etapas 1 e 2 se não for resolvida no início/base da Etapa 2B (ou na publicação real quando externa).
> - **`Preparável`**: pode e deve ser preparada de forma limpa e aditiva como contrato ou bloco estrutural da Etapa 2B sem afetar Etapas 1–2.
> - **`Adiada`**: pertence legitimamente à Etapa 3 (Expo), Etapa 4 (`D2B-06`/vídeos) ou operação em nuvem pós-construção isolada.
> - **`Decisão do fundador`**: exige aprovação ou escolha exclusiva do fundador (nunca presumida pela engenharia).

---

## 1. Resumo Quantitativo por Classe e Frente

| Classe | Quantidade | Itens |
|---|---|---|
| **`Bloqueadora`** | 8 | `DEP-01`, `DEP-02`, `DEP-03`, `DEP-04`, `DEP-05`, `DEP-06`, `DEP-07`, `DEP-08` |
| **`Preparável`** | 9 | `DEP-09`, `DEP-10`, `DEP-11`, `DEP-12`, `DEP-13`, `DEP-14`, `DEP-15`, `DEP-16`, `DEP-17` |
| **`Adiada`** | 4 | `DEP-18`, `DEP-19`, `DEP-20`, `DEP-21` |
| **`Decisão do fundador`** | 3 | `DEP-22`, `DEP-23`, `DEP-24` |

---

## 2. Matriz Completa das 24 Dependências (6 Campos Obrigatórios por Item)

### Grupo A — Dependências `Bloqueadora`

#### `DEP-01` — Suporte a `capability = 'web_consumer'` e paridade institucional (`mobile` e `web_consumer`) sem abrir Painel Soberano (`D2B-03`, `D2B-05`)
- **Classificação:** **`Bloqueadora`** *(para implementação dos blocos autenticados Web/PWA e contratos compartilhados)*
- **Situação atual:** O núcleo compartilhado de segurança aceita apenas `'mobile'` e `'web_admin'`, rejeitando tokens `'web_consumer'` na verificação JWT e classificando toda rota administrativa de igreja apenas sob `/api/admin/*` como exclusiva de `'web_admin'`, bloqueando também `'mobile'` de gerir a própria igreja mesmo quando autorizado pelos `14 elos`.
- **Evidência encontrada no repositório:**
  - `supabase/functions/_shared/security.ts:10` (`export type ClientCapability = 'mobile' | 'web_admin'`), `:253-268` (`isAudienceValidForCapability`), `:365` (`verifyHs256Jwt` lança `INVALID_CAPABILITY_CLAIM`), `:376-429` (`assertRouteCapability`).
  - `supabase/functions/essential-notifications-dispatch/index.ts:83` (`assertRouteCapability(claims, 'web_admin', jwtConfig)`).
  - `src/server/stage2/router.ts:124` (`classifyStage2Route` retorna `'web_admin'` para `/api/admin*`).
- **Risco de não resolver:** Ou o PWA não consegue autenticar usuários/gestores com token próprio (`INVALID_CAPABILITY_CLAIM`), ou o aplicativo Expo (`mobile`) fica indevidamente impedido de exercer gestão institucional legítima da própria igreja em contradição com `D2B-03`, ou alguém tentando contornar acaba emitindo `web_admin` fora da superfície administrativa ou enfraquecendo a trava soberana (`403` para ambos), violando `ADR-001 Rev.1` e `D2B-05`.
- **Solução técnica proposta:** Estender `ClientCapability` para `'mobile' | 'web_consumer' | 'web_admin'`, adicionar `webConsumerAudience` (`'arka_web_consumer'`) em `JwtValidationConfig` (exigindo correspondência exclusiva de audiência), criar a classe compartilhada **`'church_management'`** (`/api/churches/:churchId/*`) aceitando **`'mobile'`, `'web_consumer'` ou `'web_admin'`** — **sem conceder nenhum privilégio apenas pela capability** e subordinando toda operação em tempo real no PostgreSQL a `auth.uid()` + `has_active_church_membership` + cargo/permissões efetivas (`authorize_14_links`) + `p_context_church_id` (`ADR-002`). Manter a superfície separada `'web_admin'` (`admin.<dominio>`, `/api/admin/*`, `/admin/*`, sessão/MFA admin) restrita a `'web_admin'` (preservando os testes de regressão das Etapas 1 e 2) e manter **`'sovereign'` e `'financial'` estritamente restritas a `'web_admin' + 'aal2'`** (**`403` absoluto para `'mobile'` e `'web_consumer'`**). Preservar RPCs SQL `SECURITY DEFINER` como caminho oficial de enfileiramento de notificações quando disparadas pelo PWA ou Expo.
- **Arquivos e módulos envolvidos:** `supabase/functions/_shared/security.ts`, `supabase/functions/admin-gateway/index.ts`, `supabase/functions/essential-notifications-dispatch/index.ts`, `src/server/stage2/crypto.ts`, `src/server/stage2/router.ts`, futuro `src/server/shared/churchManagementHandlers.ts`, futuro `src/server/stage2b/*`, `.env.example`, `src/types/stage2.ts`.
- **Critério objetivo de conclusão:** Tokens `'web_consumer'` validam assinatura/audiência no servidor; gestor autorizado da Igreja A com token **`'mobile'` OU `'web_consumer'`** administra a própria Igreja A (`200/201` em `church_management` após validação de 14 elos + contexto no Postgres), mas ambos recebem `403` na Igreja B, em rotas sem cargo/permissão e em qualquer rota soberana (`/api/sovereign/*`, `/sovereign/*`, `/soberano/*`) ou financeira; rotas exclusivas `'web_admin'` mantêm `403` para canais externos e todos os testes de regressão Etapas 1–2 continuam 100% verdes.

---

#### `DEP-02` — Fechamento de vazamentos de projeção pública em `churches`, `public_churches_directory_view` e `church_contents` (`D2B-02`, `Elo 11`, `ADR-004`)
- **Classificação:** **`Bloqueadora`** *(antes de qualquer SSR público ou consulta `anon` da Etapa 2B)*
- **Situação atual:** A view pública de igrejas expõe linhas `rejected`; o `GRANT SELECT` na tabela `churches` para `anon` expõe `founder_account_id` e `verified_by_account_id` além de `rejected`; e a policy pública de `church_contents` não checa o estado/exclusão lógica da igreja pai.
- **Evidência encontrada no repositório:**
  - `supabase/migrations/20261206000700_canonical_14_links_and_views.sql:264-283` (`public_churches_directory_view` com `WHERE c.deleted_at IS NULL`).
  - `supabase/migrations/20261206000800_rls_policies_and_grants.sql:65` (`GRANT SELECT ON public.churches TO anon, authenticated`), `:151-153` (`churches_read_public USING (deleted_at IS NULL)`), `:420-443` (`church_contents_select_public_or_staff`).
- **Risco de não resolver:** Qualquer consulta pública (`anon` / PostgREST / SSR mal parametrizado) pode vazar igrejas `rejected`, comunicados de igrejas rejeitadas/removidas e UUIDs internos (`founder_account_id`, `verified_by_account_id`), ferindo `D2B-02` e a fronteira `Elo 11`.
- **Solução técnica proposta:** Em **nova migração aditiva da Etapa 2B (`20261206001100_*`)**, sem editar `000700`/`000800`:
  1. Atualizar `public_churches_directory_view` para filtrar `c.deleted_at IS NULL AND c.verification_status IN ('verified', 'pending')`;
  2. Criar view dedicada `public_churches_sitemap_view` filtrando estritamente `c.deleted_at IS NULL AND c.verification_status = 'verified'`;
  3. Restringir `GRANT SELECT` de `anon` em `public.churches` apenas às colunas públicas seguras e substituir/recriar a policy `churches_read_public` (diferenciando `anon`: `verification_status IN ('verified', 'pending')` de `authenticated`: `verified`/`pending` ou membro ativo/soberano);
  4. Substituir `church_contents_select_public_or_staff` para que leitura pública (`is_published = true`) exija existência da igreja pai com `deleted_at IS NULL` e `verification_status IN ('verified', 'pending')` (mantendo testes da Etapa 1 compatíveis).
- **Arquivos e módulos envolvidos:** Nova migração aditiva `supabase/migrations/20261206001100_*`, `apps/web-public/src/lib/publicChurches.ts` (futuro), `tests/stage1/06-data-protection-audit-and-d04.test.ts` (verificação de não-regressão).
- **Critério objetivo de conclusão:** Consulta como `ROLE anon` em `public_churches_directory_view`, `public.churches` e `public.church_contents` retorna `0` linhas para igrejas `rejected` ou `deleted_at IS NOT NULL`, `permission denied` ao selecionar `founder_account_id`/`verified_by_account_id` em `public.churches` como `anon`, e todas as suítes Stage 1–2 seguem aprovadas.

---

#### `DEP-03` — Schema aditivo protegido por hash para QR Code/convites rotacionáveis e rastreabilidade sem segredo em texto puro (`D2B-04`, `D2B-07`, `D2B-09`)
- **Classificação:** **`Bloqueadora`** *(para todo o fluxo de QR Code e convite automático)*
- **Situação atual:** Não existem tabelas, colunas nem índices para emitir, confirmar, pausar, reativar, rotacionar ou auditar convites institucionais vinculados a `church_uuid`, nem campos de origem e confirmação expressa em `church_memberships`.
- **Evidência encontrada no repositório:**
  - `supabase/migrations/20261206000300_block2_profiles_churches_artists.sql:9-34` (tabela `churches` sem campos/tabelas de convite).
  - `supabase/migrations/20261206000400_block3_relationships_and_14_links.sql:32-44` (`church_memberships` apenas com `status`, `requested_at`, `decided_at`, `decided_by_account_id`, `ended_at`, `deleted_at`).
- **Risco de não resolver:** Impossível implementar `D2B-04` (QR por `church_uuid`), `D2B-07` (bloqueio de QR em igreja `pending` ou que perdeu verificação), `D2B-09` (rotação/pausa independente de `accepting_memberships`) e auditoria segura exigida pela `ADR-002 Rev.1`; além disso, gravar código de convite em texto puro no banco ou em snapshots exporia tokens válidos caso haja leitura administrativa ou despejo parcial.
- **Solução técnica proposta:** Migração aditiva `20261206001100_*` criando:
  - Tabela `public.church_invites` com `FORCE RLS` (`id`, `church_id`, **`invite_code_hash text NOT NULL UNIQUE`** — **sem armazenar segredo em texto puro**, validando via hash criptográfico HMAC/SHA-256 de código aleatório de alta entropia ≥ 128–192 bits —, **`token_prefix text NOT NULL`** apenas para referência visual mascarada, `status` `'active' | 'paused' | 'revoked' | 'rotated'`, `confirmed_by_manager_at`, `confirmed_by_account_id`, `paused_at`, `revoked_at`, `rotated_from_invite_id`, `created_by_account_id`, `created_at`, `updated_at`), índice único parcial `WHERE status = 'active'` (máximo 1 convite ativo por igreja), trigger impedindo criação/reativação quando `churches.verification_status <> 'verified'`;
  - Colunas aditivas anuláveis/com default em `public.church_memberships`: `membership_source`, `invite_id`, `invite_token_fingerprint` *(apenas referência/hash mascarado — nunca código completo em texto puro)*, `express_confirmed_at`.
- **Arquivos e módulos envolvidos:** Nova migração aditiva `supabase/migrations/20261206001100_*`, `supabase/migrations/20261206000400` (apenas referência; não alterar).
- **Critério objetivo de conclusão:** Migração executa limpa em `PGlite` sobre `000100..001000`; nenhum segredo em texto puro existe nas colunas de `church_invites` ou `church_memberships`; tentativa de gerar/ativar convite em igreja `pending`/`rejected` falha no PostgreSQL; pausa, revogação e rotação invalidam imediatamente o hash anterior.

---

#### `DEP-04` — RPC atômica `accept_church_invite` compatível com `guard_membership_transitions`, comparação em tempo constante e regra `D2B-08` (`8A`)
- **Classificação:** **`Bloqueadora`** *(para ativação automática segura sem abrir brecha no `INSERT` direto)*
- **Situação atual:** `guard_membership_transitions()` bloqueia `INSERT status <> 'pending'` por `authenticated`, e `idx_memberships_active_pending_blocked_unique` cobre apenas `('pending','active','blocked')` — deixando `'ended_by_user'`, `'removed_by_church'` e `'rejected'` fora do índice único. Além disso, `guard_membership_transitions` aceita `pending` mesmo em igreja `rejected`.
- **Evidência encontrada no repositório:**
  - `supabase/migrations/20261206000400_block3_relationships_and_14_links.sql:47-49` (`idx_memberships_active_pending_blocked_unique`), `:62-98` (`guard_membership_transitions`).
  - `supabase/migrations/20261206000800_rls_policies_and_grants.sql:201-218` (`memberships_insert_request_own`, `memberships_update_own_end_or_admin`).
- **Risco de não resolver:** Sem RPC `SECURITY DEFINER` dedicada com comparação segura do hash: (a) cliente não conseguiria gravar `'active'` mantendo o bloqueio contra `INSERT` forjado; (b) usuário `'removed_by_church'` ou `'rejected'` poderia criar nova linha `'active'` burlando `D2B-08` (`8A`); (c) comparação ingênua ou registro do código em erro/auditoria vazaria o segredo.
- **Solução técnica proposta:** Criar `public.accept_church_invite(p_church_id uuid, p_invite_code_hash text, p_express_confirmed boolean)` (e comparação em tempo constante no servidor Node/Edge via `crypto.timingSafeEqual` antes da RPC ou verificação por hash seguro no SQL) com lock transacional (`pg_advisory_xact_lock` na chave `(v_uid, p_church_id)` + `FOR UPDATE`), validando as **5 condições cumulativas (`D2B-07/09`)** e aplicando rigorosamente a tabela de estados **`D2B-08` (`8A`)**; nunca escrever em `membership_role_assignments`; preservar vínculos de outras igrejas; gravar `security_audit_logs` apenas com `invite_id` e resultado (**nunca** código completo de convite). Reforçar `guard_membership_transitions()` para bloquear também solicitação manual em `verification_status = 'rejected'`.
- **Arquivos e módulos envolvidos:** Nova migração aditiva `supabase/migrations/20261206001100_*`, `supabase/functions/_shared/security.ts`, `src/server/stage2b/*` (futuro), `tests/stage1/03-mandatory-membership-for-prayer.test.ts` (compatibilidade verificada).
- **Critério objetivo de conclusão:** Matriz completa `D2B-08`, 5 condições cumulativas (`D2B-09`), comparação segura por hash, zero código de convite em logs/erros/`security_audit_logs`, zero cargos atribuídos e preservação de vínculos de outra igreja comprovados em `PGlite` sob `ROLE authenticated`.

---

#### `DEP-05` — Separação física de superfícies (`apps/web-public` vs `apps/admin-web`) e remoção do conflito de bloqueio em rotas públicas (`D2B-01 Estrutura 1A`)
- **Classificação:** **`Bloqueadora`** *(para estruturar rotas públicas `/igrejas/[slug]`, `/i/[churchId]`, `/convite/[inviteRef]` sem conflitar com o bloqueio da Etapa 2)*
- **Situação atual:** O app Next.js `apps/admin-web` bloqueia prefixos públicos/QR (`404 PUBLIC_WEB_DISABLED_ADR001`), e o roteador compartilhado `src/server/stage2/router.ts` também bloqueia `qr-code` e `public-feed`. Ainda não existe app/superfície pública separada para o domínio raiz.
- **Evidência encontrada no repositório:**
  - `apps/admin-web/src/middleware.ts:9-36` (`BLOCKED_PUBLIC_CONSUMER_PREFIXES` inclui `'/qr-code'`, `'/app'`, etc.).
  - `src/server/stage2/router.ts:105-119` (`isBlockedNegativeScopePath` bloqueia `qr-code`, `public-feed`, além de vídeos/analytics/orbital/etc.).
  - `server.ts` serve apenas Vite SPA na porta `:3000`.
- **Risco de não resolver:** Misturar rotas públicas SEO/PWA com `apps/admin-web` violaria a Estrutura `1A` (`D2B-01`), expondo cookies/SW ao painel administrativo ou quebrando testes da Etapa 2 que verificam bloqueio de escopo negativo dentro de `apps/admin-web` / `router.ts`.
- **Solução técnica proposta:** Criar novo app Next.js 16 dedicado `apps/web-public/` representando o domínio raiz (`https://<dominio>`) e roteador server-side dedicado `src/server/stage2b/` (reutilizando apenas módulos seguros de segurança, rate limit e gestão institucional de igreja sem mexer nos bloqueios soberanos de `apps/admin-web/` nem de vídeos/analytics/B/C/E). Manter `apps/admin-web/` focado em `https://admin.<dominio>` (`noindex, nofollow` + `Disallow: /`) recebendo apenas o módulo de gestão de QR da igreja quando `verified` (sem expor descoberta pública).
- **Arquivos e módulos envolvidos:** Futuro `apps/web-public/*`, futuro `src/server/stage2b/*`, preservação de `apps/admin-web/*` e `src/server/stage2/*`, adaptação futura de `server.ts` para roteamento multi-superfície em dev local.
- **Critério objetivo de conclusão:** `apps/admin-web` mantém todos os bloqueios de Etapa 2 (testes `test:stage2` 100% íntegros); `apps/web-public` responde rotas públicas/QR/PWA no domínio raiz e retorna `403`/`404` para qualquer rota soberana (`/soberano`, `/api/sovereign/*`).

---

#### `DEP-06` — Compatibilização entre modelo de sessão/auth local (`isolated_pglite`) e contrato GoTrue + preservação segura de `origin` + `invite`
- **Classificação:** **`Bloqueadora`** *(na camada de auth/sessão tanto para testes isolados da Etapa 2B quanto para produção real)*
- **Situação atual:** O adaptador local (`db.ts`/`router.ts`) só cria credenciais para 3 contas administrativas (`adminLoginEligible`) e só emite JWT `web_admin`; não há login/cadastro de consumidor (`web_consumer`), `/auth/callback`, state assinado anti-*Open-Redirect* nem integração `@supabase/ssr`/GoTrue. Além disso, o GoTrue nativo não emite `capability = 'web_consumer'` ou `aud = 'arka_web_consumer'` sem Hook ou BFF.
- **Evidência encontrada no repositório:**
  - `src/server/stage2/db.ts:188-276` (`adminLoginEligible` apenas para 3 contas), `src/server/stage2/router.ts:333-388` (emite apenas `capability: 'web_admin'`).
  - `supabase/config.toml:17-34` (`site_url = "http://localhost:3000"`, sem `additional_redirect_urls`).
  - `package.json` (sem `@supabase/supabase-js` / `@supabase/ssr`).
- **Risco de não resolver:** Impossibilidade de executar fluxo completo visitante → cadastro/login → retorno à igreja/convite mantendo `origin` + `invite` sem vulnerabilidade de *Open Redirect* ou quebra da convergência `OBS-38` / `person_ref`; e risco de incompatibilidade total ao conectar com Supabase Cloud real.
- **Solução técnica proposta:**
  1. Definir contrato único de preservação de origem via cookie `HttpOnly; SameSite=Lax; Secure` (em prod) assinado HMAC + validação de `origin` contra `public.churches` e digest do convite contra `church_invites` no servidor (reconstruindo sempre path relativo interno — nunca URL arbitrária — e **sem expor o segredo do convite em `Referer`, logs ou histórico desnecessário**, aplicando **`Referrer-Policy: no-referrer`** e **`Cache-Control: no-store`** nas rotas `/i/*`, `/convite/*`, `/entrar`, `/cadastro`, `/auth/callback` e `/api/invites/*`);
  2. No adaptador isolado local (`isolated_pglite_local_auth`), estender fluxo de consumidor/OAuth simulado em módulo separado para `web_consumer` (preservando `runtimeMode: 'isolated_pglite'`, `productionAuthReady: false` e sem alterar o comportamento de `adminLoginEligible`);
  3. Definir contrato explícito para produção com Supabase Auth real (Redirect URLs + **Custom Access Token Hook** ou BFF de sessão via JWKS mapeando host/cliente para `capability` + `aud`).
- **Arquivos e módulos envolvidos:** `supabase/config.toml`, `.env.example`, futuro `src/server/stage2b/authBridge.ts`, futuro `apps/web-public/src/app/(auth)/entrar|cadastro|auth/callback/*`.
- **Critério objetivo de conclusão:** Parâmetros `?origin=` e `?invite=` maliciosos (`https://evil.com`, `//evil.com`, `?role=admin`) são descartados com retorno seguro neutro; login/cadastro e callback retornam corretamente à igreja/confirmação expressa sem criar vínculo silencioso; cabeçalhos `Referrer-Policy: no-referrer` e `Cache-Control: no-store` aplicados e zero vazamento de código em logs/erros/URL de terceiros.

---

#### `DEP-07` — Política estrita de cache do Service Worker, cabeçalhos anti-vazamento e separação de sessão PWA (`Zero Vazamento`)
- **Classificação:** **`Bloqueadora`** *(antes de registrar qualquer Service Worker PWA)*
- **Situação atual:** Não existe `Service Worker` nem `manifest` no repositório; porém a adoção futura de PWA com `web_consumer` podendo administrar a própria igreja (`D2B-03`/`D2B-05`) e confirmar convites QR cria alto risco caso payloads autenticados, códigos de convite, pedidos de oração ou dados de membros sejam armazenados no `Cache API` ou vazem em cabeçalhos `Referer`.
- **Evidência encontrada no repositório:** Ausência de `manifest.*` e `sw.*` em `apps/admin-web/` e `public/`; requisito explícito em `docs/arca-ex/etapa-2b-especificacao/00-ESPECIFICACAO-ETAPA-2B.md:167-176`.
- **Risco de não resolver:** Vazamento de PII, códigos de convite, pedidos de oração ou sessão entre usuários em dispositivo compartilhado ou exibição de permissões em cache após revogação imediata (`ADR-002`).
- **Solução técnica proposta:** Implementar SW minimalista (escrito explicitamente, sem geração cega de cache agressivo), com `NetworkOnly` + **`Cache-Control: no-store`** e **`Referrer-Policy: no-referrer`** obrigatórios para `/api/*`, `/auth/*`, `/entrar`, `/cadastro`, `/i/*`, `/convite/*`, gestão da igreja e requisições RSC com cookie/Bearer; **zero** scripts externos ou ferramentas de analytics nas páginas de convite/auth; cache restrito a `/_next/static/*`, ícones e fallback offline neutro; limpeza explícita de `caches` e estado em memória no logout. Não registrar SW em `admin.<dominio>`.
- **Arquivos e módulos envolvidos:** Futuro `apps/web-public/public/sw.js`, `apps/web-public/src/app/manifest.ts`, `apps/web-public/src/components/PwaManager.tsx`, `apps/web-public/next.config.ts`.
- **Critério objetivo de conclusão:** Auditoria do código SW e testes automatizados comprovam `Cache-Control: no-store` e `Referrer-Policy: no-referrer` em todas as rotas de convite/auth/API, zero gravação de dados sensíveis ou códigos de convite no `Cache Storage` e ausência de scripts de terceiros.

---

#### `DEP-08` — Conexão real com Supabase Cloud, GoTrue MFA, desativação de endpoints sandbox e store distribuído de rate limit (para publicação pública real)
- **Classificação:** **`Bloqueadora`** *(para exposição pública em produção aberta; não bloqueia construção isolada em `PGlite`)*
- **Situação atual:** A Etapa 2 opera integralmente em `isolated_pglite` (`productionAuthReady: false`, segredo TOTP em texto plano em `auth.stage2_credentials`, dados demo semeados e `SlidingWindowRateLimiter` em memória local).
- **Evidência encontrada no repositório:**
  - `src/server/stage2/crypto.ts:17-65` (`mode: 'isolated_pglite'`, `productionAuthReady: false`).
  - `src/server/stage2/db.ts:60-74` (`totp_secret_base32` não criptografado + seeds demo).
  - `docs/arca-ex/entrega-etapa-2/03-EXECUCAO-LIMITACOES-E-PENDENCIAS.md:30-44`.
- **Risco de não resolver:** Expor a Web Pública/PWA e o Painel Admin na internet com adaptador sandbox comprometeria segurança de credenciais, TOTP e consistência multi-instância.
- **Solução técnica proposta:** Construir a Etapa 2B no ambiente isolado mantendo **100% honestidade de runtime (`isolated_pglite`)** para verificação local, e condicionar obrigatoriamente o deploy público à execução do checklist de transição produtiva (migrações no Supabase Cloud, GoTrue + GoTrue MFA real, `SUPABASE_JWT_SECRET`/JWKS obrigatório fail-closed, `403` em `/api/auth/status` e `bootstrap-claim`, remoção de `auth.stage2_credentials`/seeds e Redis/Upstash para rate limit).
- **Arquivos e módulos envolvidos:** `src/server/stage2/crypto.ts`, `db.ts`, `router.ts`, `supabase/functions/_shared/security.ts`, infraestrutura de deploy externo.
- **Critério objetivo de conclusão:** Em ambiente hospedado real, `ARKA_FAIL_IF_ISOLATED_ADAPTER=true` ativo sem erro de boot, endpoints sandbox retornando `403`, autenticação exclusivamente via GoTrue/JWKS e zero tabelas/seeds sandbox no banco remoto.

---

### Grupo B — Dependências `Preparável`

#### `DEP-09` — Contrato SSR de `/igrejas/[slug]`, metadados SEO dinâmicos, `sitemap.ts`, `robots.ts` e `JSON-LD` (`D2B-02`)
- **Classificação:** **`Preparável`**
- **Situação atual:** Nenhuma rota SEO existe no repositório ainda.
- **Evidência encontrada no repositório:** Ausência de `app/igrejas/`, `sitemap.ts` e `robots.ts`; especificação definida em `00-ESPECIFICACAO-ETAPA-2B.md` §2 e §6.1.
- **Risco de não resolver:** Sem implementação estrita de `robots` dinâmico sem `Disallow` em `/igrejas/*`, páginas `pending` podem ser indexadas ou bloqueadas de forma errada no Googlebot, ou páginas `rejected` podem responder `200`.
- **Solução técnica proposta:** Preparar `apps/web-public/src/app/igrejas/[slug]/page.tsx`, `sitemap.ts` (consultando `public_churches_sitemap_view`), `robots.ts` (liberando `/igrejas/` e bloqueando `/api/`, `/entrar`, `/cadastro`, `/recuperar-acesso`, `/auth/`, `/i/`, `/convite/`) e helper puro de `JSON-LD Schema.org/Church` sem PII nem métricas.
- **Arquivos e módulos envolvidos:** `apps/web-public/src/app/igrejas/[slug]/page.tsx`, `apps/web-public/src/app/sitemap.ts`, `apps/web-public/src/app/robots.ts`, `apps/web-public/src/lib/seo.ts`.
- **Critério objetivo de conclusão:** Testes SSR validam: `verified` → `200` + `index, follow` + presente no sitemap; `pending` → `200` + banner + `noindex, nofollow` + fora do sitemap; `rejected`/`deleted` → `404` + `noindex`; `/robots.txt` não contém `Disallow: /igrejas`.

---

#### `DEP-10` — Reserva de `slug` reservado para igrejas
- **Classificação:** **`Preparável`**
- **Situação atual:** A coluna `churches.slug` possui apenas `NOT NULL UNIQUE`, sem restrição contra nomes reservados de rota/sistema.
- **Evidência encontrada no repositório:** `supabase/migrations/20261206000300_block2_profiles_churches_artists.sql:12` (`slug text NOT NULL UNIQUE`).
- **Risco de não resolver:** Uma igreja poderia cadastrar slug como `admin`, `api`, `auth`, `sitemap`, gerando confusão em links ou roteamentos futuros.
- **Solução técnica proposta:** Adicionar `CHECK` ou trigger de validação de slug na migração aditiva `001100` (e validação na camada de aplicação) bloqueando lista explícita de slugs reservados e exigindo formato `[a-z0-9-]+`.
- **Arquivos e módulos envolvidos:** Nova migração `supabase/migrations/20261206001100_*`, validadores compartilhados de criação/edição de igreja.
- **Critério objetivo de conclusão:** Tentativa de inserir/atualizar `churches.slug` com valor reservado (`admin`, `api`, `entrar`, `i`, `convite`, `soberano`, etc.) falha com erro de validação explícito no PostgreSQL.

---

#### `DEP-11` — Correção de tipagem divergente em `src/types/stage2.ts` (`'left'` → `'ended_by_user'`) e tipos compartilhados da Etapa 2B
- **Classificação:** **`Preparável`**
- **Situação atual:** `ChurchMembershipRow['status']` em TypeScript declara `'left'`, divergindo do enum real do PostgreSQL que utiliza `'ended_by_user'`.
- **Evidência encontrada no repositório:** `src/types/stage2.ts:77` (`'left'`) vs `supabase/migrations/20261206000100_roles_extensions_helpers.sql:30` (`'ended_by_user'`) e `tests/stage1/03-mandatory-membership-for-prayer.test.ts:78`.
- **Risco de não resolver:** Condicionais de interface para reingresso `D2B-08` (`ended_by_user`) ou exibição do status real de saída do membro falhariam silenciosamente em TypeScript/UI.
- **Solução técnica proposta:** Corrigir `'left'` para `'ended_by_user'` ao criar os contratos de tipos compartilhados da Etapa 2B (preservando compatibilidade de compilação da Etapa 2).
- **Arquivos e módulos envolvidos:** `src/types/stage2.ts`, futuro `src/types/stage2b.ts`.
- **Critério objetivo de conclusão:** `npm run lint` (`tsc --noEmit`) sem erros e alinhamento 1:1 com todos os 6 valores do enum `public.membership_status`.

---

#### `DEP-12` — Geração determinística local de QR Code (`SVG` e `PNG 1024×1024`) sem dependências externas nem armazenamento de segredo em texto puro
- **Classificação:** **`Preparável`**
- **Situação atual:** Não há biblioteca de geração QR instalada no `package.json`.
- **Evidência encontrada no repositório:** `package.json:17-28` (sem biblioteca QR); `04-MATRIZ-COMPORTAMENTO-QR-CODE.md:17-18`.
- **Risco de não resolver:** Uso indevido de API externa de QR ou inclusão de scripts de terceiros/analytics vazaria `church_uuid`, códigos de convite e IP/headers dos gestores; além disso, persistir segredo em texto puro no banco aumentaria superfície de exposição.
- **Solução técnica proposta:** Instalar pacote local `qrcode` (+ `@types/qrcode`) no início da implementação da Etapa 2B e gerar `SVG` vetorial e `PNG` raster `1024x1024` (quiet zone de 4 módulos) 100% em memória local no ato da ativação/rotação do convite (sem chamadas externas, sem gravação no Storage e sem manter o segredo em texto puro no PostgreSQL), protegendo as ações de geração/rotação por `authorize_14_links` (`mobile`, `web_consumer` ou `web_admin`) + `verification_status = 'verified'` (`D2B-07`) + `Cache-Control: no-store` + rate limit. Caso o gestor precise de novo download sem possuir o arquivo anterior, o fluxo oficial sem texto puro no banco realiza rotação explícita invalidando o código antigo (ou usa cofre KMS cifrado caso previsto em ambiente hospedado, nunca coluna plaintext no DB).
- **Arquivos e módulos envolvidos:** `package.json`, futuro `src/server/stage2b/qrGenerator.ts`, futuras rotas `/api/churches/[churchId]/invites/*`.
- **Critério objetivo de conclusão:** Ativação/rotação gera arquivo `SVG` e `PNG 1024×1024` locais válidos decodificando exatamente `https://<dominio>/i/<church_uuid>?c=<invite_code>`, com `0` chamadas HTTP externas, `Cache-Control: no-store`, zero segredo em texto puro no DB e `403` para igreja `pending` ou usuário sem permissão `14 elos`.

---

#### `DEP-13` — Extração modular da gestão institucional de igreja para paridade entre Expo (`mobile`), Web/PWA (`web_consumer`) e Painel (`web_admin`)
- **Classificação:** **`Preparável`**
- **Situação atual:** Toda a lógica de gestão da igreja (`/overview`, `/profile`, `/memberships`, `/decide`, `/revoke`, `/governance`, `/units`, `/ministries`, `/roles`, `/assignments`, `/contents`, `/prayers`) está acoplada dentro do handler monolítico `src/server/stage2/router.ts`.
- **Evidência encontrada no repositório:** `src/server/stage2/router.ts:578-1091` (514 linhas acopladas dentro de `handleStage2AdminRequest`).
- **Risco de não resolver:** Duplicação perigosa de queries SQL/RLS entre Etapa 2, Etapa 2B (PWA) e Etapa 3 (Expo), causando divergência de regras de 14 elos ou regressão nos endpoints já validados da Etapa 2.
- **Solução técnica proposta:** Extrair módulo reutilizável puro `src/server/shared/churchManagementHandlers.ts` (parametrizado pelo DB transacional `asAuthenticatedRls` e claims validados, incluindo os novos endpoints de convite/QR), consumido tanto por `src/server/stage2/router.ts` (Etapa 2 inalterada nos contratos de `/api/admin/*`) quanto pelas rotas compartilhadas `church_management` (`/api/churches/:churchId/*`) que atendem **`'mobile'`, `'web_consumer'` e `'web_admin'`** autorizados em tempo real via `14 elos` + `p_context_church_id`.
- **Arquivos e módulos envolvidos:** `src/server/stage2/router.ts`, futuro `src/server/shared/churchManagementHandlers.ts`, futuro `src/server/stage2b/router.ts`.
- **Critério objetivo de conclusão:** Regressão integral `npm run test:stage2` aprovada sem mudança de comportamento em `/api/admin/*` ou `/api/sovereign/*`, e a mesma lógica operando em `/api/churches/:churchId/*` sob **`'mobile'` e `'web_consumer'`** com validação real de `authorize_14_links` + `p_context_church_id`.

---

#### `DEP-14` — Políticas específicas de Rate Limiting e proteção anti-enumeração para convites, downloads QR e `accept_church_invite`
- **Classificação:** **`Preparável`**
- **Situação atual:** `RATE_LIMIT_POLICIES` em `security.ts` cobre `auth_login`, `auth_signup`, `auth_recovery`, `edge_base` e especificações `edge_admin_mutations`/`edge_app_mutations`/`edge_upload_emit`, sem política específica para endpoints de convite/QR e sem bloqueio de chaves `invite_code`/`c` na sanitização de auditoria.
- **Evidência encontrada no repositório:** `supabase/functions/_shared/security.ts:68-125`, `:197-220` (`FORBIDDEN_AUDIT_KEY_PATTERN` / `sanitizeAuditMetadata`).
- **Risco de não resolver:** Enumeração/força bruta sobre `/i/[churchId]`, `/convite/[inviteRef]` ou `/api/invites/accept`, abuso na geração de PNG/SVG e eventual gravação acidental de `invite_code` em metadados de auditoria ou mensagens de erro.
- **Solução técnica proposta:** Adicionar políticas dedicadas em `_shared/security.ts` (`public_invite_lookup`, `qr_asset_download`, `invite_accept_mutation`) retornando `429 Retry-After` via `rateLimit429Response`, e ampliar `FORBIDDEN_AUDIT_KEY_PATTERN` para barrar `invite_code` / `inviteCode` / `invite_secret` em `sanitizeAuditMetadata`.
- **Arquivos e módulos envolvidos:** `supabase/functions/_shared/security.ts`, futuro `src/server/stage2b/router.ts`.
- **Critério objetivo de conclusão:** Excesso de requisições aciona `429` com header `Retry-After` sem afetar `RATE_LIMIT_POLICIES` já testadas na Etapa 1; códigos completos de convite nunca aparecem em logs, respostas de erro ou `security_audit_logs`.

---

#### `DEP-15` — Padronização de RPC `request_church_membership` para fluxo manual sem convite (`ADR-002 Rev.1 §4`)
- **Classificação:** **`Preparável`**
- **Situação atual:** Pedidos manuais de vínculo na Etapa 1 dependem de `INSERT` direto em `public.church_memberships`, enquanto a documentação da Etapa 2B já nomeia `request_church_membership(p_church_id)` como par explícito de `accept_church_invite`.
- **Evidência encontrada no repositório:** `grep` em `supabase/migrations/` não encontrou função `request_church_membership`; `docs/arca-ex/etapa-2b-especificacao/01-FLUXOGRAMAS-ENTRADA-IGREJA.md:182`.
- **Risco de não resolver:** Lógica duplicada no cliente entre checar status prévio (`blocked`/`active`/`pending`), checar `accepting_memberships` e gravar `membership_source = 'manual_request'` + auditoria.
- **Solução técnica proposta:** Criar RPC aditiva `public.request_church_membership(p_church_id uuid)` (`SECURITY DEFINER`) na migração `001100`, preservando `INSERT` direto apenas como `'pending'` para compatibilidade com testes da Etapa 1 e centralizando validação de `deleted_at`, `rejected`, `accepting_memberships`, `blocked` e `membership_source = 'manual_request'`.
- **Arquivos e módulos envolvidos:** Nova migração `supabase/migrations/20261206001100_*`, futuro `apps/web-public/src/app/api/churches/[churchId]/request-membership/*`.
- **Critério objetivo de conclusão:** `request_church_membership` cria `'pending'` com `membership_source = 'manual_request'`, rejeita igreja `rejected` ou `accepting_memberships = false` ou usuário `blocked`, e jamais cria vínculo `'active'`.

---

#### `DEP-16` — Reserva de infraestrutura `/.well-known/*` sem acoplar Etapa 3
- **Classificação:** **`Preparável`**
- **Situação atual:** Não existem rotas `/.well-known/apple-app-site-association` nem `/.well-known/assetlinks.json`.
- **Evidência encontrada no repositório:** Ausência em `apps/admin-web/src/app/` e `server.ts`; especificação `00-ESPECIFICACAO-ETAPA-2B.md:54-56`.
- **Risco de não resolver:** Mudar padrões de URL pública/convite na Etapa 3 quebraria links já publicados/impressos.
- **Solução técnica proposta:** Consolidar URLs `/igrejas/*`, `/i/*` e `/convite/*` na Etapa 2B e deixar rota condicional limpa para `/.well-known/*` retornando manifestos apenas quando env vars de Stage 3 estiverem preenchidas (e `404` neutro enquanto não configuradas, garantindo exclusão de `/admin*` e `/soberano*`).
- **Arquivos e módulos envolvidos:** Futuro `apps/web-public/src/app/.well-known/*`, `.env.example`.
- **Critério objetivo de conclusão:** Sem env vars Stage 3 configuradas, nenhum identificador fictício de app é exposto; quando configuradas no futuro, rotas `/igrejas/*`, `/i/*` e `/convite/*` já coincidem exatamente com o App Router.

---

#### `DEP-17` — Atualização declarativa de Redirect URLs e variáveis de ambiente de template (`supabase/config.toml` e `.env.example`)
- **Classificação:** **`Preparável`**
- **Situação atual:** `supabase/config.toml` lista apenas `site_url = "http://localhost:3000"`; `.env.example` não contém `ARKA_WEB_CONSUMER_AUDIENCE` nem URLs separadas da Estrutura `1A`.
- **Evidência encontrada no repositório:** `supabase/config.toml:19`, `.env.example:14-18`.
- **Risco de não resolver:** Falhas de callback no GoTrue local/staging e divergência de configuração entre desenvolvedores/deploy.
- **Solução técnica proposta:** Na implementação da Etapa 2B, adicionar `additional_redirect_urls` locais em `supabase/config.toml` e placeholders sem segredo em `.env.example` (`ARKA_WEB_CONSUMER_AUDIENCE`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_ADMIN_URL`, `ARKA_AUTH_STATE_SECRET`).
- **Arquivos e módulos envolvidos:** `supabase/config.toml`, `.env.example`.
- **Critério objetivo de conclusão:** `supabase/config.toml` permanece válido para CLI Supabase e `.env.example` documenta todas as chaves sem nenhum valor secreto real.

---

### Grupo C — Dependências `Adiada`

#### `DEP-18` — Aplicativo nativo Expo Android/iOS, `expo-router` e preenchimento real de AASA / AssetLinks (`Etapa 3`)
- **Classificação:** **`Adiada`** *(Etapa 3)*
- **Situação atual:** Inexistente no repositório por decisão sequencial de etapas (`08-PLANO-CONSTRUCAO-ETAPAS.md`).
- **Evidência encontrada no repositório:** Ausência intencional de `apps/mobile` ou pacote `expo` em `package.json`.
- **Risco de não resolver:** Antecipar Expo nesta rodada quebraria o foco da Etapa 2B e exigiria credenciais de loja ainda inexistentes.
- **Solução técnica proposta:** Manter apenas paridade de contrato API/RPC (`web_consumer` × futuro `mobile`, `accept_church_invite`) e caminhos de URL estáveis na Etapa 2B, iniciando Expo somente após autorização formal da Etapa 3.
- **Arquivos e módulos envolvidos:** Futuro `apps/mobile/` (Etapa 3) e preenchimento de `APPLE_TEAM_ID`/`IOS_BUNDLE_ID`/`ANDROID_PACKAGE`/`ANDROID_SHA256`.
- **Critério objetivo de conclusão:** Etapa 2B entregue com `0` dependências de build nativo Expo e contratos prontos para consumo na Etapa 3.

---

#### `DEP-19` — Vídeos curtos, Bunny Stream e exibição de vídeos em páginas públicas (`D2B-06` / `D-05 PD-03` + `PF-01`)
- **Classificação:** **`Adiada`** *(Etapa 4 — Portão Pré-Mídia)*
- **Situação atual:** Bloqueado por `000100` (`church_content_type` sem `'video'`), `000800`, `router.ts` (`VIDEO_CONTENT_BLOCKED_IN_STAGE_2`) e `D2B-06`.
- **Evidência encontrada no repositório:** `supabase/migrations/20261206000100:69-87`, `src/server/stage2/router.ts:108-109,984-992`, `05-REGISTRO-DECISOES-PENDENTES-E2B.md:88-92`.
- **Risco de não resolver:** Violação direta do Portão Pré-Mídia (`D-05` + `PF-01`) e exposição antecipada de streaming/custos.
- **Solução técnica proposta:** Manter bloqueio rigoroso de `'video'` e Bunny Stream em toda a Etapa 2B (`church_contents` restrito a `text`, `notice`, `photo`, `gallery`).
- **Arquivos e módulos envolvidos:** `000100` (preservado), `router.ts` (preservado), futuro `apps/web-public`.
- **Critério objetivo de conclusão:** Páginas `/igrejas/[slug]` e APIs da Etapa 2B rejeitam conteúdo de vídeo e não possuem nenhuma referência a Bunny Stream.

---

#### `DEP-20` — Infraestrutura de produção (Redis/Upstash rate limiting, provedor SMTP/Push, CDN/WAF, `next start` multi-host)
- **Classificação:** **`Adiada`** *(fase de implantação em ambiente hospedado externo)*
- **Situação atual:** Sandbox executa Express+Vite na porta `3000` com `SlidingWindowRateLimiter` em memória e sem SMTP externo.
- **Evidência encontrada no repositório:** `server.ts`, `supabase/functions/_shared/security.ts:128`, `entrega-etapa-2/03-EXECUCAO-LIMITACOES-E-PENDENCIAS.md`.
- **Risco de não resolver:** Sandbox AI Studio não provê Redis, DNS nem múltiplos processos Next em portas/domínios distintos.
- **Solução técnica proposta:** Manter interfaces desacopladas (`RateLimiter` portável e variáveis de ambiente) verificadas localmente em sandbox, deixando provisionamento real para a fase de deploy externo.
- **Arquivos e módulos envolvidos:** `supabase/functions/_shared/security.ts`, configuração de deploy externo.
- **Critério objetivo de conclusão:** Documentado em `Limitações Externas` e validado em ambiente local sem simulação enganosa.

---

#### `DEP-21` — Módulos fora da V1 e pendências de sanções (`ADR-003 §4.1`, Categorias B/C/E)
- **Classificação:** **`Adiada`**
- **Situação atual:** Rotas financeiras retornam `501`/`403`; Analytics, Orbital, PF-03 e IA EX retornam `404`; durações exatas/contestação em `ADR-003 §4.1` aguardam definição posterior.
- **Evidência encontrada no repositório:** `src/server/stage2/router.ts:105-119,396-404`, `entrega-etapa-2/03-EXECUCAO-LIMITACOES-E-PENDENCIAS.md:45-47`.
- **Risco de não resolver:** Expansão indevida de escopo fora da Categoria A.
- **Solução técnica proposta:** Preservar bloqueios negativos e não antecipar nenhum item B/C/E na Etapa 2B.
- **Arquivos e módulos envolvidos:** `apps/web-public`, `apps/admin-web`, `src/server/stage2b/*`.
- **Critério objetivo de conclusão:** Escopo negativo bloqueado (`404`/`501`) em todos os testes da Etapa 2B.

---

### Grupo D — Dependências `Decisão do fundador`

#### `DEP-22` — Escolha do domínio canônico oficial e registro/apontamento DNS (`D2B-01`)
- **Classificação:** **`Decisão do fundador`**
- **Situação atual:** A arquitetura `1A` (`https://<dominio>` + `https://admin.<dominio>`) está consolidada, porém o nome real do domínio e seu registro DNS não foram escolhidos nem comprados.
- **Evidência encontrada no repositório:** `00-ESPECIFICACAO-ETAPA-2B.md:37`, `05-REGISTRO-DECISOES-PENDENTES-E2B.md:19,34`.
- **Risco de não resolver:** Sem o domínio oficial é impossível publicar SEO real no Google, configurar callbacks OAuth definitivos no Supabase Cloud ou gerar QR Codes físicos para impressão definitiva.
- **Solução técnica proposta:** Parametrizar `NEXT_PUBLIC_SITE_URL` e `NEXT_PUBLIC_ADMIN_URL` via variáveis de ambiente durante a construção isolada e aguardar definição e registro DNS pelo fundador antes do deploy público e emissão de materiais impressos.
- **Arquivos e módulos envolvidos:** `.env.example`, `supabase/config.toml`, `apps/web-public/src/lib/seo.ts`, `src/server/stage2b/qrGenerator.ts`.
- **Critério objetivo de conclusão:** Fundador define o domínio, registra DNS apontando `@` e `admin`, e configura as variáveis de ambiente oficiais de produção.

---

#### `DEP-23` — Autorização formal para início da implementação da Etapa 2B (após auditoria desta preparação)
- **Classificação:** **`Decisão do fundador`**
- **Situação atual:** Apenas consolidação documental e preparação técnica autorizadas até esta entrega; implementação de código continua explicitamente bloqueada.
- **Evidência encontrada no repositório:** Diretrizes de `AUTORIZAÇÃO DA FASE PREPARATÓRIA DA ETAPA 2B` e `00-ESPECIFICACAO-ETAPA-2B.md:3-6`.
- **Risco de não resolver:** Iniciar código sem validação da auditoria independente ou sem aprovação do plano em blocos violaria a governança do projeto.
- **Solução técnica proposta:** Entregar este pacote preparatório completo, aguardar auditoria independente do ChatGPT e autorização expressa do fundador para iniciar pelo Bloco `B1` do plano.
- **Arquivos e módulos envolvidos:** Todos os arquivos planejados em `04-PLANO-IMPLEMENTACAO-E-ACEITE-E2B.md`.
- **Critério objetivo de conclusão:** Registro explícito de aprovação do fundador após análise desta fase preparatória.

---

#### `DEP-24` — Estratégia definitiva de emissão de `capability` no GoTrue em produção (Hook SQL vs BFF)
- **Classificação:** **`Decisão do fundador`** *(técnica/arquitetural para a futura fase de conexão ao Supabase hospedado — não impede a construção isolada da Etapa 2B)*
- **Situação atual:** No runtime isolado, o servidor assina JWTs HS256 com `capability` (`web_admin`, `web_consumer`, `mobile`) e `aud` dedicados; no Supabase GoTrue real padrão, o token emitido nativamente vem com `aud = 'authenticated'` sem claim `capability`.
- **Evidência encontrada no repositório:** `supabase/functions/_shared/security.ts:47-57,253-268`, `src/server/stage2/crypto.ts:69-73`, `supabase/config.toml:17-34`.
- **Risco de não resolver:** Falha na verificação estrita de JWTs reais emitidos pelo GoTrue hospedado ou necessidade de refatoração de última hora na conexão com o Supabase Cloud.
- **Solução técnica proposta:** Submeter para confirmação antes do deploy remoto entre: **(Opção A — Recomendada)** configurar *Custom Access Token Hook* no Supabase Auth injetando `capability` e validando origem/cliente, mantendo verificação direta em Edge Functions e BFF; ou **(Opção B)** manter BFF Next.js que valida JWT GoTrue via JWKS e encapsula a sessão por domínio (`<dominio>` vs `admin.<dominio>`).
- **Arquivos e módulos envolvidos:** `supabase/functions/_shared/security.ts`, futuro adaptador de produção em `apps/web-public` e `apps/admin-web`, configuração do Supabase Auth.
- **Critério objetivo de conclusão:** Definição formal registrada antes da etapa de integração ao ambiente Supabase hospedado.
