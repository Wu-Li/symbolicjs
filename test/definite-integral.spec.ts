import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {analysisDependencies, importDependencies, importsymbolicjs} from '../src/index.js';
import type {DefiniteIntegralOptions, DefiniteIntegralResult, IntegralBound} from '../src/index.js';
import {DefiniteContext, DefiniteFailure} from '../src/calculus/definite-integral.js';
import {CountingWork, rationalEndpoint} from '../src/sets/endpoint.js';
import {constantEndpointWithWork} from '../src/inequalities/constant-endpoint.js';
import {normalizeRational} from '../src/core/exact-rational.js';
import {PolynomialWorkExceeded} from '../src/algebra/univariate.js';

const math = importsymbolicjs(create(all!));
const integrate = (input: string, a: IntegralBound, b: IntegralBound, options?: DefiniteIntegralOptions) =>
  math.definiteIntegral(input, 'x', a, b, options);
const exact = (result: DefiniteIntegralResult) => {
  expect(result).toMatchObject({kind: 'expression', method: 'fundamental-theorem', verification: {status: 'proven'}});
  if (result.kind !== 'expression') throw new Error(JSON.stringify(result));
  return result;
};

describe('exact proper integration', () => {
  it('orders finite bounds exactly and certifies continuous endpoint values', () => {
    expect(exact(integrate('x^2', 0, 1)).value.toString()).toBe('1 / 3');
    expect(exact(integrate('x^2', 1, 0)).value.toString()).toBe('-1 / 3');
    expect(exact(integrate('sin(x)', 0, 'pi')).value.toString()).toBe('2');
    expect(exact(integrate('sin(x)', 'pi', 0)).value.toString()).toBe('-2');
    expect(exact(integrate('1/x', 0, 0)).value.toString()).toBe('0');
    expect(exact(integrate('1/x', 1, 2)).value.evaluate()).toBeCloseTo(Math.log(2));
  });

  it('checks symbolic bounds under explicitly proved ordering without specializing the question', () => {
    expect(integrate('x^2', 'a', 'b')).toMatchObject({kind: 'unsupported', reason: 'unordered-bounds'});
    const forward = exact(integrate('x^2', 'a', 'b', {assumptions: ['a < b', 'a > 0']}));
    const reverse = exact(integrate('x^2', 'b', 'a', {assumptions: ['a > 0', 'a < b']}));
    expect(forward.value.evaluate({a: 1, b: 2})).toBeCloseTo(7 / 3);
    expect(reverse.value.evaluate({a: 1, b: 2})).toBeCloseTo(-7 / 3);
    expect(exact(integrate('x^2', 'a', 'a')).value.toString()).toBe('0');
    expect(exact(integrate('x^2', 'a', 'b', {assumptions: ['b==a']})).value.toString()).toBe('0');
    expect(integrate('1/x', 'a', 'b', {assumptions: ['a<b']})).toMatchObject({kind: 'unsupported', reason: 'unproved-domain'});
    expect(integrate('x', '0/0', '0/0')).toMatchObject({kind: 'unsupported', reason: 'invalid-bound'});
    expect(integrate('x', 'x', 'x')).toMatchObject({kind: 'unsupported', reason: 'invalid-bound'});
    expect(integrate('x', 'mystery(2)', 'mystery(2)')).toMatchObject({kind: 'unsupported', reason: 'invalid-bound'});
  });

  it('distinguishes original gaps, incomplete primitive domains and unresolved methods', () => {
    expect(integrate('log(x)', -1, 1)).toMatchObject({kind: 'unsupported', reason: 'outside-domain'});
    expect(integrate('1/x', -1, 1)).toMatchObject({kind: 'divergent', reason: 'infinite'});
    expect(exact(integrate('1/sqrt(x)', 0, 1)).value.evaluate()).toBe(2);
    expect(integrate('exp(-x)', 0, Infinity)).toMatchObject({kind: 'unsupported', reason: 'improper-required'});
    expect(exact(integrate('x*asin(x)', -1, 1)).value.evaluate()).toBeCloseTo(Math.PI / 4);
    expect(integrate('unknown(x)', 0, 1)).toMatchObject({kind: 'unsupported', reason: 'unproved-domain'});
    expect(integrate('sign(x)', -1, 1)).toMatchObject({kind: 'unsupported', reason: 'unproved-domain'});
    expect(integrate('exp(x^300)', 0, 1)).toMatchObject({kind: 'limit', limit: 'algebra-degree'});
    expect(integrate('exp(x^2)', 0, 1)).toMatchObject({kind: 'unsupported', reason: 'unproved-antiderivative'});
    expect(integrate('x', 0, 'i', {domain: 'complex'})).toMatchObject({kind: 'unsupported', reason: 'complex-domain'});
    const conditional = exact(integrate('exp(a*x)', 0, 1, {conditions: 'all'}));
    expect(conditional.conditions.map((c) => [c.kind, c.expression.toString()])).toEqual([['nonzero', 'a']]);
    expect(conditional.excluded?.[0]?.conditions).toMatchObject([{kind: 'zero'}]);
    expect(exact(integrate('exp(a*x)', 0, 1)).assumed).toMatchObject([{kind: 'nonzero'}]);
    expect(conditional.value.evaluate({a: 2})).toBeCloseTo((Math.exp(2) - 1) / 2);
  });

  it('keeps exact bounds, input nodes and work limits consistent across install groups', () => {
    const group = importDependencies(create(all!), analysisDependencies);
    const expression = group.parse('x^2');
    expect(exact(group.definiteIntegral(expression, 'x', 0, 1))).toEqual(exact(integrate('x^2', 0, 1)));
    expect(integrate('x^2', 0, 1, {limits: {work: 20}})).toMatchObject({kind: 'limit', limit: 'polynomial-work'});
    expect(() => group.definiteIntegral(expression, 'pi', 0, 1)).toThrow(TypeError);
    expect(() => group.definiteIntegral(null as unknown as string, 'x', 0, 1)).toThrow(TypeError);
    expect(() => group.definiteIntegral(expression, 'x', null as unknown as number, 1)).toThrow(TypeError);
    expect(integrate('x', Infinity, Infinity)).toMatchObject({kind: 'unsupported', reason: 'invalid-bound'});
    group.import({pi: 4}, {override: true});
    expect(group.definiteIntegral(expression, 'x', 0, 'pi')).toMatchObject({kind: 'unsupported', reason: 'invalid-bound'});
  });
});


