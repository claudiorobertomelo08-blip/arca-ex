// ============================================================================
// ARKA EX — Cadastro, Login, Recuperação e Google OAuth Mobile (Etapa 3)
// Preserva contexto institucional de origem sem criar vínculos silenciosos.
// Emite token 'mobile' via clientChannel: 'mobile' e cumpre OBS-38.
// ============================================================================

import React, { useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ArkaMobileClient } from '../core/mobileClient.ts';
import {
  ActionButton,
  FieldInput,
  ScreenHeader,
  SectionCard,
  SegmentedTabs,
  StatusCallout,
} from '../components/UiPrimitives.tsx';
import { ARKA_COLORS, ARKA_SPACING, ARKA_TYPOGRAPHY } from '../theme/tokens.ts';

type AuthMode = 'login' | 'signup' | 'recover';

export function AuthFlowScreen({
  client,
  pendingChurchOrigin,
  onBack,
  onAuthenticated,
}: {
  client: ArkaMobileClient;
  pendingChurchOrigin?: { id: string; slug: string; name: string } | null;
  onBack?: () => void;
  onAuthenticated: (accessToken: string, displayName: string) => void;
}) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [awaitingVerification, setAwaitingVerification] = useState(false);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'info' | 'success' | 'warning' | 'danger';
    title: string;
    message: string;
  } | null>(null);

  const handleLogin = async () => {
    setLoading(true);
    setFeedback(null);
    const res = await client.loginConsumer({
      email,
      password,
      churchId: pendingChurchOrigin?.id,
      churchSlug: pendingChurchOrigin?.slug,
    });
    setLoading(false);
    if (!res.ok || !res.data?.accessToken) {
      setFeedback({
        tone: 'danger',
        title: 'Falha ao entrar',
        message: res.message || res.error || 'Verifique e-mail e senha.',
      });
      return;
    }
    onAuthenticated(res.data.accessToken, res.data.account?.displayName ?? 'Membro ARKA EX');
  };

  const handleSignup = async () => {
    setLoading(true);
    setFeedback(null);
    const res = await client.signupConsumer({
      email,
      password,
      displayName,
      requireEmailVerification: true,
      churchId: pendingChurchOrigin?.id,
      churchSlug: pendingChurchOrigin?.slug,
    });
    setLoading(false);
    if (!res.ok || !res.data) {
      setFeedback({
        tone: 'danger',
        title: 'Falha no cadastro',
        message: res.message || res.error || 'Não foi possível criar sua conta.',
      });
      return;
    }
    if (res.data.outcome === 'verification_required') {
      setAwaitingVerification(true);
      if (res.data.sandboxVerificationCode) {
        setVerificationCode(res.data.sandboxVerificationCode);
      }
      setFeedback({
        tone: 'info',
        title: 'Confirme seu e-mail',
        message: res.data.message,
      });
      return;
    }
    if (res.data.accessToken) {
      onAuthenticated(res.data.accessToken, res.data.account?.displayName ?? displayName);
    }
  };

  const handleConfirmVerification = async () => {
    setLoading(true);
    setFeedback(null);
    const res = await client.verifyConsumerEmailSandbox(verificationCode);
    setLoading(false);
    if (!res.ok || !res.data?.accessToken) {
      setFeedback({
        tone: 'danger',
        title: 'Código inválido',
        message: res.message || res.error || 'Não foi possível validar o código.',
      });
      return;
    }
    onAuthenticated(res.data.accessToken, res.data.account?.displayName ?? displayName);
  };

  const handleRecover = async () => {
    setLoading(true);
    setFeedback(null);
    const res = await client.requestPasswordRecovery(email);
    setLoading(false);
    if (!res.ok) {
      setFeedback({
        tone: 'danger',
        title: 'Erro na solicitação',
        message: res.message || res.error || 'Tente novamente em instantes.',
      });
      return;
    }
    setFeedback({
      tone: 'success',
      title: 'Recuperação solicitada',
      message:
        res.data?.message ||
        'Se o e-mail estiver cadastrado com senha ativa, enviaremos instruções de redefinição.',
    });
  };

  const handleGoogleOAuth = async () => {
    setLoading(true);
    setFeedback(null);
    const startRes = await client.authenticateGoogleOAuth({
      action: 'start',
      churchId: pendingChurchOrigin?.id,
    });
    if (startRes.ok && startRes.data?.authorizeUrl) {
      setLoading(false);
      await Linking.openURL(startRes.data.authorizeUrl);
      return;
    }
    if (startRes.ok && startRes.data?.sandboxSimulation) {
      if (!email.trim()) {
        setLoading(false);
        setFeedback({
          tone: 'warning',
          title: 'Sandbox Google OAuth',
          message: 'Informe seu e-mail acima para simular a entrada Google no ambiente isolado.',
        });
        return;
      }
      const simRes = await client.authenticateGoogleOAuth({
        action: 'sandbox_google',
        email: email.trim(),
        emailVerified: true,
        providerSubject: `google_mobile_${email.trim().toLowerCase()}`,
        displayName: displayName.trim() || undefined,
        churchId: pendingChurchOrigin?.id,
      });
      setLoading(false);
      if (!simRes.ok || !simRes.data?.accessToken) {
        setFeedback({
          tone: 'danger',
          title: 'Erro Google OAuth',
          message: simRes.message || simRes.error || 'Não foi possível concluir com Google.',
        });
        return;
      }
      onAuthenticated(simRes.data.accessToken, simRes.data.account?.displayName ?? 'Membro ARKA EX');
      return;
    }
    setLoading(false);
    setFeedback({
      tone: 'danger',
      title: 'Google OAuth indisponível',
      message: startRes.message || startRes.error || 'Verifique a configuração GoTrue do servidor.',
    });
  };

  return (
    <View style={styles.root}>
      <ScreenHeader kicker="Conta Única" title="Entrar no ARKA EX" onBack={onBack} />

      <ScrollView contentContainerStyle={styles.scroll}>
        {pendingChurchOrigin ? (
          <StatusCallout
            tone="info"
            title="Origem preservada com segurança"
            message={`Você veio de ${pendingChurchOrigin.name}. Após entrar, o vínculo só será ativado mediante sua confirmação expressa.`}
          />
        ) : null}

        {feedback ? (
          <StatusCallout tone={feedback.tone} title={feedback.title} message={feedback.message} />
        ) : null}

        <SegmentedTabs
          options={[
            { id: 'login', label: 'Entrar' },
            { id: 'signup', label: 'Criar conta' },
            { id: 'recover', label: 'Recuperar' },
          ]}
          selected={mode}
          onSelect={(next) => {
            setMode(next);
            setAwaitingVerification(false);
            setFeedback(null);
          }}
        />

        {awaitingVerification ? (
          <SectionCard>
            <Text style={styles.cardTitle}>Verificação de E-mail</Text>
            <FieldInput
              label="Código de verificação"
              value={verificationCode}
              onChangeText={setVerificationCode}
              autoCapitalize="none"
              placeholder="Cole o código de verificação"
            />
            <ActionButton
              label="Confirmar e concluir acesso"
              loading={loading}
              onPress={() => void handleConfirmVerification()}
            />
          </SectionCard>
        ) : (
          <SectionCard>
            {mode === 'signup' ? (
              <FieldInput
                label="Seu nome"
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Nome de exibição"
              />
            ) : null}

            <FieldInput
              label="E-mail"
              value={email}
              onChangeText={setEmail}
              placeholder="voce@exemplo.com"
              keyboardType="email-address"
              autoCapitalize="none"
            />

            {mode !== 'recover' ? (
              <FieldInput
                label="Senha"
                value={password}
                onChangeText={setPassword}
                placeholder="Mínimo de 8 caracteres"
                secureTextEntry
                autoCapitalize="none"
              />
            ) : null}

            {mode === 'login' ? (
              <ActionButton label="Entrar com E-mail" loading={loading} onPress={() => void handleLogin()} />
            ) : mode === 'signup' ? (
              <ActionButton
                label="Criar conta gratuita"
                loading={loading}
                onPress={() => void handleSignup()}
              />
            ) : (
              <ActionButton
                label="Solicitar redefinição de senha"
                loading={loading}
                onPress={() => void handleRecover()}
              />
            )}

            {mode !== 'recover' ? (
              <>
                <View style={styles.divider} />
                <ActionButton
                  label="Continuar com Google"
                  variant="outline"
                  loading={loading}
                  onPress={() => void handleGoogleOAuth()}
                />
                <Text style={styles.obsNote}>
                  Conta Google mantém login exclusivo via Google, sem criação de senha paralela (OBS-38).
                </Text>
              </>
            ) : null}
          </SectionCard>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ARKA_COLORS.canvas },
  scroll: { padding: ARKA_SPACING.md, gap: ARKA_SPACING.md, paddingBottom: ARKA_SPACING.xl },
  cardTitle: { ...ARKA_TYPOGRAPHY.h2, color: ARKA_COLORS.ink },
  divider: { height: 1, backgroundColor: ARKA_COLORS.border, marginVertical: 4 },
  obsNote: { ...ARKA_TYPOGRAPHY.caption, color: ARKA_COLORS.inkSoft },
});
