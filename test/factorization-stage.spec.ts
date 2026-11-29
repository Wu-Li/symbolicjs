import fc from 'fast-check';
import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import type {SolveOptions, SolveResult, Solution} from '../src/index.js';
import {exactRationalValue} from '../src/core/exact-rational.js';
import {evaluate, multiply, trim} from '../src/algebra/univariate.js';
import {rationalRoots} from '../src/algebra/squarefree.js';

// E2.2: exact square-free factorization and rational roots ahead of the degree
// dispatch. See docs/roadmap/epic-2-polynomial-algebra.md (E2.2, B1–B8, R1–R7, Q).

const math = importsymbolicjs(create(all!));
type Solver = (equation: unknown, target: string, options?: SolveOptions) => SolveResult;
const polynomialSolve = (source: string, options?: SolveOptions, instance = math) =>
  (instance as unknown as {polynomialSolve: Solver}).polynomialSolve(instance.parseEquation(source), 'x', options);
const compoundTrigonometric = (instance: typeof math) => (source: string) =>
  (instance as unknown as {compoundTrigonometricSolve: Solver}).compoundTrigonometricSolve(instance.parseEquation(source), 'x');
const solutionsOf = (result: SolveResult): readonly Solution[] => 'solutions' in result ? result.solutions : [];
const printed = (result: SolveResult) => solutionsOf(result).map((solution) => solution.value.toString());
const numeric = (result: SolveResult) => solutionsOf(result)
  .map((solution) => Number(solution.value.compile().evaluate())).sort((a, b) => a - b);
const shape = (result: SolveResult) => ({
  kind: result.kind,
  reason: 'reason' in result ? result.reason : undefined,
  exact: solutionsOf(result).map((solution) => solution.exact)
});

describe('exact rational roots and multiplicities', () => {
  it('agrees with a brute-force rational-root search on small coefficients', () => {
    fc.assert(fc.property(fc.array(fc.integer({min: -6, max: 6}), {minLength: 2, maxLength: 5}), (raw) => {
      const f = trim(raw.map(BigInt));
      fc.pre(f.length >= 2 && f[0] !== 0n);
      const brute = new Set<string>();
      for (let r = -6n; r <= 6n; r += 1n) {
        for (let s = 1n; s <= 6n; s += 1n) {
          if (evaluate(f, {numerator: r, denominator: s}).numerator === 0n) {
            const g = ((a: bigint, b: bigint): bigint => { while (b) [a, b] = [b, a % b]; return a < 0n ? -a : a; })(r, s);
            brute.add(`${r / g}/${s / g}`);
          }
        }
      }
      const found = rationalRoots(f).roots.map((root) => `${root.numerator}/${root.denominator}`);
      expect(new Set(found)).toEqual(brute);
    }), {seed: 20261129, numRuns: 200});
  });

  it('solves high multiplicity exactly, including a zero root', () => {
    expect(polynomialSolve('x^9 =:= 0')).toMatchObject({kind: 'finite', solutions: [{exact: true, multiplicity: 9}]});
    expect(printed(polynomialSolve('(x-1)^40 =:= 0'))).toEqual(['1']);
    const repeated = polynomialSolve('(x-1)^3*(x+2)^2*(2*x-1) =:= 0');
    expect(printed(repeated)).toEqual(['-2', '1 / 2', '1']);
    expect(solutionsOf(repeated).map((solution) => solution.multiplicity ?? 1)).toEqual([2, 1, 3]);
    expect(numeric(polynomialSolve('x^3 - x =:= 0'))).toEqual([-1, 0, 1]);
  }, 30_000); // expanding (x-1)^40 dominates, in the existing residual construction

  it('rejects a root excluded by a denominator, exactly, in both domains', () => {
    expect(printed(polynomialSolve('(x^2-1)/(x-1) =:= 0'))).toEqual(['-1']);
    expect(polynomialSolve('(x^2-1)/(x-1) =:= 0', {domain: 'complex'})).toMatchObject({kind: 'finite', scope: {completeness: 'complete'}});
    expect(printed(polynomialSolve('(x^2-1)/(x-1) =:= 0', {domain: 'complex'}))).toEqual(['-1']);
  });

  it('reads Number-instance decimals as the decimals they print as', () => {
    expect(polynomialSolve('0.1*x - 0.3 =:= 0')).toMatchObject({kind: 'finite', solutions: [{exact: true}]});
    expect(printed(polynomialSolve('0.1*x - 0.3 =:= 0'))).toEqual(['3']);
    expect(printed(polynomialSolve('0.1*x + 0.2*x =:= 0.3'))).toEqual(['1']);
  });

  it('keeps a rational root with a numerator above 2^53 exact in every number configuration', () => {
    const expected = {numerator: 2n ** 60n + 1n, denominator: 3n};
    for (const number of ['number', 'BigNumber', 'Fraction'] as const) {
      const instance = importsymbolicjs(create(all!, {number}));
      const result = polynomialSolve('3*x^2 - (268435456*4294967296 + 1)*x =:= 0', {}, instance);
      expect(result.kind, number).toBe('finite');
      const values = solutionsOf(result).map((solution) => exactRationalValue(solution.value));
      expect(values, number).toContainEqual(expected);
    }
  });

  it('takes a linear root directly and finds a root beside a prime cofactor', () => {
    const primorial = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97].join('*');
    expect(polynomialSolve(`${primorial}*x*x - x =:= 0`).kind).toBe('finite');
    expect(numeric(polynomialSolve('(x-1000003)*(x^2+1) =:= 0'))).toEqual([1000003]);
  });
});

