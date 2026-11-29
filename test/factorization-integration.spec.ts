import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import type {SolveOptions, SolveResult, Solution} from '../src/index.js';

// E2.4b: the optional irreducible split in the exact-factorization stage.
// See docs/roadmap/epic-2-polynomial-algebra.md (E2.4b).

const math = importsymbolicjs(create(all!));
type Solver = (equation: unknown, target: string, options?: SolveOptions) => SolveResult;
const solve = (source: string, options: SolveOptions = {}) =>
  (math as unknown as {polynomialSolve: Solver}).polynomialSolve(math.parseEquation(source), 'x', {diagnostics: true, ...options});
const solutionsOf = (result: SolveResult): readonly Solution[] => 'solutions' in result ? result.solutions : [];
const printed = (result: SolveResult) => solutionsOf(result).map((s) => s.value.toString()).sort();
const steps = (result: SolveResult): string[] =>
  (result.diagnostics?.steps ?? []).map((step) => (step as {outcome: string}).outcome);
const numericValues = (result: SolveResult) => solutionsOf(result).map((s) => Number(s.value.compile().evaluate())).sort((a, b) => a - b);

const THREE = '(x^2-2)*(x^2-3)*(x^2-5) =:= 0';
const THREE_ROOTS = ['-sqrt(2)', '-sqrt(3)', '-sqrt(5)', 'sqrt(2)', 'sqrt(3)', 'sqrt(5)'];

