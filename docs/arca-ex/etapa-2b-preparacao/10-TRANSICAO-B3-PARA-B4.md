# Transição Técnica e Preparação de Continuidade — Bloco B3 → Bloco B4 (Etapa 2B)

**Status:** **CONSTRUÇÃO ISOLADA DO BLOCO B4 CONCLUÍDA NO COMMIT `f8b22df895cc00f33339c4407fad30f02783be86` (MANTIDAS AS RESSALVAS EXTERNAS; B5–B7 NÃO INICIADOS; NÃO EQUIVALE A PRONTIDÃO DE PRODUÇÃO/DEPLOY)**  
**Protocolo Obrigatório:** Gemini constrói, testa e documenta · ChatGPT revisa e orienta · GitHub registra · O fundador decide.  
**Repositório oficial:** `claudiorobertomelo08-blip/arca-ex`  
**Base consolidada de referência:** B3 publicado até `3e9f579b99d3cadf31a3339703d8295ea0ffdccc` (`3e9f579`, incluindo `0cebea1` e `98009db`) e **Bloco B4 corrigido e auditado em `f8b22df895cc00f33339c4407fad30f02783be86` (`f8b22df`, sucedendo `2990f91`)** — ver [`06-RELATORIO-VALIDACAO-FINAL-B1.md`](./06-RELATORIO-VALIDACAO-FINAL-B1.md), [`07-RELATORIO-ENTREGA-BLOCO-B2.md`](./07-RELATORIO-ENTREGA-BLOCO-B2.md), [`08-RELATORIO-ENTREGA-BLOCO-B3.md`](./08-RELATORIO-ENTREGA-BLOCO-B3.md), [`09-AUDITORIA-P0-CHURCH-CONTENTS-E-PROPOSTA-B3.md`](./09-AUDITORIA-P0-CHURCH-CONTENTS-E-PROPOSTA-B3.md) e [`11-RELATORIO-ENTREGA-BLOCO-B4.md`](./11-RELATORIO-ENTREGA-BLOCO-B4.md).  
**Base normativa:** `00-ESPECIFICACAO-ETAPA-2B.md` · `01-FLUXOGRAMAS-ENTRADA-IGREJA.md` · `05-REGISTRO-DECISOES-PENDENTES-E2B.md` · `00-RESUMO-EXECUTIVO-E-DIAGNOSTICO-E2B.md` · `01-MATRIZ-DEPENDENCIAS-E2B.md` · `03-CONTRATOS-E-INTERFACES-E2B.md` · `04-PLANO-IMPLEMENTACAO-E-ACEITE-E2B.md` · `ADR-001 Rev.1` · `ADR-002` & `ADR-002 Rev.1` · `ADR-003` · `ADR-004`.

> **Regra de separação conceitual deste documento:**  
> - **`[Fato Consolidado]`**: implementado, verificado no ambiente isolado e auditado até o commit `3e9f579` (B3) e `f8b22df895cc00f33339c4407fad30f02783be86` (B4 — ver `11-RELATORIO-ENTREGA-BLOCO-B4.md`).  
> - **`[Autorizado em B4]`**: escopo oficial do Bloco B4 expressamente autorizado pelo fundador para implementação no ambiente isolado (não autoriza B5, B6, B7 nem produção).  
> - **`[Risco]`**: vulnerabilidade potencial, lacuna de ambiente ou restrição operacional que requer mitigação antes de produção.  
> - **`[Pendência]`**: validação externa (Supabase Cloud/GoTrue/Google OAuth/SMTP reais, conexão persistente com PostgreSQL remoto substituindo `Stage2Db` em `PGlite` isolado, store distribuído de nonces, CI independente no GitHub Actions, HTTP E2E real e Deno) ou decisão exclusiva de produção (`D2B-01`, segredos reais, deploy).

---

## 1. Fatos Consolidados (Blocos B1, B2 e B3 até `0cebea1`)

### 1.1 O que Já Está Concluído na Base de Código e Banco Isolado
1. **`[Fato Consolidado — Bloco B1]` Camada SQL aditiva (`001100..001300`) validada em `PGlite`:**
   - Projeção pública segura (`public_churches_directory_view`, `public_churches_sitemap_view`, `resolve_public_church_by_slug`), políticas `D2B-02` para `verified`/`pending`/`rejected`, tabelas e RPCs de convite (`church_invites`, `accept_church_invite`, double-verifier HMAC-SHA256 com `pgcrypto`, matriz `D2B-08`, dois níveis `D2B-09`, origem de vínculo sem cargos em `membership_role_assignments` e bloqueio de igreja `pending` conforme `D2B-07`).
   - Todas as migrations anteriores (`000100..001000`) das Etapas 1 e 2 permaneceram intactas.
