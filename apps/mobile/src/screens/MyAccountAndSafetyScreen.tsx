// ============================================================================
// ARKA EX — Minha Conta, Notificações Essenciais, Segurança (ADR-003) & LGPD
// Perfil opcional, opt-out de notificações, bloqueios pessoais, denúncias
// não-vídeo sem auto-remoção e encerramento LGPD de conta (OBS-24).
// ============================================================================

import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type {
  NonVideoModerationTargetType,
  Stage3AccountProfileDto,
  Stage3ModerationReportDto,
  Stage3NotificationDto,
  Stage3UserBlockDto,
} from '../../../../src/types/stage3.ts';
import type { ArkaMobileClient } from '../core/mobileClient.ts';
import {
  getNotificationPermissionState,
  requestNotificationPermission,
  type NativePermissionState,
} from '../core/permissions.ts';
import {
  ActionButton,
  EmptyState,
  FieldInput,
  InlineMeta,
  LoadingState,
  ScreenHeader,
  SectionCard,
  SegmentedTabs,
  StatusCallout,
} from '../components/UiPrimitives.tsx';
import { ARKA_COLORS, ARKA_SPACING, ARKA_TYPOGRAPHY } from '../theme/tokens.ts';

type AccountSection = 'profile' | 'notifications' | 'safety';

