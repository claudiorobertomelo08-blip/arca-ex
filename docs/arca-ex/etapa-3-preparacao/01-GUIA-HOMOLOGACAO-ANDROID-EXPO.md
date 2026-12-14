# ARKA EX — Guia de Geração do Primeiro APK e Homologação Android (Etapa 3)

**Objetivo:** Gerar o primeiro `.apk` interno de homologação do ARKA EX via **EAS Build (`preview`)** e validar o aplicativo em aparelho Android físico **antes de qualquer publicação na Google Play ou App Store**.

**Base Sincronizada no GitHub:** Commit **`1919410bbd9f39c73b89dfaf28fb9e843b7c6870`** (hardening de proxy/CSRF + preparação Expo/EAS sincronizados), preservando o histórico **`5ca747394a3587bb6c9d445047eec62ed74a460b`**, **`ff08d004e1b4249db632c99151216eb75bf695b8`**, **`0a42a433453ace0c4ee68798e588fe85aaad1e76`** e Etapa 2B **`ac6bbdbd89e5b1d9e8c5a47cefe91d02763bb7d2`**.
**Origem Canônica Temporária Preservada:** **`https://arkaex.com.br`**

> **Estado Real deste Ambiente (Verificação EAS / APK):** O projeto Expo SDK 52 está pronto para `EAS Build` no perfil `preview` (`apps/mobile/index.ts`, `app.config.ts`, `eas.json`, `package.json`, `babel.config.js`, `metro.config.js`, `npm --prefix apps/mobile run typecheck` aprovado e bundle Android Hermes `.hbc` compilado com sucesso via `expo export --platform android`). Porém, **este container não possui `EAS CLI` instalado (`eas: not found`), não possui sessão autenticada na Expo (`EXPO_TOKEN` ausente e `~/.expo` sem login) e não possui `.git`/`gh`**. Por isso, **nenhum `.apk` foi gerado ou concluído aqui**, sendo necessário que o fundador realize o login direto na Expo em seu ambiente autorizado (sem compartilhar senha ou token) após sincronizar esta rodada no GitHub.

---

## 1. Prontidão Técnica Verificada para o APK Android

- **Identificador Android:** `br.com.arkaex.app` (`version`: `1.0.0`, `versionCode`: `1`, `newArchEnabled`: `true`)
- **Perfil Interno de Homologação (`apps/mobile/eas.json`):**
  - `preview`: `distribution: "internal"`, `android.buildType: "apk"`, `EXPO_PUBLIC_ARKA_ORIGIN: "https://arkaex.com.br"`, `cli.appVersionSource: "local"` (sem publicação em lojas).
  - `development`: `developmentClient: true`, `distribution: "internal"`, `android.buildType: "apk"`.
- **Permissões Android Declaradas (`app.config.ts`):**
  - `CAMERA` (leitura de QR Code, com `microphonePermission: false` e `recordAudioAndroid: false` — zero permissão desnecessária de microfone)
  - `POST_NOTIFICATIONS` (notificações essenciais)
- **App Links & Deep Links (`arkaex.com.br` + `arkaex://`):**
  - `intentFilters` com `autoVerify: true` em `https://arkaex.com.br` para `/igrejas/`, `/i/` e `/convite/`
  - Bloqueio estrito de `http://`, `admin.arkaex.com.br` e query params manipulados
- **Bundle JavaScript / Hermes Android:** compilado localmente em bytecode Hermes (`.hbc`) sem erros com todas as 9 telas e dependências nativas.

---

## 2. Passo a Passo para o Fundador Gerar o APK no Expo (Sem Guardar Senhas no Projeto)

Execute os passos abaixo em sua máquina local ou ambiente autorizado **após sincronizar o repositório com o GitHub** (nunca salve senha, token ou chave de acesso Expo dentro do código):

1. **Instalar dependências do aplicativo mobile:**
   ```bash
   cd apps/mobile
   npm ci
   ```
2. **Conferir integridade da configuração Expo:**
   ```bash
   npx expo config --type public
   npm run typecheck
   ```
3. **Autenticar na sua conta Expo/EAS diretamente no terminal:**
   ```bash
   npx eas-cli login
   ```
   *(Se o projeto ainda não tiver sido vinculado ao seu projeto no dashboard da Expo, execute uma única vez `npx eas-cli init` dentro de `apps/mobile` e confirme o vínculo.)*
