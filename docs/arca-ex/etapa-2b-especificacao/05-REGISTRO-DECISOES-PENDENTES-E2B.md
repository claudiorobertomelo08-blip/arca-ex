# Registro Consolidado de Decisões Pendentes da Etapa 2B (`D2B-01` a `D2B-06`)

**Status:** **PENDENTE DE DECISÃO DO FUNDADOR — NÃO INICIAR IMPLEMENTAÇÃO DA ETAPA 2B ANTES DA APROVAÇÃO**  
**Referência:** [`00-ESPECIFICACAO-ETAPA-2B.md`](./00-ESPECIFICACAO-ETAPA-2B.md) · [`ADR-001 Rev.1`](../adrs/ADR-001-REV1-D01-tres-portas-entrada-v1.md) · [`08-PLANO-CONSTRUCAO-ETAPAS.md`](../08-PLANO-CONSTRUCAO-ETAPAS.md)  
**Regra de Governança:** Nenhuma alternativa abaixo é considerada aprovada por omissão. A equipe técnica apresenta as opções e recomendações fundamentadas para escolha expressa do fundador após auditoria independente.

---

## Quadro-Resumo das Pendências

| Código | Tema | Bloqueante para Iniciar Etapa 2B? | Opção Recomendada pela Engenharia | Status |
|---|---|---|---|---|
| **`D2B-01`** | Domínio canônico oficial e separação de hosts (`Web Pública/PWA` vs `Admin/Soberano`) | **SIM** *(estrutura de URLs; registro DNS final obrigatório antes de publicação/QR físico)* | **Opção 1A:** Domínio canônico único (`https://<dominio>/igrejas/<slug>`) + `admin.<dominio>` | **`[Pendência]`** |
| **`D2B-02`** | Política de página pública, QR e indexação para `verification_status = 'pending'` | **SIM** | **Opção 2A:** Página acessível por link/QR com banner *"Cadastro em verificação"* + `noindex, nofollow` + **fora** do `sitemap.xml` | **`[Pendência]`** |
| **`D2B-03`** | Escopo autenticado do usuário final dentro do Web/PWA vs redirecionamento ao App Expo | **SIM** | **Opção 3A:** Núcleo essencial no PWA (Seguir + Solicitar Vínculo + Troca de Contexto + Pedido de Oração com vínculo `active`) + CTA para App Expo completo | **`[Pendência]`** |
| **`D2B-04`** | Identificador codificado no QR Code & proteção contra mudança de `slug` | **SIM** | **Opção A:** QR codifica rota imutável `/i/<church_uuid>` que redireciona `302` para `/igrejas/<slug-atual>` (opcionalmente combinada com `church_slug_redirects`) | **`[Pendência]`** |
| **`D2B-05`** | Nova capability dedicada `web_consumer` isolada de `web_admin` e `mobile` | **SIM** *(se `D2B-03` permitir login/ações consumidor no PWA)* | **Aprovar capability `web_consumer` (`aud: arka_web_consumer`)** com `403` absoluto em rotas administrativas/soberanas | **`[Pendência]`** |
| **`D2B-06`** | Reprodução de vídeos (Etapa 4) na página pública Web/PWA da igreja (`D-01 Rev.1 × D-05 PD-03`) | **NÃO bloqueia a Etapa 2B** *(bloqueia apenas a Etapa 4 / Portão Pré-Mídia)* | Manter Etapa 2B **100% sem vídeo** e decidir na abertura da Etapa 4 (`D-05 PD-03` + `PF-01`) | **`[Pendência Futura — Etapa 4]`** |

---

## Detalhamento Para Deliberação do Fundador

### `D2B-01` — Domínio Canônico e Estrutura de Endereços Públicos
- **Classificação:** **`[Pendência]`** (Bloqueante da Etapa 2B para definição de rotas/origens; compra/DNS do domínio obrigatória antes de ir ao ar).
- **Alternativas:**
  - **1A *(Recomendada)*:** Domínio raiz canônico para páginas públicas/PWA (`https://<dominio>/igrejas/<slug>`, `/i/<id>`, `/entrar`) e subdomínio separado para administração (`https://admin.<dominio>`). Concentra SEO no domínio raiz, simplifica Universal Links / App Links do Expo e isola cookies/origem do painel administrativo.
  - **1B:** Domínio único compartilhado por path (`/igrejas/<slug>` e `/admin/*`). Menos DNS, porém mesma origem (`Origin`) entre superfície pública PWA e Painel Soberano.
  - **1C:** Subdomínio por superfície (`igrejas.<dominio>`, `pwa.<dominio>`, `admin.<dominio>`). Maior isolamento, porém fragmenta sinais SEO e complica Universal Links / sessão cross-domain.
