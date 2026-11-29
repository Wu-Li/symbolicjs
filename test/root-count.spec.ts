import fc from 'fast-check';
import {describe, expect, it} from 'vitest';
import {cubicDiscriminant, quarticDiscriminant, realRootCount, sturmRealRootCount} from '../src/algebra/root-count.js';
import {degree, derivative, gcd, multiply, trim} from '../src/algebra/univariate.js';

const poly = (...descending: number[]) => trim(descending.map(BigInt).reverse());

describe('exact discriminants and real-root counts (E2.2b)', () => {
  it('matches known quartic discriminants', () => {
    expect(quarticDiscriminant(poly(1, 0, 0, 0, 1))).toBe(256n);
    expect(quarticDiscriminant(poly(1, 0, 0, 1, 1))).toBe(229n);
    expect(quarticDiscriminant(poly(1, 0, 2, 1, 1))).toBe(229n);
    expect(quarticDiscriminant(poly(1, 0, 0, -1, -1))).toBe(-283n);
    expect(quarticDiscriminant(poly(1, 0, -4, 0, 2))).toBe(2048n);
    expect(cubicDiscriminant(poly(1, 0, -3, 1))).toBe(81n);
    expect(cubicDiscriminant(poly(1, 0, 0, -2))).toBe(-108n);
  });

  it('counts real roots including the boundary cases P = 0 and D = 0', () => {
    const cases: [IntegerPolynomial, number][] = [
      [poly(1, 0, 0, 0, 1), 0], [poly(1, 0, 0, 1, 1), 0], [poly(1, 0, 2, 1, 1), 0],
      [poly(1, 0, 0, -1, -1), 2], [poly(1, 0, -4, 0, 2), 4], [poly(1, 0, -3, 1), 3], [poly(1, 0, 0, -2), 1],
      [poly(-1, 0, 4, 0, -2), 4], [poly(-2, 0, 0, 3), 1]
    ];
    for (const [q, count] of cases) {
      expect(realRootCount(q), q.join(',')).toBe(count);
      expect(sturmRealRootCount(q), q.join(',')).toBe(count);
    }
    expect(() => realRootCount(poly(1, -2, 1, 0, 0))).toThrow(RangeError);
  });

  it('agrees with Sturm counts on generated square-free cubics and quartics', () => {
    const coefficient = fc.oneof(fc.bigInt({min: -12n, max: 12n}), fc.bigInt({min: -(2n ** 70n), max: 2n ** 70n}));
    fc.assert(fc.property(fc.integer({min: 3, max: 4}), fc.array(coefficient, {minLength: 5, maxLength: 5}), (n, raw) => {
      const q = trim(raw.slice(0, n + 1));
      fc.pre(degree(q) === n && degree(gcd(q, derivative(q))) === 0);
      expect(realRootCount(q)).toBe(sturmRealRootCount(q));
    }), {seed: 20261129, numRuns: 400});
    // Products of two irrational quadratics, with negative leading coefficients.
    fc.assert(fc.property(fc.bigInt({min: -9n, max: 9n}), fc.bigInt({min: -9n, max: 9n}), fc.bigInt({min: -9n, max: 9n}), fc.bigInt({min: 1n, max: 9n}), (b1, c1, c2, sign) => {
      const q = multiply(trim([c1, b1, 1n]), trim([c2, 0n, -sign]));
      fc.pre(degree(gcd(q, derivative(q))) === 0);
      expect(realRootCount(q)).toBe(sturmRealRootCount(q));
    }), {seed: 20261129, numRuns: 200});
  });
});
import type {IntegerPolynomial} from '../src/algebra/univariate.js';