export function MyAccountAndSafetyScreen({
  client,
  isAuthenticated,
  prefillReportTarget,
  onClearPrefillReport,
  onRequireAuth,
  onOpenArtistSpace,
  onLoggedOut,
}: {
  client: ArkaMobileClient;
  isAuthenticated: boolean;
  prefillReportTarget: {
    targetType: NonVideoModerationTargetType;
    targetId: string;
    reportedAuthorAccountId?: string;
    label: string;
  } | null;
  onClearPrefillReport: () => void;
  onRequireAuth: () => void;
  onOpenArtistSpace: () => void;
  onLoggedOut: () => void;
}) {
  const [section, setSection] = useState<AccountSection>(prefillReportTarget ? 'safety' : 'profile');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'info' | 'success' | 'danger'; text: string } | null>(
    null,
  );

  const [profile, setProfile] = useState<Stage3AccountProfileDto | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [closeConfirm, setCloseConfirm] = useState('');

  const [notifPerm, setNotifPerm] = useState<NativePermissionState>('undetermined');
  const [notifications, setNotifications] = useState<Stage3NotificationDto[]>([]);
  const [blocks, setBlocks] = useState<Stage3UserBlockDto[]>([]);
  const [reports, setReports] = useState<Stage3ModerationReportDto[]>([]);

  const [reportReason, setReportReason] = useState('');
  const [reportDetails, setReportDetails] = useState('');

  useEffect(() => {
    if (prefillReportTarget) {
      setSection('safety');
    }
  }, [prefillReportTarget]);

  const loadAccountData = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    const [profRes, notifRes, blockRes, repRes, perm] = await Promise.all([
      client.getAccountProfile(),
      client.listEssentialNotifications(),
      client.listUserBlocks(),
      client.listOwnModerationReports(),
      getNotificationPermissionState(),
    ]);
    setLoading(false);
    setNotifPerm(perm);
    if (profRes.ok && profRes.data) {
      setProfile(profRes.data.profile);
      setDisplayName(profRes.data.profile.displayName);
      setBio(profRes.data.profile.bio ?? '');
    }
    if (notifRes.ok && notifRes.data) setNotifications(notifRes.data.notifications);
    if (blockRes.ok && blockRes.data) setBlocks(blockRes.data.blocks);
    if (repRes.ok && repRes.data) setReports(repRes.data.reports);
  }, [client, isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) {
      void loadAccountData();
    } else {
      setProfile(null);
      setNotifications([]);
      setBlocks([]);
      setReports([]);
    }
  }, [isAuthenticated, loadAccountData]);

  if (!isAuthenticated) {
    return (
      <View style={styles.root}>
        <ScreenHeader kicker="Conta Única" title="Minha Conta" />
        <ScrollView contentContainerStyle={styles.scroll}>
          <EmptyState
            title="Você está no modo visitante"
            description="Entre ou crie sua conta única para gerenciar seu perfil, Meu Espaço Artístico, notificações essenciais e ferramentas de segurança."
            actionLabel="Entrar ou cadastrar"
            onAction={onRequireAuth}
          />
        </ScrollView>
      </View>
    );
  }

  const handleSaveProfile = async () => {
    setSubmitting(true);
    const res = await client.updateAccountProfile({ displayName, bio });
    setSubmitting(false);
    if (!res.ok || !res.data) {
      setFeedback({ tone: 'danger', text: res.message || res.error || 'Erro ao salvar perfil.' });
      return;
    }
    setProfile(res.data.profile);
    setFeedback({ tone: 'success', text: 'Perfil atualizado com sucesso.' });
  };

  const handleSubmitReport = async () => {
    if (!prefillReportTarget) return;
    setSubmitting(true);
    const res = await client.submitModerationReport({
      targetType: prefillReportTarget.targetType,
      targetId: prefillReportTarget.targetId,
      reportedAuthorAccountId: prefillReportTarget.reportedAuthorAccountId,
      reasonCode: reportReason.trim() || 'content_concern',
      description: reportDetails.trim() || undefined,
    });
    setSubmitting(false);
    if (!res.ok) {
      setFeedback({ tone: 'danger', text: res.message || res.error || 'Erro ao registrar denúncia.' });
      return;
    }
    setReportReason('');
    setReportDetails('');
    onClearPrefillReport();
    setFeedback({
      tone: 'success',
      text: 'Denúncia registrada sob sigilo do denunciante e enviada para análise humana (ADR-003).',
    });
    await loadAccountData();
  };

  const handleCloseAccount = async () => {
    if (closeConfirm.trim().toUpperCase() !== 'ENCERRAR') {
      setFeedback({
        tone: 'danger',
        text: 'Digite ENCERRAR para confirmar o fechamento definitivo da sua conta LGPD.',
      });
      return;
    }
    setSubmitting(true);
    const res = await client.closeMyAccount();
    setSubmitting(false);
    if (!res.ok) {
      setFeedback({ tone: 'danger', text: res.message || res.error || 'Falha ao encerrar conta.' });
      return;
    }
    onLoggedOut();
  };

  return (
    <View style={styles.root}>
      <ScreenHeader kicker="Conta e Segurança" title="Minha Conta" />

      <ScrollView contentContainerStyle={styles.scroll}>
        {feedback ? (
          <StatusCallout
            tone={feedback.tone}
            title={feedback.tone === 'danger' ? 'Atenção' : 'Conta'}
            message={feedback.text}
          />
        ) : null}

        <SegmentedTabs
          options={[
            { id: 'profile', label: 'Perfil' },
            { id: 'notifications', label: 'Avisos' },
            { id: 'safety', label: 'Segurança' },
          ]}
          selected={section}
          onSelect={setSection}
        />

        {loading && !profile ? (
          <LoadingState label="Carregando dados da conta..." />
        ) : section === 'profile' ? (
          <>
            <SectionCard>
              <Text style={styles.sectionTitle}>Identidade Única (OBS-38)</Text>
              {profile ? (
                <InlineMeta
                  parts={[
                    profile.email,
                    `Provedores: ${profile.authProviders.join(', ')}`,
                    `Ref: ${profile.personRef.slice(0, 8)}`,
                  ]}
                />
              ) : null}
              <FieldInput label="Nome de exibição" value={displayName} onChangeText={setDisplayName} />
              <FieldInput label="Sobre você (opcional)" value={bio} onChangeText={setBio} multiline />
              <ActionButton
                label="Salvar perfil"
                loading={submitting}
                onPress={() => void handleSaveProfile()}
              />
            </SectionCard>

            <SectionCard>
              <Text style={styles.sectionTitle}>Espaço Artístico & Sessão</Text>
              <ActionButton
                label="Abrir Meu Espaço Artístico"
                variant="secondary"
                onPress={onOpenArtistSpace}
              />
              <ActionButton label="Sair da conta (limpar cache)" variant="outline" onPress={onLoggedOut} />
            </SectionCard>

            <SectionCard>
              <Text style={styles.sectionTitle}>Encerramento LGPD (OBS-24)</Text>
              <Text style={styles.body}>
                Ao encerrar, todos os vínculos e dados pessoais ficam bloqueados conforme a LGPD.
              </Text>
              <FieldInput
                label="Digite ENCERRAR para confirmar"
                value={closeConfirm}
                onChangeText={setCloseConfirm}
                autoCapitalize="characters"
              />
              <ActionButton
                label="Encerrar minha conta definitivamente"
                variant="danger"
                loading={submitting}
                onPress={() => void handleCloseAccount()}
              />
            </SectionCard>
          </>
        ) : section === 'notifications' ? (
          <SectionCard>
            <Text style={styles.sectionTitle}>Notificações Essenciais</Text>
            <InlineMeta parts={[`Permissão no aparelho: ${notifPerm}`]} />
            {notifPerm !== 'granted' ? (
              <ActionButton
                label="Ativar notificações do dispositivo"
                variant="secondary"
                onPress={() => void requestNotificationPermission().then(setNotifPerm)}
              />
            ) : null}
            {notifications.length === 0 ? (
              <Text style={styles.body}>Nenhuma notificação essencial pendente.</Text>
            ) : (
              notifications.map((n) => (
                <View key={n.id} style={styles.row}>
                  <InlineMeta
                    parts={[
                      n.eventType,
                      n.readAt ? 'Lida' : 'Não lida',
                      n.optedOut ? 'Silenciada' : 'Ativa',
                    ]}
                  />
                  <ActionButton
                    label={n.optedOut ? 'Reativar alerta' : 'Marcar como lida e silenciar'}
                    variant="outline"
                    onPress={async () => {
                      await client.updateNotificationPreference(n.id, {
                        read: true,
                        optedOut: !n.optedOut,
                      });
                      await loadAccountData();
                    }}
                  />
                </View>
              ))
            )}
          </SectionCard>
        ) : (
          <>
            {prefillReportTarget ? (
              <SectionCard>
                <Text style={styles.sectionTitle}>Nova Denúncia (ADR-003)</Text>
                <Text style={styles.body}>Alvo selecionado: {prefillReportTarget.label}</Text>
                <FieldInput
                  label="Motivo (código curto)"
                  value={reportReason}
                  onChangeText={setReportReason}
                  placeholder="Ex: misleading_notice"
                />
                <FieldInput
                  label="Descrição detalhada"
                  value={reportDetails}
                  onChangeText={setReportDetails}
                  multiline
                />
                <ActionButton
                  label="Enviar denúncia sigilosa"
                  variant="danger"
                  loading={submitting}
                  onPress={() => void handleSubmitReport()}
                />
                <ActionButton label="Cancelar" variant="outline" onPress={onClearPrefillReport} />
              </SectionCard>
            ) : null}

            <SectionCard>
              <Text style={styles.sectionTitle}>Contas Bloqueadas ({blocks.length})</Text>
              {blocks.length === 0 ? (
                <Text style={styles.body}>Nenhuma conta bloqueada pessoalmente.</Text>
              ) : (
                blocks.map((b) => (
                  <View key={b.id} style={styles.row}>
                    <Text style={styles.itemTitle}>
                      {b.blockedDisplayName ?? b.blockedAccountId}
                    </Text>
                    <ActionButton
                      label="Desbloquear"
                      variant="outline"
                      onPress={async () => {
                        await client.unblockUser(b.blockedAccountId);
                        await loadAccountData();
                      }}
                    />
                  </View>
                ))
              )}
            </SectionCard>

            <SectionCard>
              <Text style={styles.sectionTitle}>Minhas Denúncias ({reports.length})</Text>
              {reports.length === 0 ? (
                <Text style={styles.body}>Nenhuma denúncia enviada por você.</Text>
              ) : (
                reports.map((r) => (
                  <View key={r.id} style={styles.row}>
                    <Text style={styles.itemTitle}>{r.reasonCode}</Text>
                    <InlineMeta parts={[r.targetType, `Status: ${r.status}`, `Prioridade: ${r.priority}`]} />
                  </View>
                ))
              )}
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
  sectionTitle: { ...ARKA_TYPOGRAPHY.h2, color: ARKA_COLORS.ink },
  itemTitle: { ...ARKA_TYPOGRAPHY.title, color: ARKA_COLORS.ink },
  body: { ...ARKA_TYPOGRAPHY.body, color: ARKA_COLORS.inkMuted },
  row: {
    borderTopWidth: 1,
    borderTopColor: ARKA_COLORS.border,
    paddingTop: ARKA_SPACING.sm,
    gap: ARKA_SPACING.xs,
  },
});
