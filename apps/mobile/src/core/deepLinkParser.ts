// ============================================================================
// ARKA EX — Expo Universal Links, App Links & QR Deep Link Parser (Etapa 3)
// Enforces:
//   - Preserves approved temporary canonical QR/Web host: https://arkaex.com.br
//   - Requires HTTPS for web Universal/App Links (blocks HTTP downgrades)
//   - Rejects external domains, admin.arkaex.com.br, userinfo, and custom ports
//   - Extracts QR invite code strictly from URL fragment #c= (blocks ?c=, ?role=,
//     ?skipConfirm=) and NEVER leaks raw invite secrets in error outputs.
// ============================================================================

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RAW_INVITE_CODE_REGEX = /^[A-Za-z0-9_-]{16,128}$/;
const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{1,98}[a-z0-9]$/i;

export const APPROVED_EXPO_PUBLIC_HOSTS = new Set(['arkaex.com.br']);

export type ParsedExpoDeepLink =
  | {
      valid: true;
      routeKind: 'church_invite_qr';
      churchId: string;
      /** Volatile in-memory raw invite code extracted from #c=; never cache or log! */
      rawInviteCode: string;
      canonicalOrigin: 'https://arkaex.com.br';
      requiresExpressConfirmation: true;
    }
  | {
      valid: true;
      routeKind: 'church_public_slug';
      slug: string;
      canonicalOrigin: 'https://arkaex.com.br';
    }
  | {
      valid: true;
      routeKind: 'invite_reference';
      inviteRef: string;
      canonicalOrigin: 'https://arkaex.com.br';
    }
  | {
      valid: false;
      reason:
        | 'MALFORMED_LINK'
        | 'HTTP_DOWNGRADE_FORBIDDEN'
        | 'UNAPPROVED_HOST_OR_ADMIN_SURFACE'
        | 'FORBIDDEN_QUERY_PARAM_SMUGGLING'
        | 'INVALID_INVITE_FRAGMENT'
        | 'UNSUPPORTED_ROUTE';
    };

const FORBIDDEN_QUERY_PARAMS = ['c', 'inviteCode', 'invite_code', 'role', 'skipConfirm', 'autoAccept'];

export function parseExpoDeepLink(rawInput: string): ParsedExpoDeepLink {
  if (typeof rawInput !== 'string') {
    return { valid: false, reason: 'MALFORMED_LINK' };
  }
  const trimmed = rawInput.trim();
  if (!trimmed || /[\s\\<>"'`\u0000-\u001f]/.test(trimmed)) {
    return { valid: false, reason: 'MALFORMED_LINK' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'MALFORMED_LINK' };
  }

  // Normalize custom scheme 'arkaex://i/<uuid>#c=...' or 'arkaex://igrejas/<slug>'
  let pathname = parsed.pathname;
  if (parsed.protocol === 'arkaex:') {
    const hostSegment = parsed.hostname.toLowerCase();
    pathname = hostSegment ? `/${hostSegment}${parsed.pathname}` : parsed.pathname;
  } else if (parsed.protocol === 'http:') {
    return { valid: false, reason: 'HTTP_DOWNGRADE_FORBIDDEN' };
  } else if (parsed.protocol === 'https:') {
    const host = parsed.hostname.toLowerCase();
    if (parsed.username || parsed.password || parsed.port !== '') {
      return { valid: false, reason: 'UNAPPROVED_HOST_OR_ADMIN_SURFACE' };
    }
    if (host.startsWith('admin.') || !APPROVED_EXPO_PUBLIC_HOSTS.has(host)) {
      return { valid: false, reason: 'UNAPPROVED_HOST_OR_ADMIN_SURFACE' };
    }
  } else {
    return { valid: false, reason: 'MALFORMED_LINK' };
  }

  // Reject forbidden query parameter smuggling (?c=, ?role=, ?skipConfirm=)
  for (const key of FORBIDDEN_QUERY_PARAMS) {
    if (parsed.searchParams.has(key)) {
      return { valid: false, reason: 'FORBIDDEN_QUERY_PARAM_SMUGGLING' };
    }
  }

  // Block admin/sovereign/api routes cleanly
  const lowerPath = pathname.toLowerCase();
  if (
    lowerPath.startsWith('/admin') ||
    lowerPath.startsWith('/soberano') ||
    lowerPath.startsWith('/sovereign') ||
    lowerPath.startsWith('/financial') ||
    lowerPath.startsWith('/api')
  ) {
    return { valid: false, reason: 'UNAPPROVED_HOST_OR_ADMIN_SURFACE' };
  }

  // Match /i/<church_uuid>#c=<rawCode>
  const inviteMatch = /^\/i\/([^/]+)\/?$/i.exec(pathname);
  if (inviteMatch) {
    const churchId = inviteMatch[1].toLowerCase();
    if (!UUID_REGEX.test(churchId) || !parsed.hash.startsWith('#')) {
      return { valid: false, reason: 'INVALID_INVITE_FRAGMENT' };
    }
    const hashParams = new URLSearchParams(parsed.hash.slice(1));
    const rawInviteCode = (hashParams.get('c') ?? '').trim();
    if (!RAW_INVITE_CODE_REGEX.test(rawInviteCode)) {
      return { valid: false, reason: 'INVALID_INVITE_FRAGMENT' };
    }
    return {
      valid: true,
      routeKind: 'church_invite_qr',
      churchId,
      rawInviteCode,
      canonicalOrigin: 'https://arkaex.com.br',
      requiresExpressConfirmation: true,
    };
  }

  // Match /igrejas/<slug>
  const slugMatch = /^\/igrejas\/([^/]+)\/?$/i.exec(pathname);
  if (slugMatch) {
    const slug = slugMatch[1].toLowerCase();
    if (!SLUG_REGEX.test(slug)) {
      return { valid: false, reason: 'UNSUPPORTED_ROUTE' };
    }
    return {
      valid: true,
      routeKind: 'church_public_slug',
      slug,
      canonicalOrigin: 'https://arkaex.com.br',
    };
  }

  // Match /convite/<inviteRef>
  const conviteMatch = /^\/convite\/([^/]+)\/?$/i.exec(pathname);
  if (conviteMatch) {
    const inviteRef = conviteMatch[1].trim();
    if (!inviteRef || inviteRef.length > 128) {
      return { valid: false, reason: 'UNSUPPORTED_ROUTE' };
    }
    return {
      valid: true,
      routeKind: 'invite_reference',
      inviteRef,
      canonicalOrigin: 'https://arkaex.com.br',
    };
  }

  return { valid: false, reason: 'UNSUPPORTED_ROUTE' };
}
