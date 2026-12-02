// Tekoälyarvioija: vertaa käyttäjän ratkaisua (kuva paperista tai kirjoitettu vastaus) kertaussivun
// mallitehtävään ja antaa tenttityyliset pisteet sekä palautteen vaiheittain. Kurssiriippumaton: kaikki
// tehtäväkohtainen tieto tulee kurssipaketin mallitehtävästä (prompt, steps, answer, checklist, points).
//
// Claude API -kutsu tehdään suoraan selaimesta käyttäjän omalla API-avaimella. Avain tallennetaan vain
// tämän laitteen localStorageen (avain KEY), ei kurssin edistymiseen eikä vietyyn JSON-tiedostoon.
// SDK (vendor/anthropic/sdk.mjs) ladataan vasta, kun arvioijaa käytetään.

import { findRefs, getRef, refNumber } from './refs.js';

const KEY = 'kurssipeli.apikey';
export const MODEL = 'claude-opus-5-5';
const PRICE_IN = 4 / 1e6, PRICE_OUT = 20 / 1e6; // $ / token (Claude Opus 5.5)
export const DEFAULT_POINTS = 6;

export function getKey() { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } }
export function hasKey() { return getKey().length > 0; }
export function setKey(k) { localStorage.setItem(KEY, k.trim()); }
export function clearKey() { localStorage.removeItem(KEY); }
export const keyHint = () => { const k = getKey(); return k ? `…${k.slice(-4)}` : ''; };

let sdkPromise = null;
const loadSdk = () => (sdkPromise ||= import('../vendor/anthropic/sdk.mjs'));

async function client() {
  const sdk = await loadSdk();
  const Anthropic = sdk.default;
  // Selainkäyttö on tarkoituksellista: avain on käyttäjän oma ja pysyy hänen laitteellaan.
  return { sdk, c: new Anthropic({ apiKey: getKey(), dangerouslyAllowBrowser: true, maxRetries: 2, timeout: 240000 }) };
}

// Tarkistaa avaimen ilman token-kuluja (mallin tietojen haku).
export async function testKey() {
  const { sdk, c } = await client();
  try { await c.models.retrieve(MODEL); } catch (e) { throw new Error(explainError(sdk, e)); }
  return true;
}

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['readable', 'points', 'criteria', 'summary', 'next_step'],
  properties: {
    readable: { type: 'boolean' },
    points: { type: 'number' },
    criteria: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['criterion', 'status', 'comment'],
        properties: {
          criterion: { type: 'string' },
          status: { type: 'string', enum: ['ok', 'partial', 'missing', 'wrong'] },
          comment: { type: 'string' },
        },
      },
    },
    summary: { type: 'string' },
    next_step: { type: 'string' },
  },
};

// Arviointiohje: sama sekä API-arvioijalle että Claude-sovellukseen kopioitavalle pyynnölle.
function rules(course) {
  return [
    `Olet yliopistokurssin ${course.code} ${course.title} tentin tarkastaja. Arvioit opiskelijan ratkaisun yhteen tenttitehtävään.`,
    'Tentin säännöt: välivaiheet pitää esittää ja vastaukset perustella; pelkkä oikea lopputulos ilman perusteluja on 0 pistettä.',
    'Saat tehtävän, mallivastauksen vaiheet ja maksimipisteet. Mallivastaus on vain yksi oikea ratkaisu: hyväksy myös muu matemaattisesti pätevä tapa, jos se on perusteltu.',
    'Toimi näin: (1) lue opiskelijan ratkaisu huolellisesti, myös käsiala ja kaavat kuvasta; (2) muodosta mallivastauksesta 3–8 arviointikohtaa (yhdistä triviaalit vaiheet); (3) arvioi jokainen kohta: ok, partial (osittain oikein tai perustelu puutteellinen), missing (puuttuu) tai wrong (virheellinen); (4) anna pisteet välillä 0–maksimi puolen pisteen tarkkuudella, oikeassa suhteessa kohtiin. Ole tiukka mutta reilu, kuten tentissä.',
  ];
}
const STYLE = 'Kirjoita kommentit suomeksi, lyhyesti ja konkreettisesti: mitä opiskelija teki oikein, mitä puuttui tai meni väärin. Kirjoita matematiikka LaTeXina dollarimerkkien väliin (esim. $\\rho(k)=\\phi^k$) ja desimaalit pilkulla (0{,}5).';

