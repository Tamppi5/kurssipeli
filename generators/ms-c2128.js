// MS-C2128 Prediction and Time Series Analysis – laskutehtävägeneraattorit.
// Kaavat ja merkinnät: Shumway & Stoffer, Time Series Analysis and Its Applications (kurssikansion PDF).
// Viitteet (Property, Example, kaava) ovat tämän painoksen numeroinnin mukaisia.
import {
  F, ZERO, ONE, fsum, Retry, need, withRetry, dec, fr, buildChoices, fopt, question,
} from './common.js';

const S = (f) => f.tex('frac');
const PHIS = [F(1, 2), F(-1, 2), F(1, 3), F(-1, 3), F(2, 3), F(-2, 3), F(3, 4), F(-3, 4), F(1, 4), F(-1, 4), F(4, 5), F(-4, 5)];
const THETAS = [F(1, 2), F(-1, 2), F(1, 3), F(-1, 3), F(2, 3), F(-2, 3), F(1, 4), F(-1, 4), F(3, 4), F(-3, 4)];

// ---------- numeriikka: teoreettinen ACF/PACF ψ-painoista ja Durbin–Levinsonista ----------
export function armaPsi(phi, theta, N = 3000) {
  const psi = [1];
  for (let j = 1; j < N; j++) {
    let v = j <= theta.length ? theta[j - 1] : 0;
    for (let k = 1; k <= Math.min(j, phi.length); k++) v += phi[k - 1] * psi[j - k];
    psi.push(v);
  }
  return psi;
}
export function armaAcf(phi, theta, H) {
  const psi = armaPsi(phi, theta);
  const g = (h) => { let s = 0; for (let j = 0; j + h < psi.length; j++) s += psi[j] * psi[j + h]; return s; };
  const g0 = g(0);
  return Array.from({ length: H + 1 }, (_, h) => g(h) / g0);
}
export function pacfFromAcf(rho, H) {
  // Durbin–Levinson (Property 3.4)
  const out = [];
  let prev = [];
  for (let n = 1; n <= H; n++) {
    let num = rho[n], den = 1;
    for (let k = 1; k < n; k++) { num -= prev[k - 1] * rho[n - k]; den -= prev[k - 1] * rho[k]; }
    const phinn = num / den;
    const cur = [];
    for (let k = 1; k < n; k++) cur.push(prev[k - 1] - phinn * prev[n - k - 1]);
    cur.push(phinn);
    prev = cur;
    out.push(phinn);
  }
  return out;
}
const r2 = (x) => Math.round(x * 100) / 100;

// ============================================================
// t2: MA(1)
// ============================================================
const ma1 = withRetry((rng, level) => {
  const th = level === 1 ? rng.pick(THETAS.filter((t) => t.gt(ZERO))) : rng.pick(THETAS);
  const s2 = F(rng.int(1, 4));
  const model = `x_t=w_t${th.lt(ZERO) ? '-' : '+'}${S(th.abs())}w_{t-1}`;
  const intro = `MA(1)-malli $${model}$, missä $w_t$ on valkoista kohinaa (white noise), $\\mathrm{var}(w_t)=\\sigma_w^2=${fr(s2)}$.`;
  const rho1 = th.div(ONE.add(th.mul(th)));
  if (level <= 2 || (level === 3 && rng.chance(0.5))) {
    const h = level === 3 ? 2 : 1;
    const val = h === 1 ? rho1 : ZERO;
    const wr = h === 1 ? [
      fopt(th, 'Unohdit nimittäjän $1+\\theta^2$. Kerroin $\\theta$ on kovarianssi $\\gamma(1)/\\sigma_w^2$, ei korrelaatio.', 'forgot-denominator'),
      fopt(rho1.neg(), 'Etumerkki väärin: $\\rho(1)$:llä on sama merkki kuin $\\theta$:lla.', 'sign'),
      fopt(th.div(ONE.add(th)), 'Nimittäjässä pitää olla $1+\\theta^2$ eli $\\gamma(0)/\\sigma_w^2$, ei $1+\\theta$.', 'wrong-denominator'),
      fopt(th.mul(th).div(ONE.add(th.mul(th))), 'Korotit $\\theta$:n toiseen myös osoittajassa.', 'misread'),
      fopt(ZERO, 'MA(1):n ACF katkeaa vasta viiveen 1 jälkeen: $\\rho(1)\\neq0$.', 'ar-ma-mix'),
    ] : [
      fopt(rho1, 'Laskit $\\rho(1)$:n. MA(1):n ACF katkeaa viiveen 1 jälkeen: $\\rho(h)=0$, kun $h\\ge2$.', 'ar-ma-mix'),
      fopt(rho1.mul(rho1), 'Käytit AR(1)-mallin rekursiota $\\rho(2)=\\rho(1)^2$. MA(1):ssä $x_t$ ja $x_{t-2}$ eivät jaa yhteistä kohinatermiä.', 'ar-ma-mix'),
      fopt(th.mul(th), 'Käytit AR-mallin tapaista kaavaa $\\theta^h$. MA(1):n ACF on nolla viiveillä $h\\ge2$.', 'ar-ma-mix'),
      fopt(th.mul(th).div(ONE.add(th.mul(th))), 'MA(1):ssä ei ole termiä viiveellä 2, joten $\\rho(2)=0$.', 'misread'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't2', level,
      prompt: `${intro} Laske autokorrelaatio $\\rho(${h})$.`,
      choices,
      explain: `Esimerkki 3.4: $\\gamma(0)=(1+\\theta^2)\\sigma_w^2$, $\\gamma(1)=\\theta\\sigma_w^2$ ja $\\gamma(h)=0$, kun $h>1$. Siis $\\rho(1)=\\theta/(1+\\theta^2)=${fr(rho1)}$${h === 2 ? ' ja $\\rho(2)=0$' : ''}.`,
      ref: 'Esimerkki 3.4', kind: 'any',
      oracle: { type: 'rho', phi: [], theta: [th.toNumber()], h },
    });
  }
  if (level === 3 || level === 4) {
    const askG0 = level === 3 || rng.chance(0.5);
    const val = askG0 ? ONE.add(th.mul(th)).mul(s2) : th.mul(s2);
    const wr = askG0 ? [
      fopt(s2, 'Unohdit termin $\\theta^2\\sigma_w^2$, joka tulee viivästetystä kohinasta.', 'missing-term'),
      fopt(ONE.add(th).mul(s2), 'Kerroin on $1+\\theta^2$, ei $1+\\theta$: varianssit summautuvat neliöinä.', 'wrong-denominator'),
      fopt(s2.div(ONE.sub(th.mul(th))), 'Käytit AR(1):n kaavaa $\\sigma_w^2/(1-\\phi^2)$.', 'ar-ma-mix'),
      fopt(ONE.add(th.mul(th)), 'Unohdit kertoa kohinan varianssilla $\\sigma_w^2$.', 'missing-factor'),
    ] : [
      fopt(th, 'Unohdit kertoa kohinan varianssilla $\\sigma_w^2$.', 'missing-factor'),
      fopt(rho1, 'Laskit autokorrelaation $\\rho(1)$, et autokovarianssia $\\gamma(1)$.', 'acf-vs-acvf'),
      fopt(th.mul(th).mul(s2), 'Kertoimen pitää olla $\\theta$, ei $\\theta^2$: yhteinen termi on $\\theta w_{t-1}\\cdot w_{t-1}$.', 'misread'),
      fopt(ONE.add(th.mul(th)).mul(s2), 'Laskit varianssin $\\gamma(0)$, et kovarianssia viiveellä 1.', 'misread'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't2', level,
      prompt: `${intro} Laske ${askG0 ? 'varianssi $\\gamma(0)$' : 'autokovarianssi $\\gamma(1)$'}.`,
      choices,
      explain: `Esimerkki 3.4: $\\gamma(0)=(1+\\theta^2)\\sigma_w^2$ ja $\\gamma(1)=\\theta\\sigma_w^2$. Tässä tulos on $${fr(val)}$.`,
      ref: 'Esimerkki 3.4', kind: 'any',
      oracle: { type: 'gamma', phi: [], theta: [th.toNumber()], h: askG0 ? 0 : 1, s2: s2.toNumber() },
    });
  }
  // level 5: kääntyvä θ annetusta ρ(1):stä
  const t0 = rng.pick(THETAS);
  const r = t0.div(ONE.add(t0.mul(t0)));
  const wr = [
    fopt(t0.inv(), `Myös $1/\\theta=${fr(t0.inv())}$ antaa saman $\\rho(1)$:n (Esimerkki 3.5), mutta se ei ole kääntyvä, koska $|1/\\theta|>1$.`, 'invertibility'),
    fopt(r, 'Annoit autokorrelaation itse. $\\theta$ ratkaistaan yhtälöstä $\\theta/(1+\\theta^2)=\\rho(1)$.', 'misread'),
    fopt(t0.neg(), 'Etumerkki väärin: $\\theta$:lla on sama merkki kuin $\\rho(1)$:llä.', 'sign'),
    fopt(t0.inv().neg(), 'Sekä etumerkki että kääntyvyysehto väärin.', 'sign'),
  ];
  const choices = buildChoices(rng, fopt(t0), wr, 'any');
  return question({
    topic: 't2', level,
    prompt: `MA(1)-mallin $x_t=w_t+\\theta w_{t-1}$ autokorrelaatio on $\\rho(1)=${fr(r)}$. Mikä on kääntyvän (invertible) mallin parametri $\\theta$?`,
    choices,
    explain: `Yhtälöllä $\\theta/(1+\\theta^2)=${fr(r)}$ on ratkaisut $\\theta=${fr(t0)}$ ja $1/\\theta=${fr(t0.inv())}$ (Esimerkki 3.5). Kääntyvyys (Property 3.2) vaatii, että $\\theta(z)=1+\\theta z$ ei häviä, kun $|z|\\le1$, eli $|\\theta|<1$.`,
    ref: 'Esimerkki 3.5, Property 3.2', kind: 'any',
  });
});

