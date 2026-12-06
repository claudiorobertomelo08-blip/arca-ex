// ============================================================================
// ARKA EX — Stage 1 Edge Security Core
// Covers:
//   - JWT HS256/WebCrypto signature, expiry, iss, aud & capability-audience binding
//   - Governança §8 & ADR-001 Capability/Audience enforcement (mobile -> 403 on admin/sovereign/financial)
//   - Governança §9.3 Rate Limiting (Fase 1 Policy Spec + Fase 2A Active on Auth & Edge Base)
//   - Secret/Token/PII sanitization for security_audit_logs
// ============================================================================

export type ClientCapability = 'mobile' | 'web_admin';
export type AuthAssuranceLevel = 'aal1' | 'aal2';

export interface JwtValidationConfig {
  issuer: string;
  mobileAudience: string;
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
    description: 'Architectural spec for Stage 2 Next.js Admin mutations (endpoint NOT active in Stage 1)',
  },
  edge_app_mutations: {
    id: 'edge_app_mutations',
    phase: '2C_stage3_spec',
    activeInStage1: false,
    windowMs: 60_000,
    maxRequests: 40,
    description: 'Architectural spec for Stage 3 Expo app mutations (endpoint NOT active in Stage 1)',
  },
  edge_upload_emit: {
    id: 'edge_upload_emit',
    phase: '2D_stage4_spec',
    activeInStage1: false,
    windowMs: 3_600_000,
    maxRequests: 10,
    description: 'Architectural spec for Stage 4 upload emission after D-05 + PF-01 (endpoint DOES NOT EXIST in Stage 1)',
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

export function rateLimit429Response(
  result: ReturnType<SlidingWindowRateLimiter['check']>,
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
        'Retry-After': String(result.retryAfterSeconds),
        'X-RateLimit-Limit': String(result.limit),
        'X-RateLimit-Remaining': '0',
      },
    },
  );
}

const FORBIDDEN_AUDIT_KEY_PATTERN =
  /^(password|passwd|secret|token|access_token|refresh_token|jwt|authorization|cookie|private_key|api_key|service_role_key|password_hash|otp_code|recovery_token|bearer|email|phone|auth_email|auth_phone)$/i;

export function sanitizeAuditMetadata(
  value: unknown,
): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_AUDIT_KEY_PATTERN.test(k)) {
      continue;
    }
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      clean[k] = sanitizeAuditMetadata(v);
    } else if (typeof v === 'string') {
      clean[k] = v.length > 160 ? `${v.slice(0, 157)}...` : v;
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

  if (capability === 'mobile') {
    return audiences.includes(config.mobileAudience) && !audiences.includes(config.adminAudience);
  }
  if (capability === 'web_admin') {
    return audiences.includes(config.adminAudience) && !audiences.includes(config.mobileAudience);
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

  if (claims.capability !== 'mobile' && claims.capability !== 'web_admin') {
    throw new Error('INVALID_CAPABILITY_CLAIM');
  }

  if (!isAudienceValidForCapability(claims.capability, claims.aud, jwtConfig)) {
    throw new Error('INVALID_JWT_AUDIENCE');
  }

  return claims;
}

export type RouteSecurityClass = 'public' | 'mobile_or_admin' | 'web_admin' | 'sovereign' | 'financial';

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

  // Governança §8 & ADR-001: Mobile capability NEVER accesses admin, sovereign, or financial operations (403)
  if (
    claims.capability === 'mobile' &&
    (routeClass === 'web_admin' || routeClass === 'sovereign' || routeClass === 'financial')
  ) {
    return {
      allowed: false,
      status: 403,
      error: 'FORBIDDEN_CAPABILITY: mobile token cannot access admin, sovereign, or financial routes',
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
    (opts: { port: number; hostname?: string }, fn: (req: Request) => Promise<Response> | Response): unknown;
  };
  const denoGlobal = (globalThis as { Deno?: { serve?: DenoServeFn } }).Deno;
  if (denoGlobal && typeof denoGlobal.serve === 'function') {
    const portRaw = getRuntimeEnv('EDGE_PORT');
    const port = portRaw ? Number(portRaw) : 0;
    if (Number.isInteger(port) && port > 0) {
      denoGlobal.serve({ port, hostname: getRuntimeEnv('EDGE_HOSTNAME') ?? '127.0.0.1' }, handler);
    } else {
      denoGlobal.serve(handler);
    }
    return true;
  }
  return false;
}
