# Especificação Funcional e Arquitetural — Etapa 2B: Web Pública / PWA / SEO / QR Code por Igreja

**Status:** **ESPECIFICAÇÃO PROPOSTA PARA AUDITORIA E DECISÃO DO FUNDADOR — NÃO INICIADA (ZERO CÓDIGO IMPLEMENTADO)**  
**Data:** 07/12/2026  
**Base de Governança:** [`ADR-001 Rev.1`](../adrs/ADR-001-REV1-D01-tres-portas-entrada-v1.md) (`D-01 Rev.1`), [`ADR-002`](../adrs/ADR-002-D02-troca-contexto-institucional-rls.md), [`ADR-003`](../adrs/ADR-003-D03-moderacao-denuncias-v1.md), [`ADR-004`](../adrs/ADR-004-D04-contagens-e-metricas-v1.md), [`07-ARQUITETURA-ENXUTA-ARCA-EX.md`](../07-ARQUITETURA-ENXUTA-ARCA-EX.md) e [`08-PLANO-CONSTRUCAO-ETAPAS.md`](../08-PLANO-CONSTRUCAO-ETAPAS.md).  
**Preservação:** As Etapas 1 e 2 já construídas em ambiente isolado (`PGlite`) permanecem intactas e **não são alteradas retroativamente**. Nenhuma linha de código de produção da Etapa 2B, Etapa 3 ou Etapa 4 foi iniciada.

> **Legenda de Classificação Obrigatória Aplicada neste Pacote:**  
> - **`[Decisão Consolidada]`**: já aprovada formalmente pelo fundador em Portão 0 / `D-01 Rev.1` / `ADR-001..004` e imutável sem nova decisão expressa.  
> - **`[Proposta]`**: desenho funcional/técnico recomendado pela engenharia sobre as decisões consolidadas, sujeito à aprovação da Etapa 2B.  
> - **`[Alternativa]`**: opção aberta que depende de escolha expressa do fundador antes da codificação.  
> - **`[Risco]`**: vulnerabilidade potencial, impacto operacional ou acoplamento que requer mitigação explícita.  
> - **`[Pendência]`**: ponto em aberto bloqueante (ou pré-requisito cruzado) registrado em [`05-REGISTRO-DECISOES-PENDENTES-E2B.md`](./05-REGISTRO-DECISOES-PENDENTES-E2B.md).

---

## 0. Índice do Pacote Documental da Etapa 2B

| Documento | Conteúdo |
|---|---|
| [`00-ESPECIFICACAO-ETAPA-2B.md`](./00-ESPECIFICACAO-ETAPA-2B.md) | Documento principal: domínio, indexação, PWA/auth, QR Code, arquitetura, segurança, testes, critérios de conclusão e riscos |
| [`01-FLUXOGRAMAS-ENTRADA-IGREJA.md`](./01-FLUXOGRAMAS-ENTRADA-IGREJA.md) | Fluxogramas detalhados dos 7 caminhos obrigatórios de entrada e retorno à igreja de origem |
| [`02-MATRIZ-PERMISSOES-WEB-PWA.md`](./02-MATRIZ-PERMISSOES-WEB-PWA.md) | Matriz completa de permissões por perfil/capability, PWA vs Expo vs Admin e fronteira estrita de dados |
| [`03-MATRIZ-ESTADOS-PUBLICACAO-IGREJAS.md`](./03-MATRIZ-ESTADOS-PUBLICACAO-IGREJAS.md) | Matriz de estados (`verified`, `pending`, `rejected`, `deleted_at`) × HTTP × SEO/Google × `sitemap` × QR |
| [`04-MATRIZ-COMPORTAMENTO-QR-CODE.md`](./04-MATRIZ-COMPORTAMENTO-QR-CODE.md) | Matriz de comportamento do QR Code individual, downloads (`PNG`/`SVG`), slug antigo, desativação e permissões |
| [`05-REGISTRO-DECISOES-PENDENTES-E2B.md`](./05-REGISTRO-DECISOES-PENDENTES-E2B.md) | Registro consolidado das decisões pendentes (`D2B-01` a `D2B-06`) com alternativas e recomendações para votação |

---

## 1. Domínio Canônico e Endereços Públicos

