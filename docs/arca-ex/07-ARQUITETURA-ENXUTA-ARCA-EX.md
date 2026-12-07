# 7. Arquitetura Enxuta da Arca EX (Exclusiva para Categoria A + Portões D Explicitados)

Esta arquitetura atende **exclusivamente aos requisitos aprovados na Categoria A** e às decisões expressamente aprovadas pelo fundador no **Portão 0 (`D-01 Rev.1` a `D-04` — [`ADR-001 Rev.1`](./adrs/ADR-001-REV1-D01-tres-portas-entrada-v1.md) a `ADR-004`)**, eliminando simuladores, motores especulativos, cobranças, analytics bloqueados, contagens públicas ocultas e integrações de IA não autorizadas, e mantendo estritamente isolado na Etapa 4 o que depende do **Portão Pré-Mídia (`D-05` e `PF-01`)**.

> **Aviso de governança:** As Etapas 1 e 2 já foram construídas em ambiente isolado (`PGlite`) sob a decisão original de 06/12/2026 e permanecem preservadas. A consolidação da **`D-01 Rev.1` (07/12/2026)** define a arquitetura-alvo das três portas de entrada **sem antecipar código de Web pública/PWA/QR ou Etapa 3 neste momento**.

---

## 7.1 Visão de Superfícies e Topologia Base (`Hub §11` + `D-01 Rev.1`)

```
+-----------------------------------------------------------------------+
|              TRÊS PORTAS DE ENTRADA INTEGRADAS (D-01 Rev.1)           |
|                                                                       |
|  [1] App Nativo Expo        [2] Navegador Web / PWA     [3] QR Code   |
|      (Android/iOS — E3)         (Etapa 2B — Domínio 1A)    e Convite    |
|  - Usuário final & visitante - Páginas públicas (verified Exclusivos/Igr.|
|  - Universal/App Links         index; pending noindex)   - SÓ verified  |
|  - Busca interna, Seguir,    - Identidade, programação,  (D2B-07) e     |
|    Vínculos manuais/convite    contatos, metadata,sitemap  church_uuid  |
|  - Meu Espaço Artístico      - Auth origem+convite +     (D2B-04)     |
|  - Vídeos Curtos (E4 pós       paridade D2B-03/05 (incl. - 5 condições  |
|    D-05 + PF-01)               gestão própria c/ 14 elos) & zero cargo|
|  * NUNCA dados financeiros * - Rota SEO != Convite (/i/)              |
|                                                                       |
|  [Admin] Painel Web Admin Next.js + 2FA — admin.<dominio> (1A)        |
|  - Gestão Institucional da Igreja (14 elos, vínculos, oração, QR)     |
|  - Gestão Soberana Gospel X (EXCLUSIVO web_admin + aal2: D-03, D-04)  |
+--------------------+----------------------------------+---------------+
                     |                                  |
                     | HTTPS + Token / Projeção Pública | HTTPS + Token + 2FA
                     v                                  v
+-----------------------------------------------------------------------+
|                 BACKEND OFICIAL ÚNICO — SUPABASE (Etapa 1)            |
|                                                                       |
|  - Supabase Auth: E-mail verificado + Google OAuth (Identidade única) |
|  - Projeção pública estrita de Igrejas (ZERO PII membros / ZERO fin.) |
|  - Edge Middleware / Edge Functions:                                  |
|      • Rate Limiting de Borda (Política/Auth E1 · Rotas E2–4 · Carga E5)|
|      • Validação de Capability/Audience (403 em rotas soberanas/fin.) |
|      • Fila idempotente de Notificações Essenciais                    |
|      • Orquestração Upload/Webhooks Bunny (SOMENTE Etapa 4 pós-D-05)  |
|  - PostgreSQL + Row Level Security (RLS 14 Elos — Default Deny):      |
|      • Isolamento completo dos 14 elos canônicos (Governança §3)      |
|      • Auditoria append-only (auth, vínculos, oração, moderação)      |
+------------------------------------+----------------------------------+
                                     | Somente Etapa 4 (pós D-05 + PF-01)
                                     v
+-----------------------------------------------------------------------+
|         MÍDIA PRÓPRIA — BUNNY STREAM (Condicionado a D-05 e PF-01)    |
|  - Armazenamento e Streaming HLS de vídeos próprios (zero VAST)       |
|  - Upload assinado server-side + webhook idempotente para Supabase    |
+-----------------------------------------------------------------------+
```