// ============================================================
// t2: AR(1)
// ============================================================
const ar1 = withRetry((rng, level) => {
  const ph = level === 1 ? rng.pick(PHIS.filter((p) => p.gt(ZERO))) : rng.pick(PHIS);
  const s2 = F(rng.int(1, 4));
  const model = `x_t=${S(ph)}x_{t-1}+w_t`;
  const intro = `Kausaalinen AR(1)-malli $${model}$, missä $\\mathrm{var}(w_t)=\\sigma_w^2=${fr(s2)}$.`;
  if (level <= 2) {
    const h = level === 1 ? rng.int(1, 3) : rng.int(2, 4);
    const val = ph.pow(h);
    const wr = [
      fopt(ph.mul(h), `Kerroit viiveellä: $\\phi h$. Oikein on potenssi $\\phi^h$.`, 'linear-growth'),
      fopt(ph.pow(h - 1), 'Yksi potenssi liian vähän: $\\rho(h)=\\phi^h$.', 'step-off'),
      fopt(ph.abs().pow(h), 'Hukkasit etumerkin: negatiivisella $\\phi$:llä $\\rho(h)$ vaihtaa merkkiä.', 'sign'),
      fopt(ph.pow(h).div(ONE.sub(ph.mul(ph))), 'Jaoit tekijällä $1-\\phi^2$. Se kuuluu autokovarianssiin $\\gamma(h)$, ja supistuu pois korrelaatiossa.', 'acf-vs-acvf'),
      fopt(h === 1 ? ZERO : ph, 'AR(1):n ACF ei katkea: $\\rho(h)=\\phi^h\\neq0$ kaikilla $h$.', 'ar-ma-mix'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't2', level,
      prompt: `${intro} Laske $\\rho(${h})$.`,
      choices,
      explain: `Kaava (3.8): AR(1):n ACF on $\\rho(h)=\\phi^h$, kun $h\\ge0$. Siis $\\rho(${h})=(${fr(ph)})^{${h}}=${fr(val)}$.`,
      ref: 'Kaava (3.8)', kind: 'any',
      oracle: { type: 'rho', phi: [ph.toNumber()], theta: [], h },
    });
  }
  const h = level === 3 ? 0 : rng.int(1, 2);
  const g0 = s2.div(ONE.sub(ph.mul(ph)));
  const val = g0.mul(ph.pow(h));
  const wr = [
    fopt(s2.div(ONE.sub(ph)).mul(ph.pow(h)), 'Nimittäjässä pitää olla $1-\\phi^2$, ei $1-\\phi$.', 'wrong-denominator'),
    fopt(s2.mul(ph.pow(h)), 'Unohdit tekijän $1/(1-\\phi^2)$, joka tulee geometrisesta sarjasta $\\sum_j\\phi^{2j}$.', 'missing-factor'),
    fopt(s2.div(ONE.add(ph.mul(ph))).mul(ph.pow(h)), 'Nimittäjän etumerkki väärin: $\\sum_j\\phi^{2j}=1/(1-\\phi^2)$.', 'sign'),
    fopt(ph.pow(h), h === 0 ? 'Laskit $\\rho(0)=1$, et varianssia.' : 'Laskit autokorrelaation $\\rho(h)$, et autokovarianssia.', 'acf-vs-acvf'),
    fopt(s2.mul(ONE.add(ph.mul(ph))), 'Sekoitit MA(1)-mallin kaavaan $(1+\\theta^2)\\sigma_w^2$.', 'ar-ma-mix'),
  ];
  const choices = buildChoices(rng, fopt(val), wr, 'any');
  return question({
    topic: 't2', level,
    prompt: `${intro} Laske ${h === 0 ? 'varianssi $\\gamma(0)$' : `autokovarianssi $\\gamma(${h})$`}.`,
    choices,
    explain: `Kaava (3.7): $\\gamma(h)=\\sigma_w^2\\phi^h/(1-\\phi^2)$, kun $h\\ge0$. Tässä $\\gamma(${h})=${fr(s2)}\\cdot(${fr(ph)})^{${h}}/(1-${fr(ph.mul(ph))})=${fr(val)}$.`,
    ref: 'Kaava (3.7)', kind: 'any',
    oracle: { type: 'gamma', phi: [ph.toNumber()], theta: [], h, s2: s2.toNumber() },
  });
});

