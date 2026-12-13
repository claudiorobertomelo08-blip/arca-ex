// ============================================================================
// ARKA EX — Reusable Native Touch UI Primitives (Etapa 3)
// Enforces 48dp minimum touch targets, zero decorative pills, clear contrast,
// inline `·` metadata separation, and semantic callouts with explicit text.
// ============================================================================

import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { ARKA_COLORS, ARKA_RADII, ARKA_SPACING, ARKA_TOUCH, ARKA_TYPOGRAPHY } from '../theme/tokens.ts';

export function ScreenHeader({
  title,
  kicker,
  onBack,
  rightAction,
}: {
  title: string;
  kicker?: string;
  onBack?: () => void;
  rightAction?: React.ReactNode;
}) {
  return (
    <View style={styles.header}>
      <View style={styles.headerSide}>
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Voltar"
            onPress={onBack}
            style={({ pressed }) => [styles.backButton, pressed && styles.pressedSoft]}
          >
            <Text style={styles.backButtonText}>Voltar</Text>
          </Pressable>
        ) : (
          <Text style={styles.brandMark}>ARKA EX</Text>
        )}
      </View>

      <View style={styles.headerCenter}>
        {kicker ? <Text style={styles.headerKicker}>{kicker}</Text> : null}
        <Text numberOfLines={1} style={styles.headerTitle}>
          {title}
        </Text>
      </View>

      <View style={[styles.headerSide, styles.headerRight]}>{rightAction}</View>
    </View>
  );
}

