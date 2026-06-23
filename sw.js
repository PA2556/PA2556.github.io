/* ============================================================
   SAPT Analytics — Service Worker
   Provides offline-first caching for full PWA functionality.
   Bump CACHE_VERSION when deploying updated assets.
   ============================================================ */

const CACHE_VERSION = 'sapt-v3';
const OFFLINE_URL   = './offline.html';

// All static assets required for the app to work offline.
// Paths are relative to the service worker's own location (project root).
const STATIC_ASSETS = [
  './',
  './index.html',
  './offline.html',
  './styles.css',
  './script.js',
  './chart.umd.min.js',
  './sapt-logo.png',
  './manifest.json',
  // Inter font stylesheet
  './fonts/inter.css',
  // Inter font subsets (latin covers all UI text; others load if needed)
  './fonts/inter-0.woff2',
  './fonts/inter-1.woff2',
  './fonts/inter-2.woff2',
  './fonts/inter-3.woff2',
  './fonts/inter-4.woff2',
  './fonts/inter-5.woff2',
  './fonts/inter-6.woff2',
];

// ── Install: pre-cache all static assets ──────────────────────────────────────
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then(cache => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting())
  );
});

// ── Activate: remove stale caches from previous versions ──────────────────────
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(k => k !== CACHE_VERSION)
          .map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// ── Fetch: serve from cache, fall back to network ─────────────────────────────
self.addEventListener('fetch', event => {
  // Only handle GET requests to the same origin
  if (event.request.method !== 'GET') return;
  if (!event.request.url.startsWith(self.registration.scope)) return;

  if (event.request.mode === 'navigate') {
    // Navigation: network-first so updates are picked up; fall back to cached
    // index.html so the SPA works offline, then offline.html as last resort.
    event.respondWith(
      fetch(event.request)
        .then(response => {
          // Cache the fresh page for next offline visit
          const clone = response.clone();
          caches.open(CACHE_VERSION).then(c => c.put(event.request, clone));
          return response;
        })
        .catch(() =>
          caches.match('./index.html')
            .then(cached => cached || caches.match(OFFLINE_URL))
        )
    );
    return;
  }

  // Static assets (JS, CSS, fonts, images): cache-first
  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) return cached;
      return fetch(event.request).then(response => {
        // Only cache successful, non-opaque responses
        if (response && response.status === 200 && response.type !== 'opaque') {
          const clone = response.clone();
          caches.open(CACHE_VERSION).then(c => c.put(event.request, clone));
        }
        return response;
      }).catch(() => caches.match(OFFLINE_URL));
    })
  );
});
