# Fluxogramas dos Caminhos de Entrada por Igreja — Etapa 2B

**Referência:** [`00-ESPECIFICACAO-ETAPA-2B.md`](./00-ESPECIFICACAO-ETAPA-2B.md) · `ADR-001 Rev.1` · `ADR-002` · `OBS-02` · `OBS-26` · `OBS-38`  
**Regra Inviolável (`[Decisão Consolidada]`):** O QR Code e o redirecionamento pós-autenticação **exclusivamente identificam e levam à igreja correspondente**; **NUNCA** criam vínculo automático, **NUNCA** aprovam vínculo automaticamente e **NUNCA** concedem cargo ou permissão.

---

## Fluxo 1 — Pessoa Chega pelo Google (Descoberta Orgânica)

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
        +--> Igreja elegível (conforme decisão D2B-02)
                --> HTTP 200: Exibe Identidade Visual, Bio, Horários, Contatos Públicos, Avisos (não-vídeo)
                |
                +--> Visitante quer apenas consultar informações -> Fim (zero registro no banco)
                +--> Visitante instala PWA (se suportado pelo navegador)
                +--> Visitante clica em "Seguir", "Solicitar Vínculo" ou "Entrar"
                        --> Redireciona para /entrar?origin=<slug> (Fluxos 3, 4 e 5)
```

---

## Fluxo 2 — Pessoa Chega pelo QR Code da Igreja

```
[Pessoa escaneia QR Code oficial da Igreja (banner, telão, folder ou compartilhamento)]
        |
        v
