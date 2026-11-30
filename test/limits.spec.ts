import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {analysisDependencies, importDependencies, importsymbolicjs} from '../src/index.js';
import type {LimitOptions, LimitValueResult, SeriesPoint} from '../src/index.js';

const math = importsymbolicjs(create(all!));
const solve = (input: string, point: SeriesPoint = 0, options?: LimitOptions) => math.limit(input, 'x', point, options);
const value = (result: LimitValueResult) => {
  if (result.kind !== 'value') throw new Error(JSON.stringify(result));
  return result.value.toString();
};

describe('domain-relative finite limits', () => {
  it('certifies limits through removable original holes and regular expansions', () => {
    expect(value(solve('sin(x)/x'))).toBe('1');
    expect(value(solve('(x^2-1)/(x-1)', 1))).toBe('2');
    expect(value(solve('0*(1/x)'))).toBe('0');
    expect(value(solve('cos(x)', 'pi'))).toBe('-1');
    expect(value(solve('a+x', 0))).toBe('a');
    expect(value(solve('(1-cos(x))/x^2'))).toBe('1 / 2');
    expect(value(solve('1/(a+x)', 0, {conditions: 'all'}))).toBe('1 / a');
    expect(solve('1/(a+x)', 0, {conditions: 'all'})).toMatchObject({
      conditions: [{kind: 'nonzero'}], excluded: [{conditions: [{kind: 'zero'}]}]
    });
  });

  it('uses actual accumulation, rejects an isolated point, and checks relative continuity at the boundary', () => {
    expect(value(solve('sqrt(x)'))).toBe('0');
    expect(solve('sqrt(x)', 0, {direction: 'left'})).toMatchObject({
      kind: 'does-not-exist', reason: 'not-defined-near-point', direction: 'left', conditions: []
    });
    expect(solve('sqrt(-x^2)')).toMatchObject({kind: 'does-not-exist', reason: 'not-defined-near-point'});
    expect(value(solve('asin(x)', 1))).toBe('asin(1)');
    expect(solve('asin(x)', 1, {direction: 'right'})).toMatchObject({kind: 'does-not-exist', reason: 'not-defined-near-point'});
    expect(value(solve('asin(x)', -1))).toBe('asin(-1)');
    expect(solve('log(x)')).toMatchObject({kind: 'infinite', sign: -1});
    expect(solve('log(x)', 0, {direction: 'left'})).toMatchObject({kind: 'does-not-exist', reason: 'not-defined-near-point'});
    expect(solve('f(x)')).toMatchObject({kind: 'unsupported', reason: 'unsupported-domain'});
  });

  it('uses leading exponent, log dominance and strict signs', () => {
    expect(solve('1/x', 0, {direction: 'left'})).toMatchObject({kind: 'infinite', sign: -1, direction: 'left'});
    expect(solve('1/x', 0, {direction: 'right'})).toMatchObject({kind: 'infinite', sign: 1, direction: 'right'});
    expect(solve('1/x^2')).toMatchObject({kind: 'infinite', sign: 1, direction: 'two-sided'});
    expect(solve('1+log(x)', 0, {direction: 'right'})).toMatchObject({kind: 'infinite', sign: -1});
    expect(solve('log(x)^2', 0, {direction: 'right'})).toMatchObject({kind: 'infinite', sign: 1});
    expect(value(solve('x*log(x)', 0, {direction: 'right'}))).toBe('0');
    expect(solve('1/(a*x)', 0, {direction: 'right'})).toMatchObject({
      kind: 'unsupported', reason: 'unproved-leading', assumed: [{kind: 'nonzero'}]
    });
    expect(solve('1/(a*x)', 0, {direction: 'right', assumptions: ['a>0']})).toMatchObject({kind: 'infinite', sign: 1});
  });

  it('distinguishes exact mismatches from unresolved symbolic and guard scopes', () => {
    for (const input of ['1/x', 'abs(x)/x', '1+(1/10^20)*abs(x)/x']) {
      expect(solve(input)).toMatchObject({kind: 'does-not-exist', reason: 'different-one-sided-limits'});
    }
    expect(solve('a*abs(x)/x')).toMatchObject({kind: 'unsupported', reason: 'unproved-two-sided'});
    expect(solve('a*abs(x)/x', 0, {assumptions: ['a!=0']})).toMatchObject({kind: 'does-not-exist', reason: 'different-one-sided-limits'});
    expect(solve('sqrt(a*x)')).toMatchObject({kind: 'unsupported', reason: 'unproved-two-sided'});
    expect(solve('x', 'x+1')).toMatchObject({kind: 'unsupported', reason: 'invalid-point'});
    expect(solve('x', '1/0')).toMatchObject({kind: 'unsupported'});
  });
});

describe('rational infinite tails', () => {
  it('compares degrees after certifying the original rational domain', () => {
    expect(value(solve('(3*x^2+1)/(x^2-5)', Infinity))).toBe('3');
    expect(value(solve('(x^2-1)/(x-1)^2', -Infinity))).toBe('1');
    expect(value(solve('1/(x-1)', '-Infinity'))).toBe('0');
    expect(value(solve('0/x', -Infinity))).toBe('0');
    expect(solve('0*(1/(x-x))', Infinity)).toMatchObject({kind: 'does-not-exist', reason: 'not-defined-near-point'});
    expect(solve('x^3', -Infinity)).toMatchObject({kind: 'infinite', sign: -1});
    expect(solve('-x^3', math.parse('Infinity'))).toMatchObject({kind: 'infinite', sign: -1});
    expect(solve('x', Infinity, {direction: 'right'})).toMatchObject({kind: 'does-not-exist', reason: 'not-defined-near-point'});
    expect(solve('x', -Infinity, {direction: 'left'})).toMatchObject({kind: 'does-not-exist', reason: 'not-defined-near-point'});
    expect(solve('a*x', Infinity)).toMatchObject({kind: 'unsupported', reason: 'unsupported-domain'});
  });

  it('shares resources and runs identically through the standalone analysis group', () => {
    expect(solve('sin(x)/x', 0, {limits: {work: 100}})).toMatchObject({kind: 'limit', limit: 'polynomial-work'});
    expect(solve('x', 0, {domain: 'complex'})).toMatchObject({kind: 'unsupported', reason: 'complex-domain'});
    expect(() => math.limit('x', 'pi', 0)).toThrow(TypeError);
    expect(() => solve('x', 0, {direction: 'up' as never})).toThrow(TypeError);
    const group = importDependencies(create(all!), analysisDependencies);
    const original = group.parse('sin(t)/t');
    const serialized = JSON.stringify(original);
    const result = group.limit(group.symbolic.math.revive<typeof original>(serialized), 't', group.parse('0'));
    expect(value(result)).toBe(value(solve('sin(x)/x')));
    expect(JSON.stringify(original)).toBe(serialized);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.conditions)).toBe(true);
  });
});
