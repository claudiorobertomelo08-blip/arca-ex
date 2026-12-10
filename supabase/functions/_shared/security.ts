// ============================================================================
// ARKA EX — Edge & Server Security Core (Stage 1 + Stage 2B Bloco B2)
// Covers:
//   - JWT HS256/WebCrypto signature, expiry, iss, aud & capability-audience binding
//   - Governança §8, ADR-001 Rev.1, D2B-03 & D2B-05 Capability/Audience enforcement
//   - Rate Limiting (Stage 1/2A + Stage 2B B2 invite & church management policies)
//   - Secret/Token/PII/Invite sanitization for security_audit_logs & responses
//   - Bloco B2 Cryptographic Invite Layer (CSRNG, HMAC-SHA256 pepper, AES-256-GCM
//     HttpOnly sealed state envelope, single-use nonce store, Referrer/no-store headers)
// Strictly Web-Standard APIs ONLY (runs identically in Deno Edge & Node 22).
// ============================================================================

export type ClientCapability = 'mobile' | 'web_consumer' | 'web_admin';
export type AuthAssuranceLevel = 'aal1' | 'aal2';

export interface JwtValidationConfig {
  issuer: string;
  mobileAudience: string;
  webConsumerAudience?: string;
  adminAudience: string;
}

export interface VerifiedSessionClaims {
  sub: string;
  iss: string;
  aud: string | string[];
  exp: number;
  capability: ClientCapability;
  aal: AuthAssuranceLevel;
  email_verified?: boolean;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RAW_INVITE_CODE_REGEX = /^[A-Za-z0-9_-]{16,128}$/;

export function getRuntimeEnv(name: string): string | undefined {
  const denoEnv = (
    globalThis as { Deno?: { env?: { get?: (key: string) => string | undefined } } }
  ).Deno?.env;
  if (denoEnv && typeof denoEnv.get === 'function') {
    const val = denoEnv.get(name);
    if (val !== undefined && val !== '') return val;
  }
  const nodeEnv = (
    globalThis as { process?: { env?: Record<string, string | undefined> } }
  ).process?.env;
  if (nodeEnv) {
    const val = nodeEnv[name];
    if (val !== undefined && val !== '') return val;
  }
  return undefined;
}

export function getJwtValidationConfig(
  overrides?: Partial<JwtValidationConfig>,
): JwtValidationConfig {
  return {
    issuer: overrides?.issuer ?? getRuntimeEnv('ARKA_JWT_ISSUER') ?? 'arka-ex-auth',
    mobileAudience:
      overrides?.mobileAudience ?? getRuntimeEnv('ARKA_MOBILE_AUDIENCE') ?? 'arka_mobile',
    webConsumerAudience:
      overrides?.webConsumerAudience ??
      getRuntimeEnv('ARKA_WEB_CONSUMER_AUDIENCE') ??
      'arka_web_consumer',
    adminAudience:
      overrides?.adminAudience ?? getRuntimeEnv('ARKA_ADMIN_AUDIENCE') ?? 'arka_web_admin',
  };
}

export interface RateLimitPolicy {
  id: string;
  phase: '1_2A_active' | '2B_stage2_spec' | '2C_stage3_spec' | '2D_stage4_spec';
  activeInStage1: boolean;
  windowMs: number;
  maxRequests: number;
  description: string;
}

export const RATE_LIMIT_POLICIES: Record<string, RateLimitPolicy> = {
  auth_login: {
    id: 'auth_login',
    phase: '1_2A_active',
    activeInStage1: true,
    windowMs: 60_000,
    maxRequests: 10,
    description: 'Auth sign-in brute-force protection (Stage 1 active)',
  },
  auth_signup: {
    id: 'auth_signup',
    phase: '1_2A_active',
    activeInStage1: true,
    windowMs: 60_000,
    maxRequests: 5,
    description: 'Auth signup and email verification throttling (Stage 1 active)',
  },
  auth_recovery: {
    id: 'auth_recovery',
    phase: '1_2A_active',
    activeInStage1: true,
    windowMs: 300_000,
    maxRequests: 4,
    description: 'OBS-38 password recovery rate limiting without email enumeration (Stage 1 active)',
  },
  edge_base: {
    id: 'edge_base',
    phase: '1_2A_active',
    activeInStage1: true,
    windowMs: 60_000,
    maxRequests: 30,
    description: 'Stage 1 Edge base gateway rate limit',
  },
  edge_admin_mutations: {
    id: 'edge_admin_mutations',
    phase: '2B_stage2_spec',
    activeInStage1: false,
    windowMs: 60_000,
    maxRequests: 60,
    description: 'Stage 2 Next.js Admin mutations rate limit',
  },
  church_management_mutations: {
    id: 'church_management_mutations',
    phase: '2B_stage2_spec',
    activeInStage1: false,
    windowMs: 60_000,
    maxRequests: 60,
    description: 'Stage 2B Bloco B2 shared church management mutations (mobile/web_consumer/web_admin)',
  },
  invite_resolve: {
    id: 'invite_resolve',
    phase: '2B_stage2_spec',
    activeInStage1: false,
    windowMs: 60_000,
    maxRequests: 30,
    description: 'Stage 2B Bloco B2 public QR/invite resolution anti-enumeration throttling',
  },
  invite_accept: {
    id: 'invite_accept',
    phase: '2B_stage2_spec',
    activeInStage1: false,
    windowMs: 60_000,
    maxRequests: 10,
    description: 'Stage 2B Bloco B2 authenticated invite acceptance anti-abuse throttling',
  },
  invite_manage: {
    id: 'invite_manage',
    phase: '2B_stage2_spec',
    activeInStage1: false,
    windowMs: 60_000,
    maxRequests: 20,
    description: 'Stage 2B Bloco B2 invite lifecycle management (activate/pause/resume/rotate/revoke)',
  },
  qr_asset_download: {
    id: 'qr_asset_download',
    phase: '2B_stage2_spec',
    activeInStage1: false,
    windowMs: 60_000,
    maxRequests: 60,
    description: 'Stage 2B Bloco B5 QR Code SVG/PNG local generation & download rate limit (60 req/min)',
  },
  membership_request: {
    id: 'membership_request',
    phase: '2B_stage2_spec',
    activeInStage1: false,
    windowMs: 60_000,
    maxRequests: 20,
    description: 'Stage 2B Bloco B5 manual church membership request anti-abuse throttling',
  },
  consumer_actions: {
    id: 'consumer_actions',
    phase: '2B_stage2_spec',
    activeInStage1: false,
    windowMs: 60_000,
    maxRequests: 60,
    description: 'Stage 2B Bloco B6 authenticated consumer follow, context, and prayer mutations',
  },
  edge_app_mutations: {
    id: 'edge_app_mutations',
    phase: '2C_stage3_spec',
    activeInStage1: false,
    windowMs: 60_000,
    maxRequests: 40,
    description: 'Architectural spec for Stage 3 Expo app mutations',
  },
  edge_upload_emit: {
    id: 'edge_upload_emit',
    phase: '2D_stage4_spec',
    activeInStage1: false,
    windowMs: 3_600_000,
    maxRequests: 10,
    description: 'Architectural spec for Stage 4 upload emission after D-05 + PF-01 (endpoint DOES NOT EXIST in Stage 1/2B)',
  },
};

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();

