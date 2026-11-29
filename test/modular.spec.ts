import {describe, expect, it} from 'vitest';
import {factorModP, goodPrimes, reduceMod, selectPrimes} from '../src/algebra/modular.js';
import type {ModularFactorization} from '../src/algebra/modular.js';
import {exactQuotient, multiply, PolynomialWork, PolynomialWorkExceeded, trim} from '../src/algebra/univariate.js';
import type {IntegerPolynomial} from '../src/algebra/univariate.js';

// E2.3. The oracles below use their own multiplication-only arithmetic; nothing
// except the code under test comes from modular.ts.

type Poly = number[]; // ascending coefficients in [0, p)
const mulP = (a: Poly, b: Poly, p: number): Poly => {
  const out = new Array<number>(a.length + b.length - 1).fill(0);
  a.forEach((x, i) => b.forEach((y, j) => { out[i + j] = (out[i + j]! + x * y) % p; }));
  return out;
};
const key = (f: Poly) => f.join(',');
const allMonic = (degree: number, p: number): Poly[] => {
  const out: Poly[] = [];
  const total = p ** degree;
  for (let n = 0; n < total; n += 1) {
    const f: Poly = [];
    let rest = n;
    for (let i = 0; i < degree; i += 1) { f.push(rest % p); rest = Math.floor(rest / p); }
    f.push(1);
    out.push(f);
  }
  return out;
};

/** factorization of every monic polynomial up to `maxDegree` by multiplication only. */
function oracle(p: number, maxDegree: number) {
  const facts = new Map<string, string[]>();
  const irreducibles: Poly[][] = [[], []];
  facts.set(key([1]), []);
  for (let d = 1; d <= maxDegree; d += 1) {
    irreducibles[d] = [];
    const made = new Set<string>();
    for (let k = 1; k < d; k += 1) {
      for (const q of irreducibles[k]!) {
        for (const m of allMonic(d - k, p)) {
          const f = mulP(q, m, p);
          const name = key(f);
          if (!made.has(name)) {
            made.add(name);
            facts.set(name, [key(q), ...facts.get(key(m))!].sort());
          }
        }
      }
    }
    for (const f of allMonic(d, p)) {
      if (!made.has(key(f))) { irreducibles[d]!.push(f); facts.set(key(f), [key(f)]); }
    }
  }
  return {facts, irreducibles};
}

const mobius = (n: number): number => {
  let result = 1; let m = n;
  for (let q = 2; q * q <= m; q += 1) {
    if (m % q === 0) { m /= q; if (m % q === 0) return 0; result = -result; }
  }
  return m > 1 ? -result : result;
};

const toList = (result: ModularFactorization): string[] => result.factors.flatMap((entry) =>
  Array.from({length: entry.multiplicity}, () => entry.factor.map(Number).join(','))).sort();

