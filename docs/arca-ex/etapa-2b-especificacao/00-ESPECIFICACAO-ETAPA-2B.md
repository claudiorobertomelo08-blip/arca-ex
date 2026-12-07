# Especificação Funcional e Arquitetural — Etapa 2B: Web Pública / PWA / SEO / QR Code por Igreja

**Status:** **ESPECIFICAÇÃO CONSOLIDADA (`D2B-01` a `D2B-05`, `D2B-07` a `D2B-09`) — NÃO INICIADA (ZERO CÓDIGO IMPLEMENTADO)**  
**Data:** 07/12/2026 *(Consolidada com todas as decisões oficiais da Etapa 2B aprovadas pelo fundador; pendências restritas à escolha/registro do domínio oficial em `D2B-01` e aos vídeos da Etapa 4 em `D2B-06`)*  
**Base de Governança:** [`ADR-001 Rev.1`](../adrs/ADR-001-REV1-D01-tres-portas-entrada-v1.md) (`D-01 Rev.1`), [`ADR-002 Rev.1`](../adrs/ADR-002-REV1-D02-vinculo-automatico-convite-rls.md) *(preservando [`ADR-002` original](../adrs/ADR-002-D02-troca-contexto-institucional-rls.md))*, [`ADR-003`](../adrs/ADR-003-D03-moderacao-denuncias-v1.md), [`ADR-004`](../adrs/ADR-004-D04-contagens-e-metricas-v1.md), [`07-ARQUITETURA-ENXUTA-ARCA-EX.md`](../07-ARQUITETURA-ENXUTA-ARCA-EX.md) e [`08-PLANO-CONSTRUCAO-ETAPAS.md`](../08-PLANO-CONSTRUCAO-ETAPAS.md).  
**Preservação:** As Etapas 1 e 2 já construídas em ambiente isolado (`PGlite`) permanecem intactas e **não são alteradas retroativamente**. Nenhuma linha de código de produção da Etapa 2B, Etapa 3 ou Etapa 4 foi iniciada.

> **Legenda de Classificação Obrigatória Aplicada neste Pacote:**  
> - **`[Decisão Consolidada]`**: já aprovada formalmente pelo fundador em Portão 0 / `D-01 Rev.1` / `ADR-001..004` / Consolidação da Etapa 2B (`D2B-01`..`05`, `D2B-07`..`09`) e imutável sem nova decisão expressa.  
> - **`[Superado]`**: alternativa ou regra anterior substituída formalmente pelo fundador, preservada exclusivamente como histórico documental.  
> - **`[Proposta]`**: desenho técnico recomendado pela engenharia subordinado às decisões consolidadas.  
> - **`[Risco]`**: vulnerabilidade potencial, impacto operacional ou acoplamento que requer mitigação explícita.  
> - **`[Pendência]`**: ponto genuinamente em aberto (`D2B-01` escolha/registro de domínio oficial e `D2B-06` vídeos na Etapa 4), registrado em [`05-REGISTRO-DECISOES-PENDENTES-E2B.md`](./05-REGISTRO-DECISOES-PENDENTES-E2B.md).

---

## 0. Índice do Pacote Documental da Etapa 2B

| Documento | Conteúdo |
|---|---|
| [`00-ESPECIFICACAO-ETAPA-2B.md`](./00-ESPECIFICACAO-ETAPA-2B.md) | Documento principal: domínio, indexação, PWA/auth, QR Code, arquitetura, segurança, testes, critérios de conclusão e riscos |
| [`01-FLUXOGRAMAS-ENTRADA-IGREJA.md`](./01-FLUXOGRAMAS-ENTRADA-IGREJA.md) | Fluxogramas detalhados dos 7 caminhos obrigatórios de entrada e retorno à igreja de origem |
| [`02-MATRIZ-PERMISSOES-WEB-PWA.md`](./02-MATRIZ-PERMISSOES-WEB-PWA.md) | Matriz completa de permissões por perfil/capability, PWA vs Expo vs Admin e fronteira estrita de dados |
| [`03-MATRIZ-ESTADOS-PUBLICACAO-IGREJAS.md`](./03-MATRIZ-ESTADOS-PUBLICACAO-IGREJAS.md) | Matriz de estados (`verified`, `pending`, `rejected`, `deleted_at`) × HTTP × SEO/Google × `sitemap` × QR |
| [`04-MATRIZ-COMPORTAMENTO-QR-CODE.md`](./04-MATRIZ-COMPORTAMENTO-QR-CODE.md) | Matriz de comportamento do QR Code individual, downloads (`PNG`/`SVG`), slug antigo, desativação e permissões |
| [`05-REGISTRO-DECISOES-PENDENTES-E2B.md`](./05-REGISTRO-DECISOES-PENDENTES-E2B.md) | Registro consolidado das decisões da Etapa 2B (`D2B-01` a `D2B-09`), histórico `[Superado]` e pendências abertas (`D2B-01` domínio/DNS e `D2B-06` Etapa 4) |
| [`etapa-2b-preparacao/00-RESUMO-EXECUTIVO-E-DIAGNOSTICO-E2B.md`](../etapa-2b-preparacao/00-RESUMO-EXECUTIVO-E-DIAGNOSTICO-E2B.md) | **Fase Preparatória da Etapa 2B:** diagnóstico real no código/SQL, matriz de 24 dependências, mapa de integração, arquitetura, contratos propostos, plano em blocos `B1..B7`, limitações e decisões pendentes |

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

