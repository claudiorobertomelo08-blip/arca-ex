# 3. Escopo Aprovado da Primeira Versão — Categoria A

Este documento lista **exclusivamente** o que possui aprovação expressa no Notion oficial e sustentação consistente para compor a **v1 da Arca EX**, aplicando o critério conservador (*se houver dúvida ou pendência bloqueante, não entra na v1 até decisão*).

---

## 3.1 Fundações Obrigatórias (Infraestrutura, Identidade & Segurança)

1. **Stack Oficial Imutável (`Etapa 1` / `Etapa 2` / `Etapa 3` / `Etapa 4`):**
   - **Backend único (`Etapa 1`):** Supabase (PostgreSQL, Auth, Row Level Security, Storage auxiliar não-vídeo quando aplicável, Edge Functions).
   - **Hospedagem e entrega de vídeos próprios (`Etapa 4`, condicionada ao Portão Pré-Mídia: `D-05` e `PF-01`, aplicando `D-01`, `D-03` e `D-04`):** Bunny Stream (metadados, autoria e permissões sempre no Supabase).
   - **Três portas integradas de acesso (`Hub §11` + `D-01 Rev.1` — `ADR-001 Rev.1` + `D2B-01 Estrutura 1A`):** *(Histórico preservado: em 06/12/2026 a `ADR-001` original definiu Expo único sem Web pública para as Etapas 1 e 2; em 07/12/2026 o fundador aprovou as três portas integradas e a Estrutura `1A` de hosts)*:
     - **Painel Web Administrativo / Institucional (Next.js — `Etapa 2` preservada, em `admin.<dominio>`):** gestão da Igreja (incluindo futuro módulo QR/convite na `Etapa 2B`) e Painel Soberano Gospel X com 2FA (`aal2`, verificação de igrejas, avaliação `OBS-10`, moderação `D-03` e contadores internos limitados `D-04`).
     - **Aplicativo Usuário Final / Visitante (React Native / Expo — Android/iOS — `Etapa 3`):** aplicativo móvel nativo oficial obrigatório na V1 (nunca substituído por WebView; consumo público, busca interna, seguir, vínculos, oração e publicação/consumo conforme etapas liberadas).
     - **Navegador Web / PWA Público + Páginas de Igrejas + QR Code (`ADR-001 Rev.1` — `Etapa 2B` futura, no domínio raiz canônico):** páginas públicas individuais de igrejas (`/igrejas/<slug>`, `D2B-02` Alt. `2A`: `verified` indexada + `sitemap.xml`; `pending` direta com aviso e `noindex, nofollow` sem bloqueio no `robots.txt`), instalação PWA, login/cadastro preservando origem/convite, **paridade de permissões com o App Expo** (`D2B-03`/`D2B-05`: gestor autorizado pode administrar a própria igreja via Web/PWA validando os 14 elos no servidor; soberano permanece isolado em `web_admin` + `aal2`) e **QR Code / endereço de convite exclusivo por igreja `verified`** (`/i/<church_uuid>?c=<code>` — `D2B-04`/`D2B-07`, 2 níveis de controle e 5 condições cumulativas `D2B-09`). *(Pendências restritas à escolha/registro DNS do domínio em `D2B-01` e aos vídeos da Etapa 4 em `D2B-06`).*

2. **Entrada Única e Identidade-Base (`Cadastro`):**
   - Cadastro e login por **E-mail + Senha** (com verificação obrigatória de e-mail por código/link) e **Continuar com Google**, convergindo para um único **Usuário Final**.
   - Separação estrita entre **dados privados de autenticação** (nunca pesquisáveis nem vazados em vínculos) e **identidade pública opcional** (nome público escolhido + telefone/WhatsApp e e-mail públicos opcionais).
   - Recuperação segura de acesso (`§4.1`, `OBS-35`, `OBS-38`): token/código temporário com limitação de tentativas, sem revelar existência de e-mail, sem criar senha paralela para contas Google, sem promoção automática de cargo e com log de auditoria sem segredos em claro.
   - Estado **Visitante** (não autenticado): descobre e visualiza conteúdos/perfis públicos; redirecionado ao cadastro/login ao tentar qualquer ação protegida.

