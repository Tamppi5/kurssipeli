// MS-C2111 Stochastic Processes – laskutehtävägeneraattorit.
// Kaavat ja merkinnät: Leskelä & Peltola, Lectures on Stochastic processes (2025).
// Jokainen generaattori: generate(rng, level) -> kysymys (sama muoto kuin JSON-kysymykset).
import {
  F, ZERO, ONE, fsum, Fraction, Retry, need, withRetry,
  identity, matMul, matPow, matAdd, transpose, vecMat, dot, solveLinear, stationary, stationaryQ,
  randomChain, randomRow, splitInt, adjacency, reach, components, isIrreducible, returnTimes, period, gcd, shortestPath,
  dec, fr, num, texMatrix, texVec, texSet, fact, binom, diagramFromMatrix, buildChoices, fopt, question,
} from './common.js';

const lbl = (i) => String(i + 1);
const labels = (n) => Array.from({ length: n }, (_, i) => lbl(i));
const unit = (n, x) => Array.from({ length: n }, (_, i) => (i === x ? ONE : ZERO));
const maxDen = (v, d) => v.every((x) => x.d <= BigInt(d));
const ratio = (a, b) => F(a).div(F(b));
const pm = (M) => `$$${texMatrix(M)}$$`;

function randomDist(rng, n, { dens = [2, 3, 4], minK = 2, maxK = 3 } = {}) {
  const d = rng.pick(dens);
  const k = Math.min(rng.int(minK, Math.min(maxK, n)), d);
  const idx = rng.sample([...Array(n).keys()], k);
  const parts = splitInt(rng, d, k);
  const mu = Array(n).fill(ZERO);
  idx.forEach((j, i) => { mu[j] = F(parts[i], d); });
  return mu;
}

function irreducibleChain(rng, n, opts = {}) {
  for (let i = 0; i < 300; i++) {
    const P = randomChain(rng, n, opts);
    if (isIrreducible(adjacency(P))) return P;
  }
  throw new Retry('irreducible');
}

// Suurin yksittäisen polun todennäköisyys (alkujakaumasta start, t askelta, kohde y)
function bestSinglePath(start, P, t, y) {
  let best = start.slice();
  for (let s = 0; s < t; s++) {
    const nxt = P.map(() => ZERO);
    best.forEach((b, i) => P[i].forEach((p, j) => {
      const v = b.mul(p);
      if (v.gt(nxt[j])) nxt[j] = v;
    }));
    best = nxt;
  }
  return best[y];
}

// ============================================================
// t1: Monen askeleen todennäköisyys
// ============================================================
const mcNstep = withRetry((rng, level) => {
  const cfg = [null,
    { n: 2, t: 2, mu: false },
    { n: 3, t: 2, mu: false },
    { n: 3, t: 2, mu: true },
    { n: rng.int(3, 4), t: 3, mu: rng.chance(0.5) },
    { n: 4, t: rng.int(2, 3), mu: false, shift: rng.int(1, 3) },
  ][level];
  const { n, t } = cfg;
  const P = randomChain(rng, n, { dens: level <= 2 ? [2, 3] : [2, 3, 4], maxNz: Math.min(3, n) });
  const L = labels(n);
  const x = rng.int(0, n - 1), y = rng.int(0, n - 1);
  const mu0 = cfg.mu ? randomDist(rng, n) : null;
  const start = mu0 || unit(n, x);
  const Pt = matPow(P, t);
  const val = vecMat(start, Pt)[y];
  need(!val.isZero() && !val.eq(ONE), 'trivial');
  need(val.d <= 256n, 'den');

  let ask;
  if (cfg.shift) ask = `P(X_{${cfg.shift + t}}=${L[y]}\\mid X_{${cfg.shift}}=${L[x]})`;
  else if (mu0) ask = `P(X_{${t}}=${L[y]})`;
  else ask = `P(X_{${t}}=${L[y]}\\mid X_0=${L[x]})`;

  const wr = [];
  const PT = transpose(P);
  wr.push(fopt(vecMat(start, matPow(PT, t))[y],
    'Luit matriisia sarakkeittain eli käytit transpoosia $P^T$. Rivi $x$ kertoo, mihin tilasta $x$ siirrytään: $P(x,y)$ on rivillä $x$ ja sarakkeessa $y$.', 'transpose'));
  wr.push(fopt(vecMat(start, matPow(P, t - 1))[y],
    `Laskit yhden askeleen liian vähän: käytit matriisia $P^{${t - 1}}$ eikä $P^{${t}}$.`, 'step-off'));
  wr.push(fopt(vecMat(start, matPow(P, t + 1))[y],
    `Laskit yhden askeleen liikaa: käytit matriisia $P^{${t + 1}}$ eikä $P^{${t}}$.`, 'step-off'));
  const elem = fsum(start.map((m, i) => m.mul(P[i][y].pow(t))));
  wr.push(fopt(elem,
    'Korotit alkion potenssiin. $P^t(x,y)$ on matriisipotenssin alkio, ei luku $P(x,y)^t$: välitilat pitää käydä läpi.', 'elementwise-power'));
  wr.push(fopt(bestSinglePath(start, P, t, y),
    `Laskit vain yhden (todennäköisimmän) polun todennäköisyyden. Kysytty todennäköisyys on kaikkien ${t} askeleen polkujen todennäköisyyksien summa.`, 'one-path'));
  if (mu0) {
    wr.push(fopt(fsum(Pt.map((row) => row[y])).div(n),
      'Unohdit alkujakauman $\\mu_0$ ja painotit kaikkia lähtötiloja tasan. Oikein on $\\mu_t=\\mu_0P^t$.', 'forgot-mu0'));
    const top = start.reduce((bi, v, i, arr) => (v.gt(arr[bi]) ? i : bi), 0);
    wr.push(fopt(Pt[top][y],
      `Käytit vain todennäköisintä lähtötilaa ${L[top]} etkä painottanut lähtötiloja alkujakaumalla $\\mu_0$.`, 'forgot-mu0'));
  }
  if (cfg.shift) {
    wr.push(fopt(matPow(P, cfg.shift + t)[x][y],
      `Laskit askeleet hetkestä 0 alkaen. Aikahomogeenisessa ketjussa $P(X_{s+t}=y\\mid X_s=x)=P^t(x,y)$, joten tarvitaan vain ${t} askelta.`, 'time-shift'));
  }
  const choices = buildChoices(rng, fopt(val), wr, 'prob');

  // selitys: rivivektorit askel kerrallaan
  let mu = start;
  const steps = [];
  for (let s = 1; s <= t; s++) { mu = vecMat(mu, P); steps.push(`\\mu_{${s}}=${texVec(mu)}`); }
  const startTex = mu0 ? `\\mu_0=${texVec(mu0)}` : `\\mu_0=${texVec(start)}`;
  const intro = mu0
    ? `Alkujakauma (initial distribution) on $\\mu_0=${texVec(mu0)}$ (tilat järjestyksessä ${L.join(', ')}).`
    : '';
  const explain = `Lauseiden 1.5 ja 1.7 mukaan $\\mu_t=\\mu_0P^t$ ja $P(X_t=y\\mid X_0=x)=P^t(x,y)$. `
    + (cfg.shift ? `Aikahomogeenisuuden vuoksi kysytty on $P^{${t}}(${L[x]},${L[y]})$. ` : '')
    + `Kerrotaan rivivektori askel kerrallaan oikealta matriisilla $P$: $${startTex}$, `
    + steps.map((s) => `$${s}$`).join(', ')
    + `. Kysytty arvo on viimeisen vektorin alkio ${L[y]}: $${fr(val)}$.`;
  return question({
    topic: 't1', level,
    prompt: `Markov-ketjun tilat ovat ${L.join(', ')} ja siirtymämatriisi (transition matrix) on ${pm(P)} ${intro} Laske $${ask}$.`,
    choices, explain, ref: cfg.shift ? 'Lause 1.7' : (mu0 ? 'Lause 1.5' : 'Lause 1.7'),
    diagram: diagramFromMatrix(P, L), kind: 'prob',
    oracle: { type: 'mu', P: num(P), start: num(start), t, y },
  });
});

// ============================================================
// t1: Polun todennäköisyys
// ============================================================
const mcPath = withRetry((rng, level) => {
  const n = level <= 2 ? 3 : 4;
  const t = [0, 2, 2, 3, 4, 3][level];
  const P = randomChain(rng, n, { dens: [2, 3, 4], maxNz: 3 });
  const L = labels(n);
  const xs = [rng.int(0, n - 1)];
  for (let s = 0; s < t; s++) {
    const nz = P[xs[s]].map((p, j) => (p.isZero() ? -1 : j)).filter((j) => j >= 0);
    xs.push(rng.pick(nz));
  }
  const mu0 = level >= 2 && level <= 4 ? randomDist(rng, n) : null;
  if (mu0) need(!mu0[xs[0]].isZero(), 'mu0 zero');
  const prod = (from) => xs.slice(from, -1).reduce((acc, a, i) => acc.mul(P[a][xs[from + i + 1]]), ONE);
  const wr = [];
  let val, ask, explain, ref = 'Lause 1.9';
  if (level === 5) {
    // X_1 vapaa: P(X_2=x2,...,X_t=xt | X_0=x0) = P^2(x0,x2) * prod_{s>=2}
    const P2 = matPow(P, 2);
    const rest = prod(2);
    val = P2[xs[0]][xs[2]].mul(rest);
    ask = `P(${xs.slice(2).map((x, i) => `X_{${i + 2}}=${L[x]}`).join(',\\ ')}\\mid X_0=${L[xs[0]]})`;
    wr.push(fopt(P[xs[0]][xs[2]].mul(rest),
      'Käytit yhden askeleen siirtymää $P(x_0,x_2)$, vaikka hetkien 0 ja 2 välissä on kaksi askelta. Välitila $X_1$ on vapaa, joten tarvitaan $P^2(x_0,x_2)$.', 'step-off'));
    wr.push(fopt(P[xs[0]][xs[1]].mul(P[xs[1]][xs[2]]).mul(rest),
      `Kiinnitit välitilan $X_1=${L[xs[1]]}$. Koska $X_1$:tä ei ole annettu, summataan sen kaikkien arvojen yli, mikä antaa $P^2(x_0,x_2)$.`, 'one-path'));
    wr.push(fopt(rest,
      'Jätit kahden ensimmäisen askeleen todennäköisyyden pois kokonaan.', 'missing-factor'));
    wr.push(fopt(P2[xs[0]][xs[2]],
      'Laskit vain kahden ensimmäisen askeleen todennäköisyyden etkä kertonut loppupolun siirtymillä.', 'missing-factor'));
    explain = `Välitila $X_1$ on vapaa, joten Markov-ominaisuudesta ja Lauseesta 1.7 saadaan $P^2(${L[xs[0]]},${L[xs[2]]})$ kerrottuna loppupolun siirtymillä: $${fr(P2[xs[0]][xs[2]])}\\cdot ${fr(rest)} = ${fr(val)}$.`;
    ref = 'Lauseet 1.7 ja 1.9';
  } else {
    const pr = prod(0);
    val = mu0 ? mu0[xs[0]].mul(pr) : pr;
    const evs = xs.map((x, i) => `X_{${i}}=${L[x]}`).join(',\\ ');
    ask = mu0 ? `P(${evs})` : `P(${xs.slice(1).map((x, i) => `X_{${i + 1}}=${L[x]}`).join(',\\ ')}\\mid X_0=${L[xs[0]]})`;
    if (mu0) wr.push(fopt(pr, 'Unohdit alkujakauman tekijän $\\mu_0(x_0)$. Lauseen 1.9 mukaan polun todennäköisyys alkaa tekijällä $\\mu_0(x_0)$.', 'forgot-mu0'));
    else wr.push(fopt(pr.div(n), `Kerroit tasajakauman todennäköisyydellä $1/${n}$, vaikka alkutila on annettu ehtona. Ehdollinen todennäköisyys ei sisällä alkujakaumaa.`, 'extra-factor'));
    for (let s = 0; s < t; s++) {
      const a = xs[s], b = xs[s + 1];
      if (P[b][a].eq(P[a][b])) continue;
      const alt = xs.slice(0, -1).reduce((acc, u, i) => acc.mul(i === s ? P[b][a] : P[u][xs[i + 1]]), ONE);
      wr.push(fopt(mu0 ? mu0[xs[0]].mul(alt) : alt,
        `Käytit siirtymää väärään suuntaan: $P(${L[b]},${L[a]})$ eikä $P(${L[a]},${L[b]})$. Rivi on lähtötila ja sarake kohdetila.`, 'transpose'));
      break;
    }
    const noLast = xs.slice(0, -2).reduce((acc, u, i) => acc.mul(P[u][xs[i + 1]]), ONE);
    wr.push(fopt(mu0 ? mu0[xs[0]].mul(noLast) : noLast, 'Jätit viimeisen siirtymän tekijän pois. Polussa, jossa on $t$ askelta, on $t$ siirtymätekijää.', 'missing-factor'));
    const noFirst = prod(1);
    wr.push(fopt(mu0 ? mu0[xs[0]].mul(noFirst) : noFirst, 'Jätit ensimmäisen siirtymän tekijän pois.', 'missing-factor'));
    const factors = xs.slice(0, -1).map((u, i) => fr(P[u][xs[i + 1]]));
    explain = `Lauseen 1.9 mukaan $P(X_0=x_0,\\dots,X_t=x_t)=\\mu_0(x_0)P(x_0,x_1)\\cdots P(x_{t-1},x_t)$. `
      + (mu0 ? `Tässä $${fr(mu0[xs[0]])}\\cdot ${factors.join('\\cdot ')} = ${fr(val)}$.`
        : `Ehdollisessa todennäköisyydessä alkutila on annettu, joten kerrotaan vain siirtymät: $${factors.join('\\cdot ')} = ${fr(val)}$.`);
  }
  need(!val.isZero(), 'zero');
  const choices = buildChoices(rng, fopt(val), wr, 'prob');
  const intro = mu0 ? ` Alkujakauma on $\\mu_0=${texVec(mu0)}$.` : '';
  return question({
    topic: 't1', level,
    prompt: `Markov-ketjun tilat ovat ${L.join(', ')} ja siirtymämatriisi on ${pm(P)}${intro} Laske $${ask}$.`,
    choices, explain, ref, diagram: diagramFromMatrix(P, L), kind: 'prob',
  });
});

// ============================================================
// t1: Esiintyvyysmatriisi G_t
// ============================================================
const mcOccupancy = withRetry((rng, level) => {
  const cfg = [null, { n: 2, t: 2 }, { n: 2, t: 3 }, { n: 3, t: 3 }, { n: 3, t: 4 }, { n: 4, t: 4 }][level];
  const { n, t } = cfg;
  const P = randomChain(rng, n, { dens: [2, 3, 4], maxNz: Math.min(3, n) });
  const L = labels(n);
  const x = rng.int(0, n - 1);
  const y = rng.chance(0.6) ? x : rng.int(0, n - 1);
  const pows = [];
  for (let s = 0; s <= t + 1; s++) pows.push(matPow(P, s)[x][y]);
  const sum = (a, b) => fsum(pows.slice(a, b + 1));
  const val = sum(0, t - 1);
  need(!val.isZero(), 'zero');
  const wr = [
    fopt(sum(1, t - 1), 'Unohdit termin $P^0=I$. Hetki $s=0$ kuuluu summaan, joten lähtötila lasketaan käynniksi, kun $x=y$.', 'forgot-identity'),
    fopt(sum(0, t), `Summasit yhden termin liikaa. $G_t=\\sum_{s=0}^{t-1}P^s$ sisältää hetket $0,\\dots,t-1$, eli ${t} termiä.`, 'step-off'),
    fopt(sum(1, t), 'Summasit hetket $1,\\dots,t$. Oikein on $0,\\dots,t-1$.', 'step-off'),
    fopt(pows[t], 'Laskit todennäköisyyden olla tilassa $y$ hetkellä $t$. Kysytty on odotettu käyntien määrä, eli summa todennäköisyyksistä.', 'prob-vs-expect'),
    fopt(F(t).mul(P[x][y]), 'Oletit, että jokaisella askeleella todennäköisyys on $P(x,y)$. Vain ensimmäinen askel lähtee varmasti tilasta $x$.', 'one-step'),
  ];
  const choices = buildChoices(rng, fopt(val), wr, 'nonneg');
  const terms = pows.slice(0, t).map((p, s) => `P^{${s}}(${L[x]},${L[y]})=${fr(p)}`);
  return question({
    topic: 't1', level,
    prompt: `Markov-ketjun siirtymämatriisi on ${pm(P)} Olkoon $N_t(y)=\\sum_{s=0}^{t-1}\\mathbf{1}(X_s=y)$ käyntien lukumäärä (number of visits). Laske $G_{${t}}(${L[x]},${L[y]})=E(N_{${t}}(${L[y]})\\mid X_0=${L[x]})$.`,
    choices,
    explain: `Lauseen 1.10 mukaan $G_t=\\sum_{s=0}^{t-1}P^s$, missä $P^0=I$. Tässä $${terms.join(',\\ ')}$, joten summa on $${fr(val)}$.`,
    ref: 'Lause 1.10', diagram: diagramFromMatrix(P, L), kind: 'nonneg',
    oracle: { type: 'occ', P: num(P), x, y, t },
  });
});

// ============================================================
// t2: Tasapainojakauma
// ============================================================
const mcStationary = withRetry((rng, level) => {
  const n = [0, 2, 2, 3, 3, 4][level];
  const P = irreducibleChain(rng, n, { dens: n === 2 ? [2, 3, 4, 5] : [2, 3, 4], maxNz: Math.min(3, n), minNz: n === 2 ? 1 : 1 });
  const L = labels(n);
  const pi = stationary(P);
  need(maxDen(pi, n <= 3 ? 40 : 60), 'den');
  const x = rng.int(0, n - 1);
  const val = pi[x];
  const adj = adjacency(P);
  const aperiodic = period(adj, 0) === 1;
  let ask, ref = 'Lause 2.8, kaavat (2.1)–(2.3)', lead = '';
  if (level === 4) {
    ask = `\\lim_{t\\to\\infty}\\frac{N_t(${L[x]})}{t}`;
    lead = `Ketju on yhtenäinen (irreducible). Mikä on pitkän aikavälin osuus ajasta, jonka ketju viettää tilassa ${L[x]}, eli `;
    ref = 'Lause 3.3';
  } else if (level === 5 && aperiodic) {
    ask = `\\lim_{t\\to\\infty}P(X_t=${L[x]}\\mid X_0=${L[(x + 1) % n]})`;
    lead = 'Ketju on yhtenäinen ja jaksoton (aperiodic). Laske ';
    ref = 'Lause 2.14';
  } else {
    ask = `\\pi(${L[x]})`;
    lead = 'Ketju on yhtenäinen, joten sillä on yksikäsitteinen tasapainojakauma (invariant distribution) $\\pi$. Laske ';
  }
  const wr = [];
  // väärin päin: 2 tilaa -> toisen tilan arvo; muuten viipymäpainot
  if (n === 2) {
    wr.push(fopt(pi[1 - x], 'Painot väärin päin. Tasapainossa $\\pi(1)P(1,2)=\\pi(2)P(2,1)$, joten $\\pi(x)$ on verrannollinen siirtymään tilaan $x$ päin, ei siitä poispäin.', 'reversed-weights'));
  }
  const hold = P.map((row, i) => ONE.div(ONE.sub(row[i])));
  wr.push(fopt(hold[x].div(fsum(hold)), 'Painotit tiloja pelkillä viipymäajoilla $1/(1-P(x,x))$. Tasapainojakauma riippuu myös siitä, kuinka usein tilaan saavutaan.', 'reversed-weights'));
  wr.push(fopt(F(1, n), 'Oletit tasajakauman. Se on tasapainojakauma vain, jos myös sarakesummat ovat 1 (kaksoisstokastinen matriisi).', 'uniform'));
  const ref0 = (x + 1) % n;
  wr.push(fopt(pi[x].div(pi[ref0]), `Ratkaisit tasapainoyhtälöt asettamalla $\\pi(${L[ref0]})=1$ mutta unohdit normituksen $\\sum_x\\pi(x)=1$.`, 'unnormalized'));
  const col = fsum(P.map((row) => row[x]));
  wr.push(fopt(col.div(n), 'Laskit yhden askeleen jakauman $\\mu_1$ tasajakaumasta. Tasapainojakauma vaatii, että $\\pi P=\\pi$.', 'one-step'));
  wr.push(fopt(col, `Laskit sarakkeen ${L[x]} summan. Se ei ole jakauma ilman painoja $\\pi(y)$.`, 'unnormalized'));
  wr.push(fopt(P[x][x], 'Luit todennäköisyyden pysyä tilassa. Tasapainojakauma ei ole yksittäinen siirtymätodennäköisyys.', 'misread'));
  const choices = buildChoices(rng, fopt(val), wr, 'prob');
  return question({
    topic: 't2', level,
    prompt: `Markov-ketjun tilat ovat ${L.join(', ')} ja siirtymämatriisi on ${pm(P)} ${lead}$${ask}$.`,
    choices,
    explain: `Ratkaistaan tasapainoyhtälöt (balance equations) $\\pi P=\\pi$ ja normitus $\\sum_x\\pi(x)=1$: $\\pi=${texVec(pi)}$. `
      + (level === 4 ? 'Lauseen 3.3 mukaan tilassa vietetyn ajan osuus lähestyy arvoa $\\pi(y)$ alkutilasta riippumatta (myös jaksollisessa ketjussa). ' : '')
      + (level === 5 && aperiodic ? 'Yhtenäisen ja jaksottoman ketjun rajajakauma on tasapainojakauma alkutilasta riippumatta (Lause 2.14). ' : '')
      + `Kysytty arvo on $${fr(val)}$.`,
    ref, diagram: diagramFromMatrix(P, L), kind: 'prob',
    oracle: { type: 'stat', P: num(P), x },
  });
});

// ============================================================
// t2: Luokittelu (komponentit, väistyvät tilat, jakso)
// ============================================================
function randomGraph(rng, n, { selfProb = 0.2, maxOut = 2 } = {}) {
  const adj = Array.from({ length: n }, () => Array(n).fill(false));
  for (let i = 0; i < n; i++) {
    const k = rng.int(1, maxOut);
    const targets = rng.sample([...Array(n).keys()].filter((j) => j !== i), k);
    targets.forEach((j) => { adj[i][j] = true; });
    if (rng.chance(selfProb)) adj[i][i] = true;
  }
  return adj;
}
function cyclicGraph(rng, n, d) {
  // tilat ryhmiin 0..d-1, nuolet ryhmästä g ryhmään g+1 (mod d)
  const grp = rng.shuffle([...Array(n).keys()].map((i) => i % d));
  const adj = Array.from({ length: n }, () => Array(n).fill(false));
  for (let i = 0; i < n; i++) {
    const cand = [...Array(n).keys()].filter((j) => j !== i && grp[j] === (grp[i] + 1) % d);
    if (!cand.length) throw new Retry('cyc');
    rng.sample(cand, Math.min(cand.length, rng.int(1, 2))).forEach((j) => { adj[i][j] = true; });
  }
  return adj;
}
function adjDiagram(adj) {
  const n = adj.length;
  const L = labels(n);
  const edges = [];
  adj.forEach((row, i) => row.forEach((e, j) => { if (e) edges.push([L[i], L[j], '']); }));
  return { layout: 'circle', nodes: L, edges };
}
function weakComponents(adj) {
  const n = adj.length;
  const und = adj.map((row, i) => row.map((e, j) => e || adj[j][i]));
  return components(und).comps.length;
}
const setTex = (arr) => (arr.length ? `$\\{${arr.map(lbl).join(',')}\\}$` : 'ei yhtään ($\\emptyset$)');

