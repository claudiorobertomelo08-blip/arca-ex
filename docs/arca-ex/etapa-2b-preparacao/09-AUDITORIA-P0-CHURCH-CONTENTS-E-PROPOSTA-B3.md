# Auditoria Complementar P0 (`ROLE anon` × `public.church_contents`) e Proposta Definitiva de Hardening — Bloco B3

**Referências auditadas e publicadas:** Commits `fa2d332aaa7508d5707ba5d762503abfee2d1026` (`fa2d332`), `bb110f89cf6b45851aa40d0d7757b92ff3abb206` (`bb110f8`), `edaef8844cd5241180b7c17b9519dd2b3d367ff2` (`edaef88`), `ba65f62d2f262a572cd93704df1b3fdb097392db` (`ba65f62`), `0cebea17c437b664dae5eee6cf27d673302790d4` (`0cebea1` — publicação dos 6 arquivos da rodada da migration `001400`) e `98009db269d7e62aad27208980a6b7683cdf8dca` (`98009db` — publicação dos documentos `08`, `09` e `10-TRANSICAO-B3-PARA-B4.md`) no repositório oficial `claudiorobertomelo08-blip/arca-ex`.  
**Regra normativa:** `D2B-02` (igreja `pending` acessível apenas por slug exato com aviso institucional e `noindex, nofollow`, sem exposição de perfil institucional completo ou conteúdos públicos), `Elo 11` (proteção de colunas sensíveis) e `14 Elos` (`authorize_14_links`).  
**Estado de criação, publicação e validação:** Após aprovação expressa do fundador, a migration estritamente aditiva `supabase/migrations/20261206001400_stage2b_b3_church_contents_hardening.sql` foi criada, publicada no GitHub pelo commit `0cebea1` (junto com `db.ts`, `03b`, `03c`, `08` e `09`) e validada sequencialmente sobre `000100..001300` exclusivamente no banco isolado `PGlite`. Todas as migrations anteriores (`000100..001300`) permaneceram intactas e **nenhuma alteração foi aplicada no Supabase remoto**.

---

## 1. Diagnóstico Técnico Estrutural (`000800`, `001100`, `001200`, `001300`)

1. **Migration `20261206001100_stage2b_public_seo_invites_qr.sql` (linhas 100–157):**
   - Criou `public.is_church_publicly_visible(p_church_id uuid)` aceitando `('verified', 'pending')` e vinculou `church_contents_select_public_anon` e `church_contents_select_authenticated` a essa função.
2. **Migration `20261206001200_stage2b_b1_pending_hardening.sql` (linhas 66–80):**
   - Já corrigiu em sequência `public.is_church_publicly_visible(uuid)` via `CREATE OR REPLACE FUNCTION` para exigir estritamente `c.verification_status = 'verified' AND c.deleted_at IS NULL`.
3. **Achado real remanescente (`20261206000800` linha 90 — exposição de colunas internas para `ROLE anon`):**
   - Ao contrário de `public.churches` (hardened em `001100`), `public.church_contents` manteve `GRANT SELECT ON public.church_contents TO anon, authenticated` em **todas as colunas**.
   - Com isso, `ROLE anon` ainda consegue consultar diretamente `author_account_id`, `last_edited_by_account_id`, `unit_id`, `ministry_id` e demais colunas internas em conteúdos publicados de igrejas `verified`.

---

## 2. Migration Aditiva `001400` Publicada em `0cebea1` e Validada em `PGlite` Isolado (Não Aplicada Remotamente)

Arquivo criado e publicado no commit `0cebea1`:  
`supabase/migrations/20261206001400_stage2b_b3_church_contents_hardening.sql`

