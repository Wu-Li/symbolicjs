import {describe, expect, it} from 'vitest';
import {PolynomialWork, PolynomialWorkExceeded} from '../src/algebra/univariate.js';
import {rationalCoefficients, SeriesArithmetic, SeriesBound, SeriesDecline} from '../src/calculus/series.js';
import type {SeriesHistory, TruncatedSeries} from '../src/calculus/series.js';
import type {ExactRational} from '../src/core/exact-rational.js';

const q = (numerator: bigint, denominator = 1n): ExactRational => ({numerator, denominator});
type Row = [tick: number, numerator: bigint, denominator?: bigint, logPower?: number];
const make = (a: SeriesArithmetic<ExactRational>, rows: Row[], order: number, grid = 1, history: SeriesHistory = 'power') =>
  a.series(rows.map(([tick, n, d = 1n, logPower = 0]) => ({tick, coefficient: a.coefficients.rational(n, d), logPower})),
    order, grid, history);
const terms = (s: TruncatedSeries<ExactRational>) => s.terms.map((t) =>
  [t.tick, t.coefficient.numerator, t.coefficient.denominator, t.logPower]);
const context = (limit = 5_000_000) => {
  const work = new PolynomialWork(limit);
  return new SeriesArithmetic(rationalCoefficients(work), work);
};

