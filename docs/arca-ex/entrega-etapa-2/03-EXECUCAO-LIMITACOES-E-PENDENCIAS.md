# Execução, Limitações Reais e Pendências Pós-Etapa 2

## 1. Limitações Reais Declaradas Honestamente (Ambiente Isolado AI Studio)

1. **Banco de Dados Local (`PGlite` em memória) vs PostgreSQL/Supabase Cloud:**
   - Todos os testes e o servidor HTTP rodam contra um PostgreSQL real embarcado (`@electric-sql/pglite`) executando as 10 migrações SQL (`20261206000100` a `20261206001000`) com `FORCE ROW LEVEL SECURITY` e papel `authenticated`.
   - Não houve conexão nem `supabase db push` ao projeto Supabase remoto nesta etapa.

2. **Auth/2FA Local (`scrypt` + RFC 6238 TOTP) vs Supabase GoTrue MFA em Produção:**
   - No sandbox isolado sem servidor GoTrue ativo, o login administrativo, a proteção `anti-replay` de TOTP e a emissão do JWT (`web_admin`, `aal1`/`aal2`) são executados pelo servidor Stage 2 compatível com o contrato da Etapa 1.
   - Na fase posterior de integração/adaptação ao ambiente hospedado, `src/server/stage2/router.ts` e `src/lib/adminClient.ts` deverão conectar-se diretamente aos endpoints reais do Supabase Auth/GoTrue MFA (`auth.mfa.enroll` / `challenge` / `verify`) usando os placeholders já mapeados em `.env.example`.

3. **Runtime Unificado Porta 3000 (`Express + Vite`) vs `next build` Standalone:**
   - O runtime de preview do AI Studio exige entrada unificada na porta `3000` compilada via `vite build`.
   - A estrutura completa de `Next.js 16 App Router` (`apps/admin-web/`) foi implementada, validada via `next typegen` e `tsc --noEmit -p apps/admin-web/tsconfig.json` e testada diretamente em middleware/Route Handler pelo Vitest; a execução de `next build` / `next start` em servidor dedicado fica para a fase de deploy/adaptação do painel Web.

---

## 2. Itens Estritamente Mantidos Bloqueados / Pendentes (Não Inventados)

- **Etapa 3 (`Expo Mobile`):** não iniciada (aguarda auditoria desta entrega e autorização expressa do fundador).
- **Etapa 4 (`Mídia / Vídeo`):** permanece integralmente bloqueada até fechamento do **Portão Pré-Mídia (`D-05` + `PF-01`)**.
- **`ADR-003 §4.1` (Pendências do Fundador):** não foram fixadas durações rígidas para restrição ou suspensão temporária nem fluxo automático de contestação/revisão de sanções.
- **`ADR-004` e Categorias B/C/E:** zero métricas de igreja/artista, zero contagens públicas, zero financeiro/VAST, zero Rádio Online, zero `GX Orbital`, zero `Observador PF-03`, zero `@google/genai` e zero vínculo por código ótico.
