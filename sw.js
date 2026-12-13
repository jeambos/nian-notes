const CACHE_VERSION = 'nian-write-v78';
const SHELL_CACHE_VERSION = CACHE_VERSION.replace(/^nian-write-/, 'nian-shell-');

const WRITE_SHELL_ASSETS = [
  '/nian/write/',
  '/nian/write/manifest.webmanifest',
  '/nian/assets/garden/write.css',
  '/nian/assets/garden/write.js',
  '/nian/assets/garden/markdown.js',
  '/nian/assets/garden/colors.js',
  '/nian/assets/garden/wechat.js',
  '/nian/assets/garden/site-config.js',
  '/nian/assets/garden/emoji-catalog.js',
  '/nian/assets/icons/nian-icon-192.png',
  '/nian/assets/icons/nian-desktop-512.png',
  '/nian/assets/icons/nian-icon-512.png',
  '/nian/assets/icons/nian-splash-512.png',
  '/nian/assets/icons/nian-icon-180.png',
  '/nian/assets/icons/nian-favicon-64.png',
  '/nian/assets/icons/nian-icon.svg',
];

const APP_SHELL_KEYS = [
  '/nian/',
  '/nian/dates/',
  '/nian/authors/',
  '/nian/stars/',
  '/nian/bookmarks/',
  '/nian/write/settings/',
];

const requiredWriteAssets = WRITE_SHELL_ASSETS.filter(
  url => url === '/nian/write/' || url.startsWith('/nian/assets/garden/')
);

async function usableWriteResponse(url, response) {
  if (!response?.ok) return false;
  const type = response.headers.get('content-type') || '';
  if (url === '/nian/write/') {
    if (!type.includes('text/html')) return false;
    const html = await response.clone().text();
    return requiredWriteAssets.filter(asset => /\/write\.(css|js)\b/.test(asset))
      .every(asset => html.includes('"' + asset + '"'));
  }
  if (/\.js(?:\?|$)/.test(url)) return /javascript|ecmascript/i.test(type);
  if (/\.css(?:\?|$)/.test(url)) return type.includes('text/css');
  return true;
}

const WRITE_ONLY_PATHS = new Set([
  '/nian/write',
  '/nian/write/',
  '/nian/write/index.html',
  '/nian/write/manifest.webmanifest',
  '/nian/assets/garden/write.css',
  '/nian/assets/garden/write.js',
]);

const SHARED_WRITE_ASSETS = new Set([
  '/nian/assets/garden/markdown.js',
  '/nian/assets/garden/colors.js',
  '/nian/assets/garden/wechat.js',
  '/nian/assets/garden/site-config.js',
  '/nian/assets/garden/emoji-catalog.js',
]);

function isWritePagePath(pathname) {
  return pathname === '/nian/write' || pathname === '/nian/write/' || pathname === '/nian/write/index.html';
}

function getAppShellKey(pathname) {
  if (pathname.endsWith('/feed.xml') || pathname.endsWith('.md') || pathname.endsWith('.txt')) return null;
  if (pathname === '/nian/dates' || pathname === '/nian/dates/' || pathname.startsWith('/nian/dates/')) return '/nian/dates/';
  if (pathname === '/nian/authors' || pathname === '/nian/authors/' || pathname.startsWith('/nian/authors/')) return '/nian/authors/';
  if (pathname === '/nian/stars' || pathname === '/nian/stars/' || pathname === '/nian/stars/index.html') return '/nian/stars/';
  if (pathname === '/nian/bookmarks' || pathname === '/nian/bookmarks/' || pathname === '/nian/bookmarks/index.html') {
    return '/nian/bookmarks/';
  }
  if (
    pathname === '/nian/write/settings' ||
    pathname === '/nian/write/settings/' ||
    pathname === '/nian/write/settings/index.html'
  ) {
    return '/nian/write/settings/';
  }
  if (
    pathname === '/nian/write' ||
    pathname === '/nian/write/' ||
    pathname.startsWith('/nian/write/') ||
    pathname.startsWith('/nian/api/') ||
    pathname.startsWith('/nian/assets/') ||
    pathname.startsWith('/nian/site-assets/') ||
    pathname === '/nian/sw.js' ||
    pathname === '/nian/feed.xml' ||
    pathname === '/nian/sitemap.xml' ||
    pathname === '/nian/robots.txt'
  ) {
    return null;
  }
  if (pathname === '/nian' || pathname === '/nian/' || pathname.startsWith('/nian/')) return '/nian/';
  return null;
}

