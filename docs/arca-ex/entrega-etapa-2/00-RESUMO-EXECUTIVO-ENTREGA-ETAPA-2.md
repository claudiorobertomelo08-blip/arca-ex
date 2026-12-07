# ARKA EX — Entrega da Etapa 2: Painel Administrativo Web Next.js + 2FA

**Data da conclusão técnica no ambiente isolado:** 06/12/2026 *(revisão de clareza arquitetural em 07/12/2026)*  
**Etapa:** Etapa 2 — Painel Administrativo Web (`Next.js` + `2FA TOTP`)  
**Repositório oficial:** `claudiorobertomelo08-blip/arca-ex`  
**Escopo cumprido:** 100% aderente ao escopo da Etapa 2 definido originalmente sob `ADR-001`..`ADR-004`, `OBS-10`, `OBS-38`, Cadeia de 14 Elos e zero antecipação das Etapas 3, 4, 5 ou Categorias B/C/E.

> **Declaração explícita de estágio (sem mascaramento de ambiente):**  
> Esta entrega foi construída e validada integralmente sobre o **adaptador isolado de construção (`mode: 'isolated_pglite'` / `adapterKind: 'isolated_pglite_local_auth'`)** com `productionAuthReady: false`. O login próprio em `auth.stage2_credentials`, o JWT emitido localmente pelo servidor Stage 2 e a tabela de TOTP no `PGlite` pertencem **exclusivamente a este adaptador de sandbox** e **NÃO** substituem o Supabase Auth/GoTrue nem estão prontos para produção aberta.

---

## 1. Construção Isolada Concluída nesta Etapa 2

1. **Superfície Exclusivamente Administrativa Web (Escopo Etapa 2):**
   - Nenhuma rota pública de consumo, feed, busca de visitantes ou interface móvel foi criada nesta etapa.
   - `getStage2RuntimeConfig()` declara explicitamente `mode: 'isolated_pglite'` sempre que utiliza `PGlite`, mesmo que variáveis `SUPABASE_*` existam no processo (`remoteSupabaseConfigured` indica apenas presença de env vars, sem anunciar integração remota inexistente).
   - Endpoints exclusivos do sandbox (`/api/auth/status` e `/api/auth/bootstrap-claim`) possuem guarda fail-closed (`403 ISOLATED_ADAPTER_ENDPOINT_DISABLED`) caso o servidor não esteja operando explicitamente no adaptador `isolated_pglite_local_auth`.
   - Tokens com `capability = mobile` recebem **`403 Forbidden`** tanto no `Next.js Middleware` (`apps/admin-web/src/middleware.ts`) quanto no roteador compartilhado (`src/server/stage2/router.ts`).

2. **Segundo Fator RFC 6238 (`TOTP` / `aal1 → aal2`) no Adaptador Local:**
   - Motor puro em `node:crypto` (`src/server/stage2/totp.ts`) com geração Base32, URI `otpauth://`, validação em janela `±1` via `crypto.timingSafeEqual` e proteção anti-replay (`totp_last_used_step`).
   - O **Painel Soberano da Gestão Gospel X** é bloqueado (`403`) enquanto o token não é elevado para `aal2` via `/api/auth/mfa/enroll` + `/api/auth/mfa/verify`.

3. **Painel Institucional da Igreja (Multi-Igreja + RLS em Tempo Real · `ADR-002`):**
   - Troca de contexto institucional verificada em tempo real no PostgreSQL (`has_active_church_membership` e `authorize_14_links`).
   - Edição de Bio/perfil institucional (bloqueando adulteração de `verification_status` ou `plan_tier`), gestão manual de vínculos (`decide_church_membership`), revogação imediata de vínculo/cargo (`revoke_membership_or_role`), CRUD de 14 elos (`church_units`, `church_ministries`, `church_roles`, `church_role_permissions`, `membership_role_assignments`), publicação estritamente não-vídeo (`text`, `notice`, `photo`, `gallery`, bloqueando `video` com `403`) e Pedidos de Oração (`prayer_requests` / `prayer_responses`) com isolamento garantido pelo PostgreSQL (`pastoral_only` oculto para líderes ministeriais).
   - **Zero métricas ou contagens de igreja (`ADR-004`).**

4. **Painel Soberano da Gestão Gospel X (`web_admin + aal2`):**
   - **Contadores Operacionais (`ADR-004`):** exibe exclusivamente os 3 totais proprietários retornados por `get_sovereign_operational_counters()` (`total_users`, `total_churches`, `total_active_memberships`).
   - **Verificação Institucional de Igrejas & Avaliação Artística (`OBS-10`):** migração aditiva [`20261206001000_stage2_sovereign_review_rpcs.sql`](../../../supabase/migrations/20261206001000_stage2_sovereign_review_rpcs.sql) com RPCs `SECURITY DEFINER` (`verify_church_institution` e `review_artist_qualification`) mantendo intactas as **20 tabelas** e **16 enums** da Etapa 1 e a trava `OBS-10` contra autopromoção.
   - **Fila Centralizada de Moderação (`ADR-003`):** 5 estados auditáveis, 4 prioridades com aviso explícito de *metas operacionais iniciais, não garantias de atendimento ininterrupto* (`2h`, `24h`, `3du`, `5du`), 6 sanções proporcionais + medidas preventivas, anonimato do denunciante e trilha append-only em `moderation_actions_audit`, sem inventar durações temporárias fixas ou rito de contestação pendentes em `ADR-003 §4.1`.
   - **Auditoria de Segurança:** visualização limpa de `security_audit_logs` sem vazamento de tokens, senhas ou PII desnecessário.

5. **Estrutura Next.js 16 + Servidor Unificado + Remoção de Legados:**
   - Estrutura App Router em [`apps/admin-web/`](../../../apps/admin-web/) (`layout.tsx`, `page.tsx`, `igreja/page.tsx`, `soberano/page.tsx`, `middleware.ts`, `api/[...path]/route.ts`) conectada ao mesmo núcleo React e roteador HTTP server-side servido em `:3000` por [`server.ts`](../../../server.ts).
   - Removidos integralmente os 15 módulos e 4 imagens legadas de `arca-ex@c4ae8e1`.
   - Aplicado **Rate Limiting Fase 2B** (`60 req/min` → `429 Retry-After`) em todas as mutações `/api/admin/*` e `/api/sovereign/*`.

---

## 2. Integração Externa Futura, Pendências de Segurança e Contratos Preservados

A separação detalhada entre **(1) Construção isolada concluída**, **(2) Integração externa futura**, **(3) Pendências de segurança para produção** (incluindo o armazenamento ainda em claro de `totp_secret_base32` no `PGlite` local e desativação obrigatória de `bootstrap-claim`/`status` em produção) e **(4) Contratos e interfaces preservados nas próximas etapas** encontra-se formalizada em [`03-EXECUCAO-LIMITACOES-E-PENDENCIAS.md`](./03-EXECUCAO-LIMITACOES-E-PENDENCIAS.md).

---

## 3. Documentos da Entrega da Etapa 2

- [`01-ARQUITETURA-NEXTJS-E-2FA.md`](./01-ARQUITETURA-NEXTJS-E-2FA.md)
- [`02-RESULTADOS-TESTES-ETAPA-2.md`](./02-RESULTADOS-TESTES-ETAPA-2.md)
- [`03-EXECUCAO-LIMITACOES-E-PENDENCIAS.md`](./03-EXECUCAO-LIMITACOES-E-PENDENCIAS.md)