> **Decisões consolidadas `D-01 Rev.1` + `D-02 Rev.1` (`ADR-001 Rev.1` e `ADR-002 Rev.1` — 07/12/2026):** ARKA EX oferece **três portas de entrada integradas** (App Expo Android/iOS, Navegador Web/PWA com páginas públicas individuais e indexáveis de igrejas, e QR Code/endereço de convite exclusivo por igreja), mantendo validação de contexto em tempo real no PostgreSQL/RLS (`ADR-002`), ativação automática de **vínculo básico** por QR/convite apenas com **confirmação expressa** (zero cargos automáticos e verificação institucional independente) e **aprovação manual** para solicitações sem convite autorizado.

---

## 7.2 Matriz Completa de Rastreabilidade de Tabelas (Modelo × Requisito × Etapa)

**Regra absoluta de escopo:** Nenhuma tabela de Categorias **B, C ou E** (assinaturas, planos pagos ativos, split/escrow, `processed_webhooks`, Booster créditos, painéis/snapshots do `GX Analytics`, histórico de chat IA, Rádio Online, `artist_collaborations` ou `member_profiles`) deve existir nesta arquitetura.

As **24 tabelas** do modelo v1 dividem-se rigorosamente em **20 tabelas estruturais na Etapa 1** (pós-Portão 0 consolidado com `D-01` a `D-04`, 100% sem vídeo) e **4 tabelas de mídia na Etapa 4** (estritamente bloqueadas até o **Portão Pré-Mídia**: `D-05` + `PF-01`, aplicando `ADR-001`, `ADR-003` e `ADR-004`):

