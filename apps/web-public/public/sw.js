// ============================================================================
// ARKA EX — Zero-Leakage PWA Service Worker (Stage 2B — Bloco B6 / DEP-07)
// Security Invariants:
//   1. STRICT ALLOWLIST ONLY: caches exclusively immutable static assets:
//      - /_next/static/*
//      - /icons/*
//      - /icon.svg, /apple-touch-icon.png, /offline.html, /manifest.webmanifest
//   2. STRICT NetworkOnly (NEVER cached, NEVER touches Cache Storage):
//      - All non-GET requests (POST, PATCH, PUT, DELETE)
//      - Requests carrying Authorization header
//      - Next.js RSC / prefetch payloads (RSC header or _rsc query param)
//      - /api/*, /entrar, /cadastro, /recuperar-acesso, /auth/*
//      - /i/*, /convite/*, /igreja/*, /minha-conta*
//      - /soberano*, /sovereign*, /admin*, /financial*
//   3. Full cache purge on ARKA_PURGE_CACHES message (logout).
// ============================================================================

const ARKA_CACHE_PREFIX = 'arka-ex-';
const ARKA_STATIC_CACHE = `${ARKA_CACHE_PREFIX}static-v1`;
const STATIC_PRECACHE_URLS = [
  '/offline.html',
  '/icon.svg',
  '/apple-touch-icon.png',
  '/icons/pwa-192x192.png',
  '/icons/pwa-512x512.png',
];

function isArkaOwnedCacheName(cacheName) {
  return typeof cacheName === 'string' && cacheName.startsWith(ARKA_CACHE_PREFIX);
}

const NEVER_CACHE_PREFIXES = [
  '/api/',
  '/entrar',
  '/cadastro',
  '/recuperar-acesso',
  '/auth/',
  '/i/',
  '/convite/',
  '/igreja/',
  '/minha-conta',
  '/soberano',
  '/sovereign',
  '/admin',
  '/financial',
];

const STATIC_ALLOWLIST_PREFIXES = [
  '/_next/static/',
  '/icons/',
];

const STATIC_ALLOWLIST_EXACT = new Set([
  '/offline.html',
  '/icon.svg',
  '/apple-touch-icon.png',
  '/manifest.webmanifest',
]);

function matchesNeverCachePrefix(pathname) {
  const lower = pathname.toLowerCase();
  for (const prefix of NEVER_CACHE_PREFIXES) {
    if (prefix.endsWith('/')) {
      const base = prefix.slice(0, -1);
      if (lower === base || lower.startsWith(prefix)) return true;
    } else if (lower === prefix || lower.startsWith(`${prefix}/`)) {
      return true;
    }
  }
  return false;
}

function isStrictStaticAllowlisted(url) {
  if (STATIC_ALLOWLIST_EXACT.has(url.pathname)) {
    return true;
  }
  return STATIC_ALLOWLIST_PREFIXES.some((prefix) => url.pathname.startsWith(prefix));
}

function isSensitiveOrDynamicRequest(request, url) {
  if (request.method !== 'GET') return true;
  if (url.origin !== self.location.origin) return true;
  if (request.headers.has('authorization')) return true;
  if (request.headers.has('rsc') || url.searchParams.has('_rsc')) return true;
  if (url.hash && url.hash.includes('c=')) return true;
  if (matchesNeverCachePrefix(url.pathname)) return true;
  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(ARKA_STATIC_CACHE)
      .then((cache) => cache.addAll(STATIC_PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => isArkaOwnedCacheName(key) && key !== ARKA_STATIC_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  const data = event && event.data;
  if (data && data.type === 'ARKA_PURGE_CACHES') {
    event.waitUntil(
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((key) => isArkaOwnedCacheName(key))
              .map((key) => caches.delete(key)),
          ),
        )
        .then((results) => {
          if (event.ports && event.ports[0]) {
            event.ports[0].postMessage({
              type: 'ARKA_CACHES_PURGED',
              deletedCount: results.filter(Boolean).length,
            });
          }
        }),
    );
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // 1. Strict NetworkOnly for all sensitive, auth, invite, API, RSC, and non-GET requests
  if (isSensitiveOrDynamicRequest(request, url)) {
    event.respondWith(
      fetch(request).catch(() => {
        if (request.mode === 'navigate') {
          return caches.match('/offline.html');
        }
        return new Response('', { status: 503, statusText: 'Offline' });
      }),
    );
    return;
  }

  // 2. Strict static allowlist ONLY (/_next/static/*, /icons/*, /offline.html, etc.)
  if (isStrictStaticAllowlisted(url)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((networkResponse) => {
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            networkResponse.type === 'basic'
          ) {
            const copy = networkResponse.clone();
            caches.open(ARKA_STATIC_CACHE).then((cache) => cache.put(request, copy));
          }
          return networkResponse;
        });
      }),
    );
    return;
  }

  // 3. Public editorial navigations (/ and /igrejas/[slug]) stay NetworkOnly (never cached in SW)
  //    with offline fallback strictly to static /offline.html.
  event.respondWith(
    fetch(request).catch(() => {
      if (request.mode === 'navigate') {
        return caches.match('/offline.html');
      }
      return new Response('', { status: 503, statusText: 'Offline' });
    }),
  );
});
