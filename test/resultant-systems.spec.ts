import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importDependencies, importsymbolicjs, systemsDependencies} from '../src/index.js';
import type {SystemOptions, SystemResult} from '../src/index.js';
import {ExactField, polyKey} from '../src/algebra/exact-field.js';
import {PolynomialWork} from '../src/algebra/univariate.js';
import {solveResultant, sylvesterResultant} from '../src/systems/resultants.js';
import {SystemSearch} from '../src/systems/search.js';

const math = importsymbolicjs(create(all!));
const solve = (es: readonly string[], targets = ['x', 'y'], opts?: SystemOptions) => math.solveSystem(es, targets, opts);
const conics = ['x^2+y^2=:=5', 'x^2+2*y^2=:=6'];
const pairs = (r: SystemResult, names = ['x', 'y']) => {
  if (r.kind !== 'finite') throw new Error(r.kind);
  return r.solutions.map((s) => names.map((name) => s.values[name]!.toString()).join(',')).sort();
};
const direct = (es: readonly string[], targets = ['x', 'y'], search = new SystemSearch(new PolynomialWork(5_000_000), 64, 64)) =>
  solveResultant(es, targets, {}, {symbolic: math.symbolic, ArrayNode: math.ArrayNode, parseEquation: math.parseEquation}, search);

describe('certified Sylvester elimination', () => {
  it('checks signed and squared Sylvester determinants independently', () => {
    const f = new ExactField(['x', 'y'], new Map(), 32, new PolynomialWork(5_000_000), math.symbolic.nodes);
    const p = (source: string) => f.read(math.parse(source)).n;
    const resultant = (a: string, b: string) => polyKey(sylvesterResultant(p(a), p(b), f, 16));
    expect(resultant('x-y', 'x-2')).toBe(polyKey(p('y-2')));
    expect(resultant('x-2', 'x-y')).toBe(polyKey(p('2-y')));
    expect(resultant('x^2+y^2-5', 'x^2+2*y^2-6')).toBe(polyKey(p('(y^2-1)^2')));
    expect(resultant('x*y', 'y-1')).toBe(polyKey(p('y-1')));
    expect(resultant('0', 'x-y')).toBe(polyKey(p('0')));
  });

  it('returns verified conic intersections without an affine variable', () => {
    const result = solve(conics, ['x', 'y'], {diagnostics: true});
    expect(pairs(result)).toEqual(['-2,-1', '-2,1', '2,-1', '2,1']);
    expect(result).toMatchObject({steps: [{rule: 'sylvester-resultant'}]});
    expect(pairs(solve([...conics].reverse(), ['y', 'x']))).toEqual(pairs(result));
    const renamed = conics.map((row) => row.replaceAll('x', 'v').replaceAll('y', 'u'));
    expect(pairs(solve(renamed, ['u', 'v']), ['v', 'u'])).toEqual(pairs(result));
    const group = importDependencies(create(all!), systemsDependencies);
    expect(pairs(group.solveSystem(conics, ['x', 'y']))).toEqual(pairs(result));
  });

  it('replays original operands after degree drops and rejects only proved extraneous fibers', () => {
    expect(pairs(direct(['x*y=:=0', 'y=:=1'])!)).toEqual(['0,1']);
    expect(pairs(direct(['y=:=1', 'x*y=:=0'])!)).toEqual(['0,1']);
    expect(solve(['y^2*x^2+1=:=0', 'y^2*x^2+2=:=0'])).toMatchObject({kind: 'contradiction'});
    const mixed = solve(['(y^2-1)*x^2+y^2-4=:=0', '(y^2-1)*x^2+2*(y^2-4)=:=0']);
    expect(pairs(mixed)).toEqual(['0,-2', '0,2']);
    expect(pairs(solve(['(x^2+y^2-5)*(x-2)/(x-2)=:=0', conics[1]!])))
      .toEqual(['-2,-1', '-2,1']);
    expect(direct(['1/(y-y)=:=x', 'y^2=:=1'])).toMatchObject({kind: 'unsupported', reason: 'undefined-equation'});
  });

  it('distinguishes an unresolved fiber from a zero resultant or a known pole', () => {
    const fiber = ['(y-1)*(x^2-2)=:=0', '(y-1)*(x^2-3)=:=0'];
    expect(direct(fiber)).toMatchObject({kind: 'partial', solutions: []});
    expect(solve(fiber, ['x', 'y'], {diagnostics: true}))
      .toMatchObject({kind: 'partial', steps: [{rule: 'triangular-substitution'}]});
    expect(solve(['(y-1)^2*(x^2-2)/(y-1)=:=0', fiber[1]!])).toMatchObject({kind: 'contradiction'});
    expect(solve(['(x^2+y^2-1)*(x^2+2)=:=0', '(x^2+y^2-1)*(y^2+2)=:=0']))
      .toMatchObject({kind: 'unsupported', reason: 'zero-resultant'});
    expect(direct(['x^2=:=1', 'x^2=:=2'])).toMatchObject({kind: 'contradiction'});
    expect(direct(['1=:=0', '3=:=0'])).toBeUndefined();
    expect(solve(['x^2+y^2=:=5', 'x^2+2*y^2=:=5'])).toMatchObject({kind: 'partial', solutions: []});
  });

  it('uses variable-anonymous orientation and declines unspecialized coefficients', () => {
    const impossible = ['(y^2-2)*x^2+1=:=0', '(y^2-2)*x^2+2=:=0'];
    expect(solve(impossible)).toMatchObject({kind: 'contradiction'});
    expect(solve(impossible.map((row) => row.replaceAll('x', 'v').replaceAll('y', 'u')), ['u', 'v']))
      .toMatchObject({kind: 'contradiction'});
    const parametric = ['x^2+y^2=:=a', 'x^2+2*y^2=:=6'];
    expect(solve(parametric)).toMatchObject({kind: 'unsupported'});
    expect(pairs(solve(parametric, ['x', 'y'], {assumptions: ['a==5']}))).toEqual(['-2,-1', '-2,1', '2,-1', '2,1']);
  });

  it('does not refill an earlier search or accept stopped enumeration as complete', () => {
    expect(solve(conics, ['x', 'y'], {limits: {branches: 1}})).toMatchObject({kind: 'limit', limit: 'branches'});
    expect(solve(conics, ['x', 'y'], {limits: {candidates: 2}})).toMatchObject({kind: 'limit', limit: 'candidates'});
    expect(solve(conics, ['x', 'y'], {limits: {rows: 3}})).toMatchObject({kind: 'limit', limit: 'algebra-degree'});
    expect(direct(conics, ['x', 'y'], new SystemSearch(new PolynomialWork(1), 64, 64)))
      .toMatchObject({kind: 'limit', limit: 'polynomial-work'});
    expect(pairs(solve(conics))).toHaveLength(4);
  });
});
