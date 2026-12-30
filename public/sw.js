// __BUILD_TS__ is replaced at build time by vite.config.ts — forces SW update on every deploy
const CACHE = 'dailyoffice-__BUILD_TS__';

// Product photos and QR codes from Supabase Storage's PUBLIC buckets get a
// cache of their own that is NOT build-stamped, so it survives deploys: a
// photo seen once stays on the device and loads instantly, online or off.
// Safe because every upload gets a NEW url (?v=, timestamped or random
// names), so a cached url can never show a replaced picture. Capped so it
// cannot grow without bound — the oldest entries go first.
const IMG_CACHE = 'dailyoffice-images-v1';
const IMG_MAX = 200;
// Hashed build output (/assets/<name>-<hash>.js|css) is immutable: the URL
// changes whenever the content does. It lives in a cache of its own that is
// NOT build-stamped, so a deploy re-downloads only the chunks that changed
// instead of the whole app (five deploys in a day meant five full ~2 MB
// downloads per phone). Capped; the oldest entries go first.
const ASSET_CACHE = 'dailyoffice-assets-v1';
const ASSET_MAX = 160;
const trimAssets = cache => cache.keys().then(keys =>
  Promise.all(keys.slice(0, Math.max(0, keys.length - ASSET_MAX)).map(k => cache.delete(k))));
// IMAGES only: an <img>/CSS request, or a url in one of the three photo
// buckets. Other public objects (program voice notes are <audio> — Safari
// fetches those with Range headers and needs the real 206) go to the
// network untouched.
const IMG_BUCKETS = /^\/storage\/v1\/object\/public\/(costing-images|payment-qr|employee-qr)\//;
const isPublicImage = (url, req) => url.hostname.includes('supabase') && url.pathname.startsWith('/storage/v1/object/public/')
  && (req.destination === 'image' || IMG_BUCKETS.test(url.pathname));
const trimImages = cache => cache.keys().then(keys =>
  Promise.all(keys.slice(0, Math.max(0, keys.length - IMG_MAX)).map(k => cache.delete(k))));

self.addEventListener('install', e => {
  // Precache the shell so the navigate fallback below has something to
  // serve when the app is launched offline. The cache name is build-stamped,
  // so every deploy installs a fresh copy and activate drops the old one.
  e.waitUntil(caches.open(CACHE).then(c => c.add('/index.html')).catch(() => {}));
  // Warm the new build's entry chunks (the script and modulepreload links in
  // index.html) now, in the background, so the "Update Now" reload opens
  // from the cache instead of downloading while the packer waits.
  e.waitUntil(fetch('/index.html', { cache: 'no-store' }).then(r => r.text()).then(html => {
    const urls = [...new Set(Array.from(html.matchAll(/["'](\/assets\/[^"']+\.(?:js|css))["']/g), m => m[1]))];
    return caches.open(ASSET_CACHE).then(cache => Promise.all(urls.map(u => cache.match(u).then(hit => hit || cache.add(u).catch(() => {})))));
  }).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== IMG_CACHE && k !== ASSET_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => self.clients.matchAll({ type: 'window' }).then(clients => {
        clients.forEach(c => c.postMessage({ type: 'SW_UPDATED', build: '__BUILD_TS__' }));   // the page compares it with its own build id
      }))
  );
});

self.addEventListener('fetch', e => {
  // Only GET is answered here. The page's "does the site answer" check
  // (src/lib/retryImport.tsx) is a HEAD request and relies on being left alone.
  if (e.request.method !== 'GET') return;
  // Ranged requests (media seeking) must reach the server as sent: a cached
  // or refetched 200 in place of a 206 breaks playback on Safari/iOS.
  if (e.request.headers.has('range')) return;
  const url = new URL(e.request.url);

  // Public storage images: cache-first, forever (see IMG_CACHE above). An
  // <img> request is no-cors, whose opaque response is unusable and
  // quota-padded, so the miss is refetched with CORS (the buckets allow
  // any origin); if that ever fails the plain request goes out as before.
  if (isPublicImage(url, e.request)) {
    e.respondWith(caches.open(IMG_CACHE).then(cache => cache.match(url.href).then(hit => hit ||
      fetch(url.href, { mode: 'cors', credentials: 'omit' }).then(r => {
        if (r.ok) { const clone = r.clone(); cache.put(url.href, clone).then(() => trimImages(cache)).catch(() => {}); }
        return r;
      }).catch(() => fetch(e.request)))));
    return;
  }
  if (url.hostname.includes('supabase')) return;

  // HTML: network-first, cache the response for offline. `no-cache` makes the
  // browser revalidate index.html with the server (ETag, a 304 when unchanged)
  // instead of trusting its 10-minute HTTP cache: a reload right after a
  // deploy must bring the NEW chunk names, or the page reloads into the same
  // old names that just 404'd and lands on "couldn't open".
  if (e.request.mode === 'navigate' || e.request.headers.get('accept')?.includes('text/html')) {
    e.respondWith(
      fetch(e.request, { cache: 'no-cache' }).then(r => {
        if (r.ok) { const c = r.clone(); caches.open(CACHE).then(cache => cache.put(e.request, c)); }
        return r;
      }).catch(() => caches.match(e.request).then(c => c || caches.match('/index.html')))
    );
    return;
  }

  // Hashed build output: cache-first in ASSET_CACHE (see above), fetched only
  // on a miss. index.html stays network-first above — that is what moves a
  // device to new hashes; chunks that did not change are already here.
  // If the cache itself fails (storage trouble on a phone) or the request
  // drops, the file is asked from the network once more before the page is
  // told it could not load.
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(caches.open(ASSET_CACHE).then(cache => cache.match(e.request).then(c => c || fetch(e.request).then(r => {
      if (r.ok) { const clone = r.clone(); cache.put(e.request, clone).then(() => trimAssets(cache)).catch(() => {}); }
      return r;
    }))).catch(() => fetch(e.request)));
    return;
  }

  // JS/CSS: network-first with cache fallback (prevents stale chunk errors)
  if (url.pathname.match(/\.(js|css)$/)) {
    e.respondWith(
      fetch(e.request).then(r => {
        if (r.ok) { const c = r.clone(); caches.open(CACHE).then(cache => cache.put(e.request, c)); }
        return r;
      }).catch(() => caches.match(e.request))
    );
    return;
  }

  // Other static assets (fonts, images): cache-first
  if (url.pathname.match(/\.(woff2?|png|svg|ico|webp)$/)) {
    e.respondWith(caches.match(e.request).then(c => c || fetch(e.request).then(r => {
      if (r.ok) { const clone = r.clone(); caches.open(CACHE).then(cache => cache.put(e.request, clone)); }
      return r;
    })));
  }
});
