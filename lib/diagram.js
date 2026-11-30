// Siirtymäkaaviot SVG:nä datasta: {layout: 'circle'|'line', nodes: [...], edges: [[from, to, label], ...]}
// Silmukat piirretään silmukoina ja kaksisuuntaiset nuolet kaarretaan eri puolille.
import { esc } from './render.js';

const R = 19; // solmun säde

function fmtLabel(s) {
  // "1/2" -> "½" -tyyliset lyhenteet pidetään luettavina tekstinä
  return String(s ?? '');
}

function positions(d) {
  const n = d.nodes.length;
  if (d.layout === 'line') {
    const gap = n <= 4 ? 92 : n <= 6 ? 76 : 64;
    const W = gap * (n - 1) + 2 * 46;
    const H = 190;
    return { W, H, pos: d.nodes.map((_, i) => [46 + i * gap, H / 2 + 6]) };
  }
  const W = 320, H = n <= 2 ? 200 : 300;
  const cx = W / 2, cy = H / 2;
  if (n === 1) return { W, H, pos: [[cx, cy]] };
  if (n === 2) return { W, H, pos: [[cx - 85, cy], [cx + 85, cy]] };
  const rad = n <= 3 ? 88 : n <= 5 ? 100 : 108;
  return {
    W, H,
    pos: d.nodes.map((_, i) => {
      const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
      return [cx + rad * Math.cos(a), cy + rad * Math.sin(a)];
    }),
  };
}

export function renderDiagram(d, { title = 'Siirtymäkaavio' } = {}) {
  if (!d || !Array.isArray(d.nodes)) return '';
  const { W, H, pos } = positions(d);
  const idx = new Map(d.nodes.map((n, i) => [String(n), i]));
  const has = new Set((d.edges || []).map((e) => `${e[0]}→${e[1]}`));
  const cx = W / 2, cy = H / 2;
  const parts = [];
  const labels = [];
  (d.edges || []).forEach((e) => {
    const a = idx.get(String(e[0])), b = idx.get(String(e[1]));
    if (a === undefined || b === undefined) return;
    const lab = fmtLabel(e[2]);
    const [x1, y1] = pos[a];
    if (a === b) {
      // silmukka: suunta poispäin keskipisteestä (line-asettelussa ylös)
      let ux = x1 - cx, uy = y1 - cy;
      if (d.layout === 'line' || Math.hypot(ux, uy) < 1) { ux = 0; uy = -1; }
      const L = Math.hypot(ux, uy); ux /= L; uy /= L;
      const px = -uy, py = ux;
      const sx = x1 + R * (ux * 0.6 + px * 0.8), sy = y1 + R * (uy * 0.6 + py * 0.8);
      const ex = x1 + R * (ux * 0.6 - px * 0.8), ey = y1 + R * (uy * 0.6 - py * 0.8);
      const c1x = x1 + ux * 62 + px * 30, c1y = y1 + uy * 62 + py * 30;
      const c2x = x1 + ux * 62 - px * 30, c2y = y1 + uy * 62 - py * 30;
      parts.push(`<path class="edge" d="M${sx.toFixed(1)},${sy.toFixed(1)} C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}" marker-end="url(#arr)"/>`);
      if (lab) labels.push([x1 + ux * 58, y1 + uy * 58 + 4, lab]);
      return;
    }
    const [x2, y2] = pos[b];
    let dx = x2 - x1, dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    dx /= dist; dy /= dist;
    const nx = -dy, ny = dx; // vasen normaali
    const both = has.has(`${e[1]}→${e[0]}`);
    // line-asettelussa kaukaiset kaaret kaarretaan enemmän
    const far = d.layout === 'line' && Math.abs(a - b) > 1;
    let bend = both ? 26 : 0;
    if (far) bend = 34 + 12 * Math.abs(a - b);
    if (d.layout === 'line' && !both && !far) bend = 0;
    if (d.layout === 'line' && far && b < a) bend = bend; // vasemmalle menevät kaaret toiselle puolelle (normaali kääntyy)
    const mx = (x1 + x2) / 2 + nx * bend, my = (y1 + y2) / 2 + ny * bend;
    // lähtö- ja tulopiste solmun reunalla kontrollipisteen suuntaan
    const sdx = mx - x1, sdy = my - y1, sl = Math.hypot(sdx, sdy);
    const edx = mx - x2, edy = my - y2, el = Math.hypot(edx, edy);
    const sx = x1 + (sdx / sl) * R, sy = y1 + (sdy / sl) * R;
    const ex = x2 + (edx / el) * (R + 3), ey = y2 + (edy / el) * (R + 3);
    parts.push(`<path class="edge" d="M${sx.toFixed(1)},${sy.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}" marker-end="url(#arr)"/>`);
    if (lab) {
      // kaaren keskikohta (t=0,5) ja pieni siirto normaalin suuntaan
      const qx = 0.25 * sx + 0.5 * mx + 0.25 * ex, qy = 0.25 * sy + 0.5 * my + 0.25 * ey;
      const off = bend === 0 ? 11 : 10 * Math.sign(bend);
      labels.push([qx + nx * off, qy + ny * off + 4, lab]);
    }
  });
  const nodes = pos.map(([x, y], i) => `<g class="node"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${R}"/><text x="${x.toFixed(1)}" y="${(y + 5.5).toFixed(1)}" text-anchor="middle">${esc(d.nodes[i])}</text></g>`);
  const labs = labels.map(([x, y, t]) => `<text class="elabel" x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle">${esc(t)}</text>`);
  // rajaus: lasketaan kaikkien pisteiden ympärille tilaa silmukoille
  return `<figure class="figure diagram"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}" preserveAspectRatio="xMidYMid meet">
<defs><marker id="arr" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="arrowhead"/></marker></defs>
${parts.join('\n')}
${nodes.join('\n')}
${labs.join('\n')}
</svg></figure>`;
}
