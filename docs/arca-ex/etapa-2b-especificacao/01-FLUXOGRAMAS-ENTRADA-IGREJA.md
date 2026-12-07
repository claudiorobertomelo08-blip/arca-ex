# Fluxogramas dos Caminhos de Entrada por Igreja — Etapa 2B

**Referência:** [`00-ESPECIFICACAO-ETAPA-2B.md`](./00-ESPECIFICACAO-ETAPA-2B.md) · [`ADR-001 Rev.1`](../adrs/ADR-001-REV1-D01-tres-portas-entrada-v1.md) · [`ADR-002 Rev.1`](../adrs/ADR-002-REV1-D02-vinculo-automatico-convite-rls.md) · `OBS-38`  
**Regras Invioláveis (`[Decisão Consolidada]`):**
1. **Fluxo de Convite Institucional (QR Code ou Endereço de Convite):** gera vínculo institucional **`active` básico** automaticamente **somente após** autenticação, **confirmação expressa da pessoa** e validação no servidor — **sem fila de aprovação manual** e com **ZERO cargos, funções, ministérios ou permissões administrativas**.
2. **Demais Meios Sem Convite Autorizado (Google orgânico, busca interna, botão direto sem convite):** permanecem sob **aprovação manual** (`status = 'pending'` → `decide_church_membership` no Painel da Igreja).
3. **Preservação Multi-Igreja (`ADR-002`):** entrar em uma igreja via convite/QR **nunca** remove nem substitui vínculos já existentes em outras igrejas.

---

## Fluxo 1 — Pessoa Chega pelo Google (Descoberta Orgânica — Sem Convite)

```
[Busca Google: "Igreja Esperança Cidade"]
        |
        v
[Resultado indexado via sitemap/SEO: https://<dominio>/igrejas/<slug>]
        |
        v
[SSR Next.js consulta projeção pública estrita (zero PII / zero contagens)]
        |
        +--> Igreja deleted_at IS NOT NULL ou rejected
        |       --> HTTP 404/410 + meta noindex (sem dados privados/internos)
        |
        +--> Igreja pending (D2B-02 2A): HTTP 200 c/ banner de verificacao + `noindex, nofollow` (FORA do sitemap; SEM Disallow no robots.txt; SEM QR Code ativo D2B-07)
        +--> Igreja verified (D2B-02 2A): HTTP 200 c/ `index, follow` + presente no sitemap.xml
                --> Exibe Identidade Visual, Bio, Horários, Contatos Públicos, Avisos (não-vídeo)
                |
                +--> Visitante quer apenas consultar informações -> Fim (zero registro no banco)
                +--> Visitante instala PWA (se suportado pelo navegador)
                +--> Visitante clica em "Seguir" ou "Solicitar Participação" (SEM convite/QR autorizado)
                        --> Redireciona para /entrar?origin=<slug> (Fluxos 3, 4 e 5)
                        --> Pós-auth: segue Fluxo 6B (Aprovação Manual -> status = 'pending')
```

---

## Fluxo 2 — Pessoa Chega pelo QR Code ou Endereço de Convite da Igreja

```
[1. Igreja `verified` (após confirmação do gestor — D2B-07) disponibiliza QR Code individual / convite oficial]
        |
        v
[2. Pessoa escaneia QR Code ou acessa endereço imutável: /i/<church_uuid>?c=<invite_code> (D2B-04 Alt. A)]
        |
        +--> Se App Expo (Etapa 3) estiver instalado e Universal/App Link associado:
        |       --> Abre App Expo nativo no contexto do convite daquela igreja
        |       --> Exige login/cadastro (se deslogada) + 5 condições cumulativas + Confirmação Expressa -> ativa vínculo básico -> experiência da igreja
        |
        +--> No Navegador Web / PWA:
                --> Servidor valida <church_uuid> + <invite_code>:
                      - Igreja inexistente / deleted_at IS NOT NULL / rejected -> Tela neutra indisponível (404/410)
                      - Igreja `pending` ou com verificação perdida (D2B-07) -> Bloqueio neutro (não gera/ativa QR nem aceita auto-vínculo)
                      - `accepting_memberships = false` ou convite pausado/rotacionado/revogado (D2B-09) -> Exibe aviso neutro de convite inativo (sem alterar página pública nem vínculos ativos)
                      - Convite válido em igreja `verified` -> Exibe convite da Igreja (sem criar NENHUM vínculo ainda!)
                                           |
                                           +--> Pessoa NÃO autenticada -> vai para Fluxos 3 ou 4 preservando origin + invite_ref
                                           +--> Pessoa JÁ autenticada -> vai direto para Confirmação Expressa (Fluxo 6A)
```

