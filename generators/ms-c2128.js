// MS-C2128 Prediction and Time Series Analysis – laskutehtävägeneraattorit.
// Kaavat ja merkinnät: Shumway & Stoffer, Time Series Analysis and Its Applications, 5. painos (2025).
// Viitteet (Määritelmä = Definition, Property, Esimerkki = Example, Taulukko = Table, kaavat) ovat
// 5. painoksen numeroinnin mukaisia. Luennoitsija merkitsee kohinaa ε_t, kirja w_t; tehtävissä käytetään
// tenttien tapaan ε_t:tä silloin, kun tehtävä on vanhan tentin muotoinen.
//
// Aiheet: t1 valkoinen kohina ja stationaarisuus, t2 satunnaiskulku, t3 otosestimaatit, t4 regressio ja
// esikäsittely, t5 AR(1) ja MA(1), t6 kausaalisuus ja kääntyvyys, t7 tunnistus ACF/PACF, t8 ennustaminen,
// t9 Yule–Walker ja estimointi, t10 ARIMA ja Cochrane–Orcutt, t11 kausittaiset ARMA-mallit.
import {
  F, ZERO, ONE, fsum, need, withRetry, dec, fr, buildChoices, fopt, question,
} from './common.js';

const S = (f) => f.tex('frac');
const PHIS = [F(1, 2), F(-1, 2), F(1, 3), F(-1, 3), F(2, 3), F(-2, 3), F(3, 4), F(-3, 4), F(1, 4), F(-1, 4), F(4, 5), F(-4, 5)];
const THETAS = [F(1, 2), F(-1, 2), F(1, 3), F(-1, 3), F(2, 3), F(-2, 3), F(1, 4), F(-1, 4), F(3, 4), F(-3, 4)];
// Desimaalivaihtoehto: arvo liukulukuna, teksti pyöristettynä; eroavuus näytetyn tekstin mukaan.
const dopt = (x, digits, why, tag) => ({ v: x, t: `$${dec(x, digits)}$`, k: `D${dec(x, digits)}`, why, tag });
const sgnTerm = (c, body, first = false) => {
  if (c.isZero()) return '';
  const a = c.abs();
  const coef = a.eq(ONE) ? '' : S(a);
  if (first) return `${c.lt(ZERO) ? '-' : ''}${coef}${body}`;
  return `${c.lt(ZERO) ? '-' : '+'}${coef}${body}`;
};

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
// PACF:n alaindeksi: φ_{22}, mutta φ_{12,12}
const hh = (h) => (h >= 10 ? `${h},${h}` : `${h}${h}`);

// ============================================================
// t1: Valkoinen kohina, stationaarisuus ja kovarianssien laskeminen
// ============================================================
const whiteNoise = withRetry((rng, level) => {
  if (level === 1) {
    // x_t = (-1)^t x_0, x_0 = ±a todennäköisyydellä 1/2 (tentti 2/2026, tehtävä 1)
    const a = rng.int(2, 4);
    const h = rng.int(1, 5);
    const sg = h % 2 === 0 ? ONE : ONE.neg();
    const askRho = rng.chance(0.5);
    const a2 = F(a * a);
    const val = askRho ? sg : sg.mul(a2);
    const wr = askRho ? [
      fopt(sg.neg(), 'Etumerkki väärin: $x_{t+h}x_t=(-1)^{2t+h}x_0^2$, joten merkki on $(-1)^h$.', 'sign'),
      fopt(ZERO, 'ACF ei vaimene: $x_t$ määräytyy kokonaan arvosta $x_0$, joten $|\\rho(h)|=1$ kaikilla $h$.', 'decay'),
      fopt(sg.mul(a2), 'Laskit autokovarianssin $\\gamma(h)=(-1)^ha^2$. Korrelaatiossa jaetaan varianssilla $a^2$.', 'acf-vs-acvf'),
      fopt(F(1, 2 ** h), 'Oletit, että korrelaatio vaimenee. Tässä prosessi toistaa itseään täsmälleen.', 'decay'),
    ] : [
      fopt(sg.neg().mul(a2), 'Etumerkki väärin: $(-1)^{t+h}(-1)^t=(-1)^h$.', 'sign'),
      fopt(sg, 'Laskit autokorrelaation. Autokovarianssi on $(-1)^hE(x_0^2)=(-1)^ha^2$.', 'acf-vs-acvf'),
      fopt(ZERO, 'Arvot eivät ole korreloimattomia: $x_{t+h}=(-1)^hx_t$.', 'decay'),
      fopt(sg.mul(a), 'Unohdit neliön: $E(x_0^2)=a^2$.', 'missing-square'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't1', level,
      prompt: `Satunnaismuuttuja $x_0$ saa arvot $${a}$ ja $-${a}$ kumpikin todennäköisyydellä $\\tfrac12$, ja $x_t=(-1)^tx_0$, kun $t=1,2,\\dots$ Laske ${askRho ? 'autokorrelaatio' : 'autokovarianssi'} viiveellä $h=${h}$.`,
      choices,
      explain: `$E(x_t)=(-1)^tE(x_0)=0$ ja $\\mathrm{var}(x_t)=E(x_0^2)=${a * a}$. Kovarianssi on $E(x_{t+h}x_t)=(-1)^{2t+h}E(x_0^2)=(-1)^h\\cdot${a * a}$, joten $\\gamma(${h})=${fr(sg.mul(a2))}$ ja $\\rho(${h})=${fr(sg)}$. Odotusarvo on vakio ja kovarianssi riippuu vain viiveestä, joten prosessi on heikosti stationaarinen (Määritelmä 1.7), vaikka ACF ei vaimene.`,
      ref: 'Määritelmä 1.7', kind: 'any',
    });
  }
  if (level === 2) {
    // z_t = w_t w_{t-1} (harjoitus 1.4, tentti 4/2026)
    const s2 = F(rng.int(2, 5));
    const ask = rng.pick(['var', 'g1', 'mean']);
    const s4 = s2.mul(s2);
    const val = ask === 'var' ? s4 : ZERO;
    const wr = ask === 'var' ? [
      fopt(s2, 'Varianssi on $E(w_t^2)E(w_{t-1}^2)=\\sigma_w^2\\cdot\\sigma_w^2$, ei $\\sigma_w^2$.', 'missing-square'),
      fopt(s4.mul(3), 'Käytit neljättä momenttia $E(w_t^4)=3\\sigma_w^4$. Tässä tekijät $w_t$ ja $w_{t-1}$ ovat eri aikojen, joten $E(w_t^2w_{t-1}^2)=E(w_t^2)E(w_{t-1}^2)$.', 'misread'),
      fopt(s4.mul(2), 'Kerroit kahdella. Riippumattomuuden vuoksi $E(w_t^2w_{t-1}^2)=\\sigma_w^4$.', 'misread'),
      fopt(ZERO, 'Laskit kovarianssin viiveellä 1. Varianssi on $\\sigma_w^4>0$.', 'misread'),
    ] : ask === 'g1' ? [
      fopt(s4, 'Laskit varianssin. Viiveellä 1: $E(z_{t+1}z_t)=E(w_{t+1})E(w_t^2)E(w_{t-1})=0$.', 'misread'),
      fopt(s2, 'Yhteinen tekijä $w_t$ ei tee kovarianssista nollasta poikkeavaa, koska $E(w_{t+1})=E(w_{t-1})=0$.', 'misread'),
      fopt(s4.mul(3), 'Neljättä momenttia ei tarvita: tulossa on kolme eri aikaa.', 'misread'),
      fopt(F(1, 2).mul(s4), 'Kovarianssi on täsmälleen nolla, koska $E(w_{t+1})=0$.', 'misread'),
    ] : [
      fopt(s2, 'Odotusarvo on $E(w_t)E(w_{t-1})=0$ riippumattomuuden vuoksi.', 'misread'),
      fopt(s4, 'Tämä on varianssi, ei odotusarvo.', 'misread'),
      fopt(ONE, 'Tulon odotusarvo on tekijöiden odotusarvojen tulo, $0\\cdot0=0$.', 'misread'),
    ];
    const what = ask === 'var' ? 'varianssi $\\mathrm{var}(z_t)$' : ask === 'g1' ? 'autokovarianssi $\\gamma_z(1)=\\mathrm{cov}(z_{t+1},z_t)$' : 'odotusarvo $E(z_t)$';
    const choices = buildChoices(rng, fopt(val), wr, 'nonneg');
    return question({
      topic: 't1', level,
      prompt: `Olkoon $z_t=w_tw_{t-1}$, missä $w_t\\sim N(0,\\sigma_w^2)$ ovat riippumattomia ja $\\sigma_w^2=${fr(s2)}$. Laske ${what}.`,
      choices,
      explain: `$E(z_t)=E(w_t)E(w_{t-1})=0$, $\\mathrm{var}(z_t)=E(w_t^2)E(w_{t-1}^2)=\\sigma_w^4=${fr(s4)}$ ja viiveillä $h\\ge1$ esimerkiksi $E(z_{t+1}z_t)=E(w_{t+1})E(w_t^2)E(w_{t-1})=0$. Siis $z_t$ on valkoista kohinaa (Esimerkki 1.9), mutta ei riippumatonta kohinaa: $z_t$ ja $z_{t-1}$ jakavat tekijän $w_{t-1}$.`,
      ref: 'Esimerkki 1.9, Määritelmä 1.2', kind: 'nonneg',
    });
  }
  if (level === 3 || level === 4) {
    // lineaarikombinaatio x_t = a w_t + b w_{t-1} + c w_{t-2} (Property 1.1)
    const nz = () => rng.pick([-3, -2, -1, 1, 2, 3]);
    const co = [nz(), nz(), rng.chance(0.5) ? nz() : 0].map((x) => F(x));
    const s2 = F(rng.int(1, 4));
    const g = (h) => fsum(co.map((c, j) => (j + h < co.length ? c.mul(co[j + h]) : ZERO))).mul(s2);
    const h = level === 3 ? rng.int(0, 2) : rng.int(1, 2);
    need(!g(h).isZero() || level === 3, 'nonzero');
    const model = `x_t=${sgnTerm(co[0], 'w_t', true)}${sgnTerm(co[1], 'w_{t-1}')}${sgnTerm(co[2], 'w_{t-2}')}`;
    const len = co[2].isZero() ? 2 : 3;
    if (level === 3) {
      const val = g(h);
      const wr = [
        fopt(val.div(s2), 'Unohdit kertoa kohinan varianssilla $\\sigma_w^2$.', 'missing-factor'),
        h === 0 ? fopt(fsum(co).mul(s2), 'Laskit kertoimet yhteen. Varianssissa kertoimet ovat toisessa potenssissa: $\\sum_ja_j^2\\sigma_w^2$.', 'missing-square') : fopt(g(0), 'Laskit varianssin $\\gamma(0)$.', 'misread'),
        h === 0 ? fopt(fsum(co).pow(2).mul(s2), 'Korotit summan toiseen. Ristitermit häviävät, koska eri aikojen kohinat ovat korreloimattomia.', 'missing-square') : fopt(co[0].mul(co[h]).mul(s2), 'Otit vain yhden kertoimien tulon. Laske kaikki parit, joissa kohinaindeksit osuvat yhteen.', 'missing-term'),
        h > 0 ? fopt(h < len ? co[h - 1].mul(co[h]).mul(s2).add(s2) : s2, 'Kovarianssiin tulevat vain tulot $a_ja_{j+h}\\sigma_w^2$.', 'misread') : fopt(g(1), 'Laskit kovarianssin viiveellä 1.', 'misread'),
        fopt(val.neg(), 'Etumerkki väärin.', 'sign'),
      ];
      const choices = buildChoices(rng, fopt(val), wr, 'any');
      return question({
        topic: 't1', level,
        prompt: `Olkoon $${model}$, missä $w_t$ on valkoista kohinaa, $\\sigma_w^2=${fr(s2)}$. Laske autokovarianssi $\\gamma(${h})$.`,
        choices,
        explain: `Property 1.1 (kovarianssin bilineaarisuus): $\\mathrm{cov}(x_{t+h},x_t)=\\sum_j\\sum_ka_ja_k\\,\\mathrm{cov}(w_{t+h-j},w_{t-k})$, ja vain samat indeksit antavat $\\sigma_w^2$. Siis $\\gamma(h)=\\sigma_w^2\\sum_ja_ja_{j+h}$, ja tässä $\\gamma(${h})=${fr(val)}$.`,
        ref: 'Property 1.1', kind: 'any',
        oracle: { type: 'macov', coefs: co.map((c) => c.toNumber()), h, s2: s2.toNumber() },
      });
    }
    const val = g(h).div(g(0));
    const wr = [
      fopt(g(h), 'Laskit autokovarianssin. Jaa vielä varianssilla $\\gamma(0)$.', 'acf-vs-acvf'),
      fopt(g(h).div(g(0).mul(s2)), 'Jaoit $\\sigma_w^2$:lla kahdesti. Korrelaatiossa $\\sigma_w^2$ supistuu pois.', 'misread'),
      !fsum(co).isZero() && fopt(g(h).div(fsum(co).mul(s2)), 'Nimittäjässä pitää olla $\\gamma(0)=\\sigma_w^2\\sum_ja_j^2$.', 'wrong-denominator'),
      fopt(val.neg(), 'Etumerkki väärin.', 'sign'),
      fopt(h + 1 < len ? g(h + 1).div(g(0)) : F(1, len), 'Väärä viive.', 'step-off'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't1', level,
      prompt: `Olkoon $${model}$, missä $w_t$ on valkoista kohinaa. Laske autokorrelaatio $\\rho(${h})$.`,
      choices,
      explain: `$\\gamma(h)=\\sigma_w^2\\sum_ja_ja_{j+h}$ (Property 1.1), joten $\\rho(${h})=\\gamma(${h})/\\gamma(0)=${fr(g(h).div(s2))}/${fr(g(0).div(s2))}=${fr(val)}$. Kohinan varianssi supistuu pois.`,
      ref: 'Property 1.1, Määritelmä 1.9', kind: 'any',
      oracle: { type: 'macov', coefs: co.map((c) => c.toNumber()), h, s2: 1, corr: true },
    });
  }
  // level 5: k pisteen liukuva keskiarvo (Esimerkit 1.10 ja 1.18)
  const k = rng.int(3, 6);
  const h = rng.int(1, k);
  const val = F(Math.max(0, k - h), k);
  const wr = [
    fopt(F(Math.max(0, k - h), k * k), `Laskit autokovarianssin, kun $\\sigma_w^2=1$: $\\gamma(h)=(${k}-h)/${k * k}$. Korrelaatio on $\\gamma(h)/\\gamma(0)$, ja $\\gamma(0)=1/${k}$.`, 'acf-vs-acvf'),
    fopt(F(h, k), 'Käänsit suhteen: yhteisiä kohinatermejä on $k-h$, ei $h$.', 'misread'),
    fopt(F(Math.max(0, k - h - 1), k), 'Yksi yhteinen termi liian vähän: viiveellä $h$ yhteisiä termejä on $k-h$.', 'off-by-one'),
    fopt(F(1, k), 'Korrelaatio riippuu viiveestä: se on yhteisten termien osuus $(k-h)/k$.', 'misread'),
    fopt(F(1, 2 ** h), 'Liukuvan keskiarvon ACF pienenee lineaarisesti ja katkeaa viiveen $k-1$ jälkeen, ei geometrisesti.', 'decay'),
  ];
  const choices = buildChoices(rng, fopt(val), wr, 'prob');
  return question({
    topic: 't1', level,
    prompt: `Liukuva keskiarvo $v_t=\\frac{1}{${k}}\\sum_{j=0}^{${k - 1}}w_{t-j}$, missä $w_t$ on valkoista kohinaa. Laske $\\rho_v(${h})$.`,
    choices,
    explain: `$v_{t+h}$ ja $v_t$ jakavat $\\max(${k}-h,0)$ kohinatermiä, joista kukin antaa kovarianssin $\\sigma_w^2/${k * k}$. Siis $\\gamma(h)=(${k}-h)\\sigma_w^2/${k * k}$, kun $h<${k}$, ja $\\rho(h)=(${k}-h)/${k}$. Tässä $\\rho(${h})=${fr(val)}$ (vrt. Esimerkki 1.18, jossa $k=3$).`,
    ref: 'Esimerkki 1.18', kind: 'prob',
    oracle: { type: 'macov', coefs: Array(k).fill(1 / k), h, s2: 1, corr: true },
  });
});

// ============================================================
// t2: Satunnaiskulku (kaikissa vanhoissa tenteissä)
// ============================================================
// Täydelliset neliöt: ρ(k,t)=√((t−k)/t) tarkasti, kun t=a² ja t−k=b².
const SQUARES = [[25, 16], [25, 9], [16, 9], [36, 25], [49, 36], [64, 49], [81, 64], [100, 81], [100, 64], [36, 16], [49, 25], [64, 36]];
const randomWalk = withRetry((rng, level) => {
  const s2 = F(rng.int(1, 4));
  if (level === 1) {
    const drift = rng.chance(0.5);
    const d = drift ? F(rng.int(1, 5) * (rng.chance(0.3) ? -1 : 1), rng.pick([1, 2])) : ZERO;
    const t = rng.int(4, 30);
    const askMean = drift && rng.chance(0.5);
    const val = askMean ? d.mul(t) : s2.mul(t);
    const wr = askMean ? [
      fopt(d, 'Ajautuma kertyy joka askeleella: $E(x_t)=\\delta t$.', 'linear-growth'),
      fopt(d.mul(t - 1), 'Yksi askel liian vähän: summassa on $t$ termiä $\\delta$.', 'off-by-one'),
      fopt(ZERO, 'Odotusarvo on nolla vain ilman ajautumaa.', 'forgot-mean'),
      fopt(d.mul(t).add(s2.mul(t)), 'Odotusarvoon ei lisätä varianssia.', 'misread'),
    ] : [
      fopt(s2, 'Kohinat kertyvät: $\\mathrm{var}(x_t)=\\sum_{i=1}^t\\sigma^2=t\\sigma^2$.', 'linear-growth'),
      fopt(s2.mul(t * t), 'Varianssit summautuvat, kun termit ovat korreloimattomia: $t\\sigma^2$, ei $t^2\\sigma^2$.', 'missing-square'),
      fopt(s2.mul(t - 1), 'Yksi askel liian vähän: $x_t$ on $t$ kohinatermin summa.', 'off-by-one'),
      drift ? fopt(s2.mul(t).add(d.mul(d).mul(t * t)), 'Ajautuma $\\delta t$ on vakio, joten se ei vaikuta varianssiin.', 'forgot-mean') : fopt(s2.mul(t).div(2), 'Varianssi on $t\\sigma^2$.', 'misread'),
    ];
    const model = drift ? `x_t=${fr(d)}+x_{t-1}+\\varepsilon_t` : 'x_t=x_{t-1}+\\varepsilon_t';
    const choices = buildChoices(rng, fopt(val), wr, askMean ? 'any' : 'nonneg');
    return question({
      topic: 't2', level,
      prompt: `Satunnaiskulku $${model}$ alkaa arvosta $x_0=0$, ja $\\varepsilon_t$ on valkoista kohinaa, $\\sigma^2=${fr(s2)}$. Laske ${askMean ? '$E(x_t)$' : '$\\mathrm{var}(x_t)$'}, kun $t=${t}$.`,
      choices,
      explain: `Rekursiivisella sijoituksella $x_t=${drift ? '\\delta t+' : ''}\\sum_{i=1}^t\\varepsilon_i$ (Esimerkki 1.12). Siis $E(x_t)=${drift ? '\\delta t' : '0'}$ ja $\\mathrm{var}(x_t)=t\\sigma^2$. Tässä tulos on $${fr(val)}$.`,
      ref: 'Esimerkit 1.12 ja 1.15', kind: askMean ? 'any' : 'nonneg',
    });
  }
  if (level === 2) {
    const s = rng.int(2, 12), t = s + rng.int(1, 10);
    const val = s2.mul(s);
    const wr = [
      fopt(s2.mul(t), 'Yhteisiä kohinatermejä on $\\min(s,t)$, ei $\\max(s,t)$.', 'misread'),
      fopt(s2.mul(t - s), 'Erotus $t-s$ antaa muutoksen $x_t-x_s$ varianssin, ei kovarianssia.', 'misread'),
      fopt(s2, 'Satunnaiskulun kovarianssi kasvaa ajan mukana: $\\min(s,t)\\sigma^2$.', 'stationary-thinking'),
      fopt(ZERO, 'Arvot $x_s$ ja $x_t$ jakavat termit $\\varepsilon_1,\\dots,\\varepsilon_s$.', 'misread'),
      fopt(s2.mul(s * t), 'Kovarianssissa lasketaan yhteisten termien määrä, ei tuloa $st$.', 'misread'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'nonneg');
    return question({
      topic: 't2', level,
      prompt: `Satunnaiskulku $x_t=x_{t-1}+\\varepsilon_t$, $x_0=0$, $\\mathrm{var}(\\varepsilon_t)=\\sigma^2=${fr(s2)}$. Laske $\\mathrm{cov}(x_{${s}},x_{${t}})$.`,
      choices,
      explain: `Esimerkki 1.19: $\\gamma(s,t)=\\mathrm{cov}\\big(\\sum_{j=1}^s\\varepsilon_j,\\sum_{k=1}^t\\varepsilon_k\\big)=\\min(s,t)\\sigma^2$, koska vain samat indeksit antavat $\\sigma^2$. Tässä $${s}\\cdot${fr(s2)}=${fr(val)}$.`,
      ref: 'Esimerkki 1.19', kind: 'nonneg',
      oracle: { type: 'rwcov', s, t, s2: s2.toNumber() },
    });
  }
  if (level === 3) {
    const [t, tk] = rng.pick(SQUARES);
    const k = t - tk;
    const a = Math.round(Math.sqrt(t)), b = Math.round(Math.sqrt(tk));
    const val = F(b, a);
    const wr = [
      fopt(F(tk, t), 'Unohdit neliöjuuren: $\\rho=\\frac{(t-k)\\sigma^2}{\\sqrt{t\\sigma^2}\\sqrt{(t-k)\\sigma^2}}=\\sqrt{(t-k)/t}$.', 'missing-sqrt'),
      fopt(ONE, 'Satunnaiskulku ei ole stationaarinen, ja korrelaatio riippuu sekä $t$:stä että $k$:sta.', 'stationary-thinking'),
      fopt(F(k, t), 'Laskit erotuksen osuuden $k/t$. Yhteisiä termejä on $t-k$.', 'misread'),
      fopt(F(a - b, a), 'Neliöjuuri otetaan suhteesta, ei erotuksesta.', 'misread'),
      fopt(F(tk, a * b), 'Nimittäjässä pitää olla $\\sqrt{t}\\sqrt{t-k}$.', 'wrong-denominator'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'prob');
    return question({
      topic: 't2', level,
      prompt: `Satunnaiskulku $x_t=x_{t-1}+\\varepsilon_t$, $x_0=0$. Laske autokorrelaatio $\\rho(x_t,x_{t-k})$, kun $t=${t}$ ja $k=${k}$.`,
      choices,
      explain: `$\\mathrm{cov}(x_t,x_{t-k})=(t-k)\\sigma^2$, $\\mathrm{var}(x_t)=t\\sigma^2$ ja $\\mathrm{var}(x_{t-k})=(t-k)\\sigma^2$, joten $\\rho=\\frac{(t-k)\\sigma^2}{\\sqrt{t\\sigma^2}\\sqrt{(t-k)\\sigma^2}}=\\sqrt{\\frac{t-k}{t}}=\\sqrt{\\frac{${tk}}{${t}}}=${fr(val)}$.`,
      ref: 'Esimerkit 1.19 ja 1.22', kind: 'prob',
      oracle: { type: 'rwcov', s: tk, t, s2: 1, corr: true },
    });
  }
  if (level === 4) {
    // tenttimuoto: t = 10 000, k = 100 jne.
    const [t, k] = rng.pick([[10000, 100], [10000, 50], [2500, 100], [1000, 10], [400, 4], [10000, 1000], [5000, 50], [900, 9]]);
    const val = Math.sqrt((t - k) / t);
    const wr = [
      dopt((t - k) / t, 4, 'Unohdit neliöjuuren: $\\rho=\\sqrt{(t-k)/t}$.', 'missing-sqrt'),
      dopt(Math.sqrt(k / t), 4, 'Yhteisiä termejä on $t-k$, ei $k$.', 'misread'),
      dopt(1, 4, 'Korrelaatio on lähellä ykköstä, mutta ei täsmälleen 1: se riippuu $t$:stä ja $k$:sta.', 'stationary-thinking'),
      dopt(0.95 ** k, 4, 'Käytit AR(1):n kaavaa $\\phi^k$. Satunnaiskulussa korrelaatio vaimenee hyvin hitaasti.', 'ar-rw-mix'),
      dopt(1 - k / (2 * t) - 0.01, 4, 'Laske suoraan $\\sqrt{(t-k)/t}$.', 'misread'),
    ];
    const choices = buildChoices(rng, dopt(val, 4), wr, 'prob');
    return question({
      topic: 't2', level,
      prompt: `Satunnaiskulku $x_t=x_{t-1}+\\varepsilon_t$ on alkanut arvosta $x_0=0$. Laske $k$:s autokorrelaatio $\\rho(k,t)$, kun $t=${t}$ ja $k=${k}$ (neljän desimaalin tarkkuudella).`,
      choices,
      explain: `$\\rho(k,t)=\\frac{\\mathrm{cov}(x_t,x_{t-k})}{\\sqrt{\\mathrm{var}(x_t)}\\sqrt{\\mathrm{var}(x_{t-k})}}=\\frac{(t-k)\\sigma^2}{\\sqrt{t\\sigma^2(t-k)\\sigma^2}}=\\sqrt{\\frac{t-k}{t}}=\\sqrt{\\frac{${t - k}}{${t}}}\\approx${dec(val, 4)}$. Korrelaatio on lähellä ykköstä vielä kaukaisillakin viiveillä: satunnaiskulun ACF vaimenee hyvin hitaasti, mikä on epästationaarisuuden tunnusmerkki.`,
      ref: 'Esimerkit 1.19 ja 1.22', kind: 'prob',
      oracle: { type: 'rwcov', s: t - k, t, s2: 1, corr: true },
    });
  }
  // level 5: ajautuma ei vaikuta kovarianssiin; muutoksen varianssi
  const d = F(rng.int(1, 4), rng.pick([1, 2]));
  const t = rng.int(3, 12), h = rng.int(1, 6);
  const askDiff = rng.chance(0.5);
  const val = askDiff ? s2.mul(h) : s2.mul(t);
  const wr = askDiff ? [
    fopt(s2.mul(t + h), 'Laskit $x_{t+h}$:n varianssin. Erotus $x_{t+h}-x_t=\\sum_{i=t+1}^{t+h}\\varepsilon_i$ sisältää vain $h$ termiä.', 'level-vs-diff'),
    fopt(s2.mul(2 * t + h), 'Laskit varianssit yhteen unohtaen kovarianssin: $\\mathrm{var}(A-B)=\\mathrm{var}A+\\mathrm{var}B-2\\mathrm{cov}(A,B)$.', 'missing-term'),
    fopt(s2.mul(h).add(d.mul(d).mul(h * h)), 'Ajautuma $\\delta h$ on vakio eikä vaikuta varianssiin.', 'forgot-mean'),
    fopt(s2, 'Erotukseen kertyy $h$ kohinatermiä.', 'misread'),
  ] : [
    fopt(s2.mul(t + h), 'Kovarianssi on $\\min(t,t+h)\\sigma^2=t\\sigma^2$.', 'misread'),
    fopt(s2.mul(t).add(d.mul(d).mul(t * (t + h))), 'Laskit $E(x_tx_{t+h})$, et kovarianssia. Ajautuma $\\delta t$ on vakio ja häviää kovarianssista.', 'forgot-mean'),
    fopt(s2.mul(h), 'Laskit muutoksen $x_{t+h}-x_t$ varianssin.', 'level-vs-diff'),
    fopt(ZERO, 'Arvot jakavat termit $\\varepsilon_1,\\dots,\\varepsilon_t$.', 'misread'),
  ];
  const choices = buildChoices(rng, fopt(val), wr, 'nonneg');
  return question({
    topic: 't2', level,
    prompt: `Satunnaiskulku ajautumalla $x_t=${fr(d)}+x_{t-1}+\\varepsilon_t$, $x_0=0$, $\\sigma^2=${fr(s2)}$. Laske ${askDiff ? `$\\mathrm{var}(x_{t+${h}}-x_t)$` : `$\\mathrm{cov}(x_{${t}},x_{${t + h}})$`}.`,
    choices,
    explain: askDiff
      ? `$x_{t+h}-x_t=\\delta h+\\sum_{i=t+1}^{t+h}\\varepsilon_i$, joten varianssi on $h\\sigma^2=${fr(val)}$. Muutokset ovat stationaarisia, vaikka taso ei ole.`
      : `$x_t=\\delta t+\\sum_{i=1}^t\\varepsilon_i$. Deterministinen ajautuma $\\delta t$ ei vaikuta kovarianssiin, joten $\\mathrm{cov}(x_t,x_{t+h})=\\min(t,t+h)\\sigma^2=${fr(val)}$ (Esimerkki 1.19).`,
    ref: 'Esimerkit 1.12 ja 1.19', kind: 'nonneg',
  });
});

// ============================================================
// t3: Otos-ACF:n luottamusrajat (Property 1.2)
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
      topic: 't3', level,
      prompt: `Valkoisesta kohinasta on $n=${n}$ havaintoa. Millä rajalla $\\pm c$ otosautokorrelaation $\\hat\\rho(h)$ katsotaan karkeasti merkitsevästi nollasta poikkeavaksi (noin 95 %)? Mikä on $c$?`,
      choices,
      explain: `Property 1.2: valkoiselle kohinalle $\\hat\\rho(h)$ on suurella $n$:llä likimain normaalijakautunut, keskihajonta $1/\\sqrt n$. Raja on $\\pm2/\\sqrt n=\\pm2/${Math.sqrt(n)}=\\pm${fr(b)}$.`,
      ref: 'Property 1.2', calcFirst: true, kind: 'any',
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
    topic: 't3', level,
    prompt: `Jäännössarjasta on $n=${n}$ havaintoa, ja kuvassa on sen otos-ACF viiveillä $1,\\dots,${H}$. Monellako viiveellä otos-ACF poikkeaa merkitsevästi nollasta rajalla $\\pm2/\\sqrt n$?`,
    choices,
    explain: `Raja on $2/\\sqrt{${n}}=${fr(b)}\\approx${dec(B, 3)}$. Arvot, joiden itseisarvo ylittää rajan: ${vals.map((v, i) => (Math.abs(v) > B ? `viive ${i + 1} (${dec(v, 2)})` : null)).filter(Boolean).join(', ')}. Yhteensä ${val}.`,
    ref: 'Property 1.2', calcFirst: true, kind: 'int',
    plot: { type: 'acf', values: vals, start: 1 },
  });
});