3. **Governança, Cadeia de 14 Elos e RLS (`Governança`):**
   - Modelagem relacional respeitando integralmente a cadeia canônica de **14 elos** (`Pessoa → Conta → Perfil → Vínculo → Função/Cargo → Ministério/Departamento → Unidade/Local → Recurso → Permissão → Ação → Dados acessíveis → Escopo → Contexto → Período`).
   - Políticas **RLS** em todas as tabelas com padrão *deny by default*, validação server-side e proibição de confiar em identificadores enviados pelo cliente.
   - **Trava "Mobile sem dados financeiros" (`Governança §8`):** tokens destinados ao app mobile sem *capability* financeira retornam `403 Forbidden` em rotas sensíveis; cache offline mobile proibido para dados sensíveis (expirável e limpo no logout).
   - **Rate limiting na borda (`429 Too Many Requests` — `Governança §9.3`):** ciclo distribuído de forma única e coerente: **preparação arquitetural/política de limites** na `Etapa 1`, **implementação efetiva por rota/camada** nas `Etapas 1–4` (auth/borda base na E1, mutações Admin/App nas E2–E3, upload Bunny pós-`D-05` na E4) e **testes de carga e validação final de `429`** na `Etapa 5`; combinado com **soft delete** (`deleted_at` / `is_active = false`) e encerramento LGPD (`OBS-24`).

4. **Independência Sem IA Externa (`GX IA EX §2.1`):**
   - Todas as funcionalidades da v1 funcionam 100% de maneira determinística sem depender de LLM/IA externa.

---

## 3.2 Núcleo de Perfis e Relacionamentos Aprovados (v1)

5. **Relação Seguir vs Vínculo (`Cadastro`, `Vínculo`, `Hub §14` — `Etapa 1`, `Etapa 2`, `Etapa 3`):**
   - Botão **Seguir / Deixar de seguir** para Igrejas e Artistas (assinatura de conteúdo público, nunca cria vínculo nem autoridade; **contagem pública de seguidores oculta na V1 conforme `D-04` aprovada — `ADR-004`**).
   - **Vínculo Usuário ↔ Igreja (`ADR-002 Rev.1`):**
     - **Por QR Code ou endereço de convite institucional (igreja `verified` — `D2B-07`):** utilizando identificador imutável `church_uuid` + código validável (`D2B-04`) e atendendo às **5 condições cumulativas (`D2B-09`)** + regras de reingresso `8A` (`D2B-08`), após login/cadastro e **confirmação expressa da pessoa**, o sistema cria vínculo **`active` básico** automaticamente (sem fila manual), registrando origem, impedindo duplicidades, preservando múltiplos vínculos em outras igrejas e mantendo zero cargos/permissões administrativas (`verification_status` independente);
     - **Por outros meios sem convite autorizado** (busca interna ou entrada orgânica sem convite): permanece a solicitação explícita com aprovação e recusa estritamente **manuais** pela igreja (`OBS-02`, `OBS-26`).
   - Controle de estados (`pendente`, `ativo`, `recusado`, `encerrado pelo usuário`, `removido pela igreja`, `bloqueado`) + dois níveis independentes de controle (`D2B-09`: `accepting_memberships` geral vs pausa/reativação/rotação do convite específico).
   - **Múltiplos vínculos ativos isolados (`D-02` Alternativa A aprovada — `ADR-002`):** um usuário pode manter vínculo com várias igrejas simultaneamente, operando um contexto de igreja por vez (`OBS-23`) validado **em tempo real no PostgreSQL/RLS** a cada operação protegida; revogações bloqueiam novas operações imediatamente sem depender da validade de claims antigos de JWT.
   - Bloqueio estrito antes do envio para qualquer interação institucional sem vínculo ativo (`OBS-03`, `OBS-36`).

