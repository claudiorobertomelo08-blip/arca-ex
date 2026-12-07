# Matriz de Permissões e Separação de Superfícies (Web/PWA × Expo × Admin) — Etapa 2B

**Referência:** [`00-ESPECIFICACAO-ETAPA-2B.md`](./00-ESPECIFICACAO-ETAPA-2B.md) · [`ADR-001 Rev.1`](../adrs/ADR-001-REV1-D01-tres-portas-entrada-v1.md) · [`ADR-002`](../adrs/ADR-002-D02-troca-contexto-institucional-rls.md) · [`ADR-003`](../adrs/ADR-003-D03-moderacao-denuncias-v1.md) · [`ADR-004`](../adrs/ADR-004-D04-contagens-e-metricas-v1.md) · `Governança §3 (14 Elos)` · `Governança §8`  
**Escopo:** Especificação pura — **nenhuma permissão ou rota Web/PWA foi codificada nesta fase**.

---

## 1. Matriz de Permissões por Perfil e Estado de Vínculo na Web/PWA

> **Nota sobre Capabilities (`[Proposta · Pendência D2B-05]`):** Toda sessão de usuário final no navegador/PWA deverá operar com capability dedicada **`web_consumer`** (separada de `web_admin` e `mobile`), validada em tempo real no PostgreSQL/RLS (`ADR-002`).

| Ação / Recurso | Visitante (`anon`) | Autenticado `web_consumer` (Sem Vínculo) | Autenticado `web_consumer` (Vínculo `pending`) | Autenticado `web_consumer` (Vínculo `active` em 1+ Igrejas) | Admin Igreja (`web_admin` + `authorize_14_links`) | Soberano (`web_admin` + `aal2`) | Classificação |
|---|---|---|---|---|---|---|---|
| Visualizar página pública da igreja elegível (`/igrejas/[slug]`) | **Permitido** *(projeção pública estrita)* | **Permitido** | **Permitido** | **Permitido** | **Permitido** | **Permitido** | **`[Decisão Consolidada]`** |
| Instalar PWA / Abrir no App Expo (Etapa 3) | **Permitido** | **Permitido** | **Permitido** | **Permitido** | **Permitido** | N/A | **`[Decisão Consolidada]`** |
| Ler identidade visual, bio, endereço público, horários, contatos/links públicos e `church_contents` não-vídeo publicados | **Permitido** | **Permitido** | **Permitido** | **Permitido** | **Permitido** | **Permitido** | **`[Proposta]`** |
| Iniciar login/cadastro preservando `origin_church` e retornar à igreja | **Permitido** | N/A | N/A | N/A | N/A | N/A | **`[Decisão Consolidada]`** |
| **Seguir / Deixar de seguir** igreja (`follows`, booleano individual) | **Bloqueado** *(redireciona p/ `/entrar`)* | **Permitido** *(se Opção 3A/3B)* | **Permitido** *(se Opção 3A/3B)* | **Permitido** *(se Opção 3A/3B)* | N/A *(usa fluxo consumidor separado)* | N/A | **`[Alternativa · D2B-03]`** |
| **Solicitar vínculo manual** (`request_church_membership` → `pending`) quando `accepting_memberships = true` | **Bloqueado** *(redireciona p/ `/entrar`)* | **Permitido** | **Bloqueado** *(já pendente; exibe status)* | **Bloqueado na mesma igreja** *(permitido em outra Igreja B sem vínculo)* | **Proibido auto-aprovar** *(aprovação apenas no Painel Admin)* | N/A | **`[Decisão Consolidada]`** |
| Auto-vínculo ou concessão de cargo ao ler QR Code | **PROIBIDO (`OBS-02` / `OBS-26`)** | **PROIBIDO** | **PROIBIDO** | **PROIBIDO** | **PROIBIDO** | **PROIBIDO** | **`[Decisão Consolidada]`** |
| Trocar contexto explícito entre igrejas com vínculo `active` (`ADR-002`) | **PROIBIDO** | **PROIBIDO** | **PROIBIDO** *(vínculo não `active`)* | **Permitido** *(validado em tempo real no Postgres/RLS — Opção 3A)* | **Permitido** *(no Painel da Igreja, `web_admin`)* | N/A | **`[Decisão Consolidada]` / `[Alternativa · D2B-03]`** |
| Enviar **Pedido de Oração** (`prayer_requests`) na igreja selecionada | **PROIBIDO (`OBS-03`, `OBS-36`)** | **PROIBIDO (`403` RLS)** | **PROIBIDO (`403` RLS)** | **Condicional a `D2B-03`:**<br>• **Opção 3A (Rec.):** Permitido no PWA<br>• **Opção 3B:** Direciona ao App Expo | Responder apenas no Painel da Igreja via `authorize_14_links` + `visibility_level` | **PROIBIDO ler orações privadas sem base** | **`[Alternativa · D2B-03]`** |
| Ler Pedidos de Oração ou dados internos de Igreja B estando no contexto da Igreja A (`ADR-002`) | **PROIBIDO** | **PROIBIDO** | **PROIBIDO** | **PROIBIDO (`403` / zero linhas RLS)** | **PROIBIDO (`403` RLS)** | **PROIBIDO** | **`[Decisão Consolidada]`** |
| Gerar, baixar (`PNG`/`SVG`) e compartilhar QR Code oficial no Painel da Igreja | **PROIBIDO (`403`)** | **PROIBIDO (`403`)** | **PROIBIDO (`403`)** | **PROIBIDO (`403`)** *(sem cargo admin na igreja)* | **Permitido** via `authorize_14_links('church_admin', p_church_id, ..., 'churches', 'manage_church', 'read', ...)` | **Opcional apenas leitura de suporte / não opera painel da igreja** | **`[Proposta]`** |
| Editar bio/horários/contatos/links públicos, aprovar vínculos, gerenciar cargos/14 elos | **PROIBIDO (`403`)** | **PROIBIDO (`403`)** | **PROIBIDO (`403`)** | **PROIBIDO (`403`)** | **Permitido no Painel Web Admin** (`web_admin` + 14 elos) | **PROIBIDO substituir gestão local** | **`[Decisão Consolidada]`** |
| Verificar igrejas (`verify_church_institution`), aprovar Artista (`OBS-10`), decidir denúncias (`ADR-003`) | **PROIBIDO (`403`)** | **PROIBIDO (`403`)** | **PROIBIDO (`403`)** | **PROIBIDO (`403`)** | **PROIBIDO (`403`)** | **Permitido no Painel Soberano** (`web_admin` + `aal2`) | **`[Decisão Consolidada]`** |

