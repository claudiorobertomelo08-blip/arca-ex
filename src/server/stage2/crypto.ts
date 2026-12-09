// ============================================================================
// ARKA EX — Stage 2 Server Password Hashing & Runtime Configuration
// ISOLATED BUILD ADAPTER NOTICE:
//   - Local scrypt hashing and local HS256 JWT issuance belong strictly to the
//     isolated PGlite build adapter (Stage 2 sandbox).
//   - They DO NOT replace production Supabase Auth / GoTrue or GoTrue MFA.
// ============================================================================

import crypto from 'node:crypto';
import {
  getJwtValidationConfig,
  type JwtValidationConfig,
} from '../../../supabase/functions/_shared/security.ts';

let ephemeralRuntimeJwtSecret: string | null = null;

export interface Stage2RuntimeConfig {
  /** Strictly 'isolated_pglite' while backed by PGlite + local credential adapter. */
  mode: 'isolated_pglite';
  adapterKind: 'isolated_pglite_local_auth';
  /** Indicates only whether SUPABASE_* env vars are present; does NOT mean remote DB/GoTrue is wired. */
  remoteSupabaseConfigured: boolean;
  /** Always false in the PGlite adapter (plaintext TOTP secret & demo seed data are NOT production-ready). */
  productionAuthReady: false;
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
  supabaseServiceRoleKey: string | null;
  jwtSecret: string;
  jwtConfig: JwtValidationConfig;
  configuredAdminPasscode: string | null;
}

export function getStage2RuntimeConfig(): Stage2RuntimeConfig {
  if (process.env.ARKA_FAIL_IF_ISOLATED_ADAPTER === 'true') {
    throw new Error(
      'ISOLATED_PGLITE_ADAPTER_ACTIVE_REMOTE_NOT_WIRED: Stage 2 currently runs only on the isolated PGlite adapter.',
    );
  }

  const supabaseUrl = process.env.SUPABASE_URL?.trim() || null;
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY?.trim() || null;
  const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || null;
  const envJwtSecret = process.env.SUPABASE_JWT_SECRET?.trim() || null;
  const internalJwtSecret = process.env.ARKA_INTERNAL_JWT_SECRET?.trim() || null;
  const configuredAdminPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim() || null;

  let jwtSecret = internalJwtSecret ?? envJwtSecret;
  if (!jwtSecret) {
    if (!ephemeralRuntimeJwtSecret) {
      ephemeralRuntimeJwtSecret = crypto.randomBytes(32).toString('hex');
    }
    jwtSecret = ephemeralRuntimeJwtSecret;
  }

  const remoteSupabaseConfigured = Boolean(
    supabaseUrl && supabaseAnonKey && supabaseServiceRoleKey && envJwtSecret,
  );

  return {
    // Honest runtime declaration: PGlite engine + local auth adapter ALWAYS operates in isolated_pglite mode
    // regardless of whether SUPABASE_* env vars are present in the environment.
    mode: 'isolated_pglite',
    adapterKind: 'isolated_pglite_local_auth',
    remoteSupabaseConfigured,
    productionAuthReady: false,
    supabaseUrl,
    supabaseAnonKey,
    supabaseServiceRoleKey,
    jwtSecret,
    jwtConfig: getJwtValidationConfig({
      issuer: process.env.ARKA_JWT_ISSUER?.trim() || 'arka-ex-auth',
      mobileAudience: process.env.ARKA_MOBILE_AUDIENCE?.trim() || 'arka_mobile',
      webConsumerAudience: process.env.ARKA_WEB_CONSUMER_AUDIENCE?.trim() || 'arka_web_consumer',
      adminAudience: process.env.ARKA_ADMIN_AUDIENCE?.trim() || 'arka_web_admin',
    }),
    configuredAdminPasscode,
  };
}

export function hashPasswordScrypt(password: string): string {
  if (password.length < 8) {
    throw new Error('PASSWORD_TOO_SHORT_MIN_8');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}
