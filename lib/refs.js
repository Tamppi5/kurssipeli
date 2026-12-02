// Klikattavat lähdeviittaukset (lauseet, määritelmät, esimerkit, luvut). Kurssipaketin kenttä "refs":
//   "refs": { "9.7":  { "kind": "Lause", "title": "Harvennettu Poisson-prosessi", "en": "Thinned Poisson processes",
//                       "text": "Jos ... $p\\lambda$ ...", "page": 92, "topic": "t9" },
//             "§8.2": { "kind": "Luku", "title": "Poisson-prosessi ja ...", "page": 78, "topic": "t8" } }
// Avaimen muodot:
//   "9.7"              lähde, jossa lauseet, esimerkit ym. jakavat saman numeroinnin (esim. Leskelä & Peltola)
//   "Määritelmä 3.7"   lähde, jossa jokaisella lajilla on oma numerointinsa (esim. Shumway & Stoffer:
//                      Definition 3.7 ja Property 3.7 ovat eri kohtia). Laji on kanoninen suomenkielinen nimi:
//                      Lause, Lemma, Määritelmä, Ominaisuus, Esimerkki, Taulukko, Seuraus, Propositio, Huomautus.
//   "§8.2"             luku tai alaluku
// Tekstissä "Lause 9.7", "Lauseen 9.7", "Lauseet 9.7 ja 9.9", "Definition 3.7", "Property 3.1", "Esimerkki 12.9",
// "Table 3.1", "Luku 8.2" ja "Luvut 3.1–3.3" linkittyvät automaattisesti, kun avain löytyy (ensin lajin
// kanssa, sitten pelkkä numero). Muut jäävät tekstiksi.
import { esc } from './render-esc.js';

let byId = new Map();
export const SECTION_PREFIX = '§';

export function setRefs(refs) { byId = new Map(Object.entries(refs || {})); }
export function getRef(id) { return byId.get(id); }
export function hasRefs() { return byId.size > 0; }

// Viittaussanan kanoninen laji (taivutusmuodot ja englanninkieliset nimet).
const KINDS = [
  [/^(Laus|Theorem)/u, 'Lause'], [/^Lemm/u, 'Lemma'], [/^(Määritelm|Definition)/u, 'Määritelmä'],
  [/^(Ominaisuu|Propert)/u, 'Ominaisuus'], [/^(Esimerk|Example)/u, 'Esimerkki'], [/^(Taulukk|Table)/u, 'Taulukko'],
  [/^(Seurau|Corollar)/u, 'Seuraus'], [/^Propositi/u, 'Propositio'], [/^(Huomautu|Remark)/u, 'Huomautus'],
];
export function canonKind(word) { return KINDS.find(([re]) => re.test(word))?.[1] || null; }

const numOf = (id) => id.replace(SECTION_PREFIX, '').replace(/^\D+\s/u, '');
const numKey = (id) => numOf(id).split('.').map(Number);
const KIND_ORDER = ['Luku', 'Määritelmä', 'Lause', 'Lemma', 'Ominaisuus', 'Seuraus', 'Propositio', 'Esimerkki', 'Taulukko', 'Huomautus'];
// Kaikki viitteet numerojärjestyksessä; luku ennen saman numeron muita kohtia.
export function allRefs() {
  return [...byId.entries()].map(([id, r]) => ({ id, ...r })).sort((a, b) => {
    const [a1, a2] = numKey(a.id), [b1, b2] = numKey(b.id);
    return a1 - b1 || a2 - b2 || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind);
  });
}
export const refNumber = (id) => numOf(id);
export const refLabel = (r) => `${r.kind} ${numOf(r.id)}`;

const ITEM = '(?:Laus|Lemm|Esimerk|Määritelm|Seurau|Propositi|Huomautu|Ominaisuu|Taulukk|Theorem|Example|Definition|Propert|Corollar|Remark|Table)\\p{L}*';
const SECTION = '(?:Lu[kv]u\\p{L}*|Section|Chapter)';
const NUM = '\\d+\\.\\d+';
const SEP = '\\s*(?:,|ja|tai|–|-|and)\\s*';
export const REF_RE = new RegExp(`(?<![\\p{L}\\d])(${ITEM}|${SECTION})(\\s+)(${NUM}(?:${SEP}${NUM})*)(?![\\d.]\\d)`, 'gu');
const isSection = (word) => /^(Lu[kv]u|Section|Chapter)/u.test(word);

// Viittaussanan ja numeron avain refs-kentässä, tai null.
export function resolveRef(word, num) {
  if (isSection(word)) return byId.has(SECTION_PREFIX + num) ? SECTION_PREFIX + num : null;
  const k = canonKind(word);
  if (k && byId.has(`${k} ${num}`)) return `${k} ${num}`;
  return byId.has(num) ? num : null;
}
// Viittaukset tekstistä: [{ word, num, key }]
export function findRefs(text) {
  const out = [];
  for (const m of String(text).matchAll(REF_RE)) for (const n of m[3].match(/\d+\.\d+/g)) out.push({ word: m[1], num: n, key: resolveRef(m[1], n) });
  return out;
}

const button = (id, text) => `<button type="button" class="xref" data-ref="${esc(id)}">${esc(text)}</button>`;

// Linkittää viittaukset; muut tekstinosat muunnetaan funktiolla rest (käsitteiden linkitys tai esc).
export function linkRefs(text, rest = esc) {
  if (!byId.size) return rest(text);
  let out = '', last = 0, m;
  REF_RE.lastIndex = 0;
  while ((m = REF_RE.exec(text))) {
    const [all, word, space, nums] = m;
    const parts = nums.split(new RegExp(`(${SEP})`, 'u'));
    const keys = parts.map((p, i) => (i % 2 ? null : resolveRef(word, p)));
    if (!keys.some(Boolean)) continue;
    out += rest(text.slice(last, m.index));
    parts.forEach((p, i) => {
      if (i % 2) { out += esc(p); return; }
      const shown = i === 0 ? word + space + p : p;
      out += keys[i] ? button(keys[i], shown) : esc(shown);
    });
    last = m.index + all.length;
  }
  return out + rest(text.slice(last));
}
