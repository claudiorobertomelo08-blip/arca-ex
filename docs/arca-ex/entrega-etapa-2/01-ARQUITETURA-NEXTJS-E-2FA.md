# Arquitetura da Etapa 2 — Next.js App Router, Servidor Unificado e 2FA (TOTP)

## 1. Alinhamento entre Runtime Isolado e Stack Oficial (`Next.js 16`)

No ambiente isolado do Google AI Studio:
- O runtime de preview na porta `3000` utiliza `Express` (`server.ts`) servindo `/api/*` e o frontend React via `Vite`.
- Para manter fidelidade total ao plano oficial (`Next.js + 2FA`) sem criar protótipo descartável, foi instalado o pacote oficial `next` (`^16.5.0`, sem vulnerabilidades no `bun audit`) e implementada a camada App Router real em `apps/admin-web/`, **reaproveitando 100% do mesmo núcleo de UI e do mesmo roteador HTTP server-side**:

```
apps/admin-web/ (Next.js 16 App Router)
├── next.config.ts                     # poweredByHeader: false, externalDir: true
├── tsconfig.json                      # Isolado com typegen do Next.js
├── src/middleware.ts                  # Bloqueio ADR-001 de rotas públicas + mobile 403 + aal2
└── src/app/
    ├── layout.tsx                     # Metadados ARKA EX Admin Web
    ├── page.tsx                       # Entrada administrativa (ADR-001)
    ├── igreja/page.tsx                # Visão Painel Institucional da Igreja
    ├── soberano/page.tsx              # Visão Painel Soberano (2FA aal2)
    └── api/[...path]/route.ts         # Delega GET/POST/PATCH/PUT/DELETE → router.ts

server.ts (Runtime Porta 3000)
└── Monta /api/* → handleStage2AdminRequest() + Vite middlewares (dev) / dist (prod)

src/server/stage2/
├── crypto.ts                          # scrypt (salt 16B + timingSafeEqual) + runtime config
├── totp.ts                            # RFC 6238 HMAC-SHA1 Base32 TOTP + janela ±1
├── db.ts                              # PGlite executando 000100..001000 em ROLE authenticated
└── router.ts                          # Handlers ADR-001..004, OBS-10, Rate Limit Fase 2B
```

---

## 2. Fluxo de Autenticação, Sessão em Memória e 2FA (`aal1 → aal2`)

1. **Zero credenciais hardcoded e zero tokens em `localStorage`:**
   - Na inicialização local (`isolated_pglite`), se `ADMIN_BOOTSTRAP_PASSCODE` não estiver definido nas variáveis de ambiente do servidor, o painel exige reivindicação única no primeiro acesso (`POST /api/auth/bootstrap-claim`), gravando apenas o hash `scrypt` em tabela restrita `auth.stage2_credentials` (revogada de `anon` e `authenticated`).
   - O cliente HTTP (`src/lib/adminClient.ts`) envia `Authorization: Bearer <token>` mantendo o JWT exclusivamente em memória React (`App.tsx`).

2. **Separação Mobile vs Web Admin (`403 Forbidden`):**
   - `assertRouteCapability()` valida simultaneamente `iss`, `aud` (`arka_web_admin`), `capability === 'web_admin'` e `aal === 'aal2'` para rotas `/api/sovereign/*`.
   - Toda requisição autenticada consulta o estado atual da conta em `public.accounts` e o vínculo ativo no PostgreSQL antes de responder.

3. **2FA TOTP RFC 6238:**
   - `POST /api/auth/mfa/enroll` gera segredo Base32 aleatório de 160 bits (`crypto.randomBytes(20)`) e retorna `secretBase32` + `otpauthUri` apenas antes da conclusão do pareamento.
   - `POST /api/auth/mfa/verify` valida o código de 6 dígitos com `crypto.timingSafeEqual`, registra `totp_last_used_step` impedindo reutilização no mesmo intervalo de 30s e emite novo token com `aal = 'aal2'`.

---

## 3. Migração Aditiva da Etapa 2 (`20261206001000`)

Sem alterar nenhuma das **20 tabelas** ou **16 enums** da Etapa 1, [`20261206001000_stage2_sovereign_review_rpcs.sql`](../../../supabase/migrations/20261206001000_stage2_sovereign_review_rpcs.sql) adicionou exclusivamente duas funções `SECURITY DEFINER`:
- `public.verify_church_institution(p_church_id, p_status, p_notes)` — valida `is_sovereign_admin()`, `capability='web_admin'` e `aal='aal2'` para atualizar `verification_status` de igrejas com registro em `security_audit_logs`.
- `public.review_artist_qualification(p_artist_id, p_operational_tier, p_verification_status, p_notes)` — único caminho legítimo para evolução manual do nível artístico (`OBS-10`), mantendo a trava de autopromoção dos artistas (`REVOKE UPDATE` + trigger `trg_artist_obs10_lock`) integralmente ativa.
