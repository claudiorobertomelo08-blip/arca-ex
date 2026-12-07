# Registro Consolidado de Decisões, Condições e Riscos Pendentes da Etapa 2B (`D2B-01` a `D2B-09`)

**Status:** **PENDENTE DE DECISÃO DO FUNDADOR — NÃO INICIAR IMPLEMENTAÇÃO DA ETAPA 2B ANTES DA APROVAÇÃO**  
**Referência:** [`00-ESPECIFICACAO-ETAPA-2B.md`](./00-ESPECIFICACAO-ETAPA-2B.md) · [`ADR-001 Rev.1`](../adrs/ADR-001-REV1-D01-tres-portas-entrada-v1.md) · [`ADR-002 Rev.1`](../adrs/ADR-002-REV1-D02-vinculo-automatico-convite-rls.md) · [`08-PLANO-CONSTRUCAO-ETAPAS.md`](../08-PLANO-CONSTRUCAO-ETAPAS.md)  
**Regra de Governança:** A decisão central de **vínculo automático via QR Code / endereço de convite com confirmação expressa** (`ADR-002 Rev.1`) e a arquitetura de hosts **`Estrutura 1A` (`D2B-01`)** já estão **aprovadas pelo fundador**. Permanecem **estritamente em aberto (não inventadas nem aprovadas por omissão)**: a **escolha e o registro do domínio oficial** (`D2B-01`) e todas as decisões **`D2B-02` a `D2B-09`** abaixo, aguardando deliberação do fundador.

---

## Quadro-Resumo das Pendências

| Código | Tema | Bloqueante para Iniciar Etapa 2B? | Opção Recomendada pela Engenharia | Status |
|---|---|---|---|---|
| **`D2B-01`** | Estrutura de hosts (`1A`) + Escolha e registro do domínio canônico oficial | **SIM** *(registro DNS e nome final do domínio obrigatórios antes de deploy público/QR impresso)* | **Estrutura `1A` APROVADA:** domínio raiz canônico (`https://<dominio>/igrejas/<slug>` + rotas distintas `/i/<id>` / `/convite/<ref>`) + `https://admin.<dominio>` separado | **`[Estrutura 1A Consolidada]`** *(Escolha e registro do domínio **`[Pendência]`**)* |
| **`D2B-02`** | Política de página pública e indexação SEO para `verification_status = 'pending'` | **SIM** | **Opção 2A:** Página acessível por link/QR com banner *"Cadastro em verificação institucional"* + `noindex, nofollow` + **fora** do `sitemap.xml` | **`[Pendência]`** |
| **`D2B-03`** | Escopo autenticado do usuário final dentro do Web/PWA vs redirecionamento ao App Expo | **SIM** | **Opção 3A:** Confirmação do convite + Seguir + Solicitação manual sem convite + Troca de Contexto + Oração com vínculo `active` no PWA + CTA para App Expo completo | **`[Pendência]`** |
| **`D2B-04`** | Identificador da igreja no QR Code & proteção contra mudança de `slug` | **SIM** | **Opção A:** QR codifica rota imutável baseada em `church_uuid` (`/i/<church_uuid>?c=<invite_code>`), preservando QRs impressos mesmo se `slug` mudar | **`[Pendência]`** |
| **`D2B-05`** | Nova capability dedicada `web_consumer` isolada de `web_admin` e `mobile` | **SIM** | **Aprovar capability `web_consumer` (`aud: arka_web_consumer`)** com `403` absoluto em rotas administrativas/soberanas | **`[Pendência]`** |
| **`D2B-06`** | Vídeos (Etapa 4) na página pública Web/PWA da igreja (`D-01 Rev.1 × D-05 PD-03`) | **NÃO bloqueia a Etapa 2B** *(bloqueia apenas a Etapa 4 / Portão Pré-Mídia)* | Manter Etapa 2B **100% sem vídeo** e decidir na abertura da Etapa 4 (`D-05 PD-03` + `PF-01`) | **`[Pendência Futura — Etapa 4]`** |
| **`D2B-07`** | **Elegibilidade do convite automático em igrejas com `verification_status = 'pending'`** (`ADR-002 Rev.1`) | **SIM** *(define regra na RPC `accept_church_invite`)* | **Opção 7A:** Permitir que igreja `pending` já receba membros básicos via QR/convite com aviso visível de cadastro em verificação (ou **7B** restringir a `verified`) | **`[Pendência — Nova ADR-002 Rev.1]`** |
| **`D2B-08`** | **Exceções de reingresso via QR/convite para estados prévios (`pending`, `rejected`, `removed_by_church`, `ended_by_user`, `blocked`)** | **SIM** *(define regra de transição de estado na Etapa 2B)* | **Opção 8A:** `'blocked'` sempre bloqueia; `'removed_by_church'`/`'rejected'` exigem reabilitação manual; `'pending'` é promovido a `'active'` pelo convite; `'ended_by_user'` reativa novo vínculo | **`[Pendência — Nova ADR-002 Rev.1]`** |
| **`D2B-09`** | **Controle, rotação/revogação do endereço de convite e relação com `accepting_memberships`** | **SIM** *(define modelo de validação e UI no Painel da Igreja)* | **Opção 9A:** Código/token de convite rotacionável por igreja + toggle para ativar/pausar convite automático no Painel da Igreja (independente ou vinculado a `accepting_memberships`) | **`[Pendência — Nova ADR-002 Rev.1]`** |

