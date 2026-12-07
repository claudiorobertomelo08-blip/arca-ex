# 10. Consolidação Documental do Portão 0 — Arca EX

**Data original:** 06/12/2026 *(Atualização formal da `D-01` em **07/12/2026**)*  
**Tipo:** Consolidação formal das decisões do **Portão 0** aprovadas pelo fundador (`D-01` a `D-04`)  
**Estado de Governança:** As Etapas 1 e 2 foram executadas em ambiente isolado sobre a decisão original de 06/12/2026 e **não são alteradas retroativamente**. Em 07/12/2026, o fundador aprovou a revisão da **`D-01` (`ADR-001 Rev.1`)**, consolidada documentalmente **sem implementação de código desta ampliação nesta etapa**.

---

## 10.1 Matriz Consolidada das Decisões Aprovadas no Portão 0

| ID | Tema | Decisão Aprovada pelo Fundador | ADR Oficial | Impacto nas Etapas |
|---|---|---|---|---|
| **D-01** | **Portas de entrada e superfícies de acesso (`Rev.1` — 07/12/2026)** | **Revisada e Ampliada (07/12/2026 + `D2B-01 Estrutura 1A`):** 3 portas integradas: **(1)** App **Expo** Android/iOS; **(2)** **Navegador Web/PWA** no domínio raiz canônico com páginas públicas individuais e indexáveis de igrejas (`/igrejas/<slug>`, identidade visual, programação, contatos, SEO/metadados/`sitemap`, descoberta no Google, login/cadastro preservando igreja/convite de origem, redirecionamento pós-auth e instalação PWA) e subdomínio separado `admin.<dominio>` para Painel Admin/Soberano (`Estrutura 1A`); **(3)** **QR Code e endereço de convite exclusivo por igreja** (dinâmico, baixar/compartilhar, distinto da rota pública SEO), direcionando à igreja e permitindo ingresso automático básico via convite somente mediante confirmação expressa (`ADR-002 Rev.1`). *(Histórico preservado: em 06/12/2026 foi aprovada a Alternativa A — Expo único — que regeu E1 e E2).* | [`ADR-001 Rev.1`](./adrs/ADR-001-REV1-D01-tres-portas-entrada-v1.md) *(histórico em [`ADR-001`](./adrs/ADR-001-D01-superficie-usuario-final.md))* | Preserva E1 e E2 intactas; consolida `D2B-01 Estrutura 1A` (escolha/registro do domínio pendentes), prepara nova frente Web/PWA + SEO + QR Code (`Etapa 2B`), integra *deep/universal links* na E3 e adiciona dependência `D-01 × D-05 (PD-03)` na E4. |
| **D-02** | **Troca de contexto entre igrejas e Convite Institucional (`Rev.1` — 07/12/2026)** | **Alternativa A + Revisão 1 (`07/12/2026`):** Contexto institucional validado **em tempo real no PostgreSQL/RLS** com revogação imediata independente de JWT antigo; **QR Code e endereço de convite** criam vínculo **`active` básico** automaticamente mediante autenticação, **confirmação expressa da pessoa** e validação server-side (sem fila manual, sem duplicação, registrando origem, preservando vínculos em outras igrejas e sem alterar `verification_status` nem conceder cargos); meios **sem convite autorizado** continuam com aprovação manual (`pending`). | [`ADR-002 Rev.1`](./adrs/ADR-002-REV1-D02-vinculo-automatico-convite-rls.md) *(base histórica: [`ADR-002`](./adrs/ADR-002-D02-troca-contexto-institucional-rls.md))* | Define contrato de `authorize_14_links(...)` na `Etapa 1`, adiciona fluxo `accept_church_invite` na futura `Etapa 2B`, mantém aprovação manual fora de convites e exige testes em `Etapas 1, 2, 2B, 3, 5`. |
| **D-03** | **Moderação e denúncias** | **Alternativa B + Política Operacional Aprovada:** Controle central pela administração; notificação/participação do autor apenas em vídeos e comentários (a partir da E4) quando necessários esclarecimentos/correções; autor nunca decide sozinho nem apaga/encerra registro; identidade do denunciante oculta; denúncia isolada não remove conteúdo automaticamente; 4 prioridades com exemplos orientativos de classificação e **metas operacionais** (Crítica `2h`, Alta `24h`, Normal `3 dias úteis`, Baixa `5 dias úteis` — **não garantias ininterruptas**); 6 sanções proporcionais + medidas preventivas graves; 5 estados auditáveis (`Recebida → Em análise → Aguardando esclarecimentos → Decisão tomada → Encerrada`). **Exclui `Busca PF-03` (Observador)** e mantém duração de restrições/suspensões temporárias e contestação/revisão como pendências futuras. | [`ADR-003`](./adrs/ADR-003-D03-moderacao-denuncias-v1.md) | Consolida schema/auditoria de moderação (`E1`), fila central no Painel Soberano (`E2`), denúncia/acompanhamento (`E3`) e regras de esclarecimento para vídeos/comentários (`E4` pós-Portão Pré-Mídia), sem fixar prazos técnicos arbitrários para itens pendentes. |
| **D-04** | **Contagens e métricas** | **Decisão Aprovada:** Liberar **somente contadores operacionais internos e limitados para o proprietário** (totais de usuários, igrejas e vínculos ativos). Manter **bloqueadas métricas de igreja e artista na V1**. Manter **analytics avançado fora da V1**. **Ocultar todas as contagens públicas na V1** (curtidas, visualizações, seguidores e demais números de engajamento). | [`ADR-004`](./adrs/ADR-004-D04-contagens-e-metricas-v1.md) | Libera contadores soberanos simples na `E2` (com 2FA), bloqueia métricas em Igreja/Artista (`E2`/`E3`) e proíbe exibição/retorno de contagens públicas inclusive nas **páginas públicas Web/PWA de igrejas**, no App Expo e na E4/E5. |

