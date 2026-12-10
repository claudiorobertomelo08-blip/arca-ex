# Plano de Implementação em Blocos Verificáveis e Critérios de Aceite — Etapa 2B

**Status de Execução (Ambiente Isolado):** **Blocos `B1`..`B7` CONCLUÍDOS no ambiente isolado de desenvolvimento** (`B4` auditado em `f8b22df`, `B5` consolidado em `8e29668`, `B6` base sincronizado em `0068b61`; revisão pontual do `B6` + `B7` aguardando sincronização manual do fundador no GitHub — *ver [`14-RELATORIO-ENTREGA-BLOCO-B7.md`](./14-RELATORIO-ENTREGA-BLOCO-B7.md) e [`../entrega-etapa-2b/`](../entrega-etapa-2b/00-RESUMO-EXECUTIVO-ENTREGA-ETAPA-2B.md)*). **`Stage2Db` permanece em `PGlite` isolado e o produto NÃO está pronto para produção ou deploy.**  
**Entregáveis Cobertos:** **Entregável 6** (Plano de Implementação em Blocos Pequenos e Verificáveis) e **Entregável 7** (Critérios de Teste e Aceite de Cada Bloco)  
**Referências:** [`01-MATRIZ-DEPENDENCIAS-E2B.md`](./01-MATRIZ-DEPENDENCIAS-E2B.md) · [`03-CONTRATOS-E-INTERFACES-E2B.md`](./03-CONTRATOS-E-INTERFACES-E2B.md) · [`11-RELATORIO-ENTREGA-BLOCO-B4.md`](./11-RELATORIO-ENTREGA-BLOCO-B4.md) · [`12-RELATORIO-ENTREGA-BLOCO-B5.md`](./12-RELATORIO-ENTREGA-BLOCO-B5.md) · [`13-RELATORIO-ENTREGA-BLOCO-B6.md`](./13-RELATORIO-ENTREGA-BLOCO-B6.md) · [`14-RELATORIO-ENTREGA-BLOCO-B7.md`](./14-RELATORIO-ENTREGA-BLOCO-B7.md)

---

## 1. Regras de Execução Futura (Portão Pós-Preparação)

1. Nenhuma implementação começa sem aprovação expressa do fundador após revisão independente deste pacote preparatório (`DEP-23`).
2. As **10 migrações da Etapa 1–2 (`000100` a `001000`)**, `entrega-etapa-1/`, `entrega-etapa-2/` e o comportamento atual do Painel Soberano permanecem **intactos e sem alteração retroativa**.
3. Todo bloco abaixo só é considerado concluído após passar em seus testes específicos **e** na regressão integral das Etapas 1 e 2 (`npm run test:all` + verificação Deno quando aplicável).

---

## 2. Entregável 6 e Entregável 7 — Blocos de Implementação, Testes e Critérios de Aceite

### Bloco `B1` — Endurecimento SQL Aditivo, Convites, RPCs e Correção de Projeção Pública
- **Dependências resolvidas:** `DEP-02`, `DEP-03`, `DEP-04`, `DEP-10`, `DEP-15`.
- **Escopo de implementação:**
  - Criar única migração aditiva `supabase/migrations/20261206001100_stage2b_public_seo_invites_qr.sql` contendo:
    1. Correção de `public_churches_directory_view` (excluir `rejected`), criação de `public_churches_sitemap_view` (`verified` only), restrição de colunas/policies de `public.churches` para `anon` e ajuste de `church_contents_select_public_or_staff` com checagem da igreja pai;
    2. Validação de `slug` reservado em `public.churches`;
    3. Tabela `public.church_invites` (`FORCE RLS`, `invite_code_hash` único — zero texto puro —, `token_prefix`, `idx_church_invites_one_active`, trigger `D2B-07` bloqueando criação/ativação em igreja não `verified`);
    4. Colunas de rastreabilidade sem segredo em texto puro em `public.church_memberships` (`membership_source`, `invite_id`, `invite_token_fingerprint`, `express_confirmed_at`) e reforço em `guard_membership_transitions()`;
    5. RPCs `SECURITY DEFINER`: `resolve_public_church_invite`, `accept_church_invite` (`5 condições` + `D2B-08` `8A` + comparação segura por hash + zero código completo em `security_audit_logs`), `request_church_membership` e `manage_church_invite` (`D2B-09`).