| # | Tabela | Bloco | Finalidade | Requisito Aprovado / Origem Notion | Etapa de Criação | Dependências | Situação (Liberada vs Decisão) |
|---|---|---|---|---|---|---|---|
| 1 | `accounts` | 1. Identidade | Conta única 1:1 com `auth.users`, `person_ref`, status, provedores e `deleted_at` | Req. 1, 3, 10 (`Cadastro §1–5`, `OBS-24`, `OBS-38`) | **Etapa 1** | `auth.users` (Supabase Auth) | **Liberada pós-Portão 0** |
| 2 | `public_profiles` | 1. Identidade | Identidade pública opcional separada dos dados privados de `accounts`/`auth.users` | Req. 2 (`Cadastro §6–9`, `OBS-14`) | **Etapa 1** | `accounts` | **Liberada pós-Portão 0** |
| 3 | `user_blocks` | 1. Identidade | Bloqueio pessoal entre usuários autenticados (independente de denúncia) | Req. 22 (`Governança §11`, `OBS-27`) | **Etapa 1** | `accounts` | **Liberada pós-Portão 0** |
| 4 | `churches` | 2. Perfis | Perfil Igreja institucional, Bio pública, aceitação manual de vínculo sem convite (e suporte a convite QR/link via `ADR-002 Rev.1`), `plan_tier = 'basico'`, status verificação | Req. 14, 16 (`Perfil Igreja §2–3, §9`, `OBS-11`, `OBS-35`) | **Etapa 1** | `accounts` (responsável fundador) | **Liberada pós-Portão 0** |
| 5 | `artist_profiles` | 2. Perfis | *Meu Espaço Artístico* (núcleo básico), vitrine, qualificação manual e trava `operational_tier` | Req. 15, 16 (`Perfil Artista §0.1–0.11`, `OBS-10`, `OBS-40`) | **Etapa 1** | `accounts` | **Liberada pós-Portão 0** |
| 6 | `follows` | 3. Governança | Relação Seguir / Deixar de seguir Igreja ou Artista (zero vínculo/autoridade) | Req. 5 (`Hub §14`, `Vínculo §5`, `Cadastro §11`) | **Etapa 1** | `accounts`, `churches`/`artist_profiles` | **Liberada (`ADR-004`: contagens públicas de seguidores ocultas na V1)** |
| 7 | `church_memberships` | 3. Governança | Vínculo Usuário ↔ Igreja (`pending`, `active`, `rejected`, `ended_by_user`, `removed_by_church`, `blocked`) — zero Perfil Membro | Req. 11, 12 (`Vínculo §1–16`, `OBS-01`, `OBS-02`, `OBS-03`, `OBS-36`) | **Etapa 1** *(extensão de origem/convite prevista na E2B)* | `accounts`, `churches` | **Liberada (`ADR-002 Rev.1`: RLS em tempo real + convite QR c/ confirmação expressa e aprovação manual fora de convite)** |
| 8 | `church_units` | 3. Governança | Elo 7 (`Unidade/Local`): sede/congregações configuráveis pela igreja sem UI complexa na v1 | Req. 8, 14 (`Governança §3`, `Perfil Igreja §12`) | **Etapa 1** | `churches` | **Liberada pós-Portão 0** *(UI multisede completa fica em **B**)* |
| 9 | `church_ministries` | 3. Governança | Elo 6 (`Ministério/Departamento`): estrutura interna autônoma configurável pela igreja | Req. 8, 14 (`Governança §3`, `Governança §3.1.1`) | **Etapa 1** | `churches`, `church_units` | **Liberada pós-Portão 0** |
| 10 | `church_roles` | 3. Governança | Elo 5 (`Função/Cargo`): catálogo de funções definido pela própria igreja | Req. 8, 14 (`Governança §3`, `OBS-35`) | **Etapa 1** | `churches` | **Liberada pós-Portão 0** |
| 11 | `church_role_permissions` | 3. Governança | Elos 8–11 (`Recurso`, `Permissão`, `Ação`, `Dados acessíveis`): matriz declarativa por papel com default deny | Req. 8 (`Governança §2, §3`) | **Etapa 1** | `church_roles` | **Liberada pós-Portão 0** |
| 12 | `membership_role_assignments` | 3. Governança | Elos 4–7 e 12–14 (`Vínculo`, `Função`, `Ministério`, `Unidade`, `Escopo`, `Contexto`, `Período`) | Req. 8, 11 (`Governança §3`, `OBS-23`) | **Etapa 1** | `church_memberships`, `church_roles`, `church_ministries`, `church_units` | **Liberada (`ADR-002` — `D-02` Alternativa A: revogação bloqueia imediatamente no RLS)** |
| 13 | `prayer_requests` | 4. Conteúdo/Oração | Pedidos de oração privados vinculados a vínculo `active` com níveis de visibilidade isolados | Req. 12, 13 (`Governança §4–6`, `Vínculo §7`, `OBS-03`) | **Etapa 1** | `church_memberships`, `churches`, `accounts` | **Liberada (`ADR-002` aplicada ao contexto institucional em tempo real)** |
| 14 | `prayer_responses` | 4. Conteúdo/Oração | Respostas e acompanhamento auditável dos pedidos de oração dentro do escopo autorizado | Req. 13 (`Governança §4–6`) | **Etapa 1** | `prayer_requests`, `accounts` | **Liberada pós-Portão 0** |
| 15 | `church_contents` | 4. Conteúdo/Oração | Comunicados, avisos, textos e galerias de fotos da igreja (conteúdo **não-vídeo** nas Etapas 2–3) | Req. 14 (`Perfil Igreja §3`) | **Etapa 1** | `churches`, `church_units`, `church_ministries`, `accounts` | **Liberada pós-Portão 0 para não-vídeo** *(vídeo próprio da igreja aguarda Etapa 4 pós-`D-05`)* |
| 16 | `artist_portfolio_items` | 4. Conteúdo/Oração | Portfólio não-vídeo do *Meu Espaço Artístico* (fotos, releases, links externos, ficha de músicas sem streaming Bunny) | Req. 15 (`Perfil Artista §6`, `OBS-40`) | **Etapa 1** | `artist_profiles` | **Liberada pós-Portão 0 para não-vídeo** *(vídeos hospedados no Bunny aguardam Etapa 4 pós-`D-05`)* |
| 17 | `moderation_reports` | 5. Moderação/Auditoria | Denúncias com controle central (`profile`, `church_content` nas E2–3; `video`, `comment` na E4), estados (`received`, `in_review`, `awaiting_clarification`, `decision_made`, `closed`), prioridades (`critical`, `high`, `normal`, `low`) e sigilo do denunciante | Req. 22 (`Governança §11`, `OBS-27`, `Vídeos Curtos §10`, `ADR-003`) | **Etapa 1** | `accounts` | **Liberada (`ADR-003` — `D-03` Alternativa B + política aprovadas); alvos de vídeo aguardam Portão Pré-Mídia (`D-05` + `PF-01`)** |
| 18 | `moderation_actions_audit` | 5. Moderação/Auditoria | Registro append-only de decisões, esclarecimentos, 6 sanções proporcionais e medidas preventivas graves | Req. 22 (`Governança §11`, `OBS-27`, `Vídeos Curtos §10.3`, `ADR-003`) | **Etapa 1** | `moderation_reports`, `accounts` | **Liberada (`ADR-003` consolidada; exclui `PF-03`)** |
| 19 | `security_audit_logs` | 5. Moderação/Auditoria | Trilha append-only de auth/recuperação (`OBS-38`), vínculos, cargos, oração e aprovações (zero segredos/PII em excesso) | Req. 3, 8, 10, 16 (`OBS-38`, `Governança §4–9`) | **Etapa 1** | `accounts` | **Liberada pós-Portão 0** |
| 20 | `essential_notifications` | 5. Moderação/Auditoria | Fila idempotente (`event_key` único) para eventos essenciais com preferência/opt-out | Req. 23 (`Vínculo §10`, `Motores §12.1`) | **Etapa 1** | `accounts` | **Liberada para vínculo/oração (E2–3); eventos de vídeo e notificação ao autor (`D-03`) aguardam Portão Pré-Mídia (E4)** |
| 21 | `videos` | 6. Mídia Própria (`D-05`) | Metadados de Vídeos Curtos (`≤ 3:00`) e vídeos `> 3:00` vinculados ao Bunny Stream (sempre públicos quando publicados) | Req. 6, 19, 20 (`Vídeos Curtos`, `GX Vídeos`, `OBS-07`, `OBS-22`) | **Etapa 4** | `accounts`, `churches`, `artist_profiles`, Bunny Stream | **BLOQUEADA até Portão Pré-Mídia — Depende de `D-05` (`PD-01, 03 Expo, 04, 05, 06`, `OBS-32`) + `PF-01`** |
| 22 | `video_comments` | 6. Mídia Própria (`D-05`) | Comentários públicos em vídeos publicados | Req. 19 (`Vídeos Curtos §8–10`) | **Etapa 4** | `videos`, `accounts`, `user_blocks` | **BLOQUEADA até Portão Pré-Mídia — Depende de `D-05` + `PF-01` (já aplicando `ADR-003`)** |
| 23 | `video_likes` | 6. Mídia Própria (`D-05`) | Curtidas autenticadas em vídeos publicados (unicidade por usuário; **contagem pública oculta na V1**) | Req. 19 (`Vídeos Curtos §8`, `ADR-004`) | **Etapa 4** | `videos`, `accounts` | **BLOQUEADA até Portão Pré-Mídia — Depende de `D-05` + `PF-01` (já aplicando `ADR-004`: sem contador público)** |
| 24 | `saved_video_refs` | 6. Mídia Própria (`D-05`) | Referência/atalho salvo pelo usuário (sem duplicar mídia nem download offline) | Req. 19 (`Vídeos Curtos §12.1`) | **Etapa 4** | `videos`, `accounts` | **BLOQUEADA até Portão Pré-Mídia — Depende de `D-05` + `PF-01`** |

