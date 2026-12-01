// Klikattavat lähdeviittaukset (lauseet, lemmat, esimerkit, luvut). Kurssipaketin kenttä "refs":
//   "refs": { "9.7":  { "kind": "Lause", "title": "Harvennettu Poisson-prosessi", "en": "Thinned Poisson processes",
//                       "text": "Jos ... $p\\lambda$ ...", "page": 92, "topic": "t9" },
//             "§8.2": { "kind": "Luku", "title": "Poisson-prosessi ja ...", "page": 78, "topic": "t8" } }
// Avain on numero (lauseet ym. jakavat saman numeroinnin) tai "§" + numero (luvut). Tekstissä
// "Lause 9.7", "Lauseen 9.7", "Lauseet 9.7 ja 9.9", "Lemma 6.3", "Esimerkki 12.9", "Luku 8.2" ja
// "Luvut 3.1–3.3" linkittyvät automaattisesti, kun numero löytyy refs-kentästä. Muut jäävät tekstiksi.
import { esc } from './render-esc.js';

let byId = new Map();
export const SECTION_PREFIX = '§';

export function setRefs(refs) { byId = new Map(Object.entries(refs || {})); }
export function getRef(id) { return byId.get(id); }
export function hasRefs() { return byId.size > 0; }

const numKey = (id) => id.replace(SECTION_PREFIX, '').split('.').map(Number);
// Kaikki viitteet numerojärjestyksessä; luku ennen saman numeron lauseita.
export function allRefs() {
  return [...byId.entries()].map(([id, r]) => ({ id, ...r })).sort((a, b) => {
    const [a1, a2] = numKey(a.id), [b1, b2] = numKey(b.id);
    return a1 - b1 || a2 - b2 || (b.id.startsWith(SECTION_PREFIX) - a.id.startsWith(SECTION_PREFIX));
  });
}
export const refLabel = (r) => `${r.kind} ${r.id.replace(SECTION_PREFIX, '')}`;

const ITEM = '(?:Laus|Lemm|Esimerk|Määritelm|Seurau|Propositi|Huomautu|Theorem|Example|Definition|Proposition|Corollary|Remark)\\p{L}*';
const SECTION = '(?:Lu[kv]u\\p{L}*|Section|Chapter)';
const NUM = '\\d+\\.\\d+';
const SEP = '\\s*(?:,|ja|tai|–|-|and)\\s*';
const RE = new RegExp(`(?<![\\p{L}\\d])(${ITEM}|${SECTION})(\\s+)(${NUM}(?:${SEP}${NUM})*)(?![\\d.]\\d)`, 'gu');
const isSection = (word) => /^(Lu[kv]u|Section|Chapter)/u.test(word);

const button = (id, text) => `<button type="button" class="xref" data-ref="${esc(id)}">${esc(text)}</button>`;

// Linkittää viittaukset; muut tekstinosat muunnetaan funktiolla rest (käsitteiden linkitys tai esc).
export function linkRefs(text, rest = esc) {
  if (!byId.size) return rest(text);
  let out = '', last = 0, m;
  RE.lastIndex = 0;
  while ((m = RE.exec(text))) {
    const [all, word, space, nums] = m;
    const prefix = isSection(word) ? SECTION_PREFIX : '';
    const parts = nums.split(new RegExp(`(${SEP})`, 'u'));
    if (!parts.some((p, i) => i % 2 === 0 && byId.has(prefix + p))) continue;
    out += rest(text.slice(last, m.index));
    parts.forEach((p, i) => {
      if (i % 2) { out += esc(p); return; }
      const shown = i === 0 ? word + space + p : p;
      out += byId.has(prefix + p) ? button(prefix + p, shown) : esc(shown);
    });
    last = m.index + all.length;
  }
  return out + rest(text.slice(last));
}
