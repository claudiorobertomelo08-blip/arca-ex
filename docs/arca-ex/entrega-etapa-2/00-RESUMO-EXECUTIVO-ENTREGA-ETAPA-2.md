# ARKA EX — Entrega da Etapa 2: Painel Administrativo Web Next.js + 2FA

**Data de conclusão técnica no ambiente isolado:** 06/12/2026  
**Etapa:** Etapa 2 — Painel Administrativo Web (`Next.js` + `2FA TOTP`)  
**Repositório oficial:** `claudiorobertomelo08-blip/arca-ex`  
**Escopo cumprido:** 100% aderente ao Portão 0 consolidado (`ADR-001` a `ADR-004`), `OBS-10`, `OBS-38`, Cadeia de 14 Elos e zero antecipação das Etapas 3, 4, 5 ou Categorias B/C/E.

---

## 1. O que foi entregue nesta Etapa 2

1. **Superfície Exclusivamente Administrativa Web (`ADR-001`):**
   - Nenhuma rota pública de consumo, feed, busca de visitantes ou interface móvel foi criada na Web.
   - Acesso inicial protegido por **First-Run Claim Isolado** (`ADMIN_BOOTSTRAP_PASSCODE` via `scrypt` + sal aleatório, ou definição manual no primeiro boot local sem qualquer senha hardcoded) e autenticação administrativa com `capability = web_admin`.
   - Tokens com `capability = mobile` recebem **`403 Forbidden`** tanto no `Next.js Middleware` (`apps/admin-web/src/middleware.ts`) quanto no roteador compartilhado (`src/server/stage2/router.ts`).

2. **Segundo Fator Real RFC 6238 (`TOTP` / `aal1 → aal2`):**
   - Implementado motor puro em `node:crypto` (`src/server/stage2/totp.ts`) com geração de chave Base32, URI `otpauth://`, validação em janela `±1` com `crypto.timingSafeEqual` e proteção anti-replay (`totp_last_used_step`) persistida no banco local.
   - O **Painel Soberano da Gestão Gospel X** é estritamente bloqueado enquanto o token não é elevado para `aal2` via `/api/auth/mfa/enroll` + `/api/auth/mfa/verify`.

3. **Painel Institucional da Igreja (Multi-Igreja + RLS em Tempo Real · `ADR-002`):**
   - Troca de contexto institucional verificada em tempo real no PostgreSQL (`has_active_church_membership` e `authorize_14_links`).
   - Edição de Bio/perfil institucional (bloqueando adulteração de `verification_status` ou `plan_tier`), gestão manual de vínculos (`decide_church_membership`), revogação imediata de vínculo/cargo (`revoke_membership_or_role`), CRUD de 14 elos (`church_units`, `church_ministries`, `church_roles`, `church_role_permissions`, `membership_role_assignments`), publicação estritamente não-vídeo (`text`, `notice`, `photo`, `gallery`, bloqueando `video` com `403`) e Pedidos de Oração (`prayer_requests` / `prayer_responses`) com isolamento garantido pelo PostgreSQL (`pastoral_only` oculto para líderes ministeriais).
   - **Zero métricas ou contagens de igreja (`ADR-004`).**

4. **Painel Soberano da Gestão Gospel X (`web_admin + aal2`):**
   - **Contadores Operacionais (`ADR-004`):** exibe exclusivamente os 3 totais proprietários retornados por `get_sovereign_operational_counters()` (`total_users`, `total_churches`, `total_active_memberships`).
   - **Verificação Institucional de Igrejas & Avaliação Artística (`OBS-10`):** nova migração aditiva [`20261206001000_stage2_sovereign_review_rpcs.sql`](../../../supabase/migrations/20261206001000_stage2_sovereign_review_rpcs.sql) com RPCs `SECURITY DEFINER` (`verify_church_institution` e `review_artist_qualification`) mantendo intactas as **20 tabelas** e **16 enums** da Etapa 1 e a trava `OBS-10` contra autopromoção.
   - **Fila Centralizada de Moderação (`ADR-003`):** 5 estados auditáveis, 4 prioridades com aviso explícito de *metas operacionais iniciais, não garantias de atendimento ininterrupto* (`2h`, `24h`, `3du`, `5du`), 6 sanções proporcionais + medidas preventivas, anonimato do denunciante e trilha append-only em `moderation_actions_audit`, sem inventar durações temporárias fixas ou rito de contestação pendentes em `ADR-003 §4.1`.
   - **Auditoria de Segurança:** visualização limpa de `security_audit_logs` sem vazamento de tokens, senhas ou PII desnecessário.

5. **Estrutura Next.js 16 + Servidor Unificado + Remoção de Legados:**
   - Criada estrutura App Router em [`apps/admin-web/`](../../../apps/admin-web/) (`layout.tsx`, `page.tsx`, `igreja/page.tsx`, `soberano/page.tsx`, `middleware.ts`, `api/[...path]/route.ts`) conectada ao mesmo motor React e API server-side servido em `:3000` por [`server.ts`](../../../server.ts).
   - Removidos integralmente os 15 módulos e 4 imagens legadas de `arca-ex@c4ae8e1` (`src/components/*`, `src/data/*`, `src/types/gospel_ex.ts`, `src/assets/*`).
   - Aplicado **Rate Limiting Fase 2B** (`60 req/min` → `429 Retry-After`) em todas as mutações `/api/admin/*` e `/api/sovereign/*`.

---

## 2. Síntese de Verificação Executada

- **Suíte Unificada Vitest (Etapa 1 + Etapa 2):** `10` arquivos de teste · **`46/46` testes aprovados** (`35/35` regressão Etapa 1 + `11/11` Etapa 2).
- **Runtime Real Deno (`2.9.8`):** `tests/deno/edge_functions_real_deno.test.ts` → **`2/2` aprovados**.
- **TypeScript & Next.js Typegen:** `tsc --noEmit` (raiz), `npx next typegen apps/admin-web`, `tsc --noEmit -p apps/admin-web/tsconfig.json`, `vite build` → **todos exit `0`**.
- **Segurança de Dependências (`bun audit`):** **`0` vulnerabilidades em 296 pacotes**.
- **Servidor HTTP Real (`node server.ts`):** validado boot na porta local e respostas HTTP `200` para `/api/health`, `/api/auth/status` e `/`.

---

## 3. Documentos da Entrega da Etapa 2

- [`01-ARQUITETURA-NEXTJS-E-2FA.md`](./01-ARQUITETURA-NEXTJS-E-2FA.md)
- [`02-RESULTADOS-TESTES-ETAPA-2.md`](./02-RESULTADOS-TESTES-ETAPA-2.md)
- [`03-EXECUCAO-LIMITACOES-E-PENDENCIAS.md`](./03-EXECUCAO-LIMITACOES-E-PENDENCIAS.md)
