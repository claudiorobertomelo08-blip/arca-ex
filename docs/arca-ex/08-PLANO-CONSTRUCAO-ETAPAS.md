# 8. Plano de Construção em Etapas Verificáveis

**Regra de Ouro:** A execução só começa **após o Portão 0** (revisão e aprovação formal desta classificação e deste plano pelo ChatGPT e pelo fundador). Cada etapa só avança para a seguinte após passar por todos os seus critérios objetivos de verificação.

---

## Portão 0 — Decisão e Alinhamento (Pré-Código / Obrigatório)

Antes de escrever a primeira linha de migração ou interface:
1. Fundador e ChatGPT validam as listas **A, B, C, D e E**.
2. Fundador decide os itens críticos do **Bloco D1**:
   - `D-01` (`Orbital PD-06`): haverá ou não superfície Web pública para visitante/usuário final além do App Expo e Admin Next.js?
   - `D-02` (`OBS-23`): aprovação da ADR de validação em tempo real de `active_church_id` via PostgreSQL RLS (sem depender apenas de Custom Claim estático).
   - `D-03` (`OBS-27` × `Vídeos Curtos §10`): encaminhamento de denúncias na v1 (só proprietário vs proprietário + autor) e prazos/ações mínimas.
   - `D-04` (`OBS-25`): confirmação de bloqueio total de "Métricas básicas" no perfil Artista e tratamento das contagens públicas no feed na v1.
   - `D-05` (`GX Vídeos PD-01..06`, `PF-01`): fronteira literal `180,0s`, player mobile nativo Expo vs web, retenção do arquivo original, tetos anti-abuso e confirmação contratual Bunny Stream.
3. Decisão sobre se **Vídeos Curtos** entra nesta primeira entrega contínua ou imediatamente após validação do Bunny Stream (`D-05`), e confirmação explícita de que **GX Orbital** e **GX IA EX** permanecem fora da v1 inicial até fecharem seus próprios `PD/PF`.

---

## Etapa 1 — Fundação de Banco, Auth e RLS de 14 Elos (Supabase)

- **Escopo:** Configuração limpa do projeto Supabase; criação das migrações relacionais da Categoria A (`accounts`, `public_profiles`, `churches`, `artist_profiles`, `follows`, `church_memberships`, `church_units`, `church_ministries`, `membership_role_assignments`, `prayer_requests`, `essential_notifications`, `moderation_reports`, `security_audit_logs`); implantação de Auth (E-mail verificado + Google OAuth) e recuperação segura (`OBS-38`); implementação da função RLS de 14 elos e segregação Web/Mobile (`403`).
- **Critérios de verificação obrigatórios (`Governança §7`):**
  - Testes automatizados de isolamento multi-tenant: Igreja A nunca lê/edita dados ou pedidos de oração da Igreja B (mesmo para usuário com múltiplos vínculos ativos).
  - Usuário sem vínculo ativo recebe bloqueio server-side ao tentar enviar Pedido de Oração ou mensagem institucional (zero criação de vínculo ou pedido pendente).
  - Artista não consegue alterar `operational_tier` para `profissional_consolidado` via API direta.
  - Token mobile recebe `403` em rotas restritas administrativas/financeiras; recuperação de conta Google não cria senha paralela.

## Etapa 2 — Painel Administrativo Web (Next.js + 2FA)

- **Escopo:** Construção do painel web em Next.js com duas visões estritamente isoladas:
  1. **Painel Institucional da Igreja:** cadastro/Bio da igreja, configuração de aceitação de vínculos, aprovação/recusa manual de solicitações (`Plano Básico`), gestão autônoma de ministérios/funções, publicação oficial de avisos/fotos e caixa de entrada/resposta de Pedidos de Oração conforme visibilidade.
  2. **Painel Soberano da Gestão Gospel X (com 2FA):** verificação institucional de igrejas, fila de avaliação e aprovação manual de **Artista Profissional / Consolidado** (`OBS-10`), fila de denúncias do proprietário (`OBS-27`) com ação de remoção auditável, e contadores soberanos simples (`Hub §7`).
- **Critérios de verificação obrigatórios:**
  - Nenhuma ação administrativa funciona sem validação server-side + RLS.
  - Líder de ministério específico não acessa pedidos pastorais confidenciais nem dados de outro departamento.
  - Ações críticas (aprovação de vínculo, mudança de cargo, aprovação de artista, remoção de moderação) gravam entrada em `security_audit_logs`.

