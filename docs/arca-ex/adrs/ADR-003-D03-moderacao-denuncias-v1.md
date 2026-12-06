# ADR-003 — Política de Moderação, Denúncias, Metas Operacionais e Sanções na V1 (`D-03`)

- **ID da Decisão:** `D-03` *(derivada de `Governança §11`, `OBS-27` e `Vídeos Curtos §10`)*
- **Status:** **Aprovada pelo Fundador** *(06/12/2026 — Portão 0)*
- **Alternativa Selecionada:** **Alternativa B + Política Operacional Aprovada**
- **Escopo de Aplicação:** `Etapa 1` (tabelas e auditoria base), `Etapa 2` (Painel Soberano Next.js + 2FA), `Etapa 3` (denúncia/bloqueio no App Expo) e `Etapa 4` (extensão a vídeos/comentários somente após Portão Pré-Mídia `D-05` + `PF-01`)

---

## 1. Contexto
Havia divergência parcial entre `OBS-27` (encaminhamento exclusivo ao proprietário no lançamento) e `Vídeos Curtos §10` (notificação também ao autor), além da ausência de definição formal de prioridades, prazos iniciais, catálogo de sanções proporcionais e ciclo de acompanhamento de denúncias.

## 2. Decisão Aprovada pelo Fundador
Fica formalmente aprovada a **Alternativa B** com a seguinte política operacional obrigatória:

### 2.1 Responsabilidade e Proteções
- A **administração central** (Gestão Soberana Gospel X) recebe e mantém o **controle integral de todas as denúncias**.
- Nos casos relacionados a **vídeos e comentários** *(aplicáveis a partir da Etapa 4, pós-Portão Pré-Mídia)*, **o autor poderá ser notificado e participar** quando forem necessários esclarecimentos ou correções.
- **O autor não poderá decidir sozinho** sobre denúncia envolvendo seu próprio conteúdo, **nem apagar ou encerrar** o registro da denúncia.
- **A identidade do denunciante não será revelada ao autor.**
- **Uma denúncia isolada não provocará remoção automática de conteúdo.**

### 2.2 Prioridades, Exemplos Orientativos e Metas Iniciais para Primeira Análise
- **Crítica:** até **2 horas** — *exemplos orientativos para classificação: ameaças, risco imediato à segurança ou exposição grave de dados pessoais.*
- **Alta:** até **24 horas** — *exemplos orientativos para classificação: assédio grave, conteúdo perigoso ou violação séria.*
- **Normal:** até **3 dias úteis** — *exemplos orientativos para classificação: ofensas, spam e conteúdo inadequado.*
- **Baixa:** até **5 dias úteis** — *exemplos orientativos para classificação: problemas menores e conflitos de regras.*
- **Ressalva explícita obrigatória:** estes prazos são **metas operacionais**, **não garantias de atendimento ininterrupto**. Toda documentação técnica e operacional deve explicitar essa distinção.

### 2.3 Sanções Proporcionais e Medidas Preventivas
1. Orientação ou advertência.
2. Solicitação de correção.
3. Remoção ou ocultação do conteúdo.
4. Restrição temporária de publicação ou comentários.
5. Suspensão temporária da conta.
6. Suspensão definitiva em casos graves ou reincidência comprovada.
- A administração central poderá adotar **medidas preventivas imediatas** em situações graves.
- *(Nota de precisão: a duração exata das restrições e suspensões temporárias e a existência, condições e procedimento de contestação ou revisão de sanções permanecem como pendências de definição futura na Seção 4, sem fixação de prazos por decisão técnica neste documento.)*

### 2.4 Acompanhamento e Auditoria
- Ciclo canônico de estados da denúncia:
  1. **Recebida**
  2. **Em análise**
  3. **Aguardando esclarecimentos**
  4. **Decisão tomada**
  5. **Encerrada**
- O sistema deverá preservar **histórico auditável** completo (`moderation_actions_audit`) de todas as decisões, intervenções, sanções aplicadas e medidas preventivas.

### 2.5 Exclusão Expressa
- **Não incluir nesta consolidação o Observador de Uso e Segurança (`Busca PF-03`)**, que permanece **estritamente fora da V1** sem autorização específica.

## 3. Consequências e Alinhamentos Arquiteturais
- **Etapas 1–3 (escopo não-vídeo):** já incorporam `moderation_reports` e `moderation_actions_audit` para perfis e conteúdos não-vídeo (`church_contents` e `artist_portfolio_items`), aplicando integralmente os 5 estados de acompanhamento, as 4 prioridades/metas operacionais, sigilo absoluto do denunciante, proibição de remoção automática por denúncia única, impossibilidade de auto-decisão/encerramento pelo denunciado, medidas preventivas em casos graves e as 6 sanções proporcionais aplicáveis no escopo não-vídeo.
- **Etapa 4 (após Portão Pré-Mídia `D-05` + `PF-01`):** estende os alvos de denúncia a `videos` e `video_comments` e habilita o fluxo controlado de notificação/participação do autor para esclarecimentos ou correções no estado `Aguardando esclarecimentos`, mantendo oculta a identidade do denunciante.
- **Separação preservada:** `D-03` trata exclusivamente de moderação humana e auditoria; nenhuma funcionalidade de IA autônoma de moderação ou de `Busca PF-03` entra na V1.

## 4. Riscos, Dependências e Pontos em Aberto

### 4.1 Pendências de Definição Futura (Sem Fixação Técnica de Prazos ou Regras)
Permanecem expressamente registrados como pontos de definição futura pelo fundador (sendo proibido inventar regras ou fixar prazos por decisão técnica unilateral na implementação):
1. **Duração exata das restrições temporárias** *(sanção 4 — restrição temporária de publicação ou comentários)*.
2. **Duração exata das suspensões temporárias** *(sanção 5 — suspensão temporária da conta)*.
3. **Existência, condições e procedimento de contestação ou revisão de sanções.**

### 4.2 Riscos e Dependências Operacionais
- **Capacidade operacional nas metas de 2h / 24h:** como a moderação delegada a equipe futura permanece em **Categoria B** (`OBS-27` — apenas proprietário modera no lançamento), há risco operacional de atendimento nas metas `Crítica (2h)` e `Alta (24h)` caso haja pico de denúncias; reforça-se que os prazos são **metas operacionais**, não garantias de SLA ininterrupto.
- **Dependência para vídeos/comentários:** a parte da Alternativa B específica de vídeos e comentários aguarda destravamento do **Portão Pré-Mídia (`D-05` + `PF-01`)** antes da Etapa 4.
- **Termos de uso e comunicação ao usuário:** textos de interface e termos mínimos deverão refletir explicitamente que os prazos são metas operacionais, nunca promessa de plantão 24/7.
