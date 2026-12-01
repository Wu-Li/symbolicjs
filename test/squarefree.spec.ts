import fc from 'fast-check';
import {describe, expect, it} from 'vitest';
import {multiply, power, primitivePart, trim, evaluate, PolynomialWork, PolynomialWorkExceeded} from '../src/algebra/univariate.js';
import {rationalRoots, squareFreeDecomposition} from '../src/algebra/squarefree.js';

const options = {seed: 20261129, numRuns: 150};
const linear = fc.tuple(fc.integer({min: -6, max: 6}), fc.integer({min: 1, max: 4}))
  .map(([r, s]) => trim([BigInt(-r), BigInt(s)])); // s*x - r

describe('square-free decomposition (E2.2)', () => {
  it('reconstructs the input with pairwise distinct square-free factors', () => {
    fc.assert(fc.property(fc.array(fc.tuple(linear, fc.integer({min: 1, max: 3})), {minLength: 1, maxLength: 4}), (parts) => {
      const f = parts.reduce((product, [factor, exponent]) => multiply(product, power(factor, exponent)), [1n] as readonly bigint[]);
      const decomposition = squareFreeDecomposition(f);
      const rebuilt = decomposition.reduce((product, {factor, multiplicity}) =>
        multiply(product, power(factor, multiplicity)), [1n] as readonly bigint[]);
      expect(primitivePart(rebuilt)).toEqual(primitivePart(f));
      const multiplicities = decomposition.map((entry) => entry.multiplicity);
      expect(new Set(multiplicities).size).toBe(multiplicities.length);
    }), options);
  });

  it('assigns each root its multiplicity', () => {
    // (x - 1)^3 (x + 2)^2 (2x - 1)
    const f = multiply(multiply(power([-1n, 1n], 3), power([2n, 1n], 2)), [-1n, 2n]);
    const decomposition = squareFreeDecomposition(f);
    expect(decomposition.map(({factor, multiplicity}) => [factor, multiplicity])).toEqual([
      [[-1n, 2n], 1], [[2n, 1n], 2], [[-1n, 1n], 3]
    ]);
    expect(squareFreeDecomposition([5n])).toEqual([]);
  });
});

describe('rational roots (E2.2)', () => {
  it('finds every rational root of a product of linear factors, exactly', () => {
    fc.assert(fc.property(fc.array(linear, {minLength: 1, maxLength: 4}), fc.integer({min: 0, max: 2}), (factors, irreducible) => {
      const extra = irreducible === 0 ? [1n] : irreducible === 1 ? [1n, 0n, 1n] : [-2n, 0n, 0n, 1n]; // 1, x^2+1, x^3-2
      const distinct = [...new Map(factors.map((factor) => primitivePart(factor)).map((factor) => [factor.join(","), factor])).values()];
      const f = distinct.reduce((product, factor) => multiply(product, factor), extra as readonly bigint[]);
      const result = rationalRoots(f);
      expect(result.complete).toBe(true);
      expect(result.roots).toHaveLength(distinct.length);
      for (const root of result.roots) expect(evaluate(f, root).numerator).toBe(0n);
      expect(primitivePart(result.remaining)).toEqual(primitivePart(trim(extra)));
    }), options);
  });

  it('handles zero roots and reports a skipped search', () => {
    expect(rationalRoots([0n, 0n, -1n, 1n]).roots).toEqual([
      {numerator: 0n, denominator: 1n}, {numerator: 0n, denominator: 1n}, {numerator: 1n, denominator: 1n}
    ]);
    // A large prime constant term exceeds a tiny trial bound: incomplete, never "no roots".
    const result = rationalRoots([1000003n, 0n, 1n], undefined, 10n);
    expect(result.complete).toBe(false);
    expect(() => rationalRoots(power([1n, 1n, 1n], 6), new PolynomialWork(5))).toThrow(PolynomialWorkExceeded);
  });
});

describe('rational-root search cost (R6)', () => {
  it('takes a linear root directly, whatever the size of its coefficients', () => {
    const primorial = [2n,3n,5n,7n,11n,13n,17n,19n,23n,29n,31n,37n,41n,43n,47n,53n,59n,61n,67n,71n,73n,79n,83n,89n,97n]
      .reduce((product, prime) => product * prime, 1n);
    const result = rationalRoots([-1n, primorial], new PolynomialWork(1000));
    expect(result).toMatchObject({complete: true, roots: [{numerator: 1n, denominator: primorial}]});
  });

  it('skips a search whose candidate set exceeds the cap instead of exhausting work', () => {
    // prod (x - k), k = 1..33: the trailing coefficient 33! has far too many divisors.
    const f = Array.from({length: 33}, (_, k) => [BigInt(-(k + 1)), 1n] as readonly bigint[])
      .reduce((product, factor) => multiply(product, factor), [1n] as readonly bigint[]);
    expect(rationalRoots(f).complete).toBe(false);
    // x^33 - x: small candidates, every rational root found.
    const g = trim([0n, -1n, ...Array.from({length: 31}, () => 0n), 1n]);
    expect(rationalRoots(g).roots.map((root) => root.numerator).sort()).toEqual([-1n, 0n, 1n]);
  });

  it('treats a cofactor below 10^12 left by trial division as prime', () => {
    const f = multiply([-1000003n, 1n], [1n, 0n, 1n]); // (x - 1000003)(x^2 + 1)
    const result = rationalRoots(f);
    expect(result).toMatchObject({complete: true, roots: [{numerator: 1000003n, denominator: 1n}]});
    expect(rationalRoots([0n, -1n, 0n, 1n]).roots.map((root) => root.numerator).sort()).toEqual([-1n, 0n, 1n]);
  });
});