### 1.2 Política de Slugs, Identificadores de Convite (`D2B-04`) e Integração Futura com Expo (Etapa 3)

- **`[Decisão Consolidada · D2B-01 + D2B-04]` Endereço público legível ≠ Endereço de convite institucional:**
  - URL canônica pública para SEO e descoberta orgânica (Google): `/igrejas/[slug]` (ex.: `/igrejas/igreja-esperanca-sp`), servindo `rel="canonical"` único no HTML quando elegível (`D2B-02`). Quem solicita vínculo apenas pela descoberta pública (sem convite autorizado) continua sujeito à **aprovação manual (`pending`)** (`ADR-002 Rev.1 §4`).
  - **Identidade e estabilidade do QR Code (`[Decisão Consolidada · D2B-04 Alternativa A]`):** o QR Code e o endereço de convite utilizam o identificador imutável **`church_uuid`** e uma referência/código de convite validável no banco (`/i/<church_uuid>?c=<invite_code>` ou equivalente associado ao `church_uuid`), **não dependendo do `slug` público** da igreja. Alterações de nome ou `slug` público **não invalidam** QR Codes já distribuídos e mantêm a associação contínua com a igreja correta.
  - *Alternativas históricas `[Superado]` (`D2B-04`):* *(B)* travar edição de `slug` e *(C)* depender de `slug` no QR com tabela de redirect `301` — substituídas pela Alternativa `A`.
- **`[Proposta]` Reserva de slugs de sistema:** impedir criação de `slug` reservado (`admin`, `soberano`, `igreja`, `igrejas`, `api`, `auth`, `entrar`, `cadastro`, `sitemap`, `manifest`, `well-known`, `static`, `app`, `qr`, `i`, `convite`).
- **`[Proposta]` Compatibilidade Universal Links / App Links (`Etapa 3 Expo`):**
  - Ao reservar os caminhos `/igrejas/*`, `/i/*` e `/convite/*` em `/.well-known/apple-app-site-association` e `/.well-known/assetlinks.json`, quem já tiver o App Expo (Etapa 3) instalado ao escanear o QR Code ou clicar no convite poderá abrir diretamente a tela de confirmação/experiência da igreja no app nativo; quem não tiver o app abre instantaneamente a página Web/PWA no navegador sem erro nem bloqueio.
  - Rotas soberanas/administrativas separadas (`/soberano/*` em `admin.<dominio>`) **nunca** entram nos manifestos de Universal/App Links do App Expo.

---

## 2. Publicação, Indexação e Verificação Institucional (`D2B-02` + `D2B-07`)

- **`[Risco]` Lacuna herdada do schema atual (`000700`/`000800`):** hoje a view `public.public_churches_directory_view` e a policy `churches_read_public` filtram apenas `deleted_at IS NULL`, sem distinguir `verification_status` (`pending`, `verified`, `rejected`). Na implantação futura da Etapa 2B, o SQL deve aplicar estritamente as decisões **`D2B-02`** e **`D2B-07`**.
- **`[Decisão Consolidada · ADR-002 Rev.1 + D2B-07]` Verificação Institucional e Autorização para Convites (`D2B-07`):**
  - Igreja com `verification_status = 'pending'` pode realizar cadastro e acompanhar sua análise, **mas NÃO pode gerar nem ativar QR Code institucional** (cadastro não equivale a reconhecimento institucional).
  - Somente igreja com `verification_status = 'verified'` pode gerar e compartilhar seu QR Code individual (**após confirmação do gestor**) e receber novos vínculos automáticos por convite.
  - Se uma igreja **perder a verificação** (deixar de estar `verified`), deixa imediatamente de aceitar novos vínculos por convite enquanto permanecer suspensa ou não verificada.
  - O uso do QR Code/convite nunca altera `churches.verification_status`, que permanece exclusivo do Painel Soberano (`2FA aal2`).

