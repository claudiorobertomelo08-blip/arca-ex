# 07 — Resultados Reais da Execução dos Testes da Etapa 1 e Correções Aplicadas

## 1. Verificações Executadas e Resultados Finais (06/12/2026)

| Verificação | Comando Executado | Resultado Real Obtido |
|---|---|---|
| **Suítes Etapa 1 (PostgreSQL 19 `PGlite` + Edge Handlers)** | `npx vitest run tests/stage1 --reporter=verbose` | **`7 passed (7)` suítes, `32 passed (32)` casos de teste, exit code `0`** |
| **Checagem TypeScript Estrita** | `npm run lint` (`tsc --noEmit`) | **Exit code `0` (0 erros)** |
| **Build de Compilação** | `npm run build` (`vite build`) | **Build concluído sem erros** |
| **Auditoria de Dependências** | `bun audit` | **`0` vulnerabilidades em `278` pacotes** |

---

## 2. Detalhamento das 7 Suítes Obrigatórias (32 Testes Aprovados)

### Suíte 1 — `tests/stage1/01-canonical-14-links.test.ts` (7/7 aprovados)
1. `validates links 1-14 positively when all 14 criteria match via auth.uid()` — **PASSED**
2. `Elo 1 & 2 (Pessoa / Conta): denies anon (NULL auth.uid()), unverified account, and outsider` — **PASSED**
3. `Elo 3 (Perfil) & Elo 4 (Vínculo): blocks invalid profile type (visitor/artist) and non-active membership` — **PASSED**
4. `Elos 5-10 (Cargo, Ministério, Unidade, Recurso, Permissão, Ação): isolates every dimension strictly` — **PASSED**
5. `Elos 11-13 (Dados acessíveis, Escopo, Contexto): blocks pastoral_only tier, church-wide scope, and wrong context_type` — **PASSED**
6. `end-to-end RLS on prayer_requests hides pastoral_only, other ministry, and other unit rows from ministry-scoped leader` — **PASSED**
7. `Elo 14 (Período) & Default Deny: blocks expired valid_until, revoked_at, and disabled permission` — **PASSED**

### Suíte 2 — `tests/stage1/02-church-isolation-and-realtime-revocation.test.ts` (2/2 aprovados)
1. `isolates Church A authority strictly from Church B even with active membership in both` — **PASSED**
2. `ADR-002: blocks immediately when role, permission, or membership is revoked even with unexpired old JWT claims` — **PASSED**

### Suíte 3 — `tests/stage1/03-mandatory-membership-for-prayer.test.ts` (7/7 aprovados)
1. `blocks user with NO membership from sending prayer request without creating residual membership or prayer` — **PASSED**
2. `blocks pending membership from creating prayer requests (OBS-03 / OBS-36)` — **PASSED**
3. `blocks rejected membership from creating prayer requests (OBS-03 / OBS-36)` — **PASSED**
4. `blocks ended_by_user membership from creating prayer requests (OBS-03 / OBS-36)` — **PASSED**
5. `blocks removed_by_church membership from creating prayer requests (OBS-03 / OBS-36)` — **PASSED**
6. `blocks blocked membership from creating prayer requests (OBS-03 / OBS-36)` — **PASSED**
7. `prevents self-approval of membership (manual approval required in Plano Básico) and allows active membership prayer + idempotent response notification` — **PASSED**

### Suíte 4 — `tests/stage1/04-moderation-and-artist-integrity.test.ts` (4/4 aprovados)
1. `OBS-10: blocks artist self-promotion of operational_tier or verification_status` — **PASSED**
2. `ADR-003: isolated report does NOT auto-remove target content/profile` — **PASSED**
3. `ADR-003: hides reporter_account_id from reported author at privilege, RLS, and view layers` — **PASSED**
4. `ADR-003: blocks reported author from deciding, deleting, or closing own report; allows controlled clarification only in awaiting_clarification` — **PASSED**