---

## 7.3 Cadeia Canônica de Autorização — Mapeamento Integral dos 14 Elos (`Governança §3`)

Por determinação expressa de `Governança §3` (*"Nenhum outro documento deve reescrever esta cadeia com ordem diferente"*), a arquitetura preserva **integralmente, sem redução, fusão, omissão ou reordenação**, os **14 elos canônicos**:

`1. Pessoa → 2. Conta Gospel X → 3. Perfil → 4. Vínculo → 5. Função/Cargo → 6. Ministério/Departamento → 7. Unidade/Local → 8. Recurso → 9. Permissão → 10. Ação → 11. Dados acessíveis → 12. Escopo → 13. Contexto → 14. Período`

### Mapeamento Relacional, RLS e Verificação por Elo

| # | Elo Canônico (`Governança §3`) | Estrutura no Banco / Auth | Regra de Aplicação em RLS / SQL | Critério / Caso de Teste Obrigatório |
|---|---|---|---|---|
| **1** | **Pessoa** | `accounts.person_ref` vinculado 1:1 a `auth.users.id` | Identifica titular único sem duplicar pessoa entre perfis ou provedores; auditoria rastreia `person_ref`/`account_id` | Mesma pessoa entrando por Google ou e-mail verificado não cria autoridade duplicada nem acessa dados de outra `person_ref` |
| **2** | **Conta Gospel X** | `accounts` (`id`, `status`, `email_verified_at`, `auth_providers`, `deleted_at`) + claim `capability` | Exige `auth.uid() = accounts.id`, `status = 'active'`, `deleted_at IS NULL`; bloqueia rotas admin/financeiras se `capability = 'mobile'` (`403`) | Visitante (`NULL`) falha em mutações; conta encerrada falha em qualquer leitura privada; token mobile recebe `403` em rota admin |
| **3** | **Perfil** | `public_profiles`, `churches`, `artist_profiles` | Separação estrita (`Governança §3.3`): Usuário Final ≠ Perfil Igreja ≠ Perfil Artista; `artist_profiles.operational_tier` bloqueado contra autoalteração | Artista não vira membro nem acessa painel de igreja; tentativa direta de `PATCH operational_tier` é negada pelo RLS |
| **4** | **Vínculo** | `church_memberships` (`id`, `user_id`, `church_id`, `status`) | Exige `status = 'active'` para qualquer operação institucional na igreja; `pending/rejected/ended/removed/blocked` negam imediatamente | Usuário sem vínculo ou `pending` tentando enviar Pedido de Oração recebe bloqueio server-side sem criar vínculo |
| **5** | **Função/Cargo** | `church_roles` + `membership_role_assignments.role_id` | Papel pertence à `church_id` específica; vínculo ativo sem cargo não herda autoridade; recuperação de conta não transfere cargo (`OBS-38`) | Usuário com vínculo `active` comum não lê caixa de entrada de oração nem administra papéis da igreja |
| **6** | **Ministério/Departamento** | `church_ministries` + `membership_role_assignments.ministry_id` | Quando a atribuição restringe `ministry_id`, o acesso limita-se aos registros daquele ministério (ou `NULL` quando geral) | Líder do Ministério de Louvor não acessa dados/pedidos restritos a outro departamento/ministério |
| **7** | **Unidade/Local** | `church_units` + `membership_role_assignments.unit_id` | Isola operações quando a permissão for restrita a uma unidade/congregação (`unit_id`) dentro da igreja | Gestor autorizado somente na Unidade B não edita conteúdo nem vínculos da Unidade A |
| **8** | **Recurso** | `church_role_permissions.resource_code` (ex.: `prayer_requests`, `church_memberships`, `church_contents`, `church_roles`) | Função RLS exige correspondência exata entre o `resource_code` autorizado e a tabela/entidade alvo da operação | Cargo autorizado para `church_contents` não obtém acesso ao recurso `church_memberships` nem `prayer_requests` |
| **9** | **Permissão** | `church_role_permissions.permission_code` (`allow` explícito — padrão *deny by default*) | Sem linha explícita ativa na matriz de permissões daquele papel, o banco retorna `FALSE` | Cargo recém-criado sem permissões atribuídas nega qualquer consulta ou escrita privilegiada |
| **10** | **Ação** | `church_role_permissions.action_code` (`read`, `create`, `publish`, `edit`, `remove`, `respond`, `approve`, `administer`, `execute`) | Políticas SQL distintas para `SELECT`, `INSERT`, `UPDATE`, `DELETE` e RPCs específicas por verbo | Quem possui apenas `read`/`respond` em oração não consegue `approve` vínculos nem `remove` conteúdos |
| **11** | **Dados acessíveis** | Privilégios de coluna (`GRANT`/`REVOKE`), `views` restritas, funções controladas (`SECURITY DEFINER`/RPC) e políticas RLS de linha (ex.: `public_church_profiles_view`, filtro por `visibility_level`) | **PostgreSQL RLS controla acesso a linhas**; a proteção de campos/colunas sensíveis (`accounts.auth_email`, tokens, campos `pastoral_only`) é aplicada via privilégios específicos de coluna, `views` com projeção controlada ou funções/RPCs explícitas combinadas com RLS | Busca pública nunca retorna e-mail/telefone privados de `accounts`; equipe comum nunca lê registros nem campos classificados como `pastoral_only` |
| **12** | **Escopo** | `membership_role_assignments.scope_type` (`church`, `unit`, `ministry`, `team`, `own_records`) + `prayer_requests.visibility_level` | Confere se o `scope_type` do papel cobre o alcance do registro (`row.church_id`, `row.unit_id`, `row.ministry_id`, `row.visibility_level`) | Usuário comum lê apenas `own_records` em `prayer_requests`; equipe com escopo `authorized_team` não lê `pastoral_only` |
| **13** | **Contexto** | `membership_role_assignments.context_type` (`global`, `church`, `group`, `content`, `relationship`) + contexto explícito da operação (`p_context_church_id` — `ADR-002`) | Exige correspondência em tempo real com `p_context_church_id`, vínculo `active` e cargo não revogado (`OBS-23` / `D-02` Alt. A), ignorando claims antigos de JWT após revogação | Usuário vinculado simultaneamente às Igrejas A e B operando no contexto A recebe negação total na Igreja B; após revogação, sessão com JWT antigo ainda válido é bloqueada imediatamente |
| **14** | **Período** | `membership_role_assignments.valid_from`, `valid_until`, `revoked_at` + `church_memberships.ended_at` | Exige `now() >= valid_from AND (valid_until IS NULL OR now() <= valid_until) AND revoked_at IS NULL` | Permissão com `valid_until` vencido ou `revoked_at` preenchido passa a falhar imediatamente no próximo request |

