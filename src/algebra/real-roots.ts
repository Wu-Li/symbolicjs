// E2.7a: certified real-root isolation, exact counting and refinement for
// integer polynomials, by Sturm's theorem (Sturm 1829; Basu–Pollack–Roy,
// Algorithms in Real Algebraic Geometry, Thm 2.50). Every interval is certified
// by an exact count or an exact sign change; nothing here uses floating point.
import type {ExactRational} from '../core/exact-rational.js';
import {sturmChain, sturmVariations} from './root-count.js';
import {squareFreeDecomposition} from './squarefree.js';
import {degree, evaluate, multiply, primitivePart} from './univariate.js';
import type {IntegerPolynomial, PolynomialWork} from './univariate.js';

/**
 * A certified isolating interval of one distinct real root.
 *
 * - `exact: true`: `lower === upper` is the root, and f(root) = 0 was checked.
 * - `exact: false`: `lower < upper`, the root is the only root of f in the closed
 *   interval, and f(lower) and f(upper) are nonzero with opposite signs. It does
 *   not say the root is irrational, only that exactness was not established.
 * `multiplicity` is the root's multiplicity in the input polynomial.
 */
export interface RealRootInterval {
  readonly lower: ExactRational;
  readonly upper: ExactRational;
  readonly exact: boolean;
  readonly multiplicity: number;
}

const rational = (numerator: bigint, denominator = 1n): ExactRational =>
  Object.freeze({numerator, denominator});

const compare = (a: ExactRational, b: ExactRational): number => {
  const difference = a.numerator * b.denominator - b.numerator * a.denominator;
  return difference < 0n ? -1 : difference > 0n ? 1 : 0;
};

const midpoint = (a: ExactRational, b: ExactRational): ExactRational => {
  const numerator = a.numerator * b.denominator + b.numerator * a.denominator;
  const denominator = 2n * a.denominator * b.denominator;
  let x = numerator < 0n ? -numerator : numerator;
  let y = denominator;
  while (y !== 0n) [x, y] = [y, x % y];
  return rational(numerator / x, denominator / x);
};

const signOf = (value: bigint): number => (value > 0n ? 1 : value < 0n ? -1 : 0);

function requirePolynomial(f: IntegerPolynomial): void {
  if (degree(f) < 1) throw new RangeError('Real-root isolation needs a polynomial of positive degree');
}

/** The primitive radical (product of the square-free factors) and the factors. */
function radicalOf(f: IntegerPolynomial, work?: PolynomialWork) {
  requirePolynomial(f);
  const factors = squareFreeDecomposition(f, work);
  const radical = factors.reduce<IntegerPolynomial>((product, entry) => multiply(product, entry.factor, work), Object.freeze([1n]));
  return {factors, radical: primitivePart(radical, work)};
}

function preparedChain(radical: IntegerPolynomial, work?: PolynomialWork): readonly IntegerPolynomial[] {
  const chain = sturmChain(radical, work);
  if (degree(chain[chain.length - 1]!) !== 0) {
    throw new RangeError('The Sturm chain of a square-free polynomial must end in a constant');
  }
  return chain;
}

/** Signs of every chain element at a rational point (exact). */
function chainSigns(chain: readonly IntegerPolynomial[], at: ExactRational, work?: PolynomialWork): number[] {
  return chain.map((p) => signOf(evaluate(p, at, work).numerator));
}

/**
 * A power of two B with every real root of the primitive radical strictly inside
 * (−B, B): a Fujiwara bound, 2·max |a_(n−i)/a_n|^(1/i), tested exactly.
 */
function rootBound(radical: IntegerPolynomial): bigint {
  const n = radical.length - 1;
  const lead = radical[n]! < 0n ? -radical[n]! : radical[n]!;
  let half = 1n;
  const exceeds = (h: bigint) => {
    for (let i = 1; i <= n; i += 1) {
      const coefficient = radical[n - i]! < 0n ? -radical[n - i]! : radical[n - i]!;
      if (h ** BigInt(i) * lead <= coefficient) return false;
    }
    return true;
  };
  while (!exceeds(half)) half *= 2n;
  return 2n * half;
}

/** Distinct real roots of f in (lower, upper], for rational lower < upper. */
export function countRealRootsIn(
  f: IntegerPolynomial, lower: ExactRational, upper: ExactRational, work?: PolynomialWork
): number {
  if (compare(lower, upper) >= 0) throw new RangeError('The interval (lower, upper] needs lower < upper');
  const chain = preparedChain(radicalOf(f, work).radical, work);
  return sturmVariations(chainSigns(chain, lower, work)) - sturmVariations(chainSigns(chain, upper, work));
}

/**
 * Disjoint certified intervals, ascending, one per distinct real root of f, with
 * multiplicities. Throws `PolynomialWorkExceeded` when the budget runs out; no
 * partial list is returned, and `RangeError` for a constant or zero polynomial.
 */
