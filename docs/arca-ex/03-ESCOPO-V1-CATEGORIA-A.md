# 3. Escopo Aprovado da Primeira Versão — Categoria A

Este documento lista **exclusivamente** o que possui aprovação expressa no Notion oficial e sustentação consistente para compor a **v1 da Arca EX**, aplicando o critério conservador (*se houver dúvida ou pendência bloqueante, não entra na v1 até decisão*).

---

## 3.1 Fundações Obrigatórias (Infraestrutura, Identidade & Segurança)

1. **Stack Oficial Imutável:**
   - **Backend único:** Supabase (PostgreSQL, Auth, Row Level Security, Storage auxiliar não-vídeo quando aplicável, Edge Functions).
   - **Hospedagem e entrega de vídeos próprios:** Bunny Stream (metadados, autoria e permissões sempre no Supabase).
   - **Clientes separados por superfície:**
     - **Painel Web Administrativo / Institucional (Next.js):** gestão da Igreja, ambiente Web de gestão/Admin Soberano (aprovação manual de artistas e verificação de igrejas, fila de moderação do proprietário).
     - **Aplicativo Usuário Final / Visitante (React Native / Expo):** consumo público, perfis, busca interna, vínculos, oração e publicação/consumo conforme superfícies aprovadas.
     - *(Ressalva transparente: caso o fundador decida pela existência de superfície Web pública de usuário final em `PD-06` do Orbital, ela será adicionada explicitamente após Portão 0).*

2. **Entrada Única e Identidade-Base (`Cadastro`):**
   - Cadastro e login por **E-mail + Senha** (com verificação obrigatória de e-mail por código/link) e **Continuar com Google**, convergindo para um único **Usuário Final**.
   - Separação estrita entre **dados privados de autenticação** (nunca pesquisáveis nem vazados em vínculos) e **identidade pública opcional** (nome público escolhido + telefone/WhatsApp e e-mail públicos opcionais).
   - Recuperação segura de acesso (`§4.1`, `OBS-35`, `OBS-38`): token/código temporário com limitação de tentativas, sem revelar existência de e-mail, sem criar senha paralela para contas Google, sem promoção automática de cargo e com log de auditoria sem segredos em claro.
   - Estado **Visitante** (não autenticado): descobre e visualiza conteúdos/perfis públicos; redirecionado ao cadastro/login ao tentar qualquer ação protegida.

3. **Governança, Cadeia de 14 Elos e RLS (`Governança`):**
   - Modelagem relacional respeitando integralmente a cadeia canônica de **14 elos** (`Pessoa → Conta → Perfil → Vínculo → Função/Cargo → Ministério/Departamento → Unidade/Local → Recurso → Permissão → Ação → Dados acessíveis → Escopo → Contexto → Período`).
   - Políticas **RLS** em todas as tabelas com padrão *deny by default*, validação server-side e proibição de confiar em identificadores enviados pelo cliente.
   - **Trava "Mobile sem dados financeiros" (`Governança §8`):** tokens destinados ao app mobile sem *capability* financeira retornam `403 Forbidden` em rotas sensíveis; cache offline mobile proibido para dados sensíveis (expirável e limpo no logout).
   - **Rate limiting** na borda (`429 Too Many Requests`) para autenticação e mutações, **soft delete** (`deleted_at` / `is_active = false`) e fluxo de encerramento de conta compatível com LGPD (`OBS-24`).

4. **Independência Sem IA Externa (`GX IA EX §2.1`):**
   - Todas as funcionalidades da v1 funcionam 100% de maneira determinística sem depender de LLM/IA externa.

---

## 3.2 Núcleo de Perfis e Relacionamentos Aprovados (v1)

5. **Relação Seguir vs Vínculo (`Cadastro`, `Vínculo`, `Hub §14`):**
   - Botão **Seguir / Deixar de seguir** para Igrejas e Artistas (interesse/assinatura de conteúdo público, nunca cria vínculo nem autoridade).
   - **Vínculo Usuário ↔ Igreja** iniciado exclusivamente pela busca interna (zero QR Code).
   - **Plano Básico no lançamento para todos:** aprovação e recusa estritamente **manuais** pela igreja (`OBS-02`, `OBS-26`).
   - Controle de estados (`pendente`, `ativo`, `recusado`, `encerrado pelo usuário`, `removido pela igreja`, `bloqueado`) + opção da igreja ligar/desligar recebimento de novas solicitações.
   - **Múltiplos vínculos ativos isolados:** um usuário pode ter vínculo com várias igrejas simultaneamente, interagindo institucionalmente em um contexto de igreja por vez (`OBS-23` — após ADR técnica de validação do contexto JWT/RLS).
   - Bloqueio estrito antes do envio para qualquer interação institucional sem vínculo ativo (`OBS-03`, `OBS-36`).

