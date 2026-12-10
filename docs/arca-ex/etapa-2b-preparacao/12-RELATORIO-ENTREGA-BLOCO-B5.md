# ARKA EX — Relatório de Entrega e Verificação Isolada do Bloco B5 (Experiência QR Code, Gerador SVG/PNG 1024px, Confirmação Expressa e Controle de Convites)

**Status do Bloco B5:** **CONSTRUÇÃO ISOLADA DO BLOCO B5 CONCLUÍDA (com ressalvas de validação externa mantidas)** — *este encerramento da construção isolada NÃO declara o produto pronto para produção nem equivale à aprovação de deploy.*  
**Protocolo de Governança:** Gemini constrói, testa e documenta · ChatGPT revisa e orienta · GitHub registra · O fundador decide.  
**Repositório oficial:** `claudiorobertomelo08-blip/arca-ex`  
**Base anterior auditada:** Commit **`f8b22df895cc00f33339c4407fad30f02783be86`** (`f8b22df` — encerramento consolidado do Bloco B4).  
**Autorização aplicável:** Autorização expressa do fundador para continuidade progressiva da construção da Etapa 2B em ambiente isolado de desenvolvimento (`B5 → B6 → B7`), sem reabrir o B4 e mantendo preservadas todas as migrations existentes (`000100..001400`).  
**Rastreabilidade de publicação:** O Bloco B5 foi sincronizado no repositório oficial pelo commit **`8e296689157dc760f8015f10ae6b369b9a5f67a1`**. O endurecimento posterior de origem QR e a construção do Bloco B6 seguem registrados em [`13-RELATORIO-ENTREGA-BLOCO-B6.md`](./13-RELATORIO-ENTREGA-BLOCO-B6.md).

---

## 1. Escopo Entregue no Bloco B5

### 1.1. Gerador Local Determinístico de QR Code (`SVG` e `PNG 1024×1024 px`)
- **Dependências (`package.json`):** adicionados `qrcode` (`^1.5.4`) e `@types/qrcode` (`^1.5.6`), conforme previsto no plano oficial sem recorrer a APIs ou renderizadores externos de QR Code.
- **Módulo `src/server/stage2b/qrGenerator.ts`:**
  - Geração local vetorial (`generateChurchQrSvg`) e matricial PNG lossless (`generateChurchQrPngBuffer`) com dimensões exatas **`1024 × 1024 px`** (RGBA/grayscale opaco, fundo sólido `#FFFFFF`, módulos `#000000`, *quiet zone* garantida ≥ 4 módulos), construída deterministicamente a partir da matriz de `QRCode.create(..., { errorCorrectionLevel: 'M' })`, `node:zlib` (`deflateSync`) e chunks PNG com CRC32.
  - Endereço canônico imutável `https://<dominio-publico>/i/<church_uuid>#c=<invite_code>` (`resolveCanonicalPublicOriginForQr` remove prefixo `admin.` para garantir uso exclusivo do domínio público; `D2B-04` protege contra mudanças de `slug`; fragmento `#c=` nunca é enviado ao servidor em GET).
  - Sanitização estrita de nomes de arquivo (`sanitizeQrFilename` → `church-qr-<slug>.{svg,png}`) e validação de correspondência exata do `joinPath` ao `churchId` solicitado (`parseAndValidateJoinPathForChurch`).

### 1.2. APIs, Rate Limiting, Cookie `web_consumer` e Paridade `mobile` / `web_consumer` / `web_admin`
- **`supabase/functions/_shared/security.ts`:** adicionadas políticas de rate limit em janela deslizante para `qr_asset_download` (`60 req/min`) e `membership_request` (`20 req/min`), mantendo respostas `429` com cabeçalho `Retry-After`.
- **`src/server/shared/churchManagementHandlers.ts`:**
  - `POST /api/churches/:churchId/invites/activate` e `POST /invites/rotate` retornam `joinPath` e `qrAssets` apenas na resposta em sessão ao gestor autorizado que confirmou `confirmManager === true` (zero persistência de código bruto no banco).
  - `POST /api/churches/:churchId/invites/qr` (`405` para `GET`) exige `14 elos` + `p_context_church_id` + `verification_status = 'verified'` (`D2B-07`), valida o `joinPath`, compara em tempo constante o hash derivado contra o registro ativo em `public.church_invites` e serve anexo `SVG` ou `PNG 1024×1024` com `Cache-Control: no-store`, `Referrer-Policy: no-referrer` e `X-Robots-Tag: noindex, nofollow`.
  - Fallback por cookie `ark_consumer_session` restrito estritamente à capability `web_consumer`.
- **`src/server/stage2/router.ts`:** habilitado `allowInviteManagement: true` nas rotas `/api/admin/churches/:churchId/*`, garantindo paridade completa para `web_admin`.
- **`src/server/stage2b/router.ts`:**
  - Adicionado `POST /api/churches/:churchId/request-membership` (`Fluxo 6B` com `membership_source = 'manual_request'`).
  - Adicionado suporte a cookie `ark_consumer_session` + CSRF check em `/api/invites/resolve` e `/api/invites/accept`.
  - Adicionado `GET /api/invites/session-state?churchId=<uuid>` que inspeciona `ark_invite_ctx` selado sem consumir o nonce de uso único, retornando o estado do convite e `membershipStatus` atual do usuário autenticado.