export function isolateRealRoots(f: IntegerPolynomial, work?: PolynomialWork): readonly RealRootInterval[] {
  const {factors, radical} = radicalOf(f, work);
  const chain = preparedChain(radical, work);
  const bound = rootBound(radical);
  const roots: RealRootInterval[] = [];

  const multiplicityIn = (lower: ExactRational, upper: ExactRational): number => {
    if (factors.length === 1) return factors[0]!.multiplicity;
    for (const {factor, multiplicity} of factors) {
      const atLower = signOf(evaluate(factor, lower, work).numerator);
      const atUpper = signOf(evaluate(factor, upper, work).numerator);
      if (atLower === 0 || atUpper === 0 || atLower !== atUpper) return multiplicity;
    }
    throw new RangeError('No square-free factor vanishes on a certified root interval');
  };

  /** Emit the root in (a, b] (one root, V values known) in the documented form. */
  const emit = (a: ExactRational, b: ExactRational, va: number, vb: number, signs: {a: number[]; b: number[]}) => {
    let lower = a; let upper = b; let lowerSigns = signs.a; let upperSigns = signs.b;
    let vLower = va; let vUpper = vb;
    for (;;) {
      if (upperSigns[0] === 0) {
        roots.push(Object.freeze({lower: upper, upper, exact: true, multiplicity: multiplicityIn(upper, upper)}));
        return;
      }
      if (lowerSigns[0] !== 0) {
        roots.push(Object.freeze({lower, upper, exact: false, multiplicity: multiplicityIn(lower, upper)}));
        return;
      }
      // The lower end is a root of another interval: move it off by bisection.
      const m = midpoint(lower, upper);
      const middleSigns = chainSigns(chain, m, work);
      const vm = sturmVariations(middleSigns);
      if (vm - vUpper === 1) { lower = m; lowerSigns = middleSigns; vLower = vm; }
      else { upper = m; upperSigns = middleSigns; vUpper = vm; }
    }
  };
  const start = rational(-bound);
  const end = rational(bound);
  const startSigns = chainSigns(chain, start, work);
  const endSigns = chainSigns(chain, end, work);
  const stack = [{a: start, b: end, sa: startSigns, sb: endSigns, va: sturmVariations(startSigns), vb: sturmVariations(endSigns)}];
  while (stack.length > 0) {
    const {a, b, sa, sb, va, vb} = stack.pop()!;
    const count = va - vb;
    if (count <= 0) continue;
    if (count === 1) { emit(a, b, va, vb, {a: sa, b: sb}); continue; }
    const m = midpoint(a, b);
    const sm = chainSigns(chain, m, work);
    const vm = sturmVariations(sm);
    // Right half first so the left half is processed (and emitted) first.
    stack.push({a: m, b, sa: sm, sb, va: vm, vb});
    stack.push({a, b: m, sa, sb: sm, va, vb: vm});
  }
  return Object.freeze(roots.sort((x, y) => compare(x.upper, y.upper)));
}

/**
 * Bisects a certified interval of f on the sign of the radical until its width is
 * at most `width`. A root met exactly at a bisection point collapses the result
 * to the exact point. Throws `RangeError` when the interval does not contain
 * exactly one distinct real root of f in (lower, upper] or the width is not
 * positive; a refinement never leaves the certified form.
 */
export function refineRootInterval(
  f: IntegerPolynomial, interval: RealRootInterval, width: ExactRational, work?: PolynomialWork
): RealRootInterval {
  if (compare(width, rational(0n)) <= 0) throw new RangeError('The refinement width must be positive');
  if (interval.exact) return interval;
  const {radical} = radicalOf(f, work);
  if (countRealRootsIn(f, interval.lower, interval.upper, work) !== 1) {
    throw new RangeError('The interval does not isolate exactly one root of the polynomial');
  }
  const sign = (at: ExactRational) => signOf(evaluate(radical, at, work).numerator);
  let lower = interval.lower; let upper = interval.upper;
  const done = (exactAt?: ExactRational): RealRootInterval => Object.freeze(exactAt
    ? {lower: exactAt, upper: exactAt, exact: true, multiplicity: interval.multiplicity}
    : {lower, upper, exact: false, multiplicity: interval.multiplicity});
  // Normalize to the documented form: the root is strictly inside, endpoints are not roots.
  while (sign(upper) === 0 || sign(lower) === 0) {
    if (sign(upper) === 0) return done(upper);
    const m = midpoint(lower, upper);
    if (countRealRootsIn(f, m, upper, work) === 1) lower = m; else upper = m;
  }
  const lowerSign = sign(lower);
  for (;;) {
    const span = rational(upper.numerator * lower.denominator - lower.numerator * upper.denominator,
      upper.denominator * lower.denominator);
    if (compare(span, width) <= 0) return done();
    const m = midpoint(lower, upper);
    const middleSign = sign(m);
    if (middleSign === 0) return done(m);
    if (middleSign === lowerSign) lower = m; else upper = m;
  }
}
