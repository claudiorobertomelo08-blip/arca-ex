# Auditoria Complementar P0 (`ROLE anon` × `public.church_contents`) e Proposta Definitiva de Hardening — Bloco B3

**Referências auditadas:** Commits `fa2d332aaa7508d5707ba5d762503abfee2d1026` (`fa2d332`), `bb110f89cf6b45851aa40d0d7757b92ff3abb206` (`bb110f8`), `edaef8844cd5241180b7c17b9519dd2b3d367ff2` (`edaef88`) e `ba65f62d2f262a572cd93704df1b3fdb097392db` (`ba65f62`, que atualizou exclusivamente documentação e descrições da suíte comparativa, sem alterar migrations ou código funcional) no repositório oficial `claudiorobertomelo08-blip/arca-ex`.  
**Regra normativa:** `D2B-02` (igreja `pending` acessível apenas por slug exato com aviso institucional e `noindex, nofollow`, sem exposição de perfil institucional completo ou conteúdos públicos), `Elo 11` (proteção de colunas sensíveis) e `14 Elos` (`authorize_14_links`).  
**Estado de alteração em banco/migrations:** **NENHUMA migration (`000100..001300`) foi modificada e NENHUMA migration corretiva foi criada ou aplicada nesta execução.** A SQL abaixo permanece estritamente como **proposta definitiva para decisão expressa do fundador**.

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

## 2. Proposta Definitiva de Migration Estritamente Aditiva (NÃO Aplicada)

Sugestão de nome caso autorizada expressamente pelo fundador:  
`supabase/migrations/20261206001400_stage2b_b3_church_contents_hardening.sql`