// ============================================================
// t2: Kausaalisuus ja kääntyvyys
// ============================================================
const ROOTS_OUT = [F(2), F(-2), F(3, 2), F(-3, 2), F(4, 3), F(-4, 3), F(5, 2), F(-5, 2), F(3), F(-3), F(5, 4), F(-5, 4)];
const ROOTS_IN = [F(1, 2), F(-1, 2), F(2, 3), F(-2, 3), F(3, 4), F(-3, 4), F(4, 5), F(-4, 5)];
const ROOTS_ON = [F(1), F(-1)];
function ar2FromRoots(z1, z2) {
  // φ(z) = (1 - z/z1)(1 - z/z2) = 1 - φ1 z - φ2 z²
  const phi1 = z1.inv().add(z2.inv());
  const phi2 = z1.mul(z2).inv().neg();
  return [phi1, phi2];
}
function arTex(coefs) {
  let s = 'x_t=';
  const parts = [];
  coefs.forEach((c, i) => {
    if (c.isZero()) return;
    const term = `${S(c.abs())}x_{t-${i + 1}}`;
    parts.push(parts.length === 0 ? (c.lt(ZERO) ? `-${term}` : term) : (c.lt(ZERO) ? `-${term}` : `+${term}`));
  });
  s += parts.join('') + '+w_t';
  return s;
}
const causalAR2 = ([p1, p2]) => p1.add(p2).lt(ONE) && p2.sub(p1).lt(ONE) && p2.abs().lt(ONE);

const armaCausal = withRetry((rng, level) => {
  if (level === 1) {
    const good = rng.pick(PHIS);
    const bad = rng.sample([F(1), F(-1), F(3, 2), F(-3, 2), F(2), F(-5, 4), F(4, 3)], 3);
    const opt = (p, ok) => ({ t: `$${arTex([p])}$`, why: ok ? '' : (p.abs().eq(ONE) ? `Juuri $z=1/\\phi=${fr(p.inv())}$ on yksikköympyrällä, joten malli ei ole kausaalinen (esim. satunnaiskävely, kun $\\phi=1$).` : `Juuri $z=1/\\phi=${fr(p.inv())}$ on yksikköympyrän sisällä, koska $|\\phi|>1$.`), tag: 'root-condition' });
    const choices = buildChoices(rng, opt(good, true), bad.map((b) => opt(b, false)), 'any');
    return question({
      topic: 't2', level,
      prompt: 'Mikä AR(1)-malleista on kausaalinen (causal)?',
      choices,
      explain: `AR(1) on kausaalinen täsmälleen silloin, kun polynomin $\\phi(z)=1-\\phi z$ juuri $1/\\phi$ on yksikköympyrän ulkopuolella eli $|\\phi|<1$ (Esimerkki 3.2, Property 3.1). Tässä $\\phi=${fr(good)}$.`,
      ref: 'Property 3.1', calcFirst: false, kind: 'any',
    });
  }
  if (level === 2) {
    const good = rng.pick(THETAS);
    const bad = rng.sample([F(1), F(-1), F(3, 2), F(-3, 2), F(2), F(-2), F(5, 4), F(-4, 3)], 3);
    const mt = (t) => `x_t=w_t${t.lt(ZERO) ? '-' : '+'}${S(t.abs())}w_{t-1}`;
    const opt = (t, ok) => ({ t: `$${mt(t)}$`, why: ok ? '' : `Polynomin $\\theta(z)=1+\\theta z$ juuri $-1/\\theta=${fr(t.inv().neg())}$ ei ole yksikköympyrän ulkopuolella, koska $|\\theta|\\ge1$.`, tag: 'root-condition' });
    const choices = buildChoices(rng, opt(good, true), bad.map((b) => opt(b, false)), 'any');
    return question({
      topic: 't2', level,
      prompt: 'Mikä MA(1)-malleista on kääntyvä (invertible)?',
      choices,
      explain: 'Property 3.2: malli on kääntyvä täsmälleen silloin, kun $\\theta(z)\\neq0$, kun $|z|\\le1$. MA(1):lle $\\theta(z)=1+\\theta z$, jonka juuri on $-1/\\theta$, joten ehto on $|\\theta|<1$.',
      ref: 'Property 3.2, Esimerkki 3.5', calcFirst: false, kind: 'any',
    });
  }
  if (level === 5) {
    // ARMA(1,1): kausaalinen ja kääntyvä
    const okP = rng.pick(PHIS), okT = rng.pick(THETAS);
    need(!okP.eq(okT.neg()), 'redundant');
    const badP = rng.pick([F(3, 2), F(-3, 2), F(5, 4), F(-2)]), badT = rng.pick([F(3, 2), F(-2), F(5, 4), F(-4, 3)]);
    const mt = (p, t) => `x_t=${S(p)}x_{t-1}+w_t${t.lt(ZERO) ? '-' : '+'}${S(t.abs())}w_{t-1}`;
    const choices = buildChoices(rng, { t: `$${mt(okP, okT)}$` }, [
      { t: `$${mt(badP, okT)}$`, why: `Kääntyvä mutta ei kausaalinen: AR-osan juuri $1/\\phi=${fr(badP.inv())}$ on yksikköympyrän sisällä.`, tag: 'causal-vs-invertible' },
      { t: `$${mt(okP, badT)}$`, why: `Kausaalinen mutta ei kääntyvä: MA-osan juuri $-1/\\theta=${fr(badT.inv().neg())}$ on yksikköympyrän sisällä.`, tag: 'causal-vs-invertible' },
      { t: `$${mt(badP, badT)}$`, why: 'Kumpikaan ehto ei täyty: $|\\phi|>1$ ja $|\\theta|>1$.', tag: 'root-condition' },
    ], 'any');
    return question({
      topic: 't2', level,
      prompt: 'Mikä ARMA(1,1)-malleista on sekä kausaalinen että kääntyvä?',
      choices,
      explain: 'Kausaalisuus (Property 3.1) koskee AR-polynomia $\\phi(z)=1-\\phi z$: $|\\phi|<1$. Kääntyvyys (Property 3.2) koskee MA-polynomia $\\theta(z)=1+\\theta z$: $|\\theta|<1$.',
      ref: 'Properties 3.1 ja 3.2', calcFirst: false, kind: 'any',
    });
  }
  // level 3–4: AR(2) juurista
  const g = [rng.pick(ROOTS_OUT), rng.pick(ROOTS_OUT)];
  const b1 = [rng.pick(ROOTS_OUT), rng.pick(ROOTS_IN)];
  const b2 = [rng.pick(ROOTS_IN), rng.pick(ROOTS_IN)];
  const b3 = [rng.pick(ROOTS_OUT), rng.pick(ROOTS_ON)];
  const C = (rs) => ar2FromRoots(rs[0], rs[1]);
  need(causalAR2(C(g)) && !causalAR2(C(b1)) && !causalAR2(C(b2)) && !causalAR2(C(b3)), 'consistency');
  need([g, b1, b2, b3].every((rs) => C(rs).every((x) => x.d <= 12n && !x.isZero())), 'nice');
  const rootTex = (rs) => `$z_1=${fr(rs[0])}$, $z_2=${fr(rs[1])}$`;
  const choices = buildChoices(rng, { t: `$${arTex(C(g))}$` }, [
    { t: `$${arTex(C(b1))}$`, why: `Polynomin $\\phi(z)$ juuret ovat ${rootTex(b1)}; toinen on yksikköympyrän sisällä. Molempien pitää olla ulkopuolella.`, tag: 'root-condition' },
    { t: `$${arTex(C(b2))}$`, why: `Juuret ${rootTex(b2)} ovat yksikköympyrän sisällä. Ehto on väärin päin: juurten pitää olla ulkopuolella.`, tag: 'root-condition' },
    { t: `$${arTex(C(b3))}$`, why: `Juuret ${rootTex(b3)}; juuri yksikköympyrällä ($|z|=1$) ei kelpaa (vrt. satunnaiskävely).`, tag: 'root-condition' },
  ], 'any');
  return question({
    topic: 't2', level,
    prompt: 'Mikä AR(2)-malleista on kausaalinen (causal)? Vihje: $\\phi(z)=1-\\phi_1z-\\phi_2z^2$.',
    choices,
    explain: `Esimerkki 3.8: AR(2) on kausaalinen, kun polynomin $\\phi(z)$ molemmat juuret ovat yksikköympyrän ulkopuolella. Yhtäpitävästi $\\phi_1+\\phi_2<1$, $\\phi_2-\\phi_1<1$ ja $|\\phi_2|<1$ (3.28). Oikean mallin juuret ovat ${rootTex(g)}.`,
    ref: 'Esimerkki 3.8, Property 3.1', calcFirst: true, kind: 'any',
  });
});

