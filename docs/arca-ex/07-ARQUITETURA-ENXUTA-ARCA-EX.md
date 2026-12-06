# 7. Arquitetura Enxuta da Arca EX (Exclusiva para Categoria A + Portões D Explicitados)

Esta arquitetura atende **exclusivamente aos requisitos aprovados na Categoria A**, eliminando simuladores, motores especulativos, cobranças, analytics bloqueados e integrações de IA não autorizadas, e isolando explicitamente o que depende do **Portão 0 (`D-01` a `D-04`, pré-Etapa 1)** e do **Portão Pré-Mídia (`D-05` e `PF-01`, além de `D-03` e `D-04`, pré-Etapa 4)**.

> **Aviso de fase:** Este documento especifica a arquitetura-alvo da reconstrução. **Nenhuma tabela SQL, função RLS, Edge Function ou tela foi implementada nesta etapa documental.**

---

## 7.1 Visão de Superfícies e Topologia Base (`Hub §11` + Portão `D-01`)

```
+-----------------------------------------------------------------------+
|                       CLIENTES DE SUPERFÍCIE                          |
|                                                                       |
|  [1] App Usuário Final & Visitante       [2] Painel Web Admin (Next)  |
|      (React Native / Expo — Etapa 3)         (Next.js + 2FA — Etapa 2)|
|  - Cadastro / Login / Recuperação        - Gestão Institucional Igreja|
|  - Visitante público + Busca interna     - Aprovação manual vínculos  |
|    (não-vídeo em E3; vídeos em E4)       - Resposta Pedido de Oração  |
|  - Seguir / Solicitar Vínculo            - Gestão Soberana Gospel X:  |
|  - Meu Espaço Artístico (não-vídeo E3)     • Verificar Igrejas        |
|  - Pedido de Oração (vínculo ativo)        • Aprovar Artista Profiss. |
|  - Vídeos Curtos (SOMENTE Etapa 4,         • Fila Denúncias (D-03)    |
|    condicionado a D-05 + PF-01)            • Contadores Hub §7 (D-04) |
|  * NUNCA recebe dados financeiros *                                   |
|                                                                       |
|  [?] Superfície Web Pública Usuário Final: PENDENTE DE D-01 (Portão 0)|
+--------------------+----------------------------------+---------------+
                     |                                  |
                     | HTTPS + Token (Capability/Aud)   | HTTPS + Token + 2FA
                     v                                  v
+-----------------------------------------------------------------------+
|                 BACKEND OFICIAL ÚNICO — SUPABASE (Etapa 1)            |
|                                                                       |
|  - Supabase Auth: E-mail verificado + Google OAuth (Identidade única) |
|  - Edge Middleware / Edge Functions:                                  |
|      • Rate Limiting de Borda (Política/Auth E1 · Rotas E2–4 · Carga E5)|
|      • Validação de Capability/Audience (403 se mobile em rota admin) |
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

> **Pendência aberta `D-01` (`Orbital PD-06`):** O `Hub §11` aprova explicitamente apenas **Painéis Administrativos em Next.js** e **App em React Native/Expo**. Se o fundador decidir no Portão 0 pela existência de uma **superfície Web pública para usuário final/visitante**, ela será adicionada sobre o mesmo backend Supabase/Next.js sem alterar o núcleo relacional ou a governança de 14 elos. Nenhuma alternativa está pré-decidida.

---

## 7.2 Matriz Completa de Rastreabilidade de Tabelas (Modelo × Requisito × Etapa)

**Regra absoluta de escopo:** Nenhuma tabela de Categorias **B, C ou E** (assinaturas, planos pagos ativos, split/escrow, `processed_webhooks`, Booster créditos, painéis/snapshots do `GX Analytics`, histórico de chat IA, Rádio Online, `artist_collaborations` ou `member_profiles`) deve existir nesta arquitetura.

As **24 tabelas** do modelo v1 dividem-se rigorosamente em **20 tabelas estruturais na Etapa 1** (após Portão 0 com `D-01` a `D-04` resolvidos, 100% sem vídeo) e **4 tabelas de mídia na Etapa 4** (estritamente bloqueadas até o **Portão Pré-Mídia**: `D-05` + `PF-01`, além de `D-03` e `D-04`):

| # | Tabela | Bloco | Finalidade | Requisito Aprovado / Origem Notion | Etapa de Criação | Dependências | Situação (Liberada vs Decisão) |
|---|---|---|---|---|---|---|---|
| 1 | `accounts` | 1. Identidade | Conta única 1:1 com `auth.users`, `person_ref`, status, provedores e `deleted_at` | Req. 1, 3, 10 (`Cadastro §1–5`, `OBS-24`, `OBS-38`) | **Etapa 1** | `auth.users` (Supabase Auth) | **Liberada pós-Portão 0** |
| 2 | `public_profiles` | 1. Identidade | Identidade pública opcional separada dos dados privados de `accounts`/`auth.users` | Req. 2 (`Cadastro §6–9`, `OBS-14`) | **Etapa 1** | `accounts` | **Liberada pós-Portão 0** |
| 3 | `user_blocks` | 1. Identidade | Bloqueio pessoal entre usuários autenticados (independente de denúncia) | Req. 22 (`Governança §11`, `OBS-27`) | **Etapa 1** | `accounts` | **Liberada pós-Portão 0** |
| 4 | `churches` | 2. Perfis | Perfil Igreja institucional, Bio pública, aceitação manual de vínculo, `plan_tier = 'basico'`, status verificação | Req. 14, 16 (`Perfil Igreja §2–3, §9`, `OBS-11`, `OBS-35`) | **Etapa 1** | `accounts` (responsável fundador) | **Liberada pós-Portão 0** |
| 5 | `artist_profiles` | 2. Perfis | *Meu Espaço Artístico* (núcleo básico), vitrine, qualificação manual e trava `operational_tier` | Req. 15, 16 (`Perfil Artista §0.1–0.11`, `OBS-10`, `OBS-40`) | **Etapa 1** | `accounts` | **Liberada pós-Portão 0** |
| 6 | `follows` | 3. Governança | Relação Seguir / Deixar de seguir Igreja ou Artista (zero vínculo/autoridade) | Req. 5 (`Hub §14`, `Vínculo §5`, `Cadastro §11`) | **Etapa 1** | `accounts`, `churches`/`artist_profiles` | **Liberada pós-Portão 0** *(exibição pública de contagem depende de `D-04`)* |
| 7 | `church_memberships` | 3. Governança | Vínculo Usuário ↔ Igreja (`pending`, `active`, `rejected`, `ended_by_user`, `removed_by_church`, `blocked`) — zero Perfil Membro | Req. 11, 12 (`Vínculo §1–16`, `OBS-01`, `OBS-02`, `OBS-03`, `OBS-36`) | **Etapa 1** | `accounts`, `churches` | **Depende de `D-02` (`OBS-23`)** para fixar estratégia de troca/invalidação de contexto ativo |
| 8 | `church_units` | 3. Governança | Elo 7 (`Unidade/Local`): sede/congregações configuráveis pela igreja sem UI complexa na v1 | Req. 8, 14 (`Governança §3`, `Perfil Igreja §12`) | **Etapa 1** | `churches` | **Liberada pós-Portão 0** *(UI multisede completa fica em **B**)* |
| 9 | `church_ministries` | 3. Governança | Elo 6 (`Ministério/Departamento`): estrutura interna autônoma configurável pela igreja | Req. 8, 14 (`Governança §3`, `Governança §3.1.1`) | **Etapa 1** | `churches`, `church_units` | **Liberada pós-Portão 0** |
| 10 | `church_roles` | 3. Governança | Elo 5 (`Função/Cargo`): catálogo de funções definido pela própria igreja | Req. 8, 14 (`Governança §3`, `OBS-35`) | **Etapa 1** | `churches` | **Liberada pós-Portão 0** |
| 11 | `church_role_permissions` | 3. Governança | Elos 8–11 (`Recurso`, `Permissão`, `Ação`, `Dados acessíveis`): matriz declarativa por papel com default deny | Req. 8 (`Governança §2, §3`) | **Etapa 1** | `church_roles` | **Liberada pós-Portão 0** |
| 12 | `membership_role_assignments` | 3. Governança | Elos 4–7 e 12–14 (`Vínculo`, `Função`, `Ministério`, `Unidade`, `Escopo`, `Contexto`, `Período`) | Req. 8, 11 (`Governança §3`, `OBS-23`) | **Etapa 1** | `church_memberships`, `church_roles`, `church_ministries`, `church_units` | **Depende de `D-02` (`OBS-23`)** para validação de contexto na função RLS |
| 13 | `prayer_requests` | 4. Conteúdo/Oração | Pedidos de oração privados vinculados a vínculo `active` com níveis de visibilidade isolados | Req. 12, 13 (`Governança §4–6`, `Vínculo §7`, `OBS-03`) | **Etapa 1** | `church_memberships`, `churches`, `accounts` | **Liberada pós-Portão 0** *(respeitando `D-02` para contexto)* |
| 14 | `prayer_responses` | 4. Conteúdo/Oração | Respostas e acompanhamento auditável dos pedidos de oração dentro do escopo autorizado | Req. 13 (`Governança §4–6`) | **Etapa 1** | `prayer_requests`, `accounts` | **Liberada pós-Portão 0** |
| 15 | `church_contents` | 4. Conteúdo/Oração | Comunicados, avisos, textos e galerias de fotos da igreja (conteúdo **não-vídeo** nas Etapas 2–3) | Req. 14 (`Perfil Igreja §3`) | **Etapa 1** | `churches`, `church_units`, `church_ministries`, `accounts` | **Liberada pós-Portão 0 para não-vídeo** *(vídeo próprio da igreja aguarda Etapa 4 pós-`D-05`)* |
| 16 | `artist_portfolio_items` | 4. Conteúdo/Oração | Portfólio não-vídeo do *Meu Espaço Artístico* (fotos, releases, links externos, ficha de músicas sem streaming Bunny) | Req. 15 (`Perfil Artista §6`, `OBS-40`) | **Etapa 1** | `artist_profiles` | **Liberada pós-Portão 0 para não-vídeo** *(vídeos hospedados no Bunny aguardam Etapa 4 pós-`D-05`)* |
| 17 | `moderation_reports` | 5. Moderação/Auditoria | Registro de denúncias (`profile`, `church_content` nas E2–3; `video`, `comment` somente na E4) | Req. 22 (`Governança §11`, `OBS-27`, `Vídeos Curtos §10`) | **Etapa 1** | `accounts` | **Depende de `D-03` (Portão 0)** (roteamento só proprietário vs +autor, SLA e sanções); alvos de vídeo dependem do **Portão Pré-Mídia (`D-05` + `PF-01`)** |
| 18 | `moderation_actions_audit` | 5. Moderação/Auditoria | Registro append-only de decisões e intervenções de moderação humana | Req. 22 (`Governança §11`, `OBS-27`, `Vídeos Curtos §10.3`) | **Etapa 1** | `moderation_reports`, `accounts` | **Depende de `D-03` (Portão 0)** para catálogo definitivo de sanções |
| 19 | `security_audit_logs` | 5. Moderação/Auditoria | Trilha append-only de auth/recuperação (`OBS-38`), vínculos, cargos, oração e aprovações (zero segredos/PII em excesso) | Req. 3, 8, 10, 16 (`OBS-38`, `Governança §4–9`) | **Etapa 1** | `accounts` | **Liberada pós-Portão 0** |
| 20 | `essential_notifications` | 5. Moderação/Auditoria | Fila idempotente (`event_key` único) para eventos essenciais com preferência/opt-out | Req. 23 (`Vínculo §10`, `Motores §12.1`) | **Etapa 1** | `accounts` | **Liberada para vínculo/oração (E2–3); eventos de vídeo dependem do Portão Pré-Mídia (`D-05` na E4)** |
| 21 | `videos` | 6. Mídia Própria (`D-05`) | Metadados de Vídeos Curtos (`≤ 3:00`) e vídeos `> 3:00` vinculados ao Bunny Stream (sempre públicos quando publicados) | Req. 6, 19, 20 (`Vídeos Curtos`, `GX Vídeos`, `OBS-07`, `OBS-22`) | **Etapa 4** | `accounts`, `churches`, `artist_profiles`, Bunny Stream | **BLOQUEADA até Portão Pré-Mídia — Depende de `D-05` (`PD-01, 03, 04, 05, 06`, `OBS-32`) + `PF-01`** |
| 22 | `video_comments` | 6. Mídia Própria (`D-05`) | Comentários públicos em vídeos publicados | Req. 19 (`Vídeos Curtos §8–10`) | **Etapa 4** | `videos`, `accounts`, `user_blocks` | **BLOQUEADA até Portão Pré-Mídia — Depende de `D-05`, `PF-01` e `D-03`** |
| 23 | `video_likes` | 6. Mídia Própria (`D-05`) | Curtidas autenticadas em vídeos publicados (unicidade por usuário) | Req. 19 (`Vídeos Curtos §8, §11`) | **Etapa 4** | `videos`, `accounts` | **BLOQUEADA até Portão Pré-Mídia — Depende de `D-05` + `PF-01`; exibição de contagem depende de `D-04`** |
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
| **13** | **Contexto** | `membership_role_assignments.context_type` (`global`, `church`, `group`, `content`, `relationship`) + parâmetro de igreja ativa (`D-02`) | Exige correspondência entre o contexto da operação e `active_church_id` (`OBS-23`: 1 igreja por operação) | Usuário vinculado simultaneamente às Igrejas A e B operando no contexto A recebe negação total ao tentar ler/gravar dados da Igreja B |
| **14** | **Período** | `membership_role_assignments.valid_from`, `valid_until`, `revoked_at` + `church_memberships.ended_at` | Exige `now() >= valid_from AND (valid_until IS NULL OR now() <= valid_until) AND revoked_at IS NULL` | Permissão com `valid_until` vencido ou `revoked_at` preenchido passa a falhar imediatamente no próximo request |

### Distinção Documental entre Pessoa (`Elo 1`) e Conta Gospel X (`Elo 2`)

No modelo v1, `accounts.person_ref` representa **Pessoa** (`Elo 1`) e `accounts.id` (1:1 com `auth.users.id`) representa **Conta Gospel X** (`Elo 2`):
1. **Manutenção da identidade única da pessoa:** `accounts.person_ref` é um identificador único, obrigatório e imutável gerado na criação da conta-base. Perfis e relacionamentos (`public_profiles`, `artist_profiles`, `church_memberships`, `church_roles`) referenciam a conta/titular sem jamais criar contas duplicadas por papel ou perfil (`Cadastro §1–6`).
2. **Convergência de entrada por e-mail e Google para a mesma conta:** o Supabase Auth vincula identidades (`auth.identities`: provedor `email` e provedor `google`) sob um mesmo `auth.users.id` quando o e-mail é verificado, convergindo para uma única linha em `accounts` (`1:1`). Não existe "usuário Google" separado de "usuário de e-mail" (`Cadastro §3–5`).
3. **Prevenção contra duplicação ou associação indevida de identidades:** garantida pela unicidade de e-mail verificado no Supabase Auth, restrições `UNIQUE` em `accounts.person_ref` e `artist_profiles.user_id`, e exigência obrigatória de verificação de posse de e-mail (`Cadastro §4`) antes de qualquer vinculação de provedor OAuth (impedindo sequestro prévio por e-mail não verificado).
   - *Avaliação de adequação vs eventual lacuna:* o modelo atual (`auth.users` 1:1 `accounts` com `person_ref` único) **atende integralmente aos requisitos aprovados para a v1**. Se em evolução futura surgir demanda para uma mesma pessoa física operar múltiplos e-mails verificados distintos sob um único `person_ref`, tal cenário exigiria **proposta técnica futura** de entidade separada `persons` (`1:N accounts`) com validação formal de titularidade — permanecendo fora da v1 e **sem** criação de tabela extra ou tratamento como decisão aprovada agora.
4. **Preservação na recuperação de conta:** o fluxo de recuperação (`Cadastro §4.1`, `OBS-38`) restaura exclusivamente a credencial de acesso da mesma linha `auth.users.id` / `accounts.id` (seguindo apenas o fluxo do provedor Google quando a conta é Google, sem criar senha paralela), preservando intactos `person_ref`, `church_memberships`, `membership_role_assignments` e `artist_profiles`. Recuperar acesso nunca transfere cargos ou titularidade institucional nem aceita dados públicos como prova de posse (`OBS-35`, `OBS-38`).

### Assinatura Conceitual da Função Central RLS (Pendente da ADR `D-02`)

```sql
-- Assinatura conceitual cobrindo os 14 elos de Governança §3 sem aceitar ID de conta do cliente:
-- O identificador da conta é obtido EXCLUSIVAMENTE de auth.uid() no servidor (nunca por parâmetro).
-- O mecanismo de transporte/validação de p_context_church_id (D-02 / OBS-23) permanece aberto até Portão 0.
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

