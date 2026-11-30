// Tekstin ja kaavojen renderöinti KaTeXilla. $...$ tekstin seassa, $$...$$ omalla rivillään.
import katex from '../vendor/katex/katex.mjs';
import { splitMath, KATEX_OPTIONS } from './mathtext.js';

const cache = new Map();

export function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function tex(expr, display) {
  const key = (display ? 'D' : 'I') + expr;
  if (cache.has(key)) return cache.get(key);
  let html;
  try {
    html = katex.renderToString(expr, { ...KATEX_OPTIONS, throwOnError: false, displayMode: display });
  } catch (e) {
    html = `<code>${esc(expr)}</code>`;
  }
  if (display) html = `<div class="math-display">${html}</div>`;
  cache.set(key, html);
  return html;
}

// Palauttaa HTML-merkkijonon. Tekstiosat escapoidaan.
export function md(text) {
  if (text === undefined || text === null) return '';
  return splitMath(String(text)).map((seg) => {
    if (seg.type === 'text') return esc(seg.value);
    return tex(seg.value, seg.type === 'display');
  }).join('');
}
