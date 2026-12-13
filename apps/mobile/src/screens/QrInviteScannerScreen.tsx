// ============================================================================
// ARKA EX — Leitor de QR Code & Confirmação Expressa (ADR-002 Rev.1)
// Regras invioláveis:
//   - Aceita apenas https://arkaex.com.br/i/<uuid>#c=... ou arkaex://i/<uuid>#c=...
//   - Nunca grava #c= em cache/AsyncStorage/logs
//   - Abrir link apenas resolve em estado neutro; vínculo exige toque expresso
// ============================================================================

import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { CameraView, type BarcodeScanningResult } from 'expo-camera';
import type { ResolveInviteResponse } from '../../../../src/types/stage2b.ts';
import { parseExpoDeepLink } from '../core/deepLinkParser.ts';
import type { ArkaMobileClient } from '../core/mobileClient.ts';
import {
  getCameraPermissionState,
  requestCameraPermission,
  type NativePermissionState,
} from '../core/permissions.ts';
import {
  ActionButton,
  FieldInput,
  InlineMeta,
  ScreenHeader,
  SectionCard,
  StatusCallout,
} from '../components/UiPrimitives.tsx';
import { ARKA_COLORS, ARKA_RADII, ARKA_SPACING, ARKA_TYPOGRAPHY } from '../theme/tokens.ts';

