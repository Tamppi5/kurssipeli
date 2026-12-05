// Sisältöpakettien validaattori: node tools/validate.mjs
// Tarkistaa jokaisesta content/index.json:n kurssista:
//  - täsmälleen yksi oikea vaihtoehto ja vähintään kaksi vaihtoehtoa
//  - ei päällekkäisiä vaihtoehtoja
//  - $-merkkejä parillinen määrä ja KaTeX jäsentää jokaisen kaavan
//  - viittaukset aiheisiin ovat olemassa, id:t yksikäsitteisiä, level 1–5
//  - väärillä vaihtoehdoilla on selitys (why), oikealla perustelu (explain) ja viite (ref)
//  - kaavio- ja kuvaajakenttien rakenne
//  - generaattorit on rekisteröity generators/<kurssi>.js -tiedostossa
//  - lähdeviittaukset (refs): rakenne, ja mitkä tekstien viittaukset ("Lause 9.7") jäävät ilman tiivistelmää
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import katex from '../vendor/katex/katex.mjs';
import { splitMath, dollarCount, KATEX_OPTIONS } from '../lib/mathtext.js';
import { setGlossary, linkTerms } from '../lib/glossary.js';
import { setRefs, linkRefs, findRefs, canonKind, SECTION_PREFIX } from '../lib/refs.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const errors = [];
const warnings = [];
const err = (m) => errors.push(m);

function checkText(text, where) {
  if (typeof text !== 'string') return;
  if (dollarCount(text) % 2) { err(`${where}: pariton määrä $-merkkejä`); return; }
  for (const seg of splitMath(text)) {
    if (seg.type === 'text') continue;
    try { katex.renderToString(seg.value, { ...KATEX_OPTIONS, displayMode: seg.type === 'display' }); }
    catch (e) { err(`${where}: KaTeX ei jäsennä: ${e.message}`); }
    if (/\d\.\d/.test(seg.value)) warnings.push(`${where}: desimaalipiste kaavassa (käytä 0{,}5): ${seg.value.slice(0, 40)}`);
  }
}