  public check(
    policyId: keyof typeof RATE_LIMIT_POLICIES,
    subjectKey: string,
    nowMs: number = Date.now(),
  ): {
    allowed: boolean;
    status: 200 | 429;
    limit: number;
    remaining: number;
    retryAfterSeconds: number;
  } {
    const policy = RATE_LIMIT_POLICIES[policyId];
    if (!policy) {
      throw new Error(`Unknown rate limit policy: ${String(policyId)}`);
    }

    const bucketKey = `${policy.id}:${subjectKey}`;
    const cutoff = nowMs - policy.windowMs;
    const history = (this.buckets.get(bucketKey) ?? []).filter((ts) => ts > cutoff);

    if (history.length >= policy.maxRequests) {
      const oldest = history[0] ?? nowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + policy.windowMs - nowMs) / 1000));
      this.buckets.set(bucketKey, history);
      return {
        allowed: false,
        status: 429,
        limit: policy.maxRequests,
        remaining: 0,
        retryAfterSeconds,
      };
    }

    history.push(nowMs);
    this.buckets.set(bucketKey, history);
    return {
      allowed: true,
      status: 200,
      limit: policy.maxRequests,
      remaining: Math.max(0, policy.maxRequests - history.length),
      retryAfterSeconds: 0,
    };
  }
}

export function applyInviteSecurityHeaders(
  headers: Record<string, string> = {},
  includeNoReferrer: boolean = true,
): Record<string, string> {
  return {
    'Cache-Control': 'no-store',
    Pragma: 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    ...(includeNoReferrer ? { 'Referrer-Policy': 'no-referrer' } : {}),
    ...headers,
  };
}

export function rateLimit429Response(
  result: ReturnType<SlidingWindowRateLimiter['check']>,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(
    JSON.stringify({
      error: 'TOO_MANY_REQUESTS',
      code: 429,
      message: 'Muitas tentativas. Aguarde antes de tentar novamente.',
      retry_after_seconds: result.retryAfterSeconds,
    }),
    {
      status: 429,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Retry-After': String(result.retryAfterSeconds),
        'X-RateLimit-Limit': String(result.limit),
        'X-RateLimit-Remaining': '0',
        ...extraHeaders,
      },
    },
  );
}

