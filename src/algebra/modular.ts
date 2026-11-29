// E2.3: factorization of polynomials over prime fields and prime selection.
// Musser's square-free splitting (von zur Gathen–Gerhard, Alg. 14.21), distinct-degree
// factorization and Cantor–Zassenhaus equal-degree splitting (1981), with a
// seeded deterministic generator (splitmix64 seeding of Marsaglia's xorshift64).
// Internal: imported only by tests until E2.4 (Hensel lifting).
import {degree as integerDegree, derivative as integerDerivative, gcd as integerGcd} from './univariate.js';
import {PolynomialWork} from './univariate.js';
import type {IntegerPolynomial} from './univariate.js';

declare const fieldBrand: unique symbol;
/** A polynomial over 𝔽ₚ: coefficients in [0, p) in ascending degree, no trailing zero. */
export type FpPolynomial = readonly bigint[] & {readonly [fieldBrand]: true};

export interface ModularFactor {
  readonly factor: FpPolynomial;
  readonly multiplicity: number;
}

export interface ModularFactorization {
  /** The leading coefficient of f (0 for the zero polynomial). */
  readonly content: bigint;
  readonly factors: readonly ModularFactor[];
}

export interface ModularOptions {
  /** Seed of the Cantor–Zassenhaus draws; the factors do not depend on it. */
  readonly seed?: bigint;
  /** Random trials per split before an invariant failure (default 200). */
  readonly maxTrials?: number;
  readonly work?: PolynomialWork;
}

export const DEFAULT_MODULAR_SEED = 0x2545f4914f6cdd1dn;
const DEFAULT_TRIALS = 200;
const MAXIMUM_MODULUS = 2n ** 32n;
const MASK = (1n << 64n) - 1n;

/** The modulus must be an odd prime below 2^32, by deterministic trial division. */
export function requireOddPrime(p: bigint): void {
  if (p < 3n || p >= MAXIMUM_MODULUS || p % 2n === 0n) {
    throw new RangeError('The modulus must be an odd prime below 2^32');
  }
  const n = Number(p);
  for (let divisor = 3; divisor * divisor <= n; divisor += 2) {
    if (n % divisor === 0) throw new RangeError('The modulus must be an odd prime below 2^32');
  }
}

const brand = (coefficients: bigint[]): FpPolynomial => {
  while (coefficients.length > 0 && coefficients[coefficients.length - 1] === 0n) coefficients.pop();
  return Object.freeze(coefficients) as unknown as FpPolynomial;
};

/** Reduces integer coefficients into [0, p) (bigint `%` keeps the sign). */
export function reduceMod(coefficients: readonly bigint[], p: bigint): FpPolynomial {
  return brand(coefficients.map((c) => ((c % p) + p) % p));
}

const deg = (f: readonly bigint[]): number => f.length - 1;
const UNLIMITED = new PolynomialWork(Number.POSITIVE_INFINITY);

export {addMod as fpAdd};
function addMod(a: FpPolynomial, b: FpPolynomial, p: bigint, work: PolynomialWork): FpPolynomial {
  work.charge(Math.max(a.length, b.length) + 1);
  const out: bigint[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) out.push(((a[i] ?? 0n) + (b[i] ?? 0n)) % p);
  return brand(out);
}

export {subMod as fpSubtract};
function subMod(a: FpPolynomial, b: FpPolynomial, p: bigint, work: PolynomialWork): FpPolynomial {
  work.charge(Math.max(a.length, b.length) + 1);
  const out: bigint[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) out.push((((a[i] ?? 0n) - (b[i] ?? 0n)) % p + p) % p);
  return brand(out);
}

export {mulMod as fpMultiply};
function mulMod(a: FpPolynomial, b: FpPolynomial, p: bigint, work: PolynomialWork): FpPolynomial {
  if (a.length === 0 || b.length === 0) return brand([]);
  work.charge(a.length * b.length);
  const out = new Array<bigint>(a.length + b.length - 1).fill(0n);
  for (let i = 0; i < a.length; i += 1) {
    for (let j = 0; j < b.length; j += 1) out[i + j] = (out[i + j]! + a[i]! * b[j]!) % p;
  }
  return brand(out);
}