6. **Perfil Igreja — Recursos Essenciais (`Perfil Igreja`):**
   - Cadastro e verificação institucional básica + **Bio Pública da Igreja** (logo, capa, nome, descrição, denominação, endereço, horários de cultos, contatos e links oficiais).
   - Visibilidade pública inicial sem meta mínima de membros (`OBS-11`).
   - Gestão manual de solicitações de vínculo, administração autônoma de funções/ministérios/departamentos internos e sucessão do responsável sem interferência do Gospel X (`OBS-35`).
   - Publicação oficial de comunicados/avisos, fotos/galerias e biblioteca essencial de conteúdo com isolamento por igreja e auditoria de quem publicou/editou (todos os vídeos publicados permanecem sempre públicos).

7. **Pedido de Oração (`Governança §4–6`, `Vínculo §7`):**
   - Exclusivo para usuário com vínculo ativo na igreja selecionada.
   - Níveis de privacidade selecionáveis pelo solicitante (equipe autorizada / pastoral / compartilhamento ampliado se habilitado pela igreja).
   - Ciclo de estados operacionais, resposta pela equipe autorizada dentro do escopo, histórico do solicitante, auditoria de acessos e isolamento total (nunca aparece em busca/feeds públicos).

8. **Perfil Artista — Cantor — Núcleo Básico no *Meu Espaço Artístico* (`Perfil Artista`):**
   - Criação independente de qualquer igreja, em plano Básico gratuito, dentro do ambiente único **Meu Espaço Artístico** (`OBS-40`).
   - Visibilidade pública inicial sem meta mínima de seguidores (`OBS-11`).
   - Vitrine profissional pública (nome artístico, bio, foto, capa, gêneros/estilos, redes/links, contatos profissionais públicos opcionais, portfólio de músicas/vídeos/fotos/releases).
   - Formulário de **qualificação profissional** para solicitar avaliação manual pela gestão Gospel X; envio não concede classificação nem libera recursos avançados automaticamente (`OBS-10`).
   - Divulgação autônoma de parcerias **Igreja ↔ Artista** em conteúdos próprios, sem controle administrativo cruzado (`OBS-29`).

9. **Painel Soberano Mínimo da Gestão Gospel X (Next.js):**
   - Fluxo de verificação institucional de novas Igrejas.
   - Fluxo de avaliação e aprovação manual da classificação **Artista Profissional / Consolidado** (`OBS-10`).
   - Indicadores operacionais mínimos previstos para Visão Soberana (`Hub §7`: contagem simples de usuários, perfis de igreja e vínculos ativos — sem administrar estrutura interna das igrejas).

---

## 3.3 Descoberta, Mídia e Moderação Mínima (Com Fronteiras Conservadoras)

10. **Busca & Descoberta — Camada Interna Determinística:**
    - Porta universal única acessível a visitantes e usuários autenticados (`OBS-18`).
    - Filtros: **Tudo** (padrão), **Músicas**, **Pregações** e **Igrejas** (**zero** filtro `"Orações"` — `OBS-20`).
    - Busca apenas no **Catálogo Interno do Gospel X** (Igrejas, Artistas e vídeos próprios no Supabase), sem ampliar permissões (`Buscar ≠ Conceder permissão`). *(Complemento externo Web/YouTube e classificação por IA ficam travados em **D** até fechamento das pendências).*

11. **Vídeos Curtos (`≤ 3:00`) + Pipeline Base GX Vídeos (Condicionado ao Portão D pré-mídia):**
    - Experiência vertical 9:16 com snap, 1 áudio ativo por vez, pré-carregamento limitado e liberação de recursos fora da janela.
    - Todos os vídeos publicados são públicos, sem cota numérica ou impulsionamento no lançamento (`OBS-05`, `OBS-06`).
    - Ciclo `rascunho → enviando → processando → publicado` no Bunny Stream + metadados no Supabase, zero anúncios de terceiros (`VAST` desativado).
    - Interações padrão: curtir, comentar (com notificação ao autor), seguir, salvar referência/link (sem download offline), compartilhar link, denunciar e bloquear autor.
    - Retirada da circulação a pedido do titular / preservação histórica auditável (sem exclusão definitiva casual para "subir versão melhor").
    - *(Execução efetiva aguarda resolução rápida no Portão 0 de: `PD-03` player mobile nativo, `PD-01` frações de `180,0s`, confirmação técnica Bunny Stream `PF-01` e ajuste de encaminhamento de denúncias `OBS-27` × `§10`).*

12. **Moderação Mínima de Lançamento + Notificações Essenciais:**
    - Botão de **Denúncia** (vídeo, comentário, perfil) → registro auditável encaminhado à fila do **proprietário do Gospel X** no painel Next.js (`OBS-27`) + remoção imediata auditável pelo proprietário.
    - Botão de **Bloqueio pessoal** entre usuários autenticados (independente de denúncia).
    - **Notificações essenciais** (aprovação de vínculo, resposta de oração, comentário em vídeo publicado), com fila idempotente (`Edge Function`) e respeito às preferências/opt-out do usuário.