const FORBIDDEN_AUDIT_KEY_PATTERN =
  /^(password|passwd|secret|token|access_token|refresh_token|jwt|authorization|cookie|private_key|api_key|service_role_key|password_hash|otp_code|recovery_token|bearer|email|phone|auth_email|auth_phone|invite_code|invitecode|raw_code|rawcode|raw_invite_code|rawinvitecode|invite_secret|invitesecret|invite_token|invitetoken|invite_code_hash|invitecodehash|server_proof|serverproof|db_verifier|dbverifier|pepper|invite_pepper|hmac_pepper|state_secret|auth_state_secret|p_invite_code_hash|p_new_invite_code_hash|ark_invite_ctx|ark_origin_ctx|ark_oauth_state|ark_consumer_session|oauth_state|code_verifier|code_challenge|signup_token|sandbox_verify|c)$/i;

export function redactInviteSecrets(value: string): string {
  return value
    .replace(/([?&#](?:c|code|invite_code|inviteCode|serverProof|token)=)[^&#\s]+/gi, '$1[REDACTED]')
    .replace(/\b[0-9a-f]{64}\b/gi, '[REDACTED_HEX64]');
}

export function sanitizeAuditMetadata(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_AUDIT_KEY_PATTERN.test(k)) {
      continue;
    }
    if (Array.isArray(v)) {
      clean[k] = v
        .map((item) => {
          if (typeof item === 'string') {
            const redacted = redactInviteSecrets(item);
            return redacted.length > 160 ? `${redacted.slice(0, 157)}...` : redacted;
          }
          if (item && typeof item === 'object' && !Array.isArray(item)) {
            return sanitizeAuditMetadata(item);
          }
          if (typeof item === 'number' || typeof item === 'boolean' || item === null) {
            return item;
          }
          return undefined;
        })
        .filter((x) => x !== undefined);
    } else if (v && typeof v === 'object') {
      clean[k] = sanitizeAuditMetadata(v);
    } else if (typeof v === 'string') {
      const redacted = redactInviteSecrets(v);
      clean[k] = redacted.length > 160 ? `${redacted.slice(0, 157)}...` : redacted;
    } else if (typeof v === 'number' || typeof v === 'boolean' || v === null) {
      clean[k] = v;
    }
  }
  return clean;
}

function base64UrlToUint8Array(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function uint8ArrayToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    const x = i < aBytes.length ? aBytes[i] : 0;
    const y = i < bBytes.length ? bBytes[i] : 0;
    diff |= x ^ y;
  }
  return diff === 0;
}

function normalizeAudienceList(aud: unknown): string[] {
  if (typeof aud === 'string') {
    return aud.trim() ? [aud.trim()] : [];
  }
  if (Array.isArray(aud)) {
    return aud
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map((item) => item.trim());
  }
  return [];
}

function isAudienceValidForCapability(
  capability: ClientCapability,
  aud: unknown,
  config: JwtValidationConfig,
): boolean {
  const audiences = normalizeAudienceList(aud);
  if (audiences.length === 0) return false;
  const webConsumerAud = config.webConsumerAudience ?? 'arka_web_consumer';

  if (capability === 'mobile') {
    return (
      audiences.includes(config.mobileAudience) &&
      !audiences.includes(config.adminAudience) &&
      !audiences.includes(webConsumerAud)
    );
  }
  if (capability === 'web_consumer') {
    return (
      audiences.includes(webConsumerAud) &&
      !audiences.includes(config.adminAudience) &&
      !audiences.includes(config.mobileAudience)
    );
  }
  if (capability === 'web_admin') {
    return (
      audiences.includes(config.adminAudience) &&
      !audiences.includes(config.mobileAudience) &&
      !audiences.includes(webConsumerAud)
    );
  }
  return false;
}

export async function signHs256Jwt(
  payload: VerifiedSessionClaims,
  secret: string,
): Promise<string> {
  if (!secret || secret.length < 16) {
    throw new Error('JWT secret must be configured with at least 16 characters');
  }
  const encoder = new TextEncoder();
  const headerB64 = uint8ArrayToBase64Url(
    encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })),
  );
  const payloadB64 = uint8ArrayToBase64Url(encoder.encode(JSON.stringify(payload)));
  const signingInput = `${headerB64}.${payloadB64}`;

  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(signingInput));
  return `${signingInput}.${uint8ArrayToBase64Url(new Uint8Array(sig))}`;
}

export interface VerifyJwtOptions {
  nowSeconds?: number;
  jwtConfig?: JwtValidationConfig;
}

