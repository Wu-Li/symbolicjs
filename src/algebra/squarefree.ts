import type {ExactRational} from '../core/exact-rational.js';
import {
  degree, derivative, evaluate, exactQuotient, gcd, integerGcd, leading, primitivePart, subtract, trim
} from './univariate.js';
import type {IntegerPolynomial, PolynomialWork} from './univariate.js';

/** One square-free factor and its multiplicity. */
export interface SquareFreeFactor {
  readonly factor: IntegerPolynomial;
  readonly multiplicity: number;
}

/**
 * Yun's square-free decomposition of a primitive integer polynomial of positive
 * degree: f = prod a_i^i with each a_i primitive, square-free and pairwise
 * coprime. Each division is exact over the integers by Gauss's lemma (every
 * divisor is primitive). A root of a_i has multiplicity i in f.
 */
export function squareFreeDecomposition(f: IntegerPolynomial, work?: PolynomialWork): readonly SquareFreeFactor[] {
  const p = primitivePart(f, work);
  if (degree(p) < 1) return Object.freeze([]);
  const factors: SquareFreeFactor[] = [];
  const df = derivative(p, work);
  const g = gcd(p, df, work);
  let c: IntegerPolynomial;
  // Yun's recurrence over Q, kept integral: c and d share the scale of p / g.
  c = exactQuotient(p, g, work);
  let d = subtract(exactQuotient(df, g, work), derivative(c, work), work);
  let multiplicity = 1;
  while (degree(c) >= 1) {
    const a = gcd(c, d, work);
    const primitive = primitivePart(a, work);
    if (degree(primitive) >= 1) factors.push(Object.freeze({factor: primitive, multiplicity}));
    c = exactQuotient(c, primitive, work);
    d = subtract(exactQuotient(d, primitive, work), derivative(c, work), work);
    multiplicity += 1;
    if (multiplicity > degree(p) + 1) break; // defensive: cannot happen for exact input
  }
  return Object.freeze(factors);
}

/** Prime factorization of |n| by bounded trial division, or null when the bound is hit. */
function factorize(n: bigint, maximumTrial: bigint, work?: PolynomialWork): [bigint, number][] | null {
  let rest = n < 0n ? -n : n;
  const primes: [bigint, number][] = [];
  for (let prime = 2n; prime * prime <= rest; prime += prime === 2n ? 1n : 2n) {
    if (prime > maximumTrial) return null;
    work?.charge(1);
    let exponent = 0;
    while (rest % prime === 0n) {
      rest /= prime;
      exponent += 1;
    }
    if (exponent > 0) primes.push([prime, exponent]);
  }
  if (rest > 1n) primes.push([rest, 1]);
  return primes;
}

/** The divisor count of a factorization: prod (e + 1). */
function divisorCount(primes: readonly [bigint, number][]): number {
  return primes.reduce((count, [, exponent]) => count * (exponent + 1), 1);
}

/** Positive divisors from a factorization, sorted ascending. */
function divisorsOf(primes: readonly [bigint, number][]): bigint[] {
  let result = [1n];
  for (const [prime, exponent] of primes) {
    const next: bigint[] = [];
    for (const value of result) {
      let power = 1n;
      for (let index = 0; index <= exponent; index += 1) {
        next.push(value * power);
        power *= prime;
      }
    }
    result = next;
  }
  return result.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

export interface RationalRoots {
  readonly roots: readonly ExactRational[];
  /** The input divided by (s x - r) for every root found. */
  readonly remaining: IntegerPolynomial;
  /**
   * Whether every candidate p/q was tested. False when trial division hit its
   * bound or the candidate set exceeded its cap: the search was skipped, and the
   * absence of further rational roots is not established.
   */
  readonly complete: boolean;
}

/** Fixed, documented trial-division bound for rational-root candidates. */
export const RATIONAL_ROOT_TRIAL_BOUND = 1_000_000n;
/** Fixed, documented cap on the rational-root candidate set (a larger set is skipped). */
export const RATIONAL_ROOT_CANDIDATE_CAP = 100_000;

/**
 * Rational roots of a square-free integer polynomial by the rational root
 * theorem: every root r/s in lowest terms has r | a_0 and s | a_n. A linear
 * factor gives its root directly. Candidates are tried smallest |r| and s first,
 * re-derived from the deflated polynomial after each root, and each root is
 * checked by exact evaluation and divided out. The candidate count is computed
 * and capped before any list is built.
 */
export function rationalRoots(
  f: IntegerPolynomial,
  work?: PolynomialWork,
  maximumTrial = RATIONAL_ROOT_TRIAL_BOUND,
  candidateCap = RATIONAL_ROOT_CANDIDATE_CAP
): RationalRoots {
  let remaining = primitivePart(f, work);
  const roots: ExactRational[] = [];
  const done = (complete: boolean) => Object.freeze({roots: Object.freeze(roots), remaining, complete});
  while (remaining.length > 1 && remaining[0] === 0n) {
    roots.push({numerator: 0n, denominator: 1n});
    remaining = trim(remaining.slice(1));
  }
  search: for (;;) {
    if (degree(remaining) < 1) return done(true);
    if (degree(remaining) === 1) {
      // s x - r: the root r/s directly, no search.
      const [a0, a1] = remaining as [bigint, bigint];
      const divisor = integerGcd(a0, a1);
      const sign = a1 < 0n ? -1n : 1n;
      roots.push({numerator: (-a0 / divisor) * sign, denominator: (a1 / divisor) * sign});
      remaining = Object.freeze([1n]);
      return done(true);
    }
    const top = factorize(leading(remaining), maximumTrial, work);
    const bottom = factorize(remaining[0]!, maximumTrial, work);
    if (!top || !bottom) return done(false);
    const count = divisorCount(top) * divisorCount(bottom) * 2;
    if (count > candidateCap) return done(false);
    work?.charge(count);
    const numerators = divisorsOf(bottom);
    const denominators = divisorsOf(top);
    for (const s of denominators) {
      for (const r of numerators) {
        if (integerGcd(r, s) !== 1n) continue;
        for (const sign of [1n, -1n]) {
          const candidate = {numerator: sign * r, denominator: s};
          if (evaluate(remaining, candidate, work).numerator === 0n) {
            roots.push(candidate);
            remaining = exactQuotient(remaining, trim([-candidate.numerator, candidate.denominator]), work);
            continue search; // re-derive candidates from the deflated polynomial
          }
        }
      }
    }
    return done(true);
  }
}
