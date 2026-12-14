// ============================================================================
// ARKA EX — Shared Request Authority & Cookie CSRF Security Guard
// Fail-closed protection against:
//   1. Client-spoofed X-Forwarded-Host / X-Forwarded-Proto headers
//   2. Malformed or comma-injected Host / X-Forwarded-Host values
//   3. Cookie-authenticated mutating requests with missing/null/mismatched
//      Origin, cross-site Sec-Fetch-Site, or untrusted Referer fallback
// ============================================================================

const MUTATING_HTTP_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);
const CLEAN_HOST_REGEX =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*|\[::1\])(?::(\d{1,5}))?$/i;

export interface RequestSecurityOptions {
  trustProxy?: boolean;
  trustedHosts?: string[];
}

export type RequestAuthorityResult =
  | {
      ok: true;
      host: string;
      protocol: 'http' | 'https';
      trustedProxyActive: boolean;
    }
  | {
      ok: false;
      status: 400 | 403 | 503;
      error:
        | 'INVALID_HOST_HEADER'
        | 'FORBIDDEN_INVALID_FORWARDED_HOST'
        | 'FORBIDDEN_INVALID_FORWARDED_PROTO'
        | 'PROXY_TRUSTED_HOSTS_ALLOWLIST_REQUIRED';
    };

export type CookieCsrfResult =
  | { allowed: true }
  | {
      allowed: false;
      status: 400 | 403 | 503;
      error:
        | 'INVALID_HOST_HEADER'
        | 'FORBIDDEN_INVALID_FORWARDED_HOST'
        | 'FORBIDDEN_INVALID_FORWARDED_PROTO'
        | 'PROXY_TRUSTED_HOSTS_ALLOWLIST_REQUIRED'
        | 'FORBIDDEN_CROSS_SITE_REQUEST'
        | 'FORBIDDEN_MISSING_ORIGIN'
        | 'FORBIDDEN_INVALID_ORIGIN'
        | 'FORBIDDEN_ORIGIN_MISMATCH';
    };

export function isTrustedProxyEnabled(explicitTrustProxy?: boolean): boolean {
  if (typeof explicitTrustProxy === 'boolean') {
    return explicitTrustProxy;
  }
  return process.env.ARKA_TRUST_PROXY === 'true';
}

export function parseCleanHostValue(raw: string | string[] | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  if (Array.isArray(raw)) {
    if (raw.length !== 1) return null;
    raw = raw[0];
  }
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed.length > 255) return null;
  if (
    trimmed.includes(',') ||
    trimmed.includes('://') ||
    /[\s\\/@\r\n\0]/.test(trimmed)
  ) {
    return null;
  }
  const match = CLEAN_HOST_REGEX.exec(trimmed);
  if (!match) return null;
  if (match[1]) {
    const port = Number.parseInt(match[1], 10);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return null;
    }
  }
  return trimmed;
}

export function parseTrustedHostAllowlist(explicitHosts?: string[]): Set<string> | null {
  const rawEntries: string[] = [];
  if (Array.isArray(explicitHosts)) {
    rawEntries.push(...explicitHosts);
  }
  const envList = (process.env.ARKA_TRUSTED_HOSTS ?? '').trim();
  if (envList) {
    rawEntries.push(...envList.split(','));
  }
  if (rawEntries.length === 0) return null;

  const allowlist = new Set<string>();
  for (const entry of rawEntries) {
    const clean = parseCleanHostValue(entry);
    if (clean) {
      allowlist.add(clean);
    }
  }
  return allowlist.size > 0 ? allowlist : null;
}

export type TrustedProxyConfigResult =
  | {
      ok: true;
      trustedProxyActive: boolean;
      allowlist: Set<string> | null;
    }
  | {
      ok: false;
      status: 503;
      error: 'PROXY_TRUSTED_HOSTS_ALLOWLIST_REQUIRED';
    };

/**
 * Fail-closed proxy trust invariant:
 * - Default is ARKA_TRUST_PROXY=false.
 * - Whenever ARKA_TRUST_PROXY=true (or trustProxy: true), a non-empty host allowlist
 *   (ARKA_TRUSTED_HOSTS or trustedHosts) is MANDATORY, and the ingress proxy MUST
 *   strip/overwrite client-sent X-Forwarded-Host / X-Forwarded-Proto / Forwarded headers.
 */