```sql
-- ============================================================================
-- PROPOSTA DEFINITIVA PARA DELIBERAÇÃO DO FUNDADOR — NÃO APLICADA / NÃO CRIADA
-- Objetivo: Hardening completo de colunas e políticas RLS de public.church_contents
-- para ROLE anon (D2B-02 + Elo 11), preservando ROLE authenticated + 14 Elos.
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

Todos os impactos específicos abaixo foram **validados empiricamente** (não presumidos) pela suíte comparativa `tests/stage2b/03c-church-contents-hardening-comparative.test.ts` (4 testes em `PGlite`, comparando `dbBefore` = `000100..001300` atual vs `dbAfter` = `000100..001300` + SQL proposta aplicada somente em memória). A regressão ampla das Etapas 1, 2 e 2B é verificada separadamente pela suíte completa `npm run test:all` (15 arquivos / 75 testes em `PGlite`), e não pela suíte `03c` isoladamente:

1. **Avaliação das políticas RLS sem conceder `deleted_at`/`is_published` a `anon`:**
   - **Comprovado no `PGlite`:** `SELECT id, church_id, content_type, title, body FROM public.church_contents` sob `ROLE anon` continua executando sem erro e filtrando `deleted_at IS NULL AND is_published = true` via `church_contents_select_public_anon`, pois o PostgreSQL avalia a expressão `USING (...)` sem exigir `SELECT` do chamador sobre colunas não projetadas/referenciadas na consulta externa.
2. **RPC `SECURITY DEFINER` (`public.resolve_public_church_by_slug`) e consultas públicas SSR:**
   - **Comprovado no `PGlite`:** a RPC `resolve_public_church_by_slug` executa com privilégios do proprietário (`postgres`) e segue retornando exatamente os mesmos conteúdos para `verified` e `[]` para `pending`, preservando `listVerifiedDirectoryChurches` e `listVerifiedSitemapChurches` em processo Node (sem teste HTTP E2E real contra servidor Next.js).
3. **Views selecionadas (`public_churches_directory_view`, `public_churches_sitemap_view`, `public_profiles_directory_view`, `public_artists_directory_view`):**
   - Nenhuma dessas views lê `public.church_contents`; as quatro foram consultadas sob `ROLE anon` após a aplicação em `dbAfter` e permaneceram funcionais.
4. **`ROLE authenticated` e acesso de gestores em igrejas `pending` (14 Elos):**
   - **Comprovado no `PGlite`:** `REVOKE SELECT ... FROM PUBLIC, anon` executado como `postgres` **não afeta** `ROLE authenticated`; gestores autorizados (via `authorize_14_links`) em igreja `pending` continuam lendo publicados e rascunhos (inclusive `author_account_id`), criando via `POST /api/churches/:churchId/contents` (`201`) e listando via `GET` (`200`), enquanto usuários autenticados sem vínculo seguem recebendo `0` linhas.

---

## 5. Resultados dos Testes Comparativos Antes × Depois (`tests/stage2b/03c-church-contents-hardening-comparative.test.ts`)

| Cenário Comparativo | Antes (`dbBefore`: `000100..001300`) | Depois (`dbAfter`: proposta em memória) | Status |
|---|---|---|---|
| `ROLE anon`: `has_column_privilege` em `author_account_id`, `last_edited_by_account_id`, `unit_id`, `ministry_id` | **`true`** (exposto) | **`false`** (protegido) | **VALIDADO** |
| `ROLE anon`: `SELECT author_account_id` / `SELECT last_edited_by_account_id, unit_id, ministry_id` / `SELECT *` em `church_contents` | Retorna linhas `verified` com UUID interno | Rejeitado com **`permission denied for table church_contents` (`42501`)** | **VALIDADO** |
| `ROLE anon`: `SELECT` das 8 colunas públicas em igreja `verified` | Retorna somente publicados (`0` rascunhos) | **Idêntico** (`Culto Público Verificado Comparativo`, `0` rascunhos) | **VALIDADO** |
| `ROLE anon`: leitura de conteúdos em igreja `pending` | `0` linhas (`001200` ativo) | **`0` linhas** | **VALIDADO** |
| Gestor `authenticated` (`14 Elos`) lendo publicados + rascunhos da própria igreja `pending` | `2` linhas (com `author_account_id`) | **Idêntico** (`2` linhas, `has_column_privilege` preservado) | **VALIDADO** |
| Líder com escopo restrito (`louvorLeaderId`) vs usuário autenticado sem vínculo em `pending` e rascunhos `verified` | `0` linhas | **`0` linhas** | **VALIDADO** |
| Consultas públicas SSR (`resolvePublicChurchBySlug`), views selecionadas (`directory`, `sitemap`, `profiles`, `artists`), RPC e API de conteúdo (`/api/churches/:id/contents` `POST`/`GET`) | Funcional | **Idêntico / Funcional (em `PGlite`)** | **VALIDADO** |

---

## 6. Riscos e Limitações Ainda Existentes

1. **Comportamento de consultas PostgREST diretas por `ROLE anon` (`SELECT *` ou `WHERE is_published = true`):**
   - Com a restrição de colunas proposta, qualquer cliente anônimo que tentar `SELECT *` ou filtrar explicitamente por `is_published`, `deleted_at`, `created_at`, `unit_id`, `ministry_id` ou `author_account_id` diretamente em `/rest/v1/church_contents` receberá erro PostgreSQL `42501 permission denied`. Esse é o comportamento desejado de defesa em profundidade (análogo ao de `public.churches`), exigindo que clientes anônimos utilizem apenas a projeção explícita das 8 colunas públicas ou a RPC `resolve_public_church_by_slug(text)`.
2. **Histórico literal de `001100`:**
   - Como migrations já publicadas não são editadas retroativamente sem autorização, `20261206001100` mantém seu texto original no histórico (mitigado por `001200` na execução sequencial completa e reforçado caso a migration `001400` seja autorizada).
3. **Limites de execução externa e cobertura ainda não realizada no sandbox:**
   - Testes executados exclusivamente em `PGlite` local no sandbox (não contra Postgres remoto Supabase), sem runtime `deno` instalado (`DENO_NOT_INSTALLED`), **sem validação HTTP E2E real contra servidor Next.js em execução (`next start`)** e **sem execuções ou status checks de CI independente no GitHub Actions** para os commits `fa2d332`, `bb110f8`, `edaef88` e `ba65f62`.
