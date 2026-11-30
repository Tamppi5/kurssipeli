// Tarkka rationaaliaritmetiikka BigIntillä.
// Kaikki generaattorien laskut tehdään tällä, jotta oikea vastaus on aina täsmälleen oikein.

function bgcd(a, b) {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b) [a, b] = [b, a % b];
  return a;
}

export class Fraction {
  constructor(n, d = 1n) {
    n = BigInt(n);
    d = BigInt(d);
    if (d === 0n) throw new Error('Fraction: nimittäjä 0');
    if (d < 0n) { n = -n; d = -d; }
    const g = bgcd(n, d) || 1n;
    this.n = n / g;
    this.d = d / g;
  }
  static of(x, d) {
    if (x instanceof Fraction) return x;
    if (d !== undefined) return new Fraction(x, d);
    if (typeof x === 'number') {
      if (!Number.isInteger(x)) throw new Error('Fraction.of: ei kokonaisluku ' + x);
      return new Fraction(BigInt(x), 1n);
    }
    if (typeof x === 'bigint') return new Fraction(x, 1n);
    if (typeof x === 'string') {
      const m = x.trim().match(/^(-?\d+)(?:\/(\d+))?$/);
      if (!m) throw new Error('Fraction.of: ' + x);
      return new Fraction(BigInt(m[1]), BigInt(m[2] || '1'));
    }
    throw new Error('Fraction.of: tuntematon tyyppi');
  }
  add(o) { o = Fraction.of(o); return new Fraction(this.n * o.d + o.n * this.d, this.d * o.d); }
  sub(o) { o = Fraction.of(o); return new Fraction(this.n * o.d - o.n * this.d, this.d * o.d); }
  mul(o) { o = Fraction.of(o); return new Fraction(this.n * o.n, this.d * o.d); }
  div(o) { o = Fraction.of(o); if (o.n === 0n) throw new Error('jako nollalla'); return new Fraction(this.n * o.d, this.d * o.n); }
  neg() { return new Fraction(-this.n, this.d); }
  inv() { return new Fraction(this.d, this.n); }
  pow(k) {
    if (k < 0) return this.inv().pow(-k);
    let r = new Fraction(1n), b = this;
    for (let i = 0; i < k; i++) r = r.mul(b);
    return r;
  }
  abs() { return this.n < 0n ? this.neg() : this; }
  cmp(o) { o = Fraction.of(o); const x = this.n * o.d - o.n * this.d; return x < 0n ? -1 : x > 0n ? 1 : 0; }
  eq(o) { return this.cmp(o) === 0; }
  lt(o) { return this.cmp(o) < 0; }
  le(o) { return this.cmp(o) <= 0; }
  gt(o) { return this.cmp(o) > 0; }
  ge(o) { return this.cmp(o) >= 0; }
  isZero() { return this.n === 0n; }
  isInt() { return this.d === 1n; }
  valueOf() { return Number(this.n) / Number(this.d); }
  toNumber() { return Number(this.n) / Number(this.d); }
  key() { return this.n + '/' + this.d; }
  toString() { return this.d === 1n ? String(this.n) : this.n + '/' + this.d; }
  // LaTeX: \frac{a}{b}; dfrac=false käyttää \tfrac (matriiseissa)
  tex(style = 'frac') {
    if (this.d === 1n) return String(this.n);
    const neg = this.n < 0n;
    const a = neg ? -this.n : this.n;
    return (neg ? '-' : '') + `\\${style}{${a}}{${this.d}}`;
  }
}

export const F = (n, d) => Fraction.of(n, d);
export const ZERO = new Fraction(0n);
export const ONE = new Fraction(1n);

export function fsum(arr) {
  return arr.reduce((s, x) => s.add(x), ZERO);
}