// ============================================================
// t4: Regressio (projektiomatriisit, regressorien muunnos) ja differointi
// ============================================================
const ols = withRetry((rng, level) => {
  if (level === 1) {
    const n = rng.int(8, 60), k = rng.int(2, 6);
    const askM = rng.chance(0.5);
    const val = askM ? n - k : k;
    const o = (v, why, tag) => ({ v, t: String(v), why, tag });
    const wr = [
      o(askM ? k : n - k, askM ? 'Tämä on projektiomatriisin $P$ jälki. Jäännösmatriisin $M=I-P$ jälki on $n-k$.' : 'Tämä on jäännösmatriisin $M=I-P$ jälki. Matriisin $P$ jälki on sarakkeiden määrä $k$.', 'misread'),
      o(n, 'Identiteettimatriisin jälki on $n$, mutta $P$ ja $M$ jakavat sen: $\\mathrm{tr}\\,P+\\mathrm{tr}\\,M=n$.', 'misread'),
      o(askM ? n - k - 1 : k - 1, 'Vakiosarake on yksi $X$:n $k$:sta sarakkeesta, eikä sitä vähennetä erikseen.', 'off-by-one'),
      o(askM ? n + k : k + 1, 'Idempotentin matriisin jälki on sen aste.', 'misread'),
    ];
    const choices = buildChoices(rng, { v: val, t: String(val) }, wr, 'int');
    return question({
      topic: 't4', level,
      prompt: `Regressiomallissa $y=X\\beta+u$ on $n=${n}$ havaintoa ja $X$:ssä $k=${k}$ saraketta (täysi sarakeaste, ensimmäinen sarake ykkösiä). Mikä on ${askM ? "jäännösmatriisin $M=I-X(X'X)^{-1}X'$" : "projektiomatriisin $P=X(X'X)^{-1}X'$"} jälki?`,
      choices,
      explain: `$P$ ja $M=I-P$ ovat symmetrisiä ja idempotentteja, joten niiden jälki on niiden aste. $\\mathrm{tr}\\,P=\\mathrm{tr}\\big((X'X)^{-1}X'X\\big)=\\mathrm{tr}\\,I_k=k$ ja $\\mathrm{tr}\\,M=n-k$. Tässä vastaus on ${val}.`,
      ref: 'Luku 2.1', calcFirst: false, kind: 'int',
    });
  }
  if (level === 2 || level === 3) {
    // regressorin muunnos x* = a + b x  ⇔  X* = XA, A = [[1, a], [0, b]]
    const b0 = F(rng.int(-6, 9)), b1 = F(rng.int(1, 6) * (rng.chance(0.3) ? -1 : 1), rng.pick([1, 2]));
    const a = level === 2 ? ZERO : F(rng.int(1, 6) * (rng.chance(0.4) ? -1 : 1));
    const b = F(rng.pick([2, 3, 4, 5, 10, 1]), rng.pick([1, 1, 2]));
    need(!b.eq(ONE) || !a.isZero(), 'nontrivial');
    const askSlope = level === 2 || rng.chance(0.4);
    const s1 = b1.div(b), s0 = b0.sub(a.mul(b1).div(b));
    const val = askSlope ? s1 : s0;
    const wr = askSlope ? [
      fopt(b1.mul(b), 'Kerroit $b$:llä. Kun regressori kerrotaan $b$:llä, kertoimen pitää jakautua $b$:llä, jotta sovite pysyy samana.', 'inverse'),
      fopt(b1, 'Kerroin muuttuu, kun regressorin mittayksikkö muuttuu: $\\beta^*=A^{-1}\\beta$.', 'misread'),
      fopt(b1.div(b.mul(b)), 'Jaoit $b^2$:lla. Lineaarisessa muunnoksessa kerroin jaetaan kerran.', 'misread'),
      fopt(b1.sub(a).add(ONE), 'Siirto $a$ ei vaikuta kulmakertoimeen.', 'misread'),
    ] : [
      fopt(b0, 'Vakio muuttuu, kun regressoria siirretään: $\\beta_0^*=\\beta_0-a\\beta_1/b$.', 'misread'),
      fopt(b0.sub(a.mul(b1)), 'Unohdit jakaa $b$:llä: uusi kulmakerroin on $\\beta_1/b$.', 'missing-factor'),
      fopt(b0.add(a.mul(b1).div(b)), 'Etumerkki väärin: $\\beta_0+\\beta_1x=\\beta_0^*+\\beta_1^*(a+bx)$ antaa $\\beta_0^*=\\beta_0-a\\beta_1^*$.', 'sign'),
      fopt(b0.sub(a.mul(b1).mul(b)), 'Kerroit $b$:llä jakamisen sijaan.', 'inverse'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    const tr = a.isZero() ? `x_t^*=${fr(b)}\\,x_t` : `x_t^*=${fr(a)}+${fr(b)}\\,x_t`;
    return question({
      topic: 't4', level,
      prompt: `Regressiomallin $y_t=\\beta_0+\\beta_1x_t+u_t$ PNS-estimaatit ovat $\\hat\\beta_0=${fr(b0)}$ ja $\\hat\\beta_1=${fr(b1)}$. Regressori muunnetaan: $${tr}$ (eli $X^*=XA$). Mikä on muunnetun mallin ${askSlope ? 'kulmakerroin $\\hat\\beta_1^*$' : 'vakio $\\hat\\beta_0^*$'}?`,
      choices,
      explain: `Muunnetun mallin PNS-estimaatti on $\\hat\\beta^*=(A'X'XA)^{-1}A'X'y=A^{-1}\\hat\\beta$, ja sovitteet ovat samat (tentti 12/2024, tehtävä 1). Koska $\\beta_0+\\beta_1x=\\beta_0^*+\\beta_1^*(a+bx)$, saadaan $\\beta_1^*=\\beta_1/b=${fr(s1)}$ ja $\\beta_0^*=\\beta_0-a\\beta_1/b=${fr(s0)}$.`,
      ref: 'Luku 2.1', kind: 'any',
    });
  }
  if (level === 4) {
    // pieni aineisto, PNS tarkasti
    const n = 4;
    const xs = rng.sample([0, 1, 2, 3, 4, 5, 6], n).sort((p, q) => p - q);
    const ys = xs.map(() => rng.int(-4, 10));
    const xb = F(xs.reduce((p, q) => p + q, 0), n), yb = F(ys.reduce((p, q) => p + q, 0), n);
    const Sxx = fsum(xs.map((x) => F(x).sub(xb).pow(2)));
    const Sxy = fsum(xs.map((x, i) => F(x).sub(xb).mul(F(ys[i]).sub(yb))));
    const Syy = fsum(ys.map((y) => F(y).sub(yb).pow(2)));
    need(!Sxy.isZero() && !Syy.isZero(), 'nonzero');
    const b1 = Sxy.div(Sxx), b0 = yb.sub(b1.mul(xb));
    need(b1.d <= 20n && b0.d <= 20n, 'nice');
    const askSlope = rng.chance(0.6);
    const val = askSlope ? b1 : b0;
    const sxy0 = F(xs.reduce((s, x, i) => s + x * ys[i], 0)), sxx0 = F(xs.reduce((s, x) => s + x * x, 0));
    const wr = askSlope ? [
      fopt(sxy0.div(sxx0), 'Unohdit keskistää: $\\sum x_ty_t/\\sum x_t^2$ on origon kautta kulkevan suoran kulmakerroin.', 'centering'),
      fopt(Sxx.div(Sxy), 'Suhde väärin päin: $\\hat\\beta_1=S_{xy}/S_{xx}$.', 'inverse'),
      fopt(Sxy.div(Syy), 'Jaoit $S_{yy}$:llä. Tämä olisi $x$:n regressio $y$:n suhteen.', 'misread'),
      fopt(Sxy.div(n), 'Laskit otoskovarianssin, et kulmakerrointa.', 'misread'),
    ] : [
      fopt(yb, 'Unohdit vähentää $\\hat\\beta_1\\bar x$.', 'missing-term'),
      fopt(yb.add(b1.mul(xb)), 'Etumerkki väärin: $\\hat\\beta_0=\\bar y-\\hat\\beta_1\\bar x$.', 'sign'),
      fopt(yb.sub(sxy0.div(sxx0).mul(xb)), 'Käytit keskistämätöntä kulmakerrointa $\\sum x_ty_t/\\sum x_t^2$.', 'centering'),
      fopt(xb.sub(b1.mul(yb)), 'Vaihdoit $x$:n ja $y$:n paikat.', 'misread'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't4', level,
      prompt: `Aineisto: $x=(${xs.join(',')})$ ja $y=(${ys.join(',')})$. Laske PNS-regressiosuoran $y=\\beta_0+\\beta_1x$ ${askSlope ? 'kulmakerroin $\\hat\\beta_1$' : 'vakio $\\hat\\beta_0$'}.`,
      choices,
      explain: `$\\bar x=${fr(xb)}$, $\\bar y=${fr(yb)}$, $S_{xx}=\\sum(x_t-\\bar x)^2=${fr(Sxx)}$ ja $S_{xy}=\\sum(x_t-\\bar x)(y_t-\\bar y)=${fr(Sxy)}$. Siis $\\hat\\beta_1=S_{xy}/S_{xx}=${fr(b1)}$ ja $\\hat\\beta_0=\\bar y-\\hat\\beta_1\\bar x=${fr(b0)}$. Matriisimuodossa $\\hat\\beta=(X'X)^{-1}X'y$.`,
      ref: 'Luku 2.1', kind: 'any',
      oracle: { type: 'ols', xs, ys, ask: askSlope ? 1 : 0 },
    });
  }
  // level 5: sovitteet eivät muutu regressorien epäsingulaarisessa muunnoksessa
  const b0 = F(rng.int(-5, 8)), b1 = F(rng.int(1, 5) * (rng.chance(0.3) ? -1 : 1), rng.pick([1, 2]));
  const a = F(rng.int(1, 5)), b = F(rng.pick([2, 3, 4, 10]));
  const x = rng.int(1, 9);
  const yhat = b0.add(b1.mul(x));
  const xs = a.add(b.mul(x));
  const wr = [
    fopt(b0.add(b1.mul(xs)), 'Käytit vanhoja kertoimia muunnettuun regressoriin. Kertoimet muuttuvat ($\\beta^*=A^{-1}\\beta$), ja sovite pysyy samana.', 'misread'),
    fopt(yhat.div(b), "Sovite ei muutu: $X^*\\hat\\beta^*=XAA^{-1}\\hat\\beta=X\\hat\\beta$.", 'misread'),
    fopt(yhat.mul(b), "Sovite ei skaalaudu: projektiomatriisi $P^*=XA(A'X'XA)^{-1}A'X'=P$.", 'misread'),
    fopt(b0.sub(a.mul(b1).div(b)), 'Laskit muunnetun mallin vakion, et sovitetta.', 'misread'),
  ];
  const choices = buildChoices(rng, fopt(yhat), wr, 'any');
  return question({
    topic: 't4', level,
    prompt: `Mallin $y_t=\\beta_0+\\beta_1x_t+u_t$ PNS-estimaatit ovat $\\hat\\beta_0=${fr(b0)}$, $\\hat\\beta_1=${fr(b1)}$. Regressori muunnetaan muotoon $x_t^*=${fr(a)}+${fr(b)}x_t$, ja malli estimoidaan uudelleen. Mikä on muunnetun mallin sovite havainnolle, jossa $x_t=${x}$?`,
    choices,
    explain: `Projektiomatriisi ei muutu: $P^*=XA(A'X'XA)^{-1}A'X'=XAA^{-1}(X'X)^{-1}(A')^{-1}A'X'=P$. Siksi sovitteet $Py$ ja jäännökset $My$ ovat samat (tentti 12/2024, tehtävä 1a). Sovite on $${fr(b0)}+${fr(b1)}\\cdot${x}=${fr(yhat)}$.`,
    ref: 'Luku 2.1', kind: 'any',
  });
});

const differencing = withRetry((rng, level) => {
  const s2 = F(rng.int(1, 4));
  if (level === 1) {
    const xs = Array.from({ length: 5 }, () => rng.int(-5, 15));
    const val = F(xs[4] - xs[3]);
    const wr = [
      fopt(F(xs[3] - xs[4]), 'Etumerkki väärin: $\\nabla x_t=x_t-x_{t-1}$.', 'sign'),
      fopt(F(xs[4] - 2 * xs[3] + xs[2]), 'Laskit toisen differenssin $\\nabla^2x_t$.', 'order'),
      fopt(F(xs[4] - xs[2]), 'Vähensit kahden askeleen takaisen arvon: $x_t-x_{t-2}$.', 'step-off'),
      fopt(F(xs[4] + xs[3]), 'Differenssissä vähennetään, ei lasketa yhteen.', 'misread'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't4', level,
      prompt: `Havainnot ovat $x_1,\\dots,x_5=${xs.join(',\\ ')}$. Laske ensimmäinen differenssi $\\nabla x_5$.`,
      choices,
      explain: `Määritelmät 2.4–2.5: $\\nabla x_t=x_t-x_{t-1}=(1-B)x_t$. Siis $\\nabla x_5=${xs[4]}-(${xs[3]})=${xs[4] - xs[3]}$.`,
      ref: 'Määritelmät 2.4 ja 2.5', kind: 'any',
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
      topic: 't4', level,
      prompt: `Trendimalli $x_t=${b0}+${fr(b1)}\\,t+w_t$, missä $w_t$ on valkoista kohinaa. Laske $E(\\nabla x_t)$.`,
      choices,
      explain: `$\\nabla x_t=x_t-x_{t-1}=\\beta_1+w_t-w_{t-1}$, joten $E(\\nabla x_t)=\\beta_1=${fr(b1)}$ (Esimerkki 2.6).`,
      ref: 'Esimerkki 2.6', kind: 'any',
    });
  }
  if (level === 3) {
    const d = F(rng.int(1, 5), rng.pick([1, 10]));
    const t = rng.int(5, 30);
    const askVar = rng.chance(0.5);
    const val = askVar ? s2 : d;
    const wr = askVar ? [
      fopt(s2.mul(t), `Laskit $x_t$:n varianssin $t\\sigma_w^2$. Differenssi $\\nabla x_t=\\delta+w_t$ on stationaarinen.`, 'level-vs-diff'),
      fopt(s2.mul(2), 'Satunnaiskulun differenssi on $\\delta+w_t$, ei $w_t-w_{t-1}$ (se syntyisi trendimallista).', 'trend-vs-rw'),
      fopt(ZERO, 'Differointi ei poista kohinaa: $\\nabla x_t=\\delta+w_t$.', 'misread'),
    ] : [
      fopt(d.mul(t), `Laskit $E(x_t)=\\delta t$. Differenssin odotusarvo on $\\delta$.`, 'level-vs-diff'),
      fopt(ZERO, 'Ajautuma (drift) $\\delta$ jää differenssiin vakioksi.', 'misread'),
      fopt(d.add(s2), 'Odotusarvoon ei lisätä varianssia.', 'misread'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, askVar ? 'nonneg' : 'any');
    return question({
      topic: 't4', level,
      prompt: `Satunnaiskulku ajautumalla (random walk with drift) $x_t=${fr(d)}+x_{t-1}+w_t$, $\\sigma_w^2=${fr(s2)}$. Laske ${askVar ? '$\\mathrm{var}(\\nabla x_t)$' : '$E(\\nabla x_t)$'}.`,
      choices,
      explain: `Esimerkki 1.12: $x_t=\\delta+x_{t-1}+w_t$, joten $\\nabla x_t=\\delta+w_t$. Siis $E(\\nabla x_t)=\\delta=${fr(d)}$ ja $\\mathrm{var}(\\nabla x_t)=\\sigma_w^2=${fr(s2)}$.`,
      ref: 'Esimerkki 1.12, Luku 2.2', kind: askVar ? 'nonneg' : 'any',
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
      topic: 't4', level,
      prompt: `Trendimalli $x_t=3+${b1}t+w_t$, missä $w_t$ on valkoista kohinaa, $\\sigma_w^2=${fr(s2)}$. Laske differoidun sarjan $y_t=\\nabla x_t$ ${askRho ? 'autokorrelaatio $\\rho_y(1)$' : 'varianssi $\\mathrm{var}(y_t)$'}.`,
      choices,
      explain: `$y_t=\\nabla x_t=${b1}+w_t-w_{t-1}$, mikä on MA(1) parametrilla $\\theta=-1$. Siis $\\mathrm{var}(y_t)=2\\sigma_w^2$, $\\gamma_y(1)=-\\sigma_w^2$ ja $\\rho_y(1)=-\\tfrac12$ (Esimerkki 3.5 arvolla $\\theta=-1$). Trendin poisto differoimalla tuo sarjaan korrelaatiota.`,
      ref: 'Esimerkki 2.6, Esimerkki 3.5', kind: 'any',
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
    topic: 't4', level,
    prompt: `Havainnot ovat $x_1,\\dots,x_5=${xs.join(',\\ ')}$. Laske toinen differenssi $\\nabla^2x_5$.`,
    choices,
    explain: `Määritelmä 2.5: $\\nabla^2x_t=(1-B)^2x_t=x_t-2x_{t-1}+x_{t-2}$. Siis $${xs[4]}-2\\cdot(${xs[3]})+(${xs[2]})=${fr(val)}$.`,
    ref: 'Määritelmät 2.4 ja 2.5', kind: 'any',
  });
});

// ============================================================
// t5: AR(1)
// ============================================================
const ar1 = withRetry((rng, level) => {
  const ph = level === 1 ? rng.pick(PHIS.filter((p) => p.gt(ZERO))) : rng.pick(PHIS);
  const s2 = F(rng.int(1, 4));
  const model = `x_t=${S(ph)}x_{t-1}+\\varepsilon_t`;
  const intro = `Stationaarinen AR(1)-prosessi $${model}$, missä $\\varepsilon_t$ on valkoista kohinaa, $\\sigma^2=${fr(s2)}$.`;
  if (level === 1 || (level === 2 && rng.chance(0.5))) {
    const h = level === 1 ? rng.int(1, 3) : rng.int(2, 4);
    const val = ph.pow(h);
    const wr = [
      fopt(ph.mul(h), `Kerroit viiveellä: $\\phi h$. Oikein on potenssi $\\phi^h$.`, 'linear-growth'),
      fopt(ph.pow(h - 1), 'Yksi potenssi liian vähän: $\\rho(h)=\\phi^h$.', 'step-off'),
      fopt(ph.abs().pow(h), 'Hukkasit etumerkin: negatiivisella $\\phi$:llä $\\rho(h)$ vaihtaa merkkiä.', 'sign'),
      fopt(ph.pow(h).div(ONE.sub(ph.mul(ph))), 'Jaoit tekijällä $1-\\phi^2$. Se kuuluu autokovarianssiin $\\gamma(h)$ ja supistuu pois korrelaatiossa.', 'acf-vs-acvf'),
      fopt(h === 1 ? ZERO : ph, 'AR(1):n ACF ei katkea: $\\rho(h)=\\phi^h\\neq0$ kaikilla $h$.', 'ar-ma-mix'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't5', level,
      prompt: `${intro} Laske $\\rho(${h})$.`,
      choices,
      explain: `Esimerkki 3.1: AR(1):n ACF on $\\rho(h)=\\phi^h$, kun $h\\ge0$ (kaava 3.10). Siis $\\rho(${h})=(${fr(ph)})^{${h}}=${fr(val)}$.`,
      ref: 'Esimerkki 3.1', kind: 'any',
      oracle: { type: 'rho', phi: [ph.toNumber()], theta: [], h },
    });
  }
  if (level === 2) {
    // MA(∞)-esityksen kerroin
    const j = rng.int(2, 5);
    const val = ph.pow(j);
    const wr = [
      fopt(ph.mul(j), 'Rekursiivisessa sijoituksessa kerroin kertautuu: $\\phi\\cdot\\phi\\cdots\\phi=\\phi^j$.', 'linear-growth'),
      fopt(ph.pow(j + 1), 'Yksi potenssi liikaa: termin $\\varepsilon_{t-j}$ kerroin on $\\phi^j$.', 'step-off'),
      fopt(ph.pow(j).div(ONE.sub(ph.mul(ph))), 'Tekijä $1/(1-\\phi^2)$ tulee vasta varianssiin.', 'misread'),
      fopt(ph.neg().pow(j), 'Etumerkki: AR(1):ssä $x_t=\\phi x_{t-1}+\\varepsilon_t$, joten kertoimet ovat $\\phi^j$, eivät $(-\\phi)^j$.', 'sign'),
      fopt(ph.pow(j - 1), 'Yksi potenssi liian vähän.', 'step-off'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't5', level,
      prompt: `${intro} Kirjoitetaan $x_t=\\sum_{i=0}^\\infty\\psi_i\\varepsilon_{t-i}$. Mikä on termin $\\varepsilon_{t-${j}}$ kerroin $\\psi_{${j}}$?`,
      choices,
      explain: `Sijoittamalla rekursiivisesti $x_t=\\phi x_{t-1}+\\varepsilon_t=\\phi^2x_{t-2}+\\phi\\varepsilon_{t-1}+\\varepsilon_t=\\dots=\\sum_{i=0}^{k-1}\\phi^i\\varepsilon_{t-i}+\\phi^kx_{t-k}$. Kun $|\\phi|<1$, viimeinen termi häviää, ja $x_t=\\sum_{i\\ge0}\\phi^i\\varepsilon_{t-i}$ (kaava 3.7). Siis $\\psi_{${j}}=(${fr(ph)})^{${j}}=${fr(val)}$.`,
      ref: 'Esimerkki 3.1', kind: 'any',
    });
  }
  if (level === 3 || level === 4) {
    const h = level === 3 ? 0 : rng.int(1, 2);
    const g0 = s2.div(ONE.sub(ph.mul(ph)));
    const val = g0.mul(ph.pow(h));
    const wr = [
      fopt(s2.div(ONE.sub(ph)).mul(ph.pow(h)), 'Nimittäjässä pitää olla $1-\\phi^2$, ei $1-\\phi$: varianssissa kertoimet ovat neliöinä, $\\sum_i\\phi^{2i}$.', 'wrong-denominator'),
      fopt(s2.mul(ph.pow(h)), 'Unohdit tekijän $1/(1-\\phi^2)$, joka tulee geometrisesta sarjasta $\\sum_i\\phi^{2i}$.', 'missing-factor'),
      fopt(s2.div(ONE.add(ph.mul(ph))).mul(ph.pow(h)), 'Nimittäjän etumerkki väärin: $\\sum_i\\phi^{2i}=1/(1-\\phi^2)$.', 'sign'),
      fopt(ph.pow(h), h === 0 ? 'Laskit $\\rho(0)=1$, et varianssia.' : 'Laskit autokorrelaation $\\rho(h)$, et autokovarianssia.', 'acf-vs-acvf'),
      fopt(s2.mul(ONE.add(ph.mul(ph))), 'Sekoitit MA(1)-mallin kaavaan $(1+\\theta^2)\\sigma^2$.', 'ar-ma-mix'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't5', level,
      prompt: `${intro} Laske ${h === 0 ? 'varianssi $\\gamma(0)$' : `autokovarianssi $\\gamma(${h})$`}.`,
      choices,
      explain: `MA(∞)-esityksestä $\\gamma(h)=\\sigma^2\\sum_{i\\ge0}\\phi^i\\phi^{i+h}=\\sigma^2\\phi^h/(1-\\phi^2)$, kun $h\\ge0$ (Esimerkki 3.1). Tässä $\\gamma(${h})=${fr(s2)}\\cdot(${fr(ph)})^{${h}}/(1-${fr(ph.mul(ph))})=${fr(val)}$. Varianssi on pienimmillään, kun $\\phi=0$, ja kasvaa rajatta, kun $|\\phi|\\to1$.`,
      ref: 'Esimerkki 3.1', kind: 'any',
      oracle: { type: 'gamma', phi: [ph.toNumber()], theta: [], h, s2: s2.toNumber() },
    });
  }
  // level 5: tenttimuoto ρ_100, kun φ = 0,95
  const [p, k] = rng.pick([[0.95, 100], [0.95, 50], [0.9, 20], [0.9, 50], [0.99, 100], [0.8, 10], [0.95, 20], [0.99, 50]]);
  const val = p ** k;
  const wr = [
    dopt(Math.sqrt((10000 - k) / 10000), 4, 'Käytit satunnaiskulun kaavaa $\\sqrt{(t-k)/t}$. Stationaarisen AR(1):n ACF on $\\phi^k$.', 'ar-rw-mix'),
    dopt(p ** (k - 1), 4, 'Yksi potenssi liian vähän: $\\rho_k=\\phi^k$.', 'step-off'),
    dopt(p ** k / (1 - p * p), 4, 'Laskit autokovarianssin, kun $\\sigma^2=1$. Korrelaatiossa tekijä $1/(1-\\phi^2)$ supistuu.', 'acf-vs-acvf'),
    dopt(Math.max(0, 1 - k * (1 - p)), 4, 'Lineaarinen arvio $1-k(1-\\phi)$ ei kelpaa: korrelaatio vaimenee geometrisesti.', 'linear-growth'),
    dopt(0, 4, 'AR(1):n ACF ei katkea, vaikka se vaimenee: $\\phi^k>0$.', 'ar-ma-mix'),
  ];
  const choices = buildChoices(rng, dopt(val, 4), wr, 'prob');
  return question({
    topic: 't5', level,
    prompt: `Nollakeskiarvoinen AR(1)-prosessi $x_t=\\phi_1x_{t-1}+\\varepsilon_t$, $|\\phi_1|<1$. Olkoon $\\phi_1=${dec(p, 2)}$. Laske $\\rho_{${k}}$ (neljän desimaalin tarkkuudella).`,
    choices,
    explain: `Kertomalla yhtälö puolittain $x_{t-k}$:lla ja ottamalla odotusarvot saadaan $\\gamma(k)=\\phi_1\\gamma(k-1)$, joten $\\rho_k=\\phi_1^k$. Tässä $\\rho_{${k}}=${dec(p, 2)}^{${k}}\\approx${dec(val, 4)}$. Kaukaisen menneisyyden kohinan vaikutus $\\phi_1^j\\varepsilon_{t-j}$ vaimenee geometrisesti; mitä lähempänä $|\\phi_1|$ on ykköstä, sitä hitaammin (tentti 12/2024, tehtävä 2c).`,
    ref: 'Esimerkki 3.1', kind: 'prob',
    oracle: { type: 'rho', phi: [p], theta: [], h: k },
  });
});

// ============================================================
// t5: MA(1)
// ============================================================
const ma1 = withRetry((rng, level) => {
  const th = level === 1 ? rng.pick(THETAS.filter((t) => t.gt(ZERO))) : rng.pick(THETAS);
  const s2 = F(rng.int(1, 4));
  const model = `x_t=\\varepsilon_t${th.lt(ZERO) ? '-' : '+'}${S(th.abs())}\\varepsilon_{t-1}`;
  const intro = `MA(1)-prosessi $${model}$, missä $\\varepsilon_t$ on valkoista kohinaa, $\\sigma^2=${fr(s2)}$.`;
  const rho1 = th.div(ONE.add(th.mul(th)));
  if (level <= 2) {
    const h = level === 2 && rng.chance(0.4) ? 2 : 1;
    const val = h === 1 ? rho1 : ZERO;
    const wr = h === 1 ? [
      fopt(th, 'Unohdit nimittäjän $1+\\theta^2$. Kerroin $\\theta$ on $\\gamma(1)/\\sigma^2$, ei korrelaatio.', 'forgot-denominator'),
      fopt(rho1.neg(), 'Etumerkki väärin: $\\rho(1)$:llä on sama merkki kuin $\\theta$:lla.', 'sign'),
      fopt(th.div(ONE.add(th)), 'Nimittäjässä pitää olla $1+\\theta^2$ eli $\\gamma(0)/\\sigma^2$, ei $1+\\theta$.', 'wrong-denominator'),
      fopt(th.mul(th).div(ONE.add(th.mul(th))), 'Korotit $\\theta$:n toiseen myös osoittajassa.', 'misread'),
      fopt(ZERO, 'MA(1):n ACF katkeaa vasta viiveen 1 jälkeen: $\\rho(1)\\neq0$.', 'ar-ma-mix'),
    ] : [
      fopt(rho1, 'Laskit $\\rho(1)$:n. MA(1):n ACF katkeaa viiveen 1 jälkeen: $\\rho(h)=0$, kun $h\\ge2$.', 'ar-ma-mix'),
      fopt(rho1.mul(rho1), 'Käytit AR(1):n rekursiota $\\rho(2)=\\rho(1)^2$. MA(1):ssä $x_t$ ja $x_{t-2}$ eivät jaa yhteistä kohinatermiä.', 'ar-ma-mix'),
      fopt(th.mul(th), 'Käytit AR-mallin tapaista kaavaa $\\theta^h$. MA(1):n ACF on nolla viiveillä $h\\ge2$.', 'ar-ma-mix'),
      fopt(th.mul(th).div(ONE.add(th.mul(th))), 'MA(1):ssä ei ole termiä viiveellä 2, joten $\\rho(2)=0$.', 'misread'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't5', level,
      prompt: `${intro} Laske autokorrelaatio $\\rho(${h})$.`,
      choices,
      explain: `Esimerkki 3.5: $\\gamma(0)=(1+\\theta^2)\\sigma^2$, $\\gamma(1)=\\theta\\sigma^2$ ja $\\gamma(h)=0$, kun $h>1$. Siis $\\rho(1)=\\theta/(1+\\theta^2)=${fr(rho1)}$${h === 2 ? ' ja $\\rho(2)=0$' : ''}. Prosessi on heikosti stationaarinen kaikilla $\\theta$:n arvoilla.`,
      ref: 'Esimerkki 3.5', kind: 'any',
      oracle: { type: 'rho', phi: [], theta: [th.toNumber()], h },
    });
  }
  if (level === 3) {
    if (rng.chance(0.5)) {
      // θ* = 1/θ antaa saman ACF:n
      const ts = th.inv();
      const val = ts.div(ONE.add(ts.mul(ts)));
      const wr = [
        fopt(ts, 'Unohdit nimittäjän $1+\\theta^{*2}$.', 'forgot-denominator'),
        fopt(val.inv(), 'Käänsit suhteen. $\\rho(1)$ on aina välillä $[-\\tfrac12,\\tfrac12]$.', 'inverse'),
        fopt(val.neg(), 'Etumerkki säilyy: $1/\\theta$:lla on sama merkki kuin $\\theta$:lla.', 'sign'),
        fopt(ts.div(ONE.add(ts)), 'Nimittäjässä on $1+\\theta^{*2}$.', 'wrong-denominator'),
      ];
      const choices = buildChoices(rng, fopt(val), wr, 'any');
      return question({
        topic: 't5', level,
        prompt: `MA(1)-prosessit $x_t=\\varepsilon_t+\\theta\\varepsilon_{t-1}$ ja $x_t^*=\\varepsilon_t+\\theta^*\\varepsilon_{t-1}$, missä $\\theta=${fr(th)}$ ja $\\theta^*=1/\\theta=${fr(ts)}$. Laske $\\rho_{x^*}(1)$.`,
        choices,
        explain: `$\\rho_{x^*}(1)=\\frac{1/\\theta}{1+1/\\theta^2}=\\frac{\\theta}{\\theta^2+1}=\\rho_x(1)=${fr(val)}$. Prosesseilla on sama ACF (Esimerkki 3.6), mutta vain se, jolla $|\\theta|<1$, on kääntyvä.`,
        ref: 'Esimerkki 3.6', kind: 'any',
        oracle: { type: 'rho', phi: [], theta: [ts.toNumber()], h: 1 },
      });
    }
    const askG0 = rng.chance(0.5);
    const val = askG0 ? ONE.add(th.mul(th)).mul(s2) : th.mul(s2);
    const wr = askG0 ? [
      fopt(s2, 'Unohdit termin $\\theta^2\\sigma^2$, joka tulee viivästetystä kohinasta.', 'missing-term'),
      fopt(ONE.add(th).mul(s2), 'Kerroin on $1+\\theta^2$, ei $1+\\theta$: varianssit summautuvat neliöinä.', 'wrong-denominator'),
      fopt(s2.div(ONE.sub(th.mul(th))), 'Käytit AR(1):n kaavaa $\\sigma^2/(1-\\phi^2)$.', 'ar-ma-mix'),
      fopt(ONE.add(th.mul(th)), 'Unohdit kertoa kohinan varianssilla $\\sigma^2$.', 'missing-factor'),
    ] : [
      fopt(th, 'Unohdit kertoa kohinan varianssilla $\\sigma^2$.', 'missing-factor'),
      fopt(rho1, 'Laskit autokorrelaation $\\rho(1)$, et autokovarianssia $\\gamma(1)$.', 'acf-vs-acvf'),
      fopt(th.mul(th).mul(s2), 'Kertoimen pitää olla $\\theta$, ei $\\theta^2$: yhteinen termi on $\\theta\\varepsilon_{t-1}\\cdot\\varepsilon_{t-1}$.', 'misread'),
      fopt(ONE.add(th.mul(th)).mul(s2), 'Laskit varianssin $\\gamma(0)$, et kovarianssia viiveellä 1.', 'misread'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't5', level,
      prompt: `${intro} Laske ${askG0 ? 'varianssi $\\gamma(0)$' : 'autokovarianssi $\\gamma(1)$'}.`,
      choices,
      explain: `$\\gamma(0)=E(\\varepsilon_t+\\theta\\varepsilon_{t-1})^2=(1+\\theta^2)\\sigma^2$ ja $\\gamma(1)=E\\big((\\varepsilon_{t+1}+\\theta\\varepsilon_t)(\\varepsilon_t+\\theta\\varepsilon_{t-1})\\big)=\\theta\\sigma^2$ (Esimerkki 3.5). Tässä tulos on $${fr(val)}$.`,
      ref: 'Esimerkki 3.5', kind: 'any',
      oracle: { type: 'gamma', phi: [], theta: [th.toNumber()], h: askG0 ? 0 : 1, s2: s2.toNumber() },
    });
  }
  if (level === 4) {
    // AR(∞)-esitys: x_t = θx_{t-1} − θ²x_{t-2} + θ³x_{t-3} − … + ε_t
    const t0 = rng.pick(THETAS);
    const j = rng.int(2, 4);
    const val = t0.pow(j).mul(j % 2 === 1 ? ONE : ONE.neg());
    const wr = [
      fopt(t0.pow(j), 'Etumerkit vuorottelevat: $\\varepsilon_t=x_t-\\theta x_{t-1}+\\theta^2x_{t-2}-\\dots$, joten $x_{t-j}$:n kerroin on $(-1)^{j+1}\\theta^j$.', 'sign'),
      fopt(t0.neg().pow(j), 'Tämä on kerroin esityksessä $\\varepsilon_t=\\sum_j(-\\theta)^jx_{t-j}$. Kun $x_t$ ratkaistaan, merkki vaihtuu.', 'sign'),
      fopt(t0.mul(j), 'Kertoimet ovat potensseja $\\theta^j$, eivät monikertoja.', 'linear-growth'),
      fopt(t0.pow(j + 1), 'Yksi potenssi liikaa.', 'step-off'),
      fopt(t0.pow(j - 1), 'Yksi potenssi liian vähän.', 'step-off'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    const mt = `x_t=\\varepsilon_t${t0.lt(ZERO) ? '-' : '+'}${S(t0.abs())}\\varepsilon_{t-1}`;
    return question({
      topic: 't5', level,
      prompt: `Kääntyvä MA(1)-prosessi $${mt}$ kirjoitetaan AR(∞)-muodossa $x_t=\\sum_{j=1}^\\infty c_jx_{t-j}+\\varepsilon_t$. Mikä on kerroin $c_{${j}}$?`,
      choices,
      explain: `Kääntämällä $\\varepsilon_t=x_t-\\theta\\varepsilon_{t-1}=x_t-\\theta x_{t-1}+\\theta^2\\varepsilon_{t-2}=\\dots=\\sum_{j\\ge0}(-\\theta)^jx_{t-j}$, joka suppenee, kun $|\\theta|<1$ (Määritelmä 3.8, Esimerkki 3.6). Siis $x_t=\\theta x_{t-1}-\\theta^2x_{t-2}+\\theta^3x_{t-3}-\\dots+\\varepsilon_t$ ja $c_j=(-1)^{j+1}\\theta^j$. Tässä $c_{${j}}=${fr(val)}$. Kaukaisten havaintojen paino vaimenee, mikä on intuitiivista; ei-kääntyvällä mallilla ($|\\theta|>1$) painot kasvaisivat rajatta.`,
      ref: 'Määritelmä 3.8, Esimerkki 3.6', kind: 'any',
    });
  }
  // level 5: kääntyvä θ annetusta ρ(1):stä
  const t0 = rng.pick(THETAS);
  const r = t0.div(ONE.add(t0.mul(t0)));
  const wr = [
    fopt(t0.inv(), `Myös $1/\\theta=${fr(t0.inv())}$ antaa saman $\\rho(1)$:n (Esimerkki 3.6), mutta se ei ole kääntyvä, koska $|1/\\theta|>1$.`, 'invertibility'),
    fopt(r, 'Annoit autokorrelaation itse. $\\theta$ ratkaistaan yhtälöstä $\\theta/(1+\\theta^2)=\\rho(1)$.', 'misread'),
    fopt(t0.neg(), 'Etumerkki väärin: $\\theta$:lla on sama merkki kuin $\\rho(1)$:llä.', 'sign'),
    fopt(t0.inv().neg(), 'Sekä etumerkki että kääntyvyysehto väärin.', 'sign'),
  ];
  const choices = buildChoices(rng, fopt(t0), wr, 'any');
  return question({
    topic: 't5', level,
    prompt: `MA(1)-mallin $x_t=\\varepsilon_t+\\theta\\varepsilon_{t-1}$ autokorrelaatio on $\\rho(1)=${fr(r)}$. Mikä on kääntyvän (invertible) mallin parametri $\\theta$?`,
    choices,
    explain: `Yhtälöllä $\\theta/(1+\\theta^2)=${fr(r)}$ on ratkaisut $\\theta=${fr(t0)}$ ja $1/\\theta=${fr(t0.inv())}$ (Esimerkki 3.6). Kääntyvyys (Property 3.2) vaatii, että $\\theta(z)=1+\\theta z$ ei häviä, kun $|z|\\le1$, eli $|\\theta|<1$.`,
    ref: 'Esimerkki 3.6, Property 3.2', kind: 'any',
  });
});

// ============================================================
// t6: Kausaalisuus ja kääntyvyys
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
function arTex(coefs, noise = 'w_t') {
  let s = 'x_t=';
  const parts = [];
  coefs.forEach((c, i) => {
    if (c.isZero()) return;
    const term = `${S(c.abs())}x_{t-${i + 1}}`;
    parts.push(parts.length === 0 ? (c.lt(ZERO) ? `-${term}` : term) : (c.lt(ZERO) ? `-${term}` : `+${term}`));
  });
  s += parts.join('') + '+' + noise;
  return s;
}
const causalAR2 = ([p1, p2]) => p1.add(p2).lt(ONE) && p2.sub(p1).lt(ONE) && p2.abs().lt(ONE);

const armaCausal = withRetry((rng, level) => {
  if (level === 1) {
    const good = rng.pick(PHIS);
    const bad = rng.sample([F(1), F(-1), F(3, 2), F(-3, 2), F(2), F(-5, 4), F(4, 3)], 3);
    const opt = (p, ok) => ({ t: `$${arTex([p])}$`, why: ok ? '' : (p.abs().eq(ONE) ? `Juuri $z=1/\\phi=${fr(p.inv())}$ on yksikköympyrällä, joten malli ei ole kausaalinen (esim. satunnaiskulku, kun $\\phi=1$).` : `Juuri $z=1/\\phi=${fr(p.inv())}$ on yksikköympyrän sisällä, koska $|\\phi|>1$.`), tag: 'root-condition' });
    const choices = buildChoices(rng, opt(good, true), bad.map((b) => opt(b, false)), 'any');
    return question({
      topic: 't6', level,
      prompt: 'Mikä AR(1)-malleista on kausaalinen (causal)?',
      choices,
      explain: `AR(1) on kausaalinen täsmälleen silloin, kun polynomin $\\phi(z)=1-\\phi z$ juuri $1/\\phi$ on yksikköympyrän ulkopuolella eli $|\\phi|<1$ (Esimerkki 3.3, Property 3.1). Tässä $\\phi=${fr(good)}$.`,
      ref: 'Esimerkki 3.3, Property 3.1', calcFirst: false, kind: 'any',
    });
  }
  if (level === 2) {
    const good = rng.pick(THETAS);
    const bad = rng.sample([F(1), F(-1), F(3, 2), F(-3, 2), F(2), F(-2), F(5, 4), F(-4, 3)], 3);
    const mt = (t) => `x_t=w_t${t.lt(ZERO) ? '-' : '+'}${S(t.abs())}w_{t-1}`;
    const opt = (t, ok) => ({ t: `$${mt(t)}$`, why: ok ? '' : `Polynomin $\\theta(z)=1+\\theta z$ juuri $-1/\\theta=${fr(t.inv().neg())}$ ei ole yksikköympyrän ulkopuolella, koska $|\\theta|\\ge1$.`, tag: 'root-condition' });
    const choices = buildChoices(rng, opt(good, true), bad.map((b) => opt(b, false)), 'any');
    return question({
      topic: 't6', level,
      prompt: 'Mikä MA(1)-malleista on kääntyvä (invertible)?',
      choices,
      explain: 'Property 3.2: malli on kääntyvä täsmälleen silloin, kun $\\theta(z)\\neq0$, kun $|z|\\le1$. MA(1):lle $\\theta(z)=1+\\theta z$, jonka juuri on $-1/\\theta$, joten ehto on $|\\theta|<1$.',
      ref: 'Property 3.2, Esimerkki 3.6', calcFirst: false, kind: 'any',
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
      topic: 't6', level,
      prompt: 'Mikä ARMA(1,1)-malleista on sekä kausaalinen että kääntyvä?',
      choices,
      explain: 'Kausaalisuus (Property 3.1) koskee AR-polynomia $\\phi(z)=1-\\phi z$: $|\\phi|<1$. Kääntyvyys (Property 3.2) koskee MA-polynomia $\\theta(z)=1+\\theta z$: $|\\theta|<1$.',
      ref: 'Property 3.1, Property 3.2', calcFirst: false, kind: 'any',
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
    { t: `$${arTex(C(b3))}$`, why: `Juuret ${rootTex(b3)}; juuri yksikköympyrällä ($|z|=1$) ei kelpaa (vrt. satunnaiskulku).`, tag: 'root-condition' },
  ], 'any');
  return question({
    topic: 't6', level,
    prompt: 'Mikä AR(2)-malleista on kausaalinen (causal)? Vihje: $\\phi(z)=1-\\phi_1z-\\phi_2z^2$.',
    choices,
    explain: `Esimerkki 3.9: AR(2) on kausaalinen, kun polynomin $\\phi(z)$ molemmat juuret ovat yksikköympyrän ulkopuolella. Yhtäpitävästi $\\phi_1+\\phi_2<1$, $\\phi_2-\\phi_1<1$ ja $|\\phi_2|<1$ (kaava 3.28). Oikean mallin juuret ovat ${rootTex(g)}.`,
    ref: 'Esimerkki 3.9, Property 3.1', calcFirst: true, kind: 'any',
  });
});

// AR(2): kertoimet käänteisjuurista, kausaalisuusehdot ja ACF (tentti 2/2026, harjoitus 3.3)
const U_IN = [F(1, 2), F(-1, 2), F(1, 3), F(-1, 3), F(2, 3), F(-2, 3), F(1, 4), F(-1, 4), F(3, 4), F(-3, 4), F(1, 5), F(2, 5), F(-2, 5)];
const ar2 = withRetry((rng, level) => {
  if (level === 1) {
    const [u1, u2] = rng.sample(U_IN, 2);
    const askP1 = rng.chance(0.5);
    const p1 = u1.add(u2), p2 = u1.mul(u2).neg();
    need(!p1.isZero(), 'p1');
    const val = askP1 ? p1 : p2;
    const wr = askP1 ? [
      fopt(p1.neg(), 'Etumerkki: $(1-u_1z)(1-u_2z)=1-(u_1+u_2)z+u_1u_2z^2$, joten $\\phi_1=u_1+u_2$.', 'sign'),
      fopt(u1.inv().add(u2.inv()), 'Käytit juuria $1/u_i$ käänteisjuurten $u_i$ sijaan.', 'inverse'),
      fopt(u1.mul(u2), 'Tämä on $-\\phi_2$. Kerroin $\\phi_1$ on käänteisjuurten summa.', 'misread'),
      fopt(p2, 'Laskit $\\phi_2$:n.', 'misread'),
    ] : [
      fopt(u1.mul(u2), 'Etumerkki: $\\phi(z)=1-\\phi_1z-\\phi_2z^2$, ja $z^2$:n kerroin on $u_1u_2$, joten $\\phi_2=-u_1u_2$.', 'sign'),
      fopt(u1.mul(u2).inv().neg(), 'Käytit juuria $1/u_i$ käänteisjuurten sijaan.', 'inverse'),
      fopt(p1, 'Laskit $\\phi_1$:n.', 'misread'),
      fopt(u1.add(u2).neg(), 'Kerroin $\\phi_2$ on käänteisjuurten tulo vastakkaisella merkillä.', 'misread'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't6', level,
      prompt: `AR(2)-prosessin polynomi on $\\phi(z)=1-\\phi_1z-\\phi_2z^2=(1-u_1z)(1-u_2z)$, missä $u_1=${fr(u1)}$ ja $u_2=${fr(u2)}$ (juuret ovat $u_1^{-1}$ ja $u_2^{-1}$). Laske $\\phi_${askP1 ? 1 : 2}$.`,
      choices,
      explain: `Kertomalla auki $(1-u_1z)(1-u_2z)=1-(u_1+u_2)z+u_1u_2z^2$. Vertaamalla kertoimia $\\phi_1=u_1+u_2=${fr(p1)}$ ja $\\phi_2=-u_1u_2=${fr(p2)}$ (tentti 2/2026, tehtävä 3a).`,
      ref: 'Esimerkki 3.9', kind: 'any',
    });
  }
  if (level === 2) {
    // mikä kolmesta ehdosta rikkoutuu
    const conds = ['$\\phi_1+\\phi_2<1$', '$\\phi_2-\\phi_1<1$', '$|\\phi_2|<1$'];
    const bad = rng.int(0, 2);
    let p1 = null, p2 = null;
    for (let i = 0; i < 400; i++) {
      const c1 = F(rng.int(-16, 16), 8), c2 = F(rng.int(-12, 12), 8);
      const ok = [c1.add(c2).lt(ONE), c2.sub(c1).lt(ONE), c2.abs().lt(ONE)];
      if (ok.filter((x) => !x).length === 1 && !ok[bad] && !c1.isZero() && !c2.isZero()) { p1 = c1; p2 = c2; break; }
    }
    need(p1, 'found');
    const choices = buildChoices(rng, { t: conds[bad] }, [
      ...conds.filter((_, i) => i !== bad).map((c) => ({ t: c, why: `Tämä ehto täyttyy: sijoita $\\phi_1=${fr(p1)}$ ja $\\phi_2=${fr(p2)}$.`, tag: 'root-condition' })),
      { t: 'Kaikki ehdot täyttyvät, joten malli on kausaalinen.', why: 'Yksi ehdoista rikkoutuu, joten ainakin yksi juuri on yksikköympyrällä tai sen sisällä.', tag: 'root-condition' },
    ], 'any');
    return question({
      topic: 't6', level,
      prompt: `AR(2)-malli $${arTex([p1, p2])}$. Mikä kausaalisuuden ehdoista ei täyty?`,
      choices,
      explain: `Kausaalisuus (Esimerkki 3.9, kaava 3.28): $\\phi_1+\\phi_2<1$, $\\phi_2-\\phi_1<1$ ja $|\\phi_2|<1$. Tässä $\\phi_1+\\phi_2=${fr(p1.add(p2))}$, $\\phi_2-\\phi_1=${fr(p2.sub(p1))}$ ja $|\\phi_2|=${fr(p2.abs())}$, joten ehto ${conds[bad]} rikkoutuu ja malli ei ole kausaalinen.`,
      ref: 'Esimerkki 3.9', calcFirst: true, kind: 'any',
    });
  }
  if (level === 3) {
    // kausaalinen malli ehdoista
    const pick = (want) => {
      for (let i = 0; i < 400; i++) {
        const p = [F(rng.int(-14, 14), rng.pick([4, 5, 10])), F(rng.int(-9, 9), rng.pick([4, 5, 10]))];
        if (p[0].isZero() || p[1].isZero()) continue;
        if (causalAR2(p) === want) return p;
      }
      need(false, 'pick');
      return null;
    };
    const g = pick(true);
    const bads = [pick(false), pick(false), pick(false)];
    const why = (p) => {
      const fails = [];
      if (!p[0].add(p[1]).lt(ONE)) fails.push(`$\\phi_1+\\phi_2=${fr(p[0].add(p[1]))}\\ge1$`);
      if (!p[1].sub(p[0]).lt(ONE)) fails.push(`$\\phi_2-\\phi_1=${fr(p[1].sub(p[0]))}\\ge1$`);
      if (!p[1].abs().lt(ONE)) fails.push(`$|\\phi_2|=${fr(p[1].abs())}\\ge1$`);
      return `Ehto rikkoutuu: ${fails.join(', ')}.`;
    };
    const choices = buildChoices(rng, { t: `$${arTex(g)}$` }, bads.map((p) => ({ t: `$${arTex(p)}$`, why: why(p), tag: 'root-condition' })), 'any');
    return question({
      topic: 't6', level,
      prompt: 'Mikä AR(2)-malleista on kausaalinen? Käytä ehtoja $\\phi_1+\\phi_2<1$, $\\phi_2-\\phi_1<1$ ja $|\\phi_2|<1$.',
      choices,
      explain: `Esimerkki 3.9: AR(2) on kausaalinen täsmälleen silloin, kun kaikki kolme ehtoa täyttyvät (kolmio $\\phi_1,\\phi_2$-tasossa). Oikeassa mallissa $\\phi_1=${fr(g[0])}$ ja $\\phi_2=${fr(g[1])}$.`,
      ref: 'Esimerkki 3.9', calcFirst: true, kind: 'any',
    });
  }
  // level 4–5: kausaalisen AR(2):n ACF Yule–Walker-yhtälöistä
  let p = null;
  for (let i = 0; i < 400; i++) {
    const c = [F(rng.int(-6, 6), rng.pick([4, 5, 6])), F(rng.int(-4, 4), rng.pick([4, 5, 6]))];
    if (!c[0].isZero() && !c[1].isZero() && causalAR2(c)) { p = c; break; }
  }
  need(p, 'p');
  const r1 = p[0].div(ONE.sub(p[1]));
  const r2v = p[0].mul(r1).add(p[1]);
  need(r1.d <= 40n && r2v.d <= 60n, 'nice');
  const h = level === 4 ? 1 : 2;
  const val = h === 1 ? r1 : r2v;
  const wr = h === 1 ? [
    fopt(p[0], 'AR(2):ssa $\\rho(1)\\neq\\phi_1$: Yule–Walker antaa $\\rho(1)=\\phi_1+\\phi_2\\rho(1)$.', 'ar-order'),
    fopt(p[0].div(ONE.add(p[1])), 'Etumerkki: $\\rho(1)(1-\\phi_2)=\\phi_1$.', 'sign'),
    fopt(p[0].div(ONE.sub(p[1].mul(p[1]))), 'Nimittäjä on $1-\\phi_2$, ei $1-\\phi_2^2$.', 'wrong-denominator'),
    fopt(p[0].add(p[1]), 'Laskit $\\phi_1+\\phi_2$; ratkaise $\\rho(1)$ yhtälöstä $\\rho(1)=\\phi_1+\\phi_2\\rho(1)$.', 'misread'),
  ] : [
    fopt(r1.mul(r1), 'AR(1):n kaava $\\rho(2)=\\rho(1)^2$ ei päde AR(2):lle.', 'ar-order'),
    fopt(p[1], 'PACF:n arvo $\\phi_{22}=\\phi_2$ ei ole sama kuin ACF $\\rho(2)$.', 'acf-pacf-mix'),
    fopt(p[0].mul(r1).sub(p[1]), 'Etumerkki: $\\rho(2)=\\phi_1\\rho(1)+\\phi_2\\rho(0)$.', 'sign'),
    fopt(p[0].mul(p[0]).add(p[1]), 'Käytit $\\rho(1)=\\phi_1$. AR(2):ssa $\\rho(1)=\\phi_1/(1-\\phi_2)$.', 'ar-order'),
  ];
  const choices = buildChoices(rng, fopt(val), wr, 'any');
  return question({
    topic: 't6', level,
    prompt: `Kausaalinen AR(2)-malli $${arTex(p)}$. Laske $\\rho(${h})$.`,
    choices,
    explain: `Yule–Walker-yhtälöt (Esimerkki 3.10): $\\rho(h)=\\phi_1\\rho(h-1)+\\phi_2\\rho(h-2)$, kun $h\\ge1$, ja $\\rho(-1)=\\rho(1)$. Arvolla $h=1$: $\\rho(1)=\\phi_1+\\phi_2\\rho(1)$, joten $\\rho(1)=\\phi_1/(1-\\phi_2)=${fr(r1)}$. Arvolla $h=2$: $\\rho(2)=\\phi_1\\rho(1)+\\phi_2=${fr(r2v)}$.`,
    ref: 'Esimerkki 3.10', kind: 'any',
    oracle: { type: 'rho', phi: p.map((x) => x.toNumber()), theta: [], h },
  });
});

// ============================================================
// t7: Mallin tunnistus ACF/PACF:stä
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
  const pacfV = pacfFromAcf(rho, H);
  const acfVals = rho.slice(1).map(r2), pacfVals = pacfV.map(r2);
  if (m === 'ARMA(1,1)') need(Math.abs(pacfV[1]) > 0.12 && Math.abs(rho[3]) > 0.12, 'visible');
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
    why: x === swap[m] ? `AR ja MA sekaisin: ${m.startsWith('AR') ? 'tässä PACF katkeaa ja ACF vaimenee, mikä sopii AR-malliin' : 'tässä ACF katkeaa ja PACF vaimenee, mikä sopii MA-malliin'} (Taulukko 3.1).` : why[x],
    tag: x === swap[m] ? 'ar-ma-mix' : 'order',
  }));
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
    topic: 't7', level,
    prompt: 'Kuvissa on stationaarisen mallin teoreettinen autokorrelaatiofunktio (ACF) ja osittaisautokorrelaatiofunktio (PACF) viiveillä $1,\\dots,12$. Mikä malli on kyseessä?',
    choices,
    explain: `Taulukko 3.1: AR(p):n PACF katkeaa viiveen $p$ jälkeen, MA(q):n ACF katkeaa viiveen $q$ jälkeen, ja ARMA:ssa molemmat vaimenevat. Tässä ${rule}. Malli oli ${desc}.`,
    ref: 'Taulukko 3.1', calcFirst: false, kind: 'any',
    plot: [{ type: 'acf', values: acfVals, start: 1 }, { type: 'pacf', values: pacfVals, start: 1 }],
  });
});

