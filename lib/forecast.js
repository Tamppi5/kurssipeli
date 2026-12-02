// Tenttiennuste: arvio tenttipisteistä ja arvosanasta aiheittaisten luokitusten perusteella.
//
// Kurssipaketin kenttä "exam":
//   { "maxPoints": 24, "grades": [12, 14.4, 16.8, 19.2, 21.6],   // arvosanojen 1–5 alarajat pisteinä
//     "weights": { "t1": 2, "t2": 5, ... },                     // aiheen odotetut pisteet tentissä (summa = maxPoints)
//     "basis": "mistä painot on päätelty" }
//
// Malli: aiheen t luokitus R_t (Elo) antaa todennäköisyyden vastata oikein tenttitason (taso 4,5)
// kysymykseen. Monivalinnassa arvaamalla osuu 1/4, joten todennäköisyys "osaa ratkaista" on
// p_t = max(0, (P_oikein - 1/4) / (3/4)). Arvio = Σ_t w_t · p_t. Epävarmuus kutistuu, kun aiheesta
// kertyy vastauksia. Arvio on monivalinnan pohjalta yleensä hieman optimistinen; koeharjoitukset
// näytetään käyrällä erikseen vertailuksi. Kertaussivun mallitehtävän itsearviot (osasin 1, osittain ½,
// en osannut 0) yhdistetään p_t:hen: p = (3·p_Elo + 2·Σ arviot) / (3 + 2·arvioiden määrä), enintään 3 viimeisintä
// aiheen kaikista mallitehtävistä.
import { eloExpected, difficulty, ELO_START } from './learning.js';

export const EXAM_LEVEL = 4.5;
const GUESS = 0.25;
const PRIOR = 3, SELF_WEIGHT = 2;

export function examConfig(course, override) {
  const ex = course.exam;
  if (!ex) return null;
  const grades = override?.grades?.length === 5 ? override.grades : ex.grades;
  return { ...ex, grades };
}

// Aiheen kaikkien mallitehtävien itsearviot aikajärjestyksessä (avaimet "<aihe>" ja "<aihe>:<n>").
export function selfLogs(cs, topic) {
  return Object.entries(cs.selfChecks || {})
    .filter(([k, v]) => (v.topic || k.split(':')[0]) === topic)
    .flatMap(([, v]) => v.log || [])
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}

export function estimate(ctx, cs, cfg) {
  const D = difficulty(EXAM_LEVEL);
  const perTopic = ctx.topics.map((t) => {
    const w = cfg.weights[t.id] || 0;
    const R = cs.elo[t.id] ?? ELO_START;
    const n = cs.topicStats[t.id]?.n || 0;
    const pc = eloExpected(R, D);
    const pElo = Math.max(0, (pc - GUESS) / (1 - GUESS));
    // Mallitehtävän itsearviot ovat suoraa näyttöä tenttitehtävän ratkaisemisesta: kolme viimeisintä
    // (yksi per päivä) painavat kukin SELF_WEIGHT verran, monivalintaan perustuva arvio PRIOR verran.
    const checks = selfLogs(cs, t.id).slice(-3);
    const p = checks.length
      ? (PRIOR * pElo + SELF_WEIGHT * checks.reduce((s, x) => s + x.score, 0)) / (PRIOR + SELF_WEIGHT * checks.length)
      : pElo;
    // epävarmuus: vähän vastauksia -> leveä väli (beta-tyyppinen arvio)
    const sd = Math.sqrt((p * (1 - p) + 0.05) / (n + 3));
    return { topic: t.id, name: t.name, w, R, n, p, pts: w * p, lost: w * (1 - p), sd };
  });
  const pts = perTopic.reduce((s, x) => s + x.pts, 0);
  const sd = Math.sqrt(perTopic.reduce((s, x) => s + (x.w * x.sd) ** 2, 0));
  const lo = Math.max(0, pts - 1.64 * sd), hi = Math.min(cfg.maxPoints, pts + 1.64 * sd);
  return { pts, lo, hi, grade: gradeFor(pts, cfg), perTopic };
}

export function gradeFor(points, cfg) {
  return cfg.grades.filter((g) => points >= g - 1e-9).length; // 0 = hylätty
}

// Tallentaa päivän arvion historiaan (sama päivä ylikirjoitetaan).
export function recordHistory(ctx, cs, cfg, day) {
  if (!cfg) return;
  const e = estimate(ctx, cs, cfg);
  cs.forecast = cs.forecast || {};
  cs.forecast[day] = { pts: +e.pts.toFixed(2), lo: +e.lo.toFixed(2), hi: +e.hi.toFixed(2) };
}

const dayNum = (d) => Math.round(new Date(d + 'T12:00:00').getTime() / 86400000);

// Lineaarinen trendi viimeisistä 14 päivästä, jatkettuna tenttipäivään.
export function projection(history, examDate, cfg) {
  const days = Object.keys(history).sort().slice(-14);
  if (days.length < 3 || !examDate) return null;
  const xs = days.map(dayNum), ys = days.map((d) => history[d].pts);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
  const sxx = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  if (sxx === 0) return null;
  const slope = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / sxx;
  const lastX = xs[xs.length - 1], lastY = ys[ys.length - 1];
  const ex = dayNum(examDate);
  if (ex <= lastX) return null;
  const y = Math.max(0, Math.min(cfg.maxPoints, lastY + slope * (ex - lastX)));
  return { from: days[days.length - 1], fromPts: lastY, to: examDate, pts: y, perDay: slope };
}

export function daysUntil(dateStr, today) {
  if (!dateStr) return null;
  return dayNum(dateStr) - dayNum(today);
}