export async function verifyHs256Jwt(
  token: string,
  secret: string,
  nowOrOptions: number | VerifyJwtOptions = {},
): Promise<VerifiedSessionClaims> {
  if (!secret || secret.length < 16) {
    throw new Error('SERVER_JWT_SECRET_NOT_CONFIGURED');
  }

  const nowSeconds =
    typeof nowOrOptions === 'number'
      ? nowOrOptions
      : (nowOrOptions.nowSeconds ?? Math.floor(Date.now() / 1000));
  const jwtConfig =
    typeof nowOrOptions === 'number'
      ? getJwtValidationConfig()
      : (nowOrOptions.jwtConfig ?? getJwtValidationConfig());

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('INVALID_JWT_FORMAT');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );

  const sigBytes = base64UrlToUint8Array(sigB64);
  const sigBuffer = sigBytes.buffer.slice(
    sigBytes.byteOffset,
    sigBytes.byteOffset + sigBytes.byteLength,
  ) as ArrayBuffer;

  const valid = await crypto.subtle.verify(
    'HMAC',
    key,
    sigBuffer,
    encoder.encode(`${headerB64}.${payloadB64}`),
  );
  if (!valid) {
    throw new Error('INVALID_JWT_SIGNATURE');
  }

  const headerJson = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(headerB64)));
  if (headerJson?.alg !== 'HS256') {
    throw new Error('UNSUPPORTED_JWT_ALG');
  }

  const claims = JSON.parse(
    new TextDecoder().decode(base64UrlToUint8Array(payloadB64)),
  ) as VerifiedSessionClaims;

  if (!claims?.sub || typeof claims.exp !== 'number' || claims.exp <= nowSeconds) {
    throw new Error('JWT_EXPIRED_OR_INVALID_SUB');
  }

  if (typeof claims.iss !== 'string' || claims.iss !== jwtConfig.issuer) {
    throw new Error('INVALID_JWT_ISSUER');
  }

  if (
    claims.capability !== 'mobile' &&
    claims.capability !== 'web_consumer' &&
    claims.capability !== 'web_admin'
  ) {
    throw new Error('INVALID_CAPABILITY_CLAIM');
  }

  if (!isAudienceValidForCapability(claims.capability, claims.aud, jwtConfig)) {
    throw new Error('INVALID_JWT_AUDIENCE');
  }

  return claims;
}

export type RouteSecurityClass =
  | 'public'
  | 'mobile_or_admin'
  | 'mobile_or_web_consumer'
  | 'church_management'
  | 'web_admin'
  | 'sovereign'
  | 'financial';

export function assertRouteCapability(
  claims: VerifiedSessionClaims,
  routeClass: RouteSecurityClass,
  jwtConfig: JwtValidationConfig = getJwtValidationConfig(),
): { allowed: true; error?: string } | { allowed: false; status: 403; error: string } {
  if (claims.iss !== jwtConfig.issuer) {
    return {
      allowed: false,
      status: 403,
      error: 'FORBIDDEN_INVALID_ISSUER: token issuer mismatch',
    };
  }

  if (!isAudienceValidForCapability(claims.capability, claims.aud, jwtConfig)) {
    return {
      allowed: false,
      status: 403,
      error: 'FORBIDDEN_AUDIENCE_CAPABILITY_MISMATCH: audience does not match capability',
    };
  }

  // Governança §8 & ADR-001 Rev.1: 'mobile' and 'web_consumer' NEVER access web_admin, sovereign, or financial surfaces (403)
  if (
    (claims.capability === 'mobile' || claims.capability === 'web_consumer') &&
    (routeClass === 'web_admin' || routeClass === 'sovereign' || routeClass === 'financial')
  ) {
    return {
      allowed: false,
      status: 403,
      error: `FORBIDDEN_CAPABILITY: ${claims.capability} token cannot access admin, sovereign, or financial routes`,
    };
  }

  // Consumer/invite endpoints accept 'mobile' or 'web_consumer' (never host-isolated 'web_admin' tokens)
  if (
    routeClass === 'mobile_or_web_consumer' &&
    claims.capability !== 'mobile' &&
    claims.capability !== 'web_consumer'
  ) {
    return {
      allowed: false,
      status: 403,
      error: 'FORBIDDEN_CAPABILITY: mobile or web_consumer capability required',
    };
  }

  // D2B-03 / D2B-05: Shared church management routes accept 'mobile', 'web_consumer', or 'web_admin'
  // (NEVER grants institutional privilege by channel — PostgreSQL enforces active membership + 14 links + context)
  if (
    routeClass === 'church_management' &&
    claims.capability !== 'mobile' &&
    claims.capability !== 'web_consumer' &&
    claims.capability !== 'web_admin'
  ) {
    return {
      allowed: false,
      status: 403,
      error: 'FORBIDDEN_CAPABILITY: invalid client capability for church_management',
    };
  }

  if (routeClass === 'web_admin' && claims.capability !== 'web_admin') {
    return {
      allowed: false,
      status: 403,
      error: 'FORBIDDEN_CAPABILITY: web_admin capability required',
    };
  }

  if (routeClass === 'sovereign' || routeClass === 'financial') {
    if (claims.capability !== 'web_admin') {
      return {
        allowed: false,
        status: 403,
        error: 'FORBIDDEN_CAPABILITY: web_admin capability required',
      };
    }
    if (claims.aal !== 'aal2') {
      return {
        allowed: false,
        status: 403,
        error: 'FORBIDDEN_2FA_REQUIRED: aal2 required for sovereign/financial route',
      };
    }
  }

  return { allowed: true };
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.get('authorization') ?? req.headers.get('Authorization');
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export function registerDenoServe(
  handler: (req: Request) => Promise<Response> | Response,
): boolean {
  type DenoServeFn = {
    (fn: (req: Request) => Promise<Response> | Response): unknown;
    (
      opts: { port: number; hostname?: string },
      fn: (req: Request) => Promise<Response> | Response,
    ): unknown;
  };
  const denoGlobal = (globalThis as { Deno?: { serve?: DenoServeFn } }).Deno;
  if (denoGlobal && typeof denoGlobal.serve === 'function') {
    const portRaw = getRuntimeEnv('EDGE_PORT');
    const port = portRaw ? Number(portRaw) : 0;
    if (Number.isInteger(port) && port > 0) {
      denoGlobal.serve(
        { port, hostname: getRuntimeEnv('EDGE_HOSTNAME') ?? '127.0.0.1' },
        handler,
      );
    } else {
      denoGlobal.serve(handler);
    }
    return true;
  }
  return false;
}

// ============================================================================
// Bloco B2 Cryptographic Invite & Sealed State Envelope Primitives
// ============================================================================

export interface InviteServerSecrets {
  inviteHmacPepper: string;
  authStateSecret: string;
}

const WEAK_PLACEHOLDER_PATTERNS = [
  'change_me',
  'placeholder',
  'your_secret',
  'example',
  'default_secret',
  '0000000000000000',
];

function validateServerSecretValue(value: string | undefined, errPrefix: string): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (trimmed.length < 32) {
    throw new Error(`${errPrefix}_NOT_CONFIGURED_OR_WEAK`);
  }
  const lower = trimmed.toLowerCase();
  if (WEAK_PLACEHOLDER_PATTERNS.some((p) => lower.includes(p))) {
    throw new Error(`${errPrefix}_PLACEHOLDER_FORBIDDEN`);
  }
  return trimmed;
}

