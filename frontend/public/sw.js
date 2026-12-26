const SHELL_CACHE = 'krikbuzz-shell-v2';
const API_CACHE = 'krikbuzz-api-v2';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(['/manifest.webmanifest']))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  // Wipe all old caches (including stale v1 HTML/asset entries) immediately.
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== SHELL_CACHE && k !== API_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache WebSocket upgrades or non-match API calls.
  if (url.pathname.startsWith('/ws')) return;
  if (url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/matches')) return;

  // Network-first for read-only match/scoreboard API calls (offline scorecard support).
  if (url.pathname.startsWith('/api/matches')) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            void caches.open(API_CACHE).then((cache) => cache.put(request, copy));
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          return (
            cached ||
            new Response(JSON.stringify({ error: 'Offline' }), {
              status: 503,
              headers: { 'Content-Type': 'application/json' },
            })
          );
        })
    );
    return;
  }

  // Network-first for HTML navigations so browsers ALWAYS get the latest index.html
  // matching the current hashed JS/CSS bundles after every deploy.
  if (request.mode === 'navigate' || (request.headers.get('accept') || '').includes('text/html')) {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            void caches.open(SHELL_CACHE).then((cache) => cache.put('/index.html', copy));
          }
          return res;
        })
        .catch(async () => (await caches.match('/index.html')) || Response.error())
    );
    return;
  }

  // Hashed static assets (/assets/*.js, *.css):
  // NEVER fall back to index.html and NEVER cache an HTML response as JS/CSS.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      fetch(request).then((res) => {
        const ct = res.headers.get('content-type') || '';
        if (res.ok && !ct.includes('text/html')) {
          const copy = res.clone();
          void caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy));
        }
        return res;
      })
    );
    return;
  }

  // Other same-origin static files (manifest, icons, etc.).
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((res) => {
        const ct = res.headers.get('content-type') || '';
        if (res.ok && res.type === 'basic' && !ct.includes('text/html')) {
          const copy = res.clone();
          void caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy));
        }
        return res;
      });
    })
  );
});