- **Testes obrigatórios (`tests/stage2b/01-sql-projection-invites-and-reentry.test.ts` em `PGlite`):**
  - `ROLE anon` não enxerga igreja `rejected` nem colunas `founder_account_id`/`verified_by_account_id` nem conteúdos de igreja `rejected`/deletada;
  - `pending` não cria nem ativa convite (`D2B-07`); perda de verificação bloqueia `accept_church_invite` imediatamente;
  - Nenhum segredo de convite completo em texto puro é salvo em `church_invites`, `church_memberships` ou `security_audit_logs`;
  - Matriz completa `D2B-08` (`active` idempotente mantendo cargos; `blocked` negado; `removed_by_church` negado exigindo manual; `rejected` negado exigindo manual; `pending` promovido; `ended_by_user` reativado);
  - `accepting_memberships = false` bloqueia QR e pedido manual sem afetar vínculos ativos; pausa, revogação e rotação invalidam imediatamente o código anterior mantendo pedido manual se `accepting_memberships = true`;
  - Zero linhas criadas em `membership_role_assignments` por convite; preservação de vínculos em outras igrejas (`ADR-002`);
  - Regressão `npm run test:stage1` 100% verde.
- **Critério objetivo de aceite:** Todas as asserções `PGlite` acima aprovadas com `ROLE anon`/`authenticated` reais e zero falhas de regressão na Etapa 1.

---

### Bloco `B2` — Capability `web_consumer`, Paridade `mobile` × `web_consumer` e Extração da Gestão Institucional
- **Dependências resolvidas:** `DEP-01`, `DEP-11`, `DEP-13`, `DEP-14`.
- **Escopo de implementação:**
  - Atualizar `supabase/functions/_shared/security.ts` para suportar `'web_consumer'` (`arka_web_consumer`), classe `'church_management'` aceitando **`'mobile'`, `'web_consumer'` ou `'web_admin'`** (sem privilégio automático pelo canal, exigindo `14 elos` + `p_context_church_id` no Postgres), mantendo rotas exclusivas `'web_admin'` (`admin.<dominio>` / `/api/admin/*`) e `'sovereign'`/`'financial'` (`web_admin` + `aal2`) com **`403`** para `'mobile'` e `'web_consumer'`; ampliar `FORBIDDEN_AUDIT_KEY_PATTERN` para barrar `invite_code`/`inviteCode` e adicionar políticas de rate limit para convites/QR;
  - Alinhar `supabase/functions/admin-gateway/index.ts` e `essential-notifications-dispatch/index.ts` sem regredir contratos das Etapas 1 e 2;
  - Corrigir `'left'` → `'ended_by_user'` em `src/types/stage2.ts` e criar `src/types/stage2b.ts`;
  - Extrair `src/server/shared/churchManagementHandlers.ts` de `src/server/stage2/router.ts` expondo `/api/churches/:churchId/*` (`church_management`) com gestão institucional e gestão de convites/QR subordinadas a `auth.uid()` + `active` + `authorize_14_links` + `p_context_church_id` + `verification_status = 'verified'`.
- **Testes obrigatórios (`tests/stage2b/02-capabilities-parity-and-isolation.test.ts` + Deno local):**
  - Gestor autorizado da Igreja A com token **Expo (`mobile`)** administra a Igreja A (`200/201`) e gerencia convite/QR (`verified`);
  - Gestor autorizado da Igreja A com token **Web/PWA (`web_consumer`)** administra a Igreja A (`200/201`) e gerencia convite/QR (`verified`);
  - Tanto `'mobile'` quanto `'web_consumer'` recebem **`403`** ao tentar gerir igreja sem cargo/permissão (`14 elos`), sem vínculo `active`, sem `p_context_church_id` ou tentando acessar a Igreja B;
  - Tanto `'mobile'` quanto `'web_consumer'` recebem **`403`** em administração soberana da plataforma (`/api/sovereign/*`, `/sovereign/*`, RPCs soberanas) e rotas financeiras;
  - `'web_admin'` permanece sujeito aos controles soberanos existentes (`aal2`, `is_sovereign_admin()`, audiência `arka_web_admin`);
  - Regressão completa `npm run test:all` + verificação no runtime **Deno** real das Edge Functions.
