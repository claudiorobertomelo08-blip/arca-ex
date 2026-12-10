# ARKA EX — Planejamento Técnico da Etapa 3 (Aplicativo Nativo Expo Android/iOS)

**Status:** **ETAPA 3 INICIADA NO AMBIENTE ISOLADO (Planejamento técnico + fundação/contratos isolados sem infraestrutura externa)**  
**Base Sincronizada Preservada:** Etapa 2B consolidada e sincronizada no commit **`ac6bbdbd89e5b1d9e8c5a47cefe91d02763bb7d2`** (`B1`..`B7` intactos).  
**Origem Canônica Temporária de QR Codes Preservada:** **`https://arkaex.com.br`** (com proteção HTTPS/Host spoofing).  
**Referências Oficiais:** [`03-ESCOPO-V1-CATEGORIA-A.md`](../03-ESCOPO-V1-CATEGORIA-A.md) · [`07-ARQUITETURA-ENXUTA-ARCA-EX.md`](../07-ARQUITETURA-ENXUTA-ARCA-EX.md) · [`08-PLANO-CONSTRUCAO-ETAPAS.md`](../08-PLANO-CONSTRUCAO-ETAPAS.md) · [`ADR-001 Rev.1`](../adrs/ADR-001-REV1-D01-tres-portas-entrada-v1.md) · [`ADR-002 Rev.1`](../adrs/ADR-002-REV1-D02-vinculo-automatico-convite-rls.md) · [`ADR-003`](../adrs/ADR-003-D03-moderacao-denuncias-v1.md) · [`ADR-004`](../adrs/ADR-004-D04-contagens-e-metricas-v1.md).

---

## 1. Arquitetura e Estrutura do Aplicativo Expo (`apps/mobile/`)

O aplicativo oficial de usuário final e visitante para Android e iOS será estruturado nativamente em **React Native / Expo** (`apps/mobile/`), **sem uso de WebView em substituição ao app nativo** (`ADR-001 Rev.1`) e com separação física total do painel web administrativo (`apps/admin-web/`) e da superfície pública web (`apps/web-public/`).