### Distinção Documental entre Pessoa (`Elo 1`) e Conta Gospel X (`Elo 2`)

No modelo v1, `accounts.person_ref` representa **Pessoa** (`Elo 1`) e `accounts.id` (1:1 com `auth.users.id`) representa **Conta Gospel X** (`Elo 2`):
1. **Manutenção da identidade única da pessoa:** `accounts.person_ref` é um identificador único, obrigatório e imutável gerado na criação da conta-base. Perfis e relacionamentos (`public_profiles`, `artist_profiles`, `church_memberships`, `church_roles`) referenciam a conta/titular sem jamais criar contas duplicadas por papel ou perfil (`Cadastro §1–6`).
2. **Convergência de entrada por e-mail e Google para a mesma conta:** o Supabase Auth vincula identidades (`auth.identities`: provedor `email` e provedor `google`) sob um mesmo `auth.users.id` quando o e-mail é verificado, convergindo para uma única linha em `accounts` (`1:1`). Não existe "usuário Google" separado de "usuário de e-mail" (`Cadastro §3–5`).
3. **Prevenção contra duplicação ou associação indevida de identidades:** garantida pela unicidade de e-mail verificado no Supabase Auth, restrições `UNIQUE` em `accounts.person_ref` e `artist_profiles.user_id`, e exigência obrigatória de verificação de posse de e-mail (`Cadastro §4`) antes de qualquer vinculação de provedor OAuth (impedindo sequestro prévio por e-mail não verificado).
   - *Avaliação de adequação vs eventual lacuna:* o modelo atual (`auth.users` 1:1 `accounts` com `person_ref` único) **atende integralmente aos requisitos aprovados para a v1**. Se em evolução futura surgir demanda para uma mesma pessoa física operar múltiplos e-mails verificados distintos sob um único `person_ref`, tal cenário exigiria **proposta técnica futura** de entidade separada `persons` (`1:N accounts`) com validação formal de titularidade — permanecendo fora da v1 e **sem** criação de tabela extra ou tratamento como decisão aprovada agora.
