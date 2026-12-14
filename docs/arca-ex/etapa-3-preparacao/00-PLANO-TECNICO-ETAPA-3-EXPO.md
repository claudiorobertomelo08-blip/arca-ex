# ARKA EX — Planejamento Técnico da Etapa 3 (Aplicativo Nativo Expo Android/iOS)

**Status:** **ETAPA 3 SINCRONIZADA ATÉ O COMMIT `1919410bbd9f39c73b89dfaf28fb9e843b7c6870` (Hardening de proxy/CSRF e base Expo prontos; exigência de allowlist não vazia em `ARKA_TRUST_PROXY=true` e atualização documental desta rodada aguardam sincronização externa no GitHub; build `.apk` interno `preview` aguarda login direto do fundador na Expo em ambiente com EAS CLI)**
**Histórico de Commits Sincronizados no GitHub Oficial:** Etapa 2B **`ac6bbdbd89e5b1d9e8c5a47cefe91d02763bb7d2`** (`B1`..`B7` preservados integralmente); Etapa 3 **`0a42a433453ace0c4ee68798e588fe85aaad1e76`**, **`ff08d004e1b4249db632c99151216eb75bf695b8`**, **`5ca747394a3587bb6c9d445047eec62ed74a460b`** e **`1919410bbd9f39c73b89dfaf28fb9e843b7c6870`**.
**Origem Canônica Temporária de QR Codes Preservada:** **`https://arkaex.com.br`** (com proteção HTTPS/Host spoofing).
**Referências Oficiais:** [`03-ESCOPO-V1-CATEGORIA-A.md`](../03-ESCOPO-V1-CATEGORIA-A.md) · [`07-ARQUITETURA-ENXUTA-ARCA-EX.md`](../07-ARQUITETURA-ENXUTA-ARCA-EX.md) · [`08-PLANO-CONSTRUCAO-ETAPAS.md`](../08-PLANO-CONSTRUCAO-ETAPAS.md) · [`01-GUIA-HOMOLOGACAO-ANDROID-EXPO.md`](./01-GUIA-HOMOLOGACAO-ANDROID-EXPO.md) · [`ADR-001 Rev.1`](../adrs/ADR-001-REV1-D01-tres-portas-entrada-v1.md) · [`ADR-002 Rev.1`](../adrs/ADR-002-REV1-D02-vinculo-automatico-convite-rls.md) · [`ADR-003`](../adrs/ADR-003-D03-moderacao-denuncias-v1.md) · [`ADR-004`](../adrs/ADR-004-D04-contagens-e-metricas-v1.md).

---

## 1. Arquitetura e Estrutura do Aplicativo Expo (`apps/mobile/`)

O aplicativo oficial de usuário final e visitante para Android e iOS será estruturado nativamente em **React Native / Expo** (`apps/mobile/`), **sem uso de WebView em substituição ao app nativo** (`ADR-001 Rev.1`) e com separação física total do painel web administrativo (`apps/admin-web/`) e da superfície pública web (`apps/web-public/`).

```text
apps/mobile/
├── index.ts                     # Ponto de entrada oficial Expo (`registerRootComponent(App)`)
├── app.config.ts                # Config Expo SDK 52 (br.com.arkaex.app, Camera sem RECORD_AUDIO, Notifications, SecureStore, App Links arkaex.com.br)
├── eas.json                     # Perfis internos Android APK (development e preview; zero publicação em loja)
├── package.json                 # Dependências Expo/RN estritamente pré-mídia (inclui expo-asset; zero vídeo, ads, cobrança ou IA)
├── tsconfig.json                # Typecheck estrito integral de App.tsx, index.ts e todas as 9 telas sem exclusões
├── App.tsx                      # Shell nativo, restauração de sessão SecureStore, listener Linking e navegação 4 abas
└── src/
    ├── theme/tokens.ts          # Tokens visuais oficiais ARKA EX e ergonomia touch (48dp)
    ├── components/              # Primitivas de toque (UiPrimitives.tsx) + barra inferior (BottomTabBar.tsx)
    ├── core/
    │   ├── deepLinkParser.ts    # Parser estrito Universal/App Links + QR (#c=...) + origem preservada https://arkaex.com.br
    │   ├── ephemeralCache.ts    # Cache efêmero em memória sem PII privado/financeiro/segredos + purge total no logout
    │   ├── mobileClient.ts      # Cliente HTTP Bearer ('mobile') + Auth, Perfil/LGPD, Igreja, 14 Elos, QR SVG, Artista e Segurança
    │   ├── permissions.ts       # Permissões nativas de câmera e notificações
    │   └── sessionStorage.ts    # Persistência isolada via expo-secure-store + fallback volátil + bloqueio de segredo QR (#c=)
    └── screens/                 # 9 telas nativas completas (Explorar, Igreja c/ horários/contatos/links, Artista, Auth, Scanner QR, Minha Igreja, Gestão 14 Elos/QR, Espaço Artístico c/ remoção, Conta/Segurança/LGPD) + blueprint.ts
```