const mcClassify = withRetry((rng, level) => {
  const kind = [null, 'count', 'transient', 'period', rng.pick(['transient', 'count']), 'period'][level];
  const n = [0, 4, 5, 5, 6, 6][level];
  const note = 'Nuoli $x\\to y$ tarkoittaa, että $P(x,y)>0$.';
  if (kind === 'period') {
    const d = rng.pick([1, 2, 2, 3]);
    const adj = d === 1 ? randomGraph(rng, n, { selfProb: 0, maxOut: 2 }) : cyclicGraph(rng, n, d);
    need(isIrreducible(adj), 'irr');
    const x = rng.int(0, n - 1);
    const per = period(adj, x);
    const ts = returnTimes(adj, x, 3 * n);
    need(ts.length >= 2, 'ts');
    const t0 = ts[0], t1 = ts.find((t) => t % t0 !== 0) || ts[1];
    const wrongs = [
      { v: t0, t: `$${t0}$`, why: `Luit jakson vain lyhimmästä syklistä (pituus ${t0}). Jakso on kaikkien mahdollisten paluuaikojen suurin yhteinen tekijä.`, tag: 'one-cycle' },
      { v: t1, t: `$${t1}$`, why: `Luit jakson yhdestä syklistä (pituus ${t1}). Jakso on kaikkien paluuaikojen syt.`, tag: 'one-cycle' },
      { v: 1, t: '$1$', why: 'Oletit ketjun jaksottomaksi. Tilassa ei ole silmukkaa, eivätkä kaikki paluuajat ole yhteistekijättömiä.', tag: 'assumed-aperiodic' },
      { v: n, t: `$${n}$`, why: 'Tilojen määrä ei ole jakso. Jakso määräytyy paluuaikojen suurimmasta yhteisestä tekijästä.', tag: 'misread' },
      { v: t0 * t1 / gcd(t0, t1), t: `$${t0 * t1 / gcd(t0, t1)}$`, why: 'Otit syklien pituuksien pienimmän yhteisen jaettavan. Jakso on suurin yhteinen tekijä.', tag: 'lcm-gcd' },
      { v: 2, t: '$2$', why: 'Arvasit jakson kahdeksi, mutta paluuaikojen syt on eri.', tag: 'one-cycle' },
    ];
    const choices = buildChoices(rng, { v: per, t: `$${per}$` }, wrongs, 'int');
    return question({
      topic: 't2', level,
      prompt: `Markov-ketjun siirtymäkaavio (transition diagram) on kuvassa. ${note} Ketju on yhtenäinen. Mikä on tilan ${lbl(x)} jakso (period)?`,
      choices,
      explain: `Jakso on paluuaikojen joukon $\\{t\\ge1: P^t(x,x)>0\\}$ suurin yhteinen tekijä. Tilasta ${lbl(x)} voi palata esimerkiksi ajoissa $${ts.slice(0, 6).join(', ')}$, ja näiden syt on $${per}$.`,
      ref: 'Luku 2.4 (jakson määritelmä)', diagram: adjDiagram(adj), calcFirst: true, kind: 'int',
    });
  }
  const adj = randomGraph(rng, n, { selfProb: 0.3, maxOut: level <= 2 ? 2 : 2 });
  const { comps, absorbing, comp } = components(adj);
  if (kind === 'count') {
    const c = comps.length;
    need(c >= 2 && c < n, 'count');
    const absC = absorbing.filter(Boolean).length;
    const multi = comps.filter((cc) => cc.length > 1).length;
    const wrongs = [
      { v: absC, t: `$${absC}$`, why: 'Laskit vain absorboivat komponentit. Myös väistyvät (transient) komponentit lasketaan.', tag: 'only-absorbing' },
      { v: n, t: `$${n}$`, why: 'Pidit jokaista tilaa omana komponenttinaan. Tilat $x\\leftrightarrow y$, joista pääsee toisiinsa molempiin suuntiin, kuuluvat samaan komponenttiin.', tag: 'misread' },
      { v: multi, t: `$${multi}$`, why: 'Et laskenut yksittäisiä tiloja komponenteiksi. Yksittäinenkin tila on oma komponenttinsa.', tag: 'misread' },
      { v: weakComponents(adj), t: `$${weakComponents(adj)}$`, why: 'Yhdistit tilat, joiden välillä on nuoli vain yhteen suuntaan. Komponentissa tiloista pitää päästä toisiinsa molempiin suuntiin.', tag: 'weak-strong' },
      { v: c + 1, t: `$${c + 1}$`, why: 'Jaoit jonkin komponentin kahtia, vaikka sen tiloista pääsee toisiinsa molempiin suuntiin.', tag: 'misread' },
    ];
    const choices = buildChoices(rng, { v: c, t: `$${c}$` }, wrongs.filter((w) => w.v >= 1), 'int');
    return question({
      topic: 't2', level,
      prompt: `Markov-ketjun siirtymäkaavio on kuvassa. ${note} Montako komponenttia (components) ketjulla on?`,
      choices,
      explain: `Komponentit ovat relaation $x\\leftrightarrow y$ (molempiin suuntiin saavutettavissa) ekvivalenssiluokat: ${comps.map((cc) => `$\\{${cc.map(lbl).join(',')}\\}$${absorbing[comps.indexOf(cc)] ? ' (absorboiva)' : ' (väistyvä)'}`).join(', ')}. Niitä on ${c}.`,
      ref: 'Luku 2.3 (komponentit)', diagram: adjDiagram(adj), calcFirst: false, kind: 'int',
    });
  }
  // transient
  const T = [...Array(n).keys()].filter((i) => !absorbing[comp[i]]);
  need(T.length >= 1 && T.length < n, 'T');
  const noLoop = [...Array(n).keys()].filter((i) => !adj[i][i]);
  const absS = [...Array(n).keys()].filter((i) => absorbing[comp[i]]);
  const singles = [...Array(n).keys()].filter((i) => comps[comp[i]].length === 1 && !adj[i][i]);
  const key = (arr) => 'S' + arr.join(',');
  const wrongs = [
    { k: key(noLoop), t: setTex(noLoop), why: 'Sekoitit silmukan palautuvuuteen. Silmukka $P(x,x)>0$ ei tee tilasta palautuvaa, eikä silmukan puuttuminen tee siitä väistyvää.', tag: 'loop-recurrence' },
    { k: key(absS), t: setTex(absS), why: 'Väärin päin: nämä ovat absorboivien komponenttien tiloja, ja ne ovat palautuvia (recurrent).', tag: 'reversed' },
    { k: key(singles), t: setTex(singles), why: 'Pidit väistyvinä vain yksittäisiä tiloja. Myös usean tilan komponentti on väistyvä, jos siitä pääsee pois.', tag: 'misread' },
    { k: key([]), t: setTex([]), why: 'Oletit kaikki tilat palautuviksi. Tila on väistyvä, jos sen komponentista pääsee pois eikä sinne voi palata.', tag: 'misread' },
  ];
  const choices = buildChoices(rng, { k: key(T), t: setTex(T) }, wrongs, 'any');
  return question({
    topic: 't2', level,
    prompt: `Markov-ketjun siirtymäkaavio on kuvassa. ${note} Mitkä tilat ovat väistyviä (transient)?`,
    choices,
    explain: `Äärellisessä ketjussa tila on palautuva (recurrent) täsmälleen silloin, kun sen komponentti on absorboiva eli siitä ei pääse pois. Komponentit: ${comps.map((cc, i) => `$\\{${cc.map(lbl).join(',')}\\}$ ${absorbing[i] ? '(absorboiva)' : '(väistyvä)'}`).join(', ')}. Väistyvät tilat: ${setTex(T)}.`,
    ref: 'Luvut 2.3 ja 5.2', diagram: adjDiagram(adj), calcFirst: false, kind: 'any',
  });
});

// ============================================================
// t3: Kustannusmallit
// ============================================================
const mcCost = withRetry((rng, level) => {
  const n = [0, 2, 2, 3, 3, 4][level];
  const P = irreducibleChain(rng, n, { dens: [2, 3, 4], maxNz: Math.min(3, n) });
  const L = labels(n);
  const c = Array.from({ length: n }, () => F(rng.int(0, 9)));
  need(new Set(c.map(String)).size > 1, 'const');
  const x0 = rng.int(0, n - 1);
  const ctex = texVec(c);
  if (level === 4) {
    // äärellinen aikaväli: E(V_t | X0=x) = sum_{s=0}^{t-1} (P^s c)(x)
    const t = rng.int(2, 3);
    const Pc = (s) => dot(matPow(P, s)[x0], c);
    const val = fsum([...Array(t).keys()].map(Pc));
    const pi = stationary(P);
    const wr = [
      fopt(fsum([...Array(t).keys()].map((s) => Pc(s + 1))), 'Summasit hetket $1,\\dots,t$. $V_t=\\sum_{s=0}^{t-1}C_s(X_s)$ alkaa hetkestä 0, joten alkutilan kustannus kuuluu summaan.', 'step-off'),
      fopt(F(t).mul(dot(pi, c)), 'Käytit pitkän aikavälin keskiarvoa $t\\,\\pi c$. Lyhyellä aikavälillä alkutila vaikuttaa, ja tarkka arvo saadaan esiintyvyysmatriisista $G_t$.', 'long-run-approx'),
      fopt(F(t).mul(c[x0]), 'Oletit ketjun pysyvän alkutilassa koko ajan.', 'misread'),
      fopt(fsum([...Array(t + 1).keys()].map(Pc)), `Summasit yhden termin liikaa: $t=${t}$ tarkoittaa hetkiä $0,\\dots,${t - 1}$.`, 'step-off'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't3', level,
      prompt: `Markov-ketjun siirtymämatriisi on ${pm(P)} Kun ketju on tilassa $y$, kertyy kustannus $c(y)$ yhtä aika-askelta kohden, missä $c=${ctex}$ (tilat ${L.join(', ')}). Olkoon $V_t=\\sum_{s=0}^{t-1}c(X_s)$. Laske $E(V_{${t}}\\mid X_0=${L[x0]})$.`,
      choices,
      explain: `Lauseen 3.6 mukaan $E(V_t\\mid X_0=x)=(G_t c)(x)=\\sum_{s=0}^{t-1}(P^s c)(x)$. Tässä termit ovat ${[...Array(t).keys()].map((s) => `$(P^{${s}}c)(${L[x0]})=${fr(Pc(s))}$`).join(', ')}, ja niiden summa on $${fr(val)}$.`,
      ref: 'Lause 3.6', diagram: diagramFromMatrix(P, L), kind: 'any',
      oracle: { type: 'costT', P: num(P), c: num(c), x: x0, t },
    });
  }
  const pi = stationary(P);
  need(maxDen(pi, 40), 'den');
  const val = dot(pi, c);
  const wr = [
    fopt(fsum(c).div(n), 'Laskit tavallisen keskiarvon kustannuksista. Tilat painotetaan tasapainojakaumalla $\\pi$.', 'plain-average'),
    fopt(c[x0], 'Pitkän aikavälin keskikustannus ei riipu alkutilasta (Lause 3.8), joten alkutilan kustannus ei ole vastaus.', 'initial-state'),
    fopt(dot(P[x0], c), 'Laskit vain yhden askeleen odotetun kustannuksen alkutilasta.', 'one-step'),
  ];
  if (n === 2) wr.push(fopt(dot([pi[1], pi[0]], c), 'Painot väärin päin: käytit tilan 1 kustannukselle tilan 2 tasapainotodennäköisyyttä ja päinvastoin.', 'reversed-weights'));
  const hold = P.map((row, i) => ONE.div(ONE.sub(row[i])));
  const hs = fsum(hold);
  wr.push(fopt(dot(hold.map((h) => h.div(hs)), c), 'Painotit kustannuksia pelkillä viipymäajoilla. Oikeat painot ovat tasapainojakauman $\\pi$ arvot.', 'reversed-weights'));
  const choices = buildChoices(rng, fopt(val), wr, 'any');
  return question({
    topic: 't3', level,
    prompt: `Markov-ketjun siirtymämatriisi on ${pm(P)} Kun ketju on tilassa $y$, kertyy kustannus $c(y)$ yhtä aika-askelta kohden, missä $c=${ctex}$ (tilat ${L.join(', ')}). Ketju lähtee tilasta ${L[x0]}. Laske pitkän aikavälin keskikustannus $\\lim_{t\\to\\infty}\\frac1t E(V_t)$.`,
    choices,
    explain: `Ketju on yhtenäinen, joten Lauseen 3.8 mukaan $\\lim_{t\\to\\infty}\\frac1tE(V_t)=\\pi\\cdot c=\\sum_y\\pi(y)c(y)$ alkutilasta riippumatta. Tasapainojakauma on $\\pi=${texVec(pi)}$, joten tulos on $${fr(val)}$.`,
    ref: 'Lause 3.8', diagram: diagramFromMatrix(P, L), kind: 'any',
    oracle: { type: 'cost', P: num(P), c: num(c) },
  });
});

// ============================================================
// t4: Kulkuajat
// ============================================================
function chainToTarget(rng, n, A, opts) {
  for (let i = 0; i < 300; i++) {
    const P = [];
    for (let r = 0; r < n; r++) {
      if (A.includes(r)) P.push(Array.from({ length: n }, (_, j) => (j === r ? ONE : ZERO)));
      else P.push(randomRow(rng, n, r, opts));
    }
    const R = reach(adjacency(P));
    if ([...Array(n).keys()].every((r) => A.some((a) => R[r][a]))) return P;
  }
  throw new Retry('target');
}

const mcPassage = withRetry((rng, level) => {
  const n = [0, 3, 3, 4, 4, 5][level];
  const A = level >= 4 && rng.chance(0.5) ? [n - 2, n - 1] : [n - 1];
  const P = chainToTarget(rng, n, A, { dens: [2, 3, 4], maxNz: 3 });
  const L = labels(n);
  const free = [...Array(n).keys()].filter((i) => !A.includes(i));
  // (I - P_FF) k = 1
  const M = free.map((i) => free.map((j) => (i === j ? ONE : ZERO).sub(P[i][j])));
  const k = solveLinear(M, free.map(() => ONE));
  need(maxDen(k, 30) && k.every((v) => v.le(25)), 'nice');
  const xi = rng.int(0, free.length - 1);
  const x = free[xi];
  const val = k[xi];
  const adj = adjacency(P);
  const sp = shortestPath(adj, x, A);
  const pA = fsum(A.map((a) => P[x][a]));
  const wr = [
    fopt(val.sub(1), 'Unohdit ensiaskelyhtälöstä termin $+1$, joka laskee ensimmäisen askeleen. Tulos jää yhden askeleen liian pieneksi.', 'forgot-plus-one'),
    fopt(val.add(1), 'Laskit vierailtujen tilojen määrän (mukaan lukien lähtötila), et askelten määrää. $T_A$ laskee askeleet.', 'off-by-one'),
    fopt(F(sp), `Laskit lyhimmän polun pituuden (${sp}). Odotettu kulkuaika ottaa huomioon kaikki polut todennäköisyyksineen.`, 'shortest-path'),
  ];
  free.forEach((z, zi) => { if (z !== x) wr.push(fopt(k[zi], `Ratkaisit yhtälöryhmän oikein mutta luit väärän lähtötilan arvon: $k_A(${L[z]})$.`, 'wrong-start')); });
  if (!pA.isZero()) wr.push(fopt(ONE.div(pA), 'Oletit, että joka askeleella osutaan joukkoon $A$ todennäköisyydellä $P(x,A)$ (geometrinen jakauma). Ketju kuitenkin siirtyy välillä muihin tiloihin, joista todennäköisyys on eri.', 'geometric'));
  const choices = buildChoices(rng, fopt(val), wr, 'nonneg');
  const eqs = free.map((i) => `k(${L[i]})=1+${free.map((j) => (P[i][j].isZero() ? null : `${P[i][j].tex('tfrac')}k(${L[j]})`)).filter(Boolean).join('+') || '0'}`);
  return question({
    topic: 't4', level,
    prompt: `Markov-ketjun siirtymämatriisi on ${pm(P)} Olkoon $A=${texSet(A.map(lbl))}$ ja $T_A=\\min\\{t\\ge0: X_t\\in A\\}$. Laske odotettu kulkuaika (expected passage time) $k_A(${L[x]})=E(T_A\\mid X_0=${L[x]})$.`,
    choices,
    explain: `Lauseen 4.1 ensiaskelyhtälöt: $k_A(x)=0$, kun $x\\in A$, ja muuten $k_A(x)=1+\\sum_y P(x,y)k_A(y)$. Tässä $${eqs.join(',\\quad ')}$. Ratkaisu: ${free.map((i, j) => `$k_A(${L[i]})=${fr(k[j])}$`).join(', ')}.`,
    ref: 'Lause 4.1', diagram: diagramFromMatrix(P, L), kind: 'nonneg',
    oracle: { type: 'pass', P: num(P), A, x },
  });
});

// ============================================================
// t4: Osumatodennäköisyydet
// ============================================================
const mcHitting = withRetry((rng, level) => {
  const n = [0, 3, 4, 4, 5, 5][level];
  const a = n - 1, b = 0;
  const P = chainToTarget(rng, n, [a, b], { dens: [2, 3, 4], maxNz: 3 });
  // varmista että ainakin yksi tila saavuttaa molemmat
  const L = labels(n);
  const free = [...Array(n).keys()].filter((i) => i !== a && i !== b);
  const M = free.map((i) => free.map((j) => (i === j ? ONE : ZERO).sub(P[i][j])));
  const rhs = free.map((i) => P[i][a]);
  const h = solveLinear(M, rhs);
  need(maxDen(h, 40), 'den');
  const xi = rng.int(0, free.length - 1);
  const x = free[xi];
  const val = h[xi];
  need(!val.isZero() && !val.eq(ONE), 'trivial');
  const wr = [
    fopt(ONE.sub(val), `Laskit todennäköisyyden osua toiseen absorboivaan tilaan ${L[b]} (komplementti).`, 'complement'),
    fopt(P[x][a], 'Huomioit vain suoran siirtymän tilaan $A$. Ketju voi osua $A$:han myöhemmin myös muiden tilojen kautta.', 'one-step'),
    F(1, 2) && fopt(F(1, 2), 'Oletit molemmat absorboivat tilat yhtä todennäköisiksi.', 'uniform'),
  ];
  const direct = P[x][a].add(P[x][b]);
  if (!direct.isZero()) wr.push(fopt(P[x][a].div(direct), 'Ehdollistit ensimmäiseen suoraan siirtymään absorboivaan tilaan ja ohitit muut tilat. Tämä toimii vain, jos muut siirtymät palaavat samaan tilaan.', 'one-step'));
  free.forEach((z, zi) => { if (z !== x) wr.push(fopt(h[zi], `Ratkaisit yhtälöt oikein mutta luit väärän lähtötilan arvon: $h_A(${L[z]})$.`, 'wrong-start')); });
  const choices = buildChoices(rng, fopt(val), wr, 'prob');
  const eqs = free.map((i) => `h(${L[i]})=${[...Array(n).keys()].map((j) => (P[i][j].isZero() ? null : (j === a ? `${P[i][j].tex('tfrac')}` : (j === b ? null : `${P[i][j].tex('tfrac')}h(${L[j]})`)))).filter(Boolean).join('+') || '0'}`);
  return question({
    topic: 't4', level,
    prompt: `Markov-ketjun siirtymämatriisi on ${pm(P)} Tilat ${L[b]} ja ${L[a]} ovat absorboivia. Olkoon $A=\\{${L[a]}\\}$. Laske osumatodennäköisyys (hitting probability) $h_A(${L[x]})=P(T_A<\\infty\\mid X_0=${L[x]})$.`,
    choices,
    explain: `Lauseen 4.4 yhtälöt: $h_A(x)=1$, kun $x\\in A$, ja muuten $h_A(x)=\\sum_yP(x,y)h_A(y)$. Lisäksi $h_A(${L[b]})=0$, koska tilasta ${L[b]} ei pääse pois. Siis $${eqs.join(',\\quad ')}$, josta ${free.map((i, j) => `$h_A(${L[i]})=${fr(h[j])}$`).join(', ')}.`,
    ref: 'Lause 4.4', diagram: diagramFromMatrix(P, L), kind: 'prob',
    oracle: { type: 'hit', P: num(P), a, b, x },
  });
});

// ============================================================
// t4: Gambler's ruin
// ============================================================
const PS = [F(1, 3), F(2, 3), F(1, 4), F(3, 4), F(2, 5), F(3, 5)];
const gamblersRuin = withRetry((rng, level) => {
  const fair = level <= 2;
  const p = fair ? F(1, 2) : rng.pick(PS);
  const M = level <= 1 ? rng.int(3, 5) : level <= 3 ? rng.int(3, 5) : rng.int(4, 6);
  const x = rng.int(1, M - 1);
  const askRuin = level === 2 || level === 5;
  const q = ONE.sub(p);
  const alpha = q.div(p);
  const hFor = (al, xx) => (al.eq(ONE) ? F(xx, M) : al.pow(xx).sub(1).div(al.pow(M).sub(1)));
  const h = hFor(alpha, x);
  const val = askRuin ? ONE.sub(h) : h;
  const flip = (v) => (askRuin ? ONE.sub(v) : v);
  const wr = [
    fopt(ONE.sub(val), askRuin ? 'Laskit todennäköisyyden saavuttaa tavoite $M$, et vararikon todennäköisyyttä $1-h(x)$.' : 'Laskit vararikon todennäköisyyden $1-h(x)$, et tavoitteen saavuttamisen todennäköisyyttä.', 'complement'),
    fopt(flip(p.pow(M - x)), `Laskit todennäköisyyden voittaa ${M - x} kierrosta peräkkäin. Tavoitteeseen voi päästä myös häviöiden kautta.`, 'p-power'),
  ];
  if (!fair) {
    wr.push(fopt(flip(F(x, M)), 'Käytit reilun pelin kaavaa $x/M$, vaikka $p\\neq 1/2$.', 'fair-formula'));
    wr.push(fopt(flip(hFor(p.div(q), x)), 'Suhde väärin päin: kaavassa on $\\alpha=(1-p)/p$, ei $p/(1-p)$.', 'reversed-ratio'));
    wr.push(fopt(flip(hFor(alpha, M - x)), 'Laskit lähtöpisteen väärästä päästä: käytit lukua $M-x$ eikä $x$.', 'wrong-start'));
  } else {
    wr.push(fopt(flip(F(x, M + 1)), 'Käytit nimittäjänä tilojen määrää $M+1$. Oikea kaava on $h(x)=x/M$.', 'off-by-one'));
    wr.push(fopt(flip(F(1, 2)), 'Oletit, että reilussa pelissä molemmat lopputulokset ovat yhtä todennäköisiä lähtöpisteestä riippumatta. Todennäköisyys riippuu lähtövarallisuudesta $x$.', 'uniform'));
    wr.push(fopt(flip(F(x - 1, M)), 'Siirsit lähtöpistettä yhdellä: oikea kaava on $x/M$.', 'off-by-one'));
  }
  const choices = buildChoices(rng, fopt(val), wr, 'prob');
  const nodes = Array.from({ length: M + 1 }, (_, i) => String(i));
  const edges = [];
  for (let i = 1; i < M; i++) { edges.push([String(i), String(i + 1), p.toString()]); edges.push([String(i), String(i - 1), q.toString()]); }
  edges.push(['0', '0', '1']); edges.push([String(M), String(M), '1']);
  const formula = fair ? `h(x)=\\frac{x}{M}=\\frac{${x}}{${M}}` : `h(x)=\\frac{\\alpha^x-1}{\\alpha^M-1},\\ \\alpha=\\frac{1-p}{p}=${fr(alpha)},\\ h(${x})=${fr(h)}`;
  return question({
    topic: 't4', level,
    prompt: `Pelaajalla on ${x} €. Joka kierroksella hän voittaa 1 € todennäköisyydellä $p=${fr(p)}$ ja häviää 1 € todennäköisyydellä $1-p$. Peli päättyy, kun varallisuus on $0$ tai $M=${M}$ €. ${askRuin ? 'Millä todennäköisyydellä pelaaja menettää kaikki rahansa (vararikko, ruin)?' : `Millä todennäköisyydellä pelaaja saavuttaa ${M} €?`}`,
    choices,
    explain: `Lause 4.7 (Gambler's ruin): $${formula}$.${askRuin ? ` Vararikon todennäköisyys on $1-h(${x})=${fr(val)}$.` : ''}`,
    ref: 'Lause 4.7', diagram: { layout: 'line', nodes, edges }, kind: 'prob',
    oracle: { type: 'ruin', p: p.toNumber(), M, x, ruin: askRuin },
  });
});

// ============================================================
// t5: Syntymis-kuolemisketju
// ============================================================
const BD = [F(1, 4), F(1, 3), F(1, 2), F(2, 3), F(3, 4)];
const mcBirthDeath = withRetry((rng, level) => {
  const M = [0, 2, 2, 3, 3, 4][level];
  const p = [], q = [];
  for (let x = 0; x <= M; x++) {
    p[x] = x < M ? rng.pick(BD) : ZERO;
    q[x] = x > 0 ? rng.pick(BD) : ZERO;
    need(p[x].add(q[x]).le(ONE), 'row');
  }
  const P = Array.from({ length: M + 1 }, (_, x) => Array.from({ length: M + 1 }, (_, y) => {
    if (y === x + 1) return p[x];
    if (y === x - 1) return q[x];
    if (y === x) return ONE.sub(p[x]).sub(q[x]);
    return ZERO;
  }));
  const w = [ONE];
  for (let x = 1; x <= M; x++) w.push(w[x - 1].mul(p[x - 1]).div(q[x]));
  const W = fsum(w);
  const pi = w.map((v) => v.div(W));
  need(maxDen(pi, 80), 'den');
  const x = rng.int(0, M);
  const val = pi[x];
  const wrv = [ONE];
  for (let i = 1; i <= M; i++) wrv.push(wrv[i - 1].mul(q[i]).div(p[i - 1]));
  const wr = [
    fopt(wrv[x].div(fsum(wrv)), 'Painot väärin päin. Pareittaisesta tasapainosta $\\pi(x)P(x,x+1)=\\pi(x+1)P(x+1,x)$ seuraa $\\pi(x+1)/\\pi(x)=P(x,x+1)/P(x+1,x)$.', 'reversed-weights'),
    fopt(F(1, M + 1), 'Oletit tasajakauman. Syntymis-kuolemisketjun tasapaino riippuu siirtymätodennäköisyyksien suhteista.', 'uniform'),
    fopt(w[x], 'Unohdit normituksen: laskit painon $w(x)$, jolla $w(0)=1$, mutta et jakanut summalla $\\sum_y w(y)$.', 'unnormalized'),
    fopt(P[x][x], 'Luit todennäköisyyden pysyä tilassa. Tasapainojakauma ei ole yksittäinen siirtymätodennäköisyys.', 'misread'),
  ];
  // indeksivirhe: suhde P(x,x+1)/P(x,x-1) samasta tilasta
  const wi = [ONE];
  let okIdx = true;
  for (let i = 1; i <= M; i++) {
    if (q[i].isZero()) { okIdx = false; break; }
    wi.push(wi[i - 1].mul(i < M ? p[i] : p[i - 1]).div(q[i]));
  }
  if (okIdx) wr.push(fopt(wi[x].div(fsum(wi)), 'Indeksit siirtyivät: käytit saman tilan suhdetta $P(x,x+1)/P(x,x-1)$, vaikka yhtälö yhdistää tilojen $x$ ja $x+1$ välisen virran.', 'index-shift'));
  const choices = buildChoices(rng, fopt(val), wr, 'prob');
  const L = Array.from({ length: M + 1 }, (_, i) => String(i));
  return question({
    topic: 't5', level,
    prompt: `Syntymis-kuolemisketjun (birth–death chain) tilat ovat $0,\\dots,${M}$ ja siirtymämatriisi on ${pm(P)} Laske tasapainojakauman arvo $\\pi(${x})$.`,
    choices,
    explain: `Syntymis-kuolemisketju on kääntyvä (Lause 5.9), joten pareittaiset tasapainoyhtälöt $\\pi(x)P(x,x+1)=\\pi(x+1)P(x+1,x)$ pätevät. Painot $w(0)=1$, $w(x+1)=w(x)\\,P(x,x+1)/P(x+1,x)$: $w=${texVec(w)}$. Normitus antaa $\\pi=${texVec(pi)}$.`,
    ref: 'Lause 5.9, Korollaari 5.8', diagram: diagramFromMatrix(P, L, 'line'), kind: 'prob',
    oracle: { type: 'stat', P: num(P), x },
  });
});

