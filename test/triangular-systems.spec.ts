import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importDependencies, importsymbolicjs, systemsDependencies} from '../src/index.js';
import type {SystemOptions, SystemResult} from '../src/index.js';
import {PolynomialWork} from '../src/algebra/univariate.js';
import {SymbolicContext} from '../src/core/symbolic-context.js';
import {SystemSearch} from '../src/systems/search.js';
import {solveTriangular} from '../src/systems/triangular.js';

const math = importsymbolicjs(create(all!));
const solve = (equations: readonly string[], targets = ['x', 'y'], options?: SystemOptions) =>
  math.solveSystem(equations, targets, options);
const finite = (r: SystemResult) => {
  if (r.kind !== 'finite') throw new Error(JSON.stringify(r));
  return r.solutions;
};
const pairs = (r: SystemResult, names = ['x', 'y']) => finite(r)
  .map((s) => names.map((name) => s.values[name]!.toString()).join(',')).sort();

describe('triangular system reduction', () => {
  it.each([
    [['x^2+y^2=:=25', 'x+y=:=7'], ['3,4', '4,3']],
    [['x*y=:=6', 'x+y=:=5'], ['2,3', '3,2']],
    [['x*y=:=0', 'x+y=:=1'], ['0,1', '1,0']],
    [['x*y=:=0', 'x^2+y^2=:=1'], ['-1,0', '0,-1', '0,1', '1,0']]
  ])('verifies every rational pair for %j', (equations, expected) => {
    const result = solve(equations, ['x', 'y'], {diagnostics: true});
    expect(pairs(result)).toEqual(expected);
    expect(result).toMatchObject({steps: [{rule: 'triangular-substitution'}]});
    expect(finite(result).every((s) => s.verification.status === 'proven' && !s.conditions.length)).toBe(true);
    expect(pairs(solve([...equations].reverse(), ['y', 'x']))).toEqual(expected);
    const renamed = equations.map((e) => e.replaceAll('x', 'u').replaceAll('y', 'v'));
    expect(pairs(solve(renamed, ['u', 'v']), ['u', 'v'])).toEqual(expected);
  });

  it('preserves zero coefficient branches and explicit parameter conditions', () => {
    const equations = ['x*y=:=0', 'x^2+y^2=:=1', 'x=:=a'];
    const result = solve(equations, ['x', 'y'], {conditions: 'all'});
    expect(pairs(result)).toEqual(['0,-1', '0,1', 'a,0']);
    for (const s of finite(result)) {
      expect(s.conditions).toHaveLength(1);
      expect(s.conditions[0]!.kind).toBe('zero');
      expect(s.conditions[0]!.expression.toString()).toBe(s.values.x!.toString() === '0' ? 'a' : 'a ^ 2 - 1');
    }
    expect(pairs(solve(equations, ['x', 'y'], {assumptions: ['a==1']}))).toEqual(['1,0']);
    expect(pairs(solve(equations, ['x', 'y'], {assumptions: ['a==0']}))).toEqual(['0,-1', '0,1']);
    expect(solve(['a*x*y=:=0', 'x^2+y^2=:=1'])).toMatchObject({kind: 'partial'});
  });

  it('uses exact univariate intersection and preserves unavailable irrational branches', () => {
    expect(solve(['x^2=:=2', 'x^3=:=1'], ['x'])).toMatchObject({kind: 'contradiction'});
    expect(solve(['x^2+y^2=:=1', 'x+y=:=5'])).toMatchObject({kind: 'contradiction'});
    expect(solve(['x^2=:=2'], ['x'])).toMatchObject({kind: 'partial', reason: 'unresolved-branch', solutions: []});
    const mixed = solve(['(3*x-1)*(x^2-2)=:=0'], ['x']);
    expect(mixed).toMatchObject({kind: 'partial', reason: 'unresolved-branch'});
    if (mixed.kind !== 'partial') throw new Error(mixed.kind);
    expect(mixed.solutions.map((s) => s.values.x!.toString())).toEqual(['1 / 3']);
    expect(solve(['x*y=:=0'])).toMatchObject({kind: 'unsupported', reason: 'positive-dimensional'});
  });

  it('rejects only the proven poles after back-substitution', () => {
    expect(solve(['(x^2-1)/(x-1)=:=2'], ['x'])).toMatchObject({kind: 'contradiction'});
    expect(pairs(solve(['(x^2-1)/(x-1)=:=3'], ['x']), ['x'])).toEqual(['2']);
    expect(pairs(solve(['((x-1)^2*(x-2))/(x-1)=:=0'], ['x']), ['x'])).toEqual(['2']);
    expect(solve(['x/(x-x)=:=0'], ['x'])).toMatchObject({kind: 'unsupported', reason: 'undefined-equation'});
    expect(solve(['sin(x)=:=y', '1/(x-x)=:=0'])).toMatchObject({kind: 'unsupported', reason: 'undefined-equation'});
  });

  it('verifies default exponential inversion and declines unestablished meanings', () => {
    expect(pairs(solve(['exp(x)=:=y', 'y=:=2']))).toEqual(['log(2),2']);
    expect(pairs(solve(['2*exp(x)+y=:=6', 'y=:=2']))).toEqual(['log(2),2']);
    expect(pairs(solve(['exp(x)=:=y', 'y=:=1']))).toEqual(['0,1']);
    expect(solve(['exp(x)=:=y', 'y=:=0'])).toMatchObject({kind: 'contradiction'});
    expect(solve(['exp(x)/x=:=2'], ['x'])).toMatchObject({kind: 'unsupported'});
    expect(solve(['exp(x)=:=y', 'x+y=:=1'])).toMatchObject({kind: 'partial', reason: 'unresolved-branch'});
    for (const name of ['exp', 'log']) {
      const registry = math.symbolic.registry.withFunction({...math.symbolic.registry.getFunction(name)!, semantic: 'opaque'});
      const symbolic = new SymbolicContext(math.symbolic.math, registry);
      const altered = solveTriangular(['exp(x)=:=2'], ['x'], {}, {
        symbolic, ArrayNode: math.ArrayNode, parseEquation: math.parseEquation
      }, new SystemSearch(new PolynomialWork(5_000_000), 64, 64));
      expect(altered).toBeUndefined();
    }
  });

  it('keeps opaque residual replay unresolved and avoids capturing the exponential atom', () => {
    expect(solve(['x^2=:=1', 'exp(x)=:=2'], ['x'])).toMatchObject({
      kind: 'partial', reason: 'unresolved-branch', solutions: []
    });
    expect(solve(['a*exp(x)=:=1'], ['x'])).toMatchObject({kind: 'unsupported'});
    const configured = importsymbolicjs(create(all!));
    configured.import({_u0: 7});
    expect(pairs(configured.solveSystem(['exp(x)=:=2'], ['x']), ['x'])).toEqual(['log(2)']);
  });

  it('reports truncated search and supports a complete deterministic retry through the group', () => {
    const equations = ['x*y=:=0', 'x^2+y^2=:=1'];
    expect(solve(equations, ['x', 'y'], {limits: {branches: 2}})).toMatchObject({kind: 'limit', limit: 'branches'});
    expect(solve(equations, ['x', 'y'], {limits: {candidates: 1}})).toMatchObject({kind: 'limit', limit: 'candidates'});
    expect(solve(equations, ['x', 'y'], {limits: {work: 100}})).toMatchObject({kind: 'limit', limit: 'polynomial-work'});
    expect(() => solve(equations, ['x', 'y'], {limits: {branches: -1}})).toThrow(RangeError);
    const group = importDependencies(create(all!), systemsDependencies);
    const direct = solve(equations);
    expect(pairs(group.solveSystem(equations, ['x', 'y']))).toEqual(pairs(direct));
    expect(Object.isFrozen(direct)).toBe(true);
    expect(Object.isFrozen(finite(direct))).toBe(true);
  });
});
