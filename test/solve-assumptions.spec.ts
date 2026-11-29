import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import type {SolveAssumption} from '../src/index.js';
import {validateSolveOptions} from '../src/solve-types.js';

const math = importsymbolicjs(create(all!));
const kernel = math.symbolicKernel;
const describeSet = (input: readonly SolveAssumption[]) =>
  kernel.assumptionSet(input)!.entries()
    .map((entry) => `${entry.predicate.kind === 'property' ? entry.predicate.property : ''}:${entry.predicate.expression}`)
    .sort();

describe('assumption parsing (E1.3a)', () => {
  it('turns relations into predicates on their difference', () => {
    expect(describeSet(['m > 0'])).toEqual(['positive:m']);
    expect(describeSet(['x >= 1'])).toEqual(['nonnegative:x - 1']);
    expect(describeSet(['a != 0'])).toEqual(['nonzero:a']);
    expect(describeSet(['x < y'])).toEqual(['negative:x - y']);
    expect(describeSet(['x <= -2'])).toEqual(['nonpositive:x - -2']);
    expect(describeSet(['a == b'])).toEqual(['zero:a - b']);
  });

  it('splits conjunctions and chained comparisons', () => {
    expect(describeSet(['m > 0 and x > 0'])).toEqual(['positive:m', 'positive:x']);
    expect(describeSet(['0 < x < 1'])).toEqual(['negative:0 - x', 'negative:x - 1']);
    expect(describeSet(['(x > 0)'])).toEqual(['positive:x']);
  });

  it('accepts nodes and solver conditions', () => {
    expect(describeSet([math.parse('t > 0')])).toEqual(['positive:t']);
    expect(describeSet([kernel.condition('nonnegative', math.parse('r'))])).toEqual(['nonnegative:r']);
  });

  it('does not depend on the order of the assumptions', () => {
    expect(describeSet(['m > 0', 'x < 1', 'a != 0'])).toEqual(describeSet(['a != 0', 'm > 0', 'x < 1']));
  });

  it('rejects unsupported forms with a clear error', () => {
    expect(() => kernel.assumptionSet(['x = 1'])).toThrow(/assignment; write "=="/);
    expect(() => kernel.assumptionSet(['x > 0 or y > 0'])).toThrow(TypeError);
    expect(() => kernel.assumptionSet(['not (x > 0)'])).toThrow(TypeError);
    expect(() => kernel.assumptionSet(['x'])).toThrow(TypeError);
  });

  it('throws RangeError when the assumptions contradict each other', () => {
    expect(() => kernel.assumptionSet(['m > 0', 'm < 0'])).toThrow(RangeError);
    expect(() => kernel.assumptionSet(['m > 0 and m == 0'])).toThrow(RangeError);
  });

  it('validates the option shape', () => {
    expect(() => validateSolveOptions({assumptions: 'm > 0' as never})).toThrow(TypeError);
    expect(() => validateSolveOptions({assumptions: [3 as never]})).toThrow(TypeError);
    expect(() => validateSolveOptions({assumptions: ['m > 0']})).not.toThrow();
    expect(() => validateSolveOptions({assumptions: math.symbolic.assumptions()})).not.toThrow();
    expect(kernel.assumptionSet(undefined)).toBeUndefined();
    const set = math.symbolic.assumptions();
    expect(kernel.assumptionSet(set)).toBe(set);
  });
});

describe('assumption-aware kernel (E1.3a)', () => {
  it('drops conditions proven under the assumptions and flags contradictions', () => {
    const positiveM = kernel.assumptionSet(['m > 0'])!;
    const conditions = [kernel.condition('nonzero', math.parse('m')), kernel.condition('positive', math.parse('a'))];
    expect(kernel.normalizeConditions(conditions).conditions).toHaveLength(2);
    expect(kernel.normalizeConditions(conditions, positiveM).conditions.map((condition) => `${condition.kind}:${condition.expression}`))
      .toEqual(['positive:a']);
    expect(kernel.normalizeConditions([kernel.condition('negative', math.parse('m'))], positiveM).contradictory)
      .toBe(true);
  });

  it('verifies candidates using the assumptions', () => {
    const equation = math.parseEquation('y =:= sqrt(x^2)');
    expect(kernel.verify(equation, 'y', math.parse('x')).status).not.toBe('proven');
    expect(kernel.verify(equation, 'y', math.parse('x'), [], undefined, kernel.assumptionSet(['x >= 0'])).status)
      .toBe('proven');
  });
});

describe('verification sampling under assumptions', () => {
  it('skips samples outside the assumptions instead of counting them against a candidate', () => {
    const verify = (assumptions?: ReturnType<typeof math.symbolic.assumptions>) =>
      math.symbolic.verifySubstitution(math.parse('y'), math.parse('abs(x)'), 'y', math.parse('x'), {
        domain: 'real',
        mode: 'conditional',
        ...(assumptions ? {assumptions} : {})
      }).status;
    // Without the assumption, a negative sample is a genuine counterexample.
    expect(verify()).toBe('rejected');
    expect(verify(kernel.assumptionSet(['x > 0']))).not.toBe('rejected');
  });
});