export function getInviteServerSecrets(
  overrides?: Partial<InviteServerSecrets>,
): InviteServerSecrets {
  const inviteHmacPepper = validateServerSecretValue(
    overrides?.inviteHmacPepper ?? getRuntimeEnv('ARKA_INVITE_HMAC_PEPPER'),
    'ARKA_INVITE_HMAC_PEPPER',
  );
  const authStateSecret = validateServerSecretValue(
    overrides?.authStateSecret ?? getRuntimeEnv('ARKA_AUTH_STATE_SECRET'),
    'ARKA_AUTH_STATE_SECRET',
  );

  if (constantTimeEqual(inviteHmacPepper, authStateSecret)) {
    throw new Error('INVITE_SERVER_SECRETS_MUST_BE_DISTINCT');
  }

  return { inviteHmacPepper, authStateSecret };
}

export function generateCsrngInviteCode(byteLength: number = 24): {
  rawCode: string;
  tokenPrefix: string;
} {
  if (byteLength < 24) {
    throw new Error('INVITE_ENTROPY_MIN_24_BYTES');
  }
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  const rawCode = uint8ArrayToBase64Url(bytes);
  const tokenPrefix = `${rawCode.slice(0, 4)}****`;
  return { rawCode, tokenPrefix };
}

export async function deriveInviteServerProof(
  churchId: string,
  rawCode: string,
  pepper: string,
): Promise<string> {
  if (!UUID_REGEX.test(churchId)) {
    throw new Error('INVALID_CHURCH_ID_FOR_INVITE_PROOF');
  }
  if (!RAW_INVITE_CODE_REGEX.test(rawCode)) {
    throw new Error('INVALID_RAW_INVITE_CODE_FORMAT');
  }
  validateServerSecretValue(pepper, 'ARKA_INVITE_HMAC_PEPPER');

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(pepper),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const msg = `arka-invite-v1:${churchId.toLowerCase()}:${rawCode}`;
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(msg));
  return uint8ArrayToHex(new Uint8Array(sig));
}

export async function deriveInviteDbVerifier(
  churchId: string,
  serverProof: string,
): Promise<string> {
  if (!UUID_REGEX.test(churchId) || !/^[0-9a-f]{64}$/i.test(serverProof)) {
    throw new Error('INVALID_SERVER_PROOF_FOR_DB_VERIFIER');
  }
  const enc = new TextEncoder();
  const digest = await crypto.subtle.digest(
    'SHA-256',
    enc.encode(`arka-db-verifier-v1:${churchId.toLowerCase()}:${serverProof.toLowerCase()}`),
  );
  return uint8ArrayToHex(new Uint8Array(digest));
}

export interface PreservedInviteStatePayload {
  v: 1;
  flow: 'institutional_invite_qr' | 'seo_public';
  churchId: string;
  churchSlug?: string | null;
  serverProof?: string | null;
  nonce: string;
  iat: number;
  exp: number;
  boundSub?: string | null;
}

