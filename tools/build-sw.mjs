// Kirjoittaa sw.js:n: listaa kaikki pelin tiedostot välimuistiin ja laskee niistä version.
// Aja aina, kun sisältö tai koodi muuttuu: node tools/build-sw.mjs
// Versio on tiedostojen sisällön SHA-256-tiiviste, joten puhelin saa uudet kysymykset automaattisesti.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const INCLUDE = ['index.html', 'app.js', 'styles.css', 'manifest.webmanifest', 'lib', 'generators', 'content', 'vendor', 'icons'];
const SKIP = (p) => /(^|\/)\.|LICENSE$|\.map$|README/i.test(p);

function walk(rel) {
  const abs = path.join(root, rel);
  if (statSync(abs).isDirectory()) return readdirSync(abs).sort().flatMap((f) => walk(path.join(rel, f)));
  return SKIP(rel) ? [] : [rel.split(path.sep).join('/')];
}

const files = INCLUDE.flatMap(walk);
const hash = createHash('sha256');
for (const f of files) { hash.update(f); hash.update(readFileSync(path.join(root, f))); }
const version = hash.digest('hex').slice(0, 12);

const sw = `// GENEROITU: node tools/build-sw.mjs – älä muokkaa käsin.
// Välimuisti ensin: kaikki tiedostot tallennetaan asennuksessa, joten peli toimii lentokonetilassa.
const VERSION = '${version}';
const CACHE = 'kurssipeli-' + VERSION;
const ASSETS = ${JSON.stringify(['./', ...files], null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)));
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
      if (req.mode === 'navigate') return (await cache.match('./index.html')) || Response.error();
      throw e;
    }
  })());
});
`;
writeFileSync(path.join(root, 'sw.js'), sw);
const bytes = files.reduce((s, f) => s + statSync(path.join(root, f)).size, 0);
console.log(`sw.js kirjoitettu: versio ${version}, ${files.length} tiedostoa, ${(bytes / 1024).toFixed(0)} kt`);