- **`[Decisão Consolidada]`** O ARKA EX operará com três portas integradas (`App Expo`, `Navegador Web/PWA` com páginas públicas indexáveis de igrejas e `QR Code` exclusivo por igreja), sem registrar ou escolher unilateralmente um domínio nesta especificação.
- **`[Pendência · D2B-01]`** A escolha e o registro do domínio canônico oficial pertencem exclusivamente ao fundador antes do deploy público e da emissão de QR Codes impressos permanentes.

### 1.1 Alternativas de Estrutura de Domínio e URLs

| Opção | Estrutura de Endereços | Impacto SEO, Segurança, Cookies e Universal/App Links | Classificação |
|---|---|---|---|
| **Alternativa 1A (Recomendada pela Engenharia)** | **Domínio único canônico + subdomínio administrativo opcional:**<br>• Páginas públicas/PWA: `https://<dominio>/igrejas/<slug>` (e atalho de QR/ID `https://<dominio>/i/<church_id>`)<br>• Auth consumidor: `https://<dominio>/entrar?origin=<slug>`<br>• Painel Admin/Soberano: `https://admin.<dominio>/...` (ou rota `/admin/*` isolada em origem separada) | **Prós:** Autoridade SEO concentrada no domínio raiz; único arquivo `/.well-known/apple-app-site-association` (iOS) e `/.well-known/assetlinks.json` (Android) para Universal/App Links do App Expo; separação física de cookies/origem quando o Admin fica em `admin.<dominio>`.<br>**Contras:** Exige configuração de DNS para dois hosts se `admin.` for separado. | **`[Alternativa]` / `[Proposta Recomendada]`** |
| **Alternativa 1B** | **Domínio único compartilhado por path (`/igrejas/<slug>` + `/admin/*` no mesmo host):**<br>• Tudo no mesmo domínio raiz | **Prós:** Apenas 1 certificado e 1 domínio DNS.<br>**Contras:** Compartilha a mesma origem (`Origin`) entre páginas públicas SEO/PWA de usuário final e painel administrativo/soberano, aumentando superfície de exposição em caso de falha de cache Service Worker ou XSS. | **`[Alternativa]`** |
| **Alternativa 1C** | **Subdomínio por superfície (`igrejas.<dominio>/<slug>`, `pwa.<dominio>`, `admin.<dominio>`)** | **Prós:** Isolamento forte de origem.<br>**Contras:** Dilui sinais SEO fora do domínio raiz e exige múltiplas entradas em Universal Links / App Links (`Expo`) + tratamento de redirecionamento cross-subdomain pós-auth. | **`[Alternativa]`** |

### 1.2 Política de Slugs, Identificadores e Integração Futura com Expo (Etapa 3)

- **`[Proposta]` Endereço legível + fallback por ID imutável:**
  - URL canônica pública para SEO e compartilhamento humano: `/igrejas/[slug]` (ex.: `/igrejas/igreja-esperanca-sp`), servindo `rel="canonical"` único no HTML.
  - **`[Risco]` Quebra de QR Code por alteração de `slug`:** no schema atual (`20261206000300`), `public.churches.slug` é `UNIQUE`, mas não há tabela histórica de redirecionamento nem trava impedindo edição de `slug`. Se uma igreja imprimir banners/placas com QR Code contendo o `slug` antigo e depois renomear o `slug`, o QR físico quebraria (`404`).
  - **`[Alternativa · D2B-04]`** Para eliminar quebra de QR Codes impressos, decidir entre:
    - **(A — Recomendada):** O QR Code codifica rota canônica imutável baseada em UUID (`/i/<church_uuid>`) que resolve SSR `301`/`302` para `/igrejas/<slug-atual>` (ou `/igrejas/<slug>` com histórico `church_slug_redirects`);
    - **(B):** `slug` passa a ser imutável após verificação/emissão do primeiro QR;
    - **(C):** Tabela `church_slug_redirects` mantendo histórico de slugs antigos com `301` para o `slug` vigente.