// ============================================================
// t5: Paluuaika
// ============================================================
const mcReturn = withRetry((rng, level) => {
  const n = [0, 2, 2, 3, 3, 4][level];
  const P = irreducibleChain(rng, n, { dens: [2, 3, 4], maxNz: Math.min(3, n) });
  const L = labels(n);
  const pi = stationary(P);
  need(maxDen(pi, 30), 'den');
  const x = rng.int(0, n - 1);
  const val = ONE.div(pi[x]);
  const wr = [
    fopt(pi[x], 'Sekoitit paluuajan ja tasapainotodennäköisyyden. Odotettu paluuaika on käänteisluku $1/\\pi(x)$.', 'inverse'),
    fopt(val.sub(1), 'Vähensit yhden. $T_x^+=\\min\\{t\\ge1: X_t=x\\}$ laskee myös paluuaskeleen.', 'off-by-one'),
    fopt(F(n), `Oletit tasajakauman, jolloin paluuaika olisi tilojen määrä ${n}.`, 'uniform'),
    fopt(ONE.div(ONE.sub(P[x][x])), 'Laskit odotetun ajan tilasta lähtemiseen (viipymäaika), et paluuseen.', 'misread'),
  ];
  for (let y = 0; y < n; y++) if (y !== x) wr.push(fopt(ONE.div(pi[y]), `Käytit väärän tilan tasapainotodennäköisyyttä: $1/\\pi(${L[y]})$.`, 'wrong-start'));
  const choices = buildChoices(rng, fopt(val), wr, 'nonneg');
  return question({
    topic: 't5', level,
    prompt: `Yhtenäisen Markov-ketjun siirtymämatriisi on ${pm(P)} Olkoon $T_{${L[x]}}^+=\\min\\{t\\ge1: X_t=${L[x]}\\}$ positiivinen kulkuaika (positive passage time). Laske odotettu paluuaika $E(T_{${L[x]}}^+\\mid X_0=${L[x]})$.`,
    choices,
    explain: `Kaavan (5.6) mukaan $\\pi(x)=1/E(T_x^+\\mid X_0=x)$. Tasapainojakauma on $\\pi=${texVec(pi)}$, joten paluuaika on $1/${fr(pi[x])}=${fr(val)}$.`,
    ref: 'Kaava (5.6)', diagram: diagramFromMatrix(P, L), kind: 'nonneg',
    oracle: { type: 'ret', P: num(P), x },
  });
});

// ============================================================
// t6: Generoivat funktiot
// ============================================================
function polyTex(coefs, v = 's') {
  const parts = [];
  coefs.forEach((c, k) => {
    if (c.isZero()) return;
    const ct = c.tex('tfrac');
    if (k === 0) parts.push(ct);
    else parts.push(`${c.eq(ONE) ? '' : ct}${k === 1 ? v : `${v}^{${k}}`}`);
  });
  return parts.join('+');
}
const polyD1 = (c) => fsum(c.map((x, k) => x.mul(k)));
const polyD2 = (c) => fsum(c.map((x, k) => x.mul(k * (k - 1))));

