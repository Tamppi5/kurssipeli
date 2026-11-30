// Generaattorien yhteiset apuvälineet: matriisit murtoluvuilla, lineaariset yhtälöryhmät,
// graafit, LaTeX-muotoilu ja vaihtoehtojen kokoaminen tyypillisistä virheistä.
import { Fraction, F, ZERO, ONE, fsum } from './fraction.js';

export { Fraction, F, ZERO, ONE, fsum };

// Heitetään, kun parametreista ei synny kelvollista tehtävää; kääre arpoo uudet.
export class Retry extends Error {
  constructor(msg = 'retry') { super(msg); this.name = 'Retry'; }
}
export function need(cond, msg) { if (!cond) throw new Retry(msg); }

export function withRetry(fn, tries = 400) {
  return (rng, level) => {
    let last;
    for (let i = 0; i < tries; i++) {
      try { return fn(rng, level); } catch (e) {
        if (!(e instanceof Retry)) throw e;
        last = e;
      }
    }
    throw new Error('Generaattori ei löytänyt kelvollisia parametreja: ' + (last && last.message));
  };
}

// ---------- Matriisit ----------
export const identity = (n) => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? ONE : ZERO)));
export const zeros = (n, m = n) => Array.from({ length: n }, () => Array.from({ length: m }, () => ZERO));
export function matMul(A, B) {
  const n = A.length, m = B[0].length, k = B.length;
  const C = zeros(n, m);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    let s = ZERO;
    for (let r = 0; r < k; r++) if (!A[i][r].isZero() && !B[r][j].isZero()) s = s.add(A[i][r].mul(B[r][j]));
    C[i][j] = s;
  }
  return C;
}
export function matPow(P, t) {
  let R = identity(P.length);
  for (let i = 0; i < t; i++) R = matMul(R, P);
  return R;
}
export function matAdd(A, B) { return A.map((row, i) => row.map((x, j) => x.add(B[i][j]))); }
export function transpose(A) { return A[0].map((_, j) => A.map((row) => row[j])); }
export function vecMat(v, P) {
  return P[0].map((_, j) => fsum(v.map((vi, i) => vi.mul(P[i][j]))));
}
export function dot(u, v) { return fsum(u.map((x, i) => x.mul(v[i]))); }

// Gaussin eliminointi: ratkaisee A x = b tarkasti. Heittää Retry, jos singulaarinen.
export function solveLinear(A, b) {
  const n = A.length;
  const M = A.map((row, i) => [...row.map(F), F(b[i])]);
  for (let c = 0; c < n; c++) {
    let p = -1;
    for (let r = c; r < n; r++) if (!M[r][c].isZero()) { p = r; break; }
    if (p < 0) throw new Retry('singular');
    [M[c], M[p]] = [M[p], M[c]];
    const piv = M[c][c];
    for (let j = c; j <= n; j++) M[c][j] = M[c][j].div(piv);
    for (let r = 0; r < n; r++) {
      if (r === c || M[r][c].isZero()) continue;
      const f = M[r][c];
      for (let j = c; j <= n; j++) M[r][j] = M[r][j].sub(f.mul(M[c][j]));
    }
  }
  return M.map((row) => row[n]);
}

// Tasapainojakauma: pi P = pi, sum pi = 1 (oletus: ratkaisu yksikäsitteinen).
export function stationary(P) {
  const n = P.length;
  // (P^T - I) pi^T = 0, viimeinen yhtälö korvataan normituksella
  const A = zeros(n);
  const b = Array(n).fill(ZERO);
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < n; j++) A[i][j] = P[j][i].sub(i === j ? ONE : ZERO);
  for (let j = 0; j < n; j++) A[n - 1][j] = ONE;
  b[n - 1] = ONE;
  return solveLinear(A, b);
}

// Generaattorimatriisin Q tasapainojakauma: pi Q = 0, sum pi = 1.
export function stationaryQ(Q) {
  const n = Q.length;
  const A = zeros(n);
  const b = Array(n).fill(ZERO);
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < n; j++) A[i][j] = Q[j][i];
  for (let j = 0; j < n; j++) A[n - 1][j] = ONE;
  b[n - 1] = ONE;
  return solveLinear(A, b);
}

