import fc from 'fast-check';
import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import type {FactorizationCertificate, SolveOptions, SolveResult, Solution} from '../src/index.js';
import {exactRationalValue} from '../src/core/exact-rational.js';
import {cubicDiscriminant, realRootCount, sturmRealRootCount} from '../src/algebra/root-count.js';
import {crossCheckPasses, crossCheckValue, signInQuadraticField} from '../src/solve/polynomial/exact-roots.js';
import {degree, derivative, exactIntegerSource, gcd, trim} from '../src/algebra/univariate.js';
import {rationalRoots} from '../src/algebra/squarefree.js';

// E2.2b: exact cubic and quartic branches for rational factors.
// See docs/roadmap/epic-2-polynomial-algebra.md (E2.2b and its review record).

const math = importsymbolicjs(create(all!));
const big = importsymbolicjs(create(all!, {number: 'BigNumber', precision: 64}));
const fraction = importsymbolicjs(create(all!, {number: 'Fraction'}));
type Instance = typeof math;
type Solver = (equation: unknown, target: string, options?: SolveOptions) => SolveResult;
const polynomialSolve = (source: string, options?: SolveOptions, instance: Instance = math) =>
  (instance as unknown as {polynomialSolve: Solver}).polynomialSolve(instance.parseEquation(source), 'x', options);
const solutionsOf = (result: SolveResult): readonly Solution[] => 'solutions' in result ? result.solutions : [];
const numeric = (result: SolveResult) => solutionsOf(result).map((solution) => Number(solution.value.compile().evaluate()));
const steps = (result: SolveResult) => (result.diagnostics?.steps ?? [])
  .filter((step) => step.rule === 'exact-factorization').map((step) => step.outcome);
// N = 2^60 + 16: N and 2N - 1 factor within the rational-root search bounds, so
// the search runs and finds no rational root of N x^3 - 3N x + (2N - 1).
const N = 1152921504606846992n;
// Integers above 2^53 are written exactly, since a Number instance rounds
// such literals at parse time.
const closeRoots = `${exactIntegerSource(N)}*x^3 - ${exactIntegerSource(3n * N)}*x + ${exactIntegerSource(2n * N - 1n)} =:= 0`;

describe('exact cubic branches', () => {
  it('gives three exact real roots for a positive discriminant, in exact order', () => {
    const result = polynomialSolve('x^3 - 3*x + 1 =:= 0');
    expect(result).toMatchObject({kind: 'finite'});
    expect(solutionsOf(result).every((solution) => solution.exact && solution.verification.evidence?.method === 'construction')).toBe(true);
    expect(numeric(result)).toEqual([-1.879385241571817, 0.3472963553338613, 1.532088886237956].map((value) => expect.closeTo(value, 12)));
    const certificate = solutionsOf(result)[0]!.certificate as FactorizationCertificate;
    expect(certificate).toMatchObject({kind: 'factorization', multiplicity: 1, inner: {kind: 'cubic', branch: 'three-real'}});
    expect(certificate.factor.toString()).toBe('x ^ 3 - 3 * x + 1');
  });

  it('gives the one real root for a negative discriminant, including a negative cube-root radicand', () => {
    expect(solutionsOf(polynomialSolve('x^3 - 2 =:= 0')).map((solution) => solution.value.toString())).toEqual(['nthRoot(2, 3)']);
    for (const instance of [math, big]) {
      const result = polynomialSolve('x^3 + x + 1 =:= 0', {}, instance);
      expect(result.kind).toBe('finite');
      expect(numeric(result)).toEqual([expect.closeTo(-0.6823278038280193, 12)]);
    }
    expect(polynomialSolve('x^3 + x + 1 =:= 0', {}, fraction).kind).toBe('finite');
  });

  it('separates roots closer than double precision, exactly', () => {
    const number = math.solveEquation(closeRoots, 'x', {diagnostics: true});
    expect(number.kind).toBe('finite');
    expect(solutionsOf(number)).toHaveLength(3);
    expect(steps(number)).not.toContain('rational-root-search-skipped');
    const precise = big.solveEquation(closeRoots, 'x');
    expect(precise.kind).toBe('finite');
    const values = solutionsOf(precise).map((solution) => big.bignumber(solution.value.compile().evaluate() as never));
    for (let index = 1; index < values.length; index += 1) {
      expect(big.larger(values[index]!, values[index - 1]!)).toBe(true);
    }
    // Exact certificate quantities despite coefficients above 2^53.
    const inner = (solutionsOf(number)[0]!.certificate as FactorizationCertificate).inner;
    expect(exactRationalValue(inner.depressedLinearCoefficient)).toEqual({numerator: -3n, denominator: 1n});
    expect(exactRationalValue(inner.depressedConstant)).toEqual({numerator: 2n * N - 1n, denominator: N});
  });

  it('declines the exact route when caller assumptions constrain the target (A(a))', () => {
    for (const instance of [math, big]) {
      const result = instance.solveEquation(closeRoots, 'x', {assumptions: ['x > 1'], diagnostics: true});
      expect(result.kind).toBe('partial');
      expect(result).toMatchObject({reason: 'numeric-search-incomplete'});
      const declined = polynomialSolve('x^3 - 3*x + 1 =:= 0', {assumptions: ['x > 1'], diagnostics: true}, instance);
      expect(steps(declined)).toContain('exact-route-declined-under-assumptions');
    }
    // Assumptions on other symbols keep the exact route.
    expect(polynomialSolve('x^3 - 3*x + 1 =:= 0', {assumptions: ['y > 1']}).kind).toBe('finite');
  });
});

