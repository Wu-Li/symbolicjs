import {describe, expect, it} from 'vitest';
import {sturmRealRootCount} from '../src/algebra/root-count.js';
import {countRealRootsIn, isolateRealRoots, refineRootInterval} from '../src/algebra/real-roots.js';
import type {RealRootInterval} from '../src/algebra/real-roots.js';
import type {ExactRational} from '../src/core/exact-rational.js';
import {evaluate, multiply, power, PolynomialWork, PolynomialWorkExceeded, trim} from '../src/algebra/univariate.js';
import type {IntegerPolynomial} from '../src/algebra/univariate.js';

const poly = (...descending: number[]) => trim(descending.map(BigInt).reverse());
const q = (n: bigint, d = 1n): ExactRational => ({numerator: n, denominator: d});
const lt = (a: ExactRational, b: ExactRational) => a.numerator * b.denominator < b.numerator * a.denominator;
const product = (...factors: IntegerPolynomial[]) => factors.reduce((a, b) => multiply(a, b), poly(1));
const sign = (f: IntegerPolynomial, at: ExactRational) => Math.sign(Number(evaluate(f, at).numerator));

/** Exact check of the documented invariants of every returned interval. */
function expectCertified(f: IntegerPolynomial, roots: readonly RealRootInterval[]) {
  for (let i = 0; i < roots.length; i += 1) {
    const r = roots[i]!;
    if (r.exact) {
      expect(sign(f, r.lower)).toBe(0);
      expect(r.lower).toEqual(r.upper);
    } else {
      expect(lt(r.lower, r.upper)).toBe(true);
      expect(sign(f, r.lower) * sign(f, r.upper) === 0).toBe(false);
      // The radical changes sign; f itself changes sign only for odd multiplicity.
      expect(countRealRootsIn(f, r.lower, r.upper)).toBe(1);
    }
    if (i > 0) {
      const previous = roots[i - 1]!.upper;
      const ordered = previous.numerator * r.lower.denominator <= r.lower.numerator * previous.denominator;
      expect(ordered).toBe(true);
      // A root exactly on a boundary belongs to the half-open interval ending there.
      if (r.exact) expect(lt(previous, r.lower)).toBe(true);
    }
  }
}

const sq = (n: bigint) => n * n;