6. **Perfil Igreja — Recursos Essenciais (`Perfil Igreja` — `Etapa 1`, `Etapa 2` + `Nova frente Web/PWA/QR` + `Etapa 3`):**
   - Cadastro e verificação institucional básica + **Bio Pública da Igreja** (logo, capa, nome, descrição, denominação, endereço, horários de cultos/programação, contatos e links oficiais públicos).
   - **Página pública individual e política SEO (`D-01 Rev.1` + `D2B-02 Alt. 2A` + `D2B-07`):** URL/slug exclusivo; se `verified`, `200 OK` + `index, follow` + `sitemap.xml` e direito a gerar/ativar **QR Code dinâmico exclusivo** (após confirmação do gestor); se `pending`, acesso direto `200 OK` com aviso + `noindex, nofollow` (sem bloqueio no `robots.txt` e fora do `sitemap`), **sem gerar/ativar QR Code**; gestor autorizado pode administrar a própria igreja tanto no Painel Admin quanto via Web/PWA (`D2B-03`/`D2B-05`).
   - Visibilidade pública inicial sem meta mínima de membros (`OBS-11`).
   - Gestão manual de solicitações de vínculo sem convite autorizado (coexistindo com vínculo `active` básico automático via QR/endereço de convite com confirmação expressa na `ADR-002 Rev.1`), administração autônoma de funções/ministérios/departamentos/unidades internos e sucessão do responsável sem interferência do Gospel X (`OBS-35`).
   - Publicação oficial de comunicados/avisos, textos e fotos/galerias (`church_contents`) com isolamento por igreja e auditoria de quem publicou/editou. *(Publicação de vídeos próprios da igreja ocorre apenas na **`Etapa 4`**, após `D-05` e `PF-01`, mantendo regra de vídeos publicados sempre públicos).*

7. **Pedido de Oração (`Governança §4–6`, `Vínculo §7` — `Etapa 1`, `Etapa 2`, `Etapa 3`):**
   - Exclusivo para usuário com vínculo ativo na igreja selecionada.
   - Níveis de privacidade selecionáveis pelo solicitante (`authorized_team`, `pastoral_only`, `church_shared`).
   - Ciclo de estados operacionais, resposta pela equipe autorizada dentro do escopo (`prayer_responses`), histórico do solicitante, auditoria de acessos e isolamento total (nunca aparece em busca/feeds públicos).

8. **Perfil Artista — Cantor — Núcleo Básico no *Meu Espaço Artístico* (`Perfil Artista` — `Etapa 1`, `Etapa 2`, `Etapa 3`):**
   - Criação independente de qualquer igreja, em plano Básico gratuito, dentro do ambiente único **Meu Espaço Artístico** (`OBS-40`).
   - Visibilidade pública inicial sem meta mínima de seguidores (`OBS-11`).
   - Vitrine profissional pública (nome artístico, bio, foto, capa, gêneros/estilos, redes/links, contatos profissionais públicos opcionais) e **portfólio não-vídeo** (`artist_portfolio_items`: fotos, releases, discografia declarativa e links). *(Portfólio com streaming de vídeo próprio no Bunny Stream pertence exclusivamente à **`Etapa 4`** após `D-05` e `PF-01`).*
   - Formulário de **qualificação profissional** para solicitar avaliação manual pela gestão Gospel X; envio não concede classificação nem libera recursos avançados automaticamente (`OBS-10`).
   - Divulgação autônoma de parcerias **Igreja ↔ Artista** em conteúdos próprios, sem controle administrativo cruzado (`OBS-29`).
   - **"Métricas básicas" e "teste 2 meses":** formalmente **bloqueados na V1** por decisão expressa **`D-04`** aprovada pelo fundador (`ADR-004`, alinhada a `OBS-25`).

9. **Painel Soberano Mínimo da Gestão Gospel X (`Next.js + 2FA` — `Etapa 2`):**
   - Fluxo de verificação institucional de novas Igrejas.
   - Fluxo de avaliação e aprovação manual da classificação **Artista Profissional / Consolidado** (`OBS-10`).
   - **Política de contadores e métricas (`D-04` aprovada — `ADR-004`):** libera **somente contadores operacionais internos e limitados para o proprietário** (`Hub §7`: totais de usuários, igrejas e vínculos ativos — sem administrar estrutura interna das igrejas); **mantém bloqueadas as métricas de igreja e artista na V1**; **mantém analytics avançado (`GX Analytics Engine`) fora da V1**; e **oculta todas as contagens públicas na V1** (curtidas, visualizações, seguidores e demais números de engajamento).

---

