# Especificação Funcional e Arquitetural — Etapa 2B: Web Pública / PWA / SEO / QR Code por Igreja

**Status:** **ESPECIFICAÇÃO REVISADA (`ADR-002 Rev.1`) PARA AUDITORIA E DECISÃO DO FUNDADOR — NÃO INICIADA (ZERO CÓDIGO IMPLEMENTADO)**  
**Data:** 07/12/2026 *(Atualizada conforme decisão formal do fundador sobre vínculo automático por convite institucional)*  
**Base de Governança:** [`ADR-001 Rev.1`](../adrs/ADR-001-REV1-D01-tres-portas-entrada-v1.md) (`D-01 Rev.1`), [`ADR-002 Rev.1`](../adrs/ADR-002-REV1-D02-vinculo-automatico-convite-rls.md) *(preservando [`ADR-002` original](../adrs/ADR-002-D02-troca-contexto-institucional-rls.md))*, [`ADR-003`](../adrs/ADR-003-D03-moderacao-denuncias-v1.md), [`ADR-004`](../adrs/ADR-004-D04-contagens-e-metricas-v1.md), [`07-ARQUITETURA-ENXUTA-ARCA-EX.md`](../07-ARQUITETURA-ENXUTA-ARCA-EX.md) e [`08-PLANO-CONSTRUCAO-ETAPAS.md`](../08-PLANO-CONSTRUCAO-ETAPAS.md).  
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
| [`05-REGISTRO-DECISOES-PENDENTES-E2B.md`](./05-REGISTRO-DECISOES-PENDENTES-E2B.md) | Registro consolidado das decisões pendentes (`D2B-01` a `D2B-09`) com alternativas e recomendações para votação |

---

## 1. Domínio Canônico e Endereços Públicos (`D2B-01` — Estrutura `1A` Aprovada)

- **`[Decisão Consolidada · ADR-001 Rev.1]`** O ARKA EX operará com três portas integradas (`App Expo`, `Navegador Web/PWA` com páginas públicas indexáveis de igrejas e `QR Code` exclusivo por igreja).
- **`[Decisão Consolidada · D2B-01 Estrutura 1A]`** Fica formalmente aprovada a **Estrutura `1A`** de hosts e endereços:
  1. **Domínio raiz canônico (`https://<dominio>`):** concentra o portal Web Pública, PWA instalável, páginas públicas individuais de descoberta SEO das igrejas (`/igrejas/<slug>`), autenticação do consumidor (`/entrar`, `/cadastro`) e endereços institucionais de convite/QR (`/i/<church_uuid>` / `/convite/<ref>`);
  2. **Subdomínio administrativo separado (`https://admin.<dominio>`):** concentra o Painel Administrativo da Igreja e o Painel Soberano Gospel X em origem física isolada de cookies e Service Worker;
  3. **Separação estrita entre página pública SEO e endereço de convite institucional:** `/igrejas/<slug>` (descoberta orgânica/Google) é endereço distinto das rotas oficiais de convite/QR (`/i/...` ou `/convite/...`), permitindo distinguir no servidor descoberta pública sem convite (`pending` manual) vs ingresso autorizado por convite (`ADR-002 Rev.1`).
- **`[Pendência · D2B-01]`** Permanecem **expressamente em aberto** para decisão e ação exclusiva do fundador antes do deploy público e emissão de QRs impressos definitivos: **(a)** a escolha do **nome do domínio canônico oficial** e **(b)** o **registro e configuração DNS** do domínio (`<dominio>` e `admin.<dominio>`).

### 1.1 Estrutura Aprovada (`1A`) e Alternativas Históricas Avaliadas