async function importAuthStateAesKey(stateSecret: string): Promise<CryptoKey> {
  validateServerSecretValue(stateSecret, 'ARKA_AUTH_STATE_SECRET');
  const enc = new TextEncoder();
  const derivedKeyMaterial = await crypto.subtle.digest(
    'SHA-256',
    enc.encode(`arka-auth-state-aes256gcm-v1:${stateSecret}`),
  );
  return crypto.subtle.importKey(
    'raw',
    derivedKeyMaterial,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function sealInviteStateEnvelope(
  input: Omit<PreservedInviteStatePayload, 'v' | 'nonce' | 'iat' | 'exp'> & {
    ttlMs?: number;
    nowMs?: number;
    nonce?: string;
  },
  authStateSecret: string,
): Promise<{ sealedToken: string; payload: PreservedInviteStatePayload }> {
  if (!UUID_REGEX.test(input.churchId)) {
    throw new Error('INVALID_CHURCH_ID_FOR_STATE_ENVELOPE');
  }
  const nowMs = input.nowMs ?? Date.now();
  const ttlMs = input.ttlMs ?? 15 * 60_000;
  if (!Number.isFinite(ttlMs) || ttlMs < 1_000 || ttlMs > 30 * 60_000) {
    throw new Error('INVALID_INVITE_STATE_TTL');
  }

  let nonce = input.nonce;
  if (!nonce) {
    const nb = new Uint8Array(16);
    crypto.getRandomValues(nb);
    nonce = uint8ArrayToBase64Url(nb);
  }

  const payload: PreservedInviteStatePayload = {
    v: 1,
    flow: input.flow,
    churchId: input.churchId.toLowerCase(),
    churchSlug: input.churchSlug ?? null,
    serverProof: input.serverProof ?? null,
    nonce,
    iat: nowMs,
    exp: nowMs + ttlMs,
    boundSub: input.boundSub ?? null,
  };

  const aesKey = await importAuthStateAesKey(authStateSecret);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);

  const enc = new TextEncoder();
  const plaintext = enc.encode(JSON.stringify(payload));
  const aad = enc.encode('arka-invite-state-v1');
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
    aesKey,
    plaintext,
  );

  const sealedToken = `v1.${uint8ArrayToBase64Url(iv)}.${uint8ArrayToBase64Url(new Uint8Array(cipherBuf))}`;
  return { sealedToken, payload };
}

export interface UnsealInviteStateOptions {
  nowMs?: number;
  expectedChurchId?: string;
  expectedSub?: string | null;
}

export async function verifyAndUnsealInviteStateEnvelope(
  sealedToken: string,
  authStateSecret: string,
  opts: UnsealInviteStateOptions = {},
): Promise<PreservedInviteStatePayload> {
  if (!sealedToken || typeof sealedToken !== 'string') {
    throw new Error('INVITE_STATE_MISSING');
  }
  const parts = sealedToken.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') {
    throw new Error('INVITE_STATE_INVALID_FORMAT');
  }

  const aesKey = await importAuthStateAesKey(authStateSecret);
  const ivBytes = base64UrlToUint8Array(parts[1]);
  const cipherBytes = base64UrlToUint8Array(parts[2]);
  if (ivBytes.length !== 12 || cipherBytes.length < 16) {
    throw new Error('INVITE_STATE_INVALID_FORMAT');
  }

  const ivBuf = ivBytes.buffer.slice(ivBytes.byteOffset, ivBytes.byteOffset + ivBytes.byteLength) as ArrayBuffer;
  const cipherBuf = cipherBytes.buffer.slice(
    cipherBytes.byteOffset,
    cipherBytes.byteOffset + cipherBytes.byteLength,
  ) as ArrayBuffer;

  const aad = new TextEncoder().encode('arka-invite-state-v1');
  let decryptedBuf: ArrayBuffer;
  try {
    decryptedBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivBuf, additionalData: aad, tagLength: 128 },
      aesKey,
      cipherBuf,
    );
  } catch {
    throw new Error('INVITE_STATE_INVALID_SIGNATURE_OR_TAMPERED');
  }

  const parsed = JSON.parse(new TextDecoder().decode(decryptedBuf)) as PreservedInviteStatePayload;
  const nowMs = opts.nowMs ?? Date.now();

  if (
    parsed?.v !== 1 ||
    !UUID_REGEX.test(parsed.churchId ?? '') ||
    typeof parsed.nonce !== 'string' ||
    parsed.nonce.length < 16 ||
    typeof parsed.exp !== 'number' ||
    typeof parsed.iat !== 'number'
  ) {
    throw new Error('INVITE_STATE_CORRUPT_PAYLOAD');
  }

  if (parsed.exp <= nowMs) {
    throw new Error('INVITE_STATE_EXPIRED');
  }

  if (
    opts.expectedChurchId &&
    !constantTimeEqual(parsed.churchId.toLowerCase(), opts.expectedChurchId.toLowerCase())
  ) {
    throw new Error('INVITE_STATE_CHURCH_MISMATCH');
  }

  if (
    parsed.boundSub &&
    (!opts.expectedSub || !constantTimeEqual(parsed.boundSub, opts.expectedSub))
  ) {
    throw new Error('INVITE_STATE_SUBJECT_MISMATCH');
  }

  return parsed;
}

