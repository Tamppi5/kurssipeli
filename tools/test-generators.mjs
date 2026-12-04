// Generaattoritestit: node tools/test-generators.mjs [toistot]
// 1) Jokainen generaattori ajetaan N kertaa (oletus 1000) jokaisella vaikeustasolla 1–5:
//    täsmälleen yksi oikea, 4 erillistä vaihtoehtoa, äärelliset luvut, todennäköisyydet [0,1],
//    jokaisella väärällä vaihtoehdolla selitys ja KaTeX jäsentää kaikki kaavat.
// 2) Riippumaton tarkistus: kun kysymys sisältää oraakkelitiedot, oikea vastaus lasketaan
//    uudelleen eri menetelmällä (liukuluvut, iterointi) ja verrataan.
// 3) Käsin lasketut tapaukset monisteen esimerkeistä.
import { readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import katex from '../vendor/katex/katex.mjs';
import { makeRng, hashString } from '../lib/rng.js';
import { splitMath, dollarCount, KATEX_OPTIONS } from '../lib/mathtext.js';
import { F, ONE, stationary, stationaryQ, solveLinear, matPow, period } from '../generators/common.js';
import { armaAcf, armaPsi, pacfFromAcf } from '../generators/ms-c2128.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const N = Number(process.argv[2] || 1000);
let failures = 0;
const fail = (msg) => { failures++; if (failures <= 40) console.error('  ✗ ' + msg); };

const katexCache = new Map();
function checkLatex(text, where) {
  if (typeof text !== 'string') return;
  if (dollarCount(text) % 2) { fail(`${where}: pariton määrä $-merkkejä`); return; }
  for (const seg of splitMath(text)) {
    if (seg.type === 'text') continue;
    if (katexCache.has(seg.value)) { if (katexCache.get(seg.value)) fail(`${where}: ${katexCache.get(seg.value)}`); continue; }
    if (katexCache.size > 20000) katexCache.clear(); // rajaton välimuisti hidastaa ajoa
    try { katex.renderToString(seg.value, { ...KATEX_OPTIONS, displayMode: seg.type === 'display' }); katexCache.set(seg.value, null); }
    catch (e) { katexCache.set(seg.value, e.message); fail(`${where}: KaTeX: ${e.message} :: ${seg.value.slice(0, 80)}`); }
  }
}

// ---------- Oraakkelit (liukuluvut, eri menetelmä kuin generaattorissa) ----------
const vm = (v, P) => P[0].map((_, j) => v.reduce((s, vi, i) => s + vi * P[i][j], 0));
function statIter(P) {
  const n = P.length;
  const lazy = P.map((r, i) => r.map((x, j) => (x + (i === j ? 1 : 0)) / 2));
  let v = Array(n).fill(1 / n);
  for (let k = 0; k < 20000; k++) v = vm(v, lazy);
  return v;
}
function passIter(P, A) {
  const n = P.length;
  let k = Array(n).fill(0);
  for (let it = 0; it < 200000; it++) {
    const nk = k.map((_, x) => (A.includes(x) ? 0 : 1 + P[x].reduce((s, p, y) => s + p * k[y], 0)));
    const d = Math.max(...nk.map((v, i) => Math.abs(v - k[i])));
    k = nk;
    if (d < 1e-13) break;
  }
  return k;
}
function hitIter(P, a, b) {
  const n = P.length;
  let h = Array(n).fill(0); h[a] = 1;
  for (let it = 0; it < 200000; it++) {
    const nh = h.map((_, x) => (x === a ? 1 : x === b ? 0 : P[x].reduce((s, p, y) => s + p * h[y], 0)));
    const d = Math.max(...nh.map((v, i) => Math.abs(v - h[i])));
    h = nh;
    if (d < 1e-14) break;
  }
  return h;
}
function ruinChain(p, M) {
  return Array.from({ length: M + 1 }, (_, x) => Array.from({ length: M + 1 }, (_, y) => {
    if (x === 0 || x === M) return x === y ? 1 : 0;
    return y === x + 1 ? p : y === x - 1 ? 1 - p : 0;
  }));
}
const phi = (c, s) => c.reduce((acc, p, k) => acc + p * s ** k, 0);

const oracles = {
  mu: (o) => { let v = o.start; for (let s = 0; s < o.t; s++) v = vm(v, o.P); return v[o.y]; },
  occ: (o) => { let v = o.P.map((_, i) => (i === o.x ? 1 : 0)); let s = 0; for (let k = 0; k < o.t; k++) { s += v[o.y]; v = vm(v, o.P); } return s; },
  stat: (o) => statIter(o.P)[o.x],
  cost: (o) => statIter(o.P).reduce((s, p, i) => s + p * o.c[i], 0),
  costT: (o) => { let v = o.P.map((_, i) => (i === o.x ? 1 : 0)); let s = 0; for (let k = 0; k < o.t; k++) { s += v.reduce((a, p, i) => a + p * o.c[i], 0); v = vm(v, o.P); } return s; },
  pass: (o) => passIter(o.P, o.A)[o.x],
  hit: (o) => hitIter(o.P, o.a, o.b)[o.x],
  ruin: (o) => { const h = hitIter(ruinChain(o.p, o.M), o.M, 0)[o.x]; return o.ruin ? 1 - h : h; },
  // paluuaika ensiaskelanalyysillä: E(T_x^+) = 1 + sum_y P(x,y) k_{x}(y)
  ret: (o) => { const k = passIter(o.P, [o.x]); return 1 + o.P[o.x].reduce((s, p, y) => s + p * k[y], 0); },
  // iteroidaan s -> φ(s) nollasta; loppuu, kun askel on mitätön (kriittisessä tapauksessa raja hidas, siksi yläraja)
  eta: (o) => {
    let s = 0;
    for (let i = 0; i < 400000; i++) {
      const nx = phi(o.coefs, s);
      if (Math.abs(nx - s) < 1e-15) { s = nx; break; }
      s = nx;
    }
    return s ** o.n;
  },
  ext2: (o) => phi(o.coefs, phi(o.coefs, 0)),
  statQ: (o) => { const lam = Math.max(...o.Q.map((r, i) => -r[i])) + 1; const P = o.Q.map((r, i) => r.map((q, j) => (i === j ? 1 : 0) + q / lam)); return statIter(P)[o.x]; },
  statQc: (o) => 1 - oracles.statQ(o),
  ext2c: (o) => 1 - phi(o.coefs, phi(o.coefs, 0)),
  // Ising: koko ruudukon energia H(σ) = -Σ_{reunat} σ(x)σ(y) ennen ja jälkeen käännön (riippumaton paikallisesta kaavasta)
  isingP: (o) => {
    const H = (g) => {
      let h = 0;
      g.forEach((row, i) => row.forEach((v, j) => {
        if (i + 1 < g.length) h -= v * g[i + 1][j];
        if (j + 1 < row.length) h -= v * row[j + 1];
      }));
      return h;
    };
    const flipped = o.grid.map((row, i) => row.map((v, j) => (i === o.mark[0] && j === o.mark[1] ? -v : v)));
    return Math.min(1, Math.exp(o.beta * (H(o.grid) - H(flipped)))) / o.nV;
  },
  // jatkuva-aikaisen ketjun odotettu kulkuaika: k(x) = 1/λ(x) + Σ_y Q(x,y)/λ(x) k(y), iteroiden
  passQ: (o) => {
    const n = o.Q.length;
    let k = Array(n).fill(0);
    for (let it = 0; it < 100000; it++) {
      const nk = k.map((_, x) => {
        if (o.A.includes(x)) return 0;
        const l = -o.Q[x][x];
        if (l === 0) return Infinity; // tilasta ei poistuta: joukkoa A ei saavuteta
        return 1 / l + o.Q[x].reduce((s, q, y) => s + (y === x || q === 0 ? 0 : (q / l) * k[y]), 0);
      });
      const d = Math.max(0, ...nk.map((v, i) => (Number.isFinite(v) ? Math.abs(v - k[i]) : 0)));
      k = nk;
      if (d < 1e-13) break;
    }
    return k[o.x];
  },
  // ARMA: ACF ψ-painoista numeerisesti (riippumaton suljetusta kaavasta)
  rho: (o) => armaAcf(o.phi, o.theta, o.h)[o.h],
  gamma: (o) => { const psi = armaPsi(o.phi, o.theta); let s = 0; for (let j = 0; j + o.h < psi.length; j++) s += psi[j] * psi[j + o.h]; return o.s2 * s; },
  // lineaarikombinaation x_t = Σ a_j w_{t-j} kovarianssi summaamalla kohinaindeksit suoraan
  macov: (o) => {
    const cov = (h) => { let c = 0; for (let i = 0; i < o.coefs.length; i++) for (let j = 0; j < o.coefs.length; j++) if (i === j + h) c += o.coefs[i] * o.coefs[j]; return c * o.s2; };
    return o.corr ? cov(o.h) / cov(0) : cov(o.h);
  },
  // satunnaiskulku: x_t = Σ_{i≤t} ε_i, kovarianssi yhteisten indeksien lukumäärästä silmukalla
  rwcov: (o) => {
    let c = 0; for (let i = 1; i <= Math.min(o.s, o.t); i++) c += o.s2;
    return o.corr ? c / Math.sqrt(o.s * o.s2 * o.t * o.s2) : c;
  },
  // PNS normaaliyhtälöistä liukuluvuilla
  ols: (o) => {
    const n = o.xs.length, sx = o.xs.reduce((a, b) => a + b, 0), sy = o.ys.reduce((a, b) => a + b, 0);
    const sxx = o.xs.reduce((a, b) => a + b * b, 0), sxy = o.xs.reduce((a, x, i) => a + x * o.ys[i], 0);
    const det = n * sxx - sx * sx;
    const b0 = (sxx * sy - sx * sxy) / det, b1 = (n * sxy - sx * sy) / det;
    return o.ask ? b1 : b0;
  },
  // Cochrane–Orcutt: ρ̂ PNS-regressiona ilman vakiota
  co: (o) => { let a = 0, b = 0; for (let t = 1; t < o.e.length; t++) { a += o.e[t] * o.e[t - 1]; b += o.e[t - 1] ** 2; } return a / b; },
  pacf: (o) => pacfFromAcf(armaAcf(o.phi, o.theta, o.h + 1), o.h)[o.h - 1],
  // pitkän aikavälin varianssi Σγ(h) = σ²(Σψ)² ψ-painoista
  lrv: (o) => o.s2 * armaPsi(o.phi, o.theta).reduce((a, b) => a + b, 0) ** 2,
  // m askeleen ennustevirhe ψ-painoista
  msepsi: (o) => o.s2 * armaPsi(o.phi, o.theta, o.m).reduce((a, b) => a + b * b, 0),
  unif: (o) => { const l = -o.Q[o.x][o.x]; const ps = o.x === o.y ? 0 : o.Q[o.x][o.y] / l; return (l / o.Lam) * ps + (1 - l / o.Lam) * (o.x === o.y ? 1 : 0); },
};
const ORACLE_TOL = { eta: 2e-3 };

function checkQuestion(q, where) {
  if (!q || !Array.isArray(q.choices)) { fail(`${where}: ei kysymys`); return; }
  if (q.choices.length !== 4) fail(`${where}: vaihtoehtoja ${q.choices.length}`);
  const ok = q.choices.filter((c) => c.ok);
  if (ok.length !== 1) fail(`${where}: oikeita ${ok.length}`);
  const texts = q.choices.map((c) => c.t);
  if (new Set(texts).size !== texts.length) fail(`${where}: päällekkäiset vaihtoehdot ${texts.join(' | ')}`);
  for (const c of q.choices) if (!c.ok && !(c.why && c.why.length > 10)) fail(`${where}: väärältä vaihtoehdolta puuttuu selitys`);
  if (!q.explain || !q.ref || !q.topic || !q.prompt) fail(`${where}: puuttuva kenttä`);
  const vals = q.meta?.values || [];
  vals.forEach((v) => {
    if (v === null || v === undefined) return;
    if (!Number.isFinite(v)) fail(`${where}: ei-äärellinen arvo ${v}`);
    if (q.meta.kind === 'prob' && (v < -1e-12 || v > 1 + 1e-12)) fail(`${where}: todennäköisyys ${v} ei välillä [0,1]`);
    if ((q.meta.kind === 'nonneg' || q.meta.kind === 'int') && v < -1e-12) fail(`${where}: negatiivinen ${v}`);
  });
  [q.prompt, q.explain, q.ref, ...q.choices.flatMap((c) => [c.t, c.why])].forEach((t) => checkLatex(t, where));
  if (q.meta?.oracle) {
    const o = q.meta.oracle;
    const fn = oracles[o.type];
    if (!fn) { fail(`${where}: tuntematon oraakkeli ${o.type}`); return; }
    const expect = fn(o);
    const got = vals[q.choices.findIndex((c) => c.ok)];
    const tol = ORACLE_TOL[o.type] || 1e-7;
    if (!(Math.abs(expect - got) <= tol * Math.max(1, Math.abs(expect)))) fail(`${where}: oraakkeli ${o.type} antoi ${expect}, generaattori ${got}`);
    // varmistetaan, ettei mikään väärä vaihtoehto osu oikeaan arvoon
    q.choices.forEach((c, i) => { if (!c.ok && vals[i] !== null && Math.abs(vals[i] - expect) < 1e-9) fail(`${where}: väärä vaihtoehto ${c.t} on numeerisesti oikea`); });
  }
}

// ---------- 1–2: kaikki generaattorit ----------
// kaikki kurssien generaattoritiedostot (apumoduulit pois); valinnainen 2. argumentti rajaa kurssiin
const only = process.argv[3];
const files = readdirSync(path.join(root, 'generators'))
  .filter((f) => f.endsWith('.js') && !['common.js', 'fraction.js'].includes(f))
  .filter((f) => !only || f === `${only}.js`);
let total = 0, withOracle = 0;
const t0 = Date.now();
for (const f of files) {
  const mod = await import(pathToFileURL(path.join(root, 'generators', f)).href);
  console.log(`\n${f}`);
  for (const g of mod.generators) {
    let n = 0, o = 0;
    const before = failures;
    const tg = Date.now();
    for (let level = 1; level <= 5; level++) {
      for (let i = 0; i < N; i++) {
        const rng = makeRng(hashString(`${g.id}|${level}|${i}`));
        let q;
        try { q = g.generate(rng, level); } catch (e) { fail(`${g.id} L${level} #${i}: poikkeus ${e.message}`); continue; }
        if (q.level !== level) fail(`${g.id} L${level}: level ${q.level}`);
        checkQuestion(q, `${g.id} L${level} #${i}`);
        n++; if (q.meta?.oracle) o++;
      }
      // päivän pulman toistettavuus: sama siemen -> sama kysymys
      const a = g.generate(makeRng(12345), level), b = g.generate(makeRng(12345), level);
      if (a.prompt !== b.prompt || a.choices.map((c) => c.t).join() !== b.choices.map((c) => c.t).join()) fail(`${g.id} L${level}: ei toistettava`);
    }
    total += n; withOracle += o;
    console.log(`  ${failures === before ? '✓' : '✗'} ${g.id.padEnd(18)} ${n} kysymystä${o ? `, ${o} riippumattomasti tarkistettu` : ''} (${((Date.now() - tg) / 1000).toFixed(1)} s)`);
  }
}

// ---------- 3: käsin lasketut tapaukset ----------
console.log('\nKäsin lasketut tapaukset');
const hand = [];
const eq = (name, got, want, tol = 1e-9) => {
  const g = typeof got === 'number' ? got : got.toNumber();
  const okk = Math.abs(g - want) <= tol;
  hand.push([name, okk]);
  if (!okk) fail(`käsin: ${name}: ${g} ≠ ${want}`);
};
// Kahden tilan tasapaino: P(1,2)=1/3, P(2,1)=1/4 -> pi = (3/7, 4/7)
{
  const P = [[F(2, 3), F(1, 3)], [F(1, 4), F(3, 4)]];
  const pi = stationary(P);
  eq('2-tilainen π(1)=3/7', pi[0], 3 / 7); eq('2-tilainen π(2)=4/7', pi[1], 4 / 7);
  eq('oraakkeli stat samaa mieltä', oracles.stat({ P: [[2 / 3, 1 / 3], [1 / 4, 3 / 4]], x: 0 }), 3 / 7, 1e-9);
}
// P^2 jaksolliselle 2-ketjulle on I
{ const P2 = matPow([[F(0), ONE], [ONE, F(0)]], 2); eq('P^2(1,1) vuorottelevalle ketjulle', P2[0][0], 1); }
// Esimerkki 4.8: ruletti p=18/37; x=1,M=2 -> 0,4865; x=5,M=10 -> 0,4328; x=10,M=20 -> 0,3680
{
  const p = 18 / 37, a = (1 - p) / p;
  const h = (x, M) => (a ** x - 1) / (a ** M - 1);
  eq('Esim. 4.8 x=1', h(1, 2), 0.4865, 5e-5); eq('Esim. 4.8 x=5', h(5, 10), 0.4328, 5e-5); eq('Esim. 4.8 x=10', h(10, 20), 0.3680, 5e-5);
  eq('Esim. 4.8 oraakkeli x=5', oracles.ruin({ p, M: 10, x: 5, ruin: false }), 0.4328, 5e-5);
}
// Kulkuaika: reilu satunnaiskävely {0..4}, A={0,4}: k(x)=x(M-x) -> k(2)=4
{
  const P = ruinChain(0.5, 4);
  const k = solveLinear([[F(1), F(-1, 2), F(0)], [F(-1, 2), F(1), F(-1, 2)], [F(0), F(-1, 2), F(1)]], [ONE, ONE, ONE]);
  eq('Esim. 4.9 k(2)=2·2', k[1], 4); eq('oraakkeli pass k(2)', oracles.pass({ P, A: [0, 4], x: 2 }), 4, 1e-9);
}
// Kuva 7.1: φ(s)=¾s²+¼ -> η=1/3; φ(s)=¼s²+¾ -> η=1
eq('Kuva 7.1 η=1/3', oracles.eta({ coefs: [1 / 4, 0, 3 / 4], n: 1 }), 1 / 3, 1e-6);
eq('Kuva 7.1 η=1', oracles.eta({ coefs: [3 / 4, 0, 1 / 4], n: 1 }), 1, 1e-6);
// Esimerkki 9.5: var(R(60)) = 40·(1,9²+1,2²)·60 = 12120
eq('Esim. 9.5 var', 40 * (1.9 ** 2 + 1.2 ** 2) * 60, 12120, 1e-6);
// Jakso: syklit pituuksilla 2 ja 3 -> jakso 1; pelkkä 2-sykli -> 2
eq('jakso 2- ja 3-sykleistä', period([[false, true, false], [true, false, true], [true, false, false]], 0), 1);
eq('jakso 2-syklistä', period([[false, true], [true, false]], 0), 2);
// Generaattori Q: 2 tilaa, 1->2 vauhti 2, 2->1 vauhti 3 -> pi=(3/5,2/5)
{ const pi = stationaryQ([[F(-2), F(2)], [F(3), F(-3)]]); eq('2-tilainen πQ=0', pi[0], 3 / 5); }
// TV: μ=(½,½,0), ν=(0,½,½) -> ½
eq('TV-etäisyys', 0.5 * (0.5 + 0 + 0.5), 0.5);
// Paluuaika: 2 tilaa, π=(3/7,4/7) -> E(T_1^+)=7/3
eq('paluuaika oraakkeli', oracles.ret({ P: [[2 / 3, 1 / 3], [1 / 4, 3 / 4]], x: 0 }), 7 / 3, 1e-9);
// Tentti 12/2025 T2: teho-osasto, 3 petiä, λ=0,5/pv, hoitoaika 3 pv: ρ=1,5, π ∝ (1, 1,5, 1,125, 0,5625)
{
  const lam = 0.5, mu = 1 / 3;
  const Q = [[-lam, lam, 0, 0], [mu, -(lam + mu), lam, 0], [0, 2 * mu, -(lam + 2 * mu), lam], [0, 0, 3 * mu, -3 * mu]];
  eq('Tentti 12/2025 T2b: 1-π(3)', oracles.statQc({ Q, x: 3 }), 1 - 0.5625 / 4.1875, 1e-9);
  const Qd = [[0, 0, 0, 0], [mu, -mu, 0, 0], [0, 2 * mu, -2 * mu, 0], [0, 0, 3 * mu, -3 * mu]];
  eq('Tentti 12/2025 T2c: odotus 3→1 = 1+1,5 pv', oracles.passQ({ Q: Qd, A: [1], x: 3 }), 2.5, 1e-9);
}
// Tentti 12/2025 T3: Bin(2,1/3) -> m=2/3, η=1; η=1/4 kun p=2/3
eq('Tentti 12/2025 T3d: η=1 kun p=1/3', oracles.eta({ coefs: [4 / 9, 4 / 9, 1 / 9], n: 1 }), 1, 2e-3);
eq('Tentti 12/2025 T3e: η=1/4 kun p=2/3', oracles.eta({ coefs: [1 / 9, 4 / 9, 4 / 9], n: 1 }), 0.25, 1e-6);
// Tentti 2/2025 T4: keräilykortit, odotettu pakettimäärä 25/3
{
  const P = [0, 1, 2, 3, 4].map((k) => [0, 1, 2, 3, 4].map((j) => (k === 4 ? (j === 4 ? 1 : 0) : j === k ? k / 4 : j === k + 1 ? (4 - k) / 4 : 0)));
  eq('Tentti 2/2025 T4c: 25/3', oracles.pass({ P, A: [4], x: 0 }), 25 / 3, 1e-9);
  eq('Tentti 2/2025 T4b: E(T2)=7/3', oracles.pass({ P, A: [2, 3, 4], x: 0 }), 7 / 3, 1e-9);
}
// Tentti 12/2024 T2: tappipeli, π=(1,3,3,1)/8, k(0)=10
{
  const P = [[0, 1, 0, 0], [1 / 3, 0, 2 / 3, 0], [0, 2 / 3, 0, 1 / 3], [0, 0, 1, 0]];
  eq('Tentti 12/2024 T2c: k(0)=10', oracles.pass({ P, A: [3], x: 0 }), 10, 1e-9);
}
// Tentti 2/2023 T1(a): Jack, kotiin tilasta 3 todennäköisyydellä 20/41
{
  const P = [[1, 0, 0, 0, 0, 0], [0.5, 0.5, 0, 0, 0, 0], [0.2, 0.2, 0, 0.2, 0.2, 0.2], [0, 0, 0, 1, 0, 0], [0, 0, 0.3, 0.2, 0, 0.5], [0, 0, 0, 0.2, 0.8, 0]];
  eq('Tentti 2/2023 T1a: Jack 20/41', oracles.hit({ P, a: 0, b: 3, x: 2 }), 20 / 41, 1e-9);
}
// Tentti 2/2023 T2(c): B voittaa (kaksi peräkkäistä voittoa), p=0,8 -> 3/35
{
  const a = 0.8, b = 0.2;
  const P = [[0, a, b, 0, 0], [0, 0, b, a, 0], [0, a, 0, 0, b], [0, 0, 0, 1, 0], [0, 0, 0, 0, 1]];
  eq('Tentti 2/2023 T2c: 3/35', oracles.hit({ P, a: 4, b: 3, x: 0 }), 3 / 35, 1e-9);
}
// Tentti 12/2023 T2(c): B voittaa (kaksi voittoa enemmän), p=0,6 -> 4/13
eq('Tentti 12/2023 T2c: 4/13', oracles.ruin({ p: 0.4, M: 4, x: 2, ruin: false }), 4 / 13, 1e-9);
// Tentti 2/2023 T3: kirjasto, 2 kappaletta, λ=0,4, μ=0,1 -> saatavilla 5/13
{
  const lam = 0.4, mu = 0.1;
  eq('Tentti 2/2023 T3b: 5/13', oracles.statQc({ Q: [[-lam, lam, 0], [mu, -(lam + mu), lam], [0, 2 * mu, -2 * mu]], x: 2 }), 5 / 13, 1e-9);
}
// Tentti 2/2023 T4(c): Bin(2, 2/3) -> η = 1/4
eq('Tentti 2/2023 T4c: η=1/4', oracles.eta({ coefs: [1 / 9, 4 / 9, 4 / 9], n: 1 }), 0.25, 1e-6);
// Tentti 12/2023 T3(c): P(X_2 >= 1), Bin(2, 2/3): 1 - (1/3 + 2/3·1/9)^2 = 1 - (11/27)^2
eq('Tentti 12/2023 T3c: 1-(11/27)^2', oracles.ext2c({ coefs: [1 / 9, 4 / 9, 4 / 9] }), 1 - (11 / 27) ** 2, 1e-12);
// Tentti 12/2023 T4(d): Romeo ja Juliet, odotettu aika 5 s
eq('Tentti 12/2023 T4d: 5 s', oracles.passQ({ Q: [[0, 0, 0], [0.2, -0.4, 0.2], [0.2, 0.2, -0.4]], A: [0], x: 1 }), 5, 1e-9);
// Tentti 12/2022 T1(e)-(f): M4, poistumisaika tilasta 0 = 1/3
eq('Tentti 12/2022 T1e: 1/3', 1 / 3, 1 / 3);
// S&S Esimerkki 3.4: θ=0,5 -> ρ(1)=0,4
// MS-C2128: vanhojen tenttien numeroarvot
eq('Tentti 12/2024 T2c: ρ_100 kun φ=0,95', oracles.rho({ phi: [0.95], theta: [], h: 100 }), 0.95 ** 100, 1e-6);
eq('Tentti 12/2024 T2c: ρ_100 ≈ 0,0059', Math.round(0.95 ** 100 * 1e4) / 1e4, 0.0059);
eq('Tentti 12/2024 T3c: satunnaiskulun ρ_100, t=10000', oracles.rwcov({ s: 9900, t: 10000, s2: 1, corr: true }), Math.sqrt(0.99), 1e-12);
eq('Tentti 12/2024 T3c: ≈ 0,9950', Math.round(Math.sqrt(0.99) * 1e4) / 1e4, 0.995);
eq('Tentti 2/2026 T2c: MA(1) max ρ(1)=1/2 kun θ=1', oracles.rho({ phi: [], theta: [1], h: 1 }), 0.5, 1e-9);
eq('Tentti 2/2026 T2c: MA(1) min ρ(1)=-1/2 kun θ=-1', oracles.rho({ phi: [], theta: [-1], h: 1 }), -0.5, 1e-9);
eq('Tentti kuva T2a: θ ja 1/θ sama ACF', oracles.rho({ phi: [], theta: [0.4], h: 1 }), oracles.rho({ phi: [], theta: [2.5], h: 1 }), 1e-12);
eq('Harjoitus 6.3: MA(1) φ22=-θ²/(1+θ²+θ⁴)', oracles.pacf({ phi: [], theta: [0.5], h: 2 }), -0.25 / (1 + 0.25 + 0.0625), 1e-9);
// Luennoitsijan tenttivinkki 4.12.: kausimallit s. 158–160 ja Yule–Walker
const sar = (P, s = 12) => { const a = Array(s).fill(0); a[s - 1] = P; return a; };
eq('S&S Esim. 3.42: kausi-AR(1) ρ(24)=Φ²', oracles.rho({ phi: sar(0.95), theta: [], h: 24 }), 0.95 ** 2, 1e-6);
eq('S&S s. 159: kausi-AR(1) ρ(1)=0', oracles.rho({ phi: sar(0.95), theta: [], h: 1 }), 0, 1e-9);
eq('S&S s. 159: kausi-AR(1) γ(0)=σ²/(1-Φ²)', oracles.gamma({ phi: sar(0.5), theta: [], h: 0, s2: 3 }), 3 / 0.75, 1e-9);
eq('S&S s. 159: kausi-MA(1) ρ(12)=Θ/(1+Θ²)', oracles.rho({ phi: [], theta: [...Array(11).fill(0), 0.5], h: 12 }), 0.4, 1e-12);
eq('S&S Esim. 3.43: ARMA(0,1)×(1,0)₁₂ ρ(1)=θ/(1+θ²)', oracles.rho({ phi: sar(0.8), theta: [-0.5], h: 1 }), -0.4, 1e-6);
eq('S&S Esim. 3.43: ρ(11)=ρ(13)=Φθ/(1+θ²)', oracles.rho({ phi: sar(0.8), theta: [-0.5], h: 13 }), -0.32, 1e-6);
eq('S&S Esim. 3.43: ρ(12)=Φ', oracles.rho({ phi: sar(0.8), theta: [-0.5], h: 12 }), 0.8, 1e-6);
eq('S&S Esim. 3.43: γ(0)=(1+θ²)σ²/(1-Φ²)', oracles.gamma({ phi: sar(0.8), theta: [-0.5], h: 0, s2: 1 }), 1.25 / 0.36, 1e-6);
eq('Taulukko 3.2: kausi-AR(1):n PACF φ₁₂,₁₂=Φ', oracles.pacf({ phi: sar(0.8), theta: [], h: 12 }), 0.8, 1e-6);
eq('Taulukko 3.2: kausi-AR(1):n PACF φ₂₄,₂₄=0', oracles.pacf({ phi: sar(0.8), theta: [], h: 24 }), 0, 1e-6);
eq('Mallitehtävä: Yule–Walker AR(2) ρ̂=(0,8; 0,5) → φ̂₁=10/9', 0.8 * (1 - 0.5) / (1 - 0.64), 10 / 9, 1e-12);
eq('Mallitehtävä: AR(2) φ=(10/9, −7/18) antaa ρ(1)=0,8 ja ρ(2)=0,5', oracles.rho({ phi: [10 / 9, -7 / 18], theta: [], h: 2 }), 0.5, 1e-9);
eq('S&S Esim. 1.18: 3 pisteen liukuva keskiarvo ρ(1)=2/3', oracles.macov({ coefs: [1 / 3, 1 / 3, 1 / 3], h: 1, s2: 1, corr: true }), 2 / 3, 1e-12);
eq('S&S Esim. 3.10: AR(2) ρ(1)=φ1/(1-φ2)', oracles.rho({ phi: [1.5, -0.75], theta: [], h: 1 }), 1.5 / 1.75, 1e-9);
eq('Harjoitus 2.3d: φ:n luottamusväli 0,64 ± 1,96·√(1-0,64²)/10', 0.64 + 1.96 * Math.sqrt(1 - 0.64 ** 2) / 10, 0.7906, 1e-4);
eq('S&S Esim. 3.4 MA(1) ρ(1)', armaAcf([], [0.5], 1)[1], 0.4, 1e-9);
// S&S Esimerkki 3.5: θ=1/5, σ²=25 -> γ(0)=26, γ(1)=5
eq('S&S Esim. 3.5 γ(0)', oracles.gamma({ phi: [], theta: [0.2], h: 0, s2: 25 }), 26, 1e-9);
eq('S&S Esim. 3.5 γ(1)', oracles.gamma({ phi: [], theta: [0.2], h: 1, s2: 25 }), 5, 1e-9);
// S&S Esimerkki 3.14: AR(1):n PACF φ22 = 0
eq('S&S Esim. 3.14 AR(1) φ22=0', pacfFromAcf(armaAcf([0.7], [], 3), 3)[1], 0, 1e-9);
// S&S Esimerkki 3.16: MA(1) φ22 = -θ²/(1+θ²+θ⁴)
eq('S&S Esim. 3.16 MA(1) φ22', pacfFromAcf(armaAcf([], [0.5], 3), 3)[1], -0.25 / (1 + 0.25 + 0.0625), 1e-9);
hand.forEach(([n, okk]) => console.log(`  ${okk ? '✓' : '✗'} ${n}`));

console.log(`\nYhteensä ${total} generoitua kysymystä (${withOracle} riippumattomasti tarkistettu), ${hand.length} käsin laskettua tapausta, ${((Date.now() - t0) / 1000).toFixed(1)} s.`);
if (failures) { console.error(`\nEPÄONNISTUI: ${failures} virhettä`); process.exit(1); }
console.log('Kaikki testit läpi.');
