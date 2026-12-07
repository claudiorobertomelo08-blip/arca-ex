# Execução, Limitações Reais, Segurança e Contratos — Etapa 2

Este documento separa rigorosamente o que foi **concluído no ambiente isolado**, o que pertence à **integração externa futura**, as **pendências obrigatórias de segurança para produção** e os **contratos preservados para as próximas etapas**.

---

## 1. Construção Isolada Concluída (Sandbox `PGlite` + Adaptador Local)

- **Banco SQL local (`@electric-sql/pglite`):** executa integralmente as **10 migrações SQL (`20261206000100` a `20261206001000`)** com **20 tabelas**, **16 enums**, `FORCE ROW LEVEL SECURITY` e execução real de queries/RPCs sob papel `authenticated`.
- **Adaptador isolado de autenticação/2FA (`isolated_pglite_local_auth`):** implementado em `src/server/stage2/crypto.ts`, `db.ts`, `totp.ts` e `router.ts` com `scrypt` + sal aleatório, emissão local de JWT HS256 (`web_admin`, `aal1`/`aal2`), TOTP RFC 6238 com anti-replay e carga de dados de demonstração apenas para execução e testes em sandbox.
- **Declaração honesta de runtime:** `getStage2RuntimeConfig()` reporta estritamente `mode: 'isolated_pglite'` (`productionAuthReady: false`) enquanto o motor `PGlite` estiver ativo, mesmo que variáveis `SUPABASE_*` existam no ambiente.
- **Painéis Web e Estrutura Next.js:** `apps/admin-web/` (`Next.js 16 App Router`) + `server.ts` (:3000) com Painel Institucional da Igreja (14 elos, revogação imediata `ADR-002`, conteúdos não-vídeo, pedidos de oração com `pastoral_only`), Painel Soberano Gospel X (`aal2`, verificação de igrejas, avaliação `OBS-10`, moderação central `ADR-003`, 3 contadores proprietários `ADR-004`, logs limpos) e Rate Limiting Fase 2B (`60 req/min → 429`).

---

## 2. Integração Externa Futura (Ainda Não Conectada)

1. **Supabase Cloud (PostgreSQL Gerenciado + `supabase db push`):**
   - Nenhuma migração foi aplicada em projeto Supabase remoto nesta etapa; todas as transações SQL rodaram exclusivamente no `PGlite` em memória.
2. **Supabase Auth / GoTrue + GoTrue MFA Real:**
   - O login local (`auth.stage2_credentials`), a emissão local de JWT HS256 e a carga de contas demo pertencem **exclusivamente ao adaptador isolado** e **não substituem o Supabase Auth definitivo**.
   - Na fase futura de integração ao ambiente hospedado, cliente (`src/lib/adminClient.ts`) e backend/BFF deverão integrar-se ao **GoTrue (`auth.signInWithPassword`, OAuth Google, `auth.mfa.enroll` / `challenge` / `verify`)** com validação pelo JWKS/JWT do projeto Supabase real.
3. **Edge Functions e Runtime Deno em Produção:**
   - As 3 Edge Functions (`admin-gateway`, `auth-recovery`, `essential-notifications-dispatch`) foram testadas em runtime Deno local isolado, sem deploy no Supabase Edge Runtime nem envio real de e-mails/push.
4. **Build e Execução Dedicada Next.js (`next build` / `next start`):**
   - No sandbox do AI Studio o preview roda via `server.ts` (`Express + Vite`) na porta `:3000`. A estrutura de `apps/admin-web/` passou em `next typegen` e `tsc`, mas o empacotamento standalone (`next build` / `next start`) permanece para a fase de implantação externa.

---

## 3. Pendências de Segurança Obrigatórias para Produção

**Declaração expressa:** o adaptador local de autenticação e TOTP em `PGlite` **NÃO está pronto para produção** e exige obrigatoriamente os ajustes abaixo antes de qualquer exposição pública:

1. **Segredo TOTP armazenado sem criptografia no `PGlite` (`auth.stage2_credentials.totp_secret_base32`):**
   - No ambiente isolado, `totp_secret_base32` fica gravado em texto plano no `PGlite` em memória.
   - Na adaptação para ambiente real, esse armazenamento local deve ser descartado em favor do **Supabase GoTrue MFA nativo (`auth.mfa_factors`)** ou cifragem forte com **KMS / Supabase Vault** antes de qualquer uso em produção.