const pgf = withRetry((rng, level) => {
  if (level === 1 || level === 5) {
    const deg = level === 1 ? 2 : 3;
    const d = rng.pick([4, 5, 6, 8]);
    const parts = splitInt(rng, d, Math.min(deg + 1, rng.int(2, deg + 1)));
    const coefs = Array(deg + 1).fill(ZERO);
    rng.sample([...Array(deg + 1).keys()], parts.length).forEach((k, i) => { coefs[k] = F(parts[i], d); });
    need(!coefs[deg].isZero(), 'deg');
    const m = polyD1(coefs), d2 = polyD2(coefs);
    const tex = `\\varphi_Y(s)=${polyTex(coefs)}`;
    if (level === 1) {
      const supp = coefs.map((c, k) => (c.isZero() ? null : k)).filter((k) => k !== null);
      const wr = [
        fopt(ONE, '$\\varphi_Y(1)=1$ aina. Odotusarvo on derivaatta $\\varphi_Y\'(1)$.', 'value-not-derivative'),
        fopt(coefs[1], 'Derivoit pisteessä 0. $\\varphi_Y\'(0)=P(Y=1)$, ei odotusarvo.', 'wrong-point'),
        fopt(coefs[0], 'Laskit $\\varphi_Y(0)=P(Y=0)$.', 'wrong-point'),
        fopt(F(supp.reduce((a, b) => a + b, 0), supp.length), 'Laskit mahdollisten arvojen tavallisen keskiarvon ilman todennäköisyyspainoja.', 'plain-average'),
      ];
      const choices = buildChoices(rng, fopt(m), wr, 'nonneg');
      return question({
        topic: 't6', level,
        prompt: `Satunnaisen kokonaisluvun $Y$ todennäköisyydet generoiva funktio (probability generating function) on $${tex}$. Laske $E(Y)$.`,
        choices,
        explain: `Lauseen 6.2 mukaan $E(Y)=\\varphi_Y'(1)=\\sum_k k\\,P(Y=k)=${fr(m)}$.`,
        ref: 'Lause 6.2', kind: 'nonneg',
      });
    }
    const v = d2.add(m).sub(m.mul(m));
    need(v.gt(ZERO), 'var');
    const wr = [
      fopt(d2, '$\\varphi_Y\'\'(1)=E(Y^2)-E(Y)$ eli tekijämomentti, ei varianssi.', 'factorial-moment'),
      fopt(d2.add(m), 'Laskit $E(Y^2)=\\varphi\'\'(1)+\\varphi\'(1)$ mutta unohdit vähentää $(E Y)^2$.', 'forgot-mean-sq'),
      fopt(d2.sub(m.mul(m)), 'Unohdit termin $+\\varphi_Y\'(1)$. Oikein on $\\mathrm{var}(Y)=\\varphi\'\'(1)+\\varphi\'(1)-\\varphi\'(1)^2$.', 'forgot-term'),
      fopt(m.mul(m), 'Laskit $(E Y)^2$ etkä varianssia.', 'misread'),
      fopt(m, 'Laskit odotusarvon $\\varphi\'(1)$ etkä varianssia.', 'misread'),
    ];
    const choices = buildChoices(rng, fopt(v), wr, 'nonneg');
    return question({
      topic: 't6', level,
      prompt: `Satunnaisen kokonaisluvun $Y$ todennäköisyydet generoiva funktio on $${tex}$. Laske $\\mathrm{var}(Y)$.`,
      choices,
      explain: `Lemman 6.3 mukaan $\\mathrm{var}(Y)=\\varphi''(1)+\\varphi'(1)-\\varphi'(1)^2$. Tässä $\\varphi'(1)=${fr(m)}$ ja $\\varphi''(1)=${fr(d2)}$, joten $\\mathrm{var}(Y)=${fr(v)}$.`,
      ref: 'Lemma 6.3', kind: 'nonneg',
    });
  }
  if (level === 2) {
    const nn = rng.int(2, 4);
    const p = rng.pick([F(1, 2), F(1, 3), F(2, 3), F(1, 4), F(3, 4)]);
    const q = ONE.sub(p);
    const k = rng.int(1, nn);
    const val = F(binom(nn, k)).mul(p.pow(k)).mul(q.pow(nn - k));
    const wr = [
      fopt(val.mul(fact(k)), `Unohdit jakaa luvulla $k!=${fact(k)}$: $P(Y=k)=\\varphi^{(k)}(0)/k!$.`, 'forgot-factorial'),
      fopt(F(binom(nn, k)).mul(p.pow(k)), `Unohdit tekijän $(1-p)^{n-k}=${fr(q)}^{${nn - k}}$.`, 'missing-factor'),
      fopt(p.pow(k).mul(q.pow(nn - k)), 'Unohdit binomikertoimen $\\binom{n}{k}$, joka tulee derivoinnista.', 'missing-factor'),
      fopt(F(binom(nn, k - 1)).mul(p.pow(k - 1)).mul(q.pow(nn - k + 1)), 'Luit väärän potenssin kertoimen: $s^{k-1}$ eikä $s^k$.', 'off-by-one'),
      fopt(p.pow(k), 'Laskit vain $p^k$. Generoivan funktion kerroin sisältää myös binomikertoimen ja tekijän $(1-p)^{n-k}$.', 'missing-factor'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'prob');
    return question({
      topic: 't6', level,
      prompt: `Satunnaisen kokonaisluvun $Y$ todennäköisyydet generoiva funktio on $\\varphi_Y(s)=\\left(${q.tex('tfrac')}+${p.tex('tfrac')}s\\right)^{${nn}}$. Laske $P(Y=${k})$.`,
      choices,
      explain: `Lauseen 6.2 mukaan $P(Y=k)=\\varphi_Y^{(k)}(0)/k!$ eli potenssin $s^k$ kerroin. Binomikaavalla kerroin on $\\binom{${nn}}{${k}}${fr(p)}^{${k}}${fr(q)}^{${nn - k}}=${fr(val)}$.`,
      ref: 'Lause 6.2', kind: 'prob',
    });
  }
  if (level === 3) {
    const distN = randomDist(rng, 4, { dens: [2, 3, 4], minK: 2, maxK: 3 });
    const distY = randomDist(rng, 4, { dens: [2, 3, 4], minK: 2, maxK: 3 });
    const EN = fsum(distN.map((p, k) => p.mul(k)));
    const EY = fsum(distY.map((p, k) => p.mul(k)));
    need(!EN.isZero() && !EY.isZero(), 'zero');
    const val = EN.mul(EY);
    const wr = [
      fopt(EN.add(EY), 'Laskit odotusarvot yhteen. Waldin kaavassa ne kerrotaan: $E(N)E(Y_1)$.', 'sum-not-product'),
      fopt(EY, 'Unohdit satunnaisen termien määrän $N$.', 'missing-factor'),
      fopt(EN, 'Unohdit termien odotusarvon $E(Y_1)$.', 'missing-factor'),
      fopt(EN.add(1).mul(EY), 'Laskit summaan $N+1$ termiä. Summassa $\\sum_{j=1}^N Y_j$ on $N$ termiä.', 'off-by-one'),
      fopt(EN.mul(EY).mul(EY), 'Korotit $E(Y_1)$:n neliöön. Waldin kaava on $E(N)E(Y_1)$.', 'misread'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'nonneg');
    const dt = (d) => d.map((p, k) => (p.isZero() ? null : `P(\\cdot=${k})=${p.tex('tfrac')}`)).filter(Boolean).join(',\\ ');
    return question({
      topic: 't6', level,
      prompt: `Satunnaiset kokonaisluvut $N, Y_1, Y_2, \\dots$ ovat riippumattomia ja $Y_j$:t samoin jakautuneita. $N$:n jakauma: $${dt(distN)}$. $Y_1$:n jakauma: $${dt(distY)}$. Laske $E\\left(\\sum_{j=1}^{N}Y_j\\right)$.`,
      choices,
      explain: `Waldin kaava (Lause 6.10): $E\\left(\\sum_{j=1}^N Y_j\\right)=E(N)E(Y_1)=${fr(EN)}\\cdot${fr(EY)}=${fr(val)}$.`,
      ref: 'Lause 6.10', kind: 'nonneg',
    });
  }
  // level 4: satunnaissumman generoiva funktio
  const lam = rng.int(1, 3);
  const nBin = rng.int(2, 4);
  const r = rng.pick([F(1, 2), F(1, 3), F(2, 3)]);
  const pY = rng.pick([F(1, 2), F(1, 3), F(1, 4), F(2, 3), F(3, 4)]);
  const kY = rng.pick([1, 2]);
  const Ntype = rng.pick(['poi', 'bin']);
  const yBase = `\\left(${ONE.sub(pY).tex('tfrac')}+${pY.tex('tfrac')}s\\right)`;
  const phiY = (arg) => (kY === 1 ? `\\left(${ONE.sub(pY).tex('tfrac')}+${pY.tex('tfrac')}${arg}\\right)` : `\\left(${ONE.sub(pY).tex('tfrac')}+${pY.tex('tfrac')}${arg}\\right)^{${kY}}`);
  const phiN = (arg) => (Ntype === 'poi' ? `e^{${lam}\\left(${arg}-1\\right)}` : `\\left(${ONE.sub(r).tex('tfrac')}+${r.tex('tfrac')}${arg}\\right)^{${nBin}}`);
  const EN = Ntype === 'poi' ? F(lam) : r.mul(nBin);
  const yS = phiY('s');
  const nS = phiN('s');
  const correct = { t: `$${phiN(yS)}$` };
  const wr = [
    { t: `$${phiY(nS)}$`, why: 'Järjestys väärin. Lauseen 6.9 mukaan $\\varphi_Y(s)=\\varphi_N(\\varphi_{Y_1}(s))$: ulompi funktio on termien määrän $N$.', tag: 'composition-order' },
    { t: `$${nS}\\cdot ${yS}$`, why: 'Tulo $\\varphi_N\\varphi_{Y_1}$ on riippumattomien muuttujien $N+Y_1$ summan generoiva funktio (Lause 6.8), ei satunnaissumman.', tag: 'product-not-composition' },
    !EN.eq(ONE) && { t: `$\\left[${yS}\\right]^{${fr(EN)}}$`, why: 'Korvasit satunnaisen termien määrän $N$ sen odotusarvolla. Jakauma riippuu koko $N$:n jakaumasta.', tag: 'mean-substitution' },
    { t: `$${nS}+${yS}-1$`, why: 'Summa tulon tai yhdistetyn funktion sijaan; generoivat funktiot eivät summaudu näin.', tag: 'sum-not-product' },
  ];
  void yBase;
  const choices = buildChoices(rng, correct, wr, 'any');
  const Ndesc = Ntype === 'poi' ? `$N\\sim\\mathrm{Poi}(${lam})$, eli $\\varphi_N(s)=${phiN('s')}$` : `$N\\sim\\mathrm{Bin}(${nBin},${fr(r)})$, eli $\\varphi_N(s)=${phiN('s')}$`;
  return question({
    topic: 't6', level,
    prompt: `Olkoon ${Ndesc}, ja olkoot $Y_1,Y_2,\\dots$ riippumattomia (myös $N$:stä) ja samoin jakautuneita, $\\varphi_{Y_1}(s)=${yS}$. Mikä on satunnaissumman $Y=\\sum_{j=1}^N Y_j$ todennäköisyydet generoiva funktio?`,
    choices,
    explain: 'Lauseen 6.9 (Composition) mukaan $\\varphi_Y(s)=\\varphi_N(\\varphi_{Y_1}(s))$: sijoitetaan $\\varphi_{Y_1}(s)$ $N$:n generoivan funktion argumentiksi.',
    ref: 'Lause 6.9', calcFirst: true, kind: 'any',
  });
});

// ============================================================
// t7: Haarautumisprosessit
// ============================================================
function offspringQuadratic(rng, supercritical) {
  const d = rng.pick([4, 5, 6, 8]);
  const a = rng.int(1, d - 1);
  const b = rng.int(1, d - a);
  const p0 = F(a, d), p2 = F(b, d);
  const p1 = ONE.sub(p0).sub(p2);
  if (supercritical) need(p0.lt(p2), 'sup'); else need(p0.ge(p2), 'sub');
  return [p0, p1, p2];
}
function offspringCubic(rng) {
  const r = rng.pick([F(1, 2), F(1, 3), F(2, 3), F(1, 4), F(2, 5)]);
  const d = rng.pick([4, 6, 8, 9, 12]);
  const p3 = F(rng.int(1, 3), d), p2 = F(rng.int(0, 3), d);
  const p0 = p3.mul(r).mul(r).add(p2.add(p3).mul(r));
  const p1 = ONE.sub(p0).sub(p2).sub(p3);
  need(p1.ge(ZERO) && p0.gt(ZERO), 'cubic');
  need([p0, p1, p2, p3].every((x) => x.d <= 36n), 'den');
  return { coefs: [p0, p1, p2, p3], eta: r };
}
const phiAt = (c, s) => fsum(c.map((p, k) => p.mul(s.pow(k))));
const offTex = (c) => c.map((p, k) => `p(${k})=${p.tex('tfrac')}`).join(',\\ ');

const branching = withRetry((rng, level) => {
  if (level === 1) {
    const c = offspringQuadratic(rng, rng.chance(0.5));
    const m = c[1].add(c[2].mul(2));
    const n = rng.int(1, 3), t = rng.int(2, 3);
    const val = F(n).mul(m.pow(t));
    const wr = [
      fopt(m.pow(t), `Unohdit alkupopulaation koon $n=${n}$: $E(X_t)=n\\,m^t$.`, 'forgot-n'),
      fopt(F(n * t).mul(m), 'Oletit lineaarisen kasvun $n\\,m\\,t$. Koko kerrotaan $m$:llä joka sukupolvessa.', 'linear-growth'),
      fopt(F(n).mul(m.pow(t + 1)), 'Laskit yhden sukupolven liikaa.', 'step-off'),
      fopt(F(n).mul(m.pow(t - 1)), 'Laskit yhden sukupolven liian vähän.', 'step-off'),
      fopt(F(n).add(m.pow(t)), 'Laskit alkukoon yhteen kasvukertoimen kanssa. Ne kerrotaan.', 'sum-not-product'),
    ];
    if (n === 1) wr.splice(0, 1);
    const choices = buildChoices(rng, fopt(val), wr, 'nonneg');
    return question({
      topic: 't7', level,
      prompt: `Haarautumisprosessin (branching process) jälkeläisjakauma (offspring distribution) on $${offTex(c)}$. Alussa $X_0=${n}$. Laske $E(X_{${t}})$.`,
      choices,
      explain: `Lauseen 7.4 mukaan $E(X_t)=n\\,m^t$, missä $m=E(Y_1)=${fr(m)}$. Siis $E(X_{${t}})=${n}\\cdot(${fr(m)})^{${t}}=${fr(val)}$.`,
      ref: 'Lause 7.4', kind: 'nonneg',
    });
  }
  let coefs, eta, n = 1, askTwo = false;
  if (level === 2) { coefs = offspringQuadratic(rng, false); eta = ONE; }
  else if (level === 3) { coefs = offspringQuadratic(rng, true); eta = coefs[0].div(coefs[2]); }
  else if (level === 4) { coefs = offspringQuadratic(rng, true); eta = coefs[0].div(coefs[2]); n = rng.int(2, 3); }
  else {
    if (rng.chance(0.5)) { const o = offspringCubic(rng); coefs = o.coefs; eta = o.eta; } else { coefs = offspringQuadratic(rng, true); eta = coefs[0].div(coefs[2]); askTwo = true; }
  }
  const m = fsum(coefs.map((p, k) => p.mul(k)));
  const p0 = coefs[0];
  const phi0 = p0, phi1 = phiAt(coefs, p0);
  let val, ask, explain, ref = 'Lause 7.6';
  const wr = [];
  if (askTwo) {
    val = phi1;
    ask = 'Millä todennäköisyydellä populaatio on kuollut sukupuuttoon viimeistään toisessa sukupolvessa, eli $P(X_2=0)$?';
    wr.push(fopt(eta, 'Laskit lopullisen sukupuuton todennäköisyyden $\\eta$. Kysytty on $P(X_2=0)=\\varphi(\\varphi(0))$.', 'eta-vs-finite'));
    wr.push(fopt(p0, 'Laskit vain ensimmäisen sukupolven sukupuuton $P(X_1=0)=p(0)$.', 'one-step'));
    wr.push(fopt(p0.mul(p0), 'Korotit $p(0)$:n toiseen. Toisen sukupolven tyhjyys vaatii, että kaikkien ensimmäisen sukupolven jäsenten suvut sammuvat: $\\varphi(\\varphi(0))$.', 'misread'));
    wr.push(fopt(ONE.sub(phi1), 'Laskit todennäköisyyden, että populaatio on hengissä toisessa sukupolvessa.', 'complement'));
    explain = `Lauseen 7.3 mukaan $\\varphi_{X_2}(s)=\\varphi(\\varphi(s))$, joten $P(X_2=0)=\\varphi(\\varphi(0))=\\varphi(${fr(p0)})=${fr(phi1)}$.`;
    ref = 'Lause 7.3';
  } else {
    val = eta.pow(n);
    ask = n === 1 ? 'Laske sukupuuton todennäköisyys (extinction probability) $\\eta$, kun $X_0=1$.' : `Alussa on $X_0=${n}$ yksilöä. Laske sukupuuton todennäköisyys.`;
    if (!eta.eq(ONE)) wr.push(fopt(ONE.pow(n), 'Valitsit kiintopisteen 1. Kun $m>1$, sukupuuton todennäköisyys on yhtälön $\\varphi(s)=s$ pienin ratkaisu (Lause 7.6), ja se on pienempi kuin 1.', 'root-one'));
    wr.push(fopt(p0.pow(n), '$p(0)$ on vain todennäköisyys, että ensimmäinen sukupolvi on tyhjä.', 'one-step'));
    wr.push(fopt(phi1.pow(n), 'Laskit todennäköisyyden, että suku on kuollut viimeistään toisessa sukupolvessa; lopullinen sukupuutto on raja-arvo.', 'eta-vs-finite'));
    wr.push(fopt(ONE.sub(eta.pow(n)), 'Laskit todennäköisyyden, että populaatio ei kuole sukupuuttoon.', 'complement'));
    if (!coefs[2].isZero() && coefs.length === 3) wr.push(fopt(coefs[2].div(p0).pow(n), 'Ratkaisit kiintopisteen väärin päin: toinen juuri on $p(0)/p(2)$, ei $p(2)/p(0)$.', 'reversed-ratio'));
    if (n > 1) wr.push(fopt(eta, `Laskit yhden yksilön suvun sukupuuton $\\eta$. Kun alussa on ${n} riippumatonta sukua, todennäköisyys on $\\eta^{${n}}$ (Lause 7.7).`, 'forgot-power'));
    if (level === 2) wr.push(fopt(F(1, 2), 'Arvasit. Kun $m\\le1$ ja $p(0)>0$, sukupuutto on varma (Lause 7.8).', 'misread'));
    const eq = coefs.length === 3
      ? `${coefs[2].tex('tfrac')}s^2+${coefs[1].sub(1).tex('tfrac')}s+${p0.tex('tfrac')}=0`
      : `\\varphi(s)=s`;
    explain = level === 2
      ? `Keskimääräinen jälkeläismäärä on $m=${fr(m)}\\le 1$ ja $p(0)>0$, joten Lauseen 7.8 mukaan $\\eta=1$. (Yhtälön $\\varphi(s)=s$ toinen juuri $p(0)/p(2)=${fr(p0.div(coefs[2]))}$ on $\\ge1$.)`
      : `Lauseen 7.6 mukaan $\\eta$ on yhtälön $\\varphi(s)=s$ pienin ratkaisu välillä $[0,1]$. Tässä $m=${fr(m)}>1$. Yhtälö ${coefs.length === 3 ? `$${eq}$ on muotoa $(s-1)(p(2)s-p(0))=0$, joten juuret ovat $1$ ja $${fr(eta)}$` : `jaetaan tekijällä $(s-1)$, jolloin jää $p(3)s^2+(p(2)+p(3))s-p(0)=0$, jonka positiivinen juuri on $${fr(eta)}$`}. Siis $\\eta=${fr(eta)}$${n > 1 ? `, ja Lauseen 7.7 mukaan ${n} yksilöstä lähtien $\\eta^{${n}}=${fr(val)}$` : ''}.`;
    ref = level === 2 ? 'Lause 7.8' : (n > 1 ? 'Lauseet 7.6 ja 7.7' : 'Lause 7.6');
  }
  void phi0;
  const choices = buildChoices(rng, fopt(val), wr, 'prob');
  return question({
    topic: 't7', level,
    prompt: `Haarautumisprosessin jälkeläisjakauma on $${offTex(coefs)}$. ${ask}`,
    choices, explain, ref, kind: 'prob',
    oracle: { type: askTwo ? 'ext2' : 'eta', coefs: num(coefs), n },
  });
});

// ============================================================
// t8: Poisson-prosessi
// ============================================================
const poi = (mu, k) => (k < 0 ? 0 : Math.exp(-mu) * mu ** k / fact(k));
const poiCdf = (mu, k) => { let s = 0; for (let i = 0; i <= k; i++) s += poi(mu, i); return s; };
const dopt = (v, why, tag) => ({ v, t: `$${dec(v)}$`, why, tag });
const LAMS = [F(1, 2), F(1), F(2), F(3)];

const poisson = withRetry((rng, level) => {
  const lam = rng.pick(LAMS);
  const lamTex = fr(lam);
  const lamN = lam.toNumber();
  if (level === 1) {
    const n = rng.int(2, 6);
    const val = F(n).div(lam);
    const wr = [
      fopt(F(n).mul(lam), 'Kerroit intensiteetillä. Odotettu väliaika on $1/\\lambda$, joten $E(T_n)=n/\\lambda$.', 'rate-vs-mean'),
      fopt(F(n - 1).div(lam), 'Laskit $n-1$ väliaikaa. $T_n$ on $n$ väliajan summa ($T_0=0$).', 'off-by-one'),
      fopt(ONE.div(lam), 'Laskit vain yhden väliajan odotusarvon.', 'missing-factor'),
      fopt(lam.div(n), 'Jaoit väärin päin: $E(T_n)=n/\\lambda$.', 'rate-vs-mean'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'nonneg');
    return question({
      topic: 't8', level,
      prompt: `Asiakkaita saapuu Poisson-prosessina intensiteetillä (intensity) $\\lambda=${lamTex}$ asiakasta minuutissa. Olkoon $T_{${n}}$ ${n}. asiakkaan saapumishetki. Laske $E(T_{${n}})$ minuutteina.`,
      choices,
      explain: `Lauseen 8.5 mukaan väliajat $T_k-T_{k-1}\\sim\\mathrm{Exp}(\\lambda)$ ovat riippumattomia ja niiden odotusarvo on $1/\\lambda$. Siis $E(T_n)=n/\\lambda=${n}/${lamTex}=${fr(val)}$.`,
      ref: 'Lauseet 8.4 ja 8.5', calcFirst: true, kind: 'nonneg',
    });
  }
  if (level === 2) {
    const s = rng.int(1, 4), t = rng.int(1, 3);
    need(s !== t, 'st');
    const val = Math.exp(-lamN * t);
    const wr = [
      dopt(Math.exp(-lamN * (s + t)), 'Unohdit ehdon. Muistittomuuden mukaan $P(T>s+t\\mid T>s)=P(T>t)$.', 'memoryless'),
      dopt(1 - Math.exp(-lamN * t), 'Laskit komplementin $P(T\\le t)$.', 'complement'),
      dopt(Math.exp(-lamN * s), 'Käytit jo odotettua aikaa $s$ etkä jäljellä olevaa aikaa $t$.', 'memoryless'),
      dopt(Math.exp(-lamN * Math.abs(t - s)), 'Vähensit ajat toisistaan. Muistittomuus tarkoittaa, että jäljellä oleva aika on taas $\\mathrm{Exp}(\\lambda)$.', 'memoryless'),
    ];
    const choices = buildChoices(rng, dopt(val), wr, 'prob');
    return question({
      topic: 't8', level,
      prompt: `Bussit saapuvat pysäkille Poisson-prosessina intensiteetillä $\\lambda=${lamTex}$ bussia minuutissa. Olet odottanut jo ${s} min, eikä bussia ole tullut. Millä todennäköisyydellä joudut odottamaan vielä yli ${t} min?`,
      choices,
      explain: `Väliaika $T_1\\sim\\mathrm{Exp}(\\lambda)$ on muistiton (Lause 8.7): $P(T_1>s+t\\mid T_1>s)=P(T_1>t)=e^{-\\lambda t}=e^{-${dec(lamN * t, 2)}}\\approx${dec(val)}$.`,
      ref: 'Lause 8.7', calcFirst: true, kind: 'prob',
    });
  }
  if (level === 3 && rng.chance(0.3)) {
    // tentti 12/2022 2(c): todennäköisin tapahtumamäärä
    const t = rng.int(2, 8);
    const muF = lam.mul(t);
    const mu = muF.toNumber();
    need(mu >= 1.5 && mu <= 6, 'mu');
    const fl = Math.floor(mu);
    const correct = muF.isInt() ? `$${fl - 1}$ ja $${fl}$ (yhtä todennäköisiä)` : `$${fl}$`;
    const wr = [
      { t: `$${Math.ceil(mu) + (muF.isInt() ? 1 : 0)}$`, why: 'Tämä on liian suuri: todennäköisyydet kasvavat vain niin kauan kuin $k\\le\\lambda t$.', tag: 'off-by-one' },
      muF.isInt() ? { t: `vain $${fl}$`, why: `Kun $\\lambda t=${fl}$ on kokonaisluku, $P(N=${fl})=P(N=${fl - 1})$, koska suhde $\\lambda t/k$ on tasan 1, kun $k=${fl}$.`, tag: 'misread' } : { t: `$${fl}$ ja $${fl + 1}$`, why: 'Kaksi yhtä todennäköistä arvoa on vain, kun $\\lambda t$ on kokonaisluku.', tag: 'misread' },
      { t: '$0$', why: 'Nolla on todennäköisin vain, kun $\\lambda t<1$.', tag: 'misread' },
      { t: `$${fl + 2}$`, why: 'Odotusarvo on $\\lambda t$, ja moodi on enintään odotusarvo.', tag: 'misread' },
    ];
    const choices = buildChoices(rng, { t: correct }, wr, 'any');
    return question({
      topic: 't8', level,
      prompt: `Tähdenlentoja havaitaan Poisson-prosessina intensiteetillä $\\lambda=${lamTex}$ minuutissa. Mikä on todennäköisin havaintojen määrä ${t} minuutin aikana?`,
      choices,
      explain: `$N(${t})\\sim\\mathrm{Poi}(\\mu)$, $\\mu=\\lambda t=${fr(muF)}$. Peräkkäisten todennäköisyyksien suhde on $\\frac{P(N=k)}{P(N=k-1)}=\\frac{\\mu}{k}$, joten todennäköisyydet kasvavat, kun $k<\\mu$, ja pienenevät, kun $k>\\mu$. ${muF.isInt() ? `Kun $k=\\mu=${fl}$, suhde on tasan 1, joten $${fl - 1}$ ja $${fl}$ ovat yhtä todennäköisiä.` : `Siis todennäköisin arvo on $\\lfloor\\mu\\rfloor=${fl}$.`}`,
      ref: 'Luku 8.2; tentti 7.12.2022, tehtävä 2', kind: 'any',
    });
  }
  if (level === 3) {
    const t = rng.int(1, 4);
    const mu = lamN * t;
    need(mu <= 6, 'mu');
    const k = rng.int(0, Math.min(5, Math.round(mu) + 2));
    const val = poi(mu, k);
    need(val >= 0.01, 'tiny');
    const wr = [
      dopt(poi(lamN, k), `Unohdit kertoa intensiteetin ajalla: parametri on $\\lambda t=${dec(mu, 1)}$, ei $\\lambda$.`, 'wrong-lambda-t'),
      dopt(Math.exp(-mu) * mu ** k, 'Unohdit jakaa luvulla $k!$.', 'forgot-factorial'),
      dopt(poiCdf(mu, k), `Laskit kertymän $P(N(t)\\le ${k})$ etkä pistetodennäköisyyttä.`, 'cdf-vs-pmf'),
      dopt(1 - Math.exp(-mu), 'Laskit todennäköisyyden, että tapahtumia on ainakin yksi.', 'misread'),
      dopt(poi(mu, k + 1), 'Käytit eksponenttina $k+1$.', 'off-by-one'),
    ];
    const choices = buildChoices(rng, dopt(val), wr, 'prob');
    return question({
      topic: 't8', level,
      prompt: `Asiakkaita saapuu Poisson-prosessina intensiteetillä $\\lambda=${lamTex}$ tunnissa. Millä todennäköisyydellä $${t}$ tunnin aikana saapuu täsmälleen ${k} asiakasta?`,
      choices,
      explain: `$N(t)\\sim\\mathrm{Poi}(\\lambda t)$, joten $P(N(t)=k)=e^{-\\lambda t}\\frac{(\\lambda t)^k}{k!}=e^{-${dec(mu, 1)}}\\frac{${dec(mu, 1)}^{${k}}}{${k}!}\\approx${dec(val)}$.`,
      ref: 'Luku 8.2 (Poisson-prosessin määritelmä)', calcFirst: true, kind: 'prob',
    });
  }
  // level 4: yhteistodennäköisyys, level 5: ehdollinen
  const s = rng.int(1, 2), t = s + rng.int(1, 2);
  const a = rng.int(0, 3), b = a + rng.int(0, 3);
  const m1 = lamN * s, m2 = lamN * (t - s);
  need(lamN * t <= 8, 'mu');
  const pts = [];
  for (let i = 0; i < a; i++) pts.push(+(s * (i + 0.5 + rng.next() * 0.3) / (a + 0.6)).toFixed(2));
  for (let i = 0; i < b - a; i++) pts.push(+(s + (t - s) * (i + 0.5 + rng.next() * 0.3) / (b - a + 0.6)).toFixed(2));
  const plot = { type: 'timeline', T: t + 0.5, points: pts, marks: [{ x: s, label: 's' }, { x: t, label: 't' }] };
  if (level === 4) {
    const val = poi(m1, a) * poi(m2, b - a);
    need(val >= 0.005, 'tiny');
    const wr = [
      dopt(poi(m1, a) * poi(lamN * t, b), 'Käsittelit $N(s)$:n ja $N(t)$:n riippumattomina. Ne eivät ole riippumattomia, koska $N(t)$ sisältää $N(s)$:n; riippumattomia ovat lisäykset $N(s)$ ja $N(t)-N(s)$.', 'independence'),
      dopt(poi(m1, a) * poi(m2, b), 'Unohdit vähentää jo tulleet $a$ tapahtumaa: välillä $(s,t]$ tapahtumia on $b-a$.', 'forgot-subtract'),
      dopt(poi(lamN * t, b), 'Laskit vain $P(N(t)=b)$ ja unohdit ehdon $N(s)=a$.', 'misread'),
      dopt(poi(m1, a) * poi(lamN * t, b - a), 'Käytit lisäykselle väärää aikaväliä: $N(t)-N(s)\\sim\\mathrm{Poi}(\\lambda(t-s))$.', 'wrong-lambda-t'),
    ];
    const choices = buildChoices(rng, dopt(val), wr, 'prob');
    return question({
      topic: 't8', level,
      prompt: `Poisson-prosessin $N$ intensiteetti on $\\lambda=${lamTex}$. Laske $P(N(${s})=${a},\\ N(${t})=${b})$. (Kuvassa yksi tämän tapahtuman toteutus.)`,
      choices,
      explain: `Riippumattomien lisäysten (independent increments) avulla $P(N(s)=a,N(t)=b)=P(N(s)=a)\\,P(N(t)-N(s)=b-a)$, missä $N(s)\\sim\\mathrm{Poi}(${dec(m1, 1)})$ ja $N(t)-N(s)\\sim\\mathrm{Poi}(${dec(m2, 1)})$. Tulos on $\\approx${dec(poi(m1, a))}\\cdot${dec(poi(m2, b - a))}\\approx${dec(val)}$.`,
      ref: 'Luku 8.2 (riippumattomat lisäykset)', plot, kind: 'prob',
    });
  }
  const val = poi(m2, b - a);
  need(val >= 0.01, 'tiny');
  const wr = [
    dopt(poi(lamN * t, b), 'Unohdit ehdon. Lisäykset ovat riippumattomia, joten ehdolla $N(s)=a$ tarvitaan vain $N(t)-N(s)=b-a$.', 'independence'),
    dopt(poi(m2, b), 'Unohdit vähentää jo tulleet $a$ tapahtumaa.', 'forgot-subtract'),
    dopt(poi(lamN * t, b - a), 'Käytit väärää aikaväliä: lisäyksen parametri on $\\lambda(t-s)$, ei $\\lambda t$.', 'wrong-lambda-t'),
    dopt(poi(m1, a) * poi(m2, b - a), 'Laskit yhteistodennäköisyyden $P(N(s)=a,N(t)=b)$, et ehdollista todennäköisyyttä.', 'joint-vs-conditional'),
  ];
  const choices = buildChoices(rng, dopt(val), wr, 'prob');
  return question({
    topic: 't8', level,
    prompt: `Poisson-prosessin $N$ intensiteetti on $\\lambda=${lamTex}$. Laske $P(N(${t})=${b}\\mid N(${s})=${a})$.`,
    choices,
    explain: `$P(N(t)=b\\mid N(s)=a)=P(N(t)-N(s)=b-a)$ riippumattomien lisäysten vuoksi, ja $N(t)-N(s)\\sim\\mathrm{Poi}(\\lambda(t-s))=\\mathrm{Poi}(${dec(m2, 1)})$. Siis $e^{-${dec(m2, 1)}}\\frac{${dec(m2, 1)}^{${b - a}}}{${b - a}!}\\approx${dec(val)}$.`,
    ref: 'Luku 8.2 (riippumattomat lisäykset)', plot, kind: 'prob',
  });
});

// ============================================================
// t9: Poisson-prosessin muunnelmat
// ============================================================
const poissonVariants = withRetry((rng, level) => {
  if (level === 1) {
    const l1 = rng.int(1, 4), l2 = rng.int(1, 4), t = rng.int(2, 5);
    need(l1 !== l2, 'eq');
    const val = F((l1 + l2) * t);
    const wr = [
      fopt(F(l1 * l2 * t), 'Kerroit intensiteetit. Yhdistetyn prosessin intensiteetti on summa $\\lambda_1+\\lambda_2$.', 'product-not-sum'),
      fopt(F(Math.max(l1, l2) * t), 'Käytit vain suurempaa intensiteettiä.', 'misread'),
      fopt(F((l1 + l2) * t, 2), 'Laskit intensiteettien keskiarvon. Superpositiossa ne lasketaan yhteen.', 'plain-average'),
      fopt(F(l1 + l2), 'Unohdit kertoa ajalla $t$: $E(N(t))=\\lambda t$.', 'wrong-lambda-t'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'nonneg');
    return question({
      topic: 't9', level,
      prompt: `Kahvilaan saapuu opiskelijoita Poisson-prosessina intensiteetillä $${l1}$/min ja henkilökuntaa riippumattomana Poisson-prosessina intensiteetillä $${l2}$/min. Mikä on saapujien kokonaismäärän odotusarvo ${t} minuutin aikana?`,
      choices,
      explain: `Lauseen 9.2 mukaan riippumattomien Poisson-prosessien summa (superposition) on Poisson-prosessi intensiteetillä $\\lambda_1+\\lambda_2=${l1 + l2}$. Siis $E(N(${t}))=${l1 + l2}\\cdot${t}=${(l1 + l2) * t}$.`,
      ref: 'Lause 9.2', kind: 'nonneg',
    });
  }
  if (level === 2) {
    const lam = rng.int(2, 6), t = rng.int(1, 3);
    const p = rng.pick([F(1, 4), F(1, 3), F(1, 2), F(2, 3), F(3, 4)]);
    const mu = p.mul(lam * t).toNumber();
    const k = rng.int(0, 3);
    const val = poi(mu, k);
    need(val >= 0.01, 'tiny');
    const wr = [
      dopt(poi(lam * t, k), 'Unohdit harvennuksen: harvennetun prosessin intensiteetti on $p\\lambda$.', 'forgot-thinning'),
      dopt(poi(ONE.sub(p).mul(lam * t).toNumber(), k), 'Käytit väärää osuutta: $(1-p)\\lambda$ on niiden intensiteetti, jotka eivät täytä ehtoa.', 'complement'),
      dopt(poi(p.mul(lam).toNumber(), k), 'Unohdit kertoa ajalla $t$.', 'wrong-lambda-t'),
      dopt(p.toNumber() * poi(lam * t, k), 'Kerroit todennäköisyyden $p$:llä. Harvennus muuttaa intensiteetin, ei kerro todennäköisyyttä.', 'misread'),
    ];
    const choices = buildChoices(rng, dopt(val), wr, 'prob');
    return question({
      topic: 't9', level,
      prompt: `Autoja saapuu risteykseen Poisson-prosessina intensiteetillä $\\lambda=${lam}$/min. Kukin auto on toisista riippumatta sähköauto todennäköisyydellä $p=${fr(p)}$. Millä todennäköisyydellä ${t} minuutin aikana saapuu täsmälleen ${k} sähköautoa?`,
      choices,
      explain: `Lauseen 9.7 mukaan harvennettu (thinned) prosessi on Poisson-prosessi intensiteetillä $p\\lambda=${fr(p.mul(lam))}$. Siis $N_1(${t})\\sim\\mathrm{Poi}(${dec(mu, 2)})$ ja $P(N_1(${t})=${k})\\approx${dec(val)}$.`,
      ref: 'Lause 9.7', calcFirst: true, kind: 'prob',
    });
  }
  if (level === 3) {
    const k = rng.int(2, 3);
    const lams = Array.from({ length: k }, () => rng.int(1, 5));
    const tot = lams.reduce((a, b) => a + b, 0);
    const j = rng.int(0, k - 1);
    const names = ['A', 'B', 'C'];
    if (rng.chance(0.5)) {
      const val = F(lams[j], tot);
      const wr = [
        fopt(F(1, k), 'Oletit kaikki yhtä todennäköisiksi voittajiksi.', 'uniform'),
        fopt(F(tot - lams[j], tot), 'Laskit todennäköisyyden, että joku muu voittaa.', 'complement'),
        fopt(F(1, lams[j]).div(fsum(lams.map((l) => F(1, l)))), 'Painotit odotusarvoilla $1/\\lambda_i$. Nopein voittaa todennäköisemmin, joten painot ovat intensiteetit $\\lambda_i$.', 'reversed-weights'),
      ];
      if (k === 3) wr.push(fopt(F(lams[j], lams[j] + lams[(j + 1) % k]), 'Unohdit yhden kilpailijan nimittäjästä.', 'missing-factor'));
      else wr.push(fopt(F(lams[j], lams[1 - j]), 'Jaoit toisen intensiteetillä etkä kokonaisintensiteetillä.', 'wrong-denominator'));
      const choices = buildChoices(rng, fopt(val), wr, 'prob');
      return question({
        topic: 't9', level,
        prompt: `Kilpailijoiden ${names.slice(0, k).join(', ')} ajat ovat riippumattomia ja eksponenttijakautuneita intensiteeteillä ${lams.map((l, i) => `$\\lambda_{${names[i]}}=${l}$`).join(', ')}. Millä todennäköisyydellä ${names[j]} voittaa (on nopein)?`,
        choices,
        explain: `Lauseen 9.10 (muistiton kilpailu, memoryless race) mukaan $P(J_{\\min}=j)=\\lambda_j/\\lambda$, missä $\\lambda=\\sum_i\\lambda_i=${tot}$. Siis $${lams[j]}/${tot}=${fr(val)}$.`,
        ref: 'Lause 9.10', kind: 'prob',
      });
    }
    const val = F(1, tot);
    const wr = [
      fopt(fsum(lams.map((l) => F(1, l))), 'Laskit odotusarvojen summan. Minimi on nopeampi kuin kukin yksittäinen aika.', 'sum-not-min'),
      fopt(F(1, Math.max(...lams)), 'Pienin yksittäinen odotusarvo ei ole minimin odotusarvo; minimi on vielä pienempi.', 'misread'),
      fopt(F(k, tot), 'Kerroit kilpailijoiden määrällä.', 'misread'),
      fopt(F(tot), 'Sekoitit intensiteetin ja odotusarvon: $E(Y_{\\min})=1/\\lambda$.', 'rate-vs-mean'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'nonneg');
    return question({
      topic: 't9', level,
      prompt: `Kilpailijoiden ${names.slice(0, k).join(', ')} ajat ovat riippumattomia ja eksponenttijakautuneita intensiteeteillä ${lams.map((l, i) => `$\\lambda_{${names[i]}}=${l}$`).join(', ')}. Laske voittoajan odotusarvo $E(Y_{\\min})$.`,
      choices,
      explain: `Lauseen 9.10 mukaan $Y_{\\min}\\sim\\mathrm{Exp}(\\lambda)$, missä $\\lambda=\\sum_i\\lambda_i=${tot}$, joten $E(Y_{\\min})=1/${tot}$.`,
      ref: 'Lause 9.10', kind: 'nonneg',
    });
  }
  // level 4–5: yhdistetty Poisson-prosessi
  const lam = rng.int(2, 6), t = rng.int(1, 4);
  let m, s2, zdesc;
  if (level === 4) {
    m = F(rng.int(1, 5)); s2 = F(rng.int(1, 9));
    zdesc = `Ostosten suuruudet $Z_j$ ovat riippumattomia, $E(Z_j)=${fr(m)}$ € ja $\\mathrm{var}(Z_j)=${fr(s2)}$ €².`;
  } else {
    const vals = rng.sample([1, 2, 3, 4, 5], 2).sort((a, b) => a - b);
    const pz = rng.pick([F(1, 2), F(1, 3), F(2, 3), F(1, 4), F(3, 4)]);
    m = pz.mul(vals[0]).add(ONE.sub(pz).mul(vals[1]));
    const e2 = pz.mul(vals[0] ** 2).add(ONE.sub(pz).mul(vals[1] ** 2));
    s2 = e2.sub(m.mul(m));
    zdesc = `Ostoksen suuruus on $${vals[0]}$ € todennäköisyydellä $${fr(pz)}$ ja $${vals[1]}$ € todennäköisyydellä $${fr(ONE.sub(pz))}$, riippumatta muista.`;
  }
  const askVar = level === 5 || rng.chance(0.6);
  const lt = F(lam * t);
  const val = askVar ? lt.mul(m.mul(m).add(s2)) : lt.mul(m);
  const wr = askVar ? [
    fopt(lt.mul(s2), 'Unohdit termin $m^2$. Oikein on $\\mathrm{var}(R(t))=\\lambda(m^2+\\sigma^2)t$: myös ostosten määrän satunnaisuus kasvattaa varianssia.', 'forgot-m2'),
    fopt(lt.mul(m.mul(m)), 'Unohdit ostosten oman varianssin $\\sigma^2$.', 'forgot-sigma2'),
    fopt(F(lam).mul(m.mul(m).add(s2)), 'Unohdit kertoa ajalla $t$.', 'wrong-lambda-t'),
    fopt(lt.mul(m), 'Laskit odotusarvon $\\lambda m t$ etkä varianssia.', 'misread'),
    fopt(lt.mul(lt).mul(s2), 'Kerroit varianssin $(\\lambda t)^2$:lla. Satunnaissumman varianssi kasvaa lineaarisesti ajassa.', 'misread'),
  ] : [
    fopt(F(lam).mul(m), 'Unohdit kertoa ajalla $t$.', 'wrong-lambda-t'),
    fopt(lt, 'Unohdit ostosten keskikoon $m$.', 'missing-factor'),
    fopt(lt.add(m), 'Laskit yhteen; Waldin kaavassa kerrotaan: $E(R(t))=E(N(t))E(Z_1)$.', 'sum-not-product'),
    fopt(lt.mul(m.mul(m).add(s2)), 'Laskit varianssin etkä odotusarvoa.', 'misread'),
  ];
  const choices = buildChoices(rng, fopt(val), wr, 'nonneg');
  return question({
    topic: 't9', level,
    prompt: `Kassalle saapuu asiakkaita Poisson-prosessina intensiteetillä $\\lambda=${lam}$/h. ${zdesc} Olkoon $R(t)$ ostosten yhteissumma ajassa $t$ (yhdistetty Poisson-prosessi, compound Poisson process). Laske $${askVar ? '\\mathrm{var}' : 'E'}(R(${t}))$.`,
    choices,
    explain: `Lauseen 9.4 mukaan $E(R(t))=\\lambda m t$ ja $\\mathrm{var}(R(t))=\\lambda(m^2+\\sigma^2)t$, missä $m=E(Z_1)=${fr(m)}$ ja $\\sigma^2=\\mathrm{var}(Z_1)=${fr(s2)}$. Siis tulos on $${fr(val)}$.`,
    ref: 'Lause 9.4', kind: 'nonneg',
  });
});

// ============================================================
// t10: Jatkuva-aikaiset Markov-ketjut
// ============================================================
function randomQ(rng, n) {
  for (let i = 0; i < 300; i++) {
    const Q = Array.from({ length: n }, () => Array(n).fill(ZERO));
    for (let x = 0; x < n; x++) {
      const k = rng.int(1, Math.min(2, n - 1));
      rng.sample([...Array(n).keys()].filter((y) => y !== x), k).forEach((y) => { Q[x][y] = F(rng.int(1, 4)); });
      Q[x][x] = fsum(Q[x]).neg();
    }
    if (isIrreducible(adjacency(Q.map((row, x) => row.map((v, y) => (x === y ? ZERO : v)))))) return Q;
  }
  throw new Retry('Q');
}
function qDiagram(Q) {
  const L = labels(Q.length);
  const edges = [];
  Q.forEach((row, x) => row.forEach((v, y) => { if (x !== y && !v.isZero()) edges.push([L[x], L[y], v.toString()]); }));
  return { layout: 'circle', nodes: L, edges };
}
const ctmc = withRetry((rng, level) => {
  const n = [0, 3, 3, 2, 3, 3][level];
  const Q = randomQ(rng, n);
  const L = labels(n);
  const lam = Q.map((row, x) => row[x].neg());
  const x = rng.int(0, n - 1);
  const intro = `Jatkuva-aikaisen Markov-ketjun (continuous-time Markov chain) generaattorimatriisi (generator matrix) on $$${texMatrix(Q, 'Q')}$$`;
  if (level === 1) {
    const val = ONE.div(lam[x]);
    const off = Q[x].map((v, y) => (y !== x && !v.isZero() ? v : null)).filter(Boolean);
    const wr = [
      fopt(lam[x], 'Sekoitit hyppyvauhdin ja odotusajan. Viipymäaika on $\\mathrm{Exp}(\\lambda(x))$, ja sen odotusarvo on $1/\\lambda(x)$.', 'rate-vs-mean'),
      fopt(ONE.div(off[0]), 'Käytit vain yhtä siirtymää. Kokonaishyppyvauhti on rivin kaikkien siirtymävauhtien summa.', 'one-step'),
      fopt(fsum(off.map((v) => ONE.div(v))), 'Laskit siirtymäkohtaisten odotusaikojen summan. Kilpailevat eksponenttiajat yhdistyvät vauhtien summaksi.', 'sum-not-min'),
      fopt(ONE.div(lam[x].add(1)), 'Lisäsit vauhtiin ylimääräisen ykkösen.', 'misread'),
      fopt(F(1, n), 'Arvasit. Viipymäaika riippuu tilan hyppyvauhdista.', 'misread'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'nonneg');
    return question({
      topic: 't10', level,
      prompt: `${intro} Laske odotettu viipymäaika (expected holding time) tilassa ${L[x]}, eli $E(\\tau(${L[x]}))$.`,
      choices,
      explain: `Lauseen 11.1 mukaan $\\tau(x)\\sim\\mathrm{Exp}(\\lambda(x))$, missä $\\lambda(x)=-Q(x,x)=\\sum_{y\\ne x}Q(x,y)=${fr(lam[x])}$. Siis $E(\\tau(x))=1/\\lambda(x)=${fr(val)}$.`,
      ref: 'Lause 11.1, kaava (11.2)', diagram: qDiagram(Q), kind: 'nonneg',
    });
  }
  if (level === 2) {
    const ys = [...Array(n).keys()].filter((y) => y !== x && !Q[x][y].isZero());
    const y = rng.pick(ys);
    const val = Q[x][y].div(lam[x]);
    need(!val.eq(ONE), 'trivial');
    const wr = [
      fopt(Q[x][y], 'Luit siirtymävauhdin $Q(x,y)$. Hyppytodennäköisyys saadaan jakamalla kokonaisvauhdilla $\\lambda(x)$.', 'rate-vs-prob'),
      fopt(Q[y][x].isZero() ? null : Q[y][x].div(lam[y]), 'Väärä suunta: laskit $P^*(y,x)$ etkä $P^*(x,y)$.', 'transpose'),
      fopt(F(1, n - 1), 'Oletit kaikki hypyt yhtä todennäköisiksi.', 'uniform'),
      fopt(Q[x][y].div(lam[x].add(Q[x][y])), 'Jaoit summalla $\\lambda(x)+Q(x,y)$, jolloin siirtymä $x\\to y$ on laskettu kahdesti.', 'wrong-denominator'),
      fopt(Q[x][y].div(fsum(lam)), 'Jaoit kaikkien tilojen hyppyvauhtien summalla. Oikea nimittäjä on lähtötilan vauhti $\\lambda(x)$.', 'wrong-denominator'),
    ].filter((w) => w.v);
    const choices = buildChoices(rng, fopt(val), wr, 'prob');
    return question({
      topic: 't10', level,
      prompt: `${intro} Ketju on tilassa ${L[x]}. Millä todennäköisyydellä seuraava hyppy vie tilaan ${L[y]}, eli mikä on $P^*(${L[x]},${L[y]})$?`,
      choices,
      explain: `Lauseen 11.4 mukaan $P^*(x,y)=Q(x,y)/\\lambda(x)$, kun $y\\ne x$. Tässä $\\lambda(${L[x]})=${fr(lam[x])}$, joten $P^*=${fr(Q[x][y])}/${fr(lam[x])}=${fr(val)}$.`,
      ref: 'Lause 11.4', diagram: qDiagram(Q), kind: 'prob',
    });
  }
  if (level === 4) {
    const Lam = F(Math.max(...lam.map((v) => v.toNumber())) + rng.int(0, 2));
    const y = rng.int(0, n - 1);
    const Phat = Q.map((row, i) => row.map((v, j) => (i === j ? ONE : ZERO).add(v.div(Lam))));
    const val = Phat[x][y];
    const Pstar = Q.map((row, i) => row.map((v, j) => (i === j ? ZERO : v.div(lam[i]))));
    const wr = [
      fopt(Pstar[x][y], 'Käytit hyppytodennäköisyyttä $P^*$. Tasaistetussa ketjussa ylimääräiset kellonlyönnit voivat jättää ketjun paikalleen.', 'jump-vs-uniform'),
      fopt(Q[x][y].div(Lam), x === y ? 'Unohdit identiteettimatriisin: $\\hat P=I+Q/\\Lambda$.' : 'Jaoit oikein mutta sekoitit tilat.', 'forgot-identity'),
      fopt(x === y ? lam[x].div(Lam) : Q[y][x].div(Lam), x === y ? 'Laskit hypyn todennäköisyyden $\\lambda(x)/\\Lambda$, et paikallaan pysymisen todennäköisyyttä $1-\\lambda(x)/\\Lambda$.' : 'Väärä suunta: käytit $Q(y,x)$.', x === y ? 'complement' : 'transpose'),
      fopt(x === y ? ONE.sub(ONE.div(Lam)) : Q[x][y].div(lam[x].add(Lam)), 'Väärä nimittäjä: kaava on $\\hat P(x,y)=\\frac{\\lambda(x)}{\\Lambda}P^*(x,y)+\\left(1-\\frac{\\lambda(x)}{\\Lambda}\\right)\\mathbf 1(x=y)$.', 'wrong-denominator'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'prob');
    return question({
      topic: 't10', level,
      prompt: `${intro} Ketju tasaistetaan (uniformization) Poisson-kellolla, jonka intensiteetti on $\\Lambda=${fr(Lam)}$. Laske tasaistetun diskreettiaikaisen ketjun siirtymätodennäköisyys $\\hat P(${L[x]},${L[y]})$.`,
      choices,
      explain: `Lauseen 11.9 mukaan $\\hat P(x,y)=\\frac{\\lambda(x)}{\\Lambda}P^*(x,y)+\\left(1-\\frac{\\lambda(x)}{\\Lambda}\\right)\\mathbf 1(x=y)$, eli $\\hat P=I+Q/\\Lambda$. Tässä $\\hat P(${L[x]},${L[y]})=${x === y ? `1+(${fr(Q[x][y])})/${fr(Lam)}` : `${fr(Q[x][y])}/${fr(Lam)}`}=${fr(val)}$.`,
      ref: 'Lause 11.9', diagram: qDiagram(Q), kind: 'prob',
      oracle: { type: 'unif', Q: num(Q), Lam: Lam.toNumber(), x, y },
    });
  }
  // level 3 (2 tilaa) ja 5 (3 tilaa): tasapainojakauma
  const pi = stationaryQ(Q);
  need(maxDen(pi, 40), 'den');
  const val = pi[x];
  const Pstar = Q.map((row, i) => row.map((v, j) => (i === j ? ZERO : v.div(lam[i]))));
  const pis = stationary(Pstar);
  const wTimes = pis.map((p, i) => p.mul(lam[i]));
  const wr = [
    fopt(pis[x], 'Laskit hyppyketjun $P^*$ tasapainojakauman. Se kertoo hyppyjen osuudet, ei ajan osuutta: tiloissa viivytään eri pitkään.', 'embedded-chain'),
    fopt(wTimes[x].div(fsum(wTimes)), 'Kerroit hyppyketjun jakauman hyppyvauhdilla. Ajan osuus saadaan kertomalla viipymäajalla $1/\\lambda(x)$.', 'rate-vs-mean'),
    fopt(F(1, n), 'Oletit tasajakauman.', 'uniform'),
  ];
  if (n === 2) {
    wr.push(fopt(pi[1 - x], 'Painot väärin päin: tasapainossa $\\pi(1)Q(1,2)=\\pi(2)Q(2,1)$, joten $\\pi(x)$ on verrannollinen vauhtiin tilaan $x$ päin.', 'reversed-weights'));
    wr.push(fopt(pi[x].div(pi[1 - x]), 'Ratkaisit yhtälön $\\pi(1)Q(1,2)=\\pi(2)Q(2,1)$ suhteeksi mutta unohdit normituksen $\\pi(1)+\\pi(2)=1$.', 'unnormalized'));
    wr.push(fopt(ONE.div(lam[x]), 'Laskit odotetun viipymäajan $1/\\lambda(x)$, et pitkän aikavälin osuutta ajasta.', 'misread'));
  }
  wr.push(fopt(ONE.div(lam[x]).div(fsum(lam.map((v) => ONE.div(v)))), 'Painotit pelkillä viipymäajoilla. Myös tilaan saapumisen vauhti vaikuttaa.', 'reversed-weights'));
  const choices = buildChoices(rng, fopt(val), wr, 'prob');
  return question({
    topic: 't10', level,
    prompt: `${intro} Laske tasapainojakauman arvo $\\pi(${L[x]})$.`,
    choices,
    explain: `Lauseen 10.10 mukaan $\\pi$ on tasapainojakauma, jos ja vain jos $\\pi Q=0$ (ja $\\sum\\pi=1$). Ratkaisu on $\\pi=${texVec(pi)}$. Huom. hyppyketjun $P^*$ tasapainojakauma on eri: $${texVec(pis)}$.`,
    ref: 'Lause 10.10', diagram: qDiagram(Q), kind: 'prob',
    oracle: { type: 'statQ', Q: num(Q), x },
  });
});

// ============================================================
// t11: MCMC
// ============================================================
const mcmc = withRetry((rng, level) => {
  if (level === 4) {
    const n = rng.int(3, 4);
    const mu = randomDist(rng, n, { dens: [4, 5, 6, 8], minK: n, maxK: n });
    const nu = randomDist(rng, n, { dens: [4, 5, 6, 8], minK: n, maxK: n });
    const diffs = mu.map((m, i) => m.sub(nu[i]).abs());
    const S = fsum(diffs);
    need(!S.isZero(), 'eq');
    const val = S.div(2);
    const wr = [
      fopt(S, 'Unohdit kertoimen $\\tfrac12$.', 'forgot-half'),
      fopt(diffs.reduce((a, b) => (b.gt(a) ? b : a), ZERO), 'Laskit suurimman pistekohtaisen eron. TV-etäisyys on suurin ero tapahtumien yli, ja se saadaan kaavasta $\\tfrac12\\sum_y|\\mu(y)-\\nu(y)|$.', 'max-pointwise'),
      fopt(ZERO, 'Unohdit itseisarvot: $\\sum_y(\\mu(y)-\\nu(y))=0$ aina.', 'forgot-abs'),
      fopt(S.div(n), 'Jaoit tilojen määrällä. Oikea kerroin on $\\tfrac12$.', 'wrong-denominator'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'prob');
    return question({
      topic: 't11', level,
      prompt: `Jakaumat tilajoukolla $\\{${labels(n).join(',')}\\}$ ovat $\\mu=${texVec(mu)}$ ja $\\nu=${texVec(nu)}$. Laske kokonaisvaihteluetäisyys (total variation distance) $\\|\\mu-\\nu\\|_{TV}$.`,
      choices,
      explain: `Lauseen 12.11 mukaan $\\|\\mu-\\nu\\|_{TV}=\\tfrac12\\sum_y|\\mu(y)-\\nu(y)|=\\tfrac12(${diffs.map(fr).join('+')})=${fr(val)}$.`,
      ref: 'Lause 12.11', kind: 'prob',
    });
  }
  const n = 3;
  const w = Array.from({ length: n }, () => rng.int(1, 6));
  need(new Set(w).size === n, 'distinct');
  const W = w.reduce((a, b) => a + b, 0);
  const wtex = `\\pi(x)\\propto\\omega(x)$, missä $\\omega=(${w.join(',\\ ')})$ (tilat 1, 2, 3)`;
  if (level <= 2) {
    // Metropolis, symmetrinen ehdotus
    let x, y;
    do { x = rng.int(0, n - 1); y = rng.int(0, n - 1); } while (x === y || (level === 1 ? w[y] >= w[x] : w[y] <= w[x]));
    const r = F(w[y], w[x]);
    const val = r.lt(ONE) ? r : ONE;
    const wr = [
      fopt(F(w[x], w[y]), 'Suhde väärin päin: hyväksyntä on $\\min\\{\\pi(y)/\\pi(x),1\\}$, kun ehdotetaan siirtymää $x\\to y$.', 'reversed-ratio'),
      fopt(F(w[y], W), 'Käytit kohdetilan todennäköisyyttä $\\pi(y)$ etkä suhdetta $\\pi(y)/\\pi(x)$.', 'misread'),
      fopt(ONE.sub(r.lt(ONE) ? r : ZERO), 'Laskit hylkäämistodennäköisyyden.', 'complement'),
      fopt(r.lt(ONE) ? ONE : r.inv(), level === 1 ? 'Oletit, että ehdotettu siirtymä hyväksytään aina. Siirtymä huonompaan tilaan hyväksytään vain todennäköisyydellä $\\pi(y)/\\pi(x)$.' : 'Siirtymä todennäköisempään tilaan hyväksytään aina.', 'misread'),
      fopt(F(w[y], w[x] + w[y]), 'Käytit muotoa $\\pi(y)/(\\pi(x)+\\pi(y))$ (Barkerin sääntö). Metropolis–Hastingsissa hyväksyntä on $\\min\\{\\pi(y)/\\pi(x),1\\}$.', 'misread'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'prob');
    return question({
      topic: 't11', level,
      prompt: `Metropolis-algoritmi: tavoitejakauma on $${wtex}, ja ehdotusjakauma (proposal) on symmetrinen. Ketju on tilassa ${x + 1} ja ehdottaa tilaa ${y + 1}. Mikä on hyväksymistodennäköisyys (acceptance probability) $\\alpha(${x + 1},${y + 1})$?`,
      choices,
      explain: `Symmetrisellä ehdotuksella $p(x,y)=p(y,x)$, joten kaavasta (12.4) $\\alpha(x,y)=\\min\\{\\pi(y)/\\pi(x),1\\}=\\min\\{${w[y]}/${w[x]},1\\}=${fr(val)}$. Normitusvakiota ei tarvita.`,
      ref: 'Lause 12.3, kaava (12.4)', kind: 'prob',
    });
  }
  // epäsymmetrinen ehdotus (taso 3) tai MH-ketjun P(x,x) (taso 5)
  const p = Array.from({ length: n }, (_, i) => randomRow(rng, n, i, { dens: [2, 3, 4], minNz: 2, maxNz: 2, allowSelf: false }));
  const alpha = (a, b) => {
    const num = F(w[b]).mul(p[b][a]), den = F(w[a]).mul(p[a][b]);
    if (den.isZero()) return ONE;
    const r = num.div(den);
    return r.lt(ONE) ? r : ONE;
  };
  const ptex = texMatrix(p, 'p');
  if (level === 3) {
    let x, y, tries = 0;
    do { x = rng.int(0, n - 1); y = rng.int(0, n - 1); tries++; } while ((x === y || p[x][y].isZero() || p[y][x].isZero()) && tries < 50);
    need(x !== y && !p[x][y].isZero() && !p[y][x].isZero(), 'pair');
    const val = alpha(x, y);
    need(!val.eq(ONE), 'one');
    const clip = (r) => (r.lt(ONE) ? r : ONE);
    const wr = [
      fopt(clip(F(w[y], w[x])), 'Unohdit ehdotussuhteen $p(y,x)/p(x,y)$; se tarvitaan, kun ehdotus ei ole symmetrinen.', 'forgot-proposal'),
      fopt(clip(F(w[y]).mul(p[x][y]).div(F(w[x]).mul(p[y][x]))), 'Ehdotussuhde väärin päin: kaavassa on $p(y,x)/p(x,y)$.', 'reversed-ratio'),
      fopt(clip(F(w[x]).mul(p[x][y]).div(F(w[y]).mul(p[y][x]))), 'Koko suhde väärin päin: laskit $\\alpha(y,x)$:n kaavan.', 'reversed-ratio'),
      fopt(ONE.sub(val), 'Laskit hylkäämistodennäköisyyden.', 'complement'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'prob');
    return question({
      topic: 't11', level,
      prompt: `Metropolis–Hastings: tavoitejakauma on $${wtex}, ja ehdotusmatriisi on $$${ptex}$$ Ketju on tilassa ${x + 1} ja ehdottaa tilaa ${y + 1}. Laske $\\alpha(${x + 1},${y + 1})$.`,
      choices,
      explain: `Kaava (12.4): $\\alpha(x,y)=\\min\\left\\{\\frac{\\pi(y)p(y,x)}{\\pi(x)p(x,y)},1\\right\\}=\\min\\left\\{\\frac{${w[y]}\\cdot${fr(p[y][x])}}{${w[x]}\\cdot${fr(p[x][y])}},1\\right\\}=${fr(val)}$.`,
      ref: 'Lause 12.3, kaava (12.4)', kind: 'prob',
    });
  }
  // taso 5: MH-ketjun P(x,x)
  const x = rng.int(0, n - 1);
  const moves = [...Array(n).keys()].filter((z) => z !== x).map((z) => p[x][z].mul(alpha(x, z)));
  const val = ONE.sub(fsum(moves));
  need(!val.isZero(), 'zero');
  const zs = [...Array(n).keys()].filter((z) => z !== x);
  const wr = [
    fopt(ZERO, 'Ehdotus ei koskaan ehdota samaa tilaa, mutta hylätyt ehdotukset jättävät ketjun tilaan $x$. Siksi $P(x,x)>0$.', 'misread'),
    fopt(fsum(moves), 'Laskit todennäköisyyden siirtyä pois tilasta, et pysymisen todennäköisyyttä.', 'complement'),
    fopt(ONE.sub(alpha(x, zs[0])), 'Huomioit hylkäyksen vain yhdestä ehdotuksesta. Kaikki ehdotukset painotetaan ehdotustodennäköisyyksillä.', 'one-step'),
    fopt(fsum(zs.map((z) => ONE.sub(alpha(x, z)))).div(zs.length), 'Laskit hylkäystodennäköisyyksien tavallisen keskiarvon. Painot ovat ehdotustodennäköisyydet $p(x,z)$.', 'plain-average'),
  ];
  const choices = buildChoices(rng, fopt(val), wr, 'prob');
  return question({
    topic: 't11', level,
    prompt: `Metropolis–Hastings: tavoitejakauma on $${wtex}, ja ehdotusmatriisi on $$${ptex}$$ Laske syntyvän ketjun siirtymätodennäköisyys $P(${x + 1},${x + 1})$.`,
    choices,
    explain: `Kaavan (12.3) mukaan $P(x,x)=1-\\sum_{z\\ne x}p(x,z)\\alpha(x,z)$. Tässä ${zs.map((z) => `$\\alpha(${x + 1},${z + 1})=${fr(alpha(x, z))}$`).join(', ')}, joten $P(${x + 1},${x + 1})=1-${moves.map(fr).join('-')}=${fr(val)}$.`,
    ref: 'Lause 12.3, kaava (12.3)', kind: 'prob',
  });
});

// ============================================================
// Tenttityyppi: matriisien tunnistus (tentit 12/2024 ja 12/2025, tehtävä 1)
// ============================================================
const decT = (x) => {
  if (Number.isInteger(x)) return String(x);
  return (x < 0 ? '-' : '') + Math.abs(x).toFixed(1).replace('.', '{,}');
};
const pmatDec = (M) => `\\begin{pmatrix} ${M.map((r) => r.map(decT).join(' & ')).join(' \\\\ ')} \\end{pmatrix}`;
const emptyAdj = (n) => Array.from({ length: n }, () => Array(n).fill(false));
function tenthsFromAdj(rng, adj) {
  return adj.map((r) => {
    const cols = r.map((e, j) => (e ? j : -1)).filter((j) => j >= 0);
    const parts = splitInt(rng, 10, cols.length);
    const row = Array(r.length).fill(0);
    cols.forEach((j, i) => { row[j] = parts[i] / 10; });
    return row;
  });
}
function adjIrrAperiodic(rng, n = 3) {
  for (let i = 0; i < 200; i++) {
    const adj = emptyAdj(n);
    for (let x = 0; x < n; x++) rng.sample([...Array(n).keys()], rng.int(1, n)).forEach((y) => { adj[x][y] = true; });
    if (isIrreducible(adj) && period(adj, 0) === 1) return adj;
  }
  throw new Retry('aper');
}
function adjIrrPeriodic(rng, n = 3) {
  const [a, b, c] = rng.shuffle([0, 1, 2]);
  const adj = emptyAdj(n);
  if (rng.chance(0.5)) { adj[a][b] = adj[b][c] = adj[c][a] = true; } // 3-sykli, jakso 3
  else { adj[a][b] = adj[a][c] = adj[b][a] = adj[c][a] = true; } // kaksijakoinen, jakso 2
  return adj;
}
function adjMultiClosed(rng, n = 3) {
  const [a, b, c] = rng.shuffle([0, 1, 2]);
  const adj = emptyAdj(n);
  const kind = rng.int(0, 2);
  if (kind === 0) { adj[a][a] = adj[b][b] = true; adj[c][a] = adj[c][b] = true; if (rng.chance(0.5)) adj[c][c] = true; }
  else if (kind === 1) { adj[a][b] = adj[b][a] = true; if (rng.chance(0.5)) adj[a][a] = true; adj[c][c] = true; }
  else { adj[a][a] = adj[b][b] = adj[c][c] = true; }
  return adj;
}
const compText = (adj) => {
  const { comps, absorbing } = components(adj);
  return comps.filter((_, i) => absorbing[i]).map((cc) => `$\\{${cc.map(lbl).join(',')}\\}$`).join(' ja ');
};
function randomGen(rng, n = 3) {
  const Q = Array.from({ length: n }, () => Array(n).fill(0));
  for (let x = 0; x < n; x++) {
    rng.sample([...Array(n).keys()].filter((y) => y !== x), rng.int(1, n - 1)).forEach((y) => { Q[x][y] = rng.int(1, 4); });
    Q[x][x] = -Q[x].reduce((s, v) => s + v, 0);
  }
  return Q;
}

const matrixClassify = withRetry((rng, level) => {
  const kind = [null, 'transition', 'generator', 'unique', 'limit', rng.pick(['unique', 'limit'])][level];
  const opt = (M, why, tag) => ({ t: `$${pmatDec(M)}$`, why, tag });
  if (kind === 'transition') {
    const S = tenthsFromAdj(rng, adjIrrAperiodic(rng));
    const T0 = tenthsFromAdj(rng, adjIrrAperiodic(rng));
    const colS = transposeNum(T0);
    need(colS.some((r) => Math.abs(r.reduce((s, v) => s + v, 0) - 1) > 1e-9), 'doubly');
    const neg = tenthsFromAdj(rng, adjIrrAperiodic(rng));
    const i = rng.int(0, 2), j = (i + 1) % 3, k = (i + 2) % 3;
    const d = rng.int(1, 3) / 10;
    neg[i] = [0, 0, 0]; neg[i][j] = 1 + d; neg[i][k] = -d;
    const bad = tenthsFromAdj(rng, adjIrrAperiodic(rng));
    const bi = rng.int(0, 2); bad[bi][bad[bi].findIndex((v) => v > 0)] += 0.1;
    const choices = buildChoices(rng, opt(S), [
      opt(colS, 'Sarakesummat ovat 1, mutta rivisummat eivät. Siirtymämatriisissa jokainen rivi on jakauma (kaava 1.1).', 'transpose'),
      opt(randomGen(rng), 'Rivisummat ovat 0 ja lävistäjä on negatiivinen: tämä on generaattorimatriisi, ei siirtymämatriisi.', 'misread'),
      opt(neg, 'Rivisumma on 1, mutta matriisissa on negatiivinen alkio. Todennäköisyydet ovat välillä $[0,1]$.', 'misread'),
      opt(bad, 'Yhden rivin summa on $1{,}1$. Jokaisen rivin summan pitää olla 1.', 'misread'),
    ], 'any');
    return question({
      topic: 't2', level, calcFirst: false,
      prompt: 'Mikä matriiseista on siirtymämatriisi (transition matrix) tila-avaruudella $\\{1,2,3\\}$?',
      choices,
      explain: 'Siirtymämatriisin alkiot ovat välillä $[0,1]$, ja jokaisen rivin summa on 1 (kaava 1.1). Oikeassa vaihtoehdossa molemmat ehdot täyttyvät.',
      ref: 'Kaava (1.1)', kind: 'any',
    });
  }
  if (kind === 'generator') {
    const G = randomGen(rng);
    const flip = randomGen(rng).map((r) => r.map((v) => -v || 0));
    const off = randomGen(rng); const oi = rng.int(0, 2); const oj = (oi + 1) % 3; off[oi][oj] += 1;
    const negOff = randomGen(rng); const ni = rng.int(0, 2), nj = (ni + 1) % 3, nk = (ni + 2) % 3;
    const a = rng.int(1, 3); negOff[ni] = [0, 0, 0]; negOff[ni][ni] = -a; negOff[ni][nj] = a + 1; negOff[ni][nk] = -1;
    const choices = buildChoices(rng, opt(G), [
      opt(tenthsFromAdj(rng, adjIrrAperiodic(rng)), 'Rivisummat ovat 1: tämä on siirtymämatriisi. Generaattorin rivisummat ovat 0.', 'misread'),
      opt(flip, 'Etumerkit väärin päin: lävistäjän ulkopuoliset alkiot (vauhdit) ovat ei-negatiivisia ja lävistäjä ei-positiivinen.', 'sign'),
      opt(off, 'Yhden rivin summa ei ole 0.', 'misread'),
      opt(negOff, 'Rivisumma on 0, mutta lävistäjän ulkopuolella on negatiivinen alkio. Siirtymävauhdit ovat ei-negatiivisia.', 'sign'),
    ], 'any');
    return question({
      topic: 't2', level, calcFirst: false,
      prompt: 'Mikä matriiseista on jatkuva-aikaisen Markov-ketjun generaattorimatriisi (generator matrix)?',
      choices,
      explain: 'Lemma 10.8: generaattorin rivisummat ovat 0, lävistäjän ulkopuoliset alkiot ovat $\\ge0$ ja lävistäjä on $Q(x,x)=-\\sum_{y\\ne x}Q(x,y)\\le0$.',
      ref: 'Lemma 10.8', kind: 'any',
    });
  }
  if (kind === 'unique') {
    const correctAdj = level === 5 ? adjIrrPeriodic(rng) : (rng.chance(0.6) ? adjIrrAperiodic(rng) : adjIrrPeriodic(rng));
    const per = period(correctAdj, 0);
    const wrongs = [0, 1, 2, 3].map(() => {
      const adj = adjMultiClosed(rng);
      return opt(tenthsFromAdj(rng, adj), `Absorboivia komponentteja on useita (${compText(adj)}), joten tasapainojakaumia on äärettömän monta (niiden kuperat yhdistelmät).`, 'multi-closed');
    });
    const choices = buildChoices(rng, opt(tenthsFromAdj(rng, correctAdj)), wrongs, 'any');
    return question({
      topic: 't2', level, calcFirst: false,
      prompt: 'Millä siirtymämatriiseista on yksikäsitteinen tasapainojakauma (unique invariant distribution)?',
      choices,
      explain: `Oikea matriisi on yhtenäinen (irreducible), joten Lauseen 2.8 mukaan tasapainojakauma on yksikäsitteinen.${per > 1 ? ` Ketju on jaksollinen (jakso ${per}), mutta jaksollisuus ei estä yksikäsitteisyyttä; se vaikuttaa vain suppenemiseen.` : ''} Muissa on useita absorboivia komponentteja.`,
      ref: 'Lauseet 2.1 ja 2.8', kind: 'any',
    });
  }
  // limit
  const pAdj = adjIrrPeriodic(rng);
  const wrongs = [
    opt(tenthsFromAdj(rng, pAdj), `Ketju on yhtenäinen mutta jaksollinen (jakso ${period(pAdj, 0)}), joten $P^t$ ei suppene.`, 'assumed-aperiodic'),
    ...[0, 1, 2].map(() => {
      const adj = adjMultiClosed(rng);
      return opt(tenthsFromAdj(rng, adj), `Absorboivia komponentteja on useita (${compText(adj)}): raja riippuu siitä, mihin komponenttiin ketju päätyy, eli alkutilasta.`, 'multi-closed');
    }),
  ];
  const choices = buildChoices(rng, opt(tenthsFromAdj(rng, adjIrrAperiodic(rng))), [wrongs[0], ...rng.shuffle(wrongs.slice(1))], 'any');
  return question({
    topic: 't2', level, calcFirst: false,
    prompt: 'Millä siirtymämatriiseista on rajajakauma (limiting distribution), joka ei riipu alkutilasta?',
    choices,
    explain: 'Konvergenssilause (Lause 2.14): yhtenäisellä ja jaksottomalla ketjulla $\\mu_0P^t\\to\\pi$ kaikilla alkujakaumilla. Oikea matriisi on yhtenäinen, ja siinä on silmukka tai eripituisia syklejä, joten se on jaksoton.',
    ref: 'Lause 2.14', kind: 'any',
  });
});
function transposeNum(M) { return M[0].map((_, j) => M.map((r) => r[j])); }

// ============================================================
// Tenttityyppi: tasapainojakaumien määrä ja raja eri alkutiloista (tentit 2/2025 ja 12/2025)
// ============================================================
const mcClosed = withRetry((rng, level) => {
  const n = level <= 2 ? 5 : 6;
  const idx = rng.shuffle([...Array(n).keys()]);
  const A = idx.slice(0, 2);
  const bSize = n === 6 && rng.chance(0.5) ? 3 : 2;
  const B = idx.slice(2, 2 + bSize);
  const T = idx.slice(2 + bSize);
  const adj = emptyAdj(n);
  adj[A[0]][A[1]] = adj[A[1]][A[0]] = true;
  if (rng.chance(0.5)) adj[A[rng.int(0, 1)]][A[rng.int(0, 1)]] = true;
  if (bSize === 2) { adj[B[0]][B[1]] = adj[B[1]][B[0]] = true; if (rng.chance(0.5)) adj[B[0]][B[0]] = true; }
  else { adj[B[0]][B[1]] = adj[B[1]][B[2]] = adj[B[2]][B[0]] = true; if (rng.chance(0.5)) adj[B[0]][B[2]] = true; }
  T.forEach((t, i) => {
    adj[t][rng.pick(i % 2 === 0 ? A : B)] = true;
    if (rng.chance(0.6)) adj[t][rng.pick([...A, ...B, ...T.filter((u) => u !== t)])] = true;
  });
  const countVariant = level <= 2;
  if (countVariant && rng.chance(0.45)) adj[B[0]][A[0]] = true; // B ei enää suljettu
  const { comps, absorbing, comp } = components(adj);
  const closed = comps.filter((_, i) => absorbing[i]);
  const note = 'Nuoli $x\\to y$ tarkoittaa, että $P(x,y)>0$.';
  const closedTxt = closed.map((cc) => `$\\{${cc.map(lbl).join(',')}\\}$`).join(' ja ');
  if (countVariant) {
    const k = closed.length;
    const all = {
      one: { t: 'Täsmälleen yksi', why: `Absorboivia komponentteja on ${k} (${closedTxt}). Kullakin on oma tasapainojakaumansa, ja niiden kuperat yhdistelmät ovat myös tasapainojakaumia.`, tag: 'multi-closed' },
      none: { t: 'Ei yhtään', why: 'Lause 2.1: jokaisella äärellisellä Markov-ketjulla on ainakin yksi tasapainojakauma.', tag: 'misread' },
      two: { t: 'Täsmälleen kaksi', why: 'Jos $\\pi$ ja $\\pi\'$ ovat tasapainojakaumia, myös $\\alpha\\pi+(1-\\alpha)\\pi\'$ on, kaikilla $\\alpha\\in[0,1]$. Määrä on siis joko yksi tai äärettömän monta.', tag: 'multi-closed' },
      inf: { t: 'Äärettömän monta', why: `Absorboivia komponentteja on vain yksi (${closedTxt}). Väistyvien tilojen todennäköisyys tasapainossa on 0, joten tasapainojakauma on yksikäsitteinen.`, tag: 'multi-closed' },
    };
    const correctKey = k === 1 ? 'one' : 'inf';
    const choices = buildChoices(rng, { t: all[correctKey].t }, Object.entries(all).filter(([kk]) => kk !== correctKey).map(([, v]) => v), 'any');
    return question({
      topic: 't2', level, calcFirst: false,
      prompt: `Markov-ketjun siirtymäkaavio on kuvassa. ${note} Montako tasapainojakaumaa (invariant distribution) ketjulla on?`,
      choices,
      explain: `Absorboivat (suljetut) komponentit: ${closedTxt}. ${k === 1 ? 'Kun absorboivia komponentteja on yksi, tasapainojakauma on yksikäsitteinen ja keskittyy siihen.' : 'Kullakin absorboivalla komponentilla on oma tasapainojakaumansa, ja niiden kuperat yhdistelmät ovat myös tasapainojakaumia (vrt. Esimerkki 2.5), joten niitä on äärettömän monta.'}`,
      ref: 'Lause 2.1, Luku 2.3, Esimerkki 2.5', diagram: adjDiagram(adj), kind: 'any',
    });
  }
  need(closed.length === 2, 'two closed');
  const startClass = rng.pick(closed);
  const x0 = rng.pick(startClass);
  const per = period(adj, x0);
  const cTxt = `$\\{${comps[comp[x0]].map(lbl).join(',')}\\}$`;
  const yes = { t: `Kyllä: raja on komponentin ${cTxt} tasapainojakauma.` };
  const noPer = { t: `Ei: komponentti ${cTxt} on jaksollinen, joten $P(X_t=y)$ vuorottelee.` };
  const noIrr = { t: 'Ei, koska ketju ei ole yhtenäinen.', why: per === 1 ? 'Yhtenäisyyttä ei tarvita: ketju pysyy jaksottomassa suljetussa komponentissa, joka on itsessään yhtenäinen ja jaksoton ketju.' : 'Syy ei ole epäyhtenäisyys vaan jaksollisuus: jaksottomasta suljetusta komponentista raja olisi olemassa.', tag: 'misread' };
  const sameAll = { t: 'Kyllä, ja raja on sama kaikista alkutiloista.', why: `Absorboivia komponentteja on kaksi (${closedTxt}), joten raja riippuu alkutilasta.`, tag: 'multi-closed' };
  let correct, wr;
  if (per === 1) {
    correct = yes;
    wr = [{ ...noPer, why: `Komponentin jakso on 1 (siinä on silmukka tai eripituisia syklejä), joten se on jaksoton.`, tag: 'assumed-aperiodic' }, noIrr, sameAll];
  } else {
    correct = noPer;
    wr = [{ ...yes, why: `Tasapainojakauma on olemassa, mutta komponentin jakso on ${per}, joten jakauma ei suppene.`, tag: 'assumed-aperiodic' }, noIrr, sameAll];
  }
  const choices = buildChoices(rng, correct, wr, 'any');
  return question({
    topic: 't2', level, calcFirst: false,
    prompt: `Markov-ketjun siirtymäkaavio on kuvassa. ${note} Ketju alkaa tilasta $X_0=${lbl(x0)}$. Onko ketjulla rajajakauma $\\lim_{t\\to\\infty}P(X_t=y\\mid X_0=${lbl(x0)})$?`,
    choices,
    explain: `Tila ${lbl(x0)} kuuluu suljettuun komponenttiin ${cTxt}, josta ketju ei poistu. Komponentti on itsessään yhtenäinen ketju, jonka jakso on ${per}. ${per === 1 ? 'Konvergenssilauseen (Lause 2.14) mukaan jakauma suppenee komponentin tasapainojakaumaan.' : 'Jaksollisessa ketjussa $P(X_t=y)$ vuorottelee, joten rajaa ei ole (vrt. Esimerkki 2.12).'} Toisesta absorboivasta komponentista alkava ketju päätyisi eri rajaan.`,
    ref: 'Lause 2.14, Luku 2.4', diagram: adjDiagram(adj), kind: 'any',
  });
});

// ============================================================
// Tenttityyppi: teho-osasto (tentit 2/2025 ja 12/2025, tehtävä 2)
// ============================================================
const QLAM = [F(1, 2), F(3, 10), F(1), F(2)];
const icuQueue = withRetry((rng, level) => {
  const c = rng.int(2, 3);
  const lam = rng.pick(QLAM);
  const m = rng.int(2, 5);
  const mu = F(1, m);
  const n = c + 1;
  const Q = Array.from({ length: n }, () => Array(n).fill(ZERO));
  for (let k = 0; k < n; k++) {
    if (k < c) Q[k][k + 1] = lam;
    if (k > 0) Q[k][k - 1] = mu.mul(k);
    Q[k][k] = fsum(Q[k]).neg();
  }
  const L = [...Array(n).keys()].map(String);
  const edges = [];
  for (let k = 0; k < n; k++) { if (k < c) edges.push([L[k], L[k + 1], lam.toString()]); if (k > 0) edges.push([L[k], L[k - 1], mu.mul(k).toString()]); }
  const diagram = { layout: 'line', nodes: L, edges };
  const story = `Teho-osastolla on ${c} petiä. Potilaita saapuu Poisson-prosessina keskimäärin $\\lambda=${fr(lam)}$ päivässä; jos kaikki pedit ovat varattuja, potilas ohjataan muualle. Hoitoaika on eksponenttijakautunut, keskimäärin ${m} päivää, ja kaikki ajat ovat toisistaan riippumattomia. Olkoon $X_t$ varattujen petien määrä.`;
  const rho = lam.mul(m);
  if (level === 1) {
    const k = rng.int(2, c);
    const val = mu.mul(k);
    const choices = buildChoices(rng, fopt(val), [
      fopt(mu, `Käytit yhden potilaan poistumisvauhtia $\\mu=1/${m}$. Kun hoidossa on $k$ potilasta, kuka tahansa heistä voi lähteä, joten vauhdit summautuvat: $k\\mu$.`, 'one-step'),
      fopt(F(m), 'Käytit keskimääräistä hoitoaikaa. Vauhti on sen käänteisluku.', 'rate-vs-mean'),
      fopt(lam, 'Saapumisvauhti $\\lambda$ kuuluu siirtymään ylöspäin, ei alaspäin.', 'misread'),
      fopt(F(m, k), `Laskit odotetun ajan seuraavaan uloskirjaukseen $m/k$, et vauhtia.`, 'rate-vs-mean'),
    ], 'nonneg');
    return question({
      topic: 't10', level,
      prompt: `${story} Mikä on generaattorimatriisin alkio $Q(${k},${k - 1})$ (yksikkönä 1/päivä)?`,
      choices,
      explain: `Tilassa $k$ hoidossa on $k$ potilasta, joiden hoitoajat ovat riippumattomia ja $\\mathrm{Exp}(\\mu)$-jakautuneita, $\\mu=1/${m}$. Ensimmäinen lähtö tapahtuu vauhdilla $k\\mu$ (Lause 9.10), joten $Q(${k},${k - 1})=${k}\\cdot\\tfrac1{${m}}=${fr(val)}$. Ylöspäin $Q(k,k+1)=\\lambda$, kun $k<${c}$.`,
      ref: 'Lause 9.10, Luku 10.4', diagram, kind: 'nonneg',
    });
  }
  if (level === 2 && rng.chance(0.5)) {
    // tentti 2/2023 3(c): kirjasto, kaikki kappaleet lainassa – tuleeko uusi lainaaja ennen palautusta?
    const val = lam.div(lam.add(mu.mul(c)));
    const choices = buildChoices(rng, fopt(val), [
      fopt(lam.div(lam.add(mu)), `Huomioit vain yhden palautuksen. Lainassa on ${c} kappaletta, ja kukin voidaan palauttaa, joten palautusvauhti on $${c}\\mu$.`, 'one-step'),
      fopt(ONE.sub(val), 'Laskit todennäköisyyden, että jokin kappale palautetaan ensin.', 'complement'),
      fopt(F(1, 2), 'Oletit tapahtumat yhtä todennäköisiksi. Voittaja valitaan vauhtien suhteessa.', 'uniform'),
      fopt(lam.mul(m).lt(ONE) ? lam.mul(m) : lam.div(lam.add(F(c))), 'Sekoitit vauhdit ja keskimääräiset ajat: palautusvauhti on $1/\\text{laina-aika}$ kappaletta kohden.', 'rate-vs-mean'),
    ], 'prob');
    return question({
      topic: 't10', level,
      prompt: `Kirjastossa on ${c} kappaletta suosittua kirjaa. Lainaajia saapuu Poisson-prosessina keskimäärin $\\lambda=${fr(lam)}$ päivässä, ja laina-aika on eksponenttijakautunut, keskimäärin ${m} päivää. Kaikki ${c} kappaletta ovat nyt lainassa. Millä todennäköisyydellä uusi lainaaja saapuu ennen kuin yksikään kappale palautetaan?`,
      choices,
      explain: `Seuraava saapuminen tulee ajassa $\\mathrm{Exp}(\\lambda)$ ja ensimmäinen palautus ajassa $\\mathrm{Exp}(${c}\\mu)$, $\\mu=1/${m}$. Muistittoman kilpailun (Lause 9.10) mukaan saapuminen voittaa todennäköisyydellä $\\frac{\\lambda}{\\lambda+${c}\\mu}=${fr(val)}$.`,
      ref: 'Lause 9.10; tentti 22.2.2023, tehtävä 3', kind: 'prob',
    });
  }
  if (level === 2) {
    const k = rng.int(1, c - 1);
    const rate = lam.add(mu.mul(k));
    const choices = buildChoices(rng, fopt(rate.inv()), [
      fopt(lam.inv(), 'Huomioit vain saapumiset. Tilasta poistutaan myös, kun joku potilas lähtee.', 'one-step'),
      fopt(mu.mul(k).inv(), 'Huomioit vain lähtevät potilaat. Myös uusi saapuminen vaihtaa tilaa.', 'one-step'),
      fopt(lam.add(mu).inv(), `Käytit vain yhden potilaan lähtövauhtia; hoidossa on ${k} potilasta.`, 'one-step'),
      fopt(rate, 'Sekoitit hyppyvauhdin ja odotusajan: viipymäaika on $\\mathrm{Exp}(\\lambda(x))$, odotusarvo $1/\\lambda(x)$.', 'rate-vs-mean'),
    ], 'nonneg');
    return question({
      topic: 't10', level,
      prompt: `${story} Kun varattuja petejä on ${k}, mikä on odotettu aika (päivinä) seuraavaan muutokseen?`,
      choices,
      explain: `Tilan ${k} kokonaishyppyvauhti on $\\lambda(${k})=\\lambda+${k}\\mu=${fr(rate)}$, ja Lauseen 11.1 mukaan viipymäaika on $\\mathrm{Exp}(\\lambda(${k}))$. Odotusarvo on $1/\\lambda(${k})=${fr(rate.inv())}$ päivää.`,
      ref: 'Lause 11.1', diagram, kind: 'nonneg',
    });
  }
  const pi = stationaryQ(Q);
  need(maxDen(pi, 400), 'den');
  const geo = [...Array(n).keys()].map((k) => rho.pow(k));
  const geoN = geo.map((v) => v.div(fsum(geo)));
  const rev = [...Array(n).keys()].map((k) => rho.inv().pow(k).div(fact(k)));
  const revN = rev.map((v) => v.div(fsum(rev)));
  const piTex = `\\pi(k)\\propto\\frac{\\rho^k}{k!},\\ \\rho=\\lambda/\\mu=${fr(rho)}`;
  if (level === 3) {
    const choices = buildChoices(rng, fopt(pi[c]), [
      fopt(geoN[c], 'Unohdit kertoman: poistumisvauhti tilassa $k$ on $k\\mu$, ei $\\mu$, joten painot ovat $\\rho^k/k!$.', 'one-step'),
      fopt(F(1, n), 'Oletit tasajakauman.', 'uniform'),
      fopt(revN[c], 'Painot väärin päin: pareittaisesta tasapainosta $\\pi(k)\\lambda=\\pi(k+1)(k+1)\\mu$.', 'reversed-weights'),
      fopt(pi[0], 'Laskit todennäköisyyden, että kaikki pedit ovat vapaina.', 'misread'),
    ], 'prob');
    return question({
      topic: 't10', level,
      prompt: `${story} Mikä on tasapainossa todennäköisyys, että kaikki ${c} petiä ovat varattuja?`,
      choices,
      explain: `Ketju on syntymis-kuolemisketju, joten pareittaiset tasapainoyhtälöt $\\pi(k)\\lambda=\\pi(k+1)(k+1)\\mu$ (Lause 10.13) antavat $${piTex}$. Normituksen jälkeen $\\pi=${texVec(pi)}$ ja $\\pi(${c})=${fr(pi[c])}$.`,
      ref: 'Lause 10.13', diagram, kind: 'prob',
      oracle: { type: 'statQ', Q: num(Q), x: c },
    });
  }
  if (level === 4) {
    const val = ONE.sub(pi[c]);
    const choices = buildChoices(rng, fopt(val), [
      fopt(pi[c], 'Laskit todennäköisyyden, että osasto on täynnä, eli että potilas ohjataan muualle.', 'complement'),
      fopt(ONE.sub(pi[0]), 'Laskit todennäköisyyden, että ainakin yksi peti on varattu.', 'misread'),
      fopt(pi[0], 'Potilas mahtuu, jos ainakin yksi peti on vapaa, ei vain silloin, kun kaikki ovat vapaita.', 'misread'),
      fopt(ONE.sub(geoN[c]), 'Unohdit kertoman tasapainojakaumasta: painot ovat $\\rho^k/k!$.', 'one-step'),
    ], 'prob');
    return question({
      topic: 't10', level,
      prompt: `${story} Mikä on tasapainossa todennäköisyys, että saapuva potilas mahtuu osastolle?`,
      choices,
      explain: `Tasapainojakauma on $\\pi=${texVec(pi)}$ ($${piTex}$, Lause 10.13). Saapumiset ovat Poisson-prosessi, joka ei riipu ketjun tilasta, joten saapuva potilas näkee tasapainojakauman. Potilas mahtuu, jos $X<${c}$: $1-\\pi(${c})=${fr(val)}$.`,
      ref: 'Lause 10.13', diagram, kind: 'prob',
      oracle: { type: 'statQc', Q: num(Q), x: c },
    });
  }
  // level 5: uusia ei oteta, odotusaika kunnes kaksi petiä vapautuu
  const val = F(m, c).add(F(m, c - 1));
  const Qd = Q.map((row, i) => row.map((v, j) => (j === i + 1 ? ZERO : v)));
  for (let i = 0; i < n; i++) Qd[i][i] = fsum(Qd[i].map((v, j) => (j === i ? ZERO : v))).neg();
  const choices = buildChoices(rng, fopt(val), [
    fopt(F(2 * m, c), `Oletit, että vauhti on molemmilla askelilla $${c}\\mu$. Toisella askeleella hoidossa on enää ${c - 1} potilasta.`, 'one-step'),
    fopt(F(2 * m), 'Laskit kahden yksittäisen potilaan hoitoajat yhteen. Lähtöjä kilpailee useampi potilas, joten ensimmäinen lähtö tulee nopeammin.', 'sum-not-min'),
    fopt(F(m, c), 'Laskit vain ajan ensimmäiseen vapautuvaan petiin.', 'missing-term'),
    fopt(F(m), 'Käytit yhden potilaan keskimääräistä hoitoaikaa.', 'misread'),
  ], 'nonneg');
  return question({
    topic: 't10', level,
    prompt: `${story} Eräänä aamuna kaikki pedit ovat varattuja, ja johtaja päättää, ettei uusia potilaita oteta ennen kuin kaksi petiä on vapautunut. Mikä on odotettu odotusaika päivinä?`,
    choices,
    explain: `Kun uusia ei oteta, ketju liikkuu vain alaspäin. Tilassa $k$ viipymäaika on $\\mathrm{Exp}(k\\mu)$ (Lauseet 9.10 ja 11.1), joten odotusaika on $\\frac{1}{${c}\\mu}+\\frac{1}{${c - 1}\\mu}=\\frac{${m}}{${c}}+\\frac{${m}}{${c - 1}}=${fr(val)}$ päivää.`,
    ref: 'Lauseet 9.10 ja 11.1', kind: 'nonneg',
    oracle: { type: 'passQ', Q: num(Qd), A: [c - 2], x: c },
  });
});

// ============================================================
// Tenttityyppi: haarautumisprosessi binomijakautuneilla jälkeläisillä (tentti 12/2025, tehtävä 3)
// ============================================================
const PB = [F(1, 3), F(1, 2), F(2, 3), F(3, 4), F(3, 5), F(4, 5), F(2, 5)];
const branchingBinom = withRetry((rng, level) => {
  const nC = level <= 3 ? rng.pick([2, 3]) : 2;
  const p = level === 5 ? rng.pick([F(2, 3), F(3, 4), F(3, 5), F(4, 5), F(4, 7)]) : rng.pick(PB);
  const q = ONE.sub(p);
  const story = `Epidemiaa mallinnetaan haarautumisprosessilla, $X_0=1$. Jokainen tartunnan saanut kohtaa ${nC} altista henkilöä, ja kukin kontakti tartuttaa muista riippumatta todennäköisyydellä $p${level === 5 ? '' : `=${fr(p)}`}$. Tartunnan saaneet ovat tartuttavia seuraavana päivänä, ja aiempi sairastunut paranee.`;
  const pg = (a, b, k) => (k === 1 ? `${a.tex('tfrac')}+${b.tex('tfrac')}s` : `\\left(${a.tex('tfrac')}+${b.tex('tfrac')}s\\right)^{${k}}`);
  const m = p.mul(nC);
  if (level === 1) {
    const choices = buildChoices(rng, { t: `$\\varphi(s)=${pg(q, p, nC)}$` }, [
      { t: `$\\varphi(s)=${pg(p, q, nC)}$`, why: '$p$ ja $1-p$ vaihtoivat paikkaa: tartunta (yksi jälkeläinen) vastaa termiä $ps$.', tag: 'reversed' },
      { t: `$\\varphi(s)=${pg(q, p, 1)}$`, why: `Tämä on yhden kontaktin generoiva funktio. Kontakteja on ${nC}, ja riippumattomien summan generoiva funktio on tulo (Lause 6.8).`, tag: 'forgot-power' },
      { t: `$\\varphi(s)=e^{${fr(m)}(s-1)}$`, why: 'Tämä on Poisson-jakauman generoiva funktio. Jälkeläisten määrä on binomijakautunut, ei Poisson-jakautunut.', tag: 'misread' },
      { t: `$\\varphi(s)=${q.pow(nC).tex('tfrac')}+${ONE.sub(q.pow(nC)).tex('tfrac')}s^{${nC}}$`, why: 'Oletit, että joko kukaan tai kaikki tartunnat onnistuvat. Välitapaukset puuttuvat.', tag: 'misread' },
    ], 'any');
    return question({
      topic: 't7', level, calcFirst: true,
      prompt: `${story} Mikä on alkuperäisen tartuttajan jälkeläisjakauman todennäköisyydet generoiva funktio?`,
      choices,
      explain: `Jälkeläisten määrä on $\\mathrm{Bin}(${nC},p)$, eli ${nC} riippumattoman Bernoulli-muuttujan summa. Bernoulli-muuttujan generoiva funktio on $1-p+ps$, ja Lauseen 6.8 mukaan summan generoiva funktio on tulo: $\\varphi(s)=${pg(q, p, nC)}$.`,
      ref: 'Lause 6.8', kind: 'any',
    });
  }
  if (level === 2) {
    const choices = buildChoices(rng, fopt(m), [
      fopt(p, 'Laskit yhden kontaktin tartuntatodennäköisyyden. Kontakteja on useampi.', 'missing-factor'),
      fopt(F(nC), 'Kaikki kontaktit eivät tartuta: odotusarvo on $np$.', 'missing-factor'),
      fopt(ONE.sub(q.pow(nC)), 'Laskit todennäköisyyden, että ainakin yksi tartunta tapahtuu, et odotusarvoa.', 'prob-vs-expect'),
      fopt(m.mul(q), 'Laskit binomijakauman varianssin $np(1-p)$.', 'misread'),
    ], 'nonneg');
    return question({
      topic: 't7', level,
      prompt: `${story} Mikä on alkuperäisen tartuttajan suoraan tartuttamien henkilöiden odotettu määrä $m$?`,
      choices,
      explain: `Lause 6.2: $m=\\varphi'(1)=${nC}p\\,(1-p+p)^{${nC - 1}}=${nC}p=${fr(m)}$.`,
      ref: 'Lause 6.2', kind: 'nonneg',
    });
  }
  if (level === 3 && nC === 2 && rng.chance(0.5)) {
    // tentti 12/2023 3(c): ainakin yksi tartuttava päivänä 2
    const phi0 = q.mul(q);
    const phi1 = q.add(p.mul(phi0)).pow(2);
    const val = ONE.sub(phi1);
    const choices = buildChoices(rng, fopt(val), [
      fopt(ONE.sub(phi0), 'Laskit todennäköisyyden, että tartuttavia on päivänä 1. Päivänä 2 tarvitaan $\\varphi(\\varphi(0))$.', 'one-step'),
      fopt(phi1, 'Laskit todennäköisyyden, että päivänä 2 ei ole yhtään tartuttavaa (komplementti).', 'complement'),
      fopt(m.mul(m).lt(ONE) ? m.mul(m) : ONE.sub(phi0.mul(phi0)), m.mul(m).lt(ONE) ? 'Laskit odotusarvon $E(X_2)=m^2$, et todennäköisyyttä.' : 'Korotit $p(0)$:n toiseen. Tyhjä toinen sukupolvi vaatii, että kaikkien ensimmäisen sukupolven jäsenten suvut sammuvat: $\\varphi(\\varphi(0))$.', m.mul(m).lt(ONE) ? 'prob-vs-expect' : 'misread'),
      fopt(ONE.sub(phi0.mul(phi0)), 'Korotit $p(0)$:n toiseen. Tyhjä toinen sukupolvi vaatii, että kaikkien ensimmäisen sukupolven jäsenten suvut sammuvat: $\\varphi(\\varphi(0))$.', 'misread'),
    ], 'prob');
    return question({
      topic: 't7', level,
      prompt: `${story} Millä todennäköisyydellä päivänä 2 on ainakin yksi tartuttava, eli $P(X_2\\ge1)$?`,
      choices,
      explain: `Lause 7.3: $\\varphi_{X_2}=\\varphi\\circ\\varphi$, joten $P(X_2=0)=\\varphi(\\varphi(0))$. Tässä $\\varphi(0)=q^2=${fr(phi0)}$ ja $\\varphi(${fr(phi0)})=(q+p\\cdot${fr(phi0)})^2=${fr(phi1)}$. Siis $P(X_2\\ge1)=1-${fr(phi1)}=${fr(val)}$.`,
      ref: 'Lause 7.3', kind: 'prob',
      oracle: { type: 'ext2c', coefs: num([q.mul(q), p.mul(q).mul(2), p.mul(p)]) },
    });
  }
  if (level === 3) {
    const t = rng.int(3, 5);
    const val = m.pow(t);
    const choices = buildChoices(rng, fopt(val), [
      fopt(m.mul(t), 'Oletit lineaarisen kasvun $mt$. Jokaisessa sukupolvessa koko kerrotaan $m$:llä.', 'linear-growth'),
      fopt(m.pow(t - 1), 'Yksi sukupolvi liian vähän.', 'step-off'),
      fopt(m.pow(t + 1), 'Yksi sukupolvi liikaa.', 'step-off'),
      fopt(F(nC).pow(t).mul(p), 'Kerroit kontaktien määrän potenssiin, mutta tartuntatodennäköisyyden vain kerran.', 'misread'),
    ], 'nonneg');
    return question({
      topic: 't7', level,
      prompt: `${story} Mikä on tartuttavien odotettu määrä päivänä $t=${t}$?`,
      choices,
      explain: `Lause 7.4: $E(X_t)=m^t$, kun $X_0=1$. Tässä $m=${nC}p=${fr(m)}$, joten $E(X_{${t}})=(${fr(m)})^{${t}}=${fr(val)}$. ${m.gt(ONE) ? 'Koska $m>1$, $E(X_t)\\to\\infty$.' : m.eq(ONE) ? 'Koska $m=1$, odotusarvo pysyy vakiona, mutta sukupuutto on silti varma (Lause 7.8).' : 'Koska $m<1$, $E(X_t)\\to0$.'}`,
      ref: 'Lause 7.4', kind: 'nonneg',
    });
  }
  const coefs = [q.mul(q), p.mul(q).mul(2), p.mul(p)];
  if (level === 4 && rng.chance(0.4)) {
    // tentti 12/2022 3: geometrinen munamäärä, munat kuoriutuvat todennäköisyydellä h
    const g = rng.pick([F(1, 2), F(2, 3), F(3, 4), F(4, 5)]);
    const h = rng.pick([F(1, 2), F(2, 3), F(3, 4), F(1, 3)]);
    const mm = g.mul(h).div(ONE.sub(g));
    need(!mm.eq(ONE), 'critical');
    const n = rng.int(1, 3);
    const eta1 = mm.le(ONE) ? ONE : mm.inv();
    const val = eta1.pow(n);
    const geoCoefs = Array.from({ length: 400 }, (_, k) => (1 / (1 + mm.toNumber())) * (mm.toNumber() / (1 + mm.toNumber())) ** k);
    const choices = buildChoices(rng, fopt(val), [
      n > 1 ? fopt(eta1, `Laskit yhden tuholaisen suvun sukupuuton. Kun alussa on ${n} riippumatonta tuholaista, todennäköisyys on $\\eta^{${n}}$ (Lause 7.7).`, 'forgot-power') : null,
      fopt(ONE.sub(g).div(g).le(ONE) ? ONE.sub(g).div(g).pow(n) : ONE, 'Unohdit kuoriutumistodennäköisyyden: harvennus pienentää keskimääräistä jälkeläismäärää tekijällä $h$.', 'forgot-thinning'),
      eta1.eq(ONE) ? null : fopt(ONE, 'Valitsit kiintopisteen 1, vaikka $m>1$.', 'root-one'),
      fopt(ONE.div(ONE.add(mm)).pow(n), 'Laskit vain todennäköisyyden, ettei yksikään muna kuoriudu ensimmäisenä päivänä ($p(0)$).', 'one-step'),
      fopt(mm.lt(ONE) ? mm.pow(n) : ONE.sub(mm.inv()).pow(n), 'Sekoitit kiintopisteen ja odotusarvon.', 'misread'),
    ], 'prob');
    return question({
      topic: 't7', level,
      prompt: `Tuholaiset elävät päivän ja munivat illalla. Munien määrä on geometrinen, $P(Y=k)=(1-p)p^k$, missä $p=${fr(g)}$. Torjunta-aineen vuoksi kukin muna kuoriutuu muista riippumatta todennäköisyydellä $h=${fr(h)}$. Alussa tuholaisia on $X_0=${n}$. Millä todennäköisyydellä tuholaiset kuolevat sukupuuttoon?`,
      choices,
      explain: `Kuoriutuvat munat ovat satunnaissumma, joten Lauseen 6.9 mukaan $\\varphi_h(x)=\\varphi_Y(1-h+hx)=\\frac{1-p}{1-p(1-h+hx)}=\\frac{1}{1+m(1-x)}$, missä $m=\\frac{ph}{1-p}=${fr(mm)}$. Yhtälö $\\varphi_h(s)=s$ eli $(s-1)(ms-1)=0$ antaa juuret $1$ ja $1/m$. ${mm.gt(ONE) ? `Koska $m>1$, $\\eta=1/m=${fr(eta1)}$` : 'Koska $m<1$, $\\eta=1$'} (Lause 7.6), ja ${n} tuholaisesta $\\eta^{${n}}=${fr(val)}$ (Lause 7.7).`,
      ref: 'Lauseet 6.9, 7.6 ja 7.7; tentti 12/2022, tehtävä 3', kind: 'prob',
      oracle: { type: 'eta', coefs: geoCoefs, n },
    });
  }
  if (level === 4) {
    const eta = p.le(F(1, 2)) ? ONE : q.mul(q).div(p.mul(p));
    const choices = buildChoices(rng, fopt(eta), [
      fopt(q.div(p), 'Unohdit neliön: juuret ovat $1$ ja $(q/p)^2$.', 'forgot-power'),
      fopt(q.mul(q), '$q^2=p(0)$ on vain todennäköisyys, ettei ensimmäinen tartuttaja tartuta ketään.', 'one-step'),
      eta.eq(ONE) ? null : fopt(ONE, 'Valitsit kiintopisteen 1. Kun $m>1$, sukupuuton todennäköisyys on pienempi juuri (Lause 7.6).', 'root-one'),
      fopt(p.mul(p).div(q.mul(q)), 'Suhde väärin päin: juuri on $(q/p)^2$.', 'reversed-ratio'),
      fopt(ONE.sub(q.mul(q)), 'Laskit todennäköisyyden, että ensimmäinen tartuttaja tartuttaa ainakin yhden.', 'complement'),
    ], 'prob');
    return question({
      topic: 't7', level,
      prompt: `${story} Millä todennäköisyydellä epidemia sammuu lopulta?`,
      choices,
      explain: `Lause 7.6: $\\eta$ on yhtälön $\\varphi(s)=(q+ps)^2=s$ pienin ratkaisu välillä $[0,1]$, $q=1-p$. Yhtälö $p^2s^2+(2pq-1)s+q^2=0$ jakautuu tekijöihin $(s-1)(p^2s-q^2)=0$, joten juuret ovat $1$ ja $(q/p)^2$. ${p.le(F(1, 2)) ? `Nyt $m=2p\\le1$, joten $\\eta=1$ (Lause 7.8).` : `Nyt $m=2p>1$ ja $\\eta=(${fr(q)}/${fr(p)})^2=${fr(eta)}$.`}`,
      ref: 'Lauseet 7.6 ja 7.8', kind: 'prob',
      oracle: { type: 'eta', coefs: num(coefs), n: 1 },
    });
  }
  if (rng.chance(0.5)) {
    // tentti 12/2023 3(e): rokotuskattavuus, jolla epidemia sammuu varmasti
    const e = rng.pick([F(9, 10), F(4, 5)]);
    const pp = rng.pick([F(2, 3), F(3, 4), F(4, 5), F(3, 5)]);
    const v = ONE.sub(ONE.div(pp.mul(2))).div(e).mul(100); // prosenttia
    need(v.lt(F(100)), 'v');
    const pct = (x) => ({ v: x.toNumber(), k: 'P' + dec(x.toNumber(), 1), t: `$${dec(x.toNumber(), 1)}\\,\\%$` });
    const opt = (x, why, tag) => ({ ...pct(x), why, tag });
    const choices = buildChoices(rng, pct(v), [
      opt(ONE.sub(ONE.div(pp.mul(2))).mul(100), 'Unohdit rokotteen tehon: vain osa rokotetuista on immuuneja, joten kattavuus jaetaan teholla.', 'missing-factor'),
      opt(ONE.sub(ONE.div(pp.mul(2))).mul(e).mul(100), 'Kerroit teholla, kun pitäisi jakaa.', 'misread'),
      opt(F(50), 'Oletit, että puolet riittää. Raja määräytyy ehdosta $m=2p(1-ev)\\le1$.', 'misread'),
      opt(ONE.sub(pp).mul(100), 'Käytit tartuntatodennäköisyyden komplementtia. Ehto on $m\\le1$ (Lause 7.8).', 'misread'),
    ], 'nonneg');
    return question({
      topic: 't7', level,
      prompt: `Epidemiassa jokainen tartuttava kohtaa kaksi henkilöä, ja kontakti tartuttaa todennäköisyydellä $p=${fr(pp)}$. Rokote antaa täyden suojan ${dec(e.toNumber() * 100, 0)} %:lle rokotetuista, ja muihin se ei vaikuta. Kun väestöstä rokotetaan osuus $v$, kontakti osuu rokotettuun todennäköisyydellä $v$. Mikä on pienin rokotuskattavuus, jolla epidemia sammuu varmasti?`,
      choices,
      explain: `Kontakti tartuttaa, jos kohde ei ole suojattu: tehollinen todennäköisyys on $p(1-ev)$, missä $e=${fr(e)}$. Keskimääräinen jälkeläismäärä on $m=2p(1-ev)$, ja Lauseen 7.8 mukaan sukupuutto on varma, kun $m\\le1$. Siis $1-ev\\le\\frac1{2p}$ eli $v\\ge\\frac{1-1/(2p)}{e}=${fr(v.div(100))}\\approx${dec(v.toNumber(), 1)}\\,\\%$.`,
      ref: 'Lause 7.8, Lause 9.7 (harvennus); tentti 12/2023, tehtävä 3', kind: 'nonneg',
    });
  }
  const r = q.mul(q).div(p.mul(p));
  const sq = q.div(p);
  const choices = buildChoices(rng, fopt(p), [
    fopt(ONE.sub(r), 'Laskit $1-\\eta$. Sukupuuton todennäköisyys ratkaistaan kiintopisteyhtälöstä.', 'misread'),
    fopt(ONE.div(ONE.add(r)), 'Unohdit neliöjuuren: $\\eta=(q/p)^2$, joten $q/p=\\sqrt\\eta$.', 'forgot-power'),
    fopt(ONE.sub(sq), 'Ratkaisit $p$:n yhtälöstä $1-p=\\sqrt\\eta$. Oikein on $(1-p)/p=\\sqrt\\eta$.', 'misread'),
    fopt(sq, 'Annoit suhteen $q/p=\\sqrt\\eta$ etkä ratkaissut $p$:tä.', 'misread'),
  ], 'prob');
  return question({
    topic: 't7', level,
    prompt: `${story} Virus muuntuu, ja tartuntatodennäköisyys $p$ kasvaa. Millä $p$:n arvolla epidemian sammumisen todennäköisyys on $\\eta=${fr(r)}$?`,
    choices,
    explain: `Yhtälön $(q+ps)^2=s$ juuret ovat $1$ ja $(q/p)^2$ (Lause 7.6). Ehto $(q/p)^2=${fr(r)}$ antaa $q/p=${fr(sq)}$, eli $(1-p)/p=${fr(sq)}$, joten $p=\\frac{1}{1+${fr(sq)}}=${fr(p)}$.`,
    ref: 'Lause 7.6', kind: 'prob',
  });
});

// ============================================================
// Tenttityyppi: puoliintumisaika ja hajoamiset (tentti 12/2024, tehtävä 4)
// ============================================================
const halfLife = withRetry((rng, level) => {
  const T = rng.pick([2, 4, 5, 8, 10]);
  const d4 = (v, why, tag) => ({ v, k: 'D' + dec(v, 4), t: `$${dec(v, 4)}$`, why, tag });
  if (level === 1) {
    const val = Math.LN2 / T;
    const choices = buildChoices(rng, d4(val), [
      d4(1 / T, 'Unohdit tekijän $\\ln 2$: puoliintumisaika ei ole odotettu elinaika.', 'missing-factor'),
      d4(1 / (2 * T), 'Jaoit kahdella. Ehto $P(\\tau\\le T)=\\tfrac12$ ratkaistaan eksponenttijakauman kertymäfunktiosta.', 'misread'),
      d4(T / Math.LN2, 'Laskit odotetun elinajan $T/\\ln2$, et vauhtia: $\\lambda=\\ln2/T$.', 'rate-vs-mean'),
      d4(Math.LN2 / (2 * T), 'Käytit aikaa $2T$; puoliintumisajan määritelmässä on $T$.', 'misread'),
    ], 'nonneg');
    return question({
      topic: 't8', level,
      prompt: `Atomin elinaika on $\\tau\\sim\\mathrm{Exp}(\\lambda)$. Sen puoliintumisaika (half-life) on $T=${T}$ vuotta, eli $P(\\tau\\le T)=\\tfrac12$. Mikä on hajoamisvauhti $\\lambda$ (1/vuosi)?`,
      choices,
      explain: `$P(\\tau\\le T)=1-e^{-\\lambda T}=\\tfrac12$, joten $e^{-\\lambda T}=\\tfrac12$ ja $\\lambda=\\ln2/T=\\ln2/${T}\\approx${dec(val, 4)}$.`,
      ref: 'Lause 8.4 (eksponenttijakauma)', kind: 'nonneg',
    });
  }
  if (level === 2) {
    const k = rng.int(2, 4);
    const val = ONE.sub(F(1, 2 ** k));
    const choices = buildChoices(rng, fopt(val), [
      fopt(F(1, 2 ** k), 'Laskit todennäköisyyden, että atomi on yhä hajoamatta.', 'complement'),
      fopt(F(1, 2), 'Puoliintumisaika kertoo hajoamisen todennäköisyyden vain hetkellä $T$.', 'misread'),
      fopt(F(k, k + 1), 'Arvio ei seuraa eksponenttijakaumasta: jokainen puoliintumisaika puolittaa jäljellä olevan osuuden.', 'misread'),
      fopt(ONE.sub(F(1, 2 * k)), 'Jaoit ajalla etkä korottanut potenssiin: jäljelle jäävä osuus on $(1/2)^k$, ei $1/(2k)$.', 'linear-growth'),
    ], 'prob');
    return question({
      topic: 't8', level,
      prompt: `Atomin puoliintumisaika on $T=${T}$ vuotta ja elinaika eksponenttijakautunut. Millä todennäköisyydellä atomi hajoaa ${k * T} vuoden kuluessa?`,
      choices,
      explain: `$P(\\tau\\le ${k}T)=1-e^{-\\lambda ${k}T}=1-(e^{-\\lambda T})^{${k}}=1-(\\tfrac12)^{${k}}=${fr(val)}$.`,
      ref: 'Lauseet 8.4 ja 8.7', kind: 'prob',
    });
  }
  if (level === 3) {
    const val = T / Math.LN2;
    const choices = buildChoices(rng, { ...d4(val), t: `$${dec(val, 2)}$`, k: 'D' + dec(val, 2) }, [
      { v: T, k: 'D' + dec(T, 2), t: `$${dec(T, 2)}$`, why: 'Puoliintumisaika on elinajan mediaani, ei odotusarvo.', tag: 'misread' },
      { v: 2 * T, k: 'D' + dec(2 * T, 2), t: `$${dec(2 * T, 2)}$`, why: 'Odotusarvo on $1/\\lambda=T/\\ln2$, ei $2T$.', tag: 'misread' },
      { v: T * Math.LN2, k: 'D' + dec(T * Math.LN2, 2), t: `$${dec(T * Math.LN2, 2)}$`, why: 'Kerroit $\\ln 2$:lla, kun pitäisi jakaa.', tag: 'rate-vs-mean' },
      { v: T / 2, k: 'D' + dec(T / 2, 2), t: `$${dec(T / 2, 2)}$`, why: 'Odotusarvo on suurempi kuin mediaani, koska jakauma on oikealle vino.', tag: 'misread' },
    ], 'nonneg');
    return question({
      topic: 't8', level,
      prompt: `Atomin puoliintumisaika on $T=${T}$ vuotta ja elinaika eksponenttijakautunut. Mikä on odotettu elinaika vuosina?`,
      choices,
      explain: `$\\lambda=\\ln2/T$, ja eksponenttijakauman odotusarvo on $1/\\lambda=T/\\ln2\\approx${dec(val, 2)}$.`,
      ref: 'Luku 8.2 (eksponenttijakauma)', kind: 'nonneg',
    });
  }
  const a = rng.int(20, 90), b = rng.int(2, 15), f = rng.pick([4, 5, 10, 20, 40]);
  if (level === 4) {
    const val = F((a + b) * 60, f);
    const choices = buildChoices(rng, fopt(val), [
      fopt(F((a + b) * 60), 'Unohdit harvennuksen: vain osa $1/f$ hajoamisista havaitaan.', 'forgot-thinning'),
      fopt(F(a + b, f), 'Laskit minuutin etkä tunnin odotusarvon.', 'wrong-lambda-t'),
      fopt(F(a * 60, f), 'Huomioit vain isotoopin A. Superpositiossa intensiteetit lasketaan yhteen.', 'missing-term'),
      fopt(F((a + b) * 60 * f), 'Kerroit $f$:llä, kun pitäisi jakaa.', 'misread'),
    ], 'nonneg');
    return question({
      topic: 't8', level,
      prompt: `Näytteessä on kahta isotooppia. Isotoopin A hajoamiset muodostavat Poisson-prosessin intensiteetillä $${a}$/min ja isotoopin B intensiteetillä $${b}$/min, toisistaan riippumatta. Laite havaitsee kunkin hajoamisen muista riippumatta todennäköisyydellä $1/${f}$. Mikä on havaittujen hajoamisten odotettu määrä tunnissa?`,
      choices,
      explain: `Superpositio (Lause 9.2): hajoamiset ovat Poisson-prosessi intensiteetillä $${a}+${b}=${a + b}$/min. Harvennus (Lause 9.7): havaitut ovat Poisson-prosessi intensiteetillä $${a + b}/${f}$/min. Tunnissa odotusarvo on $60\\cdot${a + b}/${f}=${fr(val)}$.`,
      ref: 'Lauseet 9.2 ja 9.7', kind: 'nonneg',
    });
  }
  const K = rng.pick([1000, 2000, 5000, 10000]);
  const D = rng.int(2, 9);
  const val = F(D * f * K);
  const choices = buildChoices(rng, fopt(val), [
    fopt(F(D * K), 'Unohdit harvennuksen: havaitaan vain joka $f$:s hajoaminen, joten todellisia hajoamisia on $f$-kertaisesti.', 'forgot-thinning'),
    fopt(F(D * f), 'Unohdit jakaa yhden atomin hajoamisvauhdilla.', 'missing-factor'),
    fopt(F(D * K, f), 'Jaoit $f$:llä, kun pitäisi kertoa.', 'misread'),
  ], 'nonneg');
  return question({
    topic: 't8', level,
    prompt: `Jokaisen atomin elinaika on $\\mathrm{Exp}(\\lambda)$, $\\lambda=1/${K}$ minuutissa, ja atomeja on niin paljon, että niiden määrää voi pitää vakiona $n$. Laite havaitsee kunkin hajoamisen todennäköisyydellä $1/${f}$, ja se havaitsee keskimäärin ${D} hajoamista minuutissa. Arvioi atomien määrä $n$.`,
    choices,
    explain: `Hajoamiset muodostavat Poisson-prosessin intensiteetillä $n\\lambda$ (superpositio, Lause 9.2), ja havaitut intensiteetillä $n\\lambda/${f}$ (harvennus, Lause 9.7). Yhtälöstä $n\\lambda/${f}=${D}$ saadaan $n=${D}\\cdot${f}\\cdot${K}=${fr(val)}$.`,
    ref: 'Lauseet 9.2 ja 9.7', kind: 'nonneg',
  });
});

// ============================================================
// Ising-malli (Esimerkki 12.9, harjoitus 12.1)
// ============================================================
const BETAS = [F(1, 4), F(1, 2), F(1)];
const ising = withRetry((rng, level) => {
  const R = level <= 2 ? 3 : 4, C = R;
  const grid = Array.from({ length: R }, () => Array.from({ length: C }, () => (rng.chance(0.55) ? 1 : -1)));
  const r = rng.int(0, R - 1), c = rng.int(0, C - 1);
  const nb = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].filter(([i, j]) => i >= 0 && j >= 0 && i < R && j < C);
  const S = nb.reduce((s, [i, j]) => s + grid[i][j], 0);
  const sv = grid[r][c];
  const beta = rng.pick(BETAS);
  const k = beta.mul(-2 * sv * S); // eksponentti: π(σ_v)/π(σ) = e^{k}
  const plot = { type: 'spins', grid, mark: [r, c] };
  const intro = `Ising-malli ${R}×${C}-ruudukolla: naapurit ovat vaaka- ja pystysuuntaiset viereiset solmut (reunoilla naapureita on vähemmän). Kuvassa on konfiguraatio $\\sigma$, ja kultareunainen solmu on $v$.`;
  const ref = 'Esimerkki 12.9, Lause 12.7';
  if (level === 1) {
    const plus = nb.filter(([i, j]) => grid[i][j] > 0).length;
    const all = grid.flat().reduce((a, b) => a + b, 0);
    const iv = (v, why, tag) => ({ v, k: 'I' + v, t: `$${v}$`, why, tag });
    const choices = buildChoices(rng, iv(S), [
      iv(plus, 'Laskit vain $+$-spinien määrän. Summassa $-1$-spinit vähentävät.', 'misread'),
      iv(S + sv, 'Laskit mukaan solmun $v$ oman spinin. Summa on vain naapureiden yli.', 'misread'),
      iv(all, 'Laskit koko ruudukon spinien summan. Vain $v$:n naapurit vaikuttavat.', 'misread'),
      iv(-S, 'Etumerkki väärin.', 'sign'),
      iv(nb.length, 'Laskit naapureiden määrän etkä niiden spinien summaa.', 'misread'),
    ], 'any');
    return question({
      topic: 't11', level, calcFirst: true,
      prompt: `${intro} Laske naapurispinien summa $\\sum_{x\\sim v}\\sigma(x)$.`,
      choices,
      explain: `Solmulla $v$ on ${nb.length} naapuria, ja niiden spinien summa on $${S}$. Ising-mallissa vain naapurit vaikuttavat yhden spinin kääntämiseen (Esimerkki 12.9).`,
      ref, plot, kind: 'any',
    });
  }
  if (level === 2) {
    need(S !== 0, 'S0');
    const ex = (q) => `e^{${q.isZero() ? '0' : fr(q)}}`;
    const choices = buildChoices(rng, { t: `$${ex(k)}$` }, [
      { t: `$${ex(k.neg())}$`, why: 'Etumerkki väärin: suhde on $e^{\\beta(H(\\sigma)-H(\\sigma_v))}=e^{-2\\beta\\sigma(v)\\sum_{x\\sim v}\\sigma(x)}$.', tag: 'sign' },
      { t: `$${ex(k.div(2))}$`, why: 'Kerroin 2 unohtui: spinin kääntö muuttaa jokaisen naapurisidoksen tuloa $\\pm1\\to\\mp1$, eli muutos on 2.', tag: 'missing-factor' },
      { t: `$${ex(beta.mul(-2 * sv * (S + sv)))}$`, why: 'Laskit solmun oman spinin mukaan naapurisummaan.', tag: 'misread' },
      { t: `$${ex(F(-2 * sv * S))}$`, why: 'Unohdit käänteislämpötilan $\\beta$.', tag: 'missing-factor' },
    ], 'any');
    return question({
      topic: 't11', level, calcFirst: true,
      prompt: `${intro} Käänteislämpötila on $\\beta=${fr(beta)}$. Olkoon $\\sigma_v$ konfiguraatio, jossa solmun $v$ spin on käännetty. Laske $\\pi(\\sigma_v)/\\pi(\\sigma)$.`,
      choices,
      explain: `Esimerkki 12.9: $\\frac{\\pi(\\sigma_v)}{\\pi(\\sigma)}=\\exp\\big(-2\\beta\\,\\sigma(v)\\sum_{x\\sim v}\\sigma(x)\\big)$. Tässä $\\sigma(v)=${sv}$ ja $\\sum_{x\\sim v}\\sigma(x)=${S}$, joten suhde on $${ex(k)}$. Normitusvakio $Z_\\beta$ supistuu pois.`,
      ref, plot, kind: 'any',
    });
  }
  const kn = k.toNumber();
  const alpha = Math.min(1, Math.exp(kn));
  if (level === 3) need(kn < 0, 'neg');
  if (level === 4) need(kn > 0 || rng.chance(0.3), 'mix');
  const dopt3 = (v, why, tag) => ({ v, t: `$${dec(v)}$`, why, tag });
  if (level <= 4) {
    const choices = buildChoices(rng, dopt3(alpha), [
      dopt3(Math.min(1, Math.exp(-kn)), kn < 0 ? 'Etumerkki väärin: kääntö kasvattaa energiaa, joten hyväksyntä on alle 1.' : 'Etumerkki väärin: tämä kääntö pienentää energiaa, joten se hyväksytään aina.', 'sign'),
      dopt3(Math.min(1, Math.exp(kn / 2)), 'Kerroin 2 unohtui eksponentista.', 'missing-factor'),
      dopt3(1 - alpha, 'Laskit hylkäämistodennäköisyyden.', 'complement'),
      dopt3(Math.exp(-Math.abs(kn)), kn > 0 ? 'Oletit, että jokainen kääntö hyväksytään vain osittain. Kun $\\pi(\\sigma_v)\\ge\\pi(\\sigma)$, hyväksyntä on 1.' : 'Tämä on sama kuin oikea arvo.', 'misread'),
      dopt3(Math.min(1, Math.exp(kn)) / (R * C), 'Kerroit ehdotustodennäköisyydellä $1/|V|$. Kysytty on hyväksymistodennäköisyys, ei siirtymätodennäköisyys.', 'misread'),
    ], 'prob');
    return question({
      topic: 't11', level, calcFirst: true,
      prompt: `${intro} Käänteislämpötila on $\\beta=${fr(beta)}$. Metropolis-ketju ehdottaa solmun $v$ spinin kääntämistä. Mikä on hyväksymistodennäköisyys $\\alpha(\\sigma,\\sigma_v)$?`,
      choices,
      explain: `Lause 12.7: $\\alpha(\\sigma,\\sigma_v)=\\min\\{\\pi(\\sigma_v)/\\pi(\\sigma),1\\}$, ja Esimerkin 12.9 mukaan suhde on $e^{-2\\beta\\sigma(v)\\sum_{x\\sim v}\\sigma(x)}=e^{${fr(k)}}$. Siis $\\alpha=${kn >= 0 ? '1' : `e^{${fr(k)}}\\approx${dec(alpha)}`}$.${kn >= 0 ? ' Kääntö ei kasvata energiaa, joten se hyväksytään aina.' : ''}`,
      ref, plot, kind: 'prob',
      oracle: { type: 'isingP', grid, mark: [r, c], beta: beta.toNumber(), nV: 1 },
    });
  }
  // level 5: siirtymätodennäköisyys P(σ, σ_v) = α / |V|
  const nV = R * C;
  const val = alpha / nV;
  const d4 = (v, why, tag) => ({ v, k: 'D' + dec(v, 4), t: `$${dec(v, 4)}$`, why, tag });
  const choices = buildChoices(rng, d4(val), [
    d4(alpha, 'Unohdit ehdotustodennäköisyyden: solmu $v$ valitaan todennäköisyydellä $1/|V|$.', 'forgot-proposal'),
    d4(1 / nV, 'Unohdit hyväksymistodennäköisyyden: $P(\\sigma,\\sigma_v)=p(\\sigma,\\sigma_v)\\,\\alpha(\\sigma,\\sigma_v)$.', 'missing-factor'),
    d4(alpha / nb.length, 'Jaoit naapureiden määrällä. Solmu valitaan tasaisesti kaikista $|V|$ solmusta.', 'wrong-denominator'),
    d4(Math.min(1, Math.exp(-kn)) / nV, 'Hyväksymissuhteen etumerkki väärin.', 'sign'),
  ], 'prob');
  return question({
    topic: 't11', level, calcFirst: true,
    prompt: `${intro} Käänteislämpötila on $\\beta=${fr(beta)}$. Ehdotus valitsee solmun tasaisesti kaikista ${nV} solmusta ja kääntää sen spinin. Laske Metropolis-ketjun siirtymätodennäköisyys $P(\\sigma,\\sigma_v)$.`,
    choices,
    explain: `Lauseen 12.7 ehdotus on $p(\\sigma,\\sigma_v)=1/|V|=1/${nV}$ (koska $|A|=2$), ja kaavan (12.3) mukaan $P(\\sigma,\\sigma_v)=p(\\sigma,\\sigma_v)\\,\\alpha(\\sigma,\\sigma_v)$. Tässä $\\alpha=${kn >= 0 ? '1' : `e^{${fr(k)}}`}$, joten $P\\approx${dec(val, 4)}$.`,
    ref: 'Lause 12.7, kaava (12.3)', plot, kind: 'prob',
    oracle: { type: 'isingP', grid, mark: [r, c], beta: beta.toNumber(), nV },
  });
});

// ============================================================
// Tenttityyppi: kahden pelaajan turnaus (tentit 2/2023 ja 12/2023, tehtävä 2)
// ============================================================
const PA = [F(3, 5), F(2, 3), F(3, 4), F(4, 5), F(7, 10)];
const tournament = withRetry((rng, level) => {
  const a = rng.pick(PA), b = ONE.sub(a);
  const story = `Pelialgoritmit A ja B pelaavat toistuvasti toisiaan vastaan. A voittaa kunkin pelin todennäköisyydellä $p=${fr(a)}$ muista peleistä riippumatta. Olkoon $X_t=M_t-N_t$ A:n ja B:n voittojen erotus $t$ pelin jälkeen ($X_0=0$).`;
  if (level <= 2) {
    const t = level === 1 ? 2 : rng.pick([3, 4]);
    const k = level === 1 ? 0 : (t === 3 ? rng.pick([1, -1]) : rng.pick([0, 2, -2]));
    const w = (t + k) / 2; // A:n voitot
    const val = F(binom(t, w)).mul(a.pow(w)).mul(b.pow(t - w));
    const choices = buildChoices(rng, fopt(val), [
      fopt(a.pow(w).mul(b.pow(t - w)), `Laskit vain yhden järjestyksen todennäköisyyden. Järjestyksiä on $\\binom{${t}}{${w}}=${binom(t, w)}$.`, 'one-path'),
      fopt(F(binom(t, w)).mul(b.pow(w)).mul(a.pow(t - w)), 'A:n ja B:n todennäköisyydet vaihtoivat paikkaa: A:n voittoja on $(t+k)/2$.', 'reversed'),
      fopt(a.pow(w), 'Unohdit B:n voittojen tekijän $(1-p)^{t-w}$.', 'missing-factor'),
      fopt(F(1, t + 1), 'Oletit kaikki erotuksen arvot yhtä todennäköisiksi.', 'uniform'),
      fopt(F(binom(t, w), 2 ** t), 'Käytit reilun pelin todennäköisyyttä $\\tfrac12$.', 'fair-formula'),
    ], 'prob');
    return question({
      topic: 't4', level,
      prompt: `${story} Laske $P(X_{${t}}=${k})$.`,
      choices,
      explain: `$X$ on satunnaiskävely joukossa $\\mathbb Z$: $P(x,x+1)=p$ ja $P(x,x-1)=1-p$. Ehto $X_{${t}}=${k}$ tarkoittaa, että A voittaa $w=(t+k)/2=${w}$ peliä ${t}:stä, joten todennäköisyys on $\\binom{${t}}{${w}}p^{${w}}(1-p)^{${t - w}}=${fr(val)}$.`,
      ref: 'Lause 1.9', kind: 'prob',
    });
  }
  if (level === 4) {
    // ensimmäinen kaksi peräkkäistä voittoa
    const val = b.mul(b).mul(ONE.add(a)).div(ONE.sub(a.mul(b)));
    const P = [[0, a, b, 0, 0], [0, 0, b, a, 0], [0, a, 0, 0, b], [0, 0, 0, 1, 0], [0, 0, 0, 0, 1]].map((r) => r.map((x) => (x instanceof Fraction ? x.toNumber() : x)));
    const choices = buildChoices(rng, fopt(val), [
      fopt(b.mul(b), 'Laskit vain todennäköisyyden, että B voittaa kaksi ensimmäistä peliä. Turnaus voi jatkua pidempään.', 'one-path'),
      fopt(b.mul(b).div(a.mul(a).add(b.mul(b))), 'Käytit sääntöä "kaksi voittoa enemmän kuin toinen". Tässä vaaditaan kaksi peräkkäistä voittoa.', 'misread'),
      fopt(b.mul(b).mul(ONE.add(a)), 'Unohdit, että voittoputket voivat vuorotella monta kertaa: tarvitaan geometrinen sarja $1/(1-p(1-p))$.', 'missing-factor'),
      fopt(ONE.sub(val), 'Laskit A:n voittotodennäköisyyden.', 'complement'),
    ], 'prob');
    return question({
      topic: 't4', level,
      prompt: `${story} Turnauksen voittaa se, joka voittaa ensimmäisenä kaksi peliä peräkkäin. Millä todennäköisyydellä B voittaa turnauksen?`,
      choices,
      explain: `Tilat ovat: viimeisen pelin voitti A ($A_1$) tai B ($B_1$). Merkitään $h_A$ ja $h_B$ B:n voittotodennäköisyyksiksi näistä tiloista. Ensiaskelyhtälöt (Lause 4.4): $h_B=q+p\\,h_A$ ja $h_A=q\\,h_B$, missä $q=1-p$. Näistä $h_B=\\frac{q}{1-pq}$ ja $h_A=\\frac{q^2}{1-pq}$. Alusta: $p\\,h_A+q\\,h_B=\\frac{q^2(1+p)}{1-pq}=${fr(val)}$.`,
      ref: 'Lause 4.4', kind: 'prob',
      oracle: { type: 'hit', P, a: 4, b: 3, x: 0 },
    });
  }
  // tasot 3 ja 5: k voittoa enemmän kuin toinen -> vararikko
  const k = level === 3 ? 2 : 3;
  const al = a.div(b);
  const val = b.pow(k).div(a.pow(k).add(b.pow(k)));
  const choices = buildChoices(rng, fopt(val), [
    fopt(b.pow(k), `Laskit todennäköisyyden, että B voittaa ${k} ensimmäistä peliä. Erotus voi heilua edestakaisin.`, 'p-power'),
    fopt(F(1, 2), 'Käytit reilun pelin kaavaa $x/M=\\tfrac12$, vaikka pelit eivät ole reiluja.', 'fair-formula'),
    fopt(ONE.sub(val), 'Laskit A:n voittotodennäköisyyden.', 'complement'),
    fopt(b, 'Laskit yhden pelin voittotodennäköisyyden.', 'misread'),
    k === 3 ? fopt(b.mul(b).div(a.mul(a).add(b.mul(b))), 'Käytit kahden voiton eron kaavaa. Tässä ero on kolme.', 'misread') : null,
  ], 'prob');
  return question({
    topic: 't4', level,
    prompt: `${story} Turnauksen voittaa se, jolla on ensimmäisenä ${k} voittoa enemmän kuin toisella. Millä todennäköisyydellä B voittaa turnauksen?`,
    choices,
    explain: `Siirretään erotusta: $Y_t=X_t+${k}$ on vararikkoketju joukossa $\\{0,\\dots,${2 * k}\\}$, alkutila ${k}. B:n näkökulmasta askel ylös (kohti B:n voittoa) on todennäköisyydellä $q=1-p$. Lause 4.7 arvolla $\\alpha=p/q=${fr(al)}$: $h(${k})=\\frac{\\alpha^{${k}}-1}{\\alpha^{${2 * k}}-1}=\\frac{1}{\\alpha^{${k}}+1}=\\frac{q^{${k}}}{p^{${k}}+q^{${k}}}=${fr(val)}$.`,
    ref: 'Lause 4.7', kind: 'prob',
    oracle: { type: 'ruin', p: b.toNumber(), M: 2 * k, x: k, ruin: false },
  });
});

// ============================================================
// Rekisteri
// ============================================================
export const generators = [
  { id: 'mc-nstep', topic: 't1', title: 'Monen askeleen todennäköisyys', generate: mcNstep },
  { id: 'mc-path', topic: 't1', title: 'Polun todennäköisyys', generate: mcPath },
  { id: 'mc-occupancy', topic: 't1', title: 'Esiintyvyysmatriisi', generate: mcOccupancy },
  { id: 'mc-stationary', topic: 't2', title: 'Tasapainojakauma', generate: mcStationary },
  { id: 'mc-classify', topic: 't2', title: 'Komponentit ja jakso', generate: mcClassify },
  { id: 'mc-cost', topic: 't3', title: 'Kustannusmallit', generate: mcCost },
  { id: 'mc-passage', topic: 't4', title: 'Kulkuajat', generate: mcPassage },
  { id: 'mc-hitting', topic: 't4', title: 'Osumatodennäköisyydet', generate: mcHitting },
  { id: 'gamblers-ruin', topic: 't4', title: 'Vararikko (gambler\'s ruin)', generate: gamblersRuin },
  { id: 'mc-birthdeath', topic: 't5', title: 'Syntymis-kuolemisketju', generate: mcBirthDeath },
  { id: 'mc-return', topic: 't5', title: 'Paluuaika', generate: mcReturn },
  { id: 'pgf', topic: 't6', title: 'Generoivat funktiot', generate: pgf },
  { id: 'branching', topic: 't7', title: 'Haarautumisprosessit', generate: branching },
  { id: 'poisson', topic: 't8', title: 'Poisson-prosessi', generate: poisson },
  { id: 'poisson-variants', topic: 't9', title: 'Poisson-muunnelmat', generate: poissonVariants },
  { id: 'ctmc', topic: 't10', title: 'Jatkuva-aikaiset ketjut', generate: ctmc },
  { id: 'mcmc', topic: 't11', title: 'MCMC', generate: mcmc },
  { id: 'matrix-classify', topic: 't2', title: 'Matriisien tunnistus', generate: matrixClassify },
  { id: 'mc-closed', topic: 't2', title: 'Tasapainojen määrä ja raja', generate: mcClosed },
  { id: 'icu-queue', topic: 't10', title: 'Teho-osaston jonomalli', generate: icuQueue },
  { id: 'branching-binom', topic: 't7', title: 'Epidemia haarautumisprosessina', generate: branchingBinom },
  { id: 'half-life', topic: 't8', title: 'Puoliintumisaika ja hajoamiset', generate: halfLife },
  { id: 'ising', topic: 't11', title: 'Ising-malli', generate: ising },
  { id: 'tournament', topic: 't4', title: 'Kahden pelaajan turnaus', generate: tournament },
];

// Virhetyyppien selitteet tilastoihin
export const errorLabels = {
  'transpose': 'Transpoosi: rivit ja sarakkeet sekaisin',
  'multi-closed': 'Useat absorboivat komponentit unohtuivat',
  'sign': 'Etumerkkivirhe',
  'missing-term': 'Termi unohtui',
  'step-off': 'Askelia tai termejä yksi liikaa tai liian vähän',
  'elementwise-power': 'Alkion potenssi matriisipotenssin sijaan',
  'one-path': 'Vain yksi polku',
  'forgot-mu0': 'Alkujakauma unohtui',
  'time-shift': 'Aikahomogeenisuus unohtui',
  'extra-factor': 'Ylimääräinen tekijä',
  'missing-factor': 'Tekijä unohtui',
  'forgot-identity': 'Identiteettimatriisi unohtui ($P^0=I$)',
  'prob-vs-expect': 'Todennäköisyys ja odotusarvo sekaisin',
  'one-step': 'Vain ensimmäinen askel',
  'reversed-weights': 'Painot väärin päin',
  'uniform': 'Oletettu tasajakauma',
  'unnormalized': 'Normitus unohtui',
  'misread': 'Väärä suure',
  'one-cycle': 'Jakso luettu yhdestä syklistä',
  'assumed-aperiodic': 'Oletettu jaksottomaksi',
  'lcm-gcd': 'pyj ja syt sekaisin',
  'only-absorbing': 'Vain absorboivat komponentit',
  'weak-strong': 'Heikko ja vahva yhtenäisyys sekaisin',
  'loop-recurrence': 'Silmukka sekoitettu palautuvuuteen',
  'reversed': 'Väärin päin',
  'long-run-approx': 'Pitkän aikavälin kaava lyhyelle aikavälille',
  'plain-average': 'Tavallinen keskiarvo painotetun sijaan',
  'initial-state': 'Alkutila ratkaisee (ei ratkaise)',
  'forgot-plus-one': 'Ensiaskelyhtälön +1 unohtui',
  'off-by-one': 'Yhden virhe',
  'shortest-path': 'Lyhin polku odotusarvon sijaan',
  'wrong-start': 'Väärä lähtötila',
  'geometric': 'Virheellinen geometrinen oletus',
  'complement': 'Komplementti',
  'fair-formula': 'Reilun pelin kaava väärässä paikassa',
  'reversed-ratio': 'Suhde väärin päin',
  'p-power': 'Vain suora voittoputki',
  'index-shift': 'Indeksit siirtyneet',
  'inverse': 'Käänteisluku unohtui',
  'value-not-derivative': 'Arvo derivaatan sijaan',
  'wrong-point': 'Derivoitu väärässä pisteessä',
  'factorial-moment': 'Tekijämomentti varianssin sijaan',
  'forgot-mean-sq': '$(EY)^2$ jäi vähentämättä',
  'forgot-term': 'Termi unohtui',
  'forgot-factorial': 'Kertoma unohtui',
  'sum-not-product': 'Summa tulon sijaan',
  'composition-order': 'Yhdistetyn funktion järjestys väärin',
  'product-not-composition': 'Tulo yhdistetyn funktion sijaan',
  'mean-substitution': 'Satunnaismuuttuja korvattu odotusarvolla',
  'forgot-n': 'Alkupopulaatio unohtui',
  'linear-growth': 'Lineaarinen kasvu eksponentiaalisen sijaan',
  'eta-vs-finite': 'Lopullinen ja äärellisen ajan sukupuutto sekaisin',
  'root-one': 'Kiintopiste 1 pienimmän sijaan',
  'forgot-power': 'Potenssi $\\eta^n$ unohtui',
  'rate-vs-mean': 'Intensiteetti ja odotusarvo sekaisin',
  'memoryless': 'Muistittomuus väärin',
  'wrong-lambda-t': 'Väärä parametri $\\lambda t$',
  'cdf-vs-pmf': 'Kertymä pistetodennäköisyyden sijaan',
  'independence': '$N(s)$ ja $N(t)$ käsitelty riippumattomina',
  'forgot-subtract': 'Jo tulleet tapahtumat vähentämättä',
  'joint-vs-conditional': 'Yhteis- ja ehdollinen todennäköisyys sekaisin',
  'product-not-sum': 'Tulo summan sijaan',
  'forgot-thinning': 'Harvennus unohtui',
  'wrong-denominator': 'Väärä nimittäjä',
  'sum-not-min': 'Summa minimin sijaan',
  'forgot-m2': '$m^2$ unohtui varianssista',
  'forgot-sigma2': '$\\sigma^2$ unohtui varianssista',
  'rate-vs-prob': 'Vauhti ja todennäköisyys sekaisin',
  'jump-vs-uniform': 'Hyppymatriisi ja tasaistettu matriisi sekaisin',
  'embedded-chain': 'Hyppyketjun tasapaino jatkuva-aikaisen sijaan',
  'forgot-half': 'Kerroin ½ unohtui',
  'max-pointwise': 'Pistekohtainen maksimi TV-etäisyyden sijaan',
  'forgot-abs': 'Itseisarvot unohtuivat',
  'forgot-proposal': 'Ehdotussuhde unohtui',
};

export default { course: 'ms-c2111', generators, errorLabels };