### 2.1 Política Consolidada de Publicação e Indexação (`D2B-02` Alternativa `2A` + `D2B-07`)

| Situação (`churches`) | Página Pública (`/igrejas/[slug]`) | Indexação (`robots`) & `sitemap.xml` | QR Code e Vínculo Automático por Convite (`D2B-07`) | Classificação |
|---|---|---|---|---|
| **`verified` AND `deleted_at IS NULL`** | Disponível (`200 OK`) com informações públicas | **`index, follow`** + incluída no `sitemap.xml` | **Permitidos** *(após confirmação do gestor + `accepting_memberships` e convite ativos)* | **`[Decisão Consolidada · D2B-02 / D2B-07]`** |
| **`pending` AND `deleted_at IS NULL`** | Acessível por endereço direto quando disponível (`200 OK`) **com aviso transparente de cadastro em verificação institucional** | **`noindex, nofollow`** *(sem `Disallow` no `robots.txt` que impeça leitura da diretiva)* + **FORA do `sitemap.xml`** | **PROIBIDOS:** igreja `pending` **não** gera, **não** ativa QR Code e **não** aceita vínculo automático por convite | **`[Decisão Consolidada · D2B-02 (2A) + D2B-07]`** |
| **Perda de verificação** *(ex-`verified` suspensa/não verificada)* | Conforme status institucional vigente | Conforme status vigente | **Suspenso imediatamente:** deixa de aceitar novos vínculos por convite enquanto não verificada; vínculos ativos existentes intactos | **`[Decisão Consolidada · D2B-07 + D2B-09]`** |
| **`rejected` ou `deleted_at IS NOT NULL`** | **Indisponível (`404 Not Found` ou `410 Gone`)** sem vazar motivo interno | **`noindex, nofollow`** + **FORA do `sitemap.xml`** | **PROIBIDOS (`404`/`410`)** | **`[Decisão Consolidada · D2B-02]`** |

- *Alternativas históricas `[Superado]` (`D2B-02` e `D2B-07`):* Opção `2B` (`pending` retornar `404` em página direta), Opção `2C` (`pending` indexável no Google) e Opção `7A` (liberar QR Code e vínculo automático enquanto `pending`).

### 2.2 O que PODE vs NÃO PODE Ser Indexado e Regra `robots.txt` (`D2B-02`)

- **PODE ser indexado (quando `verification_status = 'verified'` e `deleted_at IS NULL`):**
  - `/igrejas/[slug]`: nome público, denominação, bio institucional, logo/capa públicos, endereço público/cidade/UF, programação/horários (`service_schedules`), contatos públicos oficiais (`public_contacts`), links oficiais (`official_links`), comunicados/avisos/fotos publicados em `church_contents` (`is_published = true AND deleted_at IS NULL`) e indicação neutra booleana se aceita solicitações (`accepting_memberships`, sem números).
  - `/sitemap.xml` (somente igrejas `verified` e não deletadas) e `/robots.txt`.
- **NUNCA pode ser público nem indexado:**
  - Rotas de login, cadastro, recuperação de senha (`/entrar`, `/cadastro`, `/recuperar-acesso`, `/auth/callback`);
  - Qualquer rota administrativa/soberana (`/soberano/*` e rotas dedicadas em `admin.<dominio>`);
  - Dados privados de `accounts`, `public_profiles` privados, lista de membros (`church_memberships`), `prayer_requests` / `prayer_responses` (mesmo `church_shared`), `moderation_reports`, dados financeiros ou **contagens públicas** (`ADR-004`).
- **Regra crítica de SEO (`D2B-02`):** **não combinar `noindex` com bloqueio do crawler em `robots.txt`** nas rotas `/igrejas/*` (para que Googlebot e demais buscadores consigam ler a tag/cabeçalho `noindex, nofollow` em páginas `pending` ou recém-atualizadas sem deixá-las indexadas por URL bloqueada).
- **Páginas rejeitadas ou deletadas:** removidas imediatamente do `sitemap.xml` e respondem com HTTP `404` ou `410 Gone` + `X-Robots-Tag: noindex, nofollow`.

---

## 3. Paridade de Permissões Web/PWA × Expo e Capability `web_consumer` (`D2B-03` + `D2B-05`)