2. **Desativação integral de endpoints do adaptador isolado (`bootstrap-claim` e `/api/auth/status`):**
   - `POST /api/auth/bootstrap-claim` (reivindicação inicial de senha para contas demo) e `GET /api/auth/status` (listagem de contas administrativas sem autenticação) são recursos exclusivos do sandbox isolado (`403` fora de `isolated_pglite_local_auth`) e **não podem existir ativos em produção**.
3. **Substituição da tabela local `auth.stage2_credentials` e remoção dos seeds de demonstração:**
   - Em produção, nenhuma conta pré-semeada (`@esperanca.org`, `@vidanova.org`, `@soberano...`) nem `auth.stage2_credentials` deve ser criada no banco; o primeiro acesso soberano deve ocorrer via provisionamento seguro no Supabase Auth + MFA obrigatório.
4. **Segredo JWT e Chaves de Serviço Obrigatórias (`Fail-Closed`):**
   - Eliminar qualquer fallback efêmero de `jwtSecret` em ambiente produtivo: `SUPABASE_JWT_SECRET` (ou validação assimétrica JWKS do GoTrue), `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` devem ser obrigatórios no boot e protegidos em cofre de segredos.
5. **Rate Limiting Distribuído e Cabeçalhos/CORS de Produção:**
   - O `SlidingWindowRateLimiter` em memória (`src/server/stage2/` e Edge Functions) protege uma instância local única; em produção distribuída deve usar store compartilhado (ex.: Redis/Upstash ou gateway) + CORS restrito aos domínios oficiais + CSP estrita.
6. **Pendências de Produto Mantidas Abertas (`ADR-003 §4.1` e Blocos D/B/C/E):**
   - Duração exata das restrições e suspensões temporárias e procedimento de contestação/revisão de sanções continuam pendentes de definição do fundador (`ADR-003 §4.1`).
   - Etapas 3, 4 (`Portão Pré-Mídia`: `D-05` + `PF-01`), `Observador PF-03`, `ADR-004` (métricas/contagens públicas ocultas) e Categorias B/C/E permanecem fora desta entrega.

---

## 4. Contratos e Interfaces Preservados para as Próximas Etapas

As próximas etapas (inclusive revisão de `D-01`, App Expo e futura integração real) devem preservar sem regressão os seguintes contratos já estabelecidos e testados:

1. **Contrato Central de Autorização em Tempo Real (`authorize_14_links` · `ADR-002`):**
   - Assinatura e semântica de 14 elos em `public.authorize_14_links(...)` derivando `auth.uid()` exclusivamente no servidor e validando `p_context_church_id`, `status = 'active'`, `revoked_at IS NULL` e janela `valid_from..valid_until` em tempo real no PostgreSQL.
2. **Contratos de RPCs `SECURITY DEFINER` (`000900` e `001000`):**
   - `decide_church_membership`, `revoke_membership_or_role`, `request_church_membership` (Etapa 1) e `verify_church_institution`, `review_artist_qualification`, `get_sovereign_operational_counters` (Etapa 2).
3. **Contrato de Claims JWT (`iss`, `aud`, `capability`, `aal`, `email_verified`):**
   - `assertRouteCapability()` e segregação estrita entre `capability = 'mobile'` (`aud = 'arka_mobile'`) e `capability = 'web_admin'` (`aud = 'arka_web_admin'`, exigindo `aal = 'aal2'` no painel soberano).
4. **Contrato HTTP de Erros, Rate Limit e Auditoria:**
   - Respostas padronizadas (`401` sem/inválido token, `403` capability/RLS/revogação/vídeo bloqueado, `404` escopo negativo, `429` com header `Retry-After`) e trilha limpa em `security_audit_logs` + `moderation_actions_audit` sem exposição de segredos ou identidade do denunciante.
5. **Garantias Estruturais Imutáveis (`ADR-004`, `OBS-10`, `OBS-38`):**
   - Ausência absoluta de métricas de igreja/artista e de contagens públicas em payloads, trava `OBS-10` contra autopromoção artística e convergência 1:1 `auth.users ↔ public.accounts (person_ref)`.