function systemPrompt(course) {
  return [
    ...rules(course),
    'Jos ratkaisu ei ole luettavissa tai se ei liity tehtävään, aseta readable=false ja points=0 ja kerro syy kentässä summary.',
    `${STYLE} Kentässä next_step kerro yksi tärkein asia, jota harjoitella seuraavaksi.`,
  ].join('\n');
}

function taskText(example, max, mode) {
  const lines = [
    `TEHTÄVÄ${example.source ? ` (${example.source})` : ''}:`,
    example.prompt,
    '',
    example.checklist ? 'MALLIVASTAUKSEN SISÄLTÖ (asiat, jotka hyvässä vastauksessa mainitaan):' : 'MALLIVASTAUKSEN VAIHEET:',
    ...example.steps.map((s, i) => `${i + 1}. ${s}`),
    '',
    example.answer ? `${example.checklist ? 'TIIVISTELMÄ' : 'LOPPUTULOS'}: ${example.answer}` : '',
    `MAKSIMIPISTEET: ${max}`,
    '',
    mode === 'image' ? 'Opiskelijan ratkaisu on yllä olevassa kuvassa (tai kuvissa).'
      : mode === 'chat' ? 'Opiskelijan ratkaisu on tämän viestin liitteenä kuvana (tai kuvina) tai kirjoitettuna tämän viestin perässä. Jos kumpaakaan ei ole, pyydä ratkaisua äläkä vielä arvioi.'
      : 'Opiskelijan vastaus on alla.',
  ];
  return lines.join('\n');
}

// Valmis arviointipyyntö Claude-sovellukseen (tilauksen kautta, ilman API-avainta). Käyttäjä liittää
// tekstin keskusteluun ja lisää kuvan ratkaisustaan.
export function chatPrompt(course, example) {
  const max = example.points || DEFAULT_POINTS;
  return [
    ...rules(course),
    `${STYLE} Älä näytä mallivastausta kokonaan, vaan kerro vain mitä ratkaisusta puuttui.`,
    'Vastaa tässä muodossa:',
    `**Pisteet: X / ${max} p**`,
    'Arviointikohdat listana, jokaisen alussa ✓ (ok), ◐ (osittain), ○ (puuttuu) tai ✗ (väärin) ja lyhyt perustelu.',
    'Yhteenveto yhdellä tai kahdella virkkeellä.',
    'Seuraavaksi: yksi tärkein asia, jota harjoitella.',
    'Jos ratkaisu ei ole luettavissa, sano se ja pyydä uusi kuva.',
    '',
    taskText(example, max, 'chat'),
  ].join('\n');
}

// Selityspyyntö Claude-sovellukseen väärän vastauksen jälkeen: kysymys, kaikki vaihtoehdot, valittu
// vaihtoehto, oikea vastaus, pelin selitys ja viitatut kirjan kohdat (laji, numero, sivu, sisältö).
export function explainPrompt(course, q, chosen) {
  const letters = 'ABCDEFGHIJ';
  const correct = q.choices.find((c) => c.ok);
  const L = (c) => letters[q.choices.indexOf(c)];
  const texts = [q.ref, q.explain, ...q.choices.map((c) => c.why)].filter(Boolean).join('\n');
  const keys = [...new Set(findRefs(texts).map((r) => r.key).filter(Boolean))];
  const refLines = keys.map((k) => {
    const r = getRef(k);
    const head = `${r.kind} ${refNumber(k)}${r.en ? ` (${r.en})` : ''}${r.title ? `: ${r.title}` : ''}${r.page ? `, s. ${r.page}` : ''}`;
    return `- ${head}${r.text ? `\n  ${r.text}` : ''}`;
  });
  return [
    `Opiskelen kurssia ${course.code} ${course.title}${course.source ? ` (kurssikirja: ${course.source})` : ''}. Vastasin harjoituskysymykseen väärin enkä ymmärrä vielä miksi.`,
    'Selitä suomeksi, rauhallisesti ja vaihe vaiheelta: (1) mikä ajatusvirhe valitsemaani vaihtoehtoon todennäköisesti johti, (2) miten oikeaan vastaukseen päädytään, (3) miten kirjan kohta liittyy tähän. Anna lopuksi yksi samantyyppinen lyhyt harjoitustehtävä ilman vastausta, jotta voin kokeilla ymmärränkö. Kirjoita matematiikka LaTeXina ja desimaalit pilkulla. Vastaan sen jälkeen jatkokysymyksillä.',
    '',
    'KYSYMYS:',
    q.prompt,
    ...(q.diagram || q.plot ? ['(Kysymykseen liittyy pelissä kuva tai kuvaaja, joka ei ole tässä mukana.)'] : []),
    '',
    'VAIHTOEHDOT:',
    ...q.choices.map((c) => `${L(c)}) ${c.t}`),
    '',
    chosen ? `VALITSIN: ${L(chosen)}) ${chosen.t}` : 'JÄTIN VASTAAMATTA.',
    ...(chosen?.why ? [`Pelin palaute valinnastani: ${chosen.why}`] : []),
    `OIKEA VASTAUS: ${L(correct)}) ${correct.t}`,
    `Pelin selitys: ${q.explain}`,
    ...(q.ref ? [`Lähde: ${q.ref}`] : []),
    ...(refLines.length ? ['', 'KIRJAN KOHDAT:', ...refLines] : []),
  ].join('\n');
}

