// Kurssipeli – sovelluksen näkymät ja pelisilmukka.
import { md, esc } from './lib/render.js';
import { renderDiagram } from './lib/diagram.js';
import { renderPlot } from './lib/plot.js';
import * as store from './lib/store.js';
import * as L from './lib/learning.js';
import * as E from './lib/engine.js';
import { makeRng, randomSeed } from './lib/rng.js';
import { setGlossary, getTerm, allTerms, hasGlossary } from './lib/glossary.js';
import { setRefs, getRef, allRefs, hasRefs, refLabel, refNumber } from './lib/refs.js';
import * as FC from './lib/forecast.js';
import * as AI from './lib/grader.js';
import { renderForecastChart } from './lib/forecast-chart.js';

const $app = document.getElementById('app');
let index = null;      // content/index.json
let ctx = null;        // ladattu kurssi
let session = null;    // käynnissä oleva pelikerta
let lastResult = null; // viimeisin tulos
let examTimer = null;

const VERDICT_OK = ['Oikein!', 'Juuri niin.', 'Täsmälleen.', 'Hienoa!', 'Kyllä vain.', 'Napakymppi.', 'Aivan oikein.'];
const VERDICT_BAD = ['Ei aivan.', 'Melkein.', 'Ei tällä kertaa.', 'Hups.', 'Väärin.', 'Ansa laukesi.'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// ---------- apurit ----------
const cs = () => store.course(ctx.id);
// Kurssisivu (<id>/index.html) kertoo kurssin attribuutilla <html data-course="...">; etusivulla sitä ei ole.
const COURSE = document.documentElement.dataset.course || null;
const ROOT_URL = new URL('./', import.meta.url).href;
const settings = () => store.load().settings;
const topicName = (id) => ctx.topics.find((t) => t.id === id)?.name || id;
const levelKey = (topicId, n) => `${topicId}:${n}`;
const LEVEL_SLOTS = [1, 2, 3, 4, 5, 'boss'];

function vibrate(ok) {
  if (!settings().vibrate || !navigator.vibrate) return;
  try { navigator.vibrate(ok ? 25 : [35, 50, 35]); } catch { /* ei tukea */ }
}
function go(route) {
  if (location.hash === `#/${route}`) render();
  else location.hash = `#/${route}`;
}
function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('show'), 10);
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, 2600);
}
function download(name, text) {
  const blob = new Blob([text], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
const starsHtml = (n, max = 3) => `<span class="stars" aria-label="${n}/${max} tähteä">${Array.from({ length: max }, (_, i) => `<span class="star ${i < n ? 'on' : ''}">★</span>`).join('')}</span>`;
const pct = (x) => `${Math.round(100 * x)} %`;

// ---------- eteneminen ----------
function slotOrder() {
  const list = [];
  ctx.topics.forEach((t, ti) => LEVEL_SLOTS.forEach((n) => list.push({ topic: t.id, ti, n })));
  return list;
}
function starsOf(topicId, n) { return cs().levels[levelKey(topicId, n)]?.stars || 0; }
function isUnlocked(ti, n) {
  if (settings().unlockAll) return true;
  const order = slotOrder();
  const k = order.findIndex((s) => s.ti === ti && s.n === n);
  if (k <= 0) return true;
  const prev = order[k - 1];
  return starsOf(prev.topic, prev.n) >= 2;
}
function continueTarget() {
  const order = slotOrder();
  return order.find((s) => isUnlocked(s.ti, s.n) && starsOf(s.topic, s.n) < 2)
    || order.find((s) => starsOf(s.topic, s.n) < 3)
    || order[order.length - 1];
}
const slotLabel = (s) => (s.n === 'boss' ? `${topicName(s.topic)} · loppuvastus` : `${topicName(s.topic)} · taso ${s.n}`);

// ---------- kirjaus ----------
function record(item, correct, choice) {
  const c = cs();
  const rec = L.srsUpdate(c.srs[item.key], correct);
  rec.topic = item.topic;
  c.srs[item.key] = rec;
  c.elo[item.topic] = L.eloUpdate(c.elo[item.topic], item.level, correct);
  const ts = c.topicStats[item.topic] || (c.topicStats[item.topic] = { n: 0, right: 0 });
  ts.n++; if (correct) ts.right++;
  if (!correct && choice) {
    const tag = choice.tag || `q:${item.key}`;
    const e = c.errors[tag] || (c.errors[tag] = { n: 0, label: ctx.errorLabels[tag] || '' });
    e.n++;
    if (!e.label) e.label = (choice.why || '').split(/(?<=[.:])\s/)[0].slice(0, 90);
  }
  store.logAnswer(correct);
  FC.recordHistory(ctx, c, examCfg(), store.today());
  store.save();
}
const examCfg = () => FC.examConfig(ctx.data, cs().gradeOverride);
// Tenttipäivä: käyttäjän oma valinta, muuten kurssipaketin exam.date.
const examDateOf = (c) => c.examDate || ctx.data.exam?.date || null;

// Mallitehtävän itsearvio (kertaussivu): lasketaan yhtenä tenttitason (taso 5, ei vaihtoehtoja)
// vastauksena aiheeseen. score 1 = osasin, 0,5 = osittain, 0 = en osannut. Aiheella voi olla useita
// mallitehtäviä (review.examples); jokaisella on oma merkintänsä avaimella "<aihe>" (1. tehtävä) tai
// "<aihe>:<n>". Saman päivän uusi merkintä korvaa edellisen: sen vaikutus perutaan ensin, joten
// napin painelu ei kerrytä pisteitä.
const SELF_LEVEL = 5;
const SELF_LABEL = { 1: 'osasit', 0.5: 'osasit osittain', 0: 'et vielä osannut' };
const selfLabel = (sc) => (sc.ai ? `pisteet ${fmt1(sc.ai.points)}/${sc.ai.max} p` : SELF_LABEL[sc.score] ?? `${Math.round(sc.score * 100)} %`);
const selfKey = (topic, idx) => (idx ? `${topic}:${idx}` : topic);
function recordSelfCheck(topic, idx, score, ai = null) {
  const c = cs();
  const day = store.today();
  const key = selfKey(topic, idx);
  const srsKey = `x:${key}`;
  const prev = c.selfChecks[key];
  const sameDay = prev && prev.day === day;
  const cfg = examCfg();
  const ts = c.topicStats[topic] || (c.topicStats[topic] = { n: 0, right: 0 });
  if (sameDay) {
    if (prev.delta !== undefined) c.elo[topic] = (c.elo[topic] ?? L.ELO_START) - prev.delta;
    else if (prev.before) c.elo[topic] = prev.before.elo ?? L.ELO_START; // vanha tallennusmuoto
    const sb = prev.srsBefore !== undefined ? prev.srsBefore : prev.before?.srs;
    if (sb) c.srs[srsKey] = sb; else delete c.srs[srsKey];
    ts.n = Math.max(0, ts.n - 1); if (prev.score >= 1) ts.right = Math.max(0, ts.right - 1);
    prev.log.pop();
  }
  const ptsBefore = sameDay ? prev.ptsBefore : (cfg ? FC.estimate(ctx, c, cfg).pts : null);
  const srsBefore = c.srs[srsKey] ? structuredClone(c.srs[srsKey]) : null;
  const rec = L.srsUpdate(c.srs[srsKey], score >= 1);
  rec.topic = topic;
  c.srs[srsKey] = rec;
  const eloFrom = c.elo[topic] ?? L.ELO_START;
  c.elo[topic] = L.eloUpdate(eloFrom, SELF_LEVEL, score);
  ts.n++; if (score >= 1) ts.right++;
  const log = prev?.log || [];
  log.push({ day, score });
  c.selfChecks[key] = { topic, day, score, eloFrom, delta: c.elo[topic] - eloFrom, srsBefore, log, ptsBefore, ...(ai ? { ai } : {}) };
  if (!sameDay) store.logAnswer(score >= 1);
  FC.recordHistory(ctx, c, cfg, day);
  store.save();
}
function selfCheckMsg(topic, idx) {
  const c = cs();
  const sc = c.selfChecks[selfKey(topic, idx)];
  if (!sc) return 'Merkintä lasketaan tenttitason tehtävänä aiheen osaamiseen ja tenttiennusteeseen.';
  const when = sc.day === store.today() ? 'Tänään' : sc.day.split('-').reverse().map(Number).slice(0, 2).join('.') + '.';
  const R0 = sc.eloFrom ?? sc.before?.elo ?? L.ELO_START;
  const R1 = sc.delta !== undefined ? R0 + sc.delta : (c.elo[topic] ?? L.ELO_START);
  const cfg = examCfg();
  let fc = '';
  if (cfg && sc.day === store.today() && sc.ptsBefore != null) {
    const now = FC.estimate(ctx, c, cfg).pts;
    fc = ` Tenttiennuste ${fmt1(sc.ptsBefore)} → <b>${fmt1(now)} p</b>.`;
  }
  return `${when} merkitty: ${selfLabel(sc)}. Aiheen luokitus ${R0} → <b>${R1}</b>.${fc}${sc.log.length > 1 ? ` Merkintöjä yhteensä ${sc.log.length}.` : ''}`;
}

// ---------- sessiot ----------
function startSession(opts) {
  clearInterval(examTimer);
  session = {
    mode: opts.mode, title: opts.title, slot: opts.slot, tier: opts.tier, date: opts.date, topics: opts.topics,
    queue: opts.items, i: 0, results: [], state: 'question', revealed: false, chosen: null,
    retryable: ['level', 'boss', 'practice', 'review', 'retry'].includes(opts.mode),
    rng: makeRng(randomSeed()), eloStart: opts.eloStart,
    exam: opts.mode === 'exam' ? { answers: Array(opts.items.length).fill(null), start: Date.now(), limit: opts.items.length * E.EXAM_SECONDS_PER_Q * 1000 } : null,
  };
  go('play');
}

function startLevel(s) {
  const items = s.n === 'boss' ? E.buildBoss(ctx, cs(), s.ti) : E.buildLevel(ctx, cs(), s.topic, s.n);
  startSession({ mode: s.n === 'boss' ? 'boss' : 'level', title: slotLabel(s), slot: s, items });
}
function startDaily(tier) {
  const date = store.today();
  startSession({ mode: 'daily', title: `Päivän pulma · ${E.DAILY_TIERS[tier].name}`, tier, date, items: E.buildDaily(ctx, date, tier) });
}
function startChallenge(topics) {
  const t = topics || ctx.topics.map((x) => x.id);
  const eloStart = Object.fromEntries(t.map((id) => [id, cs().elo[id] ?? L.ELO_START]));
  startSession({ mode: 'challenge', title: 'Haaste', topics: t, items: [E.nextChallenge(ctx, cs(), t)], eloStart });
}
function startExam() { startSession({ mode: 'exam', title: 'Koeharjoitus', items: E.buildExam(ctx, cs()) }); }
function startReview() {
  const items = E.buildReview(ctx, cs());
  if (!items.length) { toast('Ei erääntyneitä kertauksia juuri nyt.'); return; }
  startSession({ mode: 'review', title: 'Kertaus', items });
}
function startPractice(topic) { startSession({ mode: 'practice', title: `Harjoitus · ${topicName(topic)}`, items: E.buildPractice(ctx, cs(), topic) }); }

function answer(idx) {
  const s = session;
  if (!s || s.state !== 'question') return;
  const item = s.queue[s.i];
  if (item.q.calcFirst && !s.revealed) return;
  if (s.mode === 'exam') {
    s.exam.answers[s.i] = idx;
    render();
    return;
  }
  const choice = item.q.choices[idx];
  const ok = !!choice.ok;
  s.chosen = idx;
  s.state = 'feedback';
  s.verdict = ok ? pick(VERDICT_OK) : pick(VERDICT_BAD);
  if (!item.isRetry) record(item, ok, choice);
  else { store.logAnswer(ok); store.save(); }
  s.results.push({ item, ok, choice, retry: !!item.isRetry });
  if (!ok && s.retryable && !item.isRetry) s.queue.push(E.again(item, s.rng));
  if (s.mode === 'challenge') s.queue.push(E.nextChallenge(ctx, cs(), s.topics, s.rng, s.queue.slice(-6).map((x) => x.key)));
  vibrate(ok);
  render();
  requestAnimationFrame(() => document.querySelector('.feedback')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
}

function next() {
  const s = session;
  if (!s) return;
  if (s.mode === 'exam') { if (s.i < s.queue.length - 1) { s.i++; render(); window.scrollTo(0, 0); } return; }
  if (s.state !== 'feedback') return;
  s.i++;
  s.state = 'question'; s.revealed = false; s.chosen = null;
  if (s.i >= s.queue.length || (s.mode === 'challenge' && s.stop)) finish();
  else { render(); window.scrollTo(0, 0); }
}

function finish() {
  const s = session;
  clearInterval(examTimer);
  if (s.mode === 'exam') {
    const res = s.queue.map((item, i) => {
      const idx = s.exam.answers[i];
      const choice = idx === null ? null : item.q.choices[idx];
      const ok = !!(choice && choice.ok);
      record(item, ok, choice);
      return { item, ok, choice, retry: false, skipped: idx === null };
    });
    s.results = res;
  }
  const first = s.results.filter((r) => !r.retry);
  const right = first.filter((r) => r.ok).length;
  const acc = first.length ? right / first.length : 0;
  const result = { mode: s.mode, title: s.title, slot: s.slot, tier: s.tier, right, total: first.length, acc, results: s.results };
  const c = cs();
  if (s.mode === 'level' || s.mode === 'boss') {
    const key = levelKey(s.slot.topic, s.slot.n);
    const stars = L.starsFor(acc);
    const prev = c.levels[key]?.stars || 0;
    const wasNextLocked = nextSlot(s.slot) && !isUnlocked(nextSlot(s.slot).ti, nextSlot(s.slot).n);
    c.levels[key] = { stars: Math.max(prev, stars), best: Math.max(c.levels[key]?.best || 0, acc) };
    result.stars = stars;
    result.newBest = stars > prev;
    const nx = nextSlot(s.slot);
    result.unlocked = nx && wasNextLocked && isUnlocked(nx.ti, nx.n) ? nx : null;
    result.next = nx && isUnlocked(nx.ti, nx.n) ? nx : null;
  }
  if (s.mode === 'daily') {
    const d = c.daily[s.date] || (c.daily[s.date] = {});
    const prevDaily = d[s.tier];
    if (!prevDaily) d[s.tier] = { right, total: first.length };
    store.touchStreak();
    result.streak = store.currentStreak();
  }
  if (s.mode === 'exam') {
    const byTopic = {};
    s.results.forEach((r) => { const t = byTopic[r.item.topic] || (byTopic[r.item.topic] = { right: 0, total: 0 }); t.total++; if (r.ok) t.right++; });
    c.exams.push({ date: new Date().toISOString(), right, total: first.length, byTopic, seconds: Math.round((Date.now() - s.exam.start) / 1000) });
    result.byTopic = byTopic;
  }
  if (s.mode === 'challenge') {
    result.eloChange = Object.fromEntries(Object.entries(s.eloStart).map(([t, r0]) => [t, (c.elo[t] ?? L.ELO_START) - r0]).filter(([, d]) => d !== 0));
  }
  store.save();
  lastResult = result;
  session = null;
  go('result');
}
function nextSlot(slot) {
  const order = slotOrder();
  const k = order.findIndex((x) => x.ti === slot.ti && x.n === slot.n);
  return order[k + 1] || null;
}

function reportQuestion(item) {
  const st = store.load();
  st.reports.push({
    date: new Date().toISOString(), course: ctx.id, key: item.key, id: item.q.id, topic: item.topic, level: item.level,
    question: { prompt: item.q.prompt, choices: item.q.choices, explain: item.q.explain, ref: item.q.ref, meta: item.q.meta },
  });
  if (item.key.startsWith('d:')) {
    const c = cs();
    if (!c.hidden.includes(item.q.id)) c.hidden.push(item.q.id);
    delete c.srs[item.key];
  }
  store.save();
  toast(item.key.startsWith('d:') ? 'Kirjattu. Kysymys piilotettu.' : 'Kirjattu ilmoitettujen listaan.');
}

// ---------- näkymät ----------
function nav(active) {
  const items = [['home', 'Koti', '⌂'], ['map', 'Kartta', '◎'], ['mastery', 'Osaaminen', '▦'], ['settings', 'Asetukset', '⚙']];
  return `<nav class="tabbar">${items.map(([r, l, i]) => `<a href="#/${r}" class="${r === active ? 'active' : ''}"><span class="ti" aria-hidden="true">${i}</span><span>${l}</span></a>`).join('')}</nav>`;
}

function viewHome() {
  const c = cs();
  const d = store.today();
  const daily = c.daily[d] || {};
  const act = store.load().activity[d] || { answers: 0, right: 0 };
  const streak = store.currentStreak();
  const due = E.dueKeys(ctx, c).length;
  const tgt = continueTarget();
  const courseSel = `<div class="course-code">${esc(ctx.data.code)}${index.courses.length > 1 ? ` · <a href="${esc(ROOT_URL)}">kaikki kurssit</a>` : ''}</div>`;
  return `
  <header class="top">
    ${courseSel}
    <h1>${esc(ctx.data.title)}</h1>
    <div class="chips">
      <span class="chip ${streak ? 'hot' : ''}" title="Päiväputki">🔥 ${streak} pv</span>
      <span class="chip" title="Tämän päivän vastaukset">✓ ${act.right}/${act.answers} tänään</span>
    </div>
  </header>
  <section class="card daily">
    <div class="card-head"><h2>Päivän pulma</h2><span class="muted">${new Date().toLocaleDateString('fi-FI', { weekday: 'long', day: 'numeric', month: 'numeric' })}</span></div>
    <div class="tiers">
      ${Object.entries(E.DAILY_TIERS).map(([k, t]) => {
        const done = daily[k];
        return `<button class="tier ${done ? 'done' : ''} tier-${k}" data-daily="${k}">
          <span class="tier-name">${t.name}</span>
          <span class="tier-sub">${done ? `${done.right}/${done.total}` : `${E.DAILY_SIZE} kysymystä`}</span>
        </button>`;
      }).join('')}
    </div>
  </section>
  ${forecastCard()}
  <button class="btn primary big" id="continue">
    <span>Jatka</span><small>${esc(slotLabel(tgt))}</small>
  </button>
  <div class="grid2">
    <button class="tile" id="review"><b>Kertaus</b><span>${due ? `${due} erääntynyt` : 'Ei erääntyneitä'}</span></button>
    <button class="tile" id="challenge"><b>Haaste</b><span>Loputon, mukautuva</span></button>
    <button class="tile" id="exam"><b>Koeharjoitus</b><span>${E.EXAM_SIZE} kys. · ${E.EXAM_SIZE * E.EXAM_SECONDS_PER_Q / 60} min</span></button>
    <button class="tile" id="tomap"><b>Maailmakartta</b><span>${ctx.topics.length} aihetta</span></button>
    ${mockData()?.exams?.length ? `<a class="tile mock-tile" href="#/mock"><b>📝 Harjoitustentit</b><span>${mockData().exams.length} tenttiä · mallivastaukset ja pisteytys</span></a>` : ''}
  </div>
  ${nav('home')}`;
}
function bindHome() {
  document.querySelectorAll('[data-daily]').forEach((b) => b.addEventListener('click', () => startDaily(b.dataset.daily)));
  document.getElementById('continue').onclick = () => startLevel(continueTarget());
  document.getElementById('review').onclick = startReview;
  document.getElementById('challenge').onclick = () => startChallenge();
  document.getElementById('exam').onclick = startExam;
  document.getElementById('tomap').onclick = () => go('map');
}

function viewMap() {
  const tgt = continueTarget();
  return `
  <header class="top slim"><h1>Maailmakartta</h1><p class="muted">Taso aukeaa, kun edellisestä on vähintään kaksi tähteä.</p></header>
  <ol class="worlds">
  ${ctx.topics.map((t, ti) => {
    const m = L.mastery(cs(), t.id);
    return `<li class="world">
      <div class="world-head">
        <span class="world-num">${ti + 1}</span>
        <div class="wh-text"><h2>${esc(t.name)}</h2><span class="muted">${esc(t.ref || '')} · osaaminen ${m} %</span></div>
        ${t.review ? `<a class="btn small review-link" href="#/review/${esc(t.id)}" aria-label="Kertaa teoria: ${esc(t.name)}">📘 Teoria</a>` : ''}
      </div>
      <div class="path">
        ${LEVEL_SLOTS.map((n) => {
          const open = isUnlocked(ti, n);
          const st = starsOf(t.id, n);
          const cur = tgt.ti === ti && tgt.n === n;
          return `<button class="node ${n === 'boss' ? 'boss' : ''} ${open ? 'open' : 'locked'} ${cur ? 'current' : ''} ${st >= 2 ? 'passed' : ''}" ${open ? `data-slot="${ti}|${n}"` : 'disabled'} aria-label="${n === 'boss' ? 'Loppuvastus' : `Taso ${n}`}${open ? '' : ' (lukittu)'}">
            <span class="node-label">${n === 'boss' ? '♛' : n}</span>
            ${open ? starsHtml(st) : '<span class="lock">🔒</span>'}
          </button>`;
        }).join('')}
      </div>
    </li>`;
  }).join('')}
  </ol>
  ${nav('map')}`;
}
function bindMap() {
  document.querySelectorAll('[data-slot]').forEach((b) => b.addEventListener('click', () => {
    const [ti, n] = b.dataset.slot.split('|');
    const t = Number(ti);
    startLevel({ topic: ctx.topics[t].id, ti: t, n: n === 'boss' ? 'boss' : Number(n) });
  }));
  document.querySelector('.node.current')?.scrollIntoView({ block: 'center' });
}

function feedbackHtml(item, chosen, verdict, seen = new Set()) {
  const q = item.q;
  const ch = q.choices[chosen];
  const ok = ch.ok;
  const correct = q.choices.find((c) => c.ok);
  const others = q.choices.filter((c, i) => !c.ok && i !== chosen);
  const T = { terms: seen };
  return `<section class="feedback ${ok ? 'ok' : 'bad'}" aria-live="polite">
    <div class="verdict">${esc(verdict)}</div>
    ${!ok ? `<p class="why-chosen"><b>Valitsemasi vaihtoehto:</b> ${md(ch.why, T)}</p>` : ''}
    <p class="explain">${!ok ? `<b>Oikea vastaus:</b> ${md(correct.t)}<br>` : ''}${md(q.explain, T)}</p>
    ${q.ref ? `<p class="ref">📖 ${md(q.ref)}</p>` : ''}
    ${(ok ? q.choices.filter((c) => !c.ok) : others).length ? `<details class="others"><summary>Miksi muut vaihtoehdot ovat väärin</summary><ul>
      ${(ok ? q.choices.filter((c) => !c.ok) : others).map((c) => `<li><span class="o-t">${md(c.t)}</span><span class="o-w">${md(c.why, T)}</span></li>`).join('')}
    </ul></details>` : ''}
    ${!ok ? explainBtn(0) : ''}
    <button class="link small" id="report">Ilmoita virheellinen kysymys</button>
  </section>`;
}

function viewPlay() {
  const s = session;
  if (!s) return null;
  const item = s.queue[s.i];
  const q = item.q;
  const isExam = s.mode === 'exam';
  const total = s.mode === 'challenge' ? null : s.queue.length;
  const progress = total ? (s.i + (s.state === 'feedback' ? 1 : 0)) / total : 0;
  const hideChoices = q.calcFirst && !s.revealed && !isExam;
  const examChosen = isExam ? s.exam.answers[s.i] : null;
  const choices = q.choices.map((c, i) => {
    let cls = 'choice';
    if (s.state === 'feedback') {
      if (c.ok) cls += ' correct';
      else if (i === s.chosen) cls += ' wrong';
      else cls += ' dim';
    }
    if (isExam && examChosen === i) cls += ' selected';
    return `<button class="${cls}" data-choice="${i}" ${s.state === 'feedback' ? 'disabled' : ''}><span class="key">${i + 1}</span><span class="ct">${md(c.t, { refs: false })}</span></button>`;
  }).join('');
  const header = `<header class="playbar">
    <button class="icon" id="quit" aria-label="Lopeta">✕</button>
    <div class="pb-mid">
      <div class="pb-title">${esc(s.title)}${item.isRetry ? ' · <span class="retry-tag">uusinta</span>' : ''}</div>
      ${total ? `<div class="progress"><div style="width:${(100 * progress).toFixed(1)}%"></div></div>` : `<div class="pb-sub">${s.results.filter((r) => r.ok).length}/${s.results.length} oikein · luokitus ${cs().elo[item.topic] ?? L.ELO_START}</div>`}
    </div>
    ${isExam ? '<div class="timer" id="timer"></div>' : (s.mode === 'challenge' ? '<button class="icon text" id="stop">Lopeta</button>' : `<div class="pb-count">${Math.min(s.i + 1, total)}/${total}</div>`)}
  </header>`;
  const meta = `<div class="qmeta"><span class="pill">${esc(topicName(item.topic))}</span><span class="pill lvl">Vaikeus ${item.level}</span>${q.gen ? '<span class="pill gen">laskettu</span>' : ''}</div>`;
  const enter = s.shown !== s.i;
  s.shown = s.i;
  const seen = new Set(); // kukin käsite linkitetään kerran näkymässä
  const body = `<article class="question ${enter ? 'enter' : ''}">
    ${meta}
    <div class="prompt">${md(q.prompt, { terms: seen })}</div>
    ${q.diagram ? renderDiagram(q.diagram) : ''}
    ${q.plot ? renderPlot(q.plot) : ''}
    ${hideChoices ? `<div class="calcfirst"><p>Laske ensin itse. Vaihtoehdot ovat piilossa.</p><button class="btn primary" id="reveal">Näytä vaihtoehdot <kbd>↵</kbd></button></div>`
      : `<div class="choices">${choices}</div>`}
    ${s.state === 'feedback' ? feedbackHtml(item, s.chosen, s.verdict, seen) : ''}
  </article>`;
  const footer = isExam
    ? `<footer class="actionbar"><button class="btn" id="prev" ${s.i === 0 ? 'disabled' : ''}>Edellinen</button>
       ${s.i < s.queue.length - 1 ? '<button class="btn primary" id="nextq">Seuraava</button>' : '<button class="btn primary" id="submit">Palauta koe</button>'}</footer>
       <div class="exam-dots">${s.queue.map((_, i) => `<button class="dot ${s.exam.answers[i] !== null ? 'answered' : ''} ${i === s.i ? 'cur' : ''}" data-jump="${i}" aria-label="Kysymys ${i + 1}">${i + 1}</button>`).join('')}</div>`
    : (s.state === 'feedback' ? '<footer class="actionbar"><button class="btn primary wide" id="next">Jatka <kbd>↵</kbd></button></footer>' : '');
  return header + body + footer;
}
function bindPlay() {
  const s = session;
  document.querySelectorAll('[data-choice]').forEach((b) => b.addEventListener('click', () => answer(Number(b.dataset.choice))));
  const rv = document.getElementById('reveal');
  if (rv) rv.onclick = () => { s.revealed = true; render(); };
  document.getElementById('next')?.addEventListener('click', next);
  bindExplain(document, () => ({ q: s.queue[s.i].q, choice: s.queue[s.i].q.choices[s.chosen] }));
  document.getElementById('quit').onclick = () => {
    if (s.mode === 'challenge' && s.results.length) { finish(); return; }
    if (s.results.length && !confirm('Lopetetaanko kesken? Edistyminen tästä kerrasta ei tallennu tähtinä.')) return;
    clearInterval(examTimer); session = null; go('home');
  };
  document.getElementById('stop')?.addEventListener('click', () => (s.results.length ? finish() : (session = null, go('home'))));
  document.getElementById('report')?.addEventListener('click', (e) => { reportQuestion(s.queue[s.i]); e.target.disabled = true; e.target.textContent = 'Ilmoitettu'; });
  if (s.mode === 'exam') {
    document.getElementById('prev')?.addEventListener('click', () => { s.i--; render(); });
    document.getElementById('nextq')?.addEventListener('click', () => { s.i++; render(); window.scrollTo(0, 0); });
    document.getElementById('submit')?.addEventListener('click', () => {
      const missing = s.exam.answers.filter((a) => a === null).length;
      if (missing && !confirm(`${missing} kysymystä vastaamatta. Palautetaanko silti?`)) return;
      finish();
    });
    document.querySelectorAll('[data-jump]').forEach((b) => b.addEventListener('click', () => { s.i = Number(b.dataset.jump); render(); }));
    const tick = () => {
      const left = Math.max(0, s.exam.limit - (Date.now() - s.exam.start));
      const el = document.getElementById('timer');
      if (el) { el.textContent = `${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}`; el.classList.toggle('low', left < 120000); }
      if (left <= 0) { clearInterval(examTimer); toast('Aika loppui.'); finish(); }
    };
    clearInterval(examTimer);
    tick();
    examTimer = setInterval(tick, 1000);
  }
}

// Lyhyt tiivistelmä kysymyksestä: näyttökaavat pois, katkaisu ei saa jäädä kaavan sisään
function snippet(text, max = 150) {
  let t = String(text).replace(/\$\$[\s\S]*?\$\$/g, ' (matriisi) ').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  t = t.slice(0, max);
  if ((t.match(/\$/g) || []).length % 2) t = t.slice(0, t.lastIndexOf('$'));
  return t.trimEnd() + '…';
}

function reviewList(results) {
  const wrong = results.filter((r) => !r.ok && !r.retry);
  if (!wrong.length) return '<p class="muted center">Ei yhtään virhettä. 👏</p>';
  return `<h2 class="section">Väärin menneet</h2><ol class="review">${wrong.map((r, wi) => {
    const q = r.item.q;
    const correct = q.choices.find((c) => c.ok);
    return `<li><details><summary>${md(snippet(q.prompt))}</summary>
      ${q.diagram ? renderDiagram(q.diagram) : ''}${q.plot ? renderPlot(q.plot) : ''}
      ${r.choice ? `<p class="why-chosen"><b>Vastasit:</b> ${md(r.choice.t)} – ${md(r.choice.why)}</p>` : '<p class="why-chosen"><b>Jäi vastaamatta.</b></p>'}
      <p><b>Oikein:</b> ${md(correct.t)}</p><p>${md(q.explain, { terms: new Set() })}</p>${q.ref ? `<p class="ref">📖 ${md(q.ref)}</p>` : ''}
      ${explainBtn(wi)}
    </details></li>`;
  }).join('')}</ol>`;
}

function viewResult() {
  const r = lastResult;
  if (!r) return null;
  const wrong = r.results.filter((x) => !x.ok && !x.retry);
  let head = '';
  if (r.mode === 'level' || r.mode === 'boss') {
    head = `<div class="result-stars">${[0, 1, 2].map((i) => `<span class="bigstar ${i < r.stars ? 'on' : ''}" style="animation-delay:${0.15 + i * 0.22}s">★</span>`).join('')}</div>
      <p class="result-line">${r.stars >= 2 ? (r.stars === 3 ? 'Täydellinen suoritus!' : 'Taso läpäisty!') : (r.stars === 1 ? 'Melkein – kaksi tähteä avaa seuraavan tason.' : 'Yritä uudelleen – kaksi tähteä vaatii 80 % oikein.')}</p>
      ${r.unlocked ? `<div class="unlocked">🔓 Avattu: ${esc(slotLabel(r.unlocked))}</div>` : ''}`;
  } else if (r.mode === 'daily') {
    head = `<p class="result-line">Päivän pulma ratkaistu. Päiväputki: <b>🔥 ${r.streak}</b></p>`;
  } else if (r.mode === 'exam') {
    const rows = Object.entries(r.byTopic).sort((a, b) => a[1].right / a[1].total - b[1].right / b[1].total);
    const skipped = r.results.filter((x) => x.skipped).length;
    head = `${skipped ? `<p class="result-line">${skipped} jäi vastaamatta</p>` : ''}
      <h2 class="section">Aiheittain</h2>
      <div class="bars">${rows.map(([t, v]) => `<div class="bar-row"><span class="bar-label">${esc(topicName(t))}</span><span class="bar"><span style="width:${(100 * v.right / v.total).toFixed(0)}%"></span></span><span class="bar-val">${v.right}/${v.total}</span></div>`).join('')}</div>`;
  } else if (r.mode === 'challenge') {
    const ch = Object.entries(r.eloChange || {});
    head = `${ch.length ? `<ul class="elo-list">${ch.map(([t, d]) => `<li>${esc(topicName(t))}: <b class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : ''}${d}</b></li>`).join('')}</ul>` : ''}`;
  }
  return `
  <header class="top slim center"><p class="muted">${esc(r.title)}</p><h1 class="score">${pct(r.acc)}</h1><p class="muted">${r.right}/${r.total} oikein${r.results.some((x) => x.retry) ? ' ensimmäisellä yrityksellä' : ''}</p></header>
  <section class="result">${head}</section>
  <div class="actions">
    ${wrong.length ? '<button class="btn" id="retryWrong">Kertaa väärät</button>' : ''}
    ${r.next ? `<button class="btn primary" id="nextLevel">Seuraava: ${esc(slotLabel(r.next))}</button>` : ''}
    ${(r.mode === 'level' || r.mode === 'boss') ? '<button class="btn" id="again">Pelaa uudelleen</button>' : ''}
    <button class="btn ${r.next ? '' : 'primary'}" id="home">Kotiin</button>
  </div>
  ${reviewList(r.results)}
  ${nav('')}`;
}
function bindResult() {
  const r = lastResult;
  const wrong = r.results.filter((x) => !x.ok && !x.retry);
  bindExplain(document, (i) => ({ q: wrong[i].item.q, choice: wrong[i].choice }));
  document.getElementById('home').onclick = () => go('home');
  document.getElementById('nextLevel')?.addEventListener('click', () => startLevel(r.next));
  document.getElementById('again')?.addEventListener('click', () => startLevel(r.slot));
  document.getElementById('retryWrong')?.addEventListener('click', () => {
    const rng = makeRng(randomSeed());
    const items = r.results.filter((x) => !x.ok && !x.retry).map((x) => ({ ...E.again(x.item, rng), isRetry: false }));
    startSession({ mode: 'retry', title: 'Väärien kertaus', items });
  });
}

function viewMastery() {
  const c = cs();
  const st = store.load();
  const rows = ctx.topics.map((t) => ({ t, m: L.mastery(c, t.id), stats: c.topicStats[t.id] || { n: 0, right: 0 }, R: c.elo[t.id] ?? L.ELO_START }));
  const weakest = rows.filter((r) => r.stats.n > 0 || true).slice().sort((a, b) => a.m - b.m).slice(0, 3);
  const days = Array.from({ length: 14 }, (_, i) => store.addDays(store.today(), i - 13));
  const maxA = Math.max(1, ...days.map((d) => st.activity[d]?.answers || 0));
  const errs = Object.entries(c.errors).sort((a, b) => b[1].n - a[1].n).slice(0, 8);
  const totalN = rows.reduce((s, r) => s + r.stats.n, 0), totalR = rows.reduce((s, r) => s + r.stats.right, 0);
  return `
  <header class="top slim"><h1>Osaaminen</h1>
    <div class="chips"><span class="chip">🔥 ${store.currentStreak()} pv (paras ${st.streak.best || 0})</span><span class="chip">${totalN} vastausta · ${totalN ? pct(totalR / totalN) : '–'}</span></div>
  </header>
  ${forecastCard()}
  <section class="card"><div class="card-head"><h2>Heikoimmat aiheet</h2></div>
    <ul class="weak">${weakest.map((r) => `<li><span>${esc(r.t.name)}<small class="muted"> · ${r.m} %</small></span><button class="btn small" data-practice="${r.t.id}">Harjoittele</button></li>`).join('')}</ul>
  </section>
  <section class="card"><div class="card-head"><h2>Osaamiskartta</h2><span class="muted">kertaus + luokitus</span></div>
    <div class="mastery-grid">${rows.map((r) => `<button class="mcell" data-practice="${r.t.id}" style="--m:${r.m}">
      <span class="m-name">${esc(r.t.name)}</span>
      <span class="m-bar"><span style="width:${r.m}%"></span></span>
      <span class="m-val">${r.m} % · ${r.stats.n ? pct(r.stats.right / r.stats.n) : '–'} oikein · ${r.R}</span>
    </button>`).join('')}</div>
  </section>
  <section class="card"><div class="card-head"><h2>Vastaukset päivittäin</h2><span class="muted">14 pv</span></div>
    <div class="daychart">${days.map((d) => { const a = st.activity[d] || { answers: 0, right: 0 }; return `<div class="dc" title="${d}: ${a.right}/${a.answers}"><span class="dc-bar" style="height:${(100 * a.answers / maxA).toFixed(0)}%"><span class="dc-ok" style="height:${a.answers ? (100 * a.right / a.answers).toFixed(0) : 0}%"></span></span><span class="dc-l">${Number(d.slice(8))}</span></div>`; }).join('')}</div>
  </section>
  <section class="card"><div class="card-head"><h2>Yleisimmät virhetyypit</h2></div>
    ${errs.length ? `<ol class="errs">${errs.map(([, e]) => `<li><span>${md(e.label || 'Muu virhe')}</span><b>${e.n}</b></li>`).join('')}</ol>` : '<p class="muted">Ei vielä virheitä kirjattuna.</p>'}
  </section>
  ${c.exams.length ? `<section class="card"><div class="card-head"><h2>Koeharjoitukset</h2></div><ul class="exams">${c.exams.slice(-5).reverse().map((x) => `<li>${new Date(x.date).toLocaleDateString('fi-FI')} – <b>${x.right}/${x.total}</b> (${Math.round(x.seconds / 60)} min)</li>`).join('')}</ul></section>` : ''}
  ${hasGlossary() ? `<a class="tile wide-tile" href="#/glossary"><b>Käsitteet</b><span>${allTerms().length} käsitettä selityksineen. Käsitteitä voi klikata myös kysymyksissä.</span></a>` : ''}
  ${hasRefs() ? `<a class="tile wide-tile" href="#/refs"><b>Lauseet ja luvut</b><span>${allRefs().length} monisteen kohtaa tiivistelmineen ja sivunumeroineen. Viittauksia voi klikata myös kysymyksissä.</span></a>` : ''}
  ${nav('mastery')}`;
}
function bindMastery() {
  document.querySelectorAll('[data-practice]').forEach((b) => b.addEventListener('click', () => startPractice(b.dataset.practice)));
}

// ---------- käsitteet ----------
function termBody(t, showEn = true) {
  return `${t.en && showEn ? `<p class="term-en">${esc(t.en)}</p>` : ''}<div class="term-def">${md(t.def)}</div>${t.ref ? `<p class="ref">📖 ${md(t.ref)}</p>` : ''}`;
}
function viewGlossary() {
  const terms = allTerms();
  return `
  <header class="top slim"><h1>Käsitteet</h1><p class="muted">${esc(ctx.data.code)} · ${terms.length} käsitettä</p></header>
  <input class="search" id="gsearch" type="search" placeholder="Hae käsitettä…" aria-label="Hae käsitettä" autocomplete="off">
  <div class="glossary" id="glist">${terms.map((t) => `<details class="gterm" data-key="${esc(`${t.term} ${t.en || ''}`.toLowerCase())}">
    <summary><b>${esc(t.term)}</b>${t.en ? ` <span class="muted">(${esc(t.en)})</span>` : ''}</summary>
    <div class="gbody">${termBody(t, false)}${t.topic ? `<button class="btn small" data-practice="${esc(t.topic)}">Harjoittele aihetta</button>` : ''}</div>
  </details>`).join('')}</div>
  ${nav('mastery')}`;
}
function bindGlossary() {
  const inp = document.getElementById('gsearch');
  inp.addEventListener('input', () => {
    const q = inp.value.trim().toLowerCase();
    document.querySelectorAll('.gterm').forEach((d) => { d.hidden = q && !d.dataset.key.includes(q); });
  });
  document.querySelectorAll('[data-practice]').forEach((b) => b.addEventListener('click', () => startPractice(b.dataset.practice)));
}

// Klikattu käsite avautuu alapaneeliin pelin päälle (pelitilanne säilyy).
function closeTerm() {
  document.querySelector('.sheet-backdrop')?.remove();
}
function openTerm(id) {
  const t = getTerm(id);
  if (!t) return;
  closeTerm();
  const wrap = document.createElement('div');
  wrap.className = 'sheet-backdrop';
  wrap.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
    <div class="sheet-grip" aria-hidden="true"></div>
    <h2 id="sheet-title">${esc(t.term)}</h2>
    ${termBody(t)}
    <div class="actions left"><button class="btn primary" id="sheet-close">Selvä</button>${t.topic && !session ? `<button class="btn" id="sheet-practice">Harjoittele aihetta</button>` : ''}</div>
  </div>`;
  wrap.addEventListener('click', (e) => { if (e.target === wrap) closeTerm(); });
  document.body.appendChild(wrap);
  wrap.querySelector('#sheet-close').onclick = closeTerm;
  wrap.querySelector('#sheet-practice')?.addEventListener('click', () => { closeTerm(); startPractice(t.topic); });
  wrap.querySelector('#sheet-close').focus();
}
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('.term, .xref');
  if (!b) return;
  e.preventDefault();
  e.stopPropagation();
  if (b.classList.contains('xref')) openRef(b.dataset.ref); else openTerm(b.dataset.term);
}, true);

// ---------- lähdeviittaukset (lauseet, esimerkit, luvut) ----------
const refSource = () => ctx.data.sourceShort || 'Moniste';
const refPage = (r) => (r.page ? `📖 ${esc(refSource())}, s. ${r.page}` : '');
function refBody(r, showEn = true) {
  return `${r.en && showEn ? `<p class="term-en">${esc(r.en)}</p>` : ''}${r.text ? `<div class="term-def">${md(r.text, { terms: new Set(), refs: false })}</div>` : ''}<p class="ref">${refPage(r)}</p>`;
}
function openRef(id) {
  const r = getRef(id);
  if (!r) return;
  closeTerm();
  const wrap = document.createElement('div');
  wrap.className = 'sheet-backdrop';
  wrap.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
    <div class="sheet-grip" aria-hidden="true"></div>
    <p class="ref-kind">${esc(refLabel({ id, ...r }))}</p>
    <h2 id="sheet-title">${esc(r.title)}</h2>
    ${refBody(r)}
    <div class="actions left"><button class="btn primary" id="sheet-close">Selvä</button>${!session ? `<a class="btn" href="#/refs${r.topic ? `/${esc(r.topic)}` : ''}" id="sheet-all">Aiheen lauseet</a>` : ''}</div>
  </div>`;
  wrap.addEventListener('click', (e) => { if (e.target === wrap) closeTerm(); });
  document.body.appendChild(wrap);
  wrap.querySelector('#sheet-close').onclick = closeTerm;
  wrap.querySelector('#sheet-all')?.addEventListener('click', closeTerm);
  wrap.querySelector('#sheet-close').focus();
}
const refItem = (r) => `<details class="gterm" data-key="${esc(`${refLabel(r)} ${r.title} ${r.en || ''} ${(r.text || '').replace(/\$[^$]*\$/g, ' ')}`.toLowerCase())}" id="ref-${esc(r.id.replace(/[^\w.-]/gu, '_'))}">
    <summary><span class="ref-num">${esc(refNumber(r.id))}</span> <b>${esc(r.title)}</b> <span class="muted small">${esc(r.kind.toLowerCase())}${r.page ? `, s. ${r.page}` : ''}</span></summary>
    <div class="gbody">${refBody(r)}</div>
  </details>`;
// Luvun otsikkoon aiheen nimi vain, jos luvun kaikki kohdat kuuluvat samaan aiheeseen.
function chapterName(c) {
  const ts = new Set(c.items.map((r) => r.topic));
  const t = ts.size === 1 ? ctx.topics.find((x) => x.id === c.items[0].topic) : null;
  return t ? ` · ${esc(t.name)}` : '';
}
function viewRefs(topicId) {
  const all = allRefs();
  const topic = ctx.topics.find((t) => t.id === topicId);
  const list = topic ? all.filter((r) => r.topic === topic.id) : all;
  const chapters = [];
  for (const r of list) {
    const ch = refNumber(r.id).split('.')[0];
    if (!chapters.length || chapters[chapters.length - 1].ch !== ch) chapters.push({ ch, items: [] });
    chapters[chapters.length - 1].items.push(r);
  }
  return `
  <header class="top slim">${topic ? `<a class="back" href="#/review/${esc(topic.id)}">‹ ${esc(topic.name)}</a>` : ''}<h1>Lauseet ja luvut</h1><p class="muted">${esc(ctx.data.source || '')} · ${list.length} kohtaa${topic ? ` · <a href="#/refs">näytä kaikki</a>` : ''}</p></header>
  <input class="search" id="gsearch" type="search" placeholder="Hae numerolla tai nimellä, esim. 9.7 tai harvennus…" aria-label="Hae lausetta" autocomplete="off">
  <p class="muted small">Pelin tekstien viittaukset, kuten Lause 9.7, ovat klikattavia. Tässä ovat kaikki pelissä viitatut kohdat sivunumeroineen.</p>
  <div class="glossary" id="glist">${chapters.map((c) => `<h2 class="section ref-ch" data-ch="${esc(c.ch)}">Luku ${esc(c.ch)}${chapterName(c)}</h2>${c.items.map(refItem).join('')}`).join('')}</div>
  ${nav('mastery')}`;
}
function bindRefs() {
  const inp = document.getElementById('gsearch');
  inp.addEventListener('input', () => {
    const q = inp.value.trim().toLowerCase().replace(',', '.');
    document.querySelectorAll('#glist .gterm').forEach((d) => { d.hidden = q && !d.dataset.key.includes(q); });
    document.querySelectorAll('#glist .ref-ch').forEach((h) => {
      let n = h.nextElementSibling, any = false;
      while (n && n.classList.contains('gterm')) { if (!n.hidden) any = true; n = n.nextElementSibling; }
      h.hidden = !any;
    });
  });
}

function viewSettings() {
  const st = store.load();
  const c = cs();
  return `
  <header class="top slim"><h1>Asetukset</h1></header>
  <section class="card">
    <label class="row"><span>Värinä vastatessa</span><input type="checkbox" id="vib" ${st.settings.vibrate ? 'checked' : ''}></label>
    <label class="row"><span>Avaa kaikki tasot<small class="muted">Ohittaa kahden tähden vaatimuksen</small></span><input type="checkbox" id="unl" ${st.settings.unlockAll ? 'checked' : ''}></label>
  </section>
  <section class="card"><div class="card-head"><h2>Edistyminen</h2></div>
    <p class="muted">Edistyminen on tallessa vain tällä laitteella. Vie se tiedostoksi ennen puhelimen vaihtoa.</p>
    <div class="actions left"><button class="btn" id="export">Vie JSON</button><label class="btn file">Tuo JSON<input type="file" id="import" accept="application/json,.json" hidden></label></div>
  </section>
  <section class="card"><div class="card-head"><h2>Ilmoitetut kysymykset</h2><span class="muted">${st.reports.length} kpl</span></div>
    ${st.reports.length ? `<ul class="reports">${st.reports.slice(-6).reverse().map((r) => `<li><code>${esc(r.id)}</code> <span class="muted">${new Date(r.date).toLocaleDateString('fi-FI')}</span></li>`).join('')}</ul>` : '<p class="muted">Ei ilmoituksia.</p>'}
    <div class="actions left">
      <button class="btn" id="exportReports" ${st.reports.length ? '' : 'disabled'}>Vie lista tiedostoksi</button>
      <button class="btn" id="unhide" ${c.hidden.length ? '' : 'disabled'}>Palauta piilotetut (${c.hidden.length})</button>
      <button class="btn" id="clearReports" ${st.reports.length ? '' : 'disabled'}>Tyhjennä lista</button>
    </div>
  </section>
  <section class="card"><div class="card-head"><h2>🤖 Tekoälyarvioija</h2><span class="muted">${AI.hasKey() ? `avain ${esc(AI.keyHint())}` : 'ei käytössä'}</span></div>
    <p class="muted">Kertaussivujen mallitehtävissä voit kuvata paperiratkaisusi tai kirjoittaa vastauksen, ja Claude (${esc(AI.MODEL)}) antaa siitä tenttipisteet ja palautteen vaiheittain. Pisteet lasketaan osaamiseen ja tenttiennusteeseen.</p>
    <p class="muted small">Tarvitset oman Claude API -avaimen (console.anthropic.com → API Keys). Avain tallentuu vain tälle laitteelle, ei vietyyn JSON-tiedostoon. Yksi arvio maksaa noin 5–15 senttiä. Kuvat ja vastaukset lähetetään Anthropicin rajapintaan arvioitaviksi.</p>
    <label class="row"><span>API-avain</span><input type="password" id="apikey" autocomplete="off" spellcheck="false" placeholder="${AI.hasKey() ? 'tallennettu' : 'sk-ant-…'}"></label>
    <div class="actions left"><button class="btn" id="saveKey">Tallenna ja testaa</button><button class="btn" id="clearKey" ${AI.hasKey() ? '' : 'disabled'}>Poista avain</button></div>
    <p class="muted small" id="keyMsg"></p>
  </section>
  <section class="card danger"><div class="card-head"><h2>Nollaa edistyminen</h2></div>
    <p class="muted">Poistaa tähdet, kertaukset, luokitukset ja tilastot kaikilta kursseilta. Tätä ei voi perua.</p>
    <div class="actions left"><button class="btn danger" id="reset">Nollaa…</button><button class="btn danger solid hidden" id="resetConfirm">Vahvista nollaus</button></div>
  </section>
  <p class="muted center small">Kurssipeli · toimii offline · <span id="swver"></span></p>
  ${nav('settings')}`;
}
function bindSettings() {
  const st = store.load();
  document.getElementById('vib').onchange = (e) => { st.settings.vibrate = e.target.checked; store.save(); if (e.target.checked) vibrate(true); };
  document.getElementById('unl').onchange = (e) => { st.settings.unlockAll = e.target.checked; store.save(); };
  document.getElementById('export').onclick = () => download(`kurssipeli-${ctx.id}-edistyminen-${store.today()}.json`, store.exportJSON());
  document.getElementById('import').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try { store.importJSON(await f.text()); toast('Edistyminen tuotu.'); render(); }
    catch (err) { toast('Tuonti epäonnistui: ' + err.message); }
  };
  document.getElementById('exportReports').onclick = () => download(`kurssipeli-ilmoitetut-${store.today()}.json`, JSON.stringify(st.reports, null, 2));
  document.getElementById('clearReports').onclick = () => { if (confirm('Tyhjennetäänkö ilmoitettujen lista? Piilotetut kysymykset pysyvät piilossa.')) { st.reports = []; store.save(); render(); } };
  document.getElementById('saveKey').onclick = async () => {
    const inp = document.getElementById('apikey'), msg = document.getElementById('keyMsg');
    const v = inp.value.trim();
    if (!v && !AI.hasKey()) { msg.textContent = 'Liitä avain kenttään ensin.'; return; }
    if (v) AI.setKey(v);
    inp.value = '';
    msg.textContent = 'Testataan avainta…';
    try { await AI.testKey(); msg.textContent = 'Avain toimii. Tekoälyarvio näkyy kertaussivujen mallitehtävissä.'; }
    catch (e) { msg.textContent = `Avain tallennettu, mutta testi epäonnistui: ${e.message}`; }
    document.getElementById('clearKey').disabled = !AI.hasKey();
  };
  document.getElementById('clearKey').onclick = () => { AI.clearKey(); toast('API-avain poistettu tältä laitteelta.'); render(); };
  document.getElementById('unhide').onclick = () => { cs().hidden = []; store.save(); toast('Piilotetut kysymykset palautettu.'); render(); };
  document.getElementById('reset').onclick = () => { document.getElementById('resetConfirm').classList.remove('hidden'); };
  document.getElementById('resetConfirm').onclick = () => { store.resetAll(); toast('Edistyminen nollattu.'); go('home'); };
  if (navigator.serviceWorker?.controller) {
    const ch = new MessageChannel();
    ch.port1.onmessage = (ev) => { const el = document.getElementById('swver'); if (el) el.textContent = `versio ${ev.data}`; };
    navigator.serviceWorker.controller.postMessage('version', [ch.port2]);
  }
}

// ---------- reititys ----------
const VIEWS = {
  home: [viewHome, bindHome],
  map: [viewMap, bindMap],
  play: [viewPlay, bindPlay],
  result: [viewResult, bindResult],
  mastery: [viewMastery, bindMastery],
  settings: [viewSettings, bindSettings],
  glossary: [viewGlossary, bindGlossary],
  refs: [viewRefs, bindRefs],
  forecast: [viewForecast, bindForecast],
  review: [viewReview, bindReview],
  mock: [viewMock, bindMock],
};
function render() {
  window.__kpNoAutoReload = location.hash.startsWith('#/play');
  const [route, arg] = (location.hash.replace(/^#\//, '') || 'home').split('?')[0].split('/');
  const [view, bind] = VIEWS[route] || VIEWS.home;
  if (route !== 'play') clearInterval(examTimer);
  const html = view(arg);
  if (html === null) { go('home'); return; }
  $app.dataset.view = route;
  $app.innerHTML = html;
  if (route !== 'play') window.scrollTo(0, 0);
  bind(arg);
}

// ---------- tenttiennuste ----------
const fmt1 = (x) => (Math.round(x * 10) / 10).toString().replace('.', ',');
const gradeText = (g) => (g === 0 ? 'hylätty' : String(g));
function forecastCard() {
  const cfg = examCfg();
  if (!cfg) return '';
  const c = cs();
  const e = FC.estimate(ctx, c, cfg);
  const dleft = FC.daysUntil(examDateOf(c), store.today());
  const answered = Object.values(c.topicStats).reduce((s, x) => s + x.n, 0);
  return `<a class="card forecast-card" href="#/forecast">
    <div class="fc-grade g${e.grade}"><span>${answered ? e.grade : '?'}</span><small>${answered && !e.grade ? 'hylätty' : 'arvio'}</small></div>
    <div class="fc-text"><b>Tenttiennuste</b><span>${answered ? `${fmt1(e.pts)} / ${cfg.maxPoints} p` : 'Vastaa kysymyksiin, niin arvio tarkentuu'}${dleft !== null && dleft >= 0 ? ` · tenttiin ${dleft} pv` : ''}</span></div>
    <span class="fc-arrow" aria-hidden="true">›</span>
  </a>`;
}
function viewForecast() {
  const cfg = examCfg();
  if (!cfg) return `<header class="top slim"><h1>Tenttiennuste</h1></header><p class="muted">Tälle kurssille ei ole määritelty tentin rakennetta (kenttä exam).</p>${nav('mastery')}`;
  const c = cs();
  const today = store.today();
  const e = FC.estimate(ctx, c, cfg);
  const proj = FC.projection(c.forecast || {}, examDateOf(c), cfg);
  const exams = c.exams.map((x) => ({ date: store.today(new Date(x.date)), pts: (x.right / x.total) * cfg.maxPoints }));
  const dleft = FC.daysUntil(examDateOf(c), today);
  const rows = e.perTopic.filter((x) => x.w > 0).sort((a, b) => b.lost - a.lost);
  const zero = e.perTopic.filter((x) => x.w === 0);
  const answered = Object.values(c.topicStats).reduce((s, x) => s + x.n, 0);
  const topicRef = (id) => ctx.topics.find((t) => t.id === id);
  return `
  <header class="top slim"><h1>Tenttiennuste</h1><p class="muted">${esc(ctx.data.code)} · ${cfg.maxPoints} pisteen tentti</p></header>
  <section class="card fc-hero">
    <div class="fc-grade big g${e.grade}"><span>${answered ? e.grade : '?'}</span><small>${answered && !e.grade ? 'hylätty' : 'arvosana'}</small></div>
    <div>
      <div class="fc-points">${fmt1(e.pts)} <small>/ ${cfg.maxPoints} p</small></div>
      <div class="muted">vaihteluväli ${fmt1(e.lo)}–${fmt1(e.hi)} p</div>
      ${dleft !== null ? `<div class="fc-days">${dleft > 0 ? `Tenttiin ${dleft} päivää` : dleft === 0 ? 'Tentti on tänään' : 'Tenttipäivä on mennyt'}</div>` : '<div class="fc-days muted">Aseta tenttipäivä alta</div>'}
    </div>
  </section>
  ${proj ? `<p class="fc-proj">Nykyvauhdilla (${proj.perDay >= 0 ? '+' : ''}${fmt1(proj.perDay * 7)} p viikossa) arvio tenttipäivänä on noin <b>${fmt1(proj.pts)} p</b>, arvosana <b>${gradeText(FC.gradeFor(proj.pts, cfg))}</b>.</p>` : `<p class="fc-proj muted">${examDateOf(c) ? 'Trendi piirtyy, kun arvioita on kertynyt vähintään kolmelta päivältä.' : 'Kun asetat tenttipäivän, käyrä näyttää myös suunnan tenttipäivään.'}</p>`}
  ${renderForecastChart({ history: c.forecast || {}, exams, cfg, examDate: examDateOf(c), proj, today })}
  <section class="card"><div class="card-head"><h2>Eniten pisteitä saatavilla</h2><span class="muted">arvio / tentin painoarvo</span></div>
    <ul class="fc-topics">${rows.map((x) => `<li>
      <div class="fct-head"><span class="fct-name">${esc(x.name)}</span><span class="fct-pts">${fmt1(x.pts)} / ${fmt1(x.w)} p</span></div>
      <span class="m-bar"><span style="width:${(100 * x.p).toFixed(0)}%"></span></span>
      <div class="fct-actions">${topicRef(x.topic)?.review ? `<a class="btn small" href="#/review/${esc(x.topic)}">📘 Teoria</a>` : ''}<button class="btn small" data-practice="${esc(x.topic)}">Harjoittele</button><span class="muted small">${x.n} vastausta</span></div>
    </li>`).join('')}</ul>
    ${zero.length ? `<p class="muted small">Ei vanhoissa tenteissä (painoarvo 0): ${zero.map((x) => esc(x.name)).join(', ')}.</p>` : ''}
  </section>
  <details class="card fc-how"><summary>Miten arvio lasketaan?</summary>
    <p>Jokaisella aiheella on painoarvo eli tentissä odotettavat pisteet${cfg.basis ? ` (${esc(cfg.basis)})` : ''}. Aiheen luokituksesta lasketaan todennäköisyys vastata oikein tenttitason kysymykseen. Monivalinnassa arvaamalla osuu neljäsosaan, joten se vähennetään: <i>osaa ratkaista</i> = (P(oikein) − ¼) / ¾. Arvio on painoarvojen ja näiden todennäköisyyksien tulojen summa.</p>
    <p>Tentissä lasketaan ja perustellaan ilman vaihtoehtoja, joten arvio on todennäköisesti hieman optimistinen. Vertaa sitä koeharjoitusten tuloksiin (vinoneliöt käyrällä). Vaihteluväli kapenee, kun vastauksia kertyy.</p>
    <p>Kertaussivujen mallitehtävissä voit merkitä, osasitko ratkaista tehtävän itse. Merkintä nostaa tai laskee aiheen luokitusta kuin vaikeimman tason (5) vastaus (osasin = oikein, osittain = puoliksi, en osannut = väärin). Lisäksi se on suoraa näyttöä tenttitehtävän ratkaisemisesta: aiheen kolme viimeisintä itsearviota painavat ennusteessa yhteensä enemmän kuin monivalintaan perustuva arvio. Saman päivän uusi merkintä korvaa edellisen.</p>
  </details>
  <details class="card"><summary>Tenttipäivä ja arvosanarajat</summary>
    <label class="row"><span>Tenttipäivä</span><input type="date" id="examDate" value="${esc(examDateOf(c) || '')}"></label>
    <p class="muted small">Arvosanojen 1–5 alarajat pisteinä (${cfg.maxPoints} p).${ctx.data.exam?.gradesNote ? ` ${esc(ctx.data.exam.gradesNote)}` : ''}</p>
    <div class="grade-inputs">${cfg.grades.map((g, i) => `<label><span>${i + 1}</span><input type="number" step="0.5" min="0" max="${cfg.maxPoints}" data-grade="${i}" value="${g}"></label>`).join('')}</div>
    <div class="actions left"><button class="btn small" id="saveGrades">Tallenna rajat</button><button class="btn small" id="resetGrades">Palauta oletukset</button></div>
  </details>
  ${nav('mastery')}`;
}
function bindForecast() {
  const c = cs();
  document.querySelectorAll('[data-practice]').forEach((b) => b.addEventListener('click', () => startPractice(b.dataset.practice)));
  const d = document.getElementById('examDate');
  if (d) d.onchange = () => { c.examDate = d.value || null; store.save(); render(); };
  document.getElementById('saveGrades')?.addEventListener('click', () => {
    const vals = [...document.querySelectorAll('[data-grade]')].map((i) => Number(i.value));
    if (vals.some((v) => !Number.isFinite(v)) || vals.some((v, i) => i && v <= vals[i - 1])) { toast('Rajojen pitää olla kasvavassa järjestyksessä.'); return; }
    c.gradeOverride = { grades: vals };
    FC.recordHistory(ctx, c, examCfg(), store.today());
    store.save(); toast('Arvosanarajat tallennettu.'); render();
  });
  document.getElementById('resetGrades')?.addEventListener('click', () => { c.gradeOverride = null; store.save(); render(); });
}

// ---------- kertaussivut ----------
// Yksi mallitehtävä: vaiheittain avautuva ratkaisu ja itsearvio.
function exampleCard(t, ex, k, total, T) {
  const sc = cs().selfChecks[selfKey(t.id, k)];
  const title = total > 1 ? `Mallitehtävä ${k + 1}/${total}` : 'Mallitehtävä';
  return `<section class="card review rv-example" data-ex="${k}"><div class="card-head"><h2>${esc(title)}${ex.title ? `: ${md(ex.title)}` : ''}</h2>${ex.source ? `<span class="muted">${esc(ex.source)}</span>` : ''}</div>
    <div class="prompt">${md(ex.prompt, T)}</div>
    ${ex.diagram ? renderDiagram(ex.diagram) : ''}
    <ol class="rv-solution">${ex.steps.map((s, i) => `<li class="rv-step" data-step="${i}" ${i > 0 ? 'hidden' : ''}>${md(s, T)}</li>`).join('')}</ol>
    ${ex.answer ? `<p class="rv-answer" hidden><b>${ex.checklist ? 'Vastauksessa pitää mainita' : 'Vastaus'}:</b> ${md(ex.answer, T)}</p>` : ''}
    <div class="actions left"><button class="btn primary small" data-next>Näytä seuraava vaihe</button><button class="btn small" data-all>Näytä kaikki</button></div>
    <div class="rv-self">
      <p><b>Osasitko ratkaista tehtävän itse?</b> <span class="muted small">Ratkaise ensin paperilla ja vertaa sitten vaiheisiin.</span></p>
      <div class="rv-self-btns" role="group" aria-label="Itsearvio">${[[1, '✓ Osasin'], [0.5, 'Osittain'], [0, 'En osannut']].map(([v, l]) => {
        const on = sc && sc.day === store.today() && sc.score === v;
        return `<button class="btn small${on ? ' primary' : ''}" data-self="${v}" aria-pressed="${on}">${l}</button>`;
      }).join('')}</div>
      <p class="muted small" data-selfmsg>${selfCheckMsg(t.id, k)}</p>
    </div>
    ${aiBlock(t, ex, k)}
  </section>`;
}

// Tekoälyarvio mallitehtävälle: kuva paperiratkaisusta tai kirjoitettu vastaus.
// Kopioi tekstin leikepöydälle; jos selain ei salli, näyttää sen valittuna tekstikentässä (ta).
async function copyOrShow(text, ta, info, okMsg, fallbackMsg) {
  try {
    await navigator.clipboard.writeText(text);
    ta.hidden = true; info.textContent = okMsg;
  } catch {
    ta.value = text; ta.hidden = false; ta.focus(); ta.select();
    info.textContent = fallbackMsg;
  }
}
// Selitä lisää: väärän vastauksen jälkeen kopioitava pyyntö Claude-sovellukseen.
const explainBtn = (i) => `<div class="ai-explain"><button class="btn small" data-explain="${i}">💬 Selitä lisää</button>
    <p class="muted small" data-explaininfo></p><textarea class="ai-text ai-copy" rows="6" readonly hidden></textarea></div>`;
function bindExplain(root, getQ) {
  root.querySelectorAll('[data-explain]').forEach((b) => b.addEventListener('click', () => {
    const box = b.closest('.ai-explain');
    const { q, choice } = getQ(Number(b.dataset.explain));
    copyOrShow(AI.explainPrompt(ctx.data, q, choice), box.querySelector('.ai-copy'), box.querySelector('[data-explaininfo]'),
      'Kopioitu. Liitä Claude-sovellukseen ja kysy jatkokysymyksiä. Mukana ovat kysymys, valintasi, oikea vastaus ja kirjan kohdat.',
      'Kopioi alla oleva teksti (valittu valmiiksi) ja liitä se Claude-sovellukseen.');
  }));
}

// Arviointipyyntö Claude-sovellukseen: kopioi pyyntö, liitä kuva sovelluksessa, kirjaa saadut pisteet.
function chatBlock(ex) {
  const max = ex.points || AI.DEFAULT_POINTS;
  return `<div class="ai-chat">
      <p><b>💬 Arvioi Claude-sovelluksessa</b> <span class="muted small">(${max} p, ei API-avainta)</span></p>
      <div class="actions left"><button class="btn small" data-chatcopy>📋 Kopioi arviointipyyntö</button><button class="btn small" data-chatlog>Kirjaa pisteet</button></div>
      <p class="muted small" data-chatinfo></p>
      <textarea class="ai-text ai-copy" rows="6" readonly hidden></textarea>
      <div class="ai-log" hidden>
        <label class="row"><span>Claude antoi</span><input type="text" class="ai-pts" inputmode="decimal" autocomplete="off" placeholder="esim. 4,5"><span>/ ${max} p</span></label>
        <div class="actions left"><button class="btn primary small" data-chatsave>Kirjaa</button></div>
      </div>
    </div>`;
}
function aiBlock(t, ex, k) {
  if (!AI.hasKey()) return `<div class="rv-ai">${chatBlock(ex)}<p class="muted small">Pelin sisäinen arvio suoraan kuvasta onnistuu omalla Claude API -avaimella, jonka voit lisätä <a href="#/settings">Asetuksissa</a>.</p></div>`;
  const max = ex.points || AI.DEFAULT_POINTS;
  const last = cs().aiGrades?.[selfKey(t.id, k)];
  return `<div class="rv-ai">${chatBlock(ex)}
      <p class="ai-api-head"><b>🤖 Tekoälyarvio pelissä</b> <span class="muted small">(${max} p, API-avain)</span></p>
      <div class="actions left">
        <label class="btn small file">📷 Kuvaa ratkaisu<input type="file" accept="image/*" capture="environment" multiple hidden data-aiimg></label>
        <label class="btn small file">🖼️ Valitse kuvia<input type="file" accept="image/*" multiple hidden data-aiimg></label>
        <button class="btn small" data-aitext>✍️ Kirjoita vastaus</button>
      </div>
      <div class="ai-input" hidden>
        <textarea class="ai-text" rows="7" placeholder="${ex.checklist ? 'Kirjoita vastauksesi kuten tentissä.' : 'Kirjoita ratkaisusi välivaiheineen. Kaavat voi kirjoittaa vapaasti, esim. rho(k) = phi^k.'}"></textarea>
      </div>
      <p class="muted small" data-aiinfo></p>
      <div class="actions left"><button class="btn primary small" data-aigo hidden>Arvioi</button></div>
      <div data-airesult>${last ? aiResultHtml(last.result, true) : ''}</div>
    </div>`;
}
const AI_ICON = { ok: '✓', partial: '◐', missing: '○', wrong: '✗' };
function aiResultHtml(r, old = false) {
  const T = { terms: new Set() };
  return `<div class="ai-result">
    <div class="ai-score"><b>${fmt1(r.points)} / ${r.max} p</b>${old ? ' <span class="muted small">edellinen arvio</span>' : ''}</div>
    ${r.readable === false ? '<p class="muted">Ratkaisua ei voitu lukea.</p>' : ''}
    <ul class="ai-criteria">${(r.criteria || []).map((c) => `<li class="ai-${esc(c.status)}"><span class="ai-icon" aria-hidden="true">${AI_ICON[c.status] || '·'}</span><div><b>${md(c.criterion, T)}</b><br>${md(c.comment, T)}</div></li>`).join('')}</ul>
    <p>${md(r.summary, T)}</p>
    ${r.next_step ? `<p><b>Seuraavaksi:</b> ${md(r.next_step, T)}</p>` : ''}
    <p class="muted small">${esc(r.model || AI.MODEL)}${r.cost ? ` · noin ${r.cost.toFixed(2).replace('.', ',')} $` : ''} · tekoälyn arvio voi erehtyä, vertaa mallivastaukseen.</p>
  </div>`;
}
function refreshSelf(card, topicId, k) {
  card.querySelectorAll('[data-self]').forEach((x) => { x.classList.remove('primary'); x.setAttribute('aria-pressed', 'false'); });
  const msg = card.querySelector('[data-selfmsg]');
  if (msg) msg.innerHTML = selfCheckMsg(topicId, k);
}
function bindChat(card, topicId, k, ex, onDone) {
  const box = card.querySelector('.ai-chat');
  if (!box) return;
  const max = ex.points || AI.DEFAULT_POINTS;
  const info = box.querySelector('[data-chatinfo]'), copyTa = box.querySelector('.ai-copy');
  const log = box.querySelector('.ai-log'), pts = box.querySelector('.ai-pts');
  const showLog = () => { log.hidden = false; };
  box.querySelector('[data-chatcopy]').addEventListener('click', async () => {
    await copyOrShow(AI.chatPrompt(ctx.data, ex), copyTa, info,
      'Kopioitu. Liitä pyyntö Claude-sovellukseen, lisää kuva ratkaisustasi (tai kirjoita vastaus perään) ja lähetä. Kirjaa saamasi pisteet sitten tähän.',
      'Kopioi alla oleva teksti (valittu valmiiksi), liitä se Claude-sovellukseen ja lisää kuva ratkaisustasi.');
    showLog();
  });
  box.querySelector('[data-chatlog]').addEventListener('click', () => { showLog(); pts.focus(); });
  box.querySelector('[data-chatsave]').addEventListener('click', () => {
    const v = Math.round(parseFloat(String(pts.value).replace(',', '.')) * 2) / 2;
    if (!(v >= 0 && v <= max)) { info.textContent = `Anna pisteet väliltä 0–${max}.`; return; }
    recordSelfCheck(topicId, k, v / max, { points: v, max });
    refreshSelf(card, topicId, k);
    onDone?.();
    info.textContent = `Kirjattu ${fmt1(v)} / ${max} p.`;
    log.hidden = true; pts.value = '';
  });
}
function bindAi(card, topicId, k, ex, onDone) {
  bindChat(card, topicId, k, ex, onDone);
  const box = card.querySelector('.rv-ai');
  if (!box || !AI.hasKey()) return;
  const info = box.querySelector('[data-aiinfo]'), go = box.querySelector('[data-aigo]');
  const inputBox = box.querySelector('.ai-input'), ta = box.querySelector('.ai-text'), out = box.querySelector('[data-airesult]');
  let images = [];
  box.querySelectorAll('[data-aiimg]').forEach((inp) => inp.addEventListener('change', () => {
    images = [...inp.files].slice(0, 4);
    inputBox.hidden = true;
    info.textContent = images.length ? `${images.length} kuva${images.length > 1 ? 'a' : ''} valittu.` : '';
    go.hidden = !images.length;
  }));
  box.querySelector('[data-aitext]').addEventListener('click', () => {
    images = [];
    inputBox.hidden = false; go.hidden = false; info.textContent = '';
    ta.focus();
  });
  go.addEventListener('click', async () => {
    const text = ta.value.trim();
    if (!images.length && text.length < 10) { info.textContent = 'Kirjoita vastaus tai valitse kuva ensin.'; return; }
    if (!navigator.onLine) { info.textContent = 'Tekoälyarvio tarvitsee verkkoyhteyden.'; return; }
    go.disabled = true;
    info.textContent = 'Arvioidaan… tämä voi kestää minuutin.';
    try {
      const input = images.length ? { images: await Promise.all(images.map((f) => AI.imageToBase64(f))) } : { text };
      const r = await AI.grade(ctx.data, ex, input);
      out.innerHTML = aiResultHtml(r);
      const c = cs();
      (c.aiGrades ||= {})[selfKey(topicId, k)] = { day: store.today(), result: r };
      recordSelfCheck(topicId, k, r.max ? r.points / r.max : 0, { points: r.points, max: r.max });
      refreshSelf(card, topicId, k);
      onDone?.();
      info.textContent = '';
    } catch (e) {
      info.textContent = e.message;
    } finally {
      go.disabled = false;
    }
  });
}
function viewReview(topicId) {
  const t = ctx.topics.find((x) => x.id === topicId);
  if (!t || !t.review) return null;
  const rv = t.review;
  const seen = new Set();
  const T = { terms: seen };
  const examples = rv.examples || (rv.example ? [rv.example] : []);
  const topicRefs = allRefs().filter((r) => r.topic === t.id && r.kind !== 'Luku' && r.text);
  return `
  <header class="top slim"><a class="back" href="#/map">‹ Kartta</a><h1>${esc(t.name)}</h1><p class="muted">${esc(t.ref || '')} · kertaus</p></header>
  ${rv.summary?.length ? `<section class="card review"><div class="card-head"><h2>Tiivistelmä</h2></div><ul class="rv-list">${rv.summary.map((s) => `<li>${md(s, T)}</li>`).join('')}</ul></section>` : ''}
  ${(rv.strategies || []).map((s) => `<section class="card review"><div class="card-head"><h2>${esc(s.title)}</h2></div><ol class="rv-steps">${s.steps.map((x) => `<li>${md(x, T)}</li>`).join('')}</ol></section>`).join('')}
  ${examples.map((ex, k) => exampleCard(t, ex, k, examples.length, T)).join('')}
  ${topicRefs.length ? `<section class="card review"><div class="card-head"><h2>Aiheen lauseet</h2><a class="muted small" href="#/refs/${esc(t.id)}">kaikki sivunumeroineen ›</a></div>
    <ul class="ref-list">${topicRefs.map((r) => `<li><button type="button" class="xref" data-ref="${esc(r.id)}">${esc(refLabel(r))}</button> ${esc(r.title)}${r.page ? ` <span class="muted small">s. ${r.page}</span>` : ''}</li>`).join('')}</ul></section>` : ''}
  <div class="actions"><button class="btn primary" data-practice="${esc(t.id)}">Harjoittele aihetta</button><a class="btn" href="#/map">Takaisin karttaan</a></div>
  ${nav('map')}`;
}
function bindReview(topicId) {
  const tt = ctx.topics.find((x) => x.id === topicId);
  const examples = tt?.review ? (tt.review.examples || (tt.review.example ? [tt.review.example] : [])) : [];
  document.querySelectorAll('[data-practice]').forEach((b) => b.addEventListener('click', () => startPractice(b.dataset.practice)));
  document.querySelectorAll('.rv-example').forEach((card) => {
    const k = Number(card.dataset.ex);
    card.querySelectorAll('[data-self]').forEach((b) => b.addEventListener('click', () => {
      recordSelfCheck(topicId, k, Number(b.dataset.self));
      card.querySelectorAll('[data-self]').forEach((x) => {
        const on = x === b;
        x.classList.toggle('primary', on);
        x.setAttribute('aria-pressed', String(on));
      });
      card.querySelector('[data-selfmsg]').innerHTML = selfCheckMsg(topicId, k);
      if (navigator.vibrate && store.load().settings.vibrate) navigator.vibrate(15);
    }));
    bindSteps(card);
    bindAi(card, topicId, k, examples[k]);
  });
}
// Vaiheittain avautuva mallivastaus (kertaussivut ja harjoitustentit).
function bindSteps(card) {
  const steps = [...card.querySelectorAll('.rv-step')];
  const answer = card.querySelector('.rv-answer');
  const btn = card.querySelector('[data-next]');
  const done = () => { if (answer) answer.hidden = false; btn?.remove(); card.querySelector('[data-all]')?.remove(); };
  btn?.addEventListener('click', () => {
    const next = steps.find((s) => s.hidden);
    if (next) { next.hidden = false; next.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    btn.textContent = 'Näytä seuraava vaihe';
    if (!steps.some((s) => s.hidden)) done();
  });
  card.querySelector('[data-all]')?.addEventListener('click', () => { steps.forEach((s) => { s.hidden = false; }); done(); });
  if (!steps.some((s) => s.hidden)) done();
}

// ---------- harjoitustentit ----------
// Kurssipaketin kenttä mockExams = { intro, exams: [{ id, title, description, tasks: [{ title, points, topics, refs,
// prompt, steps, answer, checklist }] }] }. Tehtävän pisteet kirjataan sen ensimmäisen aiheen itsearvioksi, joten ne
// vaikuttavat osaamiseen ja tenttiennusteeseen kuten kertaussivujen mallitehtävät.
const mockData = () => ctx.data.mockExams;
const mockKey = (exam, i) => `m.${exam.id}.${i + 1}`;
const taskMax = (task) => task.points || AI.DEFAULT_POINTS;
function mockPoints(exam, task, i) {
  const sc = cs().selfChecks[selfKey(task.topics[0], mockKey(exam, i))];
  if (!sc) return null;
  const max = taskMax(task);
  return sc.ai ? sc.ai.points * max / (sc.ai.max || max) : sc.score * max;
}
function mockSummaryHtml(exam) {
  const pts = exam.tasks.map((t, i) => mockPoints(exam, t, i));
  const done = pts.filter((p) => p !== null);
  const max = exam.tasks.reduce((s, t) => s + taskMax(t), 0);
  if (!done.length) return `<span class="muted">Ei vielä kirjattuja pisteitä · ${exam.tasks.length} tehtävää, ${max} p</span>`;
  const sum = done.reduce((s, p) => s + p, 0);
  const cfg = examCfg();
  const g = done.length === pts.length && cfg && Math.abs(cfg.maxPoints - max) < 0.01 ? FC.gradeFor(sum, cfg) : null;
  return `<b>${fmt1(sum)} / ${max} p</b>${done.length < pts.length ? ` <span class="muted">· ${done.length}/${pts.length} tehtävää kirjattu</span>` : ''}${g !== null ? ` · <b>${g ? `arvosana ${g}` : 'hylätty'}</b>` : ''}`;
}
// refs-avain luettavaksi viittaukseksi, joka linkittyy: "4.4" → "Lause 4.4", "§8.2" → "Luku 8.2".
function refText(k) {
  const r = getRef(k);
  if (!r) return k;
  if (k.startsWith('§')) return `Luku ${k.slice(1)}`;
  return /\s/.test(k) ? k : `${r.kind} ${k}`;
}
function topicLinks(task) {
  return (task.topics || []).map((id) => ctx.topics.find((t) => t.id === id)).filter(Boolean)
    .map((t) => `<a class="mock-topic" href="#/review/${esc(t.id)}">📘 ${esc(t.name)}</a>`).join('');
}
function mockTaskCard(exam, task, i, T) {
  const max = taskMax(task);
  const k = mockKey(exam, i);
  return `<section class="card review rv-example mock-task" data-task="${i}">
    <div class="card-head"><h2>Tehtävä ${i + 1}${task.title ? `: ${md(task.title)}` : ''}</h2><span class="muted">${max} p</span></div>
    <div class="prompt">${task.prompt.split(/\s(?=\([b-h]\) )/).map((x) => `<p>${md(x, T)}</p>`).join('')}</div>
    <div class="mock-theory"><span class="muted small">Teoria:</span>${topicLinks(task)}${task.refs?.length ? `<span class="mock-refs">${md(task.refs.map(refText).join(', '), T)}</span>` : ''}</div>
    <ol class="rv-solution">${task.steps.map((s) => `<li class="rv-step" hidden>${md(s, T)}</li>`).join('')}</ol>
    ${task.answer ? `<p class="rv-answer" hidden><b>${task.checklist ? 'Vastauksessa pitää mainita' : 'Vastaus'}:</b> ${md(task.answer, T)}</p>` : ''}
    <div class="actions left"><button class="btn small" data-next>Näytä mallivastauksen 1. vaihe</button><button class="btn small" data-all>Näytä koko mallivastaus</button></div>
    <p class="muted small" data-selfmsg>${selfCheckMsg(task.topics[0], k)}</p>
    ${aiBlock({ id: task.topics[0] }, task, k)}
  </section>`;
}
function viewMock(arg) {
  const M = mockData();
  if (!M?.exams?.length) return null;
  const T = { terms: new Set() };
  if (!arg) {
    return `
  <header class="top slim"><a class="back" href="#/home">‹ Koti</a><h1>Harjoitustentit</h1><p class="muted">${M.exams.length} tenttiä mallivastauksineen</p></header>
  ${M.intro ? `<section class="card review"><p>${md(M.intro, T)}</p></section>` : ''}
  ${M.exams.map((ex) => `<a class="card mock-card" href="#/mock/${esc(ex.id)}">
    <div class="card-head"><h2>${esc(ex.title)}</h2><span class="mock-sum">${mockSummaryHtml(ex)}</span></div>
    ${ex.description ? `<p class="muted">${md(ex.description, T)}</p>` : ''}
    <ol class="mock-list">${ex.tasks.map((t) => `<li>${md(t.title || '', T)} <span class="muted small">${taskMax(t)} p · ${(t.topics || []).map((id) => esc(ctx.topics.find((x) => x.id === id)?.name || id)).join(', ')}</span></li>`).join('')}</ol>
  </a>`).join('')}
  ${nav('home')}`;
  }
  const exam = M.exams.find((e) => e.id === arg);
  if (!exam) return null;
  return `
  <header class="top slim"><a class="back" href="#/mock">‹ Harjoitustentit</a><h1>${esc(exam.title)}</h1>${exam.description ? `<p class="muted">${md(exam.description, T)}</p>` : ''}</header>
  <section class="card mock-head">
    <p>Ratkaise tehtävät ensin paperilla kuten tentissä, ja avaa mallivastaus vasta sitten. Arvioi ratkaisusi mallivastausta vasten tai Claude-sovelluksella, ja kirjaa pisteet tehtävän alle. Pisteet lasketaan aiheen osaamiseen ja tenttiennusteeseen.</p>
    <p class="mock-total">Pisteet: <span data-mocksum>${mockSummaryHtml(exam)}</span></p>
  </section>
  ${exam.tasks.map((t, i) => mockTaskCard(exam, t, i, T)).join('')}
  <div class="actions"><a class="btn" href="#/mock">Kaikki harjoitustentit</a></div>
  ${nav('home')}`;
}
function bindMock(arg) {
  const exam = mockData()?.exams?.find((e) => e.id === arg);
  if (!exam) return;
  const sum = document.querySelector('[data-mocksum]');
  document.querySelectorAll('.mock-task').forEach((card) => {
    const i = Number(card.dataset.task);
    const task = exam.tasks[i];
    bindSteps(card);
    bindAi(card, task.topics[0], mockKey(exam, i), task, () => { sum.innerHTML = mockSummaryHtml(exam); });
  });
}

// Näppäimistö: 1–4 valitsee, Enter jatkaa
document.addEventListener('keydown', (e) => {
  if (document.querySelector('.sheet-backdrop')) {
    if (e.key === 'Escape') { e.preventDefault(); closeTerm(); }
    return; // käsitepaneelin ollessa auki pelinäppäimet eivät toimi
  }
  if (!session || $app.dataset.view !== 'play' || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  const s = session;
  const item = s.queue[s.i];
  if (/^[1-9]$/.test(e.key)) {
    const k = Number(e.key) - 1;
    if (k < item.q.choices.length) { e.preventDefault(); answer(k); }
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (s.mode === 'exam') { if (s.i < s.queue.length - 1) { s.i++; render(); } return; }
    if (s.state === 'question' && item.q.calcFirst && !s.revealed) { s.revealed = true; render(); }
    else if (s.state === 'feedback') next();
  } else if (s.mode === 'exam' && e.key === 'ArrowLeft' && s.i > 0) { s.i--; render(); }
  else if (s.mode === 'exam' && e.key === 'ArrowRight' && s.i < s.queue.length - 1) { s.i++; render(); }
});

async function switchCourse(id) {
  const entry = index.courses.find((c) => c.id === id);
  if (!entry) throw new Error(`Kurssia ${id} ei löydy luettelosta content/index.json.`);
  store.useCourse(entry.id);
  ctx = await E.loadCourse(entry);
  setGlossary(ctx.data.glossary);
  setRefs(ctx.data.refs);
}

// Etusivu (ilman kurssia): kurssilista. Jokaisella kurssilla on oma osoite <id>/ ja oma tallennus.
function viewCourseList() {
  const rows = index.courses.map((x) => {
    const c = store.peek(x.id);
    const n = c ? Object.values(c.topicStats || {}).reduce((a, t) => a + t.n, 0) : 0;
    return `<a class="card course-card" href="${esc(new URL(`${x.id}/`, ROOT_URL).href)}">
      <span class="course-code">${esc(x.code)}</span><b>${esc(x.title)}</b>
      <span class="muted small">${n ? `${n} vastausta` : 'Ei vielä aloitettu'}</span>
    </a>`;
  }).join('');
  return `
  <header class="top"><h1>Kurssipeli</h1><p class="muted">Valitse kurssi. Jokaisella kurssilla on oma osoite ja oma edistymisensä.</p></header>
  <div class="course-list">${rows}</div>
  <p class="muted small">Puhelimen aloitusnäytölle: avaa kurssi ja valitse selaimen valikosta <i>Lisää Koti-valikkoon</i>. Kurssin osoite on muotoa <code>${esc(new URL('kurssikoodi/', ROOT_URL).href)}</code>.</p>`;
}

// Poistaa service workerit ja välimuistit (ei localStoragea) ja lataa sivun uudelleen.
async function clearCacheAndReload() {
  try {
    for (const r of (await navigator.serviceWorker?.getRegistrations()) || []) await r.unregister();
    for (const k of await caches.keys()) await caches.delete(k);
  } catch (e) { console.warn(e); }
  location.reload();
}

async function boot() {
  try {
    index = await E.loadIndex();
    if (!COURSE) { $app.dataset.view = 'courses'; $app.innerHTML = viewCourseList(); return; }
    await switchCourse(COURSE);
    window.addEventListener('hashchange', render);
    render();
  } catch (e) {
    console.error(e);
    $app.innerHTML = `<div class="boot-error"><h1>Lataus epäonnistui</h1><p>${esc(e.message)}</p><p>Jos peli toimi aiemmin, selaimessa on todennäköisesti vanha versio välimuistissa. Edistymisesi säilyy.</p><p><button class="btn primary" id="clearCache">Tyhjennä välimuisti ja lataa uudelleen</button></p><p class="muted small">Paikallisesti: käynnistä peli palvelimen kautta (esim. <code>python3 -m http.server</code>).</p></div>`;
    document.getElementById('clearCache').onclick = clearCacheAndReload;
  }
}

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register(new URL('sw.js', import.meta.url), { scope: ROOT_URL }).then((reg) => {
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw?.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          const bar = document.createElement('div');
          bar.className = 'toast show update';
          bar.innerHTML = 'Uusi sisältö saatavilla. <button class="link">Päivitä</button>';
          bar.querySelector('button').onclick = () => { if (nw.state === 'activated') location.reload(); else { updateRequested = true; nw.postMessage('skipWaiting'); } };
          document.body.appendChild(bar);
        }
      });
    });
  }).catch((e) => console.warn('Service worker ei rekisteröitynyt', e));
  let updateRequested = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (updateRequested) { updateRequested = false; location.reload(); } });
}

boot();
