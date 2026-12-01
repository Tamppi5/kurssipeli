// Oppimisen mallit: Leitner-kertaus, Elo-luokitus ja osaamisprosentti.

const DAY = 24 * 3600 * 1000;
// laatikko -> väli päivinä (laatikko 1 = väärin mennyt)
export const INTERVALS = [0, 1, 3, 7, 16, 35];

export function srsUpdate(rec, correct, now = Date.now()) {
  const r = rec || { box: 0, due: 0, n: 0, right: 0 };
  const day = new Date(now).toDateString();
  r.n = (r.n || 0) + 1;
  if (!correct) {
    r.box = 1;
    r.due = now + INTERVALS[1] * DAY;
  } else {
    r.right = (r.right || 0) + 1;
    if (r.box === 0) {
      r.box = 2;
      r.due = now + INTERVALS[2] * DAY;
    } else if (r.lastDay !== day) {
      r.box = Math.min(5, r.box + 1);
      r.due = now + INTERVALS[r.box] * DAY;
    }
    // Samana päivänä toistuva oikea vastaus (tason lopun uusinta tai saman generaattorin
    // uusi kysymys) ei nosta laatikkoa: väärin mennyt palaa silti huomenna.
  }
  r.last = now;
  r.lastDay = day;
  return r;
}

export function isDue(rec, now = Date.now()) {
  return rec && rec.box >= 1 && rec.box < 5 && rec.due <= now;
}

// Elo: aiheen luokitus R ja kysymyksen vaikeusluku D
export const ELO_START = 1000;
export const difficulty = (level) => 700 + 150 * level;
export function eloExpected(R, D) { return 1 / (1 + 10 ** ((D - R) / 400)); }
// correct: true/false tai pistemäärä 0–1 (esim. 0,5 = osittain, mallitehtävän itsearvio)
export function eloUpdate(R, level, correct, K = 32) {
  const r = R ?? ELO_START;
  const score = typeof correct === 'number' ? correct : correct ? 1 : 0;
  return Math.round(r + K * (score - eloExpected(r, difficulty(level))));
}
// Haastetilan tavoitetaso: vähän nykyisen luokituksen yläpuolelta
export function targetLevel(R, rng = Math.random) {
  const target = (R ?? ELO_START) + 50 + 100 * rng();
  return Math.max(1, Math.min(5, Math.round((target - 700) / 150)));
}

// Osaamisprosentti: puolet kertauslaatikoista, puolet luokituksesta
export function mastery(courseState, topic) {
  const recs = Object.values(courseState.srs).filter((r) => r.topic === topic);
  const R = courseState.elo[topic];
  if (!recs.length && R === undefined) return 0;
  const srsPart = recs.length ? recs.reduce((s, r) => s + r.box / 5, 0) / recs.length : 0;
  const eloPart = Math.max(0, Math.min(1, ((R ?? ELO_START) - 850) / 600));
  // vähän nähtyjen aiheiden luottamus pienempi
  const coverage = Math.min(1, recs.length / 8);
  return Math.round(100 * coverage * (0.5 * srsPart + 0.5 * eloPart));
}

export function starsFor(accuracy) {
  if (accuracy >= 1) return 3;
  if (accuracy >= 0.8) return 2;
  if (accuracy >= 0.6) return 1;
  return 0;
}
