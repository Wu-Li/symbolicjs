import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {analysisDependencies, importDependencies, importsymbolicjs} from '../src/index.js';
import type {LimitOptions, LimitValueResult} from '../src/index.js';
import {SymbolicContext} from '../src/core/symbolic-context.js';
import {limitWith} from '../src/real-analysis/limits.js';

const math = importsymbolicjs(create(all!));
const solve = (expression: string, point = Infinity, options?: LimitOptions) => math.limit(expression, 'x', point, options);
const text = (r: LimitValueResult) => {
  if (r.kind !== 'value') throw new Error(JSON.stringify(r));
  return r.value.toString();
};

describe('composition and extended-real limits', () => {
  it('uses reciprocal coordinates without losing the original end domains', () => {
    expect(text(solve('sin(1/x)'))).toBe('0');
    expect(text(solve('sin(1/x)', -Infinity))).toBe('0');
    expect(solve('log(1/x)')).toMatchObject({kind: 'infinite', sign: -1});
    expect(solve('log(-x)')).toMatchObject({kind: 'does-not-exist', reason: 'not-defined-near-point'});
    expect(solve('sqrt(-x)')).toMatchObject({kind: 'does-not-exist', reason: 'not-defined-near-point'});
    expect(solve('exp(x)+1/(x-x)')).toMatchObject({kind: 'does-not-exist', reason: 'not-defined-near-point'});
    expect(solve('0*exp(1/(x-x))')).toMatchObject({kind: 'does-not-exist', reason: 'not-defined-near-point'});
  });

  it('uses trusted range endpoints and exact finite continuity', () => {
    expect(text(solve('exp(x)', -Infinity))).toBe('0');
    expect(solve('exp(x)')).toMatchObject({kind: 'infinite', sign: 1});
    expect(text(solve('atan(x)'))).toBe('pi / 2');
    expect(text(solve('atan(x)', -Infinity))).toBe('-pi / 2');
    expect(solve('log(x)')).toMatchObject({kind: 'infinite', sign: 1});
    expect(text(math.limit('exp(x)', 'x', '-Infinity'))).toBe('0');
    expect(math.limit('exp(x)', 'x', 'Infinity')).toMatchObject({kind: 'infinite', sign: 1});
    expect(solve('abs(exp(x))')).toMatchObject({kind: 'infinite', sign: 1});
    expect(solve('sqrt(exp(x))')).toMatchObject({kind: 'infinite', sign: 1});
    expect(solve('sin(x)')).toMatchObject({kind: 'unsupported'});
    expect(text(solve('exp(log(x))', 0))).toBe('0');
    expect(text(solve('exp(sqrt(x))', 0))).toBe('1');
    expect(solve('atan(1/x)', 0)).toMatchObject({kind: 'does-not-exist', reason: 'different-one-sided-limits'});
  });

  it('applies log/exp inversion only on its trusted original real germ', () => {
    expect(solve('log(exp(x))')).toMatchObject({kind: 'infinite', sign: 1});
    expect(solve('log(exp(x))', -Infinity)).toMatchObject({kind: 'infinite', sign: -1});
    expect(solve('log(exp(1/x))', 0, {direction: 'right'})).toMatchObject({kind: 'infinite', sign: 1});
    expect(solve('log(-exp(x))', -Infinity)).toMatchObject({kind: 'unsupported'});
    expect(solve('log(exp(1/(x-x)))')).toMatchObject({kind: 'does-not-exist', reason: 'not-defined-near-point'});
    const exp = math.symbolic.registry.getFunction('exp')!;
    const changed = new SymbolicContext(math.symbolic.math, math.symbolic.registry.withFunction({...exp, continuity: 'unknown'}));
    expect(limitWith(changed)('exp(x)', 'x', Infinity)).toMatchObject({kind: 'unsupported'});
  });

  it('uses subtraction order, nonzero signs and indeterminate forms', () => {
    for (const [expression, sign] of [
      ['exp(x)+1', 1],
      ['1-exp(x)', -1],
      ['-2*exp(x)', -1],
      ['exp(x)/-2', -1],
      ['exp(x)-(-exp(x))', 1],
      ['exp(x)^3', 1]
    ] as const) expect(solve(expression)).toMatchObject({kind: 'infinite', sign});
    expect(text(solve('1/exp(x)'))).toBe('0');
    expect(text(solve('exp(x)^-2'))).toBe('0');
    expect(text(solve('exp(x)^0'))).toBe('1');
    expect(text(solve('exp(-x)+exp(-2*x)'))).toBe('0');
    expect(text(solve('exp(-x)^2'))).toBe('0 ^ 2');
    expect(solve('exp(-x)^-2')).toMatchObject({kind: 'unsupported'});
    expect(solve('+exp(x)')).toMatchObject({kind: 'infinite', sign: 1});
    expect(solve('-exp(x)')).toMatchObject({kind: 'infinite', sign: -1});
    expect(solve('-foo(x)')).toMatchObject({kind: 'unsupported'});
    expect(solve('x!')).toMatchObject({kind: 'unsupported'});
    for (const input of ['exp(x)-exp(2*x)', 'exp(x)/exp(2*x)', 'x*exp(-x)', 'a*exp(x)']) {
      expect(solve(input)).toMatchObject({kind: 'unsupported'});
    }
    expect(solve('a*exp(x)', Infinity, {assumptions: ['a>0']})).toMatchObject({kind: 'infinite', sign: 1});
    expect(solve('a*exp(x)', Infinity, {assumptions: ['a<0']})).toMatchObject({kind: 'infinite', sign: -1});
  });

  it('conjoins operand conditions and conservatively rejects detected incompatibilities', () => {
    const hypothetical = solve('exp(x)+1/(a+1/x)', Infinity, {conditions: 'all'});
    expect(hypothetical).toMatchObject({kind: 'infinite', sign: 1, conditions: [{kind: 'nonzero'}]});
    expect(solve('log(a+1/x)+log(-a+1/x)')).toMatchObject({kind: 'unsupported'});
  });

  it('rewrites variable powers only with both operands defined and an eventually positive base', () => {
    const e = '(1+1/x)^x';
    expect(text(solve(e))).toBe('exp(1)');
    expect(solve('exp(x)^foo(x)')).toMatchObject({kind: 'unsupported'});
    expect(solve('(1+exp(-x))^x')).toMatchObject({kind: 'unsupported'});
    expect(solve('exp(x)^0.5')).toMatchObject({kind: 'infinite', sign: 1});
    expect(solve('(-1-1/x)^x')).toMatchObject({kind: 'unsupported'});
    expect(solve('(1+1/x)^(1/(x-x))')).toMatchObject({kind: 'does-not-exist', reason: 'not-defined-near-point'});
    expect(solve(e, Infinity, {limits: {work: 80}})).toMatchObject({kind: 'limit', limit: 'polynomial-work'});
    const group = importDependencies(create(all!), analysisDependencies);
    expect(text(group.limit(e, 'x', Infinity))).toBe(text(solve(e)));
  });
});