| Opção | Estrutura de Endereços | Impacto SEO, Segurança, Cookies e Universal/App Links | Classificação |
|---|---|---|---|
| **Estrutura `1A` (Aprovada em `D2B-01`)** | **Domínio raiz canônico + subdomínio administrativo separado:**<br>• Páginas públicas/PWA (descoberta SEO): `https://<dominio>/igrejas/<slug>`<br>• Rota distinta de convite/QR Code institucional: `https://<dominio>/i/<church_id>` / `https://<dominio>/convite/<invite_ref>`<br>• Auth consumidor: `https://<dominio>/entrar?origin=<slug>&invite=<ref>`<br>• Painel Admin/Soberano: `https://admin.<dominio>/...` | Concentra autoridade SEO no domínio raiz; separa fisicamente origem/cookies/PWA do painel administrativo (`admin.<dominio>`); distingue claramente rota SEO pública (aprovação manual sem convite) da rota de convite institucional; simplifica Universal/App Links (`/.well-known/*`). | **`[Decisão Consolidada · D2B-01]`** *(nome e registro DNS do domínio pendentes para o fundador)* |
| *Alternativa 1B (Histórica — Não escolhida)* | Domínio único compartilhado por path (`/igrejas/<slug>` + `/admin/*` no mesmo host) | Menor número de hosts DNS, porém mistura origem (`Origin`) entre superfície pública PWA e painel admin/soberano. | **`[Histórico — Superada pela Estrutura 1A]`** |
| *Alternativa 1C (Histórica — Não escolhida)* | Subdomínios por superfície (`igrejas.<dominio>`, `pwa.<dominio>`, `admin.<dominio>`) | Dilui autoridade SEO fora do domínio raiz e complica redirects/Universal Links cross-subdomain. | **`[Histórico — Superada pela Estrutura 1A]`** |

### 1.2 Política de Slugs, Identificadores de Convite e Integração Futura com Expo (Etapa 3)

- **`[Proposta]` Endereço público legível ≠ Endereço de convite institucional:**
  - URL canônica pública para SEO e descoberta orgânica (Google): `/igrejas/[slug]` (ex.: `/igrejas/igreja-esperanca-sp`), servindo `rel="canonical"` único no HTML. Quem solicita vínculo apenas pela descoberta pública (sem convite autorizado) continua sujeito à **aprovação manual (`pending`)** (`ADR-002 Rev.1 §4`).
  - URL de convite institucional (codificada no **QR Code** e no botão **Compartilhar endereço de convite**): endereço exclusivo contendo referência/código de convite validável da igreja (conforme `D2B-04` e `D2B-09`), distinguindo no servidor quando o usuário entrou por convite institucional legítimo.
  - **`[Risco]` Quebra de QR Code por alteração de `slug`:** no schema atual (`20261206000300`), `public.churches.slug` é `UNIQUE`, mas não há tabela histórica de redirecionamento nem trava impedindo edição de `slug`. Se uma igreja imprimir banners/placas com QR Code contendo o `slug` antigo e depois renomear o `slug`, o QR físico quebraria (`404`).
  - **`[Alternativa · D2B-04 / D2B-09]`** Para eliminar quebra de QR Codes impressos e suportar rotação/controle de convite:
    - **(A — Recomendada):** O QR Code e o endereço de convite codificam rota imutável vinculada ao ID da igreja + identificador/código de convite validável no banco (ex.: `/i/<church_uuid>?c=<invite_code>` ou `/convite/<invite_code>` associado ao `church_uuid`), redirecionando/resolvendo para a experiência da igreja com fluxo de confirmação expressa;
    - **(B):** `slug` passa a ser imutável após verificação/emissão do primeiro QR;
    - **(C):** Tabela `church_slug_redirects` mantendo histórico de slugs antigos com `301` para o `slug` vigente.
- **`[Proposta]` Reserva de slugs de sistema:** impedir criação de `slug` reservado (`admin`, `soberano`, `igreja`, `igrejas`, `api`, `auth`, `entrar`, `cadastro`, `sitemap`, `manifest`, `well-known`, `static`, `app`, `qr`, `i`, `convite`).
- **`[Proposta]` Compatibilidade Universal Links / App Links (`Etapa 3 Expo`):**
  - Ao reservar os caminhos `/igrejas/*`, `/i/*` e `/convite/*` em `/.well-known/apple-app-site-association` e `/.well-known/assetlinks.json`, quem já tiver o App Expo (Etapa 3) instalado ao escanear o QR Code ou clicar no convite poderá abrir diretamente a tela de confirmação/experiência da igreja no app nativo; quem não tiver o app abre instantaneamente a página Web/PWA no navegador sem erro nem bloqueio.
  - Rotas administrativas (`/admin/*`, `/soberano/*`) **nunca** entram nos manifestos de Universal/App Links do App Expo.

