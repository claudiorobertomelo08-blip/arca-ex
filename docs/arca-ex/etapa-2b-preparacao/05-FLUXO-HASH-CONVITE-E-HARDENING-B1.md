# Fluxo Completo de Convite, Tratamento de Hash e Proteção Anti-Replay (Etapa 2B — Bloco B1)

**Status:** Documento técnico de endurecimento pós-auditoria do Bloco B1 (pré-B2).  
**Decisões Cobertas:** `D2B-02`, `D2B-04`, `D2B-07`, `D2B-08`, `D2B-09`, `ADR-002 Rev.1`.

---

## 1. Natureza Crítica de `p_invite_code_hash`

`p_invite_code_hash` **não é um metadado público inofensivo**: caso pudesse ser comparado diretamente com o valor persistido em `public.church_invites.invite_code_hash` e reutilizado livremente por clientes, funcionaria como **credencial portadora** (*pass-the-hash*).

Por esse motivo, o Bloco B1 endurece o ciclo completo em **quatro fronteiras distintas** (`URL -> Navegador -> Camada de Servidor -> Banco de Dados`):

---

## 2. Fluxo Ponta a Ponta (URL -> Navegador -> Servidor -> Banco)

```text
[QR Code / URL Pública (Fragmento #c= — Refinamento B2 pós-auditoria)]
  https://<dominio>/i/<church_uuid>#c=<raw_invite_code>
        │   (raw_invite_code: CSRNG >= 24 bytes / 192 bits base64url; o fragmento #c=... NÃO é
        │    enviado pelo navegador na requisição HTTP GET inicial nem gravado em access logs/Referer)
        ▼
[Navegador / Cliente Mobile]
  - Web/PWA lê #c=<raw_invite_code> em memória no cliente, remove o fragmento imediatamente
    via history.replaceState(null, '', '/i/<church_uuid>') e envia POST /api/invites/resolve (corpo JSON).
  - App Mobile envia { churchId, inviteCode } via POST no corpo da requisição (sem GET /api/invites/resolve).
  - NUNCA armazena <raw_invite_code> ou prova derivada em localStorage, sessionStorage ou Cache Storage do SW.
  - Páginas /i/* e /api/invites/* emitem obrigatoriamente:
      Referrer-Policy: no-referrer
      Cache-Control: no-store
  - O navegador NUNCA envia p_invite_code_hash diretamente contra church_invites ou RPC cliente livre;
    após resolver, envia apenas confirmação explícita (POST /api/invites/accept { expressConfirmed: true }) com cookie HttpOnly.
        │
        ▼
[Camada de Servidor B2/B5 — Derivação & Envelope]
  1. POST /api/invites/resolve recebe { churchId, inviteCode } apenas no corpo JSON (GET -> 405; query ?c= -> 400).
  2. Deriva prova vinculada à igreja com segredo exclusivo de servidor (ARKA_INVITE_HMAC_PEPPER):
       server_proof = HMAC-SHA256(ARKA_INVITE_HMAC_PEPPER, "arka-invite-v1:" || church_id || ":" || raw_invite_code)
  3. Sela { churchId, serverProof, nonce, exp } em cookie HttpOnly; SameSite=Lax; Secure; Path=/
     cifrado/autenticado por ARKA_AUTH_STATE_SECRET (nunca exposto em HTML, JSON, logs ou URLs).
  4. Em /api/invites/accept: aplica rate limit, valida sessão autenticada + confirmação expressa + nonce/TTL
     (InviteStateNonceStore em memória no sandbox; armazenamento atômico distribuído obrigatório em produção
     multi-instância), consome o envelope e invoca accept_church_invite(church_id, server_proof, true) sob auth.uid().
        │
        ▼
[PostgreSQL (Migration 001200 — Verificador Duplo)]
  1. manage_church_invite('activate_initial' | 'rotate') e resolve/accept NÃO armazenam nem comparam server_proof puro.
  2. O banco calcula o verificador com separação de domínio e church_id:
       db_verifier = SHA-256("arka-db-verifier-v1:" || church_id::text || ":" || lower(server_proof))
  3. Somente db_verifier é salvo em public.church_invites.invite_code_hash (GRANT SELECT negado até para gestores).
  4. resolve_public_church_invite e accept_church_invite recalculam db_verifier e comparam via
     constant_time_hex_equal (XOR byte a byte sem short-circuit).
  5. invite_token_fingerprint em church_memberships usa apenas token_prefix mascarado + hash de invite_id (nunca credencial).
```

---

## 3. Garantias Comprovadas contra Exposição e Replay

| Ameaça | Defesa Aplicada no Banco + Servidor | Resultado |
|---|---|---|
| **Pass-the-Hash** a partir de leitura/backup de `church_invites.invite_code_hash` | `db_verifier = SHA-256("arka-db-verifier-v1:" \|\| church_id \|\| ":" \|\| server_proof)` aplicado no Postgres (`001200`) | Reenviar o valor salvo no banco para `resolve`/`accept` é rejeitado (`INVITE_NOT_FOUND_OR_INVALID`) |
| **Replay entre igrejas** | `church_id` participa tanto do `HMAC` no servidor quanto do `db_verifier` no banco | Credencial da Igreja A nunca valida na Igreja B |
| **Hash sem pepper** (tentativa de derivação client-side a partir de `raw_code`) | Sem `ARKA_INVITE_HMAC_PEPPER` (exclusivo do servidor), `SHA-256(raw_code)` não produz `server_proof` válido | Rejeitado pelo banco |
| **Vazamento em auditoria ou logs** | `guard_security_audit_no_secrets()` bloqueia `invite_code`, `invite_secret`, `invite_token`, `invite_code_hash`, `raw_code`, `raw_invite_code`; RPCs gravam apenas `invite_id` e `token_prefix` mascarado | Zero credencial em `security_audit_logs` ou erros |
| **Replay pós-pausa, pós-rotação ou pós-revogação** | `manage_church_invite` muda o estado atomicamente (`paused`/`rotated`/`revoked`) e `accept_church_invite` exige `status = 'active'` + `verification_status = 'verified'` + `accepting_memberships = true` | Invalidação imediata no banco |
| **Enumeração e projeção mínima de igrejas `pending` (`D2B-02`)** | `public_churches_directory_view`, `churches` (`anon`) e `church_contents` (`anon`) expõem apenas `'verified'`; acesso direto via `resolve_public_church_by_slug(text)` (`001300`) exige slug exato e retorna para `pending` **apenas** identificação mínima (`slug`, `name`, `verificationStatus`), aviso institucional e `noindex, nofollow`, com `contents = []` e zero campos de perfil público | Zero listagem/enumeração por `anon`, mantendo página direta `pending` restrita ao aviso institucional |