describe('exact quartic branches', () => {
  it('reports no real root exactly in every class', () => {
    for (const source of ['x^4 + 1 =:= 0', 'x^4 + x + 1 =:= 0', 'x^4 + 2*x^2 + x + 1 =:= 0']) {
      expect(polynomialSolve(source).kind, source).toBe('contradiction');
    }
  });

  it('solves biquadratics exactly, including after a shift', () => {
    const result = polynomialSolve('x^4 - 4*x^2 + 2 =:= 0');
    expect(solutionsOf(result).map((solution) => solution.value.toString()))
      .toEqual(['-sqrt(2 + sqrt(2))', '-sqrt(2 - sqrt(2))', 'sqrt(2 - sqrt(2))', 'sqrt(2 + sqrt(2))']);
    const shifted = polynomialSolve('(x+1)^4 - 4*(x+1)^2 + 2 =:= 0');
    expect(shifted.kind).toBe('finite');
    expect(numeric(shifted)).toEqual(numeric(result).map((value) => expect.closeTo(value - 1, 12)));
    expect((solutionsOf(result)[0]!.certificate as FactorizationCertificate).inner).toMatchObject({kind: 'quartic', branch: 'biquadratic'});
  });

  it('solves a Ferrari quartic with a rational resolvent root exactly', () => {
    // (x^2 - 2x - 1)(x^2 - 3): roots 1 ± sqrt(2), ±sqrt(3); not biquadratic.
    const result = polynomialSolve('(x^2-2*x-1)*(x^2-3) =:= 0');
    expect(result.kind).toBe('finite');
    expect(numeric(result)).toEqual([-Math.sqrt(3), 1 - Math.SQRT2, Math.sqrt(3), 1 + Math.SQRT2].map((value) => expect.closeTo(value, 12)));
    expect((solutionsOf(result)[0]!.certificate as FactorizationCertificate).inner).toMatchObject({kind: 'quartic', branch: 'ferrari'});
  });

  it('keeps a quartic with no rational resolvent root partial', () => {
    const result = polynomialSolve('x^4 - x - 1 =:= 0', {diagnostics: true});
    expect(result).toMatchObject({kind: 'partial', reason: 'numeric-search-incomplete'});
    expect(steps(result)).toContain('quartic-resolvent-not-rational');
  });
});

describe('holes at constructed roots', () => {
  it('decides divisors exactly, deflating a quartic by a shared quadratic', () => {
    expect(polynomialSolve('(x^3-3*x+1)^2/(x^3-3*x+1) =:= 0').kind).toBe('contradiction');
    const deflated = polynomialSolve('(x^2-2)*(x^2-3)/(x^2-2) =:= 0', {diagnostics: true});
    expect(numeric(deflated)).toEqual([-Math.sqrt(3), Math.sqrt(3)].map((value) => expect.closeTo(value, 12)));
    expect(steps(deflated)).toContain('divisor-deflated-factor');
    // A non-biquadratic analogue.
    expect(numeric(polynomialSolve('(x^2-2*x-1)*(x^2-3)/(x^2-2*x-1) =:= 0')))
      .toEqual([-Math.sqrt(3), Math.sqrt(3)].map((value) => expect.closeTo(value, 12)));
    expect(polynomialSolve('(x^2-2*x-1)*(x^2-3)/((x^2-2*x-1)*(x^2-3)) =:= 0').kind).toBe('contradiction');
  });
});