## 3.3 Descoberta, Mídia e Moderação Mínima (Com Fronteiras Conservadoras)

10. **Busca & Descoberta — Camada Interna Determinística (`Etapa 3` inicial + `Etapa 4` após `D-05`):**
    - Porta universal única acessível a visitantes e usuários autenticados (`OBS-18`).
    - Filtros aprovados: **Tudo** (padrão), **Músicas**, **Pregações** e **Igrejas** (**zero** filtro `"Orações"` — `OBS-20`).
    - Na **Etapa 3** (pré-mídia), busca determinística cobre estritamente o escopo documental já aprovado para esta fase (**Igrejas e Artistas públicos**). Após destravamento da **Etapa 4 (`D-05`)**, incorpora os vídeos próprios indexados sob `Músicas` e `Pregações`. Eventual ampliação do Catálogo Interno (`Busca PF-04`) é específica da Busca (Etapa 3/4), não bloqueia a fundação e permanece fora até confirmação.
    - Nunca amplia permissões (`Buscar ≠ Conceder permissão`). *(Complemento externo Web/YouTube, classificação por IA e `Observador PF-03` permanecem fora da v1 inicial sem autorização).*

11. **Vídeos Curtos (`≤ 3:00`) + Pipeline Base GX Vídeos (`Etapa 4` — Estritamente Condicionada ao Portão Pré-Mídia: `D-05` + `PF-01`):**
    - Experiência vertical 9:16 com snap no **App Expo** (`D-01 Rev.1`), 1 áudio ativo por vez, pré-carregamento limitado e liberação de recursos fora da janela. *(A eventual exibição pública de vídeos na página Web/PWA da igreja depende da definição expressa de `D-05 PD-03` no Portão Pré-Mídia).*
    - Todos os vídeos publicados são públicos, sem cota numérica ou impulsionamento no lançamento (`OBS-05`, `OBS-06`).
    - Ciclo `draft → uploading → processando → publicado` no Bunny Stream + metadados no Supabase, zero anúncios de terceiros (`VAST` desativado).
    - Interações padrão: curtir, comentar, seguir, salvar referência/link (sem download offline), compartilhar link, denunciar e bloquear autor — **com todas as contagens públicas ocultas na V1** (curtidas, visualizações, seguidores e demais números de engajamento ocultos conforme **`D-04` aprovada**).
    - Retirada da circulação a pedido do titular / preservação histórica auditável (`OBS-24`).
    - **Bloqueio de construção/ativação:** Nenhuma tabela de streaming, endpoint de upload, player HLS ou publicação de vídeo pode ser construída ou ativada antes do fechamento formal do **Portão Pré-Mídia** pelo fundador sobre **`D-05`** (`PD-01`, `PD-03` incluindo fronteira Expo × Web/PWA pós-`D-01 Rev.1`, `PD-04`, `PD-05`, `PD-06` / `OBS-32`) e confirmação contratual/técnica do Bunny Stream (**`PF-01`**). A ausência de decisão sobre `D-05` não bloqueia as etapas sem vídeo, mas `D-05` permanece pendente e nunca é aprovada por omissão.