const index = JSON.parse(readFileSync(path.join(root, 'content/index.json'), 'utf8'));
let qTotal = 0;
for (const c of index.courses) {
  const file = path.join(root, 'content', c.file);
  if (!existsSync(file)) { err(`${c.id}: tiedostoa ${c.file} ei ole`); continue; }
  let course;
  try { course = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { err(`${c.file}: virheellinen JSON: ${e.message}`); continue; }
  if (course.id !== c.id) err(`${c.file}: id ${course.id} ≠ index.json ${c.id}`);
  const topics = new Set((course.topics || []).map((t) => t.id));
  if (!topics.size) err(`${c.id}: ei aiheita`);
  const ids = new Set();
  for (const q of course.questions || []) {
    qTotal++;
    const w = `${c.id}/${q.id}`;
    if (!q.id) err(`${c.id}: kysymykseltä puuttuu id`);
    if (ids.has(q.id)) err(`${w}: id esiintyy kahdesti`);
    ids.add(q.id);
    if (!topics.has(q.topic)) err(`${w}: aihetta ${q.topic} ei ole`);
    if (!(Number.isInteger(q.level) && q.level >= 1 && q.level <= 5)) err(`${w}: level ${q.level} ei ole 1–5`);
    if (!Array.isArray(q.choices) || q.choices.length < 2) { err(`${w}: vaihtoehtoja liian vähän`); continue; }
    if (q.choices.length !== 4) warnings.push(`${w}: vaihtoehtoja ${q.choices.length} (suositus 4)`);
    const ok = q.choices.filter((x) => x.ok === true).length;
    if (ok !== 1) err(`${w}: oikeita vaihtoehtoja ${ok}`);
    const norm = q.choices.map((x) => String(x.t).replace(/\s+/g, ' ').trim());
    if (new Set(norm).size !== norm.length) err(`${w}: päällekkäisiä vaihtoehtoja`);
    q.choices.forEach((x, i) => {
      if (!x.t) err(`${w}: vaihtoehto ${i + 1} tyhjä`);
      if (!x.ok && !(x.why && x.why.trim())) err(`${w}: väärältä vaihtoehdolta ${i + 1} puuttuu why`);
      checkText(x.t, `${w} vaihtoehto ${i + 1}`);
      checkText(x.why, `${w} why ${i + 1}`);
    });
    if (!q.prompt) err(`${w}: prompt puuttuu`);
    if (!q.explain) err(`${w}: explain puuttuu`);
    if (!q.ref) warnings.push(`${w}: ref puuttuu`);
    checkText(q.prompt, `${w} prompt`);
    checkText(q.explain, `${w} explain`);
    checkText(q.ref, `${w} ref`);
    if (q.diagram) {
      const d = q.diagram;
      if (!['circle', 'line'].includes(d.layout)) err(`${w}: diagram.layout ${d.layout}`);
      const nodes = new Set(d.nodes || []);
      if (!nodes.size) err(`${w}: diagram ilman solmuja`);
      for (const e of d.edges || []) {
        if (!Array.isArray(e) || e.length < 2) { err(`${w}: virheellinen kaari`); continue; }
        if (!nodes.has(e[0]) || !nodes.has(e[1])) err(`${w}: kaaren solmua ${e[0]}→${e[1]} ei ole`);
      }
    }
    if (q.plot) {
      for (const p of Array.isArray(q.plot) ? q.plot : [q.plot]) {
        if (!['acf', 'pacf', 'series', 'timeline', 'spins'].includes(p.type)) err(`${w}: plot.type ${p.type}`);
        if (p.type === 'spins' && !(Array.isArray(p.grid) && p.grid.every((r) => r.every((v) => v === 1 || v === -1)))) err(`${w}: plot.grid`);
        if (p.type !== 'timeline' && p.type !== 'spins' &&!(Array.isArray(p.values) && p.values.every(Number.isFinite))) err(`${w}: plot.values`);
      }
    }
  }
  // käsitesanasto (glossary)
  const gl = course.glossary || {};
  const glIds = Object.keys(gl);
  for (const [id, e] of Object.entries(gl)) {
    const w = `${c.id}/glossary/${id}`;
    if (!/^[\w-]+$/.test(id)) err(`${w}: tunnisteessa saa olla vain kirjaimia, numeroita, _ ja -`);
    if (!e.term || !e.def) err(`${w}: term ja def ovat pakollisia`);
    if (e.stems !== undefined && !(Array.isArray(e.stems) && e.stems.every((s) => typeof s === 'string' && s.trim().length >= 3))) err(`${w}: stems on taulukko vähintään 3 merkin vartaloita`);
    if (e.topic && !topics.has(e.topic)) err(`${w}: aihetta ${e.topic} ei ole`);
    checkText(e.def, `${w} def`);
    checkText(e.ref, `${w} ref`);
  }
  setGlossary(gl);
  const used = new Map(glIds.map((id) => [id, 0]));
  for (const q of course.questions || []) {
    for (const t of [q.prompt, q.explain, ...(q.choices || []).map((x) => x.why)]) {
      for (const m of String(t || '').matchAll(/\[\[([\w-]+)(?:\|[^\]]+)?\]\]/g)) if (!gl[m[1]]) err(`${c.id}/${q.id}: käsitettä [[${m[1]}]] ei ole sanastossa`);
      for (const seg of splitMath(String(t || ''))) {
        if (seg.type !== 'text') continue;
        for (const m of linkTerms(seg.value, new Set()).matchAll(/data-term="([\w-]+)"/g)) used.set(m[1], (used.get(m[1]) || 0) + 1);
      }
    }
  }
  const unused = [...used].filter(([, n]) => n === 0).map(([id]) => id);
  if (unused.length) warnings.push(`${c.id}: ${unused.length} käsitettä ei linkity pakan teksteissä (näkyvät silti Käsitteet-listassa): ${unused.join(', ')}`);

  // lähdeviittaukset (refs)
  if (course.refs) {
    for (const [id, r] of Object.entries(course.refs)) {
      const w = `${c.id}/refs/${id}`;
      const km = id.match(new RegExp(`^(?:${SECTION_PREFIX}|(\\p{L}+) )?\\d+\\.\\d+$`, 'u'));
      if (!km) err(`${w}: avain on muotoa "9.7", "Määritelmä 3.7" tai "${SECTION_PREFIX}8.2"`);
      else if (km[1] && (canonKind(km[1]) !== km[1] || km[1] !== r.kind)) err(`${w}: avaimen laji pitää olla kanoninen (Lause, Määritelmä, Ominaisuus, Esimerkki, Taulukko …) ja sama kuin kind`);
      if (!r.kind || !r.title) err(`${w}: kind ja title ovat pakollisia`);
      if (id.startsWith(SECTION_PREFIX) !== (r.kind === 'Luku')) err(`${w}: luvun avain alkaa merkillä ${SECTION_PREFIX} ja kind on "Luku"`);
      if (r.page !== undefined && !(Number.isInteger(r.page) && r.page > 0)) err(`${w}: page on positiivinen kokonaisluku`);
      if (r.topic && !topics.has(r.topic)) err(`${w}: aihetta ${r.topic} ei ole`);
      checkText(r.text, `${w} text`);
    }
    setRefs(course.refs);
    const texts = [];
    for (const q of course.questions || []) texts.push(q.prompt, q.explain, q.ref, ...(q.choices || []).map((x) => x.why));
    for (const e of Object.values(gl)) texts.push(e.def, e.ref);
    for (const t of course.topics || []) {
      const rv = t.review || {};
      texts.push(...(rv.summary || []), ...(rv.strategies || []).flatMap((x) => x.steps || []));
      for (const ex of rv.examples || (rv.example ? [rv.example] : [])) texts.push(ex.prompt, ex.answer, ...(ex.steps || []));
    }
    for (const ex of course.mockExams?.exams || []) for (const t of ex.tasks || []) texts.push(t.prompt, t.answer, ...(t.steps || []), (t.refs || []).join(', '));
    const gsrc = path.join(root, 'generators', `${c.id}.js`);
    if (existsSync(gsrc)) texts.push(readFileSync(gsrc, 'utf8'));
    const missing = new Set();
    for (const t of texts) {
      for (const seg of splitMath(String(t || ''))) {
        if (seg.type !== 'text') continue;
        for (const r of findRefs(seg.value)) if (!r.key) missing.add(`${r.word} ${r.num}`);
      }
    }
    if (missing.size) warnings.push(`${c.id}: ${missing.size} viittausta ilman refs-tiivistelmää (näkyvät tekstinä): ${[...missing].join(', ')}`);
    // varmistus: linkitys tuottaa painikkeen
    const k0 = Object.keys(course.refs).find((k) => !k.startsWith(SECTION_PREFIX));
    if (k0 && !linkRefs(/\s/.test(k0) ? k0 : `Lause ${k0}`).includes('data-ref')) err(`${c.id}: viittausten linkitys ei toimi`);
  }

  // tentin rakenne (tenttiennuste)
  if (course.exam) {
    const ex = course.exam;
    const w = `${c.id}/exam`;
    if (!(ex.maxPoints > 0)) err(`${w}: maxPoints puuttuu`);
    if (!(Array.isArray(ex.grades) && ex.grades.length === 5 && ex.grades.every((g, i) => g > 0 && g <= ex.maxPoints && (!i || g > ex.grades[i - 1])))) err(`${w}: grades = 5 kasvavaa alarajaa väliltä (0, maxPoints]`);
    const ws = Object.entries(ex.weights || {});
    ws.forEach(([t, v]) => { if (!topics.has(t)) err(`${w}: painon aihetta ${t} ei ole`); if (!(v >= 0)) err(`${w}: paino ${t} = ${v}`); });
    const sum = ws.reduce((s, [, v]) => s + v, 0);
    if (ex.date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(ex.date)) err(`${w}: date on muotoa VVVV-KK-PP`);
    if (Math.abs(sum - ex.maxPoints) > 0.01) err(`${w}: painojen summa ${sum} ≠ maxPoints ${ex.maxPoints}`);
  } else warnings.push(`${c.id}: exam-kenttä puuttuu, joten tenttiennustetta ei näytetä`);

  // kertaussivut
  for (const t of course.topics || []) {
    if (!t.review) { warnings.push(`${c.id}/${t.id}: kertaussivu (review) puuttuu`); continue; }
    const rv = t.review, w = `${c.id}/${t.id}/review`;
    if (!Array.isArray(rv.summary) || !rv.summary.length) err(`${w}: summary puuttuu`);
    (rv.summary || []).forEach((s, i) => checkText(s, `${w} summary ${i + 1}`));
    (rv.strategies || []).forEach((s, i) => {
      if (!s.title || !Array.isArray(s.steps) || !s.steps.length) err(`${w}: strategia ${i + 1} vaatii title ja steps`);
      checkText(s.title, `${w} strategia ${i + 1}`);
      (s.steps || []).forEach((x, j) => checkText(x, `${w} strategia ${i + 1} vaihe ${j + 1}`));
    });
    if (rv.example && rv.examples) err(`${w}: käytä joko example tai examples, ei molempia`);
    (rv.examples || (rv.example ? [rv.example] : [])).forEach((ex, k) => {
      if (!ex.prompt || !Array.isArray(ex.steps) || !ex.steps.length) err(`${w}: mallitehtävä ${k + 1} vaatii prompt ja steps`);
      if (ex.points !== undefined && !(ex.points > 0)) err(`${w}: mallitehtävän ${k + 1} points on positiivinen luku`);
      [ex.title, ex.prompt, ex.answer, ...(ex.steps || [])].forEach((x, j) => checkText(x, `${w} mallitehtävä ${k + 1} osa ${j}`));
    });
  }

  // harjoitustentit
  if (course.mockExams) {
    const M = course.mockExams, w0 = `${c.id}/mockExams`;
    if (!Array.isArray(M.exams) || !M.exams.length) err(`${w0}: exams-taulukko puuttuu`);
    checkText(M.intro, `${w0} intro`);
    const ids = new Set();
    (M.exams || []).forEach((ex, e) => {
      const w = `${w0}/${ex.id || e + 1}`;
      if (!ex.id || !/^[\w-]+$/.test(ex.id) || ids.has(ex.id)) err(`${w}: id puuttuu, on virheellinen tai toistuu`);
      ids.add(ex.id);
      if (!ex.title || !Array.isArray(ex.tasks) || !ex.tasks.length) err(`${w}: title ja tasks ovat pakollisia`);
      const sum = (ex.tasks || []).reduce((s, t) => s + (t.points || 6), 0);
      if (course.exam?.maxPoints && Math.abs(sum - course.exam.maxPoints) > 0.01) warnings.push(`${w}: tehtävien pisteet ${sum} ≠ tentin maxPoints ${course.exam.maxPoints}`);
      (ex.tasks || []).forEach((t, k) => {
        const wt = `${w} tehtävä ${k + 1}`;
        if (!t.prompt || !Array.isArray(t.steps) || !t.steps.length) err(`${wt}: prompt ja steps ovat pakollisia`);
        if (!Array.isArray(t.topics) || !t.topics.length) err(`${wt}: topics (vähintään yksi aihe) on pakollinen`);
        (t.topics || []).forEach((id) => { if (!topics.has(id)) err(`${wt}: aihetta ${id} ei ole`); });
        if (t.points !== undefined && !(t.points > 0)) err(`${wt}: points on positiivinen luku`);
        (t.refs || []).forEach((r) => { if (course.refs && !course.refs[r]) err(`${wt}: viitettä ${r} ei ole refs-kentässä`); });
        [t.title, t.prompt, t.answer, ...(t.steps || [])].forEach((x, j) => checkText(x, `${wt} osa ${j}`));
      });
    });
  }

  // generaattorit
  const gfile = path.join(root, 'generators', `${c.id}.js`);
  if ((course.generators || []).length) {
    if (!existsSync(gfile)) err(`${c.id}: generaattoritiedosto puuttuu`);
    else {
      const mod = await import(pathToFileURL(gfile).href);
      const reg = new Map(mod.generators.map((g) => [g.id, g]));
      for (const id of course.generators) {
        if (!reg.has(id)) err(`${c.id}: generaattoria ${id} ei ole rekisteröity`);
        else if (!topics.has(reg.get(id).topic)) err(`${c.id}: generaattorin ${id} aihe ${reg.get(id).topic} puuttuu`);
      }
    }
  }
  const perTopic = {};
  (course.questions || []).forEach((q) => { perTopic[q.topic] = (perTopic[q.topic] || 0) + 1; });
  console.log(`${c.code} ${course.title}: ${(course.questions || []).length} kysymystä, ${(course.generators || []).length} generaattoria, ${glIds.length} käsitettä, aiheittain ${Object.entries(perTopic).map(([k, v]) => `${k}:${v}`).join(' ')}`);
}

warnings.forEach((w) => console.warn('  ! ' + w));
if (errors.length) {
  errors.forEach((e) => console.error('  ✗ ' + e));
  console.error(`\nValidointi epäonnistui: ${errors.length} virhettä.`);
  process.exit(1);
}
console.log(`\nKaikki pakat kunnossa (${qTotal} kysymystä).`);
