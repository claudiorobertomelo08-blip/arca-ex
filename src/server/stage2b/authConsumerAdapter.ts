// ============================================================================
// ARKA EX — Stage 2B Consumer Auth Adapter & Origin Context (Bloco B4)
// Supports:
//   - Production contract: Supabase GoTrue / Auth API adapter (env-configured)
//   - Isolated sandbox adapter: PGlite + auth.users/identities + 000200 triggers
//     (STRICTLY dev/test only — NEVER permitted when NODE_ENV=production)
// Enforces:
//   - Fail-closed 503 when production GoTrue or secrets are missing
//   - PKCE S256 + sealed ark_oauth_state + /auth/v1/user verification on GoTrue OAuth
//   - 1:1 identity convergence in public.accounts (person_ref preserved)
//   - OBS-38 (Google-only accounts NEVER get/reset a parallel local password)
//   - capability: 'web_consumer' & aud: 'arka_web_consumer' strictly (internal JWT)
//   - Zero silent church_memberships creation
//   - Cryptographic ark_origin_ctx preservation + strict anti-Open-Redirect
// ============================================================================

import crypto from 'node:crypto';
import {
  InviteStateNonceStore,
  constantTimeEqual,
  generatePkcePair,
  getInviteServerSecrets,
  redactInviteSecrets,
  sanitizeAuditMetadata,
  sealInviteStateEnvelope,
  sealOAuthStateEnvelope,
  signHs256Jwt,
  verifyAndUnsealInviteStateEnvelope,
  verifyExternalSupabaseJwt,
  type InviteServerSecrets,
  type PreservedInviteStatePayload,
} from '../../../supabase/functions/_shared/security.ts';
import type {
  AuthConsumerMode,
  ConsumerAccountSnapshot,
  ConsumerAuthResult,
  ConsumerLoginInput,
  ConsumerOAuthInput,
  ConsumerRecoveryInput,
  ConsumerSignupInput,
  OriginValidationResult,
} from '../../types/stage2b.ts';
import {
  getStage2RuntimeConfig,
  hashPasswordScrypt,
  verifyPasswordScrypt,
  type Stage2RuntimeConfig,
} from '../stage2/crypto.ts';
import type { Stage2Db } from '../stage2/db.ts';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CHURCH_SLUG_REGEX = /^[a-z0-9][a-z0-9-]{0,126}[a-z0-9]?$/;

export const ARK_ORIGIN_COOKIE_NAME = 'ark_origin_ctx';
export const ARK_OAUTH_STATE_COOKIE_NAME = 'ark_oauth_state';
export const ARK_CONSUMER_SESSION_COOKIE_NAME = 'ark_consumer_session';

export const GENERIC_RECOVERY_MESSAGE =
  'Se o endereço informado estiver apto para recuperação por senha, as instruções foram encaminhadas.';

export const GENERIC_ANTI_ENUMERATION_SIGNUP_MESSAGE =
  'Se o endereço informado puder ser cadastrado, as instruções de acesso foram preparadas.';

export interface ConsumerAuthRuntimeResolution {
  mode: AuthConsumerMode;
  nodeEnv: string;
  sandboxAllowed: boolean;
  sandboxRequestedExplicitly: boolean;
  sandboxForbiddenInProduction: boolean;
  gotrueConfigured: boolean;
}

export interface AuthConsumerAdapter {
  readonly mode: AuthConsumerMode;
  readonly productionAuthReady: boolean;
  signupWithEmail(input: ConsumerSignupInput): Promise<ConsumerAuthResult>;
  confirmEmailVerification(input: {
    verificationCode: string;
    targetCapability?: 'web_consumer' | 'mobile';
    nowMs?: number;
  }): Promise<ConsumerAuthResult>;
  loginWithEmail(input: ConsumerLoginInput): Promise<ConsumerAuthResult>;
  authenticateWithGoogleOAuth(input: ConsumerOAuthInput): Promise<ConsumerAuthResult>;
  requestRecovery(input: ConsumerRecoveryInput): Promise<ConsumerAuthResult>;
}

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

function isValidEmail(raw: string): boolean {
  return raw.length >= 5 && raw.length <= 254 && EMAIL_REGEX.test(raw);
}

function resolveConfiguredPublicCallbackUrl(explicitUrl?: string): string | null {
  const direct = (explicitUrl ?? process.env.ARKA_PUBLIC_CALLBACK_URL ?? '').trim();
  if (direct) {
    try {
      const parsed = new URL(direct);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
    } catch {
      return null;
    }
    return null;
  }

  const origin = (process.env.ARKA_PUBLIC_ORIGIN ?? '').trim();
  if (origin) {
    try {
      const parsed = new URL(origin);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return `${parsed.origin.replace(/\/+$/, '')}/auth/callback`;
      }
    } catch {
      return null;
    }
  }

  return null;
}

async function signSandboxVerificationCode(
  accountId: string,
  expMs: number,
  secret: string,
): Promise<string> {
  const payload = `${accountId.toLowerCase()}.${expMs}`;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`arka-sandbox-verify-v1:${payload}`));
  const hex = Buffer.from(sig).toString('hex');
  return `${payload}.${hex}`;
}

async function verifySandboxVerificationCode(
  code: string,
  secret: string,
  nowMs: number,
): Promise<{ accountId: string } | null> {
  const parts = code.trim().split('.');
  if (parts.length !== 3) return null;
  const [accountId, expStr, providedHex] = parts;
  if (!UUID_REGEX.test(accountId) || !/^\d+$/.test(expStr) || !/^[0-9a-f]{64}$/i.test(providedHex)) {
    return null;
  }
  const expMs = Number(expStr);
  if (!Number.isFinite(expMs) || expMs <= nowMs) {
    return null;
  }
  const expected = await signSandboxVerificationCode(accountId, expMs, secret);
  if (!constantTimeEqual(expected, `${accountId.toLowerCase()}.${expStr}.${providedHex.toLowerCase()}`)) {
    return null;
  }
  return { accountId: accountId.toLowerCase() };
}

export async function issueConsumerSessionJwt(
  accountId: string,
  emailVerified: boolean,
  config: Stage2RuntimeConfig,
  nowMs: number,
  ttlSeconds: number = 3600,
  targetCapability: 'web_consumer' | 'mobile' = 'web_consumer',
): Promise<{ accessToken: string; expiresInSeconds: number }> {
  const safeCapability: 'web_consumer' | 'mobile' =
    targetCapability === 'mobile' ? 'mobile' : 'web_consumer';
  const aud =
    safeCapability === 'mobile'
      ? (config.jwtConfig.mobileAudience ?? 'arka_mobile')
      : (config.jwtConfig.webConsumerAudience ?? 'arka_web_consumer');
  const nowSeconds = Math.floor(nowMs / 1000);
  const accessToken = await signHs256Jwt(
    {
      sub: accountId,
      iss: config.jwtConfig.issuer,
      aud,
      exp: nowSeconds + ttlSeconds,
      capability: safeCapability,
      aal: 'aal1',
      email_verified: emailVerified,
    },
    config.jwtSecret,
  );
  return { accessToken, expiresInSeconds: ttlSeconds };
}