### Princípios Arquiteturais Inegociáveis na Etapa 3
- **100% Pré-Mídia (`Portão Pré-Mídia D-05 + PF-01` preservado):** zero player HLS, zero Bunny Stream, zero upload de vídeo e zero tabelas `videos`/`video_comments`/`video_likes`/`saved_video_refs`.
- **Zero Métricas e Zero Contagens Públicas (`ADR-004`):** nenhuma tela, cache ou resposta JSON exibe contagem de seguidores, curtidas, visualizações ou "métricas básicas" de igreja/artista.
- **Zero Financeiro, Zero IA Externa, Zero B/C/E:** sem SDKs de cobrança/anúncios (`VAST`), sem `@google/genai`, sem `GX Orbital`, sem `Observador PF-03` e sem acesso administrativo soberano (`403 Forbidden`).

---

## 2. Reaproveitamento Integral dos Contratos da Etapa 2B

O App Expo (`capability = 'mobile'`) consome **diretamente sem alteração retroativa** os contratos construídos e testados na Etapa 2B:

| Domínio | Contrato Reaproveitado da Etapa 2B | Comportamento no Expo (`capability = 'mobile'`) |
| :--- | :--- | :--- |
| **Gestão Institucional (`D2B-03`/`D2B-05`)** | `GET/PATCH/POST /api/churches/:churchId/*` (`churchManagementHandlers.ts`) | Gestor autorizado (`14 elos` + `x-church-context`) administra dados públicos, membros, cargos/ministérios/unidades, avisos não-vídeo, orações e QR Codes da própria igreja |
| **Hub do Fiel & Contexto `ADR-002`** | `GET /api/consumer/account-hub`, `POST/DELETE /api/consumer/follows`, `POST /api/consumer/churches/:churchId/prayers`, `POST /api/consumer/churches/:churchId/leave` | Lista vínculos, troca igreja ativa com checagem em tempo real no Postgres, envia orações (`OBS-03` vínculo `active` obrigatório) e encerra vínculo (`ended_by_user`) |
| **Convites QR & Confirmação Expressa** | `POST /api/invites/resolve`, `POST /api/invites/accept`, `POST /api/churches/:churchId/invites/*`, `POST /api/churches/:churchId/invites/qr` | Leitura de `/i/<church_uuid>#c=<code>`, resolução neutra e aceite exclusivamente mediante tela explícita de confirmação (`expressConfirmed: true`), zero vínculo silencioso e zero cargos automáticos |
| **Autenticação Consumidor & `OBS-38`** | `POST /api/auth/consumer/*` (`clientChannel: 'mobile'`) + `ARKA_CONSUMER_AUTH_MODE` | Emissão de Bearer JWT (`capability = 'mobile'`, `aud = 'arka_mobile'`), convergência `1:1` para `accounts.person_ref` (E-mail + Google OAuth PKCE sem senha paralela em conta Google) |
| **Universal / App Links (`/.well-known/*`)** | `/.well-known/apple-app-site-association` e `/.well-known/assetlinks.json` (`apps/web-public`) | Já preparados em `404` seguro até provisionamento dos IDs iOS/Android; cobrem `/igrejas/*`, `/i/*`, `/convite/*` e excluem `/admin/*`, `/soberano/*`, `/api/*` |
| **Isolamento Soberano e Financeiro (`403`)** | `/api/sovereign/*`, `/api/admin/*`, `/api/financial/*` | Rejeição obrigatória `403 FORBIDDEN_CAPABILITY` para qualquer token `'mobile'` |

