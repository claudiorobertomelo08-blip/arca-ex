// ============================================================================
// ARKA EX — Meu Espaço Artístico (Etapa 3, Pré-Mídia, Trava OBS-10)
// Portfólio estritamente não-vídeo (photo, release, declarative_discography,
// external_link) e formulário de qualificação manual sem autopromoção de tier.
// ============================================================================

import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type {
  NonVideoPortfolioType,
  Stage3ArtistPortfolioItemDto,
  Stage3ArtistProfileDto,
} from '../../../../src/types/stage3.ts';
import type { ArkaMobileClient } from '../core/mobileClient.ts';
import {
  ActionButton,
  FieldInput,
  InlineMeta,
  LoadingState,
  ScreenHeader,
  SectionCard,
  SegmentedTabs,
  StatusCallout,
} from '../components/UiPrimitives.tsx';
import { ARKA_COLORS, ARKA_SPACING, ARKA_TYPOGRAPHY } from '../theme/tokens.ts';

export function ArtistSpaceScreen({
  client,
  onBack,
}: {
  client: ArkaMobileClient;
  onBack: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [artist, setArtist] = useState<Stage3ArtistProfileDto | null>(null);
  const [items, setItems] = useState<Stage3ArtistPortfolioItemDto[]>([]);
  const [feedback, setFeedback] = useState<{ tone: 'info' | 'success' | 'danger'; text: string } | null>(
    null,
  );

  const [stageName, setStageName] = useState('');
  const [bio, setBio] = useState('');
  const [genresText, setGenresText] = useState('');
  const [bookingEmail, setBookingEmail] = useState('');

  const [itemType, setItemType] = useState<NonVideoPortfolioType>('release');
  const [itemTitle, setItemTitle] = useState('');
  const [itemDescription, setItemDescription] = useState('');
  const [itemUrl, setItemUrl] = useState('');

  const [qualNotes, setQualNotes] = useState('');

  const loadSpace = useCallback(async () => {
    setLoading(true);
    const res = await client.getOwnArtistSpace();
    setLoading(false);
    if (!res.ok || !res.data) {
      setFeedback({ tone: 'danger', text: res.message || res.error || 'Erro ao carregar espaço.' });
      return;
    }
    setArtist(res.data.artist);
    setItems(res.data.portfolioItems);
    if (res.data.artist) {
      setStageName(res.data.artist.stageName);
      setBio(res.data.artist.bio ?? '');
      setGenresText(res.data.artist.genres.join(', '));
      const rawContact = res.data.artist.publicProfessionalContacts?.bookingEmail;
      setBookingEmail(typeof rawContact === 'string' ? rawContact : '');
      setQualNotes(res.data.artist.qualificationNotes ?? '');
    }
  }, [client]);

  useEffect(() => {
    void loadSpace();
  }, [loadSpace]);

  const handleSaveProfile = async () => {
    setSubmitting(true);
    const genres = genresText
      .split(',')
      .map((g) => g.trim())
      .filter(Boolean);
    const publicProfessionalContacts = bookingEmail.trim()
      ? { bookingEmail: bookingEmail.trim() }
      : {};
    const res = await client.upsertOwnArtistProfile({
      stageName,
      bio,
      genres,
      publicProfessionalContacts,
    });
    setSubmitting(false);
    if (!res.ok || !res.data) {
      setFeedback({ tone: 'danger', text: res.message || res.error || 'Falha ao salvar vitrine.' });
      return;
    }
    setArtist(res.data.artist);
    setFeedback({ tone: 'success', text: 'Vitrine artística salva no modo pré-mídia.' });
  };

  const handleAddPortfolio = async () => {
    setSubmitting(true);
    const res = await client.addArtistPortfolioItem({
      itemType,
      title: itemTitle,
      description: itemDescription,
      externalUrl: itemUrl || undefined,
    });
    setSubmitting(false);
    if (!res.ok) {
      setFeedback({ tone: 'danger', text: res.message || res.error || 'Erro ao adicionar item.' });
      return;
    }
    setItemTitle('');
    setItemDescription('');
    setItemUrl('');
    setFeedback({ tone: 'success', text: 'Item não-vídeo publicado no portfólio.' });
    await loadSpace();
  };

  const handleDeletePortfolio = async (itemId: string) => {
    setSubmitting(true);
    const res = await client.deleteArtistPortfolioItem(itemId);
    setSubmitting(false);
    if (!res.ok) {
      setFeedback({ tone: 'danger', text: res.message || res.error || 'Falha ao remover item.' });
      return;
    }
    setFeedback({ tone: 'info', text: 'Item removido do portfólio.' });
    await loadSpace();
  };

  const handleSubmitQualification = async () => {
    setSubmitting(true);
    const res = await client.submitArtistQualification(qualNotes);
    setSubmitting(false);
    if (!res.ok || !res.data) {
      setFeedback({
        tone: 'danger',
        text: res.message || res.error || 'Informe notas para análise manual.',
      });
      return;
    }
    setArtist(res.data.artist);
    setFeedback({
      tone: 'info',
      text: 'Qualificação enviada para fila manual. Nível operacional permanece inalterado até revisão humana (OBS-10).',
    });
  };

  return (
    <View style={styles.root}>
      <ScreenHeader kicker="Pré-Mídia · OBS-10" title="Meu Espaço Artístico" onBack={onBack} />

      <ScrollView contentContainerStyle={styles.scroll}>
        {feedback ? (
          <StatusCallout
            tone={feedback.tone}
            title={feedback.tone === 'danger' ? 'Aviso' : 'Espaço Artístico'}
            message={feedback.text}
          />
        ) : null}

        {loading ? (
          <LoadingState label="Carregando espaço artístico..." />
        ) : (
          <>
            {artist ? (
              <StatusCallout
                tone="info"
                title="Status institucional (somente leitura)"
                message={`Nível: ${artist.operationalTier} · Verificação: ${artist.verificationStatus} · Plano: ${artist.planTier}`}
              />
            ) : null}

            <SectionCard>
              <Text style={styles.sectionTitle}>Perfil Público Artístico</Text>
              <FieldInput
                label="Nome artístico / Ministério"
                value={stageName}
                onChangeText={setStageName}
                placeholder="Ex: Banda Esperança"
              />
              <FieldInput
                label="Biografia declarativa"
                value={bio}
                onChangeText={setBio}
                multiline
                placeholder="História e ministério..."
              />
              <FieldInput
                label="Estilos / Gêneros (separados por vírgula)"
                value={genresText}
                onChangeText={setGenresText}
                placeholder="Louvor, Adoração"
              />
              <FieldInput
                label="Contato profissional público (opcional)"
                value={bookingEmail}
                onChangeText={setBookingEmail}
                autoCapitalize="none"
                placeholder="agenda@ministerio.org"
              />
              <ActionButton
                label="Salvar vitrine artística"
                loading={submitting}
                onPress={() => void handleSaveProfile()}
              />
            </SectionCard>

            {artist ? (
              <>
                <SectionCard>
                  <Text style={styles.sectionTitle}>Portfólio Não-Vídeo</Text>
                  <SegmentedTabs
                    options={[
                      { id: 'release', label: 'Release' },
                      { id: 'photo', label: 'Foto' },
                      { id: 'declarative_discography', label: 'Discografia' },
                      { id: 'external_link', label: 'Link' },
                    ]}
                    selected={itemType}
                    onSelect={setItemType}
                  />
                  <FieldInput
                    label="Título do item"
                    value={itemTitle}
                    onChangeText={setItemTitle}
                    placeholder="Ex: Álbum Graça"
                  />
                  <FieldInput
                    label="Descrição"
                    value={itemDescription}
                    onChangeText={setItemDescription}
                    multiline
                  />
                  <FieldInput
                    label="Link externo oficial (opcional)"
                    value={itemUrl}
                    onChangeText={setItemUrl}
                    autoCapitalize="none"
                    placeholder="https://..."
                  />
                  <ActionButton
                    label="Adicionar ao portfólio"
                    variant="secondary"
                    loading={submitting}
                    onPress={() => void handleAddPortfolio()}
                  />

                  {items.map((p) => (
                    <View key={p.id} style={styles.row}>
                      <InlineMeta parts={[p.itemType]} />
                      <Text style={styles.itemTitle}>{p.title}</Text>
                      {p.description ? <Text style={styles.body}>{p.description}</Text> : null}
                      <ActionButton
                        label="Remover do portfólio"
                        variant="outline"
                        loading={submitting}
                        onPress={() => void handleDeletePortfolio(p.id)}
                      />
                    </View>
                  ))}
                </SectionCard>

                <SectionCard>
                  <Text style={styles.sectionTitle}>Qualificação Manual (OBS-10)</Text>
                  <FieldInput
                    label="Notas para análise da curadoria"
                    value={qualNotes}
                    onChangeText={setQualNotes}
                    multiline
                    placeholder="Descreva lançamentos e vínculos ministeriais..."
                  />
                  <ActionButton
                    label="Enviar qualificação para revisão"
                    variant="outline"
                    loading={submitting}
                    onPress={() => void handleSubmitQualification()}
                  />
                </SectionCard>
              </>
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
  sectionTitle: { ...ARKA_TYPOGRAPHY.h2, color: ARKA_COLORS.ink },
  itemTitle: { ...ARKA_TYPOGRAPHY.title, color: ARKA_COLORS.ink },
  body: { ...ARKA_TYPOGRAPHY.body, color: ARKA_COLORS.inkMuted },
  row: {
    borderTopWidth: 1,
    borderTopColor: ARKA_COLORS.border,
    paddingTop: ARKA_SPACING.sm,
    gap: 4,
  },
});