function isWriteReferrer(ref) {
  if (!ref) return false;
  try {
    const refPath = new URL(ref).pathname;
    return isWritePagePath(refPath) || refPath === '/nian/assets/garden/write.js';
  } catch {
    return false;
  }
}

function normalizeCacheKey(pathname) {
  if (pathname === '/nian/write' || pathname === '/nian/write/index.html') return '/nian/write/';
  return pathname;
}

/**
 * Navigation requests fail in browsers if a Service Worker returns a Response
 * with `redirected === true`. Strip the redirected flag before caching.
 */
async function toCacheableResponse(res) {
  if (!res || !res.ok) return null;
  if (!res.redirected) return res;
  const body = await res.arrayBuffer();
  const headers = new Headers(res.headers);
  return new Response(body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

async function fetchAndStoreAsset(cache, url) {
  try {
    const res = await fetch(new Request(url, { cache: 'reload' }));
    const clean = await toCacheableResponse(res);
    if (clean && await usableWriteResponse(url, clean)) {
      await cache.put(url, clean);
      return true;
    }
  } catch {
    // ignore individual asset refresh failures when offline
  }
  return false;
}

async function toCleanShellResponse(res) {
  if (!res || !res.ok) return null;
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!ct.includes('text/html')) return toCacheableResponse(res);
  let html = await res.text();
  // Strip per-request SSR bootstrap & runtime site-config JSON so cached shells never replay stale data or downgrade localStorage rev
  html = html.replace(/<script id="nian-bootstrap" type="application\/json">[\s\S]*?<\/script>/g, '');
  html = html.replace(/<script id="nian-site-config" type="application\/json">[\s\S]*?<\/script>/g, '');
  const headers = new Headers(res.headers);
  headers.delete('content-length');
  headers.delete('content-encoding');
  headers.set('Cache-Control', 'no-store');
  return new Response(html, {
    status: 200,
    statusText: 'OK',
    headers,
  });
}

async function fetchAndStoreAppShell(cache, shellKey) {
  try {
    const res = await fetch(new Request(`${shellKey}?__shell=1`, { cache: 'reload' }));
    const clean = await toCleanShellResponse(res);
    if (clean) {
      await cache.put(shellKey, clean);
      return true;
    }
  } catch {
    // ignore offline refresh failures
  }
  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      refreshWriteCache().then(ok => {
        if (!ok) throw new Error('Writing shell is incomplete');
      }),
      caches
        .open(SHELL_CACHE_VERSION)
        .then((cache) =>
          Promise.all(APP_SHELL_KEYS.map((key) => fetchAndStoreAppShell(cache, key)))
        ),
    ]).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                (key.startsWith('nian-write-') && key !== CACHE_VERSION) ||
                (key.startsWith('nian-shell-') && key !== SHELL_CACHE_VERSION)
            )
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