// ============================================================
// t3: Mallin tunnistus ACF/PACF:stä
// ============================================================
const MODELS = ['AR(1)', 'AR(2)', 'MA(1)', 'MA(2)', 'ARMA(1,1)'];
const acfIdentify = withRetry((rng, level) => {
  const pool = level <= 2 ? ['AR(1)', 'MA(1)'] : level <= 4 ? ['AR(1)', 'AR(2)', 'MA(1)', 'MA(2)'] : MODELS;
  const m = rng.pick(pool);
  const sgn = () => (level >= 2 && rng.chance(0.5) ? -1 : 1);
  let phi = [], theta = [];
  if (m === 'AR(1)') phi = [sgn() * rng.pick([0.6, 0.7, 0.8, 0.9])];
  if (m === 'MA(1)') theta = [sgn() * rng.pick([0.6, 0.7, 0.8, 0.9])];
  if (m === 'AR(2)') phi = rng.pick([[1.5, -0.75], [0.5, 0.4], [1.2, -0.5], [-0.5, 0.4], [0.3, 0.5], [1.0, -0.6]]);
  if (m === 'MA(2)') theta = rng.pick([[0.8, 0.6], [-0.7, 0.5], [0.5, -0.6], [1.0, 0.7], [-0.6, -0.5]]);
  if (m === 'ARMA(1,1)') { phi = [rng.pick([0.6, 0.7, 0.8])]; theta = [rng.pick([0.5, 0.6, 0.7])]; }
  const H = 12;
  const rho = armaAcf(phi, theta, H);
  const pacf = pacfFromAcf(rho, H);
  const acfVals = rho.slice(1).map(r2), pacfVals = pacf.map(r2);
  if (m === 'ARMA(1,1)') need(Math.abs(pacf[1]) > 0.12 && Math.abs(rho[3]) > 0.12, 'visible');
  const why = {
    'AR(1)': 'AR(1):n PACF katkeaa viiveen 1 jälkeen ja ACF vaimenee geometrisesti. Tässä kuvat eivät käyttäydy niin.',
    'AR(2)': 'AR(2):n PACF katkeaisi viiveen 2 jälkeen. Laske, monellako viiveellä PACF on nollasta poikkeava.',
    'MA(1)': 'MA(1):n ACF katkeaisi viiveen 1 jälkeen ja PACF vaimenisi.',
    'MA(2)': 'MA(2):n ACF katkeaisi viiveen 2 jälkeen. Laske, monellako viiveellä ACF on nollasta poikkeava.',
    'ARMA(1,1)': 'ARMA-mallissa sekä ACF että PACF vaimenevat eivätkä katkea. Tässä toinen niistä katkeaa.',
  };
  const swap = { 'AR(1)': 'MA(1)', 'MA(1)': 'AR(1)', 'AR(2)': 'MA(2)', 'MA(2)': 'AR(2)' };
  const wrongs = MODELS.filter((x) => x !== m).map((x) => ({
    t: x,
    why: x === swap[m] ? `AR ja MA sekaisin: ${m.startsWith('AR') ? 'tässä PACF katkeaa ja ACF vaimenee, mikä sopii AR-malliin' : 'tässä ACF katkeaa ja PACF vaimenee, mikä sopii MA-malliin'} (Table 3.1).` : why[x],
    tag: x === swap[m] ? 'ar-ma-mix' : 'order',
  }));
  // suositaan sekaannusta AR↔MA
  const ordered = swap[m] ? [wrongs.find((w) => w.t === swap[m]), ...wrongs.filter((w) => w.t !== swap[m])] : wrongs;
  const pickW = [ordered[0], ...rng.shuffle(ordered.slice(1)).slice(0, 2)];
  const choices = buildChoices(rng, { t: m }, pickW, 'any');
  const desc = {
    'AR(1)': `$x_t=${dec(phi[0], 1)}x_{t-1}+w_t$`,
    'AR(2)': `$x_t=${dec(phi[0], 2)}x_{t-1}${phi[1] < 0 ? '-' : '+'}${dec(Math.abs(phi[1]), 2)}x_{t-2}+w_t$`,
    'MA(1)': `$x_t=w_t${theta[0] < 0 ? '-' : '+'}${dec(Math.abs(theta[0]), 1)}w_{t-1}$`,
    'MA(2)': `$x_t=w_t${theta[0] < 0 ? '-' : '+'}${dec(Math.abs(theta[0]), 1)}w_{t-1}${theta[1] < 0 ? '-' : '+'}${dec(Math.abs(theta[1]), 1)}w_{t-2}$`,
    'ARMA(1,1)': `$x_t=${dec(phi[0], 1)}x_{t-1}+w_t+${dec(theta[0], 1)}w_{t-1}$`,
  }[m];
  const rule = m.startsWith('AR(') ? `PACF katkeaa viiveen ${m[3]} jälkeen ja ACF vaimenee` : m.startsWith('MA') ? `ACF katkeaa viiveen ${m[3]} jälkeen ja PACF vaimenee` : 'sekä ACF että PACF vaimenevat';
  return question({
    topic: 't3', level,
    prompt: 'Kuvissa on stationaarisen mallin teoreettinen autokorrelaatiofunktio (ACF) ja osittaisautokorrelaatiofunktio (PACF) viiveillä $1,\\dots,12$. Mikä malli on kyseessä?',
    choices,
    explain: `Table 3.1: AR(p):n PACF katkeaa viiveen $p$ jälkeen, MA(q):n ACF katkeaa viiveen $q$ jälkeen, ja ARMA:ssa molemmat vaimenevat. Tässä ${rule}. Malli oli ${desc}.`,
    ref: 'Table 3.1', calcFirst: false, kind: 'any',
    plot: [{ type: 'acf', values: acfVals, start: 1 }, { type: 'pacf', values: pacfVals, start: 1 }],
  });
});

