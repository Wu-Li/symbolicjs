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