---

## Fluxo 3 — Pessoa Já Possui Conta (Login Preservando Igreja e Convite)

```
[Página Pública ou Tela de Convite da Igreja -> clica "Entrar"]
        |
        v
[GET /entrar?origin=<slug>&invite=<invite_ref_opcional>]
        |
        v
[Servidor valida se `origin` corresponde a igreja válida (anti-Open-Redirect) e sanitiza `invite_ref`]
        |
        v
[Pessoa autentica via E-mail+Senha ou Google OAuth (Supabase Auth — 1:1 accounts.person_ref)]
        |
        +--> Falha de credenciais / conta Google sem senha paralela (OBS-38)
        |       --> Rate Limit (429 se abuso) / mensagem segura sem enumeração
        |
        +--> Autenticação bem-sucedida (sessão web_consumer emitida)
                --> NÃO cria vínculo silenciosamente no callback!
                --> Segue para o Fluxo 5 (Retorno com preservação de convite/origem)
```

---

## Fluxo 4 — Pessoa Ainda Precisa Criar Uma Conta (Cadastro Preservando Igreja e Convite)

```
[Página Pública ou Tela de Convite da Igreja -> clica "Criar conta"]
        |
        v
[GET /cadastro?origin=<slug>&invite=<invite_ref_opcional>]
        |
        v
[Armazena `origin_church=<slug>` + `invite_ref` validados em estado seguro (state/cookie HttpOnly)]
        |
        +--> Via E-mail + Senha:
        |       1. Cria auth.users + dispara e-mail de verificação preservando `origin` + `invite_ref`
        |       2. Usuário confirma e-mail -> trigger/sync cria public.accounts (1:1 person_ref)
        |       3. Sessão web_consumer ativada -> segue para Fluxo 5 (sem vínculo silencioso!)
        |
        +--> Via Continuar com Google:
                1. OAuth state criptografado/assinado preserva `origin` + `invite_ref`
                2. Callback Google valida identidade verificada -> converge 1:1 para accounts.person_ref
                3. Sessão web_consumer ativada -> segue para Fluxo 5 (sem vínculo silencioso!)
```

---

## Fluxo 5 — Pessoa Conclui Login e Retorna à Igreja de Origem

```
[Callback de Autenticação concluído com sessão válida (`web_consumer`)]
        |
        v
[Servidor lê `origin` e `invite_ref` preservados]
        |
        +--> `origin` ausente, inválido ou de igreja removida
        |       --> Redireciona com segurança para entrada padrão neutra (NUNCA para URL externa!)
        |
        +--> `origin` válido (igreja ativa existente)
                --> Redireciona para página/experiência da igreja preservando `invite_ref` se presente
                |
                v
        [Backend consulta em tempo real PostgreSQL/RLS estado atual da pessoa naquela igreja:]
          • Já possui vínculo `active` na igreja?
                --> SIM: direciona imediatamente à experiência da igreja (zero duplicação — Fluxo 7)
          • Possui status `'blocked'` na igreja?
                --> SIM: exibe impossibilidade neutra de participação (convite bloqueado)
          • Chegou com `invite_ref` válido e NÃO é `active` nem `blocked`?
                --> SIM: apresenta tela/card de CONFIRMAÇÃO EXPRESSA (Fluxo 6A)
          • Chegou SEM `invite_ref` (ex.: busca/Google)?
                --> Exibe ações da página: "Seguir" / "Solicitar Vínculo Manual" (Fluxo 6B)
```

---

## Fluxo 6 — Entrada por Convite (Automático c/ Confirmação) vs Solicitação Sem Convite (Manual)

