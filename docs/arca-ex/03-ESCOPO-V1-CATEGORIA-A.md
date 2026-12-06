# 3. Escopo Aprovado da Primeira Versão — Categoria A

Este documento lista **exclusivamente** o que possui aprovação expressa no Notion oficial e sustentação consistente para compor a **v1 da Arca EX**, aplicando o critério conservador (*se houver dúvida ou pendência bloqueante, não entra na v1 até decisão*).

---

## 3.1 Fundações Obrigatórias (Infraestrutura, Identidade & Segurança)

1. **Stack Oficial Imutável (`Etapa 1` / `Etapa 2` / `Etapa 3` / `Etapa 4`):**
   - **Backend único (`Etapa 1`):** Supabase (PostgreSQL, Auth, Row Level Security, Storage auxiliar não-vídeo quando aplicável, Edge Functions).
   - **Hospedagem e entrega de vídeos próprios (`Etapa 4`, condicionada ao Portão Pré-Mídia: `D-05` e `PF-01`, além de `D-03` e `D-04`):** Bunny Stream (metadados, autoria e permissões sempre no Supabase).
   - **Clientes separados por superfície (`Hub §11`):**
     - **Painel Web Administrativo / Institucional (Next.js — `Etapa 2`):** gestão da Igreja, ambiente Web de gestão/Admin Soberano (aprovação manual de artistas e verificação de igrejas, fila de moderação do proprietário conforme `D-03`).
     - **Aplicativo Usuário Final / Visitante (React Native / Expo — `Etapa 3`):** consumo público, perfis, busca interna, vínculos, oração e publicação/consumo conforme etapas liberadas.
     - *(Decisão em aberto `D-01` / `Orbital PD-06` no Portão 0: o fundador decidirá se existirá ou não uma superfície Web pública complementar para usuário final/visitante além do App Expo).*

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
   - Botão **Seguir / Deixar de seguir** para Igrejas e Artistas (interesse/assinatura de conteúdo público, nunca cria vínculo nem autoridade; eventual exibição pública da contagem total depende de `D-04`).
   - **Vínculo Usuário ↔ Igreja** iniciado exclusivamente pela busca interna (zero QR Code).
   - **Plano Básico no lançamento para todos:** aprovação e recusa estritamente **manuais** pela igreja (`OBS-02`, `OBS-26`).
   - Controle de estados (`pendente`, `ativo`, `recusado`, `encerrado pelo usuário`, `removido pela igreja`, `bloqueado`) + opção da igreja ligar/desligar recebimento de novas solicitações.
   - **Múltiplos vínculos ativos isolados:** um usuário pode ter vínculo com várias igrejas simultaneamente, interagindo institucionalmente em um contexto de igreja por vez (`OBS-23` — mecanismo técnico exato de validação/troca de contexto depende da ADR **`D-02`** no Portão 0).
   - Bloqueio estrito antes do envio para qualquer interação institucional sem vínculo ativo (`OBS-03`, `OBS-36`).

6. **Perfil Igreja — Recursos Essenciais (`Perfil Igreja` — `Etapa 1`, `Etapa 2`, `Etapa 3`):**
   - Cadastro e verificação institucional básica + **Bio Pública da Igreja** (logo, capa, nome, descrição, denominação, endereço, horários de cultos, contatos e links oficiais).
   - Visibilidade pública inicial sem meta mínima de membros (`OBS-11`).
   - Gestão manual de solicitações de vínculo, administração autônoma de funções/ministérios/departamentos/unidades internos e sucessão do responsável sem interferência do Gospel X (`OBS-35`).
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
   - **"Métricas básicas" e "teste 2 meses":** permanecem **bloqueados** salvo decisão expressa contrária do fundador em **`D-04`** (`OBS-25`).

9. **Painel Soberano Mínimo da Gestão Gospel X (`Next.js + 2FA` — `Etapa 2`):**
   - Fluxo de verificação institucional de novas Igrejas.
   - Fluxo de avaliação e aprovação manual da classificação **Artista Profissional / Consolidado** (`OBS-10`).
   - **Separação estrita de contadores (`D-04`):** contadores operacionais internos mínimos previstos para Visão Soberana (`Hub §7`: quantidade simples de usuários, perfis de igreja e vínculos ativos — sem administrar estrutura interna das igrejas e visíveis apenas ao proprietário soberano) são distintos e **não liberam** métricas pessoais/gerenciais de igrejas/artistas (`GX Analytics §17`) nem contagens públicas de feed (`Vídeos Curtos §11`, em aberto em `D-04`).

---

## 3.3 Descoberta, Mídia e Moderação Mínima (Com Fronteiras Conservadoras)

10. **Busca & Descoberta — Camada Interna Determinística (`Etapa 3` inicial + `Etapa 4` após `D-05`):**
    - Porta universal única acessível a visitantes e usuários autenticados (`OBS-18`).
    - Filtros aprovados: **Tudo** (padrão), **Músicas**, **Pregações** e **Igrejas** (**zero** filtro `"Orações"` — `OBS-20`).
    - Na **Etapa 3** (pré-mídia), busca determinística cobre estritamente o escopo documental já aprovado para esta fase (**Igrejas e Artistas públicos**). Após destravamento da **Etapa 4 (`D-05`)**, incorpora os vídeos próprios indexados sob `Músicas` e `Pregações`. Eventual ampliação do Catálogo Interno (`Busca PF-04`) é específica da Busca (Etapa 3/4), não bloqueia a fundação e permanece fora até confirmação.
    - Nunca amplia permissões (`Buscar ≠ Conceder permissão`). *(Complemento externo Web/YouTube, classificação por IA e `Observador PF-03` permanecem fora da v1 inicial sem autorização).*

