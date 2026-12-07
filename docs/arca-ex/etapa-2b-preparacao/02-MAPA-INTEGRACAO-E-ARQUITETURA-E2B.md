# Mapa de Integração e Arquitetura Técnica Proposta — Etapa 2B

**Status:** **ARQUITETURA PREPARATÓRIA — ZERO CÓDIGO IMPLEMENTADO**  
**Entregáveis Cobertos:** **Entregável 3** (Mapa de Integração) e **Entregável 4** (Arquitetura Técnica Proposta para a Etapa 2B)  
**Referências:** [`00-ESPECIFICACAO-ETAPA-2B.md`](../etapa-2b-especificacao/00-ESPECIFICACAO-ETAPA-2B.md) · [`01-MATRIZ-DEPENDENCIAS-E2B.md`](./01-MATRIZ-DEPENDENCIAS-E2B.md)

---

## Parte I — Entregável 3: Mapa de Integração (`Web/PWA` × `Expo` × `Painel Admin` × `Auth` × `RLS`)

### 1. Visão Sistêmica de Integração (Estrutura `1A`)

```
                       +---------------------------------------------------+
                       |      SUPABASE AUTH / GOTRUE (1:1 person_ref)      |
                       |   E-mail Verificado + Google OAuth + MFA (aal2)   |
                       +----------+-----------------------------+----------+
                                  |                             |
             capability:          |                             | capability:
             'web_consumer'       |                             | 'web_admin' (+ aal2)
             (ou 'mobile' na E3)  |                             |
                                  v                             v
+---------------------------------------+       +---------------------------------------+
|  SUPERFÍCIE PÚBLICA / PWA (Etapa 2B)  |       |  SUPERFÍCIE ADMIN (Etapa 2 + QR 2B)   |
|  Host: https://<dominio>              |       |  Host: https://admin.<dominio>        |
|  App:  apps/web-public (Next.js 16)   |       |  App:  apps/admin-web (Next.js 16)    |
|                                       |       |                                       |
|  • SSR SEO: /igrejas/[slug]           |       |  • /igreja (Gestão da Igreja, 14 Elos)|
|  • Convite QR: /i/[churchId]?c=...    |       |    + Módulo QR/Convite (só verified)  |
|  • Auth: /entrar, /cadastro, /auth/*  |       |  • /soberano (Gospel X, EXIGE aal2 +   |
|  • PWA Instalável + SW (NetworkOnly p/|       |    web_admin + is_sovereign_admin())    |
|    dados autenticados)                |       |  • robots: noindex + Disallow: /      |
|  • Consumo + Gestão da PRÓPRIA igreja |       |  • ZERO Service Worker público        |
|    no PWA (paridade D2B-03 / D2B-05)  |       +-------------------+-------------------+
|  • /soberano/* -> BLOQUEADO (403/404) |                           |
+-------------------+-------------------+                           |
                    |                                               |
                    |        +------------------------------+       |
                    |        |  CAMADA DE REGRAS COMPART.   |       |
                    +------->|  • _shared/security.ts       |<------+
                             |  • server/shared/churchMgmt  |
                             |  • server/stage2b/invitesQr  |
                             +--------------+---------------+
                                            |
                    SET LOCAL ROLE          |  Todas as operações autenticadas
                    authenticated +         |  passam context church + auth.uid()
                    auth.uid() real         |
                                            v
+---------------------------------------------------------------------------------------+
|                        POSTGRESQL / RLS EM TEMPO REAL (Etapas 1 + 2 + 2B)             |
|                                                                                       |
|  • Projeção Pública Segura: public_churches_directory_view / sitemap_view / contents  |
|  • 14 Elos em Tempo Real: authorize_14_links(...) + has_active_church_membership(...) |
|  • RPCs Soberanas (000900/001000): bloqueiam capability <> 'web_admin' ou aal <> aal2 |
|  • RPCs de Vínculo (001100): accept_church_invite (D2B-07/08/09) + request_membership |
|  • Auditoria Imutável: security_audit_logs + essential_notifications                  |
+-------------------------------------------+-------------------------------------------+
                                            ^
                                            |  Mesmo Postgres/RPCs/14 Elos (Etapa 3)
                                            |  capability: 'mobile' | aud: 'arka_mobile'
                             +--------------+---------------+
                             |   APP NATIVO EXPO (Etapa 3)  |
                             |   Universal/App Links:       |
                             |   /igrejas/*, /i/*, /convite/*|
                             |   (NUNCA admin.<dominio>)    |
                             +------------------------------+
```