/**
 * Single-instance, process-local anti-replay store for sealed invite state nonces.
 *
 * SECURITY BOUNDARY / PRODUCTION LIMITATION:
 * - In this Stage 2B isolated environment (and single-process deployments), the in-memory Map
 *   enforces atomic single-use nonce consumption within the SAME Node/Deno process instance.
 * - Across multiple horizontal instances / serverless replicas without sticky routing, an
 *   in-memory store does NOT prevent cross-instance replay.
 * - MANDATORY PRODUCTION PREREQUISITE before multi-instance scaling: replace with an atomic
 *   distributed store (e.g., Redis `SET NX PX` or PostgreSQL `INSERT ... ON CONFLICT DO NOTHING`).
 */
export class InviteStateNonceStore {
  private readonly consumed = new Map<string, number>();

  public consume(nonce: string, expMs: number, nowMs: number = Date.now()): boolean {
    for (const [k, exp] of this.consumed.entries()) {
      if (exp <= nowMs) {
        this.consumed.delete(k);
      }
    }
    if (expMs <= nowMs) {
      return false;
    }
    if (this.consumed.has(nonce)) {
      return false;
    }
    this.consumed.set(nonce, expMs);
    return true;
  }

  public isConsumed(nonce: string, nowMs: number = Date.now()): boolean {
    const exp = this.consumed.get(nonce);
    if (exp === undefined) return false;
    if (exp <= nowMs) {
      this.consumed.delete(nonce);
      return false;
    }
    return true;
  }
}

// ============================================================================
// Bloco B4 Cryptographic OAuth State + PKCE (S256) & External GoTrue JWT Verify
// ============================================================================

export interface PreservedOAuthStatePayload {
  v: 1;
  provider: 'google';
  state: string;
  codeVerifier: string;
  redirectUri: string;
  nonce: string;
  iat: number;
  exp: number;
}

export async function generatePkcePair(): Promise<{
  state: string;
  codeVerifier: string;
  codeChallenge: string;
  codeChallengeMethod: 'S256';
}> {
  const stateBytes = new Uint8Array(32);
  const verifierBytes = new Uint8Array(48);
  crypto.getRandomValues(stateBytes);
  crypto.getRandomValues(verifierBytes);

  const state = uint8ArrayToBase64Url(stateBytes);
  const codeVerifier = uint8ArrayToBase64Url(verifierBytes);

  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier));
  const codeChallenge = uint8ArrayToBase64Url(new Uint8Array(digest));

  return {
    state,
    codeVerifier,
    codeChallenge,
    codeChallengeMethod: 'S256',
  };
}

export async function sealOAuthStateEnvelope(
  input: {
    state: string;
    codeVerifier: string;
    redirectUri: string;
    nowMs?: number;
    ttlMs?: number;
    nonce?: string;
  },
  authStateSecret: string,
): Promise<{ sealedToken: string; payload: PreservedOAuthStatePayload }> {
  if (!input.state || input.state.length < 24 || !input.codeVerifier || input.codeVerifier.length < 43) {
    throw new Error('INVALID_OAUTH_PKCE_STATE_INPUT');
  }
  const nowMs = input.nowMs ?? Date.now();
  const ttlMs = input.ttlMs ?? 10 * 60_000;
  if (!Number.isFinite(ttlMs) || ttlMs < 1_000 || ttlMs > 30 * 60_000) {
    throw new Error('INVALID_OAUTH_STATE_TTL');
  }

  let nonce = input.nonce;
  if (!nonce) {
    const nb = new Uint8Array(16);
    crypto.getRandomValues(nb);
    nonce = uint8ArrayToBase64Url(nb);
  }

  const payload: PreservedOAuthStatePayload = {
    v: 1,
    provider: 'google',
    state: input.state,
    codeVerifier: input.codeVerifier,
    redirectUri: input.redirectUri,
    nonce,
    iat: nowMs,
    exp: nowMs + ttlMs,
  };

  const aesKey = await importAuthStateAesKey(authStateSecret);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);

  const enc = new TextEncoder();
  const plaintext = enc.encode(JSON.stringify(payload));
  const aad = enc.encode('arka-oauth-state-v1');
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
    aesKey,
    plaintext,
  );

  const sealedToken = `o1.${uint8ArrayToBase64Url(iv)}.${uint8ArrayToBase64Url(new Uint8Array(cipherBuf))}`;
  return { sealedToken, payload };
}

