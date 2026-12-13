// ============================================================================
// ARKA EX — Native Bottom Tab Navigation Bar (Thumb-Zone Anchor)
// Covers the 4 primary Categoria A journeys cleanly:
//   Explorar · Minha Igreja · Ler QR · Conta
// ============================================================================

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ARKA_COLORS, ARKA_TOUCH } from '../theme/tokens.ts';

export type MobileTabId = 'explore' | 'my_church' | 'qr_scan' | 'account';

const TABS: ReadonlyArray<{ id: MobileTabId; label: string; shortMark: string }> = [
  { id: 'explore', label: 'Explorar', shortMark: 'EX' },
  { id: 'my_church', label: 'Minha Igreja', shortMark: 'IG' },
  { id: 'qr_scan', label: 'Ler QR', shortMark: 'QR' },
  { id: 'account', label: 'Conta', shortMark: 'CT' },
];

export function BottomTabBar({
  activeTab,
  onSelectTab,
}: {
  activeTab: MobileTabId;
  onSelectTab: (tab: MobileTabId) => void;
}) {
  return (
    <View style={styles.bar}>
      {TABS.map((tab) => {
        const active = tab.id === activeTab;
        return (
          <Pressable
            key={tab.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onSelectTab(tab.id)}
            style={({ pressed }) => [styles.tabItem, pressed && styles.tabPressed]}
          >
            <View style={[styles.markBox, active && styles.markBoxActive]}>
              <Text style={[styles.markText, active && styles.markTextActive]}>
                {tab.shortMark}
              </Text>
            </View>
            <Text style={[styles.label, active && styles.labelActive]}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    minHeight: ARKA_TOUCH.tabBarHeight,
    backgroundColor: ARKA_COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: ARKA_COLORS.border,
    paddingHorizontal: 8,
    paddingTop: 6,
    paddingBottom: 8,
  },
  tabItem: {
    flex: 1,
    minHeight: ARKA_TOUCH.minIconHit,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  tabPressed: {
    opacity: 0.72,
  },
  markBox: {
    width: 28,
    height: 20,
    borderRadius: 6,
    backgroundColor: ARKA_COLORS.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markBoxActive: {
    backgroundColor: ARKA_COLORS.primary,
  },
  markText: {
    fontSize: 10,
    fontWeight: '700',
    color: ARKA_COLORS.inkMuted,
  },
  markTextActive: {
    color: ARKA_COLORS.white,
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    color: ARKA_COLORS.inkMuted,
  },
  labelActive: {
    color: ARKA_COLORS.primary,
  },
});
