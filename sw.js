// GENEROITU: node tools/build-sw.mjs – älä muokkaa käsin.
// Välimuisti ensin: kaikki tiedostot tallennetaan asennuksessa, joten peli toimii lentokonetilassa.
const VERSION = '1ec31c5a98eb';
const CACHE = 'kurssipeli-' + VERSION;
const ASSETS = [
  "./",
  "ms-c2111/",
  "ms-c2128/",
  "index.html",
  "app.js",
  "styles.css",
  "manifest.webmanifest",
  "lib/diagram.js",
  "lib/engine.js",
  "lib/forecast-chart.js",
  "lib/forecast.js",
  "lib/glossary.js",
  "lib/grader.js",
  "lib/learning.js",
  "lib/mathtext.js",
  "lib/plot.js",
  "lib/refs.js",
  "lib/render-esc.js",
  "lib/render.js",
  "lib/rng.js",
  "lib/store.js",
  "generators/common.js",
  "generators/fraction.js",
  "generators/ms-c2111.js",
  "generators/ms-c2128.js",
  "content/index.json",
  "content/ms-c2111.json",
  "content/ms-c2128.json",
  "vendor/katex/fonts/KaTeX_AMS-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Caligraphic-Bold.woff2",
  "vendor/katex/fonts/KaTeX_Caligraphic-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Fraktur-Bold.woff2",
  "vendor/katex/fonts/KaTeX_Fraktur-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Main-Bold.woff2",
  "vendor/katex/fonts/KaTeX_Main-BoldItalic.woff2",
  "vendor/katex/fonts/KaTeX_Main-Italic.woff2",
  "vendor/katex/fonts/KaTeX_Main-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Math-BoldItalic.woff2",
  "vendor/katex/fonts/KaTeX_Math-Italic.woff2",
  "vendor/katex/fonts/KaTeX_SansSerif-Bold.woff2",
  "vendor/katex/fonts/KaTeX_SansSerif-Italic.woff2",
  "vendor/katex/fonts/KaTeX_SansSerif-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Script-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Size1-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Size2-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Size3-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Size4-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Typewriter-Regular.woff2",
  "vendor/katex/katex.min.css",
  "vendor/katex/katex.mjs",
  "icons/apple-touch-icon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon.svg",
  "ms-c2111/index.html",
  "ms-c2111/manifest.webmanifest",
  "ms-c2128/index.html",
  "ms-c2128/manifest.webmanifest"
];

// Uusi versio otetaan käyttöön heti (skipWaiting + clients.claim), ja tiedostot haetaan ohi HTTP-välimuistin,
// jotta vanhan ja uuden version tiedostot eivät sekoitu (esim. vanha engine.js uudella kurssisivulla).
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('kurssipeli-') && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
  if (event.data === 'version' && event.ports[0]) event.ports[0].postMessage(VERSION);
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    } catch (e) {
      if (req.mode === 'navigate') return (await cache.match(new URL('index.html', req.url))) || (await cache.match('./index.html')) || Response.error();
      throw e;
    }
  })());
});
