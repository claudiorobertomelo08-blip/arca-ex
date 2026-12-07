# Registro Consolidado de Decisões da Etapa 2B (`D2B-01` a `D2B-09`)

**Status:** **CONSOLIDAÇÃO OFICIAL DAS DECISÕES APROVADAS PELO FUNDADOR — AUTORIZAÇÃO EXCLUSIVAMENTE DOCUMENTAL (ZERO CÓDIGO NESTA RODADA)**  
**Data da consolidação:** 07/12/2026 *(Rodada de deliberação oficial da Etapa 2B concluída pelo fundador)*  
**Referência:** [`00-ESPECIFICACAO-ETAPA-2B.md`](./00-ESPECIFICACAO-ETAPA-2B.md) · [`ADR-001 Rev.1`](../adrs/ADR-001-REV1-D01-tres-portas-entrada-v1.md) · [`ADR-002 Rev.1`](../adrs/ADR-002-REV1-D02-vinculo-automatico-convite-rls.md) · [`08-PLANO-CONSTRUCAO-ETAPAS.md`](../08-PLANO-CONSTRUCAO-ETAPAS.md)  
**Regra de Governança:** As decisões centrais de arquitetura, publicação/indexação, paridade de permissões Web/PWA × Expo, estabilidade de QR Code, capability `web_consumer`, restrição a igrejas verificadas, regras de reingresso e controle/rotação de convites (`D2B-01` a `D2B-05` e `D2B-07` a `D2B-09`) estão **consolidadas por aprovação expressa do fundador**. Permanecem exclusivamente em aberto como **`[Pendência]`**: **(1)** escolha e registro DNS do domínio real (`D2B-01`) e **(2)** exibição de vídeos nas páginas públicas na futura Etapa 4 (`D2B-06` / `D-05 PD-03`). Esta consolidação não autoriza início imediato da implementação de código.

> **Legenda de Status Aplicada:**
> - **`[Decisão Consolidada]`**: regra aprovada expressamente pelo fundador.
> - **`[Pendência]`**: item ainda não decidido ou reservado para etapa posterior (proibido inventar por omissão).
> - **`[Superado]`**: alternativa ou regra anterior substituída pela decisão vigente, mantida apenas como histórico documental.

---

## Quadro-Resumo das Decisões (`D2B-01` a `D2B-09`)

