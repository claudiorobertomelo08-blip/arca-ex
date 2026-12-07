# Plano de Implementação em Blocos Verificáveis e Critérios de Aceite — Etapa 2B

**Status:** **PLANEJAMENTO PREPARATÓRIO — AGUARDANDO AUDITORIA E AUTORIZAÇÃO DO FUNDADOR PARA INICIAR BLOCO B1**  
**Entregáveis Cobertos:** **Entregável 6** (Plano de Implementação em Blocos Pequenos e Verificáveis) e **Entregável 7** (Critérios de Teste e Aceite de Cada Bloco)  
**Referências:** [`01-MATRIZ-DEPENDENCIAS-E2B.md`](./01-MATRIZ-DEPENDENCIAS-E2B.md) · [`03-CONTRATOS-E-INTERFACES-E2B.md`](./03-CONTRATOS-E-INTERFACES-E2B.md)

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
    3. Tabela `public.church_invites` (`FORCE RLS`, `idx_church_invites_one_active`, trigger `D2B-07` bloqueando criação/ativação em igreja não `verified`);
    4. Colunas de rastreabilidade em `public.church_memberships` (`membership_source`, `invite_id`, `invite_code_snapshot`, `express_confirmed_at`) e reforço em `guard_membership_transitions()`;
    5. RPCs `SECURITY DEFINER`: `resolve_public_church_invite`, `accept_church_invite` (`5 condições` + `D2B-08` `8A`), `request_church_membership` e `manage_church_invite` (`D2B-09`).
- **Testes obrigatórios (`tests/stage2b/01-sql-projection-invites-and-reentry.test.ts` em `PGlite`):**
  - `ROLE anon` não enxerga igreja `rejected` nem colunas `founder_account_id`/`verified_by_account_id` nem conteúdos de igreja `rejected`/deletada;
  - `pending` não cria nem ativa convite (`D2B-07`); perda de verificação bloqueia `accept_church_invite` imediatamente;
  - Matriz completa `D2B-08` (`active` idempotente mantendo cargos; `blocked` negado; `removed_by_church` negado exigindo manual; `rejected` negado exigindo manual; `pending` promovido; `ended_by_user` reativado);
  - `accepting_memberships = false` bloqueia QR e pedido manual sem afetar vínculos ativos; pausa/rotação de convite invalida código antigo mantendo pedido manual se `accepting_memberships = true`;
  - Zero linhas criadas em `membership_role_assignments` por convite; preservação de vínculos em outras igrejas (`ADR-002`);
  - Regressão `npm run test:stage1` 100% verde.
- **Critério objetivo de aceite:** Todas as asserções `PGlite` acima aprovadas com `ROLE anon`/`authenticated` reais e zero falhas de regressão na Etapa 1.

---

### Bloco `B2` — Capability `web_consumer`, Segurança Compartilhada e Extração da Gestão Institucional
- **Dependências resolvidas:** `DEP-01`, `DEP-11`, `DEP-13`, `DEP-14`.
- **Escopo de implementação:**
  - Atualizar `supabase/functions/_shared/security.ts` para suportar `'web_consumer'` (`arka_web_consumer`), classe `'church_management'` e novos rate limits de convites/QR, mantendo `'mobile' -> 403` e `'sovereign'/'financial' -> web_admin + aal2` exclusivamente;
  - Alinhar `supabase/functions/admin-gateway/index.ts` e `essential-notifications-dispatch/index.ts` sem regredir contratos da Etapa 1;
  - Corrigir `'left'` → `'ended_by_user'` em `src/types/stage2.ts` e criar `src/types/stage2b.ts`;
  - Extrair `src/server/shared/churchManagementHandlers.ts` de `src/server/stage2/router.ts` adicionando endpoints de gestão de convite/QR subordinados a `authorize_14_links` + `verification_status = 'verified'`.
- **Testes obrigatórios (`tests/stage2b/02-capabilities-parity-and-isolation.test.ts` + Deno local):**
  - Gestor autorizado da Igreja A com token `web_consumer` lê/edita Igreja A e gerencia QR (`verified`), mas recebe `403` na Igreja B e `403` em `/api/sovereign/*`;
  - Membro comum `web_consumer` sem cargo recebe `403` em rotas de gestão;
  - Token `mobile` recebe `403` em qualquer rota de gestão/admin/soberano;
  - Regressão completa `npm run test:all` + verificação no runtime **Deno** real das Edge Functions.
- **Critério objetivo de aceite:** Paridade `D2B-03`/`D2B-05` comprovada com isolamento soberano intacto e regressão integral das Etapas 1 e 2 + Deno aprovada.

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
- **Dependências resolvidas:** `DEP-06`, `DEP-17` (`supabase/config.toml`).
- **Escopo de implementação:**
  - Implementar `src/server/stage2b/authConsumerAdapter.ts` (contrato unificado GoTrue para produção + adaptador isolado `isolated_pglite` honesto para cadastro, login e simulação OAuth de consumidor em sandbox emitindo `web_consumer`);
  - Implementar assinatura/validação anti-*Open-Redirect* de `origin` + `invite` (`ark_origin_ctx`) e páginas `/entrar`, `/cadastro`, `/recuperar-acesso` (`OBS-38`) e `/auth/callback`.
- **Testes obrigatórios (`tests/stage2b/04-auth-origin-and-open-redirect.test.ts`):**
  - Cadastro e-mail e fluxo Google OAuth preservam `origin` + `invite` e convergem `1:1` para `public.accounts (person_ref)` sem criar vínculo silencioso antes da confirmação expressa;
  - Tentativas de *Open Redirect* (`?origin=https://evil.test`, `//evil.test`) são rejeitadas e redirecionadas com segurança para entrada neutra;
  - Recuperação de conta Google-only respeita `OBS-38`.
