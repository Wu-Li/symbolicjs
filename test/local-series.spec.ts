import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {analysisDependencies, importDependencies, importsymbolicjs} from '../src/index.js';
import type {SeriesOptions, SeriesResult} from '../src/index.js';

const math = importsymbolicjs(create(all!));
const solve = (input: string, point = 0, order = 4, options?: SeriesOptions) => math.series(input, 'x', point, order, options);
const exact = (result: SeriesResult) => {
  if (result.kind !== 'expression') throw new Error(JSON.stringify(result));
  return result;
};
const terms = (result: SeriesResult) => exact(result).series.terms.map((t) =>
  [t.exponent.numerator, t.exponent.denominator, t.logPower, t.coefficient.toString()]);

describe('punctured Laurent, Puiseux and logarithmic series', () => {
  it('certifies reciprocal precision and odd Laurent reflection on both sides', () => {
    expect(terms(solve('1/sin(x)'))).toEqual([[-1, 1, 0, '1'], [1, 1, 0, '1 / 6'], [3, 1, 0, '7 / 360']]);
    expect(terms(solve('1/sin(x)', 0, 4, {direction: 'left'}))).toEqual([[-1, 1, 0, '-1'], [1, 1, 0, '-1 / 6'], [3, 1, 0, '-7 / 360']]);
    expect(terms(solve('cot(x)'))).toEqual([[-1, 1, 0, '1'], [1, 1, 0, '-1 / 3'], [3, 1, 0, '-1 / 45']]);
    expect(terms(solve('1/x^2'))).toEqual([[-2, 1, 0, '1']]);
    expect(terms(solve('x^-3'))).toEqual([[-3, 1, 0, '1']]);
    expect(terms(solve('abs(1/x)', 0, 4, {direction: 'left'}))).toEqual([[-1, 1, 0, '1']]);
    expect(solve('abs(1/x)')).toMatchObject({kind: 'unsupported'});
  });

  it('preserves original punctured guards through cancellation and zero powers', () => {
    expect(terms(solve('(x^2-1)/(x-1)', 1))).toEqual([[0, 1, 0, '2'], [1, 1, 0, '1']]);
    expect(terms(solve('sin(x)/x'))).toEqual([[0, 1, 0, '1'], [2, 1, 0, '-1 / 6']]);
    expect(terms(solve('x/x'))).toEqual([[0, 1, 0, '1']]);
    expect(terms(solve('(x/x)^0'))).toEqual([[0, 1, 0, '1']]);
    expect(terms(solve('0*(1/x)', 0, 3, {direction: 'right'}))).toEqual([]);
    expect(solve('(1/(x-x))^0', 0, 3, {direction: 'right'})).toMatchObject({kind: 'unsupported'});
    const symbolic = exact(solve('1/(a*x+x^2)', 0, 2, {direction: 'right'}));
    expect(symbolic.assumed?.map((c) => c.expression.toString())).toEqual(['a']);
    expect(terms(symbolic)).toEqual([[-1, 1, 0, '1 / a'], [0, 1, 0, '-1 / a ^ 2'], [1, 1, 0, '1 / a ^ 3']]);
  });

  it('retains exact ramification and distinguishes branches of principal powers and real roots', () => {
    const r = exact(solve('sqrt(x+x^2)', 0, 4, {direction: 'right', diagnostics: true}));
    expect(r.series.ramification).toBe(2);
    expect(r.steps).toMatchObject([{rule: 'punctured-local-series'}]);
    expect(terms(r)).toEqual([[1, 2, 0, '1'], [3, 2, 0, '1 / 2'], [5, 2, 0, '-1 / 8'], [7, 2, 0, '1 / 16']]);
    expect(solve('sqrt(x+x^2)', 0, 4, {direction: 'left'})).toMatchObject({kind: 'unsupported'});
    expect(solve('sqrt(x+x^2)')).toMatchObject({kind: 'unsupported'});
    const negative = exact(solve('nthRoot(-2*x,3)', 0, 4, {direction: 'right'}));
    expect(negative.series.terms[0]!.exponent).toEqual({numerator: 1, denominator: 3});
    expect(negative.value.evaluate({x: 1 / 8})).toBeCloseTo(-Math.cbrt(1 / 4));
    expect(solve('(-2*x)^(1/3)', 0, 4, {direction: 'right'})).toMatchObject({kind: 'unsupported'});
    expect(terms(solve('exp(sqrt(x))', 0, 2, {direction: 'right'})))
      .toEqual([[0, 1, 0, '1'], [1, 2, 0, '1'], [1, 1, 0, '1 / 2'], [3, 2, 0, '1 / 6']]);
  });

  it('preserves positive logarithmic terms at the absolute cutoff', () => {
    const right = {direction: 'right'} as const;
    expect(terms(solve('log(x)', 0, 4, right))).toEqual([[0, 1, 1, '1']]);
    expect(terms(solve('log(x+x^2)', 0, 4, right)))
      .toEqual([[0, 1, 1, '1'], [1, 1, 0, '1'], [2, 1, 0, '-1 / 2'], [3, 1, 0, '1 / 3']]);
    const boundary = exact(solve('x^4*log(x)', 0, 4, right));
    expect(terms(boundary)).toEqual([[4, 1, 1, '1']]);
    expect(boundary.value.evaluate({x: 1 / 4})).toBeCloseTo((1 / 4) ** 4 * Math.log(1 / 4));
    expect(terms(solve('(log(x))^2', 0, 3, right))).toEqual([[0, 1, 2, '1']]);
    expect(terms(solve('log(1/x)', 0, 3, right))).toEqual([[0, 1, 1, '-1']]);
    expect(solve('log(abs(x))')).toMatchObject({kind: 'unsupported'});
    expect(solve('1/log(x)', 0, 4, right)).toMatchObject({kind: 'unsupported'});
  });

  it('rejects divergent finite-center compositions and independently undefined points', () => {
    const right = {direction: 'right'} as const;
    expect(solve('exp(1/x)', 0, 3, right)).toMatchObject({kind: 'unsupported'});
    expect(solve('exp(log(x))', 0, 3, right)).toMatchObject({kind: 'unsupported'});
    expect(math.series('x', 'x', '1/0', 3, right)).toMatchObject({kind: 'unsupported'});
    expect(solve('sqrt(a*x)')).toMatchObject({kind: 'unsupported'});
  });

  it('raises input precision without refilling work and agrees with standalone analysis', () => {
    const input = 'log((x-sin(x))/x^3)';
    const right = {direction: 'right'} as const;
    expect(solve(input, 0, 3, {...right, limits: {work: 150}})).toMatchObject({kind: 'limit', limit: 'polynomial-work'});
    const direct = solve(input, 0, 3, right);
    expect(terms(direct)).toEqual([[0, 1, 0, 'log(1 / 6)'], [2, 1, 0, '-1 / 20']]);
    const group = importDependencies(create(all!), analysisDependencies);
    const node = group.parse(input);
    const before = JSON.stringify(node);
    expect(terms(group.series(node, 'x', 0, 3, right))).toEqual(terms(direct));
    expect(JSON.stringify(node)).toBe(before);
  });
});