```sql
-- ============================================================================
-- ARKA EX — Migration 001400 (Stage 2B — Bloco B3 Church Contents Hardening):
--   Hardening completo de colunas e políticas RLS de public.church_contents
--   para ROLE anon (D2B-02 + Elo 11), preservando ROLE authenticated + 14 Elos.
--   Strictly additive over 000100..001300.
-- ============================================================================

-- 1. Garantir que is_church_publicly_visible(uuid) aceite EXCLUSIVAMENTE 'verified' e não deletada
CREATE OR REPLACE FUNCTION public.is_church_publicly_visible(p_church_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.churches c
    WHERE c.id = p_church_id
      AND c.deleted_at IS NULL
      AND c.verification_status = 'verified'
  );
$$;

REVOKE ALL ON FUNCTION public.is_church_publicly_visible(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_church_publicly_visible(uuid) TO anon, authenticated, service_role;

-- 2. Revogar SELECT irrestrito de PUBLIC/anon e conceder SELECT apenas nas 8 colunas públicas mínimas
--    (Preserva integralmente GRANT SELECT, INSERT, UPDATE de ROLE authenticated da 000800)
REVOKE SELECT ON public.church_contents FROM PUBLIC, anon;
GRANT SELECT (
  id,
  church_id,
  content_type,
  title,
  body,
  media_urls,
  published_at,
  updated_at
) ON public.church_contents TO anon;

-- 3. Política anônima estritamente para conteúdos publicados e não deletados de igrejas 'verified'
DROP POLICY IF EXISTS church_contents_select_public_anon ON public.church_contents;
CREATE POLICY church_contents_select_public_anon ON public.church_contents
  FOR SELECT TO anon
  USING (
    deleted_at IS NULL
    AND is_published = true
    AND public.is_church_publicly_visible(church_id)
  );

-- 4. Política autenticada preservando acesso institucional (14 Elos) inclusive para igrejas 'pending'
DROP POLICY IF EXISTS church_contents_select_authenticated ON public.church_contents;
CREATE POLICY church_contents_select_authenticated ON public.church_contents
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      (
        is_published = true
        AND public.is_church_publicly_visible(church_id)
      )
      OR public.authorize_14_links(
        'church_admin',
        church_id,
        unit_id,
        ministry_id,
        'church_contents',
        'manage_contents',
        'read',
        'authorized_team',
        CASE
          WHEN ministry_id IS NOT NULL THEN 'ministry'
          WHEN unit_id IS NOT NULL THEN 'unit'
          ELSE 'church'
        END,
        'church'
      )
    )
  );
```

---

## 3. Justificativa por Privilégio Concedido ou Revogado

| Objeto / Coluna em `public.church_contents` | Decisão para `ROLE anon` | Decisão para `ROLE authenticated` | Justificativa Técnica |
|---|---|---|---|
| `id`, `content_type`, `title`, `body`, `media_urls`, `published_at`, `updated_at` | **Concedido (`GRANT SELECT`)** | Mantido | Conjunto exato de atributos exibidos na página pública SSR `/igrejas/[slug]` e retornados pela RPC `resolve_public_church_by_slug(text)`. |
| `church_id` | **Concedido (`GRANT SELECT`)** | Mantido | Necessário para junções ou filtros públicos por igreja verificada, espelhando `public.churches(id)`. |
| `author_account_id`, `last_edited_by_account_id` | **Revogado (`42501 permission denied`)** | Mantido (equipe autorizada) | UUIDs internos de contas da plataforma/equipe pastoral não devem ser enumeráveis nem correlacionáveis por usuários anônimos (`Elo 11`). |
| `unit_id`, `ministry_id` | **Revogado (`42501 permission denied`)** | Mantido (equipe autorizada) | Metadados internos de segmentação estrutural usados pelos 14 Elos; o SSR público não depende deles. |
| `is_published`, `deleted_at`, `created_at` | **Revogado (`42501 permission denied`)** | Mantido (equipe autorizada) | O filtro `deleted_at IS NULL AND is_published = true` é imposto internamente pela RLS; `anon` só enxerga registros publicados ativos. |
| `INSERT`, `UPDATE`, `DELETE` | **Negado** | `INSERT`/`UPDATE` conforme `000800` + `14 Elos` | Mantém imutabilidade para visitantes anônimos e escrita restrita à equipe institucional autorizada. |