### 2. Matriz de Fluxos Cruzados Entre Camadas

| Origem → Destino | Mecanismo de Integração | Regra de Segurança / RLS Aplicada | O que Nunca Pode Cruzar |
|---|---|---|---|
| **Google / Visitante (`anon`) → `apps/web-public`** | Server Component SSR (`ROLE anon` / projeção pública estrita) | Lê apenas `public_churches_directory_view` (`verified` e `pending`) e `church_contents` publicados de igrejas não rejeitadas/deletadas | Nunca lê `accounts`, `churches.founder_account_id`, `church_memberships`, `prayer_requests`, `follows` ou métricas (`ADR-004`) |
| **QR Code físico → `apps/web-public` ou Expo (`E3`)** | URL imutável `/i/<church_uuid>?c=<invite_code>` (`D2B-04`) | Se App Expo (`E3`) instalado com Universal/App Link, abre tela de confirmação no app; senão abre SSR Web/PWA. Leitura anônima **nunca** grava vínculo | Nunca inclui `?role=`, token JWT ou parâmetros de autoaprovação; não aponta para `admin.<dominio>` |
| **Auth (`/entrar`, `/cadastro`, OAuth) → Retorno** | Cookie `HttpOnly` assinado + query `origin` + `invite` validados contra DB | Valida `origin` como slug/UUID existente e não-rejeitado; converge 1:1 `auth.users ↔ public.accounts (person_ref)` (`OBS-38`); emite `web_consumer` | Nunca redireciona para host externo (*Open Redirect*); nunca cria vínculo silenciosamente durante login/callback |
| **Confirmação Expressa PWA/Expo → PostgreSQL** | `POST /api/invites/accept` → `accept_church_invite(...)` (`ROLE authenticated`) | Exige as **5 condições cumulativas (`D2B-07/09`)** e regras `D2B-08` (`8A`); grava vínculo `'active'` básico + origem; **zero** linhas em `membership_role_assignments` | Nunca reativa `'blocked'`, `'removed_by_church'` ou `'rejected'`; nunca sobrescreve vínculos de outras igrejas (`ADR-002`) |
| **Gestor Autorizado no PWA (`web_consumer`) → Gestão da Igreja** | Handler compartilhado (`churchManagementHandlers`) + `p_context_church_id` | Valida `capability = 'web_consumer'` + `auth.uid()` + `has_active_church_membership` + `authorize_14_links` em tempo real; libera gestão de QR apenas se `verified` (`D2B-07`) | Nunca aceita `churchId` sem checar 14 elos no Postgres; nunca acessa `/api/sovereign/*` (`403`) |
| **Painel Soberano (`admin.<dominio>`) → PostgreSQL** | `apps/admin-web` + `/api/sovereign/*` (`web_admin` + `aal2`) | Exige `capability = 'web_admin'` + `aal = 'aal2'` + `is_sovereign_admin()` no gateway **e** dentro das RPCs `000900`/`001000` | Nunca compartilha Service Worker ou sessão pública de `<dominio>`; nunca responde para `web_consumer` ou `mobile` |

---

## Parte II — Entregável 4: Arquitetura Técnica Proposta para a Etapa 2B

### 1. Organização Estrutural no Monorepo (Sem Alterar Etapas 1 e 2)