- **`[Decisão Consolidada · D2B-01 + D2B-03]`** O PWA **nunca substitui** o aplicativo nativo Expo em Android/iOS (`ADR-001 Rev.1`), porém **Web/PWA e App Expo oferecem funcionalidades correspondentes às permissões efetivas do usuário**, sem impor restrições arbitrárias apenas porque o usuário está no navegador ou celular.
- **`[Decisão Consolidada · ADR-002 Rev.1]`** Toda operação autenticada respeita **14 elos**, **RLS em tempo real (`ADR-002`)**, **zero métricas/contagens (`ADR-004`)** e distinção estrita de ingresso:
  - **Por QR Code / endereço de convite autorizado (apenas igreja `verified` — `D2B-07`):** após login/cadastro e **confirmação expressa da pessoa**, o sistema cria vínculo **`active`** automaticamente com permissões **básicas de membro**, registrando origem e preservando demais vínculos em outras igrejas;
  - **Por outros meios sem convite autorizado** (ex.: busca interna ou descoberta orgânica sem convite): permanece obrigatória a **aprovação manual** pela igreja (`pending` → `decide_church_membership`).

### 3.1 O que Visitantes Não Autenticados Podem Fazer (`Estado Visitante`)

1. Acessar `/igrejas/[slug]` (via Google ou link direto) ou tela de convite válido `/i/<church_uuid>?c=<invite_code>` (apenas igrejas `verified` — `D2B-07`).
2. Visualizar **exclusivamente a projeção pública** da igreja (identidade visual, bio, programação, contatos públicos, links oficiais e comunicados públicos `church_contents` não-vídeo; com aviso de verificação se `pending`).
3. Instalar o PWA pelo navegador quando suportado.
4. Alternar entre *"Abrir no App Expo"* (quando o App Expo existir na Etapa 3) ou *"Entrar / Criar conta"* preservando `origin_church` e o eventual `invite_ref` para retornar à confirmação de participação ou experiência da igreja após autenticar.
5. **Restrição absoluta:** visitante não envia pedido de oração, não segue, não confirma convite nem cria vínculo, não denuncia, não administra igreja e não grava registro no banco antes de autenticar (`OBS-17`, `OBS-18`, `OBS-36`, `ADR-002 Rev.1`).

### 3.2 Paridade de Permissões Autenticadas no Navegador / PWA (`[Decisão Consolidada · D2B-03]`)

- **Regra Consolidada (`D2B-03`):**
  1. **Usuário final / membro autenticado (`web_consumer`):** após autenticação, executa no PWA todas as ações correspondentes às suas permissões efetivas (confirmar convite válido `D2B-07`/`09`, solicitar vínculo manual sem convite, seguir/deixar de seguir, alternar contexto `active` e enviar/acompanhar Pedido de Oração com vínculo ativo, além de continuar para o App Expo quando desejar).
  2. **Gestor autorizado da própria igreja (`web_consumer` + cargo/permissões válidos nos `14 elos`):** o responsável autorizado **poderá administrar sua própria igreja pela Web/PWA, inclusive no celular**, quando identidade (`auth.uid()`), vínculo institucional `active`, cargo, permissões (`authorize_14_links`) e contexto institucional (`p_context_church_id`) forem reconhecidos e validados no servidor.
  3. **Diferenciação estrita com Administração Soberana da Plataforma:** gestão institucional da própria igreja ≠ **administração soberana do ARKA EX / Gospel X** (verificação de igrejas `verify_church_institution`, aprovação `OBS-10` de artistas, moderação central `D-03`, contadores soberanos `D-04`), que permanece estritamente protegida por controles próprios (`web_admin` em `admin.<dominio>` + `aal2` 2FA).
- *Alternativas históricas `[Superado]` (`D2B-03`):* propostas anteriores `3A` (parcial), `3B` (mínima, bloqueando interações/gestão no PWA) e `3C` (paridade sem diferenciação soberana) — substituídas pelo Princípio de Paridade de Permissões.

### 3.3 Capabilities de Segurança (`web_consumer` × `mobile` × `web_admin` — `[Decisão Consolidada · D2B-05]`)

- **Regra Consolidada (`D2B-05` — Proposta Revisada Aprovada):**
  1. **Três identificações de segurança mantidas:**
     - **`mobile`**: aplicativo nativo **Expo** Android/iOS;
     - **`web_consumer`**: porta **Web/PWA pública** no domínio raiz;
     - **`web_admin`**: painel administrativo separado (`admin.<dominio>`).
  2. **Permissões institucionais legítimas preservadas em `web_consumer`:** `web_consumer` identifica o acesso pela Web/PWA, **mas não retira permissões institucionais legítimas**. O responsável autorizado pode administrar sua própria igreja pela Web/PWA validando em cada operação: **autenticação (`auth.uid()`), vínculo `active`, cargo, permissões (`14 elos` / `authorize_14_links`) e contexto institucional (`ADR-002`)**.
  3. **Proteção absoluta da Administração Soberana:** operações exclusivas da **administração soberana da plataforma** (e rotas financeiras não autorizadas / `mobile` sem financeiro `Governança §8`) continuam estritamente protegidas (`403 Forbidden` para `web_consumer` e `mobile`; exigem `web_admin` + `aal2`).
  4. **Zero privilégio automático pelo canal:** o simples acesso pelo PWA não concede nenhum privilégio administrativo; sem vínculo `active` + cargo/permissão válidos da igreja alvo, qualquer mutação administrativa retorna `403`. `web_admin` permanece separado.
