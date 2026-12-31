/**
 * sw.js — BloodyWeather v4.1 service worker (PWA / offline).
 *
 * Strategy
 *   · App shell (HTML, CSS, core JS, fonts, icons): pre-cached on install,
 *     refreshed in the background (stale-while-revalidate).
 *   · Lazy assets (views, three.js, Earth textures): cache-first at runtime —
 *     they only load when a view is opened, then work offline.
 *   · Navigations: network-first, falling back to the cached shell offline.
 *   · Cross-origin requests (weather APIs, tiles): NEVER touched by this
 *     worker — the app itself decides what to keep, so no copies of provider
 *     responses sit in CacheStorage.
 * All paths resolve against the registration scope, so the app works from any
 * sub-path (GitHub Pages, Cloudflare, a custom domain, …).
 */
const CACHE = 'bloodyweather-v12-1-0';
const SCOPE = new URL('./', self.registration.scope);
const r = (p) => new URL(p, SCOPE).href;

const SHELL = [
    '', 'index.html', 'manifest.json', 'js/boot.js', 'js/app.js',
    'css/tokens.css', 'css/base.css', 'css/views.css', 'css/globe.css', 'css/icons.css',
    'js/core/settings.js', 'js/core/storage.js', 'js/core/store.js', 'js/core/dom.js', 'js/core/i18n.js', 'js/core/format.js',
    'js/core/router.js', 'js/core/assistant.js', 'js/core/legal.js',
    'js/icons.js', 'js/favorites.js', 'js/ui/header.js', 'js/ui/notify.js', 'js/blood.js', 'js/audio/sfx.js',
    'blood/wx.wasm',
    'js/data/openmeteo.js', 'js/data/metno.js', 'js/data/nws.js', 'js/data/radar.js', 'js/data/geocoding.js', 'js/data/providers.js', 'js/data/cache.js',
    'assets/fonts/Inter-latin.woff2', 'assets/fonts/SpaceGrotesk-latin.woff2',
    'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
].map(r);

self.addEventListener('install', (e) => {
    e.waitUntil(caches.open(CACHE)
        .then((c) => Promise.allSettled(SHELL.map((u) => c.add(u))))
        .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
    e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('message', (e) => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

const isAsset = (url) => /\.(?:js|css|woff2?|png|jpg|jpeg|svg|webp|json|webmanifest)$/i.test(url.pathname);

self.addEventListener('fetch', (e) => {
    const req = e.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (url.origin !== SCOPE.origin || !url.href.startsWith(SCOPE.href)) return; // never touch provider / tile requests
    // navigations → network first, cached shell offline
    if (req.mode === 'navigate') {
        e.respondWith((async () => {
            try { const fresh = await fetch(req); const c = await caches.open(CACHE); c.put(r('index.html'), fresh.clone()); return fresh; }
            catch { return (await (await caches.open(CACHE)).match(r('index.html'))) || (await caches.match(req)) || Response.error(); }
        })());
        return;
    }
    if (!isAsset(url)) return;
    // assets → cache first, refresh in background
    e.respondWith((async () => {
        const c = await caches.open(CACHE);
        const cached = await c.match(req);
        const network = fetch(req).then((res) => { if (res && res.ok) c.put(req, res.clone()); return res; }).catch(() => null);
        return cached || (await network) || Response.error();
    })());
});
