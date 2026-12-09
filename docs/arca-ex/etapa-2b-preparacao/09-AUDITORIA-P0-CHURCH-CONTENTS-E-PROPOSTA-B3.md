# Auditoria Complementar P0 (`ROLE anon` × `public.church_contents`) e Proposta de Migration Aditiva — Bloco B3

**Referência auditada:** Commit `fa2d332aaa7508d5707ba5d762503abfee2d1026` (`claudiorobertomelo08-blip/arca-ex`)  
**Regra normativa avaliada:** `D2B-02` (igreja `pending` acessível apenas por slug exato com aviso institucional e `noindex, nofollow`, sem exposição de perfil institucional completo ou conteúdos públicos), `Elo 11` (proteção de colunas sensíveis) e `14 Elos` (`authorize_14_links`).  
**Estado de alteração em banco/migrations:** **NENHUMA migration anterior (`001100`, `001200`, `001300`) foi alterada e NENHUMA migration corretiva foi criada ou aplicada nesta execução.** Este documento registra a investigação empírica e a proposta técnica formal para deliberação do fundador.

---

## 1. Diagnóstico Técnico Estrutural (`000800`, `001100`, `001200`, `001300`)

1. **O que foi definido na migration `20261206001100_stage2b_public_seo_invites_qr.sql` (linhas 100–157):**
   - `public.is_church_publicly_visible(p_church_id uuid)` foi criada originalmente aceitando `c.verification_status IN ('verified', 'pending')`.
   - `church_contents_select_public_anon` (`FOR SELECT TO anon`) utilizou `deleted_at IS NULL AND is_published = true AND public.is_church_publicly_visible(church_id)`.
   - `church_contents_select_authenticated` (`FOR SELECT TO authenticated`) utilizou `(is_published = true AND public.is_church_publicly_visible(church_id)) OR public.authorize_14_links('church_admin', church_id, unit_id, ministry_id, 'church_contents', 'manage_contents', 'read', 'authorized_team', ...)`.
2. **O que já foi corrigido pela migration `20261206001200_stage2b_b1_pending_hardening.sql` (linhas 66–80):**
   - Na cadeia completa (`000100..001300`), `001200` redefiniu `public.is_church_publicly_visible(p_church_id uuid)` via `CREATE OR REPLACE FUNCTION` passando a exigir estritamente `c.verification_status = 'verified' AND c.deleted_at IS NULL`.
   - Portanto, quando `001100` e `001200` são aplicadas em sequência, `church_contents_select_public_anon` passa a retornar **falso** para igrejas `pending`. Porém, em revisão isolada de `001100` (ou se a função helper voltasse a ser reutilizada de forma ambígua), o texto literal de `001100` ainda carregava a versão permissiva com `'pending'`.
3. **Achado real remanescente mesmo após `001200` + `001300` (Privilégio de Coluna `anon` em `public.church_contents`):**
   - Na migration `20261206000800_rls_policies_and_grants.sql` (linha 90), foi concedido privilégio amplo de tabela:
     ```sql
     GRANT SELECT ON public.church_contents TO anon, authenticated;
     ```
   - Ao contrário de `public.churches` (que recebeu `REVOKE SELECT ON public.churches FROM anon; GRANT SELECT (<colunas_públicas>) ON public.churches TO anon;` em `001100`), `public.church_contents` **nunca teve revogação/restrição de colunas para `anon`**.
   - Consequência objetiva comprovada no `PGlite`: qualquer consulta direta sob `ROLE anon` em `public.church_contents` para uma igreja `verified` consegue selecionar colunas internas de autoria e estrutura (`author_account_id`, `last_edited_by_account_id`, `unit_id`, `ministry_id`).

---

## 2. Reprodução Controlada em Ambiente Isolado (`PGlite`)

**Evidência executável automatizada:** `tests/stage2b/03b-p0-anon-church-contents-repro.test.ts` (executada via `npm run test:stage2b`).

### 2.1 SQL Exato Utilizado na Reprodução
```sql
-- Setup de teste em ambiente isolado (PGlite):
--   pendingChurchId  = 22222222-2222-4222-8222-222222222202 (Comunidade Vida Nova, verification_status = 'pending')
--   verifiedChurchId = 22222222-2222-4222-8222-222222222201 (Igreja Evangélica Esperança, verification_status = 'verified')
--   rejectedChurchId = b3a00000-0000-4000-8000-000000000102 (verification_status = 'rejected')
--   deletedChurchId  = b3a00000-0000-4000-8000-000000000103 (verification_status = 'verified', deleted_at IS NOT NULL)

-- Leituras sob ROLE anon:
BEGIN;
SET LOCAL ROLE anon;

SELECT id, title FROM public.church_contents WHERE church_id = :pendingChurchId;
SELECT id, title, author_account_id FROM public.church_contents WHERE church_id = :verifiedChurchId ORDER BY id;
SELECT id, title FROM public.church_contents WHERE church_id = :rejectedChurchId;
SELECT id, title FROM public.church_contents WHERE church_id = :deletedChurchId;

ROLLBACK;

-- Verificação de privilégios de coluna para anon em public.church_contents:
SELECT
  has_column_privilege('anon', 'public.church_contents', 'author_account_id', 'SELECT') AS can_select_author,
  has_column_privilege('anon', 'public.church_contents', 'last_edited_by_account_id', 'SELECT') AS can_select_editor,
  has_column_privilege('anon', 'public.church_contents', 'unit_id', 'SELECT') AS can_select_unit,
  has_column_privilege('anon', 'public.church_contents', 'ministry_id', 'SELECT') AS can_select_ministry;
```

