// E2.4a: irreducible factorization of integer polynomials over the rationals.
// Yun decomposition, factorization modulo good primes (E2.3), quadratic-free Hensel
// lifting of a balanced product tree (Zassenhaus 1969; Abbott/Collins organization) and
// Zassenhaus recombination, pruned by the intersection of the modular degree sets.
// Internal: imported only by tests until E2.4b integrates it into the solver.
import {
  DEFAULT_MODULAR_SEED, factorModP, fpDivide, fpExtendedGcd, fpMultiply, fpSubtract, goodPrimes, reduceMod
} from './modular.js';
import type {FpPolynomial} from './modular.js';
import {squareFreeDecomposition} from './squarefree.js';
import {
  content as integerContent, DEFAULT_POLYNOMIAL_WORK, degree, leading, mignotteBound, multiply, primitivePart,
  PolynomialWork, PolynomialWorkExceeded, scale, subtract, trim
} from './univariate.js';
import type {IntegerPolynomial} from './univariate.js';

export type FactorRationalLimit = 'factor-primes' | 'factor-combinations' | 'hensel-steps' | 'polynomial-work';

export interface RationalFactor {
  readonly factor: IntegerPolynomial;
  readonly multiplicity: number;
}

export type RationalFactorization =
  | {readonly kind: 'factored'; readonly content: bigint; readonly factors: readonly RationalFactor[]}
  | {readonly kind: 'limit'; readonly limit: FactorRationalLimit};

/** Test-only hooks (never part of a public contract). */
export interface FactorRationalHooks {
  /** Reorders the modular factors of the chosen prime before lifting. */
  readonly permuteModularFactors?: (factors: readonly FpPolynomial[]) => readonly FpPolynomial[];
  /** Uses this prime (one of the tried good primes) instead of the fewest-factors prime. */
  readonly forcePrime?: bigint;
}

export interface FactorRationalOptions {
  readonly factorPrimes?: number;
  readonly factorCombinations?: number;
  readonly henselSteps?: number;
  readonly work?: PolynomialWork;
  readonly seed?: bigint;
  readonly hooks?: FactorRationalHooks;
  /**
   * Counters shared across calls (a solve with several cofactors). The allowances are what
   * is still left; the call adds what it used, also when it ends in a limit.
   */
  readonly usage?: {combinations: number; hensel: number};
}

export const DEFAULT_FACTOR_PRIMES = 8;
export const DEFAULT_FACTOR_COMBINATIONS = 4096;
export const DEFAULT_HENSEL_STEPS = 10_000;

class FactorLimit extends Error {
  constructor(readonly limit: FactorRationalLimit) { super(`Factorization limit: ${limit}`); }
}

const count = (value: number | undefined, fallback: number, label: string): number => {
  const chosen = value ?? fallback;
  if (!Number.isSafeInteger(chosen) || chosen < 0) throw new RangeError(`${label} must be a nonnegative integer`);
  return chosen;
};

const abs = (value: bigint): bigint => (value < 0n ? -value : value);

function powModInteger(base: bigint, exponent: bigint, modulus: bigint): bigint {
  let result = 1n;
  let square = ((base % modulus) + modulus) % modulus;
  for (let e = exponent; e > 0n; e >>= 1n) {
    if (e & 1n) result = (result * square) % modulus;
    square = (square * square) % modulus;
  }
  return result;
}

/** Coefficients reduced into [0, modulus). */
const reduceInteger = (f: readonly bigint[], modulus: bigint, work: PolynomialWork): IntegerPolynomial => {
  work.charge(f.length + 1);
  return trim(f.map((c) => ((c % modulus) + modulus) % modulus));
};

/** Coefficients reduced into (−modulus/2, modulus/2]. */
const symmetricReduce = (f: readonly bigint[], modulus: bigint, work: PolynomialWork): IntegerPolynomial => {
  work.charge(f.length + 1);
  const half = modulus / 2n;
  return trim(f.map((c) => {
    const r = ((c % modulus) + modulus) % modulus;
    return r > half ? r - modulus : r;
  }));
};

const asInteger = (f: FpPolynomial): IntegerPolynomial => f as unknown as IntegerPolynomial;

interface Counter {used: number; readonly maximum: number}