describe('factorization over prime fields (E2.3)', () => {
  it('matches an independent multiplication-only oracle on every monic polynomial', () => {
    for (const [p, maxDegree] of [[3, 6], [5, 4], [7, 3]] as const) {
      const {facts, irreducibles} = oracle(p, maxDegree);
      // The oracle itself is complete: Gauss's formula for the irreducible counts.
      for (let d = 1; d <= maxDegree; d += 1) {
        let count = 0;
        for (let k = 1; k <= d; k += 1) if (d % k === 0) count += mobius(d / k) * p ** k;
        expect(irreducibles[d]!.length, `p=${p} d=${d}`).toBe(count / d);
      }
      for (let d = 1; d <= maxDegree; d += 1) {
        for (const f of allMonic(d, p)) {
          const result = factorModP(f.map(BigInt), BigInt(p));
          expect(result.content).toBe(1n);
          expect(toList(result), `p=${p} f=${key(f)}`).toEqual(facts.get(key(f)));
        }
      }
    }
  });

  it('splits repeated factors, including multiplicities at and above p', () => {
    const cases: [bigint[], [string, number][]][] = [
      [[1n, 4n, 6n, 4n, 1n], [['1,1', 4]]], // (x+1)^4 mod 3
      [[0n, 0n, 0n, 1n, 1n], [['0,1', 3], ['1,1', 1]]], // x^3 (x+1)
      [[1n, 0n, 0n, 0n, 0n, 0n, 0n, 0n, 0n, 9n].map((c, i) => i === 0 ? 1n : i === 9 ? 1n : 0n), [['1,1', 9]]], // (x+1)^9
      [[1n, 0n, 3n, 0n, 3n, 0n, 1n], [['1,0,1', 3]]] // (x^2+1)^3
    ];
    for (const [f, expected] of cases) {
      const result = factorModP(f, 3n);
      expect(result.factors.map((entry) => [entry.factor.join(','), entry.multiplicity])).toEqual(expected);
    }
  });

  it('factors x^p - x into p linear factors and x^(p^2) - x into degrees 1 and 2 with Gauss counts', () => {
    for (const p of [3, 5, 7, 11]) {
      const f = reduceMod([0n, -1n, ...new Array(p - 2).fill(0n), 1n], BigInt(p));
      expect(factorModP(f, BigInt(p)).factors).toHaveLength(p);
      const big = reduceMod([0n, -1n, ...new Array(p * p - 2).fill(0n), 1n], BigInt(p));
      const degrees = factorModP(big, BigInt(p)).factors.map((entry) => entry.factor.length - 1);
      expect(degrees.filter((d) => d === 1)).toHaveLength(p);
      expect(degrees.filter((d) => d === 2)).toHaveLength((p * p - p) / 2);
    }
  });

  const cyclotomic = (n: number): IntegerPolynomial => {
    // Φ_n over Z by dividing x^n - 1 by the Φ_d, d | n, d < n (built with univariate.ts).
    const cache = new Map<number, IntegerPolynomial>();
    const build = (m: number): IntegerPolynomial => {
      if (cache.has(m)) return cache.get(m)!;
      let value: IntegerPolynomial = trim([-1n, ...new Array(m - 1).fill(0n), 1n]);
      for (let d = 1; d < m; d += 1) if (m % d === 0) value = exactQuotient(value, build(d));
      cache.set(m, value);
      return value;
    };
    return build(n);
  };
  const order = (p: bigint, n: number) => {
    let k = 1; let power = p % BigInt(n);
    while (power !== 1n) { power = (power * p) % BigInt(n); k += 1; }
    return k;
  };
  const totient = (n: number) => { let c = 0; for (let k = 1; k <= n; k += 1) { let a = k; let b = n; while (b) [a, b] = [b, a % b]; if (a === 1) c += 1; } return c; };

  it('factors cyclotomic polynomials into phi(n)/ord_n(p) factors of degree ord_n(p)', () => {
    for (const p of [3n, 5n, 7n, 11n, 13n, 4294967291n]) {
      for (let n = 2; n <= 30; n += 1) {
        if (BigInt(n) % p === 0n) continue;
        const k = order(p, n);
        const result = factorModP(cyclotomic(n), p);
        expect(result.factors.length, `p=${p} n=${n}`).toBe(totient(n) / k);
        expect(result.factors.every((entry) => entry.factor.length - 1 === k && entry.multiplicity === 1)).toBe(true);
      }
    }
  });

  it('works at the top of the supported range: p = 2^32 - 5', () => {
    const p = 4294967291n;
    const modPow = (base: bigint, exponent: bigint) => { let r = 1n; let b = base % p; let e = exponent; while (e > 0n) { if (e & 1n) r = (r * b) % p; b = (b * b) % p; e >>= 1n; } return r; };
    const nonResidues: bigint[] = [];
    for (let a = 2n; nonResidues.length < 3; a += 1n) if (modPow(a, (p - 1n) / 2n) === p - 1n) nonResidues.push(a);
    let f: IntegerPolynomial = trim([1n]);
    for (const a of nonResidues) f = multiply(f, trim([-a, 0n, 1n]));
    const result = factorModP(f, p);
    expect(result.factors.map((entry) => entry.factor.map(Number))).toEqual(
      nonResidues.map((a) => [Number(p - a), 0, 1]).sort((x, y) => x[0]! - y[0]!));
    expect(() => factorModP([1n], 2n ** 32n)).toThrow(RangeError);
    expect(() => factorModP([1n, 1n], p)).not.toThrow();
  });

  it('rejects moduli that are not odd primes below 2^32', () => {
    for (const bad of [0n, 1n, 2n, 4n, 9n, 561n, 2n ** 32n, -3n]) {
      expect(() => factorModP([1n, 1n], bad), String(bad)).toThrow(RangeError);
    }
  });

  it('reduces negative and huge coefficients exactly and ignores representation', () => {
    const f = [-6n, 11n, -6n, 1n]; // (x-1)(x-2)(x-3)
    const base = factorModP(f, 7n);
    expect(base.factors.map((entry) => entry.factor.join(','))).toEqual(['4,1', '5,1', '6,1']);
    expect(factorModP(f.map((c, i) => c + 7n * BigInt(i + 3)), 7n)).toEqual(base);
    expect(factorModP(f.map((c) => c * 10n ** 30n + 7n * (10n ** 30n)), 7n).factors).toEqual(
      factorModP(f.map((c) => c * 10n ** 30n), 7n).factors);
    const scaled = factorModP(f.map((c) => 3n * c), 7n);
    expect(scaled.factors).toEqual(base.factors);
    expect(scaled.content).toBe(3n);
    expect(factorModP([], 7n)).toEqual({content: 0n, factors: []});
    expect(factorModP([5n], 7n)).toEqual({content: 5n, factors: []});
  });

  it('gives the same factors for every seed, and replays work exactly', () => {
    const f = [-1n, ...new Array(11).fill(0n), 1n]; // x^12 - 1 mod 13: all linear
    const reference = factorModP(f, 13n);
    const used = (seed: bigint) => { const work = new PolynomialWork(1e9); const r = factorModP(f, 13n, {seed, work}); return {r, used: work.used}; };
    for (const seed of [0n, 1n, 2n, 3n, 99n, 2n ** 63n, 2n ** 64n - 1n, 123456789n]) {
      const run = used(seed);
      expect(run.r.factors).toEqual(reference.factors);
      expect(used(seed).used).toBe(run.used);
    }
  });

  it('reports a split failure as an invariant error, and exhaustion as a work error', () => {
    expect(() => factorModP([2n, 3n, 1n], 5n, {maxTrials: 0})).toThrow(RangeError);
    const f = [-1n, ...new Array(11).fill(0n), 1n];
    expect(() => factorModP(f, 13n, {work: new PolynomialWork(20)})).toThrow(PolynomialWorkExceeded);
    expect(factorModP(f, 13n, {work: new PolynomialWork(5_000_000)})).toEqual(factorModP(f, 13n));
  });

  it('does not mutate its input and freezes results', () => {
    const f = [1n, 0n, 1n];
    const copy = [...f];
    const result = factorModP(f, 5n);
    expect(f).toEqual(copy);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.factors[0]!.factor)).toBe(true);
  });
});