### Extensões Aditivas Exclusivas da Etapa 3 (`src/server/stage3/`)
Para os requisitos novos da Etapa 3 previstos no escopo oficial (sem reabrir ou modificar `src/server/stage2b/`):
1. **Busca Interna Determinística (`GET /api/stage3/search`):** filtros `Tudo` (`all`), `Músicas` (`musicas`), `Pregações` (`pregacoes`) e `Igrejas` (`igrejas`); **bloqueio explícito do filtro `"Orações"` (`OBS-20`)**; retorno restrito a igrejas `verified` e vitrines públicas de artistas ativos (`deleted_at IS NULL`), zero contagens `ADR-004`, zero PII privada de `accounts`, e bloqueio de busca de vídeos antes da Etapa 4.
2. **Página Pública da Igreja & Solicitação Manual (`GET /api/stage3/churches/:slugOrId`, `POST /api/stage3/churches/:churchId/membership-requests`):** exibição apenas de igrejas `verified` e avisos não-vídeo, mais solicitação orgânica via busca (`status = 'pending'`).
3. **Minha Conta, Perfil & Encerramento LGPD (`GET/PUT /api/stage3/account/profile`, `POST /api/stage3/account/close`):** edição de perfil opcional público e encerramento definitivo LGPD (`OBS-24`).
4. **Seguir Artistas (`POST/DELETE /api/stage3/follows/artists/:artistId`):** complemento a `public.follows (target_type = 'artist')` respeitando `ADR-004` (booleano próprio apenas).
5. **Meu Espaço Artístico Não-Vídeo (`GET/PUT /api/stage3/artist-space`, `POST /api/stage3/artist-space/portfolio`, `DELETE /api/stage3/artist-space/portfolio/:itemId`, `POST /api/stage3/artist-space/qualification`, `GET /api/stage3/artists/:artistId`):** vitrine, contato profissional declarativo e portfólio (`photo`, `release`, `declarative_discography`, `external_link` — bloqueando vídeo com `403`), soft delete próprio sob RLS, trava `OBS-10` bloqueando autopromoção de `operational_tier` / `verification_status` (`403`) e zero métricas `ADR-004`.
6. **Bloqueio Pessoal (`GET/POST/DELETE /api/stage3/blocks`) e Denúncias Não-Vídeo (`GET/POST /api/stage3/reports`, `ADR-003`):** alvos restritos a `account`, `public_profile`, `church`, `artist_profile`, `church_content`, `artist_portfolio_item` (rejeitando `video`/`comment` com `403` antes da E4), zero auto-remoção (`auto_removed = false`), sigilo absoluto do denunciante e Rate Limit Fase 2C (`429`).
7. **Central de Notificações Essenciais (`GET/PATCH /api/stage3/notifications`):** leitura e `opted_out` / `read_at` para eventos `membership_decided` e `prayer_response_received` (zero eventos de vídeo antes da E4).
8. **Integração em Runtime HTTP, Confiança em Proxy e Proteção CSRF (`server.ts`, `src/server/shared/requestSecurity.ts`, `apps/web-public/src/app/api/[...path]/route.ts`, `apps/web-public/src/middleware.ts`):** ambos os adaptadores roteiam `/api/stage3/*` via `handleStage3MobileRequest` com cabeçalhos `no-referrer` / `no-store` / `noindex, nofollow` e proteção CSRF fail-closed em mutações com cookie (`POST`, `PATCH`, `PUT`, `DELETE`) mesmo quando `Origin` está ausente ou `Origin: null` (além de `credentials: 'omit'` no `ArkaMobileClient`). A confiança em cabeçalhos encaminhados permanece **`ARKA_TRUST_PROXY="false"` por padrão**; caso habilitada (`"true"`), o servidor exige obrigatoriamente uma allowlist não vazia em `ARKA_TRUSTED_HOSTS` (falhando fechado com erro de inicialização/`503` caso ausente) e requer que o proxy reverso de borda remova/sobrescreva quaisquer `X-Forwarded-Host`, `X-Forwarded-Proto` e `Forwarded` enviados pelo cliente antes de encaminhar ao upstream.

