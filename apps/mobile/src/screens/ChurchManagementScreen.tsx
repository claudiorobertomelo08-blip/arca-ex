// ============================================================================
// ARKA EX — Gestão Institucional da Igreja (Paridade D2B-03 / 14 Elos)
// Consome /api/churches/:churchId/* com token 'mobile' + x-church-context.
// Sem vídeo e sem métricas ADR-004.
// ============================================================================

import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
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

type MgmtTab = 'profile' | 'members' | 'notices' | 'prayers' | 'qr';

export function ChurchManagementScreen({
  client,
  churchId,
  churchName,
  onBack,
}: {
  client: ArkaMobileClient;
  churchId: string;
  churchName: string;
  onBack: () => void;
}) {
  const [tab, setTab] = useState<MgmtTab>('members');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'info' | 'success' | 'danger'; text: string } | null>(
    null,
  );

  const [bio, setBio] = useState('');
  const [denomination, setDenomination] = useState('');
  const [accepting, setAccepting] = useState(true);

  const [memberships, setMemberships] = useState<
    Array<{ id: string; account_id: string; status: string; display_name: string }>
  >([]);
  const [contents, setContents] = useState<
    Array<{ id: string; content_type: string; title: string; body: string | null }>
  >([]);
  const [prayers, setPrayers] = useState<
    Array<{ id: string; visibility_level: string; status: string; title: string; body: string; requester_name: string }>
  >([]);
  const [invites, setInvites] = useState<
    Array<{ id: string; tokenPrefix: string; status: string }>
  >([]);
  const [latestJoinUrl, setLatestJoinUrl] = useState<string | null>(null);

  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const loadAll = useCallback(async () => {
    setLoading(true);
    const overviewRes = await client.getChurchManagementOverview(churchId);
    if (!overviewRes.ok || !overviewRes.data) {
      setLoading(false);
      setFeedback({
        tone: 'danger',
        text: overviewRes.message || overviewRes.error || 'Acesso negado pelos 14 elos.',
      });
      return;
    }

    const churchObj = overviewRes.data.church as Record<string, unknown> | undefined;
    if (churchObj) {
      setBio(typeof churchObj.bio === 'string' ? churchObj.bio : '');
      setDenomination(typeof churchObj.denomination === 'string' ? churchObj.denomination : '');
      setAccepting(churchObj.accepting_memberships !== false);
    }

    const [memRes, contRes, prayRes, invRes] = await Promise.all([
      client.listChurchMemberships(churchId),
      client.listChurchContents(churchId),
      client.listChurchPrayers(churchId),
      client.listChurchInvites(churchId),
    ]);
    setLoading(false);

    if (memRes.ok && memRes.data) setMemberships(memRes.data.memberships);
    if (contRes.ok && contRes.data) setContents(contRes.data.contents);
    if (prayRes.ok && prayRes.data) setPrayers(prayRes.data.requests);
    if (invRes.ok && invRes.data) setInvites(invRes.data.invites);
  }, [churchId, client]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveProfile = async () => {
    setSubmitting(true);
    const res = await client.updateChurchProfile(churchId, {
      bio,
      denomination,
      accepting_memberships: accepting,
    });
    setSubmitting(false);
    setFeedback(
      res.ok
        ? { tone: 'success', text: 'Perfil institucional atualizado.' }
        : { tone: 'danger', text: res.message || res.error || 'Sem permissão para editar.' },
    );
  };

  const handleDecide = async (membershipId: string, decision: 'active' | 'rejected') => {
    setSubmitting(true);
    const res = await client.decideChurchMembership(churchId, membershipId, decision);
    setSubmitting(false);
    setFeedback(
      res.ok
        ? { tone: 'success', text: `Solicitação atualizada para ${decision}.` }
        : { tone: 'danger', text: res.message || res.error || 'Erro ao decidir vínculo.' },
    );
    if (res.ok) await loadAll();
  };

  const handleRevoke = async (membershipId: string) => {
    setSubmitting(true);
    const res = await client.revokeChurchMembership(churchId, membershipId, 'revoked_by_church_mobile');
    setSubmitting(false);
    setFeedback(
      res.ok
        ? { tone: 'info', text: 'Vínculo revogado em tempo real (ADR-002).' }
        : { tone: 'danger', text: res.message || res.error || 'Erro ao revogar.' },
    );
    if (res.ok) await loadAll();
  };

  const handleCreateNotice = async () => {
    setSubmitting(true);
    const res = await client.createChurchContent(churchId, {
      content_type: 'notice',
      title: noticeTitle,
      body: noticeBody,
    });
    setSubmitting(false);
    if (res.ok) {
      setNoticeTitle('');
      setNoticeBody('');
      setFeedback({ tone: 'success', text: 'Aviso publicado para a igreja.' });
      await loadAll();
    } else {
      setFeedback({ tone: 'danger', text: res.message || res.error || 'Erro ao publicar aviso.' });
    }
  };

  const handleRespondPrayer = async (prayerId: string) => {
    const text = (replyDrafts[prayerId] ?? '').trim();
    if (!text) return;
    setSubmitting(true);
    const res = await client.respondChurchPrayer(churchId, prayerId, text);
    setSubmitting(false);
    if (res.ok) {
      setReplyDrafts({ ...replyDrafts, [prayerId]: '' });
      setFeedback({ tone: 'success', text: 'Resposta enviada ao pedido de oração.' });
      await loadAll();
    } else {
      setFeedback({ tone: 'danger', text: res.message || res.error || 'Erro ao responder.' });
    }
  };

  const handleInviteAction = async (action: 'activate' | 'pause' | 'resume' | 'rotate' | 'revoke') => {
    setSubmitting(true);
    const res = await client.manageChurchInvite(churchId, action);
    setSubmitting(false);
    if (!res.ok) {
      setFeedback({ tone: 'danger', text: res.message || res.error || 'Erro ao gerenciar convite.' });
      return;
    }
    if (res.data?.qrAssets?.joinUrl) {
      setLatestJoinUrl(res.data.qrAssets.joinUrl);
    }
    setFeedback({ tone: 'success', text: `Convite QR atualizado (${action}).` });
    await loadAll();
  };

  return (
    <View style={styles.root}>
      <ScreenHeader kicker="14 Elos · Mobile" title={churchName} onBack={onBack} />

      <ScrollView contentContainerStyle={styles.scroll}>
        {feedback ? (
          <StatusCallout
            tone={feedback.tone}
            title={feedback.tone === 'danger' ? 'Atenção' : 'Gestão'}
            message={feedback.text}
          />
        ) : null}

        <SegmentedTabs
          options={[
            { id: 'members', label: 'Membros' },
            { id: 'notices', label: 'Avisos' },
            { id: 'prayers', label: 'Orações' },
            { id: 'qr', label: 'QR' },
            { id: 'profile', label: 'Perfil' },
          ]}
          selected={tab}
          onSelect={setTab}
        />

        {loading ? (
          <LoadingState label="Validando permissões nos 14 elos..." />
        ) : tab === 'members' ? (
          <SectionCard>
            <Text style={styles.sectionTitle}>Vínculos da Igreja</Text>
            {memberships.length === 0 ? (
              <Text style={styles.body}>Nenhum vínculo listado.</Text>
            ) : (
              memberships.map((m) => (
                <View key={m.id} style={styles.row}>
                  <Text style={styles.itemTitle}>{m.display_name}</Text>
                  <InlineMeta parts={[`Estado: ${m.status}`]} />
                  {m.status === 'pending' ? (
                    <View style={styles.btnPair}>
                      <ActionButton
                        label="Aprovar"
                        variant="primary"
                        loading={submitting}
                        onPress={() => void handleDecide(m.id, 'active')}
                      />
                      <ActionButton
                        label="Recusar"
                        variant="outline"
                        loading={submitting}
                        onPress={() => void handleDecide(m.id, 'rejected')}
                      />
                    </View>
                  ) : m.status === 'active' ? (
                    <ActionButton
                      label="Revogar vínculo"
                      variant="danger"
                      loading={submitting}
                      onPress={() => void handleRevoke(m.id)}
                    />
                  ) : null}
                </View>
              ))
            )}
          </SectionCard>
        ) : tab === 'notices' ? (
          <>
            <SectionCard>
              <Text style={styles.sectionTitle}>Publicar Aviso (Pré-Mídia)</Text>
              <FieldInput
                label="Título"
                value={noticeTitle}
                onChangeText={setNoticeTitle}
                placeholder="Ex: Culto de Oração"
              />
              <FieldInput
                label="Texto do aviso"
                value={noticeBody}
                onChangeText={setNoticeBody}
                placeholder="Detalhes e horários..."
                multiline
              />
              <ActionButton
                label="Publicar aviso"
                loading={submitting}
                onPress={() => void handleCreateNotice()}
              />
            </SectionCard>
            <SectionCard>
              <Text style={styles.sectionTitle}>Avisos Publicados</Text>
              {contents.map((c) => (
                <View key={c.id} style={styles.row}>
                  <Text style={styles.itemTitle}>{c.title}</Text>
                  {c.body ? <Text style={styles.body}>{c.body}</Text> : null}
                </View>
              ))}
            </SectionCard>
          </>
        ) : tab === 'prayers' ? (
          <SectionCard>
            <Text style={styles.sectionTitle}>Caixa Pastoral / Equipe</Text>
            {prayers.length === 0 ? (
              <Text style={styles.body}>Nenhum pedido acessível para seu escopo.</Text>
            ) : (
              prayers.map((p) => (
                <View key={p.id} style={styles.row}>
                  <InlineMeta parts={[p.requester_name, p.visibility_level, p.status]} />
                  <Text style={styles.itemTitle}>{p.title}</Text>
                  <Text style={styles.body}>{p.body}</Text>
                  <FieldInput
                    label="Responder"
                    value={replyDrafts[p.id] ?? ''}
                    onChangeText={(txt) => setReplyDrafts({ ...replyDrafts, [p.id]: txt })}
                    placeholder="Escreva uma resposta pastoral..."
                  />
                  <ActionButton
                    label="Enviar resposta"
                    variant="secondary"
                    loading={submitting}
                    onPress={() => void handleRespondPrayer(p.id)}
                  />
                </View>
              ))
            )}
          </SectionCard>
        ) : tab === 'qr' ? (
          <SectionCard>
            <Text style={styles.sectionTitle}>Convite QR Oficial (https://arkaex.com.br)</Text>
            {latestJoinUrl ? (
              <StatusCallout
                tone="success"
                title="Link canônico gerado"
                message={latestJoinUrl}
              />
            ) : null}
            {invites.map((inv) => (
              <View key={inv.id} style={styles.row}>
                <InlineMeta parts={[`Prefixo: ${inv.tokenPrefix}`, `Estado: ${inv.status}`]} />
              </View>
            ))}
            <ActionButton
              label="Ativar convite inicial"
              variant="primary"
              loading={submitting}
              onPress={() => void handleInviteAction('activate')}
            />
            <ActionButton
              label="Pausar convite ativo"
              variant="outline"
              loading={submitting}
              onPress={() => void handleInviteAction('pause')}
            />
            <ActionButton
              label="Retomar convite pausado"
              variant="secondary"
              loading={submitting}
              onPress={() => void handleInviteAction('resume')}
            />
            <ActionButton
              label="Rotacionar código QR"
              variant="secondary"
              loading={submitting}
              onPress={() => void handleInviteAction('rotate')}
            />
            <ActionButton
              label="Revogar convite"
              variant="danger"
              loading={submitting}
              onPress={() => void handleInviteAction('revoke')}
            />
          </SectionCard>
        ) : (
          <SectionCard>
            <Text style={styles.sectionTitle}>Dados Públicos da Igreja</Text>
            <FieldInput label="Denominação" value={denomination} onChangeText={setDenomination} />
            <FieldInput label="Apresentação" value={bio} onChangeText={setBio} multiline />
            <ActionButton
              label={accepting ? 'Recebendo novos vínculos: SIM' : 'Recebendo novos vínculos: NÃO'}
              variant="outline"
              onPress={() => setAccepting(!accepting)}
            />
            <ActionButton
              label="Salvar alterações"
              variant="primary"
              loading={submitting}
              onPress={() => void handleSaveProfile()}
            />
          </SectionCard>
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
  btnPair: { gap: ARKA_SPACING.xs },
});
