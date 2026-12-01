import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import type {SolveOptions, SolveResult, Solution} from '../src/index.js';
import {exactRationalValue} from '../src/core/exact-rational.js';
import type {ExactRational} from '../src/core/exact-rational.js';
import {countRealRootsIn} from '../src/algebra/real-roots.js';
import {trim} from '../src/algebra/univariate.js';

// E2.7b: certified enclosures of numeric roots. See docs/roadmap/epic-2-polynomial-algebra.md.
const math = importsymbolicjs(create(all!));
const big = importsymbolicjs(create(all!, {number: 'BigNumber', precision: 64}));
const solve = (source: string, options?: SolveOptions, instance: typeof math = math, target = 'x') =>
  instance.solveEquation(source, target, {diagnostics: true, ...options}) as SolveResult;
const solutionsOf = (result: SolveResult): readonly Solution[] => 'solutions' in result ? result.solutions : [];
const rational = (node: unknown) => exactRationalValue(node as never)!;
const less = (a: ExactRational, b: ExactRational) => a.numerator * b.denominator < b.numerator * a.denominator;
const stepOutcomes = (result: SolveResult) => (result.diagnostics?.steps ?? []).map((step) => step.outcome);

describe('root enclosures on numeric-routed real roots (E2.7b)', () => {
  it('encloses the real root of x^5 - x - 1 without changing status, value or exactness', () => {
    const result = solve('x^5 - x - 1 =:= 0');
    expect(result).toMatchObject({kind: 'partial', reason: 'numeric-search-incomplete'});
    const [solution] = solutionsOf(result);
    expect(solution!.exact).toBe(false);
    const root = Number(solution!.value.compile().evaluate());
    expect(root).toBeCloseTo(1.1673039782614187, 10);
    const enclosure = solution!.enclosure!;
    expect(enclosure).toMatchObject({kind: 'isolating-interval', multiplicity: 1});
    const lower = rational(enclosure.lower);
    const upper = rational(enclosure.upper);
    const value = exactRationalValue(solution!.value)!;
    expect(less(lower, value) && less(value, upper)).toBe(true);
    // Independent exact check: f(lower) < 0 < f(upper) for the increasing branch near the root.
    const f = (x: ExactRational) => x.numerator ** 5n - x.numerator * x.denominator ** 4n - x.denominator ** 5n;
    expect(f(lower) < 0n && f(upper) > 0n).toBe(true);
    expect(countRealRootsIn(trim([-1n, -1n, 0n, 0n, 0n, 1n]), lower, upper)).toBe(1);
    // width <= tolerance * max(1, |value|) (default tolerance 1e-9, rounded down to a power of two)
    const width = Number(upper.numerator * lower.denominator - lower.numerator * upper.denominator) /
      Number(upper.denominator * lower.denominator);
    expect(width).toBeLessThanOrEqual(1e-9 * Math.max(1, root));
  });

  it('encloses each of three real roots of the Eisenstein x^5 - 4x + 2 by independent evaluation', () => {
    const result = solve('x^5 - 4*x + 2 =:= 0');
    const found = solutionsOf(result);
    expect(found).toHaveLength(3);
    const f = (x: ExactRational) => x.numerator ** 5n - 4n * x.numerator * x.denominator ** 4n + 2n * x.denominator ** 5n;
    const signs = found.map((solution) => {
      const enclosure = solution.enclosure!;
      expect(enclosure).toBeDefined();
      const lo = f(rational(enclosure.lower));
      const hi = f(rational(enclosure.upper));
      expect(lo * hi < 0n).toBe(true); // a sign change: a root lies inside
      return countRealRootsIn(trim([2n, -4n, 0n, 0n, 0n, 1n]), rational(enclosure.lower), rational(enclosure.upper));
    });
    expect(signs).toEqual([1, 1, 1]);
  });

  it('is independent of representation: scaling, expansion and renaming', () => {
    const base = solutionsOf(solve('x^5 - x - 1 =:= 0'))[0]!.enclosure!;
    const scaled = solutionsOf(solve('-3*x^5 + 3*x + 3 =:= 0'))[0]!.enclosure!;
    expect(scaled.lower.toString()).toBe(base.lower.toString());
    expect(scaled.upper.toString()).toBe(base.upper.toString());
    const renamed = solutionsOf(solve('t^5 - t - 1 =:= 0', {}, math, 't'))[0]!.enclosure!;
    expect(renamed.factor.toString()).toBe('t ^ 5 - t - 1');
    expect(base.factor.toString()).toBe('x ^ 5 - x - 1');
    expect(renamed.lower.toString()).toBe(base.lower.toString());
  });

  it('keeps multiplicity from the Yun index and mixes with exact roots', () => {
    const squared = solutionsOf(solve('(x^5 - x - 1)^2 =:= 0'));
    expect(squared).toHaveLength(1);
    expect(squared[0]).toMatchObject({multiplicity: 2, enclosure: {multiplicity: 2}});
    const mixed = solutionsOf(solve('(x - 1)*(x^5 - x - 1) =:= 0'));
    const rationalRoot = mixed.find((solution) => solution.exact)!;
    expect(rationalRoot.enclosure).toBeUndefined();
    expect(mixed.find((solution) => !solution.exact)!.enclosure).toBeDefined();
  });

  it('adds no enclosure to exact, complex-domain or symbolic results', () => {
    for (const solution of solutionsOf(solve('x^3 - 2 =:= 0'))) expect(solution.enclosure).toBeUndefined();
    const complex = solve('x^5 - x - 1 =:= 0', {domain: 'complex'});
    for (const solution of solutionsOf(complex)) expect(solution.enclosure).toBeUndefined();
    const precise = solutionsOf(solve('x^5 - x - 1 =:= 0', {}, big));
    for (const solution of precise) {
      if (solution.enclosure) expect(solution.exact).toBe(false);
    }
  });

  it('keeps the construction certificate and trace of a numeric quartic and adds an enclosure when matched', () => {
    const result = solve('x^4 - x - 1 =:= 0');
    expect(result).toMatchObject({kind: 'partial'});
    const quartic = solutionsOf(result);
    expect(quartic.length).toBeGreaterThan(0);
    for (const solution of quartic) {
      expect(solution.certificate).toBeDefined();
      if (solution.enclosure) {
        const f = (x: ExactRational) => x.numerator ** 4n - x.numerator * x.denominator ** 3n - x.denominator ** 4n;
        expect(f(rational(solution.enclosure.lower)) * f(rational(solution.enclosure.upper)) < 0n).toBe(true);
      }
    }
    expect(quartic.some((solution) => solution.enclosure)).toBe(true);
  });

  it('leaves the result unchanged when isolation exhausts its budget', () => {
    const source = '(x^5 - x - 1)*(x^3 - 2)^2 =:= 0';
    const full = solve(source);
    const fullSolutions = solutionsOf(full);
    expect(fullSolutions.some((solution) => solution.enclosure)).toBe(true);
    // Find a budget that covers the stage but not isolation.
    let starved: SolveResult | null = null;
    for (const work of [2_000, 5_000, 10_000, 20_000, 40_000, 80_000]) {
      const attempt = solve(source, {limits: {polynomialWork: work}});
      if (attempt.kind !== 'limit' && stepOutcomes(attempt).includes('isolation-polynomial-work')) {
        starved = attempt;
        break;
      }
    }
    expect(starved).not.toBeNull();
    {
      expect(solutionsOf(starved!).every((solution) => solution.enclosure === undefined)).toBe(true);
      expect(solutionsOf(starved!).map((solution) => String(solution.value))).toEqual(
        fullSolutions.map((solution) => String(solution.value)));
      expect(starved!.kind).toBe(full.kind);
    }
    // Determinism on replay.
    expect(JSON.stringify(stepOutcomes(solve(source)))).toBe(JSON.stringify(stepOutcomes(solve(source))));
  });

  it('survives the dispatcher and solveDetailed', () => {
    const viaSolve = solve('x^5 - x - 1 =:= 0');
    expect(solutionsOf(viaSolve)[0]!.enclosure).toBeDefined();
    const detailed = (math as unknown as {solveDetailed?: (...args: unknown[]) => SolveResult}).solveDetailed;
    if (detailed) {
      const result = detailed.call(math, 'x^5 - x - 1 =:= 0', 'x');
      expect(solutionsOf(result)[0]?.enclosure).toBeDefined();
    }
  });
});
