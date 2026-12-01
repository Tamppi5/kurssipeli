// Klikattavat käsitteet. Kurssipaketin kenttä "glossary" määrittelee käsitteet:
//   "glossary": { "tasapainojakauma": { "term": "Tasapainojakauma", "en": "invariant distribution",
//                 "stems": ["tasapainojakaum"], "def": "Jakauma $\\pi$, jolle ...", "ref": "Kaava (2.1)", "topic": "t2" } }
// Tekstissä käsite linkittyy automaattisesti, kun sana alkaa jollakin vartalolla (stems),
// tai käsin merkinnällä [[tunniste]] tai [[tunniste|näytettävä teksti]].
// Sama käsite linkitetään vain kerran samassa näkymässä (seen-joukko), jotta teksti pysyy rauhallisena.
import { esc } from './render-esc.js';

let byId = new Map();
let stems = [];   // [{ s: 'tasapainojakaum', id }], pisin ensin
let re = null;

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function setGlossary(glossary) {
  const entries = Object.entries(glossary || {}).map(([id, e]) => ({ id, ...e }));
  byId = new Map(entries.map((e) => [e.id, e]));
  stems = entries
    .filter((e) => e.auto !== false)
    .flatMap((e) => (e.stems || []).map((s) => ({ s: s.toLowerCase(), id: e.id })))
    .sort((a, b) => b.s.length - a.s.length);
  // vartalo alkaa sanan alusta; kirjainloppuinen vartalo jatkuu taivutuspäätteeseen asti,
  // sulkuun päättyvä (esim. "ar(") jatkuu sulkevaan sulkeeseen asti
  const alts = stems.map(({ s }) => (/[(]$/.test(s) ? `${escRe(s)}[^)\\s]{0,6}\\)` : `${escRe(s)}[\\p{L}\\d-]*`));
  re = alts.length ? new RegExp(`(?<![\\p{L}\\d])(?:${alts.join('|')})`, 'giu') : null;
}

export function getTerm(id) { return byId.get(id); }
export function allTerms() { return [...byId.values()].sort((a, b) => a.term.localeCompare(b.term, 'fi')); }
export function hasGlossary() { return byId.size > 0; }

function idFor(match) {
  const m = match.toLowerCase();
  const hit = stems.find(({ s }) => m.startsWith(s));
  return hit ? hit.id : null;
}

const button = (id, text) => `<button type="button" class="term" data-term="${esc(id)}">${esc(text)}</button>`;

function autoLink(text, seen) {
  if (!re) return esc(text);
  let out = '', last = 0, m;
  re.lastIndex = 0;
  while ((m = re.exec(text))) {
    const id = idFor(m[0]);
    out += esc(text.slice(last, m.index));
    if (id && !seen.has(id)) { seen.add(id); out += button(id, m[0]); } else out += esc(m[0]);
    last = re.lastIndex;
  }
  return out + esc(text.slice(last));
}

// Muuntaa tavallisen tekstiosan HTML:ksi ja linkittää käsitteet.
export function linkTerms(text, seen) {
  const parts = String(text).split(/\[\[([\w-]+)(?:\|([^\]]+))?\]\]/);
  let out = '';
  for (let i = 0; i < parts.length; i += 3) {
    out += seen ? autoLink(parts[i], seen) : esc(parts[i]);
    if (i + 1 < parts.length) {
      const id = parts[i + 1], shown = parts[i + 2] || getTerm(id)?.term || id;
      if (byId.has(id)) { seen?.add(id); out += button(id, shown); } else out += esc(shown);
    }
  }
  return out;
}

// Poistaa käsin tehdyt merkinnät (esim. vaihtoehtojen teksteistä, joissa linkkejä ei käytetä).
export function stripTermMarkup(text) {
  return String(text).replace(/\[\[([\w-]+)(?:\|([^\]]+))?\]\]/g, (_, id, shown) => shown || getTerm(id)?.term || id);
}