async function refreshWriteCache({ onlyMissing = false } = {}) {
  try {
    const cache = await caches.open(CACHE_VERSION);
    const results = await Promise.all(
      WRITE_SHELL_ASSETS.map(async (url) => {
        // Versioned module URLs are immutable. A running old worker must keep its
        // own scripts when the origin has already switched to the next release.
        if (onlyMissing || url.includes('?v=')) {
          const existing = await cache.match(url);
          if (existing) return true;
        }
        const ok = await fetchAndStoreAsset(cache, url);
        return ok || !requiredWriteAssets.includes(url);
      })
    );
    return results.every(Boolean);
  } catch {
    return false;
  }
}

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data) return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'REFRESH_WRITE_CACHE' || data.type === 'ENSURE_WRITE_CACHE') {
    const replyPort = event.ports && event.ports[0];
    const onlyMissing = data.type === 'ENSURE_WRITE_CACHE';
    event.waitUntil(
      refreshWriteCache({ onlyMissing }).then((ok) => {
        if (replyPort) {
          replyPort.postMessage({ ok });
        }
      })
    );
    return;
  }

  if (data.type === 'REFRESH_SITE_SHELLS') {
    event.waitUntil(
      Promise.all([
        caches
          .open(CACHE_VERSION)
          .then((cache) =>
            Promise.all([
              fetchAndStoreAsset(cache, '/nian/write/'),
              fetchAndStoreAsset(cache, '/nian/write/manifest.webmanifest'),
            ])
          ),
        caches
          .open(SHELL_CACHE_VERSION)
          .then((cache) => Promise.all(APP_SHELL_KEYS.map((key) => fetchAndStoreAppShell(cache, key)))),
      ]).catch(() => {})
    );
  }
});

async function isWriteClient(clientId) {
  if (!clientId) return false;
  try {
    const client = await self.clients.get(clientId);
    if (!client || !client.url) return false;
    return isWritePagePath(new URL(client.url).pathname);
  } catch {
    return false;
  }
}

async function handleCacheFirstRequest(event, request, cacheKey, isNavigate, { revalidateInBg = false } = {}) {
  const cacheCtrl = (request.headers.get('cache-control') || '').toLowerCase();
  const isManualReload =
    request.cache === 'reload' ||
    cacheCtrl.includes('no-cache') ||
    cacheCtrl.includes('max-age=0');

  const cache = await caches.open(CACHE_VERSION);

  if (isManualReload) {
    // Explicit refresh: Network-First, update cache, fallback to cache if offline
    try {
      const res = await fetch(request);
      const clean = await toCacheableResponse(res);
      if (clean && await usableWriteResponse(cacheKey, clean)) {
        await cache.put(cacheKey, clean.clone());
        return clean;
      }
      return res;
    } catch {
      const cached =
        (await cache.match(cacheKey)) ||
        (await caches.match(cacheKey)) ||
        (isNavigate ? (await cache.match('/nian/write/')) || (await caches.match('/nian/write/')) : null);
      if (cached) return cached;
      return new Response('', { status: 503, statusText: 'Offline' });
    }
  }

  // Normal launch / asset load: Cache-First (instant 0ms open, true offline support)
  const cached = (await cache.match(cacheKey)) || (await caches.match(cacheKey));
  if (cached) {
    if (revalidateInBg && event?.waitUntil) {
      event.waitUntil(fetchAndStoreAsset(cache, cacheKey));
    }
    return cached;
  }

  try {
    const networkRes = await fetch(request);
    const clean = await toCacheableResponse(networkRes);
    if (clean && await usableWriteResponse(cacheKey, clean)) {
      await cache.put(cacheKey, clean.clone());
      return clean;
    }
    return networkRes;
  } catch {
    if (isNavigate) {
      const shell = (await cache.match('/nian/write/')) || (await caches.match('/nian/write/'));
      if (shell) return shell;
    }
    return new Response('', { status: 503, statusText: 'Offline' });
  }
}

async function handleVersionedAssetRequest(request, cacheKey) {
  const cached = await caches.match(cacheKey);
  if (cached) return cached;
  const cache = await caches.open(SHELL_CACHE_VERSION);
  const networkRes = await fetch(request);
  const clean = await toCacheableResponse(networkRes);
  if (clean) {
    await cache.put(cacheKey, clean.clone());
    return clean;
  }
  return networkRes;
}