- **`[Proposta]` Reserva de slugs de sistema:** impedir criação de `slug` reservado (`admin`, `soberano`, `igreja`, `igrejas`, `api`, `auth`, `entrar`, `cadastro`, `sitemap`, `manifest`, `well-known`, `static`, `app`, `qr`, `i`).
- **`[Proposta]` Compatibilidade Universal Links / App Links (`Etapa 3 Expo`):**
  - Ao reservar os caminhos `/igrejas/*` e `/i/*` em `/.well-known/apple-app-site-association` e `/.well-known/assetlinks.json`, quem já tiver o App Expo (Etapa 3) instalado ao escanear o QR Code ou clicar em um link poderá abrir diretamente a tela da igreja no app nativo; quem não tiver o app abre instantaneamente a página Web/PWA no navegador sem erro nem bloqueio.
  - Rotas administrativas (`/admin/*`, `/soberano/*`) **nunca** entram nos manifestos de Universal/App Links do App Expo.

---

## 2. Publicação e Indexação das Igrejas (`pending` vs `verified` vs `rejected` vs `deleted_at`)

- **`[Risco]` Lacuna herdada do schema atual (`000700`/`000800`):** hoje a view `public.public_churches_directory_view` e a policy `churches_read_public` filtram apenas `deleted_at IS NULL`, sem distinguir `verification_status` (`pending`, `verified`, `rejected`). Expor igrejas `rejected` ou permitir indexação indiscriminada de cadastros `pending` sem revisão pode causar abuso de SEO/spam ou confusão pública antes da checagem institucional.
- **`[Pendência · D2B-02]`** O fundador deve definir a política oficial para `verification_status = 'pending'`. Nenhuma escolha definitiva é inventada aqui; apresentam-se as alternativas com recomendação fundamentada.

### 2.1 Alternativas de Política para `verification_status`

| Opção | `verified` | `pending` | `rejected` / `deleted_at IS NOT NULL` | Fundamentação | Classificação |
|---|---|---|---|---|---|
| **Opção 2A (Recomendada)** | Página pública `200`, **indexável** no Google e incluída no `sitemap.xml`; QR Code ativo. | Página pública acessível por **link direto e QR Code** (`200`) **COM banner discreto "Cadastro em verificação institucional"** e meta **`noindex, nofollow`**, **FORA do `sitemap.xml`**. | **Não pública e não indexável** (`404`/`410`), fora do `sitemap.xml`; QR Code exibe aviso neutro de página indisponível. | Equilibra agilidade (a igreja recém-cadastrada já consegue testar sua página/QR enquanto aguarda análise soberana) com proteção de reputação e anti-spam no Google (apenas igrejas verificadas entram no `sitemap.xml` e busca orgânica). | **`[Alternativa]` / `[Proposta Recomendada]`** |
| **Opção 2B (Restrita)** | Página pública `200`, **indexável** e no `sitemap.xml`; QR Code ativo. | Página **não pública (`404`)**, **sem** indexação, **sem** QR Code público ativo até aprovação soberana. | **Não pública (`404`/`410`)**, fora do `sitemap.xml`. | Máxima segurança editorial contra perfis falsos antes da verificação soberana, porém impede a igreja de usar página/QR imediatamente após cadastro. | **`[Alternativa]`** |
| **Opção 2C (Aberta — Não Recomendada)** | Pública e indexável. | Pública e **indexável** no Google + `sitemap.xml` mesmo antes da verificação. | Não pública (`404`). | **Risco elevado** de páginas falsas, homônimas ou spam serem indexadas no Google em nome do ARKA EX antes de análise no Painel Soberano (`OBS-10`/verificação). | **`[Alternativa]` / `[Risco Alto]`** |

### 2.2 O que PODE vs NÃO PODE Ser Indexado no Google

- **PODE ser indexado (quando elegível pela política aprovada):**
  - `/igrejas/[slug]`: nome público, denominação, bio institucional, logo/capa públicos, endereço público/cidade/UF, programação/horários (`service_schedules`), contatos públicos oficiais (`public_contacts`), links oficiais (`official_links`), comunicados/avisos/fotos publicados em `church_contents` (`is_published = true AND deleted_at IS NULL`) e indicação neutra se aceita solicitações de vínculo (`accepting_memberships` booleano, sem números).
  - `/sitemap.xml` e `/robots.txt`.
- **NUNCA pode ser público nem indexado (`noindex` + bloqueio `robots.txt` + proteção server-side):**
  - Rotas de login, cadastro, recuperação de senha (`/entrar`, `/cadastro`, `/recuperar-acesso`, `/auth/callback`);
  - Qualquer rota administrativa ou soberana (`/admin/*`, `/igreja/*`, `/soberano/*`);
  - Qualquer dado de `accounts`, `public_profiles` privados, lista de membros (`church_memberships`), `prayer_requests` / `prayer_responses` (mesmo `church_shared`!), `moderation_reports`, dados financeiros ou **contagens públicas** (`ADR-004`).