- **Critério objetivo de aceite:** Paridade `D2B-03`/`D2B-05` entre Expo (`mobile`) e Web/PWA (`web_consumer`) comprovada com isolamento soberano intacto e regressão integral das Etapas 1 e 2 + Deno aprovada.

---

### Bloco `B3` — Fundação `apps/web-public` (Next.js 16), SSR Público, SEO, `sitemap.xml` e `robots.txt`
- **Dependências resolvidas:** `DEP-05`, `DEP-09`, `DEP-16` *(preparo de rota)*, `DEP-17` *(`.env.example`)*.
- **Escopo de implementação:**
  - Criar `apps/web-public/` (`Next.js 16 App Router`, separado fisicamente de `apps/admin-web/` conforme **Estrutura `1A`**) com middleware bloqueando rotas soberanas (`/soberano*`, `/api/sovereign/*`);
  - Implementar `/igrejas/[slug]/page.tsx` (Server Component lendo projeção pública `ROLE anon`), `generateMetadata()`, `JSON-LD Schema.org/Church` (zero PII, zero contadores `ADR-004`), `sitemap.ts` (`verified` only), `robots.ts` (nunca bloqueando `/igrejas/*`), e endpoints condicionais `/.well-known/*` preparados para a futura Etapa 3.
- **Testes obrigatórios (`tests/stage2b/03-ssr-seo-sitemap-robots.test.ts` + `next typegen` + `tsc`):**
  - SSR para `verified` (`200`, `index, follow`, `canonical`, `JSON-LD` sem métricas, presente no sitemap);
  - SSR para `pending` (`200`, banner transparente de verificação, `noindex, nofollow`, fora do sitemap, zero botão QR);
  - SSR para `rejected` e `deleted_at IS NOT NULL` (`404`/`410`, `noindex`, fora do sitemap, zero vazamento);
  - `robots.txt` não contém `Disallow: /igrejas`; bloqueia rotas privadas/auth/API;
  - `apps/web-public` retorna `403`/`404` em tentativas de rota soberana.
- **Critério objetivo de aceite:** `next typegen` + `tsc` sem erros e todas as validações SSR/SEO/isolamento aprovadas.

---

### Bloco `B4` — Autenticação Consumidor, Preservação de Origem/Convite e Fluxos de Retorno
- **Status de execução e rastreabilidade:** **CONSTRUÇÃO ISOLADA CONCLUÍDA E AUDITADA NO COMMIT `f8b22df895cc00f33339c4407fad30f02783be86` (`f8b22df`)** *(sucedendo a revisão P0 do commit `2990f91`; ver detalhes completos em [`11-RELATORIO-ENTREGA-BLOCO-B4.md`](./11-RELATORIO-ENTREGA-BLOCO-B4.md))*.
  - Resultados declarados no ambiente isolado: **83/83 testes (`16/16` arquivos em `npm run test:all`)**, `typecheck` e `build` aprovados em ambiente isolado (sem validação independente no GitHub Actions).
  - Ressalvas mantidas abertas antes de produção: **`Stage2Db` continua baseado em `PGlite` isolado** (conexão persistente com PostgreSQL remoto pendente), sem validação ponta a ponta com Supabase Cloud / Google OAuth / SMTP reais, store distribuído de nonces pendente, domínio/callback definitivo `D2B-01` pendente do fundador e ausência de CI independente + HTTP E2E externo.
- **Dependências resolvidas no ambiente isolado:** `DEP-06`, `DEP-17` (`supabase/config.toml`).
- **Escopo de implementação:**
  - Implementar `src/server/stage2b/authConsumerAdapter.ts` (separação explícita entre `supabase_gotrue` obrigatório em produção com PKCE `S256` + verificação de token externo + `GET /auth/v1/user` + emissão isolada `web_consumer`, e `isolated_pglite` restrito a dev/testes);
  - Implementar assinatura/selagem anti-*Open-Redirect* de `origin` e convite em cookie `HttpOnly` (`ark_origin_ctx`, sem vazar código na URL pós-callback) e páginas `/entrar`, `/cadastro`, `/recuperar-acesso` (`OBS-38`) e `/auth/callback`, todas com `Referrer-Policy: no-referrer`, `Cache-Control: no-store` e zero scripts externos.