---

## 2. Publicação e Indexação das Igrejas (`pending` vs `verified` vs `rejected` vs `deleted_at`)

- **`[Risco]` Lacuna herdada do schema atual (`000700`/`000800`):** hoje a view `public.public_churches_directory_view` e a policy `churches_read_public` filtram apenas `deleted_at IS NULL`, sem distinguir `verification_status` (`pending`, `verified`, `rejected`). Expor igrejas `rejected` ou permitir indexação indiscriminada de cadastros `pending` sem revisão pode causar abuso de SEO/spam ou confusão pública antes da checagem institucional.
- **`[Decisão Consolidada · ADR-002 Rev.1]` Independência da Verificação Institucional:** o uso do QR Code e do endereço de convite para entrada automática de membros **não** altera `churches.verification_status` e **não** transforma igreja `pending` em instituição `verified`. A verificação institucional permanece exclusiva do Painel Soberano (`2FA aal2`).
- **`[Pendência · D2B-02 e D2B-07]`** O fundador deve definir a política oficial para `verification_status = 'pending'` tanto para exposição/SEO (`D2B-02`) quanto para elegibilidade do vínculo automático por convite enquanto `pending` (`D2B-07`). Nenhuma escolha definitiva é inventada aqui; apresentam-se as alternativas com recomendação fundamentada.

### 2.1 Alternativas de Política para `verification_status`

| Opção | `verified` | `pending` | `rejected` / `deleted_at IS NOT NULL` | Fundamentação | Classificação |
|---|---|---|---|---|---|
| **Opção 2A (Recomendada)** | Página pública `200`, **indexável** no Google e incluída no `sitemap.xml`; QR Code / convite ativo. | Página pública acessível por **link direto e QR Code** (`200`) **COM banner discreto "Cadastro em verificação institucional"** e meta **`noindex, nofollow`**, **FORA do `sitemap.xml`**. *(Aceite de vínculo automático por convite enquanto `pending` sujeito a `D2B-07`)*. | **Não pública e não indexável** (`404`/`410`), fora do `sitemap.xml`; QR Code / convite exibe aviso neutro de página indisponível e **bloqueia** criação de vínculo. | Equilibra agilidade (a igreja recém-cadastrada já visualiza sua página e QR conforme `ADR-002 Rev.1` etapa 1-2) com proteção contra spam no Google (apenas igrejas verificadas entram no `sitemap.xml` e busca orgânica). | **`[Alternativa]` / `[Proposta Recomendada]`** |
| **Opção 2B (Restrita)** | Página pública `200`, **indexável** e no `sitemap.xml`; QR Code / convite ativo. | Página **não pública (`404`)**, **sem** indexação, **sem** QR Code / vínculo automático ativo até aprovação soberana. | **Não pública (`404`/`410`)**, fora do `sitemap.xml`. | Máxima segurança editorial contra perfis falsos antes da verificação soberana, porém impede a igreja recém-cadastrada de usar seu QR/convite antes da análise soberana. | **`[Alternativa]`** |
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

- **`[Decisão Consolidada]`** O PWA **nunca substitui** o aplicativo nativo Expo em Android/iOS (`ADR-001 Rev.1`), mas fornece porta de entrada Web instalável, descoberta orgânica e continuidade autenticada com preservação da igreja e do convite de origem.
- **`[Decisão Consolidada · ADR-002 Rev.1]`** Toda operação autenticada respeita **14 elos**, **RLS em tempo real (`ADR-002`)**, **zero métricas/contagens (`ADR-004`)**, **zero dado financeiro/administrativo no fluxo de consumidor** e distinção estrita de entrada:
  - **Por QR Code / endereço de convite autorizado:** após login/cadastro e **confirmação expressa da pessoa**, o sistema cria vínculo **`active`** automaticamente com permissões **básicas de membro**, registrando origem e preservando demais vínculos em outras igrejas;
  - **Por outros meios sem convite autorizado** (ex.: busca interna ou descoberta orgânica sem convite): permanece obrigatória a **aprovação manual** pela igreja (`pending` → `decide_church_membership`).

