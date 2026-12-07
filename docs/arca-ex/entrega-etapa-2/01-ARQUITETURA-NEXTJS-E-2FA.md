# Arquitetura da Etapa 2 — Next.js App Router, Adaptador Isolado e 2FA (TOTP)

## 1. Alinhamento entre Runtime Isolado (`isolated_pglite`) e Stack Oficial (`Next.js 16`)

No ambiente isolado do Google AI Studio:
- O runtime de preview na porta `3000` utiliza `Express` (`server.ts`) servindo `/api/*` e o frontend React via `Vite`, apoiado no motor PostgreSQL embarcado `@electric-sql/pglite`.
- **`getStage2RuntimeConfig()` declara exclusivamente `mode: 'isolated_pglite'` (`adapterKind: 'isolated_pglite_local_auth'`, `productionAuthReady: false`)** enquanto `getSharedStage2Db()` utilizar `PGlite` e dados de demonstração, jamais anunciando conexão remota inexistente pela mera presença de variáveis `SUPABASE_*`.
- Para manter fidelidade estrutural à stack oficial sem protótipo descartável, foi instalado o pacote oficial `next` (`^16.5.0`) e criada a camada App Router em `apps/admin-web/`, **compartilhando o mesmo núcleo de UI e o mesmo roteador HTTP server-side**:

```
apps/admin-web/ (Next.js 16 App Router)
├── next.config.ts                     # poweredByHeader: false, externalDir: true
├── tsconfig.json                      # Isolado com typegen do Next.js
├── src/middleware.ts                  # Bloqueio de rotas de consumo na E2 + mobile 403 + aal2
└── src/app/
    ├── layout.tsx                     # Metadados ARKA EX Admin Web
    ├── page.tsx                       # Entrada administrativa
    ├── igreja/page.tsx                # Visão Painel Institucional da Igreja
    ├── soberano/page.tsx              # Visão Painel Soberano (2FA aal2)
    └── api/[...path]/route.ts         # Delega GET/POST/PATCH/PUT/DELETE → router.ts

server.ts (Runtime Porta 3000)
└── Monta /api/* → handleStage2AdminRequest() + Vite middlewares (dev) / dist (prod)

src/server/stage2/                     # ADAPTADOR DE CONSTRUÇÃO ISOLADA (PGlite)
├── crypto.ts                          # scrypt + config estritamente isolated_pglite
├── totp.ts                            # RFC 6238 HMAC-SHA1 Base32 TOTP + janela ±1
├── db.ts                              # PGlite (000100..001000) + auth.stage2_credentials (sandbox)
└── router.ts                          # Handlers ADR-002..004, OBS-10, Rate Limit Fase 2B
```

---

## 2. Escopo do Adaptador Isolado de Auth/TOTP (Não Substitui Supabase Auth em Produção)

1. **Fronteira explícita do adaptador local (`auth.stage2_credentials`):**
   - O login próprio via `scrypt`, a emissão local de JWT HS256 pelo servidor Stage 2, a tabela auxiliar `auth.stage2_credentials`, a tabela `auth.stage2_bootstrap_state` e os dados de demonstração semeados pertencem **estritamente ao adaptador isolado de construção (`isolated_pglite_local_auth`)**.
   - **Esses mecanismos NÃO substituem o Supabase Auth / GoTrue definitivo** nem devem ser levados para produção aberta.
   - Os endpoints `/api/auth/status` (listagem de contas demo) e `/api/auth/bootstrap-claim` possuem trava explícita `403 ISOLATED_ADAPTER_ENDPOINT_DISABLED` fora do adaptador isolado.

2. **Armazenamento do segredo TOTP no sandbox (`totp_secret_base32`):**
   - `POST /api/auth/mfa/enroll` gera segredo Base32 de 160 bits (`crypto.randomBytes(20)`) e `POST /api/auth/mfa/verify` valida o código de 6 dígitos com `crypto.timingSafeEqual` e proteção anti-replay (`totp_last_used_step`).
   - **Aviso explícito de segurança (não pronto para produção):** no ambiente `PGlite`, a coluna `auth.stage2_credentials.totp_secret_base32` armazena o segredo TOTP **sem criptografia (texto plano em memória local)**. A proteção definitiva deverá ser implementada na futura adaptação ao ambiente real, utilizando **Supabase GoTrue MFA nativo (`auth.mfa_factors`)** ou cifragem via **KMS/Vault** fora de tabelas locais.

3. **Separação Mobile vs Web Admin (`403 Forbidden`) e Sessão em Memória:**
   - `assertRouteCapability()` valida simultaneamente `iss`, `aud` (`arka_web_admin`), `capability === 'web_admin'` e `aal === 'aal2'` para rotas `/api/sovereign/*`.
   - O cliente HTTP (`src/lib/adminClient.ts`) mantém o token apenas em memória React (`App.tsx`) e toda requisição autenticada consulta o estado atual da conta e do vínculo no PostgreSQL antes de responder (`ADR-002`).

---

## 3. Migração Aditiva da Etapa 2 (`20261206001000`)

Sem alterar nenhuma das **20 tabelas** ou **16 enums** da Etapa 1, [`20261206001000_stage2_sovereign_review_rpcs.sql`](../../../supabase/migrations/20261206001000_stage2_sovereign_review_rpcs.sql) adicionou exclusivamente duas funções `SECURITY DEFINER`:
- `public.verify_church_institution(p_church_id, p_status, p_notes)` — valida `is_sovereign_admin()`, `capability='web_admin'` e `aal='aal2'` para atualizar `verification_status` de igrejas com registro em `security_audit_logs`.
- `public.review_artist_qualification(p_artist_id, p_operational_tier, p_verification_status, p_notes)` — único caminho legítimo para evolução manual do nível artístico (`OBS-10`), mantendo a trava de autopromoção dos artistas (`REVOKE UPDATE` + trigger `trg_artist_obs10_lock`) integralmente ativa.