- **Risco se não decidido:** Alterar estrutura de URLs depois de imprimir QR Codes físicos ou indexar no Google gera quebra de links e perda de indexação.

---

### `D2B-02` — Política de Exibição e Indexação para Igrejas `pending` vs `verified`
- **Classificação:** **`[Pendência]`** (Bloqueante da Etapa 2B; exige correção explícita na view/RLS da Etapa 1 que hoje filtra apenas `deleted_at IS NULL`).
- **Alternativas:**
  - **2A *(Recomendada)*:**
    - `verified`: página `200`, indexável no Google, incluída no `sitemap.xml`, QR ativo.
    - `pending`: página `200` por link direto/QR **com banner de "Cadastro em verificação institucional"**, tag **`noindex, nofollow`** e **excluída** do `sitemap.xml`.
    - `rejected` / `deleted_at IS NOT NULL`: **`404` / `410`**, `noindex`, fora do `sitemap.xml`, QR neutro indisponível.
  - **2B:** Somente `verified` abre página pública e QR; `pending` retorna `404` até aprovação no Painel Soberano.
  - **2C *(Não recomendada)*:** `pending` já entra no Google e no `sitemap.xml` antes de verificação soberana (alto risco de spam/perfis falsos indexados).

---

### `D2B-03` — Escopo Autenticado no Navegador/PWA Pós-Login
- **Classificação:** **`[Pendência]`** (Bloqueante da Etapa 2B).
- **Alternativas:**
  - **3A *(Recomendada)*:** Após autenticar e retornar a `/igrejas/[slug]`, o usuário pode **Seguir**, **Solicitar Vínculo manual (`pending`)**, **Trocar de contexto** entre igrejas com vínculo `active` (`ADR-002`) e **Enviar Pedido de Oração** (com vínculo `active`), além de ver CTA para instalar/baixar o App Expo completo (busca completa, artistas, denúncias, notificações nativas).
  - **3B (Mínima):** Após autenticar e retornar a `/igrejas/[slug]`, usuário pode apenas **Seguir** e **Solicitar Vínculo (`pending`)**, direcionando todas as demais interações exclusivamente ao App Expo.
  - **3C *(Não recomendada)*:** Replicar toda a Etapa 3 dentro do PWA (alto risco de inflar escopo e enfraquecer o papel principal do App Expo).

---

### `D2B-04` — Estratégia do Identificador no QR Code e Mutabilidade de `slug`
- **Classificação:** **`[Pendência]`** (Bloqueante da Etapa 2B).
- **Risco identificado:** `public.churches.slug` hoje pode ser editado sem histórico de redirect (`20261206000300`), o que invalidaria QR Codes impressos caso codificassem apenas `/igrejas/[slug]`.
- **Alternativas:**
  - **A *(Recomendada)*:** QR Code codifica rota permanente imutável `/i/<church_uuid>`, que redireciona `302` em tempo real para `/igrejas/<slug-atual>` (opcionalmente complementada por `church_slug_redirects` para links humanos compartilhados).
  - **B:** Travar edição de `slug` após criação/verificação da igreja.
  - **C:** QR codifica `/igrejas/<slug>` + criação obrigatória da tabela `church_slug_redirects` com redirect `301` permanente sempre que `slug` mudar.

---

### `D2B-05` — Capability Dedicada `web_consumer` para Autenticação Pública no PWA
- **Classificação:** **`[Pendência]`** (Bloqueante da Etapa 2B se `D2B-03` aprovar 3A ou 3B).
- **Proposta:** Expandir `ClientCapability` (`security.ts`) de `'mobile' | 'web_admin'` para `'mobile' | 'web_admin' | 'web_consumer'` com audience `arka_web_consumer`, garantindo `403 Forbidden` em toda rota administrativa, financeira ou soberana — mesmo que a pessoa também tenha cargo em outro contexto (`web_admin` permanece separado e Painel Soberano continua exigindo `aal2`).

---

### `D2B-06` — Vídeos na Página Pública Web/PWA da Igreja na Futura Etapa 4 (`D-01 Rev.1 × D-05 PD-03`)
- **Classificação:** **`[Pendência Futura — Portão Pré-Mídia]`** (**NÃO** bloqueia a Etapa 2B).
- **Definição preservada:** A Etapa 2B é **100% sem vídeo, sem upload e sem Bunny Stream**. Somente quando o fundador abrir o **Portão Pré-Mídia (`D-05 + PF-01`)** para a Etapa 4 deverá decidir em `PD-03` se vídeos publicados de igrejas serão exibidos também em `/igrejas/[slug]` (PWA) ou exclusivamente no App Expo.