### 3.1 O que Visitantes Não Autenticados Podem Fazer (`Estado Visitante`)

1. Acessar `/igrejas/[slug]` (via Google) ou endereço de convite / QR Code (via `/i/[church_id]` ou `/convite/[ref]`).
2. Visualizar **exclusivamente a projeção pública** da igreja (identidade visual, bio, programação, contatos públicos, links oficiais e comunicados públicos `church_contents` text/notice/photo/gallery).
3. Instalar o PWA pelo navegador (banner/prompt padrão do navegador quando disponível).
4. Alternar entre *"Abrir no App Expo"* (quando o App Expo existir na Etapa 3) ou *"Entrar / Criar conta"* preservando `origin_church` e o eventual `invite_ref` para retornar à confirmação de participação na igreja após autenticar.
5. **Restrição absoluta:** visitante não envia pedido de oração, não segue, não confirma convite nem cria vínculo, não denuncia, não acessa área privada de membros e não grava registro no banco antes de autenticar e confirmar expressamente (`OBS-17`, `OBS-18`, `OBS-36`, `ADR-002 Rev.1`).

### 3.2 Alternativas para Usuários Autenticados no Navegador / PWA (`[Pendência · D2B-03]`)

| Opção | Capacidades Autenticadas no PWA | Encaminhamento ao App Expo (Etapa 3) | Prós e Contras | Classificação |
|---|---|---|---|---|
| **Opção 3A (Recomendada — Convite/Vínculo + Acompanhamento Básico no PWA)** | Pós-login/cadastro, retorna à igreja permitindo no próprio PWA:<br>• **Confirmar expressamente participação por convite/QR** (ativando vínculo básico automático sem aprovação manual, conforme `ADR-002 Rev.1`);<br>• **Solicitar vínculo manual** (`pending`) quando sem convite autorizado;<br>• **Seguir / Deixar de seguir** a igreja (`follows`, sem contagem);<br>• **Trocar contexto** entre igrejas onde já tem vínculo `active` (`ADR-002`);<br>• **Enviar Pedido de Oração** apenas quando tiver vínculo `active` na igreja selecionada;<br>• **Baixar App Expo** para experiência completa. | Recursos nativos completos de comunidade, busca avançada, Meu Espaço Artístico, push nativo Expo, experiência contínua de feed e futura Etapa 4 (`Vídeos Curtos` se permanecer só no Expo). | **Prós:** Entrega ponta a ponta o passo 8 da `ADR-002 Rev.1` (*"direcionada à experiência daquela igreja"*) imediatamente para quem entrou por QR Code/convite sem fricção antes de instalar o app nativo, preservando valor superior no App Expo.<br>**Contras:** Exige endpoints autenticados com capability `web_consumer` na Etapa 2B. | **`[Alternativa]` / `[Proposta Recomendada]`** |
| **Opção 3B (Mínima — Auth + Confirmação de Convite/Solicitação + Baixar App)** | Pós-login, permite **confirmar expressamente convite/QR** (criando o vínculo `active` básico) ou **solicitar vínculo manual** / **seguir**, exibindo a vitrine/boas-vindas da igreja com CTA principal para continuar no **App Expo**. | Praticamente toda interação autenticada contínua (oração, notificações, vitrine, artista, denúncia) fica exclusivamente no App Expo. | **Prós:** Superfície mínima na 2B; zero duplicação de telas da E3 no navegador.<br>**Contras:** Usuário que acabou de ativar o vínculo via QR no navegador ainda precisa baixar o App Expo para enviar Pedido de Oração ou trocar contexto autenticado. | **`[Alternativa]`** |
| **Opção 3C (Paridade Ampla no PWA)** | Espelha quase toda a Etapa 3 dentro do navegador PWA (incluindo busca completa, artistas, notificações, denúncias e oração). | Expo fica apenas como wrapper/alternativa móvel. | **Risco:** Infla escopo da Etapa 2B, posterga entrega e aproxima o PWA de substituir o App Expo (o que enfraquece a trava `Hub §11` / `ADR-001 Rev.1`). | **`[Alternativa]` / `[Não Recomendada]`** |