| Código | Tema | Decisão Aprovada / Regra Vigente | Itens Substituídos (Histórico) | Status |
|---|---|---|---|---|
| **`D2B-01`** | Arquitetura de domínios, hosts e portas de entrada | **Estrutura `1A` aprovada:** domínio raiz para Web pública, PWA, páginas públicas de igrejas (`/igrejas/<slug>`) e convites (`/i/<church_uuid>?c=<invite_code>` / `/convite/<invite_code>`); subdomínio `admin.<dominio>` separado para painel admin; endereços públicos e de convite distintos; Expo permanece nativo; Web/PWA complementar; SEO/sitemap/PWA instalável; preservação da igreja de origem; zero cargos via QR; zero dados privados/financeiros/admin expostos. **Escolha e registro do domínio real permanecem abertos ao fundador.** | Alternativas `1B` e `1C` **`[Superado]`** | **`[Decisão Consolidada]`** *(Arquitetura `1A`)* · **`[Pendência]`** *(Escolha e registro DNS do domínio real)* |
| **`D2B-02`** | Publicação e indexação conforme situação institucional | **Alternativa `2A` aprovada:** `verified` pública (`200`), indexável e no `sitemap`; `pending` acessível por endereço direto com aviso de verificação institucional, `noindex, nofollow`, **fora** do `sitemap`, e **sem** gerar/ativar QR Code (`D2B-07`); `rejected`/deletada indisponível (`404`/`410`); **proibido combinar `noindex` com bloqueio em `robots.txt` que impeça leitura da diretiva**. | Opções `2B` e `2C` **`[Superado]`** | **`[Decisão Consolidada]`** |
| **`D2B-03`** | Paridade de permissões entre Web/PWA e Expo | **Princípio de Paridade de Permissões aprovado:** Web/PWA e App Expo oferecem funcionalidades correspondentes às permissões efetivas do usuário, sem restrições arbitrárias por navegador/celular; gestor autorizado pode administrar sua própria igreja pelo PWA (inclusive no celular) com validação de auth, vínculo, cargo, permissões e contexto; **administração soberana da plataforma** permanece separada e protegida por controles próprios. | Opções restritivas anteriores `3A` (parcial), `3B` e `3C` **`[Superado]`** | **`[Decisão Consolidada]`** |
| **`D2B-04`** | Identidade e estabilidade do QR Code | **Alternativa `A` aprovada:** QR utiliza `church_uuid` imutável + referência de convite, independente do `slug` público; mudanças de nome ou endereço público não invalidam QRs distribuídos; associação mantida com a igreja correta. | Opções `B` (travar `slug`) e `C` (`church_slug_redirects` no QR) **`[Superado]`** | **`[Decisão Consolidada]`** |
| **`D2B-05`** | Capability dedicada `web_consumer` | **Proposta revisada aprovada:** manter `mobile` (Expo), `web_consumer` (Web/PWA pública) e `web_admin` (painel administrativo separado). `web_consumer` identifica o acesso Web/PWA **sem retirar permissões institucionais legítimas**: responsável autorizado pode administrar sua igreja via Web/PWA validando identidade, vínculo, cargo, permissões e contexto; operações soberanas permanecem protegidas; acesso via PWA não concede privilégio sozinho. | Regra antiga de bloqueio absoluto (`403`) de toda gestão institucional para `web_consumer` **`[Superado]`** | **`[Decisão Consolidada]`** |
| **`D2B-06`** | Vídeos nas páginas públicas Web/PWA (`D-01 Rev.1 × D-05 PD-03`) | Não decidida nem implementada nesta rodada; reservada para análise conjunta na **Etapa 4** (`D-05`, `PD-03` e `PF-01`). Etapa 2B continua 100% sem vídeos. | — | **`[Pendência]`** *(Reservada para Etapa 4)* |
| **`D2B-07`** | Verificação institucional e autorização para convites | **Proposta revisada aprovada:** `pending` pode cadastrar e acompanhar análise, **mas não pode gerar nem ativar QR Code institucional**; apenas `verified` gera/compartilha QR (após confirmação do gestor) e aceita vínculos automáticos por convite; se perder verificação, deixa de aceitar novos vínculos por convite enquanto suspensa/não verificada; cadastro não equivale a reconhecimento institucional. | Opção anterior `7A` (convite automático para igreja `pending`) **`[Superado]`** | **`[Decisão Consolidada]`** |
| **`D2B-08`** | Reingresso pelo QR Code segundo histórico do vínculo | **Alternativa `8A` aprovada:** `active` (mantém vínculo/cargos sem duplicar); `blocked` (impede reingresso); `removed_by_church` (exige reabilitação/aprovação manual); `rejected` (exige nova avaliação manual); `pending` (convite autorizado + confirmação permite ativação); `ended_by_user` (permite retorno com nova confirmação expressa). Rastreabilidade e origem preservadas; QR nunca contorna bloqueios/decisões anteriores. | Opção permissiva `8B` **`[Superado]`** | **`[Decisão Consolidada]`** |
| **`D2B-09`** | Controle, pausa e rotação dos convites | **Alternativa `9A` + regra complementar aprovadas:** pausar, reativar, gerar novo código (invalidando anterior) e revogar convites antigos sem alterar página pública e mantendo `church_uuid` imutável. Dois níveis independentes (`accepting_memberships` geral vs controle específico do convite) + **5 condições cumulativas** obrigatórias (`verified`, `accepting_memberships` ativo, convite válido/ativo, pessoa autenticada, confirmação expressa). Vínculos ativos existentes permanecem intactos. | Opção `9B` (convite fixo sem rotação) **`[Superado]`** | **`[Decisão Consolidada]`** |

---

## Detalhamento das Decisões Consolidadas e Pendências (`D2B-01` a `D2B-09`)

### `D2B-01` — Arquitetura de Domínios e Portas de Entrada
- **Status:** **`[Decisão Consolidada]`** *(Arquitetura `1A` aprovada)* + **`[Pendência]`** *(Escolha e registro do domínio real permanecem em aberto com o fundador)*
- **Regra consolidada:**
  - Domínio raiz destinado à Web pública, PWA, páginas públicas individuais das igrejas (`/igrejas/<slug>`) e convites (`/i/<church_uuid>?c=<invite_code>` / `/convite/<invite_code>`).
  - Subdomínio `admin.<dominio>` separado para o painel administrativo.
  - Endereços públicos (`/igrejas/<slug>`) e de convite (`/i/...` / `/convite/...`) estritamente distintos.
  - App Expo Android/iOS permanece como experiência nativa obrigatória; Web/PWA é complementar (nunca substituta).
  - Páginas públicas das igrejas indexáveis quando cumprirem requisitos de publicação (`D2B-02`); prever SEO, metadados, `sitemap.xml`, URLs/slugs exclusivos e instalação PWA quando suportada pelo navegador.
  - Preservar igreja de origem durante login/cadastro; QR Code não concede cargos/permissões administrativas; dados privados, financeiros e administrativos nunca são expostos ao público.
- **Histórico `[Superado]`:**
  - *Alternativa `1B` (Superada):* domínio único compartilhado por path (`/igrejas/<slug>` + `/admin/*`).
  - *Alternativa `1C` (Superada):* subdomínios separados para cada superfície (`igrejas.`, `pwa.`, `admin.`).

