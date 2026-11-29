import fc from 'fast-check';
import {describe, expect, it} from 'vitest';
import {factorRational, henselLift, liftExponent} from '../src/algebra/factor-rational.js';
import type {RationalFactorization} from '../src/algebra/factor-rational.js';
import {factorModP, fpExtendedGcd, fpMultiply, goodPrimes, reduceMod} from '../src/algebra/modular.js';
import {
  DEFAULT_POLYNOMIAL_WORK, exactQuotient, mignotteBound, multiply, PolynomialWork, power, scale
} from '../src/algebra/univariate.js';
import type {IntegerPolynomial} from '../src/algebra/univariate.js';

// E2.4a. Oracles: irreducibility comes from theory (Eisenstein, cyclotomic and
// Swinnerton-Dyer constructions), not from the code under test.

const poly = (...c: number[]): IntegerPolynomial => c.map(BigInt);
const mul = (a: IntegerPolynomial, b: IntegerPolynomial): IntegerPolynomial => multiply(a, b);
const key = (f: IntegerPolynomial): string => f.join(',');

// Eisenstein at the given prime (checked below): irreducible over ℚ.
const eisenstein: {f: IntegerPolynomial; prime: bigint}[] = [
  {f: poly(-2, 0, 1), prime: 2n},
  {f: poly(-2, 0, 0, 1), prime: 2n},
  {f: poly(-2, 0, 0, 0, 1), prime: 2n},
  {f: poly(-3, 0, 1), prime: 3n},
  {f: poly(2, -6, 0, 0, 3), prime: 2n},
  {f: poly(-2, 2, -6, 5), prime: 2n},
  {f: poly(3, 3, 0, 2), prime: 3n},
  {f: poly(5, 5, 6), prime: 5n},
  {f: poly(-5, 0, 0, 0, 0, 1), prime: 5n},
  {f: poly(-7, 0, 0, 0, 0, 0, 0, 1), prime: 7n}
];

const cyclotomics = (limit: number): Map<number, IntegerPolynomial> => {
  const table = new Map<number, IntegerPolynomial>();
  for (let n = 1; n <= limit; n += 1) {
    let rest: IntegerPolynomial = [-1n, ...new Array<bigint>(n - 1).fill(0n), 1n];
    for (let d = 1; d < n; d += 1) if (n % d === 0) rest = exactQuotient(rest, table.get(d)!);
    table.set(n, rest);
  }
  return table;
};
const CYCLOTOMIC = cyclotomics(60);

const pool: IntegerPolynomial[] = [
  ...eisenstein.map((entry) => entry.f),
  ...[3, 5, 7, 8, 9, 12, 15, 16, 20, 24, 30, 45, 60].map((n) => CYCLOTOMIC.get(n)!)
];

const asObject = (result: RationalFactorization) => {
  if (result.kind !== 'factored') throw new Error(`expected a factorization, got ${result.limit}`);
  return result;
};

const rebuild = (result: RationalFactorization): IntegerPolynomial => {
  const done = asObject(result);
  let total: IntegerPolynomial = [done.content];
  for (const entry of done.factors) total = mul(total, power(entry.factor, entry.multiplicity));
  return total;
};

const multiset = (result: RationalFactorization): string[] =>
  asObject(result).factors.map((entry) => `${key(entry.factor)}^${entry.multiplicity}`);

// Swinnerton-Dyer polynomials: the minimal polynomial of √p1+…+√pn, built by
// P(x+s)·P(x−s) = A² − q·B² for s² = q (an independent construction).
const binomial = (n: number, k: number): bigint => {
  let result = 1n;
  for (let i = 1; i <= k; i += 1) result = (result * BigInt(n - k + i)) / BigInt(i);
  return result;
};
function swinnertonDyer(primes: readonly number[]): IntegerPolynomial {
  let p: bigint[] = [0n, 1n];
  for (const prime of primes) {
    const n = p.length - 1;
    const q = BigInt(prime);
    const even = new Array<bigint>(n + 1).fill(0n);
    const odd = new Array<bigint>(n + 1).fill(0n);
    for (let j = 0; j <= n; j += 1) {
      const weight = q ** BigInt(j >> 1);
      for (let i = j; i <= n; i += 1) (j % 2 === 0 ? even : odd)[i - j]! += p[i]! * binomial(i, j) * weight;
    }
    const square = (f: bigint[]): bigint[] => {
      const out = new Array<bigint>(2 * f.length - 1).fill(0n);
      f.forEach((x, i) => f.forEach((y, j) => { out[i + j]! += x * y; }));
      return out;
    };
    const a = square(even);
    const b = square(odd);
    p = a.map((value, i) => value - q * (b[i] ?? 0n));
    while (p.length > 0 && p[p.length - 1] === 0n) p.pop();
  }
  return p;
}