### 3.3 Separação Estrita de Capabilities (`web_consumer` vs `web_admin` vs `mobile`)

- **`[Proposta Arquitetural · Pendência D2B-05]`** Atualmente `supabase/functions/_shared/security.ts` define `ClientCapability = 'mobile' | 'web_admin'`. Para autenticar usuários finais no navegador/PWA sem jamais abrir brecha para rotas administrativas:
  - Definir terceira capability explícita: **`'web_consumer'`** com audience dedicada **`'arka_web_consumer'`**.
  - **Regra fail-closed:** tokens `'web_consumer'` e `'mobile'` recebem **`403 Forbidden`** em **qualquer** rota `/api/admin/*`, `/api/sovereign/*`, `/api/financial/*`, `/soberano/*` ou RPC administrativa (`verify_church_institution`, `review_artist_qualification`, `decide_church_membership`).
  - Todas as mutações do usuário final no PWA (incluindo o aceite explícito de convite institucional `accept_church_invite` e solicitação manual `request_church_membership`) passam pelo PostgreSQL com **`ROLE authenticated`**, `auth.uid()` derivado do servidor, **14 elos** e validação em tempo real (`ADR-002 Rev.1`).
  - Se um usuário que também é administrador de igreja quiser acessar o Painel Institucional Web, ele deve autenticar-se especificamente na superfície administrativa (`web_admin`, e `aal2` para Painel Soberano) — nunca elevando automaticamente uma sessão pública PWA para painel admin sem verificação explícita de capability.

---

## 4. Fluxos de Entrada por Igreja (Resumo)

Os fluxogramas ponta a ponta dos **7 cenários obrigatórios** (atualizados com o fluxo de convite automático `ADR-002 Rev.1` e preservação de aprovação manual sem convite) estão detalhados em [`01-FLUXOGRAMAS-ENTRADA-IGREJA.md`](./01-FLUXOGRAMAS-ENTRADA-IGREJA.md):
1. **Chegada pelo Google** (descoberta orgânica → `/igrejas/[slug]`, sem convite autorizado → solicitação de vínculo segue **aprovação manual** `pending`);
2. **Chegada pelo QR Code / Endereço de Convite da igreja** (scan/clique → identifica igreja + convite → exige auth + **confirmação expressa** → valida condições → cria vínculo **`active` básico** sem fila manual e direciona à igreja);
3. **Usuário que já possui conta** (autenticação preservando `origin_church` + `invite_ref` → retorno à etapa de confirmação ou página da igreja);
4. **Usuário que precisa criar conta** (cadastro E-mail verificado ou Google OAuth convergindo 1:1 em `accounts.person_ref` preservando `origin_church` + `invite_ref` → retorno à confirmação/igreja);
5. **Conclusão do login e retorno à igreja de origem** (validação estrita contra *Open Redirect* e validação do estado do convite/vínculo antes de exibir a confirmação expressa);
6. **Entrada por Convite (Automático `active` após Confirmação Expressa) vs Solicitação Sem Convite (Aprovação Manual `pending`)** (coexistência explícita entre os dois caminhos, impedindo duplicidades e gravando origem do vínculo);
7. **Usuário com vínculo ativo em 1 ou mais igrejas** (validação em tempo real no PostgreSQL `ADR-002`; aceitar convite na Igreja B preserva vínculos existentes em A/C sem remover nem substituir; isolamento estrito e bloqueio imediato pós-revogação).

---

## 5. QR Code e Endereço de Convite Individual por Igreja

