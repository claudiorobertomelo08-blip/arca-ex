# ADR-001 (Revisão 1) — Três Portas de Entrada Integradas na V1 (`D-01 Rev.1`)

- **ID da Decisão:** `D-01` *(Revisão 1 formal aprovada em 07/12/2026)*
- **Status:** **Aprovada pelo Fundador** *(07/12/2026 — Substitui a versão original de 06/12/2026 preservando integralmente seu histórico em [`ADR-001`](./ADR-001-D01-superficie-usuario-final.md))*
- **Escopo de Aplicação:** V1 da Arca EX *(sem alteração retroativa nas Etapas 1 e 2 já entregues; aplicável mediante organização das próximas etapas)*

---

## 1. Contexto e Histórico Preservado

- **Decisão original (`06/12/2026` — Portão 0, Alternativa A):** havia definido que usuários finais e visitantes utilizariam exclusivamente o aplicativo Expo (Android/iOS), sem qualquer interface pública Web na V1. Sob essa diretriz foram construídas e verificadas a Etapa 1 (Fundação de Banco/RLS) e a Etapa 2 (Painel Administrativo Web + 2FA).
- **Evolução formal (`07/12/2026` — Nova `D-01`):** o fundador aprovou formalmente a ampliação da arquitetura de acesso ao ARKA EX para **três portas de entrada integradas**, permitindo descoberta orgânica em buscadores (Google), entrada direta pelo navegador/PWA e distribuição física/digital via QR Code exclusivo por igreja, sem abrir mão do aplicativo nativo Expo.

---

## 2. Decisão Aprovada pelo Fundador (`D-01 Rev.1`)

O ARKA EX deverá oferecer **três portas de entrada integradas**:

1. **Aplicativo Expo para Android e iOS:** mantém-se obrigatório como experiência móvel nativa oficial (nunca substituído por WebView ou mero empacotamento).
2. **Navegador Web / PWA, incluindo páginas públicas individuais e indexáveis de igrejas:**
   - Página pública individual de cada igreja com URL e `slug` exclusivos;
   - Exibição exclusiva de informações públicas (identidade visual, descrição institucional, programação/horários e contatos/links oficiais públicos);
   - SEO, metadados dinâmicos e `sitemap`;
   - Descoberta da igreja pelo Google, mesmo por quem ainda não possui o aplicativo;
   - Cadastro e autenticação preservando a igreja de origem;
   - Redirecionamento para a igreja procurada após autenticação;
   - Possibilidade de instalação do PWA pelo navegador.
3. **QR Code exclusivo por igreja:**
   - Gerado dinamicamente por igreja, com opção de baixar e compartilhar (disponibilizada no painel da igreja);
   - Direciona usuários existentes ou novos à página/contexto da igreja correspondente; conforme **`ADR-002 Rev.1`** (07/12/2026), permite criação automática de vínculo institucional **`active` básico** mediante **confirmação expressa do usuário** e validação do convite no servidor, mantendo zero concessão automática de cargos ou permissões administrativas.

---

## 3. Separação Estrita de Conceitos, Segurança e Privacidade

Para evitar acoplamentos indevidos ou regressões de governança, os cinco conceitos abaixo permanecem **rigorosamente separados**:

1. **Página Pública da Igreja:**
   - Superfície não autenticada de descoberta e apresentação institucional.
   - **Proibido expor:** dados privados de membros (`accounts`, `public_profiles` privados), pedidos de oração, dados financeiros, dados administrativos internos ou contagens públicas de seguidores/membros/curtidas (`ADR-004`).
2. **PWA / Navegador Web:**
   - Porta de acesso web instalável e indexável para descoberta, entrada e continuidade no navegador.
   - **Não substitui** o App Expo nativo nem expõe rotas administrativas ou financeiras ao público.
