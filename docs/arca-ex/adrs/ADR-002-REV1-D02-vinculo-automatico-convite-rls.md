# ADR-002 (Revisão 1) — Vínculo Automático por Convite Institucional (QR Code / Endereço de Convite) + Contexto em Tempo Real (`D-02 Rev.1`)

- **ID da Decisão:** `D-02` *(Revisão 1 formal aprovada em 07/12/2026)*
- **Status:** **Aprovada pelo Fundador** *(07/12/2026 — Preserva integralmente os fundamentos de contexto em tempo real da [`ADR-002` original](./ADR-002-D02-troca-contexto-institucional-rls.md) e harmoniza-se com a [`ADR-001 Rev.1`](./ADR-001-REV1-D01-tres-portas-entrada-v1.md))*
- **Escopo de Aplicação:** Especificação e construção futura da **Etapa 2B** (`Web/PWA/QR`), integração com **Etapa 3** (`App Expo`) e auditoria na **Etapa 5**, **sem alteração retroativa nas Etapas 1 e 2 já entregues**.

---

## 1. Contexto e Histórico Preservado

- **Decisão original consolidada (`06/12/2026` — Portão 0, [`ADR-002`](./ADR-002-D02-troca-contexto-institucional-rls.md)):**
  - Validou a **Alternativa A**: o contexto institucional entre múltiplas igrejas é validado **em tempo real no PostgreSQL/RLS**, verificando `auth.uid()`, vínculo `active` (`deleted_at IS NULL`) e a cadeia de **14 elos** (`authorize_14_links`), com efeito imediato de revogações independente de claims antigos de JWT.
  - Até `06/12/2026` (Etapas 1 e 2) e na formulação inicial da `D-01 Rev.1` (07/12/2026), todo ingresso em `church_memberships` exigia fila de aprovação manual (`status = 'pending'` → `decide_church_membership`), vedando criação de vínculo via QR Code (`OBS-02` e `OBS-26`).
- **Nova decisão formal aprovada pelo fundador (`07/12/2026` — `ADR-002 Rev.1`):**
  - O fundador aprovou expressamente que **cada igreja possa utilizar seu QR Code e endereço de convite institucional para receber novos membros com criação automática do vínculo institucional (`active`), sem fila de aprovação manual**.
  - Todas as regras de proteção em tempo real da `ADR-002` original (multi-igreja, isolamento de contexto, 14 elos, RLS, efeito imediato de revogações e ausência de cargos automáticos) permanecem integralmente válidas e obrigatórias.

---

## 2. Fluxo Oficial Aprovado (Convite Institucional / QR Code)

1. A igreja realiza seu cadastro institucional no ARKA EX (`public.churches`). Enquanto permanecer com `verification_status = 'pending'`, **não pode gerar nem ativar QR Code institucional** (`D2B-07`).
2. Somente após atingir `verification_status = 'verified'`, o gestor autorizado da igreja confirma e disponibiliza o **QR Code individual** e o **endereço de convite institucional** (`/i/<church_uuid>?c=<invite_code>` — `D2B-04`). *(Histórico `[Superado]`: rascunho anterior antes de `D2B-07` admitia disponibilidade imediata pós-cadastro sem verificação).*
3. A pessoa acessa pelo QR Code ou pelo endereço de convite correspondente.
4. A pessoa realiza **login** ou **cadastro** (preservando a origem da igreja e do convite).
5. A pessoa **confirma expressamente** que deseja participar daquela igreja como membro *(nunca há ingresso silencioso apenas por ler o QR ou abrir o link)*.
6. O sistema valida no servidor as **5 condições cumulativas (`D2B-07` + `D2B-09`)** e as regras de estado prévio (`D2B-08`):
   - **identidade autenticada** (`auth.uid()` + `accounts.status = 'active'` e `deleted_at IS NULL`) e **confirmação expressa** registrada;
   - **igreja de destino `verified`** (`verification_status = 'verified' AND deleted_at IS NULL`) — se perdeu verificação, não aceita novos convites;
   - **`accepting_memberships = true`** na igreja;
   - **convite específico ativo e válido** (não pausado, rotacionado ou revogado conforme `D2B-09`);
   - ausência de bloqueio (`'blocked'`), exigência de reabilitação/avaliação manual em `'removed_by_church'` / `'rejected'` (`D2B-08` Alt. `8A`) e prevenção de duplicidade para `'active'`.
7. O sistema cria automaticamente o vínculo institucional **`active`** em `public.church_memberships` (ou promove `'pending'`/`'ended_by_user'` conforme `D2B-08`), registrando sua origem institucional.
8. A pessoa é direcionada à experiência daquela igreja.

---

## 3. Regras Obrigatórias e Invioláveis da `ADR-002 Rev.1`