---

## 10.2 Portões e Pendências Remanescentes (Isolados e Não Aprovados por Omissão)

1. **Portão Pré-Mídia (obrigatório antes da Etapa 4 — não bloqueia Etapas 1, 2 e 3 sem vídeo):**
   - **`D-05` (`GX Vídeos PD-01, PD-03, PD-04, PD-05, PD-06` + `OBS-32`):** permanece **pendente**. *(Observação atualizada por `ADR-001 Rev.1`: `PD-03` exige definir também se vídeos publicados na Etapa 4 ficarão apenas no Expo ou também na página pública Web/PWA da igreja).*
   - **`PF-01` (Bunny Stream):** confirmação contratual e técnica pendente antes da Etapa 4.
   - *(As dependências `D-03` e `D-04` aplicáveis a vídeos/comentários/contagens já estão resolvidas pelo Portão 0).*
2. **Pendências de Definição Técnica/Produto da Etapa 2B (`D2B-01` parcialmente aberta + `D2B-02` a `D2B-09`, Antes de Codificar Web Pública / PWA / QR):**
   - **Escolha e registro DNS do nome de domínio canônico (`D2B-01` — pendência do fundador)** + configuração de Universal Links / App Links (`Expo ↔ Web`) *(observação: a arquitetura de hosts **Estrutura `1A`** já está consolidada — domínio raiz público para Web/PWA, `/igrejas/<slug>` e rotas distintas de convite institucional + subdomínio `admin.<dominio>` separado)*;
   - **`D2B-02` e `D2B-07`:** regra de exibição pública, indexação SEO e elegibilidade de convite automático via QR para igrejas ainda com `verification_status = 'pending'` vs `'verified'`;
   - **`D2B-03`, `D2B-04` e `D2B-05`:** fronteira exata de ações autenticadas no navegador/PWA vs redirecionamento ao App Expo (`D2B-03`), identificador imutável do QR Code e proteção contra mudança de `slug` (`D2B-04`) e formalização da capability `web_consumer` isolada (`D2B-05`);
   - **`D2B-08` e `D2B-09`:** exceções de reingresso via QR/convite segundo estado prévio em `church_memberships` (`D2B-08`) e modelo de rotação/revogação de convite e relação com `accepting_memberships` (`D2B-09`);
   - **`D2B-06` (`D-05 PD-03` — pendente apenas para E4):** exibição ou não de vídeos futuros na página pública Web/PWA da igreja quando a Etapa 4 for avaliada.