### `D2B-02` — Publicação e Indexação Conforme Situação Institucional
- **Status:** **`[Decisão Consolidada]`** *(Alternativa `2A` aprovada em harmonia com `D2B-07`)*
- **Regra consolidada:**
  - **Igreja `verified` (`deleted_at IS NULL`):** página pública disponível (`200 OK`), indexável (`index, follow`) e incluída no `sitemap.xml`, conforme requisitos de publicação.
  - **Igreja `pending` (`deleted_at IS NULL`):** página acessível por endereço direto quando disponível (`200 OK`), exibindo aviso claro de cadastro em verificação institucional, com diretiva `noindex, nofollow`, **fora** do `sitemap.xml` e **sem gerar nem ativar QR Code institucional** enquanto não verificada (`D2B-07`).
  - **Igreja `rejected` ou deletada (`deleted_at IS NOT NULL`):** página indisponível com resposta HTTP `404` ou `410` (sem expor motivos internos de rejeição).
  - **Diretiva `robots.txt` × `noindex`:** é proibido combinar `noindex` com bloqueio do crawler em `robots.txt` de forma que impeça buscadores de ler a diretiva `noindex, nofollow`.
- **Histórico `[Superado]`:**
  - *Opção `2B` (Superada):* bloquear página direta `pending` com `404`.
  - *Opção `2C` (Superada):* indexar `pending` no Google e `sitemap.xml`.
  - *Trecho anterior da `2A` pré-`D2B-07` (Superado):* permitir uso/ativação de QR Code em igreja `pending`.

### `D2B-03` — Paridade de Permissões entre Web/PWA e Expo
- **Status:** **`[Decisão Consolidada]`** *(Princípio aprovado em harmonia com `D2B-05`)*
- **Regra consolidada:**
  - Web/PWA e aplicativo Expo devem oferecer funcionalidades correspondentes às **permissões efetivas do usuário**, sem impor restrições arbitrárias apenas por usar navegador ou dispositivo móvel.
  - O responsável/gestor autorizado poderá administrar sua própria igreja pela Web/PWA, **inclusive no celular**, quando identidade, vínculo ativo, cargo, permissões e contexto institucional forem validados (`14 elos` / `authorize_14_links`).
  - Diferenciação estrita: gestão institucional da própria igreja ≠ **administração soberana da plataforma** (`Gospel X`), que permanece protegida por controles próprios (`web_admin`, `aal2`, subdomínio `admin.<dominio>`).
- **Histórico `[Superado]`:**
  - *Opções restritivas anteriores `3A`/`3B` (Superadas na restrição de gestão institucional):* limitavam o PWA apenas a consumidor básico e impediam o gestor legitimamente autorizado de administrar sua própria igreja via Web/PWA.
  - *Opção irrestrita `3C` (Superada):* replicar tudo sem governança de superfícies nem diferenciação com o Painel Soberano.

### `D2B-04` — Identidade e Estabilidade do QR Code
- **Status:** **`[Decisão Consolidada]`** *(Alternativa `A` aprovada)*
- **Regra consolidada:**
  - O QR Code utiliza o identificador imutável **`church_uuid`** e uma referência de convite (`invite_code`), sem depender do `slug` público (`/igrejas/<slug>`).
  - Alterações de nome ou endereço público (`slug`) não invalidam automaticamente os QR Codes já distribuídos.
  - O convite mantém sua associação contínua com a igreja correta (`church_uuid`).
- **Histórico `[Superado]`:**
  - *Alternativa `B` (Superada):* impedir alteração de `slug` após emissão do QR.
  - *Alternativa `C` (Superada):* depender de `slug` no QR com tabela de redirect `301`.

### `D2B-05` — Capability Dedicada `web_consumer`
- **Status:** **`[Decisão Consolidada]`** *(Proposta revisada aprovada em harmonia com `D2B-03`)*
- **Regra consolidada:**
  - Mantidas as três identificações de segurança: **`mobile`** (app Expo), **`web_consumer`** (Web/PWA pública) e **`web_admin`** (painel administrativo separado em `admin.<dominio>`).
  - `web_consumer` identifica o acesso pela Web/PWA, **mas não retira permissões institucionais legítimas**: o responsável autorizado pode administrar sua própria igreja pela Web/PWA quando cada operação validar identidade, vínculo, cargo, permissões e contexto institucional (`14 elos`).
  - Operações exclusivas da **administração soberana da plataforma** (e acesso financeiro/soberano) continuam estritamente protegidas (`403` para `mobile` e `web_consumer`; `web_admin` + `aal2` obrigatório).
  - O simples acesso pelo PWA não concede nenhum privilégio administrativo; `web_admin` permanece separado.
