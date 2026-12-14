// ============================================================================
// ARKA EX — Expo Mobile App Configuration Blueprint (Etapa 3 Isolated)
// Enforces:
//   - Native React Native / Expo app (ADR-001 Rev.1 — zero WebView replacement)
//   - Universal Links (iOS) & App Links (Android) bound ONLY to arkaex.com.br
//   - Explicitly excludes admin.*, /admin/*, /soberano/*, /api/* paths
//   - Zero billing, VAST ads, @google/genai, or Bunny Stream video modules
// ============================================================================

export const EXPO_CANONICAL_PUBLIC_HOST = 'arkaex.com.br';
export const EXPO_CANONICAL_PUBLIC_ORIGIN = `https://${EXPO_CANONICAL_PUBLIC_HOST}`;
export const EXPO_CUSTOM_SCHEME = 'arkaex';

export interface ExpoAppConfigBlueprint {
  name: string;
  slug: string;
  scheme: string;
  version: string;
  orientation: 'portrait';
  newArchEnabled: boolean;
  platforms: readonly ['ios', 'android'];
  plugins: ReadonlyArray<string | readonly [string, Record<string, string | boolean>]>;
  ios: {
    supportsTablet: boolean;
    bundleIdentifier: string;
    buildNumber: string;
    associatedDomains: readonly string[];
  };
  android: {
    package: string;
    versionCode: number;
    permissions: readonly string[];
    intentFilters: ReadonlyArray<{
      action: 'VIEW';
      autoVerify: true;
      data: ReadonlyArray<{
        scheme: 'https';
        host: string;
        pathPrefix: string;
      }>;
      category: readonly ['BROWSABLE', 'DEFAULT'];
    }>;
  };
  extra: {
    stage: 'stage3_isolated_foundation';
    canonicalPublicOrigin: string;
    apiBaseOrigin: string;
    videoModulesEnabled: false;
    financialModulesEnabled: false;
    adSdkEnabled: false;
  };
}

export const expoAppConfig: ExpoAppConfigBlueprint = {
  name: 'ARKA EX',
  slug: 'arka-ex',
  scheme: EXPO_CUSTOM_SCHEME,
  version: '1.0.0',
  orientation: 'portrait',
  newArchEnabled: true,
  platforms: ['ios', 'android'],
  plugins: [
    [
      'expo-camera',
      {
        cameraPermission:
          'Permitir que o ARKA EX use a câmera para ler QR Codes oficiais de igrejas.',
        microphonePermission: false,
        recordAudioAndroid: false,
      },
    ],
    'expo-notifications',
    'expo-secure-store',
  ],
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'br.com.arkaex.app',
    buildNumber: '1',
    associatedDomains: [`applinks:${EXPO_CANONICAL_PUBLIC_HOST}`],
  },
  android: {
    package: 'br.com.arkaex.app',
    versionCode: 1,
    permissions: ['CAMERA', 'POST_NOTIFICATIONS'],
    intentFilters: [
      {
        action: 'VIEW',
        autoVerify: true,
        category: ['BROWSABLE', 'DEFAULT'],
        data: [
          { scheme: 'https', host: EXPO_CANONICAL_PUBLIC_HOST, pathPrefix: '/igrejas/' },
          { scheme: 'https', host: EXPO_CANONICAL_PUBLIC_HOST, pathPrefix: '/i/' },
          { scheme: 'https', host: EXPO_CANONICAL_PUBLIC_HOST, pathPrefix: '/convite/' },
        ],
      },
    ],
  },
  extra: {
    stage: 'stage3_isolated_foundation',
    canonicalPublicOrigin: EXPO_CANONICAL_PUBLIC_ORIGIN,
    apiBaseOrigin: EXPO_CANONICAL_PUBLIC_ORIGIN,
    videoModulesEnabled: false,
    financialModulesEnabled: false,
    adSdkEnabled: false,
  },
};

export default expoAppConfig;

