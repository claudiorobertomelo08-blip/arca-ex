// ============================================================================
// ARKA EX — Explorar / Busca Determinística (Etapa 3)
// Filtros permitidos: Tudo, Músicas, Pregações, Igrejas.
// Bloqueio OBS-20: nunca oferece busca de 'Orações'.
// Bloqueio ADR-004: zero contagens de seguidores/membros/views.
// ============================================================================

import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Stage3SearchFilter, Stage3SearchResponse } from '../../../../src/types/stage3.ts';
import type { ArkaMobileClient } from '../core/mobileClient.ts';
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

const SEARCH_FILTERS: ReadonlyArray<{ id: Stage3SearchFilter; label: string }> = [
  { id: 'all', label: 'Tudo' },
  { id: 'igrejas', label: 'Igrejas' },
  { id: 'musicas', label: 'Músicas' },
  { id: 'pregacoes', label: 'Pregações' },
];

export function SearchExploreScreen({
  client,
  isAuthenticated,
  onOpenChurch,
  onOpenArtist,
  onOpenAuth,
}: {
  client: ArkaMobileClient;
  isAuthenticated: boolean;
  onOpenChurch: (slugOrId: string) => void;
  onOpenArtist: (artistId: string) => void;
  onOpenAuth: () => void;
}) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Stage3SearchFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<Stage3SearchResponse | null>(null);

  const runSearch = useCallback(
    async (qText: string, f: Stage3SearchFilter) => {
      setLoading(true);
      setError(null);
      const res = await client.search(qText, f);
      setLoading(false);
      if (!res.ok || !res.data) {
        setError(res.message || res.error || 'Não foi possível carregar o catálogo.');
        return;
      }
      setData(res.data);
    },
    [client],
  );

  useEffect(() => {
    void runSearch('', filter);
  }, [filter, runSearch]);

  const totalItems =
    (data?.churches.length ?? 0) +
    (data?.artists.length ?? 0) +
    (data?.portfolioItems.length ?? 0);

  return (
    <View style={styles.root}>
      <ScreenHeader
        kicker="Catálogo Oficial"
        title="Explorar no ARKA EX"
        rightAction={
          !isAuthenticated ? (
            <Pressable onPress={onOpenAuth} style={styles.authLink}>
              <Text style={styles.authLinkText}>Entrar</Text>
            </Pressable>
          ) : null
        }
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        <SectionCard>
          <FieldInput
            label="Buscar igrejas verificadas ou ministérios"
            value={query}
            onChangeText={setQuery}
            placeholder="Nome da igreja, cidade ou artista"
          />
          <SegmentedTabs options={SEARCH_FILTERS} selected={filter} onSelect={setFilter} />
          <ActionButton
            label="Pesquisar"
            onPress={() => void runSearch(query, filter)}
            variant="primary"
          />
        </SectionCard>

        {error ? <StatusCallout tone="danger" title="Erro na busca" message={error} /> : null}

        {loading ? (
          <LoadingState label="Consultando diretório verificado..." />
        ) : totalItems === 0 ? (
          <EmptyState
            title="Nenhum resultado encontrado"
            description="Tente outro termo ou mude o filtro para visualizar igrejas verificadas e perfis artísticos."
            actionLabel="Limpar filtro"
            onAction={() => {
              setQuery('');
              setFilter('all');
              void runSearch('', 'all');
            }}
          />
        ) : (
          <>
            {data && data.churches.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.sectionHeading}>Igrejas Verificadas</Text>
                {data.churches.map((church) => (
                  <SectionCard key={church.id}>
                    <Text style={styles.itemKicker}>Igreja Verificada</Text>
                    <Text style={styles.itemTitle}>{church.name}</Text>
                    <InlineMeta
                      parts={[
                        church.denomination,
                        church.city && church.stateUf ? `${church.city} - ${church.stateUf}` : church.city,
                        church.acceptingMemberships ? 'Vínculos abertos' : 'Vínculos pausados',
                      ]}
                    />
                    <ActionButton
                      label="Ver igreja"
                      variant="secondary"
                      onPress={() => onOpenChurch(church.slug)}
                    />
                  </SectionCard>
                ))}
              </View>
            ) : null}

            {data && data.artists.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.sectionHeading}>Artistas e Ministérios</Text>
                {data.artists.map((artist) => (
                  <SectionCard key={artist.id}>
                    <Text style={styles.itemKicker}>Espaço Artístico</Text>
                    <Text style={styles.itemTitle}>{artist.stageName}</Text>
                    <InlineMeta
                      parts={[
                        artist.genres.length > 0 ? artist.genres.join(', ') : null,
                        artist.verificationStatus === 'verified' ? 'Verificado' : 'Em análise',
                      ]}
                    />
                    {artist.bio ? <Text style={styles.itemBody}>{artist.bio}</Text> : null}
                    <ActionButton
                      label="Ver perfil artístico"
                      variant="outline"
                      onPress={() => onOpenArtist(artist.id)}
                    />
                  </SectionCard>
                ))}
              </View>
            ) : null}

            {data && data.portfolioItems.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.sectionHeading}>Lançamentos e Portfólio (Pré-Mídia)</Text>
                {data.portfolioItems.map((item) => (
                  <SectionCard key={item.id}>
                    <Text style={styles.itemKicker}>{item.artistStageName}</Text>
                    <Text style={styles.itemTitle}>{item.title}</Text>
                    {item.description ? <Text style={styles.itemBody}>{item.description}</Text> : null}
                    <ActionButton
                      label="Abrir artista"
                      variant="outline"
                      onPress={() => onOpenArtist(item.artistProfileId)}
                    />
                  </SectionCard>
                ))}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: ARKA_COLORS.canvas,
  },
  scroll: {
    padding: ARKA_SPACING.md,
    gap: ARKA_SPACING.md,
    paddingBottom: ARKA_SPACING.xl,
  },
  authLink: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  authLinkText: {
    fontSize: 14,
    fontWeight: '700',
    color: ARKA_COLORS.primary,
  },
  section: {
    gap: ARKA_SPACING.sm,
  },
  sectionHeading: {
    ...ARKA_TYPOGRAPHY.h2,
    color: ARKA_COLORS.ink,
  },
  itemKicker: {
    ...ARKA_TYPOGRAPHY.kicker,
    fontSize: 10,
    color: ARKA_COLORS.bronze,
  },
  itemTitle: {
    ...ARKA_TYPOGRAPHY.title,
    color: ARKA_COLORS.ink,
  },
  itemBody: {
    ...ARKA_TYPOGRAPHY.body,
    color: ARKA_COLORS.inkMuted,
  },
});