3. **Pendência Específica de Busca (`Etapa 3` / `Etapa 4` — não bloqueia Portão 0 nem Etapas 1–2):**
   - **`Busca PF-04`:** confirmação da composição ampliada do Catálogo Interno (até confirmação, busca cobre estritamente perfis/conteúdos já aprovados).
4. **Pendências Operacionais de Definição Futura em `D-03` (`ADR-003` §4.1 — sem invenção ou fixação técnica de prazos):**
   - Duração exata das restrições temporárias;
   - Duração exata das suspensões temporárias;
   - Existência, condições e procedimento de contestação ou revisão de sanções.
5. **Itens Estritamente Fora da V1:**
   - **`Busca PF-03` (Observador de Uso e Segurança):** expressamente mantido **fora da V1** sem autorização específica (`D-03`).
   - **`GX Analytics Engine`, métricas de igreja/artista e contagens públicas:** mantidos bloqueados/ocultos na V1 (`D-04`, Categoria B).
   - **Vínculo silencioso sem confirmação, concessão de cargos/permissões via QR Code ou auto-aprovação fora de convite autorizado:** permanecem **PROIBIDOS** (Categoria E). *(A vedação absoluta anterior de `06/12/2026` baseada em `OBS-02`/`OBS-26` permanece apenas como **histórico superado**: pela regra vigente aprovada em Categoria A na `ADR-002 Rev.1`, convite válido por QR Code ou link + autenticação + confirmação expressa criam automaticamente vínculo **`active` básico**).*
   - **Bloco `D2` (`GX Orbital`), Bloco `D3` (`GX IA EX` + `Motores §13.6`), Busca Externa YouTube/IA, Plano Premium/Pagamentos/VAST/Booster/Rádio Online:** fora da V1.

---

## 10.3 Riscos e Pontos de Atenção Registrados nesta Consolidação
1. **Desempenho e indexação de RLS em tempo real (`ADR-002`):** checagens síncronas em cada requisição protegida exigem índices adequados na Etapa 1 para evitar gargalos de latência.
2. **Capacidade operacional nas metas de moderação (`ADR-003`):** metas `Crítica (2h)` e `Alta (24h)` recaem sobre o proprietário soberano (equipe delegada é Cat. B); termos e documentação explicitam que são **metas operacionais, não garantias ininterruptas**.
3. **Blindagem de payloads contra contagens públicas (`ADR-004`):** endpoints e RPCs das Etapas 2–4 devem expor apenas estado booleano próprio do usuário (ex.: se segue ou curtiu), nunca totais agregados públicos de seguidores, curtidas, visualizações ou engajamento.
4. **Participação do autor na moderação (`ADR-003`):** aplicável a vídeos e comentários; permanece dormente até destravamento da Etapa 4 (`Portão Pré-Mídia`).

---

## 10.4 Declaração de Limites e Verificação de Integridade
- **Preservação das Etapas 1 e 2 + Zero código da Nova `D-01`:** o escopo e as entregas já concluídas em sandbox das Etapas 1 e 2 permanecem intactos; **nenhum código de páginas públicas Web/PWA, SEO, `sitemap` ou gerador de QR Code da `D-01 Rev.1` foi implementado nesta consolidação**.
- **Zero alteração externa:** `gospelx-ex`, Notion oficial e Supabase remoto permanecem intocados.
- **Próximo passo governado:** submissão desta consolidação da `D-01 Rev.1` (e da revisão de clareza da Etapa 2) para auditoria independente e resolução das dependências listadas em §10.2 item 2 antes de autorizar qualquer nova construção.