12. **Moderação na V1 (`D-03` Alternativa B + Política Operacional Aprovada — `ADR-003`) + Notificações Essenciais (`Etapa 1–4`):**
    - **Bloqueio pessoal** entre usuários autenticados (independente de denúncia — `Etapa 1/3`).
    - **Denúncia e Controle Central (`D-03` aprovada):**
      - A administração central recebe e mantém controle integral de todas as denúncias (perfis/conteúdos não-vídeo nas `Etapas 2/3`; vídeos/comentários na `Etapa 4` pós-Portão Pré-Mídia);
      - Nos casos de **vídeos e comentários** (`Etapa 4`), o autor poderá ser notificado e participar quando necessários esclarecimentos ou correções; o autor **não** pode decidir sozinho sobre denúncia do próprio conteúdo, nem apagar ou encerrar o registro; a identidade do denunciante **não** é revelada ao autor; **uma denúncia isolada não remove conteúdo automaticamente**;
      - **Prioridades e metas iniciais de primeira análise** *(explicitamente registradas como **metas operacionais, não garantias de atendimento ininterrupto**)*: **Crítica** (até 2h), **Alta** (até 24h), **Normal** (até 3 dias úteis), **Baixa** (até 5 dias úteis);
      - **Sanções proporcionais:** (1) orientação/advertência, (2) solicitação de correção, (3) remoção/ocultação do conteúdo, (4) restrição temporária de publicação/comentários, (5) suspensão temporária da conta, (6) suspensão definitiva em casos graves ou reincidência comprovada — podendo a administração adotar **medidas preventivas imediatas** em situações graves;
      - **Acompanhamento auditável:** `Recebida` → `Em análise` → `Aguardando esclarecimentos` → `Decisão tomada` → `Encerrada`, preservando histórico completo em `moderation_actions_audit`.
    - **Observador de Uso e Segurança (`Busca PF-03`):** expressamente **não incluído** na V1 sem autorização específica.
    - **Notificações essenciais** com fila idempotente (`Edge Function` — `Etapa 1`) e opt-out do usuário:
      - Ativadas nas `Etapas 2/3`: aprovação/decisão de vínculo e resposta de pedido de oração;
      - Ativadas somente na `Etapa 4` (pós-`D-05`): comentário em vídeo publicado e notificação ao autor em moderação (`D-03`).

---

## 3.4 Mapa Resumido de Destino por Etapa (Paridade `03` × `07` × `08` × `10`)

| Bloco de Escopo (`03`) | Etapa de Banco (`07`/`08`) | Etapa de Interface/Fluxo | Decisões Portão 0 (Aprovadas) e Portões Restantes |
|---|---|---|---|
| **1–3, 18. Infra, Auth, 14 Elos, Capability 403, Rate Limit e LGPD** | Etapa 1 | Etapa 1 (política/auth base), Etapas 2, 2B/3, 4 (rotas), Etapa 5 (carga/SEO `429`) | **Portão 0 consolidado:** `D-01 Rev.1` (`ADR-001-REV1` + `D2B-01 Estrutura 1A`), `D-02 Rev.1` (`ADR-002` + `ADR-002 Rev.1`: RLS em tempo real + convite QR c/ confirmação expressa) |
| **5, 6, 7, 9. Seguir, Vínculo, Igreja (não-vídeo), Oração, Painel Soberano, Página Pública/QR** | Etapa 1 | Etapa 2 (Next.js Admin preservada) + Nova frente Web/PWA/SEO/QR (`Etapa 2B`) + Etapa 3 (Expo) | **Portão 0 + Etapa 2B consolidados:** `D-01 Rev.1` (`D2B-01 Estrutura 1A`, pendente domínio/DNS), `D2B-02 (2A)`, `D2B-03`/`D2B-05` (paridade Web/PWA + soberano isolado), `D2B-04 (A)`, `D-02 Rev.1` + `D2B-07/08/09`, e `D-04` (`ADR-004`: contagens públicas ocultas) |
| **8. Artista — Meu Espaço Artístico (não-vídeo)** | Etapa 1 | Etapa 3 (Expo) + Etapa 2 (Avaliação Soberana) | **Portão 0 consolidado:** `D-04` (`ADR-004`: métricas bloqueadas e contagens públicas ocultas na V1) |
| **10. Busca Interna Determinística** | Etapa 1 | Etapa 3 (escopo já aprovado) + Etapa 4 (vídeos) | **Portão Pré-Mídia:** `D-05` (vídeos E4); **`Busca PF-04`** (pendente apenas para eventual expansão de catálogo) |
| **12. Bloqueio, Denúncia e Notificações Essenciais** | Etapa 1 | Etapa 2/3 (vínculo/oração/perfis) + Etapa 4 (vídeos) | **Portão 0 consolidado:** `D-03` (`ADR-003`: política completa aprovada; `PF-03` fora da V1); **Portão Pré-Mídia:** `D-05` (eventos de vídeo) |
| **11. Vídeos Curtos + Pipeline Bunny Stream** | **Etapa 4** | **Etapa 4** | **Portão Pré-Mídia (pré-E4 — PENDENTE):** **`D-05` (`PD-01, 03..06`, `OBS-32`) + `PF-01`** *(já aplicando `ADR-001 Rev.1`, `ADR-003` e `ADR-004`)* |
