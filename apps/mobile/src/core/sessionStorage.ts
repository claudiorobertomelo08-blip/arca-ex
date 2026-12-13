// ============================================================================
// ARKA EX — Mobile Secure Session Persistence (expo-secure-store)
// Stores ONLY the active mobile JWT and active church context ID.
// NEVER stores raw QR invite codes (#c=), pastoral_only prayers, or private PII.
// ============================================================================

import * as SecureStore from 'expo-secure-store';

const KEY_ACCESS_TOKEN = 'arka_mobile_access_token_v1';
const KEY_ACTIVE_CHURCH_ID = 'arka_mobile_active_church_v1';

const memoryFallback = new Map<string, string>();

function assertNoInviteSecret(value: string): void {
  if (/(#c=|inviteCode|rawCode|serverProof)/i.test(value)) {
    throw new Error('FORBIDDEN_INVITE_SECRET_PERSISTENCE');
  }
}

async function secureSet(key: string, value: string): Promise<void> {
  assertNoInviteSecret(value);
  memoryFallback.set(key, value);
  try {
    await SecureStore.setItemAsync(key, value);
  } catch {
    // Web / non-native preview fallback keeps memory-only token
  }
}

async function secureGet(key: string): Promise<string | null> {
  try {
    const val = await SecureStore.getItemAsync(key);
    if (val) {
      memoryFallback.set(key, val);
      return val;
    }
  } catch {
    // Ignore when SecureStore is unavailable
  }
  return memoryFallback.get(key) ?? null;
}

async function secureDelete(key: string): Promise<void> {
  memoryFallback.delete(key);
  try {
    await SecureStore.deleteItemAsync(key);
  } catch {
    // Ignore when SecureStore is unavailable
  }
}

export interface PersistedMobileSession {
  accessToken: string;
  activeChurchId: string | null;
}

export async function loadPersistedSession(): Promise<PersistedMobileSession | null> {
  const accessToken = await secureGet(KEY_ACCESS_TOKEN);
  if (!accessToken) return null;
  const activeChurchId = await secureGet(KEY_ACTIVE_CHURCH_ID);
  return {
    accessToken,
    activeChurchId: activeChurchId || null,
  };
}

export async function savePersistedSession(
  accessToken: string,
  activeChurchId: string | null,
): Promise<void> {
  await secureSet(KEY_ACCESS_TOKEN, accessToken);
  if (activeChurchId) {
    await secureSet(KEY_ACTIVE_CHURCH_ID, activeChurchId);
  } else {
    await secureDelete(KEY_ACTIVE_CHURCH_ID);
  }
}

export async function savePersistedActiveChurch(churchId: string | null): Promise<void> {
  if (churchId) {
    await secureSet(KEY_ACTIVE_CHURCH_ID, churchId);
  } else {
    await secureDelete(KEY_ACTIVE_CHURCH_ID);
  }
}

export async function clearPersistedSession(): Promise<void> {
  await secureDelete(KEY_ACCESS_TOKEN);
  await secureDelete(KEY_ACTIVE_CHURCH_ID);
}