---

## Detalhamento das Pendências Originais (`D2B-01` a `D2B-06`)

### `D2B-01` — Estrutura de Hosts (`Estrutura 1A` Consolidada) & Escolha/Registro do Domínio Canônico
- **Classificação:** **`[Decisão Consolidada — Estrutura 1A Aprovada]`** *(com **`[Pendência]`** aberta exclusivamente para **escolha do nome oficial e registro DNS do domínio pelo fundador**)*
- **Estrutura Consolidada (`1A`):**
  - **Domínio raiz canônico (`https://<dominio>`):** hospeda o portal Web Pública, PWA, páginas públicas individuais das igrejas (`/igrejas/<slug>`), fluxo de auth consumidor (`/entrar`, `/cadastro`) e **endereços distintos de convite/QR institucional** (`/i/<id>` / `/convite/<ref>`).
  - **Subdomínio administrativo separado (`https://admin.<dominio>`):** hospeda exclusivamente o Painel Administrativo da Igreja e o Painel Soberano Gospel X, mantendo isolamento físico de origem/cookies/Service Worker.
- **Pendência Remanescente (`D2B-01`):** escolha do nome comercial/institucional do domínio e contratação/configuração DNS pelo fundador antes do deploy público e da impressão permanente de QR Codes.
- *Alternativas históricas não escolhidas (preservadas como referência superada):* `1B` (domínio único por path `/admin/*`) e `1C` (múltiplos subdomínios `igrejas.` / `pwa.` / `admin.`).

### `D2B-02` — Política de Exibição e Indexação SEO para Igrejas `pending` vs `verified`
- **Classificação:** **`[Pendência]`** (Exige alinhamento SQL da Etapa 1 que hoje filtra apenas `deleted_at IS NULL`).
- **Alternativas:**
  - **2A *(Recomendada)*:** `verified` indexável + `sitemap.xml`; `pending` acessível apenas por link direto/QR com banner *"Cadastro em verificação institucional"*, `noindex, nofollow` e fora do `sitemap.xml`; `rejected`/`deleted_at` retornam `404`/`410`.
  - **2B:** Somente `verified` abre página pública e QR (`pending` retorna `404`).
  - **2C *(Não recomendada)*:** `pending` indexável no Google (alto risco de spam/perfis falsos).

### `D2B-03` — Escopo Autenticado no Navegador/PWA Pós-Login e Pós-Convite
- **Classificação:** **`[Pendência]`**
- **Alternativas:**
  - **3A *(Recomendada)*:** No PWA, usuário confirma convite/QR (`active` básico), segue igrejas, solicita vínculo manual (quando sem convite), alterna contexto `active` e envia Pedido de Oração, com CTA para o App Expo completo.
  - **3B (Mínima):** No PWA, usuário apenas confirma convite/QR (ou solicita vínculo manual/segue) e é direcionado ao App Expo para demais interações autenticadas.
  - **3C *(Não recomendada)*:** Replicar toda a Etapa 3 no PWA.

### `D2B-04` — Identificador no QR Code e Mutabilidade de `slug`
- **Classificação:** **`[Pendência]`**
- **Alternativas:**
  - **A *(Recomendada)*:** QR codifica rota imutável por `church_uuid` + referência de convite (`/i/<church_uuid>?c=<invite_code>`), imune à troca de `slug`.
  - **B:** Travar edição de `slug` após criação/verificação.
  - **C:** Histórico `church_slug_redirects` com redirect `301`.

### `D2B-05` — Capability Dedicada `web_consumer`
- **Classificação:** **`[Pendência]`**
- **Proposta:** Expandir `ClientCapability` (`security.ts`) para `'mobile' | 'web_admin' | 'web_consumer'` (`aud: arka_web_consumer`), mantendo `403` absoluto em rotas administrativas/soberanas e `aal2` no Painel Soberano.

### `D2B-06` — Vídeos na Página Pública Web/PWA na Futura Etapa 4 (`D-01 Rev.1 × D-05 PD-03`)
- **Classificação:** **`[Pendência Futura — Portão Pré-Mídia]`** (**NÃO** bloqueia a Etapa 2B).

---

## Detalhamento das Novas Condições, Exceções e Riscos da `ADR-002 Rev.1` (`D2B-07` a `D2B-09`)

