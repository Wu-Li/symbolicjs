import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {analysisDependencies, importDependencies, importsymbolicjs} from '../src/index.js';
import type {DefiniteIntegralResult, IntegralBound, NumericIntegral, QuadratureOptions, QuadratureResult} from '../src/index.js';
import {gaussKronrod, NumericEvaluationFailure} from '../src/calculus/gauss-kronrod.js';

const math = importsymbolicjs(create(all!));
const integrate = (input: string, a: IntegralBound, b: IntegralBound, options?: QuadratureOptions) =>
  math.quadrature(input, 'x', a, b, options);

function approximate(result: QuadratureResult | DefiniteIntegralResult): NumericIntegral {
  expect(result).toMatchObject({kind: 'approximate', method: 'gauss-kronrod-15', errorKind: 'heuristic'});
  if (result.kind !== 'approximate') throw new Error(JSON.stringify(result));
  expect(result.errorEstimate).toBeGreaterThanOrEqual(0);
  return result;
}

describe('adaptive G7–K15 quadrature', () => {
  it('uses the known polynomial panel order and a scale-appropriate tolerance for cancellation', () => {
    const tolerance = {absolute: 1e-12, relative: 0};
    const direct = approximate(gaussKronrod([{lo: -1, hi: 1, evaluate: (x) => x ** 12}], false, tolerance, 15, 0)!);
    expect(direct.value).toBeCloseTo(2 / 13, 13);
    expect(direct.evaluations).toBe(15);
    expect(direct.converged).toBe(true);
    const cancel = approximate(integrate('x^3', -1, 1, {absoluteTolerance: 1e-12, relativeTolerance: 0}));
    expect(cancel.value).toBe(0);
    expect(cancel.tolerance).toEqual(tolerance);
    expect(cancel.converged).toBe(true);
    const oscillatory = approximate(integrate('sin(175*x)', 0, 'pi'));
    expect(oscillatory.value).toBeCloseTo(2 / 175, 10);
    expect(oscillatory.subdivisions).toBeGreaterThan(0);
    expect(oscillatory.converged).toBe(true);
    const reversed = approximate(integrate('sin(175*x)', 'pi', 0));
    expect(reversed.value).toBe(-oscillatory.value);
    expect(reversed.errorEstimate).toBe(oscillatory.errorEstimate);
  });

  it('checks bounded open pieces and all three infinite charts', () => {
    for (const [input, lo, hi, expected] of [
      ['exp(-x)', 0, Infinity, 1],
      ['exp(x)', -Infinity, 0, 1],
      ['1/(1+x^2)', -Infinity, Infinity, Math.PI],
      ['1/sqrt(abs(x))', -1, 1, 4],
      ['log(x)', 0, 1, -1]
    ] as const) {
      const result = approximate(integrate(input, lo, hi, {absoluteTolerance: 1e-8, relativeTolerance: 1e-8}));
      expect(result.value, input).toBeCloseTo(expected, 7);
      expect(result.converged, input).toBe(true);
    }
    expect(integrate('1/x', -1, 1)).toMatchObject({kind: 'unsupported', reason: 'divergent-integral'});
    expect(integrate('exp(-x^2)', 0, Infinity)).toMatchObject({kind: 'unsupported', reason: 'unproved-convergence'});
    expect(integrate('log(x)', -1, 1)).toMatchObject({kind: 'unsupported', reason: 'outside-domain'});
    expect(integrate('exp(-a*x)', 0, Infinity)).toMatchObject({kind: 'unsupported', reason: 'unfixed-parameter'});
    expect(approximate(integrate('exp(-a*x)', 0, Infinity, {assumptions: ['a==2']})).value).toBeCloseTo(1 / 2, 10);
  });

  it('preserves complete estimates at exhaustion and rejects invalid binary64 samples', () => {
    for (const limits of [{functionEvaluations: 15}, {intervalSubdivisions: 0}]) {
      const result = approximate(integrate('sin(175*x)', 0, 'pi', {limits}));
      expect(result.converged).toBe(false);
      expect(result.evaluations).toBe(15);
      expect(result.subdivisions).toBe(0);
    }
    expect(integrate('1/sqrt(abs(x))', -1, 1, {limits: {functionEvaluations: 29}})).toMatchObject({
      kind: 'limit', limit: 'function-evaluations'
    });
    expect(integrate('x', 1, 1 + Number.EPSILON)).toMatchObject({kind: 'unsupported', reason: 'numeric-bounds'});
    expect(integrate('x', '1', '1+1e-25')).toMatchObject({kind: 'unsupported', reason: 'numeric-bounds'});
    const almostAdjacent = approximate(gaussKronrod([{lo: 1, hi: 1 + 256 * Number.EPSILON, evaluate: () => 1}],
      false, {absolute: Number.MIN_VALUE, relative: 0}, 150, 10)!);
    expect(almostAdjacent.converged).toBe(false);
    expect(almostAdjacent.value).toBeCloseTo(256 * Number.EPSILON, 25);
    expect(almostAdjacent.subdivisions).toBeGreaterThan(0);
    expect(() => gaussKronrod([
      {lo: -1.7e308, hi: -5e307, evaluate: () => 1},
      {lo: 5e307, hi: 1.7e308, evaluate: () => 1}
    ], false, {absolute: 1, relative: 0}, 30, 0)).toThrow(NumericEvaluationFailure);
    expect(integrate('1e308', 0, 1)).toMatchObject({kind: 'unsupported', reason: 'nonfinite-evaluation'});
    expect(integrate('exp(1000+x)', 0, 1)).toMatchObject({kind: 'unsupported', reason: 'nonfinite-evaluation'});
    expect(approximate(integrate('x', 1, 1)).evaluations).toBe(0);
    expect(integrate('x', Infinity, Infinity)).toMatchObject({kind: 'unsupported', reason: 'invalid-bound'});
    expect(() => integrate('x', 0, 1, {absoluteTolerance: Infinity})).toThrow(RangeError);
    expect(() => integrate('x', 0, 1, {absoluteTolerance: 0, relativeTolerance: 0})).toThrow(RangeError);
    expect(() => integrate('x', 0, 1, {limits: {functionEvaluations: -1}})).toThrow(RangeError);
    expect(() => integrate('x', 0, 1, {limits: {unrecognized: 3}} as never)).toThrow(RangeError);
    expect(() => math.definiteIntegral('x', 'x', 0, 1, {numericFallback: 'true'} as never)).toThrow(TypeError);
    expect(integrate('x', 0, 1, {domain: 'complex'})).toMatchObject({kind: 'unsupported', reason: 'complex-domain'});
    expect(integrate('x', 'a', 1, {assumptions: ['a<1']})).toMatchObject({kind: 'unsupported', reason: 'numeric-bounds'});
    expect(integrate('exp(-x)', 1e300, Infinity)).toMatchObject({kind: 'unsupported', reason: 'nonfinite-evaluation'});
    expect(integrate('exp(x^300)/x', 0, 1)).toMatchObject({kind: 'limit', limit: 'algebra-degree'});
    expect(integrate('sign(x)', -1, 1)).toMatchObject({kind: 'unsupported', reason: 'unproved-domain'});
    expect(integrate('x', 0, 1, {assumptions: ['x==0']})).toMatchObject({kind: 'unsupported', reason: 'unproved-domain'});
    expect(() => math.quadrature('x', 'pi', 0, 1)).toThrow(TypeError);
    expect(() => math.quadrature(null as unknown as string, 'x', 0, 1)).toThrow(TypeError);
    expect(integrate('x', 0, 1, {assumptions: ['a^400==1']})).toMatchObject({kind: 'limit', limit: 'algebra-degree'});
    expect(integrate('unknown(x)', 0, 1)).toMatchObject({kind: 'unsupported', reason: 'unproved-domain'});
    expect(integrate('x', 0, 1, {limits: {work: 1}})).toMatchObject({kind: 'limit'});
  });

  it('installs both paths, invokes fallback only on request and never calls an override', () => {
    const group = importDependencies(create(all!), analysisDependencies);
    const input = group.parse('exp(-x^2)');
    const exactOnly = group.definiteIntegral(input, 'x', 0, 1);
    expect(exactOnly.kind).toBe('unsupported');
    const result = approximate(group.definiteIntegral(input, 'x', 0, 1, {numericFallback: true}));
    expect(result.value).toBeCloseTo(0.746824132812427, 12);
    expect(result).toEqual(approximate(group.quadrature(input, 'x', 0, 1)));
    expect(Object.isFrozen(result)).toBe(true);
    expect(group.definiteIntegral('x^2', 'x', 0, 1, {numericFallback: true}).kind).toBe('expression');
    expect(approximate(group.quadrature('pi*x', 'x', 0, 1)).value).toBeCloseTo(Math.PI / 2);
    expect(group.definiteIntegral('1/x', 'x', -1, 1, {numericFallback: true})).toMatchObject({kind: 'divergent'});
    let calls = 0;
    group.import({sin: () => { calls++; return 42; }}, {override: true});
    expect(group.quadrature('sin(x)', 'x', 0, 1)).toMatchObject({kind: 'unsupported', reason: 'nonfinite-evaluation'});
    expect(calls).toBe(0);
  });
});