/**
 * Lifts the monic factors `hs` (coprime in pairs over 𝔽ₚ, target ≡ l·∏hs mod p) to monic
 * factors modulo p^k through a balanced tree. Children lift the parent's lifted value, l = 1.
 */
function liftTree(
  target: IntegerPolynomial, l: bigint, hs: readonly FpPolynomial[], p: bigint, k: number, work: PolynomialWork
): IntegerPolynomial[] {
  if (hs.length === 1) return [target];
  const middle = hs.length >> 1;
  const left = hs.slice(0, middle);
  const right = hs.slice(middle);
  const product = (parts: readonly FpPolynomial[]): FpPolynomial =>
    parts.reduce((total, part) => fpMultiply(total, part, p, work), reduceMod([1n], p));
  const u0 = product(left);
  const v0 = product(right);
  const {g, t} = fpExtendedGcd(u0, v0, p, work);
  if (g.length !== 1 || g[0] !== 1n) throw new RangeError('Modular factors are not coprime');
  const inverse = powModInteger(l, p - 2n, p);
  let u: IntegerPolynomial = asInteger(u0);
  let v: IntegerPolynomial = asInteger(v0);
  let power = p;
  for (let j = 1; j < k; j += 1) {
    const difference = subtract(target, scale(multiply(u, v, work), l, work), work);
    const quotient = difference.map((c) => {
      if (c % power !== 0n) throw new RangeError('Hensel invariant failed: inexact error term');
      return c / power;
    });
    const e = fpMultiply(reduceMod(quotient, p), reduceMod([inverse], p), p, work);
    const a = fpDivide(fpMultiply(e, t, p, work), u0, p, work).remainder;
    const {quotient: b, remainder} = fpDivide(fpSubtract(e, fpMultiply(v0, a, p, work), p, work), u0, p, work);
    if (remainder.length !== 0 || a.length > u0.length - 1 || b.length > v0.length - 1) {
      throw new RangeError('Hensel invariant failed: cofactor degrees');
    }
    u = trim(addScaled(u, a, power));
    v = trim(addScaled(v, b, power));
    power *= p;
  }
  return [...liftTree(u, 1n, left, p, k, work), ...liftTree(v, 1n, right, p, k, work)];
}

function addScaled(f: IntegerPolynomial, g: readonly bigint[], factor: bigint): bigint[] {
  const out = [...f];
  while (out.length < g.length) out.push(0n);
  g.forEach((c, i) => { out[i]! += c * factor; });
  return out;
}

/** The quotient f/G when exact and every coefficient is within `bound`, else null. */
function tryExactDivide(f: IntegerPolynomial, g: IntegerPolynomial, bound: bigint, work: PolynomialWork): IntegerPolynomial | null {
  if (f.length < g.length) return null;
  const remainder = [...f];
  const quotient = new Array<bigint>(f.length - g.length + 1).fill(0n);
  const lc = leading(g);
  for (let shift = f.length - g.length; shift >= 0; shift -= 1) {
    work.charge(g.length);
    const top = remainder[shift + g.length - 1]!;
    if (top % lc !== 0n) return null;
    const c = top / lc;
    if (abs(c) > bound) return null;
    quotient[shift] = c;
    for (let i = 0; i < g.length; i += 1) remainder[shift + i]! -= c * g[i]!;
  }
  return trim(remainder).length === 0 ? trim(quotient) : null;
}

function subsetSums(degrees: readonly number[], total: number): boolean[] {
  const sums = new Array<boolean>(total + 1).fill(false);
  sums[0] = true;
  for (const d of degrees) {
    for (let s = total; s >= d; s -= 1) if (sums[s - d]) sums[s] = true;
  }
  return sums;
}

/** The least k with p^k > 2·|lc(g)|·B, B the Mignotte bound of g, and that modulus. */
export function liftExponent(g: IntegerPolynomial, p: bigint, work: PolynomialWork): {k: number; modulus: bigint} {
  const threshold = 2n * abs(leading(g)) * mignotteBound(g, work);
  let k = 1;
  let modulus = p;
  while (modulus <= threshold) { modulus *= p; k += 1; }
  return {k, modulus};
}

/**
 * The monic factors modulo p^k with lc(g)·∏ ≡ g (mod p^k) and each ≡ its modular factor
 * (mod p), through a balanced tree. A tree that does not multiply back is a `RangeError`.
 */
