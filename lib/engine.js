// Kysymysten kokoaminen: pakka + generaattorit -> pelattavat kysymykset ja sessiot.
import { makeRng, randomSeed } from './rng.js';
import { isDue, targetLevel, ELO_START } from './learning.js';

// ---------- Kurssin lataus ----------
// Polut lasketaan tämän moduulin sijainnista, jotta peli toimii myös kurssikansiosta (esim. /ms-c2111/).
const asset = (rel) => new URL(`../${rel}`, import.meta.url);
export async function loadIndex() {
  const res = await fetch(asset('content/index.json'));
  if (!res.ok) throw new Error('content/index.json ei latautunut');
  return res.json();
}

export async function loadCourse(entry) {
  const res = await fetch(asset(`content/${entry.file}`));
  if (!res.ok) throw new Error(`${entry.file} ei latautunut`);
  const data = await res.json();
  let gens = [], errorLabels = {};
  if ((data.generators || []).length) {
    try {
      const mod = await import(`../generators/${data.id}.js`);
      const wanted = new Set(data.generators);
      gens = mod.generators.filter((g) => wanted.has(g.id));
      errorLabels = mod.errorLabels || {};
    } catch (e) {
      console.warn('Generaattoreita ei voitu ladata', e);
    }
  }
  // Vanhat 1–3-tasoiset pakat muunnetaan asteikolle 1–5 (1→1, 2→3, 3→5)
  const maxLevel = Math.max(0, ...data.questions.map((q) => q.level || 1));
  const scale3 = data.levelScale === 3 || (data.levelScale === undefined && maxLevel <= 3);
  const deck = data.questions.map((q) => ({ ...q, level: scale3 ? [0, 1, 3, 5][q.level || 1] : Math.min(5, Math.max(1, q.level || 1)) }));
  return {
    id: data.id, data, deck, gens, errorLabels,
    topics: data.topics,
    topicIndex: new Map(data.topics.map((t, i) => [t.id, i])),
    genById: new Map(gens.map((g) => [g.id, g])),
    deckById: new Map(deck.map((q) => [q.id, q])),
  };
}

// ---------- Yksittäiset kysymykset ----------
function shuffleChoices(q, rng) {
  return { ...q, choices: rng.shuffle(q.choices) };
}

export function instantiate(ctx, src, rng) {
  if (src.kind === 'deck') {
    const q = shuffleChoices(JSON.parse(JSON.stringify(src.q)), rng);
    return { key: `d:${src.q.id}`, topic: src.q.topic, level: src.q.level, q, src };
  }
  const g = ctx.genById.get(src.gen);
  const raw = g.generate(rng.fork(), src.level);
  const q = shuffleChoices({ ...raw, id: `g:${g.id}:${src.level}`, gen: g.id, level: src.level }, rng);
  return { key: `g:${g.id}:${src.level}`, topic: g.topic, level: src.level, q, src };
}

// Sama kysymys uudestaan (tason lopussa), vaihtoehdot uudessa järjestyksessä
export function again(item, rng) {
  return { ...item, q: shuffleChoices(item.q, rng), isRetry: true };
}

// ---------- Lähteet ----------
const deckFor = (ctx, cs, topic, levels) =>
  ctx.deck.filter((q) => q.topic === topic && levels.includes(q.level) && !cs.hidden.includes(q.id));
const gensFor = (ctx, topic) => ctx.gens.filter((g) => g.topic === topic);

function sourceFromKey(ctx, key) {
  if (key.startsWith('d:')) {
    const q = ctx.deckById.get(key.slice(2));
    return q ? { kind: 'deck', q } : null;
  }
  const [, gen, level] = key.split(':');
  return ctx.genById.has(gen) ? { kind: 'gen', gen, level: Number(level) } : null;
}

// count uutta kysymystä aiheesta tasolla level: noin puolet pakasta, loput generaattoreista
function mixForTopic(ctx, cs, topic, level, count, rng, usedDeck = new Set()) {
  const out = [];
  let deck = [];
  for (const spread of [[level], [level - 1, level + 1], [level - 2, level + 2], [1, 2, 3, 4, 5]]) {
    deck = deck.concat(rng.shuffle(deckFor(ctx, cs, topic, spread).filter((q) => !usedDeck.has(q.id) && !deck.includes(q))));
    if (deck.length >= count) break;
  }
  const gens = gensFor(ctx, topic);
  const nDeck = gens.length ? Math.min(deck.length, Math.ceil(count / 2)) : Math.min(deck.length, count);
  for (let i = 0; i < nDeck; i++) { out.push({ kind: 'deck', q: deck[i] }); usedDeck.add(deck[i].id); }
  let gi = 0;
  const gorder = rng.shuffle(gens);
  while (out.length < count && gorder.length) { out.push({ kind: 'gen', gen: gorder[gi % gorder.length].id, level }); gi++; }
  // ei generaattoreita eikä tarpeeksi pakkaa: toistetaan pakkaa
  let k = 0;
  while (out.length < count && deck.length) { out.push({ kind: 'deck', q: deck[k % deck.length] }); k++; }
  return out;
}

export function dueKeys(ctx, cs, now = Date.now(), { excludeTopic, topics } = {}) {
  return Object.entries(cs.srs)
    .filter(([key, r]) => isDue(r, now) && (!excludeTopic || r.topic !== excludeTopic) && (!topics || topics.includes(r.topic)) && sourceFromKey(ctx, key) && !(key.startsWith('d:') && cs.hidden.includes(key.slice(2))))
    .sort((a, b) => a[1].due - b[1].due)
    .map(([k]) => k);
}