[URL codificada no QR: https://<dominio>/i/<church_uuid> (proposta anti-quebra D2B-04)]
        |
        +--> Se App Expo (Etapa 3) estiver instalado e Universal/App Link associado:
        |       --> Abre App Expo nativo direto na vitrine da igreja (<church_uuid>)
        |       --> Respeita autenticação / vínculo / aprovação manual no App
        |
        +--> Se App Expo NÃO estiver instalado (ou no navegador):
                --> Servidor valida <church_uuid>:
                      - Inexistente / deleted_at IS NOT NULL / rejeitada -> Tela neutra indisponível (404)
                      - Válida -> Redirect 302 para /igrejas/<slug-atual>?src=qr
                                       |
                                       v
                         [Página Pública Web/PWA da Igreja]
                         - Banner discreto: "Você acessou esta igreja por QR Code"
                         - Botões: "Entrar / Criar conta" | "Instalar PWA" | "Abrir no App" (Etapa 3)
                         - ZERO vínculo automático criado!
```

---

## Fluxo 3 — Pessoa Já Possui Conta (Login Preservando Origem)

```
[Página da Igreja (/igrejas/<slug>) -> clica "Entrar"]
        |
        v
[GET /entrar?origin=<slug>&nextAction=<seguir|vincular>]
        |
        v
[Servidor valida se `origin` corresponde a igreja válida (anti-Open-Redirect)]
        |
        v
[Pessoa autentica via E-mail+Senha ou Google OAuth (Supabase Auth — 1:1 accounts.person_ref)]
        |
        +--> Falha de credenciais / conta Google sem senha paralela (OBS-38)
        |       --> Rate Limit (429 se abuso) / mensagem segura sem enumeração
        |
        +--> Autenticação bem-sucedida (sessão web_consumer emitida)
                --> Segue para o Fluxo 5 (Retorno à Igreja de Origem)
```

---

## Fluxo 4 — Pessoa Ainda Precisa Criar Uma Conta (Cadastro Preservando Origem)

```
[Página da Igreja (/igrejas/<slug>) -> clica "Criar conta"]
        |
        v
[GET /cadastro?origin=<slug>&nextAction=<seguir|vincular>]
        |
        v
[Armazena `origin_church=<slug>` validado em estado de fluxo (state/cookie HttpOnly seguro)]
        |
        +--> Via E-mail + Senha:
        |       1. Cria auth.users + dispara e-mail de verificação com link preservando `origin=<slug>`
        |       2. Usuário confirma e-mail -> trigger/sync cria public.accounts (1:1 person_ref)
        |       3. Sessão web_consumer ativada -> segue para Fluxo 5
        |
        +--> Via Continuar com Google:
                1. OAuth state criptografado/assinado preserva `origin=<slug>`
                2. Callback Google valida identidade verificada -> converge 1:1 para accounts.person_ref
                3. Sessão web_consumer ativada -> segue para Fluxo 5
```

---

## Fluxo 5 — Pessoa Conclui Login e Retorna à Igreja de Origem

```
[Callback de Autenticação concluído com sessão válida (`web_consumer`)]
        |
        v
[Servidor lê `origin` preservado]
        |
        +--> `origin` ausente, inválido ou de igreja removida
        |       --> Redireciona com segurança para entrada padrão neutra (NUNCA para URL externa!)
        |
        +--> `origin` válido (igreja ativa existente)
                --> Redireciona para /igrejas/<slug-validado>
                |
                v
        [Backend consulta em tempo real PostgreSQL/RLS estado da pessoa naquela igreja:]
          • Já segue? (boolean individual — ZERO contagem pública ADR-004)
          • Status atual em `church_memberships`? (none | pending | active | rejected | removed | blocked)
                |
                +--> Sem vínculo -> Exibe ação explícita "Solicitar Vínculo" (Fluxo 6)
                +--> Vínculo active -> Carrega contexto da igreja (Fluxo 7)
```

---

## Fluxo 6 — Pessoa Solicita Vínculo Institucional e Aguarda Aprovação Manual

```
[Usuário autenticado na página da Igreja (/igrejas/<slug>)]
        |
        v
[Verifica status atual da igreja: `accepting_memberships`]
        |
        +--> `accepting_memberships = false`
        |       --> UI informa que a igreja não está recebendo novas solicitações no momento
        |
        +--> `accepting_memberships = true` e usuário clica explicitamente em "Solicitar Vínculo"
                |
                v
        [POST server-side -> RPC `request_church_membership(church_id)` em ROLE authenticated]
                |
                +--> Bloqueado (ex.: status anterior 'blocked') -> Erro server-side sem criar vínculo
                |
                +--> Sucesso -> Grava `church_memberships.status = 'pending'`
                             -> UI exibe: "Solicitação enviada — aguardando aprovação manual da igreja"
                             -> (Futuro / Painel Igreja Etapa 2): Administrador aprova ou recusa manualmente (`decide_church_membership`)
                             -> Quando decidida, gera notificação essencial (`essential_notifications`)
```

---

## Fluxo 7 — Pessoa Já Possui Vínculo Ativo com Uma ou Mais Igrejas (`ADR-002`)

```
[Usuário autenticado acessa /igrejas/<slug-B> (por Google, QR Code ou troca de contexto)]
        |
        v
[PostgreSQL/RLS valida em tempo real (sem confiar em claims antigos do JWT — ADR-002):]
        |
        +--> Vínculo com Igreja B foi REVOGADO / ENCERRADO / BLOQUEADO recentemente
        |       --> Bloqueio IMEDIATO de operações protegidas da Igreja B (`403`)
        |       --> Usuário vê apenas dados públicos da Igreja B (ou estado real do vínculo)
        |
        +--> Usuário possui vínculo `active` na Igreja A e NÃO tem na Igreja B
        |       --> Pode apenas seguir / solicitar vínculo na Igreja B (Fluxo 6)
        |       --> ZERO exposição de pedidos de oração ou dados internos da Igreja A dentro da tela B
        |
        +--> Usuário possui vínculo `active` na Igreja B (além de opcionalmente na Igreja A)
                --> Usuário seleciona explicitamente contexto `p_context_church_id = Igreja B`
                --> Operações institucionais (ex.: se D2B-03 habilitar Pedido de Oração no PWA, ou no App Expo E3)
                    validam `has_active_church_membership(Igreja B)` + `authorize_14_links(..., Igreja B, ...)`
                    isolando 100% os dados da Igreja A e da Igreja B
```