// Pienentää kuvan (pisin sivu enintään 1568 px) ja palauttaa JPEG:n base64-merkkijonona.
export async function imageToBase64(file, maxSide = 1568) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  g.drawImage(bmp, 0, 0, w, h);
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.85));
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

// Arvioi ratkaisun. input: { images: [base64 JPEG, ...] } tai { text: '...' }.
// Palauttaa { readable, points, max, criteria, summary, next_step, model, cost }.
export async function grade(course, example, input) {
  const max = example.points || DEFAULT_POINTS;
  const mode = input.images?.length ? 'image' : 'text';
  const content = [];
  if (mode === 'image') for (const data of input.images) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } });
  content.push({ type: 'text', text: taskText(example, max, mode) });
  if (mode === 'text') content.push({ type: 'text', text: `OPISKELIJAN VASTAUS:\n${input.text}` });

  const { sdk, c } = await client();
  let res;
  try {
    res = await c.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      thinking: { type: 'adaptive' },
      output_config: { effort: 'high', format: { type: 'json_schema', schema: SCHEMA } },
      system: systemPrompt(course),
      messages: [{ role: 'user', content }],
    });
  } catch (e) {
    throw new Error(explainError(sdk, e));
  }
  if (res.stop_reason === 'refusal') throw new Error('Malli kieltäytyi arvioimasta tätä vastausta. Kokeile kirjoittaa vastaus tekstinä.');
  if (res.stop_reason === 'max_tokens') throw new Error('Arvio katkesi kesken (liian pitkä vastaus). Yritä uudelleen.');
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  let out;
  try { out = JSON.parse(text); } catch { throw new Error('Arviota ei voitu lukea. Yritä uudelleen.'); }
  const points = Math.max(0, Math.min(max, Math.round((Number(out.points) || 0) * 2) / 2));
  const u = res.usage || {};
  const cost = (u.input_tokens || 0) * PRICE_IN + ((u.cache_creation_input_tokens || 0) * 1.25 + (u.cache_read_input_tokens || 0) * 0.1) * PRICE_IN + (u.output_tokens || 0) * PRICE_OUT;
  return { ...out, points: out.readable === false ? 0 : points, max, model: res.model, cost };
}

function explainError(sdk, e) {
  if (e instanceof sdk.AuthenticationError) return 'API-avain ei kelpaa. Tarkista avain Asetuksissa.';
  if (e instanceof sdk.PermissionDeniedError) return 'Avaimella ei ole oikeutta tähän malliin tai tiliin.';
  if (e instanceof sdk.RateLimitError) return 'Liikaa pyyntöjä tai tilin saldo/raja täynnä. Odota hetki tai tarkista Anthropic Consolesta.';
  if (e instanceof sdk.BadRequestError) return `Pyyntö hylättiin: ${e.message}`;
  if (e instanceof sdk.APIConnectionError) return 'Ei yhteyttä Claude API:in. Tarkista verkkoyhteys.';
  if (e instanceof sdk.APIError) return `Claude API -virhe (${e.status ?? '?'}): ${e.message}`;
  return e?.message || String(e);
}