4. **Preservação na recuperação de conta:** o fluxo de recuperação (`Cadastro §4.1`, `OBS-38`) restaura exclusivamente a credencial de acesso da mesma linha `auth.users.id` / `accounts.id` (seguindo apenas o fluxo do provedor Google quando a conta é Google, sem criar senha paralela), preservando intactos `person_ref`, `church_memberships`, `membership_role_assignments` e `artist_profiles`. Recuperar acesso nunca transfere cargos ou titularidade institucional nem aceita dados públicos como prova de posse (`OBS-35`, `OBS-38`).

### Assinatura Conceitual da Função Central RLS (`ADR-002` — `D-02` Alternativa A Aprovada)

```sql
-- Assinatura conceitual cobrindo os 14 elos de Governança §3 sem aceitar ID de conta do cliente:
-- O identificador da conta é obtido EXCLUSIVAMENTE de auth.uid() no servidor (nunca por parâmetro).
-- ADR-002 (D-02 Alternativa A): p_context_church_id é validado em tempo real no PostgreSQL/RLS
-- contra church_memberships/membership_role_assignments; revogações bloqueiam de imediato sem depender do JWT.
authorize_14_links(
  p_profile_type       text,       -- Elo 3: Perfil ativo
  p_context_church_id  uuid,       -- Elos 4 & 13: Vínculo & Contexto ativo (D-02)
  p_target_unit_id     uuid,       -- Elo 7: Unidade/Local
  p_target_ministry_id uuid,       -- Elo 6: Ministério/Departamento
  p_resource_code      text,       -- Elo 8: Recurso
  p_permission_code    text,       -- Elo 9: Permissão
  p_action_code        text,       -- Elo 10: Ação
  p_data_tier          text,       -- Elo 11: Dados acessíveis (combinado a projeções/views/colunas)
  p_required_scope     text,       -- Elo 12: Escopo
  p_context_type       text        -- Elo 13: Contexto (church/group/content/relationship/global)
) RETURNS boolean;
-- Execução interna obrigatória server-side:
-- 1) v_account_id := auth.uid(); IF v_account_id IS NULL THEN RETURN false; END IF;
-- 2) Resolve Elos 1-2 em `accounts` (`person_ref`, `status = 'active'`, `deleted_at IS NULL`);
-- 3) Valida Elo 4 (`church_memberships.status = 'active'`), Elo 5 (`church_roles`) e Elo 14 (`valid_from..valid_until`, `revoked_at IS NULL`).
```

---

## 7.4 Separação Estrita entre Vídeos e Fundação Inicial (Portão Pré-Mídia: `D-05` + `PF-01`)

Para impedir acoplamento indevido ou ativação prematura de mídia, a arquitetura separa três camadas distintas:

1. **Camada A — Fundação Inicial sem Vídeos (Etapas 1, 2, Nova Frente Web/PWA/QR e Etapa 3 — pós-Portão 0 `D-01 Rev.1` / `D-02 Rev.1` a `D-04`):**
   - Identidade única, perfis públicos/privados, seguir, vínculos (manuais na busca e automáticos básicos por convite/QR mediante confirmação expressa), cadeia de 14 elos, pedidos de oração, comunicados/fotos de igreja (`church_contents`), vitrine/portfólio não-vídeo do artista (`artist_portfolio_items`), páginas públicas indexáveis de igrejas/SEO/PWA/QR Code (quando autorizada a construção da Etapa 2B), busca determinística de perfis/textos, bloqueio pessoal e fila idempotente de notificações de vínculo/oração.
   - **Zero** endpoint de upload Bunny Stream, **zero** player HLS/9:16 e **zero** tabela de streaming criada ou exposta. **A ausência de decisão sobre `D-05` / `PF-01` não bloqueia as etapas sem vídeo**, desde que nenhuma estrutura ou funcionalidade de vídeo seja antecipada.
2. **Camada B — Construção Estritamente Dependente do Portão Pré-Mídia (`D-05`, já aplicando `D-01 Rev.1`, `D-03` e `D-04`):**
   - Criação do schema de mídia (`videos`, `video_comments`, `video_likes`, `saved_video_refs`) somente na **Etapa 4**, após o fechamento do **Portão Pré-Mídia** pelo fundador decidindo `D-05`:
     - `PD-01`: tratamento exato de frações acima de `180,0s`;
     - `PD-03`: tecnologia/estratégia de player no **Expo** **e definição explícita sobre exibição ou não de vídeos na página pública Web/PWA da igreja (`D-01 Rev.1`)**;
     - `PD-04`: política de retenção ou expurgo do arquivo original;
     - `PD-05`: tetos numéricos anti-abuso e Circuit Breaker financeiro (~R$150/mês);
     - `PD-06` + `OBS-32`: dono funcional de vídeos `> 3:00` e fechamento de `Vídeos Curtos §19`.
   - *Diretrizes já aprovadas no Portão 0 aplicáveis à Etapa 4:* moderação com participação do autor para esclarecimentos em vídeos/comentários mantendo denunciante sigiloso e controle central (`ADR-003` / `D-03`), e ocultação de todas as contagens públicas (`ADR-004` / `D-04`).
3. **Camada C — Ativação Operacional Dependente do Bunny Stream (`PF-01` no Portão Pré-Mídia):**
   - Integração Edge Function ↔ Bunny Stream (tokens efêmeros server-side, validação de assinatura e idempotência de webhooks, URLs assinadas e confirmação contratual explícita de ausência de anúncios automáticos no plano contratado).

> **Regra de trava e não-aprovação tácita:** O fato de `Vídeos Curtos` possuir requisitos conceituais classificados na Categoria A **não autoriza** antecipar, implementar nem ativar upload, processamento, reprodução ou publicação de vídeos antes da resolução integral de `D-05` e confirmação de `PF-01` no **Portão Pré-Mídia**. Enquanto não houver decisão expressa, **`D-05` permanece registrada como pendente e nunca é considerada aprovada por ausência de resposta**.

---

## 7.5 Separação Estrita de Contadores e Métricas (`ADR-004` — Decisão `D-04` Aprovada)

Esta arquitetura consolida os três domínios distintos conforme decisão expressa **`D-04` aprovada pelo fundador (06/12/2026)**:

| Tipo | Origem Documental | Público-Alvo e Superfície | Situação Arquitetural Consolidada (`ADR-004`) |
|---|---|---|---|
| **1. Contadores Operacionais Internos Limitados do Proprietário** | `Hub §7` · `Governança §3.1.1` · `D-04` | Exclusivo do proprietário/gestão soberana no Painel Web Next.js com 2FA (`totais de usuários`, `igrejas`, `vínculos ativos`) | **LIBERADO (Etapa 2):** uso estritamente interno e limitado ao proprietário, sem administrar estrutura interna das igrejas e sem vazar para fora |
| **2. Métricas de Igreja e Artista + Analytics Avançado** | `GX Analytics §17` · `OBS-25` · `Perfil Artista §6` · `D-04` | Painéis/indicadores para perfis de Igreja, Artista ("Métricas básicas", "teste 2 meses") e `GX Analytics Engine` | **BLOQUEADAS / FORA DA V1:** zero tabela, endpoint, payload ou tela de métricas para igreja/artista ou analytics avançado na V1 |
| **3. Contagens Públicas de Feed e Perfis** | `Vídeos Curtos §11, §11.1` · `OBS-25` · `D-04` | Curtidas, visualizações (`views`), seguidores, contadores numéricos de comentários e demais números de engajamento | **OCULTAS NA V1:** todas as contagens públicas ficam ocultas na UI e não são expostas por endpoints públicos; tabelas relacionais retornam apenas estado booleano próprio do usuário (ex.: se segue/curtiu) |