Todas as regras e casos de borda estão detalhados em [`04-MATRIZ-COMPORTAMENTO-QR-CODE.md`](./04-MATRIZ-COMPORTAMENTO-QR-CODE.md):
- **`[Decisão Consolidada · ADR-001 Rev.1 + ADR-002 Rev.1]`** Cada igreja cadastrada recebe QR Code e endereço de convite próprios, com opções de **baixar** e **compartilhar**, permitindo criar vínculo institucional **`active` básico** automaticamente **após login/cadastro e confirmação expressa do usuário**, mantendo **zero** cargos/funções/ministérios/permissões administrativas concedidos pelo QR e independência total da verificação institucional da igreja.
- **`[Proposta]` Geração dinâmica sem gravação desnecessária de binários:** gerada dinamicamente por biblioteca determinística server-side ou client-side verificada no Painel da Igreja (sem precisar armazenar arquivos de imagem estáticos no Storage e sem depender de serviços externos de terceiros).
- **`[Proposta]` Formatos de Download:**
  - **SVG** vetorial limpo (para impressão gráfica de alta resolução em banners, telões e folhetos);
  - **PNG** em alta resolução (ex.: `1024×1024 px` com margem *quiet zone* padronizada, pronto para compartilhamento rápido e WhatsApp/redes).
- **`[Proposta]` Compartilhamento:** cópia de endereço oficial de convite e integração `Web Share API` (com fallback copiar link) no Painel da Igreja.
- **`[Proposta]` Identificação Segura, Anti-Quebra & Origem Registrada:** uso recomendado de rota imutável por ID + referência/código de convite validável no banco (`D2B-04` / `D2B-09`), evitando quebra de QRs impressos em mudança de `slug`, registrando `church_id` e identificação do convite/QR no vínculo criado e **jamais** codificando permissões administrativas ou bypass de confirmação expressa.
- **`[Proposta]` Permissão no Painel Institucional:** disponibilizado na aba/seção institucional da igreja para usuários autorizados via `authorize_14_links('church_admin', p_church_id, NULL, NULL, 'churches', 'manage_church', 'read', 'institutional_admin', 'church', 'church')`, nunca acessível para contas sem vínculo administrativo ativo.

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
- **Compatibilidade com os Contratos da Etapa 1 (`ADR-002 Rev.1 §5.2`):**
  - Na Etapa 1 (`20261206000400` e `20261206000800`), `guard_membership_transitions()` e `memberships_insert_request_own` proíbem `INSERT` direto do cliente com `status <> 'pending'`, enquanto `idx_memberships_active_pending_blocked_unique` impede duplicidade em `('pending','active','blocked')`.
  - Na futura **Etapa 2B** (via migração aditiva, sem alterar retroativamente a Etapa 1), o `INSERT` direto do cliente permanece restrito a `'pending'`; a criação automática de vínculo `'active'` por convite/QR ocorrerá **exclusivamente via RPC `SECURITY DEFINER`** (ex.: `accept_church_invite(...)`) acessível a `authenticated`, que valida: `auth.uid()`, conta ativa, igreja existente e elegível, condição/validade do convite, ausência de `'blocked'`, **confirmação expressa registrada**, unicidade/idempotência e gravação da origem (`church_id`, `membership_source`, `invite_reference`, `user_confirmed_at`) + `security_audit_logs`, com **zero** escrita em `membership_role_assignments`.
- **Anti-Open-Redirect na Preservação de Origem:**
  - O parâmetro `origin_church` e `invite_ref` passado para login/cadastro deve ser validado contra `public.churches` e contra os convites válidos no servidor, reconstruindo o path internamente (`/igrejas/${validatedSlug}` ou `/convite/${validatedInvite}`) — **nunca** redirecionar para URLs arbitrárias enviadas na querystring (`https://evil.com`, `//evil.com`).
- **Rate Limiting (`Governança §9.3` — Extensão Coerente para 2B):**
  - Aplicar rate limit por IP/sessão em endpoints públicos de resolução (`/i/[id]`, `/convite/[ref]`, download de QR) e na RPC/endpoint de aceite de convite (`accept_church_invite`) para impedir enumeração/abuso em massa, mantendo as políticas ativas em `/auth/*` (`auth_login`, `auth_signup`, `auth_recovery` — `429 Retry-After`).
- **Cabeçalhos de Segurança HTTP:**
  - `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN` (ou `frame-ancestors 'self'`).

---

## 7. Organização da Etapa 2B (Planejamento Sem Execução)