describe('the exact quadratic discriminant (review Q)', () => {
  it('decides the sign exactly when the rational-root search is skipped', () => {
    // N = 1000003 * 1000033 leaves a composite cofactor above 10^12, so the
    // search is skipped and the pre-E2.2 quadratic owner decides; D = 4 exactly.
    const n = 1000003n * 1000033n;
    const result = polynomialSolve(`${n}*x^2 + ${2n * (n - 1n)}*x + ${n - 2n} =:= 0`, {diagnostics: true});
    expect(result.kind).toBe('finite');
    expect(solutionsOf(result).map((solution) => exactRationalValue(solution.value))).toEqual(expect.arrayContaining([
      {numerator: -1n, denominator: 1n},
      {numerator: 2n - n, denominator: n}
    ]));
    expect(result.diagnostics?.steps.some((step) => step.outcome === 'rational-root-search-skipped')).toBe(true);
  });

  it('decides an exactly negative discriminant as an exact contradiction', () => {
    expect(polynomialSolve('x^2 + x + 1 =:= 0').kind).toBe('contradiction');
    // One quartic factor until E2.4 factors over Q; its exact real-root count is 0 (E2.2b).
    expect(polynomialSolve('(x^2+1)*(x^2+x+1) =:= 0').kind).toBe('contradiction');
    expect(polynomialSolve('(x-1)*(x^2+x+1) =:= 0')).toMatchObject({kind: 'finite', solutions: [{exact: true}]});
  });
});

