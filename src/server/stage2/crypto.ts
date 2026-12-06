// ============================================================================
// ARKA EX — Stage 2 Server Password Hashing & Runtime Configuration
// Server-side scrypt password hashing + ephemeral JWT fallback (no hardcoded secrets)
// ============================================================================

import crypto from 'node:crypto';
import {
  getJwtValidationConfig,
  type JwtValidationConfig,
} from '../../../supabase/functions/_shared/security.ts';

let ephemeralRuntimeJwtSecret: string | null = null;

export interface Stage2RuntimeConfig {
  mode: 'supabase_remote' | 'isolated_pglite';
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
  supabaseServiceRoleKey: string | null;
  jwtSecret: string;
  jwtConfig: JwtValidationConfig;
  configuredAdminPasscode: string | null;
}

export function getStage2RuntimeConfig(): Stage2RuntimeConfig {
  const supabaseUrl = process.env.SUPABASE_URL?.trim() || null;
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY?.trim() || null;
  const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || null;
  const envJwtSecret = process.env.SUPABASE_JWT_SECRET?.trim() || null;
  const configuredAdminPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim() || null;

  let jwtSecret = envJwtSecret;
  if (!jwtSecret) {
    if (!ephemeralRuntimeJwtSecret) {
      ephemeralRuntimeJwtSecret = crypto.randomBytes(32).toString('hex');
    }
    jwtSecret = ephemeralRuntimeJwtSecret;
  }

  const isRemote = Boolean(supabaseUrl && supabaseAnonKey && supabaseServiceRoleKey && envJwtSecret);

  return {
    mode: isRemote ? 'supabase_remote' : 'isolated_pglite',
    supabaseUrl,
    supabaseAnonKey,
    supabaseServiceRoleKey,
    jwtSecret,
    jwtConfig: getJwtValidationConfig({
      issuer: process.env.ARKA_JWT_ISSUER?.trim() || 'arka-ex-auth',
      mobileAudience: process.env.ARKA_MOBILE_AUDIENCE?.trim() || 'arka_mobile',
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