1. **Dispensa de aprovação manual no fluxo de convite:** o fluxo originado por QR Code ou endereço de convite institucional autorizado **não** passa por fila de aprovação manual individual da igreja.
2. **Confirmação expressa obrigatória da pessoa:** é estritamente proibido criar vínculo silenciosamente apenas ao escanear o QR Code, carregar a página pública ou concluir login/cadastro sem ato explícito de confirmação de participação na igreja.
3. **Prevenção de vínculos duplicados:** o banco e o fluxo devem impedir criação de segundo vínculo ativo ou pendente paralelo para a mesma `(account_id, church_id)` — mantendo e aproveitando a trava já existente na Etapa 1 (`idx_memberships_active_pending_blocked_unique`).
4. **Rastreabilidade de origem obrigatória:** toda criação automática por convite deve registrar a **origem do vínculo**, incluindo identificação da **igreja** (`church_id`) e do **convite / QR Code** utilizado (canal/origem e identificador do convite/referência + trilha em `security_audit_logs`).
5. **Zero cargos, funções, ministérios ou permissões administrativas pelo QR Code:** o QR Code/convite **NUNCA** insere registros em `membership_role_assignments`, `church_roles`, `church_ministries` ou `church_units` e **NUNCA** atribui autoridade administrativa, pastoral ou de moderação.
6. **Somente permissões básicas de vínculo de membro:** a pessoa ingressa exclusivamente com o status de vínculo institucional **`active`** básico (`has_active_church_membership(church_id) = true`), mantendo **zero** permissões privilegiadas nos 14 elos.
7. **Preservação integral dos 14 elos, RLS e validação em tempo real:** `authorize_14_links(...)`, validação de `p_context_church_id` em PostgreSQL/RLS, efeito imediato de revogações/remoções (`revoke_membership_or_role`) independente de JWT e sigilo/isolamento entre dados de igrejas permanecem 100% intactos.
8. **Verificação institucional obrigatória e independente (`D2B-07`):** o uso de QR Code ou convite **não** altera `churches.verification_status` (a verificação soberana permanece exclusiva do Painel Soberano com 2FA `aal2`); além disso, igreja com `verification_status = 'pending'` **não pode gerar nem ativar QR Code**, somente igreja `verified` pode gerar/compartilhar QR (após confirmação do gestor) e aceitar auto-vínculos, e a **perda de verificação** cessa imediatamente a aceitação de novos vínculos por convite.
9. **Preservação de múltiplos vínculos em outras igrejas:** o ingresso automático na Igreja B preserva intactos quaisquer vínculos (`active` ou `pending`) e cargos que a pessoa já possua nas Igrejas A, C, etc.
10. **Proibição de remoção ou substituição automática de vínculos existentes:** aceitar um convite de nova igreja **jamais** encerra, remove ou substitui vínculos anteriores da pessoa em outras igrejas; cada igreja permanece isolada por contexto explícito (`ADR-002`).

---

## 4. Regra de Convivência: Quando a Aprovação Manual Continua Obrigatória

> **Verificação formal da regra de aprovação manual (Solicitações SEM convite institucional autorizado):**

- **Permanece estritamente obrigatória a aprovação manual (`status = 'pending'` → `decide_church_membership` no Painel da Igreja)** em **todos** os meios de solicitação de vínculo que **não** utilizem um QR Code ou endereço de convite institucional autorizado e válido, incluindo:
  1. Solicitação iniciada pela **busca interna do App Expo** (descoberta orgânica fora de convite);
  2. Solicitação iniciada na **página pública genérica da igreja** (ex.: chegada via Google ou navegação direta sem convite/QR autorizado ou caso a igreja tenha desativado o convite específico mantendo `accepting_memberships = true`, conforme regras consolidadas em `D2B-09`);
  3. Qualquer solicitação direta à tabela/fluxo padrão `request_church_membership` fora do RPC controlado de aceite de convite.
- Essa separação preserva o controle institucional quando alguém encontra a igreja apenas na vitrine aberta/busca sem portar o convite da própria comunidade.

---

## 5. Compatibilidade com a `D-01 Rev.1` e com os Contratos da Etapa 1 (Sem Alteração Retroativa)

### 5.1 Compatibilização com `D-01 Rev.1` (`ADR-001 Rev.1`)
- A **Porta 2 (Web/PWA)** e a **Porta 3 (QR Code exclusivo por igreja)** da `D-01 Rev.1` passam a suportar **dois modos complementares claramente distinguidos**:
  - **Descoberta Pública (ex.: Google):** exibe a página pública da igreja; solicitação de vínculo sem convite autorizado segue o fluxo manual (`pending`).
  - **Convite Institucional (QR Code ou endereço de convite oficial):** identifica a igreja e o convite de origem; após login/cadastro e **confirmação expressa**, ativa o vínculo básico automaticamente sem fila manual e direciona à experiência da igreja.
- A regra de **proibição de concessão automática de cargos/funções/ministérios/permissões administrativas via QR Code** e de **não criar vínculo sem confirmação expressa** continua absoluta.
- A revisão histórica de `OBS-02` e `OBS-26` fica formalmente delimitada: a vedação absoluta anterior a qualquer ativação via QR é **substituída exclusivamente** para o fluxo de **vínculo básico de membro por convite institucional com confirmação expressa**, mantendo-se **proibidos na Categoria E** o ingresso silencioso sem confirmação, a atribuição automática de cargos via QR e a auto-aprovação em solicitações orgânicas sem convite.