describe('solving under assumptions (E1.3b)', () => {
  const show = (result: import('../src/index.js').SolveResult) => {
    const entries = 'solutions' in result ? result.solutions : result.kind === 'parametric' ? result.families : [];
    return entries.map((entry) => `${entry.value} [${entry.conditions.map((condition) => `${condition.kind}:${condition.expression}`).join(', ')}]`);
  };

  it('discharges parameter conditions the assumptions prove, in both modes', () => {
    for (const conditions of ['generic', 'all'] as const) {
      const result = math.solveEquation('F =:= m*a', 'a', {assumptions: ['m > 0'], conditions});
      expect(result.kind, conditions).toBe('finite');
      expect(show(result)).toEqual(['F / m []']);
      expect('assumed' in result ? result.assumed : undefined).toBeUndefined();
    }
  });

  it('filters candidates by assumptions about the target', () => {
    expect(show(math.solveEquation('x =:= y^2', 'y', {assumptions: ['y > 0']})))
      .toEqual(['nthRoot(x, 2) [nonnegative:x, positive:nthRoot(x, 2)]']);
    expect(show(math.solveEquation('x =:= y^2', 'y', {assumptions: ['y < 0']})))
      .toEqual(['-nthRoot(x, 2) [negative:-nthRoot(x, 2), nonnegative:x]']);
    expect(math.solveEquation('x - 1 =:= 0', 'x', {assumptions: ['x < 0']}).kind).toBe('contradiction');
    expect(show(math.solveEquation('E =:= m*c^2', 'c', {assumptions: ['m > 0', 'E > 0', 'c > 0']})))
      .toEqual(['nthRoot(E / m, 2) []']);
  });

  it('gives families a condition on the integer parameter and drops disproven members', () => {
    const families = math.solveEquation('sin(x) =:= 0', 'x', {assumptions: ['x > 0']});
    expect(families.kind).toBe('parametric');
    expect(show(families)[0]).toMatch(/positive:/);
    const members = math.materializeSolutions(families as never, {lower: -7, upper: 7});
    expect(members.kind).toBe('finite');
    const values = ('solutions' in members ? members.solutions : [])
      .map((solution) => Number(solution.value.compile().evaluate()));
    expect(values.every((value) => value > 0)).toBe(true);
    expect(values).toHaveLength(2); // pi and 2*pi
  });

  it('does not depend on the order of the assumptions, and agrees across entry points', () => {
    const a = math.solveEquation('E =:= m*c^2', 'c', {assumptions: ['m > 0', 'E > 0', 'c > 0']});
    const b = math.solveEquation('E =:= m*c^2', 'c', {assumptions: ['c > 0', 'E > 0', 'm > 0']});
    expect(show(a)).toEqual(show(b));
    const isolate = (math as unknown as {isolateEquation: typeof math.solveEquation}).isolateEquation;
    expect(show(isolate(math.parseEquation('F =:= m*a'), 'a', {assumptions: ['m > 0']})))
      .toEqual(show(math.solveEquation('F =:= m*a', 'a', {assumptions: ['m > 0']})));
  });

  it('keeps the dispatch trace independent of the assumptions', () => {
    const trace = (options: object) => math.solveEquation('F =:= m*a', 'a', {...options, diagnostics: true})
      .diagnostics!.steps.filter((step) => step.stage === 'dispatch').map((step) => step.rule);
    expect(trace({assumptions: ['m > 0']})).toEqual(trace({}));
  });

  it('rejects contradictory or malformed assumptions', () => {
    expect(() => math.solveEquation('x =:= 1', 'x', {assumptions: ['m > 0', 'm < 0']})).toThrow(RangeError);
    expect(() => math.solveEquation('x =:= 1', 'x', {assumptions: ['x = 1']})).toThrow(TypeError);
    expect(math.solveEquation('x =:= y', 'x', {assumptions: ['0 < y < 1']}).kind).toBe('finite');
  });

  it('separates target facts from parameter facts in solveEquationForAll', () => {
    const results = math.solveEquationForAll('x =:= y^2', {assumptions: ['y > 0']});
    expect(show(results.get('y')!)).toHaveLength(1);
    // For x, y > 0 is a parameter fact: x = y^2 holds without restriction.
    expect(show(results.get('x')!)).toEqual(['y ^ 2 []']);
  });
});

describe('applyAssumptions reclassification (E1.3b)', () => {
  it('turns an identity whose conditions the assumptions disprove into a contradiction', async () => {
    const {applyAssumptions} = await import('../src/solve/conditions.js');
    const identity = Object.freeze({
      kind: 'identity' as const,
      target: 'x',
      conditions: Object.freeze([kernel.condition('nonzero', math.parse('a'))])
    });
    const equation = math.parseEquation('x/a =:= x/a');
    expect(applyAssumptions(identity, kernel.assumptionSet(['a == 0']), kernel, equation, 1e-12).kind)
      .toBe('contradiction');
    expect(applyAssumptions(identity, kernel.assumptionSet(['a > 0']), kernel, equation, 1e-12))
      .toMatchObject({kind: 'identity', conditions: []});
  });

  it('keeps a partial result partial when every candidate is removed', async () => {
    const {applyAssumptions} = await import('../src/solve/conditions.js');
    const equation = math.parseEquation('x =:= 1');
    const partial = Object.freeze({
      kind: 'partial' as const,
      target: 'x',
      solutions: Object.freeze([Object.freeze({
        value: math.parse('1'), conditions: Object.freeze([]), exact: true,
        verification: Object.freeze({status: 'inconclusive' as const})
      })]),
      remainder: equation,
      reason: 'numeric-search-incomplete' as const
    });
    const result = applyAssumptions(partial, kernel.assumptionSet(['x < 0']), kernel, equation, 1e-12);
    expect(result).toMatchObject({kind: 'partial', reason: 'numeric-search-incomplete', solutions: []});
  });
});