### Fluxo 6A — Convite Institucional (QR Code ou Endereço de Convite) → Vínculo Automático
```
[Usuário autenticado no contexto de convite válido (`invite_ref`) da Igreja]
        |
        v
[Sistema exibe tela clara: "Deseja confirmar sua participação como membro na <Nome da Igreja>?"]
        |
        +--> Pessoa NÃO confirma / fecha / recusa
        |       --> ZERO vínculo criado no banco! Pessoa permanece apenas visitante autenticada/seguidora opcional
        |
        +--> Pessoa CONFIRMA EXPRESSAMENTE (clique explícito + registro de aceite)
                |
                v
        [POST server-side -> RPC `accept_church_invite(church_id, invite_ref, confirmed=true)` em ROLE authenticated]
                |
                v
        [Validações atômicas no PostgreSQL (5 condições cumulativas + D2B-08):]
          1. Identidade (`auth.uid()`) e conta `active` (`deleted_at IS NULL`) + confirmação expressa;
          2. Igreja destino existente, `deleted_at IS NULL`, `verification_status = 'verified'` (`D2B-07`) e `accepting_memberships = true` (`D2B-09`);
          3. Convite específico ativo e válido (não pausado/rotacionado/revogado — `D2B-09`);
          4. Estado prévio naquela igreja conforme `D2B-08` (Alt. `8A`): `'active'` mantém sem duplicar nem alterar cargos; `'blocked'` rejeitado; `'removed_by_church'` e `'rejected'` exigem reabilitação/avaliação manual; `'pending'` e `'ended_by_user'` permitem ativação/retorno com confirmação expressa;
          5. Prevenção de duplicidade (`idx_memberships_active_pending_blocked_unique`) + preservação integral de outros vínculos em OUTRAS igrejas;
                |
                +--> Falha em qualquer validação -> Rejeita sem criar vínculo nem alterar outros vínculos
                |
                +--> Válido -> Cria vínculo `status = 'active'` em `church_memberships`
                               - Registra origem: `church_id` + canal/ID do convite/QR + timestamp confirmação
                               - ZERO cargos (`membership_role_assignments` vazio) -> SOMENTE permissões básicas de membro
                               - Mantém `churches.verification_status` independente (QR não verifica igreja!)
                               - Grava trilha limpa em `security_audit_logs`
                               --> Direciona pessoa à experiência da Igreja!
```

### Fluxo 6B — Solicitação de Vínculo Sem Convite Autorizado (Aprovação Manual Mantida)
```
[Usuário autenticado via Busca Interna (E3) ou Página Pública Genérica (Google, sem convite)]
        |
        v
[Clica em "Solicitar Vínculo"]
        |
        v
[POST server-side -> RPC `request_church_membership(church_id)` em ROLE authenticated]
        |
        +--> `accepting_memberships = false` ou status prévio `'blocked'` -> Erro server-side
        +--> Sucesso -> Grava `church_memberships.status = 'pending'` (`membership_source = 'manual_request'`)
                     -> UI: "Solicitação enviada — aguardando aprovação manual da igreja"
                     -> Administrador da igreja decide manualmente (`decide_church_membership` no Painel da Igreja)
```

---

## Fluxo 7 — Pessoa Já Possui Vínculo Ativo com Uma ou Mais Igrejas (`ADR-002` + `Rev.1`)

```
[Usuário autenticado acessa Igreja B (já sendo membro `active` e/ou com cargo na Igreja A)]
        |
        v
[PostgreSQL/RLS valida em tempo real (sem confiar em claims antigos do JWT — ADR-002):]
        |
        +--> Cenário 7.1: Usuário JÁ tem vínculo `active` na Igreja B e escaneia QR/convite da própria Igreja B
        |       --> NÃO cria vínculo duplicado e NÃO rebaixa nem remove cargos que já possua na Igreja B
        |       --> Direciona diretamente à experiência da Igreja B
        |
        +--> Cenário 7.2: Usuário é `active` na Igreja A, ainda não tem vínculo na Igreja B e confirma convite/QR da Igreja B
        |       --> Sistema cria vínculo `active` básico na Igreja B registrando origem do convite
        |       --> Vínculo e eventuais cargos na Igreja A permanecem 100% INTACTOS (sem remoção/substituição)
        |       --> Contextos A e B permanecem isolados (troca explícita de `p_context_church_id`)
        |
        +--> Cenário 7.3: Vínculo do usuário na Igreja B possui histórico restritivo ou encerrado (`D2B-08` Alt. `8A`)
                --> Bloqueio IMEDIATO de operações protegidas na Igreja B (`403` via `ADR-002`)
                --> Se status for `'blocked'`, novo acesso via QR/convite ou solicitação manual é NEGADO no servidor
                --> Se status for `'removed_by_church'` ou `'rejected'`, exige reabilitação/nova avaliação manual (QR não reativa automaticamente)
                --> Se status for `'ended_by_user'`, permite retorno via convite autorizado válido mediante nova confirmação expressa e registro de origem
```