### 5.2 Compatibilidade com os Contratos Executados na Etapa 1 (`supabase/migrations/`)
- **Preservação das Etapas 1 e 2:** As migrações `20261206000100..001000` e os testes da Etapa 1 (`35/35`) e Etapa 2 **não são alterados retroativamente**.
- **Comportamento real dos contratos atuais da Etapa 1:**
  - `public.church_memberships` (`000400`) já possui `idx_memberships_active_pending_blocked_unique` impedindo duplicidade em `('pending', 'active', 'blocked')` com `deleted_at IS NULL`, além de `idx_memberships_realtime_ctx` para consulta em tempo real da `ADR-002`.
  - A trigger `trg_church_memberships_guard` (`guard_membership_transitions()`) e a policy RLS `memberships_insert_request_own` (`000800`) **bloqueiam** hoje qualquer `INSERT` direto do cliente (`authenticated`/`anon`) com `status <> 'pending'`.
- **Caminho seguro previsto exclusivamente para a futura Etapa 2B (migração aditiva, sem implementação agora):**
  1. **Manter bloqueado o `INSERT` direto do cliente** para `status = 'active'` (impedindo que qualquer usuário se aprove via REST/PostgREST direto em `church_memberships` sem convite válido).
  2. Adicionar colunas aditivas de rastreabilidade na tabela `church_memberships` (ex.: origem `membership_source` distinguindo solicitação manual de convite institucional/QR, identificador/referência do convite usado e timestamp de confirmação expressa) e estrutura/política de controle de convite da igreja.
  3. Implementar uma **RPC controlada `SECURITY DEFINER`** (ex.: `accept_church_invite(...)`) acessível apenas a `ROLE authenticated`, que lê `auth.uid()` no servidor, valida convite + conta ativa + igreja ativa + ausência de bloqueio `'blocked'` + confirmação expressa explícita, trata idempotência/não duplicidade e grava `status = 'active'` + origem + auditoria em `security_audit_logs`, com **zero** escrita em `membership_role_assignments`.

---

## 6. Condições, Exceções e Controles Consolidados (`D2B-07`, `D2B-08` e `D2B-09` — `[Decisão Consolidada]`)

Todas as regras operacionais complementares de verificação, reingresso e controle de convites foram formalmente aprovadas pelo fundador em [`05-REGISTRO-DECISOES-PENDENTES-E2B.md`](../etapa-2b-especificacao/05-REGISTRO-DECISOES-PENDENTES-E2B.md):
1. **`D2B-07` — Somente Igrejas Verificadas (`[Decisão Consolidada]`):** igreja `pending` pode realizar cadastro e acompanhar análise, **mas não pode gerar nem ativar QR Code institucional** (cadastro ≠ reconhecimento institucional). Apenas igreja `verified` pode gerar e compartilhar QR (após confirmação do gestor) e aceitar novos vínculos automáticos por convite; se perder verificação, cessa imediatamente a aceitação de novos convites enquanto suspensa/não verificada. *(Histórico `[Superado]`: `Opção 7A` que admitia QR/auto-vínculo enquanto `pending`).*
2. **`D2B-08` — Exceções de Reingresso por Estado Prévio (`Alternativa 8A — [Decisão Consolidada]`):**
   - `'active'`: mantém vínculo existente e seus cargos sem duplicar registro;
   - `'blocked'`: impede ingresso automático e manual;
   - `'removed_by_church'`: exige reabilitação/aprovação manual pela igreja (QR não reativa automaticamente);
   - `'rejected'`: exige nova avaliação manual pela igreja (QR não reativa automaticamente);
   - `'pending'`: convite autorizado válido + confirmação expressa permite ativação para `'active'`;
   - `'ended_by_user'`: permite retorno mediante novo convite autorizado + confirmação expressa, preservando rastreabilidade de origem.
3. **`D2B-09` — Controle, Rotação/Revogação e 5 Condições Cumulativas (`Alternativa 9A + Regra Complementar — [Decisão Consolidada]`):**
   - Gestor autorizado da igreja `verified` pode pausar, reativar, rotacionar código (invalidando o anterior) ou revogar convites antigos **sem alterar a página pública**, preservando identificação por `church_uuid` + código validável (`D2B-04`);
   - **Dois níveis independentes:** (a) desativar `accepting_memberships` bloqueia entradas por QR e solicitações públicas sem alterar vínculos ativos existentes; (b) controle específico do convite permite pausar/reativar/rotacionar apenas o QR sem precisar bloquear solicitações públicas quando `accepting_memberships = true`;
   - **5 condições cumulativas obrigatórias para vínculo via QR:** (1) igreja `verified`, (2) `accepting_memberships` ativo, (3) convite específico ativo e válido, (4) pessoa autenticada/cadastrada e (5) confirmação expressa da pessoa.