- **Testes obrigatórios (`tests/stage2b/04-auth-origin-and-open-redirect.test.ts`):**
  - Cadastro e-mail e fluxo Google OAuth preservam origem e convite e convergem `1:1` para `public.accounts (person_ref)` sem criar vínculo silencioso antes da confirmação expressa;
  - Tentativas de *Open Redirect* (`?origin=https://evil.test`, `//evil.test`) são rejeitadas e redirecionadas com segurança para entrada neutra;
  - Cabeçalhos `Referrer-Policy: no-referrer` e `Cache-Control: no-store` presentes e zero vazamento do código em logs, erros ou URLs de redirecionamento externo;
  - Recuperação de conta Google-only respeita `OBS-38`.
- **Critério objetivo de aceite:** Nenhum vínculo criado apenas ao autenticar; retorno exato à igreja/convite validados; proteção anti-*Open-Redirect* e proteção de `Referer`/cache 100% efetivas.

---

### Bloco `B5` — Experiência QR Code, Confirmação Expressa e Gerador/Controle de Convites (`SVG` / `PNG`)
- **Status de execução e rastreabilidade:** **CONSTRUÇÃO ISOLADA CONCLUÍDA E SINCRONIZADA NO COMMIT `8e296689157dc760f8015f10ae6b369b9a5f67a1` (`8e29668`)** *(ver [`12-RELATORIO-ENTREGA-BLOCO-B5.md`](./12-RELATORIO-ENTREGA-BLOCO-B5.md); decisão posterior do fundador mantém temporariamente `https://arkaex.com.br` como origem canônica de QR com endurecimento contra manipulação de origem registrado no Bloco B6)*.
  - Resultados verificados no ambiente isolado: **90/90 testes (`17/17` arquivos em `npm run test:all`)** na rodada B5.
- **Dependências resolvidas no ambiente isolado:** `DEP-12`, consolidação ponta a ponta de `DEP-03`/`DEP-04`.
- **Escopo de implementação:**
  - Instalar `qrcode` (+ `@types/qrcode`) em `package.json` (única dependência nova necessária);
  - Implementar `src/server/stage2b/qrGenerator.ts` (SVG vetorial + PNG `1024×1024 px` determinísticos locais gerados com token CSRNG ≥ 128–192 bits, endereço imutável `https://<dominio>/i/<church_uuid>#c=<invite_code>`, persistindo apenas `invite_code_hash`);
  - Implementar página `/i/[churchId]` (e `/convite/[inviteRef]`) com `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, zero analytics/scripts externos, leitura cliente do fragmento `#c=` + remoção imediata com `history.replaceState`, envio via `POST /api/invites/resolve`, comparação segura em tempo constante, estados neutros, confirmação expressa explícita (`Fluxo 6A`), chamada a `accept_church_invite`, fallback manual (`Fluxo 6B` via `/igrejas/[slug]`), e painel de gestão de QR/convites (pausa/reativação/rotação/revogação/download/compartilhamento) acessível ao gestor autorizado quando `verified` (`D2B-07`, `D2B-09`) no PWA (`web_consumer`), no Expo (`mobile`) e em `apps/admin-web/src/app/igreja` (`web_admin`).
- **Testes obrigatórios (`tests/stage2b/05-qr-invite-e2e-and-security.test.ts`):**
  - Alterar `churches.slug` mantém QR `/i/<church_uuid>#c=...` válido (`D2B-04`);
  - Fechar tela sem confirmar cria `0` vínculos;
  - Manipulação de query (`?role=admin`, `?skipConfirm=1`) não concede cargos nem burla confirmação;
  - `SVG` e `PNG 1024×1024` gerados localmente para igreja `verified` após confirmação do gestor; `403` para igreja `pending` ou usuário sem permissão `14 elos`;
  - Nenhum código de convite completo aparece em logs, `security_audit_logs`, mensagens de erro, respostas desnecessárias da API, `Referer` ou cache;
  - Rotação e revogação (e pausa) invalidam imediatamente o código anterior;
  - Rate limiting (`429 Retry-After`) ativo em downloads QR, resolução `/i/*` e aceite.
- **Critério objetivo de aceite:** Todos os 13 cenários da matriz [`04-MATRIZ-COMPORTAMENTO-QR-CODE.md`](../etapa-2b-especificacao/04-MATRIZ-COMPORTAMENTO-QR-CODE.md) e todos os requisitos de proteção criptográfica e HTTP de convites cobertos e aprovados.

