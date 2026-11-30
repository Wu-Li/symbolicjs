import {readFileSync} from 'node:fs';
import {all, create} from 'mathjs';
import {describe, expect, it, vi} from 'vitest';
import {RealSet, importsymbolicjs, importDependencies, transcendentalConstant} from '../src/index.js';
import type {InequalityOptions} from '../src/index.js';
import * as realSets from '../src/sets/real-set.js';
import {inequalitiesDependencies} from '../src/entries/inequalities.js';

const cases = JSON.parse(readFileSync(new URL('./fixtures/inequality-conformance.json', import.meta.url), 'utf8')) as [string, string][];
const math = importsymbolicjs(create(all!));
const solve = (input: string, options?: InequalityOptions) => math.solveInequality(input, 'x', options);
const exact = (input: string, options?: InequalityOptions) => {
  const result = solve(input, options);
  expect(result.kind, JSON.stringify(result)).toBe('set');
  if (result.kind !== 'set') throw new Error(input);
  return result;
};
const text = (input: string) => exact(input).value.toString();

describe('solveInequality', () => {
  it.each(cases)('solves %s', (input, expected) => expect(text(input)).toBe(expected));

  it('checks factor signs and poles independently on an exact grid', () => {
    const relations = [
      ['>', (sign: number) => sign > 0], ['>=', (sign: number) => sign >= 0],
      ['<', (sign: number) => sign < 0], ['<=', (sign: number) => sign <= 0],
      ['==', (sign: number) => sign === 0], ['!=', (sign: number) => sign !== 0]
    ] as const;
    for (const root of [-2, 0, 2]) {
      for (const [relation, holds] of relations) {
        const {value} = exact(`(x-(${root}))^2*(x^2-2)*(x-1)/(x+1)/(x-1) ${relation} 0`);
        for (let n = -12; n <= 12; n++) {
          expect(value.contains({numerator: BigInt(n), denominator: 4n})).toBe(
            n !== -4 && n !== 4 && holds((n - 4 * root) ** 2 * (n * n - 32) * (n + 4))
          );
        }
      }
    }
  });

  it('revives algebraic endpoints and agrees across representations and installs', () => {
    const {value} = exact('x^5-x-1>0');
    expect(value.contains(1)).toBe(false);
    expect(value.contains(2)).toBe(true);
    expect(RealSet.fromJSON(JSON.parse(JSON.stringify(value)), math).equals(value)).toBe(true);
    const group = create(all!);
    importDependencies(group, inequalitiesDependencies);
    const standalone = group as typeof math;
    expect(standalone.solveInequality(group.parse('0 < t^5-t-1'), 't')).toMatchObject({kind: 'set', value});
    expect(text('x<1 or (x>2 and x<3)')).toBe(text('(3>x and 2<x) or 1>x'));
    expect(text('1<x and x<3')).toBe(text('1 < x < 3'));
  });

  it('retains guards without making unresolved disjunctions unconditional', () => {
    expect(exact('x>0 and y>1').conditions).toMatchObject([{kind: 'positive'}]);
    expect(exact('y==0').conditions).toMatchObject([{kind: 'zero'}]);
    expect(exact('1/a == 1/a', {conditions: 'all'}).conditions).toMatchObject([{kind: 'nonzero'}]);
    expect(solve('x<0 or y>1')).toMatchObject({kind: 'unsupported', reason: 'parametric-endpoints'});
    expect(solve('0<1 or 1/(a*x)>0')).toMatchObject({kind: 'unsupported', reason: 'parametric-endpoints'});
    expect(solve('a*x>0')).toMatchObject({kind: 'unsupported', reason: 'parametric-endpoints'});
  });

  it('validates options and declines unsupported arithmetic', () => {
    for (const input of ['x+1', 'not(x>0)', 'x=2']) expect(() => solve(input)).toThrow(TypeError);
    expect(() => math.solveInequality('x>0', 'pi')).toThrow(TypeError);
    expect(() => solve('x>0', {limits: {work: -1}})).toThrow(RangeError);
    for (const input of ['exp(2*x)>2', 'sqrt(x, 2)<3', 'x^(1+1e-17)>0', 'x^x>1', 'x^y>1']) {
      expect(solve(input)).toMatchObject({kind: 'unsupported', reason: 'unsupported-function'});
    }
    expect(solve('tan(x)>0')).toMatchObject({kind: 'unsupported', reason: 'trigonometric'});
    expect(solve('x>0', {domain: 'complex'})).toMatchObject({kind: 'unsupported', reason: 'complex-domain'});
    expect(solve('x^257>0')).toMatchObject({kind: 'limit', limit: 'algebra-degree'});
  });

  it('shares a finite budget and clips only after verification', () => {
    const input = 'x^2>2 or x^2<3';
    expect(solve(input, {limits: {work: 10}})).toEqual({kind: 'limit', limit: 'polynomial-work'});
    expect(solve('x^2<3 or x^2>2', {limits: {work: 10}})).toEqual(solve(input, {limits: {work: 10}}));
    expect(text(input)).toBe('(-Infinity, Infinity)');
    expect(exact('x>0', {interval: RealSet.interval(-1, 2), diagnostics: true})).toMatchObject({steps: [{rule: 'inequality-sign-chart'}]});
    expect(exact('x>0', {interval: RealSet.interval(-1, 2)}).value.toString()).toBe('(0, 2]');
  });

  it('reports an undecided interval intersection without losing conditions', () => {
    const interval = RealSet.interval(0, transcendentalConstant('pi'));
    const input = 'x < 3.141592653589793';
    const result = solve(input, {interval, limits: {work: 300}});
    expect(result.kind).toBe('partial');
    if (result.kind !== 'partial') throw new Error('expected an undecided endpoint comparison');
    expect(result.inside.contains(1)).toBe(true);
    expect(result.inside.intersect(result.undecided).isEmpty()).toBe(true);
    expect(result.undecided.contains('3.14159265358979')).toBe(true);
    expect(exact(input, {interval}).value.contains('3.141592653589793')).toBe(false);
    expect(solve(`${input} and y>1`, {interval, limits: {work: 300}})).toMatchObject({kind: 'limit'});
  });

  it('detects a corrupted rational boundary in the emitted chart', () => {
    const wrong = RealSet.interval('-Infinity', '1/3', {hiClosed: false});
    const mock = vi.spyOn(realSets, 'fromNormalizedPieces').mockReturnValueOnce(wrong);
    try {
      expect(() => solve('3*x<=1')).toThrow('failed exact membership verification');
    } finally {
      mock.mockRestore();
    }
  });

});