### 2.2 Resultados Observados no `PGlite`

| Cenário Testado | Cadeia `000100..001100` Isolada | Cadeia Completa Atual (`000100..001300`) | Observação |
|---|---|---|---|
| **Igreja `pending` com conteúdo publicado (`ROLE anon`)** | **RETORNADO (`1` linha — vazamento confirmado em `001100` isolada)** | **BLOQUEADO (`0` linhas)** | `001200` já sobrescreveu `is_church_publicly_visible()` para `'verified'`. |
| **Igreja `verified` com conteúdo publicado (`ROLE anon`)** | Retornado | **Retornado (`>= 2` linhas), expondo `author_account_id`** | **Pendência real:** `has_column_privilege('anon', 'public.church_contents', 'author_account_id', 'SELECT') = true` (e também `last_edited_by_account_id`, `unit_id`, `ministry_id`). |
| **Igreja `rejected` com conteúdo publicado (`ROLE anon`)** | Bloqueado (`0` linhas) | **BLOQUEADO (`0` linhas)** | Protegido. |
| **Igreja `verified` soft-deleted (`deleted_at IS NOT NULL`) (`ROLE anon`)** | Bloqueado (`0` linhas) | **BLOQUEADO (`0` linhas)** | Protegido. |
| **Gestor autorizado (`ROLE authenticated` + `14 elos`) em igreja `pending`** | Permitido | **PERMITIDO (`2` linhas: publicado + rascunho)** | Acesso da equipe da própria igreja preservado via `authorize_14_links`. |
| **Usuário autenticado terceiro sem cargo (`ROLE authenticated`) em igreja `pending`** | Bloqueado | **BLOQUEADO (`0` linhas)** | Isolamento preservado. |

---

## 3. Proposta Técnica de Migration Estritamente Aditiva (NÃO Aplicada / Aguardando Decisão do Fundador)

Caso o fundador autorize em bloco futuro uma migration estritamente aditiva (ex.: `supabase/migrations/20261206001400_stage2b_b3_church_contents_hardening.sql`), **sem editar `001100`, `001200` ou `001300`**, recomenda-se o SQL abaixo:

```sql
-- PROPOSTA TÉCNICA SOMENTE PARA REVISÃO — NÃO CRIADA E NÃO APLICADA NESTA EXECUÇÃO
-- Objetivo: Blindagem defensiva completa de public.church_contents para ROLE anon (D2B-02 + Elo 11),
-- eliminando exposição de colunas internas (author_account_id, last_edited_by_account_id, unit_id, ministry_id)
-- e tornando a policy anônima auto-contida e inequívoca sem depender de comportamento histórico de 001100.

-- 1. Garantir por SECURITY DEFINER que is_church_publicly_visible aceite EXCLUSIVAMENTE igrejas 'verified' e não deletadas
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

-- 2. Restringir privilégios de coluna de public.church_contents para ROLE anon (Elo 11)
-- Preserva integridade de authenticated (equipe autorizada continua podendo ler todas as colunas permitidas pela RLS)
REVOKE SELECT ON public.church_contents FROM anon;
GRANT SELECT (
  id,
  church_id,
  content_type,
  title,
  body,
  media_urls,
  is_published,
  published_at,
  created_at,
  updated_at
) ON public.church_contents TO anon;

-- 3. Tornar a política de leitura anônima auto-contida e explícita para 'verified'
DROP POLICY IF EXISTS church_contents_select_public_anon ON public.church_contents;
CREATE POLICY church_contents_select_public_anon ON public.church_contents
  FOR SELECT TO anon
  USING (
    deleted_at IS NULL
    AND is_published = true
    AND public.is_church_publicly_visible(church_id)
  );

-- 4. Política autenticada preservada:
--    - Qualquer usuário autenticado ativo lê conteúdo publicado APENAS de igreja 'verified';
--    - Gestor / equipe autorizada pelos 14 elos (authorize_14_links) continua lendo todos os conteúdos
--      (rascunhos, publicados e conteúdos da própria igreja mesmo em status 'pending'),
--      desde que a igreja e o usuário não estejam deletados.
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

### Como a Proposta Preserva Todo Acesso Autorizado e Evita Regressões
1. **Acesso público de igrejas `verified`:** `anon` e o SSR de `apps/web-public` (`resolve_public_church_by_slug`) continuam lendo todos os conteúdos publicados e campos públicos necessários (`id`, `church_id`, `content_type`, `title`, `body`, `media_urls`, `published_at`, `updated_at`), sem expor `author_account_id` ou `last_edited_by_account_id` via PostgREST direto.
2. **Acesso autenticado autorizado a conteúdos de igrejas `pending`:** `church_contents_select_authenticated` mantém a ramificação `OR public.authorize_14_links('church_admin', church_id, unit_id, ministry_id, 'church_contents', 'manage_contents', 'read', 'authorized_team', ...)`. Dentro de `authorize_14_links` (`000700`), a validação verifica conta ativa, vínculo institucional `active` e permissão efetiva nos 14 elos **sem bloquear `verification_status = 'pending'`**, exigindo apenas `c.deleted_at IS NULL`. Assim, fundadores e gestores da igreja `pending` mantêm gestão dos próprios conteúdos e rascunhos no painel autenticado, enquanto `ROLE anon` e usuários autenticados externos à equipe têm acesso **totalmente negado** (`0` linhas).
3. **Compatibilidade com Etapas 1 e 2:** nenhuma assinatura de função, tabela ou fluxo administrativo existente é alterada; `GRANT SELECT ON public.church_contents TO authenticated` da `000800` permanece intacto.