describe('real-root isolation (E2.7a)', () => {
  it('isolates rational roots, including roots on bisection points, exactly', () => {
    const f = product(poly(1, -1), poly(1, 2), poly(3, -1), poly(1, 0));
    const roots = isolateRealRoots(f);
    expectCertified(f, roots);
    expect(roots).toHaveLength(4);
    expect(roots.filter((r) => r.exact).map((r) => `${r.lower.numerator}/${r.lower.denominator}`)).toEqual(
      expect.arrayContaining(['-2/1', '0/1', '1/1']));
    expect(roots.every((r) => r.multiplicity === 1)).toBe(true);
    // 1/3 is never a bisection point: isolated, not claimed exact.
    const third = roots.find((r) => !r.exact)!;
    expect(lt(third.lower, q(1n, 3n)) && lt(q(1n, 3n), third.upper)).toBe(true);
  });

  it('contains irrational roots exactly (squaring and cubing)', () => {
    const [neg, pos] = isolateRealRoots(poly(1, 0, -2));
    expect(neg!.exact || pos!.exact).toBe(false);
    // x < sqrt 2 iff x < 0 or x^2 < 2; x < -sqrt 2 iff x < 0 and x^2 > 2.
    const belowRoot = (x: ExactRational) => x.numerator < 0n || sq(x.numerator) < 2n * sq(x.denominator);
    const belowNegativeRoot = (x: ExactRational) => x.numerator < 0n && sq(x.numerator) > 2n * sq(x.denominator);
    expect(belowNegativeRoot(neg!.lower)).toBe(true);
    expect(belowNegativeRoot(neg!.upper)).toBe(false);
    expect(belowRoot(pos!.lower)).toBe(true);
    expect(belowRoot(pos!.upper)).toBe(false);
    const [cube] = isolateRealRoots(poly(1, 0, 0, -2));
    expect(cube!.lower.numerator ** 3n < 2n * cube!.lower.denominator ** 3n).toBe(true);
    expect(cube!.upper.numerator ** 3n > 2n * cube!.upper.denominator ** 3n).toBe(true);
  });

  it('reports multiplicities and handles non-square-free input', () => {
    const f = product(power(poly(1, -1), 2), power(poly(1, 1), 3), power(poly(1, 0, -2), 2));
    const roots = isolateRealRoots(f);
    expectCertified(f, roots);
    const byMultiplicity = [...roots].sort((a, b) => a.multiplicity - b.multiplicity).map((r) => r.multiplicity);
    expect(byMultiplicity).toEqual([2, 2, 2, 3]);
    expect(roots).toHaveLength(4);
  });

  it('is independent of representation: expanded versus factored, scaling and sign', () => {
    const factors = [poly(1, -1), poly(2, 1), poly(1, 0, -3)];
    const f = product(...factors);
    const base = isolateRealRoots(f);
    for (const scale of [-1, 7, -12, 1000]) {
      const scaled = isolateRealRoots(f.map((c) => c * BigInt(scale)));
      expect(scaled).toEqual(base);
    }
    // x -> -x negates the root set: every reflected known root is in exactly one interval.
    const reflected = isolateRealRoots(f.map((c, i) => (i % 2 === 1 ? -c : c)));
    expect(reflected).toHaveLength(base.length);
    expect(reflected.map((r) => r.multiplicity).sort()).toEqual(base.map((r) => r.multiplicity).sort());
    expect(reflected.filter((r) => r.exact).map((r) => -r.lower.numerator / r.lower.denominator).sort())
      .toEqual(base.filter((r) => r.exact).map((r) => r.lower.numerator / r.lower.denominator).sort());
  });

  it('finds no roots for definite polynomials and handles degree one', () => {
    expect(isolateRealRoots(poly(1, 0, 1))).toEqual([]);
    expect(isolateRealRoots(poly(1, 0, 0, 0, 1))).toEqual([]);
    expect(countRealRootsIn(poly(1, 0, 1), q(-5n), q(5n))).toBe(0);
    const [only] = isolateRealRoots(poly(-3, 5));
    expect(only).toMatchObject({exact: false, multiplicity: 1});
    expect(isolateRealRoots(poly(-4, 7, -2, 3))).toHaveLength(1);
  });

  it('agrees with the exact count of the Sturm chain at infinity and the independent x^5 - x - 1 argument', () => {
    // f' = 5x^4 - 1 has two critical points and f < 0 at both: exactly one real root.
    expect(isolateRealRoots(poly(1, 0, 0, 0, -1, -1))).toHaveLength(1);
    for (const f of [poly(1, 0, -3, 1), poly(1, 0, -4, 0, 2), poly(1, 0, 0, 1, 1), poly(1, 0, 0, -1, -1), poly(-2, 0, 0, 3)]) {
      expect(isolateRealRoots(f)).toHaveLength(sturmRealRootCount(f));
    }
    // A Number-unsafe coefficient (> 2^53) keeps exact bounds.
    const big = poly(1, 0, -2).map((c) => c * 10n ** 30n);
    expect(isolateRealRoots(big)).toHaveLength(2);
  });

  it('separates close roots and a Mignotte-type polynomial', () => {
    const close = product(poly(1000, -1), poly(1000, -2));
    const roots = isolateRealRoots(close);
    expectCertified(close, roots);
    expect(roots).toHaveLength(2);
    // x^7 - 2(5x - 1)^2: a pair of roots very close to 1/5.
    const f = trim([-2n, 20n, -50n, 0n, 0n, 0n, 0n, 1n]);
    expect(isolateRealRoots(f).length).toBe(sturmRealRootCount(f));
  });

  it('isolates the roots of the Wilkinson polynomial (degree 20) within the default budget', () => {
    let wilkinson: IntegerPolynomial = poly(1);
    for (let k = 1; k <= 20; k += 1) wilkinson = multiply(wilkinson, poly(1, -k));
    const work = new PolynomialWork(5_000_000);
    const roots = isolateRealRoots(wilkinson, work);
    expect(roots).toHaveLength(20);
    expect(roots.every((r) => r.exact)).toBe(true);
    expect(work.used).toBeLessThan(5_000_000);
  });

  it('states its large-degree budget: x^60 - 1 fits the default, 60 distinct roots need more', () => {
    const cyclic = trim([-1n, ...Array(59).fill(0n), 1n]);
    expect(isolateRealRoots(cyclic, new PolynomialWork(5_000_000))).toHaveLength(2);
    let sixty: IntegerPolynomial = poly(1);
    for (let k = 1; k <= 60; k += 1) sixty = multiply(sixty, trim([BigInt(1 - 3 * k), 7n]));
    expect(() => isolateRealRoots(sixty, new PolynomialWork(5_000_000))).toThrow(PolynomialWorkExceeded);
    const roots = isolateRealRoots(sixty, new PolynomialWork(100_000_000));
    expect(roots).toHaveLength(60);
    expectCertified(sixty, roots);
  });

  it('is deterministic: same input, same intervals, same work', () => {
    const f = product(poly(1, 0, -2), poly(1, -1, 0, 1), poly(3, -1));
    const a = new PolynomialWork(1e9); const b = new PolynomialWork(1e9);
    expect(isolateRealRoots(f, a)).toEqual(isolateRealRoots(f, b));
    expect(a.used).toBe(b.used);
  });

  it('throws on exhaustion, and a retry with the default budget gives the same answer', () => {
    const f = product(poly(1, 0, -2), poly(1, -1, 0, 1), poly(3, -1));
    expect(() => isolateRealRoots(f, new PolynomialWork(50))).toThrow(PolynomialWorkExceeded);
    expect(isolateRealRoots(f, new PolynomialWork(5_000_000))).toEqual(isolateRealRoots(f));
  });

  it('does not mutate input and returns frozen results', () => {
    const f = poly(1, 0, -2);
    const copy = [...f];
    const roots = isolateRealRoots(f);
    expect([...f]).toEqual(copy);
    expect(Object.isFrozen(roots)).toBe(true);
    expect(Object.isFrozen(roots[0])).toBe(true);
  });

  it('rejects zero and constant polynomials', () => {
    expect(() => isolateRealRoots([])).toThrow(RangeError);
    expect(() => isolateRealRoots(poly(5))).toThrow(RangeError);
  });
});

