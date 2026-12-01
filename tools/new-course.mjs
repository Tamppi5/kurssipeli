// Luo uuden kurssin pohjan: node tools/new-course.mjs <id> <KOODI> "<Nimi>" ["<Lähdemateriaali>"]
// Esim.  node tools/new-course.mjs ms-a0503 MS-A0503 "Todennäköisyyslaskennan peruskurssi" "Luentomoniste 2026"
// Tekee:
//   content/<id>.json      – sisältöpaketti: yksi aihe, yksi käsite ja yksi esimerkkikysymys
//   generators/<id>.js     – generaattoritiedosto, jossa yksi esimerkkigeneraattori
//   content/index.json     – lisää kurssin listaan
// Pohja läpäisee validaattorin ja testit heti, joten sisältöä voi kasvattaa askel kerrallaan.
// Katso työnkulku tiedostosta docs/UUSI-KURSSI.md.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const [id, code, title, source = ''] = process.argv.slice(2);
if (!id || !code || !title || !/^[a-z0-9-]+$/.test(id)) {
  console.error('Käyttö: node tools/new-course.mjs <id (pienet kirjaimet, esim. ms-a0503)> <KOODI> "<Nimi>" ["<Lähde>"]');
  process.exit(1);
}
const contentFile = path.join(root, 'content', `${id}.json`);
const genFile = path.join(root, 'generators', `${id}.js`);
if (existsSync(contentFile) || existsSync(genFile)) {
  console.error(`Kurssi ${id} on jo olemassa (${existsSync(contentFile) ? contentFile : genFile}).`);
  process.exit(1);
}

const pack = {
  id, title, code, source,
  topics: [{
    id: 't1', name: 'Ensimmäinen aihe', ref: 'Luku 1',
    review: {
      summary: ['Esimerkkitiivistelmä: korvaa luvun keskeisillä määritelmillä ja lauseilla, esim. $P(A\\cap B)=P(A)P(B)$ riippumattomille tapahtumille.'],
      strategies: [{ title: 'Näin ratkaiset tyypillisen tehtävän', steps: ['Ensimmäinen vaihe.', 'Toinen vaihe.'] }],
      example: { source: 'Vanha tentti tai materiaalin esimerkki', prompt: 'Mallitehtävän teksti.', steps: ['Ratkaisun ensimmäinen vaihe.', 'Toinen vaihe.'], answer: 'Vastaus.' },
    },
  }],
  exam: {
    maxPoints: 24, grades: [12, 14.4, 16.8, 19.2, 21.6],
    gradesNote: 'Oletusrajat 50/60/70/80/90 % – tarkista oikeat rajat kurssin ohjeista.',
    basis: 'oletus; päivitä vanhojen tenttien pistejakaumasta',
    weights: { t1: 24 },
  },
  glossary: {
    todennakoisyys: {
      term: 'Todennäköisyys', en: 'probability', stems: ['todennäköisyy'], topic: 't1', ref: 'Luku 1',
      def: 'Esimerkkikäsite: korvaa kurssin omilla määritelmillä. Kaavat kirjoitetaan KaTeXilla, esim. $P(A)\\in[0,1]$.',
    },
  },
  generators: ['esimerkki-murtoluku'],
  questions: [
    {
      id: 't1-01', topic: 't1', level: 1,
      prompt: 'Esimerkkikysymys: mikä on todennäköisyyden $P(A)$ mahdollinen arvoalue?',
      calcFirst: false,
      choices: [
        { t: '$[0,1]$', ok: true, why: '' },
        { t: '$[-1,1]$', ok: false, why: 'Todennäköisyys ei voi olla negatiivinen.', tag: 'misread' },
        { t: '$[0,\\infty)$', ok: false, why: 'Todennäköisyys on enintään 1.', tag: 'misread' },
        { t: '$\\{0,1\\}$', ok: false, why: 'Myös välissä olevat arvot ovat mahdollisia.', tag: 'misread' },
      ],
      explain: 'Todennäköisyys on luku väliltä $[0,1]$.',
      ref: 'Luku 1',
    },
  ],
};
writeFileSync(contentFile, JSON.stringify(pack, null, 2) + '\n');

const gen = `// ${code} ${title} – laskutehtävägeneraattorit.
// Kaavat ja merkinnät: ${source || 'kurssin materiaali'}.
// Jokainen generaattori: generate(rng, level) -> kysymys (sama muoto kuin JSON-kysymykset).
// Väärät vaihtoehdot lasketaan tyypillisistä virheistä, ja jokaisella on why-selitys.
// Lisää kysymykseen oracle-tiedot, jos tools/test-generators.mjs voi tarkistaa vastauksen toisella menetelmällä.
import { F, ONE, withRetry, buildChoices, fopt, question, fr } from './common.js';

// Esimerkki: kahden riippumattoman tapahtuman leikkauksen todennäköisyys.
const esimerkki = withRetry((rng, level) => {
  const p = F(rng.int(1, 4), 5), q = F(rng.int(1, 3), 4);
  const val = p.mul(q);
  const choices = buildChoices(rng, fopt(val), [
    fopt(p.add(q), 'Laskit todennäköisyydet yhteen. Riippumattomien tapahtumien leikkauksessa ne kerrotaan.', 'sum-not-product'),
    fopt(p.add(q).sub(val), 'Laskit yhdisteen $P(A\\\\cup B)$, et leikkausta.', 'misread'),
    fopt(ONE.sub(val), 'Laskit komplementin.', 'complement'),
    fopt(p, 'Unohdit tapahtuman $B$.', 'missing-factor'),
  ], 'prob');
  return question({
    topic: 't1', level,
    prompt: \`Tapahtumat $A$ ja $B$ ovat riippumattomia, $P(A)=\${fr(p)}$ ja $P(B)=\${fr(q)}$. Laske $P(A\\\\cap B)$.\`,
    choices,
    explain: \`Riippumattomille tapahtumille $P(A\\\\cap B)=P(A)P(B)=\${fr(val)}$.\`,
    ref: 'Luku 1', kind: 'prob',
  });
});

export const generators = [
  { id: 'esimerkki-murtoluku', topic: 't1', title: 'Esimerkki', generate: esimerkki },
];

// Virhetyyppien selitteet tilastoihin (tag -> nimi)
export const errorLabels = {
  'sum-not-product': 'Summa tulon sijaan',
  'misread': 'Väärä suure',
  'complement': 'Komplementti',
  'missing-factor': 'Tekijä unohtui',
};

export default { course: '${id}', generators, errorLabels };
`;
writeFileSync(genFile, gen);

const idxFile = path.join(root, 'content', 'index.json');
const idx = JSON.parse(readFileSync(idxFile, 'utf8'));
idx.courses.push({ id, code, title, file: `${id}.json` });
writeFileSync(idxFile, JSON.stringify(idx, null, 2) + '\n');

console.log(`Luotu kurssi ${code}:
  content/${id}.json
  generators/${id}.js
  content/index.json päivitetty

Seuraavaksi (ks. docs/UUSI-KURSSI.md):
  1. kirjoita aiheet, sanasto ja kysymykset materiaalista
  2. kirjoita generaattorit toistuville laskutehtävätyypeille
  3. node tools/validate.mjs && node tools/test-generators.mjs
  4. node tools/build-sw.mjs (luo myös kurssisivun ${id}/) ja julkaise
Kurssin osoite julkaisun jälkeen: https://tamppi5.github.io/kurssipeli/${id}/`);