```text
arca-ex/
├── apps/
│   ├── admin-web/                         # PRESERVADO (Etapa 2 · https://admin.<dominio>)
│   │   └── (futura aba QR no Painel da Igreja apenas após Etapa 2B aprovada)
│   └── web-public/                        # NOVO NA ETAPA 2B (https://<dominio>)
│       ├── next.config.ts                 # poweredByHeader: false, headers no-store em APIs/auth
│       ├── package.json                   # @arka-ex/web-public (Next 16 App Router)
│       ├── public/
│       │   ├── sw.js                      # Service Worker estrito (static-only / NetworkOnly dados)
│       │   ├── offline.html               # Fallback offline neutro sem PII
│       │   └── icons/                     # Ícones PWA oficiais (192, 512, maskable)
│       └── src/
│           ├── middleware.ts              # Bloqueia /soberano*, /admin*, injeta X-Robots-Tag dinâmico
│           ├── lib/
│           │   ├── seo.ts                 # generateMetadata helpers + JSON-LD Schema.org/Church
│           │   ├── originState.ts         # Validação anti-Open-Redirect de origin + invite
│           │   └── pwaClient.ts           # Registro SW + purge completo de cache/estado no logout
│           └── app/
│               ├── layout.tsx             # Shell público + PWA meta/manifest link
│               ├── page.tsx               # Entrada institucional pública ARKA EX
│               ├── manifest.ts            # Web App Manifest (start_url '/', standalone)
│               ├── sitemap.ts             # Exclusivo verification_status = 'verified'
│               ├── robots.ts              # NUNCA bloqueia /igrejas/*; bloqueia /api,/auth,/i,/convite
│               ├── igrejas/[slug]/
│               │   └── page.tsx           # SSR público D2B-02 (verified/pending banner/404 rejected)
│               ├── i/[churchId]/
│               │   └── page.tsx           # Convite imutável por church_uuid + ?c=invite_code (D2B-04)
│               ├── convite/[inviteRef]/
│               │   └── page.tsx           # Alias amigável se usado para redirecionar/resolver ao church_uuid
│               ├── (auth)/
│               │   ├── entrar/page.tsx    # Login preservando origin + invite
│               │   ├── cadastro/page.tsx  # Cadastro e-mail/Google preservando origin + invite
│               │   ├── recuperar-acesso/  # Aciona Edge auth-recovery (OBS-38)
│               │   └── auth/callback/     # Valida retorno e reconduz à confirmação ou igreja
│               ├── igreja/[churchId]/     # Gestão da própria igreja via PWA (14 elos + QR verified)
│               ├── minha-conta/           # Contexto ativo, orações, seguir igrejas (D2B-03)
│               └── api/[...path]/route.ts # Delega para router Stage 2B
├── src/server/
│   ├── shared/                            # Extração limpa compartilhada entre E2 e E2B
│   │   └── churchManagementHandlers.ts    # Lógica 14 elos da igreja (+ QR/convites na 2B)
│   ├── stage2/                            # PRESERVADO (Adaptador isolado & Router Admin E2)
│   └── stage2b/                           # NOVO NA ETAPA 2B
│       ├── router.ts                      # Rotas públicas/consumidor/QR + gestão igreja (sem soberano)
│       ├── publicQueries.ts               # Consultas sob ROLE anon em views endurecidas
│       ├── authConsumerAdapter.ts         # Ponte GoTrue (prod) / extensão isolada (PGlite sandbox)
│       └── qrGenerator.ts                 # Geração local determinística SVG + PNG 1024x1024
└── supabase/
    ├── functions/_shared/security.ts      # Estendido p/ suportar 'web_consumer' mantendo 'mobile'->403
    └── migrations/
        ├── 20261206000100..001000         # PRESERVADOS SEM ALTERAÇÃO RETROATIVA
        └── 20261206001100_stage2b_public_seo_invites_qr.sql  # ÚNICA MIGRAÇÃO ADITIVA DA E2B
```

### 2. Decisões Arquiteturais Estruturantes da Etapa 2B