### 1.3. Superfície Pública e PWA Consumidor (`apps/web-public`)
- **`apps/web-public/src/middleware.ts`:** adicionada proteção `/igreja/` junto a `/i/`, `/convite/` e `/api/invites` garantindo `Cache-Control: no-store`, `Referrer-Policy: no-referrer` e `X-Robots-Tag: noindex, nofollow`.
- **Entrada por QR Code (`/i/[churchId]` e `/convite/[inviteRef]`):**
  - `apps/web-public/src/lib/publicChurchInviteServer.ts`, `src/app/i/[churchId]/page.tsx`, `src/app/convite/[inviteRef]/page.tsx` e `src/components/invites/InviteEntryClient.tsx`.
  - Server Components consultam `public_churches_directory_view` via `ROLE anon`, exibindo estado neutro para igreja `pending` (`D2B-07`, via fallback seguro em `resolve_public_church_invite`) e `404` (`notFound()`) para `rejected`, `deleted_at IS NOT NULL` ou UUID inválido.
  - No navegador, `#c=` é lido de `window.location.hash` e removido imediatamente com `history.replaceState`, enviado apenas via `POST /api/invites/resolve` para selagem em cookie `HttpOnly` (`ark_invite_ctx`).
  - Implementados todos os **13 cenários** da matriz `04-MATRIZ-COMPORTAMENTO-QR-CODE.md` (visitante não autenticado preservando origem + prova selada através de `/entrar` / `/cadastro` / `/auth/callback`, fechamento sem confirmar = `0` vínculos, `Fluxo 6A` confirmação expressa explícita, reingresso `D2B-08` para `active`/`blocked`/`removed_by_church`/`rejected`/`pending`/`ended_by_user`, `D2B-04` imutabilidade pós-alteração de slug, `D2B-09` pausa/rotação/revogação/`accepting_memberships = false`, perda de verificação e `referrerPolicy="no-referrer"` em imagens).
- **Fallback Manual (`Fluxo 6B`):** `apps/web-public/src/components/church/ChurchManualMembershipButton.tsx` integrado a `/igrejas/[slug]/page.tsx` para solicitar vínculo manual quando aplicável.
- **Painel de QR Code e Convites (`web_consumer`):** `apps/web-public/src/components/church/ChurchQrInviteManager.tsx` e `apps/web-public/src/app/igreja/[churchId]/convites/page.tsx`, com confirmação explícita do gestor, pré-visualização SVG apenas em sessão, download `SVG` / `PNG 1024×1024`, cópia de URL, `navigator.share` com fallback para área de transferência, pausa/reativação/rotação/revogação e histórico seguro sem expor códigos brutos.

### 1.4. Painel Administrativo (`web_admin` — `src/`)
- **`src/lib/adminClient.ts`, `src/components/stage2/AdminShell.tsx`, `src/components/stage2/ChurchAdminPanel.tsx`:** adicionada aba `QR Code & Convites` com os mesmos fluxos de ativação, pausa, reativação, rotação, revogação, download `SVG`/`PNG 1024×1024`, compartilhamento e trava `D2B-07`/`D2B-09`, mantendo ausência de segredos em texto puro no banco e em `localStorage`.

---

## 2. Inventário de Arquivos Criados / Atualizados no Bloco B5