describe('composition and completeness (B3, R2, R3, R7)', () => {
  it('solves exact complex quadratic factors completely', () => {
    for (const source of ['x^2 + 1 =:= 0', '(x^2+1)^2 =:= 0']) {
      const result = polynomialSolve(source, {domain: 'complex'});
      expect(result, source).toMatchObject({kind: 'finite', scope: {domain: 'complex', completeness: 'complete'}});
      expect(printed(result), source).toEqual(['-i', 'i']);
    }
  });

  it('never treats a numeric factor as complete, in either domain', () => {
    for (const domain of ['real', 'complex'] as const) {
      const product = polynomialSolve('(x-1)*(x^5-x-1) =:= 0', {domain});
      expect(product, domain).toMatchObject({kind: 'partial', reason: 'numeric-search-incomplete'});
      expect(solutionsOf(product).some((solution) => solution.exact && solution.value.toString() === '1'), domain).toBe(true);
    }
    expect(polynomialSolve('sqrt(2)*x^5 - x - 1 =:= 0')).toMatchObject({kind: 'partial', reason: 'numeric-search-incomplete'});
    expect(polynomialSolve('x^6 + x + 1 =:= 0')).toMatchObject({kind: 'partial', solutions: [], reason: 'numeric-search-incomplete'});
    // x^4 - x - 1 has no rational resolvent root: numeric, partial (E2.2b).
    expect(polynomialSolve('x^4 - x - 1 =:= 0')).toMatchObject({kind: 'partial', reason: 'numeric-search-incomplete'});
    expect(polynomialSolve('(x-1)^2*(x-1.0001)*(x^5-x-1) =:= 0', {domain: 'complex'}).kind).toBe('partial');
  });

  it('gives a factor the same roots, exactness and status alone and beside a rational root', () => {
    const cases: [string, SolveOptions][] = [
      ['x^2+1', {domain: 'complex'}],
      ['x^3-2', {}],
      ['x^5-x-1', {}],
      ['x^5-x-1', {domain: 'complex'}]
    ];
    for (const [factor, options] of cases) {
      const alone = polynomialSolve(`${factor} =:= 0`, options);
      const beside = polynomialSolve(`(x-1)*(${factor}) =:= 0`, options);
      const besideFactorRoots = solutionsOf(beside).filter((solution) => solution.value.toString() !== '1');
      expect(besideFactorRoots.map((solution) => [solution.value.toString(), solution.exact]), factor)
        .toEqual(solutionsOf(alone).map((solution) => [solution.value.toString(), solution.exact]));
      expect(shape(beside).kind, factor).toBe(alone.kind === 'finite' ? 'finite' : alone.kind);
      expect(shape(beside).reason, factor).toBe(shape(alone).reason);
    }
  });

  it('never promotes a coverage gap through caller assumptions', () => {
    for (const domain of ['real', 'complex'] as const) {
      const result = math.solveEquation('(x^2-2)*(x^5-x-1) =:= 0', 'x', {domain, assumptions: ['y > 0']});
      expect(result, domain).toMatchObject({kind: 'partial', reason: 'numeric-search-incomplete'});
    }
    // The exact quadratic roots are proven, the numeric factor still leaves a gap.
    const proven = math.solveEquation('(x^2-2)*(x^5-x-1) =:= 0', 'x', {assumptions: ['x > 0']});
    expect(proven).toMatchObject({kind: 'partial', reason: 'numeric-search-incomplete'});
  });

  it('keeps an incomplete trigonometric auxiliary partial, never contradiction', () => {
    // The auxiliary t^5 + t + 3 has no rational root and is numeric; its one real
    // root is below -1 and lifts to nothing, but the search is incomplete.
    // (The degree-3 analogue t^3 + t + 3 is exact since E2.2b: an exact
    // contradiction, since its one real root is below -1.)
    expect(math.solveEquation('sin(x)^3 + sin(x) + 3 =:= 0', 'x').kind).toBe('contradiction');
    const incomplete = (compoundTrigonometric(math)('sin(x)^5 + sin(x) + 3 =:= 0'));
    expect(['partial', 'unsupported']).toContain(incomplete.kind);
    expect(math.solveEquation('sin(x)^5 + sin(x) + 3 =:= 0', 'x', {assumptions: ['y > 0']}).kind)
      .not.toBe('contradiction');
  });
});

describe('degree limits and work (B6, B7)', () => {
  it('gates formula factors by polynomialDegree and numeric factors by numericPolynomialDegree', () => {
    expect(numeric(polynomialSolve('(x-1)*(x^2-2) =:= 0', {limits: {polynomialDegree: 2}})))
      .toEqual([-Math.SQRT2, 1, Math.SQRT2].map((value) => expect.closeTo(value, 12)));
    expect(polynomialSolve('(x-1)*(x^2-2) =:= 0', {limits: {polynomialDegree: 1}}))
      .toEqual({kind: 'limit', target: 'x', limit: 'polynomial-degree'});
    expect(polynomialSolve('x^33 - x - 1 =:= 0')).toEqual({kind: 'limit', target: 'x', limit: 'numeric-polynomial-degree'});
  });

  it('skips an oversized candidate search instead of exhausting work', () => {
    // 720720 has 240 divisors, so the candidate set (240 * 240 * 2) exceeds the
    // cap: the search is skipped and the pre-E2.2 path answers, as a diagnostics
    // step records. (A degree-33 product of linear factors is impractical here:
    // expanding it is slow in the existing residual construction, a known gap.)
    const skipped = polynomialSolve('720720*x^4 + x^2 + 720720 =:= 0', {diagnostics: true});
    expect(skipped).toMatchObject({kind: 'partial', reason: 'numeric-search-incomplete'});
    expect(skipped.diagnostics?.steps.some((step) => step.outcome === 'rational-root-search-skipped')).toBe(true);
    const small = polynomialSolve('x^33 - x =:= 0');
    expect(small).toMatchObject({kind: 'partial', reason: 'numeric-search-incomplete'});
    expect(solutionsOf(small).filter((solution) => solution.exact).map((solution) => solution.value.toString()))
      .toEqual(['-1', '0', '1']);
  });

  it('reports polynomial-work exhaustion as a limit, never a partly deflated answer', () => {
    expect(polynomialSolve('(x-1)^5*(x^2+x+1) =:= 0', {limits: {polynomialWork: 10}}))
      .toEqual({kind: 'limit', target: 'x', limit: 'polynomial-work'});
    // The default leaves every regression input below the limit.
    expect(polynomialSolve('(x-1)^5*(x^2+x+1) =:= 0').kind).toBe('finite');
    expect(multiply([1n], [1n])).toEqual([1n]);
  });
});