- **Critério objetivo de aceite:** Nenhum vínculo criado apenas ao autenticar; retorno exato à igreja/convite validados; proteção anti-*Open-Redirect* 100% efetiva.

---

### Bloco `B5` — Experiência QR Code, Confirmação Expressa e Gerador/Controle de Convites (`SVG` / `PNG`)
- **Dependências resolvidas:** `DEP-12`, consolidação ponta a ponta de `DEP-03`/`DEP-04`.
- **Escopo de implementação:**
  - Instalar `qrcode` (+ `@types/qrcode`) em `package.json` (única dependência nova necessária);
  - Implementar `src/server/stage2b/qrGenerator.ts` (SVG vetorial + PNG `1024×1024 px` determinísticos locais, endereço imutável `https://<dominio>/i/<church_uuid>?c=<invite_code>`);
  - Implementar página `/i/[churchId]` (e `/convite/[inviteRef]`) com estados neutros, confirmação expressa explícita (`Fluxo 6A`), chamada a `accept_church_invite`, fallback manual (`Fluxo 6B` via `/igrejas/[slug]`), e painel de gestão de QR/convites (pausa/reativação/rotação/download/compartilhamento) acessível ao gestor autorizado quando `verified` (`D2B-07`, `D2B-09`) tanto no PWA quanto em `apps/admin-web/src/app/igreja`.
- **Testes obrigatórios (`tests/stage2b/05-qr-invite-e2e-and-security.test.ts`):**
  - Alterar `churches.slug` mantém QR `/i/<church_uuid>?c=...` válido (`D2B-04`);
  - Fechar tela sem confirmar cria `0` vínculos;
  - Manipulação de query (`?role=admin`, `?skipConfirm=1`) não concede cargos nem burla confirmação;
  - `SVG` e `PNG 1024×1024` gerados localmente para igreja `verified` após confirmação do gestor; `403` para igreja `pending` ou usuário sem permissão `14 elos`;
  - Rate limiting (`429 Retry-After`) ativo em downloads QR, resolução `/i/*` e aceite.
- **Critério objetivo de aceite:** Todos os 13 cenários da matriz [`04-MATRIZ-COMPORTAMENTO-QR-CODE.md`](../etapa-2b-especificacao/04-MATRIZ-COMPORTAMENTO-QR-CODE.md) cobertos e aprovados.

---

### Bloco `B6` — Paridade PWA de Consumo + Gestão da Própria Igreja e Service Worker Zero-Vazamento
- **Dependências resolvidas:** `DEP-07`, integração completa de `DEP-01` e `DEP-13`.
- **Escopo de implementação:**
  - Implementar `manifest.ts`, ícones oficiais, `offline.html`, `sw.js` estritamente whitelist (static-only / `NetworkOnly` para `/api/*`, auth, convites e gestão) e purge completo no logout;
  - Implementar páginas autenticadas no PWA: `/minha-conta` (seguir/deixar de seguir, troca de contexto `active` em tempo real `ADR-002`, pedidos de oração próprios e da igreja ativa) e `/igreja/[churchId]` (gestão da própria igreja no celular/web via `web_consumer` + `14 elos`, sem qualquer acesso soberano).
- **Testes obrigatórios (`tests/stage2b/06-pwa-cache-isolation-and-church-mgmt.test.ts`):**
  - Todas as APIs/páginas autenticadas retornam `Cache-Control: no-store`;
  - `sw.js` rejeita cacheamento de `/api/*`, `/auth/*`, `/i/*`, `/igreja/*`, `/minha-conta/*`;
  - Troca de contexto Igreja A → Igreja B + revogação imediata (`ADR-002`) bloqueia na requisição seguinte (`403`);
  - Gestor administra sua igreja no PWA e recebe `403` no Painel Soberano e em igrejas onde não possui cargo.
- **Critério objetivo de aceite:** Paridade `D2B-03` e proteção `Zero Vazamento` verificadas sem nenhum dado sensível em cache offline.

---

### Bloco `B7` — Hardening Final, Verificação Integrada, Regressão Completa e Relatório de Transição Externa
- **Escopo de implementação:**
  - Revisão final de escopo negativo (zero vídeo/Bunny, zero `ADR-004` contagens públicas, zero módulos B/C/E, zero exposição de `admin.<dominio>`);
  - Compilação (`tsc --noEmit`, `vite build`, `next typegen` para `apps/admin-web` e `apps/web-public`);
  - Execução completa da suíte `stage1` + `stage2` + `stage2b` + Deno runtime;
  - Documentação honesta de entrega (`entrega-etapa-2b/`) registrando limitações externas remanescentes (`LIM-01..LIM-06`) e checklist de transição para ambiente hospedado real antes da Etapa 3.
- **Critério objetivo de aceite final da Etapa 2B (em sandbox isolado):**
  - 100% dos blocos `B1`..`B7` verificados e verdes;
  - 0 alterações retroativas indevidas em `entrega-etapa-1/` ou `entrega-etapa-2/`;
  - 0 desvios contra `D2B-01..D2B-09`, `ADR-001 Rev.1`, `ADR-002 Rev.1`, `ADR-003` e `ADR-004`.

---

## 3. Fluxo de Aprovação Pós-Entrega Preparatória

1. **Auditoria independente** deste pacote em `docs/arca-ex/etapa-2b-preparacao/` contra o repositório real.
2. **Deliberação do fundador (`DEP-23`)** aprovando o início da implementação da Etapa 2B (e, no marco adequado para produção, definição de `DEP-22` domínio/DNS e `DEP-24` GoTrue capability).
3. Somente após aprovação formal será iniciado o **Bloco `B1`**.
