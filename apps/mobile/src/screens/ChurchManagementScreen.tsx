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

type MgmtTab = 'profile' | 'members' | 'governance' | 'notices' | 'prayers' | 'qr';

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
  const [latestJoinPath, setLatestJoinPath] = useState<string | null>(null);
  const [qrSvgSize, setQrSvgSize] = useState<number | null>(null);

  const [units, setUnits] = useState<Array<{ id: string; name: string; is_headquarters: boolean }>>([]);
  const [ministries, setMinistries] = useState<Array<{ id: string; name: string }>>([]);
  const [roles, setRoles] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [assignments, setAssignments] = useState<
    Array<{ id: string; role_name: string; member_name: string; scope_type: string; revoked_at: string | null }>
  >([]);

  const [newUnitName, setNewUnitName] = useState('');
  const [newMinistryName, setNewMinistryName] = useState('');
  const [newRoleCode, setNewRoleCode] = useState('');
  const [newRoleName, setNewRoleName] = useState('');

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

    const [memRes, contRes, prayRes, invRes, govRes] = await Promise.all([
      client.listChurchMemberships(churchId),
      client.listChurchContents(churchId),
      client.listChurchPrayers(churchId),
      client.listChurchInvites(churchId),
      client.getChurchGovernance(churchId),
    ]);
    setLoading(false);

    if (memRes.ok && memRes.data) setMemberships(memRes.data.memberships);
    if (contRes.ok && contRes.data) setContents(contRes.data.contents);
    if (prayRes.ok && prayRes.data) setPrayers(prayRes.data.requests);
    if (invRes.ok && invRes.data) setInvites(invRes.data.invites);
    if (govRes.ok && govRes.data) {
      setUnits(govRes.data.units);
      setMinistries(govRes.data.ministries);
      setRoles(govRes.data.roles);
      setAssignments(govRes.data.assignments);
    }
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
    setQrSvgSize(null);
    const res = await client.manageChurchInvite(churchId, action);
    setSubmitting(false);
    if (!res.ok) {
      setFeedback({ tone: 'danger', text: res.message || res.error || 'Erro ao gerenciar convite.' });
      return;
    }
    if (res.data?.qrAssets?.joinUrl) {
      setLatestJoinUrl(res.data.qrAssets.joinUrl);
    }
    if (res.data?.joinPath) {
      setLatestJoinPath(res.data.joinPath);
    } else if (action === 'revoke') {
      setLatestJoinPath(null);
      setLatestJoinUrl(null);
    }
    setFeedback({ tone: 'success', text: `Convite QR atualizado (${action}).` });
    await loadAll();
  };

  const handleVerifyQrSvg = async () => {
    if (!latestJoinPath) return;
    setSubmitting(true);
    const res = await client.downloadChurchInviteQrSvg(churchId, latestJoinPath);
    setSubmitting(false);
    if (!res.ok || !res.data?.svg) {
      setFeedback({ tone: 'danger', text: res.message || res.error || 'Erro ao validar SVG do QR.' });
      return;
    }
    setQrSvgSize(res.data.svg.length);
    setFeedback({ tone: 'success', text: 'SVG oficial do QR validado via endpoint institucional.' });
  };

  const handleCreateUnit = async () => {
    if (newUnitName.trim().length < 2) return;
    setSubmitting(true);
    const res = await client.createChurchUnit(churchId, { name: newUnitName.trim() });
    setSubmitting(false);
    if (res.ok) {
      setNewUnitName('');
      setFeedback({ tone: 'success', text: 'Unidade institucional criada.' });
      await loadAll();
    } else {
      setFeedback({ tone: 'danger', text: res.message || res.error || 'Sem permissão nos 14 elos.' });
    }
  };

  const handleCreateMinistry = async () => {
    if (newMinistryName.trim().length < 2) return;
    setSubmitting(true);
    const res = await client.createChurchMinistry(churchId, { name: newMinistryName.trim() });
    setSubmitting(false);
    if (res.ok) {
      setNewMinistryName('');
      setFeedback({ tone: 'success', text: 'Ministério criado na igreja.' });
      await loadAll();
    } else {
      setFeedback({ tone: 'danger', text: res.message || res.error || 'Sem permissão nos 14 elos.' });
    }
  };

  const handleCreateRole = async () => {
    if (newRoleCode.trim().length < 2 || newRoleName.trim().length < 2) return;
    setSubmitting(true);
    const res = await client.createChurchRole(churchId, {
      code: newRoleCode.trim(),
      name: newRoleName.trim(),
      resource_code: 'church_contents',
      permission_code: 'manage_contents',
      action_code: 'create',
      allowed_data_tier: 'authorized_team',
    });
    setSubmitting(false);
    if (res.ok) {
      setNewRoleCode('');
      setNewRoleName('');
      setFeedback({ tone: 'success', text: 'Cargo institucional criado nos 14 elos.' });
      await loadAll();
    } else {
      setFeedback({ tone: 'danger', text: res.message || res.error || 'Sem permissão nos 14 elos.' });
    }
  };

  const handleAssignFirstActive = async (roleId: string, membershipId: string) => {
    setSubmitting(true);
    const res = await client.assignChurchRole(churchId, {
      membership_id: membershipId,
      role_id: roleId,
      scope_type: 'church',
      context_type: 'church',
    });
    setSubmitting(false);
    if (res.ok) {
      setFeedback({ tone: 'success', text: 'Cargo atribuído na cadeia dos 14 elos.' });
      await loadAll();
    } else {
      setFeedback({ tone: 'danger', text: res.message || res.error || 'Erro ao atribuir cargo.' });
    }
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
            { id: 'governance', label: 'Elos' },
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
        ) : tab === 'governance' ? (
          <>
            <SectionCard>
              <Text style={styles.sectionTitle}>Unidades e Ministérios (14 Elos)</Text>
              {units.map((u) => (
                <View key={u.id} style={styles.row}>
                  <Text style={styles.itemTitle}>{u.name}</Text>
                  <InlineMeta parts={[u.is_headquarters ? 'Sede' : 'Unidade']} />
                </View>
              ))}
              <FieldInput
                label="Nova unidade"
                value={newUnitName}
                onChangeText={setNewUnitName}
                placeholder="Ex: Congregação Norte"
              />
              <ActionButton
                label="Criar unidade"
                variant="secondary"
                loading={submitting}
                onPress={() => void handleCreateUnit()}
              />
              {ministries.map((m) => (
                <View key={m.id} style={styles.row}>
                  <Text style={styles.itemTitle}>{m.name}</Text>
                  <InlineMeta parts={['Ministério']} />
                </View>
              ))}
              <FieldInput
                label="Novo ministério"
                value={newMinistryName}
                onChangeText={setNewMinistryName}
                placeholder="Ex: Ministério de Recepção"
              />
              <ActionButton
                label="Criar ministério"
                variant="secondary"
                loading={submitting}
                onPress={() => void handleCreateMinistry()}
              />
            </SectionCard>

            <SectionCard>
              <Text style={styles.sectionTitle}>Cargos e Atribuições</Text>
              <FieldInput
                label="Código do cargo"
                value={newRoleCode}
                onChangeText={setNewRoleCode}
                autoCapitalize="none"
                placeholder="ex: editor_avisos"
              />
              <FieldInput
                label="Nome do cargo"
                value={newRoleName}
                onChangeText={setNewRoleName}
                placeholder="Ex: Editor de Avisos"
              />
              <ActionButton
                label="Criar cargo"
                loading={submitting}
                onPress={() => void handleCreateRole()}
              />
              {roles.map((r) => {
                const firstActiveMember = memberships.find((m) => m.status === 'active');
                return (
                  <View key={r.id} style={styles.row}>
                    <Text style={styles.itemTitle}>{r.name}</Text>
                    <InlineMeta parts={[`Código: ${r.code}`]} />
                    {firstActiveMember ? (
                      <ActionButton
                        label={`Atribuir a ${firstActiveMember.display_name}`}
                        variant="outline"
                        loading={submitting}
                        onPress={() => void handleAssignFirstActive(r.id, firstActiveMember.id)}
                      />
                    ) : null}
                  </View>
                );
              })}
              {assignments.map((a) => (
                <View key={a.id} style={styles.row}>
                  <Text style={styles.itemTitle}>
                    {a.member_name} · {a.role_name}
                  </Text>
                  <InlineMeta
                    parts={[a.scope_type, a.revoked_at ? 'Revogado' : 'Ativo']}
                  />
                </View>
              ))}
            </SectionCard>
          </>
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
            {latestJoinPath ? (
              <ActionButton
                label="Baixar SVG oficial do QR"
                variant="outline"
                loading={submitting}
                onPress={() => void handleVerifyQrSvg()}
              />
            ) : null}
            {qrSvgSize !== null ? (
              <StatusCallout
                tone="info"
                title="SVG oficial gerado"
                message={`Arquivo vetorial SVG validado (${qrSvgSize} bytes) com origem https://arkaex.com.br.`}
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