async function writeSafeConsumerAudit(
  db: Stage2Db,
  entry: {
    actorAccountId: string | null;
    eventType: string;
    resourceType: string;
    resourceId?: string | null;
    churchId?: string | null;
    outcome: 'allowed' | 'denied' | 'error';
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  await db
    .asService((q) =>
      q(
        `SELECT public.log_security_event($1::uuid, $2::text, $3::text, $4::uuid, $5::uuid, $6::text, $7::jsonb)`,
        [
          entry.actorAccountId,
          entry.eventType,
          entry.resourceType,
          entry.resourceId ?? null,
          entry.churchId ?? null,
          entry.outcome,
          JSON.stringify(sanitizeAuditMetadata(entry.metadata ?? {})),
        ],
      ),
    )
    .catch(() => {});
}

async function convergeVerifiedGoogleIdentityInDb(
  db: Stage2Db,
  params: {
    providerUserId: string;
    email: string;
    providerSubject: string;
    displayName?: string;
    mode: AuthConsumerMode;
    productionAuthReady: boolean;
  },
): Promise<
  | { ok: true; account: ConsumerAccountSnapshot; isNewOrAttached: boolean }
  | { ok: false; result: ConsumerAuthResult }
> {
  const email = normalizeEmail(params.email);
  const existing = await db.asService(async (q) => {
    const rows = await q<{
      id: string;
      person_ref: string;
      status: string;
      deleted_at: string | null;
      is_sovereign_admin: boolean;
    }>(
      `SELECT id::text, person_ref::text, status::text, deleted_at::text, is_sovereign_admin
       FROM public.accounts
       WHERE (id = $1::uuid OR lower(auth_email) = $2::text)
         AND deleted_at IS NULL
         AND status <> 'closed'
       ORDER BY CASE WHEN id = $1::uuid THEN 0 ELSE 1 END
       LIMIT 1`,
      [params.providerUserId, email],
    );
    return rows[0] ?? null;
  });

  if (existing) {
    if (existing.is_sovereign_admin) {
      await writeSafeConsumerAudit(db, {
        actorAccountId: existing.id,
        eventType: 'auth_sovereign_blocked_on_consumer_surface',
        resourceType: 'accounts',
        resourceId: existing.id,
        outcome: 'denied',
        metadata: { surface: 'web_public', provider: 'google' },
      });
      return {
        ok: false,
        result: {
          ok: false,
          status: 403,
          mode: params.mode,
          productionAuthReady: params.productionAuthReady,
          outcome: 'denied',
          error: 'FORBIDDEN_SOVEREIGN_ON_PUBLIC_WEB',
          message: 'Contas soberanas operam exclusivamente no domínio administrativo separado.',
        },
      };
    }

    if (existing.status === 'suspended_temporary' || existing.status === 'suspended_permanent') {
      return {
        ok: false,
        result: {
          ok: false,
          status: 403,
          mode: params.mode,
          productionAuthReady: params.productionAuthReady,
          outcome: 'denied',
          error: 'ACCOUNT_NOT_ACTIVE_OR_UNVERIFIED',
          message: 'Conta suspensa ou indisponível.',
        },
      };
    }
  }

  const targetUserId = existing?.id ?? params.providerUserId;
  const displayName =
    typeof params.displayName === 'string' && params.displayName.trim().length > 0
      ? params.displayName.trim().slice(0, 120)
      : email.split('@')[0];

  const converged = await db.asService(async (q) => {
    if (!existing) {
      await q(
        `INSERT INTO auth.users (id, email, email_confirmed_at, raw_app_meta_data)
         VALUES ($1::uuid, $2::text, now(), $3::jsonb)
         ON CONFLICT (id) DO UPDATE
           SET email_confirmed_at = COALESCE(auth.users.email_confirmed_at, now())`,
        [targetUserId, email, JSON.stringify({ provider: 'google', providers: ['google'] })],
      );
      await q(
        `INSERT INTO public.public_profiles (account_id, display_name)
         VALUES ($1::uuid, $2::text)
         ON CONFLICT (account_id) DO NOTHING`,
        [targetUserId, displayName],
      );
    } else {
      await q(
        `UPDATE auth.users
         SET email_confirmed_at = COALESCE(email_confirmed_at, now())
         WHERE id = $1::uuid`,
        [targetUserId],
      );
    }

    // Attaching google identity triggers 000200 trg_auth_identities_sync_account,
    // converging 1:1 on public.accounts with the SAME immutable person_ref
    // and ZERO church_memberships inserts.
    await q(
      `INSERT INTO auth.identities (user_id, provider, provider_id, identity_data)
       VALUES ($1::uuid, 'google', $2::text, $3::jsonb)
       ON CONFLICT (user_id, provider) DO UPDATE
         SET provider_id = EXCLUDED.provider_id,
             identity_data = EXCLUDED.identity_data`,
      [
        targetUserId,
        params.providerSubject,
        JSON.stringify({ email, email_verified: true, sub: params.providerSubject }),
      ],
    );

    const rows = await q<{
      id: string;
      person_ref: string;
      auth_email: string;
      status: string;
      auth_providers: Array<'email' | 'google'>;
      email_verified_at: string | null;
    }>(
      `SELECT id::text, person_ref::text, auth_email, status::text, auth_providers, email_verified_at::text
       FROM public.accounts WHERE id = $1::uuid`,
      [targetUserId],
    );
    return rows[0];
  });

  await writeSafeConsumerAudit(db, {
    actorAccountId: converged.id,
    eventType: existing ? 'auth_consumer_oauth_converged' : 'auth_consumer_oauth_created',
    resourceType: 'accounts',
    resourceId: converged.id,
    outcome: 'allowed',
    metadata: {
      provider: 'google',
      converged_1_to_1: Boolean(existing),
      memberships_created: 0,
    },
  });

  return {
    ok: true,
    isNewOrAttached: Boolean(existing),
    account: {
      id: converged.id,
      personRef: converged.person_ref,
      email: converged.auth_email,
      status: converged.status,
      authProviders: converged.auth_providers,
      emailVerified: Boolean(converged.email_verified_at),
    },
  };
}

// ============================================================================
// 1. Isolated PGlite Consumer Auth Adapter (Sandbox Build / Test ONLY)
// ============================================================================

export class IsolatedPgliteAuthConsumerAdapter implements AuthConsumerAdapter {
  public readonly mode: AuthConsumerMode = 'isolated_pglite';
  public readonly productionAuthReady = false;

  private readonly db: Stage2Db;
  private readonly config: Stage2RuntimeConfig;
  private readonly nodeEnv: string;

  constructor(db: Stage2Db, config?: Stage2RuntimeConfig, opts?: { nodeEnv?: string }) {
    this.nodeEnv = (opts?.nodeEnv ?? process.env.NODE_ENV ?? 'development').trim().toLowerCase();
    if (this.nodeEnv === 'production') {
      throw new Error('SANDBOX_FORBIDDEN_IN_PRODUCTION');
    }
    this.db = db;
    this.config = config ?? getStage2RuntimeConfig();
  }

  public async signupWithEmail(input: ConsumerSignupInput): Promise<ConsumerAuthResult> {
    const nowMs = input.nowMs ?? Date.now();
    const email = normalizeEmail(input.email || '');
    const password = typeof input.password === 'string' ? input.password : '';
    const displayName =
      typeof input.displayName === 'string' && input.displayName.trim().length > 0
        ? input.displayName.trim().slice(0, 120)
        : email.split('@')[0];

    if (!isValidEmail(email)) {
      return {
        ok: false,
        status: 400,
        mode: this.mode,
        productionAuthReady: false,
        outcome: 'error',
        error: 'INVALID_EMAIL_FORMAT',
        message: 'Informe um endereço de e-mail válido.',
      };
    }

    if (password.length < 8) {
      return {
        ok: false,
        status: 400,
        mode: this.mode,
        productionAuthReady: false,
        outcome: 'error',
        error: 'PASSWORD_TOO_SHORT_MIN_8',
        message: 'A senha deve conter no mínimo 8 caracteres.',
      };
    }

    const existing = await this.db.asService(async (q) => {
      const rows = await q<{
        id: string;
        person_ref: string;
        status: string;
        auth_providers: string[];
      }>(
        `SELECT id::text, person_ref::text, status::text, auth_providers
         FROM public.accounts
         WHERE lower(auth_email) = $1
           AND deleted_at IS NULL
           AND status <> 'closed'
         LIMIT 1`,
        [email],
      );
      return rows[0] ?? null;
    });

    // Anti-enumeration + OBS-38 enforcement for existing accounts
    if (existing) {
      const isGoogleOnly =
        existing.auth_providers.includes('google') && !existing.auth_providers.includes('email');

      await writeSafeConsumerAudit(this.db, {
        actorAccountId: existing.id,
        eventType: isGoogleOnly
          ? 'auth_signup_google_only_blocked_parallel_password'
          : 'auth_signup_duplicate_email_suppressed',
        resourceType: 'accounts',
        resourceId: existing.id,
        outcome: 'denied',
        metadata: {
          obs: 'OBS-38',
          provider_policy: isGoogleOnly ? 'google_only_no_parallel_password' : 'duplicate_email',
        },
      });

      return {
        ok: true,
        status: 202,
        mode: this.mode,
        productionAuthReady: false,
        outcome: 'anti_enumeration_accepted',
        message: GENERIC_ANTI_ENUMERATION_SIGNUP_MESSAGE,
        sandboxSimulation: true,
        internalReason: isGoogleOnly
          ? 'obs38_google_only_no_parallel_password'
          : 'duplicate_email_anti_enumeration',
      };
    }

    const userId = crypto.randomUUID();
    const passwordHash = hashPasswordScrypt(password);
    const requireVerification = input.requireEmailVerification === true;

    const createdAccount = await this.db.asService(async (q) => {
      await q(
        `INSERT INTO auth.users (id, email, email_confirmed_at, raw_app_meta_data)
         VALUES ($1::uuid, $2::text, CASE WHEN $3::boolean THEN NULL ELSE now() END, $4::jsonb)`,
        [userId, email, requireVerification, JSON.stringify({ provider: 'email', providers: ['email'] })],
      );

      await q(
        `INSERT INTO auth.identities (user_id, provider, provider_id, identity_data)
         VALUES ($1::uuid, 'email', $2::text, $3::jsonb)`,
        [
          userId,
          `email:${userId}`,
          JSON.stringify({ email, email_verified: !requireVerification }),
        ],
      );

      await q(
        `INSERT INTO auth.stage2_credentials (account_id, display_label, role_summary, password_hash)
         VALUES ($1::uuid, $2::text, 'Consumidor web_consumer (sandbox isolado)', $3::text)`,
        [userId, displayName, passwordHash],
      );

      await q(
        `INSERT INTO public.public_profiles (account_id, display_name)
         VALUES ($1::uuid, $2::text)
         ON CONFLICT (account_id) DO NOTHING`,
        [userId, displayName],
      );

      const rows = await q<{
        id: string;
        person_ref: string;
        auth_email: string;
        status: string;
        auth_providers: Array<'email' | 'google'>;
        email_verified_at: string | null;
      }>(
        `SELECT id::text, person_ref::text, auth_email, status::text, auth_providers, email_verified_at::text
         FROM public.accounts WHERE id = $1::uuid`,
        [userId],
      );
      return rows[0];
    });

    await writeSafeConsumerAudit(this.db, {
      actorAccountId: userId,
      eventType: 'auth_consumer_signup_completed',
      resourceType: 'accounts',
      resourceId: userId,
      outcome: 'allowed',
      metadata: {
        provider: 'email',
        verification_pending: requireVerification,
        memberships_created: 0,
        sandbox: true,
      },
    });

    const snapshot: ConsumerAccountSnapshot = {
      id: createdAccount.id,
      personRef: createdAccount.person_ref,
      email: createdAccount.auth_email,
      status: createdAccount.status,
      authProviders: createdAccount.auth_providers,
      emailVerified: Boolean(createdAccount.email_verified_at),
    };

    if (requireVerification) {
      const verificationSecret =
        process.env.ARKA_AUTH_STATE_SECRET?.trim() || this.config.jwtSecret;
      const sandboxVerificationCode = await signSandboxVerificationCode(
        userId,
        nowMs + 15 * 60_000,
        verificationSecret,
      );

      return {
        ok: true,
        status: 202,
        mode: this.mode,
        productionAuthReady: false,
        outcome: 'verification_required',
        message: 'Conta criada no sandbox isolado. Confirme o e-mail simulado para ativar sua sessão.',
        account: snapshot,
        sandboxSimulation: true,
        sandboxVerificationCode,
      };
    }

    const targetCapability = input.targetCapability === 'mobile' ? 'mobile' : 'web_consumer';
    const jwt = await issueConsumerSessionJwt(userId, true, this.config, nowMs, 3600, targetCapability);
    return {
      ok: true,
      status: 201,
      mode: this.mode,
      productionAuthReady: false,
      outcome: 'authenticated',
      message: 'Cadastro realizado com sucesso.',
      account: snapshot,
      accessToken: jwt.accessToken,
      expiresInSeconds: jwt.expiresInSeconds,
      sandboxSimulation: true,
    };
  }

  public async confirmEmailVerification(input: {
    verificationCode: string;
    targetCapability?: 'web_consumer' | 'mobile';
    nowMs?: number;
  }): Promise<ConsumerAuthResult> {
    const nowMs = input.nowMs ?? Date.now();
    const verificationSecret =
      process.env.ARKA_AUTH_STATE_SECRET?.trim() || this.config.jwtSecret;
    const verified = await verifySandboxVerificationCode(
      input.verificationCode,
      verificationSecret,
      nowMs,
    );

    if (!verified) {
      return {
        ok: false,
        status: 400,
        mode: this.mode,
        productionAuthReady: false,
        outcome: 'denied',
        error: 'INVALID_OR_EXPIRED_VERIFICATION_CODE',
        message: 'Código de verificação inválido ou expirado.',
      };
    }

    const updated = await this.db.asService(async (q) => {
      await q(
        `UPDATE auth.users
         SET email_confirmed_at = COALESCE(email_confirmed_at, now())
         WHERE id = $1::uuid`,
        [verified.accountId],
      );

      const rows = await q<{
        id: string;
        person_ref: string;
        auth_email: string;
        status: string;
        auth_providers: Array<'email' | 'google'>;
        email_verified_at: string | null;
        deleted_at: string | null;
      }>(
        `SELECT id::text, person_ref::text, auth_email, status::text, auth_providers,
                email_verified_at::text, deleted_at::text
         FROM public.accounts WHERE id = $1::uuid`,
        [verified.accountId],
      );
      return rows[0] ?? null;
    });

    if (
      !updated ||
      updated.deleted_at !== null ||
      updated.status !== 'active' ||
      !updated.email_verified_at
    ) {
      return {
        ok: false,
        status: 403,
        mode: this.mode,
        productionAuthReady: false,
        outcome: 'denied',
        error: 'ACCOUNT_NOT_ACTIVE_OR_UNVERIFIED',
        message: 'Conta indisponível para confirmação.',
      };
    }

    const targetCapability = input.targetCapability === 'mobile' ? 'mobile' : 'web_consumer';
    const jwt = await issueConsumerSessionJwt(updated.id, true, this.config, nowMs, 3600, targetCapability);
    return {
      ok: true,
      status: 200,
      mode: this.mode,
      productionAuthReady: false,
      outcome: 'authenticated',
      message: 'E-mail confirmado com sucesso (sandbox).',
      account: {
        id: updated.id,
        personRef: updated.person_ref,
        email: updated.auth_email,
        status: updated.status,
        authProviders: updated.auth_providers,
        emailVerified: true,
      },
      accessToken: jwt.accessToken,
      expiresInSeconds: jwt.expiresInSeconds,
      sandboxSimulation: true,
    };
  }

  public async loginWithEmail(input: ConsumerLoginInput): Promise<ConsumerAuthResult> {
    const nowMs = input.nowMs ?? Date.now();
    const email = normalizeEmail(input.email || '');
    const password = typeof input.password === 'string' ? input.password : '';

    if (!isValidEmail(email) || password.length === 0) {
      return {
        ok: false,
        status: 400,
        mode: this.mode,
        productionAuthReady: false,
        outcome: 'error',
        error: 'INVALID_LOGIN_INPUT',
        message: 'Informe e-mail e senha válidos.',
      };
    }

    const row = await this.db.asService(async (q) => {
      const rows = await q<{
        id: string;
        person_ref: string;
        auth_email: string;
        status: string;
        auth_providers: Array<'email' | 'google'>;
        email_verified_at: string | null;
        deleted_at: string | null;
        is_sovereign_admin: boolean;
        password_hash: string | null;
      }>(
        `SELECT a.id::text, a.person_ref::text, a.auth_email, a.status::text, a.auth_providers,
                a.email_verified_at::text, a.deleted_at::text, a.is_sovereign_admin,
                sc.password_hash
         FROM public.accounts a
         LEFT JOIN auth.stage2_credentials sc ON sc.account_id = a.id
         WHERE lower(a.auth_email) = $1
           AND a.deleted_at IS NULL
           AND a.status <> 'closed'
         LIMIT 1`,
        [email],
      );
      return rows[0] ?? null;
    });

    if (!row) {
      return {
        ok: false,
        status: 401,
        mode: this.mode,
        productionAuthReady: false,
        outcome: 'denied',
        error: 'INVALID_CREDENTIALS',
        message: 'E-mail ou senha inválidos.',
      };
    }

    // OBS-38: Google-only account without local password cannot log in via local password
    const hasEmailProvider = row.auth_providers.includes('email');
    if (!hasEmailProvider || !row.password_hash) {
      await writeSafeConsumerAudit(this.db, {
        actorAccountId: row.id,
        eventType: 'auth_login_google_only_password_rejected',
        resourceType: 'accounts',
        resourceId: row.id,
        outcome: 'denied',
        metadata: { obs: 'OBS-38', provider_policy: 'google_only_no_local_password' },
      });

      return {
        ok: false,
        status: 401,
        mode: this.mode,
        productionAuthReady: false,
        outcome: 'denied',
        error: 'INVALID_CREDENTIALS',
        message: 'E-mail ou senha inválidos.',
        internalReason: 'obs38_google_only_no_local_password',
      };
    }

    if (!verifyPasswordScrypt(password, row.password_hash)) {
      await writeSafeConsumerAudit(this.db, {
        actorAccountId: row.id,
        eventType: 'auth_consumer_login_failed',
        resourceType: 'accounts',
        resourceId: row.id,
        outcome: 'denied',
        metadata: { reason: 'invalid_password' },
      });
      return {
        ok: false,
        status: 401,
        mode: this.mode,
        productionAuthReady: false,
        outcome: 'denied',
        error: 'INVALID_CREDENTIALS',
        message: 'E-mail ou senha inválidos.',
      };
    }

    if (row.status !== 'active' || row.deleted_at !== null || !row.email_verified_at) {
      return {
        ok: false,
        status: 403,
        mode: this.mode,
        productionAuthReady: false,
        outcome: 'denied',
        error: 'ACCOUNT_NOT_ACTIVE_OR_UNVERIFIED',
        message: 'Conta ainda não confirmada ou indisponível para autenticação.',
      };
    }

    if (row.is_sovereign_admin) {
      await writeSafeConsumerAudit(this.db, {
        actorAccountId: row.id,
        eventType: 'auth_sovereign_blocked_on_consumer_surface',
        resourceType: 'accounts',
        resourceId: row.id,
        outcome: 'denied',
        metadata: { surface: 'web_public' },
      });
      return {
        ok: false,
        status: 403,
        mode: this.mode,
        productionAuthReady: false,
        outcome: 'denied',
        error: 'FORBIDDEN_SOVEREIGN_ON_PUBLIC_WEB',
        message: 'Contas soberanas operam exclusivamente no domínio administrativo separado.',
      };
    }

    const targetCapability = input.targetCapability === 'mobile' ? 'mobile' : 'web_consumer';
    const jwt = await issueConsumerSessionJwt(row.id, true, this.config, nowMs, 3600, targetCapability);
    await writeSafeConsumerAudit(this.db, {
      actorAccountId: row.id,
      eventType: 'auth_consumer_login_succeeded',
      resourceType: 'accounts',
      resourceId: row.id,
      outcome: 'allowed',
      metadata: {
        provider: 'email',
        capability: targetCapability,
        memberships_created: 0,
      },
    });

    return {
      ok: true,
      status: 200,
      mode: this.mode,
      productionAuthReady: false,
      outcome: 'authenticated',
      message: 'Autenticação concluída.',
      account: {
        id: row.id,
        personRef: row.person_ref,
        email: row.auth_email,
        status: row.status,
        authProviders: row.auth_providers,
        emailVerified: true,
      },
      accessToken: jwt.accessToken,
      expiresInSeconds: jwt.expiresInSeconds,
    };
  }

  public async authenticateWithGoogleOAuth(input: ConsumerOAuthInput): Promise<ConsumerAuthResult> {
    // Double defense-in-depth: never execute simulated OAuth if runtime switches to production
    if ((process.env.NODE_ENV ?? 'development').trim().toLowerCase() === 'production') {
      return {
        ok: false,
        status: 403,
        mode: this.mode,
        productionAuthReady: false,
        outcome: 'denied',
        error: 'SANDBOX_OAUTH_FORBIDDEN_OUTSIDE_SANDBOX',
        message: 'Simulação Google OAuth proibida fora de sandbox isolado.',
      };
    }

    const nowMs = input.nowMs ?? Date.now();
    const email = normalizeEmail(input.email || '');
    const providerSubject = (input.providerSubject || '').trim();

    if (!isValidEmail(email) || providerSubject.length < 3) {
      return {
        ok: false,
        status: 400,
        mode: this.mode,
        productionAuthReady: false,
        outcome: 'error',
        error: 'INVALID_OAUTH_CLAIMS',
        message: 'Dados de identidade Google inválidos.',
      };
    }

    if (input.emailVerified !== true) {
      await writeSafeConsumerAudit(this.db, {
        actorAccountId: null,
        eventType: 'auth_oauth_unverified_email_blocked',
        resourceType: 'accounts',
        outcome: 'denied',
        metadata: { provider: 'google', reason: 'UNVERIFIED_OAUTH_EMAIL_BLOCKED' },
      });
      return {
        ok: false,
        status: 403,
        mode: this.mode,
        productionAuthReady: false,
        outcome: 'denied',
        error: 'UNVERIFIED_OAUTH_EMAIL_BLOCKED',
        message: 'A conta Google precisa possuir e-mail verificado.',
      };
    }

    const existing = await this.db.asService(async (q) => {
      const rows = await q<{ id: string }>(
        `SELECT id::text FROM public.accounts
         WHERE lower(auth_email) = $1 AND deleted_at IS NULL AND status <> 'closed' LIMIT 1`,
        [email],
      );
      return rows[0] ?? null;
    });

    const converged = await convergeVerifiedGoogleIdentityInDb(this.db, {
      providerUserId: existing?.id ?? crypto.randomUUID(),
      email,
      providerSubject,
      displayName: input.displayName,
      mode: this.mode,
      productionAuthReady: false,
    });

    if (!converged.ok) {
      return converged.result;
    }

    const targetCapability = input.targetCapability === 'mobile' ? 'mobile' : 'web_consumer';
    const jwt = await issueConsumerSessionJwt(
      converged.account.id,
      true,
      this.config,
      nowMs,
      3600,
      targetCapability,
    );
    return {
      ok: true,
      status: 200,
      mode: this.mode,
      productionAuthReady: false,
      outcome: 'authenticated',
      message: 'Autenticação Google simulada concluída (apenas sandbox isolado).',
      account: converged.account,
      accessToken: jwt.accessToken,
      expiresInSeconds: jwt.expiresInSeconds,
      sandboxSimulation: true,
    };
  }

  public async requestRecovery(input: ConsumerRecoveryInput): Promise<ConsumerAuthResult> {
    const email = normalizeEmail(input.email || '');
    if (!isValidEmail(email)) {
      return {
        ok: false,
        status: 400,
        mode: this.mode,
        productionAuthReady: false,
        outcome: 'error',
        error: 'INVALID_EMAIL_FORMAT',
        message: 'Informe um endereço de e-mail válido.',
      };
    }

    const account = await this.db.asService(async (q) => {
      const rows = await q<{
        id: string;
        status: string;
        auth_providers: Array<'email' | 'google'>;
        can_recover_local: boolean;
      }>(
        `SELECT id::text, status::text, auth_providers,
                public.can_use_local_password_recovery(id) AS can_recover_local
         FROM public.accounts
         WHERE lower(auth_email) = $1
           AND deleted_at IS NULL
         LIMIT 1`,
        [email],
      );
      return rows[0] ?? null;
    });

    if (!account || account.status === 'closed' || account.status === 'suspended_permanent') {
      await writeSafeConsumerAudit(this.db, {
        actorAccountId: null,
        eventType: 'auth_recovery_requested',
        resourceType: 'accounts',
        outcome: 'allowed',
        metadata: { outcome_bucket: 'generic_accepted', sandbox_no_smtp: true },
      });
      return {
        ok: true,
        status: 202,
        mode: this.mode,
        productionAuthReady: false,
        outcome: 'anti_enumeration_accepted',
        message: GENERIC_RECOVERY_MESSAGE,
        sandboxSimulation: true,
        internalReason: 'unknown_or_inactive_account',
      };
    }

    const isGoogleOnly =
      account.auth_providers.includes('google') && !account.auth_providers.includes('email');

    if (isGoogleOnly || !account.can_recover_local) {
      await writeSafeConsumerAudit(this.db, {
        actorAccountId: account.id,
        eventType: 'auth_recovery_google_only_blocked_parallel_password',
        resourceType: 'accounts',
        resourceId: account.id,
        outcome: 'denied',
        metadata: {
          obs: 'OBS-38',
          provider_policy: 'google_only_no_local_password',
        },
      });
      return {
        ok: true,
        status: 202,
        mode: this.mode,
        productionAuthReady: false,
        outcome: 'anti_enumeration_accepted',
        message: GENERIC_RECOVERY_MESSAGE,
        sandboxSimulation: true,
        internalReason: 'obs38_google_only_blocked_parallel_password',
      };
    }

    await writeSafeConsumerAudit(this.db, {
      actorAccountId: account.id,
      eventType: 'auth_recovery_dispatched',
      resourceType: 'accounts',
      resourceId: account.id,
      outcome: 'allowed',
      metadata: { obs: 'OBS-38', role_transfer: false, sandbox_simulated_no_smtp: true },
    });

    return {
      ok: true,
      status: 202,
      mode: this.mode,
      productionAuthReady: false,
      outcome: 'anti_enumeration_accepted',
      message: GENERIC_RECOVERY_MESSAGE,
      sandboxSimulation: true,
      internalReason: 'sandbox_simulated_no_smtp',
    };
  }
}

// ============================================================================
// 2. Production GoTrue / Supabase Auth Consumer Adapter
//    (Wired via env vars; fail-closed 503 when unconfigured; PKCE S256 OAuth)
// ============================================================================

export interface SupabaseGoTrueAdapterOptions {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  supabaseServiceRoleKey?: string;
  supabaseJwtSecret?: string;
  publicCallbackUrl?: string;
  fetchImpl?: typeof fetch;
  db?: Stage2Db;
  config?: Stage2RuntimeConfig;
  sandboxForbiddenInProduction?: boolean;
}

export class SupabaseGoTrueAuthConsumerAdapter implements AuthConsumerAdapter {
  public readonly mode: AuthConsumerMode = 'supabase_gotrue';
  public readonly productionAuthReady: boolean;

  private readonly supabaseUrl: string | null;
  private readonly supabaseAnonKey: string | null;
  private readonly supabaseServiceRoleKey: string | null;
  private readonly supabaseJwtSecret: string | null;
  private readonly publicCallbackUrl: string | null;
  private readonly fetchImpl: typeof fetch;
  private readonly db?: Stage2Db;
  private readonly config: Stage2RuntimeConfig;
  private readonly sandboxForbiddenInProduction: boolean;

  constructor(opts: SupabaseGoTrueAdapterOptions = {}) {
    this.supabaseUrl = (opts.supabaseUrl ?? process.env.SUPABASE_URL ?? '').trim() || null;
    this.supabaseAnonKey =
      (opts.supabaseAnonKey ?? process.env.SUPABASE_ANON_KEY ?? '').trim() || null;
    this.supabaseServiceRoleKey =
      (opts.supabaseServiceRoleKey ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim() || null;
    this.supabaseJwtSecret =
      (opts.supabaseJwtSecret ?? process.env.SUPABASE_JWT_SECRET ?? '').trim() || null;
    this.publicCallbackUrl = resolveConfiguredPublicCallbackUrl(opts.publicCallbackUrl);
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.db = opts.db;
    this.config = opts.config ?? getStage2RuntimeConfig();
    this.sandboxForbiddenInProduction = opts.sandboxForbiddenInProduction === true;

    this.productionAuthReady = Boolean(
      !this.sandboxForbiddenInProduction &&
        this.supabaseUrl &&
        this.supabaseAnonKey &&
        this.supabaseServiceRoleKey &&
        this.supabaseJwtSecret &&
        this.publicCallbackUrl,
    );
  }

  private assertConfigured(): {
    baseUrl: string;
    anonKey: string;
    serviceRoleKey: string;
    jwtSecret: string;
    callbackUrl: string;
  } {
    if (this.sandboxForbiddenInProduction) {
      throw new Error('SANDBOX_FORBIDDEN_IN_PRODUCTION');
    }
    if (
      !this.supabaseUrl ||
      !this.supabaseAnonKey ||
      !this.supabaseServiceRoleKey ||
      !this.supabaseJwtSecret ||
      !this.publicCallbackUrl
    ) {
      throw new Error('SUPABASE_GOTRUE_NOT_CONFIGURED');
    }
    return {
      baseUrl: this.supabaseUrl.replace(/\/+$/, ''),
      anonKey: this.supabaseAnonKey,
      serviceRoleKey: this.supabaseServiceRoleKey,
      jwtSecret: this.supabaseJwtSecret,
      callbackUrl: this.publicCallbackUrl,
    };
  }

  private failClosedResult(err: unknown): ConsumerAuthResult {
    const code = err instanceof Error ? err.message : 'SUPABASE_GOTRUE_NOT_CONFIGURED';
    if (code === 'SANDBOX_FORBIDDEN_IN_PRODUCTION') {
      return {
        ok: false,
        status: 503,
        mode: this.mode,
        productionAuthReady: false,
        outcome: 'error',
        error: 'SANDBOX_FORBIDDEN_IN_PRODUCTION',
        message: 'Modo sandbox isolado é estritamente proibido em ambiente de produção.',
      };
    }
    return {
      ok: false,
      status: 503,
      mode: this.mode,
      productionAuthReady: false,
      outcome: 'error',
      error: 'SUPABASE_GOTRUE_NOT_CONFIGURED',
      message: 'Provedor Supabase GoTrue não configurado neste ambiente.',
    };
  }

  public async startGoogleOAuth(params: {
    authStateSecret: string;
    nowMs?: number;
    ttlMs?: number;
  }): Promise<ConsumerAuthResult> {
    let cfg: ReturnType<SupabaseGoTrueAuthConsumerAdapter['assertConfigured']>;
    try {
      cfg = this.assertConfigured();
    } catch (err) {
      return this.failClosedResult(err);
    }

    const { state, codeVerifier, codeChallenge, codeChallengeMethod } = await generatePkcePair();
    const { sealedToken } = await sealOAuthStateEnvelope(
      {
        state,
        codeVerifier,
        redirectUri: cfg.callbackUrl,
        nowMs: params.nowMs,
        ttlMs: params.ttlMs ?? 10 * 60_000,
      },
      params.authStateSecret,
    );

    const query = new URLSearchParams({
      provider: 'google',
      redirect_to: cfg.callbackUrl,
      code_challenge: codeChallenge,
      code_challenge_method: codeChallengeMethod,
      state,
    });

    return {
      ok: true,
      status: 200,
      mode: this.mode,
      productionAuthReady: this.productionAuthReady,
      outcome: 'redirect_required',
      message: 'Redirecionamento para provedor Google OAuth preparado.',
      authorizeUrl: `${cfg.baseUrl}/auth/v1/authorize?${query.toString()}`,
      sealedOAuthStateToken: sealedToken,
    };
  }

  public async exchangeOAuthCodeAndVerify(params: {
    code: string;
    codeVerifier: string;
    targetCapability?: 'web_consumer' | 'mobile';
    db?: Stage2Db;
    config?: Stage2RuntimeConfig;
    nowMs?: number;
  }): Promise<ConsumerAuthResult> {
    let cfg: ReturnType<SupabaseGoTrueAuthConsumerAdapter['assertConfigured']>;
    try {
      cfg = this.assertConfigured();
    } catch (err) {
      return this.failClosedResult(err);
    }

    const nowMs = params.nowMs ?? Date.now();
    const effectiveConfig = params.config ?? this.config;
    const effectiveDb = params.db ?? this.db;

    let tokenRes: Response;
    try {
      tokenRes = await this.fetchImpl(`${cfg.baseUrl}/auth/v1/token?grant_type=pkce`, {
        method: 'POST',
        headers: {
          apikey: cfg.anonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          auth_code: params.code,
          code_verifier: params.codeVerifier,
        }),
      });
    } catch {
      return {
        ok: false,
        status: 503,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'error',
        error: 'GOTRUE_TOKEN_EXCHANGE_UNAVAILABLE',
        message: 'Falha ao comunicar com o provedor de autenticação.',
      };
    }

    if (!tokenRes.ok) {
      return {
        ok: false,
        status: 401,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'denied',
        error: 'OAUTH_PKCE_EXCHANGE_FAILED',
        message: 'Código de autorização OAuth inválido ou expirado.',
      };
    }

    const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
    };

    if (!tokenJson.access_token || typeof tokenJson.access_token !== 'string') {
      return {
        ok: false,
        status: 502,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'error',
        error: 'GOTRUE_INVALID_TOKEN_RESPONSE',
        message: 'Resposta inválida do provedor de autenticação.',
      };
    }

    // Step 1: Verify GoTrue access_token cryptographic signature + audience + expiry
    let tokenClaims: Awaited<ReturnType<typeof verifyExternalSupabaseJwt>>;
    try {
      tokenClaims = await verifyExternalSupabaseJwt(tokenJson.access_token, cfg.jwtSecret, {
        nowSeconds: Math.floor(nowMs / 1000),
        expectedIssuerPrefix: cfg.baseUrl,
      });
    } catch (err) {
      return {
        ok: false,
        status: 401,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'denied',
        error: err instanceof Error ? err.message : 'GOTRUE_INVALID_JWT_SIGNATURE',
        message: 'Token externo do provedor inválido ou com assinatura não confiável.',
      };
    }

    // Step 2: Authoritatively verify provider identity via GoTrue GET /auth/v1/user
    let userRes: Response;
    try {
      userRes = await this.fetchImpl(`${cfg.baseUrl}/auth/v1/user`, {
        method: 'GET',
        headers: {
          apikey: cfg.anonKey,
          Authorization: `Bearer ${tokenJson.access_token}`,
        },
      });
    } catch {
      return {
        ok: false,
        status: 503,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'error',
        error: 'GOTRUE_USER_VERIFICATION_UNAVAILABLE',
        message: 'Não foi possível validar a identidade junto ao provedor.',
      };
    }

    if (!userRes.ok) {
      return {
        ok: false,
        status: 401,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'denied',
        error: 'GOTRUE_USER_VERIFICATION_FAILED',
        message: 'Identidade OAuth rejeitada pelo provedor.',
      };
    }

    const providerUser = (await userRes.json().catch(() => ({}))) as {
      id?: string;
      email?: string;
      email_confirmed_at?: string | null;
      app_metadata?: { provider?: string; providers?: string[] };
      user_metadata?: { email_verified?: boolean; sub?: string; full_name?: string; name?: string };
      identities?: Array<{ provider?: string; id?: string; identity_id?: string }>;
    };

    if (!providerUser.id || !UUID_REGEX.test(providerUser.id)) {
      return {
        ok: false,
        status: 401,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'denied',
        error: 'GOTRUE_INVALID_USER_ID',
        message: 'Identidade do provedor inválida.',
      };
    }

    // Reject if /auth/v1/user subject diverges from verified token sub
    if (!constantTimeEqual(providerUser.id.toLowerCase(), tokenClaims.sub.toLowerCase())) {
      return {
        ok: false,
        status: 403,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'denied',
        error: 'OAUTH_USER_SUBJECT_MISMATCH',
        message: 'Divergência de titularidade entre token e provedor OAuth.',
      };
    }

    const email = normalizeEmail(providerUser.email || '');
    const emailVerified =
      Boolean(providerUser.email_confirmed_at) || providerUser.user_metadata?.email_verified === true;
    if (!isValidEmail(email) || !emailVerified) {
      return {
        ok: false,
        status: 403,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'denied',
        error: 'UNVERIFIED_OAUTH_EMAIL_BLOCKED',
        message: 'A conta Google precisa possuir e-mail verificado.',
      };
    }

    const hasGoogleProvider =
      providerUser.app_metadata?.provider === 'google' ||
      (Array.isArray(providerUser.app_metadata?.providers) &&
        providerUser.app_metadata.providers.includes('google')) ||
      (Array.isArray(providerUser.identities) &&
        providerUser.identities.some((ident) => ident.provider === 'google'));

    if (!hasGoogleProvider) {
      return {
        ok: false,
        status: 403,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'denied',
        error: 'OAUTH_PROVIDER_MISMATCH',
        message: 'Provedor OAuth não corresponde ao fluxo Google esperado.',
      };
    }

    const providerSubject =
      providerUser.identities?.find((ident) => ident.provider === 'google')?.id ||
      providerUser.user_metadata?.sub ||
      providerUser.id;
    const displayName = providerUser.user_metadata?.full_name || providerUser.user_metadata?.name;

    // Step 3: Converge 1:1 with public.accounts (person_ref), enforce sovereign/status checks
    if (!effectiveDb) {
      return {
        ok: false,
        status: 503,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'error',
        error: 'ACCOUNT_CONVERGENCE_DB_UNAVAILABLE',
        message: 'Serviço de convergência de contas indisponível.',
      };
    }

    const converged = await convergeVerifiedGoogleIdentityInDb(effectiveDb, {
      providerUserId: providerUser.id,
      email,
      providerSubject,
      displayName,
      mode: this.mode,
      productionAuthReady: this.productionAuthReady,
    });

    if (!converged.ok) {
      return converged.result;
    }

    // Step 4: Issue ARKA internal consumer/mobile session JWT (NEVER raw external GoTrue token)
    const internalJwt = await issueConsumerSessionJwt(
      converged.account.id,
      true,
      effectiveConfig,
      nowMs,
      tokenJson.expires_in ?? 3600,
      params.targetCapability === 'mobile' ? 'mobile' : 'web_consumer',
    );

    return {
      ok: true,
      status: 200,
      mode: this.mode,
      productionAuthReady: this.productionAuthReady,
      outcome: 'authenticated',
      message: 'Autenticação Google concluída com segurança.',
      account: converged.account,
      accessToken: internalJwt.accessToken,
      expiresInSeconds: internalJwt.expiresInSeconds,
    };
  }

  public async signupWithEmail(input: ConsumerSignupInput): Promise<ConsumerAuthResult> {
    let cfg: ReturnType<SupabaseGoTrueAuthConsumerAdapter['assertConfigured']>;
    try {
      cfg = this.assertConfigured();
    } catch (err) {
      return this.failClosedResult(err);
    }

    const email = normalizeEmail(input.email || '');
    if (!isValidEmail(email) || (input.password || '').length < 8) {
      return {
        ok: false,
        status: 400,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'error',
        error: 'INVALID_SIGNUP_INPUT',
        message: 'Informe e-mail válido e senha com no mínimo 8 caracteres.',
      };
    }

    // OBS-38 fail-closed pre-check: block parallel password for existing / Google-only accounts
    let lookupRes: Response;
    try {
      lookupRes = await this.fetchImpl(
        `${cfg.baseUrl}/rest/v1/accounts?select=id,auth_providers&auth_email=eq.${encodeURIComponent(email)}&deleted_at=is.null&limit=1`,
        {
          method: 'GET',
          headers: {
            apikey: cfg.serviceRoleKey,
            Authorization: `Bearer ${cfg.serviceRoleKey}`,
          },
        },
      );
    } catch {
      return {
        ok: false,
        status: 503,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'error',
        error: 'OBS38_ACCOUNT_LOOKUP_UNAVAILABLE',
        message: 'Serviço de validação cadastral temporariamente indisponível.',
      };
    }

    if (!lookupRes.ok) {
      return {
        ok: false,
        status: 503,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'error',
        error: 'OBS38_ACCOUNT_LOOKUP_UNAVAILABLE',
        message: 'Serviço de validação cadastral temporariamente indisponível.',
      };
    }

    const rows = (await lookupRes.json().catch(() => [])) as Array<{
      id: string;
      auth_providers: string[];
    }>;
    if (rows[0]) {
      return {
        ok: true,
        status: 202,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'anti_enumeration_accepted',
        message: GENERIC_ANTI_ENUMERATION_SIGNUP_MESSAGE,
      };
    }

    let res: Response;
    try {
      res = await this.fetchImpl(`${cfg.baseUrl}/auth/v1/signup`, {
        method: 'POST',
        headers: {
          apikey: cfg.anonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email,
          password: input.password,
          options: {
            emailRedirectTo: cfg.callbackUrl,
            data: input.displayName ? { display_name: input.displayName.trim() } : undefined,
          },
        }),
      });
    } catch {
      return {
        ok: false,
        status: 503,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'error',
        error: 'GOTRUE_SIGNUP_UNAVAILABLE',
        message: 'Provedor de autenticação temporariamente indisponível.',
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        status: 503,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'error',
        error: 'GOTRUE_SIGNUP_FAILED',
        message: 'Não foi possível encaminhar o cadastro ao provedor de autenticação.',
      };
    }

    return {
      ok: true,
      status: 202,
      mode: this.mode,
      productionAuthReady: this.productionAuthReady,
      outcome: 'verification_required',
      message: GENERIC_ANTI_ENUMERATION_SIGNUP_MESSAGE,
    };
  }

  public async confirmEmailVerification(): Promise<ConsumerAuthResult> {
    return {
      ok: false,
      status: 403,
      mode: this.mode,
      productionAuthReady: this.productionAuthReady,
      outcome: 'denied',
      error: 'SANDBOX_VERIFY_FORBIDDEN_IN_PRODUCTION',
      message: 'A confirmação simulada de e-mail não é permitida em modo produção.',
    };
  }

  public async loginWithEmail(input: ConsumerLoginInput): Promise<ConsumerAuthResult> {
    let cfg: ReturnType<SupabaseGoTrueAuthConsumerAdapter['assertConfigured']>;
    try {
      cfg = this.assertConfigured();
    } catch (err) {
      return this.failClosedResult(err);
    }

    const nowMs = input.nowMs ?? Date.now();
    const email = normalizeEmail(input.email || '');
    const password = typeof input.password === 'string' ? input.password : '';
    if (!isValidEmail(email) || password.length === 0) {
      return {
        ok: false,
        status: 400,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'error',
        error: 'INVALID_LOGIN_INPUT',
        message: 'Informe e-mail e senha válidos.',
      };
    }

    let res: Response;
    try {
      res = await this.fetchImpl(`${cfg.baseUrl}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: {
          apikey: cfg.anonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      });
    } catch {
      return {
        ok: false,
        status: 503,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'error',
        error: 'GOTRUE_LOGIN_UNAVAILABLE',
        message: 'Provedor de autenticação temporariamente indisponível.',
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        status: 401,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'denied',
        error: 'INVALID_CREDENTIALS',
        message: 'E-mail ou senha inválidos.',
      };
    }

    const json = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      user?: { id?: string; email?: string };
    };

    if (!json.access_token || !json.user?.id) {
      return {
        ok: false,
        status: 502,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'error',
        error: 'GOTRUE_INVALID_TOKEN_RESPONSE',
        message: 'Resposta inválida do provedor de autenticação.',
      };
    }

    // Verify GoTrue access_token cryptographically + validate against /auth/v1/user
    let tokenClaims: Awaited<ReturnType<typeof verifyExternalSupabaseJwt>>;
    try {
      tokenClaims = await verifyExternalSupabaseJwt(json.access_token, cfg.jwtSecret, {
        nowSeconds: Math.floor(nowMs / 1000),
        expectedIssuerPrefix: cfg.baseUrl,
      });
    } catch {
      return {
        ok: false,
        status: 401,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'denied',
        error: 'GOTRUE_INVALID_JWT_SIGNATURE',
        message: 'Token externo do provedor inválido.',
      };
    }

    let userRes: Response;
    try {
      userRes = await this.fetchImpl(`${cfg.baseUrl}/auth/v1/user`, {
        method: 'GET',
        headers: {
          apikey: cfg.anonKey,
          Authorization: `Bearer ${json.access_token}`,
        },
      });
    } catch {
      return {
        ok: false,
        status: 503,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'error',
        error: 'GOTRUE_USER_VERIFICATION_UNAVAILABLE',
        message: 'Falha ao validar usuário no provedor.',
      };
    }

    if (!userRes.ok) {
      return {
        ok: false,
        status: 401,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'denied',
        error: 'GOTRUE_USER_VERIFICATION_FAILED',
        message: 'Sessão rejeitada pelo provedor de autenticação.',
      };
    }

    const verifiedUser = (await userRes.json().catch(() => ({}))) as {
      id?: string;
      email?: string;
      email_confirmed_at?: string | null;
    };
    if (!verifiedUser.id || !constantTimeEqual(verifiedUser.id.toLowerCase(), tokenClaims.sub.toLowerCase())) {
      return {
        ok: false,
        status: 403,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'denied',
        error: 'GOTRUE_USER_SUBJECT_MISMATCH',
        message: 'Divergência de identidade junto ao provedor.',
      };
    }

    if (!verifiedUser.email_confirmed_at) {
      return {
        ok: false,
        status: 403,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'denied',
        error: 'ACCOUNT_NOT_ACTIVE_OR_UNVERIFIED',
        message: 'Conta ainda não confirmada.',
      };
    }

    // Converge / enforce sovereign/status on public.accounts and issue internal ARKA JWT
    let snapshot: ConsumerAccountSnapshot = {
      id: verifiedUser.id,
      personRef: verifiedUser.id,
      email: normalizeEmail(verifiedUser.email || email),
      status: 'active',
      authProviders: ['email'],
      emailVerified: true,
    };

    if (this.db) {
      const accountRow = await this.db.asService(async (q) => {
        const rows = await q<{
          id: string;
          person_ref: string;
          auth_email: string;
          status: string;
          auth_providers: Array<'email' | 'google'>;
          deleted_at: string | null;
          is_sovereign_admin: boolean;
        }>(
          `SELECT id::text, person_ref::text, auth_email, status::text, auth_providers,
                  deleted_at::text, is_sovereign_admin
           FROM public.accounts
           WHERE id = $1::uuid OR lower(auth_email) = $2::text
           LIMIT 1`,
          [verifiedUser.id, email],
        );
        return rows[0] ?? null;
      });
      if (accountRow) {
        if (accountRow.is_sovereign_admin) {
          return {
            ok: false,
            status: 403,
            mode: this.mode,
            productionAuthReady: this.productionAuthReady,
            outcome: 'denied',
            error: 'FORBIDDEN_SOVEREIGN_ON_PUBLIC_WEB',
            message: 'Contas soberanas operam exclusivamente no domínio administrativo separado.',
          };
        }
        if (accountRow.deleted_at !== null || accountRow.status !== 'active') {
          return {
            ok: false,
            status: 403,
            mode: this.mode,
            productionAuthReady: this.productionAuthReady,
            outcome: 'denied',
            error: 'ACCOUNT_NOT_ACTIVE_OR_UNVERIFIED',
            message: 'Conta indisponível.',
          };
        }
        snapshot = {
          id: accountRow.id,
          personRef: accountRow.person_ref,
          email: accountRow.auth_email,
          status: accountRow.status,
          authProviders: accountRow.auth_providers,
          emailVerified: true,
        };
      }
    }

    const internalJwt = await issueConsumerSessionJwt(
      snapshot.id,
      true,
      this.config,
      nowMs,
      json.expires_in ?? 3600,
      input.targetCapability === 'mobile' ? 'mobile' : 'web_consumer',
    );

    return {
      ok: true,
      status: 200,
      mode: this.mode,
      productionAuthReady: this.productionAuthReady,
      outcome: 'authenticated',
      message: 'Autenticação concluída.',
      account: snapshot,
      accessToken: internalJwt.accessToken,
      expiresInSeconds: internalJwt.expiresInSeconds,
    };
  }

  public async authenticateWithGoogleOAuth(): Promise<ConsumerAuthResult> {
    return {
      ok: false,
      status: 403,
      mode: this.mode,
      productionAuthReady: this.productionAuthReady,
      outcome: 'denied',
      error: 'SANDBOX_OAUTH_FORBIDDEN_OUTSIDE_SANDBOX',
      message:
        'A autenticação Google fora do sandbox exige fluxo PKCE oficial via provedor GoTrue e não aceita identidade declarada pelo navegador.',
    };
  }

  public async requestRecovery(input: ConsumerRecoveryInput): Promise<ConsumerAuthResult> {
    let cfg: ReturnType<SupabaseGoTrueAuthConsumerAdapter['assertConfigured']>;
    try {
      cfg = this.assertConfigured();
    } catch (err) {
      return this.failClosedResult(err);
    }

    const email = normalizeEmail(input.email || '');
    if (!isValidEmail(email)) {
      return {
        ok: false,
        status: 400,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'error',
        error: 'INVALID_EMAIL_FORMAT',
        message: 'Informe um endereço de e-mail válido.',
      };
    }

    // OBS-38 fail-closed check before dispatching /auth/v1/recover
    let lookupRes: Response;
    try {
      lookupRes = await this.fetchImpl(
        `${cfg.baseUrl}/rest/v1/accounts?select=id,status,auth_providers&auth_email=eq.${encodeURIComponent(email)}&deleted_at=is.null&limit=1`,
        {
          method: 'GET',
          headers: {
            apikey: cfg.serviceRoleKey,
            Authorization: `Bearer ${cfg.serviceRoleKey}`,
          },
        },
      );
    } catch {
      return {
        ok: false,
        status: 503,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'error',
        error: 'OBS38_ACCOUNT_LOOKUP_UNAVAILABLE',
        message: 'Serviço de recuperação temporariamente indisponível.',
      };
    }

    if (!lookupRes.ok) {
      return {
        ok: false,
        status: 503,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'error',
        error: 'OBS38_ACCOUNT_LOOKUP_UNAVAILABLE',
        message: 'Serviço de recuperação temporariamente indisponível.',
      };
    }

    const rows = (await lookupRes.json().catch(() => [])) as Array<{
      id: string;
      status: string;
      auth_providers: Array<'email' | 'google'>;
    }>;
    const account = rows[0];

    if (!account || account.status === 'closed' || account.status === 'suspended_permanent') {
      return {
        ok: true,
        status: 202,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'anti_enumeration_accepted',
        message: GENERIC_RECOVERY_MESSAGE,
        internalReason: 'unknown_or_inactive_account',
      };
    }

    if (account.auth_providers.includes('google') && !account.auth_providers.includes('email')) {
      return {
        ok: true,
        status: 202,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'anti_enumeration_accepted',
        message: GENERIC_RECOVERY_MESSAGE,
        internalReason: 'obs38_google_only_blocked_parallel_password',
      };
    }

    // Real GoTrue dispatch for email-enabled accounts: NEVER swallow delivery failure
    let recoverRes: Response;
    try {
      recoverRes = await this.fetchImpl(`${cfg.baseUrl}/auth/v1/recover`, {
        method: 'POST',
        headers: {
          apikey: cfg.anonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, redirect_to: cfg.callbackUrl }),
      });
    } catch {
      return {
        ok: false,
        status: 503,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'error',
        error: 'GOTRUE_RECOVERY_DISPATCH_FAILED',
        message: 'Falha ao encaminhar recuperação de acesso ao provedor de e-mail.',
      };
    }

    if (!recoverRes.ok) {
      return {
        ok: false,
        status: 503,
        mode: this.mode,
        productionAuthReady: this.productionAuthReady,
        outcome: 'error',
        error: 'GOTRUE_RECOVERY_DISPATCH_FAILED',
        message: 'Não foi possível disparar a recuperação de acesso pelo provedor.',
      };
    }

    return {
      ok: true,
      status: 202,
      mode: this.mode,
      productionAuthReady: this.productionAuthReady,
      outcome: 'anti_enumeration_accepted',
      message: GENERIC_RECOVERY_MESSAGE,
      internalReason: 'gotrue_recovery_dispatched',
    };
  }
}

export function resolveConsumerAuthRuntime(opts?: {
  nodeEnv?: string;
  requestedMode?: string;
  preferRemoteGoTrue?: boolean;
  goTrueOptions?: SupabaseGoTrueAdapterOptions;
}): ConsumerAuthRuntimeResolution {
  const nodeEnv = (opts?.nodeEnv ?? process.env.NODE_ENV ?? 'development').trim().toLowerCase();
  const requestedRaw =
    opts?.preferRemoteGoTrue === true
      ? 'supabase_gotrue'
      : (opts?.requestedMode ?? process.env.ARKA_CONSUMER_AUTH_MODE ?? '').trim().toLowerCase();

  const sandboxRequestedExplicitly = requestedRaw === 'isolated_pglite';
  const isProduction = nodeEnv === 'production';
  const sandboxForbiddenInProduction = isProduction && sandboxRequestedExplicitly;

  const mode: AuthConsumerMode = isProduction
    ? 'supabase_gotrue'
    : requestedRaw === 'supabase_gotrue'
      ? 'supabase_gotrue'
      : 'isolated_pglite';

  const sandboxAllowed = !isProduction && mode === 'isolated_pglite';

  const probeGoTrue = new SupabaseGoTrueAuthConsumerAdapter({
    ...opts?.goTrueOptions,
    sandboxForbiddenInProduction,
  });

  return {
    mode,
    nodeEnv,
    sandboxAllowed,
    sandboxRequestedExplicitly,
    sandboxForbiddenInProduction,
    gotrueConfigured: probeGoTrue.productionAuthReady,
  };
}

export function isIsolatedSandboxUiAllowed(opts?: {
  nodeEnv?: string;
  requestedMode?: string;
}): boolean {
  const res = resolveConsumerAuthRuntime(opts);
  return res.sandboxAllowed && res.mode === 'isolated_pglite' && res.nodeEnv !== 'production';
}

export function createAuthConsumerAdapter(opts: {
  db: Stage2Db;
  config?: Stage2RuntimeConfig;
  preferRemoteGoTrue?: boolean;
  requestedMode?: string;
  nodeEnvOverride?: string;
  goTrueOptions?: SupabaseGoTrueAdapterOptions;
}): AuthConsumerAdapter {
  const resolution = resolveConsumerAuthRuntime({
    nodeEnv: opts.nodeEnvOverride,
    requestedMode: opts.requestedMode,
    preferRemoteGoTrue: opts.preferRemoteGoTrue,
    goTrueOptions: opts.goTrueOptions,
  });

  if (resolution.mode === 'supabase_gotrue' || resolution.nodeEnv === 'production') {
    return new SupabaseGoTrueAuthConsumerAdapter({
      ...opts.goTrueOptions,
      db: opts.db,
      config: opts.config,
      sandboxForbiddenInProduction: resolution.sandboxForbiddenInProduction,
    });
  }

  return new IsolatedPgliteAuthConsumerAdapter(opts.db, opts.config, {
    nodeEnv: resolution.nodeEnv,
  });
}

// ============================================================================
// 3. Anti-Open-Redirect & Sealed Origin Context (ark_origin_ctx)
// ============================================================================

export function parseOriginInput(rawOrigin: string | null | undefined): {
  kind: 'empty' | 'root' | 'church_slug' | 'invite_church_id' | 'blocked';
  slug?: string;
  churchId?: string;
  rejectionReason: OriginValidationResult['rejectionReason'];
} {
  if (rawOrigin === null || rawOrigin === undefined) {
    return { kind: 'empty', rejectionReason: null };
  }

  const trimmed = String(rawOrigin).trim();
  if (!trimmed) {
    return { kind: 'empty', rejectionReason: null };
  }

  const lower = trimmed.toLowerCase();

  // Reject raw invite codes in URLs before anything else
  if (/(^|[?&#])(c|code|invite_code|invitecode|serverproof|server_proof)=/i.test(trimmed)) {
    return { kind: 'blocked', rejectionReason: 'FORBIDDEN_RAW_INVITE_CODE' };
  }

  // Strict Open-Redirect rejections: protocols, protocol-relative, backslashes, userinfo, traversal, CRLF
  if (
    /[\r\n\0\\@]/.test(trimmed) ||
    /%0d|%0a|%5c|%40|%2f%2f/i.test(trimmed) ||
    lower.startsWith('//') ||
    /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ||
    trimmed.includes('..') ||
    !trimmed.startsWith('/')
  ) {
    return { kind: 'blocked', rejectionReason: 'OPEN_REDIRECT_BLOCKED' };
  }

  // Strip benign fragment/query (already verified free of invite secrets)
  const pathname = trimmed.split(/[?#]/)[0];

  if (pathname === '/') {
    return { kind: 'root', rejectionReason: null };
  }

  const churchMatch = /^\/igrejas\/([a-z0-9][a-z0-9-]{0,126}[a-z0-9]?)$/i.exec(pathname);
  if (churchMatch) {
    const slug = churchMatch[1].toLowerCase();
    if (!CHURCH_SLUG_REGEX.test(slug)) {
      return { kind: 'blocked', rejectionReason: 'INVALID_ORIGIN_PATH' };
    }
    return { kind: 'church_slug', slug, rejectionReason: null };
  }

  const inviteMatch = /^\/i\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(
    pathname,
  );
  if (inviteMatch) {
    return {
      kind: 'invite_church_id',
      churchId: inviteMatch[1].toLowerCase(),
      rejectionReason: null,
    };
  }

  return { kind: 'blocked', rejectionReason: 'OPEN_REDIRECT_BLOCKED' };
}

export async function validateOriginAgainstDb(
  db: Stage2Db,
  input: {
    originPath?: string | null;
    churchId?: string | null;
    churchSlug?: string | null;
    flow?: 'seo_public' | 'institutional_invite_qr' | null;
    hasValidInviteServerProof?: boolean;
  },
): Promise<OriginValidationResult> {
  // 1. If explicit originPath was passed, validate it first against Open Redirects
  let targetSlug = input.churchSlug?.trim().toLowerCase() || null;
  let targetChurchId = input.churchId?.trim().toLowerCase() || null;
  let flow: 'seo_public' | 'institutional_invite_qr' | null = input.flow ?? null;

  if (input.originPath !== undefined && input.originPath !== null && input.originPath.trim() !== '') {
    const parsed = parseOriginInput(input.originPath);
    if (parsed.kind === 'blocked') {
      return {
        valid: false,
        churchId: null,
        churchSlug: null,
        churchName: null,
        verificationStatus: null,
        flow: null,
        safeRedirectPath: '/',
        rejectionReason: parsed.rejectionReason,
      };
    }
    if (parsed.kind === 'root' || parsed.kind === 'empty') {
      return {
        valid: true,
        churchId: null,
        churchSlug: null,
        churchName: null,
        verificationStatus: null,
        flow: null,
        safeRedirectPath: '/',
        rejectionReason: null,
      };
    }
    if (parsed.kind === 'church_slug') {
      targetSlug = parsed.slug ?? null;
      flow = 'seo_public';
    } else if (parsed.kind === 'invite_church_id') {
      targetChurchId = parsed.churchId ?? null;
      flow = 'institutional_invite_qr';
    }
  }

  if (!targetSlug && !targetChurchId) {
    return {
      valid: true,
      churchId: null,
      churchSlug: null,
      churchName: null,
      verificationStatus: null,
      flow: null,
      safeRedirectPath: '/',
      rejectionReason: null,
    };
  }

  if (targetChurchId && !UUID_REGEX.test(targetChurchId)) {
    return {
      valid: false,
      churchId: null,
      churchSlug: null,
      churchName: null,
      verificationStatus: null,
      flow: null,
      safeRedirectPath: '/',
      rejectionReason: 'INVALID_ORIGIN_PATH',
    };
  }

  if (targetSlug && !CHURCH_SLUG_REGEX.test(targetSlug)) {
    return {
      valid: false,
      churchId: null,
      churchSlug: null,
      churchName: null,
      verificationStatus: null,
      flow: null,
      safeRedirectPath: '/',
      rejectionReason: 'INVALID_ORIGIN_PATH',
    };
  }

  const church = await db.asService(async (q) => {
    const rows = await q<{
      id: string;
      slug: string;
      name: string;
      verification_status: string;
      deleted_at: string | null;
    }>(
      targetChurchId
        ? `SELECT id::text, slug, name, verification_status::text, deleted_at::text
           FROM public.churches WHERE id = $1::uuid LIMIT 1`
        : `SELECT id::text, slug, name, verification_status::text, deleted_at::text
           FROM public.churches WHERE slug = $1::text LIMIT 1`,
      [targetChurchId ?? targetSlug],
    );
    return rows[0] ?? null;
  });

  if (!church) {
    return {
      valid: false,
      churchId: null,
      churchSlug: null,
      churchName: null,
      verificationStatus: null,
      flow: null,
      safeRedirectPath: '/',
      rejectionReason: 'CHURCH_NOT_FOUND',
    };
  }

  // Rejected or soft-deleted church MUST NEVER become a redirect destination
  if (church.deleted_at !== null || church.verification_status === 'rejected') {
    return {
      valid: false,
      churchId: null,
      churchSlug: null,
      churchName: null,
      verificationStatus: null,
      flow: null,
      safeRedirectPath: '/',
      rejectionReason: 'CHURCH_REJECTED_OR_DELETED',
    };
  }

  const effectiveFlow = flow ?? 'seo_public';

  if (effectiveFlow === 'institutional_invite_qr') {
    if (church.verification_status !== 'verified') {
      return {
        valid: false,
        churchId: null,
        churchSlug: null,
        churchName: null,
        verificationStatus: null,
        flow: null,
        safeRedirectPath: '/',
        rejectionReason: 'CHURCH_NOT_VERIFIED_FOR_INVITE',
      };
    }

    // If a valid sealed cryptographic serverProof is present, resume at /i/:churchId;
    // otherwise fall back safely to the verified public page /igrejas/:slug.
    const safeRedirectPath = input.hasValidInviteServerProof
      ? `/i/${church.id}`
      : `/igrejas/${church.slug}`;

    return {
      valid: true,
      churchId: church.id,
      churchSlug: church.slug,
      churchName: church.name,
      verificationStatus: 'verified',
      flow: 'institutional_invite_qr',
      safeRedirectPath,
      rejectionReason: null,
    };
  }

  const verStatus: 'verified' | 'pending' =
    church.verification_status === 'verified' ? 'verified' : 'pending';

  return {
    valid: true,
    churchId: church.id,
    churchSlug: church.slug,
    churchName: church.name,
    verificationStatus: verStatus,
    flow: 'seo_public',
    safeRedirectPath: `/igrejas/${church.slug}`,
    rejectionReason: null,
  };
}

export async function sealOriginContextEnvelope(
  input: {
    churchId: string;
    churchSlug: string;
    flow: 'seo_public' | 'institutional_invite_qr';
    serverProof?: string | null;
    boundSub?: string | null;
    nowMs?: number;
    ttlMs?: number;
  },
  secretsOverride?: Partial<InviteServerSecrets>,
): Promise<{ sealedToken: string; payload: PreservedInviteStatePayload }> {
  const secrets = getInviteServerSecrets(secretsOverride);
  return sealInviteStateEnvelope(
    {
      flow: input.flow,
      churchId: input.churchId,
      churchSlug: input.churchSlug,
      serverProof: input.serverProof ?? null,
      boundSub: input.boundSub ?? null,
      nowMs: input.nowMs,
      ttlMs: input.ttlMs ?? 15 * 60_000,
    },
    secrets.authStateSecret,
  );
}

export async function consumeOriginContextEnvelope(
  params: {
    sealedToken: string;
    db: Stage2Db;
    nonceStore: InviteStateNonceStore;
    expectedSub?: string | null;
    nowMs?: number;
    secretsOverride?: Partial<InviteServerSecrets>;
  },
): Promise<{
  ok: boolean;
  safeRedirectPath: string;
  envelope?: PreservedInviteStatePayload;
  churchName?: string | null;
  error?: string;
}> {
  const nowMs = params.nowMs ?? Date.now();
  let secrets: InviteServerSecrets;
  try {
    secrets = getInviteServerSecrets(params.secretsOverride);
  } catch (err) {
    return {
      ok: false,
      safeRedirectPath: '/',
      error: redactInviteSecrets(err instanceof Error ? err.message : 'MISSING_SECRET'),
    };
  }

  let unsealed: PreservedInviteStatePayload;
  try {
    unsealed = await verifyAndUnsealInviteStateEnvelope(
      params.sealedToken,
      secrets.authStateSecret,
      {
        nowMs,
        expectedSub: params.expectedSub,
      },
    );
  } catch (err) {
    return {
      ok: false,
      safeRedirectPath: '/',
      error: err instanceof Error ? err.message : 'ORIGIN_STATE_INVALID',
    };
  }

  // Atomic single-use nonce consumption (single-instance In-Memory store;
  // distributed store required prior to horizontal production scaling).
  const consumed = params.nonceStore.consume(unsealed.nonce, unsealed.exp, nowMs);
  if (!consumed) {
    return {
      ok: false,
      safeRedirectPath: '/',
      error: 'ORIGIN_STATE_ALREADY_CONSUMED',
    };
  }

  const hasValidProof =
    unsealed.flow === 'institutional_invite_qr' &&
    typeof unsealed.serverProof === 'string' &&
    /^[0-9a-f]{64}$/i.test(unsealed.serverProof);

  // Re-validate church existence, non-deleted & non-rejected status in PostgreSQL (prevents TOCTOU)
  const dbCheck = await validateOriginAgainstDb(params.db, {
    churchId: unsealed.churchId,
    churchSlug: unsealed.churchSlug ?? null,
    flow: unsealed.flow,
    hasValidInviteServerProof: hasValidProof,
  });

  if (!dbCheck.valid) {
    await writeSafeConsumerAudit(params.db, {
      actorAccountId: params.expectedSub ?? null,
      eventType: 'auth_origin_context_rejected_at_callback',
      resourceType: 'churches',
      resourceId: unsealed.churchId,
      churchId: unsealed.churchId,
      outcome: 'denied',
      metadata: { reason: dbCheck.rejectionReason ?? 'INVALID_CHURCH_DESTINATION' },
    });
    return {
      ok: false,
      safeRedirectPath: '/',
      error: dbCheck.rejectionReason ?? 'INVALID_ORIGIN_CHURCH',
    };
  }

  return {
    ok: true,
    safeRedirectPath: dbCheck.safeRedirectPath,
    envelope: unsealed,
    churchName: dbCheck.churchName,
  };
}