export async function verifyAndUnsealOAuthStateEnvelope(
  sealedToken: string,
  authStateSecret: string,
  opts: {
    nowMs?: number;
    expectedState: string;
  },
): Promise<PreservedOAuthStatePayload> {
  if (!sealedToken || typeof sealedToken !== 'string') {
    throw new Error('OAUTH_STATE_MISSING');
  }
  if (!opts.expectedState || typeof opts.expectedState !== 'string') {
    throw new Error('OAUTH_QUERY_STATE_MISSING');
  }

  const parts = sealedToken.split('.');
  if (parts.length !== 3 || parts[0] !== 'o1') {
    throw new Error('OAUTH_STATE_INVALID_FORMAT');
  }

  const aesKey = await importAuthStateAesKey(authStateSecret);
  const ivBytes = base64UrlToUint8Array(parts[1]);
  const cipherBytes = base64UrlToUint8Array(parts[2]);
  if (ivBytes.length !== 12 || cipherBytes.length < 16) {
    throw new Error('OAUTH_STATE_INVALID_FORMAT');
  }

  const ivBuf = ivBytes.buffer.slice(ivBytes.byteOffset, ivBytes.byteOffset + ivBytes.byteLength) as ArrayBuffer;
  const cipherBuf = cipherBytes.buffer.slice(
    cipherBytes.byteOffset,
    cipherBytes.byteOffset + cipherBytes.byteLength,
  ) as ArrayBuffer;

  const aad = new TextEncoder().encode('arka-oauth-state-v1');
  let decryptedBuf: ArrayBuffer;
  try {
    decryptedBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivBuf, additionalData: aad, tagLength: 128 },
      aesKey,
      cipherBuf,
    );
  } catch {
    throw new Error('OAUTH_STATE_INVALID_SIGNATURE_OR_TAMPERED');
  }

  const parsed = JSON.parse(new TextDecoder().decode(decryptedBuf)) as PreservedOAuthStatePayload;
  const nowMs = opts.nowMs ?? Date.now();

  if (
    parsed?.v !== 1 ||
    parsed.provider !== 'google' ||
    typeof parsed.state !== 'string' ||
    parsed.state.length < 24 ||
    typeof parsed.codeVerifier !== 'string' ||
    parsed.codeVerifier.length < 43 ||
    typeof parsed.nonce !== 'string' ||
    parsed.nonce.length < 16 ||
    typeof parsed.exp !== 'number'
  ) {
    throw new Error('OAUTH_STATE_CORRUPT_PAYLOAD');
  }

  if (parsed.exp <= nowMs) {
    throw new Error('OAUTH_STATE_EXPIRED');
  }

  if (!constantTimeEqual(parsed.state, opts.expectedState)) {
    throw new Error('OAUTH_STATE_CSRF_MISMATCH');
  }

  return parsed;
}

export interface VerifiedExternalSupabaseClaims {
  sub: string;
  aud: string | string[];
  iss?: string;
  exp: number;
  email?: string;
  role?: string;
}

export async function verifyExternalSupabaseJwt(
  token: string,
  supabaseJwtSecret: string,
  opts: {
    nowSeconds?: number;
    expectedIssuerPrefix?: string;
  } = {},
): Promise<VerifiedExternalSupabaseClaims> {
  if (!supabaseJwtSecret || supabaseJwtSecret.length < 16) {
    throw new Error('SUPABASE_JWT_SECRET_NOT_CONFIGURED');
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('INVALID_GOTRUE_JWT_FORMAT');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(supabaseJwtSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );

  const sigBytes = base64UrlToUint8Array(sigB64);
  const sigBuffer = sigBytes.buffer.slice(
    sigBytes.byteOffset,
    sigBytes.byteOffset + sigBytes.byteLength,
  ) as ArrayBuffer;

  const valid = await crypto.subtle.verify(
    'HMAC',
    key,
    sigBuffer,
    encoder.encode(`${headerB64}.${payloadB64}`),
  );
  if (!valid) {
    throw new Error('INVALID_GOTRUE_JWT_SIGNATURE');
  }

  const headerJson = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(headerB64)));
  if (headerJson?.alg !== 'HS256') {
    throw new Error('UNSUPPORTED_GOTRUE_JWT_ALG');
  }

  const claims = JSON.parse(
    new TextDecoder().decode(base64UrlToUint8Array(payloadB64)),
  ) as VerifiedExternalSupabaseClaims;

  const nowSeconds = opts.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (!claims?.sub || !UUID_REGEX.test(claims.sub) || typeof claims.exp !== 'number' || claims.exp <= nowSeconds) {
    throw new Error('GOTRUE_JWT_EXPIRED_OR_INVALID_SUB');
  }

  const audiences = normalizeAudienceList(claims.aud);
  if (!audiences.includes('authenticated')) {
    throw new Error('GOTRUE_JWT_INVALID_AUDIENCE');
  }

  if (opts.expectedIssuerPrefix) {
    const cleanExpected = opts.expectedIssuerPrefix.replace(/\/+$/, '');
    const iss = typeof claims.iss === 'string' ? claims.iss.replace(/\/+$/, '') : '';
    if (!iss || (iss !== cleanExpected && !iss.startsWith(`${cleanExpected}/auth/v1`))) {
      throw new Error('GOTRUE_JWT_ISSUER_MISMATCH');
    }
  }

  return claims;
}