### 7.1 Escopo Funcional da Futura Etapa 2B
1. Página pública individual SSR `/igrejas/[slug]` + resolução resiliente de QR/convite (`/i/[church_id]` / `/convite/[ref]`).
2. Metadados dinâmicos SEO (`OpenGraph`, `canonical`, `JSON-LD`, `robots` dinâmico), `sitemap.xml` e `robots.txt`.
3. Manifesto Web App + registro seguro de PWA instalável (com cache zero-PII).
4. Fluxo de cadastro/login preservando igreja e convite de origem + tela de **confirmação expressa de participação** para criação automática de vínculo `active` básico (ou solicitação manual `pending` quando sem convite) + núcleo autenticado definido em `D2B-03`.
5. Gerador dinâmico de QR Code e endereço de convite no Painel da Igreja com download em **SVG** e **PNG**, compartilhamento, auditoria e controle/rotação conforme `D2B-09`.

### 7.2 Arquitetura, Componentes e Módulos Previstos (Apenas Especificação)
- **Camada SQL Aditiva (Etapa 2B):** view/função pública de igreja aderente a `D2B-02`, extensão de rastreabilidade de origem de vínculo + tabela/configuração de convites institucionais + RPC `accept_church_invite(...)` (`SECURITY DEFINER`) preservando `request_church_membership` manual, opcionalmente histórico de slugs (`D2B-04`), sem alterar as 20 tabelas núcleo nem antecipar tabelas da Etapa 4 (`videos*`).
- **Camada Next.js Pública/PWA (`apps/admin-web` ou workspace Web unificado):**
  - `app/igrejas/[slug]/page.tsx` (SSR público + SEO + banner de verificação conforme `D2B-02` + CTA manual quando sem convite + CTAs PWA/App Expo);
  - `app/i/[churchId]/route.ts` e/ou `app/convite/[inviteRef]/page.tsx` (resolução segura de QR/convite + fluxo de confirmação expressa pós-auth);
  - `app/sitemap.ts` e `app/robots.ts`;
  - `app/manifest.ts` + Service Worker restrito (assets estáticos apenas);
  - `app/entrar/page.tsx` e `app/cadastro/page.tsx` com preservação segura de `origin_church` + `invite_ref`;
  - Módulo no Painel da Igreja (`ChurchQrCodeCard`) consumindo endpoint/gerador de QR Code + endereço de convite com exportação SVG/PNG e compartilhamento.

### 7.3 Dependências da Etapa 1 e Etapa 2
- **Da Etapa 1:** schema de `churches`, `accounts` (convergência 1:1 Google/E-mail `OBS-38`), `follows`, `church_memberships` (`idx_memberships_active_pending_blocked_unique`, `guard_membership_transitions`), `church_contents` (não-vídeo), `authorize_14_links`, `ADR-002` / `ADR-002 Rev.1`, `ADR-004` (zero contagens públicas) e `security.ts` (extensão para `web_consumer`).
- **Da Etapa 2:** Painel Institucional da Igreja onde ficará disponível a geração/download/compartilhamento do QR Code e endereço de convite e controle de edição de bio/horários/contatos/links públicos e `accepting_memberships` / aprovação manual de solicitações sem convite (respeitando a transição do adaptador `isolated_pglite` para GoTrue real antes da implantação pública em produção).

### 7.4 Relação Futura com a Etapa 3 (Expo) e Etapa 4 (`D-05`)
- **Etapa 3 (Expo):** reutiliza os mesmos RPCs de `accept_church_invite` (quando aberto via Universal/App Link de QR/convite com confirmação expressa), `request_church_membership` (aprovação manual pela busca interna sem convite), `follows`, `prayer_requests` e adiciona Universal Links / App Links apontando para `/igrejas/*`, `/i/*` e `/convite/*` definidos nesta Etapa 2B.
- **Etapa 4 (`D-05` + `PF-01`):** **`[Pendência · D2B-06]`** permanece bloqueada até o Portão Pré-Mídia; quando decidida, `D-05 (PD-03)` definirá explicitamente se vídeos publicados de igrejas aparecerão também em `/igrejas/[slug]` ou apenas no App Expo.

