importScripts('./sw.config.js');

const cfg = self.__SW_CONFIG || {
  cachePrefix: 'chk',
  build: 1,
  precacheUrls: ['./', './index.html', './offline.html']
};
const buildParam = new URL(self.location.href).searchParams.get('build');
const CACHE_NAME = `${cfg.cachePrefix}-build-${buildParam || cfg.build || 1}`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(cfg.precacheUrls || []))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith(`${cfg.cachePrefix}-`) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request, { cache: 'no-cache' });
    if (response && response.ok && request.method === 'GET') {
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (request.mode === 'navigate') {
      const fallback = await cache.match('./offline.html');
      if (fallback) return fallback;
    }
    return new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  if (res && res.ok) {
    cache.put(request, res.clone());
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (url.pathname.endsWith('/version.json') || url.pathname === '/version.json') return;

  const isCacheFirstAsset =
    url.pathname.includes('/icons/') ||
    url.pathname.includes('/images/') ||
    url.pathname.endsWith('/pwa.config.json') ||
    /\/cloud-sync\.[^/]+\.json$/.test(url.pathname) ||
    url.pathname.endsWith('/manifest.webmanifest') ||
    url.pathname.endsWith('/offline.html');

  if (isCacheFirstAsset) {
    event.respondWith(cacheFirst(request));
    return;
  }

  const isShellAsset =
    request.mode === 'navigate' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('.html') ||
    url.pathname.startsWith('/js/') ||
    url.pathname.includes('/js/') ||
    url.pathname.startsWith('/css/') ||
    url.pathname.includes('/css/');

  if (isShellAsset) {
    event.respondWith(networkFirst(request));
  }
});