---

### Bloco `B6` — Paridade PWA/Expo de Consumo + Gestão da Própria Igreja e Service Worker Zero-Vazamento
- **Status de execução e rastreabilidade:** **CONSTRUÇÃO ISOLADA SINCRONIZADA NO COMMIT `0068b61db454c2a692a16a3b8d9ff6709e062e2e` (`0068b61`) + REVISÃO PONTUAL APLICADA** *(ver [`13-RELATORIO-ENTREGA-BLOCO-B6.md`](./13-RELATORIO-ENTREGA-BLOCO-B6.md), mantendo registradas as ressalvas de validação externa)*.
  - Resultados verificados no ambiente isolado: **94+/94+ testes (`npm run test:all`, incluindo `tests/stage2b/06-pwa-cache-isolation-and-church-mgmt.test.ts` com simulação real de `install`/`activate`/`fetch`/`ARKA_PURGE_CACHES`), `tsc --noEmit`, `vite build` e builds Next.js (`apps/web-public` e `apps/admin-web`) aprovados**.
- **Dependências resolvidas no ambiente isolado:** `DEP-07`, integração completa de `DEP-01` e `DEP-13`, além de origem QR estrita `https://arkaex.com.br` (HTTPS obrigatório, bloqueio de downgrade HTTP / substituição env não validada / Host spoofing com `403 FORBIDDEN_QR_ORIGIN_MANIPULATION`) e expurgo exclusivo de caches `arka-ex-*`.
- **Escopo de implementação:**
  - Implementar `manifest.ts`, ícones oficiais, `offline.html`, `sw.js` estritamente whitelist (static-only / `NetworkOnly` para `/api/*`, auth, convites e gestão) e purge completo no logout;
  - Implementar páginas autenticadas no PWA: `/minha-conta` (seguir/deixar de seguir, troca de contexto `active` em tempo real `ADR-002`, pedidos de oração próprios e da igreja ativa) e `/igreja/[churchId]` (gestão da própria igreja no celular/web via `web_consumer` + `14 elos`, compartilhando `/api/churches/:churchId/*` com paridade para `mobile`, sem qualquer acesso soberano).
- **Testes obrigatórios (`tests/stage2b/06-pwa-cache-isolation-and-church-mgmt.test.ts`):**
  - Todas as APIs/páginas autenticadas e de convite retornam `Cache-Control: no-store` (e `Referrer-Policy: no-referrer` em convites/auth);
  - `sw.js` rejeita cacheamento de `/api/*`, `/auth/*`, `/i/*`, `/convite/*`, `/igreja/*`, `/minha-conta/*`;
  - Troca de contexto Igreja A → Igreja B + revogação imediata (`ADR-002`) bloqueia na requisição seguinte (`403`);
  - Gestor administra sua igreja no PWA (`web_consumer`) e via token `mobile` em `/api/churches/:churchId/*`, e ambos recebem `403` no Painel Soberano e em igrejas onde não possuem cargo/permissão.
- **Critério objetivo de aceite:** Paridade `D2B-03` e proteção `Zero Vazamento` verificadas sem nenhum dado sensível ou código de convite em cache offline.

---

### Bloco `B7` — Hardening Final, Verificação Integrada, Regressão Completa e Relatório de Transição Externa
- **Status de execução e rastreabilidade:** **CONSTRUÇÃO ISOLADA CONCLUÍDA NO AMBIENTE ISOLADO (aguardando sincronização manual do fundador para o repositório oficial)** *(ver [`14-RELATORIO-ENTREGA-BLOCO-B7.md`](./14-RELATORIO-ENTREGA-BLOCO-B7.md) e [`../entrega-etapa-2b/`](../entrega-etapa-2b/00-RESUMO-EXECUTIVO-ENTREGA-ETAPA-2B.md))*.
  - Resultados verificados no ambiente isolado: **99/99 testes (`19/19` arquivos em `npm run test:all`, cobrindo integralmente os 8 critérios obrigatórios em `tests/stage2b/07-b7-final-hardening-and-acceptance.test.ts`), `tsc --noEmit`, `vite build`, e `next typegen` + `tsc` + `next build` para `apps/web-public` e `apps/admin-web` aprovados**.
  - Ressalvas externas preservadas: binário `deno` ausente (`DENO_NOT_FOUND`), `Stage2Db` em `PGlite` isolado, sem CI externo/GitHub Actions e sem Supabase Cloud/GoTrue/OAuth reais neste container.