async function handleAppShellNavigation(event, request, shellKey) {
  const cacheCtrl = (request.headers.get('cache-control') || '').toLowerCase();
  const isManualReload =
    request.cache === 'reload' ||
    cacheCtrl.includes('no-cache') ||
    cacheCtrl.includes('max-age=0');

  const cache = await caches.open(SHELL_CACHE_VERSION);

  if (isManualReload) {
    // Explicit reload (F5): Network-First for fresh live SSR, quietly refreshing clean ?__shell=1 cache
    try {
      const res = await fetch(request);
      if (res.ok) {
        event.waitUntil(fetchAndStoreAppShell(cache, shellKey));
      }
      return res;
    } catch {
      const fallback = await cache.match(shellKey);
      if (fallback) return fallback;
      return new Response('', { status: 503, statusText: 'Offline' });
    }
  }

  // Normal tab/page navigation: serve cached clean pre-built shell at 0ms (Stale-While-Revalidate)
  const cached = await cache.match(shellKey);
  if (cached) {
    event.waitUntil(fetchAndStoreAppShell(cache, shellKey));
    return cached;
  }

  // Cold miss: fetch full SSR response directly, warm clean ?__shell=1 skeleton in background for future instant switches
  try {
    const res = await fetch(request);
    if (res.ok) {
      event.waitUntil(fetchAndStoreAppShell(cache, shellKey));
    }
    return res;
  } catch {
    return new Response('', { status: 503, statusText: 'Offline' });
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/nian/api/') || url.pathname.startsWith('/api/')) return;
  if (url.pathname === '/nian/assets/garden/version.json') return;
  if (url.searchParams.get('__shell') === '1') return;
  if (url.searchParams.get('format')) return;

  const pathname = url.pathname;
  const isNavigate = request.mode === 'navigate';

  // 1. Version-stamped static & uploaded site assets (?v=...): immutable exact-URL local cache
  // Checked first so versioned write/shared modules resolve cleanly from either WRITE or SHELL cache offline
  if ((pathname.startsWith('/nian/assets/') || pathname.startsWith('/nian/site-assets/')) && url.searchParams.has('v')) {
    event.respondWith(handleVersionedAssetRequest(request, `${pathname}${url.search}`));
    return;
  }

  // 2. /nian/write/ shell, write-only assets, app icons, and custom emoji images -> always Cache-First
  // Revalidate /nian/write/ HTML & manifest in background so admin site-settings/icon edits propagate automatically
  if (
    WRITE_ONLY_PATHS.has(pathname) ||
    pathname.startsWith('/nian/assets/icons/nian-') ||
    pathname.startsWith('/nian/assets/emojis/')
  ) {
    const cacheKey = normalizeCacheKey(pathname);
    const revalidateInBg = cacheKey === '/nian/write/' || cacheKey === '/nian/write/manifest.webmanifest';
    event.respondWith(handleCacheFirstRequest(event, request, cacheKey, isNavigate, { revalidateInBg }));
    return;
  }

  // 3. Reading & Settings HTML app shells: 0ms Stale-While-Revalidate clean shell (F5 = Network-First)
  if (isNavigate) {
    const shellKey = getAppShellKey(pathname);
    if (shellKey) {
      event.respondWith(handleAppShellNavigation(event, request, shellKey));
      return;
    }
  }

  // 4. Shared ES modules without ?v= (markdown.js, colors.js, wechat.js, site-config.js, emoji-catalog.js):
  // Cache-First ONLY when requested by /write/ (including transitive module imports like markdown.js -> emoji-catalog.js).
  if (SHARED_WRITE_ASSETS.has(pathname)) {
    const ref = request.referrer || '';
    if (isWriteReferrer(ref)) {
      event.respondWith(handleCacheFirstRequest(event, request, pathname, false));
      return;
    }
    let checkClient = !ref;
    if (ref && !checkClient) {
      try {
        const refPath = new URL(ref).pathname;
        checkClient = refPath === '/' || SHARED_WRITE_ASSETS.has(refPath);
      } catch {
        checkClient = true;
      }
    }
    if (checkClient) {
      event.respondWith(
        (async () => {
          if (await isWriteClient(event.clientId)) {
            return handleCacheFirstRequest(event, request, pathname, false);
          }
          return fetch(request);
        })()
      );
    }
  }
});