- **Histórico `[Superado]`:**
  - *Regra anterior (Superada):* bloqueio absoluto (`403`) de todas as rotas administrativas institucionais da própria igreja apenas pelo fato de o token carregar capability `web_consumer`.

### `D2B-06` — Vídeos nas Páginas Públicas Web/PWA (`D-01 Rev.1 × D-05 PD-03`)
- **Status:** **`[Pendência]`** *(Reservada para a Etapa 4 — Portão Pré-Mídia)*
- **Regra vigente:**
  - Não decidir nem implementar nesta rodada; permanece reservada para análise conjunta com `D-05`, `PD-03` e `PF-01` na abertura da **Etapa 4**.
  - A Etapa 2B deve permanecer integralmente sem vídeos nas páginas públicas.

### `D2B-07` — Verificação Institucional e Autorização para Convites
- **Status:** **`[Decisão Consolidada]`** *(Proposta revisada aprovada em harmonia com `D2B-02` e `ADR-002 Rev.1`)*
- **Regra consolidada:**
  - Igreja com `verification_status = 'pending'` pode realizar seu cadastro e acompanhar sua análise, **mas NÃO pode gerar nem ativar QR Code institucional**.
  - Somente igreja **`verified`** poderá gerar e compartilhar seu QR Code individual (**após confirmação do gestor**).
  - Vínculos automáticos por convite somente são permitidos para igrejas **`verified`**.
  - Se uma igreja **perder a verificação** (deixar de estar `verified`), deixa imediatamente de aceitar novos vínculos por convite enquanto permanecer suspensa ou não verificada.
  - Cadastro não equivale a reconhecimento institucional.
- **Histórico `[Superado]`:**
  - *Opção anterior `7A` (Superada):* permitir geração/uso de QR Code e criação automática de vínculos por convite em igrejas ainda com status `pending`.
  - *Trecho anterior da `ADR-002 Rev.1` §2 passos 1–2 (Superado no momento de emissão):* sugeria disponibilidade imediata do QR logo após cadastro inicial antes da verificação soberana.

### `D2B-08` — Reingresso pelo QR Code (`Alternativa 8A`)
- **Status:** **`[Decisão Consolidada]`** *(Alternativa `8A` aprovada)*
- **Regra consolidada por estado anterior em `church_memberships`:**
  - **`active`:** mantém vínculo existente, sem duplicidade e sem apagar cargos ou permissões existentes.
  - **`blocked`:** impede reingresso automático.
  - **`removed_by_church`:** exige reabilitação ou aprovação manual.
  - **`rejected`:** exige nova avaliação manual.
  - **`pending`:** convite autorizado e confirmação expressa permitem ativação (`active` básico).
  - **`ended_by_user`:** permite retorno pelo convite autorizado com nova confirmação expressa.
  - Toda alteração preserva rastreabilidade e origem do vínculo; o QR Code **nunca** pode ser usado para contornar bloqueios ou decisões institucionais anteriores.
- **Histórico `[Superado]`:**
  - *Opção `8B` (Superada):* permitir reingresso automático via QR após `'removed_by_church'` ou `'rejected'`.

### `D2B-09` — Controle, Pausa e Rotação dos Convites (`Alternativa 9A` + Regra Complementar)
- **Status:** **`[Decisão Consolidada]`** *(Alternativa `9A` + regra complementar aprovadas)*
- **Regra consolidada:**
  - A igreja (`verified` e gestor autorizado) pode: **pausar** o convite institucional, **reativar** o convite, **gerar novo código** (invalidando o anterior), **revogar convites antigos sem alterar sua página pública** (`/igrejas/<slug>`) e manter a associação com o `church_uuid` imutável.
  - **Dois níveis independentes de controle:**
    1. **Controle geral da igreja (`accepting_memberships`):** quando desativado, bloqueia novas entradas por QR Code **e** bloqueia novas solicitações públicas de vínculo; **não altera nem remove vínculos ativos existentes**.
    2. **Controle específico do convite:** permite pausar, reativar ou rotacionar o convite QR; quando pausado, bloqueia novas entradas por QR Code, **sem precisar bloquear solicitações públicas** quando `accepting_memberships` estiver ativo.
  - **Cinco condições cumulativas obrigatórias para aceitar vínculo por QR Code:**
    1. Igreja verificada (`verification_status = 'verified'` e `deleted_at IS NULL`);
    2. `accepting_memberships` ativo (`true`);
    3. Convite específico ativo e válido (não pausado, não revogado e não substituído por rotação);
    4. Pessoa autenticada ou cadastrada;
    5. Confirmação expressa da pessoa.
  - Convites antigos, pausados ou rotacionados não podem criar novos vínculos; vínculos já ativos permanecem intactos.
- **Histórico `[Superado]`:**
  - *Opção `9B` (Superada):* endereço único fixo sem código rotacionável nem revogação individual de convite.