// PACF:n arvot (Määritelmä 3.9, Esimerkit 3.15–3.16, harjoitus 6.3)
const pacf = withRetry((rng, level) => {
  if (level === 1) {
    const ph = rng.pick(PHIS);
    const wr = [
      fopt(ph.mul(ph), 'Ensimmäinen osittaisautokorrelaatio on $\\phi_{11}=\\rho(1)=\\phi$.', 'misread'),
      fopt(ZERO, 'AR(1):n PACF katkeaa vasta viiveen 1 jälkeen: $\\phi_{11}=\\phi\\neq0$.', 'acf-pacf-mix'),
      fopt(ONE, '$\\phi_{11}$ on korrelaatio $\\mathrm{corr}(x_{t+1},x_t)=\\rho(1)$, ei 1.', 'misread'),
      fopt(ph.div(ONE.sub(ph.mul(ph))), 'Tekijä $1/(1-\\phi^2)$ kuuluu autokovarianssiin.', 'acf-vs-acvf'),
    ];
    const choices = buildChoices(rng, fopt(ph), wr, 'any');
    return question({
      topic: 't7', level,
      prompt: `Kausaalinen AR(1)-malli $x_t=${S(ph)}x_{t-1}+w_t$. Mikä on osittaisautokorrelaatio $\\phi_{11}$?`,
      choices,
      explain: `Määritelmä 3.9: $\\phi_{11}=\\mathrm{corr}(x_{t+1},x_t)=\\rho(1)$. AR(1):lle $\\rho(1)=\\phi=${fr(ph)}$, ja $\\phi_{hh}=0$, kun $h\\ge2$ (Esimerkki 3.15).`,
      ref: 'Määritelmä 3.9, Esimerkki 3.15', kind: 'any',
      oracle: { type: 'pacf', phi: [ph.toNumber()], theta: [], h: 1 },
    });
  }
  if (level === 2) {
    // AR(p):n PACF: φ_pp = φ_p ja φ_hh = 0, kun h > p
    const p1 = F(rng.int(-4, 4), 5), p2 = F(rng.int(-3, 3), 5);
    need(!p1.isZero() && !p2.isZero() && causalAR2([p1, p2]), 'causal');
    const h = rng.pick([2, 3]);
    const val = h === 2 ? p2 : ZERO;
    const wr = h === 2 ? [
      fopt(p1, 'Viimeinen osittaisautokorrelaatio on viimeinen kerroin: $\\phi_{22}=\\phi_2$, ei $\\phi_1$.', 'misread'),
      fopt(ZERO, 'AR(2):n PACF katkeaa vasta viiveen 2 jälkeen.', 'order'),
      fopt(p1.div(ONE.sub(p2)), 'Tämä on $\\rho(1)$, ei $\\phi_{22}$.', 'acf-pacf-mix'),
      fopt(p2.neg(), 'Etumerkki väärin.', 'sign'),
    ] : [
      fopt(p2, 'Laskit $\\phi_{22}$:n. AR(2):n PACF on nolla viiveillä $h\\ge3$.', 'order'),
      fopt(p1.mul(p2), 'AR(2):n PACF katkeaa viiveen 2 jälkeen, joten $\\phi_{33}=0$.', 'order'),
      fopt(p2.mul(p2), 'PACF ei vaimene geometrisesti AR-mallissa vaan katkeaa.', 'acf-pacf-mix'),
      fopt(p1, 'PACF katkeaa viiveen 2 jälkeen.', 'order'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't7', level,
      prompt: `Kausaalinen AR(2)-malli $${arTex([p1, p2])}$. Laske osittaisautokorrelaatio $\\phi_{${hh(h)}}$.`,
      choices,
      explain: `Esimerkki 3.15: AR(p):lle $\\phi_{pp}=\\phi_p$ ja $\\phi_{hh}=0$, kun $h>p$ (myös kaava 3.72). Tässä $\\phi_{22}=${fr(p2)}$ ja $\\phi_{33}=0$.`,
      ref: 'Esimerkki 3.15', kind: 'any',
      oracle: { type: 'pacf', phi: [p1.toNumber(), p2.toNumber()], theta: [], h },
    });
  }
  if (level === 3) {
    // φ22 ρ(1):stä ja ρ(2):sta
    const r1 = F(rng.int(-7, 7), 10), r2v = F(rng.int(-6, 8), 10);
    need(!r1.isZero(), 'r1');
    const val = r2v.sub(r1.mul(r1)).div(ONE.sub(r1.mul(r1)));
    need(val.abs().lt(ONE), 'valid');
    const wr = [
      fopt(r2v, 'Tämä on $\\rho(2)$. Osittaisautokorrelaatiosta on poistettu välissä olevan havainnon vaikutus.', 'acf-pacf-mix'),
      fopt(r2v.sub(r1.mul(r1)), 'Unohdit nimittäjän $1-\\rho(1)^2$.', 'forgot-denominator'),
      fopt(r2v.sub(r1).div(ONE.sub(r1)), 'Osoittajassa on $\\rho(2)-\\rho(1)^2$ ja nimittäjässä $1-\\rho(1)^2$.', 'misread'),
      fopt(r1.mul(r1).sub(r2v).div(ONE.sub(r1.mul(r1))), 'Etumerkki väärin osoittajassa.', 'sign'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't7', level,
      prompt: `Stationaarisen prosessin autokorrelaatiot ovat $\\rho(1)=${fr(r1)}$ ja $\\rho(2)=${fr(r2v)}$. Laske osittaisautokorrelaatio $\\phi_{22}$.`,
      choices,
      explain: `Yule–Walker-yhtälöistä tai Durbin–Levinsonista (Property 3.4): $\\phi_{22}=\\frac{\\rho(2)-\\rho(1)^2}{1-\\rho(1)^2}=\\frac{${fr(r2v)}-${fr(r1.mul(r1))}}{1-${fr(r1.mul(r1))}}=${fr(val)}$.`,
      ref: 'Property 3.4, Esimerkki 3.20', kind: 'any',
    });
  }
  // level 4–5: MA(1):n PACF (harjoitus 6.3)
  const th = rng.pick(THETAS);
  const t2 = th.mul(th);
  const r1 = th.div(ONE.add(t2));
  const h = level === 4 ? 2 : 1;
  const val = h === 2 ? t2.neg().div(ONE.add(t2).add(t2.mul(t2))) : r1;
  const wr = h === 2 ? [
    fopt(ZERO, 'MA(1):n ACF katkeaa, mutta PACF vaimenee eikä katkea.', 'acf-pacf-mix'),
    fopt(r1.mul(r1).neg(), 'Unohdit nimittäjän $1-\\rho(1)^2$: $\\phi_{22}=-\\rho(1)^2/(1-\\rho(1)^2)$.', 'forgot-denominator'),
    fopt(t2.div(ONE.add(t2).add(t2.mul(t2))), 'Etumerkki väärin: koska $\\rho(2)=0$, $\\phi_{22}=-\\rho(1)^2/(1-\\rho(1)^2)<0$.', 'sign'),
    fopt(t2.neg().div(ONE.add(t2)), 'Nimittäjä on $1+\\theta^2+\\theta^4$.', 'wrong-denominator'),
  ] : [
    fopt(th, 'Unohdit nimittäjän: $\\phi_{11}=\\rho(1)=\\theta/(1+\\theta^2)$.', 'forgot-denominator'),
    fopt(ZERO, 'Ensimmäinen osittaisautokorrelaatio on $\\rho(1)\\neq0$.', 'acf-pacf-mix'),
    fopt(r1.neg(), 'Etumerkki väärin.', 'sign'),
    fopt(t2.neg().div(ONE.add(t2).add(t2.mul(t2))), 'Laskit $\\phi_{22}$:n.', 'misread'),
  ];
  const choices = buildChoices(rng, fopt(val), wr, 'any');
  return question({
    topic: 't7', level,
    prompt: `MA(1)-prosessi $x_t=w_t${th.lt(ZERO) ? '-' : '+'}${S(th.abs())}w_{t-1}$. Laske osittaisautokorrelaatio $\\phi_{${hh(h)}}$.`,
    choices,
    explain: `$\\phi_{11}=\\rho(1)=\\theta/(1+\\theta^2)=${fr(r1)}$. Koska $\\rho(2)=0$, Yule–Walker-yhtälöistä $\\phi_{22}=\\frac{\\rho(2)-\\rho(1)^2}{1-\\rho(1)^2}=\\frac{-\\theta^2}{1+\\theta^2+\\theta^4}$. Tässä $\\phi_{${hh(h)}}=${fr(val)}$. MA(1):n PACF vaimenee eikä katkea (Esimerkki 3.16).`,
    ref: 'Esimerkki 3.16', kind: 'any',
    oracle: { type: 'pacf', phi: [], theta: [th.toNumber()], h },
  });
});