## Etapa 3 — Aplicativo Usuário Final & Visitante (React Native / Expo)

- **Escopo:** Construção do app nativo em Expo (navegação convencional clara, zero WebView/PWA, zero dados financeiros):
  - Fluxo de **Visitante** (busca interna `Tudo/Músicas/Pregações/Igrejas`, leitura de Bio da Igreja e vitrine de Artista, bloqueio e redirecionamento ao cadastro em qualquer ação protegida).
  - Fluxo autenticado: perfil público opcional, **Seguir** Igrejas/Artistas, solicitação de **Vínculo** pela busca, troca explícita de contexto entre múltiplas igrejas vinculadas (`OBS-23`), envio/acompanhamento de **Pedido de Oração** com escolha de privacidade.
  - **Meu Espaço Artístico (Núcleo Básico):** criação/edição da vitrine pública, portfólio e envio do formulário de qualificação para avaliação manual.
  - Central de notificações essenciais + Push nativo com opt-out + bloqueio pessoal e denúncia.
- **Critérios de verificação obrigatórios:**
  - Nenhuma tela, rota ou payload de API expõe dados financeiros ou analíticos bloqueados (`OBS-25`).
  - Cache offline não armazena dados sensíveis e é limpo no logout (`Governança §8`).
  - Visitante não executa mutações autenticadas nem cria registros residuais no banco.

## Etapa 4 — Integração de Mídia Própria (Bunny Stream + Vídeos Curtos) *(Condicionada ao fechamento de `D-05`)*

- **Escopo:** Somente após resolução de `D-05` (`PF-01` contratual do Bunny Stream, `PD-03` estratégia de player, `PD-01` fronteira literal `180,0s`, `PD-05` tetos de segurança e ajuste de `OBS-27` moderação):
  - Edge Function de autorização e emissão de upload seguro para Bunny Stream (segredos apenas server-side);
  - Webhook idempotente de processamento Bunny Stream → Supabase (`draft → uploading → processing → published`);
  - Feed vertical 9:16 de Vídeos Curtos públicos no App Expo (1 áudio ativo por vez, liberação de player fora da janela, zero anúncios VAST) + busca interna integrada no Catálogo Interno;
  - Retirada da circulação a pedido do autor + remoção rápida por moderação + anonimização de autor ao encerrar conta (`OBS-24`).
- **Critérios de verificação obrigatórios:**
  - Vídeo em `uploading` ou `processing` jamais aparece no feed ou na busca pública.
  - Nenhuma chave Bunny Stream presente no bundle do app ou navegador.
  - Teste de encerramento de conta preserva vídeo público sem exibir nome/foto do ex-titular e remove PII privado (`OBS-24`).
  - Zero VAST / anúncio de terceiros carregado no player.

## Etapa 5 — Endurecimento de Borda, Auditoria de Segurança e Aceite Final da v1

- **Escopo:** Aplicação e teste de Rate Limiting (`429`) em rotas de auth/mutação/upload, verificação de soft deletes (`deleted_at`), revisão de logs sem exposição de PII/tokens, limpeza definitiva dos simuladores legados de `arca-ex@c4ae8e1` e bateria completa de regressão e penetração de RLS.
- **Critérios de saída para produção controlada:**
  - 100% dos testes de isolamento RLS aprovados;
  - Zero funcionalidades de Categorias **B, C, D (não resolvidas) ou E** presentes em código ou banco;
  - Checklist de conformidade LGPD mínima e termos de responsabilidade de upload validados pelo fundador.

---

## Etapas Posteriores (Pós-v1, Fora da Construção Inicial)

Somente após a v1 estável e novas decisões formais do fundador:
- **Fase Futura P1:** Prototipagem e teste em aparelhos do **GX Orbital** (após fechar `PD-01..06` e `PF-01..03`).
- **Fase Futura P2:** Especificação dos 12 pré-requisitos de `Motores §13.6` + `IA EX PD-01..05` antes de habilitar ponte de IA ou busca externa Tube Gospel/YouTube.
- **Fase Futura P3:** Liberação controlada de `GX Analytics Engine`, estruturas multisede completas da Igreja, expansão profissional do Artista, `Booster Engine`, `Rádio Online` e `Plano Premium` conforme aprovações comerciais e jurídicas.
