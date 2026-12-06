# Resultados dos Testes — Etapa 2 + Regressão Etapa 1 e Deno Real

**Data da última execução verificada:** 06/12/2026  
**Resultado consolidado:** **100% dos testes implementados aprovados no ambiente isolado.**

---

## 1. Suíte Automatizada Vitest (`tests/stage1` + `tests/stage2`)

Comando executado:
```bash
npx vitest run tests/stage1 tests/stage2 --reporter=verbose
```

Resultado: **`10` arquivos de teste · `46/46` testes aprovados**

### 1.1 Novos Testes da Etapa 2 (`tests/stage2/` — `11/11` aprovados)

| Arquivo | Cobertura Verificada | Casos | Resultado |
|---|---|---|---|
| `tests/stage2/01-auth-2fa-and-capability.test.ts` | First-run bootstrap claim único + hash `scrypt`; login `aal1`; TOTP RFC 6238 enroll/verify (`aal1 → aal2`); bloqueio anti-replay; ocultação pós-pareamento do segredo; bloqueio `403` para JWT `mobile`; bloqueio `403` sem `aal2` em `/api/sovereign/*`; Rate Limit Fase 2B (`60/min → 429 Retry-After`); negative scope `404`; execução direta de `apps/admin-web/src/middleware.ts` (`ADR-001` `/feed → 404`) e `apps/admin-web/src/app/api/[...path]/route.ts` | 4 | **4/4 aprovados** |
| `tests/stage2/02-church-admin-14links-rls-and-revocation.test.ts` | Troca multi-igreja (`Igreja Esperança` e `Comunidade Vida Nova`) para Pastor vs bloqueio `403` entre igrejas para Líder; ocultação RLS de pedidos `pastoral_only` para Líder de Ministério; edição de perfil bloqueando adulteração de `verification_status`/`plan_tier`; bloqueio estrito de conteúdo `video` (`403`) vs liberação `notice`/`text` (`201`); aprovação manual (`decide_church_membership`), cadastro de unidade/elos 14 e **revogação imediata `ADR-002`** invalidando JWT antigo não expirado (`403 FORBIDDEN_CHURCH_CONTEXT_OR_REVOKED`) | 4 | **4/4 aprovados** |
| `tests/stage2/03-sovereign-panel-adr003-adr004-obs10.test.ts` | Contadores estritamente proprietários (`ADR-004`: apenas `total_users`, `total_churches`, `total_active_memberships`); bloqueio de não-soberano mesmo com `aal2` forjado; verificação institucional de igreja; dupla barreira `OBS-10` bloqueando autopromoção de artista (`permission denied` + trigger) vs aprovação manual soberana; fila central `ADR-003` ordenada por prioridade com metas operacionais explícitas (`não garantias`), anonimato de `reporter_account_id`, transições completas de 5 estados (`received → in_review → awaiting_clarification → decision_made → closed`), auditoria `moderation_actions_audit` e limpeza de `security_audit_logs` sem vazamento de senhas/tokens | 3 | **3/3 aprovados** |

### 1.2 Regressão Completa da Etapa 1 (`tests/stage1/` — `35/35` aprovados)

- `01-canonical-14-links.test.ts`: **7/7**
- `02-church-isolation-and-realtime-revocation.test.ts`: **2/2**
- `03-mandatory-membership-for-prayer.test.ts`: **7/7**
- `04-moderation-and-artist-integrity.test.ts`: **4/4**
- `05-mobile-admin-separation-and-google-obs38.test.ts`: **7/7**
- `06-data-protection-audit-and-d04.test.ts`: **5/5**
- `07-negative-scope-verification.test.ts`: **3/3** *(incluindo verificação de 20 tabelas, 16 enums exatos e ausência absoluta de `@google/genai`, pagamentos e streaming de vídeo)*

---

## 2. Verificação em Runtime Real Deno (`2.9.8`)

```bash
/tmp/deno-install/bin/deno test --allow-env --allow-net --allow-run --allow-read tests/deno/edge_functions_real_deno.test.ts
```
- **Resultado:** **`2/2` aprovados** (`admin-gateway`, `auth-recovery`, `essential-notifications-dispatch` iniciando e respondendo `503` fail-closed sem env e `200`/`202`/`403`/`404`/`429` sob HTTP real).

---

## 3. Verificações Estáticas, Segurança e Servidor HTTP

| Verificação | Comando / Escopo | Resultado |
|---|---|---|
| TypeScript Raiz | `npx tsc --noEmit` | **Aprovado (`exit 0`)** |
| Next.js 16 Route Types & TypeScript | `npx next typegen apps/admin-web && npx tsc --noEmit -p apps/admin-web/tsconfig.json` | **Aprovado (`exit 0`)** |
| Build SPA Vite | `npm run build` / `compile_applet` | **Aprovado (`exit 0`)** |
| Segurança de Pacotes | `bun audit` (`296` pacotes) | **`0` vulnerabilidades** |
| Servidor HTTP Real (`Node 22`) | `node server.ts` → `/api/health`, `/api/auth/status`, `/` | **HTTP `200`** em todos |