// ============================================================
// t1: Otos-ACF:n luottamusrajat
// ============================================================
const NS = [[25, F(2, 5)], [36, F(1, 3)], [64, F(1, 4)], [100, F(1, 5)], [144, F(1, 6)], [400, F(1, 10)], [225, F(2, 15)]];
const sampleAcf = withRetry((rng, level) => {
  const [n, b] = rng.pick(NS);
  if (level <= 2) {
    const wr = [
      fopt(F(2, n), 'Jaoit luvulla $n$ etkä $\\sqrt n$:llä.', 'sqrt-n'),
      fopt(b.div(2), 'Käytit yhtä keskihajontaa $1/\\sqrt n$. Noin 95 %:n raja on kaksi keskihajontaa, $\\pm2/\\sqrt n$.', 'one-sd'),
      fopt(b.mul(2), 'Kerroit kahdesti: raja on $2/\\sqrt n$, ei $4/\\sqrt n$.', 'misread'),
      fopt(F(1, n), 'Raja on $2/\\sqrt n$, ei $1/n$.', 'sqrt-n'),
    ];
    const choices = buildChoices(rng, fopt(b), wr, 'any');
    return question({
      topic: 't1', level,
      prompt: `Valkoisesta kohinasta on $n=${n}$ havaintoa. Millä rajalla $\\pm c$ otosautokorrelaation $\\hat\\rho(h)$ katsotaan karkeasti merkitsevästi nollasta poikkeavaksi (noin 95 %)? Mikä on $c$?`,
      choices,
      explain: `Property 1.1: valkoiselle kohinalle $\\hat\\rho(h)$ on suurella $n$:llä likimain normaalijakautunut, keskihajonta $1/\\sqrt n$. Raja on $\\pm2/\\sqrt n=\\pm2/${Math.sqrt(n)}=\\pm${fr(b)}$.`,
      ref: 'Property 1.1', calcFirst: true, kind: 'any',
    });
  }
  // laske merkitsevät viiveet kuvasta
  const H = level === 3 ? 8 : 12;
  const B = b.toNumber();
  const vals = [];
  for (let h = 0; h < H; h++) {
    let v;
    do { v = (rng.next() * 2 - 1) * B * (rng.chance(0.3) ? 2.2 : 1.1); } while (Math.abs(Math.abs(v) - B) < 0.03 || Math.abs(Math.abs(v) - B / 2) < 0.015 || Math.abs(Math.abs(v) - 2 / n) < 0.01);
    vals.push(r2(v));
  }
  need(vals.every((v) => Math.abs(Math.abs(v) - B) > 0.02 && Math.abs(Math.abs(v) - B / 2) > 0.01), 'margin');
  const cnt = (bd) => vals.filter((v) => Math.abs(v) > bd).length;
  const val = cnt(B);
  need(val >= 1, 'some');
  const wr = [
    { v: cnt(B / 2), t: String(cnt(B / 2)), why: 'Käytit rajaa $\\pm1/\\sqrt n$ (yksi keskihajonta). Merkitsevyysraja on $\\pm2/\\sqrt n$.', tag: 'one-sd' },
    { v: cnt(2 / n), t: String(cnt(2 / n)), why: 'Käytit rajaa $\\pm2/n$. Oikea raja on $\\pm2/\\sqrt n$.', tag: 'sqrt-n' },
    { v: vals.filter((x) => x > B).length, t: String(vals.filter((x) => x > B).length), why: 'Laskit vain positiiviset ylitykset. Myös rajan $-2/\\sqrt n$ alittavat arvot ovat merkitseviä.', tag: 'misread' },
    { v: val + 1, t: String(val + 1), why: 'Laskit mukaan viiveen 0, jolla $\\hat\\rho(0)=1$ aina; sitä ei testata.', tag: 'off-by-one' },
  ];
  const choices = buildChoices(rng, { v: val, t: String(val) }, wr, 'int');
  return question({
    topic: 't1', level,
    prompt: `Jäännössarjasta on $n=${n}$ havaintoa, ja kuvassa on sen otos-ACF viiveillä $1,\\dots,${H}$. Monellako viiveellä otos-ACF poikkeaa merkitsevästi nollasta rajalla $\\pm2/\\sqrt n$?`,
    choices,
    explain: `Raja on $2/\\sqrt{${n}}=${fr(b)}\\approx${dec(B, 3)}$. Arvot, joiden itseisarvo ylittää rajan: ${vals.map((v, i) => (Math.abs(v) > B ? `viive ${i + 1} (${dec(v, 2)})` : null)).filter(Boolean).join(', ')}. Yhteensä ${val}.`,
    ref: 'Property 1.1', calcFirst: true, kind: 'int',
    plot: { type: 'acf', values: vals, start: 1 },
  });
});