describe('routes outside the stage and stage edges', () => {
  it('keeps the previous dispatch for coefficients that are not exact rationals', () => {
    const kinds = (source: string, options?: SolveOptions) => polynomialSolve(source, options).kind;
    // Real: float decisions remain for non-rational coefficients (a known gap),
    // and numeric owners are never complete.
    expect(kinds('sqrt(2)*x^2 - 1 =:= 0')).toBe('finite');
    expect(kinds('sqrt(2)*x^2 + 1 =:= 0')).toBe('contradiction');
    expect(polynomialSolve('sqrt(2)*x^3 - x - 1 =:= 0')).toMatchObject({kind: 'partial', reason: 'numeric-search-incomplete'});
    expect(polynomialSolve('sqrt(2)*x^4 - x - 1 =:= 0')).toMatchObject({kind: 'partial', reason: 'numeric-search-incomplete'});
    expect(polynomialSolve('sqrt(2)*x^4 + 1 =:= 0')).toMatchObject({kind: 'partial', solutions: []});
    expect(kinds('sqrt(2)*x - 1 =:= 0')).toBe('finite');
    // Complex: numeric coefficients go to the numeric engine, partial.
    for (const source of ['sqrt(2)*x^2 - 1 =:= 0', 'sqrt(2)*x^3 - 1 =:= 0', 'sqrt(2)*x^6 - x - 1 =:= 0']) {
      expect(polynomialSolve(source, {domain: 'complex'}), source).toMatchObject({kind: 'partial', reason: 'numeric-search-incomplete'});
    }
    expect(polynomialSolve('sqrt(2)*x^40 + 1 =:= 0')).toEqual({kind: 'limit', target: 'x', limit: 'numeric-polynomial-degree'});
    expect(kinds('a*x^3 + 1 =:= 0', {domain: 'complex'})).toBe('unsupported');
    expect(kinds('a*x^4 + 1 =:= 0', {domain: 'complex'})).toBe('unsupported');
  }, 30_000); // many solves, several through the numeric engine

  it('enforces branch and candidate budgets on exact complex quadratic factors', () => {
    expect(polynomialSolve('x^2 + 1 =:= 0', {domain: 'complex', limits: {branches: 1}}))
      .toEqual({kind: 'limit', target: 'x', limit: 'branches'});
    expect(polynomialSolve('x^2 + 1 =:= 0', {domain: 'complex', limits: {candidates: 1}}))
      .toEqual({kind: 'limit', target: 'x', limit: 'candidates'});
    expect(polynomialSolve('(x-1)*(x-2) =:= 0', {limits: {candidates: 1}}))
      .toEqual({kind: 'limit', target: 'x', limit: 'candidates'});
    expect(polynomialSolve('x^2 - 2 =:= 0', {domain: 'complex', limits: {polynomialDegree: 1}}))
      .toEqual({kind: 'limit', target: 'x', limit: 'polynomial-degree'});
  });

  it('rejects complex quadratic roots exactly through the domain conditions', () => {
    // Both roots of x^2 + 1 make the denominator vanish. The condition kernel
    // reasons in the real domain and would read i as a real symbol, so these are
    // decided by the exact remainder of the denominator mod the factor.
    expect(polynomialSolve('(x^2+1)/(x^4-1) =:= 0', {domain: 'complex'}).kind).toBe('contradiction');
    expect(polynomialSolve('(x^2+1)/(x^2+1) =:= 0', {domain: 'complex'}).kind).toBe('contradiction');
    expect(printed(polynomialSolve('(x^2+1)/(x^3-8) =:= 0', {domain: 'complex'}))).toEqual(['-i', 'i']);
    expect(polynomialSolve('(x^2+1)/a =:= 0', {domain: 'complex', conditions: 'all'})).toMatchObject({
      solutions: [{conditions: [{kind: 'nonzero'}]}, {conditions: [{kind: 'nonzero'}]}]
    });
    // One complex root of x^2 + x + 1 survives beside a rejected rational root.
    const result = polynomialSolve('(x-1)*(x^2+x+1)/(x-1) =:= 0', {domain: 'complex'});
    expect(result).toMatchObject({kind: 'finite', scope: {completeness: 'complete'}});
    expect(solutionsOf(result)).toHaveLength(2);
  });

  it('orders mixed real and complex roots by (re, im)', () => {
    const result = polynomialSolve('(x-2)*(x+3)*(x^2+1) =:= 0', {domain: 'complex'});
    expect(printed(result)).toEqual(['-3', '-i', 'i', '2']);
  });

  it('charges every phase of the exact work', () => {
    for (const work of [1, 50, 200, 400, 800]) {
      const result = polynomialSolve('(x-1)^3*(x+2)^2*(x^2+x+1) =:= 0', {limits: {polynomialWork: work}});
      expect(['limit', 'partial', 'finite']).toContain(result.kind);
    }
    expect(polynomialSolve('720720*x^4 + x^2 + 720720 =:= 0', {limits: {polynomialWork: 50}}))
      .toEqual({kind: 'limit', target: 'x', limit: 'polynomial-work'});
  });
});