// ---------- Satunnaiset siirtymämatriisit ----------
// Jakaa luvun d k:hon positiiviseen osaan.
export function splitInt(rng, d, k) {
  if (k > d) throw new Retry('split');
  const cuts = rng.sample([...Array(d - 1).keys()].map((x) => x + 1), k - 1).sort((a, b) => a - b);
  const parts = [];
  let prev = 0;
  for (const c of [...cuts, d]) { parts.push(c - prev); prev = c; }
  return parts;
}

// Satunnainen rivi: nimittäjä valitaan joukosta dens, nollasta poikkeavia alkioita 1..maxNz.
export function randomRow(rng, n, i, { dens = [2, 3, 4], minNz = 1, maxNz = 3, allowSelf = true, forbid = [] } = {}) {
  const d = rng.pick(dens);
  const cols = [...Array(n).keys()].filter((j) => (allowSelf || j !== i) && !forbid.includes(j));
  const k = Math.min(rng.int(minNz, Math.min(maxNz, cols.length)), d);
  need(k >= 1 && cols.length >= 1, 'row');
  const chosen = rng.sample(cols, k);
  const parts = splitInt(rng, d, k);
  const row = Array(n).fill(ZERO);
  chosen.forEach((j, idx) => { row[j] = F(parts[idx], d); });
  return row;
}

export function randomChain(rng, n, opts = {}) {
  const P = [];
  for (let i = 0; i < n; i++) P.push(randomRow(rng, n, i, opts));
  return P;
}

// ---------- Graafit ----------
export function adjacency(P) { return P.map((row) => row.map((x) => !x.isZero())); }
export function reach(adj) {
  const n = adj.length;
  const R = adj.map((row, i) => row.map((v, j) => v || i === j));
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) if (R[i][k]) for (let j = 0; j < n; j++) if (R[k][j]) R[i][j] = true;
  return R;
}
// Komponentit (vahvasti yhtenäiset) ja tieto absorboivuudesta.
export function components(adj) {
  const n = adj.length;
  const R = reach(adj);
  const comp = Array(n).fill(-1);
  const comps = [];
  for (let i = 0; i < n; i++) {
    if (comp[i] >= 0) continue;
    const c = [];
    for (let j = 0; j < n; j++) if (R[i][j] && R[j][i]) { comp[j] = comps.length; c.push(j); }
    comps.push(c);
  }
  const absorbing = comps.map((c) => c.every((x) => adj[x].every((e, y) => !e || c.includes(y))));
  return { comp, comps, absorbing };
}
export function isIrreducible(adj) { return reach(adj).every((row) => row.every(Boolean)); }

function gcd(a, b) { while (b) [a, b] = [b, a % b]; return Math.abs(a); }
export { gcd };

// Paluuhetket t ≤ maxT, joilla P^t(x,x) > 0.
export function returnTimes(adj, x, maxT) {
  const n = adj.length;
  let cur = Array(n).fill(false); cur[x] = true;
  const times = [];
  for (let t = 1; t <= maxT; t++) {
    const nxt = Array(n).fill(false);
    for (let i = 0; i < n; i++) if (cur[i]) for (let j = 0; j < n; j++) if (adj[i][j]) nxt[j] = true;
    cur = nxt;
    if (cur[x]) times.push(t);
  }
  return times;
}
export function period(adj, x) {
  const n = adj.length;
  const ts = returnTimes(adj, x, 4 * n * n);
  if (!ts.length) return null;
  return ts.reduce((g, t) => gcd(g, t), 0);
}
// Lyhin polku (askelia) x:stä joukkoon A
export function shortestPath(adj, x, A) {
  const n = adj.length;
  const dist = Array(n).fill(Infinity);
  dist[x] = 0;
  const q = [x];
  while (q.length) {
    const u = q.shift();
    if (A.includes(u)) return dist[u];
    for (let v = 0; v < n; v++) if (adj[u][v] && dist[v] === Infinity) { dist[v] = dist[u] + 1; q.push(v); }
  }
  return Infinity;
}

