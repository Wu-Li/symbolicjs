import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import type {FiniteSolutions, PartialResult, SolveResult} from '../src/index.js';

function createMath() {
  return importsymbolicjs(create(all!));
}

function solutions(result: SolveResult): FiniteSolutions | PartialResult {
  expect(['finite', 'partial']).toContain(result.kind);
  return result as FiniteSolutions | PartialResult;
}

function numericValues(result: SolveResult): number[] {
  return solutions(result).solutions
    .map((solution) => Number(solution.value.compile().evaluate()))
    .sort((left, right) => left - right);
}

describe('single-occurrence arithmetic isolation', () => {
  it.each([
    ['x + 2 =:= 5', 3],
    ['2 + x =:= 5', 3],
    ['x - 2 =:= 5', 7],
    ['5 - x =:= 2', 3],
    ['2 * x =:= 8', 4],
    ['x / 2 =:= 3', 6],
    ['8 / x =:= 2', 4],
    ['-x =:= 2', -2],
    ['+x =:= 2', 2],
    ['2 =:= x + 1', 1],
    ['(x) =:= 2', 2]
  ])('solves %s', (source, expected) => {
    const math = createMath();
    const result = math.solveEquation(source, 'x');

    expect(result.kind).toBe('finite');
    expect(numericValues(result)).toEqual([expected]);
    expect(solutions(result).solutions[0]!.verification.status).toBe('proven');
  });

  it('returns the generic solution for symbolic division and records the excluded case on request', () => {
    const math = createMath();
    const show = (condition: {kind: string; expression: {toString(): string}}) =>
      condition.kind + ':' + condition.expression;

    // Generic (default): a = 0 is a lower-dimensional case, so b / a is the
    // complete generic answer and the assumption a != 0 is disclosed.
    const generic = math.solveEquation('a*x =:= b', 'x');
    expect(generic.kind).toBe('finite');
    const genericSolution = solutions(generic).solutions[0]!;
    expect(genericSolution.value.toString()).toBe('b / a');
    expect(genericSolution.conditions).toEqual([]);
    expect(genericSolution.verification.status).toBe('proven');
    expect((generic as FiniteSolutions).assumed?.map(show)).toEqual(['nonzero:a']);

    // All conditions: dividing by a excludes the a = 0 case, where every x solves
    // 0 = b when b = 0, so the result is partial even though the candidate is proven.
    const all = math.solveEquation('a*x =:= b', 'x', {conditions: 'all'}) as PartialResult;
    expect(all.kind).toBe('partial');
    expect(all.reason).toBe('degenerate-case-excluded');
    expect(all.solutions[0]!.conditions.map(show)).toContain('nonzero:a');
    expect(all.excluded?.map((entry) => entry.conditions.map(show))).toEqual([['zero:a']]);
    expect(all.assumed).toBeUndefined();
  });

  it('distinguishes excluded degenerate cases from definedness conditions', () => {
    const math = createMath();
    const kind = (equation: string) => math.solveEquation(equation, 'x', {conditions: 'all'}).kind;

    // a = 0 makes x / a undefined, so x = a*b is complete under a != 0.
    expect(kind('x/a =:= b')).toBe('finite');
    // b = 0 with a = 0 makes every nonzero x a solution of a / x = b.
    expect(kind('a/x =:= b')).toBe('partial');
    expect(kind('a*x + b*x =:= c')).toBe('partial');
    // A proven-nonzero coefficient excludes nothing.
    expect(kind('2*x =:= b')).toBe('finite');
    // Conservative: the semantic engine cannot yet prove 1 + a^2 != 0 over the
    // reals, so the exclusion stays and the result remains partial.
    expect(kind('(1 + a^2)*x =:= b')).toBe('partial');

    // Every one of these is a generic-solution set in the default mode.
    for (const equation of ['x/a =:= b', 'a/x =:= b', 'a*x + b*x =:= c', '2*x =:= b', '(1 + a^2)*x =:= b']) {
      expect(math.solveEquation(equation, 'x').kind, equation).toBe('finite');
    }
    // A non-rational exclusion (zero on a whole half-line) is not generic.
    expect(math.solveEquation('(abs(a) - a)*x =:= 1', 'x')).toMatchObject({
      kind: 'partial',
      reason: 'degenerate-case-excluded'
    });
  });

  it('classifies constant identities and contradictions after simplification', () => {
    const math = createMath();

    expect(math.solveEquation('0*x =:= 0', 'x').kind).toBe('identity');
    expect(math.solveEquation('0*x =:= 1', 'x').kind).toBe('contradiction');
  });
});