2. **`[Fato Consolidado — Bloco B2]` Backend, Capabilities e Criptografia de Convites (`fd088ab`):**
   - `supabase/functions/_shared/security.ts`: suporte à capability `web_consumer` (`aud: 'arka_web_consumer'`), classe `church_management` (`mobile`, `web_consumer`, `web_admin`), rate limits B2, `FORBIDDEN_AUDIT_KEY_PATTERN` + `redactInviteSecrets` (cobrindo `?c=` e `#c=`), `ARKA_INVITE_HMAC_PEPPER`, envelope AES-256-GCM (`ARKA_AUTH_STATE_SECRET`), `constantTimeEqual` e `InviteStateNonceStore`.
   - `supabase/functions/admin-gateway/index.ts` e `essential-notifications-dispatch/index.ts`: paridade institucional (`D2B-03`/`D2B-05`) em `/churches/*` via `14 Elos` + `x-church-context`, com bloqueio `403` mantido para rotas soberanas/financeiras/admin.
   - `src/server/shared/churchManagementHandlers.ts`, `src/server/stage2b/router.ts` e `server.ts`: emissão de `joinPath: "/i/{churchId}#c={rawCode}"` (`Cache-Control: no-store`, `Referrer-Policy: no-referrer`), resolução exclusiva via `POST /api/invites/resolve` (`405` em `GET`, `400` se houver código na query string), cookie `HttpOnly` cifrado, anti-replay, CSRF `Origin` e `expressConfirmed === true` em `POST /api/invites/accept`.
   - `src/lib/inviteFragment.ts`: utilitário cliente testado unitariamente para extrair `#c=` e limpar imediatamente com `history.replaceState` *(ainda aguardando conexão na UI `/i/[churchId]` prevista para o Bloco **B5**)*.
3. **`[Fato Consolidado — Bloco B3 + `001400` em `0cebea1`]` Fundação Pública Web/PWA + Hardening P0:**
   - Aplicação `apps/web-public/` (`@arka-ex/web-public`, Next.js 16 App Router) fisicamente separada de `apps/admin-web/` (`Estrutura 1A`), com `src/middleware.ts` (`403` em `/soberano*`, `/admin*`, `/financial*`), `src/server/stage2b/publicQueries.ts` (`ROLE anon`), `/igrejas/[slug]/page.tsx` (`verified`, `pending` com banner + `noindex`, `rejected`/`deleted_at` `404`), `sitemap.ts`, `robots.ts` (sem bloquear `/igrejas/`), `api/[...path]/route.ts` e `.well-known/*` (`404` padrão até Etapa 3).
   - Migration aditiva `supabase/migrations/20261206001400_stage2b_b3_church_contents_hardening.sql` publicada em `0cebea1`: restringiu `ROLE anon` em `public.church_contents` às **8 colunas públicas mínimas** (`id, church_id, content_type, title, body, media_urls, published_at, updated_at`), mantendo `42501` em colunas internas/`SELECT *` e preservando `ROLE authenticated` + `14 Elos`.
4. **`[Fato Consolidado — Evidência Local do Sandbox]` Base de testes e builds:**
   - Suíte `npm run test:all` aprovada em sandbox (`15 arquivos / 75 testes` em `PGlite` + Vitest), `apps/web-public` build de produção (`next build` com `env -u NODE_ENV`), `next typegen && tsc --noEmit` (`web-public` e `admin-web`), raiz `tsc --noEmit` e `vite build` com `0` erros.

---

## 2. Pendências Técnicas e Validações Externas (Pós-B3 / Pré-Produção)