- **Escopo de implementação:**
  - Revisão final de escopo negativo (zero vídeo/Bunny, zero `ADR-004` contagens públicas, zero módulos B/C/E, zero exposição de `admin.<dominio>`);
  - Compilação (`tsc --noEmit`, `vite build`, `next typegen` + `next build` para `apps/admin-web` e `apps/web-public`);
  - Execução completa da suíte `stage1` + `stage2` + `stage2b` (restando CLI Deno para validação externa);
  - Documentação honesta de entrega (`entrega-etapa-2b/`) registrando limitações externas remanescentes (`LIM-01..LIM-06`) e checklist de transição para ambiente hospedado real antes da Etapa 3.
- **Critério objetivo de aceite final da Etapa 2B (em sandbox isolado):**
  - 100% dos blocos `B1`..`B7` verificados e verdes;
  - 0 alterações retroativas indevidas em `entrega-etapa-1/` ou `entrega-etapa-2/`;
  - 0 desvios contra `D2B-01..D2B-09`, `ADR-001 Rev.1`, `ADR-002 Rev.1`, `ADR-003` e `ADR-004`.

---

## 3. Critérios Consolidados de Teste Obrigatórios (Checklist Mínimo de Aceite Global)

Além dos testes funcionais/SEO/QR de cada bloco, a entrega futura da Etapa 2B **somente poderá ser aprovada** se comprovar de forma automatizada todos os **8 itens obrigatórios** abaixo:

1. **Gestão própria via Expo (`mobile`):** gestor autorizado com token `'mobile'` administra sua própria igreja (200/201 em `church_management` após validação de `auth.uid()` + vínculo `active` + `authorize_14_links` + `p_context_church_id`).
2. **Gestão própria via Web/PWA (`web_consumer`):** gestor autorizado com token `'web_consumer'` administra sua própria igreja (200/201 em `church_management` após validação de `auth.uid()` + vínculo `active` + `authorize_14_links` + `p_context_church_id`).
3. **Bloqueio por ausência de permissão ou igreja errada (`403`):** tanto `'mobile'` quanto `'web_consumer'` recebem **`403`** ao tentar gerir igreja sem permissão nos `14 elos`, sem vínculo `active`, sem `p_context_church_id` ou de outra igreja.
4. **Bloqueio soberano absoluto (`403`):** tanto `'mobile'` quanto `'web_consumer'` recebem **`403`** ao tentar acessar administração soberana da plataforma (`/api/sovereign/*`, `/sovereign/*`, `/soberano/*`, RPCs soberanas, rotas financeiras e superfície exclusiva `web_admin`).
5. **Preservação dos controles de `web_admin`:** `'web_admin'` permanece integralmente sujeito aos controles soberanos existentes (`aal2`, `is_sovereign_admin()`, audiência `arka_web_admin`).
6. **Zero exposição de código de convite:** nenhum código de convite completo aparece em logs, `security_audit_logs`, mensagens de erro, respostas desnecessárias da API, cabeçalhos `Referer` (`Referrer-Policy: no-referrer`) ou cache do navegador/Service Worker (`Cache-Control: no-store` e `Cache Storage` vazio).
7. **Invalidação imediata por rotação e revogação:** rotacionar, revogar ou pausar um convite invalida imediatamente o código/hash anterior (novas tentativas recebem erro neutro sem criar vínculo).
8. **Regressão integral preservada:** todas as suítes das Etapas 1 e 2 (`npm run test:all` + verificação no runtime **Deno** real) permanecem obrigatórias e 100% aprovadas.

---

## 4. Fluxo de Aprovação Pós-Entrega Preparatória

1. **Auditoria independente** deste pacote corrigido em `docs/arca-ex/etapa-2b-preparacao/` contra o repositório real.
2. **Deliberação do fundador (`DEP-23`)** aprovando o início da implementação da Etapa 2B (e, no marco adequado para produção, definição de `DEP-22` domínio/DNS e `DEP-24` GoTrue capability).
3. Somente após aprovação formal será iniciado o **Bloco `B1`**.
