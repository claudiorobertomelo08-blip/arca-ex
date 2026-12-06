# 08 — Preparação e Critérios de Transição para a Etapa 2 (Painel Administrativo Web Next.js + 2FA)

**Projeto:** ARKA EX (reconstrução enxuta do Gospel X EX)  
**Documento:** Transição formal **Etapa 1 → Etapa 2** *(sem implementação de código da Etapa 2)*  
**Data:** 06/12/2026  
**Situação da Etapa 2 neste momento:** **NÃO INICIADA.** Aguarda auditoria independente final do ChatGPT sobre a conclusão da Etapa 1 (incluindo verificação real em Deno 2.9.8) e autorização expressa do fundador.

---

## 1. Pré-Requisitos Obrigatórios para Liberar a Etapa 2

A execução técnica da Etapa 2 só pode ser iniciada após o cumprimento cumulativo de:
1. **Aprovação integral da Etapa 1 (`00` a `07`):** 9 migrações SQL, 20 tabelas, 16 enums, cadeia canônica de 14 elos (`authorize_14_links`), triggers automáticos `Auth → accounts`, validação HS256 estrita (`iss`, `aud`, `capability`), verificação negativa sem `@google/genai` e evidências executadas (`7/7` suítes Vitest / `35/35` testes em `PGlite` + `2/2` testes no runtime real `deno 2.9.8` + `tsc --noEmit` + `vite build` + `bun audit` zerado).
2. **Auditoria independente do ChatGPT** confirmando a resolução dos 6 pontos da rodada anterior e a execução real das 3 Edge Functions no runtime Deno.
3. **Ordem explícita do fundador** autorizando a abertura da Etapa 2 no ambiente isolado.
4. **Regra do Portão Pré-Mídia (`D-05` + `PF-01`):** a Etapa 2 **não** depende de decisão sobre vídeos (`D-05`/`PF-01`), desde que permaneça **100% sem vídeo, Bunny Stream, upload ou player**.

---

## 2. Arquitetura-Alvo da Etapa 2 (Baseada Exclusivamente na Fundação da Etapa 1)

Conforme [`07-ARQUITETURA-ENXUTA-ARCA-EX.md`](../07-ARQUITETURA-ENXUTA-ARCA-EX.md) e [`08-PLANO-CONSTRUCAO-ETAPAS.md`](../08-PLANO-CONSTRUCAO-ETAPAS.md), o painel administrativo Web em **Next.js + 2FA** deve operar em **duas visões estritamente isoladas**, consumindo exclusivamente o backend Supabase construído na Etapa 1:

### 2.1 Visão 1 — Painel Institucional da Igreja
- **Público e Capability:** membros com cargo ativo na igreja autenticados com token `web_admin` (`aud = ARKA_ADMIN_AUDIENCE`), `auth.uid()` resolvido exclusivamente no servidor e **validação em tempo real no PostgreSQL/RLS (`ADR-002`)** via `p_context_church_id`.
- **Funcionalidades autorizadas:**
  1. Edição de cadastro e Bio pública da igreja + controle de aceitação de solicitações (`churches`, `plan_tier = 'basico'`);
  2. Fila e decisão manual de vínculos pendentes (`decide_church_membership(...)` — `pending → active/rejected`, além de `revoke_membership_or_role(...)`);
  3. Gestão autônoma da estrutura interna de 14 elos: unidades (`church_units`), ministérios (`church_ministries`), funções/cargos (`church_roles`), matriz de permissões (`church_role_permissions`) e atribuições temporais (`membership_role_assignments`);
  4. Publicação e gestão de comunicados **exclusivamente não-vídeo** (`church_contents`: `text`, `notice`, `photo`, `gallery`);
  5. Caixa de entrada e resposta auditável a Pedidos de Oração (`prayer_requests`, `submit_prayer_response(...)`), respeitando estritamente `visibility_level` (`pastoral_only` oculto de líderes de ministério/equipe) e disparando `essential_notifications` para `prayer_response_received` / `membership_decided`.
- **Bloqueio `ADR-004`:** o Painel Institucional da Igreja **não exibe métricas de igreja, gráficos de engajamento nem contagens de seguidores**.

### 2.2 Visão 2 — Painel Soberano da Gestão Gospel X (`2FA / aal2` Obrigatório)
- **Público e Capability:** exclusivamente contas soberanas (`is_sovereign_admin()`), com `capability = 'web_admin'`, `aud = ARKA_ADMIN_AUDIENCE`, `iss = ARKA_JWT_ISSUER` e **`aal = 'aal2'` obrigatório** (verificado tanto na camada Edge/`admin-gateway` quanto no PostgreSQL/RPC).
- **Funcionalidades autorizadas:**
  1. Verificação institucional de igrejas (`churches.verification_status`);
  2. Fila de avaliação e aprovação manual de **Artista Profissional / Consolidado** (`artist_profiles.operational_tier` / `verification_status` — mantendo a trava `OBS-10` que impede autopromoção pelo artista);
  3. Fila central de denúncias (`ADR-003` — `D-03` Alt. B):
     - Estados exatos: `received → in_review → awaiting_clarification → decision_made → closed`;
     - Prioridades com exemplos orientativos e **metas iniciais operacionais** (`Crítica 2h`, `Alta 24h`, `Normal 3 dias úteis`, `Baixa 5 dias úteis` — explicitando na UI/documentação que são **metas operacionais, não garantias de atendimento ininterrupto**);
     - Aplicação das 6 sanções proporcionais e medidas preventivas graves via `submit_moderation_decision(...)`, gravando trilha *append-only* em `moderation_actions_audit` e preservando sigilo absoluto de `reporter_account_id`;
     - Respeito estrito a `ADR-003 §4.1`: **não criar na Etapa 2 prazos fixos para restrições/suspensões temporárias nem fluxo de contestação/revisão** enquanto não forem decididos pelo fundador;
     - Alvos na Etapa 2 restritos a não-vídeo (`account`, `public_profile`, `church`, `artist_profile`, `church_content`, `artist_portfolio_item`);
  4. **Contadores operacionais internos limitados do proprietário (`ADR-004`):** consumo exclusivo de `get_sovereign_operational_counters()` (`total_users`, `total_churches`, `total_active_memberships`), sem qualquer relatório ou snapshot analítico por igreja ou artista.