---

## 4. Verificação Empírica de Impacto sobre RLS, Views, RPCs e SSR

Todos os impactos específicos abaixo foram **validados empiricamente** após a criação da migration `20261206001400_stage2b_b3_church_contents_hardening.sql`, pela execução sequencial das migrations reais em disco na suíte comparativa `tests/stage2b/03c-church-contents-hardening-comparative.test.ts` (4 testes em `PGlite`, comparando `dbBefore` = `000100..001300` vs `dbAfter` = `000100..001400`) e na suíte `03b` (`3` testes). A regressão ampla das Etapas 1, 2 e 2B sobre a cadeia completa `000100..001400` foi validada separadamente via `npm run test:all` (15 arquivos / 75 testes em `PGlite`):

1. **Avaliação das políticas RLS sem conceder `deleted_at`/`is_published` a `anon`:**
   - **Comprovado no `PGlite`:** `SELECT id, church_id, content_type, title, body FROM public.church_contents` sob `ROLE anon` continua executando sem erro e filtrando `deleted_at IS NULL AND is_published = true` via `church_contents_select_public_anon`, pois o PostgreSQL avalia a expressão `USING (...)` sem exigir `SELECT` do chamador sobre colunas não projetadas/referenciadas na consulta externa.
2. **RPC `SECURITY DEFINER` (`public.resolve_public_church_by_slug`) e consultas públicas SSR:**
   - **Comprovado no `PGlite`:** a RPC `resolve_public_church_by_slug` executa com privilégios do proprietário (`postgres`) e segue retornando exatamente os mesmos conteúdos para `verified` e `[]` para `pending`, preservando `listVerifiedDirectoryChurches` e `listVerifiedSitemapChurches` em processo Node (sem teste HTTP E2E real contra servidor Next.js).
3. **Views selecionadas (`public_churches_directory_view`, `public_churches_sitemap_view`, `public_profiles_directory_view`, `public_artists_directory_view`):**
   - Nenhuma dessas views lê `public.church_contents`; as quatro foram consultadas sob `ROLE anon` após a aplicação de `001400` em `dbAfter` e permaneceram funcionais.
4. **`ROLE authenticated` e acesso de gestores em igrejas `pending` (14 Elos):**
   - **Comprovado no `PGlite`:** `REVOKE SELECT ... FROM PUBLIC, anon` em `001400` **não afeta** `ROLE authenticated` (`SELECT` nas 15 colunas + privilégios de tabela `SELECT`, `INSERT` e `UPDATE` preservados); gestores autorizados (via `authorize_14_links`) em igreja `pending` continuam lendo publicados e rascunhos (inclusive `author_account_id`), criando via `POST /api/churches/:churchId/contents` (`201`) e listando via `GET` (`200`), enquanto usuários autenticados sem vínculo seguem recebendo `0` linhas.

---

## 5. Resultados Efetivos dos Testes Comparativos (`000100..001300` × `000100..001400`)