1. **Camada A — Fundação Inicial sem Vídeos (Etapas 1 a 3 — pós-Portão 0 `D-01` a `D-04`):**
   - Identidade única, perfis públicos/privados, seguir, vínculos manuais, cadeia de 14 elos, pedidos de oração, comunicados/fotos de igreja (`church_contents`), vitrine/portfólio não-vídeo do artista (`artist_portfolio_items`), busca determinística de perfis/textos, bloqueio pessoal e fila idempotente de notificações de vínculo/oração.
   - **Zero** endpoint de upload Bunny Stream, **zero** player HLS/9:16 e **zero** tabela de streaming criada ou exposta. **A ausência de decisão sobre `D-05` / `PF-01` não bloqueia as Etapas 1, 2 e 3**, desde que nenhuma estrutura ou funcionalidade de vídeo seja antecipada.
2. **Camada B — Construção Estritamente Dependente do Portão Pré-Mídia (`D-05` + `D-03` + `D-04`):**
   - Criação do schema de mídia (`videos`, `video_comments`, `video_likes`, `saved_video_refs`) somente na **Etapa 4**, após o fechamento do **Portão Pré-Mídia** pelo fundador decidindo:
     - `PD-01`: tratamento exato de frações acima de `180,0s`;
     - `PD-03`: tecnologia/estratégia de player mobile no Expo;
     - `PD-04`: política de retenção ou expurgo do arquivo original;
     - `PD-05`: tetos numéricos anti-abuso e Circuit Breaker financeiro (~R$150/mês);
     - `PD-06` + `OBS-32`: dono funcional de vídeos `> 3:00` e fechamento de `Vídeos Curtos §19`;
     - `D-03`: encaminhamento final de denúncias de vídeo/comentário (proprietário-only vs proprietário + autor);
     - `D-04`: política sobre contagens públicas em vídeos.