---

## 3. Autenticação, Contexto Institucional e Cadeia dos 14 Elos

- **Identidade de Sessão (`Governança §8`):** JWT validado via `assertRouteCapability(claims, 'mobile' | 'mobile_or_web_consumer')` exigindo `capability = 'mobile'` e `aud = 'arka_mobile'` (emissão real via Supabase GoTrue em produção; proibido fallback silencioso para PGlite).
- **Contexto Institucional em Tempo Real (`ADR-002`):** toda operação vinculada a uma igreja envia `x-church-context: <church_uuid>`. O backend executa via `db.asAuthenticatedRls(claims, ...)` checagem síncrona em `public.has_active_church_membership(...)` e `public.authorize_14_links(...)` derivando `auth.uid()` no servidor. Se o vínculo ou cargo for revogado, o próximo request do app falha imediatamente com `403` e o `ArkaMobileClient` limpa o contexto ativo localmente.
- **Privacidade & Cache Offline (`Governança §8`):** cache local no app armazena exclusivamente projeções não sensíveis com TTL curto e executa **expurgo integral síncrono no logout**, jamais persistindo códigos de convite (`#c=`), tokens financeiros, dados `pastoral_only` ou e-mails/telefones privados.

---

## 4. Convites QR e Universal Links / App Links

- **Origem Canônica Preservada:** **`https://arkaex.com.br`** (`https://arkaex.com.br/i/<church_uuid>#c=<invite_code>` e `https://arkaex.com.br/igrejas/<slug>`), rejeitando downgrade `http://`, subdomínio `admin.arkaex.com.br`, domínios externos e parâmetros manipulados (`?role=`, `?skipConfirm=1`, `?c=`).
- **Fluxo Nativo Seguro:**
  1. Usuário lê QR Code ou toca em link `https://arkaex.com.br/i/<church_uuid>#c=<code>`.
  2. `deepLinkParser` extrai `churchId` + `rawCode` do fragmento `#c=` apenas em memória volátil (nunca grava em cache/logs).
  3. App chama `POST /api/invites/resolve` e exibe estado neutro; se `ok_valid`, exibe a igreja e botão explícito **"Confirmar vínculo com esta igreja"**.
  4. Visitante não autenticado é direcionado ao fluxo Login/Cadastro preservando `churchId` + código em memória volátil; somente após autenticação e toque expresso o app envia `POST /api/invites/accept` com `expressConfirmed: true` (0 vínculos antes da confirmação, 0 cargos automáticos).

---

## 5. Escopo Isolado Construível/Testável Agora vs Dependências Externas

| Categoria | Itens Construídos e Testados Agora no Ambiente Isolado | Itens Dependentes de Infraestrutura / Validação Externa |
| :--- | :--- | :--- |
| **Aplicativo Expo & Telas** | 9 telas React Native completas (`apps/mobile/src/screens/`), `index.ts` (`registerRootComponent`), `App.tsx`, `app.config.ts` (`br.com.arkaex.app`, `versionCode: 1`, `recordAudioAndroid: false`), `eas.json` (`preview` APK + `appVersionSource: local`), `package.json` (`expo-asset`), `sessionStorage.ts` (fallback + bloqueio `#c=`), `ArkaMobileClient` (`credentials: 'omit'`), `typecheck` integral sem exclusões e bundle Android Hermes validado via `expo export --platform android` | Autenticação direta do fundador na Expo (`eas-cli login`), vinculação inicial (`eas init` se necessário), compilação binária `.apk` via `EAS Build` (perfil `preview`) e homologação em aparelho físico Android |
| **Banco, Roteadores & Auth** | Suítes Vitest + `PGlite` (`tests/stage3/01`, `02`, `03` e `04`) + regressão Stage 2 + Stage 2B exercitando HTTP `server.ts`, catch-all `apps/web-public`, padrão `ARKA_TRUST_PROXY=false`, exigência obrigatória de allowlist não vazia (`ARKA_TRUSTED_HOSTS`) quando `true`, bloqueio CSRF sem `Origin` em mutações por cookie, Auth Mobile, Perfil/LGPD, Igreja Pública, Portfólio Delete, 14 elos, `OBS-03/10/20/24/38`, `ADR-002/003/004` e `SecureStore` indisponível | Supabase Cloud (`db push`), Supabase GoTrue + Google OAuth PKCE em mobile, tokens APNs/FCM reais |
| **Universal / App Links** | Contratos de rota `/.well-known/*` e validação unitária de parser/filters em `app.config.ts` (`https://arkaex.com.br`) | Assinatura de certificado Android (`SHA-256`) + Team/Bundle ID Apple (`ARKA_STAGE3_*`) em domínio HTTPS público |