describe('agreement with an independent Sturm count', () => {
  it('constructs exactly the real roots of generated cubics and quartics, each a root to 40 digits', () => {
    const coefficient = fc.integer({min: -9, max: 9});
    fc.assert(fc.property(fc.integer({min: 3, max: 4}), fc.array(coefficient, {minLength: 5, maxLength: 5}), fc.boolean(), (n, raw, negate) => {
      const q = trim(raw.slice(0, n + 1).map((value) => BigInt(negate ? -value : value)));
      fc.pre(degree(q) === n && degree(gcd(q, derivative(q))) === 0 && rationalRoots(q).roots.length === 0);
      const source = [...q].map((c, index) => `(${c})*x^${index}`).join(' + ') + ' =:= 0';
      const result = polynomialSolve(source, {}, big);
      if (result.kind === 'partial') {
        expect(result.reason).toBe('numeric-search-incomplete'); // quartic, no rational resolvent root
        return;
      }
      const solutions = solutionsOf(result);
      expect(solutions.length).toBe(sturmRealRootCount(q));
      const polynomial = big.parse(source.replace(' =:= 0', ''));
      const values = solutions.map((solution) => solution.value.compile().evaluate());
      for (const value of values) {
        const residual = big.abs(polynomial.compile().evaluate({x: value}) as never) as unknown as {lt(v: number): boolean};
        expect(residual.lt(1e-40)).toBe(true);
      }
      for (let index = 1; index < values.length; index += 1) {
        expect(big.larger(values[index] as never, values[index - 1] as never)).toBe(true);
      }
    }), {seed: 20261129, numRuns: 60});
  }, 60_000);

  it('agrees across instances and constructed inputs', () => {
    const shape = (result: SolveResult) => [result.kind, solutionsOf(result).length];
    for (const source of ['x^3 - 3*x + 1 =:= 0', 'x^4 - 4*x^2 + 2 =:= 0', '(x^2-2*x-1)*(x^2-3) =:= 0']) {
      const expected = shape(polynomialSolve(source));
      expect(shape(polynomialSolve(source, {}, big)), source).toEqual(expected);
      expect(shape(polynomialSolve(source, {}, fraction)), source).toEqual(expected);
      const renamed = (math as unknown as {polynomialSolve: Solver}).polynomialSolve(math.parseEquation(source.replaceAll('x', 'y')), 'y');
      expect(shape(renamed), source).toEqual(expected);
      const node = math.parseEquation(source);
      const revived = JSON.parse(JSON.stringify(node), math.reviver);
      expect(shape((math as unknown as {polynomialSolve: Solver}).polynomialSolve(revived, 'x')), source).toEqual(expected);
    }
  });
});

describe('exact-root helpers', () => {
  it('decides signs in Q(sqrt(m)) exactly', () => {
    const r = (numerator: bigint, denominator = 1n) => ({numerator, denominator});
    expect(signInQuadraticField(r(3n), r(0n), r(2n))).toBe(1);
    expect(signInQuadraticField(r(0n), r(-1n), r(2n))).toBe(-1);
    expect(signInQuadraticField(r(1n), r(1n), r(2n))).toBe(1);
    expect(signInQuadraticField(r(-1n), r(-1n), r(2n))).toBe(-1);
    expect(signInQuadraticField(r(2n), r(-1n), r(3n))).toBe(1); // 2 - sqrt(3) > 0
    expect(signInQuadraticField(r(1n), r(-1n), r(3n))).toBe(-1); // 1 - sqrt(3) < 0
    expect(signInQuadraticField(r(-2n), r(1n), r(4n))).toBe(0); // -2 + sqrt(4) = 0
  });

  it('cross-checks construction nodes in floating point only', () => {
    const value = (source: string) => crossCheckValue(math.parse(source));
    expect(value('(1 + 2) * 3 / 4 - 1')).toBeCloseTo(1.25, 15);
    expect(value('-(+2) ^ 2 + abs(-3)')).toBeCloseTo(-1, 15);
    expect(value('nthRoot(-8, 3) + nthRoot(16, 4) + sqrt(4)')).toBeCloseTo(2, 12);
    expect(value('cos(pi) + acos(1) + e - e')).toBeCloseTo(-1, 12);
    for (const unsupported of ['sqrt(-1)', 'acos(2)', 'nthRoot(-16, 4)', 'y + 1', 'sin(1)', 'x == 1', '[1]']) {
      expect(value(unsupported), unsupported).toBeNull();
    }
    expect(crossCheckPasses([-2n, 0n, 1n], Math.SQRT2)).toBe(true);
    expect(crossCheckPasses([-2n, 0n, 1n], 1.5)).toBe(false);
    expect(crossCheckPasses([-2n, 0n, 1n], Number.NaN)).toBe(false);
    expect(crossCheckPasses([3n], 1)).toBe(false);
  });

  it('rejects inputs outside its class', () => {
    expect(() => realRootCount([0n, 0n, 0n, 1n])).toThrow(RangeError); // x^3: zero discriminant
    expect(() => cubicDiscriminant([1n, 1n])).toThrow(RangeError);
    expect(sturmRealRootCount([2n, 4n, 0n, 2n])).toBe(1); // a non-primitive cubic with one real root
  });
});