describe('prime selection (E2.3)', () => {
  it('skips primes dividing the leading coefficient or the discriminant', () => {
    // 3x^2 + x + 3: lc 3, disc 1 - 36 = -35 = -5*7, so 3, 5 and 7 are bad.
    const f = trim([3n, 1n, 3n]);
    expect(selectPrimes(f, 2)).toEqual([11n, 13n]);
    for (const p of selectPrimes(f, 4)) {
      expect((1n - 4n * 3n * 3n) % p).not.toBe(0n);
      expect(3n % p).not.toBe(0n);
    }
  });

  it('keeps the reduction square-free and the degree', () => {
    const f = trim([-2n, 0n, 1n]);
    expect(selectPrimes(f, 3)).toEqual([3n, 5n, 7n]);
    // x^2 + 1 mod 5 is square-free; (x^2 - 4x + 4)-like inputs are rejected as not square-free over Q.
    expect(() => selectPrimes(trim([4n, -4n, 1n]), 1)).toThrow(RangeError);
  });

  it('rejects constants, non-primitive and non-square-free input', () => {
    expect(() => selectPrimes(trim([5n]), 1)).toThrow(RangeError);
    expect(() => selectPrimes(trim([2n, 4n]), 1)).toThrow(RangeError);
    expect(() => selectPrimes(trim([1n, 0n, 0n, 1n, 1n, 1n].map((c) => c)), 1)).not.toThrow();
  });

  it('charges the search to the work budget', () => {
    expect(() => selectPrimes(trim([-2n, 0n, 1n]), 3, new PolynomialWork(5))).toThrow(PolynomialWorkExceeded);
  });

  it('goodPrimes returns fewer than requested instead of throwing, and selectPrimes agrees', () => {
    const f = trim([-2n, 0n, 1n]);
    expect(goodPrimes(f, 3)).toEqual(selectPrimes(f, 3));
    expect(goodPrimes(f, 0)).toEqual([]);
    expect(goodPrimes(f, 20_000).length).toBeLessThan(20_000);
    expect(() => selectPrimes(f, 20_000)).toThrow(RangeError);
    expect(() => goodPrimes(trim([4n, -4n, 1n]), 1)).toThrow(RangeError);
  });
});