1. **Isolamento por Host e Origem (`Estrutura 1A`):**
   - `https://<dominio>` roda `apps/web-public` com Service Worker restrito, SSR público e gestão institucional autorizada da própria igreja no PWA (`D2B-03`/`D2B-05`).
   - `https://admin.<dominio>` roda `apps/admin-web` sem Service Worker público, com `robots: noindex, nofollow` + `Disallow: /`, hospedando o Painel Soberano (`web_admin` + `aal2`) e acesso administrativo dedicado.
   - Em desenvolvimento local no sandbox (`server.ts` na porta `3000`), os contratos de API e SSR permanecem testáveis via Web-Standard `Request -> Response` e Vitest + `PGlite` sem quebrar o preview existente nem mentir sobre `next start` multi-host.

2. **Modelo de Autenticação Dual Honesto (Sandbox `PGlite` × Produção GoTrue):**
   - Enquanto `getStage2RuntimeConfig().mode === 'isolated_pglite'`, o backend **continua declarando explicitamente `isolated_pglite` (`productionAuthReady: false`)** e estende o adaptador isolado apenas para permitir testes locais de contas consumidoras (`web_consumer`), cadastro e simulação OAuth mantendo `trg_auth_users_sync_account` real.
   - A arquitetura de produção define explicitamente que o login/cadastro/OAuth real em `apps/web-public` será atendido pelo **Supabase GoTrue** (`email + Google`), com a decisão (`DEP-24`) entre *Custom Access Token Hook* ou BFF de sessão antes do go-live.

3. **Camada SQL Aditiva (Zero Quebra das 20 Tabelas Base):**
   - `000100..001000` permanecem intocados.
   - A migração aditiva `20261206001100_*` corrige o filtro/exposição pública de `churches`, `public_churches_directory_view` e `church_contents`, adiciona `public_churches_sitemap_view`, `public.church_invites`, campos de rastreamento em `public.church_memberships`, trava de slugs reservados e as RPCs `accept_church_invite`, `request_church_membership` e gestão de convites (`create_or_get_church_invite`, `set_church_invite_status`, `rotate_church_invite`).

4. **Blindagem de Dados e `ADR-004` em Todas as Camadas:**
   - Nenhuma query SSR ou JSON público faz `COUNT(*)` de membros, seguidores ou confirmações de QR (`ADR-004`).
   - `accept_church_invite` grava origem para auditoria administrativa interna (`security_audit_logs` + `church_memberships.membership_source`), sem jamais exibir contadores de conversão ou adesão pública no painel da igreja ou na página pública.
   - O SSR público consulta exclusivamente `ROLE anon` (nunca `service_role` para renderizar páginas públicas), garantindo defesa em profundidade diretamente no PostgreSQL caso algum campo seja requisitado indevidamente.

5. **Estratégia PWA Zero-Vazamento:**
   - Manifesto PWA (`display: 'standalone'`, `start_url: '/'`) configurado somente em `apps/web-public`.
   - Service Worker utiliza estratégia **whitelist estrita**: somente assets estáticos imutáveis (`/icons/*`, `/_next/static/*`, `/offline.html`) entram em `Cache Storage`. Qualquer requisição para `/api/*`, páginas autenticadas (`/minha-conta`, `/igreja/*`), fluxos de auth (`/entrar`, `/cadastro`, `/auth/*`) e convites (`/i/*`, `/convite/*`) utiliza `NetworkOnly` sem armazenamento local, complementado por limpeza integral de `caches` e estado em memória ao sair da conta.

6. **Compatibilidade Prospectiva com Expo (`Etapa 3`):**
   - As rotas públicas (`/igrejas/[slug]`) e de convite (`/i/[churchId]?c=[inviteCode]`) seguem contratos idempotentes e independentes de `slug` (`D2B-04`), permitindo que na Etapa 3 o app Expo abra exatamente o mesmo `church_uuid` e `invite_code`, apresente a mesma confirmação expressa e chame a mesma RPC PostgreSQL `accept_church_invite`.