export function henselLift(
  g: IntegerPolynomial, modular: readonly FpPolynomial[], p: bigint, k: number, work: PolynomialWork
): IntegerPolynomial[] {
  const lc = leading(g);
  const modulus = p ** BigInt(k);
  const lifted = liftTree(g, lc, modular, p, k, work);
  const product = lifted.reduce((total, h) => reduceInteger(multiply(total, h, work), modulus, work), Object.freeze([1n]));
  const check = symmetricReduce(subtract(scale(product, lc, work), g, work), modulus, work);
  if (check.length !== 0 || lifted.some((h, i) => degree(h) !== degree(modular[i] as unknown as IntegerPolynomial))) {
    throw new RangeError('Hensel invariant failed: lifted tree does not multiply back');
  }
  return lifted;
}

interface Context {
  readonly options: {factorPrimes: number; factorCombinations: number; seed: bigint; hooks: FactorRationalHooks};
  readonly work: PolynomialWork;
  readonly hensel: Counter;
  readonly combinations: Counter;
}

/** The irreducible factors over ℚ of a primitive square-free g of positive degree. */
function factorSquareFree(g: IntegerPolynomial, context: Context): IntegerPolynomial[] {
  const n = degree(g);
  if (n === 1) return [g];
  const {work} = context;
  const {factorPrimes, seed, hooks} = context.options;
  const primes = factorPrimes === 0 ? [] : goodPrimes(g, factorPrimes, work);
  if (primes.length === 0) throw new FactorLimit('factor-primes');

  let degreeSet = new Array<boolean>(n + 1).fill(true);
  let best: {p: bigint; factors: FpPolynomial[]} | undefined;
  const tried = new Map<bigint, FpPolynomial[]>();
  for (const p of primes) {
    const {factors} = factorModP(g, p, {seed, work});
    if (factors.some((entry) => entry.multiplicity !== 1)) throw new RangeError('A good prime gave a repeated modular factor');
    const monic = factors.map((entry) => entry.factor);
    if (monic.reduce((sum, h) => sum + h.length - 1, 0) !== n) throw new RangeError('Modular factor degrees do not add up');
    if (monic.length === 1) return [g];
    tried.set(p, monic);
    const sums = subsetSums(monic.map((h) => h.length - 1), n);
    degreeSet = degreeSet.map((member, s) => member && sums[s]!);
    if (best === undefined || monic.length < best.factors.length) best = {p, factors: monic};
  }
  if (degreeSet.every((member, s) => member === (s === 0 || s === n))) return [g];

  let chosen = best!;
  if (hooks.forcePrime !== undefined) {
    const forced = tried.get(hooks.forcePrime);
    if (forced === undefined) throw new RangeError('forcePrime must be one of the tried primes');
    chosen = {p: hooks.forcePrime, factors: forced};
  }
  const p = chosen.p;
  const modular = hooks.permuteModularFactors === undefined ? chosen.factors : [...hooks.permuteModularFactors(chosen.factors)];
  if (modular.length !== chosen.factors.length) throw new RangeError('permuteModularFactors changed the factor count');
  const r = modular.length;

  // Hensel lifting to M = p^k > 2·|lc|·B.
  const lc = leading(g);
  const bound = mignotteBound(g, work);
  const {k, modulus} = liftExponent(g, p, work);
  const steps = (r - 1) * (k - 1);
  if (steps > context.hensel.maximum - context.hensel.used) throw new FactorLimit('hensel-steps');
  context.hensel.used += steps;
  const lifted = henselLift(g, modular, p, k, work);

  // Zassenhaus recombination.
  const factors: IntegerPolynomial[] = [];
  let rest: IntegerPolynomial = g;
  let remaining = lifted.map((_, index) => index);
  const failed = new Set<string>();
  let size = 1;
  search: while (2 * size <= remaining.length) {
    const top = remaining.length;
    const lastFirst = 2 * size === top ? 0 : top - size;
    const picks: number[] = [];
    const visit = (start: number, left: number): boolean => {
      if (left === 0) return tryCandidate(picks);
      for (let i = start; i <= top - left; i += 1) {
        if (picks.length === 0 && i > lastFirst) break;
        picks.push(i);
        const accepted = visit(i + 1, left - 1);
        picks.pop();
        if (accepted) return true;
      }
      return false;
    };
    const tryCandidate = (positions: readonly number[]): boolean => {
      const members = positions.map((position) => remaining[position]!);
      const key = members.join(',');
      if (failed.has(key)) return false;
      if (!degreeSet[members.reduce((sum, member) => sum + degree(lifted[member]!), 0)]) return false;
      if (context.combinations.used >= context.combinations.maximum) throw new FactorLimit('factor-combinations');
      context.combinations.used += 1;
      const lcRest = leading(rest);
      let product: IntegerPolynomial = Object.freeze([lcRest]);
      for (const member of members) product = reduceInteger(multiply(product, lifted[member]!, work), modulus, work);
      const candidate = primitivePart(symmetricReduce(product, modulus, work), work);
      if (rest[0] !== 0n) {
        const c0 = candidate[0]!;
        if (c0 === 0n || rest[0]! % c0 !== 0n) { failed.add(key); return false; }
      }
      const quotient = tryExactDivide(rest, candidate, bound, work);
      if (quotient === null) { failed.add(key); return false; }
      factors.push(candidate);
      rest = quotient;
      const taken = new Set(members);
      remaining = remaining.filter((member) => !taken.has(member));
      return true;
    };
    if (visit(0, size)) continue search;
    size += 1;
  }
  if (degree(rest) < 1) throw new RangeError('Recombination consumed the whole polynomial');
  factors.push(rest);
  return factors;
}

