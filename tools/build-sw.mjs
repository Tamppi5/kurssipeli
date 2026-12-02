// Rakentaa julkaistavat tiedostot. Aja aina, kun sisältö tai koodi muuttuu: node tools/build-sw.mjs
//  1. Kurssisivut: jokaiselle content/index.json:n kurssille kansio <id>/ (index.html + manifest),
//     jolloin kurssilla on oma osoite (esim. .../kurssipeli/ms-c2111/), oma aloitusnäytön kuvake ja
//     oma tallennus. Lisäksi 404.html ohjaa kirjainkoolla kirjoitetun koodin (MS-C2111) oikeaan kansioon.
//  2. sw.js: listaa kaikki pelin tiedostot välimuistiin ja laskee niistä version. Versio on tiedostojen
//     sisällön SHA-256-tiiviste, joten puhelin saa uudet kysymykset automaattisesti.
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

// ---------- 1. kurssisivut ----------
const courses = JSON.parse(readFileSync(path.join(root, 'content', 'index.json'), 'utf8')).courses;
const template = readFileSync(path.join(root, 'index.html'), 'utf8');
const baseManifest = JSON.parse(readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
const escHtml = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
for (const c of courses) {
  if (!/^[a-z0-9-]+$/.test(c.id)) throw new Error(`Kurssin id ${c.id}: vain pieniä kirjaimia, numeroita ja -`);
  const dir = path.join(root, c.id);
  mkdirSync(dir, { recursive: true });
  const html = template
    .replace('<!doctype html>', `<!doctype html>\n<!-- GENEROITU: node tools/build-sw.mjs (pohja ../index.html) – älä muokkaa käsin. -->`)
    .replace('<html lang="fi">', `<html lang="fi" data-course="${escHtml(c.id)}">`)
    .replace('<title>Kurssipeli</title>', `<title>${escHtml(c.code)} ${escHtml(c.title)} – Kurssipeli</title>`)
    .replace('content="Kurssipeli">', `content="${escHtml(c.code)}">`)
    .replace(/(href|src)="(?!manifest\.webmanifest|https?:|#|\/)([^"]+)"/g, '$1="../$2"');
  writeFileSync(path.join(dir, 'index.html'), html);
  const manifest = {
    ...baseManifest,
    id: './', name: `${c.code} ${c.title} – Kurssipeli`, short_name: c.code,
    description: `Tenttiharjoittelu: ${c.code} ${c.title}`, start_url: './', scope: './',
    icons: baseManifest.icons.map((i) => ({ ...i, src: `../${i.src}` })),
  };
  writeFileSync(path.join(dir, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2) + '\n');
}
// GitHub Pagesin 404-sivu: /kurssipeli/MS-C2111 -> /kurssipeli/ms-c2111/
writeFileSync(path.join(root, '404.html'), `<!doctype html>
<!-- GENEROITU: node tools/build-sw.mjs – älä muokkaa käsin. -->
<html lang="fi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Kurssipeli</title></head>
<body style="font-family: system-ui, sans-serif; padding: 24px">
<p>Sivua ei löytynyt. <a id="home" href="/">Kurssilista</a></p>
<script>
  const ids = ${JSON.stringify(courses.map((c) => c.id))};
  const parts = location.pathname.split('/');
  const norm = (p) => decodeURIComponent(p).toLowerCase().replace(/\\s+/g, '');
  const i = parts.findIndex((p) => ids.includes(norm(p)));
  if (i > 0) location.replace(parts.slice(0, i).join('/') + '/' + norm(parts[i]) + '/' + location.hash);
  else if (parts.length > 2) document.getElementById('home').href = '/' + parts[1] + '/';
</script>
</body></html>
`);

// ---------- 2. sw.js ----------
const INCLUDE = ['index.html', 'app.js', 'styles.css', 'manifest.webmanifest', 'lib', 'generators', 'content', 'vendor', 'icons', ...courses.map((c) => c.id)];
// vendor/anthropic (Claude SDK) ladataan vasta tekoälyarviota käytettäessä, joten sitä ei esiladata offline-välimuistiin.
const SKIP = (p) => /(^|\/)\.|LICENSE$|\.map$|README|VERSION\.txt$|^vendor\/anthropic\//i.test(p);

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
const ASSETS = ${JSON.stringify(['./', ...courses.map((c) => `${c.id}/`), ...files], null, 2)};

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
`;
writeFileSync(path.join(root, 'sw.js'), sw);
const bytes = files.reduce((s, f) => s + statSync(path.join(root, f)).size, 0);
console.log(`Kurssisivut: ${courses.map((c) => `${c.id}/`).join(', ')} + 404.html`);
console.log(`sw.js kirjoitettu: versio ${version}, ${files.length} tiedostoa, ${(bytes / 1024).toFixed(0)} kt`);