- *Regra histórica `[Superado]` (`D2B-05`):* fica formalmente **superada** a regra anterior que impunha bloqueio absoluto (`403`) de toda gestão institucional da própria igreja apenas pela presença da capability `web_consumer`.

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

## 5. QR Code, Endereço de Convite e Controles por Igreja (`D2B-04`, `D2B-07`, `D2B-08`, `D2B-09`)

Todas as regras, estados de reingresso e controle de convites estão detalhados em [`04-MATRIZ-COMPORTAMENTO-QR-CODE.md`](./04-MATRIZ-COMPORTAMENTO-QR-CODE.md):
- **`[Decisão Consolidada · D2B-07]` Somente igrejas verificadas (`verified`):** igreja `pending` realiza cadastro e acompanha análise, **não gera nem ativa QR Code**; somente `verified` gera e compartilha QR (após confirmação do gestor) e aceita vínculos automáticos por convite; se perder verificação, cessa imediatamente a aceitação de novos convites enquanto não verificada.
- **`[Decisão Consolidada · D2B-04]` Identidade imutável:** o QR Code utiliza **`church_uuid`** + referência de convite (`/i/<church_uuid>?c=<invite_code>`), imune a alterações de nome ou `slug` público.
- **`[Decisão Consolidada · D2B-09]` Dois níveis independentes + 5 condições cumulativas:**
  - Nível 1 (**`accepting_memberships`** geral): quando desativado, bloqueia entradas por QR e solicitações públicas sem alterar vínculos ativos existentes;
  - Nível 2 (**controle específico do convite**): permite pausar, reativar, rotacionar (invalidando código anterior) ou revogar convites antigos **sem alterar a página pública** (`/igrejas/<slug>`); quando pausado, bloqueia entradas por QR sem precisar bloquear solicitações públicas quando `accepting_memberships` estiver ativo;
  - **5 condições obrigatórias para criar vínculo via QR:** (1) igreja `verified`, (2) `accepting_memberships` ativo, (3) convite específico ativo/válido, (4) pessoa autenticada/cadastrada e (5) confirmação expressa da pessoa.
- **`[Decisão Consolidada · D2B-08]` Reingresso por histórico (`Alternativa 8A`):** respeita estado prévio (`active` idempotente mantendo cargos; `blocked` impedido; `removed_by_church` exige reabilitação/aprovação manual; `rejected` exige nova avaliação manual; `pending` promove para `active`; `ended_by_user` permite retorno com nova confirmação expressa).
- **`[Proposta]` Geração dinâmica e formatos (`SVG` / `PNG`):** gerada dinamicamente sem armazenar binários no Storage nem vazar IP para terceiros, com download em `SVG` vetorial, `PNG` `1024×1024 px`, cópia de link e compartilhamento (`Web Share API`), acessível ao gestor autorizado da própria igreja (tanto no Painel Admin quanto via Web/PWA `web_consumer` conforme `D2B-03`/`D2B-05`).

---

## 6. Arquitetura Técnica, Dados e Segurança (Sem Código)

### 6.1 Renderização SSR, Metadados SEO e Sitemap (`D2B-02`)

- **`[Proposta]` Stack Alinhada ao Projeto (`Next.js 16 App Router`):**
  - Rota SSR dinâmica `/igrejas/[slug]/page.tsx` utilizando **Server Components** com busca direta em projeção pública estrita (`verification_status IN ('verified', 'pending') AND deleted_at IS NULL` conforme **`D2B-02` Alternativa `2A`**), nunca expondo `service_role` ao cliente.
  - `generateMetadata()` dinâmico gerando `<title>`, `<meta name="description">`, `<link rel="canonical">`, `OpenGraph`, `Twitter Card`, **`robots` dinâmico (`index, follow` para `verified` vs `noindex, nofollow` para `pending` — nunca bloqueando `/igrejas/*` no `robots.txt`)** e **JSON-LD (`Church` / `Organization`)** sem PII de membros nem contagens públicas (`ADR-004`).
  - `sitemap.ts` consultando exclusivamente igrejas **`verification_status = 'verified' AND deleted_at IS NULL`**, e `robots.txt` bloqueando apenas `/api/*`, `/entrar`, `/cadastro`, `/recuperar-acesso` (e `/soberano/*` / `/admin/*` em `admin.<dominio>`), **jamais bloqueando `/igrejas/*`** para não impedir leitura da diretiva `noindex` (`D2B-02`).