> **Fronteira de Sincronização, EAS e Homologação:** O hardening anterior de proxy/CSRF e a preparação inicial para APK já estão sincronizados no GitHub oficial no commit **`1919410bbd9f39c73b89dfaf28fb9e843b7c6870`** (preservando os commits anteriores `5ca747394a3587bb6c9d445047eec62ed74a460b`, `ff08d004e1b4249db632c99151216eb75bf695b8`, `0a42a433453ace0c4ee68798e588fe85aaad1e76` e Etapa 2B `ac6bbdbd89e5b1d9e8c5a47cefe91d02763bb7d2`). As alterações **desta rodada** (exigência obrigatória de allowlist não vazia `ARKA_TRUSTED_HOSTS` quando `ARKA_TRUST_PROXY=true`, documentação da limpeza de cabeçalhos encaminhados no proxy de borda, testes específicos e atualização documental para `1919410`) foram validadas no ambiente isolado (sem `.git` nem `gh` CLI) e **aguardam sincronização externa para o GitHub oficial**. Além disso, verificou-se que **este container não possui `EAS CLI` instalado nem sessão autenticada da Expo (`EXPO_TOKEN` ausente e `~/.expo` sem autenticação)**; portanto, **nenhum `.apk` foi compilado aqui** — a compilação `preview` depende do login direto do fundador na Expo conforme [`01-GUIA-HOMOLOGACAO-ANDROID-EXPO.md`](./01-GUIA-HOMOLOGACAO-ANDROID-EXPO.md).

---

## 6. Critérios de Aceite da Etapa 3

1. **Paridade e Bloqueio Soberano:** App (`capability: 'mobile'`) gere igreja própria se autorizado nos 14 elos (`200/201`) e recebe `403` em `/api/sovereign/*`, `/api/admin/*`, `/api/financial/*` e igrejas sem vínculo/cargo.
2. **Contexto `ADR-002` e Oração (`OBS-03`):** troca Igreja A ↔ Igreja B isola dados no PostgreSQL em tempo real; revogação bloqueia imediatamente (`403`); pedido de oração sem vínculo `active` é rejeitado (`403`).
3. **Busca Determinística (`OBS-20`):** filtros restritos a `Tudo/Músicas/Pregações/Igrejas`; `"Orações"` bloqueado; zero métricas `ADR-004` e zero PII privado.
4. **Meu Espaço Artístico (`OBS-10`):** portfólio estritamente não-vídeo (`video` → `403`), tentativa de alterar `operational_tier`/`verification_status` bloqueada (`403`), zero métricas.
5. **QR & Confirmação Expressa:** leitura de `https://arkaex.com.br/i/<uuid>#c=<code>` não cria vínculo ao abrir o app; exige confirmação expressa; downgrade HTTP / `admin.` / query spoofing rejeitados.
6. **Bloqueios, Denúncias (`ADR-003`), Notificações & Cache:** denúncias rejeitam vídeo antes da E4, preservam sigilo do denunciante e nunca auto-removem; cache móvel rejeita segredos/PII financeiro/convite e zera integralmente no logout; Rate Limit Fase 2C retorna `429 Retry-After`.
