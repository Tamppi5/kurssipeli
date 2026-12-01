// Kuvaajat SVG:nä datasta.
//  {type: 'acf' | 'pacf', values: [...], bounds: 0.2, start: 1}  – pylväät viiveillä start, start+1, ...
//  {type: 'series', values: [...]}                                – aikasarja
//  {type: 'timeline', T, points: [...], marks: [{x, label}]}      – Poisson-prosessin aikajana
import { esc } from './render.js';

const fmt = (x) => String(Math.round(x * 100) / 100).replace('.', ',');

function stems(p) {
  const vals = p.values || [];
  const start = p.start ?? 1;
  const W = 320, H = 190, L = 34, Rm = 10, T = 14, B = 30;
  const n = vals.length;
  const maxAbs = Math.max(1, ...vals.map((v) => Math.abs(v)), p.bounds || 0);
  const y = (v) => T + (H - T - B) * (1 - (v + maxAbs) / (2 * maxAbs));
  const x = (i) => L + ((W - L - Rm) * (i + 0.5)) / n;
  const parts = [];
  parts.push(`<line class="axis" x1="${L}" x2="${W - Rm}" y1="${y(0)}" y2="${y(0)}"/>`);
  parts.push(`<line class="axis" x1="${L}" x2="${L}" y1="${T}" y2="${H - B}"/>`);
  [-maxAbs, 0, maxAbs].forEach((v) => parts.push(`<text class="tick" x="${L - 5}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`));
  if (p.bounds) {
    [p.bounds, -p.bounds].forEach((b) => parts.push(`<line class="bound" x1="${L}" x2="${W - Rm}" y1="${y(b)}" y2="${y(b)}"/>`));
  }
  vals.forEach((v, i) => {
    parts.push(`<line class="stem" x1="${x(i)}" x2="${x(i)}" y1="${y(0)}" y2="${y(v)}"/>`);
    parts.push(`<circle class="dot" cx="${x(i)}" cy="${y(v)}" r="3"/>`);
    if (n <= 12 || (i + start) % 2 === 0) parts.push(`<text class="tick" x="${x(i)}" y="${H - B + 16}" text-anchor="middle">${i + start}</text>`);
  });
  parts.push(`<text class="axlabel" x="${(L + W) / 2}" y="${H - 2}" text-anchor="middle">viive h</text>`);
  const title = p.type === 'pacf' ? 'PACF' : 'ACF';
  parts.push(`<text class="ptitle" x="${L + 6}" y="${T + 2}">${title}</text>`);
  return { W, H, body: parts.join(''), label: `${title}-kuvaaja` };
}

function series(p) {
  const vals = p.values || [];
  const W = 320, H = 170, L = 34, Rm = 10, T = 10, B = 24;
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const span = hi - lo || 1;
  const y = (v) => T + (H - T - B) * (1 - (v - lo) / span);
  const x = (i) => L + ((W - L - Rm) * i) / Math.max(1, vals.length - 1);
  const d = vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const parts = [
    `<line class="axis" x1="${L}" x2="${L}" y1="${T}" y2="${H - B}"/>`,
    `<line class="axis" x1="${L}" x2="${W - Rm}" y1="${H - B}" y2="${H - B}"/>`,
    `<text class="tick" x="${L - 5}" y="${y(hi) + 4}" text-anchor="end">${fmt(hi)}</text>`,
    `<text class="tick" x="${L - 5}" y="${y(lo) + 4}" text-anchor="end">${fmt(lo)}</text>`,
    `<path class="line" d="${d}"/>`,
    `<text class="axlabel" x="${(L + W) / 2}" y="${H - 4}" text-anchor="middle">aika t</text>`,
  ];
  return { W, H, body: parts.join(''), label: 'Aikasarja' };
}

function timeline(p) {
  const W = 320, H = 96, L = 18, Rm = 22, Y = 48;
  const Tmax = p.T || 1;
  const x = (t) => L + ((W - L - Rm) * t) / Tmax;
  const parts = [
    `<line class="axis" x1="${L}" x2="${W - Rm + 8}" y1="${Y}" y2="${Y}" marker-end="url(#tl-arr)"/>`,
    `<text class="tick" x="${L}" y="${Y + 20}" text-anchor="middle">0</text>`,
  ];
  (p.marks || []).forEach((m) => {
    parts.push(`<line class="bound" x1="${x(m.x)}" x2="${x(m.x)}" y1="${Y - 26}" y2="${Y + 8}"/>`);
    parts.push(`<text class="tick strong" x="${x(m.x)}" y="${Y + 22}" text-anchor="middle">${esc(m.label)}</text>`);
  });
  (p.points || []).forEach((t) => parts.push(`<circle class="event" cx="${x(t)}" cy="${Y}" r="5"/>`));
  parts.push(`<text class="axlabel" x="${W - Rm + 4}" y="${Y + 22}" text-anchor="end">t</text>`);
  return {
    W, H,
    body: `<defs><marker id="tl-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="arrowhead"/></marker></defs>${parts.join('')}`,
    label: 'Aikajana',
  };
}

// Ising-mallin spinruudukko: {type: 'spins', grid: [[1,-1,...],...], mark: [rivi, sarake]}
function spins(p) {
  const g = p.grid || [];
  const R = g.length, C = (g[0] || []).length;
  const s = 44, pad = 8;
  const W = C * s + 2 * pad, H = R * s + 2 * pad;
  const parts = [];
  g.forEach((row, i) => row.forEach((v, j) => {
    const x = pad + j * s, y = pad + i * s;
    const marked = p.mark && p.mark[0] === i && p.mark[1] === j;
    parts.push(`<rect class="spin ${v > 0 ? 'up' : 'down'} ${marked ? 'mark' : ''}" x="${x + 2}" y="${y + 2}" width="${s - 4}" height="${s - 4}" rx="7"/>`);
    parts.push(`<text class="spin-t ${v > 0 ? 'up' : 'down'}" x="${x + s / 2}" y="${y + s / 2 + 7}" text-anchor="middle">${v > 0 ? '+' : '−'}</text>`);
  }));
  return { W, H, body: parts.join(''), label: 'Spinkonfiguraatio' };
}

export function renderPlot(plot) {
  if (!plot) return '';
  const list = Array.isArray(plot) ? plot : [plot];
  return list.map((p) => {
    const r = p.type === 'series' ? series(p) : p.type === 'timeline' ? timeline(p) : p.type === 'spins' ? spins(p) : stems(p);
    return `<figure class="figure plot"><svg viewBox="0 0 ${r.W} ${r.H}" role="img" aria-label="${esc(r.label)}">${r.body}</svg></figure>`;
  }).join('');
}