---

## 2. Divisão Estrita de Superfícies: Web/PWA × App Expo (E3) × Painel Admin (E2)

| Domínio / Funcionalidade | Web Pública / PWA (Etapa 2B) | App Nativo Expo Android/iOS (Etapa 3) | Painel Web Admin / Soberano (Etapa 2 + QR na 2B) | Classificação |
|---|---|---|---|---|
| **Descoberta orgânica Google (`SEO`, `sitemap`, `OpenGraph`, `JSON-LD`)** | **Exclusivo da Web/PWA** | Consome links via Universal/App Links | Sem indexação pública (`noindex` + `robots.txt` `Disallow`) | **`[Decisão Consolidada]`** |
| **Página pública da igreja (`/igrejas/[slug]`) e rota de QR (`/i/[id]`)** | **Sim** (SSR público + PWA instalável) | **Sim** (abre vitrine nativa da igreja) | Edição dos dados públicos da igreja + emissão do QR Code | **`[Decisão Consolidada]`** |
| **Cadastro / Login preservando igreja de origem** | **Sim** (retorna para `/igrejas/[slug]`) | **Sim** (nativo) | Acesso restrito a operadores (`web_admin`, e `aal2` no Soberano) | **`[Decisão Consolidada]`** |
| **Solicitar vínculo / Seguir / Contexto / Oração básica pós-QR** | **Definido em `D2B-03`** *(Opção 3A recomendada: seguir + solicitar vínculo + troca de contexto + pedido de oração com vínculo ativo)* | **Completo** (experiência principal contínua mobile) | Aprovação manual e revogação de vínculos (`ADR-002`) | **`[Alternativa · D2B-03]`** |
| **Busca interna completa, Vitrine do Artista, Meu Espaço Artístico, Notificações push nativas, Bloqueios e Denúncias completas** | **Fora da 2B** *(evita duplicar a Etapa 3 no navegador; encaminha ao App Expo)* | **Sim** *(escopo oficial da Etapa 3)* | Moderação centralizada e qualificação artística (`Painel Soberano`) | **`[Proposta]`** |
| **Gestão institucional da igreja (14 elos) + Download/Share QR** | **Proibido (`403` para `web_consumer`)** | **Fora da V1** *(Admin fica em Next.js)* | **Sim** *(Etapa 2 + módulo QR na 2B)* | **`[Decisão Consolidada]`** |
| **Vídeos Curtos / Player / Bunny Stream (Etapa 4)** | **BLOQUEADO** *(depende de `D-05 PD-03` + `PF-01` no Portão Pré-Mídia)* | **BLOQUEADO** *(até Etapa 4)* | **BLOQUEADO** *(até Etapa 4)* | **`[Pendência · D2B-06 / D-05]`** |

---

## 3. Fronteira Absoluta de Dados Proibidos na Camada Pública / PWA

Estes dados **NUNCA** podem ser retornados por SSR, APIs públicas, metadados SEO, JSON-LD, `sitemap.xml` ou cache de Service Worker na Etapa 2B:

1. **`[Decisão Consolidada · ADR-004]` Contagens públicas e métricas:** proibido exibir ou retornar número de seguidores, visualizações, curtidas, membros, pedidos de oração ou "igreja mais ativa".
2. **`[Decisão Consolidada · Governança §8]` PII e dados de membros:** proibido retornar `accounts`, `auth.users`, lista de membros (`church_memberships`), `founder_account_id`, `verified_by_account_id`, e-mails/telefones pessoais de membros ou líderes não declarados em `public_contacts`.
3. **`[Decisão Consolidada]` Pedidos e respostas de oração (`prayer_requests` / `prayer_responses`):** jamais acessíveis para visitante `anon`, nem em `church_shared`, nem entre igrejas diferentes (`ADR-002`), nem fora de vínculo `active`.
4. **`[Decisão Consolidada · ADR-003]` Moderação:** proibido expor `moderation_reports`, `moderation_actions_audit`, identidade de denunciante ou motivo interno de `verification_status = 'rejected'`.
5. **`[Decisão Consolidada]` Dados financeiros, administrativos ou de categorias B/C/E:** zero dados financeiros, zero `GX Analytics`, zero `GX IA EX`, zero `GX Orbital`, zero `Observador PF-03` e zero dados de vídeo Bunny Stream na Etapa 2B.