| # | Pendência | Classificação | Momento Obrigatório de Resolução |
|---|---|---|---|
| 1 | **Construção isolada do B3 encerrada até `3e9f579` + Autorização expressa do fundador para B4 concedida** (sem declarar prontidão de deploy/produção) | **`[Fato Consolidado]`** | **Resolvido para fins de continuidade isolada** |
| 2 | **CI independente no GitHub Actions** (`fa2d332..3e9f579` não possuem workflows/checks executados no GitHub) | **`[Pendência — Validação Externa]`** | Antes de promoção externa/deploy (não impede construção isolada) |
| 3 | **Testes HTTP E2E reais contra servidor Next.js em execução (`next start`)** (`03-ssr-seo-sitemap-robots.test.ts` executa hoje via `renderToStaticMarkup` e chamadas de módulo em processo Node) | **`[Pendência — Validação Externa]`** | Antes de promoção externa/fechamento de pré-produção (não impede construção isolada) |
| 4 | **Execução real no runtime Deno** de `tests/deno/edge_functions_real_deno.test.ts` (`which deno` → `DENO_NOT_INSTALLED` no sandbox) | **`[Pendência — Validação Externa]`** | Em host/CI com runtime `deno` antes de publicar Edge Functions (não impede construção isolada) |
| 5 | **Armazenamento distribuído para `InviteStateNonceStore`** (atual `Map` em memória garante anti-replay apenas em instância única — `07-RELATORIO-ENTREGA-BLOCO-B2.md` §3) | **`[Pendência — Pré-Produção]`** | Obrigatório antes de operar com múltiplas instâncias/serverless paralelas em produção |
| 6 | **Domínio oficial e DNS (`D2B-01`)** + segredos reais (`ARKA_INVITE_HMAC_PEPPER`, `ARKA_AUTH_STATE_SECRET`, `GOOGLE_OAUTH_*`, Custom Access Token Hook GoTrue) | **`[Pendência — Fundador / Produção]`** | Exclusivo do fundador antes de deploy público e emissão definitiva de QRs |
| 7 | **Resoluções estruturais implementadas no Bloco B4 (`DEP-06` e `DEP-17`)** | **`[Autorizado em B4]`** | Ver Seção 3 abaixo |

---

## 3. Escopo Oficial Previsto para o Bloco B4 (`[Proposta]`)

Conforme `04-PLANO-IMPLEMENTACAO-E-ACEITE-E2B.md` (§2, Bloco B4), `03-CONTRATOS-E-INTERFACES-E2B.md` (§3 e §4) e `01-MATRIZ-DEPENDENCIAS-E2B.md` (`DEP-06`, `DEP-17`, `DEP-22`, `DEP-24`), o **Bloco B4** é dedicado exclusivamente ao **Adapter de Autenticação do Consumidor (`web_consumer`), Fluxo `/entrar`, `/cadastro`, `/recuperar-acesso`, `/auth/callback` e Preservação Segura de Origem/Convite (`ark_origin_ctx`)**:

### 3.1 Entregas Técnicas Previstas no Escopo B4
1. **Resolução de `DEP-06` (`supabase/config.toml` e `.env.example`):**
   - Inspect real atual de `supabase/config.toml` mostra `[auth] site_url = "http://localhost:3000"`, `[auth.email] enable_confirmations = true` e `[auth.external.google] enabled = true`, **porém ainda sem `additional_redirect_urls`** para `/auth/callback` no domínio público e em desenvolvimento local.
   - **`[Proposta]`:** adicionar `additional_redirect_urls` em `supabase/config.toml` para suportar callback OAuth/e-mail de consumidor em desenvolvimento e placeholders configuráveis de domínio canônico (`Estrutura 1A`), sem credenciais reais.
2. **Adapter Unificado de Autenticação do Consumidor (`src/server/stage2b/authConsumerAdapter.ts`):**
   - Contrato unificado suportando **modo de produção (Supabase Auth / GoTrue)** e **modo sandbox `isolated_pglite`** (seguindo `00-RESUMO-EXECUTIVO-E-DIAGNOSTICO-E2B.md` §6, evitando manter apenas mocks sem contrato GoTrue);
   - Fluxos: cadastro por e-mail/senha, login por e-mail/senha, simulação/integração Google OAuth, verificação de e-mail/convergência 1:1 em `public.accounts (person_ref)` via triggers já existentes da migration `000200`, e preservação explícita de `OBS-38` (conta criada via Google OAuth não cria senha paralela; usa fluxo de recuperação/definição controlada em `supabase/functions/auth-recovery/index.ts`);
   - Emissão de sessão/JWT com `capability: 'web_consumer'` e `aud: 'arka_web_consumer'` (`ARKA_WEB_CONSUMER_AUDIENCE`), respeitando `D2B-05` e **sem conceder privilégio algum pelo canal**;
   - **Proibição absoluta de vínculo silencioso:** autenticar, cadastrar ou concluir `/auth/callback` **nunca** insere ou ativa registro em `public.church_memberships`.
