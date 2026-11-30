import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {analysisDependencies, importDependencies, importsymbolicjs} from '../src/index.js';
import type {DifferentiateResult, SeriesOptions, SeriesResult, SeriesPoint} from '../src/index.js';
import {exactRationalValue} from '../src/core/exact-rational.js';
import {SymbolicContext} from '../src/core/symbolic-context.js';
import {seriesWith} from '../src/real-analysis/taylor.js';

const math = importsymbolicjs(create(all!));
const solve = (s: string, point: SeriesPoint = 0, order = 5, options?: SeriesOptions) => math.series(s, 'x', point, order, options);
function result(r: SeriesResult) {
  if (r.kind !== 'expression') throw new Error(JSON.stringify(r));
  return r;
}
const terms = (r: SeriesResult) => result(r).series.terms.map((t) => [t.exponent.numerator, t.coefficient.toString()]);

describe('regular Taylor expansions', () => {
  it.each([
    ['exp(x)', [[0, '1'], [1, '1'], [2, '1 / 2'], [3, '1 / 6'], [4, '1 / 24']]],
    ['sin(x)', [[1, '1'], [3, '-1 / 6']]],
    ['cos(x)', [[0, '1'], [2, '-1 / 2'], [4, '1 / 24']]],
    ['tan(x)', [[1, '1'], [3, '1 / 3']]],
    ['log(1+x)', [[1, '1'], [2, '-1 / 2'], [3, '1 / 3'], [4, '-1 / 4']]],
    ['exp(log(1+x))', [[0, '1'], [1, '1']]],
    ['sqrt(1+x)', [[0, '1'], [1, '1 / 2'], [2, '-1 / 8'], [3, '1 / 16'], [4, '-5 / 128']]],
    ['nthRoot(1+x,3)', [[0, '1'], [1, '1 / 3'], [2, '-1 / 9'], [3, '5 / 81'], [4, '-10 / 243']]],
    ['atan(x)', [[1, '1'], [3, '-1 / 3']]],
    ['asin(x)', [[1, '1'], [3, '1 / 6']]],
    ['sinh(x)', [[1, '1'], [3, '1 / 6']]],
    ['cosh(x)', [[0, '1'], [2, '1 / 2'], [4, '1 / 24']]],
    ['tanh(x)', [[1, '1'], [3, '-1 / 3']]],
    ['(1+x)^-2', [[0, '1'], [1, '-2'], [2, '3'], [3, '-4'], [4, '5']]],
    ['+(1+x)^0', [[0, '1']]]
  ])('matches independent exact coefficients for %s', (input, expected) => {
    const r = solve(input);
    expect(terms(r)).toEqual(expected);
    expect(result(r).series).toMatchObject({variable: 'x', order: 5, ramification: 1, direction: 'two-sided'});
  });

  it('matches a derivative oracle at a regular nonzero point and left parity', () => {
    const expression = 'x^4-2*x+1';
    const right = result(solve(expression, 2, 5, {direction: 'right'}));
    const left = result(solve(expression, 2, 5, {direction: 'left'}));
    const differentiate = (math as typeof math & {differentiate(e: string, variables: readonly string[]): DifferentiateResult}).differentiate;
    for (const t of right.series.terms) {
      const n = t.exponent.numerator;
      const d = n ? differentiate(expression, Array(n).fill('x')) : undefined;
      const value = d?.kind === 'expression' ? d.value.evaluate({x: 2}) as number : n ? NaN : 13;
      let factorial = 1;
      for (let j = 1; j <= n; j++) factorial *= j;
      expect(t.coefficient.evaluate()).toBe(value / factorial);
      expect(left.series.terms.find((term) => term.exponent.numerator === n)!.coefficient.evaluate()).toBe(((-1) ** n) * value / factorial);
    }
    expect(terms(solve('abs(x)', 0, 2, {direction: 'left'}))).toEqual([[1, '1']]);
    expect(terms(solve('abs(-x)', 0, 2, {direction: 'right'}))).toEqual([[1, '1']]);
    expect(terms(solve('abs(x^2)', 0, 4))).toEqual([[2, '1']]);
    expect(terms(solve('abs(x^2)', 0, 1))).toEqual([]);
    expect(solve('abs(x)', 0, 2)).toMatchObject({kind: 'unsupported', reason: 'unproved-regularity'});
    expect(solve('abs(a+x)', 0, 2)).toMatchObject({kind: 'unsupported'});
  });

  it('supports exact angle regularity without using rounded tangent at a pole', () => {
    const c = result(solve('cos(x)', 'pi/4', 3));
    const s = result(solve('sin(x)', 'pi/2', 3));
    expect(c.series.terms[0]!.coefficient.evaluate()).toBeCloseTo(Math.SQRT1_2);
    expect(s.series.terms[0]!.coefficient.toString()).toBe('1');
    expect(terms(solve('sin(x)', '3*pi/2', 1))).toEqual([[0, '-1']]);
    expect(terms(solve('cos(x)', 'pi', 1))).toEqual([[0, '-1']]);
    expect(terms(solve('cos(x)', '2*pi', 1))).toEqual([[0, '1']]);
    const tangent = result(solve('tan(x)', 'pi/4', 3));
    expect(tangent.series.terms.map((term) => term.coefficient.evaluate())).toEqual(expect.arrayContaining([expect.closeTo(1), expect.closeTo(2)]));
    expect(terms(solve('tan(x)', 'pi/2', 2))).toEqual([[-1, '-1'], [1, '1 / 3']]);
    expect(solve('tan(x)', 1, 2)).toMatchObject({kind: 'unsupported', reason: 'unproved-regularity'});
  });

  it('carries symbolic guards into inversion and records certified domains for the point', () => {
    expect(terms(solve('exp(a*x)', 0, 4))).toEqual([[0, '1'], [1, 'a'], [2, 'a ^ 2 / 2'], [3, 'a ^ 3 / 6']]);
    const generic = result(solve('1/(a+x)', 0, 4));
    expect(generic.assumed).toMatchObject([{kind: 'nonzero'}]);
    expect(generic.conditions).toEqual([]);
    const all = result(solve('1/(a+x)', 0, 4, {conditions: 'all'}));
    expect(all.conditions).toMatchObject([{kind: 'nonzero'}]);
    expect(all.excluded).toMatchObject([{conditions: [{kind: 'zero'}]}]);
    expect(terms(all)).toEqual([[0, '1 / a'], [1, '-1 / a ^ 2'], [2, '1 / a ^ 3'], [3, '-1 / a ^ 4']]);
    expect(result(solve('1/(a+x)', 0, 4, {assumptions: ['a!=0']}))).not.toHaveProperty('assumed');
    expect(result(solve('x', '1/a', 2)).assumed?.map((c) => c.expression.toString())).toEqual(['a']);
    expect(result(solve('log(a+x)', 0, 2)).conditions).toMatchObject([{kind: 'positive'}]);
    expect(solve('log(a+x)+log(-a+x)', 0, 2)).toMatchObject({kind: 'unsupported', reason: 'unproved-regularity'});
    expect(solve('x', 'x+1')).toMatchObject({kind: 'unsupported', reason: 'invalid-point'});
    expect(solve('x', 'f(a)')).toMatchObject({kind: 'unsupported'});
  });

  it('does not round tiny nonzero coefficients or cancel original holes', () => {
    expect(terms(solve('1/exp(-1000)', 0, 2))).toEqual([[0, '1 / exp(-1000)']]);
    const small = result(solve('1/((1+1e-100)-1)', 0, 1));
    expect(exactRationalValue(small.value)).toEqual({numerator: 10n ** 100n, denominator: 1n});
    for (const input of ['0*(1/(x-x))', '(1/(x-x))^0', 'sqrt(x)', 'log(x)', 'asin(x+1)']) {
      expect(solve(input)).toMatchObject({kind: 'unsupported', reason: 'unproved-regularity'});
    }
    const radical = result(solve('sqrt(2+x)', 0, 2));
    expect(radical.series.terms[0]!.coefficient.evaluate()).toBeCloseTo(Math.SQRT2);
  });

  it('validates semantics, arities, typed work limits and untrusted instance names', () => {
    for (const input of ['sin(x, 1)', 'log(x, 2)', 'nthRoot(x+1,0)', 'f(x)']) {
      expect(solve(input)).toMatchObject({kind: 'unsupported', reason: 'unsupported-function'});
    }
    for (const input of ['x^x', 'x = 1', 'i+x']) {
      expect(solve(input)).toMatchObject({kind: 'unsupported', reason: 'unsupported-node'});
    }
    expect(solve('x', Infinity)).toMatchObject({kind: 'expression', series: {terms: [{exponent: {numerator: -1, denominator: 1}}]}});
    expect(solve('x', 0, 65)).toMatchObject({kind: 'limit', limit: 'algebra-degree'});
    expect(solve('x^257', 0, 2)).toMatchObject({kind: 'limit', limit: 'algebra-degree'});
    expect(solve('exp(x)', 0, 3, {limits: {work: 2}})).toMatchObject({kind: 'limit', limit: 'polynomial-work'});
    expect(solve('exp(x)', 0, 3, {domain: 'complex'})).toMatchObject({kind: 'unsupported', reason: 'complex-domain'});
    expect(() => solve('exp(x)', 0, 0)).toThrow(RangeError);
    expect(() => math.series('x', 'pi', 0, 2)).toThrow(TypeError);
    expect(() => solve('x', 0, 2, {assumptions: ['x>0']})).toThrow(TypeError);
    const cos = math.symbolic.registry.getFunction('cos')!;
    expect(() => math.symbolic.registry.withFunction({...cos, series: 'unrecognized' as never})).toThrow(TypeError);
    const altered = new SymbolicContext(math.symbolic.math, math.symbolic.registry.withFunction({...cos, series: 'log'}));
    expect(seriesWith(altered)('sin(x)', 'x', 0, 3)).toMatchObject({kind: 'unsupported', reason: 'unsupported-function'});
    const instance = importsymbolicjs(create(all!));
    instance.import({pi: 3}, {override: true});
    expect(instance.series('sin(x)', 'x', 'pi/4', 3)).toMatchObject({kind: 'unsupported', reason: 'unsupported-node'});
  });

  it('agrees on standalone installation, revival and expression representation', () => {
    const group = importDependencies(create(all!), analysisDependencies);
    const original = group.parse('exp(t)');
    const json = JSON.stringify(original);
    const revived = group.symbolic.math.revive<typeof original>(json);
    const r = result(group.series(revived, 't', group.parse('0'), 3, {diagnostics: true}));
    expect(terms(r)).toEqual(terms(solve('exp(x)', 0, 3)));
    expect(r.steps).toMatchObject([{rule: 'regular-taylor-series'}]);
    expect(JSON.stringify(revived)).toBe(json);
    expect(Object.isFrozen(r.series.terms)).toBe(true);
    expect(Object.isFrozen(r.series.terms[0]!.exponent)).toBe(true);
  });
});
