// ============================================================================
// ARKA EX — Aplicativo Nativo Expo (Etapa 3)
// Orquestração de sessão persistente segura, Universal/App Links (arkaex.com.br),
// navegação por abas e pilhas institucionais pré-mídia.
// ============================================================================

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import type { NonVideoModerationTargetType } from '../../src/types/stage3.ts';
import { BottomTabBar, type MobileTabId } from './src/components/BottomTabBar.tsx';
import { LoadingState } from './src/components/UiPrimitives.tsx';
import { parseExpoDeepLink } from './src/core/deepLinkParser.ts';
import { ArkaMobileClient } from './src/core/mobileClient.ts';
import {
  clearPersistedSession,
  loadPersistedSession,
  savePersistedActiveChurch,
  savePersistedSession,
} from './src/core/sessionStorage.ts';
import { ArtistPublicDetailScreen } from './src/screens/ArtistPublicDetailScreen.tsx';
import { ArtistSpaceScreen } from './src/screens/ArtistSpaceScreen.tsx';
import { AuthFlowScreen } from './src/screens/AuthFlowScreen.tsx';
import { ChurchManagementScreen } from './src/screens/ChurchManagementScreen.tsx';
import { ChurchPublicDetailScreen } from './src/screens/ChurchPublicDetailScreen.tsx';
import { MyAccountAndSafetyScreen } from './src/screens/MyAccountAndSafetyScreen.tsx';
import { MyChurchHubScreen } from './src/screens/MyChurchHubScreen.tsx';
import { QrInviteScannerScreen } from './src/screens/QrInviteScannerScreen.tsx';
import { SearchExploreScreen } from './src/screens/SearchExploreScreen.tsx';
import { ARKA_COLORS } from './src/theme/tokens.ts';

type OverlayRoute =
  | { kind: 'church_detail'; slugOrId: string }
  | { kind: 'artist_detail'; artistId: string }
  | { kind: 'auth'; pendingChurchOrigin?: { id: string; slug: string; name: string } | null }
  | { kind: 'church_management'; churchId: string; churchName: string }
  | { kind: 'artist_space' };

function resolveApiBaseOrigin(): string {
  const fromEnv = process.env.EXPO_PUBLIC_ARKA_ORIGIN;
  if (fromEnv && /^https:\/\/[a-z0-9.-]+$/i.test(fromEnv)) {
    return fromEnv;
  }
  const extraOrigin = Constants.expoConfig?.extra?.apiBaseOrigin;
  if (typeof extraOrigin === 'string' && extraOrigin.startsWith('https://')) {
    return extraOrigin;
  }
  return 'https://arkaex.com.br';
}