### 7.5 Plano de Testes Previstos para a Futura Etapa 2B
1. **Testes Funcionais e de Navegação:**
   - Renderização SSR de `/igrejas/[slug]` com metadados completos e HTML válido sem JavaScript;
   - Geração dinâmica de `sitemap.xml` e `robots.txt` coerentes com `D2B-02`;
   - Fluxo de login/cadastro preservando `origin_church` e `invite_ref`, exibindo confirmação expressa ao retornar e direcionando à experiência da igreja após ativação do vínculo;
   - Download SVG e PNG válidos do QR Code e resolução segura do endereço de convite.
2. **Testes de Segurança, Vínculo Automático e Privacidade (Bloqueantes):**
   - **Proibição de vínculo silencioso:** ler QR Code ou concluir login/cadastro sem clicar na confirmação expressa **nunca** cria registro em `church_memberships`;
   - **Prevenção de duplicidade e preservação multi-igreja:** confirmar convite duas vezes ou para igreja já `active` não duplica linha e mantém intactos vínculos e cargos já existentes em outras igrejas (`ADR-002 Rev.1`);
   - **Zero cargo/permissão administrativa pelo QR:** vínculo criado por convite/QR possui zero linhas em `membership_role_assignments` e falha (`403` / RLS false) em qualquer operação administrativa, mantendo `churches.verification_status` inalterado;
   - **Coexistência com aprovação manual:** solicitação originada sem convite autorizado (ex.: busca ou página pública sem convite) **continua** nascendo exclusivamente como `'pending'` para aprovação manual;
   - **Bloqueio de usuário `blocked` e `INSERT` direto:** usuário com status `'blocked'` na igreja não consegue ingressar via QR/convite; `INSERT` direto do cliente em `church_memberships` com `status = 'active'` continua rejeitado;
   - **Rastreabilidade:** vínculo automático grava identificação da igreja, origem convite/QR e entrada em `security_audit_logs`;
   - **Zero vazamento e zero contagens (`ADR-004`):** inspeção HTTP e Service Worker comprovando ausência de PII de membros, orações, dados financeiros/admin, cache de rotas autenticadas e contagens públicas, além de `403` para `web_consumer` em rotas `web_admin`/`sovereign` e bloqueio de *Open Redirect*.

### 7.6 Critérios Objetivos de Conclusão da Futura Etapa 2B
1. Escolha e registro do nome de domínio oficial sob a **Estrutura `1A`** (`D2B-01`) **e** 100% das decisões pendentes `D2B-02` a `D2B-05` e `D2B-07` a `D2B-09` aprovadas previamente pelo fundador e documentadas antes do código.
2. Páginas públicas `/igrejas/[slug]`, metadados SEO, `sitemap.xml`, manifest PWA e QR Code/endereço de convite (PNG/SVG + compartilhamento) funcionando com zero exposição de dados privados, financeiros, administrativos ou contagens públicas.
3. Fluxo de convite automático por QR/endereço operando ponta a ponta apenas com confirmação expressa, permissões básicas, registro de origem, preservação de vínculos existentes, independência da verificação institucional e manutenção da aprovação manual para meios sem convite.
4. Suíte automatizada da Etapa 2B + regressão integral das Etapas 1 e 2 100% aprovadas, sem antecipação da Etapa 3 (Expo) ou Etapa 4 (vídeos).

### 7.7 Riscos e Limitações Declaradas
- **`[Risco]`** Preview isolado do AI Studio (`server.ts` Express+Vite na porta `3000`) não executa `next start` standalone nem SSL/DNS público real; SEO real no Googlebot e Universal Links (`AASA`/`assetlinks.json`) dependem obrigatoriamente do ambiente hospedado de implantação externa com domínio público HTTPS válido.
- **`[Risco]`** Publicação real da Etapa 2B em produção aberta exige conclusão prévia da adaptação de produção pendente na Etapa 2 (substituição do adaptador `isolated_pglite_local_auth` pelo Supabase Auth/GoTrue e MFA reais).
- **`[Risco]`** Alteração de `slug` sem estratégia definida (`D2B-04`) ou ausência de rotação/revogação de endereço de convite (`D2B-09`) pode invalidar QRs impressos ou permitir uso indevido de convite vazado.
- **`[Risco]`** Sem definição de `D2B-07` e `D2B-08`, há ambiguidade operacional sobre entrada automática em igrejas ainda `pending` e reingresso por convite de usuários anteriormente recusados/removidos.
