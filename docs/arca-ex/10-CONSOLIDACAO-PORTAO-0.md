# 10. Consolidação Documental do Portão 0 — Arca EX

**Data:** 06/12/2026  
**Tipo:** Consolidação formal das decisões do **Portão 0** aprovadas pelo fundador (`D-01` a `D-04`)  
**Estado de Execução:** **DOCUMENTAÇÃO CONSOLIDADA — ZERO IMPLEMENTAÇÃO INICIADA.** Esta consolidação prepara o repositório para auditoria independente do ChatGPT e posterior validação formal do fundador antes de qualquer autorização da **Etapa 1**.

---

## 10.1 Matriz Consolidada das Decisões Aprovadas no Portão 0

| ID | Tema | Decisão Aprovada pelo Fundador | ADR Oficial | Impacto Imediato nas Etapas |
|---|---|---|---|---|
| **D-01** | **Superfície do usuário final** | **Alternativa A:** Usuários finais e visitantes utilizam **exclusivamente o aplicativo Expo (Android/iOS)**. Painéis administrativos permanecem em **Next.js**. **Não haverá interface pública Web** para usuários finais na V1. | [`ADR-001`](./adrs/ADR-001-D01-superficie-usuario-final.md) | Fixa exatamente 2 clientes na V1 (`Expo` usuário final/visitante + `Next.js` Admin/Soberano) e circunscreve futuro player de Etapa 4 ao mobile Expo. |
| **D-02** | **Troca de contexto entre igrejas** | **Alternativa A:** Contexto institucional validado **em tempo real no PostgreSQL/RLS**. Toda operação protegida verifica validade atual do vínculo e do contexto selecionado; revogações bloqueiam novas operações imediatamente, sem depender de validade de claims antigos de JWT. | [`ADR-002`](./adrs/ADR-002-D02-troca-contexto-institucional-rls.md) | Define contrato de `authorize_14_links(...)` na `Etapa 1`, fluxo de contexto no `App Expo` (`Etapa 3`) e testes obrigatórios de revogação imediata (`Etapas 1, 3, 5`). |
| **D-03** | **Moderação e denúncias** | **Alternativa B + Política Operacional Aprovada:** Controle central pela administração; notificação/participação do autor apenas em vídeos e comentários (a partir da E4) quando necessários esclarecimentos/correções; autor nunca decide sozinho nem apaga/encerra registro; identidade do denunciante oculta; denúncia isolada não remove conteúdo automaticamente; 4 prioridades com exemplos orientativos de classificação e **metas operacionais** (Crítica `2h`, Alta `24h`, Normal `3 dias úteis`, Baixa `5 dias úteis` — **não garantias ininterruptas**); 6 sanções proporcionais + medidas preventivas graves; 5 estados auditáveis (`Recebida → Em análise → Aguardando esclarecimentos → Decisão tomada → Encerrada`). **Exclui `Busca PF-03` (Observador)** e mantém duração de restrições/suspensões temporárias e contestação/revisão como pendências futuras. | [`ADR-003`](./adrs/ADR-003-D03-moderacao-denuncias-v1.md) | Consolida schema/auditoria de moderação (`E1`), fila central no Painel Soberano (`E2`), denúncia/acompanhamento (`E3`) e regras de esclarecimento para vídeos/comentários (`E4` pós-Portão Pré-Mídia), sem fixar prazos técnicos arbitrários para itens pendentes. |
| **D-04** | **Contagens e métricas** | **Decisão Aprovada:** Liberar **somente contadores operacionais internos e limitados para o proprietário** (totais de usuários, igrejas e vínculos ativos). Manter **bloqueadas métricas de igreja e artista na V1**. Manter **analytics avançado fora da V1**. **Ocultar todas as contagens públicas na V1** (curtidas, visualizações, seguidores e demais números de engajamento). | [`ADR-004`](./adrs/ADR-004-D04-contagens-e-metricas-v1.md) | Libera contadores soberanos simples na `E2` (com 2FA), bloqueia métricas em Igreja/Artista (`E2`/`E3`) e proíbe exibição/retorno de contagens públicas em `E3`/`E4`/`E5`. |