| Cenário Comparativo | Antes (`dbBefore`: `000100..001300`) | Depois (`dbAfter`: `000100..001400` real em disco) | Status |
|---|---|---|---|
| `ROLE anon`: `has_column_privilege` em `author_account_id`, `last_edited_by_account_id`, `unit_id`, `ministry_id`, `is_published`, `deleted_at`, `created_at` | **`true`** (exposto) | **`false`** (protegido; `INSERT`/`UPDATE`/`DELETE` = `false`) | **VALIDADO (`03b` + `03c`)** |
| `ROLE anon`: `SELECT author_account_id` / `SELECT last_edited_by_account_id, unit_id, ministry_id` / `SELECT *` em `church_contents` | Retorna linhas `verified` com UUID interno | Rejeitado com **`permission denied for table church_contents` (`42501`)** | **VALIDADO (`03b` + `03c`)** |
| `ROLE anon`: `SELECT` das 8 colunas públicas em igreja `verified` | Retorna somente publicados (`0` rascunhos) | **Idêntico** (`Culto Público Verificado Comparativo`, `0` rascunhos) | **VALIDADO (`03c`)** |
| `ROLE anon`: leitura de conteúdos em igreja `pending`, `rejected` ou deletada | `0` linhas (`001200` ativo) | **`0` linhas** | **VALIDADO (`03b` + `03c`)** |
| Gestor `authenticated` (`14 Elos`) lendo publicados + rascunhos da própria igreja `pending` | `2` linhas (com `author_account_id`) | **Idêntico** (`2` linhas; `SELECT`/`INSERT`/`UPDATE` preservados) | **VALIDADO (`03b` + `03c`)** |
| Líder com escopo restrito (`louvorLeaderId`) vs usuário autenticado sem vínculo em `pending` e rascunhos `verified` | `0` linhas | **`0` linhas** | **VALIDADO (`03b` + `03c`)** |
| Consultas públicas SSR (`resolvePublicChurchBySlug`), views selecionadas (`directory`, `sitemap`, `profiles`, `artists`), RPC e API de conteúdo (`/api/churches/:id/contents` `POST`/`GET`) | Funcional | **Idêntico / Funcional (em `PGlite`)** | **VALIDADO (`03c`)** |
| Regressão completa pós-`001400` (`npm run test:all`) + `next build` (`apps/web-public`) + `typegen`/`tsc`/`vite build` | — | **`15` arquivos / `75` testes aprovados**; `next build` (`888ms` + TS `1029ms`) e TypeScript (`0` erros) | **VALIDADO (sandbox local)** |

---

## 6. Riscos e Limitações Ainda Existentes

1. **Comportamento de consultas PostgREST diretas por `ROLE anon` (`SELECT *` ou `WHERE is_published = true`):**
   - Com a restrição de colunas em `001400`, qualquer cliente anônimo que tentar `SELECT *` ou filtrar explicitamente por `is_published`, `deleted_at`, `created_at`, `unit_id`, `ministry_id` ou `author_account_id` diretamente em `/rest/v1/church_contents` receberá erro PostgreSQL `42501 permission denied`. Esse é o comportamento desejado de defesa em profundidade (análogo ao de `public.churches`), exigindo que clientes anônimos utilizem apenas a projeção explícita das 8 colunas públicas ou a RPC `resolve_public_church_by_slug(text)`.
2. **Histórico literal de `001100`:**
   - Migrations anteriores (`000100..001300`) não foram editadas retroativamente; `001400` atua de forma estritamente aditiva ao final da cadeia.
3. **Limites de execução externa e rastreabilidade pós-`98009db`:**
   - Todos os resultados acima foram executados localmente no sandbox isolado (`PGlite` + Vitest + Turbopack `next build`), **sem** acesso ao Postgres remoto Supabase, **sem** aplicação remota da migration `001400`, **sem** runtime `deno` (`DENO_NOT_INSTALLED`), **sem validação HTTP E2E real contra servidor Next.js em execução (`next start`)** e **sem execuções ou status checks de CI independente no GitHub Actions**.
   - Os **6 arquivos da rodada da migration `001400`** (`001400` SQL, `src/server/stage2/db.ts`, `03b`, `03c`, `08` e `09`) foram **confirmadamente publicados no GitHub pelo commit `0cebea1`** (`0cebea17c437b664dae5eee6cf27d673302790d4`), e os **3 documentos de consolidação B3 e transição B3 → B4** (`08-RELATORIO-ENTREGA-BLOCO-B3.md`, `09-AUDITORIA-P0-CHURCH-CONTENTS-E-PROPOSTA-B3.md` e `10-TRANSICAO-B3-PARA-B4.md`) foram **confirmadamente publicados pelo commit `98009db`** (`98009db269d7e62aad27208980a6b7683cdf8dca`). Este ajuste registra apenas a referência de `98009db` nos documentos `08` e `09`, sem alterações em SQL, código funcional, testes ou no planejamento de `10-TRANSICAO-B3-PARA-B4.md`.