---

## 3. Contratos Técnicos Reutilizados da Etapa 1 & Rate Limiting Fase 2B

| Camada | Artefatos da Etapa 1 Reutilizados | Responsabilidade a Acrescentar na Etapa 2 |
|---|---|---|
| **Auth / Sessão** | Supabase Auth (`auth.users`, `auth.identities`, `trg_auth_*_sync_account`, `OBS-38`) | Fluxo Web Next.js Admin + desafio obrigatório de TOTP/2FA (`aal2`) antes de acessar rotas soberanas (`admin-gateway` + middleware Next.js). |
| **Borda Edge** | `supabase/functions/admin-gateway/index.ts` e `_shared/security.ts` | Integração dos Route Handlers / Server Actions com validação server-side de token (`iss`, `aud = arka_web_admin`, `capability = web_admin`, `aal2` soberano) e **Rate Limiting Fase 2B** nas mutações administrativas. |
| **Banco / RLS** | `authorize_14_links(...)` + RPCs (`decide_church_membership`, `revoke_membership_or_role`, `submit_prayer_response`, `submit_moderation_decision`, `get_sovereign_operational_counters`) | Nenhuma alteração destrutiva de schema; apenas consumo via `auth.uid()` real da sessão administrativa e troca reativa de `p_context_church_id` (sem confiar em cache/claims antigos após revogação). |
| **Auditoria / Notif.** | `security_audit_logs`, `moderation_actions_audit`, `essential_notifications`, `essential-notifications-dispatch` | Disparo controlado apenas de `membership_decided` e `prayer_response_received`, sanitização sem vazamento de tokens/PII e sigilo contínuo de `reporter_account_id`. |

---

## 4. Exclusões Absolutas da Etapa 2 (Proibição de Desvio de Escopo)

Durante a Etapa 2 continua terminantemente **proibido** introduzir ou antecipar:
- Qualquer **interface pública Web para usuários finais ou visitantes** (`ADR-001` — V1 usuário final é exclusivamente Expo na Etapa 3);
- Qualquer **tela, código ou componente do App Expo** (pertence exclusivamente à Etapa 3);
- Qualquer **upload, player, webhook, coluna ou tabela de vídeo / Bunny Stream** (`D-05` + `PF-01` pertencem ao Portão Pré-Mídia pré-Etapa 4);
- Qualquer **métrica de igreja, métrica de artista (`"Métricas básicas"`), contador público de engajamento ou `GX Analytics Engine`** (`ADR-004`);
- Qualquer módulo **financeiro / pagamento / split / VAST**, **`Observador PF-03`**, **`@google/genai` / `GX IA EX`**, **`GX Orbital`**, **`Rádio Online`** ou **vínculo por QR Code**.

---

## 5. Critérios Objetivos de Verificação da Etapa 2 (Quando Autorizada)

1. **Bloqueio Server-Side + 2FA:** nenhuma mutação administrativa ou rota soberana funciona sem sessão server-side válida + RLS de 14 elos + `aal2` no painel soberano.
2. **Segregação `mobile` vs `web_admin` (`403`):** token `mobile` (`aud = arka_mobile`) tentando acessar endpoints/API routes ou Server Actions do Next.js Admin recebe `403 Forbidden`.
3. **Isolamento Multi-Igreja, `pastoral_only` e Revogação Imediata (`ADR-002`):** líder de ministério/unidade não lê `pastoral_only` nem outro ministério/igreja; revogar vínculo ou cargo bloqueia imediatamente ações subsequentes no Painel da Igreja mesmo com JWT antigo.
4. **Integridade de Moderação (`ADR-003`), Trava `OBS-10` e Contadores (`ADR-004`):** ações gravam auditoria sem vazar segredos/PII nem `reporter_account_id`; metas aparecem explicitamente como metas operacionais; contadores exibem apenas os 3 totais internos do proprietário no Painel Soberano.
5. **Rate Limiting Fase 2B e Verificação Negativa:** rotas administrativas aplicam limitação `429 Retry-After`; inspeção negativa confirma zero vídeo/Bunny, zero Web pública de usuário final, zero métricas de igreja/artista, zero `@google/genai` e zero módulos B/C/E.

---

## 6. Dependência de Infraestrutura Externa para Testes Ao Vivo na Etapa 2

Enquanto os testes automatizados de regras, middleware, Server Actions e integração com `PGlite`/Deno rodam isoladamente no sandbox, a validação end-to-end em navegador com login real Google/E-mail + **desafio TOTP/2FA (`aal2`) emitido pelo GoTrue** exigirá, no momento oportuno autorizado pelo fundador, credenciais e projeto Supabase ativo com GoTrue e MFA habilitados.
