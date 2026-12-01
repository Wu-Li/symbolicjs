import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {analysisDependencies, importDependencies, importsymbolicjs} from '../src/index.js';
import type {DefiniteIntegralOptions, DefiniteIntegralResult, IntegralBound} from '../src/index.js';
import {definiteIntegralWith} from '../src/calculus/definite-integral.js';
import {SymbolicContext} from '../src/core/symbolic-context.js';

const math = importsymbolicjs(create(all!));
const solve = (input: string, a: IntegralBound, b: IntegralBound, options?: DefiniteIntegralOptions) =>
  math.definiteIntegral(input, 'x', a, b, options);
function exact(result: DefiniteIntegralResult) {
  expect(result).toMatchObject({kind: 'expression', verification: {status: 'proven'}});
  if (result.kind !== 'expression') throw new Error(JSON.stringify(result));
  return result;
}

describe('exact infinite-interval integration', () => {
  it('uses independent inward limits and preserves ordinary divergence', () => {
    expect(exact(solve('exp(-x)', 0, Infinity)).value.toString()).toBe('1');
    expect(exact(solve('exp(x)', '-Infinity', 0)).value.toString()).toBe('1');
    expect(exact(solve('exp(x)', 0, -Infinity)).value.toString()).toBe('-1');
    expect(exact(solve('1/(1+x^2)', -Infinity, Infinity)).value.evaluate()).toBeCloseTo(Math.PI);
    expect(solve('1/x', 1, Infinity)).toMatchObject({kind: 'divergent', reason: 'infinite', sign: 1});
    expect(solve('sin(x)', 0, Infinity)).toMatchObject({kind: 'divergent', reason: 'oscillation'});
    const symmetric = solve('x/(1+x^2)', -Infinity, Infinity);
    expect(symmetric).toMatchObject({kind: 'divergent', reason: 'infinite'});
    expect(symmetric).not.toHaveProperty('sign');
    expect(solve('log(x)', -Infinity, 1)).toMatchObject({kind: 'unsupported', reason: 'outside-domain'});
    expect(solve('exp(x^2)', 0, Infinity)).toMatchObject({kind: 'unsupported'});
    expect(solve('exp(x)/(1+x^2)', 0, Infinity)).toMatchObject({kind: 'unsupported'});
  });

  it('discloses strict decay and its complementary excluded branch', () => {
    const integrand = 'exp(-a*x)';
    const generic = exact(solve(integrand, 0, Infinity));
    expect(generic.value.toString()).toBe('1 / a');
    expect(generic.conditions.map((c) => [c.kind, c.expression.toString()])).toEqual([['positive', 'a']]);
    expect(generic.assumed).toBeUndefined();
    const allCases = exact(solve(integrand, 2, Infinity, {conditions: 'all'}));
    expect(allCases.value.evaluate({a: 2})).toBeCloseTo(Math.exp(-4) / 2);
    expect(allCases.excluded?.[0]?.conditions.map((c) => [c.kind, c.expression.toString()])).toEqual([['nonpositive', 'a']]);
    const reversed = exact(solve(integrand, Infinity, 2, {assumptions: ['a>0']}));
    expect(reversed.value.evaluate({a: 2})).toBeCloseTo(-Math.exp(-4) / 2);
    expect(reversed.conditions).toMatchObject([{kind: 'positive'}]);
    for (const assumption of ['a==0', 'a<0', 'a<=0']) {
      expect(solve(integrand, 0, Infinity, {assumptions: [assumption]}), assumption).toMatchObject({
        kind: 'divergent', reason: 'infinite', sign: 1
      });
    }
    expect(solve('exp(0*x)', 0, Infinity)).toMatchObject({kind: 'divergent', reason: 'infinite', sign: 1});
    expect(solve('exp(-a*x*(x/x))', -1, Infinity)).toMatchObject({kind: 'unsupported'});
  });

  it('checks extended-bound inputs, registry meaning and packed-style installation', () => {
    expect(solve('exp(x)', Infinity, Infinity)).toMatchObject({kind: 'unsupported', reason: 'invalid-bound'});
    expect(solve('1/x', 'a', Infinity)).toMatchObject({kind: 'unsupported', reason: 'unproved-domain'});
    const group = importDependencies(create(all!), analysisDependencies);
    expect(exact(group.definiteIntegral(group.parse('exp(-x)'), 'x', 0, Infinity)).value.toString()).toBe('1');
    const registry = math.symbolic.registry;
    const exp = registry.getFunction('exp')!;
    const changed = registry.withFunction({...exp, continuity: 'unknown'});
    expect(definiteIntegralWith(new SymbolicContext(math.symbolic.math, changed))('exp(-a*x)', 'x', 0, Infinity)).toMatchObject({
      kind: 'unsupported'
    });
  });
});