function inverse(value: bigint, p: bigint): bigint {
  // Fermat: p is prime.
  let result = 1n; let base = value % p; let exponent = p - 2n;
  while (exponent > 0n) {
    if (exponent & 1n) result = (result * base) % p;
    base = (base * base) % p;
    exponent >>= 1n;
  }
  return result;
}

export {makeMonic as fpMonic};
function makeMonic(f: FpPolynomial, p: bigint, work: PolynomialWork): FpPolynomial {
  if (f.length === 0) return f;
  const lead = f[f.length - 1]!;
  if (lead === 1n) return f;
  const factor = inverse(lead, p);
  work.charge(f.length);
  return brand(f.map((c) => (c * factor) % p));
}

export {divModMod as fpDivide};
function divModMod(a: FpPolynomial, b: FpPolynomial, p: bigint, work: PolynomialWork): {quotient: FpPolynomial; remainder: FpPolynomial} {
  if (b.length === 0) throw new RangeError('Division by the zero polynomial');
  const remainder = [...a];
  const quotient = new Array<bigint>(Math.max(0, a.length - b.length + 1)).fill(0n);
  const leadInverse = inverse(b[b.length - 1]!, p);
  work.charge((Math.max(0, a.length - b.length + 1) + 1) * b.length);
  for (let shift = a.length - b.length; shift >= 0; shift -= 1) {
    const factor = (remainder[shift + b.length - 1]! * leadInverse) % p;
    if (factor === 0n) continue;
    quotient[shift] = factor;
    for (let i = 0; i < b.length; i += 1) {
      remainder[shift + i] = (((remainder[shift + i]! - factor * b[i]!) % p) + p) % p;
    }
  }
  return {quotient: brand(quotient), remainder: brand(remainder)};
}

function gcdMod(a: FpPolynomial, b: FpPolynomial, p: bigint, work: PolynomialWork): FpPolynomial {
  let x = a; let y = b;
  while (y.length > 0) {
    [x, y] = [y, divModMod(x, y, p, work).remainder];
  }
  return makeMonic(x, p, work);
}

/** s·a + t·b = g over 𝔽ₚ, with g the monic gcd (Bézout cofactors). */
export function fpExtendedGcd(
  a: FpPolynomial, b: FpPolynomial, p: bigint, work: PolynomialWork = UNLIMITED
): {readonly g: FpPolynomial; readonly s: FpPolynomial; readonly t: FpPolynomial} {
  requireOddPrime(p);
  let r0 = a; let r1 = b;
  let s0: FpPolynomial = brand([1n]); let s1: FpPolynomial = brand([]);
  let t0: FpPolynomial = brand([]); let t1: FpPolynomial = brand([1n]);
  while (r1.length > 0) {
    const {quotient, remainder} = divModMod(r0, r1, p, work);
    [r0, r1] = [r1, remainder];
    [s0, s1] = [s1, subMod(s0, mulMod(quotient, s1, p, work), p, work)];
    [t0, t1] = [t1, subMod(t0, mulMod(quotient, t1, p, work), p, work)];
  }
  if (r0.length === 0) return Object.freeze({g: r0, s: s0, t: t0});
  const scale = brand([inverse(r0[r0.length - 1]!, p)]);
  return Object.freeze({
    g: makeMonic(r0, p, work),
    s: mulMod(s0, scale, p, work),
    t: mulMod(t0, scale, p, work)
  });
}

function derivativeMod(f: FpPolynomial, p: bigint, work: PolynomialWork): FpPolynomial {
  work.charge(f.length);
  return brand(f.slice(1).map((c, i) => (c * BigInt(i + 1)) % p));
}

/** base^exponent mod modulus, by square and multiply. */
function powMod(base: FpPolynomial, exponent: bigint, modulus: FpPolynomial, p: bigint, work: PolynomialWork): FpPolynomial {
  let result: FpPolynomial = brand([1n]);
  let square = divModMod(base, modulus, p, work).remainder;
  let e = exponent;
  while (e > 0n) {
    if (e & 1n) result = divModMod(mulMod(result, square, p, work), modulus, p, work).remainder;
    e >>= 1n;
    if (e > 0n) square = divModMod(mulMod(square, square, p, work), modulus, p, work).remainder;
  }
  return divModMod(result, modulus, p, work).remainder;
}

