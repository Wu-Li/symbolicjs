import {all, create} from 'mathjs';
import type {MathNode} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import type {AlgebraOperationResult} from '../src/index.js';
import {
  divideRational, equalRational, extendedGcdRational, multiplyRational, addRational, normalizeRational
} from '../src/algebra/univariate.js';
import type {RationalPolynomial} from '../src/algebra/univariate.js';

// E2.5. Oracles: exact evaluation of the emitted node in a Fraction-configured instance,
// hand-listed holes, known decompositions, and shape checks read from the emitted nodes.

const math = importsymbolicjs(create(all!)) as unknown as Record<string, (e: string, o?: object) => AlgebraOperationResult> & {
  parse(source: string): MathNode;
  symbolic: {algebra: {rational(node: MathNode, o: object): {kind: string; view?: {requirements: {kind: string; property?: string}[]}}}};
};
const exact = create(all!, {number: 'Fraction'});

type Expression = Extract<AlgebraOperationResult, {kind: 'expression'}>;
const run = (op: string, source: string, options: object = {}): Expression => {
  const result = math[op]!(source, options);
  if (result.kind !== 'expression') throw new Error(`${op}(${source}): ${JSON.stringify(result)}`);
  return result;
};
const fractionAt = (source: string, x: string): string | null => {
  try {
    const value = exact.evaluate(source.replaceAll('x', `(${x})`)) as {toFraction(): string};
    return value.toFraction();
  } catch {
    return null;
  }
};
const SAMPLES = ['-3', '-2', '-1/2', '0', '1/3', '1', '2', '3', '5/2', '-1', '7'];

interface Case {readonly op: string; readonly source: string; readonly holes: readonly string[]; readonly value?: string}
const CASES: readonly Case[] = [
  {op: 'cancel', source: '(x^2-1)/(x-1)', holes: ['1'], value: 'x + 1'},
  {op: 'cancel', source: '(x^2-2*x+1)/(x^2-1)', holes: ['1', '-1'], value: '(x - 1) / (x + 1)'},
  {op: 'cancel', source: 'x/x', holes: ['0'], value: '1'},
  {op: 'cancel', source: '1/(1/x)', holes: ['0'], value: 'x'},
  {op: 'cancel', source: 'x/(x/(x-1))', holes: ['0', '1'], value: 'x - 1'},
  {op: 'cancel', source: '0/(x-1)', holes: ['1'], value: '0'},
  {op: 'cancel', source: '(1/(x-1))^0', holes: ['1'], value: '1'},
  {op: 'together', source: '1/x+1/(x+1)', holes: ['0', '-1'], value: '(2 * x + 1) / (x ^ 2 + x)'},
  {op: 'together', source: '1/x+1/x^2', holes: ['0']},
  {op: 'together', source: 'x/(x-1)-1/(x-1)', holes: ['1'], value: '1'},
  {op: 'factor', source: '(x^3-1)/(x^2-1)', holes: ['1', '-1'], value: '(x ^ 2 + x + 1) / (x + 1)'},
  {op: 'factor', source: 'x^4-1', holes: [], value: '(x - 1) * (x + 1) * (x ^ 2 + 1)'},
  {op: 'factor', source: '6*x^2-6', holes: [], value: '6 * (x - 1) * (x + 1)'},
  {op: 'factor', source: 'x^6-1', holes: []},
  {op: 'factor', source: '(x^2-2)*(x^2-3)', holes: [], value: '(x ^ 2 - 3) * (x ^ 2 - 2)'},
  {op: 'factor', source: 'x^4+1', holes: [], value: 'x ^ 4 + 1'},
  {op: 'apart', source: '1/(x^2*(x+1))', holes: ['0', '-1']},
  {op: 'apart', source: '1/(x^2-1)', holes: ['1', '-1']},
  {op: 'apart', source: '(x^3+1)/(x^2-1)', holes: ['1', '-1']},
  {op: 'apart', source: '(x^2+1)/(x^3-x)', holes: ['0', '1', '-1']},
  {op: 'apart', source: '1/(x^4+1)', holes: [], value: '1 / (x ^ 4 + 1)'},
  {op: 'apart', source: 'x/(x^2+x+1)^2', holes: []},
  {op: 'apart', source: '1/((2*x+1)*(x-3))', holes: ['-1/2', '3']},
  {op: 'apart', source: '1/(2*x^2+2)', holes: []},
  {op: 'apart', source: '(x^2-1)/(x-1)', holes: ['1'], value: 'x + 1'},
  {op: 'apart', source: '(2*x+2)/((x+1)*(x-1)^2)', holes: ['1', '-1']},
  {op: 'expand', source: '(x+1)^5', holes: []},
  {op: 'expand', source: '(x-1)*(x+1)', holes: [], value: '-1 + x ^ 2'}
];