### 6.2 PWA, Manifest e Segurança de Cache (`Service Worker`)

- **`[Proposta]` Web App Manifest (`/manifest.webmanifest`):** nome, `short_name`, ícones oficiais, `display: 'standalone'`, `start_url: '/'` (nunca rotas soberanas), `scope: '/'`, `theme_color` e `background_color`.
- **`[Proposta]` Política Estrita de Cache Offline PWA (Regra Zero Vazamento):**
  - **Permitido cachear:** apenas assets estáticos imutáveis (`/_next/static/*`, fontes, ícones, fallback offline genérico) e, opcionalmente com TTL curto, HTML estritamente público de `/igrejas/[slug]` sem estado autenticado.
  - **ESTRITAMENTE PROIBIDO CACHEAR NO SERVICE WORKER (`NetworkOnly` + `Cache-Control: no-store`):**
    - Todas as rotas `/api/*` autenticadas (incluindo ações de consumidor e gestão institucional da própria igreja no PWA conforme `D2B-03`/`D2B-05`);
    - Rotas de autenticação (`/entrar`, `/auth/*`), rotas administrativas/gestão e rotas soberanas (`/soberano/*`);
    - Qualquer payload contendo PII privado (`accounts`), pedidos de oração (`prayer_requests`), auditoria (`security_audit_logs`) ou dados financeiros;
    - No logout, o cliente PWA **deve obrigatoriamente** limpar estado em memória e caches dinâmicos de sessão no navegador (`Governança §8`).

### 6.3 Banco de Dados, RLS, Proteção de Dados Privados e Rate Limiting

- **Projeção Pública Segura (`Elo 11` + `ADR-004` + `D2B-02`):**
  - Criar/ajustar view explícita na Etapa 2B garantindo em SQL que colunas sensíveis nunca entrem na projeção (`founder_account_id`, `verified_by_account_id`, lista de membros, orações, denúncias, e zero contadores agregados públicos), e filtrando `verification_status` conforme `D2B-02` (`verified` no sitemap; `pending` apenas acesso direto `noindex`; `rejected`/`deleted_at` bloqueados).
- **Compatibilidade com os Contratos da Etapa 1 (`ADR-002 Rev.1 §5.2` + `D2B-07`, `D2B-08`, `D2B-09`):**
  - Na Etapa 1 (`20261206000400` e `20261206000800`), `guard_membership_transitions()` e `memberships_insert_request_own` proíbem `INSERT` direto do cliente com `status <> 'pending'`, enquanto `idx_memberships_active_pending_blocked_unique` impede duplicidade em `('pending','active','blocked')`.
  - Na futura **Etapa 2B** (via migração aditiva, sem alterar retroativamente a Etapa 1), o `INSERT` direto do cliente permanece restrito a `'pending'`; a criação automática de vínculo `'active'` por convite/QR ocorrerá **exclusivamente via RPC `SECURITY DEFINER`** (`accept_church_invite(...)`) acessível a `authenticated`, validando as **5 condições cumulativas (`D2B-09`)**, as regras de estado prévio **`D2B-08` (`8A`)**, a verificação **`verified` (`D2B-07`)**, gravação da origem + `security_audit_logs`, com **zero** escrita em `membership_role_assignments`.
- **Anti-Open-Redirect na Preservação de Origem:**
  - Os parâmetros `origin_church` e `invite_ref` passados para login/cadastro são validados contra `public.churches` e convites válidos no servidor, reconstruindo o path internamente (`/igrejas/${validatedSlug}` ou `/i/${validatedUuid}?c=${validatedCode}`) — **nunca** redirecionar para URLs externas arbitrárias.
- **Rate Limiting e Cabeçalhos HTTP:** rate limit por IP/sessão em `/i/[id]`, `/convite/[ref]`, download QR, `accept_church_invite` e rotas de gestão PWA, somado a CSP, `X-Content-Type-Options: nosniff`, `Referrer-Policy` e `X-Frame-Options`.

---

## 7. Organização da Etapa 2B (Planejamento Sem Execução)

