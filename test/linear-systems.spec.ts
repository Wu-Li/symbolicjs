import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importDependencies, importsymbolicjs, systemsDependencies} from '../src/index.js';
import type {EqualityNode, SystemOptions, SystemResult} from '../src/index.js';

const math = importsymbolicjs(create(all!));
const solve = (equations: readonly (EqualityNode | string)[], targets = ['x', 'y'], options?: SystemOptions) =>
  math.solveSystem(equations, targets, options);

const finite = (result: SystemResult) => {
  if (result.kind !== 'finite') throw new Error(result.kind);
  return result.solutions[0]!;
};
const family = (result: SystemResult) => {
  if (result.kind !== 'parametric') throw new Error(result.kind);
  return result.families[0]!;
};
const text = (values: Readonly<Record<string, {toString(): string}>>) => Object.fromEntries(
  Object.entries(values).map(([name, value]) => [name, value.toString()])
);

describe('exact linear systems', () => {
  it('solves independent square and overdetermined fixtures and validates originals', () => {
    const system = ['x+y+z=:=6', '2*x-y+z=:=3', 'x+2*y-z=:=2'];
    const result = solve(system, ['x', 'y', 'z'], {diagnostics: true});
    expect(text(finite(result).values)).toEqual({x: '1', y: '2', z: '3'});
    expect(finite(result).verification.status).toBe('proven');
    expect(result).toMatchObject({steps: [{rule: 'linear-determinant'}]});
    const rect = finite(solve(['x+y=:=3', 'x-y=:=1', '2*x=:=4']));
    expect(text(rect.values)).toEqual({x: '2', y: '1'});
    expect(finite(solve(['x^2-x^2+x=:=1'], ['x'])).values.x?.toString()).toBe('1');
  });

  it('provides a free-coordinate witness and avoids capture', () => {
    const line = family(solve(['x+y=:=2']));
    expect(line.parameters).toEqual([{name: '_t0', domain: 'real'}]);
    expect(line.values.x?.evaluate({_t0: 7})).toBe(-5);
    expect(line.values.y?.evaluate({_t0: 7})).toBe(7);
    expect(family(solve(['x+y=:=_t0'])).parameters).toEqual([{name: '_t1', domain: 'real'}]);
    const isolated = importsymbolicjs(create(all!));
    isolated.import({_t0: 7});
    expect(family(isolated.solveSystem(['x+y=:=2'], ['x', 'y'])).parameters[0]?.name).toBe('_t1');
    expect(family(solve(['x+y=:=2'], ['x', 'y'], {assumptions: ['_t0!=0']})).parameters[0]?.name).toBe('_t1');
  });

  it('keeps equation and target permutations on the same parameter locus', () => {
    const rows = ['a*x=:=0', 'b*x=:=0'];
    const options = {conditions: 'all'} as const;
    const a = solve(rows, ['x'], options);
    const b = solve([...rows].reverse(), ['x'], options);
    expect(finite(a).conditions.map((c) => c.expression.toString())).toEqual(finite(b).conditions.map((c) => c.expression.toString()));
    expect(a).toMatchObject({excluded: [{conditions: [{kind: 'zero'}]}]});
    const first = solve(['a*x+b*y=:=1'], ['x', 'y'], options);
    const second = solve(['a*x+b*y=:=1'], ['y', 'x'], options);
    expect(second).toMatchObject({targets: ['y', 'x']});
    expect(Object.keys(family(second).values)).toEqual(['y', 'x']);
    expect(text(family(first).values)).toEqual(text(family(second).values));
    expect(family(first).conditions.map((c) => c.expression.toString()))
      .toEqual(family(second).conditions.map((c) => c.expression.toString()));
  });

  it('distinguishes identity, contradiction and an excluded consistency branch', () => {
    expect(solve(['x=:=x'], ['x'])).toMatchObject({kind: 'identity', conditions: []});
    expect(solve(['a*x=:=0'], ['x'], {assumptions: ['a==0']})).toMatchObject({kind: 'identity'});
    expect(solve(['a*x=:=1'], ['x'], {assumptions: ['a==0']})).toMatchObject({kind: 'contradiction', conditions: []});
    const inconsistent = ['x+y=:=1', 'x+y=:=a'];
    const result = solve(inconsistent, ['x', 'y'], {conditions: 'all'});
    expect(result).toMatchObject({kind: 'contradiction', conditions: [{kind: 'nonzero'}], excluded: [{conditions: [{kind: 'zero'}]}]});
    if (result.kind !== 'contradiction') throw new Error(result.kind);
    expect(result.conditions[0]?.expression.toString()).toBe('a - 1');
    expect(solve(inconsistent)).toMatchObject({kind: 'contradiction', assumed: [{kind: 'nonzero'}]});
    expect(family(solve(inconsistent, ['x', 'y'], {assumptions: ['a==1']})).values.x?.evaluate({_t0: 7})).toBe(-6);
  });

  it('carries only determinant evidence on the square path and keeps original holes', () => {
    const square = ['a*x+b*y=:=1', 'c*x+d*y=:=2'];
    const result = solve(square, ['x', 'y'], {conditions: 'all'});
    expect(finite(result).conditions.map((c) => c.expression.toString())).toEqual(['a * d - b * c']);
    expect(result).toMatchObject({excluded: [{conditions: [{kind: 'zero'}]}]});
    const permutation = finite(solve(['a*x+y=:=1', 'x=:=2']));
    expect(permutation.conditions).toEqual([]);
    const hole = solve(['(a/a)*x=:=1'], ['x']);
    expect(finite(hole).values.x?.toString()).toBe('1');
    expect(hole).toMatchObject({assumed: [{kind: 'nonzero'}]});
    expect(solve(['(a/a)*x=:=x'], ['x'], {conditions: 'all'})).toMatchObject({kind: 'identity', conditions: [{kind: 'nonzero'}]});
    expect(solve(['a*x / b=:=c'], ['x'], {assumptions: ['b==0']})).toMatchObject({kind: 'unsupported', reason: 'undefined-equation'});
    expect(finite(solve(['a*x / b=:=c'], ['x'])).values.x?.toString()).toBe('b * c / a');
  });

  it('keeps residual parameter assumptions out of generic projection', () => {
    for (const assumptions of [['a*b==0'], ['a^2+b^2<=0']]) {
      const result = solve(['a*x=:=b'], ['x'], {assumptions});
      expect(result).toMatchObject({kind: 'partial', reason: 'unresolved-pivot', conditions: [{kind: 'nonzero'}]});
      expect(result).not.toHaveProperty('assumed');
      if (result.kind !== 'partial') throw new Error(result.kind);
      expect(result.solutions[0]?.values.x?.toString()).toBe('b / a');
    }
    const underdetermined = solve(['a*x+b*y=:=1'], ['x', 'y'], {assumptions: ['a*b==0'], conditions: 'all'});
    expect(underdetermined).toMatchObject({kind: 'partial', unresolved: [{kind: 'nonzero'}]});
    const contextZero = solve(['(a*b)*x=:=1'], ['x'], {assumptions: ['a*b==0']});
    expect(contextZero).toMatchObject({kind: 'partial', reason: 'unresolved-pivot'});
    expect(finite(solve(['a*x=:=b'], ['x'], {assumptions: ['a!=0']})).conditions).toEqual([]);
  });

  it('declines unsupported expressions and target holes and validates input and limits', () => {
    for (const input of ['(x^2-1)/(x-1)=:=2', 'x/x=:=1']) {
      expect(solve([input], ['x'])).toMatchObject({kind: 'unsupported', reason: 'target-domain'});
    }
    expect(solve(['x*y=:=0'])).toMatchObject({kind: 'unsupported', reason: 'nonlinear-system'});
    expect(solve(['sin(x)=:=0'], ['x'])).toMatchObject({kind: 'unsupported', reason: 'unsupported-equation'});
    expect(solve(['x=:=1'], ['x'], {domain: 'complex'})).toMatchObject({kind: 'unsupported', reason: 'complex-domain'});
    expect(solve(['x=:=1'], ['x'], {limits: {work: 1}})).toMatchObject({kind: 'limit', limit: 'polynomial-work'});
    expect(solve(['x=:=a+b'], ['x'], {limits: {variables: 1}})).toMatchObject({kind: 'limit', limit: 'algebra-variables'});
    expect(solve(['x=:=a^3'], ['x'], {limits: {degree: 2}})).toMatchObject({kind: 'limit', limit: 'algebra-degree'});
    expect(solve(['x=:=1'], ['x'], {limits: {columns: 0}})).toMatchObject({kind: 'limit', limit: 'algebra-degree'});
    expect(() => solve([], ['x'])).toThrow(TypeError);
    expect(() => solve(['x=:=1'], [])).toThrow(TypeError);
    expect(() => solve(['x=:=1'], ['x', 'x'])).toThrow(TypeError);
    expect(() => solve(['x=:=1'], ['pi'])).toThrow(TypeError);
    expect(() => solve(['x=:=1'], ['x'], {assumptions: ['x>0']})).toThrow(TypeError);
    expect(() => solve([math.parse('x+1') as EqualityNode], ['x'])).toThrow(TypeError);
    expect(finite(solve(['x=:=1'], ['x'])).values.x?.toString()).toBe('1');
  });

  it('preserves revived input, output freezing, group parity and standalone install boundaries', () => {
    const group = importDependencies(create(all!), systemsDependencies);
    const original = group.parseEquation('x+y=:=3');
    const revived = group.symbolic.math.revive<EqualityNode>(JSON.stringify(original));
    const result = group.solveSystem([revived, 'x-y=:=1'], ['x', 'y']);
    expect(text(finite(result).values)).toEqual({x: '2', y: '1'});
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(finite(result).values)).toBe(true);
  });
});
