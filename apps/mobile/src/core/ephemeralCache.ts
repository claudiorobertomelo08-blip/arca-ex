// ============================================================================
// ARKA EX — Expo Ephemeral Mobile Cache (Governança §8 Compliance)
// Enforces:
//   - NEVER caches sensitive data offline: invite secrets, tokens, passwords,
//     financial data, pastoral_only prayers, or private contact emails/phones
//   - Deterministic TTL expiration
//   - Full synchronous wipe on logout (`purgeAllOnLogout`)
// ============================================================================

const FORBIDDEN_CACHE_KEY_PATTERN =
  /(invite.?code|raw.?code|secret|token|password|jwt|cookie|financial|billing|pastoral.?only|auth.?email|auth.?phone)/i;

const FORBIDDEN_VALUE_KEY_PATTERN =
  /(inviteCode|rawCode|invite_code|serverProof|invite_code_hash|accessToken|refreshToken|password|pastoral_only|auth_email|auth_phone)/i;

interface CacheEntry<T> {
  value: T;
  expiresAtMs: number;
}

export class EphemeralMobileCache {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly defaultTtlMs: number;

  constructor(defaultTtlMs = 2 * 60_000) {
    this.defaultTtlMs = defaultTtlMs;
  }

  set<T>(key: string, value: T, nowMs = Date.now(), ttlMs = this.defaultTtlMs): void {
    if (!key || FORBIDDEN_CACHE_KEY_PATTERN.test(key)) {
      throw new Error('FORBIDDEN_SENSITIVE_MOBILE_CACHE_KEY');
    }
    const serialized = JSON.stringify(value);
    if (serialized && FORBIDDEN_VALUE_KEY_PATTERN.test(serialized)) {
      throw new Error('FORBIDDEN_SENSITIVE_MOBILE_CACHE_PAYLOAD');
    }
    this.store.set(key, {
      value: JSON.parse(serialized) as T,
      expiresAtMs: nowMs + Math.max(1_000, ttlMs),
    });
  }

  get<T>(key: string, nowMs = Date.now()): T | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (nowMs >= entry.expiresAtMs) {
      this.store.delete(key);
      return null;
    }
    return entry.value as T;
  }

  delete(key: string): void {
    this.store.delete(key);
  }

  /** Must be invoked synchronously on every logout / session revocation. */
  purgeAllOnLogout(): number {
    const cleared = this.store.size;
    this.store.clear();
    return cleared;
  }

  size(): number {
    return this.store.size;
  }
}