describe('counting and refinement (E2.7a)', () => {
  const f = product(poly(1, -1), poly(1, 0, -2));

  it('counts distinct roots in half-open intervals, including roots at endpoints', () => {
    expect(countRealRootsIn(f, q(0n), q(1n))).toBe(1);
    expect(countRealRootsIn(f, q(1n), q(2n))).toBe(1); // sqrt 2 only, 1 excluded
    expect(countRealRootsIn(f, q(-2n), q(2n))).toBe(3);
    expect(countRealRootsIn(f, q(1n, 2n), q(1n))).toBe(1); // the endpoint root 1 is included
  });

  it('rejects an empty or reversed interval', () => {
    expect(() => countRealRootsIn(f, q(1n), q(1n))).toThrow(RangeError);
    expect(() => countRealRootsIn(f, q(2n), q(1n))).toThrow(RangeError);
  });

  it('refines to the requested width while staying certified', () => {
    const [negative, middle] = isolateRealRoots(f) as [RealRootInterval, RealRootInterval, RealRootInterval];
    expect(negative.exact).toBe(false);
    expect(middle).toBeDefined();
    const pos = isolateRealRoots(f).find((r) => !r.exact && r.lower.numerator > 0n)!;
    const refined = refineRootInterval(f, pos, q(1n, 1000n));
    expect(refined.upper.numerator * refined.lower.denominator - refined.lower.numerator * refined.upper.denominator)
      .toBeLessThanOrEqual(refined.lower.denominator * refined.upper.denominator / 1000n);
    // sqrt 2 stays strictly inside.
    expect(refined.lower.numerator ** 2n < 2n * refined.lower.denominator ** 2n).toBe(true);
    expect(refined.upper.numerator ** 2n > 2n * refined.upper.denominator ** 2n).toBe(true);
    expect(countRealRootsIn(f, refined.lower, refined.upper)).toBe(1);
  });

  it('collapses to the exact point when a bisection point is the root', () => {
    const g = poly(2, -3); // root 3/2
    const refined = refineRootInterval(g, {lower: q(0n), upper: q(3n), exact: false, multiplicity: 1}, q(1n, 100n));
    expect(refined).toMatchObject({exact: true, lower: q(3n, 2n)});
  });

  it('refuses intervals that do not isolate exactly one root, and bad widths', () => {
    const wrong = {lower: q(-5n), upper: q(5n), exact: false, multiplicity: 1};
    expect(() => refineRootInterval(f, wrong, q(1n, 10n))).toThrow(RangeError);
    expect(() => refineRootInterval(f, {...wrong, lower: q(3n), upper: q(4n)}, q(1n, 10n))).toThrow(RangeError);
    expect(() => refineRootInterval(f, {...wrong, lower: q(0n), upper: q(1n, 2n)}, q(1n, 10n))).toThrow(RangeError);
    expect(() => refineRootInterval(f, {...wrong, lower: q(1n), upper: q(2n)}, q(0n))).toThrow(RangeError);
    const exact = {lower: q(1n), upper: q(1n), exact: true, multiplicity: 1};
    expect(refineRootInterval(f, exact, q(1n, 10n))).toBe(exact);
  });

  it('stays charged to the budget when refining', () => {
    const pos = isolateRealRoots(f).find((r) => !r.exact && r.lower.numerator > 0n)!;
    expect(() => refineRootInterval(f, pos, q(1n, 1000n), new PolynomialWork(10))).toThrow(PolynomialWorkExceeded);
  });
});

describe('sturmRealRootCount charges (E2.7a refactor guard)', () => {
  it('keeps the pre-refactor work accounting', () => {
    const used = (f: IntegerPolynomial) => { const w = new PolynomialWork(1e9); sturmRealRootCount(f, w); return w.used; };
    expect(used(poly(1, 0, 0, -2))).toBe(16);
    expect(used(poly(1, 0, 0, 0, -1, -1))).toBe(58);
    expect(used(poly(1, -6, 11, -6))).toBe(26);
  });
});
