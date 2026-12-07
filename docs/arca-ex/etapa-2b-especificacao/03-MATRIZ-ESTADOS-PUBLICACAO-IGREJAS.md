# Matriz de Estados de Publicação e Indexação das Igrejas — Etapa 2B

**Referência:** [`00-ESPECIFICACAO-ETAPA-2B.md`](./00-ESPECIFICACAO-ETAPA-2B.md) · `supabase/migrations/20261206000300` · `20261206000700` · `20261206000800` · `ADR-001 Rev.1` · `ADR-003` · `ADR-004`  
**Observação Arquitetural (`[Risco]`):** Na Etapa 1 atual, `public.public_churches_directory_view` (`000700`) e a policy `churches_read_public` (`000800`) filtram apenas `deleted_at IS NULL`, sem restringir `verification_status`. A implantação da Etapa 2B exigirá alinhamento SQL explícito à alternativa que o fundador aprovar em **`D2B-02`**.

---

## 1. Matriz de Estados da Igreja (`public.churches`)

| Estado no Banco (`000300`) | Alternativa `D2B-02` | Status HTTP (`/igrejas/[slug]`) | Meta `robots` / Header `X-Robots-Tag` | Inclusão no `sitemap.xml` | Acesso por QR Code (`/i/[id]`) | Exibição no Google | Conteúdos (`church_contents`) | Ajuste SQL/RLS Exigido na E2B | Classificação |
|---|---|---|---|---|---|---|---|---|---|
| **`verification_status = 'verified'` AND `deleted_at IS NULL`** | Todas (`2A`, `2B`, `2C`) | **`200 OK`** | **`index, follow`** | **SIM** | **Ativo** → redireciona para `/igrejas/[slug]` | **SIM** (pública e indexável) | Apenas `is_published = true AND deleted_at IS NULL` *(não-vídeo)* | Incluir filtro explícito `verification_status = 'verified'` na view/sitemap | **`[Decisão Consolidada]`** *(para igreja verificada)* |
| **`verification_status = 'pending'` AND `deleted_at IS NULL`** | **Opção 2A (Recomendada)** | **`200 OK`** *(com banner "Cadastro em verificação institucional")* | **`noindex, nofollow`** | **NÃO** | **Ativo** → redireciona para `/igrejas/[slug]` com banner de verificação | **NÃO** *(fora do Google e do `sitemap` até verificar)* | Apenas `is_published = true AND deleted_at IS NULL` visíveis no link direto | View de `sitemap` filtra `verified`; página SSR aceita `pending` com `noindex` + banner | **`[Alternativa · D2B-02]` / `[Proposta Recomendada]`** |
| **`verification_status = 'pending'` AND `deleted_at IS NULL`** | **Opção 2B (Restrita)** | **`404 Not Found`** *(público/QR bloqueados até aprovação soberana)* | **`noindex, nofollow`** | **NÃO** | **Bloqueado** → tela neutra *"Página institucional aguardando verificação"* | **NÃO** | **Inacessíveis** a `anon` e outros usuários | Restringir `churches_read_public` e `church_contents_select_public_or_staff` a `verification_status = 'verified'` (exceto equipe da própria igreja/soberano) | **`[Alternativa · D2B-02]`** |
| **`verification_status = 'pending'` AND `deleted_at IS NULL`** | **Opção 2C (Aberta — Não Recomendada)** | **`200 OK`** | `index, follow` | **SIM** | **Ativo** | **SIM** | Públicos | Nenhuma restrição extra além de `deleted_at IS NULL` | **`[Alternativa · D2B-02]` / `[Risco Alto]`** |
| **`verification_status = 'rejected'` AND `deleted_at IS NULL`** | Todas (`2A`, `2B`, `2C`) | **`404 Not Found`** *(sem expor motivo da rejeição)* | **`noindex, nofollow`** | **NÃO** | **Bloqueado** → tela neutra *"Página indisponível"* | **NÃO** | **Ocultos (`404`)** para público/consumidor | **Obrigatório na 2B:** excluir `rejected` da projeção `anon` e de `church_contents` públicos | **`[Proposta]`** |
| **Qualquer `verification_status` com `deleted_at IS NOT NULL`** | Todas (`2A`, `2B`, `2C`) | **`404 Not Found`** *(ou `410 Gone` configurável)* | **`noindex, nofollow`** | **NÃO** *(removida imediatamente)* | **Bloqueado** → tela neutra *"Página não encontrada ou desativada"* | **NÃO** *(desindexação natural por 404/410 + remoção do sitemap)* | **Bloqueados** pelo filtro `deleted_at IS NULL` da igreja e do conteúdo | Já filtrado por `deleted_at IS NULL`; reforçar no join de `church_contents` | **`[Decisão Consolidada]`** |

---

## 2. Estados Complementares e Conteúdos da Igreja

| Condição / Campo | Comportamento na Página Pública (`/igrejas/[slug]`) | Indexação SEO | Comportamento no Fluxo Autenticado | Classificação |
|---|---|---|---|---|
| **`accepting_memberships = true`** | Exibe CTA ativo *"Solicitar Vínculo"* (ou *"Entrar para solicitar vínculo"* se `anon`) | Neutro (`schema.org/Church`) — **sem número de membros (`ADR-004`)** | Usuário sem vínculo pode enviar `request_church_membership` (`pending`) | **`[Proposta]`** |
| **`accepting_memberships = false`** | Página pública continua acessível se igreja elegível; oculta/desabilita botão de solicitar vínculo com mensagem *"Igreja não está recebendo novas solicitações no momento"* | Sem alteração na indexação | `request_church_membership` rejeitado server-side; usuários já `active` mantêm acesso normal | **`[Proposta]`** |
| **`church_contents` (`is_published = true`, `deleted_at IS NULL`, `type ∈ text/notice/photo/gallery`)** | Exibido na aba/bloco de avisos públicos da igreja | Pode compor resumo público da página indexada (se igreja `verified`) | Mesmo conteúdo público; sem comentários públicos de visitante `anon` | **`[Proposta]`** |
| **`church_contents` (`is_published = false` ou `deleted_at IS NOT NULL`)** | **Nunca exibido** | **Nunca indexado** | Visível apenas para equipe autorizada no Painel da Igreja via `authorize_14_links` | **`[Decisão Consolidada]`** |
| **Conteúdo de vídeo (`videos`, Bunny Stream, Etapa 4)** | **INEXISTENTE na Etapa 2B** | **N/A** | **BLOQUEADO** até aprovação de `D-05 (PD-03)` + `PF-01` | **`[Pendência · D2B-06 / D-05]`** |
| **Rotas de Sistema (`/entrar`, `/cadastro`, `/recuperar-acesso`, `/admin/*`, `/soberano/*`)** | Pessoais/administrativas — nunca perfil público | **`noindex, nofollow` + `robots.txt` `Disallow`** | Acesso controlado por capability (`web_consumer` vs `web_admin` + `aal2`) | **`[Decisão Consolidada]`** |
