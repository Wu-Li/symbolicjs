// The algebra limits of differentiate and the inequality domain (Wu-Li/spoke#1261, E3).
import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';

const math = importsymbolicjs(create(all!, {predictable: true})) as unknown as Record<string, any>;
const quotient = (power: number) => `1/(x+y+z+a+b+c)^${power}`;
const limits = {maximumMonomials: 33, maximumRebuildNodes: 200};

describe('algebra limits of an operation that asks a condition', () => {
  it('keeps the derivative and lists the undecided condition', () => {
    const plain = math.differentiate(quotient(3), 'x');
    const bounded = math.differentiate(quotient(3), 'x', {limits});
    expect(bounded.kind).toBe('expression');
    expect(bounded.value.toString()).toBe(plain.value.toString());
    expect(bounded.conditions).toHaveLength(plain.conditions.length + (plain.assumed?.length ?? 0));
    expect(bounded.assumed ?? []).toEqual([]);
  });

  it('answers limit for a domain it may not expand', () => {
    expect(math.domainOf(quotient(100), 'x', {limits})).toMatchObject({kind: 'limit'});
  });

  it('accepts the keys where the views are shared', () => {
    expect(math.gradient('x^2*y', ['x', 'y'], {limits}).kind).toBe('expression');
    expect(math.solveInequality('x^2 < 4', 'x', {limits}).kind).toBe('set');
  });

  it('keeps a condition that can never hold when it may not decide it', () => {
    const source = '1/((x+1)^2 - x^2 - 2*x - 1)';
    expect(math.differentiate(source, 'x').kind).toBe('unsupported');
    expect(math.differentiate(source, 'x', {limits: {maximumMonomials: 1}})).toMatchObject({kind: 'expression'});
  });

  it('rejects a value out of range and an unknown key', () => {
    for (const bad of [{maximumMonomials: 0}, {maximumDegree: -1}, {maximumNodes: 1.5}, {nothing: 1}]) {
      expect(() => math.differentiate('x', 'x', {limits: bad}), JSON.stringify(bad)).toThrow(RangeError);
      expect(() => math.domainOf('x', 'x', {limits: bad}), JSON.stringify(bad)).toThrow(RangeError);
    }
    expect(() => math.integrate('x', 'x', {limits})).toThrow();
  });
});