4. **Disparar a compilação interna do primeiro APK de homologação (sem enviar para loja):**
   ```bash
   npm run eas:build:android-apk
   ```
   *(Esse script executa `eas build --platform android --profile preview`. Na primeira execução, a Expo perguntará se pode gerar e gerenciar o Keystore Android automaticamente na nuvem EAS — confirme **Sim/Yes**.)*
5. **Baixar e instalar no celular Android:**
   - Ao concluir o build na nuvem EAS, abra o link exibido no terminal (ou leia o QR Code da página da Expo pelo próprio celular Android).
   - Autorize a instalação do `.apk` interno no aparelho (`Instalar apps desconhecidos` apenas para esse arquivo de homologação).

*(Opcional para desenvolvedores usando SDK local Android + JDK 17: `npx expo prebuild --platform android && cd android && ./gradlew assembleRelease` gera o `.apk` em `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`.)*

---

## 3. Roteiro Prático de Homologação no Celular (Checklist Obrigatório)

Antes de liberar qualquer envio futuro para loja, teste todos os fluxos abaixo diretamente no aparelho com o `.apk` instalado:

1. **Abertura, Sessão Segura & Navegação:**
   - Abrir o app (`br.com.arkaex.app`) como visitante e navegar entre as abas sem erros ou travamentos.
   - Confirmar preservação da sessão ao fechar e reabrir o app (`expo-secure-store`) e limpeza total ao sair (`Logout`).
2. **Explorar e Páginas Públicas (`OBS-20` + `ADR-004`):**
   - Buscar igrejas e artistas com os filtros `Tudo`, `Igrejas`, `Músicas` e `Pregações`.
   - Conferir que não existe filtro `Orações` nem exibição de contagens públicas numéricas de seguidores/membros.
   - Abrir a página pública da igreja (horários, contatos e links) e a vitrine pública de artista (somente portfólio não-vídeo).
3. **Cadastro, Login, Google e Recuperação (`OBS-38`):**
   - Testar cadastro por e-mail, login por e-mail, recuperação de senha e entrada via Google no ambiente configurado.
4. **Câmera QR, Deep Link e Confirmação Expressa (`https://arkaex.com.br`):**
   - Abrir o leitor de QR Code e confirmar solicitação da permissão **apenas de câmera** (sem microfone).
   - Ler QR Code válido `https://arkaex.com.br/i/<id>#c=<codigo>` e confirmar que **abrir o link não vincula automaticamente**.
   - Tocar em **"Confirmar vínculo com esta igreja"** e verificar ingresso como membro básico (sem cargos administrativos).
   - Testar toque direto em link `https://arkaex.com.br/i/...` ou `https://arkaex.com.br/igrejas/...` fora do app para validar a abertura pelo Android.
5. **Minha Igreja, Contexto Real-Time e Oração (`ADR-002` + `OBS-03`):**
   - Alternar entre igrejas vinculadas em **Minha Igreja**.
   - Enviar pedido de oração escolhendo privacidade (`authorized_team`, `pastoral_only`, `own_records`).
   - Revogar o vínculo da conta teste no painel e confirmar bloqueio imediato no próximo toque no celular.
   - Testar saída voluntária limpa de uma igreja.
6. **Gestão da Igreja (14 Elos) e Painel de QR Code:**
   - Com conta gestora autorizada nos 14 elos, editar dados públicos, consultar solicitações/membros, pausar, retomar, rotacionar e compartilhar QR Code (observando origem `https://arkaex.com.br`) e responder pedidos de oração.
7. **Meu Espaço Artístico (`OBS-10`):**
   - Cadastrar/editar vitrine artística e adicionar/remover item de portfólio não-vídeo; confirmar ausência de opção de vídeo e de autopromoção de selo/nível.
8. **Notificações, Bloqueio, Denúncias e Encerramento LGPD (`ADR-003` + `OBS-24`):**
   - Testar permissão `POST_NOTIFICATIONS` (Android 13+), leitura e opt-out na central de notificações.
   - Testar bloqueio/desbloqueio de usuário, envio de denúncia não-vídeo e encerramento definitivo de conta teste (`ENCERRAR`), confirmando retorno ao estado desconectado.
