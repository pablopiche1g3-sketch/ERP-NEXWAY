// NexWay ERP Offline-Resilient Service Worker (PWA)
// Permite navegar entre POS (/billing), Logística (/logistica) y pantallas ya visitadas durante cortes de internet.

const STATIC_CACHE = 'nexway-static-v2';
const PAGES_CACHE = 'nexway-pages-v2';

const CORE_ROUTES = ['/', '/billing', '/logistica'];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(PAGES_CACHE).then((cache) => {
      return Promise.allSettled(
        CORE_ROUTES.map((route) =>
          fetch(route, { credentials: 'same-origin' })
            .then((res) => {
              if (res && res.ok) return cache.put(route, res.clone());
            })
            .catch(() => {})
        )
      );
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== STATIC_CACHE && k !== PAGES_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Nunca cachear llamadas a APIs, Supabase ni servicios externos
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/auth/')
  ) {
    return;
  }

  // 1. Assets estáticos de Next.js (/_next/static/*, íconos, fuentes locales): Cache-First con actualización en segundo plano
  if (
    url.pathname.startsWith('/_next/static/') ||
    /\.(?:js|css|woff2?|png|svg|ico|webp)$/i.test(url.pathname)
  ) {
    event.respondWith(
      caches.open(STATIC_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          const networkFetch = fetch(req)
            .then((res) => {
              if (res && res.ok) cache.put(req, res.clone());
              return res;
            })
            .catch(() => cached);
          return cached || networkFetch;
        })
      )
    );
    return;
  }

  // 2. Navegación de páginas del ERP (/billing, /logistica, /compras, etc.): Network-First con respaldo en Caché
  if (req.mode === 'navigate' || req.headers.get('accept')?.includes('text/html')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(PAGES_CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() =>
          caches.open(PAGES_CACHE).then((cache) =>
            cache.match(req).then((cached) => cached || cache.match('/billing') || cache.match('/'))
          )
        )
    );
  }
});