3. **Preservação Segura de Origem (`ark_origin_ctx` — `PreservedOriginContext`) e Anti-Open-Redirect:**
   - Contrato conforme `03-CONTRATOS-E-INTERFACES-E2B.md` §3:
     - `churchId: string` (validado contra `public.churches` com `deleted_at IS NULL` e `verification_status IN ('verified', 'pending')` — nunca confiar em texto livre de query/cookie);
     - `churchSlug: string` (reconstruído a partir do registro validado no banco);
     - `inviteCodeHash?: string` / prova criptográfica selada (`sealInviteStateEnvelope` existente em `supabase/functions/_shared/security.ts`, **nunca** código bruto em query string de callback ou logs);
     - `flow: 'seo_public' | 'institutional_invite_qr'`;
     - `nonce: string` e `issuedAt: number` com TTL curto;
   - Armazenamento em cookie **`HttpOnly; SameSite=Lax; Path=/`** (`Secure` em produção/HTTPS) assinado por HMAC/cifrado com `ARKA_AUTH_STATE_SECRET` (fail-closed se ausente);
   - Rejeição/neutralização estrita de qualquer tentativa de *Open Redirect* (`?origin=https://evil.test`, `//evil.test`, `@evil.test`, `javascript:...`, slug inexistente, igreja `rejected` ou deletada), redirecionando com segurança para entrada neutra (`/`) ou reconstruindo exclusivamente caminho interno validado (`/igrejas/<validatedSlug>` ou `/i/<validatedChurchId>`).
4. **Páginas e Endpoints de Autenticação no `apps/web-public/`:**
   - Rotas de UI (sem scripts/analytics de terceiros, com `noindex, nofollow`, `Cache-Control: no-store`, `Referrer-Policy: no-referrer`):
     - `apps/web-public/src/app/entrar/page.tsx` (Fluxo 3);
     - `apps/web-public/src/app/cadastro/page.tsx` (Fluxo 4);
     - `apps/web-public/src/app/recuperar-acesso/page.tsx` (`OBS-38`);
     - `apps/web-public/src/app/auth/callback/route.ts` ou `page.tsx` (Fluxo 5 — valida OAuth/e-mail + lê/consome `ark_origin_ctx` + redireciona com segurança para a igreja ou tela de confirmação);
   - Endpoints API no despachante Stage 2B (`src/server/stage2b/router.ts` + handlers B4):
     - `POST /api/auth/consumer/login`
     - `POST /api/auth/consumer/signup`
     - `POST /api/auth/consumer/oauth` *(ou `start`/`callback` conforme contrato B4)*
     - `POST /api/auth/consumer/logout` *(limpeza de cookies de sessão/origem)*
5. **Suíte Obrigatória de Testes do B4 (`tests/stage2b/04-auth-origin-and-open-redirect.test.ts`):**
   - Fluxos 3, 4 e 5 ponta a ponta em sandbox (`PGlite`);
   - Preservação de `origin` + prova de convite sem vazar código bruto para URL, query string ou logs;
   - Bloqueio de Open Redirect (`https://evil.test`, `//evil.test`, slugs falsos/rejeitados/deletados);
   - Bloqueio explícito de vínculo silencioso pós-login/cadastro (`church_memberships` permanece inalterada após `/auth/callback`);
   - Convergência 1:1 `accounts (person_ref)` e regra `OBS-38`;
   - Rate limit (`429`) em tentativas de login/cadastro/recuperação e headers `no-store` / `no-referrer`.

### 3.2 Fronteira Rigorosa: O que NÃO Pertence ao Bloco B4
Para respeitar o fatiamento aprovado em `04-PLANO-IMPLEMENTACAO-E-ACEITE-E2B.md` (§2):
- **NÃO implementar no B4 (pertence ao B5):** página `/i/[churchId]`, `/convite/[inviteRef]`, conexão real de `src/lib/inviteFragment.ts` em `InviteResolverClient.tsx`, instalação da dependência `qrcode` nem geração `SVG`/`PNG 1024x1024`.
- **NÃO implementar no B4 (pertence ao B6):** rotas de gestão institucional PWA (`/igrejas/[slug]/gerenciar`, envio de oração, follow autenticado, troca de contexto).
- **NÃO implementar no B4 (pertence ao B7):** `manifest.ts`, `sw.js`, registro do Service Worker e limpeza de cache no logout no cliente PWA.
- **NÃO tocar em B4:** `apps/admin-web/`, rotas soberanas `/soberano*` / `web_admin`, migrations `000100..001400` (salvo se houver necessidade SQL comprovada e previamente autorizada — no desenho oficial `04`, B4 **não** requer nova migration), Etapa 3 (Expo) e Etapa 4 (vídeos / `D2B-06`).