it('keeps interval requirements out of parameter scope and rejects opaque definedness', () => {
  const context = new DefiniteContext('x', {}, math.symbolic, new CountingWork(10_000));
  expect(() => context.scope({conditions: [{kind: 'positive', expression: math.parse('x')}]})).toThrow(DefiniteFailure);
  expect(() => context.guard({kind: 'defined', expression: math.parse('x')})).toThrow(DefiniteFailure);
  expect(context.conditions.size).toBe(0);
  expect(integrate('x', 0, 1, {assumptions: ['x==0']})).toMatchObject({kind: 'unsupported', reason: 'unproved-antiderivative'});
  const pi = constantEndpointWithWork('pi', undefined, new CountingWork(10_000));
  if (!('enclosure' in pi)) throw new Error('Expected an irrational pi endpoint');
  const {lo, hi} = pi.enclosure();
  const midpoint = normalizeRational(lo.numerator * hi.denominator + hi.numerator * lo.denominator,
    2n * lo.denominator * hi.denominator)!;
  const endpointWork = new DefiniteContext('x', {}, math.symbolic, new CountingWork(1));
  expect(() => endpointWork.endpointOrder(rationalEndpoint(midpoint), pi)).toThrow(PolynomialWorkExceeded);
  const bound = context.readBound(1);
  const exhausted = new DefiniteContext('x', {}, math.symbolic, new CountingWork(2));
  expect(() => exhausted.valueAt(math.parse('x^2'), bound, 'left')).toThrow('polynomial-work');
});