- **Páginas desativadas (`deleted_at IS NOT NULL`) ou rejeitadas (`rejected`):**
  - Removidas imediatamente do `sitemap.xml`;
  - Retornam HTTP `404` (ou `410 Gone` se removida definitivamente) com header `X-Robots-Tag: noindex, nofollow`, sem vazar motivo interno da rejeição ou dados da moderação (`ADR-003`).

---

## 3. Experiência Web/PWA Após Autenticação e Separação PWA vs Expo

- **`[Decisão Consolidada]`** O PWA **nunca substitui** o aplicativo nativo Expo em Android/iOS (`ADR-001 Rev.1`), mas fornece porta de entrada Web instalável, descoberta orgânica e continuidade autenticada com preservação da igreja de origem.
- **`[Decisão Consolidada]`** Toda operação autenticada respeita **14 elos**, **RLS em tempo real (`ADR-002`)**, **zero métricas/contagens (`ADR-004`)**, **zero dado financeiro/administrativo no fluxo de consumidor** e **aprovação manual de vínculo (`OBS-02`/`OBS-26`)**.

### 3.1 O que Visitantes Não Autenticados Podem Fazer (`Estado Visitante`)

1. Acessar `/igrejas/[slug]` diretamente (via Google, link compartilhado ou QR Code).
2. Visualizar **exclusivamente a projeção pública** da igreja (identidade visual, bio, programação, contatos públicos, links oficiais e comunicados públicos `church_contents` text/notice/photo/gallery).
3. Instalar o PWA pelo navegador (banner/prompt padrão do navegador quando disponível).
4. Alternar entre *"Abrir no App Expo"* (quando o App Expo existir na Etapa 3) ou *"Entrar / Criar conta"* preservando `origin_church` para retornar à igreja após autenticar.
5. **Restrição absoluta:** visitante não envia pedido de oração, não segue, não solicita vínculo, não denuncia, não acessa área privada de membros e não grava registro no banco antes de autenticar (`OBS-17`, `OBS-18`, `OBS-36`).

### 3.2 Alternativas para Usuários Autenticados no Navegador / PWA (`[Pendência · D2B-03]`)

| Opção | Capacidades Autenticadas no PWA | Encaminhamento ao App Expo (Etapa 3) | Prós e Contras | Classificação |
|---|---|---|---|---|
| **Opção 3A (Recomendada — Núcleo de Entrada + Vínculo + Acompanhamento Básico no PWA)** | Pós-login/cadastro, redireciona a `/igrejas/[slug]` permitindo no próprio PWA:<br>• **Seguir / Deixar de seguir** a igreja (`follows`, sem contagem);<br>• **Solicitar vínculo manual** (`request_church_membership` → `pending`) ou visualizar status do vínculo na igreja de origem;<br>• **Trocar contexto** entre igrejas onde já tem vínculo `active` (`ADR-002`);<br>• **Enviar Pedido de Oração** apenas quando tiver vínculo `active` na igreja selecionada;<br>• **Baixar App Expo** para experiência completa. | Recursos nativos completos de comunidade, busca avançada, Meu Espaço Artístico, push nativo Expo, experiência contínua de feed e futura Etapa 4 (`Vídeos Curtos` se permanecer só no Expo). | **Prós:** Quem chegou pelo QR Code da igreja ou Google consegue concluir o cadastro, solicitar o vínculo e até pedir oração **sem abandono por fricção** antes de instalar o app nativo, enquanto o App Expo mantém valor nativo superior.<br>**Contras:** Exige endpoints públicos autenticados com capability separada (`web_consumer`) na Etapa 2B. | **`[Alternativa]` / `[Proposta Recomendada]`** |
| **Opção 3B (Mínima — Somente Auth + Redirect + Solicitação de Vínculo / Baixar App)** | Pós-login, redireciona à página da igreja permitindo apenas **solicitar vínculo (`pending`) / seguir** e exibe CTA principal para continuar no **App Expo** (ou aviso caso app ainda esteja na E3). | Praticamente toda interação autenticada (oração, notificações, vitrine, artista, denúncia) fica exclusivamente no App Expo. | **Prós:** Superfície mínima na 2B; zero duplicação de telas da E3 no navegador.<br>**Contras:** Usuário que abriu via QR Code no navegador só solicita vínculo e não consegue usar recursos básicos pelo PWA até baixar o app na loja. | **`[Alternativa]`** |
| **Opção 3C (Paridade Ampla no PWA)** | Espelha quase toda a Etapa 3 dentro do navegador PWA (incluindo busca completa, artistas, notificações, denúncias e oração). | Expo fica apenas como wrapper/alternativa móvel. | **Risco:** Infla escopo da Etapa 2B, posterga entrega e aproxima o PWA de substituir o App Expo (o que enfraquece a trava `Hub §11` / `ADR-001 Rev.1`). | **`[Alternativa]` / `[Não Recomendada]`** |

