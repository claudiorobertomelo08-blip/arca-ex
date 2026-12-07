# 4. Funcionalidades Preservadas para Evolução Futura — Categoria B

As funcionalidades abaixo **não foram descartadas**, mas foram retiradas/adiadas da v1 por decisão expressa nos DMEs, dependência comercial/jurídica, complexidade estrutural ou bloqueio temporário. **Regra:** não criar tabelas, APIs ativas, rotas de cobrança ou telas simuladas para nenhum item desta lista durante a v1, exceto chaves estruturais estritamente necessárias no modelo relacional para evitar reconstrução futura (ex.: `church_id` / `unit_id` / `ministry_id` na Governança).

---

## 4.1 Igreja, Vínculos e Estruturas Multisede

1. **Aprovação Automática de Vínculo no Plano Premium (solicitações originadas pela busca):** habilitação facultativa pela igreja para aprovar automaticamente solicitações originadas pela busca interna (`Vínculo §12`; histórico `OBS-02`, `OBS-26`). *(Distinto do **convite institucional via QR Code / endereço de convite** aprovado na V1 pela `ADR-002 Rev.1`, que cria vínculo `active` básico mediante confirmação expressa da pessoa; solicitações pela busca sem convite continuam manuais no Plano Básico).*
2. **Organização Multisede Complexa e Delegação Granular (`Perfil Igreja §12`):**
   - Gestão simultânea de sede, congregações, filiais, campus e regiões com delegação em níveis e aprovação multi-estágio.
   - Módulos operacionais avançados: escalas completas de voluntários, gestão de documentos, reserva de espaços/equipamentos, comunicação segmentada e acesso temporário/limitado para parceiros externos (contador, advogado, fornecedor).
3. **Complemento Pago — Rádio Online (`Perfil Igreja §4.1`, `Monetização §6.5`):** player para link de transmissão externa mantida pela igreja (depende de definição de preço, cobrança e alinhamento `OBS-39`).

## 4.2 Perfil Artista — Expansão Operacional e Profissional

4. **Gestão de Equipe Multi-Papel PJ (`Perfil Artista §7`):** convite e controle de escopo para empresário, produtor, tour manager, financeiro, jurídico, assessoria e banda dentro do *Meu Espaço Artístico*.
5. **Operação Completa de Shows, Propostas, Contratos e Riders (`Perfil Artista §7–8`):**
   - Agenda central de shows com bloqueio de datas e logística de equipe;
   - Fluxo de propostas fechadas, minutas, controle de versão de contratos e assinatura digital futura;
   - Rider técnico e rider de hospitalidade versionados e compartilháveis sob autorização;
   - Hub corporativo de marca/imprensa com downloads controlados em alta resolução.
6. **Financeiro do Artista, Cachês, Split, Escrow e Emissão Fiscal (`Perfil Artista §6–7`):** registro financeiro organizado, distribuição de cachês entre participantes, emissão de NFSe, escrow e conciliação (dependem de validação contábil/jurídica).
7. **Gerador Assistido de EPK e Oportunidades / Candidaturas (`Perfil Artista §6`):** painel estruturado de oportunidades abertas e apoio comercial de cachê (sem imposição de tabela).

## 4.3 Monetização, Planos Pagos e Booster Engine

8. **Plano Premium (Único Plano Pago Futuro) (`Monetização §6.1`, `OBS-16`):** definição formal de matriz de benefícios, preços, periodicidade, cobrança, reembolso, cancelamento e contratação sem migração automática.
9. **Infraestrutura de Gateway, Webhooks Financeiros e Marketplace (`Monetização §6.2, §10`):**
   - Integração com gateway (Asaas, Pagar.me ou Stripe) via painel Web Next.js com 2FA;
   - Ledger financeiro, tabela `processed_webhooks` com idempotência e máquina de estados;
   - Comissão por transação e marketplace de serviços/experiências digitais;
   - Separação contábil/tributária completa SaaS vs imunidade religiosa (`§10.2`).
10. **Monetização Futura de Vídeos de Maior Duração (`> 3:00`) (`Monetização §15`, `GX Vídeos §12`, `OBS-13`):**
    - Publicidade patrocinada seletiva (nunca em usuários comuns ou Vídeos Curtos no lançamento) e integração VAST apenas após piloto controlado;
    - Planos/contratos com compromisso explícito sem anúncios verificados server-side.
11. **GX Engagement & Booster Engine (`Booster §1–13`, `Vídeos Curtos §7.3, §17`):**
    - Acelerador de distribuição nativa In-App/Push por cota mensal ou créditos de alcance deduplicados (`OBS-28`);
    - Segmentação agregada e campanhas auditáveis com proteção anti-fadiga avançada.

## 4.4 Dados, Analytics, Inteligência, Mídia e Moderação Avançada

12. **GX Analytics Engine — Painéis para Perfis (`GX Analytics §1–17`, `OBS-25`):**
    - Arquitetura em 3 camadas isoladas (`Dados Brutos → Dados Agregados → Dados Publicados`) via Serverless/Edge Functions;
    - Relatórios para Igreja, Cantor Independente (incluindo eventual teste de 2 meses após desbloqueio), Cantor Profissional, patrocinadores agregados e métricas de observabilidade da ponte de IA (`§16`).
13. **Evoluções Futuras de Vídeos Curtos e Moderação Automática (`Vídeos Curtos §17`, `Governança §11`):**
    - Limites futuros de quantidade por tipo de perfil (se necessários);
    - Revisão prévia para contas novas, checagem automática de áudio/direitos autorais, biblioteca de sons licenciados e auditoria automática de imagem via feature flags;
    - **Equipe de moderadores terceiros** com escopo restrito (`OBS-27`).
14. **Novas Fontes Externas na Busca & Convites Estratégicos (`Busca §12, §14–15`):**
    - Integração futura com serviços de música e outras plataformas mediante avaliação jurídica/técnica;
    - Dados agregados de demanda para convidar igrejas/artistas externos ("casa adicional", nunca perfil fantasma).
15. **Catálogo Futuro de Motores & Novos Perfis/DMEs (`Motores §4`, `Hub §3, §5`):**
    - Avaliação individual futura de: `GX Discovery Engine`, `GX Recommendation Engine`, `GX Workflow Engine`, `GX Trust & Safety Engine`, `GX Monetization Engine`;
    - Estudo futuro de: `DME — Fluxos e Relacionamentos`, `Perfil Parceiro/Fornecedor` e avaliação de `Perfil Pastor/Líder`.
