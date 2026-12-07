# ADR-002 — Troca e Validação de Contexto Institucional entre Igrejas (`D-02` — Histórico Base)

> **ATUALIZAÇÃO DE GOVERNANÇA (07/12/2026):** Os princípios originais de `06/12/2026` (validação de contexto em tempo real no PostgreSQL/RLS, revogação imediata independente de JWT e múltiplos vínculos isolados) permanecem **integralmente preservados** e foram **complementados pela decisão do fundador em 07/12/2026** registrada na **[`ADR-002 (Revisão 1)`](./ADR-002-REV1-D02-vinculo-automatico-convite-rls.md)**, que institui o fluxo de **vínculo institucional automático via QR Code e endereço de convite** (mediante confirmação expressa do usuário, sem aprovação manual nesse canal e mantendo aprovação manual para solicitações sem convite autorizado). O texto original abaixo permanece preservado para rastreabilidade das Etapas 1 e 2.

- **ID da Decisão:** `D-02` *(derivada de `Governança §3.1, §9.1` e `OBS-23`)*
- **Status:** **Base Consolidada em 06/12/2026 e Complementada pela [`ADR-002-REV1`](./ADR-002-REV1-D02-vinculo-automatico-convite-rls.md) em 07/12/2026** *(fundamentou integralmente o escopo executado nas Etapas 1 e 2)*
- **Alternativa Selecionada:** **Alternativa A** *(mantida integralmente na `Rev.1`)*
- **Escopo de Aplicação:** Fundação PostgreSQL/RLS (`Etapa 1`), Painel Web (`Etapa 2`), Frente Web/PWA/QR (`Etapa 2B`), App Expo (`Etapa 3`) e Auditoria (`Etapa 5`)

---

## 1. Contexto
A regra de produto aprovada em `OBS-23` estabelece que um mesmo usuário pode manter múltiplos vínculos ativos com igrejas diferentes, operando institucionalmente **um contexto de igreja por vez**, sem vazamento cruzado. `Governança §9.1` e `OBS-23` exigiam definição técnica formal sobre como validar o contexto e garantir efeito imediato de revogações.

## 2. Decisão Aprovada pelo Fundador
Fica formalmente aprovada a **Alternativa A**:
1. **O contexto institucional será validado em tempo real no PostgreSQL/RLS.**
2. **Cada operação protegida deverá verificar no banco:**
   - a identidade autenticada obtida exclusivamente no servidor via `auth.uid()` (jamais por ID de usuário enviado pelo cliente);
   - a validade atual do vínculo (`church_memberships.status = 'active'` e `deleted_at IS NULL`);
   - a correspondência estrita com o contexto institucional selecionado para a operação (`p_context_church_id`, validado na cadeia completa de **14 elos** de `Governança §3`, incluindo cargo, ministério, unidade, recurso, permissão, ação, dados acessíveis, escopo, contexto e período `valid_from..valid_until` com `revoked_at IS NULL`).
3. **Efeito imediato de revogações:** qualquer encerramento/remoção/bloqueio de vínculo ou revogação/expiração de cargo ou permissão deverá **impedir imediatamente novas operações protegidas**, sem depender da expiração ou validade de *claims* antigos de JWT.

## 3. Consequências e Alinhamentos Arquiteturais
- **Contrato da função central RLS (`07` §7.3):** `authorize_14_links(...)` recebe `p_context_church_id` (contexto explícito da operação), obtém a conta exclusivamente via `auth.uid()`, e consulta o estado vivo em PostgreSQL (`accounts`, `church_memberships`, `church_roles`, `church_role_permissions`, `membership_role_assignments`).
- **Claims JWT não são fonte de autoridade institucional:** mesmo que um token JWT emitido anteriormente ainda esteja dentro da janela de expiração, nenhuma leitura ou mutação institucional prossegue se o registro correspondente no PostgreSQL já tiver sido revogado, encerrado ou vencido.
- **Critério obrigatório de teste (`Etapas 1, 3 e 5`):** validar explicitamente o cenário de revogação em tempo real enquanto o usuário mantém sessão/JWT ainda válido, comprovando bloqueio imediato na requisição subsequente e isolamento estrito entre Igreja A e Igreja B.

## 4. Riscos, Dependências e Pontos em Aberto
- **Desempenho sob carga:** validação em tempo real em todas as operações protegidas exige índices compostos adequados (`(user_id, church_id, status)`, `(membership_id, revoked_at, valid_until)`) na modelagem da Etapa 1 para manter baixa latência de RLS.
- **Sincronia de UX no cliente:** o App Expo e o Painel Web devem tratar respostas de revogação/contexto inválido (ex.: `403`/erro de contexto) limpando o contexto selecionado localmente sem tentar reenvio automático.