```text
apps/mobile/
├── app.config.ts                # Config Expo (scheme 'arkaex', Universal/App Links arkaex.com.br, zero billing/ad SDKs)
└── src/
    ├── types/stage3.ts          # Contratos fortemente tipados Expo <-> Backend (reaproveitando stage2b.ts + stage3.ts)
    ├── core/
    │   ├── deepLinkParser.ts    # Parser estrito Universal/App Links + QR (#c=...) + origem preservada https://arkaex.com.br
    │   ├── ephemeralCache.ts    # Cache efêmero em memória sem PII privado/financeiro/segredos + purge total no logout
    │   └── mobileClient.ts      # Cliente HTTP Bearer ('mobile') + header 'x-church-context' (ADR-002) + 403/429 handling
    └── screens/
        └── blueprint.ts         # Mapa de navegação e máquinas de estado de telas (Visitante, Fiel, Artista, Gestor)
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
| **Autenticação Consumidor & `OBS-38`** | `POST /api/auth/consumer/*` + `ARKA_CONSUMER_AUTH_MODE` (`supabase_gotrue` em produção / `isolated_pglite` apenas em sandbox) | Convergência `1:1` para `accounts.person_ref` (E-mail + Google OAuth PKCE sem senha paralela em conta Google) |
| **Universal / App Links (`/.well-known/*`)** | `/.well-known/apple-app-site-association` e `/.well-known/assetlinks.json` (`apps/web-public`) | Já preparados em `404` seguro até provisionamento dos IDs iOS/Android; cobrem `/igrejas/*`, `/i/*`, `/convite/*` e excluem `/admin/*`, `/soberano/*`, `/api/*` |
| **Isolamento Soberano e Financeiro (`403`)** | `/api/sovereign/*`, `/api/admin/*`, `/api/financial/*` | Rejeição obrigatória `403 FORBIDDEN_CAPABILITY` para qualquer token `'mobile'` |

### Extensões Aditivas Exclusivas da Etapa 3 (`src/server/stage3/`)
Para os requisitos novos da Etapa 3 previstos no escopo oficial (sem reabrir ou modificar `src/server/stage2b/`):
1. **Busca Interna Determinística (`GET /api/stage3/search`):** filtros `Tudo` (`all`), `Músicas` (`musicas`), `Pregações` (`pregacoes`) e `Igrejas` (`igrejas`); **bloqueio explícito do filtro `"Orações"` (`OBS-20`)**; retorno restrito a igrejas `verified` e vitrines públicas de artistas ativos (`deleted_at IS NULL`), zero contagens `ADR-004`, zero PII privada de `accounts`, e bloqueio de busca de vídeos antes da Etapa 4.
2. **Solicitação Manual de Vínculo (`POST /api/stage3/churches/:churchId/membership-requests`):** para entrada orgânica via busca sem QR Code, acionando `public.request_church_membership(...)` (`status = 'pending'`).
3. **Seguir Artistas (`POST/DELETE /api/stage3/follows/artists/:artistId`):** complemento a `public.follows (target_type = 'artist')` respeitando `ADR-004` (booleano próprio apenas).
4. **Meu Espaço Artístico Não-Vídeo (`GET/PUT /api/stage3/artist-space`, `POST/DELETE /api/stage3/artist-space/portfolio`, `POST /api/stage3/artist-space/qualification`, `GET /api/stage3/artists/:artistId`):** vitrine e portfólio (`photo`, `release`, `declarative_discography`, `external_link` — bloqueando vídeo com `403`), trava `OBS-10` bloqueando autopromoção de `operational_tier` / `verification_status` (`403`) e zero métricas `ADR-004`.
5. **Bloqueio Pessoal (`GET/POST/DELETE /api/stage3/blocks`) e Denúncias Não-Vídeo (`GET/POST /api/stage3/reports`, `ADR-003`):** alvos restritos a `account`, `public_profile`, `church`, `artist_profile`, `church_content`, `artist_portfolio_item` (rejeitando `video`/`comment` com `403` antes da E4), zero auto-remoção (`auto_removed = false`), sigilo absoluto do denunciante e Rate Limit Fase 2C (`429`).
6. **Central de Notificações Essenciais (`GET/PATCH /api/stage3/notifications`):** leitura e `opted_out` / `read_at` para eventos `membership_decided` e `prayer_response_received` (zero eventos de vídeo antes da E4).

---

## 3. Autenticação, Contexto Institucional e Cadeia dos 14 Elos

- **Identidade de Sessão (`Governança §8`):** JWT validado via `assertRouteCapability(claims, 'mobile' | 'mobile_or_web_consumer')` exigindo `capability = 'mobile'` e `aud = 'arka_mobile'` (emissão real via Supabase GoTrue em produção; proibido fallback silencioso para PGlite).
- **Contexto Institucional em Tempo Real (`ADR-002`):** toda operação vinculada a uma igreja envia `x-church-context: <church_uuid>`. O backend executa via `db.asAuthenticatedRls(claims, ...)` checagem síncrona em `public.has_active_church_membership(...)` e `public.authorize_14_links(...)` derivando `auth.uid()` no servidor. Se o vínculo ou cargo for revogado, o próximo request do app falha imediatamente com `403` e o `MobileSessionManager` limpa o contexto ativo localmente.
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

| Categoria | Itens Construíveis e Testáveis Agora no Ambiente Isolado | Itens Dependentes de Infraestrutura / Validação Externa |
| :--- | :--- | :--- |
| **Código & Contratos** | Blueprint Expo (`apps/mobile/`), parser de Deep Links/QR (`https://arkaex.com.br`), `EphemeralMobileCache` c/ wipe de logout, `ArkaMobileClient` (`mobile` + `x-church-context`), tipos `stage3.ts`, handlers `src/server/stage3/` (Busca, Artista `OBS-10`, Bloqueios, Denúncias `ADR-003`, Vínculo Manual, Notificações, Rate Limit Fase 2C) | Compilação nativa iOS/Android (`EAS Build`, Xcode/Gradle), testes em emulador/aparelho físico |
| **Banco & Auth** | Suíte Vitest + `PGlite` (`tests/stage3/01-stage3-expo-contracts-and-isolation.test.ts` — 5/5 testes locais em ambiente isolado) exercitando os 14 elos, RLS real, `OBS-03`, `OBS-10`, `OBS-20`, `ADR-002/003/004` e paridade `mobile` | Supabase Cloud (`db push`), Supabase GoTrue + Google OAuth PKCE em mobile, tokens APNs/FCM reais |
| **Universal / App Links** | Contratos de rota `/.well-known/*` e validação unitária de parser/filters em `app.config.ts` | Assinatura de certificado Android (`SHA-256`) + Team/Bundle ID Apple (`ARKA_STAGE3_*`) em domínio HTTPS público |

> **Fronteira de Sincronização e Ambiente:** Os arquivos e testes da Etapa 3 descritos acima foram construídos e validados exclusivamente neste **ambiente isolado de desenvolvimento** (ainda não sincronizados para o GitHub oficial, sem `EAS Build`, sem emulador nativo iOS/Android, sem deploy e sem conexão ao Supabase Cloud). A Etapa 2B (`B1`..`B7`) sincronizada no commit `ac6bbdbd89e5b1d9e8c5a47cefe91d02763bb7d2` e a origem temporária `https://arkaex.com.br` permanecem integralmente preservadas.

---

## 6. Critérios de Aceite da Etapa 3

1. **Paridade e Bloqueio Soberano:** App (`capability: 'mobile'`) gere igreja própria se autorizado nos 14 elos (`200/201`) e recebe `403` em `/api/sovereign/*`, `/api/admin/*`, `/api/financial/*` e igrejas sem vínculo/cargo.
2. **Contexto `ADR-002` e Oração (`OBS-03`):** troca Igreja A ↔ Igreja B isola dados no PostgreSQL em tempo real; revogação bloqueia imediatamente (`403`); pedido de oração sem vínculo `active` é rejeitado (`403`).
3. **Busca Determinística (`OBS-20`):** filtros restritos a `Tudo/Músicas/Pregações/Igrejas`; `"Orações"` bloqueado; zero métricas `ADR-004` e zero PII privado.
4. **Meu Espaço Artístico (`OBS-10`):** portfólio estritamente não-vídeo (`video` → `403`), tentativa de alterar `operational_tier`/`verification_status` bloqueada (`403`), zero métricas.
5. **QR & Confirmação Expressa:** leitura de `https://arkaex.com.br/i/<uuid>#c=<code>` não cria vínculo ao abrir o app; exige confirmação expressa; downgrade HTTP / `admin.` / query spoofing rejeitados.
6. **Bloqueios, Denúncias (`ADR-003`), Notificações & Cache:** denúncias rejeitam vídeo antes da E4, preservam sigilo do denunciante e nunca auto-removem; cache móvel rejeita segredos/PII financeiro/convite e zera integralmente no logout; Rate Limit Fase 2C retorna `429 Retry-After`.