// ============================================================
// t8: AR(1)-ennuste
// ============================================================
const ar1Forecast = withRetry((rng, level) => {
  const ph = rng.pick(PHIS);
  const mu = level >= 3 ? F(rng.int(1, 9) * (rng.chance(0.3) ? -1 : 1)) : ZERO;
  const xn = mu.add(F(rng.int(1, 8) * (rng.chance(0.5) ? -1 : 1)));
  const s2 = F(rng.int(1, 4));
  const mtex = mu.isZero() ? `x_t=${S(ph)}x_{t-1}+w_t` : `x_t-\\mu=${S(ph)}(x_{t-1}-\\mu)+w_t$, missä $\\mu=${fr(mu)}`;
  if (level === 4) {
    const m = rng.int(2, 3);
    const val = s2.mul(fsum([...Array(m).keys()].map((j) => ph.pow(2 * j))));
    const wr = [
      fopt(s2, 'Käytit yhden askeleen ennustevirhettä $\\sigma_w^2$. Kun $m>1$, virhettä kertyy ψ-painojen neliöinä.', 'one-step'),
      fopt(s2.div(ONE.sub(ph.mul(ph))), 'Laskit prosessin varianssin $\\gamma(0)$, jota ennustevirhe lähestyy vasta, kun $m\\to\\infty$.', 'long-run-approx'),
      fopt(s2.mul(m), 'Oletit ψ-painot ykkösiksi (kuten satunnaiskulussa): $m\\sigma_w^2$.', 'misread'),
      fopt(s2.mul(fsum([...Array(m).keys()].map((j) => ph.pow(j)))), 'Painojen pitää olla neliöinä: $\\sum\\psi_j^2=\\sum\\phi^{2j}$.', 'missing-square'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'nonneg');
    return question({
      topic: 't8', level,
      prompt: `Kausaalinen AR(1)-malli $x_t=${S(ph)}x_{t-1}+w_t$, $\\sigma_w^2=${fr(s2)}$. Laske ${m} askeleen ennusteen keskineliövirhe $P^n_{n+${m}}$.`,
      choices,
      explain: `Kaava (3.81): $P^n_{n+m}=\\sigma_w^2\\sum_{j=0}^{m-1}\\psi_j^2$. AR(1):lle $\\psi_j=\\phi^j$, joten $P^n_{n+${m}}=${fr(s2)}\\left(${[...Array(m).keys()].map((j) => (j === 0 ? '1' : `(${fr(ph)})^{${2 * j}}`)).join('+')}\\right)=${fr(val)}$.`,
      ref: 'Luku 3.4', kind: 'nonneg',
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
      topic: 't8', level,
      prompt: `Kausaalinen AR(1)-malli $${mtex}$ ja viimeinen havainto $x_n=${fr(xn)}$. Mitä ennuste $x^n_{n+m}$ lähestyy, kun $m\\to\\infty$?`,
      choices,
      explain: `Esimerkki 3.21 ja kaava (3.83): stationaarisen ARMA-mallin ennusteet asettuvat nopeasti keskiarvoon, $x^n_{n+m}\\to\\mu_x$. AR(1):lle $x^n_{n+m}=\\mu+\\phi^m(x_n-\\mu)\\to\\mu=${fr(mu)}$.`,
      ref: 'Esimerkki 3.21', kind: 'any',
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
    topic: 't8', level,
    prompt: `Kausaalinen AR(1)-malli $${mtex}$. Viimeinen havainto on $x_n=${fr(xn)}$. Laske ${m === 1 ? 'yhden askeleen' : `${m} askeleen`} ennuste $x^n_{n+${m}}$.`,
    choices,
    explain: `Ennuste on ehdollinen odotusarvo. Koska $E(w_{n+1}\\mid x_n,x_{n-1},\\dots)=0$, saadaan $x^n_{n+1}=\\mu+\\phi(x_n-\\mu)$ ja edelleen $x^n_{n+m}=\\mu+\\phi^m(x_n-\\mu)$ (Luku 3.4). Tässä $${fr(mu)}+(${fr(ph)})^{${m}}\\cdot(${fr(xn.sub(mu))})=${fr(val)}$.`,
    ref: 'Luku 3.4', kind: 'any',
  });
});

// ============================================================
// t10: Cochrane–Orcutt (regressio, jonka virheet ovat AR(1))
// ============================================================
const cochraneOrcutt = withRetry((rng, level) => {
  if (level === 1 || level === 5) {
    // ρ̂ jäännöksistä
    const n = 5;
    const e = Array.from({ length: n - 1 }, () => rng.pick([-3, -2, -1, 1, 2, 3]));
    e.push(-e.reduce((s, x) => s + x, 0));
    need(Math.abs(e[n - 1]) <= 4 && e[n - 1] !== 0, 'last');
    const num = F(e.slice(1).reduce((s, x, i) => s + x * e[i], 0));
    const den = F(e.slice(0, -1).reduce((s, x) => s + x * x, 0));
    const all = F(e.reduce((s, x) => s + x * x, 0));
    need(!num.isZero() && !den.isZero(), 'nz');
    const rho = num.div(den);
    need(rho.abs().lt(ONE), 'stationary');
    if (level === 5) {
      // kaksivaiheinen: ρ̂ ja muunnettu havainto
      const y1 = rng.int(1, 12), y2 = rng.int(1, 12);
      const val = F(y2).sub(rho.mul(y1));
      const wr = [
        fopt(F(y2).sub(num.div(all).mul(y1)), 'Estimoit $\\hat\\rho$:n jakamalla kaikkien jäännösten neliösummalla. Nimittäjässä on $\\sum_{t=2}^n\\hat x_{t-1}^2$.', 'misread'),
        fopt(F(y2 - y1), 'Differoit kokonaan ($\\rho=1$). Cochrane–Orcutt käyttää estimoitua $\\hat\\rho$:ta.', 'misread'),
        fopt(F(y2).add(rho.mul(y1)), 'Etumerkki väärin: $y_t^*=y_t-\\hat\\rho y_{t-1}$.', 'sign'),
        fopt(F(y1).sub(rho.mul(y2)), 'Vaihdoit ajanhetket: $y_t^*=y_t-\\hat\\rho y_{t-1}$.', 'misread'),
      ];
      const choices = buildChoices(rng, fopt(val), wr, 'any');
      return question({
        topic: 't10', level,
        prompt: `Mallin $y_t=\\beta_0+\\beta_1z_t+x_t$ PNS-jäännökset ovat $\\hat x_1,\\dots,\\hat x_5=${e.join(',\\ ')}$. Virheille oletetaan AR(1)-malli $x_t=\\rho x_{t-1}+w_t$. Laske Cochrane–Orcutt-menetelmän muunnettu havainto $y_2^*=y_2-\\hat\\rho y_1$, kun $y_1=${y1}$ ja $y_2=${y2}$.`,
        choices,
        explain: `Ensin $\\hat\\rho=\\frac{\\sum_{t=2}^n\\hat x_t\\hat x_{t-1}}{\\sum_{t=2}^n\\hat x_{t-1}^2}=\\frac{${fr(num)}}{${fr(den)}}=${fr(rho)}$. Sitten $y_2^*=${y2}-${fr(rho)}\\cdot${y1}=${fr(val)}$ (Luku 3.8).`,
        ref: 'Luku 3.8', kind: 'any',
      });
    }
    const wr = [
      fopt(num.div(all), 'Jaoit kaikkien jäännösten neliösummalla. Regressiossa $\\hat x_t=\\rho\\hat x_{t-1}+w_t$ nimittäjänä on $\\sum_{t=2}^n\\hat x_{t-1}^2$.', 'misread'),
      fopt(den.div(num), 'Suhde väärin päin.', 'inverse'),
      fopt(num.div(n - 1), 'Laskit keskimääräisen tulon, et regressiokerrointa.', 'misread'),
      fopt(rho.neg(), 'Etumerkki väärin.', 'sign'),
    ];
    const choices = buildChoices(rng, fopt(rho), wr, 'any');
    return question({
      topic: 't10', level,
      prompt: `Mallin $y_t=\\beta_0+\\beta_1z_t+x_t$ PNS-jäännökset ovat $\\hat x_1,\\dots,\\hat x_5=${e.join(',\\ ')}$. Cochrane–Orcutt-menetelmän ensimmäisessä vaiheessa estimoidaan $\\rho$ regressiolla $\\hat x_t=\\rho\\hat x_{t-1}+w_t$. Laske $\\hat\\rho$.`,
      choices,
      explain: `$\\hat\\rho=\\frac{\\sum_{t=2}^n\\hat x_t\\hat x_{t-1}}{\\sum_{t=2}^n\\hat x_{t-1}^2}=\\frac{${fr(num)}}{${fr(den)}}=${fr(rho)}$. Seuraavaksi muunnetaan $y_t^*=y_t-\\hat\\rho y_{t-1}$ ja $z_t^*=z_t-\\hat\\rho z_{t-1}$ ja estimoidaan PNS:llä uudelleen (Luku 3.8).`,
      ref: 'Luku 3.8', kind: 'any',
      oracle: { type: 'co', e },
    });
  }
  if (level === 2) {
    const rho = rng.pick([F(1, 2), F(-1, 2), F(1, 4), F(3, 4), F(2, 3), F(-1, 3), F(3, 5), F(4, 5)]);
    const y1 = rng.int(-5, 15), y2 = rng.int(-5, 15);
    const val = F(y2).sub(rho.mul(y1));
    const wr = [
      fopt(F(y2 - y1), 'Differoit kokonaan. Cochrane–Orcutt-muunnos käyttää $\\rho$:ta: $y_t-\\rho y_{t-1}$.', 'misread'),
      fopt(F(y2).add(rho.mul(y1)), 'Etumerkki väärin: $y_t^*=y_t-\\rho y_{t-1}$.', 'sign'),
      fopt(rho.mul(y2).sub(y1), 'Kerroin $\\rho$ kuuluu edelliselle havainnolle.', 'misread'),
      fopt(F(y2).mul(ONE.sub(rho)), 'Vakio muuntuu tekijällä $1-\\rho$, mutta havainnot muunnetaan $y_t-\\rho y_{t-1}$.', 'misread'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't10', level,
      prompt: `Regressiomallin virheet noudattavat AR(1)-mallia $x_t=${fr(rho)}x_{t-1}+w_t$. Havainnot ovat $y_{t-1}=${y1}$ ja $y_t=${y2}$. Laske muunnettu havainto $y_t^*$.`,
      choices,
      explain: `Kun virhe on AR(1), muunnos $\\phi(B)=1-\\rho B$ tekee virheistä valkoista kohinaa: $y_t-\\rho y_{t-1}=\\beta_0(1-\\rho)+\\beta_1(z_t-\\rho z_{t-1})+w_t$ (Luku 3.8). Siis $y_t^*=${y2}-${fr(rho)}\\cdot(${y1})=${fr(val)}$.`,
      ref: 'Luku 3.8', kind: 'any',
    });
  }
  // level 3–4: alkuperäisten kertoimien palauttaminen
  const rho = rng.pick([F(1, 2), F(-1, 2), F(1, 4), F(3, 4), F(2, 3), F(1, 3), F(3, 5), F(4, 5)]);
  const a = F(rng.int(1, 12) * (rng.chance(0.3) ? -1 : 1), rng.pick([1, 2]));
  const b = F(rng.int(1, 6) * (rng.chance(0.3) ? -1 : 1), rng.pick([1, 2]));
  const askB0 = level === 3 || rng.chance(0.5);
  const val = askB0 ? a.div(ONE.sub(rho)) : b;
  const wr = askB0 ? [
    fopt(a, 'Muunnetun mallin vakio on $\\beta_0(1-\\rho)$, joten alkuperäinen vakio saadaan jakamalla tekijällä $1-\\rho$.', 'misread'),
    fopt(a.mul(ONE.sub(rho)), 'Kerroit $(1-\\rho)$:lla jakamisen sijaan.', 'inverse'),
    fopt(a.div(ONE.add(rho)), 'Nimittäjä on $1-\\rho$, ei $1+\\rho$.', 'sign'),
    fopt(a.div(rho), 'Jaoit $\\rho$:lla. Vakion kerroin on $1-\\rho$.', 'misread'),
  ] : [
    fopt(b.div(ONE.sub(rho)), 'Kulmakerroin ei muutu muunnoksessa: $z_t^*=z_t-\\rho z_{t-1}$ kerrotaan samalla $\\beta_1$:llä.', 'misread'),
    fopt(b.mul(ONE.sub(rho)), 'Vain vakio muuntuu tekijällä $1-\\rho$.', 'misread'),
    fopt(b.mul(rho), 'Kulmakerroin on sama kuin muunnetussa mallissa.', 'misread'),
    fopt(a.div(ONE.sub(rho)), 'Laskit vakion $\\beta_0$, et kulmakerrointa.', 'misread'),
  ];
  const choices = buildChoices(rng, fopt(val), wr, 'any');
  return question({
    topic: 't10', level,
    prompt: `Cochrane–Orcutt: virheiden AR(1)-kerroin on $\\rho=${fr(rho)}$, ja muunnetusta mallista $y_t^*=\\alpha+\\beta_1z_t^*+w_t$ saatiin $\\hat\\alpha=${fr(a)}$ ja $\\hat\\beta_1=${fr(b)}$. Mikä on alkuperäisen mallin $y_t=\\beta_0+\\beta_1z_t+x_t$ ${askB0 ? 'vakio $\\beta_0$' : 'kulmakerroin $\\beta_1$'}?`,
    choices,
    explain: `$y_t-\\rho y_{t-1}=\\beta_0(1-\\rho)+\\beta_1(z_t-\\rho z_{t-1})+w_t$, joten $\\alpha=\\beta_0(1-\\rho)$ ja kulmakerroin säilyy. Siis $\\beta_0=\\hat\\alpha/(1-\\rho)=${fr(a.div(ONE.sub(rho)))}$ ja $\\beta_1=${fr(b)}$ (Luku 3.8).`,
    ref: 'Luku 3.8', kind: 'any',
  });
});

// ============================================================
// t3: Otoskeskiarvon ja φ:n luottamusvälit (harjoitukset 2.1 ja 2.3)
// ============================================================
const sampleCi = withRetry((rng, level) => {
  if (level === 1 || level === 2) {
    const ph = rng.pick([F(1, 2), F(-1, 2), F(1, 3), F(3, 5), F(1, 5), F(3, 4), F(-1, 3), F(2, 5)]);
    const s2 = F(rng.pick([1, 4, 9]));
    const V = s2.div(ONE.sub(ph).pow(2));
    if (level === 1) {
      const wr = [
        fopt(s2.div(ONE.sub(ph.mul(ph))), 'Tämä on prosessin varianssi $\\gamma(0)$. Otoskeskiarvon varianssiin tarvitaan kaikkien autokovarianssien summa $\\sum_h\\gamma(h)$.', 'misread'),
        fopt(s2.div(ONE.sub(ph)), 'Nimittäjässä on $(1-\\phi)^2$: $\\sum_h\\gamma(h)=\\sigma_w^2\\big(\\sum_j\\psi_j\\big)^2=\\sigma_w^2/(1-\\phi)^2$.', 'missing-square'),
        fopt(s2, 'Riippumattomille havainnoille $V=\\sigma^2$, mutta autokorrelaatio muuttaa varianssia.', 'misread'),
        fopt(s2.div(ONE.add(ph).pow(2)), 'Etumerkki: $\\sum_j\\phi^j=1/(1-\\phi)$.', 'sign'),
      ];
      const choices = buildChoices(rng, fopt(V), wr, 'nonneg');
      return question({
        topic: 't3', level,
        prompt: `Lineaariprosessi $x_t=\\mu+\\sum_{j\\ge0}\\phi^jw_{t-j}$, $\\phi=${fr(ph)}$, $\\sigma_w^2=${fr(s2)}$. Otoskeskiarvolle $\\bar x\\approx N(\\mu,V/n)$. Laske $V=\\lim_n n\\,\\mathrm{var}(\\bar x)=\\sum_h\\gamma(h)$.`,
        choices,
        explain: `Harjoitus 2.1: $\\sum_h\\gamma(h)=\\sigma_w^2\\big(\\sum_j\\psi_j\\big)^2$. Tässä $\\sum_j\\phi^j=1/(1-\\phi)$, joten $V=\\sigma_w^2/(1-\\phi)^2=${fr(s2)}/(1-${fr(ph)})^2=${fr(V)}$.`,
        ref: 'Luku 1.5', kind: 'nonneg',
        oracle: { type: 'lrv', phi: [ph.toNumber()], theta: [], s2: s2.toNumber() },
      });
    }
    const n = rng.pick([25, 100, 400]);
    const se2 = V.div(n);
    const se = F(Math.round(Math.sqrt(s2.toNumber())), 1).div(ONE.sub(ph).abs()).div(Math.sqrt(n));
    need(se.mul(se).eq(se2), 'exact');
    const wr = [
      fopt(F(Math.round(Math.sqrt(s2.toNumber()))).div(Math.sqrt(n)), 'Käytit riippumattomien havaintojen kaavaa $\\sigma/\\sqrt n$.', 'misread'),
      fopt(se2, 'Unohdit neliöjuuren: keskivirhe on $\\sqrt{V/n}$.', 'missing-sqrt'),
      fopt(se.div(ONE.sub(ph).abs()), 'Neliöjuuri otetaan koko $V$:stä: $\\sqrt V=\\sigma/|1-\\phi|$.', 'misread'),
      fopt(V.div(Math.sqrt(n)), 'Keskivirhe on $\\sqrt{V/n}$, ei $V/\\sqrt n$.', 'misread'),
    ];
    const choices = buildChoices(rng, fopt(se), wr, 'nonneg');
    return question({
      topic: 't3', level,
      prompt: `Lineaariprosessi, jossa $\\psi_j=\\phi^j$, $\\phi=${fr(ph)}$ ja $\\sigma_w^2=${fr(s2)}$. Havaintoja on $n=${n}$. Laske otoskeskiarvon keskivirhe $\\sqrt{V/n}$, missä $V=\\sigma_w^2/(1-\\phi)^2$.`,
      choices,
      explain: `$V=${fr(s2)}/(1-${fr(ph)})^2=${fr(V)}$ ja $\\sqrt{V/n}=\\sqrt{${fr(V)}/${n}}=${fr(se)}$ (harjoitus 2.1).`,
      ref: 'Luku 1.5', kind: 'nonneg',
    });
  }
  if (level === 3 || level === 4) {
    const n = rng.pick([50, 100, 200, 400]);
    const r = rng.pick([0.3, 0.4, 0.5, 0.6, 0.64, 0.7, 0.8]);
    const half = 1.96 * Math.sqrt((1 - r * r) / n);
    const upper = level === 3;
    const val = upper ? r + half : r - half;
    const sg = upper ? 1 : -1;
    const wr = [
      dopt(r + sg * 1.96 / Math.sqrt(n), 3, 'Käytit valkoisen kohinan rajaa $1/\\sqrt n$. AR(1):lle $\\hat\\rho(1)$:n varianssi on $(1-\\phi^2)/n$.', 'misread'),
      dopt(r + sg * 1.96 * (1 - r * r) / n, 3, 'Unohdit neliöjuuren: keskivirhe on $\\sqrt{(1-\\hat\\rho^2)/n}$.', 'missing-sqrt'),
      dopt(r + sg * 1.96 * (1 - r * r) / Math.sqrt(n), 3, 'Neliöjuuri otetaan myös osoittajasta: $\\sqrt{1-\\hat\\rho^2}$.', 'missing-sqrt'),
      dopt(r - sg * half, 3, 'Laskit välin toisen päätepisteen.', 'sign'),
      dopt(r + sg * Math.sqrt((1 - r * r) / n), 3, 'Kerroin $1{,}96$ unohtui.', 'missing-factor'),
    ];
    const choices = buildChoices(rng, dopt(val, 3), wr, 'any');
    return question({
      topic: 't3', level,
      prompt: `AR(1)-prosessista on $n=${n}$ havaintoa, ja $\\hat\\rho(1)=${dec(r, 2)}$. Koska $\\hat\\rho(1)\\approx N(\\phi,(1-\\phi^2)/n)$, laske $\\phi$:n 95 %:n luottamusvälin ${upper ? 'yläraja' : 'alaraja'}.`,
      choices,
      explain: `Harjoitus 2.3: $w_{11}=1-\\phi^2$, joten väli on $\\hat\\rho(1)\\pm1{,}96\\sqrt{(1-\\hat\\rho(1)^2)/n}=${dec(r, 2)}\\pm1{,}96\\sqrt{${dec(1 - r * r, 4)}/${n}}=${dec(r, 2)}\\pm${dec(half, 3)}$. ${upper ? 'Yläraja' : 'Alaraja'} on noin $${dec(val, 3)}$.`,
      ref: 'Property 3.7', kind: 'any',
    });
  }
  // level 5: montako havaintoa tarvitaan, jotta otos-ACF:n raja on c
  const [c, n] = rng.pick([[F(1, 5), 100], [F(1, 10), 400], [F(2, 5), 25], [F(1, 4), 64], [F(1, 3), 36], [F(2, 15), 225]]);
  const o = (v, why, tag) => ({ v, t: String(v), why, tag });
  const wr = [
    o(Math.round(2 / c.toNumber()), 'Ratkaise $2/\\sqrt n=c$: $n=(2/c)^2$, ei $2/c$.', 'missing-square'),
    o(Math.round(1 / c.toNumber() ** 2), 'Raja on kaksi keskihajontaa: $2/\\sqrt n$, joten $n=4/c^2$.', 'one-sd'),
    o(Math.round(4 / c.toNumber()), 'Neliö koskee myös $c$:tä: $n=4/c^2$.', 'missing-square'),
    o(n * 2, 'Ratkaise $n=(2/c)^2$.', 'misread'),
  ];
  const choices = buildChoices(rng, o(n), wr, 'int');
  return question({
    topic: 't3', level,
    prompt: `Montako havaintoa tarvitaan, jotta otos-ACF:n merkitsevyysraja $\\pm2/\\sqrt n$ on $\\pm${fr(c)}$?`,
    choices,
    explain: `$2/\\sqrt n=${fr(c)}$, joten $\\sqrt n=${fr(F(2).div(c))}$ ja $n=${n}$ (Property 1.2).`,
    ref: 'Property 1.2', calcFirst: true, kind: 'int',
  });
});

// ============================================================
// t6: ARMA(1,1): ψ-painot ja ACF (Esimerkit 3.11 ja 3.14)
// ============================================================
const arma11 = withRetry((rng, level) => {
  const ph = rng.pick(PHIS), th = rng.pick(THETAS);
  need(!ph.eq(th.neg()), 'redundant');
  const s2 = F(rng.int(1, 3));
  const model = `x_t=${S(ph)}x_{t-1}+w_t${th.lt(ZERO) ? '-' : '+'}${S(th.abs())}w_{t-1}`;
  const psi1 = ph.add(th);
  if (level === 1 || level === 2) {
    const j = level === 1 ? 1 : rng.int(2, 3);
    const val = psi1.mul(ph.pow(j - 1));
    const wr = [
      fopt(psi1.pow(j), 'Kerroin $\\phi+\\theta$ tulee vain kerran; sen jälkeen jokainen askel kertoo $\\phi$:llä.', 'misread'),
      fopt(psi1.mul(ph.pow(j)), 'Yksi potenssi liikaa: $\\psi_j=(\\phi+\\theta)\\phi^{j-1}$.', 'step-off'),
      fopt(ph.pow(j), 'Tämä olisi AR(1):n paino. MA-osa lisää ensimmäiseen painoon termin $\\theta$.', 'ar-ma-mix'),
      fopt(ph.mul(th).mul(ph.pow(j - 1)), 'Painot saadaan yhtälöstä $\\psi_j=\\phi\\psi_{j-1}+\\theta_j$: $\\psi_1=\\phi+\\theta$, ei $\\phi\\theta$.', 'misread'),
      fopt(ph.sub(th).mul(ph.pow(j - 1)), 'Etumerkki: $\\psi(z)=(1+\\theta z)/(1-\\phi z)$ antaa $\\psi_1=\\phi+\\theta$.', 'sign'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't6', level,
      prompt: `Kausaalinen ARMA(1,1) $${model}$ kirjoitetaan muodossa $x_t=\\sum_{j\\ge0}\\psi_jw_{t-j}$. Laske $\\psi_{${j}}$.`,
      choices,
      explain: `Esimerkki 3.11: $\\phi(z)\\psi(z)=\\theta(z)$ antaa $\\psi_0=1$, $\\psi_1=\\phi+\\theta$ ja $\\psi_j=\\phi\\psi_{j-1}$, kun $j\\ge2$. Siis $\\psi_j=(\\phi+\\theta)\\phi^{j-1}$, ja $\\psi_{${j}}=${fr(val)}$.`,
      ref: 'Esimerkki 3.11', kind: 'any',
    });
  }
  const num = ONE.add(th.mul(ph)).mul(psi1), den = ONE.add(F(2).mul(th).mul(ph)).add(th.mul(th));
  const r1 = num.div(den);
  if (level === 3 || level === 4) {
    const h = level === 3 ? 1 : 2;
    const val = h === 1 ? r1 : r1.mul(ph);
    const wr = h === 1 ? [
      fopt(ph, 'Tämä on AR(1):n $\\rho(1)$. MA-osa muuttaa ensimmäistä autokorrelaatiota.', 'ar-ma-mix'),
      fopt(th.div(ONE.add(th.mul(th))), 'Tämä on MA(1):n $\\rho(1)$; AR-osa puuttuu.', 'ar-ma-mix'),
      fopt(psi1.div(ONE.add(th.mul(th))), 'Osoittajassa on $(1+\\theta\\phi)(\\phi+\\theta)$ ja nimittäjässä $1+2\\theta\\phi+\\theta^2$.', 'misread'),
      fopt(psi1, 'Tämä on $\\psi_1$, ei autokorrelaatio.', 'misread'),
    ] : [
      fopt(r1.mul(r1), 'AR(1)-tyyppinen $\\rho(1)^2$ ei päde ARMA(1,1):lle: $\\rho(h)=\\phi\\rho(h-1)$, kun $h\\ge2$.', 'ar-order'),
      fopt(ph.mul(ph), 'Tämä olisi AR(1):n $\\rho(2)$.', 'ar-ma-mix'),
      fopt(ZERO, 'ARMA(1,1):n ACF ei katkea; vain MA(1):n katkeaa.', 'ar-ma-mix'),
      fopt(r1.mul(th), 'Viiveestä 2 alkaen rekursiossa on vain AR-kerroin: $\\rho(2)=\\phi\\rho(1)$.', 'misread'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't6', level,
      prompt: `Kausaalinen ja kääntyvä ARMA(1,1) $${model}$. Laske $\\rho(${h})$.`,
      choices,
      explain: `Esimerkki 3.14 (myös harjoitus 3.4): $\\rho(1)=\\frac{(1+\\theta\\phi)(\\phi+\\theta)}{1+2\\theta\\phi+\\theta^2}=${fr(r1)}$ ja $\\rho(h)=\\phi\\rho(h-1)$, kun $h\\ge2$${h === 2 ? `, joten $\\rho(2)=${fr(val)}$` : ''}.`,
      ref: 'Esimerkki 3.14', kind: 'any',
      oracle: { type: 'rho', phi: [ph.toNumber()], theta: [th.toNumber()], h },
    });
  }
  const val = s2.mul(den).div(ONE.sub(ph.mul(ph)));
  const wr = [
    fopt(s2.mul(ONE.add(th.mul(th))).div(ONE.sub(ph.mul(ph))), 'Unohdit ristitermin $2\\theta\\phi$: $\\gamma(0)=\\sigma_w^2\\sum_j\\psi_j^2=\\sigma_w^2\\big(1+(\\phi+\\theta)^2/(1-\\phi^2)\\big)$.', 'missing-term'),
    fopt(s2.div(ONE.sub(ph.mul(ph))), 'Tämä on AR(1):n varianssi; MA-osa lisää varianssia.', 'ar-ma-mix'),
    fopt(s2.mul(ONE.add(th.mul(th))), 'Tämä on MA(1):n varianssi.', 'ar-ma-mix'),
    fopt(s2.mul(den), 'Unohdit jakaa tekijällä $1-\\phi^2$.', 'missing-factor'),
  ];
  const choices = buildChoices(rng, fopt(val), wr, 'nonneg');
  return question({
    topic: 't6', level,
    prompt: `Kausaalinen ARMA(1,1) $${model}$, $\\sigma_w^2=${fr(s2)}$. Laske varianssi $\\gamma(0)$.`,
    choices,
    explain: `$\\gamma(0)=\\sigma_w^2\\sum_j\\psi_j^2=\\sigma_w^2\\Big(1+\\frac{(\\phi+\\theta)^2}{1-\\phi^2}\\Big)=\\sigma_w^2\\frac{1+2\\theta\\phi+\\theta^2}{1-\\phi^2}=${fr(val)}$ (Esimerkki 3.14, harjoitus 3.4).`,
    ref: 'Esimerkki 3.14', kind: 'nonneg',
    oracle: { type: 'gamma', phi: [ph.toNumber()], theta: [th.toNumber()], h: 0, s2: s2.toNumber() },
  });
});

// ============================================================
// t8: ARMA-ennusteet ja ennustevirheet (harjoitukset 4.2 ja 4.4)
// ============================================================
const forecast = withRetry((rng, level) => {
  const ph = rng.pick(PHIS), th = rng.pick(THETAS);
  need(!ph.eq(th.neg()), 'redundant');
  const xn = F(rng.int(-6, 8)), wn = F(rng.int(-3, 3));
  need(!xn.isZero() && !wn.isZero(), 'nz');
  const s2 = F(rng.int(1, 4));
  if (level === 1) {
    const val = th.mul(wn);
    const wr = [
      fopt(th.mul(xn), 'Ennusteessa on menneen kohinan termi $\\theta w_n$, ei $\\theta x_n$.', 'ar-ma-mix'),
      fopt(ZERO, 'Nolla on ennuste vasta, kun $m\\ge2$. Yhden askeleen ennusteessa $w_n$ on tunnettu.', 'one-step'),
      fopt(wn, 'Unohdit kertoimen $\\theta$.', 'missing-factor'),
      fopt(xn, 'Naiivi ennuste ei käytä mallia.', 'naive'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't8', level,
      prompt: `Kääntyvä MA(1) $x_t=w_t${th.lt(ZERO) ? '-' : '+'}${S(th.abs())}w_{t-1}$. Viimeinen havainto on $x_n=${fr(xn)}$ ja sen kohinatermi $w_n=${fr(wn)}$. Laske $x^n_{n+1}$.`,
      choices,
      explain: `$x_{n+1}=w_{n+1}+\\theta w_n$ ja $E(w_{n+1}\\mid\\text{menneisyys})=0$, joten $x^n_{n+1}=\\theta w_n=${fr(val)}$ (harjoitus 4.2).`,
      ref: 'Luku 3.4', kind: 'any',
    });
  }
  const model = `x_t=${S(ph)}x_{t-1}+w_t${th.lt(ZERO) ? '-' : '+'}${S(th.abs())}w_{t-1}`;
  if (level === 2 || level === 3) {
    const m = level === 2 ? 1 : rng.int(2, 3);
    const one = ph.mul(xn).add(th.mul(wn));
    const val = one.mul(ph.pow(m - 1));
    const wr = [
      fopt(ph.pow(m).mul(xn), 'Unohdit MA-termin $\\theta w_n$, joka vaikuttaa ensimmäiseen ennusteeseen.', 'missing-term'),
      fopt(ph.pow(m).mul(xn).add(th.mul(wn)), m === 1 ? 'Etumerkki tai kerroin väärin.' : 'MA-termi $\\theta w_n$ kerrotaan myös $\\phi^{m-1}$:llä, koska se kulkee rekursion läpi.', 'misread'),
      fopt(ph.mul(xn).sub(th.mul(wn)).mul(ph.pow(m - 1)), 'Etumerkki: $x_{n+1}=\\phi x_n+w_{n+1}+\\theta w_n$.', 'sign'),
      fopt(th.mul(wn), 'AR-osa $\\phi x_n$ puuttuu.', 'missing-term'),
      fopt(ph.add(th).mul(xn).mul(ph.pow(m - 1)), 'Kerroit havainnon $x_n$:llä myös MA-osan; MA-osa käyttää kohinaa $w_n$.', 'ar-ma-mix'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't8', level,
      prompt: `Kausaalinen ja kääntyvä ARMA(1,1) $${model}$. Havaittu $x_n=${fr(xn)}$ ja estimoitu $w_n^n=${fr(wn)}$. Laske ${m === 1 ? 'yhden askeleen' : `${m} askeleen`} ennuste $x^n_{n+${m}}$.`,
      choices,
      explain: `Harjoitus 4.4: $x^n_{n+1}=\\phi x_n+\\theta w^n_n=${fr(one)}$ ja $x^n_{n+m}=\\phi x^n_{n+m-1}$, kun $m\\ge2$. Siis $x^n_{n+${m}}=${fr(val)}$ (Esimerkki 3.22).`,
      ref: 'Esimerkki 3.22', kind: 'any',
    });
  }
  if (level === 4) {
    const m = rng.int(2, 3);
    const psi = [ONE, ...[...Array(m - 1).keys()].map((j) => ph.add(th).mul(ph.pow(j)))];
    const val = s2.mul(fsum(psi.map((p) => p.mul(p))));
    const wr = [
      fopt(s2.mul(m), 'Oletit kaikki $\\psi_j=1$ (satunnaiskulku).', 'misread'),
      fopt(s2.mul(fsum([...Array(m).keys()].map((j) => ph.pow(2 * j)))), 'Käytit AR(1):n painoja $\\phi^j$; ARMA(1,1):lle $\\psi_j=(\\phi+\\theta)\\phi^{j-1}$.', 'ar-ma-mix'),
      fopt(s2.mul(fsum(psi)), 'Painot pitää korottaa toiseen: $\\sum\\psi_j^2$.', 'missing-square'),
      fopt(s2, 'Tämä on yhden askeleen virhe.', 'one-step'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'nonneg');
    return question({
      topic: 't8', level,
      prompt: `Kausaalinen ARMA(1,1) $${model}$, $\\sigma_w^2=${fr(s2)}$. Laske ${m} askeleen ennusteen keskineliövirhe $P^n_{n+${m}}$.`,
      choices,
      explain: `$P^n_{n+m}=\\sigma_w^2\\sum_{j=0}^{m-1}\\psi_j^2$ (kaava 3.81), $\\psi_0=1$ ja $\\psi_j=(\\phi+\\theta)\\phi^{j-1}$. Harjoituksen 4.4 muodossa $\\sigma_w^2\\big[1+(\\phi+\\theta)^2(1-\\phi^{2(m-1)})/(1-\\phi^2)\\big]=${fr(val)}$.`,
      ref: 'Esimerkki 3.22', kind: 'nonneg',
      oracle: { type: 'msepsi', phi: [ph.toNumber()], theta: [th.toNumber()], m, s2: s2.toNumber() },
    });
  }
  // level 5: katkaistun MA(1)-ennusteen virhe σ²(1+θ^{2n+2})
  const n = rng.int(1, 3);
  const val = s2.mul(ONE.add(th.pow(2 * n + 2)));
  const wr = [
    fopt(s2, 'Tämä on koko menneisyyteen perustuvan ennusteen virhe. Katkaisu lisää termin $\\theta^{2n+2}\\sigma_w^2$.', 'misread'),
    fopt(s2.mul(ONE.add(th.mul(th))), 'Laskit prosessin varianssin $(1+\\theta^2)\\sigma_w^2$.', 'misread'),
    fopt(s2.mul(ONE.add(th.pow(2 * n))), 'Eksponentti on $2n+2$: katkaisussa pois jää termi $(-\\theta)^{n+1}w_0$.', 'step-off'),
    fopt(s2.mul(ONE.add(th.pow(n + 1))), 'Termi pitää korottaa toiseen: $\\theta^{2(n+1)}$.', 'missing-square'),
  ];
  const choices = buildChoices(rng, fopt(val), wr, 'nonneg');
  return question({
    topic: 't8', level,
    prompt: `Kääntyvä MA(1) $x_t=w_t${th.lt(ZERO) ? '-' : '+'}${S(th.abs())}w_{t-1}$, $\\sigma_w^2=${fr(s2)}$. Katkaistu ennuste $x^n_{n+1}=-\\sum_{j=1}^n(-\\theta)^jx_{n+1-j}$ käyttää $n=${n}$ havaintoa. Laske sen keskineliövirhe.`,
    choices,
    explain: `Harjoitus 4.2: virhe on $w_{n+1}-(-\\theta)^{n+1}w_0$, joten $E(x_{n+1}-x^n_{n+1})^2=\\sigma_w^2(1+\\theta^{2n+2})=${fr(val)}$. Kun $n$ kasvaa, virhe lähestyy arvoa $\\sigma_w^2$.`,
    ref: 'Luku 3.4', kind: 'nonneg',
  });
});

// ============================================================
// t9: Estimointi (Yule–Walker, ehdollinen PNS, Gauss–Newton)
// ============================================================
const estimation = withRetry((rng, level) => {
  if (level === 1 || level === 2) {
    const g0 = F(rng.int(2, 12)), g1 = F(rng.int(-9, 9), rng.pick([1, 2]));
    need(!g1.isZero() && g1.abs().lt(g0), 'valid');
    const r1 = g1.div(g0);
    if (level === 1) {
      const wr = [
        fopt(g1, 'Kerroin on korrelaatio, ei kovarianssi: $\\hat\\phi=\\hat\\gamma(1)/\\hat\\gamma(0)$.', 'acf-vs-acvf'),
        fopt(g0.div(g1), 'Suhde väärin päin.', 'inverse'),
        fopt(r1.mul(r1), 'Yule–Walker AR(1):lle antaa suoraan $\\hat\\phi=\\hat\\rho(1)$.', 'misread'),
        fopt(r1.neg(), 'Etumerkki väärin.', 'sign'),
      ];
      const choices = buildChoices(rng, fopt(r1), wr, 'any');
      return question({
        topic: 't9', level,
        prompt: `AR(1)-mallin otosautokovarianssit ovat $\\hat\\gamma(0)=${fr(g0)}$ ja $\\hat\\gamma(1)=${fr(g1)}$. Laske Yule–Walker-estimaatti $\\hat\\phi$.`,
        choices,
        explain: `Yule–Walker (Määritelmä 3.10): $\\gamma(1)=\\phi\\gamma(0)$, joten $\\hat\\phi=\\hat\\gamma(1)/\\hat\\gamma(0)=\\hat\\rho(1)=${fr(r1)}$.`,
        ref: 'Määritelmä 3.10', kind: 'any',
      });
    }
    const val = g0.mul(ONE.sub(r1.mul(r1)));
    const wr = [
      fopt(g0, 'Kohinan varianssi on pienempi kuin prosessin varianssi: $\\hat\\sigma_w^2=\\hat\\gamma(0)(1-\\hat\\rho(1)^2)$.', 'misread'),
      fopt(g0.mul(ONE.sub(r1)), 'Neliö unohtui: $1-\\hat\\rho(1)^2$.', 'missing-square'),
      fopt(g0.sub(g1), 'Yule–Walker: $\\hat\\sigma_w^2=\\hat\\gamma(0)-\\hat\\phi\\hat\\gamma(1)$, ei $\\hat\\gamma(0)-\\hat\\gamma(1)$.', 'missing-factor'),
      fopt(g0.mul(ONE.add(r1.mul(r1))), 'Etumerkki väärin.', 'sign'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'nonneg');
    return question({
      topic: 't9', level,
      prompt: `AR(1): $\\hat\\gamma(0)=${fr(g0)}$ ja $\\hat\\gamma(1)=${fr(g1)}$. Laske Yule–Walker-estimaatti $\\hat\\sigma_w^2$.`,
      choices,
      explain: `Määritelmä 3.10: $\\sigma_w^2=\\gamma(0)-\\phi\\gamma(1)$. Kun $\\hat\\phi=\\hat\\rho(1)=${fr(r1)}$, saadaan $\\hat\\sigma_w^2=\\hat\\gamma(0)(1-\\hat\\rho(1)^2)=${fr(val)}$.`,
      ref: 'Määritelmä 3.10', kind: 'nonneg',
    });
  }
  if (level === 3 || level === 5) {
    // ehdollinen PNS AR(1):lle: φ̂ = Σ x_t x_{t-1} / Σ x_{t-1}²
    const xs = Array.from({ length: 5 }, () => rng.pick([-3, -2, -1, 1, 2, 3, 4]));
    const num = F(xs.slice(1).reduce((s, x, i) => s + x * xs[i], 0));
    const den = F(xs.slice(0, -1).reduce((s, x) => s + x * x, 0));
    const all = F(xs.reduce((s, x) => s + x * x, 0));
    need(!num.isZero(), 'nz');
    const val = num.div(den);
    need(val.abs().lt(ONE), 'stationary');
    if (level === 5) {
      const p0 = rng.pick([F(0), F(1, 2), F(-1, 2), F(9, 10)]);
      const wr = [
        fopt(p0, 'Gauss–Newton ei pysy alkuarvossa: AR(1):ssä $w_t(\\phi)$ on lineaarinen, joten yksi askel vie suoraan minimiin.', 'misread'),
        fopt(val.add(p0).div(2), 'Askel ei ole keskiarvo: $\\phi^{(1)}=\\phi^{(0)}-\\sum w_tu_t/\\sum u_t^2$, ja se on tarkasti PNS-estimaatti.', 'misread'),
        fopt(num.div(all), 'Nimittäjä on $\\sum_{t=1}^nx_{t-1}^2$, ei kaikkien havaintojen neliösumma.', 'misread'),
        fopt(val.neg(), 'Etumerkki väärin.', 'sign'),
      ];
      const choices = buildChoices(rng, fopt(val), wr, 'any');
      return question({
        topic: 't9', level,
        prompt: `AR(1)-havainnot $x_0,\\dots,x_4=${xs.join(',\\ ')}$. Gauss–Newtonin iteraatio ehdolliselle neliösummalle $S_c(\\phi)=\\sum_{t=1}^4(x_t-\\phi x_{t-1})^2$ aloitetaan arvosta $\\phi^{(0)}=${fr(p0)}$. Mikä on $\\phi^{(1)}$?`,
        choices,
        explain: `Harjoitus 5.1: $w_t(\\phi)=x_t-\\phi x_{t-1}$ ja $u_t=\\partial w_t/\\partial\\phi=-x_{t-1}$. Siis $\\phi^{(1)}=\\phi^{(0)}+\\frac{\\sum(x_t-\\phi^{(0)}x_{t-1})x_{t-1}}{\\sum x_{t-1}^2}=\\frac{\\sum x_tx_{t-1}}{\\sum x_{t-1}^2}=\\frac{${fr(num)}}{${fr(den)}}=${fr(val)}$ alkuarvosta riippumatta: menetelmä suppenee yhdessä askeleessa.`,
        ref: 'Esimerkki 3.31', kind: 'any',
        oracle: { type: 'co', e: xs },
      });
    }
    const wr = [
      fopt(num.div(all), 'Nimittäjässä on vain viivästetyt arvot $x_0,\\dots,x_{n-1}$.', 'misread'),
      fopt(den.div(num), 'Suhde väärin päin.', 'inverse'),
      fopt(num.div(4), 'Laskit keskimääräisen tulon, et regressiokerrointa.', 'misread'),
      fopt(val.neg(), 'Etumerkki väärin.', 'sign'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't9', level,
      prompt: `AR(1)-havainnot $x_0,\\dots,x_4=${xs.join(',\\ ')}$. Laske ehdollinen PNS-estimaatti, joka minimoi $S_c(\\phi)=\\sum_{t=1}^4(x_t-\\phi x_{t-1})^2$.`,
      choices,
      explain: `Derivoimalla $S_c'(\\phi)=-2\\sum x_{t-1}(x_t-\\phi x_{t-1})=0$, joten $\\hat\\phi=\\frac{\\sum x_tx_{t-1}}{\\sum x_{t-1}^2}=\\frac{${fr(num)}}{${fr(den)}}=${fr(val)}$. Ehdollisen neliösumman minimointi on sama kuin ehdollisen uskottavuuden maksimointi (harjoitus 5.1).`,
      ref: 'Luku 3.5', kind: 'any',
      oracle: { type: 'co', e: xs },
    });
  }
  // level 4: Yule–Walker AR(2) ρ(1):stä ja ρ(2):sta
  const r1 = F(rng.int(-7, 7), 10), r2v = F(rng.int(-6, 8), 10);
  need(!r1.isZero(), 'r1');
  const d = ONE.sub(r1.mul(r1));
  const p1 = r1.mul(ONE.sub(r2v)).div(d), p2 = r2v.sub(r1.mul(r1)).div(d);
  need(causalAR2([p1, p2]) && !p2.isZero(), 'causal');
  const ask1 = rng.chance(0.5);
  const val = ask1 ? p1 : p2;
  const wr = ask1 ? [
    fopt(r1, 'AR(1):n estimaatti $\\hat\\phi=\\hat\\rho(1)$ ei päde AR(2):lle.', 'ar-order'),
    fopt(r1.mul(ONE.sub(r2v)), 'Unohdit nimittäjän $1-\\rho(1)^2$.', 'forgot-denominator'),
    fopt(r1.mul(ONE.add(r2v)).div(d), 'Etumerkki: $\\phi_1=\\rho(1)(1-\\rho(2))/(1-\\rho(1)^2)$.', 'sign'),
    fopt(p2, 'Laskit $\\phi_2$:n.', 'misread'),
  ] : [
    fopt(r2v, 'Tämä on $\\rho(2)$; $\\phi_2$ on osittaisautokorrelaatio $\\phi_{22}$.', 'acf-pacf-mix'),
    fopt(r2v.sub(r1.mul(r1)), 'Unohdit nimittäjän $1-\\rho(1)^2$.', 'forgot-denominator'),
    fopt(r1.mul(r1).sub(r2v).div(d), 'Etumerkki väärin.', 'sign'),
    fopt(p1, 'Laskit $\\phi_1$:n.', 'misread'),
  ];
  const choices = buildChoices(rng, fopt(val), wr, 'any');
  return question({
    topic: 't9', level,
    prompt: `AR(2)-mallille on estimoitu $\\hat\\rho(1)=${fr(r1)}$ ja $\\hat\\rho(2)=${fr(r2v)}$. Laske Yule–Walker-estimaatti $\\hat\\phi_${ask1 ? 1 : 2}$.`,
    choices,
    explain: `Yule–Walker: $\\rho(1)=\\phi_1+\\phi_2\\rho(1)$ ja $\\rho(2)=\\phi_1\\rho(1)+\\phi_2$. Ratkaisu: $\\hat\\phi_1=\\frac{\\hat\\rho(1)(1-\\hat\\rho(2))}{1-\\hat\\rho(1)^2}=${fr(p1)}$ ja $\\hat\\phi_2=\\frac{\\hat\\rho(2)-\\hat\\rho(1)^2}{1-\\hat\\rho(1)^2}=${fr(p2)}$ (Esimerkki 3.26).`,
    ref: 'Määritelmä 3.10, Esimerkki 3.26', kind: 'any',
  });
});

// ============================================================
// t10: ARIMA-ennusteet
// ============================================================
const arima = withRetry((rng, level) => {
  const s2 = F(rng.int(1, 4));
  if (level === 1 || level === 2) {
    const d = F(rng.int(1, 5) * (rng.chance(0.3) ? -1 : 1), rng.pick([1, 2]));
    const xn = F(rng.int(5, 40));
    const m = rng.int(2, 6);
    if (level === 1) {
      const val = xn.add(d.mul(m));
      const wr = [
        fopt(xn, 'Ajautuma jatkuu ennusteessa: jokainen askel lisää $\\delta$:n.', 'forgot-mean'),
        fopt(xn.add(d), 'Ajautuma kertyy $m$ kertaa.', 'one-step'),
        fopt(d.mul(m), 'Ennuste lähtee viimeisestä havainnosta $x_n$.', 'misread'),
        fopt(xn.mul(d).mul(m), 'Ajautuma lisätään, ei kerrota.', 'misread'),
      ];
      const choices = buildChoices(rng, fopt(val), wr, 'any');
      return question({
        topic: 't10', level,
        prompt: `Satunnaiskulku ajautumalla $x_t=${fr(d)}+x_{t-1}+w_t$. Viimeinen havainto on $x_n=${fr(xn)}$. Laske ennuste $x^n_{n+${m}}$.`,
        choices,
        explain: `Esimerkki 3.37: $x^n_{n+1}=\\delta+x_n$ ja edelleen $x^n_{n+m}=m\\delta+x_n=${fr(val)}$. Toisin kuin stationaarisessa mallissa, ennuste ei palaa keskiarvoon.`,
        ref: 'Esimerkki 3.37', kind: 'any',
      });
    }
    const val = s2.mul(m);
    const wr = [
      fopt(s2, 'Tämä on yhden askeleen virhe. Satunnaiskulussa kaikki $\\psi_j=1$, joten virhe kasvaa lineaarisesti.', 'one-step'),
      fopt(s2.mul(m * m), 'Painot ovat ykkösiä, joten summa on $m\\sigma_w^2$, ei $m^2\\sigma_w^2$.', 'misread'),
      fopt(s2.mul(m - 1), 'Summassa on $m$ termiä ($j=0,\\dots,m-1$).', 'off-by-one'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'nonneg');
    return question({
      topic: 't10', level,
      prompt: `Satunnaiskulku ajautumalla $x_t=\\delta+x_{t-1}+w_t$, $\\sigma_w^2=${fr(s2)}$. Laske ${m} askeleen ennusteen keskineliövirhe $P^n_{n+${m}}$.`,
      choices,
      explain: `Esimerkki 3.37: $x_{n+m}=x_n+m\\delta+\\sum_{j=1}^mw_{n+j}$, joten $P^n_{n+m}=m\\sigma_w^2=${fr(val)}$. Virhe kasvaa rajatta, toisin kuin stationaarisella mallilla.`,
      ref: 'Esimerkki 3.37', kind: 'nonneg',
    });
  }
  if (level === 3) {
    // IMA(1,1): P ≈ σ²(1 + (m−1)(1−λ)²)
    const lam = rng.pick([F(1, 2), F(1, 3), F(2, 3), F(1, 4), F(3, 4), F(4, 5)]);
    const m = rng.int(2, 5);
    const val = s2.mul(ONE.add(F(m - 1).mul(ONE.sub(lam).pow(2))));
    const wr = [
      fopt(s2.mul(ONE.add(F(m - 1).mul(lam.mul(lam)))), 'ψ*-painot ovat $1-\\lambda$, eivät $\\lambda$.', 'misread'),
      fopt(s2.mul(m), 'Tämä olisi satunnaiskulun virhe ($\\lambda=0$).', 'misread'),
      fopt(s2.mul(ONE.add(ONE.sub(lam).pow(2))), 'Painoja $1-\\lambda$ on $m-1$ kappaletta.', 'step-off'),
      fopt(s2.mul(ONE.add(F(m - 1).mul(ONE.sub(lam)))), 'Painot pitää korottaa toiseen.', 'missing-square'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'nonneg');
    return question({
      topic: 't10', level,
      prompt: `IMA(1,1) $x_t=x_{t-1}+w_t-${fr(lam)}w_{t-1}$, $\\sigma_w^2=${fr(s2)}$. Laske ennustevirheen likiarvo $P^n_{n+${m}}\\approx\\sigma_w^2\\sum_{j=0}^{m-1}\\psi_j^{*2}$.`,
      choices,
      explain: `$\\psi^*(z)=(1-\\lambda z)/(1-z)$ antaa $\\psi_0^*=1$ ja $\\psi_j^*=1-\\lambda$, kun $j\\ge1$. Siis $P^n_{n+m}\\approx\\sigma_w^2\\big(1+(m-1)(1-\\lambda)^2\\big)=${fr(val)}$ (harjoitus 5.4, Esimerkki 3.38).`,
      ref: 'Esimerkki 3.38', kind: 'nonneg',
    });
  }
  if (level === 4) {
    // ARIMA(1,1,0): ψ*_j = (1−φ^{j+1})/(1−φ)
    const ph = rng.pick(PHIS);
    const j = rng.int(1, 3);
    const val = ONE.sub(ph.pow(j + 1)).div(ONE.sub(ph));
    const wr = [
      fopt(ph.pow(j), 'Tämä olisi stationaarisen AR(1):n paino; differointi kumuloi painot: $\\psi_j^*=\\sum_{k=0}^j\\phi^k$.', 'ar-ma-mix'),
      fopt(ONE, 'Tämä olisi satunnaiskulun paino ($\\phi=0$).', 'misread'),
      fopt(ONE.sub(ph.pow(j)).div(ONE.sub(ph)), 'Summassa on $j+1$ termiä: $1+\\phi+\\dots+\\phi^j$.', 'off-by-one'),
      fopt(ONE.add(ph.pow(j + 1)).div(ONE.add(ph)), 'Etumerkki: $\\psi^*(z)=1/((1-\\phi z)(1-z))$.', 'sign'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't10', level,
      prompt: `ARIMA(1,1,0) $(1-\\phi B)(1-B)x_t=w_t$, $\\phi=${fr(ph)}$. Laske ennustevirheen painon $\\psi_{${j}}^*$ arvo, kun $\\psi^*(z)=1/\\big((1-\\phi z)(1-z)\\big)$.`,
      choices,
      explain: `$\\psi^*(z)=\\sum_k\\phi^kz^k\\cdot\\sum_lz^l$, joten $\\psi_j^*=\\sum_{k=0}^j\\phi^k=\\frac{1-\\phi^{j+1}}{1-\\phi}=${fr(val)}$ (harjoitus 5.2d).`,
      ref: 'Luku 3.7', kind: 'any',
    });
  }
  // level 5 (kausimallit siirretty aiheeseen t11): ARIMA-ennusteet kuten tasoilla 3–4
  return { ...arima(rng, rng.chance(0.5) ? 3 : 4), level };
});

// ============================================================
// t9: Yule–Walker-yhtälöt (Määritelmä 3.10, Esimerkki 3.26, harjoitus 6.3)
// ============================================================
const YW_P1 = [F(1, 2), F(-1, 2), F(1, 3), F(2, 3), F(3, 4), F(-1, 3), F(1, 4), F(5, 4), F(-3, 4)];
const YW_P2 = [F(1, 4), F(-1, 4), F(1, 3), F(-1, 3), F(-1, 2), F(1, 5), F(-2, 5)];
const yuleWalker = withRetry((rng, level) => {
  if (level === 1 || level === 2) {
    const p1 = rng.pick(YW_P1), p2 = rng.pick(YW_P2);
    need(causalAR2([p1, p2]), 'causal');
    const r1 = p1.div(ONE.sub(p2)), r2v = p1.mul(r1).add(p2);
    const ar = `x_t=${sgnTerm(p1, 'x_{t-1}', true)}${sgnTerm(p2, 'x_{t-2}')}+w_t`;
    if (level === 1) {
      const askR2 = rng.chance(0.5);
      const val = askR2 ? r2v : r1;
      const wr = askR2 ? [
        fopt(p1.mul(p1).add(p2), 'Yule–Walker arvolla $h=2$ on $\\rho(2)=\\phi_1\\rho(1)+\\phi_2$, ei $\\phi_1^2+\\phi_2$ (se pätee vain, jos $\\rho(1)=\\phi_1$).', 'ar-order'),
        fopt(r1.mul(r1), 'AR(1):n sääntö $\\rho(2)=\\rho(1)^2$ ei päde AR(2):lle.', 'ar-order'),
        fopt(p2, 'Tämä on $\\phi_{22}$ eli PACF viiveellä 2, ei ACF.', 'acf-pacf-mix'),
        fopt(p1.mul(r1).sub(p2), 'Etumerkki: $+\\phi_2\\rho(0)=+\\phi_2$.', 'sign'),
      ] : [
        fopt(p1, 'AR(1):n tulos $\\rho(1)=\\phi$ ei päde AR(2):lle: yhtälössä on myös $\\phi_2\\rho(-1)=\\phi_2\\rho(1)$.', 'ar-order'),
        fopt(p1.div(ONE.add(p2)), 'Etumerkki: $\\rho(1)(1-\\phi_2)=\\phi_1$.', 'sign'),
        fopt(p1.add(p2), 'Yhtälö on $\\rho(1)=\\phi_1\\rho(0)+\\phi_2\\rho(-1)$, ja $\\rho(-1)=\\rho(1)$, ei $1$.', 'misread'),
        fopt(p1.div(ONE.sub(p2.mul(p2))), 'Nimittäjä on $1-\\phi_2$, ei $1-\\phi_2^2$.', 'wrong-denominator'),
      ];
      const choices = buildChoices(rng, fopt(val), wr, 'any');
      return question({
        topic: 't9', level,
        prompt: `Kausaalinen AR(2) $${ar}$. Laske Yule–Walker-yhtälöiden avulla $\\rho(${askR2 ? 2 : 1})$.`,
        choices,
        explain: `Kerro malli puolittain $x_{t-h}$:lla ja ota odotusarvo; kausaalisuuden vuoksi $E(w_tx_{t-h})=0$, kun $h\\ge1$. Jakamalla $\\gamma(0)$:lla saadaan $\\rho(h)=\\phi_1\\rho(h-1)+\\phi_2\\rho(h-2)$ (Määritelmä 3.10). Arvolla $h=1$: $\\rho(1)=\\phi_1+\\phi_2\\rho(1)$, joten $\\rho(1)=\\frac{\\phi_1}{1-\\phi_2}=${fr(r1)}$. Arvolla $h=2$: $\\rho(2)=\\phi_1\\rho(1)+\\phi_2=${fr(r2v)}$.`,
        ref: 'Määritelmä 3.10, Esimerkki 3.10', kind: 'any',
        oracle: { type: 'rho', phi: [p1.toNumber(), p2.toNumber()], theta: [], h: askR2 ? 2 : 1 },
      });
    }
    // level 2: γ(0) yhtälöstä σ_w² = γ(0)(1 − φ1ρ(1) − φ2ρ(2))
    const s2 = F(rng.int(1, 6));
    const k = ONE.sub(p1.mul(r1)).sub(p2.mul(r2v));
    const val = s2.div(k);
    const wr = [
      fopt(s2.mul(k), 'Kaava väärin päin: $\\sigma_w^2=\\gamma(0)\\,(1-\\phi_1\\rho(1)-\\phi_2\\rho(2))$, joten $\\gamma(0)$ saadaan jakamalla.', 'inverse'),
      fopt(s2.div(ONE.sub(p1.mul(p1)).sub(p2.mul(p2))), 'Tämä olisi $\\sigma_w^2/(1-\\phi_1^2-\\phi_2^2)$. Kertoimet kerrotaan autokorrelaatioilla $\\rho(1)$ ja $\\rho(2)$, ei kertoimilla itsellään.', 'ar-order'),
      fopt(s2.div(ONE.sub(p1.mul(p1))), 'AR(1):n kaava $\\sigma_w^2/(1-\\phi^2)$ ei päde AR(2):lle.', 'ar-order'),
      fopt(s2, 'Prosessin varianssi on suurempi kuin kohinan varianssi.', 'misread'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'nonneg');
    return question({
      topic: 't9', level,
      prompt: `Kausaalinen AR(2) $${ar}$, $\\sigma_w^2=${fr(s2)}$. Laske $\\gamma(0)$ Yule–Walker-yhtälöiden avulla.`,
      choices,
      explain: `Ensin $\\rho(1)=\\phi_1/(1-\\phi_2)=${fr(r1)}$ ja $\\rho(2)=\\phi_1\\rho(1)+\\phi_2=${fr(r2v)}$. Arvolla $h=0$ (Määritelmä 3.10): $\\sigma_w^2=\\gamma(0)-\\phi_1\\gamma(1)-\\phi_2\\gamma(2)=\\gamma(0)\\big(1-\\phi_1\\rho(1)-\\phi_2\\rho(2)\\big)$. Siis $\\gamma(0)=\\frac{${fr(s2)}}{${fr(k)}}=${fr(val)}$.`,
      ref: 'Määritelmä 3.10', kind: 'nonneg',
      oracle: { type: 'gamma', phi: [p1.toNumber(), p2.toNumber()], theta: [], h: 0, s2: s2.toNumber() },
    });
  }
  if (level === 3 || level === 4) {
    const r1 = F(rng.int(-8, 8), 10), r2v = F(rng.int(-6, 8), 10);
    need(!r1.isZero(), 'r1');
    const d = ONE.sub(r1.mul(r1));
    const p1 = r1.mul(ONE.sub(r2v)).div(d), p2 = r2v.sub(r1.mul(r1)).div(d);
    need(causalAR2([p1, p2]) && !p2.isZero() && !p1.isZero(), 'causal');
    if (level === 3) {
      const ask1 = rng.chance(0.5);
      const val = ask1 ? p1 : p2;
      const wr = ask1 ? [
        fopt(r1, 'AR(1):n estimaatti $\\hat\\phi=\\hat\\rho(1)$ ei päde AR(2):lle.', 'ar-order'),
        fopt(r1.mul(ONE.sub(r2v)), 'Unohdit nimittäjän $1-\\hat\\rho(1)^2$ (matriisin $\\hat R_2$ determinantti).', 'forgot-denominator'),
        fopt(r1.mul(ONE.add(r2v)).div(d), 'Etumerkki: $\\hat\\phi_1=\\hat\\rho(1)(1-\\hat\\rho(2))/(1-\\hat\\rho(1)^2)$.', 'sign'),
        fopt(p2, 'Laskit $\\hat\\phi_2$:n.', 'misread'),
      ] : [
        fopt(r2v, 'Tämä on $\\hat\\rho(2)$; $\\hat\\phi_2$ on otos-PACF $\\hat\\phi_{22}$.', 'acf-pacf-mix'),
        fopt(r2v.sub(r1.mul(r1)), 'Unohdit nimittäjän $1-\\hat\\rho(1)^2$.', 'forgot-denominator'),
        fopt(r1.mul(r1).sub(r2v).div(d), 'Etumerkki väärin.', 'sign'),
        fopt(p1, 'Laskit $\\hat\\phi_1$:n.', 'misread'),
      ];
      const choices = buildChoices(rng, fopt(val), wr, 'any');
      return question({
        topic: 't9', level,
        prompt: `AR(2)-mallin sovituksessa otosautokorrelaatiot ovat $\\hat\\rho(1)=${fr(r1)}$ ja $\\hat\\rho(2)=${fr(r2v)}$. Ratkaise Yule–Walker-estimaatti $\\hat\\phi_${ask1 ? 1 : 2}$ yhtälöryhmästä $\\hat R_2\\hat\\phi=\\hat\\rho_2$.`,
        choices,
        explain: `Yhtälöt (3.99): $\\hat\\rho(1)=\\phi_1+\\phi_2\\hat\\rho(1)$ ja $\\hat\\rho(2)=\\phi_1\\hat\\rho(1)+\\phi_2$, eli $\\begin{pmatrix}1&\\hat\\rho(1)\\\\\\hat\\rho(1)&1\\end{pmatrix}\\begin{pmatrix}\\phi_1\\\\\\phi_2\\end{pmatrix}=\\begin{pmatrix}\\hat\\rho(1)\\\\\\hat\\rho(2)\\end{pmatrix}$. Cramerin säännöllä $\\hat\\phi_1=\\frac{\\hat\\rho(1)(1-\\hat\\rho(2))}{1-\\hat\\rho(1)^2}=${fr(p1)}$ ja $\\hat\\phi_2=\\frac{\\hat\\rho(2)-\\hat\\rho(1)^2}{1-\\hat\\rho(1)^2}=${fr(p2)}$ (Esimerkki 3.26).`,
        ref: 'Määritelmä 3.10, Esimerkki 3.26', kind: 'any',
      });
    }
    // level 4: σ̂_w² = γ̂(0)(1 − φ̂1ρ̂(1) − φ̂2ρ̂(2))
    const g0 = F(rng.int(2, 12));
    const k = ONE.sub(p1.mul(r1)).sub(p2.mul(r2v));
    const val = g0.mul(k);
    const wr = [
      fopt(g0.mul(ONE.sub(r1.mul(r1))), 'Tämä on AR(1):n kaava $\\hat\\gamma(0)(1-\\hat\\rho(1)^2)$. AR(2):ssa vähennetään $\\hat\\phi_1\\hat\\rho(1)+\\hat\\phi_2\\hat\\rho(2)$.', 'ar-order'),
      fopt(g0.mul(ONE.sub(p1.mul(p1)).sub(p2.mul(p2))), 'Kertoimet kerrotaan autokorrelaatioilla, ei itsellään: $1-\\hat\\phi_1\\hat\\rho(1)-\\hat\\phi_2\\hat\\rho(2)$.', 'misread'),
      fopt(g0.div(k), 'Kerro, älä jaa: $\\hat\\sigma_w^2=\\hat\\gamma(0)(1-\\hat\\rho_2^\\top\\hat\\phi)$.', 'inverse'),
      fopt(g0.mul(ONE.add(p1.mul(r1)).add(p2.mul(r2v))), 'Etumerkki väärin.', 'sign'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'nonneg');
    return question({
      topic: 't9', level,
      prompt: `AR(2): $\\hat\\gamma(0)=${fr(g0)}$, $\\hat\\rho(1)=${fr(r1)}$ ja $\\hat\\rho(2)=${fr(r2v)}$, jolloin Yule–Walker antaa $\\hat\\phi_1=${fr(p1)}$ ja $\\hat\\phi_2=${fr(p2)}$. Laske $\\hat\\sigma_w^2$.`,
      choices,
      explain: `Määritelmä 3.10 ja kaava (3.99): $\\hat\\sigma_w^2=\\hat\\gamma(0)\\big(1-\\hat\\phi_1\\hat\\rho(1)-\\hat\\phi_2\\hat\\rho(2)\\big)=${fr(g0)}\\cdot${fr(k)}=${fr(val)}$ (vrt. Esimerkki 3.26).`,
      ref: 'Määritelmä 3.10, Esimerkki 3.26', kind: 'nonneg',
    });
  }
  // level 5: PACF Yule–Walker-yhtälöistä (harjoitus 6.3): φ22 = (ρ(2) − ρ(1)²)/(1 − ρ(1)²)
  const th = rng.pick(THETAS);
  const r1 = th.div(ONE.add(th.mul(th)));
  const askMa = rng.chance(0.6);
  if (askMa) {
    const val = r1.mul(r1).neg().div(ONE.sub(r1.mul(r1)));
    const wr = [
      fopt(ZERO, 'MA(1):n ACF katkeaa ($\\rho(2)=0$), mutta PACF ei: $\\phi_{22}=-\\rho(1)^2/(1-\\rho(1)^2)\\neq0$.', 'acf-pacf-mix'),
      fopt(r1, 'Tämä on $\\phi_{11}=\\rho(1)$.', 'misread'),
      fopt(r1.mul(r1).neg(), 'Unohdit nimittäjän $1-\\rho(1)^2$.', 'forgot-denominator'),
      fopt(r1.mul(r1).div(ONE.sub(r1.mul(r1))), 'Etumerkki: osoittaja on $\\rho(2)-\\rho(1)^2=-\\rho(1)^2$.', 'sign'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't9', level,
      prompt: `MA(1) $x_t=w_t${th.lt(ZERO) ? '-' : '+'}${S(th.abs())}w_{t-1}$. Laske osittaisautokorrelaatio $\\phi_{22}$ Yule–Walker-yhtälöiden avulla (harjoitus 6.3).`,
      choices,
      explain: `$\\phi_{22}$ on viimeinen kerroin, kun $x_t$ ennustetaan arvoilla $x_{t-1},x_{t-2}$: se ratkeaa yhtälöistä $\\rho(1)=\\phi_{21}+\\phi_{22}\\rho(1)$ ja $\\rho(2)=\\phi_{21}\\rho(1)+\\phi_{22}$. Siis $\\phi_{22}=\\frac{\\rho(2)-\\rho(1)^2}{1-\\rho(1)^2}$. MA(1):lle $\\rho(1)=\\theta/(1+\\theta^2)=${fr(r1)}$ ja $\\rho(2)=0$, joten $\\phi_{22}=\\frac{-\\theta^2}{1+\\theta^2+\\theta^4}=${fr(val)}$.`,
      ref: 'Määritelmä 3.10, Ominaisuus 3.4', kind: 'any',
      oracle: { type: 'pacf', phi: [], theta: [th.toNumber()], h: 2 },
    });
  }
  // AR(2): ρ(3) rekursiolla
  const p1 = rng.pick(YW_P1), p2 = rng.pick(YW_P2);
  need(causalAR2([p1, p2]), 'causal');
  const q1 = p1.div(ONE.sub(p2)), q2 = p1.mul(q1).add(p2), q3 = p1.mul(q2).add(p2.mul(q1));
  const wr = [
    fopt(p1.pow(3), 'AR(1):n sääntö $\\rho(h)=\\phi^h$ ei päde AR(2):lle.', 'ar-order'),
    fopt(p1.mul(q2), 'Termi $\\phi_2\\rho(1)$ unohtui.', 'missing-term'),
    fopt(q1.pow(3), 'Vain AR(1):ssä $\\rho(3)=\\rho(1)^3$.', 'ar-order'),
    fopt(p1.mul(q2).sub(p2.mul(q1)), 'Etumerkki: $\\rho(3)=\\phi_1\\rho(2)+\\phi_2\\rho(1)$.', 'sign'),
  ];
  const choices = buildChoices(rng, fopt(q3), wr, 'any');
  return question({
    topic: 't9', level,
    prompt: `Kausaalinen AR(2) $x_t=${sgnTerm(p1, 'x_{t-1}', true)}${sgnTerm(p2, 'x_{t-2}')}+w_t$. Laske $\\rho(3)$ Yule–Walker-yhtälöillä.`,
    choices,
    explain: `$\\rho(h)=\\phi_1\\rho(h-1)+\\phi_2\\rho(h-2)$, kun $h\\ge1$. Siis $\\rho(1)=\\phi_1/(1-\\phi_2)=${fr(q1)}$, $\\rho(2)=\\phi_1\\rho(1)+\\phi_2=${fr(q2)}$ ja $\\rho(3)=\\phi_1\\rho(2)+\\phi_2\\rho(1)=${fr(q3)}$.`,
    ref: 'Määritelmä 3.10, Esimerkki 3.10', kind: 'any',
    oracle: { type: 'rho', phi: [p1.toNumber(), p2.toNumber()], theta: [], h: 3 },
  });
});

// ============================================================
// t11: Kausittaiset ARMA-mallit (Luku 3.9, s. 157–160; Esimerkit 3.42–3.43, Taulukko 3.2)
// ============================================================
const SPHIS = [F(1, 2), F(-1, 2), F(2, 3), F(-2, 3), F(3, 4), F(4, 5), F(-3, 4), F(1, 3)];
const seasPhi = (s, Ph) => { const a = Array(s).fill(0); a[s - 1] = Ph.toNumber(); return a; };
const pm = (c, body) => `${c.lt(ZERO) ? '-' : '+'}${S(c.abs())}${body}`;
const seasonal = withRetry((rng, level) => {
  if (level === 1) {
    // kausi-AR(1): ρ(ks) = Φ^k
    const Ph = rng.pick(SPHIS), s = rng.pick([4, 12]), k = rng.int(1, 3);
    const val = Ph.pow(k);
    const wr = [
      fopt(Ph.pow(k * s), `Viiveellä $ks$ korrelaatio on $\\Phi^k$, ei $\\Phi^{ks}$: kausi-AR etenee kausiaskelin.`, 'misread'),
      fopt(Ph.mul(k), 'Potenssi, ei monikerta: $\\rho(ks)=\\Phi^k$.', 'linear-growth'),
      fopt(ZERO, 'Kausi-AR:n ACF ei katkea, vaan vaimenee kausiviiveillä $s,2s,\\dots$ (Taulukko 3.2).', 'ar-ma-mix'),
      fopt(Ph.pow(k + 1), 'Yksi potenssi liikaa.', 'step-off'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't11', level,
      prompt: `Kausi-AR(1) $x_t=${S(Ph)}x_{t-${s}}+w_t$ eli ARIMA$(0,0,0)\\times(1,0,0)_{${s}}$. Laske $\\rho(${s * k})$.`,
      choices,
      explain: `Esimerkki 3.42: kerro malli $x_{t-h}$:lla ja ota odotusarvo, jolloin $\\gamma(h)=\\Phi\\gamma(h-${s})$, kun $h\\ge1$. Siis $\\rho(${s}k)=\\Phi^k$ ja muilla viiveillä ACF on nolla. Tässä $\\rho(${s * k})=(${fr(Ph)})^{${k}}=${fr(val)}$.`,
      ref: 'Esimerkki 3.42', kind: 'any',
      oracle: { type: 'rho', phi: seasPhi(s, Ph), theta: [], h: s * k },
    });
  }
  if (level === 2) {
    // kausi-MA(1): ρ(s) = Θ/(1+Θ²), muut nollia
    const Th = rng.pick(THETAS), s = rng.pick([4, 12]);
    const askS = rng.chance(0.6);
    const h = askS ? s : rng.pick([1, s - 1, s + 1, 2 * s]);
    const val = askS ? Th.div(ONE.add(Th.mul(Th))) : ZERO;
    const wr = askS ? [
      fopt(Th, 'Unohdit nimittäjän $1+\\Theta^2$.', 'forgot-denominator'),
      fopt(ZERO, 'Kausi-MA:n ACF on nollasta poikkeava viiveellä $s$.', 'misread'),
      fopt(Th.mul(Th).div(ONE.add(Th.mul(Th))), 'Osoittajassa on $\\Theta$, ei $\\Theta^2$.', 'misread'),
      fopt(Th.div(ONE.add(Th)), 'Nimittäjä on $1+\\Theta^2$.', 'wrong-denominator'),
    ] : [
      fopt(Th.div(ONE.add(Th.mul(Th))), `Kausi-MA(1):n ACF on nollasta poikkeava vain viiveellä $s=${s}$.`, 'misread'),
      fopt(Th, 'Vain viive $s$ jakaa kohinatermin.', 'misread'),
      fopt(Th.pow(2), 'MA-mallin ACF katkeaa; geometrista vaimenemista ei ole.', 'ar-ma-mix'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't11', level,
      prompt: `Kausi-MA(1) $x_t=w_t${pm(Th, `w_{t-${s}}`)}$ eli ARIMA$(0,0,0)\\times(0,0,1)_{${s}}$. Laske $\\rho(${h})$.`,
      choices,
      explain: `Kuten MA(1):ssä, mutta viive on $s$ (s. 159): $\\gamma(0)=(1+\\Theta^2)\\sigma_w^2$, $\\gamma(\\pm${s})=\\Theta\\sigma_w^2$ ja muut ovat nollia. Siis $\\rho(${s})=\\Theta/(1+\\Theta^2)$ ja $\\rho(${h})=${fr(val)}$. ACF katkeaa viiveen $Qs$ jälkeen (Taulukko 3.2).`,
      ref: 'Taulukko 3.2', kind: 'any',
      oracle: { type: 'rho', phi: [], theta: [...Array(s - 1).fill(0), Th.toNumber()], h },
    });
  }
  if (level === 3) {
    // kausi-AR(1): γ(0), γ(ks) tai nolla ei-kausiviiveellä
    const Ph = rng.pick(SPHIS), s = rng.pick([4, 12]), s2 = F(rng.int(1, 5));
    const g0 = s2.div(ONE.sub(Ph.mul(Ph)));
    const v = rng.pick(['g0', 'gk', 'zero']);
    const k = rng.int(1, 2);
    const h = v === 'g0' ? 0 : v === 'gk' ? s * k : rng.pick([1, 2, s - 1, s + 1]);
    const val = v === 'g0' ? g0 : v === 'gk' ? g0.mul(Ph.pow(k)) : ZERO;
    const wr = v === 'g0' ? [
      fopt(s2.div(ONE.sub(Ph)), 'Neliö unohtui: $\\gamma(0)=\\sigma_w^2/(1-\\Phi^2)$.', 'missing-square'),
      fopt(s2, 'Prosessin varianssi on suurempi kuin kohinan: $\\gamma(0)=\\Phi^2\\gamma(0)+\\sigma_w^2$.', 'misread'),
      fopt(s2.mul(ONE.add(Ph.mul(Ph))), 'Tämä olisi kausi-MA(1):n varianssi $(1+\\Theta^2)\\sigma_w^2$.', 'ar-ma-mix'),
      fopt(s2.div(ONE.add(Ph.mul(Ph))), 'Etumerkki: $(1-\\Phi^2)\\gamma(0)=\\sigma_w^2$.', 'sign'),
    ] : v === 'gk' ? [
      fopt(s2.mul(Ph.pow(k)), 'Unohdit nimittäjän $1-\\Phi^2$: $\\gamma(ks)=\\sigma_w^2\\Phi^k/(1-\\Phi^2)$.', 'forgot-denominator'),
      fopt(Ph.pow(k), 'Tämä on autokorrelaatio $\\rho(ks)$. Autokovarianssi on $\\gamma(0)\\Phi^k$.', 'acf-vs-acvf'),
      fopt(g0.mul(Ph.pow(k * s)), 'Eksponentti on kausiaskelten määrä $k$, ei viive $ks$.', 'misread'),
      fopt(g0, 'Tämä on $\\gamma(0)$.', 'misread'),
    ] : [
      fopt(g0.mul(Ph.pow(h)), 'Käsittelit mallia tavallisena AR(1):nä. Kausi-AR(1):ssä riippuvuus kulkee vain kausiviiveillä $s,2s,\\dots$', 'misread'),
      fopt(g0.mul(Ph), 'Ei-kausiviiveillä $\\gamma(h)=0$: esim. $\\gamma(1)=\\Phi\\gamma(1-s)$ ja $\\gamma(s-1)=\\Phi\\gamma(1)$ antavat $\\gamma(1)(1-\\Phi^2)=0$.', 'misread'),
      fopt(g0, 'Tämä on $\\gamma(0)$.', 'misread'),
      fopt(s2.mul(Ph), 'Ei-kausiviiveillä autokovarianssi on nolla.', 'misread'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't11', level,
      prompt: `Kausi-AR(1) $x_t=${S(Ph)}x_{t-${s}}+w_t$, $\\sigma_w^2=${fr(s2)}$. Laske $\\gamma(${h})$.`,
      choices,
      explain: v === 'zero'
        ? `S. 159: $\\gamma(h)=\\Phi\\gamma(h-${s})$, kun $h\\ge1$. Esimerkiksi $\\gamma(1)=\\Phi\\gamma(${1 - s})=\\Phi\\gamma(${s - 1})$ ja $\\gamma(${s - 1})=\\Phi\\gamma(-1)=\\Phi\\gamma(1)$, joten $\\gamma(1)(1-\\Phi^2)=0$ ja $\\gamma(1)=0$. Samoin kaikki viiveet, jotka eivät ole jakson ${s} monikertoja, antavat nollan: $\\gamma(${h})=0$.`
        : `S. 159: varianssi yhtälöstä $\\gamma(0)=\\Phi^2\\gamma(0)+\\sigma_w^2$, joten $\\gamma(0)=\\sigma_w^2/(1-\\Phi^2)=${fr(g0)}$, ja $\\gamma(${s}k)=\\sigma_w^2\\Phi^k/(1-\\Phi^2)$. Tässä $\\gamma(${h})=${fr(val)}$.`,
      ref: 'Esimerkki 3.42', kind: 'any',
      oracle: { type: 'gamma', phi: seasPhi(s, Ph), theta: [], h, s2: s2.toNumber() },
    });
  }
  // ARMA(0,1)×(1,0)_12: x_t = Φx_{t-12} + w_t + θw_{t-1} (Esimerkki 3.43)
  const Ph = rng.pick(SPHIS), th = rng.pick(THETAS);
  const model = `x_t=${S(Ph)}x_{t-12}+w_t${pm(th, 'w_{t-1}')}`;
  const c = th.div(ONE.add(th.mul(th)));
  if (level === 4) {
    const v = rng.pick(['near', 'near', 'season', 'zero']);
    const k = rng.int(v === 'near' ? 0 : 1, 2);
    const h = v === 'near' ? (k === 0 ? 1 : 12 * k + rng.pick([-1, 1])) : v === 'season' ? 12 * k : rng.pick([2, 6, 10, 14]);
    const val = v === 'near' ? c.mul(Ph.pow(k)) : v === 'season' ? Ph.pow(k) : ZERO;
    const wr = v === 'near' ? [
      fopt(th.mul(Ph.pow(k)), 'Unohdit nimittäjän $1+\\theta^2$.', 'forgot-denominator'),
      fopt(k ? c : c.mul(Ph), k ? `Viiveellä $12h\\pm1$ korrelaatio on $\\rho(1)\\Phi^h$; kerroin $\\Phi^{${k}}$ unohtui.` : 'Viiveellä 1 korrelaatio on tavallisen MA(1):n $\\theta/(1+\\theta^2)$ ilman $\\Phi$:tä.', 'missing-factor'),
      fopt(Ph.pow(k || 1), 'Tämä on kausiviiveen $12h$ korrelaatio $\\Phi^h$.', 'misread'),
      fopt(ZERO, 'Viiveet $12h\\pm1$ eivät ole nollia: MA-termi levittää kausikorrelaation naapuriviiveille.', 'misread'),
      fopt(c.mul(Ph.pow(k + 1)), 'Yksi potenssi liikaa.', 'step-off'),
    ] : v === 'season' ? [
      fopt(c.mul(Ph.pow(k)), 'Tämä on naapuriviiveen $12h\\pm1$ korrelaatio.', 'misread'),
      fopt(Ph.pow(k).mul(ONE.add(th.mul(th))), 'Kausiviiveellä $\\gamma(12h)=\\Phi^h\\gamma(0)$, joten $\\rho(12h)=\\Phi^h$.', 'misread'),
      fopt(Ph.pow(12 * k), 'Eksponentti on kausiaskelten määrä.', 'misread'),
      fopt(Ph.mul(k), 'Potenssi, ei monikerta.', 'linear-growth'),
    ] : [
      fopt(c, 'Vain viiveet $1$, $12h$ ja $12h\\pm1$ ovat nollasta poikkeavia.', 'misread'),
      fopt(Ph, 'Viive ei ole kausiviive.', 'misread'),
      fopt(c.mul(Ph), 'Viive ei ole muotoa $12h\\pm1$.', 'misread'),
      fopt(th.mul(th), 'Viive ei ole muotoa $12h\\pm1$.', 'misread'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't11', level,
      prompt: `Kausimalli ARMA$(0,1)\\times(1,0)_{12}$: $${model}$. Laske $\\rho(${h})$.`,
      choices,
      explain: `Esimerkki 3.43: kun malli kerrotaan $x_{t-h}$:lla, saadaan $\\gamma(1)=\\Phi\\gamma(11)+\\theta\\sigma_w^2$ ja $\\gamma(h)=\\Phi\\gamma(h-12)$, kun $h\\ge2$. Siitä $\\rho(12h)=\\Phi^h$, $\\rho(12h-1)=\\rho(12h+1)=\\frac{\\theta}{1+\\theta^2}\\Phi^h$ ja muut ovat nollia. Tässä $\\theta/(1+\\theta^2)=${fr(c)}$, joten $\\rho(${h})=${fr(val)}$.`,
      ref: 'Esimerkki 3.43', kind: 'any',
      oracle: { type: 'rho', phi: seasPhi(12, Ph), theta: [th.toNumber()], h },
    });
  }
  // level 5: γ(0) tai γ(1) sekamallissa, tai kausi-AR(1):n PACF
  const s2 = F(rng.int(1, 5));
  const v = rng.pick(['g0', 'g1', 'pacf']);
  if (v === 'pacf') {
    const s = rng.pick([4, 12]);
    const atS = rng.chance(0.6);
    const h = atS ? s : rng.pick([s - 1, s + 1, 2 * s]);
    const val = atS ? Ph : ZERO;
    const wr = atS ? [
      fopt(ZERO, 'PACF katkeaa vasta viiveen $Ps=s$ jälkeen; viiveellä $s$ se on $\\Phi$.', 'acf-pacf-mix'),
      fopt(Ph.mul(Ph), 'Viiveellä $s$ PACF on kerroin $\\Phi$ itse (AR($s$):n viimeinen kerroin).', 'misread'),
      fopt(Ph.div(ONE.add(Ph.mul(Ph))), 'Tämä olisi MA-tyyppinen lauseke.', 'ar-ma-mix'),
      fopt(Ph.neg(), 'Etumerkki: $\\phi_{ss}=\\Phi$.', 'sign'),
    ] : [
      fopt(Ph, `PACF on $\\Phi$ vain viiveellä ${s}; kausi-AR(1) on AR(${s}), jonka PACF katkeaa viiveen ${s} jälkeen ja on nolla muilla viiveillä.`, 'acf-pacf-mix'),
      fopt(Ph.pow(2), `ACF:ssä $\\rho(${2 * s})=\\Phi^2$, mutta PACF katkeaa.`, 'acf-pacf-mix'),
      fopt(Ph.neg(), `Viiveellä ${h} PACF on nolla; etumerkin vaihto ei tee siitä nollasta poikkeavaa.`, 'sign'),
    ];
    const choices = buildChoices(rng, fopt(val), wr, 'any');
    return question({
      topic: 't11', level,
      prompt: `Kausi-AR(1) $x_t=${S(Ph)}x_{t-${s}}+w_t$. Mikä on osittaisautokorrelaatio $\\phi_{${hh(h)}}$?`,
      choices,
      explain: `Kausi-AR(1) on AR(${s})-malli, jonka ainoa nollasta poikkeava kerroin on $\\phi_{${s}}=\\Phi$. AR($p$):n PACF on viiveellä $p$ viimeinen kerroin ja katkeaa sen jälkeen, ja välissä olevilla viiveillä se on nolla. Siis $\\phi_{${hh(s)}}=\\Phi$ ja muuten nolla (Taulukko 3.2: PACF katkeaa viiveen $Ps$ jälkeen). Tässä $\\phi_{${hh(h)}}=${fr(val)}$.`,
      ref: 'Taulukko 3.2', kind: 'any',
      oracle: { type: 'pacf', phi: seasPhi(s, Ph), theta: [], h },
    });
  }
  const g0 = ONE.add(th.mul(th)).mul(s2).div(ONE.sub(Ph.mul(Ph)));
  const g1 = th.mul(s2).div(ONE.sub(Ph.mul(Ph)));
  const val = v === 'g0' ? g0 : g1;
  const wr = v === 'g0' ? [
    fopt(ONE.add(th.mul(th)).mul(s2), 'Unohdit AR-osan: $\\gamma(0)=\\Phi^2\\gamma(0)+(1+\\theta^2)\\sigma_w^2$.', 'missing-term'),
    fopt(s2.div(ONE.sub(Ph.mul(Ph))), 'MA-termin varianssi $\\theta^2\\sigma_w^2$ unohtui.', 'missing-term'),
    fopt(ONE.add(th).mul(s2).div(ONE.sub(Ph.mul(Ph))), 'Neliö unohtui: $1+\\theta^2$.', 'missing-square'),
    fopt(ONE.add(th.mul(th)).mul(s2).div(ONE.sub(Ph)), 'Neliö unohtui: $1-\\Phi^2$.', 'missing-square'),
  ] : [
    fopt(th.mul(s2), 'Unohdit tekijän $1/(1-\\Phi^2)$: $\\gamma(1)=\\Phi\\gamma(11)+\\theta\\sigma_w^2$ ja $\\gamma(11)=\\Phi\\gamma(1)$.', 'forgot-denominator'),
    fopt(th.div(ONE.add(th.mul(th))), 'Tämä on autokorrelaatio $\\rho(1)$.', 'acf-vs-acvf'),
    fopt(g0, 'Tämä on $\\gamma(0)$.', 'misread'),
    fopt(th.mul(s2).div(ONE.sub(Ph)), 'Neliö unohtui: $1-\\Phi^2$.', 'missing-square'),
  ];
  const choices = buildChoices(rng, fopt(val), wr, 'any');
  return question({
    topic: 't11', level,
    prompt: `Kausimalli ARMA$(0,1)\\times(1,0)_{12}$: $${model}$, $\\sigma_w^2=${fr(s2)}$. Laske $\\gamma(${v === 'g0' ? 0 : 1})$.`,
    choices,
    explain: v === 'g0'
      ? `Esimerkki 3.43: $x_{t-12}$, $w_t$ ja $w_{t-1}$ ovat korreloimattomia, joten varianssi molemmin puolin antaa $\\gamma(0)=\\Phi^2\\gamma(0)+\\sigma_w^2+\\theta^2\\sigma_w^2$ eli $\\gamma(0)=\\frac{1+\\theta^2}{1-\\Phi^2}\\sigma_w^2=${fr(val)}$.`
      : `Esimerkki 3.43: kertomalla $x_{t-1}$:llä $\\gamma(1)=\\Phi\\gamma(11)+\\theta\\sigma_w^2$, ja kertomalla $x_{t-11}$:llä $\\gamma(11)=\\Phi\\gamma(-1)=\\Phi\\gamma(1)$. Siis $\\gamma(1)(1-\\Phi^2)=\\theta\\sigma_w^2$ ja $\\gamma(1)=\\frac{\\theta\\sigma_w^2}{1-\\Phi^2}=${fr(val)}$.`,
    ref: 'Esimerkki 3.43', kind: 'any',
    oracle: { type: 'gamma', phi: seasPhi(12, Ph), theta: [th.toNumber()], h: v === 'g0' ? 0 : 1, s2: s2.toNumber() },
  });
});

export const generators = [
  { id: 'white-noise', topic: 't1', title: 'Valkoinen kohina ja kovarianssit', generate: whiteNoise },
  { id: 'random-walk', topic: 't2', title: 'Satunnaiskulku', generate: randomWalk },
  { id: 'sample-acf', topic: 't3', title: 'Otos-ACF:n rajat', generate: sampleAcf },
  { id: 'sample-ci', topic: 't3', title: 'Luottamusvälit', generate: sampleCi },
  { id: 'ols', topic: 't4', title: 'PNS ja regressorien muunnos', generate: ols },
  { id: 'differencing', topic: 't4', title: 'Differointi', generate: differencing },
  { id: 'ar1', topic: 't5', title: 'AR(1)', generate: ar1 },
  { id: 'ma1', topic: 't5', title: 'MA(1)', generate: ma1 },
  { id: 'arma-causal', topic: 't6', title: 'Kausaalisuus ja kääntyvyys', generate: armaCausal },
  { id: 'ar2', topic: 't6', title: 'AR(2): juuret, ehdot ja ACF', generate: ar2 },
  { id: 'arma11', topic: 't6', title: 'ARMA(1,1): ψ-painot ja ACF', generate: arma11 },
  { id: 'acf-identify', topic: 't7', title: 'Mallin tunnistus ACF/PACF', generate: acfIdentify },
  { id: 'pacf', topic: 't7', title: 'PACF:n arvot', generate: pacf },
  { id: 'ar1-forecast', topic: 't8', title: 'AR(1)-ennuste', generate: ar1Forecast },
  { id: 'forecast', topic: 't8', title: 'ARMA-ennusteet', generate: forecast },
  { id: 'estimation', topic: 't9', title: 'Estimointi', generate: estimation },
  { id: 'yule-walker', topic: 't9', title: 'Yule–Walker-yhtälöt', generate: yuleWalker },
  { id: 'cochrane-orcutt', topic: 't10', title: 'Cochrane–Orcutt', generate: cochraneOrcutt },
  { id: 'arima', topic: 't10', title: 'ARIMA-ennusteet', generate: arima },
  { id: 'seasonal', topic: 't11', title: 'Kausi-ARMA: ACF ja PACF', generate: seasonal },
];

export const errorLabels = {
  'forgot-denominator': 'Nimittäjä unohtui',
  'wrong-denominator': 'Väärä nimittäjä',
  'sign': 'Etumerkkivirhe',
  'ar-ma-mix': 'AR ja MA sekaisin',
  'ar-rw-mix': 'AR(1) ja satunnaiskulku sekaisin',
  'ar-order': 'AR(1):n kaava AR(2):lle',
  'acf-vs-acvf': 'Autokorrelaatio ja autokovarianssi sekaisin',
  'acf-pacf-mix': 'ACF ja PACF sekaisin',
  'missing-term': 'Termi unohtui',
  'missing-factor': 'Tekijä unohtui',
  'missing-square': 'Neliö unohtui',
  'missing-sqrt': 'Neliöjuuri unohtui',
  'invertibility': 'Kääntyvyysehto unohtui',
  'inverse': 'Käänteinen suhde',
  'linear-growth': 'Kerroin potenssin sijaan',
  'step-off': 'Askelia yksi liikaa tai liian vähän',
  'root-condition': 'Juuriehto väärin',
  'causal-vs-invertible': 'Kausaalisuus ja kääntyvyys sekaisin',
  'stationary-thinking': 'Epästationaarista käsitelty stationaarisena',
  'decay': 'Oletettu vaimeneminen',
  'centering': 'Keskistys unohtui',
  'order': 'Väärä kertaluku',
  'sqrt-n': '$\\sqrt n$ ja $n$ sekaisin',
  'one-sd': 'Yksi keskihajonta kahden sijaan',
  'off-by-one': 'Yhden virhe',
  'one-step': 'Vain yksi askel',
  'long-run-approx': 'Raja-arvo äärellisen sijaan',
  'naive': 'Naiivi ennuste',
  'forgot-mean': 'Keskiarvo unohtui',
  'level-vs-diff': 'Taso ja differenssi sekaisin',
  'trend-vs-rw': 'Trendimalli ja satunnaiskulku sekaisin',
  'overdifferencing': 'Differoidun kohinan korrelaatio unohtui',
  'misread': 'Väärä suure',
};

export default { course: 'ms-c2128', generators, errorLabels };