---

## 4. Pontos de Integração e Reaproveitamento Direto no Workspace Atual

| Ativo Já Existente no Repositório (`0cebea1`) | Como o Bloco B4 Deve Reaproveitá-lo |
|---|---|
| `supabase/functions/_shared/security.ts` | Reaproveitar `sealInviteStateEnvelope`, `verifyAndUnsealInviteStateEnvelope`, `InviteStateNonceStore`, `constantTimeEqual`, `redactInviteSecrets`, `ARKA_AUTH_STATE_SECRET`, `ARKA_WEB_CONSUMER_AUDIENCE` e política de headers `no-store` / `no-referrer`. |
| `supabase/functions/auth-recovery/index.ts` | Reaproveitar o contrato `OBS-38` já existente para Google-only vs e-mail/senha em `/recuperar-acesso`. |
| `src/server/stage2b/publicQueries.ts` | Reutilizar consulta `ROLE anon` por slug/UUID para validar se a igreja de destino (`origin`) existe e não está `rejected` ou soft-deleted, sem depender de serviço privilegiado desnecessário. |
| `src/server/stage2b/router.ts` & `apps/web-public/src/app/api/[...path]/route.ts` | Encaixar `/api/auth/consumer/*` dentro do mesmo despachante protegido por `middleware.ts` (`403` em `/api/admin*`, `/api/sovereign*`, `/api/financial*`), evitando rotas paralelas sem guarda de borda. |
| `apps/web-public/src/app/robots.ts` | Já bloqueia `/entrar`, `/cadastro`, `/recuperar-acesso`, `/auth/`, `/api/`, `/i/` e `/convite/` — manter alinhado ao criar as páginas reais no B4. |
| `src/lib/inviteFragment.ts` *(B2)* | **Não alterar nem antecipar B5**: apenas garantir que `ark_origin_ctx` no B4 aceite opcionalmente uma referência selada de convite já pronta para o Bloco B5 conectar `/i/[churchId]` sem retrabalho. |

---

## 5. Riscos Identificados para o Bloco B4 e Mitigações Obrigatórias

1. **`[Risco Crítico]` Open Redirect / Phishing no Retorno de Login (`Fluxo 5`):**
   - *Mitigação:* jamais aceitar URL completa ou path arbitrário de redirecionamento vindo de `?origin=`, `?next=`, `?redirectTo=` ou cookies sem assinatura; validar slug/UUID no banco + reconstruir destino estritamente no servidor dentro de allowlist de rotas públicas (`/`, `/igrejas/${slug}`, `/i/${churchId}`).
2. **`[Risco Crítico]` Vazamento de `inviteCode` Bruto em URLs de Callback OAuth / Logs / Referer:**
   - *Mitigação:* **nunca** trafegar `#c=` ou `inviteCode` bruto em `?invite=` de redirects GoTrue/Google OAuth (`01-FLUXOGRAMAS-ENTRADA-IGREJA.md` usava `?origin=...&invite=...` apenas como notação conceitual pré-hardening de B2; desde B2, o código bruto **só** viaja em `#c=` no cliente ou corpo JSON `POST`, e no estado autenticado usa-se apenas envelope cifrado `HttpOnly` `ark_origin_ctx` / `inviteCodeHash` selado via `ARKA_AUTH_STATE_SECRET`).
3. **`[Risco Alto]` Vínculo Silencioso Pós-Login/Cadastro (`ADR-002 Rev.1`):**
   - *Mitigação:* `/api/auth/consumer/*` e `/auth/callback` apenas autenticam e restauram o contexto `ark_origin_ctx`; criação de vínculo `active` continua restrita a `POST /api/invites/accept` com `expressConfirmed === true` (ou solicitação manual `pending` no fluxo 6B).
4. **`[Risco Alto]` Divergência entre Sandbox (`isolated_pglite`) e GoTrue Real (`DEP-17`):**
   - *Mitigação:* definir interface explícita em `authConsumerAdapter.ts` com adaptador HTTP GoTrue real para runtime configurado (`SUPABASE_URL` + `SUPABASE_ANON_KEY`) e adaptador explícito `isolated_pglite` para testes sem rede, declarando nos relatórios exatamente o que rodou em sandbox vs GoTrue real.