// ============================================================
// t4: AR(1)-ennuste
// ============================================================
const ar1Forecast = withRetry((rng, level) => {
  const ph = rng.pick(PHIS);
  const mu = level >= 3 ? F(rng.int(1, 9) * (rng.chance(0.3) ? -1 : 1)) : ZERO;
  const xn = mu.add(F(rng.int(1, 8) * (rng.chance(0.5) ? -1 : 1)));
  const s2 = F(rng.int(1, 4));
  const mtex = mu.isZero() ? `x_t=${S(ph)}x_{t-1}+w_t` : `x_t-\\mu=${S(ph)}(x_{t-1}-\\mu)+w_t$, missä $\\mu=${fr(mu)}`;
  if (level === 4) {
    // m askeleen ennustevirheen varianssi
    const m = rng.int(2, 3);
    const val = s2.mul(fsum([...Array(m).keys()].map((j) => ph.pow(2 * j))));
    const wr = [
      fopt(s2, 'Käytit yhden askeleen ennustevirhettä $\\sigma_w^2$. Kun $m>1$, virhettä kertyy ψ-painojen neliöinä.', 'one-step'),
      fopt(s2.div(ONE.sub(ph.mul(ph))), 'Laskit prosessin varianssin $\\gamma(0)$, jota ennustevirhe lähestyy vasta, kun $m\\to\\infty$.', 'long-run-approx'),
      fopt(s2.mul(m), `Oletit ψ-painot ykkösiksi (kuten satunnaiskävelyssä): $m\\sigma_w^2$.`, 'misread'),
      fopt(s2.mul(fsum([...Array(m).keys()].map((j) => ph.pow(j)))), 'Painojen pitää olla neliöinä: $\\sum\\psi_j^2=\\sum\\phi^{2j}$.', 'missing-square'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'nonneg');
    return question({
      topic: 't4', level,
      prompt: `Kausaalinen AR(1)-malli $x_t=${S(ph)}x_{t-1}+w_t$, $\\sigma_w^2=${fr(s2)}$. Laske ${m} askeleen ennusteen keskineliövirhe $P^n_{n+${m}}$.`,
      choices,
      explain: `Kaava (3.86): $P^n_{n+m}=\\sigma_w^2\\sum_{j=0}^{m-1}\\psi_j^2$. AR(1):lle $\\psi_j=\\phi^j$, joten $P^n_{n+${m}}=${fr(s2)}\\left(${[...Array(m).keys()].map((j) => (j === 0 ? '1' : `(${fr(ph)})^{${2 * j}}`)).join('+')}\\right)=${fr(val)}$.`,
      ref: 'Kaava (3.86)', kind: 'nonneg',
    });
  }
  const m = level === 1 ? 1 : level === 5 ? null : rng.int(2, 3);
  if (m === null) {
    const wr = [
      fopt(xn, 'Naiivi ennuste: viimeinen havainto. Stationaarisen ARMA-mallin ennusteet palaavat keskiarvoon.', 'naive'),
      fopt(ZERO, 'Ennuste lähestyy prosessin keskiarvoa $\\mu$, ei nollaa.', 'forgot-mean'),
      fopt(mu.add(ph.mul(xn.sub(mu))), 'Laskit yhden askeleen ennusteen. Kaukana tulevaisuudessa $\\phi^m\\to0$.', 'one-step'),
      fopt(xn.sub(mu), 'Ennuste lähestyy keskiarvoa, ei poikkeamaa siitä.', 'misread'),
    ];
    const choices = buildChoices(rng, fopt(mu), wr, 'any');
    return question({
      topic: 't4', level,
      prompt: `Kausaalinen AR(1)-malli $${mtex}$ ja viimeinen havainto $x_n=${fr(xn)}$. Mitä ennuste $x^n_{n+m}$ lähestyy, kun $m\\to\\infty$?`,
      choices,
      explain: `Kaava (3.89): ARMA-ennusteet asettuvat nopeasti keskiarvoon, $\\tilde x_{n+m}\\to\\mu_x$. AR(1):lle $x^n_{n+m}=\\mu+\\phi^m(x_n-\\mu)\\to\\mu=${fr(mu)}$.`,
      ref: 'Esimerkki 3.22, kaava (3.89)', kind: 'any',
    });
  }
  const val = mu.add(ph.pow(m).mul(xn.sub(mu)));
  const wr = [
    fopt(mu.add(ph.mul(m).mul(xn.sub(mu))), `Kerroit $\\phi$:n askelten määrällä: $\\phi m$. Oikein on potenssi $\\phi^m$.`, 'linear-growth'),
    fopt(mu.add(ph.pow(m - 1).mul(xn.sub(mu))), 'Yksi askel liian vähän: tarvitaan $\\phi^m$.', 'step-off'),
    fopt(xn, 'Naiivi ennuste: viimeinen havainto. AR(1)-ennuste kutistuu kohti keskiarvoa tekijällä $\\phi$ joka askeleella.', 'naive'),
    !mu.isZero() && fopt(mu.add(ph.pow(m).mul(xn)), 'Unohdit vähentää keskiarvon ennen kertomista: $x^n_{n+m}=\\mu+\\phi^m(x_n-\\mu)$.', 'forgot-mean'),
    !mu.isZero() && fopt(ph.pow(m).mul(xn.sub(mu)), 'Unohdit lisätä keskiarvon $\\mu$ takaisin.', 'forgot-mean'),
    fopt(mu.add(ph.pow(m + 1).mul(xn.sub(mu))), 'Yksi askel liikaa.', 'step-off'),
    fopt(mu.add(xn.sub(mu).div(ph.pow(m))), 'Jaoit $\\phi^m$:llä. Ennuste saadaan kertomalla: $\\phi^m(x_n-\\mu)$.', 'misread'),
    fopt(mu.sub(ph.pow(m).mul(xn.sub(mu))), 'Etumerkkivirhe: ennuste on $\\mu+\\phi^m(x_n-\\mu)$.', 'sign'),
  ];
  const choices = buildChoices(rng, fopt(val), wr, 'any');
  return question({
    topic: 't4', level,
    prompt: `Kausaalinen AR(1)-malli $${mtex}$. Viimeinen havainto on $x_n=${fr(xn)}$. Laske ${m === 1 ? 'yhden askeleen' : `${m} askeleen`} ennuste $x^n_{n+${m}}$.`,
    choices,
    explain: `AR-mallin ennuste saadaan rekursiosta (Property 3.7): $x^n_{n+1}=\\mu+\\phi(x_n-\\mu)$ ja edelleen $x^n_{n+m}=\\mu+\\phi^m(x_n-\\mu)$. Tässä $${fr(mu)}+(${fr(ph)})^{${m}}\\cdot(${fr(xn.sub(mu))})=${fr(val)}$.`,
    ref: 'Property 3.7', kind: 'any',
  });
});

// ============================================================
// t5: Trendi ja differointi
// ============================================================
const differencing = withRetry((rng, level) => {
  const s2 = F(rng.int(1, 4));
  if (level === 1) {
    const xs = Array.from({ length: 5 }, () => rng.int(-5, 15));
    const t = 5;
    const val = F(xs[4] - xs[3]);
    const wr = [
      fopt(F(xs[3] - xs[4]), 'Etumerkki väärin: $\\nabla x_t=x_t-x_{t-1}$.', 'sign'),
      fopt(F(xs[4] - 2 * xs[3] + xs[2]), 'Laskit toisen differenssin $\\nabla^2x_t$.', 'order'),
      fopt(F(xs[4] - xs[2]), 'Vähensit kahden askeleen takaisen arvon: $x_t-x_{t-2}$.', 'step-off'),
      fopt(F(xs[4] + xs[3]), 'Differenssissä vähennetään, ei lasketa yhteen.', 'misread'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't5', level,
      prompt: `Havainnot ovat $x_1,\\dots,x_5=${xs.join(',\\ ')}$. Laske ensimmäinen differenssi $\\nabla x_{${t}}$.`,
      choices,
      explain: `Kaava (2.34): $\\nabla x_t=x_t-x_{t-1}=(1-B)x_t$. Siis $\\nabla x_5=${xs[4]}-(${xs[3]})=${xs[4] - xs[3]}$.`,
      ref: 'Kaavat (2.32)–(2.34)', kind: 'any',
    });
  }
  if (level === 2) {
    const b0 = rng.int(1, 9), b1 = F(rng.int(1, 6), rng.pick([1, 2]));
    const wr = [
      fopt(F(b0), 'Vakio $\\beta_0$ kumoutuu differoinnissa.', 'misread'),
      fopt(F(b0).add(b1), 'Vakio $\\beta_0$ kumoutuu: $(\\beta_0+\\beta_1t)-(\\beta_0+\\beta_1(t-1))=\\beta_1$.', 'misread'),
      fopt(ZERO, 'Differointi poistaa lineaarisen trendin vaihtelun mutta jättää kulmakertoimen vakioksi: $E(\\nabla x_t)=\\beta_1$.', 'misread'),
      fopt(b1.mul(2), 'Kerroit kahdella; ensimmäinen differenssi antaa kulmakertoimen kerran.', 'order'),
    ];
    const choices = buildChoices(rng, fopt(b1), wr, 'any');
    return question({
      topic: 't5', level,
      prompt: `Trendimalli $x_t=${b0}+${fr(b1)}\\,t+w_t$, missä $w_t$ on valkoista kohinaa. Laske $E(\\nabla x_t)$.`,
      choices,
      explain: `$\\nabla x_t=x_t-x_{t-1}=\\beta_1+w_t-w_{t-1}$, joten $E(\\nabla x_t)=\\beta_1=${fr(b1)}$.`,
      ref: 'Luku 2.3 (differointi), kaava (2.32)', kind: 'any',
    });
  }
  if (level === 3) {
    const d = F(rng.int(1, 5), rng.pick([1, 10]));
    const t = rng.int(5, 30);
    const askVar = rng.chance(0.5);
    const val = askVar ? s2 : d;
    const wr = askVar ? [
      fopt(s2.mul(t), `Laskit $x_t$:n varianssin $t\\sigma_w^2$. Differenssi $\\nabla x_t=\\delta+w_t$ on stationaarinen.`, 'level-vs-diff'),
      fopt(s2.mul(2), 'Satunnaiskävelyn differenssi on $\\delta+w_t$, ei $w_t-w_{t-1}$ (se syntyisi trendimallista).', 'trend-vs-rw'),
      fopt(ZERO, 'Differointi ei poista kohinaa: $\\nabla x_t=\\delta+w_t$.', 'misread'),
    ] : [
      fopt(d.mul(t), `Laskit $E(x_t)=\\delta t$. Differenssin odotusarvo on $\\delta$.`, 'level-vs-diff'),
      fopt(ZERO, 'Ajautuminen (drift) $\\delta$ jää differenssiin vakioksi.', 'misread'),
      fopt(d.add(s2), 'Odotusarvoon ei lisätä varianssia.', 'misread'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, askVar ? 'nonneg' : 'any');
    return question({
      topic: 't5', level,
      prompt: `Satunnaiskävely ajautumalla (random walk with drift) $x_t=${fr(d)}+x_{t-1}+w_t$, $\\sigma_w^2=${fr(s2)}$. Laske ${askVar ? '$\\mathrm{var}(\\nabla x_t)$' : '$E(\\nabla x_t)$'}.`,
      choices,
      explain: `Esimerkki 1.11: $x_t=\\delta+x_{t-1}+w_t$, joten $\\nabla x_t=\\delta+w_t$. Siis $E(\\nabla x_t)=\\delta=${fr(d)}$ ja $\\mathrm{var}(\\nabla x_t)=\\sigma_w^2=${fr(s2)}$.`,
      ref: 'Esimerkki 1.11, Luku 2.3', kind: askVar ? 'nonneg' : 'any',
    });
  }
  if (level === 4) {
    const askRho = rng.chance(0.5);
    const b1 = rng.int(1, 5);
    const val = askRho ? F(-1, 2) : s2.mul(2);
    const wr = askRho ? [
      fopt(ZERO, 'Differoitu kohina $w_t-w_{t-1}$ ei ole valkoista kohinaa: peräkkäisillä termeillä on yhteinen $w_{t-1}$.', 'overdifferencing'),
      fopt(F(1, 2), 'Etumerkki väärin: yhteinen termi $w_{t-1}$ esiintyy vastakkaisin merkein.', 'sign'),
      fopt(F(-1), 'Kovarianssi on $-\\sigma_w^2$, mutta varianssi on $2\\sigma_w^2$, joten korrelaatio on $-\\tfrac12$.', 'acf-vs-acvf'),
    ] : [
      fopt(s2, 'Unohdit, että $\\nabla w_t=w_t-w_{t-1}$ sisältää kaksi riippumatonta kohinatermiä.', 'missing-term'),
      fopt(ZERO, 'Differointi poistaa trendin, mutta kohina jää.', 'misread'),
      fopt(s2.mul(4), 'Varianssit summautuvat: $\\sigma_w^2+\\sigma_w^2=2\\sigma_w^2$, ei $(2\\sigma_w)^2$.', 'misread'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't5', level,
      prompt: `Trendimalli $x_t=3+${b1}t+w_t$, missä $w_t$ on valkoista kohinaa, $\\sigma_w^2=${fr(s2)}$. Laske differoidun sarjan $y_t=\\nabla x_t$ ${askRho ? 'autokorrelaatio $\\rho_y(1)$' : 'varianssi $\\mathrm{var}(y_t)$'}.`,
      choices,
      explain: `$y_t=\\nabla x_t=${b1}+w_t-w_{t-1}$, mikä on MA(1) parametrilla $\\theta=-1$. Siis $\\mathrm{var}(y_t)=2\\sigma_w^2$, $\\gamma_y(1)=-\\sigma_w^2$ ja $\\rho_y(1)=-\\tfrac12$ (Esimerkki 3.4 arvolla $\\theta=-1$). Trendin poisto differoimalla tuo sarjaan korrelaatiota.`,
      ref: 'Luku 2.3, Esimerkki 3.4', kind: 'any',
    });
  }
  // level 5: toinen differenssi
  const xs = Array.from({ length: 5 }, () => rng.int(-5, 20));
  const val = F(xs[4] - 2 * xs[3] + xs[2]);
  const wr = [
    fopt(F(xs[4] - xs[2]), 'Ohitit välitermin: $\\nabla^2x_t=x_t-2x_{t-1}+x_{t-2}$, ei $x_t-x_{t-2}$.', 'misread'),
    fopt(F(xs[4] - xs[3]), 'Laskit vain ensimmäisen differenssin.', 'order'),
    fopt(F(xs[4] - 2 * xs[3] - xs[2]), 'Etumerkkivirhe: $(1-B)^2=1-2B+B^2$, joten viimeinen termi on $+x_{t-2}$.', 'sign'),
    fopt(F(xs[4] - xs[3] - xs[2]), 'Laskit $x_t-x_{t-1}-x_{t-2}$; oikea kerroin on $(1-B)^2=1-2B+B^2$.', 'misread'),
  ];
  const choices = buildChoices(rng, fopt(val), wr, 'any');
  return question({
    topic: 't5', level,
    prompt: `Havainnot ovat $x_1,\\dots,x_5=${xs.join(',\\ ')}$. Laske toinen differenssi $\\nabla^2x_5$.`,
    choices,
    explain: `Määritelmä 2.5 ja kaava (2.34): $\\nabla^2x_t=(1-B)^2x_t=x_t-2x_{t-1}+x_{t-2}$. Siis $${xs[4]}-2\\cdot(${xs[3]})+(${xs[2]})=${fr(val)}$.`,
    ref: 'Määritelmät 2.4–2.5', kind: 'any',
  });
});

export const generators = [
  { id: 'ma1', topic: 't2', title: 'MA(1)', generate: ma1 },
  { id: 'ar1', topic: 't2', title: 'AR(1)', generate: ar1 },
  { id: 'arma-causal', topic: 't2', title: 'Kausaalisuus ja kääntyvyys', generate: armaCausal },
  { id: 'acf-identify', topic: 't3', title: 'Mallin tunnistus ACF/PACF', generate: acfIdentify },
  { id: 'sample-acf', topic: 't1', title: 'Otos-ACF:n rajat', generate: sampleAcf },
  { id: 'ar1-forecast', topic: 't4', title: 'AR(1)-ennuste', generate: ar1Forecast },
  { id: 'differencing', topic: 't5', title: 'Differointi', generate: differencing },
];

export const errorLabels = {
  'forgot-denominator': 'Nimittäjä unohtui',
  'wrong-denominator': 'Väärä nimittäjä',
  'sign': 'Etumerkkivirhe',
  'ar-ma-mix': 'AR ja MA sekaisin',
  'acf-vs-acvf': 'Autokorrelaatio ja autokovarianssi sekaisin',
  'missing-term': 'Termi unohtui',
  'missing-factor': 'Tekijä unohtui',
  'missing-square': 'Neliö unohtui',
  'invertibility': 'Kääntyvyysehto unohtui',
  'linear-growth': 'Kerroin potenssin sijaan',
  'step-off': 'Askelia yksi liikaa tai liian vähän',
  'root-condition': 'Juuriehto väärin',
  'causal-vs-invertible': 'Kausaalisuus ja kääntyvyys sekaisin',
  'order': 'Väärä kertaluku',
  'sqrt-n': '$\\sqrt n$ ja $n$ sekaisin',
  'one-sd': 'Yksi keskihajonta kahden sijaan',
  'off-by-one': 'Yhden virhe',
  'one-step': 'Vain yksi askel',
  'long-run-approx': 'Raja-arvo äärellisen sijaan',
  'naive': 'Naiivi ennuste',
  'forgot-mean': 'Keskiarvo unohtui',
  'level-vs-diff': 'Taso ja differenssi sekaisin',
  'trend-vs-rw': 'Trendimalli ja satunnaiskävely sekaisin',
  'overdifferencing': 'Differoidun kohinan korrelaatio unohtui',
  'misread': 'Väärä suure',
};

export default { course: 'ms-c2128', generators, errorLabels };