describe('E2.5 value and domain parity', () => {
  for (const {op, source, holes, value} of CASES) {
    for (const mode of ['generic', 'all'] as const) {
      it(`${op}(${source}) [${mode}]`, () => {
        const result = run(op, source, {conditions: mode});
        const printed = result.value.toString();
        if (value !== undefined) expect(printed).toBe(value);
        const stated = [...result.conditions, ...(result.assumed ?? [])];
        if (mode === 'all') expect(result.assumed).toBeUndefined();
        expect('excluded' in result).toBe(false);
        // Where the input is defined and no condition vanishes, the value equals the input exactly.
        for (const x of SAMPLES) {
          const original = fractionAt(source, x);
          const gives = fractionAt(printed, x);
          const hole = holes.includes(x);
          const vanishing = stated.some((c) => fractionAt(c.expression.toString(), x) === '0');
          if (hole) {
            // Principle 1: every original hole fails some stated condition.
            expect(original, `${source} at ${x}`).toBeNull();
            expect(vanishing, `a condition must fail at ${x}`).toBe(true);
          } else if (!vanishing) {
            expect(gives, `${printed} at ${x}`).toBe(original);
          }
        }
        // Every hole of the original is recorded, even when the value is defined there.
        for (const hole of holes) expect(stated.some((c) => fractionAt(c.expression.toString(), hole) === '0')).toBe(true);
      });
    }
  }

  it('places conditions by mode', () => {
    expect(run('cancel', '(x^2-1)/(x-1)').conditions).toEqual([]);
    expect(run('cancel', '(x^2-1)/(x-1)').assumed!.map((c) => c.expression.toString())).toEqual(['-1 + x']);
    expect(run('cancel', '(x^2-1)/(x-1)', {conditions: 'all'}).conditions.map((c) => c.expression.toString())).toEqual(['-1 + x']);
    expect(run('cancel', 'x/(x/(x-1))', {conditions: 'all'}).conditions.map((c) => c.expression.toString()).sort()).toEqual(['x', 'x - 1']);
  });

  it('drops a condition proven by the assumptions', () => {
    expect(run('cancel', 'x/x', {conditions: 'all'}).conditions).toHaveLength(1);
    const result = run('cancel', 'x/x', {conditions: 'all', assumptions: ['x > 0']});
    expect(result.conditions).toEqual([]);
    expect(result.value.toString()).toBe('1');
  });
});