/** splitmix64 seeding, then xorshift64: deterministic, and never in the zero state. */
class RandomSource {
  #state: bigint;
  constructor(seed: bigint) {
    let z = (seed + 0x9e3779b97f4a7c15n) & MASK;
    z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK;
    z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK;
    z = z ^ (z >> 31n);
    this.#state = z === 0n ? 0x9e3779b97f4a7c15n : z;
  }
  next(): bigint {
    let x = this.#state;
    x ^= (x << 13n) & MASK;
    x ^= x >> 7n;
    x ^= (x << 17n) & MASK;
    this.#state = x;
    return x;
  }
}

function pthRoot(f: FpPolynomial, p: bigint): FpPolynomial {
  // f = g(x^p) over 𝔽ₚ equals h(x)^p with h's coefficients those of g (a^p = a).
  const step = Number(p);
  const out: bigint[] = [];
  for (let i = 0; i < f.length; i += step) out.push(f[i]!);
  return brand(out);
}

const X = brand([0n, 1n]);

/** Musser's square-free splitting over 𝔽ₚ of a monic polynomial. */
function squareFreeSplit(f: FpPolynomial, p: bigint, work: PolynomialWork): ModularFactor[] {
  const out: ModularFactor[] = [];
  if (deg(f) < 1) return out;
  let c = gcdMod(f, derivativeMod(f, p, work), p, work);
  let w = divModMod(f, c, p, work).quotient;
  let i = 1;
  while (deg(w) > 0) {
    const y = gcdMod(w, c, p, work);
    const z = divModMod(w, y, p, work).quotient;
    if (deg(z) > 0) out.push({factor: makeMonic(z, p, work), multiplicity: i});
    w = y;
    c = divModMod(c, y, p, work).quotient;
    i += 1;
  }
  if (deg(c) > 0) {
    // c is a p-th power.
    for (const part of squareFreeSplit(makeMonic(pthRoot(c, p), p, work), p, work)) {
      out.push({factor: part.factor, multiplicity: part.multiplicity * Number(p)});
    }
  }
  return out;
}

/** Distinct-degree factorization: [degree d, product of the degree-d irreducible factors]. */
function distinctDegree(h0: FpPolynomial, p: bigint, work: PolynomialWork): [number, FpPolynomial][] {
  const out: [number, FpPolynomial][] = [];
  let h = h0;
  let t: FpPolynomial = X;
  let d = 0;
  while (2 * (d + 1) <= deg(h)) {
    d += 1;
    t = powMod(t, p, h, p, work);
    const g = gcdMod(h, subMod(t, X, p, work), p, work);
    if (deg(g) > 0) {
      out.push([d, g]);
      h = divModMod(h, g, p, work).quotient;
      t = divModMod(t, h, p, work).remainder;
    }
  }
  if (deg(h) > 0) out.push([deg(h), h]);
  return out;
}

function equalDegree(
  g: FpPolynomial, d: number, p: bigint, rng: RandomSource, maxTrials: number, work: PolynomialWork
): FpPolynomial[] {
  if (deg(g) === d) return [g];
  const exponent = (p ** BigInt(d) - 1n) / 2n;
  for (let trial = 0; trial < maxTrials; trial += 1) {
    const draws: bigint[] = [];
    for (let i = 0; i < deg(g); i += 1) draws.push(rng.next() % p);
    const a = brand(draws);
    if (a.length === 0) continue;
    let u = gcdMod(g, a, p, work);
    if (deg(u) === 0) {
      const b = powMod(a, exponent, g, p, work);
      u = gcdMod(g, subMod(b, brand([1n]), p, work), p, work);
    }
    if (deg(u) > 0 && deg(u) < deg(g)) {
      const cofactor = divModMod(g, u, p, work).quotient;
      const [first, second] = deg(u) <= deg(cofactor) ? [u, cofactor] : [cofactor, u];
      return [
        ...equalDegree(makeMonic(first, p, work), d, p, rng, maxTrials, work),
        ...equalDegree(makeMonic(second, p, work), d, p, rng, maxTrials, work)
      ];
    }
  }
  throw new RangeError('Equal-degree splitting failed to split within its trial limit');
}