export default function App() {
  const client = useMemo(
    () => new ArkaMobileClient({ baseOrigin: resolveApiBaseOrigin() }),
    [],
  );

  const [booting, setBooting] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [activeTab, setActiveTab] = useState<MobileTabId>('explore');
  const [overlay, setOverlay] = useState<OverlayRoute | null>(null);
  const [pendingDeepLink, setPendingDeepLink] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [prefillReportTarget, setPrefillReportTarget] = useState<{
    targetType: NonVideoModerationTargetType;
    targetId: string;
    reportedAuthorAccountId?: string;
    label: string;
  } | null>(null);

  const handleIncomingUrl = useCallback((url: string | null) => {
    if (!url) return;
    const parsed = parseExpoDeepLink(url);
    if (!parsed.valid) return;
    if (parsed.routeKind === 'church_invite_qr') {
      setOverlay(null);
      setActiveTab('qr_scan');
      setPendingDeepLink(url);
      return;
    }
    if (parsed.routeKind === 'church_public_slug') {
      setOverlay({ kind: 'church_detail', slugOrId: parsed.slug });
      return;
    }
    if (parsed.routeKind === 'invite_reference') {
      setOverlay({ kind: 'church_detail', slugOrId: parsed.inviteRef });
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    async function bootstrap() {
      const saved = await loadPersistedSession();
      if (saved?.accessToken) {
        client.setSession(saved.accessToken, saved.activeChurchId);
        const sessionCheck = await client.getConsumerSession();
        if (mounted) {
          if (sessionCheck.ok && sessionCheck.data?.authenticated) {
            setIsAuthenticated(true);
          } else {
            client.logout();
            await clearPersistedSession();
            setIsAuthenticated(false);
          }
        }
      }
      const initialUrl = await Linking.getInitialURL().catch(() => null);
      if (mounted && initialUrl) {
        handleIncomingUrl(initialUrl);
      }
      if (mounted) setBooting(false);
    }
    void bootstrap();

    const sub = Linking.addEventListener('url', ({ url }) => handleIncomingUrl(url));
    return () => {
      mounted = false;
      sub.remove();
    };
  }, [client, handleIncomingUrl]);

  const handleAuthenticated = async (accessToken: string) => {
    client.setSession(accessToken, client.getActiveChurchContext());
    await savePersistedSession(accessToken, client.getActiveChurchContext());
    setIsAuthenticated(true);
    setOverlay(null);
    setRefreshKey((k) => k + 1);
  };

  const handleLogout = async () => {
    client.logout();
    await clearPersistedSession();
    setIsAuthenticated(false);
    setOverlay(null);
    setActiveTab('explore');
    setRefreshKey((k) => k + 1);
  };

  const handleActiveChurchChange = useCallback(
    (churchId: string | null) => {
      client.setActiveChurchContext(churchId);
      void savePersistedActiveChurch(churchId);
    },
    [client],
  );

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
        <StatusBar style="dark" backgroundColor={ARKA_COLORS.surface} />
        {booting ? (
          <View style={styles.bootWrap}>
            <LoadingState label="Iniciando ARKA EX..." />
          </View>
        ) : overlay ? (
          overlay.kind === 'church_detail' ? (
            <ChurchPublicDetailScreen
              client={client}
              slugOrId={overlay.slugOrId}
              isAuthenticated={isAuthenticated}
              onBack={() => setOverlay(null)}
              onRequireAuth={(churchOrigin) =>
                setOverlay({ kind: 'auth', pendingChurchOrigin: churchOrigin ?? null })
              }
              onOpenSafetyReport={(target) => {
                setPrefillReportTarget(target);
                setOverlay(null);
                setActiveTab('account');
              }}
              onRefreshHub={() => setRefreshKey((k) => k + 1)}
            />
          ) : overlay.kind === 'artist_detail' ? (
            <ArtistPublicDetailScreen
              client={client}
              artistId={overlay.artistId}
              isAuthenticated={isAuthenticated}
              onBack={() => setOverlay(null)}
              onRequireAuth={() => setOverlay({ kind: 'auth' })}
              onOpenSafetyReport={(target) => {
                setPrefillReportTarget(target);
                setOverlay(null);
                setActiveTab('account');
              }}
            />
          ) : overlay.kind === 'auth' ? (
            <AuthFlowScreen
              client={client}
              pendingChurchOrigin={overlay.pendingChurchOrigin}
              onBack={() => setOverlay(null)}
              onAuthenticated={(token) => void handleAuthenticated(token)}
            />
          ) : overlay.kind === 'church_management' ? (
            <ChurchManagementScreen
              client={client}
              churchId={overlay.churchId}
              churchName={overlay.churchName}
              onBack={() => {
                setOverlay(null);
                setRefreshKey((k) => k + 1);
              }}
            />
          ) : (
            <ArtistSpaceScreen client={client} onBack={() => setOverlay(null)} />
          )
        ) : (
          <View style={styles.tabBody}>
            {activeTab === 'explore' ? (
              <SearchExploreScreen
                client={client}
                isAuthenticated={isAuthenticated}
                onOpenChurch={(slugOrId) => setOverlay({ kind: 'church_detail', slugOrId })}
                onOpenArtist={(artistId) => setOverlay({ kind: 'artist_detail', artistId })}
                onOpenAuth={() => setOverlay({ kind: 'auth' })}
              />
            ) : activeTab === 'my_church' ? (
              <MyChurchHubScreen
                client={client}
                isAuthenticated={isAuthenticated}
                refreshKey={refreshKey}
                onRequireAuth={() => setOverlay({ kind: 'auth' })}
                onOpenExplore={() => setActiveTab('explore')}
                onOpenScanner={() => setActiveTab('qr_scan')}
                onOpenChurchDetail={(slugOrId) => setOverlay({ kind: 'church_detail', slugOrId })}
                onOpenManagement={(churchId, churchName) =>
                  setOverlay({ kind: 'church_management', churchId, churchName })
                }
                onActiveChurchChange={handleActiveChurchChange}
              />
            ) : activeTab === 'qr_scan' ? (
              <QrInviteScannerScreen
                client={client}
                isAuthenticated={isAuthenticated}
                initialDeepLink={pendingDeepLink}
                onConsumeInitialDeepLink={() => setPendingDeepLink(null)}
                onRequireAuth={(churchOrigin) =>
                  setOverlay({ kind: 'auth', pendingChurchOrigin: churchOrigin ?? null })
                }
                onInviteAccepted={(churchId) => {
                  handleActiveChurchChange(churchId);
                  setRefreshKey((k) => k + 1);
                  setActiveTab('my_church');
                }}
                onOpenChurch={(slugOrId) => setOverlay({ kind: 'church_detail', slugOrId })}
              />
            ) : (
              <MyAccountAndSafetyScreen
                client={client}
                isAuthenticated={isAuthenticated}
                prefillReportTarget={prefillReportTarget}
                onClearPrefillReport={() => setPrefillReportTarget(null)}
                onRequireAuth={() => setOverlay({ kind: 'auth' })}
                onOpenArtistSpace={() => setOverlay({ kind: 'artist_space' })}
                onLoggedOut={() => void handleLogout()}
              />
            )}
            <BottomTabBar activeTab={activeTab} onSelectTab={setActiveTab} />
          </View>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: ARKA_COLORS.canvas,
  },
  bootWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  tabBody: {
    flex: 1,
  },
});