describe('previous dispatch limits and exact complex divisor edges', () => {
  it('applies the previous dispatch limits to non-rational coefficients', () => {
    expect(polynomialSolve('sqrt(2)*x^40 + 1 =:= 0', {domain: 'complex'}))
      .toEqual({kind: 'limit', target: 'x', limit: 'numeric-polynomial-degree'});
    expect(polynomialSolve('a*x^5 + x + 1 =:= 0', {limits: {polynomialDegree: 10}}).kind).toBe('unsupported');
    expect(polynomialSolve('sqrt(2)*x^3 - 1 =:= 0', {limits: {polynomialDegree: 2}}))
      .toEqual({kind: 'limit', target: 'x', limit: 'polynomial-degree'});
    expect(polynomialSolve('sqrt(2)*x^2 - 1 =:= 0', {limits: {branches: 1}}))
      .toEqual({kind: 'limit', target: 'x', limit: 'branches'});
    expect(polynomialSolve('sqrt(2)*x^2 - 1 =:= 0', {limits: {candidates: 0}}))
      .toEqual({kind: 'limit', target: 'x', limit: 'candidates'});
    expect(polynomialSolve('(sqrt(2)*x - 1)/(sqrt(2)*x - 1) =:= 0').kind).toBe('contradiction');
  });

  it('reads negative integer powers as divisors and falls back on other divisors', () => {
    expect(printed(polynomialSolve('(x^2+1)*x^(-1) =:= 0', {domain: 'complex'}))).toEqual(['-i', 'i']);
    expect(polynomialSolve('(x^2+1)*(x^2+1)^(-1) =:= 0', {domain: 'complex'}).kind).toBe('contradiction');
    // A divisor that is not a polynomial in x: the previous (numeric) path answers.
    expect(polynomialSolve('(x^2+1)/(1/x + 1) =:= 0', {domain: 'complex'}).kind).toBe('partial');
  });

  it('orders complex roots with equal real parts by imaginary part', () => {
    expect(printed(polynomialSolve('(x^2+1)*(x^2+4) =:= 0', {domain: 'complex'})).length).toBe(4);
    expect(printed(polynomialSolve('(x^2+2*x+2)*(x+1) =:= 0', {domain: 'complex'})))
      .toEqual(['-1 - i', '-1', '-1 + i']);
  });
});

describe('holes at irrational roots are decided exactly', () => {
  it('rejects every root of a quadratic factor that also divides a denominator', () => {
    // The condition kernel cannot decide nonzero(sqrt(2)^2 - 2) exactly; the
    // stage decides it by gcd(x^2 - 2, x^2 - 2) = x^2 - 2.
    for (const domain of ['real', 'complex'] as const) {
      expect(polynomialSolve('(x^2-2)^2/(x^2-2) =:= 0', {domain}).kind, domain).toBe('contradiction');
      expect(polynomialSolve('(3*x^2-7)^2/(3*x^2-7) =:= 0', {domain}).kind, domain).toBe('contradiction');
      expect(printed(polynomialSolve('(x-1)*(x^2-2)^2/(x^2-2) =:= 0', {domain})), domain).toEqual(['1']);
    }
    expect(math.solveEquation('(x^2-2)^2/(x^2-2) =:= 0', 'x').kind).toBe('contradiction');
    // A divisor coprime to the factor keeps both roots.
    expect(numeric(polynomialSolve('(x^2-2)/(x^2-3) =:= 0'))).toEqual([-Math.SQRT2, Math.SQRT2].map((v) => expect.closeTo(v, 12)));
  });
});