11. **Vídeos Curtos (`≤ 3:00`) + Pipeline Base GX Vídeos (`Etapa 4` — Estritamente Condicionada ao Portão Pré-Mídia: `D-05` + `PF-01`, além de `D-03` e `D-04`):**
    - Experiência vertical 9:16 com snap, 1 áudio ativo por vez, pré-carregamento limitado e liberação de recursos fora da janela.
    - Todos os vídeos publicados são públicos, sem cota numérica ou impulsionamento no lançamento (`OBS-05`, `OBS-06`).
    - Ciclo `draft → uploading → processando → publicado` no Bunny Stream + metadados no Supabase, zero anúncios de terceiros (`VAST` desativado).
    - Interações padrão: curtir, comentar, seguir, salvar referência/link (sem download offline), compartilhar link, denunciar e bloquear autor. *(Exibição de contagens públicas no feed depende de **`D-04`**).*
    - Retirada da circulação a pedido do titular / preservação histórica auditável (`OBS-24`).
    - **Bloqueio de construção/ativação:** Nenhuma tabela de streaming, endpoint de upload, player HLS ou publicação de vídeo pode ser construída ou ativada antes do fechamento formal do **Portão Pré-Mídia** pelo fundador sobre **`D-05`** (`PD-01`, `PD-03`, `PD-04`, `PD-05`, `PD-06` / `OBS-32`) e confirmação contratual/técnica do Bunny Stream (**`PF-01`**), além de **`D-03`** e **`D-04`**. A ausência de decisão sobre `D-05` não bloqueia as `Etapas 1–3` (desde que 100% sem vídeo/Bunny/upload/player), mas `D-05` permanece registrada como pendente e nunca é aprovada por omissão.

12. **Moderação Mínima de Lançamento + Notificações Essenciais (`Etapa 1–4`):**
    - **Bloqueio pessoal** entre usuários autenticados (independente de denúncia — `Etapa 1/3`).
    - **Denúncia** (perfis/conteúdos não-vídeo na `Etapa 2/3`; vídeos/comentários somente após `Etapa 4`) com registro auditável e remoção auditável sem punição automática por IA (`OBS-27`).
    - **Pendência bloqueante `D-03`:** O encaminhamento exato na v1 (somente fila do proprietário conforme `OBS-27` vs proprietário + autor conforme `Vídeos Curtos §10`), prazos (SLA), prioridades e sanções proporcionais ficam **abertos para decisão do fundador no Portão 0**.
    - **Notificações essenciais** com fila idempotente (`Edge Function` — `Etapa 1`) e opt-out do usuário:
      - Ativadas nas `Etapas 2/3`: aprovação/decisão de vínculo e resposta de pedido de oração;
      - Ativadas somente na `Etapa 4` (pós-`D-05`): comentário em vídeo publicado.

---

## 3.4 Mapa Resumido de Destino por Etapa (Paridade `03` × `07` × `08`)

| Bloco de Escopo (`03`) | Etapa de Banco (`07`/`08`) | Etapa de Interface/Fluxo | Portões/Decisões Ligadas |
|---|---|---|---|
| **1–3, 18. Infra, Auth, 14 Elos, Capability 403, Rate Limit e LGPD** | Etapa 1 | Etapa 1 (política/auth base), Etapas 2–4 (rotas), Etapa 5 (carga `429`) | **Portão 0 (pré-E1):** `D-02` (ADR contexto) e `D-01` (superfície Web) |
| **5, 6, 7, 9. Seguir, Vínculo, Igreja (não-vídeo), Oração, Painel Soberano** | Etapa 1 | Etapa 2 (Next.js) + Etapa 3 (Expo) | **Portão 0 (pré-E1):** `D-02`, `D-04` (contadores `Hub §7` vs métricas/contagens) |
| **8. Artista — Meu Espaço Artístico (não-vídeo)** | Etapa 1 | Etapa 3 (Expo) + Etapa 2 (Avaliação Soberana) | **Portão 0 (pré-E1):** `D-04` (confirmação do bloqueio de Métricas básicas) |
| **10. Busca Interna Determinística** | Etapa 1 | Etapa 3 (escopo já aprovado) + Etapa 4 (vídeos) | **Portão Pré-Mídia:** `D-05` (para vídeos na E4); `Busca PF-04` (apenas para eventual expansão de catálogo na E3/E4) |
| **12. Bloqueio, Denúncia e Notificações Essenciais** | Etapa 1 | Etapa 2/3 (vínculo/oração/perfis) + Etapa 4 (vídeos) | **Portão 0 (pré-E1):** `D-03` (roteamento/SLA moderação); **Portão Pré-Mídia:** `D-05` (eventos de vídeo) |
| **11. Vídeos Curtos + Pipeline Bunny Stream** | **Etapa 4** | **Etapa 4** | **Portão Pré-Mídia (pré-E4):** **`D-05` (`PD-01..06`, `OBS-32`) + `PF-01`**, além de `D-03` e `D-04` *(ausência de `D-05` não trava E1–E3 sem vídeo)* |