### 3.3 Separação Estrita de Capabilities (`web_consumer` vs `web_admin` vs `mobile`)

- **`[Proposta Arquitetural · Pendência D2B-05]`** Atualmente `supabase/functions/_shared/security.ts` define `ClientCapability = 'mobile' | 'web_admin'`. Para autenticar usuários finais no navegador/PWA sem jamais abrir brecha para rotas administrativas:
  - Definir terceira capability explícita: **`'web_consumer'`** com audience dedicada **`'arka_web_consumer'`**.
  - **Regra fail-closed:** tokens `'web_consumer'` e `'mobile'` recebem **`403 Forbidden`** em **qualquer** rota `/api/admin/*`, `/api/sovereign/*`, `/api/financial/*`, `/soberano/*` ou RPC administrativa (`verify_church_institution`, `review_artist_qualification`, `decide_church_membership`).
  - Todas as mutações do usuário final no PWA passam pelo PostgreSQL com **`ROLE authenticated`**, `auth.uid()` derivado do servidor, **14 elos** e validação em tempo real (`ADR-002`: `has_active_church_membership` + `authorize_14_links`).
  - Se um usuário que também é administrador de igreja quiser acessar o Painel Institucional Web, ele deve autenticar-se especificamente na superfície administrativa (`web_admin`, e `aal2` para Painel Soberano) — nunca elevando automaticamente uma sessão pública PWA para painel admin sem verificação explícita de capability.

---

## 4. Fluxos de Entrada por Igreja (Resumo)

Os fluxogramas ponta a ponta dos **7 cenários obrigatórios** estão detalhados em [`01-FLUXOGRAMAS-ENTRADA-IGREJA.md`](./01-FLUXOGRAMAS-ENTRADA-IGREJA.md):
1. **Chegada pelo Google** (descoberta orgânica → `/igrejas/[slug]`);
2. **Chegada pelo QR Code da igreja** (scan → `/i/[church_id]` ou `/igrejas/[slug]?src=qr` → identificação da igreja sem auto-vínculo);
3. **Usuário que já possui conta** (autenticação com preservação de `origin_church` → retorno à página da igreja);
4. **Usuário que precisa criar conta** (cadastro E-mail verificado ou Google OAuth convergindo 1:1 em `accounts.person_ref` → retorno à página da igreja);
5. **Conclusão do login e retorno à igreja de origem** (validação estrita contra *Open Redirect*, aceitando apenas destino interno `/igrejas/[slug]` existente);
6. **Solicitação de vínculo institucional e espera de aprovação manual** (`request_church_membership` cria `status = 'pending'`; nunca automático via QR; aguarda decisão manual no Painel da Igreja);
7. **Usuário com vínculo ativo em 1 ou mais igrejas** (validação em tempo real no PostgreSQL `ADR-002`; isolamento estrito entre Igreja A e Igreja B; bloqueio imediato pós-revogação).

---

## 5. QR Code Individual por Igreja

