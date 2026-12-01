import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importDependencies, importsymbolicjs, systemsDependencies} from '../src/index.js';
import type {EqualityNode, RecurrenceOptions, RecurrenceResult} from '../src/index.js';

const math = importsymbolicjs(create(all!));
const solve = (e: EqualityNode | string, options?: RecurrenceOptions) => math.solveRecurrence(e, 'a', 'n', options);
function closed(result: RecurrenceResult) {
  if (result.kind !== 'closed-form') throw new Error(JSON.stringify(result));
  return result;
}
function sequence(result: RecurrenceResult, count: number, scope: Record<string, number> = {}): number[] {
  const r = closed(result);
  return Array.from({length: count}, (_x, i) => r.value.evaluate({...scope, [r.index.name]: r.index.from + i}) as number);
}
function approximately(actual: number[], expected: number[]): void {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i]!, 10));
}

describe('constant-coefficient recurrences', () => {
  it('verifies Fibonacci in exact Binet form with and without initial data', () => {
    const source = 'a(n+2)=:=a(n+1)+a(n)';
    const result = closed(solve(source, {initial: {0: 0, 1: 1}, diagnostics: true}));
    expect(result.steps).toMatchObject([{rule: 'characteristic-certificate', detail: 'order 2'}]);
    expect(result).toMatchObject({index: {name: 'n', domain: 'integer', from: 0}, parameters: [], conditions: [], verification: {status: 'proven'}});
    expect(result.value.toString()).toContain('sqrt(5)');
    approximately(sequence(result, 8), [0, 1, 1, 2, 3, 5, 8, 13]);
    approximately(sequence(solve(source, {initial: {3: 2, 4: 3}}), 6), [2, 3, 5, 8, 13, 21]);
    expect(closed(solve(source)).parameters).toEqual([{name: 'C0', domain: 'real'}, {name: 'C1', domain: 'real'}]);
  });

  it('handles exact repeated and negative rational roots and shifted indices', () => {
    const e = 'a(n+2)=:=4*a(n+1)-4*a(n)';
    expect(sequence(solve(e, {initial: {0: 1, 1: 4}}), 5)).toEqual([1, 4, 12, 32, 80]);
    expect(sequence(solve('a(n+1)=:=-2*a(n)', {initial: {3: '1/2'}}), 4)).toEqual([.5, -1, 2, -4]);
    const family = closed(solve(e));
    expect(family.parameters.map((p) => p.name)).toEqual(['C0', 'C1']);
    expect(sequence(family, 4, {C0: 1, C1: 1})).toEqual([1, 4, 12, 32]);
  });

  it('certifies real polar forms for non-unit and unit complex roots', () => {
    const unit = closed(solve('a(n+2)=:=-a(n)', {initial: {0: 1, 1: 2}}));
    expect(unit.value.toString()).toMatch(/cos.*sin/);
    approximately(sequence(unit, 6), [1, 2, -1, -2, 1, 2]);
    const nonUnit = solve('a(n+2)=:=2*a(n+1)-2*a(n)', {initial: {2: 1, 3: 3}});
    approximately(sequence(nonUnit, 6), [1, 3, 4, 2, -4, -12]);
    expect(closed(solve('a(n+2)=:=-a(n)')).parameters).toHaveLength(2);
  });

  it('checks nonresonant, resonant and repeatedly resonant forcing', () => {
    expect(sequence(solve('a(n+1)=:=2*a(n)+1', {initial: {0: 0}}), 6)).toEqual([0, 1, 3, 7, 15, 31]);
    expect(sequence(solve('a(n+1)=:=2*a(n)+2^n', {initial: {0: 0}}), 6)).toEqual([0, 1, 4, 12, 32, 80]);
    expect(sequence(solve('a(n+1)=:=2*a(n)+n*2^n', {initial: {0: 0}}), 6)).toEqual([0, 0, 2, 12, 48, 160]);
    expect(sequence(solve('a(n+2)-2*a(n+1)+a(n)=:=1', {initial: {0: 0, 1: 0}}), 7)).toEqual([0, 0, 1, 3, 6, 10, 15]);
    const negative = closed(solve('a(n+1)=:=2*a(n)+2^n', {initial: {'-2': 0} as unknown as Record<number, number>}));
    expect(negative.index.from).toBe(-2);
    expect(sequence(negative, 6)).toEqual([0, .25, 1, 3, 8, 20]);
    expect(sequence(solve('a(n+1)=:=3*a(n)+(-2)^n', {initial: {0: 0}}), 5)).toEqual([0, 1, 1, 7, 13]);
  });

  it('uses surviving degree, exact shift terms, and safe initial-key arithmetic', () => {
    const init = {initial: {0: 1}};
    const e = 'a(n+3)+a(n+1)=:=a(n+3)+2*a(n)';
    expect(sequence(solve(e, init), 5)).toEqual([1, 2, 4, 8, 16]);
    expect(sequence(solve(e.split('=:=').reverse().join('=:='), init), 5)).toEqual([1, 2, 4, 8, 16]);
    expect(sequence(solve('a((2*n+2)/2)=:=2*a(n)', init), 4)).toEqual([1, 2, 4, 8]);
    expect(sequence(solve('a(n+1)=:=a(n)/3', {initial: {0: math.fraction(1, 3)}}), 2)).toEqual([1 / 3, 1 / 9]);
    expect(() => solve(e, {initial: {1: 1, 2: 2}})).toThrow(TypeError);
    expect(() => solve('a(n+2)=:=-a(n)', {initial: {0: 1, 2: 2}})).toThrow(TypeError);
    for (const key of ['01', '-0', '9007199254740992']) {
      expect(() => solve(e, {initial: {[key]: 1}})).toThrow(TypeError);
    }
    expect(() => solve(e, {initial: [] as unknown as Record<number, number>})).toThrow(TypeError);
  });

  it('distinguishes unsupported models, transient roots, and exhausted resources', () => {
    expect(solve('a(n+2)=:=a(n+1)')).toMatchObject({kind: 'unsupported', reason: 'zero-root-transient'});
    expect(solve('a(n+3)=:=a(n+1)+a(n)')).toMatchObject({kind: 'unsupported', reason: 'characteristic-roots'});
    for (const input of ['a((n*n)/n+1)=:=2*a(n)', 'a(n+1)=:=n*a(n)', 'a(n+1)=:=a(n)^2',
      'a(n-1)=:=a(n)', 'a(n+1,n)=:=a(n)', '1=:=1', 'a(n)=:=a(n)']) {
      expect(solve(input)).toMatchObject({kind: 'unsupported', reason: 'recurrence-shape'});
    }
    for (const input of ['a(n+1)=:=a(n)+0^n', 'a(n+1)=:=a(n)+2^n+3^n', 'a(n+1)=:=a(n)+(2^n)^2']) {
      expect(solve(input)).toMatchObject({kind: 'unsupported', reason: 'forcing'});
    }
    expect(solve('a(n+1)=:=2*a(n)', {initial: {0: 'pi'}})).toMatchObject({kind: 'unsupported', reason: 'initial-verification'});
    expect(solve('a(n+1)=:=2*a(n)', {domain: 'complex'})).toMatchObject({kind: 'unsupported', reason: 'complex-domain'});
    expect(solve('a(n+1)=:=2*a(n)', {limits: {work: 1}})).toMatchObject({kind: 'limit', limit: 'polynomial-work'});
    expect(solve('a(n+500)=:=a(n)')).toMatchObject({kind: 'limit', limit: 'algebra-degree'});
    expect(() => math.solveRecurrence('a(n+1)=:=a(n)', 'n', 'n')).toThrow(TypeError);
    expect(() => solve(math.parse('n+1') as EqualityNode)).toThrow(TypeError);
  });

  it('uses hygienic coefficient names and agrees across group and input representations', () => {
    const group = importDependencies(create(all!), systemsDependencies);
    group.import({C0: 17});
    const e = group.parseEquation('u(k+1)=:=2*u(k)');
    const result = closed(group.solveRecurrence(e, 'u', 'k'));
    expect(result.index.name).toBe('k');
    expect(result.parameters[0]?.name).toBe('C1');
    expect(sequence(result, 5, {C1: 3})).toEqual([3, 6, 12, 24, 48]);
    expect(sequence(solve('a(n+1)=:=2*a(n)', {initial: {0: 3}}), 5)).toEqual([3, 6, 12, 24, 48]);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.parameters)).toBe(true);
    expect(Object.isFrozen(result.conditions)).toBe(true);
  });
});