5. **`[Risco Médio]` Limite de Instância Única do `InviteStateNonceStore` em Produção:**
   - *Mitigação:* não declarar o controle anti-replay de nonces de `ark_origin_ctx` / convite como multi-instância antes de existir persistência atômica compartilhada (Redis/Postgres) na fase pré-produção.
6. **`[Risco Médio]` Escopo Negativo de `OBS-38` e Enumeração de Contas:**
   - *Mitigação:* mensagens uniformes em `/entrar`, `/cadastro` e `/recuperar-acesso` (sem revelar existência de conta ou método Google-only a terceiros), rate limiting por IP/e-mail e cabeçalhos `Cache-Control: no-store` + `Referrer-Policy: no-referrer`.

---

## 6. Critérios Objetivos de Aceite do Bloco B4 (`[Proposta]`)

Para um futuro fechamento válido do **Bloco B4**, todas as condições abaixo deverão ser comprovadas com evidência rastreável:
1. `supabase/config.toml` atualizado para `DEP-06` (`additional_redirect_urls` locais e placeholders compatíveis com `Estrutura 1A`), sem credenciais reais.
2. `src/server/stage2b/authConsumerAdapter.ts` implementando o contrato GoTrue + sandbox `isolated_pglite`, emitindo tokens `web_consumer` válidos e convergindo 1:1 com `public.accounts (person_ref)` sem criação silenciosa de `church_memberships`.
3. Rotas `/entrar`, `/cadastro`, `/recuperar-acesso` e `/auth/callback` em `apps/web-public/` + endpoints `/api/auth/consumer/{login,signup,oauth,logout}` operando com `ark_origin_ctx` cifrado (`HttpOnly`, `SameSite=Lax`), cabeçalhos `no-store` / `no-referrer` / `noindex, nofollow` e zero scripts de terceiros.
4. Bloqueio comprovado de *Open Redirect* em todos os vetores (`https://`, `//`, paths internos privilegiados `/admin`, `/soberano`, slugs inexistentes/rejeitados/deletados) e zero exposição de `inviteCode` bruto em query string, cookies acessíveis via JS ou logs.
5. Nova suíte `tests/stage2b/04-auth-origin-and-open-redirect.test.ts` + regressão integral (`npm run test:all`: Stage 1 + Stage 2 + Stage 2B `01`, `02`, `03`, `03b`, `03c`, `04`) + `next build` (`apps/web-public`) + `tsc --noEmit` + `vite build` integralmente aprovados em sandbox, com separação explícita entre testes em `PGlite`/Node e validações pendentes externas (CI / HTTP E2E real `next start` / Deno / Supabase remoto).
6. Nenhuma alteração retroativa nas migrations `000100..001400`, nenhuma antecipação dos Blocos B5–B7, Etapa 3 ou Etapa 4, e nenhum acesso ao ambiente remoto/produção.

---

## 7. Escopo Autorizado, Fechamento Isolado do B4 e Deliberações Futuras do Fundador

1. **Fechamento isolado do Bloco B4 (`f8b22df895cc00f33339c4407fad30f02783be86`):** conforme autorização concedida neste documento, a construção isolada do **Bloco B4** foi implementada, corrigida na revisão P0 e auditada diretamente no commit **`f8b22df895cc00f33339c4407fad30f02783be86`** (`11-RELATORIO-ENTREGA-BLOCO-B4.md`), mantendo expressamente abertas todas as ressalvas externas (`Stage2Db` ainda baseado em `PGlite` isolado aguardando conexão persistente com PostgreSQL remoto, ausência de validação ponta a ponta com Supabase Cloud / Google OAuth / SMTP reais, store distribuído de nonces, domínio/callback `D2B-01`, CI independente no GitHub Actions, HTTP E2E externo e Deno).
2. **Decisões que continuam expressamente FORA da autorização atual (dependem de deliberação separada futura):**
   - Execução dos **Blocos B5, B6 e B7**;
   - Aplicação de migrations (`000100..001400`) no **Supabase remoto / banco oficial**;
   - Declaração de prontidão para produção, escolha/configuração DNS do **domínio oficial (`D2B-01`)**, configuração de segredos reais, deploy em produção ou integração OAuth real com credenciais Google em ambiente hospedado.