3. **Camada C — Ativação Operacional Dependente do Bunny Stream (`PF-01` no Portão Pré-Mídia):**
   - Integração Edge Function ↔ Bunny Stream (tokens efêmeros server-side, validação de assinatura e idempotência de webhooks, URLs assinadas e confirmação contratual explícita de ausência de anúncios automáticos no plano contratado).

> **Regra de trava e não-aprovação tácita:** O fato de `Vídeos Curtos` possuir requisitos conceituais classificados na Categoria A **não autoriza** antecipar, implementar nem ativar upload, processamento, reprodução ou publicação de vídeos antes da resolução integral de `D-05` e confirmação de `PF-01` no **Portão Pré-Mídia** (além de `D-03` e `D-04`). Enquanto não houver decisão expressa, **`D-05` permanece registrada como pendente e nunca é considerada aprovada por ausência de resposta**.

---

## 7.5 Separação Estrita de Contadores e Métricas (`D-04`: `OBS-25` × `Hub §7` × `Vídeos Curtos §11`)

Esta arquitetura trata três naturezas distintas de números como domínios isolados, **proibindo que a previsão de um desbloqueie automaticamente os outros**:

| Tipo | Origem Documental | Público-Alvo e Superfície | Situação Arquitetural |
|---|---|---|---|
| **1. Contadores Operacionais Internos Soberanos** | `Hub §7` · `Governança §3.1.1` · `OBS-25 (Limite)` | Exclusivo do proprietário/gestão soberana no Painel Web Next.js com 2FA (`total de usuários`, `perfis de igreja`, `vínculos ativos`) | Previsto como observabilidade interna na **Etapa 2**, sem administrar estrutura interna das igrejas e sem vazar para perfis externos |
| **2. Métricas Pessoais / Gerenciais de Igrejas e Artistas** | `GX Analytics §17` · `OBS-25` · `Perfil Artista §6` | Painéis/indicadores para perfis de Igreja, Artista ("Métricas básicas", "teste 2 meses") e Patrocinador | **BLOQUEADAS.** Nenhuma tabela, endpoint ou tela de Analytics é implementada; a dúvida residual sobre `"Métricas básicas"` (`Perfil Artista §6`) permanece **aberta em `D-04`** |
| **3. Contagens Públicas de Feed e Perfis** | `Vídeos Curtos §11, §11.1` · `OBS-25` | Curtidas, comentários, compartilhamentos, views e quantidade de seguidores visíveis na interface pública | **PENDENTE EM `D-04`:** como `Vídeos Curtos §11.1` atribui a definição técnica dessas métricas ao bloqueado `GX Analytics Engine`, nenhuma contagem pública (especialmente `views`) é ativada antes de decisão expressa do fundador no Portão 0 |