// ---------- Sessiot ----------
export const LEVEL_SIZE = 8;
export const BOSS_SIZE = 10;

export function buildLevel(ctx, cs, topic, level, rng = makeRng(randomSeed())) {
  const due = dueKeys(ctx, cs, Date.now(), { excludeTopic: topic });
  const nReview = Math.min(due.length, Math.round(LEVEL_SIZE * 0.3));
  const reviews = due.slice(0, nReview).map((k) => sourceFromKey(ctx, k));
  const fresh = mixForTopic(ctx, cs, topic, level, LEVEL_SIZE - nReview, rng);
  const srcs = rng.shuffle(fresh);
  // kertaukset sekaan tasaisesti
  reviews.forEach((r, i) => srcs.splice(Math.min(srcs.length, 2 + i * 3), 0, r));
  return srcs.map((s) => instantiate(ctx, s, rng));
}

export function buildBoss(ctx, cs, topicIdx, rng = makeRng(randomSeed())) {
  const topics = ctx.topics.slice(0, topicIdx + 1).map((t) => t.id);
  const order = [];
  // nykyinen aihe painotetusti, muut tasaisesti
  const others = rng.shuffle(topics.slice(0, -1));
  const cur = topics[topics.length - 1];
  for (let i = 0; i < BOSS_SIZE; i++) {
    if (i % 3 === 0 || !others.length) order.push(cur);
    else order.push(others[(i - Math.ceil(i / 3)) % others.length]);
  }
  const used = new Set();
  const srcs = order.map((t) => mixForTopic(ctx, cs, t, rng.pick([3, 4, 5]), 1, rng, used)[0]).filter(Boolean);
  return rng.shuffle(srcs).map((s) => instantiate(ctx, s, rng));
}

export const DAILY_TIERS = {
  easy: { name: 'Helppo', levels: [1, 2] },
  medium: { name: 'Keskitaso', levels: [3] },
  hard: { name: 'Vaikea', levels: [4, 5] },
};
export const DAILY_SIZE = 5;

// Päivän pulma: siemen päivämäärästä, kaikille sama
export function buildDaily(ctx, date, tier) {
  const rng = makeRng(`${ctx.id}|${date}|${tier}`);
  const { levels } = DAILY_TIERS[tier];
  const deckSorted = ctx.deck.slice().sort((a, b) => (a.id < b.id ? -1 : 1));
  const usedDeck = new Set();
  const items = [];
  const topics = ctx.topics.map((t) => t.id);
  let guard = 0;
  while (items.length < DAILY_SIZE && guard++ < 200) {
    const topic = rng.pick(topics);
    const level = rng.pick(levels);
    const deck = deckSorted.filter((q) => q.topic === topic && levels.includes(q.level) && !usedDeck.has(q.id));
    const gens = gensFor(ctx, topic);
    let src = null;
    if (deck.length && (!gens.length || rng.chance(0.5))) { const q = rng.pick(deck); usedDeck.add(q.id); src = { kind: 'deck', q }; }
    else if (gens.length) src = { kind: 'gen', gen: rng.pick(gens).id, level };
    if (src) items.push(instantiate(ctx, src, rng));
  }
  return items;
}

// Haastetila: yksi kysymys kerrallaan, vaikeus luokituksen mukaan
export function nextChallenge(ctx, cs, topics, rng = makeRng(randomSeed()), recent = []) {
  const topic = rng.pick(topics);
  const R = cs.elo[topic] ?? ELO_START;
  const level = targetLevel(R, rng.next);
  const deck = deckFor(ctx, cs, topic, [level]).filter((q) => !recent.includes(`d:${q.id}`));
  const gens = gensFor(ctx, topic);
  let src;
  if (deck.length && (!gens.length || rng.chance(0.4))) src = { kind: 'deck', q: rng.pick(deck) };
  else if (gens.length) src = { kind: 'gen', gen: rng.pick(gens).id, level };
  else src = mixForTopic(ctx, cs, topic, level, 1, rng)[0];
  return instantiate(ctx, src, rng);
}

export const EXAM_SIZE = 20;
export const EXAM_SECONDS_PER_Q = 120;
export function buildExam(ctx, cs, rng = makeRng(randomSeed())) {
  const topics = ctx.topics.map((t) => t.id);
  const order = [];
  while (order.length < EXAM_SIZE) order.push(...rng.shuffle(topics));
  const used = new Set();
  const srcs = order.slice(0, EXAM_SIZE).map((t) => mixForTopic(ctx, cs, t, rng.pick([3, 3, 4, 4, 5]), 1, rng, used)[0]);
  return srcs.map((s) => instantiate(ctx, s, rng));
}

export function buildReview(ctx, cs, rng = makeRng(randomSeed()), limit = 10) {
  return dueKeys(ctx, cs).slice(0, limit).map((k) => instantiate(ctx, sourceFromKey(ctx, k), rng));
}

export function buildPractice(ctx, cs, topic, rng = makeRng(randomSeed())) {
  const due = dueKeys(ctx, cs, Date.now(), { topics: [topic] }).slice(0, 3).map((k) => sourceFromKey(ctx, k));
  const items = due.map((s) => instantiate(ctx, s, rng));
  while (items.length < LEVEL_SIZE) items.push(nextChallenge(ctx, cs, [topic], rng, items.map((i) => i.key)));
  return items;
}