Todas as regras e casos de borda estão detalhados em [`04-MATRIZ-COMPORTAMENTO-QR-CODE.md`](./04-MATRIZ-COMPORTAMENTO-QR-CODE.md):
- **`[Decisão Consolidada]`** O QR Code é dinâmico por igreja, possui opções de **baixar** e **compartilhar** e direciona usuários existentes ou novos à igreja correspondente **sem conceder vínculo ou permissão automática**.
- **`[Proposta]` Geração dinâmica sem gravação desnecessária de binários:** gerada dinamicamente por biblioteca determinística server-side ou client-side verificada no Painel da Igreja (sem precisar armazenar arquivos de imagem estáticos no Storage e sem depender de serviços externos de terceiros).
- **`[Proposta]` Formatos de Download:**
  - **SVG** vetorial limpo (para impressão gráfica de alta resolução em banners, telões e folhetos);
  - **PNG** em alta resolução (ex.: `1024×1024 px` com margem *quiet zone* padronizada, pronto para compartilhamento rápido e WhatsApp/redes).
- **`[Proposta]` Compartilhamento:** cópia de link canônico oficial e integração `Web Share API` (com fallback copiar link) no Painel da Igreja.
- **`[Proposta]` Identificação Segura & Anti-Quebra:** uso recomendado do endereço imutável por ID (`/i/<church_uuid>` redirecionando para `/igrejas/<slug>`) ou tabela de redirecionamento de slugs (`D2B-04`), evitando que troca de nome/slug quebre QR Codes impressos, **sem** incluir tokens secretos, convites assinados ou parâmetros que forcem aprovação de vínculo.
- **`[Proposta]` Permissão no Painel Institucional:** disponibilizado na aba/seção institucional da igreja para usuários autorizados via `authorize_14_links('church_admin', p_church_id, NULL, NULL, 'churches', 'manage_church', 'read', 'institutional_admin', 'church', 'church')` (ou permissão específica de divulgação caso criada na Etapa 2B), nunca acessível para contas sem vínculo administrativo ativo.

---

## 6. Arquitetura Técnica, Dados e Segurança (Sem Código)

### 6.1 Renderização SSR, Metadados SEO e Sitemap

- **`[Proposta]` Stack Alinhada ao Projeto (`Next.js 16 App Router` em `apps/admin-web/` ou app Web dedicado sob arquitetura Next.js):**
  - Rota SSR dinâmica `/igrejas/[slug]/page.tsx` utilizando **Server Components** com busca direta em projeção pública estrita (`public.public_churches_directory_view` + filtro de `verification_status` conforme decisão `D2B-02`), nunca expondo tokens de `service_role` ao cliente.
  - `generateMetadata()` dinâmico gerando `<title>`, `<meta name="description">`, `<link rel="canonical">`, `OpenGraph` (`og:title`, `og:description`, `og:image` com logo/capa públicos), `Twitter Card`, `robots` dinâmico (`index,follow` vs `noindex,nofollow`) e dados estruturados **JSON-LD (`Church` / `Organization` Schema.org)** estritamente públicos (zero e-mail/telefone pessoal de membros, zero contagens públicas `ADR-004`).
  - `sitemap.ts` (ou `/sitemap.xml` Route Handler) consultando apenas slugs elegíveis (`deleted_at IS NULL` + `verification_status` aprovado em `D2B-02`) com paginação/limite seguro se crescer, além de `robots.txt` bloqueando `/api/*`, `/admin/*`, `/soberano/*`, `/entrar`, `/cadastro`.

### 6.2 PWA, Manifest e Segurança de Cache (`Service Worker`)

- **`[Proposta]` Web App Manifest (`/manifest.webmanifest`):** nome, `short_name`, ícones oficiais, `display: 'standalone'`, `start_url: '/'` (ou entrada pública segura — nunca `/soberano` ou `/admin`), `scope: '/'`, `theme_color` e `background_color`.
- **`[Proposta]` Política Estrita de Cache Offline PWA (Regra Zero Vazamento):**
  - **Permitido cachear (`CacheFirst` / `StaleWhileRevalidate` controlado):** apenas assets estáticos imutáveis (`/_next/static/*`, fontes, ícones do app, fallback offline genérico).
  - **Opcional / Curto TTL (`NetworkFirst`):** HTML/dados estritamente públicos de `/igrejas/[slug]` apenas para exibição offline de página já visitada (sem incluir estado pessoal/autenticado no mesmo HTML cacheado!).
  - **ESTRITAMENTE PROIBIDO CACHEAR NO SERVICE WORKER (`NetworkOnly` + `Cache-Control: no-store`):**
    - `/api/*` autenticado (qualquer rota de sessão, vínculo, oração, perfil privado, admin ou soberano);
    - `/admin/*`, `/soberano/*`, `/igreja/*`, `/entrar`, `/auth/*`;
    - Qualquer payload contendo PII privado (`accounts`), pedidos de oração (`prayer_requests`), auditoria (`security_audit_logs`) ou dados financeiros;
    - No logout, o cliente PWA **deve obrigatoriamente** limpar estado em memória e caches dinâmicos de sessão no navegador (`Governança §8`).