export function assertTrustedProxyConfig(
  opts: RequestSecurityOptions = {},
): TrustedProxyConfigResult {
  const trustedProxyActive = isTrustedProxyEnabled(opts.trustProxy);
  if (!trustedProxyActive) {
    return { ok: true, trustedProxyActive: false, allowlist: null };
  }
  const allowlist = parseTrustedHostAllowlist(opts.trustedHosts);
  if (!allowlist || allowlist.size === 0) {
    return {
      ok: false,
      status: 503,
      error: 'PROXY_TRUSTED_HOSTS_ALLOWLIST_REQUIRED',
    };
  }
  return { ok: true, trustedProxyActive: true, allowlist };
}

function getHeaderFromSource(
  headers: Headers | Record<string, string | string[] | undefined>,
  name: string,
): string | string[] | null {
  if (typeof (headers as Headers).get === 'function') {
    return (headers as Headers).get(name);
  }
  const record = headers as Record<string, string | string[] | undefined>;
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(record)) {
    if (k.toLowerCase() === target && v !== undefined) {
      return v;
    }
  }
  return null;
}

export function resolveRequestAuthorityFromRaw(
  headers: Headers | Record<string, string | string[] | undefined>,
  fallback: { host: string; protocol: 'http' | 'https' },
  opts: RequestSecurityOptions = {},
): RequestAuthorityResult {
  const proxyCfg = assertTrustedProxyConfig(opts);
  if (!proxyCfg.ok) {
    return proxyCfg;
  }
  const trustedProxyActive = proxyCfg.trustedProxyActive;
  const rawHostHeader = getHeaderFromSource(headers, 'host');
  let cleanDirectHost: string | null = fallback.host;

  if (rawHostHeader !== null) {
    cleanDirectHost = parseCleanHostValue(rawHostHeader);
    if (!cleanDirectHost) {
      return { ok: false, status: 400, error: 'INVALID_HOST_HEADER' };
    }
  } else {
    cleanDirectHost = parseCleanHostValue(fallback.host);
    if (!cleanDirectHost) {
      return { ok: false, status: 400, error: 'INVALID_HOST_HEADER' };
    }
  }

  let resolvedHost = cleanDirectHost;
  let resolvedProtocol: 'http' | 'https' = fallback.protocol;

  if (trustedProxyActive && proxyCfg.allowlist) {
    const allowlist = proxyCfg.allowlist;
    const rawXfh = getHeaderFromSource(headers, 'x-forwarded-host');
    if (rawXfh !== null) {
      const cleanXfh = parseCleanHostValue(rawXfh);
      if (!cleanXfh || !allowlist.has(cleanXfh)) {
        return { ok: false, status: 403, error: 'FORBIDDEN_INVALID_FORWARDED_HOST' };
      }
      resolvedHost = cleanXfh;
    } else if (!allowlist.has(resolvedHost)) {
      return { ok: false, status: 403, error: 'FORBIDDEN_INVALID_FORWARDED_HOST' };
    }

    const rawXfp = getHeaderFromSource(headers, 'x-forwarded-proto');
    if (rawXfp !== null) {
      if (Array.isArray(rawXfp)) {
        return { ok: false, status: 403, error: 'FORBIDDEN_INVALID_FORWARDED_PROTO' };
      }
      const trimmedProto = rawXfp.trim().toLowerCase();
      if (trimmedProto !== 'http' && trimmedProto !== 'https') {
        return { ok: false, status: 403, error: 'FORBIDDEN_INVALID_FORWARDED_PROTO' };
      }
      resolvedProtocol = trimmedProto;
    }
  }

  return {
    ok: true,
    host: resolvedHost,
    protocol: resolvedProtocol,
    trustedProxyActive,
  };
}