describe('powers and inverse functions', () => {
  it('returns both roots of a positive even power', () => {
    const math = createMath();

    expect(numericValues(math.solveEquation('x^2 =:= 9', 'x'))).toEqual([-3, 3]);
  });

  it.each([
    ['x^3 =:= 8', 2],
    ['x^0.5 =:= 3', 9],
    ['sqrt(x + 1) =:= 3', 8],
    ['exp(x) =:= 1', 0],
    ['log(x) =:= 2', Math.exp(2)],
    ['log10(x) =:= 2', 100],
    ['log(x, 2) =:= 3', 8],
    ['2^x =:= 8', 3]
  ])('solves %s', (source, expected) => {
    const math = createMath();
    const [actual] = numericValues(math.solveEquation(source, 'x'));

    expect(actual).toBeCloseTo(expected, 10);
  });

  it('handles negative integer powers', () => {
    const math = createMath();

    expect(numericValues(math.solveEquation('x^(-2) =:= 1', 'x')))
      .toEqual([-1, 1]);
  });

  it('preserves symbolic logarithm-base restrictions', () => {
    const math = createMath();
    const result = solutions(math.solveEquation('log(x, b) =:= y', 'x', {conditions: 'all'}));
    const conditions = result.solutions[0]!.conditions
      .map((condition) => condition.kind + ':' + condition.expression.toString());

    expect(result.solutions[0]!.value.toString()).toBe('b ^ y');
    expect(conditions).toContain('positive:b');
    expect(conditions).toContain('nonzero:b - 1');

    // Generic: the sign restriction stays on the solution, b != 1 is assumed.
    const generic = math.solveEquation('log(x, b) =:= y', 'x') as FiniteSolutions;
    expect(generic.solutions[0]!.conditions.map((condition) => condition.kind + ':' + condition.expression))
      .toContain('positive:b');
    expect(generic.assumed?.map((condition) => condition.kind + ':' + condition.expression))
      .toContain('nonzero:b - 1');
  });

  it('branches absolute value solutions', () => {
    const math = createMath();

    expect(numericValues(math.solveEquation('abs(x - 2) =:= 3', 'x')))
      .toEqual([-1, 5]);
  });

  it('rejects extraneous real-domain candidates', () => {
    const math = createMath();

    expect(math.solveEquation('sqrt(x) =:= -1', 'x').kind)
      .toBe('contradiction');
    expect(math.solveEquation('abs(x) =:= -1', 'x').kind)
      .toBe('contradiction');
  });

  it.each([
    'x^a =:= b',
    'x mod 2 =:= 0',
    'f(x, y) =:= 1'
  ])('returns unsupported for %s', (source) => {
    const math = createMath();

    expect(math.solveEquation(source, 'x').kind).toBe('unsupported');
  });

  it('dispatches isolated sine to the trigonometric solver', () => {
    const math = createMath();

    expect(math.solveEquation('sin(x) =:= 0', 'x').kind).toBe('parametric');
  });

  it('classifies a zero power simplified by MathJS', () => {
    const math = createMath();

    expect(math.solveEquation('x^0 =:= 1', 'x').kind).toBe('identity');
  });
});

describe('isolation limits and result stability', () => {
  it.each([
    [{rewriteSteps: 0}, 'rewrite-steps'],
    [{recursionDepth: 0}, 'recursion-depth'],
    [{branches: 0}, 'branches'],
    [{candidates: 0}, 'candidates'],
    [{totalWork: 0}, 'total-work']
  ] as const)('enforces %s', (limits, expected) => {
    const math = createMath();
    const source = expected === 'branches' ? 'x^2 =:= 4' : 'x + 1 =:= 2';

    expect(math.solveEquation(source, 'x', {limits})).toEqual({
      kind: 'limit',
      target: 'x',
      limit: expected
    });
  });

  it('deduplicates a repeated zero root and freezes results', () => {
    const math = createMath();
    const result = math.solveEquation('x^2 =:= 0', 'x');
    const finite = solutions(result);

    expect(finite.solutions).toHaveLength(1);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(finite.solutions)).toBe(true);
    expect(Object.isFrozen(finite.solutions[0])).toBe(true);
  });
});
