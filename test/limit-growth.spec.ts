import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {analysisDependencies, importDependencies, importsymbolicjs} from '../src/index.js';
import type {LimitOptions, LimitValueResult} from '../src/index.js';
import {SymbolicContext} from '../src/core/symbolic-context.js';
import {limitWith} from '../src/real-analysis/limits.js';

const math = importsymbolicjs(create(all!));
const limit = (input: string, point = Infinity, options?: LimitOptions) => math.limit(input, 'x', point, options);
const finite = (result: LimitValueResult) => {
  expect(result.kind).toBe('value');
  return result.kind === 'value' ? result.value.toString() : '';
};
const osc = {kind: 'does-not-exist', reason: 'oscillatory'};
const unknown = {kind: 'unsupported'};

describe('limit growth certificates and oscillation', () => {
  it('orders exact exponential, rational and logarithmic growth on both tails', () => {
    for (const input of ['x*exp(-x)', 'exp(x)/exp(2*x)', 'exp(-x^2)*x^100', 'x^(-1/2)*log(x)^4', 'log(x)^2/x']) {
      expect(finite(limit(input))).toBe('0');
    }
    expect(limit('x/log(x)^3')).toMatchObject({kind: 'infinite', sign: 1});
    expect(limit('x^3/log(-x)', -Infinity)).toMatchObject({kind: 'infinite', sign: -1});
    expect(limit('log(-x)/x', -Infinity)).toMatchObject({kind: 'value'});
    expect(limit('-x^3*exp(-x)', -Infinity)).toMatchObject({kind: 'infinite', sign: 1});
    expect(finite(limit('exp(x+2)/exp(x)'))).toBe('exp(2)');
    expect(finite(limit('(exp(x)*x^2)^2/(exp(2*x)*x^4)'))).toBe('1');
    expect(finite(limit('exp((x^2-1)/(x-1))/exp(x)'))).toBe('exp(1)');
    expect(limit('exp(x/(x-x))/exp(x)')).toMatchObject({kind: 'does-not-exist', reason: 'not-defined-near-point'});
    expect(limit('exp(x)/(x-x)')).toMatchObject({kind: 'does-not-exist', reason: 'not-defined-near-point'});
    expect(finite(limit('0*exp(x)'))).toBe('0');
    expect(limit('exp(x)-exp(2*x)')).toMatchObject(unknown);
    expect(limit('exp(x)/exp(1/x)')).toMatchObject({kind: 'infinite', sign: 1});
    expect(finite(limit('log((x))^3/x'))).toBe('0');
    expect(limit('exp(x)/((x-x)*exp(x))')).toMatchObject({kind: 'does-not-exist', reason: 'not-defined-near-point'});
    expect(limit('exp(x)*(x-x)^-2')).toMatchObject({kind: 'does-not-exist', reason: 'not-defined-near-point'});
    expect(limit('(exp(x)*log(x))^(1/2)/exp(x)')).toMatchObject(unknown);
    expect(limit('exp(x)/(2*x+sin(x))')).toMatchObject(unknown);
  });

  it('proves actual whole-expression oscillation when the phase covers repeated values', () => {
    for (const input of ['sin(1/x)', 'cos(1/x)', '-sin(1/x)']) {
      expect(limit(input, 0)).toMatchObject(osc);
      expect(limit(input, 0, {direction: 'left'})).toMatchObject(osc);
    }
    for (const input of ['x*sin(x)', '(2*sin(x)-1)*x', '2+3*cos(x)', '2-3*cos(x)', 'cos(x)*x+exp(-x)']) {
      expect(limit(input)).toMatchObject(osc);
    }
    expect(limit('sin(2*pi*floor(1/x))', 0, {direction: 'right'})).not.toMatchObject(osc);
    expect(limit('abs(sin(1/x))', 0)).toMatchObject(unknown);
    expect(limit('x*(1+sin(x))')).toMatchObject(unknown);
    expect(limit('sin(exp(x)^x)')).toMatchObject(unknown);
  });

  it('squeezes vanishing factors, preserves offsets and detects uniformly signed divergence', () => {
    expect(finite(limit('0*sin(1/x)', 0))).toBe('0');
    expect(finite(limit('2 + x*sin(1/x)', 0))).toBe('2');
    expect(finite(limit('2 - x*sin(1/x)', 0))).toBe('2');
    expect(finite(limit('x*sin(1/x)+2', 0))).toBe('2');
    expect(finite(limit('exp(-x)*sin(x)'))).toBe('0');
    expect(limit('x*(2+sin(x))')).toMatchObject({kind: 'infinite', sign: 1});
    expect(limit('(sin(x)-2)*x')).toMatchObject({kind: 'infinite', sign: -1});
    expect(limit('0*sin(1/(x-x))', 0)).toMatchObject({kind: 'does-not-exist', reason: 'not-defined-near-point'});
  });

  it('requires trusted function semantics and remains reproducible across inputs and budget retry', () => {
    const entry = math.symbolic.registry.getFunction('sin')!;
    const changed = new SymbolicContext(math.symbolic.math, math.symbolic.registry.withFunction({...entry, continuity: 'unknown'}));
    expect(limitWith(changed)('sin(x)', 'x', Infinity)).toMatchObject(unknown);
    const input = '2 + x*sin(1/x)';
    expect(limit(input, 0, {limits: {work: 40}})).toMatchObject({kind: 'limit', limit: 'polynomial-work'});
    const group = importDependencies(create(all!), analysisDependencies);
    expect(finite(group.limit(group.parse(input), 'x', 0))).toBe(finite(limit(input, 0)));
  });
});
