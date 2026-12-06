# ADR-001 — Definição de Superfície do Usuário Final na V1 (`D-01`)

- **ID da Decisão:** `D-01` *(derivada de `Hub §11` × `Orbital PD-06` × `Vídeos Curtos §4.1, §12.2` × `GX Vídeos §4`)*
- **Status:** **Aprovada pelo Fundador** *(06/12/2026 — Portão 0)*
- **Alternativa Selecionada:** **Alternativa A**
- **Escopo de Aplicação:** V1 da Arca EX (`Etapas 1 a 5`)

---

## 1. Contexto
Havia divergência documental entre o `Hub §11` (que prevê painéis administrativos em Next.js e app de usuário final/visitante em React Native/Expo) e trechos de `GX Orbital`, `Vídeos Curtos` e `GX Vídeos` que mencionavam "player web integrado", cliques Web e atalhos de teclado para usuário final.

## 2. Decisão Aprovada pelo Fundador
Fica formalmente aprovada a **Alternativa A**:
1. **Usuários finais e visitantes utilizarão exclusivamente o aplicativo Expo (Android/iOS)** na V1.
2. **Painéis administrativos permanecem exclusivamente em Next.js** (Painel Institucional da Igreja e Painel Soberano da Gestão Gospel X com 2FA obrigatório).
3. **Não haverá interface pública Web para usuários finais ou visitantes na V1.**

## 3. Consequências e Alinhamentos Arquiteturais
- **Clientes na V1:** exatamente dois frontends oficiais — **(a)** App nativo **React Native / Expo** (usuário final e visitante) e **(b)** Painel Web **Next.js** (administração de igrejas e gestão soberana com 2FA).
- **Segregação de APIs/Capabilities (`Governança §8`):** tokens do cliente mobile Expo nunca recebem capability `web_admin` (`403 Forbidden` em qualquer rota administrativa/financeira no Next.js/Edge).
- **Impacto na Etapa 4 (Portão Pré-Mídia):** quando a Etapa 4 for futuramente liberada após `D-05` e `PF-01`, o requisito `GX Vídeos PD-03` ficará circunscrito à tecnologia/estratégia de player mobile nativo no **Expo**, sem necessidade de player Web público de usuário final na V1.

## 4. Riscos, Dependências e Pontos em Aberto
- **Links compartilháveis externos:** como não haverá interface Web pública para usuário final na V1, o comportamento de links de compartilhamento (ex.: abertura via *deep link* / *universal link* no App Expo ou página institucional fora do escopo de usuário final) não cria frontend Web de consumo na V1; eventual superfície Web pública permanece classificada fora da V1 e condicionada a futura decisão expressa.
- **Limpeza redacional no Notion:** menções residuais a "player web" para usuário final nos DMEs permanecem superadas na V1 por esta decisão aprovada.