function compareFactors(a: RationalFactor, b: RationalFactor): number {
  if (degree(a.factor) !== degree(b.factor)) return degree(a.factor) - degree(b.factor);
  for (let i = degree(a.factor); i >= 0; i -= 1) {
    if (a.factor[i]! !== b.factor[i]!) return a.factor[i]! < b.factor[i]! ? -1 : 1;
  }
  return 0;
}

/**
 * The irreducible factorization over ℚ of a nonzero integer polynomial: content (signed
 * like the leading coefficient) times distinct primitive irreducible factors with positive
 * leading coefficient and their multiplicities. Returns a `limit` result, never a partial
 * factorization, when a count or the work budget runs out.
 */
export function factorRational(f: IntegerPolynomial, options: FactorRationalOptions = {}): RationalFactorization {
  const trimmed = trim(f);
  if (trimmed.length === 0) throw new RangeError('The zero polynomial has no factorization');
  const context: Context = {
    options: {
      factorPrimes: count(options.factorPrimes, DEFAULT_FACTOR_PRIMES, 'factorPrimes'),
      factorCombinations: count(options.factorCombinations, DEFAULT_FACTOR_COMBINATIONS, 'factorCombinations'),
      seed: options.seed ?? DEFAULT_MODULAR_SEED,
      hooks: options.hooks ?? {}
    },
    work: options.work ?? new PolynomialWork(DEFAULT_POLYNOMIAL_WORK),
    hensel: {used: options.usage?.hensel ?? 0, maximum: count(options.henselSteps, DEFAULT_HENSEL_STEPS, 'henselSteps')},
    combinations: {used: options.usage?.combinations ?? 0, maximum: count(options.factorCombinations, DEFAULT_FACTOR_COMBINATIONS, 'factorCombinations')}
  };
  try {
    const constant = integerContent(trimmed, context.work);
    const primitive = primitivePart(trimmed, context.work);
    const collected: RationalFactor[] = [];
    for (const part of squareFreeDecomposition(primitive, context.work)) {
      for (const factor of factorSquareFree(part.factor, context)) {
        collected.push(Object.freeze({factor, multiplicity: part.multiplicity}));
      }
    }
    collected.sort(compareFactors);
    for (let i = 1; i < collected.length; i += 1) {
      if (compareFactors(collected[i - 1]!, collected[i]!) === 0) throw new RangeError('Coprime square-free parts share a factor');
    }
    return Object.freeze({kind: 'factored', content: constant, factors: Object.freeze(collected)});
  } catch (error) {
    if (error instanceof FactorLimit) return Object.freeze({kind: 'limit', limit: error.limit});
    if (error instanceof PolynomialWorkExceeded) return Object.freeze({kind: 'limit', limit: 'polynomial-work'});
    throw error;
  } finally {
    if (options.usage) {
      options.usage.combinations = context.combinations.used;
      options.usage.hensel = context.hensel.used;
    }
  }
}