export function QrInviteScannerScreen({
  client,
  isAuthenticated,
  initialDeepLink,
  onConsumeInitialDeepLink,
  onRequireAuth,
  onInviteAccepted,
  onOpenChurch,
}: {
  client: ArkaMobileClient;
  isAuthenticated: boolean;
  initialDeepLink: string | null;
  onConsumeInitialDeepLink: () => void;
  onRequireAuth: (churchContext?: { id: string; slug: string; name: string }) => void;
  onInviteAccepted: (churchId: string) => void;
  onOpenChurch: (slugOrId: string) => void;
}) {
  const [cameraPerm, setCameraPerm] = useState<NativePermissionState>('undetermined');
  const [manualUrl, setManualUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingQr, setPendingQr] = useState<{
    churchId: string;
    rawInviteCode: string;
    resolved: ResolveInviteResponse;
  } | null>(null);
  const [acceptedMessage, setAcceptedMessage] = useState<string | null>(null);

  useEffect(() => {
    void getCameraPermissionState().then(setCameraPerm);
  }, []);

  const processScannedLink = useCallback(
    async (rawInput: string) => {
      setError(null);
      setAcceptedMessage(null);
      const parsed = parseExpoDeepLink(rawInput);
      if (!parsed.valid) {
        const msgMap: Record<string, string> = {
          HTTP_DOWNGRADE_FORBIDDEN: 'Link inseguro rejeitado. Apenas HTTPS oficial é aceito.',
          UNAPPROVED_HOST_OR_ADMIN_SURFACE:
            'Domínio ou caminho não autorizado para QR Code institucional.',
          FORBIDDEN_QUERY_PARAM_SMUGGLING:
            'Link rejeitado: parâmetros não autorizados detectados na URL.',
          INVALID_INVITE_FRAGMENT: 'Código de convite ausente ou malformado no QR Code.',
        };
        setError(msgMap[parsed.reason] ?? 'QR Code ou link fora do padrão ARKA EX.');
        return;
      }

      if (parsed.routeKind === 'church_public_slug') {
        onOpenChurch(parsed.slug);
        return;
      }
      if (parsed.routeKind === 'invite_reference') {
        onOpenChurch(parsed.inviteRef);
        return;
      }

      setLoading(true);
      const resolved = await client.resolveInvite(parsed.churchId, parsed.rawInviteCode);
      setLoading(false);
      if (!resolved.ok || !resolved.data) {
        setError(resolved.message || resolved.error || 'Falha ao validar convite institucional.');
        return;
      }
      setPendingQr({
        churchId: parsed.churchId,
        rawInviteCode: parsed.rawInviteCode,
        resolved: resolved.data,
      });
    },
    [client, onOpenChurch],
  );

  useEffect(() => {
    if (initialDeepLink) {
      void processScannedLink(initialDeepLink);
      onConsumeInitialDeepLink();
    }
  }, [initialDeepLink, onConsumeInitialDeepLink, processScannedLink]);

  const handleRequestCamera = async () => {
    const next = await requestCameraPermission();
    setCameraPerm(next);
  };

  const handleExpressAccept = async () => {
    if (!pendingQr) return;
    if (!isAuthenticated) {
      onRequireAuth(
        pendingQr.resolved.church
          ? {
              id: pendingQr.churchId,
              slug: pendingQr.resolved.church.slug,
              name: pendingQr.resolved.church.name,
            }
          : undefined,
      );
      return;
    }
    setLoading(true);
    setError(null);
    const res = await client.acceptInviteExpress(
      pendingQr.churchId,
      pendingQr.rawInviteCode,
      true,
    );
    setLoading(false);
    if (!res.ok) {
      setError(res.message || res.error || 'Não foi possível confirmar o vínculo.');
      return;
    }
    const churchName = pendingQr.resolved.church?.name ?? 'Igreja';
    const joinedId = pendingQr.churchId;
    setPendingQr(null);
    setAcceptedMessage(`Vínculo básico ativado com ${churchName}.`);
    onInviteAccepted(joinedId);
  };

  return (
    <View style={styles.root}>
      <ScreenHeader kicker="Convite Oficial" title="Ler QR Code" />

      <ScrollView contentContainerStyle={styles.scroll}>
        {error ? <StatusCallout tone="danger" title="Link rejeitado" message={error} /> : null}
        {acceptedMessage ? (
          <StatusCallout tone="success" title="Vínculo confirmado" message={acceptedMessage} />
        ) : null}

        {pendingQr ? (
          <SectionCard>
            <Text style={styles.kicker}>Confirmação Expressa Obrigatória</Text>
            <Text style={styles.title}>
              {pendingQr.resolved.church?.name ?? 'Igreja Verificada'}
            </Text>
            <InlineMeta
              parts={[
                pendingQr.resolved.church?.denomination,
                pendingQr.resolved.church?.city && pendingQr.resolved.church?.stateUf
                  ? `${pendingQr.resolved.church.city} - ${pendingQr.resolved.church.stateUf}`
                  : pendingQr.resolved.church?.city,
              ]}
            />
            {pendingQr.resolved.state === 'ok_valid' ? (
              <>
                <StatusCallout
                  tone="info"
                  title="Nenhum cargo automático"
                  message="Ao confirmar, você entra como membro básico (sem cargos administrativos) e pode sair quando quiser."
                />
                <ActionButton
                  label={
                    isAuthenticated
                      ? 'Confirmar vínculo com esta igreja'
                      : 'Entrar para confirmar vínculo'
                  }
                  variant="primary"
                  loading={loading}
                  onPress={() => void handleExpressAccept()}
                />
              </>
            ) : (
              <StatusCallout
                tone="warning"
                title="Convite indisponível"
                message={`Estado atual do convite: ${pendingQr.resolved.state}.`}
              />
            )}
            <ActionButton
              label="Cancelar e ler outro QR"
              variant="outline"
              onPress={() => setPendingQr(null)}
            />
          </SectionCard>
        ) : (
          <>
            <SectionCard>
              <Text style={styles.cardTitle}>Câmera para QR Code da Igreja</Text>
              {cameraPerm === 'granted' ? (
                <View style={styles.cameraBox}>
                  <CameraView
                    style={styles.camera}
                    barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                    onBarcodeScanned={(event: BarcodeScanningResult) => {
                      if (!loading && event.data) {
                        void processScannedLink(event.data);
                      }
                    }}
                  />
                </View>
              ) : (
                <>
                  <Text style={styles.body}>
                    A câmera é usada apenas para ler QR Codes oficiais de igrejas no domínio https://arkaex.com.br.
                  </Text>
                  <ActionButton
                    label="Permitir acesso à câmera"
                    variant="secondary"
                    onPress={() => void handleRequestCamera()}
                  />
                </>
              )}
            </SectionCard>

            <SectionCard>
              <FieldInput
                label="Ou cole um link oficial de convite"
                value={manualUrl}
                onChangeText={setManualUrl}
                placeholder="https://arkaex.com.br/i/..."
                autoCapitalize="none"
              />
              <ActionButton
                label="Validar link institucional"
                variant="primary"
                loading={loading}
                onPress={() => void processScannedLink(manualUrl)}
              />
            </SectionCard>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ARKA_COLORS.canvas },
  scroll: { padding: ARKA_SPACING.md, gap: ARKA_SPACING.md, paddingBottom: ARKA_SPACING.xl },
  kicker: { ...ARKA_TYPOGRAPHY.kicker, fontSize: 10, color: ARKA_COLORS.bronze },
  title: { ...ARKA_TYPOGRAPHY.h1, color: ARKA_COLORS.ink },
  cardTitle: { ...ARKA_TYPOGRAPHY.h2, color: ARKA_COLORS.ink },
  body: { ...ARKA_TYPOGRAPHY.body, color: ARKA_COLORS.inkMuted },
  cameraBox: {
    height: 240,
    borderRadius: ARKA_RADII.card,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: ARKA_COLORS.borderStrong,
  },
  camera: {
    flex: 1,
  },
});
