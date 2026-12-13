// ============================================================================
// ARKA EX — Página Pública da Igreja Verificada (Etapa 3)
// Exibe dados institucionais, avisos não-vídeo, Seguir/Deixar de seguir
// (ADR-004 sem contagem pública) e solicitação manual de vínculo (-> pending).
// ============================================================================

import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Stage3ChurchDetailDto } from '../../../../src/types/stage3.ts';
import type { ArkaMobileClient } from '../core/mobileClient.ts';
import {
  ActionButton,
  EmptyState,
  InlineMeta,
  LoadingState,
  ScreenHeader,
  SectionCard,
  StatusCallout,
} from '../components/UiPrimitives.tsx';
import { ARKA_COLORS, ARKA_SPACING, ARKA_TYPOGRAPHY } from '../theme/tokens.ts';

export function ChurchPublicDetailScreen({
  client,
  slugOrId,
  isAuthenticated,
  onBack,
  onRequireAuth,
  onOpenSafetyReport,
  onRefreshHub,
}: {
  client: ArkaMobileClient;
  slugOrId: string;
  isAuthenticated: boolean;
  onBack: () => void;
  onRequireAuth: (churchContext?: { id: string; slug: string; name: string }) => void;
  onOpenSafetyReport: (target: { targetType: 'church'; targetId: string; label: string }) => void;
  onRefreshHub: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [detail, setDetail] = useState<Stage3ChurchDetailDto | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(
    null,
  );

  const loadDetail = useCallback(async () => {
    setLoading(true);
    const res = await client.getPublicChurchDetail(slugOrId);
    setLoading(false);
    if (!res.ok || !res.data) {
      setDetail(null);
      setFeedback({
        tone: 'danger',
        text: res.message || res.error || 'Igreja não encontrada ou ainda não verificada.',
      });
      return;
    }
    setDetail(res.data);
  }, [client, slugOrId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleToggleFollow = async () => {
    if (!detail) return;
    if (!isAuthenticated) {
      onRequireAuth({
        id: detail.church.id,
        slug: detail.church.slug,
        name: detail.church.name,
      });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    const res = detail.viewerFollowing
      ? await client.unfollowChurch(detail.church.id)
      : await client.followChurch(detail.church.id);
    setSubmitting(false);
    if (!res.ok) {
      setFeedback({ tone: 'danger', text: res.message || res.error || 'Falha ao atualizar seguir.' });
      return;
    }
    setDetail({ ...detail, viewerFollowing: !detail.viewerFollowing });
    onRefreshHub();
  };

  const handleManualMembership = async () => {
    if (!detail) return;
    if (!isAuthenticated) {
      onRequireAuth({
        id: detail.church.id,
        slug: detail.church.slug,
        name: detail.church.name,
      });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    const res = await client.requestManualMembership(detail.church.id);
    setSubmitting(false);
    if (!res.ok) {
      setFeedback({
        tone: 'danger',
        text: res.message || res.error || 'Não foi possível solicitar vínculo agora.',
      });
      return;
    }
    setDetail({ ...detail, membershipStatus: 'pending' });
    setFeedback({
      tone: 'success',
      text: 'Pedido manual enviado. Seu vínculo aguarda análise da liderança da igreja.',
    });
    onRefreshHub();
  };

  return (
    <View style={styles.root}>
      <ScreenHeader
        kicker="Igreja Verificada"
        title={detail?.church.name ?? 'Detalhes da Igreja'}
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        {feedback ? (
          <StatusCallout
            tone={feedback.tone}
            title={feedback.tone === 'danger' ? 'Aviso' : 'Atualização'}
            message={feedback.text}
          />
        ) : null}

        {loading ? (
          <LoadingState label="Carregando página institucional..." />
        ) : !detail ? (
          <EmptyState
            title="Igreja indisponível"
            description="Apenas igrejas com verificação concluída são exibidas no catálogo público."
            actionLabel="Voltar para busca"
            onAction={onBack}
          />
        ) : (
          <>
            <SectionCard>
              <Text style={styles.kicker}>Perfil Institucional</Text>
              <Text style={styles.title}>{detail.church.name}</Text>
              <InlineMeta
                parts={[
                  detail.church.denomination,
                  detail.church.city && detail.church.stateUf
                    ? `${detail.church.city} - ${detail.church.stateUf}`
                    : detail.church.city,
                  detail.church.acceptingMemberships ? 'Recebendo vínculos' : 'Vínculos pausados',
                ]}
              />
              {detail.church.bio ? <Text style={styles.body}>{detail.church.bio}</Text> : null}
              {detail.church.addressLine ? (
                <Text style={styles.caption}>Endereço: {detail.church.addressLine}</Text>
              ) : null}
              {Array.isArray(detail.church.serviceSchedules) && detail.church.serviceSchedules.length > 0 ? (
                <View style={styles.noticeRow}>
                  <Text style={styles.noticeTitle}>Horários e Reuniões</Text>
                  {detail.church.serviceSchedules.map((sched, idx) => {
                    const label =
                      typeof sched === 'string'
                        ? sched
                        : sched && typeof sched === 'object'
                          ? Object.values(sched as Record<string, unknown>)
                              .filter((v) => typeof v === 'string' && v.trim())
                              .join(' · ')
                          : '';
                    return label ? (
                      <Text key={`sched_${idx}`} style={styles.caption}>
                        {label}
                      </Text>
                    ) : null;
                  })}
                </View>
              ) : null}
              {detail.church.publicContacts &&
              typeof detail.church.publicContacts === 'object' &&
              Object.keys(detail.church.publicContacts).length > 0 ? (
                <View style={styles.noticeRow}>
                  <Text style={styles.noticeTitle}>Contatos Públicos</Text>
                  {Object.entries(detail.church.publicContacts).map(([k, v]) =>
                    typeof v === 'string' && v.trim() ? (
                      <Text key={`contact_${k}`} style={styles.caption}>
                        {k}: {v}
                      </Text>
                    ) : null,
                  )}
                </View>
              ) : null}
              {Array.isArray(detail.church.officialLinks) && detail.church.officialLinks.length > 0 ? (
                <View style={styles.noticeRow}>
                  <Text style={styles.noticeTitle}>Canais Oficiais</Text>
                  {detail.church.officialLinks.map((lnk, idx) => {
                    const label =
                      typeof lnk === 'string'
                        ? lnk
                        : lnk && typeof lnk === 'object'
                          ? Object.values(lnk as Record<string, unknown>)
                              .filter((v) => typeof v === 'string' && v.trim())
                              .join(' — ')
                          : '';
                    return label ? (
                      <Text key={`link_${idx}`} style={styles.caption}>
                        {label}
                      </Text>
                    ) : null;
                  })}
                </View>
              ) : null}
            </SectionCard>

            <SectionCard>
              <Text style={styles.sectionTitle}>Relacionamento e Vínculo</Text>
              <ActionButton
                label={detail.viewerFollowing ? 'Deixar de seguir igreja' : 'Seguir igreja'}
                variant={detail.viewerFollowing ? 'outline' : 'secondary'}
                loading={submitting}
                onPress={() => void handleToggleFollow()}
              />

              {detail.membershipStatus === 'active' ? (
                <StatusCallout
                  tone="success"
                  title="Vínculo ativo"
                  message="Você já possui vínculo ativo com esta igreja na aba Minha Igreja."
                />
              ) : detail.membershipStatus === 'pending' ? (
                <StatusCallout
                  tone="warning"
                  title="Solicitação pendente"
                  message="Seu pedido manual de vínculo está aguardando aprovação da igreja."
                />
              ) : detail.church.acceptingMemberships ? (
                <ActionButton
                  label="Solicitar vínculo manual (pendente)"
                  variant="primary"
                  loading={submitting}
                  onPress={() => void handleManualMembership()}
                />
              ) : (
                <StatusCallout
                  tone="info"
                  title="Vínculos temporariamente pausados"
                  message="Esta igreja não está aceitando novos pedidos no momento."
                />
              )}
            </SectionCard>

            <SectionCard>
              <Text style={styles.sectionTitle}>Avisos e Comunicados (Pré-Mídia)</Text>
              {detail.contents.length === 0 ? (
                <Text style={styles.body}>Nenhum aviso publicado no momento.</Text>
              ) : (
                detail.contents.map((item) => (
                  <View key={item.id} style={styles.noticeRow}>
                    <Text style={styles.noticeTitle}>{item.title}</Text>
                    {item.body ? <Text style={styles.body}>{item.body}</Text> : null}
                  </View>
                ))
              )}
            </SectionCard>

            {isAuthenticated ? (
              <ActionButton
                label="Denunciar irregularidade nesta página"
                variant="outline"
                onPress={() =>
                  onOpenSafetyReport({
                    targetType: 'church',
                    targetId: detail.church.id,
                    label: detail.church.name,
                  })
                }
              />
            ) : null}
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
  sectionTitle: { ...ARKA_TYPOGRAPHY.h2, color: ARKA_COLORS.ink },
  body: { ...ARKA_TYPOGRAPHY.body, color: ARKA_COLORS.inkMuted },
  caption: { ...ARKA_TYPOGRAPHY.caption, color: ARKA_COLORS.inkSoft },
  noticeRow: {
    borderTopWidth: 1,
    borderTopColor: ARKA_COLORS.border,
    paddingTop: ARKA_SPACING.sm,
    gap: 4,
  },
  noticeTitle: { ...ARKA_TYPOGRAPHY.title, color: ARKA_COLORS.ink },
});