export function isTrustedHttpsRequest(
  req: Request,
  url: URL,
  opts: RequestSecurityOptions = {},
): boolean {
  if (url.protocol === 'https:' || process.env.NODE_ENV === 'production') {
    return true;
  }
  const proxyCfg = assertTrustedProxyConfig(opts);
  if (!proxyCfg.ok || !proxyCfg.trustedProxyActive) {
    return false;
  }
  const rawXfp = req.headers.get('x-forwarded-proto');
  return rawXfp !== null && rawXfp.trim().toLowerCase() === 'https';
}

export function enforceCookieCsrfProtection(
  req: Request,
  url: URL,
  opts: RequestSecurityOptions = {},
): CookieCsrfResult {
  const method = req.method.toUpperCase();
  if (!MUTATING_HTTP_METHODS.has(method)) {
    return { allowed: true };
  }

  const cookieHeader = req.headers.get('cookie');
  if (!cookieHeader || !cookieHeader.trim()) {
    return { allowed: true };
  }

  const authority = resolveRequestAuthorityFromRaw(
    req.headers,
    {
      host: url.host || 'localhost:3000',
      protocol: url.protocol === 'https:' ? 'https' : 'http',
    },
    opts,
  );
  if (!authority.ok) {
    return { allowed: false, status: authority.status, error: authority.error };
  }

  const secFetchSite = req.headers.get('sec-fetch-site')?.trim().toLowerCase() ?? null;
  if (secFetchSite === 'cross-site') {
    return { allowed: false, status: 403, error: 'FORBIDDEN_CROSS_SITE_REQUEST' };
  }

  const rawOrigin = req.headers.get('origin');
  if (rawOrigin !== null) {
    const trimmedOrigin = rawOrigin.trim();
    if (!trimmedOrigin || trimmedOrigin.toLowerCase() === 'null') {
      return { allowed: false, status: 403, error: 'FORBIDDEN_INVALID_ORIGIN' };
    }
    let parsedOrigin: URL;
    try {
      parsedOrigin = new URL(trimmedOrigin);
    } catch {
      return { allowed: false, status: 403, error: 'FORBIDDEN_INVALID_ORIGIN' };
    }
    if (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:') {
      return { allowed: false, status: 403, error: 'FORBIDDEN_INVALID_ORIGIN' };
    }
    if (parsedOrigin.host.toLowerCase() !== authority.host) {
      return { allowed: false, status: 403, error: 'FORBIDDEN_ORIGIN_MISMATCH' };
    }
    if (authority.protocol === 'https' && parsedOrigin.protocol !== 'https:') {
      return { allowed: false, status: 403, error: 'FORBIDDEN_ORIGIN_MISMATCH' };
    }
    return { allowed: true };
  }

  // Origin header absent on cookie-authenticated mutation: only accept validated same-origin Referer
  const rawReferer = req.headers.get('referer');
  if (rawReferer !== null) {
    const trimmedReferer = rawReferer.trim();
    if (!trimmedReferer) {
      return { allowed: false, status: 403, error: 'FORBIDDEN_INVALID_ORIGIN' };
    }
    if (secFetchSite === 'none') {
      return { allowed: false, status: 403, error: 'FORBIDDEN_CROSS_SITE_REQUEST' };
    }
    let parsedReferer: URL;
    try {
      parsedReferer = new URL(trimmedReferer);
    } catch {
      return { allowed: false, status: 403, error: 'FORBIDDEN_INVALID_ORIGIN' };
    }
    if (parsedReferer.protocol !== 'http:' && parsedReferer.protocol !== 'https:') {
      return { allowed: false, status: 403, error: 'FORBIDDEN_INVALID_ORIGIN' };
    }
    if (parsedReferer.host.toLowerCase() !== authority.host) {
      return { allowed: false, status: 403, error: 'FORBIDDEN_ORIGIN_MISMATCH' };
    }
    if (authority.protocol === 'https' && parsedReferer.protocol !== 'https:') {
      return { allowed: false, status: 403, error: 'FORBIDDEN_ORIGIN_MISMATCH' };
    }
    return { allowed: true };
  }

  // Fail closed when both Origin and Referer are missing on a cookie-authenticated mutation
  return { allowed: false, status: 403, error: 'FORBIDDEN_MISSING_ORIGIN' };
}