### `D2B-07` — Convite Automático Quando a Igreja Ainda Está `verification_status = 'pending'`
- **Classificação:** **`[Pendência]`** (Bloqueante da Etapa 2B).
- **Contexto & Risco:** A `ADR-002 Rev.1` estabelece o fluxo *1. A igreja realiza seu cadastro → 2. O sistema disponibiliza seu QR Code individual → 3..7. Criação automática do vínculo*, ao mesmo tempo em que determina que **a verificação institucional da igreja permanece independente e o QR não verifica a igreja**. Se um cadastro fraudulento (`pending`) emitir QR antes de ser verificado pelo Soberano (`2FA aal2`), usuários podem se vincular a uma página ainda não verificada.
- **Alternativas:**
  - **7A *(Recomendada — Alinhada à Opção 2A)*:** Igrejas `pending` já disponibilizam QR Code e aceitam vínculos básicos automáticos **exibindo obrigatoriamente na tela de confirmação e na página um aviso transparente *"Instituição em verificação cadastral pelo ARKA EX"*** (e continuam fora do Google/`sitemap.xml` até verificação soberana).
  - **7B *(Conservadora — Alinhada à Opção 2B)*:** A igreja visualiza o preview do QR no painel, mas o aceite automático de membros pelo convite só é liberado quando `verification_status = 'verified'`.

### `D2B-08` — Exceções de Reingresso via QR/Convite Segundo Estado Prévio em `church_memberships`
- **Classificação:** **`[Pendência]`** (Bloqueante da Etapa 2B).
- **Contexto & Risco:** A Etapa 1 (`idx_memberships_active_pending_blocked_unique`) permite apenas um registro vivo em `('pending', 'active', 'blocked')` por `(account_id, church_id)`, além dos estados históricos `'rejected'`, `'ended_by_user'` e `'removed_by_church'`. Sem regra definida:
  - Uma pessoa **removida por disciplina pela igreja (`removed_by_church`)** ou **recusada (`rejected`)** poderia voltar imediatamente sem ciência da liderança se escaneasse um banner antigo de QR Code!
- **Alternativas:**
  - **8A *(Recomendada pela Segurança Institucional)*:**
    - `'active'`: idempotente (sem duplicar; mantém cargos existentes; direciona à igreja).
    - `'blocked'`: **sempre bloqueado** (convite recusado no servidor).
    - `'removed_by_church'` ou `'rejected'`: convite automático **não** reativa sozinho (ou exige nova aprovação manual / desbloqueio no Painel da Igreja) — mitigando contorno de disciplina local via QR impresso.
    - `'pending'` (pedido manual ainda aberto): convite autorizado + confirmação expressa **promove** o pedido para `'active'` registrando a origem do convite.
    - `'ended_by_user'` (saiu voluntariamente antes): convite autorizado cria/reativa novo vínculo `'active'` básico registrando origem.
  - **8B *(Permissiva para removidos/recusados)*:** Apenas `'blocked'` impede reingresso via QR/convite; `'removed_by_church'` e `'rejected'` voltariam a ficar `'active'` se usassem um convite vigente.

### `D2B-09` — Modelo de Endereço/Código de Convite, Rotação e Relação com `accepting_memberships`
- **Classificação:** **`[Pendência]`** (Bloqueante da Etapa 2B).
- **Contexto & Risco:**
  - Se o endereço de convite for idêntico à URL pública de SEO (`/igrejas/[slug]`) sem parâmetro/código de convite, fica impossível distinguir no servidor quem chegou pelo **Google** (meio sem convite → deve permanecer aprovação manual) de quem chegou por **convite/QR** (vínculo automático), além de impedir que a igreja revogue/rotacione um link vazado em grupos externos.
  - Também é necessário definir como `churches.accepting_memberships = false` afeta o QR Code/convite.
- **Alternativas:**
  - **9A *(Recomendada)*:**
    1. Cada igreja possui um **código/identificador de convite rotacionável** (`invite_code` ativo no banco, ex.: usado em `/i/<church_uuid>?c=<invite_code>` e `/convite/<invite_code>`), distinto da URL pública `/igrejas/<slug>` (que, quando acessada sem convite via Google, mantém aprovação manual `pending`).
    2. A igreja pode **pausar/reativar** ou **rotacionar** o convite no Painel da Igreja (invalidando links/QRs anteriores caso vaze indevidamente).
    3. Quando `accepting_memberships = false`, ambos os canais param de aceitar novos membros (ou controle independente de convite privado vs solicitação pública, a escolher pelo fundador).
  - **9B:** Convite único fixo ligado apenas ao `church_uuid` em `/i/<church_uuid>` sem código rotacionável (QRs físicos nunca expiram por rotação, mas não podem ser invalidados individualmente se o link vazar sem pausar toda entrada).