### 7.1 Escopo Funcional da Futura Etapa 2B
1. Página pública individual SSR `/igrejas/[slug]` conforme `D2B-02` (`verified` indexável/`sitemap`; `pending` direta com banner e `noindex`; `rejected`/`deleted_at` `404`/`410`).
2. Metadados dinâmicos SEO (`OpenGraph`, `canonical`, `JSON-LD`, `robots` dinâmico sem bloquear `noindex` em `robots.txt`), `sitemap.xml` e `robots.txt`.
3. Manifesto Web App + registro seguro de PWA instalável (cache zero-PII).
4. Fluxo de cadastro/login preservando igreja e convite de origem + tela de **confirmação expressa** para criação automática de vínculo `active` básico (somente `verified`, `accepting_memberships` e convite ativo, aplicando `D2B-08` `8A`) + **paridade de permissões no PWA** (`D2B-03`/`D2B-05`: usuário final + gestor autorizado administrando sua própria igreja inclusive no celular via `14 elos`, mantendo soberano isolado em `web_admin` + `aal2`).
5. Gerador dinâmico e controle de QR Code e convite no Painel/Gestão da Igreja **apenas após `verified` e confirmação do gestor** (`D2B-07`), usando `church_uuid` imutável (`D2B-04`), download `SVG`/`PNG`, compartilhamento, pausa, reativação e rotação (`D2B-09`).

### 7.2 Arquitetura, Componentes e Módulos Previstos (Apenas Especificação)
- **Camada SQL Aditiva (Etapa 2B):** projeção pública aderente a `D2B-02`, extensão de rastreabilidade de origem + controle/rotação de convites (`D2B-09`) + RPC `accept_church_invite(...)` (`SECURITY DEFINER`) aplicando `D2B-07`, `D2B-08` (`8A`) e `D2B-09` (`9A`), mantendo `authorize_14_links` válido também para gestores via `web_consumer`, sem alterar as 20 tabelas núcleo nem antecipar tabelas da Etapa 4 (`videos*`).
- **Camada Next.js Pública/PWA (`Estrutura 1A`):**
  - `app/igrejas/[slug]/page.tsx` (SSR público + SEO + banner `pending` + CTA manual sem convite + CTAs PWA/App Expo);
  - `app/i/[churchId]/page.tsx` e/ou `app/convite/[inviteRef]/page.tsx` (resolução segura por `church_uuid` imutável `D2B-04` + confirmação expressa pós-auth);
  - `app/sitemap.ts` (somente `verified`) e `app/robots.ts` (sem bloquear `/igrejas/*`);
  - `app/manifest.ts` + Service Worker restrito (assets estáticos apenas);
  - `app/entrar/page.tsx` e `app/cadastro/page.tsx` com preservação segura de `origin_church` + `invite_ref`;
  - Painel/gestão institucional da igreja (disponível conforme permissões legítimas no PWA `D2B-03`/`D2B-05` e em `admin.<dominio>`) com gerador/pausa/reativação/rotação de QR Code liberado somente quando `verified` (`D2B-07`).

### 7.3 Dependências da Etapa 1 e Etapa 2
- **Da Etapa 1:** schema de `churches`, `accounts` (`1:1 person_ref`), `follows`, `church_memberships` (`idx_memberships_active_pending_blocked_unique`, `guard_membership_transitions`), `church_contents` (não-vídeo), `authorize_14_links`, `ADR-002` / `ADR-002 Rev.1`, `ADR-004` e `security.ts` (extensão de `web_consumer` preservando gestão institucional autorizada e isolando soberano/financeiro).
- **Da Etapa 2:** lógica institucional de gestão da igreja e aprovação manual/oração (`D-03`/`D-04` no Soberano `admin.<dominio>` + `aal2`), respeitando a transição futura do adaptador `isolated_pglite` para GoTrue real antes da implantação pública em produção.

### 7.4 Relação Futura com a Etapa 3 (Expo) e Etapa 4 (`D-05`)
- **Etapa 3 (Expo):** paridade plena com o Web/PWA conforme `D2B-03` (ambos operando sob as permissões efetivas do usuário via `accept_church_invite`, `request_church_membership`, `follows`, `prayer_requests` e Universal/App Links apontando para `/igrejas/*`, `/i/*` e `/convite/*`).
- **Etapa 4 (`D-05` + `PF-01`):** **`[Pendência · D2B-06]`** permanece reservada até o Portão Pré-Mídia; quando decidida, `D-05 (PD-03)` definirá explicitamente se vídeos publicados de igrejas aparecerão também em `/igrejas/[slug]` ou apenas no App Expo.

