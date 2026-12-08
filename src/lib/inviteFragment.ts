// ============================================================================
// ARKA EX — Stage 2B Invite URL Fragment (#c=...) Client Helper (Bloco B2)
// Ensures the raw QR invite code lives strictly in the client-side URL fragment
// so it is NEVER transmitted in the initial HTTP GET request, proxy access logs,
// or Referer headers, and is immediately scrubbed via history.replaceState().
//
// STATUS IN BLOCO B2: Standalone helper verified in unit/API tests; NOT YET
// wired to a live Web/PWA page because apps/web-public (Bloco B3) and route
// /i/[churchId] (Bloco B5) have not been started under current B2 authorization.
// ============================================================================

export interface LocationLike {
  pathname: string;
  search: string;
  hash: string;
  href?: string;
}

export interface HistoryLike {
  replaceState: (data: unknown, unused: string, url?: string | URL | null) => void;
}

const RAW_INVITE_FRAGMENT_REGEX = /^[A-Za-z0-9_-]{16,128}$/;

/**
 * Simulates/computes the exact HTTP request path & query transmitted by a browser
 * when opening a QR join link (e.g. `/i/<uuid>#c=<rawCode>`).
 * Per RFC 3986, URL fragments (`#...`) are strictly client-side and never sent over HTTP.
 */
export function extractInitialHttpPathFromJoinLink(
  joinLink: string,
  baseOrigin = 'https://arkaex.invalid',
): string {
  const parsed = new URL(joinLink, baseOrigin);
  return `${parsed.pathname}${parsed.search}`;
}

/**
 * Reads `#c=<rawCode>` (or `#inviteCode=<rawCode>`) from a client location object
 * and immediately removes the fragment via `history.replaceState` so it does not linger
 * in the visible address bar or browser navigation state.
 */
export function extractAndScrubInviteFragment(
  locationObj: LocationLike,
  historyObj?: HistoryLike | null,
): string | null {
  const rawHash = typeof locationObj.hash === 'string' ? locationObj.hash : '';
  let extracted: string | null = null;

  if (rawHash.startsWith('#') && rawHash.length > 1) {
    const params = new URLSearchParams(rawHash.slice(1));
    const candidate = (params.get('c') ?? params.get('inviteCode') ?? '').trim();
    if (RAW_INVITE_FRAGMENT_REGEX.test(candidate)) {
      extracted = candidate;
    }
  }

  const cleanRelativeUrl = `${locationObj.pathname || '/'}${locationObj.search || ''}`;
  if (rawHash && historyObj && typeof historyObj.replaceState === 'function') {
    historyObj.replaceState(null, '', cleanRelativeUrl);
  }

  return extracted;
}