---

## 10.2 Portões e Pendências Remanescentes (Isolados e Não Aprovados por Omissão)

1. **Portão Pré-Mídia (obrigatório antes da Etapa 4 — não bloqueia Etapas 1, 2 e 3 sem vídeo):**
   - **`D-05` (`GX Vídeos PD-01, PD-03, PD-04, PD-05, PD-06` + `OBS-32`):** permanece **pendente**. *(Observação: em função de `D-01 = Alternativa A`, `PD-03` concentra-se exclusivamente na estratégia/tecnologia de player mobile no Expo).*
   - **`PF-01` (Bunny Stream):** confirmação contratual e técnica pendente antes da Etapa 4.
   - *(As dependências `D-03` e `D-04` aplicáveis a vídeos/comentários/contagens já estão resolvidas pelo Portão 0).*
2. **Pendência Específica de Busca (`Etapa 3` / `Etapa 4` — não bloqueia Portão 0 nem Etapas 1–2):**
   - **`Busca PF-04`:** confirmação da composição ampliada do Catálogo Interno (até confirmação, busca na E3 cobre estritamente perfis/conteúdos já aprovados).
3. **Pendências Operacionais de Definição Futura em `D-03` (`ADR-003` §4.1 — sem invenção ou fixação técnica de prazos):**
   - Duração exata das restrições temporárias;
   - Duração exata das suspensões temporárias;
   - Existência, condições e procedimento de contestação ou revisão de sanções.
4. **Itens Estritamente Fora da V1:**
   - **`Busca PF-03` (Observador de Uso e Segurança):** expressamente mantido **fora da V1** sem autorização específica (`D-03`).
   - **`GX Analytics Engine`, métricas de igreja/artista e contagens públicas:** mantidos bloqueados/ocultos na V1 (`D-04`, Categoria B).
   - **Bloco `D2` (`GX Orbital`), Bloco `D3` (`GX IA EX` + `Motores §13.6`), Busca Externa YouTube/IA, Plano Premium/Pagamentos/VAST/Booster/Rádio Online:** fora da V1.

---

## 10.3 Riscos e Pontos de Atenção Registrados nesta Consolidação
1. **Desempenho e indexação de RLS em tempo real (`ADR-002`):** checagens síncronas em cada requisição protegida exigem índices adequados na Etapa 1 para evitar gargalos de latência.
2. **Capacidade operacional nas metas de moderação (`ADR-003`):** metas `Crítica (2h)` e `Alta (24h)` recaem sobre o proprietário soberano (equipe delegada é Cat. B); termos e documentação explicitam que são **metas operacionais, não garantias ininterruptas**.
3. **Blindagem de payloads contra contagens públicas (`ADR-004`):** endpoints e RPCs das Etapas 2–4 devem expor apenas estado booleano próprio do usuário (ex.: se segue ou curtiu), nunca totais agregados públicos de seguidores, curtidas, visualizações ou engajamento.
4. **Participação do autor na moderação (`ADR-003`):** aplicável a vídeos e comentários; permanece dormente até destravamento da Etapa 4 (`Portão Pré-Mídia`).

---

## 10.4 Declaração de Limites e Verificação de Integridade
- **Zero código implementado:** `src/`, `package.json`, configurações e infraestrutura permanecem intactos; nenhuma migration SQL foi criada e a **Etapa 1 NÃO foi iniciada**.
- **Zero alteração externa:** `gospelx-ex`, Notion oficial e Supabase permanecem intocados.
- **Próximo passo governado:** submissão desta consolidação documental à auditoria independente do ChatGPT e posterior validação formal do fundador antes de autorizar a Etapa 1.