### Suíte 5 — `tests/stage1/05-mobile-admin-separation-and-google-obs38.test.ts` (4/4 aprovados)
1. `rejects mobile capability token with 403 Forbidden on admin, sovereign, and financial routes (even with desktop User-Agent)` — **PASSED**
2. `enforces Stage 1 Edge & Auth recovery rate limiting (429 Too Many Requests)` — **PASSED**
3. `OBS-38: blocks local password creation/recovery for Google-only accounts, prevents enumeration, and preserves person_ref & zero cargo transfer` — **PASSED**
4. `rejects out-of-scope Stage 4 notification events on Stage 1 notification dispatcher` — **PASSED**

### Suíte 6 — `tests/stage1/06-data-protection-audit-and-d04.test.ts` (5/5 aprovados)
1. `blocks private auth_email and auth_phone from anon, other users, and public directory views` — **PASSED**
2. `prevents secrets, tokens, or passwords from ever entering security_audit_logs` — **PASSED**
3. `ADR-004: hides public follower counts and limits operational counters strictly to sovereign web_admin + aal2` — **PASSED**
4. `OBS-24 LGPD: close_my_account revokes access, scrubs private PII, and hides public profile` — **PASSED**
5. `isolates personal user_blocks strictly to the blocker account` — **PASSED**

### Suíte 7 — `tests/stage1/07-negative-scope-verification.test.ts` (3/3 aprovados)
1. `contains strictly the 20 authorized Stage 1 tables and ZERO Stage 4 or B/C/E tables` — **PASSED**
2. `excludes Stage 4 video enum values, Bunny columns, QR columns, and forbidden metric/trial columns` — **PASSED**
3. `has ZERO Bunny Stream, external AI SDK (@google/genai), Analytics, Orbital, PF-03, YouTube, or payment dependencies in Stage 1 code` — **PASSED**

---

## 3. Falhas Reais Identificadas e Corrigidas Durante a Bateria de Testes

1. **Erro `permission denied for table accounts` dentro de triggers `000300` e `000600`:**
   - *Causa:* triggers `guard_churches_privileged_fields`, `guard_artist_no_self_promotion` e `guard_moderation_reports_integrity` rodavam como `SECURITY INVOKER` sob role `authenticated` consultando `public.accounts.is_sovereign_admin`, que foi corretamente revogada de `authenticated`.
   - *Correção:* `is_active_account()` e `is_sovereign_admin()` (`SECURITY DEFINER`) foram disponibilizadas antes na migração `000200` e os triggers passaram a invocar `public.is_sovereign_admin()` sem leitura direta de `accounts`.
2. **Bootstrap de fundação de igreja vs trava de vínculo `pending` (`000900`):**
   - *Causa:* como `church_memberships` bloqueia inserção direta não-`pending` pelo cliente e `churches_update_authorized` exige `authorize_14_links`, um fundador recém-criado precisava de inicialização atômica da sua cadeia de 14 elos apenas na igreja criada.
   - *Correção:* criação do trigger `trg_churches_bootstrap_founder` (`bootstrap_church_founder_governance()`) em `000900`, garantindo que até o fundador passe pela cadeia completa dos 14 elos e obedeça à revogação em tempo real (`ADR-002`).
3. **Aserção do comportamento real de RLS em `UPDATE` não autorizado (`04-moderation-and-artist-integrity.test.ts`):**
   - *Causa:* o PostgreSQL aplica o filtro `USING (public.is_sovereign_admin())` da política `moderation_reports_update_sovereign_only` antes de disparar triggers `BEFORE UPDATE`, resultando em `0` linhas afetadas (`[]`) em vez de exceção do trigger.
   - *Correção:* o teste passou a validar explicitamente `0` linhas retornadas no `UPDATE` **e** permanência de `status = 'received'` na view do autor.
4. **Falso positivo de regex em verificação negativa (`06-data-protection-audit-and-d04.test.ts`):**
   - *Causa:* o regex `/count/` casou acidentalmente com a coluna pública legítima `country` em `public_churches_directory_view`.
   - *Correção:* ajuste do regex para `/\b(count|views|followers|likes|metrics)\b|_count/i`.