3. **Autenticação e Preservação de Origem:**
   - Ao iniciar cadastro ou login a partir da página de uma igreja (ou via QR Code), a origem (`slug`/`church_id`) é preservada apenas como destino de redirecionamento pós-autenticação.
   - Tokens/capabilities de usuário final (seja via Expo ou Web/PWA) continuam estritamente impedidos de acessar rotas `web_admin` / soberanas (`403 Forbidden`).
4. **QR Code e Endereço de Convite da Igreja (Confirmação Expressa ≠ Cargo Automático):**
   - O QR Code e o endereço de convite identificam a igreja e o convite institucional correspondente (`ADR-002 Rev.1`).
   - **Regras absolutas:** ler o QR Code **NUNCA** cria vínculo silenciosamente sem **confirmação expressa** da pessoa e **NUNCA** concede cargos, funções, ministérios ou permissões administrativas (`OBS-02` e `OBS-26` permanecem bloqueados para vínculo silencioso, concessão de cargos via QR e solicitações sem convite).
5. **Vínculo Institucional (`church_memberships` — `ADR-002 Rev.1`):**
   - **Por QR Code ou endereço de convite institucional:** após login/cadastro e confirmação expressa, cria vínculo **`active` básico** automaticamente (sem fila manual), registra origem (igreja + convite/QR), mantém `verification_status` da igreja independente e preserva integralmente vínculos já existentes em outras igrejas;
   - **Por outros meios sem convite autorizado** (busca interna, página orgânica via Google sem convite): continua sujeito a solicitação explícita e aprovação/recusa **manual** pela igreja (`pending` → `decide_church_membership`).
   - Todas as operações continuam sujeitas à validação em tempo real no PostgreSQL/RLS (`ADR-002`) e bloqueio imediato pós-revogação.

---

## 4. Consequências nas Etapas e Dependências a Resolver Antes da Implementação

- **Preservação das Etapas 1 e 2 (Zero Alteração Retroativa):**
  - As entregas da Etapa 1 (20 tabelas, 16 enums, RLS de 14 elos) e da Etapa 2 (Painel Admin Web + 2FA em `isolated_pglite`) permanecem intactas e preservadas exatamente como validadas, incluindo seus testes e relatórios.
- **Impacto nas Próximas Etapas (Detalhamento no `08-PLANO-CONSTRUCAO-ETAPAS.md`):**
  - **Nova frente Web/PWA + Páginas Públicas + SEO + QR Code (`Etapa 2B / ajuste pré-Etapa 3`):** páginas públicas `/igrejas/[slug]`, metadados dinâmicos, `sitemap`, manifest/PWA instalável, fluxo de auth com preservação de igreja de origem e geração/download/compartilhamento de QR Code no Painel da Igreja — **sem implementar nenhum código nesta consolidação documental**.
  - **Etapa 3 (App Expo Android/iOS):** integração com Universal Links / App Links apontando para as mesmas URLs canônicas de igreja/QR Code.
  - **Etapa 4 (Mídia / Vídeos — Portão Pré-Mídia `D-05` + `PF-01`):** passa a exigir definição explícita em `D-05 (PD-03)` se vídeos futuros serão exibidos apenas no App Expo ou também nas páginas públicas Web/PWA das igrejas.
  - **Etapa 5 (Endurecimento e Aceite):** auditoria de privacidade/LGPD das páginas SSR, regras de cache PWA e rate limiting em rotas públicas/QR.
- **Dependências em Aberto (Não Inventadas — Aguardam Definição antes de Codificar `D-01 Rev.1`):**
  1. Domínio canônico público e estratégia de Universal Links / App Links (`Expo ↔ Web`).
  2. Comportamento de indexação/exibição pública quando a igreja estiver com `verification_status = 'pending'` vs `'verified'`.
  3. Escopo exato de ações autenticadas disponíveis dentro do navegador/PWA após redirecionamento vs encaminhamento ao App Expo.
  4. Política específica de `D-05 (PD-03)` quando a Etapa 4 for avaliada (player apenas no Expo ou também Web/PWA público).