export function SectionCard({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function ActionButton({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'outline' | 'danger';
  disabled?: boolean;
  loading?: boolean;
}) {
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.btnBase,
        variant === 'primary' && styles.btnPrimary,
        variant === 'secondary' && styles.btnSecondary,
        variant === 'outline' && styles.btnOutline,
        variant === 'danger' && styles.btnDanger,
        isDisabled && styles.btnDisabled,
        pressed && !isDisabled && styles.btnPressed,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={variant === 'outline' || variant === 'secondary' ? ARKA_COLORS.primary : ARKA_COLORS.white}
        />
      ) : (
        <Text
          style={[
            styles.btnText,
            variant === 'primary' && styles.btnTextLight,
            variant === 'secondary' && styles.btnTextPrimary,
            variant === 'outline' && styles.btnTextDark,
            variant === 'danger' && styles.btnTextLight,
          ]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

export function StatusCallout({
  tone,
  title,
  message,
}: {
  tone: 'info' | 'success' | 'warning' | 'danger';
  title: string;
  message: string;
}) {
  const palette =
    tone === 'success'
      ? { bg: ARKA_COLORS.successSoft, border: ARKA_COLORS.successBorder, fg: ARKA_COLORS.success }
      : tone === 'warning'
        ? { bg: ARKA_COLORS.warningSoft, border: ARKA_COLORS.warningBorder, fg: ARKA_COLORS.warning }
        : tone === 'danger'
          ? { bg: ARKA_COLORS.dangerSoft, border: ARKA_COLORS.dangerBorder, fg: ARKA_COLORS.danger }
          : { bg: ARKA_COLORS.primarySoft, border: ARKA_COLORS.primaryBorder, fg: ARKA_COLORS.primary };

  return (
    <View
      style={[
        styles.callout,
        { backgroundColor: palette.bg, borderColor: palette.border },
      ]}
    >
      <Text style={[styles.calloutTitle, { color: palette.fg }]}>{title}</Text>
      <Text style={[styles.calloutBody, { color: palette.fg }]}>{message}</Text>
    </View>
  );
}

export function FieldInput({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry,
  multiline,
  keyboardType,
  autoCapitalize = 'sentences',
}: {
  label: string;
  value: string;
  onChangeText: (val: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
  multiline?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
}) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={ARKA_COLORS.inkSoft}
        secureTextEntry={secureTextEntry}
        multiline={multiline}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        style={[styles.input, multiline && styles.inputMultiline]}
      />
    </View>
  );
}

export function SegmentedTabs<T extends string>({
  options,
  selected,
  onSelect,
}: {
  options: ReadonlyArray<{ id: T; label: string }>;
  selected: T;
  onSelect: (id: T) => void;
}) {
  return (
    <View style={styles.segmentRow}>
      {options.map((opt) => {
        const active = opt.id === selected;
        return (
          <Pressable
            key={opt.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(opt.id)}
            style={({ pressed }) => [
              styles.segmentTab,
              active && styles.segmentTabActive,
              pressed && !active && styles.pressedSoft,
            ]}
          >
            <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function InlineMeta({ parts }: { parts: Array<string | null | undefined> }) {
  const clean = parts.map((p) => (p ?? '').trim()).filter(Boolean);
  if (clean.length === 0) return null;
  return <Text style={styles.inlineMeta}>{clean.join(' · ')}</Text>;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <SectionCard style={styles.emptyBox}>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyBody}>{description}</Text>
      {actionLabel && onAction ? (
        <View style={styles.emptyBtnWrap}>
          <ActionButton label={actionLabel} onPress={onAction} variant="outline" />
        </View>
      ) : null}
    </SectionCard>
  );
}

export function LoadingState({ label = 'Carregando dados...' }: { label?: string }) {
  return (
    <View style={styles.loadingWrap}>
      <ActivityIndicator size="large" color={ARKA_COLORS.primary} />
      <Text style={styles.loadingText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: ARKA_TOUCH.headerHeight,
    paddingHorizontal: ARKA_SPACING.md,
    paddingVertical: ARKA_SPACING.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: ARKA_COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: ARKA_COLORS.border,
  },
  headerSide: {
    minWidth: 74,
    justifyContent: 'center',
  },
  headerRight: {
    alignItems: 'flex-end',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: ARKA_SPACING.xs,
  },
  brandMark: {
    ...ARKA_TYPOGRAPHY.kicker,
    color: ARKA_COLORS.primary,
  },
  headerKicker: {
    ...ARKA_TYPOGRAPHY.kicker,
    fontSize: 10,
    color: ARKA_COLORS.bronze,
  },
  headerTitle: {
    ...ARKA_TYPOGRAPHY.title,
    color: ARKA_COLORS.ink,
  },
  backButton: {
    minHeight: ARKA_TOUCH.minIconHit,
    justifyContent: 'center',
    paddingRight: ARKA_SPACING.sm,
  },
  backButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: ARKA_COLORS.primary,
  },
  card: {
    backgroundColor: ARKA_COLORS.surface,
    borderRadius: ARKA_RADII.card,
    borderWidth: 1,
    borderColor: ARKA_COLORS.border,
    padding: ARKA_SPACING.md,
    gap: ARKA_SPACING.sm,
  },
  btnBase: {
    minHeight: ARKA_TOUCH.minHitHeight,
    borderRadius: ARKA_RADII.control,
    paddingHorizontal: ARKA_SPACING.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPrimary: {
    backgroundColor: ARKA_COLORS.primary,
  },
  btnSecondary: {
    backgroundColor: ARKA_COLORS.primarySoft,
    borderWidth: 1,
    borderColor: ARKA_COLORS.primaryBorder,
  },
  btnOutline: {
    backgroundColor: ARKA_COLORS.surface,
    borderWidth: 1,
    borderColor: ARKA_COLORS.borderStrong,
  },
  btnDanger: {
    backgroundColor: ARKA_COLORS.danger,
  },
  btnDisabled: {
    opacity: 0.55,
  },
  btnPressed: {
    opacity: 0.88,
  },
  btnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  btnTextLight: {
    color: ARKA_COLORS.white,
  },
  btnTextPrimary: {
    color: ARKA_COLORS.primary,
  },
  btnTextDark: {
    color: ARKA_COLORS.ink,
  },
  callout: {
    borderRadius: ARKA_RADII.control,
    borderWidth: 1,
    padding: ARKA_SPACING.sm,
    gap: 4,
  },
  calloutTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  calloutBody: {
    fontSize: 13,
    lineHeight: 19,
  },
  fieldWrap: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: ARKA_COLORS.ink,
  },
  input: {
    minHeight: ARKA_TOUCH.minHitHeight,
    borderRadius: ARKA_RADII.control,
    borderWidth: 1,
    borderColor: ARKA_COLORS.borderStrong,
    backgroundColor: ARKA_COLORS.surface,
    paddingHorizontal: ARKA_SPACING.sm,
    paddingVertical: 10,
    fontSize: 15,
    color: ARKA_COLORS.ink,
  },
  inputMultiline: {
    minHeight: 96,
    textAlignVertical: 'top',
  },
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: ARKA_COLORS.surfaceMuted,
    borderRadius: ARKA_RADII.control,
    padding: 4,
    gap: 4,
  },
  segmentTab: {
    flex: 1,
    minHeight: 40,
    borderRadius: ARKA_RADII.control - 3,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  segmentTabActive: {
    backgroundColor: ARKA_COLORS.surface,
    borderWidth: 1,
    borderColor: ARKA_COLORS.border,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '600',
    color: ARKA_COLORS.inkMuted,
  },
  segmentTextActive: {
    color: ARKA_COLORS.primary,
  },
  inlineMeta: {
    ...ARKA_TYPOGRAPHY.caption,
    color: ARKA_COLORS.inkMuted,
  },
  emptyBox: {
    alignItems: 'flex-start',
  },
  emptyTitle: {
    ...ARKA_TYPOGRAPHY.title,
    color: ARKA_COLORS.ink,
  },
  emptyBody: {
    ...ARKA_TYPOGRAPHY.body,
    color: ARKA_COLORS.inkMuted,
  },
  emptyBtnWrap: {
    width: '100%',
    marginTop: 4,
  },
  loadingWrap: {
    paddingVertical: ARKA_SPACING.xl,
    alignItems: 'center',
    gap: ARKA_SPACING.sm,
  },
  loadingText: {
    ...ARKA_TYPOGRAPHY.body,
    color: ARKA_COLORS.inkMuted,
  },
  pressedSoft: {
    opacity: 0.72,
  },
});
