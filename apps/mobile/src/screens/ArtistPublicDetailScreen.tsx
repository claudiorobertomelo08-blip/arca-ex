// ============================================================================
// ARKA EX — Vitrine Pública do Artista (Etapa 3, Pré-Mídia)
// Portfólio declarativo/foto/release/link sem vídeo nem contagem ADR-004.
// Inclui ações explícitas de Seguir, Bloquear conta e Denunciar (ADR-003).
// ============================================================================

import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type {
  Stage3ArtistPortfolioItemDto,
  Stage3ArtistProfileDto,
} from '../../../../src/types/stage3.ts';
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

export function ArtistPublicDetailScreen({
  client,
  artistId,
  isAuthenticated,
  onBack,
  onRequireAuth,
  onOpenSafetyReport,
}: {
  client: ArkaMobileClient;
  artistId: string;
  isAuthenticated: boolean;
  onBack: () => void;
  onRequireAuth: () => void;
  onOpenSafetyReport: (target: {
    targetType: 'artist_profile';
    targetId: string;
    reportedAuthorAccountId: string;
    label: string;
  }) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [artist, setArtist] = useState<Stage3ArtistProfileDto | null>(null);
  const [items, setItems] = useState<Stage3ArtistPortfolioItemDto[]>([]);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(
    null,
  );

  const loadArtist = useCallback(async () => {
    setLoading(true);
    const res = await client.getPublicArtistDetail(artistId);
    setLoading(false);
    if (!res.ok || !res.data) {
      setArtist(null);
      return;
    }
    setArtist(res.data.artist);
    setItems(res.data.portfolioItems);
  }, [artistId, client]);

  useEffect(() => {
    void loadArtist();
  }, [loadArtist]);

  const handleToggleFollow = async () => {
    if (!artist) return;
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    const res = artist.viewerFollowing
      ? await client.unfollowArtist(artist.id)
      : await client.followArtist(artist.id);
    setSubmitting(false);
    if (!res.ok) {
      setFeedback({ tone: 'danger', text: res.message || res.error || 'Erro ao atualizar seguir.' });
      return;
    }
    setArtist({ ...artist, viewerFollowing: !artist.viewerFollowing });
  };

  const handleBlockAccount = async () => {
    if (!artist) return;
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    const res = await client.blockUser(artist.accountId);
    setSubmitting(false);
    if (!res.ok) {
      setFeedback({ tone: 'danger', text: res.message || res.error || 'Erro ao bloquear conta.' });
      return;
    }
    setFeedback({
      tone: 'info',
      text: 'Conta bloqueada em sua lista pessoal de segurança. Você pode desbloquear na aba Conta.',
    });
  };

  return (
    <View style={styles.root}>
      <ScreenHeader
        kicker="Vitrine Artística"
        title={artist?.stageName ?? 'Artista'}
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        {feedback ? (
          <StatusCallout tone={feedback.tone} title="Atualização" message={feedback.text} />
        ) : null}

        {loading ? (
          <LoadingState label="Carregando vitrine artística..." />
        ) : !artist ? (
          <EmptyState
            title="Artista não encontrado"
            description="Este perfil não está disponível no momento."
            actionLabel="Voltar"
            onAction={onBack}
          />
        ) : (
          <>
            <SectionCard>
              <Text style={styles.kicker}>Ministério / Artista</Text>
              <Text style={styles.title}>{artist.stageName}</Text>
              <InlineMeta
                parts={[
                  artist.genres.length > 0 ? artist.genres.join(', ') : null,
                  artist.verificationStatus === 'verified' ? 'Verificado' : 'Em qualificação',
                ]}
              />
              {artist.bio ? <Text style={styles.body}>{artist.bio}</Text> : null}
              <ActionButton
                label={artist.viewerFollowing ? 'Deixar de seguir artista' : 'Seguir artista'}
                variant={artist.viewerFollowing ? 'outline' : 'primary'}
                loading={submitting}
                onPress={() => void handleToggleFollow()}
              />
            </SectionCard>

            <SectionCard>
              <Text style={styles.sectionTitle}>Portfólio Pré-Mídia</Text>
              {items.length === 0 ? (
                <Text style={styles.body}>Nenhum item de portfólio publicado ainda.</Text>
              ) : (
                items.map((item) => (
                  <View key={item.id} style={styles.portfolioRow}>
                    <Text style={styles.kicker}>{item.itemType}</Text>
                    <Text style={styles.itemTitle}>{item.title}</Text>
                    {item.description ? <Text style={styles.body}>{item.description}</Text> : null}
                    {item.externalUrl ? (
                      <Text style={styles.linkText}>Referência: {item.externalUrl}</Text>
                    ) : null}
                  </View>
                ))
              )}
            </SectionCard>

            {isAuthenticated ? (
              <SectionCard>
                <Text style={styles.sectionTitle}>Segurança e Moderação (ADR-003)</Text>
                <ActionButton
                  label="Bloquear conta"
                  variant="outline"
                  loading={submitting}
                  onPress={() => void handleBlockAccount()}
                />
                <ActionButton
                  label="Denunciar perfil artístico"
                  variant="danger"
                  onPress={() =>
                    onOpenSafetyReport({
                      targetType: 'artist_profile',
                      targetId: artist.id,
                      reportedAuthorAccountId: artist.accountId,
                      label: artist.stageName,
                    })
                  }
                />
              </SectionCard>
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
  itemTitle: { ...ARKA_TYPOGRAPHY.title, color: ARKA_COLORS.ink },
  body: { ...ARKA_TYPOGRAPHY.body, color: ARKA_COLORS.inkMuted },
  linkText: { ...ARKA_TYPOGRAPHY.caption, color: ARKA_COLORS.primary },
  portfolioRow: {
    borderTopWidth: 1,
    borderTopColor: ARKA_COLORS.border,
    paddingTop: ARKA_SPACING.sm,
    gap: 4,
  },
});