describe('E2.5 shapes and edge cases', () => {
  it('apart gives the known decomposition and the required shape', () => {
    expect(run('apart', '1/(x^2*(x+1))').value.toString()).toBe('-1 / x + 1 / x ^ 2 + 1 / (x + 1)');
    expect(run('apart', '(x^3+1)/(x^2-1)').value.toString()).toBe('x + 1 / (x - 1)');
    expect(run('apart', 'x/(x^2+x+1)^2').value.toString()).toBe('x / (x ^ 2 + x + 1) ^ 2');
    // Polynomial part degree deg N − deg D; each term's denominator is an irreducible power.
    const value = run('apart', '(x^4+1)/(x^2*(x^2+1))').value.toString();
    expect(value).toMatch(/^1 \+ /);
    expect(value).toContain('x ^ 2');
    expect(value).not.toContain('(x ^ 2 + 1) ^');
  });

  it('is idempotent and representation independent', () => {
    const once = run('cancel', '(x^2-2*x+1)/(x^2-1)', {conditions: 'all'});
    const twice = run('cancel', once.value.toString(), {conditions: 'all'});
    expect(twice.value.toString()).toBe(once.value.toString());
    const expanded = run('cancel', '(x^3-x^2-x+1)/(x^3-x)', {conditions: 'all'});
    const factored = run('cancel', '((x-1)^2*(x+1))/(x*(x-1)*(x+1))', {conditions: 'all'});
    expect(expanded.value.toString()).toBe(factored.value.toString());
    expect(run('cancel', '(t^2-1)/(t-1)', {variable: 't'}).value.toString()).toBe('t + 1');
    expect(run('cancel', '(3*x^2-3)/(6*x-6)').value.toString()).toBe(run('cancel', '(x^2-1)/(2*x-2)').value.toString());
    const parts = run('apart', '1/(x^2*(x+1))').value.toString();
    expect(run('together', parts).value.toString()).toBe(run('cancel', '1/(x^2*(x+1))').value.toString());
  });

  it('handles zero, constants and absent variables', () => {
    for (const op of ['factor', 'cancel', 'together', 'apart']) {
      expect(run(op, '0').value.toString()).toBe('0');
      expect(run(op, '6').value.toString()).toBe('6');
      expect(run(op, '1/2+1/3').value.toString().replace(/[()]/g, '')).toBe('5 / 6');
    }
    expect(run('factor', 'x-x').value.toString()).toBe('0');
    expect(run('cancel', 'x/y', {variable: 'x', conditions: 'all'}).value.toString()).toBe('x / y');
  });

  it('reports unsupported inputs by reason', () => {
    expect(math.expand!('1/(x+1)')).toEqual({kind: 'unsupported', reason: 'not-polynomial'});
    expect(math.expand!('sin(x)*(x+1)')).toEqual({kind: 'unsupported', reason: 'not-polynomial'});
    expect(math.expand!('pi*(x+1)')).toEqual({kind: 'unsupported', reason: 'non-rational-coefficients'});
    expect(math.expand!('sqrt(2)*(x+1)')).toEqual({kind: 'unsupported', reason: 'non-rational-coefficients'});
    expect(math.factor!('a*x^2-a')).toEqual({kind: 'unsupported', reason: 'multivariate-unsupported'});
    expect(math.factor!('a*x^2-a', {variable: 'x'})).toEqual({kind: 'unsupported', reason: 'non-rational-coefficients'});
    expect(math.factor!('pi')).toEqual({kind: 'unsupported', reason: 'non-rational-coefficients'});
    expect(math.apart!('1/((x-1)*(y-1))')).toEqual({kind: 'unsupported', reason: 'multivariate-unsupported'});
    expect(math.factor!('(x^2-1)/(y-1)')).toEqual({kind: 'unsupported', reason: 'multivariate-unsupported'});
    expect(math.apart!('x/0')).toEqual({kind: 'unsupported', reason: 'not-polynomial'});
    expect(math.cancel!('x', {domain: 'complex'})).toEqual({kind: 'unsupported', reason: 'complex-domain'});
    // The multivariate check precedes the view: no limit from a huge view of other symbols.
    expect(math.factor!('(a+b+c)^60/(x-1)', {limits: {maximumDegree: 3}})).toEqual({kind: 'unsupported', reason: 'multivariate-unsupported'});
    expect(math.cancel!('(a+b+c)^60/(x-1)', {limits: {maximumDegree: 3}})).toEqual({kind: 'limit', limit: 'algebra-degree'});
  });

  it('validates options with RangeError and TypeError before any work', () => {
    expect(() => math.cancel!('x', {limits: {polynomialWork: -1}})).toThrow(RangeError);
    expect(() => math.cancel!('x', {limits: {henselSteps: 1.5}})).toThrow(RangeError);
    expect(() => math.cancel!('x', {limits: {nope: 1} as never})).toThrow(RangeError);
    expect(() => math.cancel!('x', {conditions: 'some'} as never)).toThrow(TypeError);
    expect(() => math.cancel!(1 as never)).toThrow(TypeError);
  });

  it('returns each documented limit kind when its key is exhausted', () => {
    const kinds: [string, string, string, object][] = [
      ['polynomialWork', 'polynomial-work', 'cancel', {}],
      ['factorPrimes', 'factor-primes', 'factor', {}],
      ['factorCombinations', 'factor-combinations', 'factor', {}],
      ['henselSteps', 'hensel-steps', 'factor', {}],
      ['maximumNodes', 'algebra-nodes', 'cancel', {value: 1}],
      ['maximumDepth', 'algebra-depth', 'cancel', {value: 1}],
      ['maximumDegree', 'algebra-degree', 'cancel', {}],
      ['maximumMonomials', 'algebra-monomials', 'cancel', {value: 1}],
      ['maximumConvolutions', 'algebra-convolutions', 'cancel', {}],
      ['maximumRebuildNodes', 'algebra-rebuild-nodes', 'expand', {value: 1}]
    ];
    const source = (key: string) => key.startsWith('factor') || key === 'henselSteps'
      ? '(x^2-2)*(x^2-3)'
      : key === 'maximumRebuildNodes' ? '(x+1)^5' : '((x+1)^3*(x+2)^2+x^2+3)/(x^4-1)';
    for (const [key, kind, op, extra] of kinds) {
      const value = (extra as {value?: number}).value ?? 0;
      const result = math[op]!(source(key), {limits: {[key]: value}});
      expect(result, key).toEqual({kind: 'limit', limit: kind});
    }
  });

  it('keeps a retry with default limits equal to a fresh run', () => {
    const limited = math.factor!('(x^2-2)*(x^2-3)', {limits: {factorCombinations: 0}});
    expect(limited.kind).toBe('limit');
    expect(math.factor!('(x^2-2)*(x^2-3)')).toEqual(math.factor!('(x^2-2)*(x^2-3)'));
    expect(math.factor!('(x^2-2)*(x^2-3)').kind).toBe('expression');
  });

  it('does not mutate nodes and freezes results', () => {
    const node = math.parse('(x^2-1)/(x-1)');
    const before = node.toString();
    const result = math.cancel!(node as never);
    expect(node.toString()).toBe(before);
    expect(Object.isFrozen(result)).toBe(true);
  });

  it('keeps view requirements to nonzero and scalar/real predicates on free symbols', () => {
    const sources = CASES.map((c) => c.source).concat(['(a+b)^3*(a-b)', 'x/(x/(x-1))']);
    for (const source of sources) {
      const symbols = [...new Set(source.match(/[a-z]+/g) ?? [])];
      const result = math.symbolic.algebra.rational(math.parse(source), {generators: symbols, domain: 'real', mode: 'conditional'});
      if (result.kind !== 'view') continue;
      for (const requirement of result.view!.requirements) {
        const allowed = requirement.kind === 'domain' || requirement.property === 'nonzero' || requirement.property === 'scalar';
        expect(allowed, `${source}: ${JSON.stringify(requirement)}`).toBe(true);
      }
    }
  });

  it('emits integers above 2^53 losslessly (the exact-integer source), checked in a BigNumber instance', () => {
    const result = run('cancel', '(x^2-1)*(2^70+1)/(x-1)');
    const big = create(all!, {number: 'BigNumber', precision: 64});
    const at3 = big.evaluate(result.value.toString().replaceAll('x', '(3)')) as {toFixed(): string};
    expect(at3.toFixed()).toBe((((1n << 70n) + 1n) * 4n).toString());
  });
});

describe('E2.5 polynomial arithmetic over the rationals', () => {
  const poly = (...c: number[]): RationalPolynomial => c.map((n) => normalizeRational(BigInt(n), 1n));
  it('divides with the division identity and finds Bézout cofactors', () => {
    const a = poly(1, 2, 0, 1, 5);
    const b = poly(3, 1, 2);
    const {quotient, remainder} = divideRational(a, b);
    expect(remainder.length).toBeLessThan(b.length);
    expect(equalRational(addRational(multiplyRational(quotient, b), remainder), a)).toBe(true);
    const {g, s, t} = extendedGcdRational(poly(-1, 0, 1), poly(1, 2, 1));
    expect(equalRational(g, poly(1, 1))).toBe(true);
    expect(equalRational(addRational(multiplyRational(s, poly(-1, 0, 1)), multiplyRational(t, poly(1, 2, 1))), g)).toBe(true);
    expect(() => divideRational(a, [])).toThrow(RangeError);
    expect(extendedGcdRational([], []).g).toEqual([]);
  });
});