---

## 7.6 Separação Estrita de Fronteiras Técnicas e Segurança Transversal

1. **Zero confiança no cliente:** toda chamada a Next.js Route Handler / Supabase Edge Function exige token válido + validação server-side + RLS ativa de 14 elos no PostgreSQL.
2. **Defesa por Capability Web vs Mobile (`Governança §8`):** tokens emitidos para o cliente mobile Expo nunca carregam capability `web_admin`; rotas administrativas/soberanas verificam capability + MFA/2FA no Supabase Auth (retornando `403 Forbidden` em acessos indevidos, nunca baseando defesa em `User-Agent`).
3. **Zero IA e Zero Analytics na v1:** nenhuma dependência de SDK de LLM (`@google/genai` removido do runtime) e zero endpoint/dashboard de `GX Analytics` exposto a perfis (`OBS-25`).
4. **Zero VAST/Monetização:** player HLS/nativo futuro sem SDK de anúncios nem gateway de pagamento.
5. **Estratégia `D-02` (`OBS-23`) sem pré-seleção:** até aprovação da ADR técnica no Portão 0, nenhuma escolha entre parâmetro explícito validado em banco, JWT Custom Claim versionado ou modelo híbrido é assumida como fechada.
6. **Rate Limiting em Três Fases Coerentes (`Governança §9.3`):**
   - *Preparação arquitetural (Etapa 1):* definição formal dos limites por classe de endpoint (auth, recuperação, vínculos, oração, mutações) e formato de resposta `429` sem vazamento de segredos/PII;
   - *Implementação efetiva por camada (Etapas 1–4):* rate limit nativo de Auth e borda base na Etapa 1, aplicação nas rotas/mutações de Admin e App nas Etapas 2–3, e aplicação em emissão de upload Bunny Stream pós-`D-05` na Etapa 4;
   - *Validação de carga e aceite (`429`) (Etapa 5):* testes integrados de carga, abuso e conformidade de resposta `429`.