// ---------- Muotoilu ----------
// Desimaaliluku pilkulla LaTeXiin: 0{,}180
export function dec(x, digits = 3) {
  const s = (Math.round(x * 10 ** digits) / 10 ** digits).toFixed(digits);
  return s.replace('.', '{,}');
}
export function decPlain(x, digits = 3) {
  return (Math.round(x * 10 ** digits) / 10 ** digits).toFixed(digits).replace('.', ',');
}
export function fr(x) { return x instanceof Fraction ? x.tex('frac') : String(x); }
export function texMatrix(M, name = 'P') {
  const rows = M.map((row) => row.map((x) => (x instanceof Fraction ? x.tex('tfrac') : String(x))).join(' & ')).join(' \\\\ ');
  return `${name}=\\begin{pmatrix} ${rows} \\end{pmatrix}`;
}
export function texVec(v) {
  return '\\left(' + v.map((x) => (x instanceof Fraction ? x.tex('tfrac') : String(x))).join(',\\ ') + '\\right)';
}
export function texSet(arr) { return arr.length ? `\\{${arr.join(',')}\\}` : '\\emptyset'; }
export function fact(k) { let r = 1; for (let i = 2; i <= k; i++) r *= i; return r; }
export function binom(n, k) { if (k < 0 || k > n) return 0; let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return Math.round(r); }

// Siirtymäkaavio matriisista (nimiöt murtolukuina tekstinä).
export function diagramFromMatrix(P, labels, layout = 'circle', withLabels = true) {
  const edges = [];
  P.forEach((row, i) => row.forEach((x, j) => {
    if (!x.isZero()) edges.push([labels[i], labels[j], withLabels ? x.toString() : '']);
  }));
  return { layout, nodes: labels.slice(), edges };
}

// ---------- Vaihtoehdot ----------
// correct: {v, t}, wrongs: [{v, t, why, tag}], kind: 'prob' | 'nonneg' | 'any' | 'int'
// Avain eroavuudelle: murtoluvuille tarkka arvo, desimaaleille pyöristetty arvo, muuten teksti.
function keyOf(c) {
  if (c.k !== undefined) return String(c.k);
  if (c.v instanceof Fraction) return 'F' + c.v.key();
  if (typeof c.v === 'number') return 'N' + c.v.toFixed(3);
  return 'T' + c.t;
}
function numVal(v) {
  if (v instanceof Fraction) return v.toNumber();
  if (typeof v === 'number') return v;
  return null;
}
function valid(c, kind) {
  const x = numVal(c.v);
  if (x === null) return true;
  if (!Number.isFinite(x)) return false;
  if (kind === 'prob') return x >= 0 && x <= 1;
  if (kind === 'nonneg' || kind === 'int') return x >= 0;
  return true;
}

export function buildChoices(rng, correct, wrongs, kind = 'any', n = 4) {
  if (!valid(correct, kind)) throw new Retry('correct invalid');
  const used = new Set([keyOf(correct)]);
  const out = [{ t: correct.t, ok: true, why: '', v: numVal(correct.v) }];
  // sekoitetaan virheet, jotta eri kerroilla näkyy eri virhetyyppejä
  const pool = rng.shuffle(wrongs.filter(Boolean));
  for (const w of pool) {
    if (out.length >= n) break;
    if (!valid(w, kind)) continue;
    const k = keyOf(w);
    if (used.has(k)) continue;
    used.add(k);
    out.push({ t: w.t, ok: false, why: w.why, tag: w.tag, v: numVal(w.v) });
  }
  if (out.length < n) throw new Retry('not enough distractors');
  return out;
}

// Matriisi/vektori liukuluvuiksi (testien riippumatonta tarkistusta varten)
export const num = (M) => (Array.isArray(M) ? M.map(num) : (M instanceof Fraction ? M.toNumber() : M));

// Murtolukuvaihtoehdon apu: m(v, why, tag)
export const fopt = (v, why, tag) => ({ v, t: `$${fr(v)}$`, why, tag });

// Kokoaa kysymysolion. Ajonaikaiset kentät: gen, level asettaa rekisteri.
export function question({ topic, level, prompt, choices, explain, ref, diagram, plot, calcFirst = true, kind = 'any', oracle }) {
  const q = { topic, level, prompt, calcFirst, choices: choices.map(({ v, ...rest }) => rest), explain, ref, meta: { kind, values: choices.map((c) => c.v) } };
  if (oracle) q.meta.oracle = oracle;
  if (diagram) q.diagram = diagram;
  if (plot) q.plot = plot;
  return q;
}
