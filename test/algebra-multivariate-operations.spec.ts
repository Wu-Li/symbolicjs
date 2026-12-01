import {all, create} from 'mathjs';
import type {MathNode} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import type {AlgebraOperationResult} from '../src/index.js';

// E2.6a public operations: multivariate cancel and together. Expected values and holes are hand-derived;
// parity is checked by exact evaluation in a Fraction instance at listed points.

const math = importsymbolicjs(create(all!)) as unknown as Record<string, (e: string, o?: object) => AlgebraOperationResult> & {parse(s: string): MathNode};
const exact = create(all!, {number: 'Fraction'});
type Expression = Extract<AlgebraOperationResult, {kind: 'expression'}>;
const run = (op: string, source: string, options: object = {}): Expression => {
  const result = math[op]!(source, options);
  if (result.kind !== 'expression') throw new Error(`${op}(${source}): ${JSON.stringify(result)}`);
  return result;
};
type Point = Record<string, string>;
const at = (source: string, point: Point): string | null => {
  try {
    const scope = Object.fromEntries(Object.entries(point).map(([k, v]) => [k, exact.fraction(v)]));
    return (exact.evaluate(source, scope) as {toFraction(): string}).toFraction();
  } catch {
    return null;
  }
};

interface Case {readonly op: string; readonly source: string; readonly value: string; readonly holes: readonly Point[]; readonly regular: readonly Point[]}
const R: Point[] = [{x: '2', y: '3', a: '5'}, {x: '-1/2', y: '7', a: '-3'}, {x: '3', y: '-2', a: '2'}, {x: '5', y: '1/3', a: '1'}];
const CASES: readonly Case[] = [
  {op: 'cancel', source: '(x^2-y^2)/(x-y)', value: 'x + y', holes: [{x: '1', y: '1'}, {x: '0', y: '0'}, {x: '2', y: '2'}], regular: R},
  {op: 'cancel', source: '(x*y+x)/(y+1)', value: 'x', holes: [{x: '3', y: '-1'}, {x: '0', y: '-1'}], regular: R},
  {op: 'together', source: '1/x+1/y', value: '(x + y) / (x * y)', holes: [{x: '0', y: '1'}, {x: '1', y: '0'}, {x: '0', y: '0'}], regular: R},
  {op: 'cancel', source: '(a*x+a)/(a*x^2-a)', value: '1 / (x - 1)', holes: [{a: '0', x: '2'}, {a: '4', x: '1'}, {a: '4', x: '-1'}], regular: R},
  {op: 'cancel', source: '0/(x-y)', value: '0', holes: [{x: '1', y: '1'}], regular: R},
  {op: 'cancel', source: '(x-y)/(y-x)', value: '-1', holes: [{x: '1', y: '1'}, {x: '-2', y: '-2'}], regular: R},
  {op: 'cancel', source: '(2*x*y+2*y)/(4*y)', value: '(x + 1) / 2', holes: [{x: '5', y: '0'}], regular: R}
];

describe('E2.6a multivariate cancel and together', () => {
  for (const {op, source, value, holes, regular} of CASES) {
    for (const mode of ['generic', 'all'] as const) {
      it(`${op}(${source}) [${mode}]`, () => {
        const result = run(op, source, {conditions: mode});
        expect(result.value.toString()).toBe(value);
        const stated = [...result.conditions, ...(result.assumed ?? [])];
        if (mode === 'all') expect(result.assumed).toBeUndefined();
        const vanishes = (point: Point) => stated.some((c) => at(c.expression.toString(), point) === '0');
        // Every hand-listed hole fails some condition, and the original is undefined there.
        for (const point of holes) {
          expect(at(source, point), JSON.stringify(point)).toBeNull();
          expect(vanishes(point), JSON.stringify(point)).toBe(true);
        }
        // Away from the holes the value equals the input exactly.
        for (const point of regular) {
          if (vanishes(point)) continue;
          expect(at(result.value.toString(), point), JSON.stringify(point)).toBe(at(source, point));
        }
      });
    }
  }

  it('is idempotent, representation independent and rename stable', () => {
    const once = run('cancel', '(x^2-y^2)/(x-y)', {conditions: 'all'});
    expect(run('cancel', once.value.toString(), {conditions: 'all'}).value.toString()).toBe(once.value.toString());
    const expanded = run('cancel', '(x^3+x^2*y-x*y^2-y^3)/(x^2-y^2)', {conditions: 'all'});
    const factored = run('cancel', '((x-y)*(x+y)^2)/((x-y)*(x+y))', {conditions: 'all'});
    expect(expanded.value.toString()).toBe(factored.value.toString());
    expect(expanded.value.toString()).toBe('x + y');
    // Renaming with the sorted order preserved (x, y -> u, v) renames the value.
    expect(run('cancel', '(u^2-v^2)/(u-v)').value.toString()).toBe('u + v');
    // A rename that reverses the sorted order denotes the same function.
    const swapped = run('cancel', '(y^2-x^2)/(y-x)', {conditions: 'all'});
    expect(at(swapped.value.toString(), {x: '2', y: '5'})).toBe(at(once.value.toString(), {x: '2', y: '5'}));
  });

  it('keeps unsupported shapes and applies maximumVariables', () => {
    expect(math.factor!('x*y+x')).toEqual({kind: 'unsupported', reason: 'multivariate-unsupported'});
    expect(math.apart!('1/(x*y)')).toEqual({kind: 'unsupported', reason: 'multivariate-unsupported'});
    expect(math.cancel!('x/y', {limits: {maximumVariables: 1}})).toEqual({kind: 'limit', limit: 'algebra-variables'});
    expect(math.cancel!('x', {limits: {maximumVariables: 0}})).toEqual({kind: 'limit', limit: 'algebra-variables'});
    expect(math.expand!('(x+y)^2', {limits: {maximumVariables: 0}}).kind).toBe('expression');
    expect(() => math.cancel!('x/y', {limits: {maximumVariables: -1}})).toThrow(RangeError);
    // Atoms are not generators (A4): no cancellation, a documented reason.
    expect(math.cancel!('(x^2-2)/(x-sqrt(2))')).toEqual({kind: 'unsupported', reason: 'non-rational-coefficients'});
    expect(math.cancel!('(x*y+x)/(y+1)', {domain: 'complex'})).toEqual({kind: 'unsupported', reason: 'complex-domain'});
  });

  it('returns polynomial-work on a blow-up and the same result on retry', () => {
    const big = '((x+y+1)^2*(x*y+2)*(x-y))/((x+y+1)*(x*y+2)^2)';
    expect(math.cancel!(big, {limits: {polynomialWork: 100}})).toEqual({kind: 'limit', limit: 'polynomial-work'});
    const done = run('cancel', big, {conditions: 'all'});
    expect(at(done.value.toString(), {x: '2', y: '3'})).toBe(at(big, {x: '2', y: '3'}));
    expect(math.cancel!(big, {conditions: 'all'})).toEqual(math.cancel!(big, {conditions: 'all'}));
  }, 60_000);
});
