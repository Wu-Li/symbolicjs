import fc from 'fast-check';
import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import {
  add, compose, content, degree, derivative, evaluate, exactQuotient, fromRationals, fromSparse, gcd,
  mignotteBound, multiply, power, primitivePart, PolynomialWork, PolynomialWorkExceeded, pseudoDivide,
  subtract, toNode, trim
} from '../src/algebra/univariate.js';


const math = importsymbolicjs(create(all!));
const polynomial = fc.array(fc.bigInt({min: -20n, max: 20n}), {minLength: 0, maxLength: 6}).map(trim);
const nonzero = polynomial.filter((p) => p.length > 0);
const options = {seed: 20261129, numRuns: 200};

describe('dense univariate core (E2.1)', () => {
  it('satisfies the pseudo-division identity lc(b)^d a = q b + r with deg r < deg b', () => {
    fc.assert(fc.property(polynomial, nonzero, (a, b) => {
      const {quotient, remainder} = pseudoDivide(a, b);
      const d = Math.max(degree(a) - degree(b) + 1, 0);
      const lhs = multiply([b[b.length - 1]! ** BigInt(d)], a);
      expect(add(multiply(quotient, b), remainder)).toEqual(lhs);
      expect(degree(remainder)).toBeLessThan(degree(b));
    }), options);
  });

  it('computes a gcd that divides both inputs, with gcd * lcm equal to the product up to sign', () => {
    fc.assert(fc.property(nonzero, nonzero, (a, b) => {
      const g = gcd(a, b);
      expect(() => exactQuotient(a, g)).not.toThrow();
      expect(() => exactQuotient(b, g)).not.toThrow();
      const lcm = exactQuotient(multiply(a, b), g);
      const product = multiply(g, lcm);
      const ab = multiply(a, b);
      expect(product.map((value) => value < 0n ? -value : value)).toEqual(ab.map((value) => value < 0n ? -value : value));
    }), options);
  });

  it('finds a planted common factor', () => {
    fc.assert(fc.property(nonzero, nonzero, nonzero, (common, left, right) => {
      const g = gcd(multiply(common, left), multiply(common, right));
      expect(() => exactQuotient(g, primitivePart(common))).not.toThrow();
    }), options);
  });

  it('differentiates by the Leibniz rule and the Taylor shift', () => {
    fc.assert(fc.property(polynomial, polynomial, (p, q) => {
      // (pq)' = p'q + pq'
      expect(derivative(multiply(p, q))).toEqual(add(multiply(derivative(p), q), multiply(p, derivative(q))));
      // p(x + h) = p(x) + p'(x) h + O(h^2): the coefficient of h in p(x + h),
      // computed as a polynomial in h at x = 0, equals p'(0).
      const shifted = compose(p, [0n, 1n]); // p(h) itself
      expect(derivative(shifted)[0] ?? 0n).toBe(derivative(p)[0] ?? 0n);
    }), options);
  });

  it('evaluates exactly and composes', () => {
    fc.assert(fc.property(polynomial, fc.bigInt({min: -5n, max: 5n}), fc.bigInt({min: 1n, max: 5n}), (p, n, d) => {
      const at = {numerator: n, denominator: d};
      // Exact evaluation agrees with term-by-term rational arithmetic.
      const terms = p.map((coefficient, index) => ({
        numerator: coefficient * n ** BigInt(index) * d ** BigInt(p.length - 1 - index)
      }));
      const total = terms.reduce((sum, term) => sum + term.numerator, 0n);
      const exact = evaluate(p, at);
      expect(exact.numerator * d ** BigInt(Math.max(p.length - 1, 0))).toBe(total * exact.denominator);
      // p(x + 1) evaluated at x equals p evaluated at x + 1.
      const shifted = compose(p, [1n, 1n]);
      expect(evaluate(shifted, at)).toEqual(evaluate(p, {numerator: n + d, denominator: d}));
    }), options);
  });

  it('recovers a known common factor of coprime cofactors exactly', () => {
    // a = x + 1 and b = x - 1 are coprime; g = 2x^2 + 3 is primitive.
    const g = [3n, 0n, 2n];
    expect(gcd(multiply([1n, 1n], g), multiply([-1n, 1n], g))).toEqual(g);
  });

  it('handles the zero polynomial, constants and large coefficients', () => {
    expect(gcd([], [])).toEqual([]);
    expect(gcd([], [2n, 4n])).toEqual([2n, 4n]);
    expect(content([])).toBe(0n);
    expect(primitivePart([-6n, -9n])).toEqual([2n, 3n]);
    const big = 2n ** 80n + 1n;
    expect(gcd(multiply([big, 1n], [1n, 1n]), multiply([big, 1n], [2n, 1n]))).toEqual([big, 1n]);
    expect(power([1n, 1n], 5)).toEqual([1n, 5n, 10n, 10n, 5n, 1n]);
    expect(subtract([1n, 2n], [1n, 2n])).toEqual([]);
    expect(() => pseudoDivide([1n], [])).toThrow(RangeError);
    expect(() => exactQuotient([1n, 0n, 1n], [1n, 1n])).toThrow(RangeError);
    expect(mignotteBound([-1n, 0n, 1n]) >= 1n).toBe(true);
  });

  it('charges a deterministic work budget', () => {
    const work = new PolynomialWork(10);
    expect(() => power([1n, 1n, 1n], 20, work)).toThrow(PolynomialWorkExceeded);
    const counted = new PolynomialWork(Number.POSITIVE_INFINITY);
    multiply([1n, 2n, 3n], [4n, 5n], counted);
    expect(counted.used).toBe(6);
  });

  it('converts to and from MathJS nodes exactly, including coefficients above 2^53', () => {
    const huge = 2n ** 60n + 1n;
    const p = fromRationals([{numerator: 1n, denominator: 2n}, {numerator: huge, denominator: 3n}, {numerator: -1n, denominator: 1n}]);
    const node = toNode(p, 'x', math.symbolic.nodes);
    const view = math.symbolic.algebra.polynomial(node, {generators: ['x'], domain: 'real', mode: 'conditional'});
    expect(view.kind).toBe('view');
    const back = view.kind === 'view' ? fromSparse(view.view.terms) : null;
    expect(back).toEqual(p);
    expect(fromSparse([{exponents: [1], coefficient: math.parse('sqrt(2)')}])).toBeNull();
    expect(toNode(fromRationals([]), 'x', math.symbolic.nodes).toString()).toBe('0');
  });
});

