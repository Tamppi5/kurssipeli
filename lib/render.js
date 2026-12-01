// Tekstin ja kaavojen renderöinti KaTeXilla. $...$ tekstin seassa, $$...$$ omalla rivillään.
// Valinnainen opts.terms (Set) linkittää kurssin käsitteet klikattaviksi (ks. glossary.js).
// Lähdeviittaukset ("Lause 9.7") linkittyvät aina (ks. refs.js), paitsi kun opts.refs === false.
import katex from '../vendor/katex/katex.mjs';
import { splitMath, KATEX_OPTIONS } from './mathtext.js';
import { esc } from './render-esc.js';
import { linkTerms, stripTermMarkup } from './glossary.js';
import { linkRefs } from './refs.js';

export { esc };

const cache = new Map();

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

// Palauttaa HTML-merkkijonon. Tekstiosat escapoidaan; opts.terms linkittää käsitteet.
export function md(text, opts = {}) {
  if (text === undefined || text === null) return '';
  return splitMath(String(text)).map((seg) => {
    if (seg.type === 'text') {
      const rest = (t) => (opts.terms ? linkTerms(t, opts.terms) : esc(stripTermMarkup(t)));
      return opts.refs === false ? rest(seg.value) : linkRefs(seg.value, rest);
    }
    return tex(seg.value, seg.type === 'display');
  }).join('');
}
