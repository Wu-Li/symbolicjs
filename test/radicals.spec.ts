import fc from 'fast-check';
import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import type {SolveResult} from '../src/index.js';
import {normalizeRadicals} from '../src/core/radicals.js';

const math = importsymbolicjs(create(all!));
const normalize = (source: string, instance = math) =>
  normalizeRadicals(instance.parse(source), instance.symbolic.nodes).toString();

describe('exact radical presentation (E1.5)', () => {
  it('extracts perfect powers, rationalizes and evaluates integer logarithms', () => {
    const cases: [string, string][] = [
      ['sqrt(12)', '2 * sqrt(3)'],
      ['nthRoot(54, 3)', '3 * nthRoot(2, 3)'],
      ['sqrt(8/9)', '2 * sqrt(2) / 3'],
      ['sqrt(49)', '7'],
      ['1/sqrt(2)', 'sqrt(2) / 2'],
      ['3*sqrt(18)', '9 * sqrt(2)'],
      ['log(8)/log(2)', '3'],
      ['log(8, 2)', '3'],
      ['log(1/8, 2)', '-3'],
      ['log10(1000)', '3'],
      ['log2(1/4)', '-2'],
      ['(5 - sqrt(1))/2', '2'],
      ['6/2', '3'],
      ['2/4', '1 / 2'],
      ['nthRoot(0, 3) + a', 'a']
    ];
    for (const [source, expected] of cases) {
      expect(normalize(source), source).toBe(expected);
    }
  });

  it('leaves non-exact, negative, symbolic and oversized radicands unchanged', () => {
    for (const source of ['sqrt(2)', 'sqrt(x)', 'sqrt(-4)', 'nthRoot(-8, 3)', 'sqrt(0.5 + x)', 'log(3)/log(2)', 'log(x, 2)']) {
      expect(normalize(source), source).toBe(math.parse(source).toString());
    }
    const huge = `sqrt(${'9'.repeat(70)})`;
    expect(normalize(huge)).toBe(math.parse(huge).toString());
  });

  it('handles BigNumber and Fraction configurations without changing values', () => {
    const big = importsymbolicjs(create(all!, {number: 'BigNumber'}));
    const normalized = normalizeRadicals(big.parse('sqrt(12)'), big.symbolic.nodes);
    expect(normalized.toString()).toBe('2 * sqrt(3)');
    expect(Number(normalized.compile().evaluate())).toBeCloseTo(Math.sqrt(12), 12);
    // MathJS cannot evaluate sqrt of a Fraction (the input fails the same way),
    // so only the exact form is checked.
    const fraction = importsymbolicjs(create(all!, {number: 'Fraction'}));
    expect(normalizeRadicals(fraction.parse('sqrt(12)'), fraction.symbolic.nodes).toString()).toMatch(/^2(\/1)? \* sqrt\(3/);
  });

  it('never changes the value of a radical expression', () => {
    fc.assert(fc.property(
      fc.integer({min: 0, max: 5000}), fc.integer({min: 1, max: 400}), fc.integer({min: 2, max: 5}),
      (numerator, denominator, index) => {
        const source = index === 2 ? `sqrt(${numerator}/${denominator})` : `nthRoot(${numerator}/${denominator}, ${index})`;
        const value = Number(normalizeRadicals(math.parse(source), math.symbolic.nodes).compile().evaluate());
        expect(value).toBeCloseTo((numerator / denominator) ** (1 / index), 9);
      }
    ), {seed: 20261129, numRuns: 300});
  });
});

describe('solvers present exact radicals before verification', () => {
  const values = (result: SolveResult) =>
    ('solutions' in result ? result.solutions : []).map((solution) => `${solution.value} ${solution.verification.status}`).sort();
  const numbers = (result: SolveResult) =>
    ('solutions' in result ? result.solutions : []).map((solution) => Number(solution.value.compile().evaluate())).sort((a, b) => a - b);

  it('agrees across solveEquation, isolateEquation and polynomialSolve', () => {
    const equation = math.parseEquation('x^2 =:= 12');
    const solvers = math as unknown as Record<string, (equation: unknown, target: string) => SolveResult>;
    // Formatting may differ by entry point (sqrt or nthRoot); values, count and
    // verification agree, and the radical is reduced everywhere.
    for (const result of [math.solveEquation(equation, 'x'), solvers.isolateEquation!(equation, 'x'), solvers.polynomialSolve!(equation, 'x')]) {
      expect(numbers(result)).toEqual([-Math.sqrt(12), Math.sqrt(12)].map((value) => expect.closeTo(value, 12)));
      expect(values(result).every((entry) => /2 \* (sqrt|nthRoot)\(3/.test(entry) && entry.endsWith('proven'))).toBe(true);
    }
  });

  it('reduces quadratic formula radicals and refine radicals', () => {
    const result = math.solveEquation('x^2 - 2*x - 2 =:= 0', 'x');
    expect(values(result).every((entry) => entry.includes('sqrt(3)') && entry.endsWith('proven'))).toBe(true);
    const refined = math.refine('sqrt(12) + sqrt(x^2)');
    expect(refined.kind === 'expression' && refined.value.toString()).toBe('2 * sqrt(3) + abs(x)');
  });
});