| Arquivo | Ação | Finalidade no Bloco B5 |
| --- | --- | --- |
| `package.json` | Atualizado | Adicionados `qrcode` (`^1.5.4`) e `@types/qrcode` (`^1.5.6`). |
| `src/server/stage2b/qrGenerator.ts` | Criado | Gerador local determinístico de `SVG` e `PNG 1024×1024 px` + sanitização de filename e validação de `joinPath`. |
| `supabase/functions/_shared/security.ts` | Atualizado | Políticas de rate limit `qr_asset_download` (`60/min`) e `membership_request` (`20/min`). |
| `src/server/shared/churchManagementHandlers.ts` | Atualizado | `POST /invites/qr`, retorno de `joinPath`/`qrAssets` em `activate`/`rotate` e cookie `web_consumer`. |
| `src/server/stage2/router.ts` | Atualizado | Habilitação de `allowInviteManagement: true` nas rotas `web_admin` de igreja. |
| `src/server/stage2b/router.ts` | Atualizado | `POST /api/churches/:churchId/request-membership`, `GET /api/invites/session-state` e suporte a cookie em `/api/invites/*`. |
| `apps/web-public/src/middleware.ts` | Atualizado | Headers `no-store`, `no-referrer` e `noindex, nofollow` estendidos para `/igreja/`. |
| `apps/web-public/src/lib/publicChurchInviteServer.ts` | Criado | Consulta SSR `ROLE anon` para `/i/[churchId]` e `/convite/[inviteRef]`. |
| `apps/web-public/src/components/invites/InviteEntryClient.tsx` | Criado | Scrubbing `#c=`, resolução selada, `Fluxo 6A` e todos os estados da matriz de 13 cenários. |
| `apps/web-public/src/app/i/[churchId]/page.tsx` | Criado | Entrada institucional oficial por UUID da igreja. |
| `apps/web-public/src/app/convite/[inviteRef]/page.tsx` | Criado | Entrada auxiliar de resolução segura para referências de convite. |
| `apps/web-public/src/components/church/ChurchManualMembershipButton.tsx` | Criado | Controle cliente do `Fluxo 6B` (pedido manual de vínculo). |
| `apps/web-public/src/app/igrejas/[slug]/page.tsx` | Atualizado | Integração do `Fluxo 6B` e `referrerPolicy="no-referrer"` nas imagens públicas. |
| `apps/web-public/src/components/church/ChurchQrInviteManager.tsx` | Criado | Controle de QR Code e convites para gestores em `web_consumer`. |
| `apps/web-public/src/app/igreja/[churchId]/convites/page.tsx` | Criado | Página protegida de gestão QR/convites em `apps/web-public`. |
| `src/lib/adminClient.ts`, `src/components/stage2/AdminShell.tsx`, `src/components/stage2/ChurchAdminPanel.tsx` | Atualizados | Aba `QR Code & Convites` no painel `web_admin`. |
| `tests/stage2b/03-ssr-seo-sitemap-robots.test.ts` | Atualizado | Atualizada guarda de escopo negativo para autorizar rotas do B5 mantendo bloqueio de `B6`/`B7`. |
| `tests/stage2b/05-qr-invite-e2e-and-security.test.ts` | Criado | Suíte com 7 blocos cobrindo SVG/PNG `1024×1024`, `D2B-04`, `D2B-07`, `D2B-08`, `D2B-09`, SSR, 13 cenários, paridade `mobile`/`web_consumer`/`web_admin`, zero vazamento e `429 Retry-After`. |

---

## 3. Resultados Verificados no Ambiente Isolado (Sem Validação Externa Independente)

Todas as verificações abaixo foram executadas **exclusivamente no ambiente isolado de desenvolvimento**, sem execução contra infraestrutura externa nem CI remoto:

- **`npm run test:all` (`vitest run tests/stage1/ tests/stage2/ tests/stage2b/`):**
  - **17/17 arquivos aprovados, 90/90 testes aprovados** (`05-qr-invite-e2e-and-security.test.ts`: **7/7 aprovados** em `PGlite` + handlers em processo + SSR React).
- **Typecheck e build da raiz (`npm run lint && npm run build`):**
  - `tsc --noEmit` aprovado (`0` erros).
  - `vite build` aprovado (`dist/` gerado sem erros).
- **Sub-aplicação pública (`apps/web-public`):**
  - `npx next typegen apps/web-public`, `npx tsc --noEmit -p apps/web-public/tsconfig.json` e `NODE_ENV=production npx next build apps/web-public` aprovados (`0` erros), gerando todas as rotas incluindo `/i/[churchId]`, `/convite/[inviteRef]`, `/igreja/[churchId]/convites` e `/igrejas/[slug]`.
- **Sub-aplicação administrativa (`apps/admin-web`):**
  - `npx next typegen apps/admin-web`, `npx tsc --noEmit -p apps/admin-web/tsconfig.json` e `NODE_ENV=production npx next build apps/admin-web` aprovados (`0` erros).
- **Verificações indisponíveis / não executadas no sandbox:**
  - `which deno` retornou ausência de binário (`DENO_NOT_FOUND`): **sem execução real em runtime Deno** neste container.
  - `npm audit --omit=dev` retornou `ENOLOCK` (sem `package-lock.json` gerado no sandbox).
- **Integridade de escopo verificada:**
  - `supabase/migrations/` preservado intacto com exatamente `20261206000100` até `20261206001400`.
  - Itens exclusivos de **B6** (`sw.js`, `manifest.ts`, `offline.html`, `/minha-conta`, página completa `/igreja/[churchId]`) e **B7** permanecem não iniciados nesta entrega.

---

## 4. Ressalvas Mantidas Abertas Antes de Produção

Permanecem integralmente abertas as mesmas ressalvas estruturais registradas nos blocos anteriores:
1. **`Stage2Db` continua baseado em `PGlite` isolado:** a conexão persistente com PostgreSQL remoto e a aplicação real das migrations `000100..001400` ainda não foram implementadas nem validadas.
2. **Sem validação ponta a ponta externa:** não houve teste real com Supabase Cloud, GoTrue/Google OAuth, SMTP real, servidor `next start` ativo em navegador E2E externo nem pipeline GitHub Actions CI.
3. **Store distribuído de nonces:** `InviteStateNonceStore` continua em memória de instância única (`Map`), exigindo armazenamento atômico compartilhado antes de implantação multi-instância/serverless.
4. **Domínio oficial e runtime Deno (`D2B-01`):** definição de domínio/DNS oficial e validação direta no CLI `deno` permanecem pendentes antes de qualquer publicação real.
