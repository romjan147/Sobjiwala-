const CACHE_NAME = 'sobjiwala-pwa-v5';
const APP_SHELL = [
  '/',
  '/index.html',
  '/customer/index.html',
  '/rider/index.html',
  '/admin/index.html',
  '/manifest.json',
  '/manifest-customer.json',
  '/manifest-rider.json',
  '/manifest-admin.json',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png',
  '/rider-192x192.png',
  '/rider-512x512.png',
  '/rider-apple-touch-icon.png',
  '/admin-192x192.png',
  '/admin-512x512.png',
  '/admin-apple-touch-icon.png',
];

function getPortalFallbackKey(pathname) {
  const path = (pathname || '/').toLowerCase();
  if (path === '/admin' || path.startsWith('/admin/')) return '/admin/index.html';
  if (path === '/rider' || path.startsWith('/rider/')) return '/rider/index.html';
  if (path === '/customer' || path.startsWith('/customer/')) return '/customer/index.html';
  return '/index.html';
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          APP_SHELL.map((url) =>
            cache.add(url).catch(() => undefined)
          )
        )
      )
      .catch(() => undefined)
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never intercept live API, Supabase, or auth calls
  if (
    url.hostname.includes('supabase.co') ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/rest/') ||
    url.pathname.startsWith('/auth/')
  ) {
    return;
  }

  // Always fetch manifests fresh so Chrome sees exact non-overlapping per-app manifests
  if (
    url.pathname.endsWith('manifest.json') ||
    url.pathname.endsWith('manifest-customer.json') ||
    url.pathname.endsWith('manifest-rider.json') ||
    url.pathname.endsWith('manifest-admin.json')
  ) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // Navigation requests (/, /customer, /rider, /admin): keep each portal's HTML cached separately
  if (request.mode === 'navigate') {
    const portalKey = getPortalFallbackKey(url.pathname);
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(portalKey, copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(() =>
          caches.match(portalKey).then((cached) => cached || caches.match('/index.html'))
        )
    );
    return;
  }

  const isSameOrigin = url.origin === self.location.origin;
  const isFont =
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com';

  if (isSameOrigin || isFont) {
    // Always fetch scripts and styles network-first so app updates appear immediately
    const isCodeAsset =
      isSameOrigin &&
      (request.destination === 'script' ||
        request.destination === 'style' ||
        url.pathname.endsWith('.js') ||
        url.pathname.endsWith('.css'));

    if (isCodeAsset) {
      event.respondWith(
        fetch(request)
          .then((response) => {
            if (response && response.ok) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => undefined);
            }
            return response;
          })
          .catch(() => caches.match(request))
      );
      return;
    }

    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && (response.ok || response.type === 'opaque')) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => undefined);
            }
            return response;
          })
          .catch(() => cached);

        return cached || networkFetch;
      })
    );
  }
});