---

## 7.6 Separação Estrita de Fronteiras Técnicas e Segurança Transversal

1. **Zero confiança no cliente:** toda chamada a Next.js Route Handler / Supabase Edge Function exige token válido + validação server-side + RLS ativa de 14 elos no PostgreSQL; páginas públicas de igreja (`D-01 Rev.1`) usam projeção pública estritamente filtrada, nunca expondo dados privados de membros, dados financeiros, dados administrativos ou contagens públicas (`ADR-004`).
2. **Defesa por Capability (`mobile` × `web_consumer` × `web_admin`) e Paridade de Permissões (`Governança §8` + `D2B-03` + `D2B-05`):** mantêm-se as três identificações de segurança (`mobile` Expo, `web_consumer` Web/PWA no domínio raiz e `web_admin` em `admin.<dominio>`). A capability **`web_consumer` não retira permissões institucionais legítimas**: o gestor autorizado pode administrar sua própria igreja pela Web/PWA (inclusive no celular) mediante validação server-side de `auth.uid()`, vínculo `active`, cargo, permissões (`authorize_14_links`) e contexto (`p_context_church_id`), não concedendo nenhum privilégio apenas pelo canal PWA *(histórico `[Superado]`: antigo bloqueio total `403` de `web_consumer` sobre gestão da própria igreja)*. Operações da **administração soberana da plataforma** (verificação `verify_church_institution`, `OBS-10`, moderação central `D-03`, contadores soberanos `D-04`, rotas `/soberano/*`) e rotas financeiras/administrativas sem permissão nos 14 elos retornam **`403 Forbidden`** para `web_consumer` e `mobile` (exigem `web_admin` + `aal2`, nunca baseando defesa em `User-Agent`).
3. **Separação estrita do QR Code, Convite, Verificação e Hosts (`D-01 Rev.1` × `D2B-01/04/07/08/09` × `ADR-002 Rev.1`):** sob a **Estrutura `1A`** aprovada em `D2B-01` (mantendo escolha e registro DNS do domínio em aberto para o fundador), páginas públicas (`/igrejas/<slug>`, seguindo `D2B-02` `2A` sem `Disallow: /igrejas/` no `robots.txt`), PWA e rotas distintas de convite institucional (`/i/<church_uuid>?c=<invite_code>` — identificador imutável `church_uuid` conforme `D2B-04`) operam no domínio raiz canônico, enquanto painéis administrativos/soberanos operam em `admin.<dominio>`. Somente igreja **`verified`** gera/ativa QR Code (`D2B-07`; `pending` não gera/ativa QR e perda de verificação cessa novos convites); o aceite exige as **5 condições cumulativas** e dois níveis de controle (`D2B-09`) + tratamento de reingresso `8A` (`D2B-08`), ativando vínculo **`active` básico** somente após **confirmação expressa** da pessoa, com zero cargos/permissões automáticas.
4. **Zero IA, Zero Analytics e Zero Contagens Públicas na V1:** nenhuma dependência de SDK de LLM (`@google/genai` removido do runtime), zero endpoint/dashboard de métricas para igreja/artista, zero analytics avançado e zero contagem pública exposta (`ADR-004`).
5. **Zero VAST/Monetização e Zero `PF-03`:** player HLS/nativo futuro sem SDK de anúncios nem gateway de pagamento; `Observador de Uso e Segurança (PF-03)` fora da V1 (`ADR-003`).
6. **Estratégia `D-02` consolidada (`ADR-002` — Alternativa A aprovada):** validação do contexto institucional em tempo real no PostgreSQL/RLS por operação protegida, garantindo bloqueio imediato após revogação sem depender da validade de claims antigos de JWT.
7. **Rate Limiting em Três Fases Coerentes (`Governança §9.3`):**
   - *Preparação arquitetural (Etapa 1):* definição formal dos limites por classe de endpoint e formato de resposta `429` sem vazamento de segredos/PII;
   - *Implementação efetiva por camada (Etapas 1–4):* rate limit nativo de Auth e borda base na Etapa 1, aplicação nas rotas/mutações de Admin, páginas públicas/QR e App nas etapas correspondentes, e emissão de upload Bunny Stream pós-`D-05` na Etapa 4;
   - *Validação de carga e aceite (`429`) (Etapa 5):* testes integrados de carga, abuso, SEO/cache PWA e conformidade de resposta `429`.
