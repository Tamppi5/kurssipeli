// Edistymisen tallennus localStorageen sekä vienti ja tuonti JSON-tiedostona.
const KEY = 'kurssipeli.v1';
export const SCHEMA = 1;

export function today(d = new Date()) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
export function addDays(dateStr, k) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return today(new Date(y, m - 1, d + k));
}

function fresh() {
  return {
    schema: SCHEMA,
    settings: { vibrate: true, unlockAll: false, course: null },
    courses: {},
    activity: {},
    streak: { last: null, count: 0, best: 0 },
    reports: [],
  };
}

export function emptyCourse() {
  return {
    levels: {},      // "t1:3" tai "t1:boss" -> { stars, best }
    srs: {},         // "d:<id>" tai "g:<gen>:<level>" -> { box, due, topic, n, right }
    elo: {},         // aihe -> luokitus
    topicStats: {},  // aihe -> { n, right }
    errors: {},      // virhetunniste -> { n, label }
    hidden: [],      // ilmoitetut (piilotetut) pakan kysymykset
    daily: {},       // "VVVV-KK-PP" -> { easy: {right, total}, medium: ..., hard: ... }
    exams: [],
    forecast: {},       // "VVVV-KK-PP" -> { pts, lo, hi } tenttiennusteen historia
    examDate: null,     // tenttipäivä "VVVV-KK-PP"
    gradeOverride: null, // { grades: [5 alarajaa] } käyttäjän omat arvosanarajat
    selfChecks: {},     // aihe -> { day, score, before: {...}, log: [{ day, score }] } mallitehtävän itsearviot
  };
}

let state = null;

export function load() {
  if (state) return state;
  try {
    const raw = localStorage.getItem(KEY);
    state = raw ? JSON.parse(raw) : fresh();
  } catch {
    state = fresh();
  }
  state = { ...fresh(), ...state, settings: { ...fresh().settings, ...(state.settings || {}) } };
  return state;
}

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('Tallennus epäonnistui', e); }
}

export function course(id) {
  const s = load();
  if (!s.courses[id]) s.courses[id] = emptyCourse();
  const c = s.courses[id];
  for (const [k, v] of Object.entries(emptyCourse())) if (c[k] === undefined) c[k] = v;
  return c;
}

export function exportJSON() {
  return JSON.stringify({ app: 'kurssipeli', exported: new Date().toISOString(), data: load() }, null, 2);
}

export function importJSON(text) {
  const obj = JSON.parse(text);
  const data = obj && obj.app === 'kurssipeli' ? obj.data : obj;
  if (!data || typeof data !== 'object' || !data.courses || !data.settings) throw new Error('Tiedosto ei ole kurssipelin edistymistiedosto.');
  state = { ...fresh(), ...data };
  save();
  return state;
}

export function resetAll() {
  const keepSettings = load().settings;
  state = fresh();
  state.settings = { ...state.settings, ...keepSettings };
  save();
}

// Päivän vastausmäärät
export function logAnswer(correct) {
  const s = load();
  const d = today();
  const a = s.activity[d] || (s.activity[d] = { answers: 0, right: 0 });
  a.answers++;
  if (correct) a.right++;
}

// Päiväputki: päivät, joina ainakin yksi päivän pulman taso on pelattu
export function touchStreak() {
  const s = load();
  const d = today();
  if (s.streak.last === d) return;
  s.streak.count = s.streak.last === addDays(d, -1) ? s.streak.count + 1 : 1;
  s.streak.last = d;
  s.streak.best = Math.max(s.streak.best || 0, s.streak.count);
}
export function currentStreak() {
  const s = load();
  const d = today();
  if (s.streak.last === d || s.streak.last === addDays(d, -1)) return s.streak.count;
  return 0;
}
