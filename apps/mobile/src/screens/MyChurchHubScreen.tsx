// ============================================================================
// ARKA EX — Minha Igreja & Contexto Institucional (ADR-002 + OBS-03)
// Troca de contexto em tempo real contra o Postgres, pedidos de oração
// exclusivos para vínculo active (pastoral_only isolado), saída limpa e
// acesso à Gestão Institucional quando autorizado pelos 14 elos.
// ============================================================================

import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type {
  ArkaMobileClient,
  MobileAccountHubPayload,
} from '../core/mobileClient.ts';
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

type HubSection = 'overview' | 'prayers';
type PrayerVisibility = 'authorized_team' | 'pastoral_only' | 'church_shared' | 'own_records';

export function MyChurchHubScreen({
  client,
  isAuthenticated,
  refreshKey,
  onRequireAuth,
  onOpenExplore,
  onOpenScanner,
  onOpenChurchDetail,
  onOpenManagement,
  onActiveChurchChange,
}: {
  client: ArkaMobileClient;
  isAuthenticated: boolean;
  refreshKey: number;
  onRequireAuth: () => void;
  onOpenExplore: () => void;
  onOpenScanner: () => void;
  onOpenChurchDetail: (slugOrId: string) => void;
  onOpenManagement: (churchId: string, churchName: string) => void;
  onActiveChurchChange: (churchId: string | null) => void;
}) {
  const [section, setSection] = useState<HubSection>('overview');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [hub, setHub] = useState<MobileAccountHubPayload | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'info' | 'success' | 'warning' | 'danger';
    title: string;
    message: string;
  } | null>(null);

  const [prayerTitle, setPrayerTitle] = useState('');
  const [prayerBody, setPrayerBody] = useState('');
  const [visibility, setVisibility] = useState<PrayerVisibility>('authorized_team');

  const loadHub = useCallback(
    async (explicitChurchId?: string) => {
      if (!isAuthenticated) return;
      setLoading(true);
      const res = await client.getAccountHub(explicitChurchId);
      setLoading(false);
      if (!res.ok || !res.data) {
        if (res.status === 403) {
          onActiveChurchChange(null);
          setFeedback({
            tone: 'warning',
            title: 'Contexto institucional encerrado',
            message:
              res.message ||
              'Seu vínculo nesta igreja não está mais ativo. O contexto foi limpo em tempo real.',
          });
          // Reload without explicit church context so user still sees remaining memberships
          if (explicitChurchId) {
            const fallback = await client.getAccountHub();
            if (fallback.ok && fallback.data) {
              setHub(fallback.data);
              onActiveChurchChange(fallback.data.activeContextChurchId);
            }
          }
          return;
        }
        setFeedback({
          tone: 'danger',
          title: 'Erro ao carregar hub',
          message: res.message || res.error || 'Tente novamente.',
        });
        return;
      }
      setHub(res.data);
      onActiveChurchChange(res.data.activeContextChurchId);
    },
    [client, isAuthenticated, onActiveChurchChange],
  );

  useEffect(() => {
    if (isAuthenticated) {
      void loadHub(client.getActiveChurchContext() ?? undefined);
    } else {
      setHub(null);
    }
  }, [client, isAuthenticated, loadHub, refreshKey]);

  if (!isAuthenticated) {
    return (
      <View style={styles.root}>
        <ScreenHeader kicker="Vínculo e Oração" title="Minha Igreja" />
        <ScrollView contentContainerStyle={styles.scroll}>
          <EmptyState
            title="Entre para acessar sua igreja"
            description="Veja seus vínculos institucionais, alterne entre igrejas ativas, envie pedidos de oração (OBS-03) e acompanhe comunicados."
            actionLabel="Entrar ou criar conta"
            onAction={onRequireAuth}
          />
        </ScrollView>
      </View>
    );
  }

  const activeMemberships =
    hub?.memberships.filter((m) => m.status === 'active' && m.ended_at === null) ?? [];
  const pendingMemberships = hub?.memberships.filter((m) => m.status === 'pending') ?? [];
  const activeChurch = activeMemberships.find(
    (m) => m.church_id === hub?.activeContextChurchId,
  );

  const handleSubmitPrayer = async () => {
    if (!hub?.activeContextChurchId) return;
    setSubmitting(true);
    setFeedback(null);
    const res = await client.submitPrayerRequest(hub.activeContextChurchId, {
      title: prayerTitle,
      body: prayerBody,
      visibility_level: visibility,
    });
    setSubmitting(false);
    if (!res.ok) {
      setFeedback({
        tone: 'danger',
        title: 'Não foi possível enviar',
        message: res.message || res.error || 'Verifique o título e conteúdo do pedido.',
      });
      return;
    }
    setPrayerTitle('');
    setPrayerBody('');
    setFeedback({
      tone: 'success',
      title: 'Pedido de oração registrado',
      message: 'Seu pedido foi encaminhado conforme a privacidade selecionada.',
    });
    await loadHub(hub.activeContextChurchId);
  };

  const handleLeaveChurch = async (churchId: string, churchName: string) => {
    setSubmitting(true);
    const res = await client.leaveChurch(churchId);
    setSubmitting(false);
    if (!res.ok) {
      setFeedback({
        tone: 'danger',
        title: 'Erro ao sair da igreja',
        message: res.message || res.error || 'Tente novamente.',
      });
      return;
    }
    setFeedback({
      tone: 'info',
      title: 'Vínculo encerrado',
      message: `Você saiu de ${churchName} de forma limpa (ended_by_user).`,
    });
    onActiveChurchChange(null);
    await loadHub();
  };

  return (
    <View style={styles.root}>
      <ScreenHeader
        kicker="Contexto ADR-002"
        title={activeChurch ? activeChurch.church_name : 'Minha Igreja'}
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        {feedback ? (
          <StatusCallout tone={feedback.tone} title={feedback.title} message={feedback.message} />
        ) : null}

        {loading && !hub ? (
          <LoadingState label="Sincronizando vínculos no PostgreSQL..." />
        ) : null}

        {hub ? (
          <>
            {activeMemberships.length === 0 ? (
              <EmptyState
                title="Nenhum vínculo ativo no momento"
                description="Para enviar pedidos de oração ou acessar comunicados internos, leia o QR Code da sua igreja ou peça vínculo manual."
                actionLabel="Ler QR Code institucional"
                onAction={onOpenScanner}
              />
            ) : (
              <>
                <SectionCard>
                  <Text style={styles.sectionTitle}>Igrejas com Vínculo Ativo</Text>
                  {activeMemberships.map((m) => {
                    const isSelected = m.church_id === hub.activeContextChurchId;
                    return (
                      <View key={m.id} style={styles.membershipRow}>
                        <Text style={styles.itemTitle}>{m.church_name}</Text>
                        <InlineMeta
                          parts={[
                            isSelected ? 'Contexto ativo' : 'Vínculo ativo',
                            m.church_city && m.church_state_uf
                              ? `${m.church_city} - ${m.church_state_uf}`
                              : m.church_city,
                          ]}
                        />
                        {!isSelected ? (
                          <ActionButton
                            label="Selecionar contexto desta igreja"
                            variant="secondary"
                            onPress={() => void loadHub(m.church_id)}
                          />
                        ) : null}
                        {m.can_manage_church ? (
                          <ActionButton
                            label="Abrir Gestão Institucional (14 elos)"
                            variant="primary"
                            onPress={() => onOpenManagement(m.church_id, m.church_name)}
                          />
                        ) : null}
                        <ActionButton
                          label="Encerrar vínculo nesta igreja"
                          variant="outline"
                          loading={submitting}
                          onPress={() => void handleLeaveChurch(m.church_id, m.church_name)}
                        />
                      </View>
                    );
                  })}
                </SectionCard>

                <SegmentedTabs
                  options={[
                    { id: 'overview', label: 'Avisos da Igreja' },
                    { id: 'prayers', label: 'Pedidos de Oração' },
                  ]}
                  selected={section}
                  onSelect={setSection}
                />

                {section === 'overview' ? (
                  <SectionCard>
                    <Text style={styles.sectionTitle}>Avisos e Programação</Text>
                    {hub.contextContents.length === 0 ? (
                      <Text style={styles.body}>Nenhum aviso publicado nesta igreja.</Text>
                    ) : (
                      hub.contextContents.map((c) => (
                        <View key={c.id} style={styles.noticeRow}>
                          <Text style={styles.kicker}>{c.content_type}</Text>
                          <Text style={styles.itemTitle}>{c.title}</Text>
                          {c.body ? <Text style={styles.body}>{c.body}</Text> : null}
                        </View>
                      ))
                    )}
                  </SectionCard>
                ) : (
                  <>
                    <SectionCard>
                      <Text style={styles.sectionTitle}>Novo Pedido de Oração (OBS-03)</Text>
                      <FieldInput
                        label="Assunto"
                        value={prayerTitle}
                        onChangeText={setPrayerTitle}
                        placeholder="Ex: Saúde da família"
                      />
                      <FieldInput
                        label="Seu pedido"
                        value={prayerBody}
                        onChangeText={setPrayerBody}
                        placeholder="Escreva seu pedido de oração..."
                        multiline
                      />
                      <Text style={styles.fieldLabel}>Visibilidade</Text>
                      <SegmentedTabs
                        options={[
                          { id: 'authorized_team', label: 'Equipe' },
                          { id: 'pastoral_only', label: 'Pastoral' },
                          { id: 'own_records', label: 'Só eu' },
                        ]}
                        selected={
                          visibility === 'church_shared' ? 'authorized_team' : visibility
                        }
                        onSelect={setVisibility}
                      />
                      <ActionButton
                        label="Enviar pedido de oração"
                        variant="primary"
                        loading={submitting}
                        onPress={() => void handleSubmitPrayer()}
                      />
                    </SectionCard>

                    <SectionCard>
                      <Text style={styles.sectionTitle}>Meus Pedidos e Respostas</Text>
                      {hub.contextPrayers.length === 0 ? (
                        <Text style={styles.body}>Nenhum pedido registrado nesta igreja.</Text>
                      ) : (
                        hub.contextPrayers.map((p) => (
                          <View key={p.id} style={styles.noticeRow}>
                            <InlineMeta parts={[p.visibility_level, p.status]} />
                            <Text style={styles.itemTitle}>{p.title}</Text>
                            <Text style={styles.body}>{p.body}</Text>
                            {p.responses.map((r) => (
                              <View key={r.id} style={styles.responseBox}>
                                <Text style={styles.responseAuthor}>{r.responder_name}</Text>
                                <Text style={styles.body}>{r.response_text}</Text>
                              </View>
                            ))}
                          </View>
                        ))
                      )}
                    </SectionCard>
                  </>
                )}
              </>
            )}

            {pendingMemberships.length > 0 ? (
              <SectionCard>
                <Text style={styles.sectionTitle}>Solicitações Pendentes</Text>
                {pendingMemberships.map((m) => (
                  <View key={m.id} style={styles.noticeRow}>
                    <Text style={styles.itemTitle}>{m.church_name}</Text>
                    <InlineMeta parts={['Aguardando aprovação da igreja', m.membership_source]} />
                  </View>
                ))}
              </SectionCard>
            ) : null}

            {hub.followedChurches.length > 0 ? (
              <SectionCard>
                <Text style={styles.sectionTitle}>Igrejas que Você Segue</Text>
                {hub.followedChurches.map((fc) => (
                  <View key={fc.follow_id} style={styles.noticeRow}>
                    <Text style={styles.itemTitle}>{fc.name}</Text>
                    <InlineMeta parts={[fc.denomination, fc.city]} />
                    <ActionButton
                      label="Abrir página da igreja"
                      variant="outline"
                      onPress={() => onOpenChurchDetail(fc.slug)}
                    />
                  </View>
                ))}
              </SectionCard>
            ) : (
              <ActionButton
                label="Explorar igrejas verificadas"
                variant="outline"
                onPress={onOpenExplore}
              />
            )}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ARKA_COLORS.canvas },
  scroll: { padding: ARKA_SPACING.md, gap: ARKA_SPACING.md, paddingBottom: ARKA_SPACING.xl },
  sectionTitle: { ...ARKA_TYPOGRAPHY.h2, color: ARKA_COLORS.ink },
  kicker: { ...ARKA_TYPOGRAPHY.kicker, fontSize: 10, color: ARKA_COLORS.bronze },
  itemTitle: { ...ARKA_TYPOGRAPHY.title, color: ARKA_COLORS.ink },
  body: { ...ARKA_TYPOGRAPHY.body, color: ARKA_COLORS.inkMuted },
  fieldLabel: { fontSize: 13, fontWeight: '600', color: ARKA_COLORS.ink },
  membershipRow: {
    borderTopWidth: 1,
    borderTopColor: ARKA_COLORS.border,
    paddingTop: ARKA_SPACING.sm,
    gap: ARKA_SPACING.xs,
  },
  noticeRow: {
    borderTopWidth: 1,
    borderTopColor: ARKA_COLORS.border,
    paddingTop: ARKA_SPACING.sm,
    gap: 4,
  },
  responseBox: {
    marginTop: 6,
    padding: ARKA_SPACING.sm,
    backgroundColor: ARKA_COLORS.surfaceMuted,
    borderRadius: 10,
    gap: 2,
  },
  responseAuthor: { fontSize: 12, fontWeight: '700', color: ARKA_COLORS.primary },
});