describe('irreducible split of high-degree cofactors', () => {
  it('solves products of quadratics and cubics exactly and completely', () => {
    const result = solve(THREE);
    expect(result.kind).toBe('finite');
    expect(printed(result)).toEqual(THREE_ROOTS);
    expect(solutionsOf(result).every((s) => s.exact)).toBe(true);

    const mixed = solve('(x^2-2)*(x^3-2) =:= 0');
    expect(mixed.kind).toBe('finite');
    expect(printed(mixed)).toEqual(['-sqrt(2)', 'nthRoot(2, 3)', 'sqrt(2)']);

    const complex = solve('(x^2+1)*(x^2+2) =:= 0', {domain: 'complex'});
    expect(complex.kind).toBe('finite');
    expect(solutionsOf(complex)).toHaveLength(4);
    expect(solutionsOf(complex).every((s) => s.exact)).toBe(true);
  });

  it('completes a product the numeric route would refuse by degree', () => {
    // Before the split this was a numeric-polynomial-degree limit (degree 6 > 4).
    const result = solve(THREE, {limits: {numericPolynomialDegree: 4}});
    expect(result.kind).toBe('finite');
    expect(printed(result)).toEqual(THREE_ROOTS);
  });

  it('keeps irreducible degree-5 results, enclosures and mixed products', () => {
    const plain = solve('x^5-x-1 =:= 0');
    expect(plain).toMatchObject({kind: 'partial', reason: 'numeric-search-incomplete'});
    expect(steps(plain)).toEqual([]);
    expect(solutionsOf(plain)[0]!.enclosure).toBeDefined();

    const mixed = solve('(x^5-x-1)*(x^2-2) =:= 0');
    expect(mixed).toMatchObject({kind: 'partial', reason: 'numeric-search-incomplete'});
    expect(solutionsOf(mixed).filter((s) => s.exact).map((s) => s.value.toString()).sort()).toEqual(['-sqrt(2)', 'sqrt(2)']);
    const approximate = solutionsOf(mixed).find((s) => !s.exact)!;
    expect(approximate.enclosure!.factor.toString()).toBe('x ^ 5 - x - 1');
  });

  it('decides holes exactly per factor', () => {
    const real = solve('(x^2-2)*(x^2-3)*(x^2-5)/(x^2-3) =:= 0');
    expect(real.kind).toBe('finite');
    expect(printed(real)).toEqual(['-sqrt(2)', '-sqrt(5)', 'sqrt(2)', 'sqrt(5)']);
    const complex = solve('(x^2+1)*(x^2+2)*(x^2+3)*(x^2+5)/(x^2+1) =:= 0', {domain: 'complex'});
    expect(complex.kind).toBe('finite');
    expect(solutionsOf(complex)).toHaveLength(6);
  });

  it('leaves quartics and cubics where they were', () => {
    expect(solve('x^3-2 =:= 0', {domain: 'complex'}).kind).toBe('partial');
    for (const source of ['(x^2-2)*(x^2-3) =:= 0', '(x^2+x+1)*(x^2-3) =:= 0']) {
      const result = solve(source);
      expect(steps(result)).toEqual([]);
      expect(result.kind).toBe('finite');
    }
  });

  it('falls back to the pre-split numeric result under each limit and recovers with defaults', () => {
    const baseline = solve(THREE);
    for (const limits of [{factorCombinations: 0}, {factorPrimes: 0}, {henselSteps: 0}]) {
      const limited = solve(THREE, {limits});
      expect(limited).toMatchObject({kind: 'partial', reason: 'numeric-search-incomplete'});
      expect(steps(limited).some((step) => step.startsWith('factorization-limit:'))).toBe(true);
      numericValues(limited).forEach((value, index) => {
        expect(value).toBeCloseTo(numericValues(baseline)[index]!, 9);
      });
      expect(solve(THREE)).toEqual(baseline);
    }
    for (const bad of [-1, 1.5, Number.NaN]) {
      expect(() => solve(THREE, {limits: {factorCombinations: bad}})).toThrow(RangeError);
      expect(() => solve(THREE, {limits: {henselSteps: bad}})).toThrow(RangeError);
      expect(() => solve(THREE, {limits: {factorPrimes: bad}})).toThrow(RangeError);
    }
  });

  it('applies combination and Hensel counters per stage across cofactors', () => {
    // Two cofactors (degree 4 each, complex), each needing recombination and Hensel steps.
    const two = '(x^2+1)*(x^2+2)*((x^2+3)*(x^2+5))^2 =:= 0';
    const options = (limits: Partial<NonNullable<SolveOptions['limits']>>): SolveOptions => ({domain: 'complex', limits});
    expect(solve(two, {domain: 'complex'}).kind).toBe('finite');
    const countLimit = (result: SolveResult, kind: string) =>
      steps(result).filter((step) => step.startsWith(`factorization-limit:${kind}`)).length;
    // A failed attempt keeps what it consumed: cap 1 lets the first cofactor use it, denies the second.
    const shortCombinations = solve(two, options({factorCombinations: 1}));
    expect(shortCombinations.kind).toBe('partial');
    expect(countLimit(shortCombinations, 'factor-combinations')).toBe(1);
    expect(solve(two, options({factorCombinations: 2})).kind).toBe('finite');
    expect(countLimit(solve(two, options({factorCombinations: 0})), 'factor-combinations')).toBe(2);
    const shortHensel = solve(two, options({henselSteps: 3}));
    expect(shortHensel.kind).toBe('partial');
    expect(countLimit(shortHensel, 'hensel-steps')).toBe(1);
    expect(solve(two, options({henselSteps: 4})).kind).toBe('finite');
  });

  it('never turns the optional split into a limit (degree gate, work)', () => {
    const baseline = (source: string, options: SolveOptions) => solve(source, options);
    for (const [source, domain] of [[THREE, 'real'], ['(x^2+1)*(x^2+2) =:= 0', 'complex']] as const) {
      const result = baseline(source, {domain, limits: {polynomialDegree: 1}});
      expect(result.kind).not.toBe('limit');
      expect(steps(result).some((s) => s.startsWith('factorization-limit:polynomial-degree'))).toBe(true);
    }
    const cubic = solve('(x^3-2)*(x^2-3) =:= 0', {limits: {polynomialDegree: 2}});
    expect(cubic.kind).not.toBe('limit');
    expect(steps(cubic).some((s) => s.startsWith('factorization-limit:polynomial-degree'))).toBe(true);

    // A shared budget nearly spent before the split: never a polynomial-work limit from the split alone.
    const outcomes = new Map<string, number>();
    let noted = 0;
    let doubleNoted = 0;
    const parts = '(x^2+1)*(x^2+2)*((x^2+3)*(x^2+5))^2';
    for (let budget = 2000; budget <= 80_000; budget += 1000) {
      const result = solve(`${parts} =:= 0`, {domain: 'complex', limits: {polynomialWork: budget}});
      const note = steps(result).filter((s) => s.startsWith('factorization-limit:polynomial-work'));
      outcomes.set(`${result.kind}`, (outcomes.get(`${result.kind}`) ?? 0) + 1);
      if (note.length > 0) {
        noted += 1;
        if (note.length === 2) doubleNoted += 1;
        expect(result.kind).toBe('partial');
        const used = note.map((s) => Number(/work (\d+)/.exec(s)![1])).reduce((a, b) => a + b, 0);
        expect(used).toBeLessThanOrEqual(Math.floor(budget / 2));
      }
    }
    expect(outcomes.get('partial') ?? 0).toBeGreaterThan(0);
    expect(noted).toBeGreaterThan(0);
    expect(doubleNoted).toBeGreaterThan(0);
  }, 120_000);

  it('consumes branches like any exact route', () => {
    expect(solve(THREE, {limits: {branches: 1}}).kind).toBe('limit');
  });

  it('is independent of representation', () => {
    const base = solve(THREE);
    const expanded = solve('x^6 - 10*x^4 + 31*x^2 - 30 =:= 0');
    const scaled = solve('-7*x^6 + 70*x^4 - 217*x^2 + 210 =:= 0');
    const mirrored = solve('(x^2-2)*((-x)^2-3)*(x^2-5) =:= 0');
    for (const other of [expanded, scaled, mirrored]) {
      expect(other.kind).toBe(base.kind);
      expect(printed(other)).toEqual(printed(base));
    }
    const repeated = solve('(x^2-2)^2*(x^2-3)*(x^2-5) =:= 0');
    expect(solutionsOf(repeated).filter((s) => s.multiplicity === 2).map((s) => s.value.toString()).sort()).toEqual(['-sqrt(2)', 'sqrt(2)']);
  });
});