describe('formal truncated series', () => {
  it('certifies reciprocal and product precision independently of retained zeros', () => {
    const a = context();
    const denominator = make(a, [[0, 1n], [1, -1n]], 6);
    const reciprocal = a.reciprocal(denominator);
    expect(terms(reciprocal)).toEqual(Array.from({length: 6}, (_, i) => [i, 1n, 1n, 0]));
    const product = a.multiply(reciprocal, denominator);
    expect(product.order).toBe(6);
    expect(terms(product)).toEqual([[0, 1n, 1n, 0]]);
    expect(a.divide(denominator, denominator)).toEqual(product);
    expect(a.multiply(make(a, [], 4), make(a, [[2, 1n]], 7)).order).toBe(6);
    expect(a.add(denominator, make(a, [[0, -1n], [1, 1n], [3, 4n]], 4)).terms)
      .toMatchObject([{tick: 3, coefficient: q(4n)}]);
    expect(a.add(make(a, [[0, 1n], [0, -1n]], 3), make(a, [[3, 2n]], 5)).terms).toEqual([]);
  });

  it('inverts Laurent units at the shifted absolute cutoff', () => {
    const a = context();
    const value = make(a, [[2, 1n], [3, 1n]], 5);
    const reciprocal = a.reciprocal(value);
    expect(reciprocal.order).toBe(1);
    expect(terms(reciprocal)).toEqual([[-2, 1n, 1n, 0], [-1, -1n, 1n, 0], [0, 1n, 1n, 0]]);
    expect(a.power(value, -1)).toEqual(reciprocal);
    expect(terms(a.power(reciprocal, 0))).toEqual([[0, 1n, 1n, 0]]);
    expect(a.power(value, 3).order).toBe(9);
    expect(terms(a.power(value, 3))).toEqual([[6, 1n, 1n, 0], [7, 3n, 1n, 0], [8, 3n, 1n, 0]]);
    expect(() => a.reciprocal(make(a, [], 6))).toThrowError(SeriesDecline);
  });

  it('orders logarithmic monomials by dominance at equal exponent', () => {
    const a = context();
    const log = make(a, [[0, 1n], [0, 2n, 1n, 1], [0, 1n, 1n, -1]], 4, 1, 'general');
    expect(a.leading(log).logPower).toBe(1);
    expect(terms(a.multiply(log, make(a, [[0, 1n, 1n, 2]], 2, 1, 'general'))))
      .toEqual([[0, 1n, 1n, 1], [0, 1n, 1n, 2], [0, 2n, 1n, 3]]);
    expect(() => a.reciprocal(log)).toThrow('logarithmic-input');
    expect(() => a.rationalPower(log, 1n, 2n)).toThrow('logarithmic-input');
  });

  it('composes admitted outer histories with positive-order inner series', () => {
    const a = context();
    const log = make(a, [[1, 1n], [2, -1n, 2n], [3, 1n, 3n], [4, -1n, 4n], [5, 1n, 5n]], 6);
    const exp = make(a, [[0, 1n], [1, 1n], [2, 1n, 2n], [3, 1n, 6n], [4, 1n, 24n], [5, 1n, 120n]], 6);
    const expected = [[0, 1n, 1n, 0], [1, 1n, 1n, 0]];
    expect(terms(a.compose(exp, log))).toEqual(expected);
    expect(a.compose(exp, log).order).toBe(6);
    expect(terms(a.compose(a.remap(exp, 2), log))).toEqual(expected);
    const square = make(a, [[2, 1n]], 5);
    expect(a.compose(square, make(a, [], 3)).order).toBe(6);
    expect(a.compose(square, make(a, [[1, 1n]], 4, 2, 'log-free')).order).toBe(5);
    expect(terms(a.compose(square, make(a, [[1, 1n]], 4, 2, 'log-free')))).toEqual([[2, 1n, 1n, 0]]);
    expect(() => a.compose(square, make(a, [], 0))).toThrow('composition-domain');
    expect(() => a.compose(square, make(a, [[0, 1n]], 4))).toThrow('composition-domain');
    expect(() => a.compose(make(a, [[2, 1n]], 5, 2, 'log-free'), log)).toThrow('composition-domain');
    expect(() => a.compose(square, make(a, [[1, 1n]], 4, 1, 'general'))).toThrow('composition-domain');
  });

  it('computes reduced rational powers on certified real branches', () => {
    const a = context();
    const input = make(a, [[1, 1n], [2, 1n]], 4);
    const root = a.rationalPower(input, 2n, 4n);
    expect(root.ramification).toBe(2);
    expect(root.order).toBe(7);
    expect(terms(root)).toEqual([[1, 1n, 1n, 0], [3, 1n, 2n, 0], [5, -1n, 8n, 0]]);
    expect(terms(a.rationalPower(make(a, [[3, -8n]], 7), 1n, 3n))).toEqual([[3, -2n, 1n, 0]]);
    expect(terms(a.rationalPower(make(a, [[3, -8n]], 7), -2n, 6n))).toEqual([[-3, -1n, 2n, 0]]);
    expect(a.rationalPower(input, -1n, 2n).order).toBe(5);
    expect(() => a.rationalPower(make(a, [[0, -4n]], 5), 1n, 2n)).toThrow('leading-power');
    expect(() => a.rationalPower(make(a, [[0, 2n]], 5), 1n, 2n)).toThrow('leading-power');
    expect(a.rationalPower(input, 2n, 1n)).toEqual(a.power(input, 2));
    expect(() => a.rationalPower(input, 1n, 0n)).toThrow(RangeError);
  });

  it('uses possible exponents for precision and declines uncertain leading coefficients', () => {
    const work = new PolynomialWork(10000);
    const base = rationalCoefficients(work);
    const a = new SeriesArithmetic({...base, zero: (q) => q.numerator === 17n ? 'undecided' : base.zero(q)}, work);
    const uncertain = make(a, [[0, 17n], [1, 1n]], 3);
    expect(a.multiply(uncertain, make(a, [[1, 1n]], 5)).order).toBe(4);
    expect(() => a.reciprocal(uncertain)).toThrow('undecided-leading');
    expect(() => a.rationalPower(uncertain, 1n, 2n)).toThrow('undecided-leading');
    expect(() => a.compose(make(a, [[1, 1n]], 5), uncertain)).toThrow('composition-domain');
  });

  it('aligns grids and respects representation, resource and structural bounds', () => {
    const a = context();
    const half = make(a, [[1, 2n]], 7, 2, 'log-free');
    const third = make(a, [[1, 3n]], 8, 3, 'log-free');
    const sum = a.add(half, third);
    expect(sum.ramification).toBe(6);
    expect(sum.order).toBe(16);
    expect(terms(sum)).toEqual([[2, 3n, 1n, 0], [3, 2n, 1n, 0]]);
    expect(a.add(a.remap(half, 6), a.remap(third, 6))).toEqual(sum);
    expect(Object.isFrozen(sum)).toBe(true);
    expect(Object.isFrozen(sum.terms[0])).toBe(true);
    expect(() => a.remap(half, 3)).toThrow(RangeError);
    expect(() => a.add(make(a, [[1, 2n]], 7, 11, 'log-free'), make(a, [[1, 2n]], 7, 13, 'log-free')))
      .toThrow(SeriesBound);
    expect(() => make(a, [[1, 2n]], 7, 2, 'power')).toThrow(TypeError);
    expect(() => make(a, [[1, 2n]], 7, 0, 'power')).toThrow(RangeError);
    expect(() => a.power(half, 257)).toThrow(SeriesBound);
    const tiny = context(5);
    expect(() => tiny.reciprocal(make(tiny, [[0, 1n], [1, -1n]], 6))).toThrow(PolynomialWorkExceeded);
    expect(a.reciprocal(make(a, [[0, 1n], [1, -1n]], 6)).terms).toHaveLength(6);
  });
});
