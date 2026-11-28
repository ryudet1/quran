const CACHE_VERSION = 'quran-app-v1';
const SHELL_CACHE = `${CACHE_VERSION}-shell`;
const FONT_CACHE = `${CACHE_VERSION}-fonts`;
const DATA_CACHE = `${CACHE_VERSION}-data`;
const AUDIO_CACHE = `${CACHE_VERSION}-audio`;

const ALLOWED_CACHES = [SHELL_CACHE, FONT_CACHE, DATA_CACHE, AUDIO_CACHE];
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => !ALLOWED_CACHES.includes(k)).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response && response.status === 200) {
    cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}

async function networkFirst(request, cacheName, fallbackUrl) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response && response.status === 200) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (err) {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (fallbackUrl) {
      const fallback = await cache.match(fallbackUrl);
      if (fallback) return fallback;
    }
    throw err;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // لا نعترض طلبات النطاق الصوتي الجزئي حتى لا يتعطل السحب/التقديم في Safari وChrome
  if (request.headers.has('range')) return;

  // 1. ملفات خطوط المصحف (QCF V2 / V4 / Google Fonts / JSDelivr)
  if (
    url.hostname.includes('qurancdn.com') && url.pathname.includes('font') ||
    url.hostname.includes('fonts.gstatic.com') ||
    url.hostname.includes('cdn.jsdelivr.net') ||
    /\.(woff2?|ttf|otf)(\?|$)/i.test(url.pathname)
  ) {
    event.respondWith(cacheFirst(request, FONT_CACHE));
    return;
  }

  // 2. التلاوات الصوتية ونطق الكلمات
  if (
    url.hostname.includes('audio.qurancdn.com') ||
    url.hostname.includes('verses.quran.com') ||
    url.hostname.includes('cdn.islamic.network') ||
    /\.mp3(\?|$)/i.test(url.pathname)
  ) {
    event.respondWith(cacheFirst(request, AUDIO_CACHE));
    return;
  }

  // 3. واجهات البيانات (القرآن والتفسير)
  if (
    url.hostname === 'api.alquran.cloud' ||
    url.hostname === 'api.quran.com'
  ) {
    event.respondWith(networkFirst(request, DATA_CACHE));
    return;
  }

  // 4. التنقل وهيكل التطبيق الأساسي
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, SHELL_CACHE, './index.html'));
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith(networkFirst(request, SHELL_CACHE));
  }
});