describe('E2.4a factorRational', () => {
  it('uses only independently irreducible pool members (Eisenstein is checked here)', () => {
    for (const {f, prime} of eisenstein) {
      const lead = f[f.length - 1]!;
      expect(lead % prime).not.toBe(0n);
      f.slice(0, -1).forEach((c) => expect(c % prime).toBe(0n));
      expect(f[0]! % (prime * prime)).not.toBe(0n);
    }
  });

  it('recovers the multiset of random products of pool members, with content and sign', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.integer({min: 0, max: pool.length - 1}), fc.integer({min: 1, max: 3})), {minLength: 1, maxLength: 4}),
        fc.integer({min: -12, max: 12}).filter((c) => c !== 0),
        (picks, contentValue) => {
          const chosen = new Map<number, number>();
          for (const [index, multiplicity] of picks) chosen.set(index, multiplicity);
          let input: IntegerPolynomial = [BigInt(contentValue)];
          for (const [index, multiplicity] of chosen) input = mul(input, power(pool[index]!, multiplicity));
          const result = asObject(factorRational(input));
          const expected = [...chosen].map(([index, multiplicity]) => `${key(pool[index]!)}^${multiplicity}`);
          expect(multiset(result).sort()).toEqual(expected.sort());
          expect(result.content).toBe(BigInt(contentValue));
          expect(rebuild(result)).toEqual(input);
        }
      ),
      {seed: 20_261_129, numRuns: 40}
    );
  }, 120_000);

  it('factors x^n − 1 into cyclotomic polynomials and x·Φ8', () => {
    for (const n of [6, 12, 18, 24, 30, 36, 48, 60]) {
      const result = factorRational([-1n, ...new Array<bigint>(n - 1).fill(0n), 1n]);
      const expected = [...CYCLOTOMIC.keys()].filter((d) => n % d === 0).map((d) => `${key(CYCLOTOMIC.get(d)!)}^1`);
      expect(multiset(result).sort()).toEqual(expected.sort());
    }
    const result = factorRational(mul(poly(0, 1), CYCLOTOMIC.get(8)!));
    expect(multiset(result).sort()).toEqual([`${key(poly(0, 1))}^1`, `${key(CYCLOTOMIC.get(8)!)}^1`].sort());
  });

  it('recombines products of non-monic factors where a subset of size ≥ 2 is accepted before more', () => {
    const lcs = [poly(5, 5, 6), poly(3, 3, 0, 2), poly(-2, 2, -6, 5), poly(2, -6, 0, 0, 3)];
    const input = lcs.reduce(mul);
    expect(multiset(factorRational(input)).sort()).toEqual(lcs.map((f) => `${key(f)}^1`).sort());
    const withRepeat = mul(mul(input, poly(5, 5, 6)), poly(-3, 0, 1));
    expect(rebuild(factorRational(withRepeat))).toEqual(withRepeat);
    expect(multiset(factorRational(withRepeat)).length).toBe(5);
  });

  it('gives identical output for any order of modular factors and any tried prime', () => {
    const input = [CYCLOTOMIC.get(8)!, poly(-2, 0, 0, 1), poly(-3, 0, 1), poly(5, 5, 6)].reduce(mul);
    const baseline = factorRational(input);
    const split = (() => {
      for (const p of goodPrimes(input, 8)) if (factorModP(input, p).factors.length > 2) return p;
      throw new Error('no prime with several factors');
    })();
    expect(split).toBeGreaterThan(2n);
    const reversed = factorRational(input, {hooks: {permuteModularFactors: (factors) => [...factors].reverse()}});
    const rotated = factorRational(input, {hooks: {permuteModularFactors: (factors) => [...factors.slice(2), ...factors.slice(0, 2)]}});
    expect(reversed).toEqual(baseline);
    expect(rotated).toEqual(baseline);
    for (const p of goodPrimes(input, 8)) {
      expect(factorRational(input, {hooks: {forcePrime: p}})).toEqual(baseline);
    }
    expect(() => factorRational(input, {hooks: {forcePrime: 2n}})).toThrow(RangeError);
    expect(() => factorRational(input, {hooks: {permuteModularFactors: (factors) => factors.slice(1)}})).toThrow(RangeError);
  });

  it('proves S3 and S4 irreducible, and measures S5 against the default limits', () => {
    for (const primes of [[2, 3], [2, 3, 5], [2, 3, 5, 7]]) {
      const f = swinnertonDyer(primes);
      expect(f.length - 1).toBe(2 ** primes.length);
      const result = asObject(factorRational(f));
      expect(result.factors).toHaveLength(1);
      expect(result.factors[0]!.factor).toEqual(f);
      for (const p of goodPrimes(f, 8)) {
        expect(factorModP(f, p).factors.every((entry) => entry.factor.length - 1 <= 2)).toBe(true);
      }
    }
    // S5: degree 32, 16 quadratic factors at every tried prime, so no degree pruning.
    const s5 = swinnertonDyer([2, 3, 5, 7, 11]);
    expect(s5.length - 1).toBe(32);
    const chosen = goodPrimes(s5, 8)[0]!;
    expect(factorModP(s5, chosen).factors).toHaveLength(16);
    const {k} = liftExponent(s5, chosen, new PolynomialWork(Number.POSITIVE_INFINITY));
    expect(15 * (k - 1)).toBeLessThan(10_000);
    const work = new PolynomialWork(DEFAULT_POLYNOMIAL_WORK);
    // Measured: the combination limit fires at 4,096 tests, below the work budget.
    expect(factorRational(s5, {work})).toEqual({kind: 'limit', limit: 'factor-combinations'});
    expect(work.used).toBeLessThan(DEFAULT_POLYNOMIAL_WORK);
    const raised = new PolynomialWork(Number.POSITIVE_INFINITY);
    const done = asObject(factorRational(s5, {work: raised, factorCombinations: 1_000_000}));
    expect(done.factors).toHaveLength(1);
    expect(done.factors[0]!.factor).toEqual(s5);
  }, 120_000);

  it('lifts with the Hensel invariants for degrees up to 40 and a 2^70 coefficient', () => {
    const work = new PolynomialWork(Number.POSITIVE_INFINITY);
    const cases: IntegerPolynomial[] = [
      mul(poly(-2, 0, 0, 1), poly(-3, 0, 1)),
      scale(CYCLOTOMIC.get(60)!, 1n),
      [CYCLOTOMIC.get(45)!, CYCLOTOMIC.get(24)!, poly(-2, 0, 0, 0, 0, 1)].reduce(mul),
      mul(poly(5, 5, 6), [2n ** 70n + 1n, 3n, 0n, 7n]),
      mul(mul(poly(3, 3, 0, 2), CYCLOTOMIC.get(16)!), [CYCLOTOMIC.get(30)!, CYCLOTOMIC.get(12)!, CYCLOTOMIC.get(20)!].reduce(mul))
    ];
    expect(Math.max(...cases.map((c) => c.length - 1))).toBeGreaterThanOrEqual(30);
    for (const g of cases) {
      const p = goodPrimes(g, 1)[0]!;
      const modular = factorModP(g, p).factors.map((entry) => entry.factor);
      const {k, modulus} = liftExponent(g, p, work);
      // Independent minimality of k.
      const threshold = 2n * (g[g.length - 1]! < 0n ? -g[g.length - 1]! : g[g.length - 1]!) * mignotteBound(g);
      expect(modulus).toBe(p ** BigInt(k));
      expect(modulus > threshold).toBe(true);
      expect(k === 1 || p ** BigInt(k - 1) <= threshold).toBe(true);
      const lifted = henselLift(g, modular, p, k, work);
      let product: IntegerPolynomial = [g[g.length - 1]!];
      lifted.forEach((h, i) => {
        expect(h[h.length - 1]).toBe(1n);
        expect(h.length).toBe(modular[i]!.length);
        h.forEach((c, j) => { expect(c >= 0n && c < modulus).toBe(true); expect(((c - modular[i]![j]!) % p + p) % p).toBe(0n); });
        product = mul(product, h);
      });
      product.forEach((c, i) => expect((((c - (g[i] ?? 0n)) % modulus) + modulus) % modulus).toBe(0n));
    }
  });

  it('computes Bézout cofactors in 𝔽ₚ', () => {
    const p = 13n;
    const a = reduceMod([1n, 2n, 0n, 1n], p);
    const b = reduceMod([4n, 1n, 1n], p);
    const {g, s, t} = fpExtendedGcd(a, b, p);
    const lhs = [...fpMultiply(s, a, p, new PolynomialWork(1e6))];
    const rhs = [...fpMultiply(t, b, p, new PolynomialWork(1e6))];
    const sum = Array.from({length: Math.max(lhs.length, rhs.length)}, (_, i) => ((lhs[i] ?? 0n) + (rhs[i] ?? 0n)) % p);
    while (sum.length > 0 && sum[sum.length - 1] === 0n) sum.pop();
    expect(sum).toEqual([...g]);
    expect([...g]).toEqual([1n]);
  });

  it('honours the limit boundaries', () => {
    const recombine = mul(poly(-2, 0, 1), poly(-3, 0, 1));
    const smallest = (call: (n: number) => RationalFactorization): number => {
      for (let n = 0; n < 200; n += 1) if (call(n).kind === 'factored') return n;
      throw new Error('no completing bound');
    };
    const combinations = smallest((n) => factorRational(recombine, {factorCombinations: n}));
    expect(combinations).toBeGreaterThan(0);
    expect(factorRational(recombine, {factorCombinations: combinations - 1})).toEqual({kind: 'limit', limit: 'factor-combinations'});
    expect(factorRational(recombine, {factorCombinations: combinations}).kind).toBe('factored');

    // Counters are per call: two parts whose combined count crosses the cap, neither alone.
    const partA = mul(poly(-2, 0, 1), poly(-3, 0, 1));
    const partB = mul(poly(-5, 0, 1), poly(-7, 0, 1));
    const two = mul(partA, power(partB, 2));
    const nA = smallest((n) => factorRational(partA, {factorCombinations: n}));
    const nB = smallest((n) => factorRational(partB, {factorCombinations: n}));
    expect(nA).toBeGreaterThan(0);
    expect(nB).toBeGreaterThan(0);
    expect(smallest((n) => factorRational(two, {factorCombinations: n}))).toBe(nA + nB);
    expect(factorRational(two, {factorCombinations: nA + nB - 1})).toEqual({kind: 'limit', limit: 'factor-combinations'});

    // Hensel steps: (r − 1)(k − 1) for the chosen prime, independently computed.
    const input = mul(recombine, poly(-5, 0, 1));
    const work = new PolynomialWork(Number.POSITIVE_INFINITY);
    const primes = goodPrimes(input, 8);
    const counts = primes.map((p) => factorModP(input, p).factors.length);
    const r = Math.min(...counts);
    const p = primes[counts.indexOf(r)]!;
    const k = liftExponent(input, p, work).k;
    const steps = (r - 1) * (k - 1);
    expect(steps).toBeGreaterThan(0);
    expect(smallest((n) => factorRational(input, {henselSteps: n}))).toBe(steps);
    expect(factorRational(input, {henselSteps: steps - 1})).toEqual({kind: 'limit', limit: 'hensel-steps'});

    // Primes.
    expect(factorRational(recombine, {factorPrimes: 0})).toEqual({kind: 'limit', limit: 'factor-primes'});
    expect(asObject(factorRational(poly(-1, 1), {factorPrimes: 0})).factors).toHaveLength(1);
    expect(factorRational(recombine, {factorPrimes: 1}).kind).toBe('factored');

    // Work: the limit, then a retry with a fresh budget that matches the unlimited run.
    const tight = factorRational(input, {work: new PolynomialWork(50)});
    expect(tight).toEqual({kind: 'limit', limit: 'polynomial-work'});
    expect(factorRational(input, {work: new PolynomialWork(DEFAULT_POLYNOMIAL_WORK)})).toEqual(factorRational(input));
    for (const outcome of [tight]) expect('factors' in outcome).toBe(false);
  });

  it('is representation independent and deterministic', () => {
    const base = [poly(5, 5, 6), poly(-2, 0, 0, 1), CYCLOTOMIC.get(8)!, poly(-3, 0, 1)];
    const input = scale(base.reduce(mul), -6n);
    const factoredForm = scale(base.reduce((total, f) => mul(total, f), [1n]), -6n);
    expect(factorRational(factoredForm)).toEqual(factorRational(input));
    const result = asObject(factorRational(input));
    expect(result.content).toBe(-6n);

    const mirror = (f: IntegerPolynomial): IntegerPolynomial => f.map((c, i) => (i % 2 === 0 ? c : -c));
    const reciprocal = (f: IntegerPolynomial): IntegerPolynomial => [...f].reverse();
    const normalize = (f: IntegerPolynomial): string => {
      const flipped = f[f.length - 1]! < 0n ? f.map((c) => -c) : f;
      return key(flipped);
    };
    const expectedMirror = result.factors.map((entry) => `${normalize(mirror(entry.factor))}^${entry.multiplicity}`).sort();
    expect(asObject(factorRational(mirror(input))).factors.map((entry) => `${key(entry.factor)}^${entry.multiplicity}`).sort()).toEqual(expectedMirror);
    const expectedReciprocal = result.factors.map((entry) => `${normalize(reciprocal(entry.factor))}^${entry.multiplicity}`).sort();
    expect(asObject(factorRational(reciprocal(input))).factors.map((entry) => `${key(entry.factor)}^${entry.multiplicity}`).sort()).toEqual(expectedReciprocal);

    expect(factorRational(input, {seed: 1n})).toEqual(factorRational(input, {seed: 987_654_321n}));
    const first = new PolynomialWork(Number.POSITIVE_INFINITY);
    const second = new PolynomialWork(Number.POSITIVE_INFINITY);
    factorRational(input, {seed: 5n, work: first});
    factorRational(input, {seed: 5n, work: second});
    expect(first.used).toBe(second.used);

    const frozen = Object.freeze([...input]);
    expect(() => factorRational(frozen)).not.toThrow();
    expect(Object.isFrozen(factorRational(frozen))).toBe(true);
  });

  it('handles degree 1, constants, zero, signs, large coefficients, multiplicity and edge shapes', () => {
    expect(asObject(factorRational(poly(-4, 6))).content).toBe(2n);
    expect(multiset(factorRational(poly(-4, 6)))).toEqual([`${key(poly(-2, 3))}^1`]);
    expect(factorRational(poly(-7))).toEqual({kind: 'factored', content: -7n, factors: []});
    expect(() => factorRational([])).toThrow(RangeError);
    expect(() => factorRational([0n, 0n])).toThrow(RangeError);
    expect(() => factorRational(poly(1, 1), {factorPrimes: -1})).toThrow(RangeError);
    expect(() => factorRational(poly(1, 1), {henselSteps: 1.5})).toThrow(RangeError);
    expect(() => factorRational(poly(1, 1), {factorCombinations: Number.NaN})).toThrow(RangeError);

    const negative = scale(mul(poly(-2, 0, 1), poly(-3, 0, 1)), -4n);
    const done = asObject(factorRational(negative));
    expect(done.content).toBe(-4n);
    expect(done.factors.every((entry) => entry.factor[entry.factor.length - 1]! > 0n)).toBe(true);

    const big = 2n ** 80n;
    const large = mul([big + 1n, big], poly(-2, 0, 1));
    expect(rebuild(factorRational(large))).toEqual(large);
    expect(multiset(factorRational(large)).length).toBe(2);

    const high = power(poly(-1, 1), 7);
    expect(multiset(factorRational(mul(high, poly(1, 1))))).toEqual([`${key(poly(-1, 1))}^7`, `${key(poly(1, 1))}^1`].sort((a, b) => a.localeCompare(b)).sort());

    // x^4 + 1 is reducible modulo every prime but irreducible over ℚ.
    expect(multiset(factorRational(poly(1, 0, 0, 0, 1)))).toEqual([`${key(poly(1, 0, 0, 0, 1))}^1`]);
    // f(0) = 0.
    const withRoot = mul(poly(0, 1), mul(poly(-2, 0, 0, 1), poly(-3, 0, 1)));
    expect(rebuild(factorRational(withRoot))).toEqual(withRoot);
    expect(multiset(factorRational(withRoot))).toHaveLength(3);
  });
});