### 6.3 Banco de Dados, RLS, Proteção de Dados Privados e Rate Limiting

- **Projeção Pública Segura (`Elo 11` + `ADR-004`):**
  - Criar/ajustar view explícita na Etapa 2B (ex.: `public.public_church_page_view`) garantindo em SQL que colunas sensíveis nunca entrem na projeção (`founder_account_id`, `verified_by_account_id`, lista de membros, orações, denúncias, e zero contadores agregados públicos).
  - Revisar grants de `public.churches` e `public.church_contents` caso `D2B-02` restrinja acesso `anon` a igrejas `pending`/`rejected`.
- **Anti-Open-Redirect na Preservação de Origem:**
  - O parâmetro `origin_church` (ou `redirectTo`) passado para login/cadastro deve aceitar **exclusivamente** um `slug` validado contra `public.churches` (ou UUID válido existente) e reconstruir o path internamente (`/igrejas/${validatedSlug}`) — **nunca** redirecionar para URLs arbitrárias enviadas na querystring (`https://evil.com`, `//evil.com`).
- **Rate Limiting (`Governança §9.3` — Extensão Coerente para 2B):**
  - Aplicar rate limit por IP/sessão em endpoints públicos de resolução (`/i/[id]`, APIs de página pública se expostas, geração/download de QR se server-side) e manter as políticas ativas em `/auth/*` (`auth_login`, `auth_signup`, `auth_recovery` — `429 Retry-After`) e mutações autenticadas do consumidor.
- **Cabeçalhos de Segurança HTTP:**
  - `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN` (ou `frame-ancestors 'self'`).

---

## 7. Organização da Etapa 2B (Planejamento Sem Execução)

### 7.1 Escopo Funcional da Futura Etapa 2B
1. Página pública individual SSR `/igrejas/[slug]` + resolução resiliente `/i/[church_id]`.
2. Metadados dinâmicos SEO (`OpenGraph`, `canonical`, `JSON-LD`, `robots` dinâmico), `sitemap.xml` e `robots.txt`.
3. Manifesto Web App + registro seguro de PWA instalável (com cache zero-PII).
4. Fluxo de cadastro/login preservando igreja de origem e redirecionamento validado pós-auth + núcleo autenticado definido em `D2B-03`.
5. Gerador dinâmico de QR Code no Painel da Igreja com download em **SVG** e **PNG**, compartilhamento de endereço e auditoria de leitura/emissão sem auto-vínculo.

### 7.2 Arquitetura, Componentes e Módulos Previstos (Apenas Especificação)
- **Camada SQL Aditiva (Etapa 2B):** view/função pública de igreja aderente a `D2B-02`, opcionalmente histórico de slugs (`D2B-04`), sem alterar as 20 tabelas núcleo nem antecipar tabelas da Etapa 4 (`videos*`).
- **Camada Next.js Pública/PWA (`apps/admin-web` ou workspace Web unificado):**
  - `app/igrejas/[slug]/page.tsx` (SSR público + SEO + banner de verificação conforme `D2B-02` + CTAs para Entrar / PWA / App Expo);
  - `app/i/[churchId]/route.ts` (redirect seguro para `/igrejas/[slug]`);
  - `app/sitemap.ts` e `app/robots.ts`;
  - `app/manifest.ts` + Service Worker restrito (assets estáticos apenas);
  - `app/entrar/page.tsx` e `app/cadastro/page.tsx` com preservação segura de `origin_church`;
  - Módulo no Painel da Igreja (`ChurchQrCodeCard`) consumindo endpoint/gerador de QR Code com exportação SVG/PNG.