function compareFactors(a: ModularFactor, b: ModularFactor): number {
  if (deg(a.factor) !== deg(b.factor)) return deg(a.factor) - deg(b.factor);
  for (let i = deg(a.factor); i >= 0; i -= 1) {
    if (a.factor[i]! !== b.factor[i]!) return a.factor[i]! < b.factor[i]! ? -1 : 1;
  }
  return 0;
}

/** The monic irreducible factorization of f over 𝔽ₚ (see the E2.3 chapter). */
export function factorModP(f: readonly bigint[], p: bigint, options: ModularOptions = {}): ModularFactorization {
  requireOddPrime(p);
  const work = options.work ?? UNLIMITED;
  const reduced = reduceMod(f, p);
  if (reduced.length === 0) return Object.freeze({content: 0n, factors: Object.freeze([])});
  const content = reduced[reduced.length - 1]!;
  const rng = new RandomSource(options.seed ?? DEFAULT_MODULAR_SEED);
  const maxTrials = options.maxTrials ?? DEFAULT_TRIALS;
  const monic = makeMonic(reduced, p, work);
  const parts = squareFreeSplit(monic, p, work).sort((a, b) => a.multiplicity - b.multiplicity);
  const factors: ModularFactor[] = [];
  for (const part of parts) {
    for (const [d, product] of distinctDegree(part.factor, p, work)) {
      for (const irreducible of equalDegree(product, d, p, rng, maxTrials, work)) {
        factors.push({factor: irreducible, multiplicity: part.multiplicity});
      }
    }
  }
  factors.sort(compareFactors);
  for (let i = 1; i < factors.length; i += 1) {
    if (compareFactors(factors[i - 1]!, factors[i]!) === 0) {
      throw new RangeError('A square-free split produced a repeated irreducible factor');
    }
  }
  return Object.freeze({content, factors: Object.freeze(factors.map((entry) => Object.freeze(entry)))});
}

/** The first odd primes, by trial division (the bad-prime list is far shorter). */
const PRIME_LIST_LENGTH = 10_000;
function* oddPrimes(): Generator<bigint, void, undefined> {
  let found = 0;
  for (let candidate = 3; found < PRIME_LIST_LENGTH; candidate += 2) {
    let prime = true;
    for (let divisor = 3; divisor * divisor <= candidate; divisor += 2) {
      if (candidate % divisor === 0) { prime = false; break; }
    }
    if (prime) { found += 1; yield BigInt(candidate); }
  }
}

function checkSelectable(f: IntegerPolynomial, work: PolynomialWork): void {
  if (integerDegree(f) < 1) throw new RangeError('Prime selection needs a polynomial of positive degree');
  const content = f.reduce((total, c) => { let a = total < 0n ? -total : total; let b = c < 0n ? -c : c; while (b !== 0n) [a, b] = [b, a % b]; return a; }, 0n);
  if (content !== 1n) throw new RangeError('Prime selection needs a primitive polynomial');
  if (integerDegree(integerGcd(f, integerDerivative(f, work), work)) !== 0) {
    throw new RangeError('Prime selection needs a square-free polynomial');
  }
}

/**
 * Up to `count` smallest odd primes that do not divide the leading coefficient and keep
 * f mod p square-free, searched among the first 10,000 odd primes. Fewer than `count` is
 * allowed (the caller decides what that means). f must be primitive, square-free over ℚ
 * and of degree ≥ 1.
 */
export function goodPrimes(f: IntegerPolynomial, count: number, work: PolynomialWork = UNLIMITED): readonly bigint[] {
  checkSelectable(f, work);
  const lead = f[f.length - 1]!;
  const selected: bigint[] = [];
  for (const p of oddPrimes()) {
    if (selected.length >= count) break;
    if (lead % p === 0n) continue;
    const reduced = reduceMod(f, p);
    if (deg(gcdMod(reduced, derivativeMod(reduced, p, work), p, work)) === 0) selected.push(p);
  }
  return Object.freeze(selected);
}

/** Exactly `count` such primes, or a `RangeError` when the search list holds fewer. */
export function selectPrimes(f: IntegerPolynomial, count: number, work: PolynomialWork = UNLIMITED): readonly bigint[] {
  const selected = goodPrimes(f, count, work);
  if (selected.length < count) throw new RangeError('Fewer good primes than requested were found');
  return selected;
}