### 7.5 Plano de Testes Previstos para a Futura Etapa 2B
1. **Testes Funcionais, SEO e Navegação:**
   - Renderização SSR de `/igrejas/[slug]` (`verified` com `index, follow` e no `sitemap.xml`; `pending` `200` com banner e `noindex, nofollow`, fora do `sitemap.xml`; `rejected`/`deleted_at` com `404`/`410`);
   - `robots.txt` validado para não bloquear `/igrejas/*` (permitindo leitura da diretiva `noindex` — `D2B-02`);
   - Fluxo de login/cadastro preservando `origin_church` e `invite_ref`, troca de `slug` mantendo QR funcional (`D2B-04`), download `SVG`/`PNG`, pausa/reativação/rotação de convite (`D2B-09`).
2. **Testes de Segurança, Paridade, Verificação e Reingresso (Bloqueantes):**
   - **Bloqueio de QR/convite para igreja não verificada (`D2B-07`):** igreja `pending` ou que perdeu verificação não gera/ativa QR e tem `accept_church_invite` rejeitado no servidor;
   - **Proibição de vínculo silencioso e zero cargos via QR:** ler QR ou logar sem confirmação expressa nunca cria vínculo; vínculo criado por convite tem zero linhas em `membership_role_assignments`;
   - **Matriz `D2B-08` (`8A`) e controles `D2B-09` (`9A`):** `blocked` rejeitado; `removed_by_church`/`rejected` exigem fluxo manual; `pending` promovido; `ended_by_user` reativado; `active` idempotente sem apagar cargos; `accepting_memberships = false` bloqueia QR e solicitação pública mantendo vínculos ativos; pausar/rotacionar convite bloqueia QR antigo sem bloquear solicitação manual se `accepting_memberships = true`;
   - **Paridade e isolamento `D2B-03`/`D2B-05`:** gestor autorizado de igreja administra sua própria igreja no PWA/celular (validando 14 elos + contexto), enquanto membro comum/outra igreja recebe `403` e **qualquer** usuário `web_consumer`/`mobile` recebe `403` em rotas do Painel Soberano;
   - **Zero vazamento e zero contagens (`ADR-004`):** zero PII de membros, orações, finanças, cache offline autenticado ou contagens públicas, e proteção contra *Open Redirect*.

### 7.6 Critérios Objetivos de Conclusão da Futura Etapa 2B
1. **`[Pendência · D2B-01]`** Escolha do nome oficial e registro DNS do domínio real realizados pelo fundador sob a **Estrutura `1A`** antes do deploy público/emissão de QR definitivo *(demais decisões `D2B-02` a `D2B-05` e `D2B-07` a `D2B-09` já consolidadas; `D2B-06` mantida para a Etapa 4)*.
2. Páginas públicas `/igrejas/[slug]`, metadados SEO (`noindex` sem bloqueio em `robots.txt`), `sitemap.xml` (somente `verified`), manifest PWA e QR Code/convite estável por `church_uuid` (somente `verified`, com pausa/reativação/rotação) operando com zero dados privados, financeiros, soberanos ou contagens públicas.
3. Paridade Web/PWA × Expo validada (`D2B-03`/`D2B-05`), permitindo gestão institucional legítima da própria igreja via PWA e protegendo operações soberanas em `web_admin` + `aal2`.
4. Fluxo de convite automático operando ponta a ponta apenas sob as 5 condições cumulativas (`D2B-09`) e matriz `D2B-08` (`8A`), mantendo aprovação manual para meios sem convite.
5. Suíte automatizada da Etapa 2B + regressão integral das Etapas 1 e 2 aprovadas, sem antecipação da Etapa 3 (Expo) ou Etapa 4 (`D2B-06`/vídeos).

### 7.7 Riscos e Limitações Declaradas
- **`[Risco]`** Preview isolado do AI Studio (`server.ts` Express+Vite na porta `3000`) não executa `next start` standalone nem SSL/DNS público real; SEO real no Googlebot e Universal Links dependem do ambiente hospedado externo com o domínio público escolhido pelo fundador (`D2B-01`).
- **`[Risco]`** Publicação real da Etapa 2B em produção aberta exige conclusão prévia da adaptação de produção pendente na Etapa 2 (substituição do adaptador `isolated_pglite_local_auth` pelo Supabase Auth/GoTrue e MFA reais).
- **`[Risco]`** Durante a implantação da Etapa 2B, será obrigatório substituir a regra provisória de `churches_read_public` / `public_churches_directory_view` da Etapa 1 (que hoje não restringem por `verification_status`) para cumprir `D2B-02` e `D2B-07`, além de ajustar `security.ts` para `web_consumer` com paridade institucional (`D2B-05`).
