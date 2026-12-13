# ARKA EX — Guia de Homologação e Geração de APK Android (Etapa 3)

**Objetivo:** Gerar e homologar uma versão instalável de desenvolvimento/prévia (`.apk` Android via Expo Application Services ou build local Android SDK) para validação em aparelho físico **antes de qualquer publicação em loja (Google Play / App Store)**.

> **Transparência do Ambiente Isolado:** Este workspace entrega a configuração nativa completa (`apps/mobile/index.ts`, `apps/mobile/app.config.ts`, `apps/mobile/package.json` com `expo-asset`, `apps/mobile/eas.json`, `babel.config.js`, `metro.config.js`, telas nativas e SDK), com **`npm --prefix apps/mobile run typecheck` integral (sem exclusão de telas)** e **bundle Android Hermes exportado com sucesso (`npx expo export --platform android`)**. Como o container isolado não possui `Android SDK`, `Java/Gradle`, `EAS CLI`, emulador nem repositório `.git`, **nenhum binário `.apk` foi compilado aqui** e as alterações desta rodada aguardam sincronização externa para o GitHub.

---

## 1. Perfis Configurados em `apps/mobile/eas.json`

| Perfil | Finalidade | Artefato | Publicação em Loja |
| :--- | :--- | :--- | :--- |
| **`development`** | Cliente de desenvolvimento Expo (`developmentClient: true`) | `.apk` interno Android | Não (distribuição interna) |
| **`preview`** | Versão instalável autônoma para homologação interna (`APK`) | `.apk` interno Android | Não (distribuição interna) |

Identificador configurado em `apps/mobile/app.config.ts`:
- **Package Android:** `br.com.arkaex.app`
- **Scheme:** `arkaex://`
- **App Links (Android):** `https://arkaex.com.br/igrejas/`, `https://arkaex.com.br/i/`, `https://arkaex.com.br/convite/`
- **Permissões declaradas:** `CAMERA` (leitura de QR Code, com `microphonePermission: false` e `recordAudioAndroid: false`) e `POST_NOTIFICATIONS` (notificações essenciais)

---

## 2. Como Gerar o `.apk` em Ambiente Externo Autorizado

### Opção A — EAS Build (Recomendada pela Expo)
```bash
cd apps/mobile
npm install
npx eas-cli login
npm run eas:build:android-apk
```
Para cliente de desenvolvimento com hot reload conectado a um túnel local:
```bash
npm run eas:build:android-dev
```

### Opção B — Build Local com Android SDK + Gradle
Requer JDK 17 e Android SDK (`ANDROID_HOME`) configurados:
```bash
cd apps/mobile
npm install
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease
```
O arquivo gerado ficará em `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`.

---

## 3. Roteiro Obrigatório de Homologação em Aparelho Android

Antes de considerar a Etapa 3 homologada para loja, validar ponto a ponto no celular físico instalado com o `.apk`:

1. **Explorar e Visitante:** busca com `Tudo`, `Igrejas`, `Músicas` e `Pregações` retorna apenas igrejas `verified` e artistas ativos, sem contagem numérica de seguidores/membros (`ADR-004`) e sem filtro `Orações` (`OBS-20`).
2. **Autenticação e `OBS-38`:** cadastro por e-mail, login por e-mail, recuperação de senha e entrada Google OAuth PKCE via Supabase GoTrue convergem 1:1 para a conta única e retornam token com `capability = 'mobile'`.
3. **Leitura de QR Code (`https://arkaex.com.br/i/<uuid>#c=<code>`):**
   - Ler QR pela câmera e validar permissão Android `CAMERA`.
   - Conferir que abrir o link **não cria vínculo automático**.
   - Tocar em **"Confirmar vínculo com esta igreja"** e verificar ativação como membro básico (sem cargos).
   - Confirmar rejeição de links `http://`, `admin.arkaex.com.br` e query params manipulados (`?role=`, `?skipConfirm=1`).
4. **Minha Igreja & Oração (`OBS-03` + `ADR-002`):**
   - Alternar igreja ativa e enviar pedido de oração (`authorized_team`, `pastoral_only`, `own_records`).
   - Revogar vínculo pelo painel e confirmar bloqueio imediato no próximo toque no aparelho (`403`).
   - Testar saída limpa da igreja (`ended_by_user`).
5. **Meu Espaço Artístico (`OBS-10`):** cadastrar vitrine e portfólio não-vídeo e enviar qualificação manual sem alteração de `operational_tier`.
6. **Segurança, Notificações & LGPD (`ADR-003` + `OBS-24`):** bloquear/desbloquear conta, registrar denúncia não-vídeo, testar opt-out de notificação e encerrar conta de teste confirmando `ENCERRAR` e limpeza da sessão local (`expo-secure-store` + cache em memória).
