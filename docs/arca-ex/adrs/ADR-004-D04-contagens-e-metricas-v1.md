# ADR-004 — Política de Contadores Operacionais, Métricas e Ocultação de Contagens Públicas na V1 (`D-04`)

- **ID da Decisão:** `D-04` *(derivada de `GX Analytics §17`, `OBS-25`, `Hub §7`, `Perfil Artista §6` e `Vídeos Curtos §11, §11.1`)*
- **Status:** **Aprovada pelo Fundador** *(06/12/2026 — Portão 0)*
- **Escopo de Aplicação:** `Etapa 2` (Painel Soberano Next.js + 2FA), `Etapa 3` (App Expo), `Etapa 4` (Vídeos pós-Portão Pré-Mídia) e `Etapa 5` (Auditoria e Verificação Negativa)

---

## 1. Contexto
Havia três naturezas numéricas distintas descritas nos DMEs (`Hub §7` contadores internos do proprietário; `Perfil Artista §6` "Métricas básicas" e "teste 2 meses" em conflito com `OBS-25`/`GX Analytics §17`; e `Vídeos Curtos §11` contagens públicas de feed/perfil ligadas a `§11.1`), exigindo delimitação expressa pelo fundador no Portão 0.

## 2. Decisão Aprovada pelo Fundador
Fica formalmente aprovada a seguinte política para a V1:
1. **Contadores operacionais internos soberanos (LIBERADOS de forma limitada):** liberar **somente contadores operacionais internos e limitados para o proprietário** (no Painel Soberano Next.js com 2FA), como **totais de usuários, igrejas e vínculos ativos** (`Hub §7`).
2. **Métricas de Igreja e Artista (BLOQUEADAS):** manter **bloqueadas as métricas de igreja e artista na V1** (incluindo `"Métricas básicas"` e qualquer período de `"teste 2 meses"` citados em `Perfil Artista §6`).
3. **Analytics avançado (FORA DA V1):** manter **`GX Analytics Engine` e todo analytics avançado fora da V1**.
4. **Contagens públicas (OCULTAS NA V1):** **ocultar todas as contagens públicas na V1**, incluindo **curtidas, visualizações (`views`), seguidores e demais números de engajamento** — tanto em perfis/busca (Etapa 3) quanto em vídeos caso a Etapa 4 seja liberada.

## 3. Consequências e Alinhamentos Arquiteturais
- **Painel Soberano (`Etapa 2`):** exibe apenas contadores agregados operacionais simples internos ao proprietário (`total de usuários`, `total de perfis de igreja`, `total de vínculos ativos`), protegidos por capability `web_admin` + 2FA, sem administrar estrutura interna das igrejas e sem vazar para perfis externos.
- **Painel da Igreja (`Etapa 2`) e Meu Espaço Artístico (`Etapa 3`):** zero aba, card, endpoint ou payload de métricas de alcance, visitas, retenção, seguidores, engajamento ou "Métricas básicas".
- **Payloads e UI pública (`Etapa 3` e eventual `Etapa 4`):**
  - Tabelas relacionais como `follows` (Etapa 1/3) e futuramente `video_likes` / `video_comments` (Etapa 4) existem apenas para relacionamento funcional e estado individual do usuário autenticado (ex.: saber se o próprio usuário segue um perfil ou curtiu um vídeo para renderizar o botão `Seguindo`/`Curtido`);
  - Consultas públicas, *views*, Edge Functions e telas **não devem calcular, retornar nem exibir** totais numéricos de seguidores, curtidas, visualizações (`views`), comentários ou compartilhamentos na V1.

## 4. Riscos, Dependências e Pontos em Aberto
- **Vazamento acidental em queries/APIs:** há risco de exposição indireta caso consultas de listagem retornem `COUNT(*)` ou arrays completos de relacionamentos para o cliente Expo. A revisão de contratos de resposta e os testes negativos da **Etapa 5** devem comprovar ausência de qualquer contador público ou métrica nos payloads expostos ao cliente final.
- **Evolução pós-V1:** qualquer liberação futura de contagens públicas, métricas de Igreja/Artista ou `GX Analytics Engine` permanece em **Categoria B**, condicionada a aprovação expressa futura do fundador.
