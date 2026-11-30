// Piirtää sovelluskuvakkeet (PNG + SVG) ilman ulkoisia riippuvuuksia: node tools/make-icons.mjs
// Aihe: kolmen tilan Markov-ketju (pallot ja nuolet) violetilla taustalla.
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.join(root, 'icons');
mkdirSync(out, { recursive: true });

const BG = [91, 61, 245];
const FG = [255, 255, 255];
const GOLD = [255, 200, 61];

// geometria yksikköneliössä (maskable: tärkeä sisältö keskimmäisen 80 %:n sisällä)
const nodes = [[0.5, 0.31], [0.30, 0.66], [0.70, 0.66]];
const r = 0.095;
const edges = [[0, 1], [1, 2], [2, 0]];

function distSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function shade(x, y, px) {
  // palauttaa [r,g,b] pisteelle (x,y) yksikköneliössä; antialiasointi pikselikoon px avulla
  let col = BG;
  const mix = (c, a) => { col = col.map((v, i) => v + (c[i] - v) * a); };
  for (const [a, b] of edges) {
    const [ax, ay] = nodes[a], [bx, by] = nodes[b];
    const d = distSeg(x, y, ax, ay, bx, by);
    mix(FG, Math.max(0, Math.min(1, (0.022 - d) / px + 0.5)) * 0.85);
  }
  nodes.forEach(([cx, cy], i) => {
    const d = Math.hypot(x - cx, y - cy);
    mix(i === 0 ? GOLD : FG, Math.max(0, Math.min(1, (r - d) / px + 0.5)));
  });
  return col.map((v) => Math.round(v));
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  const px = 1 / size;
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      // 2x2 ylinäytteistys
      let acc = [0, 0, 0];
      for (const [ox, oy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const c = shade((x + ox) / size, (y + oy) / size, px);
        acc = acc.map((v, i) => v + c[i] / 4);
      }
      const o = y * (size * 3 + 1) + 1 + x * 3;
      raw[o] = Math.round(acc[0]); raw[o + 1] = Math.round(acc[1]); raw[o + 2] = Math.round(acc[2]);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
  writeFileSync(path.join(out, name), png(size));
  console.log('kirjoitettu', name);
}
const S = 100;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}">
<rect width="${S}" height="${S}" rx="22" fill="rgb(${BG})"/>
${edges.map(([a, b]) => `<line x1="${nodes[a][0] * S}" y1="${nodes[a][1] * S}" x2="${nodes[b][0] * S}" y2="${nodes[b][1] * S}" stroke="#fff" stroke-opacity=".85" stroke-width="4.4"/>`).join('')}
${nodes.map(([x, y], i) => `<circle cx="${x * S}" cy="${y * S}" r="${r * S}" fill="${i === 0 ? `rgb(${GOLD})` : '#fff'}"/>`).join('')}
</svg>
`;
writeFileSync(path.join(out, 'icon.svg'), svg);
console.log('kirjoitettu icon.svg');