### 7.3 Dependências da Etapa 1 e Etapa 2
- **Da Etapa 1:** schema de `churches`, `accounts` (convergência 1:1 Google/E-mail `OBS-38`), `follows`, `church_memberships` (`request_church_membership`), `church_contents` (não-vídeo), `authorize_14_links`, `ADR-002` (RLS em tempo real), `ADR-004` (zero contagens públicas) e `security.ts` (extensão para `web_consumer`).
- **Da Etapa 2:** Painel Institucional da Igreja onde ficará disponível a geração/download/compartilhamento do QR Code e controle de edição de bio/horários/contatos/links públicos e `accepting_memberships` (respeitando a transição do adaptador `isolated_pglite` para GoTrue real antes da implantação pública em produção).

### 7.4 Relação Futura com a Etapa 3 (Expo) e Etapa 4 (`D-05`)
- **Etapa 3 (Expo):** reutiliza os mesmos endpoints/RPCs de `follows`, `church_memberships`, `prayer_requests` e adiciona Universal Links / App Links apontando para `/igrejas/*` e `/i/*` definidos nesta Etapa 2B.
- **Etapa 4 (`D-05` + `PF-01`):** **`[Pendência · D2B-06]`** permanece bloqueada até o Portão Pré-Mídia; quando decidida, `D-05 (PD-03)` definirá explicitamente se vídeos publicados de igrejas aparecerão também em `/igrejas/[slug]` ou apenas no App Expo.

### 7.5 Plano de Testes Previstos para a Futura Etapa 2B
1. **Testes Funcionais e de Navegação:**
   - Renderização SSR de `/igrejas/[slug]` com metadados completos e HTML válido sem JavaScript;
   - Geração dinâmica de `sitemap.xml` e `robots.txt` coerentes com `D2B-02`;
   - Fluxo de login/cadastro preservando `origin_church` e retornando à igreja após auth;
   - Download SVG e PNG válidos do QR Code e redirecionamento `/i/[id] → /igrejas/[slug]`.
2. **Testes de Segurança e Privacidade (Bloqueantes):**
   - Inspeção estática e de resposta HTTP comprovando **zero** vazamento de `accounts`, e-mails/telefones privados, `church_memberships`, `prayer_requests`, dados financeiros, dados administrativos ou contagens públicas (`ADR-004`);
   - Bloqueio `403` para token `web_consumer` em qualquer rota `web_admin` ou `sovereign`;
   - Bloqueio contra *Open Redirect* em `origin_church` (`https://externo` rejeitado);
   - Garantia de que ler/acessar via QR Code nunca cria linha `active` em `church_memberships` nem concede cargo (`OBS-02`/`OBS-26`);
   - Revogação em tempo real (`ADR-002`) bloqueando sessão PWA imediatamente após remoção de vínculo/cargo;
   - Auditoria de Service Worker comprovando `no-store`/não-cache em rotas autenticadas/privadas;
   - Verificação negativa confirmando ausência de vídeo/Bunny/VAST/IA/Analytics/PF-03.

### 7.6 Critérios Objetivos de Conclusão da Futura Etapa 2B
1. 100% das decisões `D2B-01` a `D2B-05` aprovadas previamente pelo fundador e documentadas antes do código.
2. Páginas públicas `/igrejas/[slug]`, metadados SEO, `sitemap.xml`, manifest PWA e QR Code (PNG/SVG + compartilhamento) funcionando com zero exposição de dados privados, financeiros, administrativos ou contagens públicas.
3. Todos os 7 fluxos de entrada operando ponta a ponta no ambiente validado, preservando igreja de origem pós-autenticação e aprovação estritamente manual de vínculo.
4. Suíte automatizada da Etapa 2B + regressão integral das Etapas 1 e 2 100% aprovadas, sem antecipação da Etapa 3 (Expo) ou Etapa 4 (vídeos).

### 7.7 Riscos e Limitações Declaradas
- **`[Risco]`** Preview isolado do AI Studio (`server.ts` Express+Vite na porta `3000`) não executa `next start` standalone nem SSL/DNS público real; SEO real no Googlebot e Universal Links (`AASA`/`assetlinks.json`) dependem obrigatoriamente do ambiente hospedado de implantação externa com domínio público HTTPS válido.
- **`[Risco]`** Publicação real da Etapa 2B em produção aberta exige conclusão prévia da adaptação de produção pendente na Etapa 2 (substituição do adaptador `isolated_pglite_local_auth` pelo Supabase Auth/GoTrue e MFA reais).
- **`[Risco]`** Alteração de `slug` sem estratégia definida (`D2B-04`) invalida QRs já impressos em papel/banners.
