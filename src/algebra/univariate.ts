import type {MathNode} from 'mathjs';
import {exactIntegerSource, exactRationalValue} from '../core/exact-rational.js';

export {exactIntegerSource};
import type {ExactRational} from '../core/exact-rational.js';

/**
 * Exact dense univariate polynomials over the integers and the rationals
 * (E2.1). Coefficients are bigints in ascending degree with no trailing zeros;
 * the zero polynomial is the empty array. Every operation is pure and charges a
 * deterministic work budget, so callers get a limit instead of unbounded work.
 */
export type IntegerPolynomial = readonly bigint[];

/**
 * A polynomial over the rationals: rational content times a primitive integer
 * polynomial. (Distinct from the solver's numerator/denominator pair type.)
 */
export interface QPolynomial {
  readonly content: ExactRational;
  readonly primitive: IntegerPolynomial;
}

/** Thrown when a polynomial operation exceeds its work budget. */
export class PolynomialWorkExceeded extends Error {
  constructor() {
    super('Polynomial work budget exceeded');
  }
}

/** A deterministic work budget, charged in coefficient operations. */
export class PolynomialWork {
  #used = 0;
  constructor(readonly maximum: number) {}
  charge(units: number): void {
    this.#used += units;
    if (this.#used > this.maximum) throw new PolynomialWorkExceeded();
  }
  get used(): number {
    return this.#used;
  }
}

const UNLIMITED = new PolynomialWork(Number.POSITIVE_INFINITY);

/** Default work budget for one polynomial operation, in weighted coefficient operations. */
export const DEFAULT_POLYNOMIAL_WORK = 5_000_000;

/** Size of a coefficient in 64-bit limbs (at least 1), used to weight work charges. */
function limbs(value: bigint): number {
  let magnitude = value < 0n ? -value : value;
  let count = 1;
  while (magnitude >= 18446744073709551616n) {
    magnitude >>= 64n;
    count += 1;
  }
  return count;
}

/** The largest coefficient size of a polynomial, in limbs. */
function maximumLimbs(p: IntegerPolynomial): number {
  return p.reduce((largest, coefficient) => Math.max(largest, limbs(coefficient)), 1);
}

function abs(value: bigint): bigint {
  return value < 0n ? -value : value;
}

export function integerGcd(a: bigint, b: bigint): bigint {
  let x = abs(a);
  let y = abs(b);
  while (y !== 0n) [x, y] = [y, x % y];
  return x;
}

function rational(numerator: bigint, denominator: bigint): ExactRational {
  if (denominator === 0n) throw new RangeError('Zero denominator');
  const sign = denominator < 0n ? -1n : 1n;
  const divisor = integerGcd(numerator, denominator) || 1n;
  return {numerator: (sign * numerator) / divisor, denominator: (sign * denominator) / divisor};
}

export function trim(coefficients: readonly bigint[]): IntegerPolynomial {
  let end = coefficients.length;
  while (end > 0 && coefficients[end - 1] === 0n) end -= 1;
  return Object.freeze(coefficients.slice(0, end));
}

export function degree(p: IntegerPolynomial): number {
  return p.length - 1; // -1 for the zero polynomial
}

export function leading(p: IntegerPolynomial): bigint {
  return p.length === 0 ? 0n : p[p.length - 1]!;
}

export function add(a: IntegerPolynomial, b: IntegerPolynomial, work = UNLIMITED): IntegerPolynomial {
  const length = Math.max(a.length, b.length);
  work.charge(length);
  return trim(Array.from({length}, (_, index) => (a[index] ?? 0n) + (b[index] ?? 0n)));
}

export function scale(p: IntegerPolynomial, factor: bigint, work = UNLIMITED): IntegerPolynomial {
  work.charge(p.length);
  return factor === 0n ? Object.freeze([]) : Object.freeze(p.map((coefficient) => coefficient * factor));
}

export function subtract(a: IntegerPolynomial, b: IntegerPolynomial, work = UNLIMITED): IntegerPolynomial {
  return add(a, scale(b, -1n, work), work);
}

export function multiply(a: IntegerPolynomial, b: IntegerPolynomial, work = UNLIMITED): IntegerPolynomial {
  if (a.length === 0 || b.length === 0) return Object.freeze([]);
  work.charge(a.length * b.length * maximumLimbs(a) * maximumLimbs(b));
  const result = new Array<bigint>(a.length + b.length - 1).fill(0n);
  for (let i = 0; i < a.length; i += 1) {
    for (let j = 0; j < b.length; j += 1) {
      result[i + j]! += a[i]! * b[j]!;
    }
  }
  return trim(result);
}

export function power(p: IntegerPolynomial, exponent: number, work = UNLIMITED): IntegerPolynomial {
  if (!Number.isSafeInteger(exponent) || exponent < 0) throw new RangeError('Exponent must be a nonnegative integer');
  let result: IntegerPolynomial = Object.freeze([1n]);
  let base = p;
  let n = exponent;
  while (n > 0) {
    if (n % 2 === 1) result = multiply(result, base, work);
    n = Math.floor(n / 2);
    if (n > 0) base = multiply(base, base, work);
  }
  return result;
}

/** The gcd of the coefficients, signed so the primitive part has a positive leading coefficient. */
export function content(p: IntegerPolynomial, work = UNLIMITED): bigint {
  if (p.length === 0) return 0n;
  work.charge(p.length * maximumLimbs(p));
  const divisor = p.reduce((total, coefficient) => integerGcd(total, coefficient), 0n);
  return leading(p) < 0n ? -divisor : divisor;
}

export function primitivePart(p: IntegerPolynomial, work = UNLIMITED): IntegerPolynomial {
  const c = content(p, work);
  if (c === 0n) return Object.freeze([]);
  work.charge(p.length * maximumLimbs(p));
  return Object.freeze(p.map((coefficient) => coefficient / c));
}

/**
 * Pseudo-division over the integers: lc(b)^d * a = q*b + r with deg r < deg b,
 * d = max(deg a - deg b + 1, 0).
 */
export function pseudoDivide(
  a: IntegerPolynomial,
  b: IntegerPolynomial,
  work = UNLIMITED
): {readonly quotient: IntegerPolynomial; readonly remainder: IntegerPolynomial} {
  if (b.length === 0) throw new RangeError('Division by the zero polynomial');
  const lc = leading(b);
  let remainder = [...a];
  const quotient = new Array<bigint>(Math.max(a.length - b.length + 1, 0)).fill(0n);
  const weight = maximumLimbs(b);
  for (let shift = a.length - b.length; shift >= 0; shift -= 1) {
    // Intermediate coefficients grow with each step: weight by their current size.
    work.charge((remainder.length + quotient.length) * weight * maximumLimbs(remainder));
    const coefficient = remainder[shift + b.length - 1] ?? 0n;
    for (let index = 0; index < quotient.length; index += 1) quotient[index]! *= lc;
    remainder = remainder.map((value) => value * lc);
    quotient[shift] = coefficient;
    for (let index = 0; index < b.length; index += 1) {
      remainder[shift + index]! -= coefficient * b[index]!;
    }
  }
  return {quotient: trim(quotient), remainder: trim(remainder)};
}

/** Exact division; throws if b does not divide a over the integers. */
export function exactQuotient(a: IntegerPolynomial, b: IntegerPolynomial, work = UNLIMITED): IntegerPolynomial {
  if (b.length === 0) throw new RangeError('Division by the zero polynomial');
  const remainder = [...a];
  const quotient = new Array<bigint>(Math.max(a.length - b.length + 1, 0)).fill(0n);
  const lc = leading(b);
  for (let shift = a.length - b.length; shift >= 0; shift -= 1) {
    work.charge(b.length * maximumLimbs(b) * maximumLimbs(remainder));
    const top = remainder[shift + b.length - 1]!;
    if (top % lc !== 0n) throw new RangeError('Not an exact divisor');
    const coefficient = top / lc;
    quotient[shift] = coefficient;
    for (let index = 0; index < b.length; index += 1) remainder[shift + index]! -= coefficient * b[index]!;
  }
  if (trim(remainder).length !== 0) throw new RangeError('Not an exact divisor');
  return trim(quotient);
}

/** gcd over the integers by a primitive polynomial remainder sequence. */
export function gcd(a: IntegerPolynomial, b: IntegerPolynomial, work = UNLIMITED): IntegerPolynomial {
  if (a.length === 0) return primitiveWithContent(b);
  if (b.length === 0) return primitiveWithContent(a);
  const contentGcd = integerGcd(content(a, work), content(b, work));
  let x = primitivePart(a, work);
  let y = primitivePart(b, work);
  if (degree(x) < degree(y)) [x, y] = [y, x];
  while (y.length > 0) {
    const {remainder} = pseudoDivide(x, y, work);
    x = y;
    y = primitivePart(remainder, work);
  }
  return scale(primitivePart(x, work), contentGcd, work);
}

function primitiveWithContent(p: IntegerPolynomial): IntegerPolynomial {
  return leading(p) < 0n ? Object.freeze(p.map((value) => -value)) : p;
}

export function derivative(p: IntegerPolynomial, work = UNLIMITED): IntegerPolynomial {
  work.charge(p.length * maximumLimbs(p));
  return trim(p.slice(1).map((coefficient, index) => coefficient * BigInt(index + 1)));
}

/** Exact evaluation at a rational point. */
export function evaluate(p: IntegerPolynomial, at: ExactRational, work = UNLIMITED): ExactRational {
  // Horner with a common denominator: sum c_i n^i d^(k-i), over d^k.
  const k = p.length - 1;
  if (k < 0) return {numerator: 0n, denominator: 1n};
  // The running total grows to about k times the point's size.
  work.charge(p.length * p.length * maximumLimbs(p) * (limbs(at.numerator) + limbs(at.denominator)));
  let total = 0n;
  for (let index = k; index >= 0; index -= 1) {
    total = total * at.numerator + p[index]! * at.denominator ** BigInt(k - index);
  }
  return rational(total, at.denominator ** BigInt(k));
}

/** p(q(x)). */
export function compose(p: IntegerPolynomial, q: IntegerPolynomial, work = UNLIMITED): IntegerPolynomial {
  let result: IntegerPolynomial = Object.freeze([]);
  for (let index = p.length - 1; index >= 0; index -= 1) {
    result = add(multiply(result, q, work), Object.freeze([p[index]!]), work);
  }
  return result;
}

function integerSqrtCeil(value: bigint): bigint {
  if (value < 2n) return value;
  let low = 1n;
  let high = value;
  while (low < high) {
    const middle = (low + high) / 2n;
    if (middle * middle >= value) high = middle; else low = middle + 1n;
  }
  return low;
}

/**
 * A bound on the coefficients of any integer factor of p (Mignotte):
 * |g_i| <= 2^deg(p) * ||p||_2 bounds every coefficient of every factor g.
 */
export function mignotteBound(p: IntegerPolynomial, work = UNLIMITED): bigint {
  work.charge(p.length * maximumLimbs(p) * maximumLimbs(p));
  const norm = integerSqrtCeil(p.reduce((total, coefficient) => total + coefficient * coefficient, 0n));
  return (1n << BigInt(Math.max(degree(p), 0))) * norm;
}

/** Clears denominators: rational coefficients as content x primitive integer polynomial. */
export function fromRationals(coefficients: readonly ExactRational[]): QPolynomial {
  const nonzero = coefficients.some((value) => value.numerator !== 0n);
  if (!nonzero) return {content: {numerator: 0n, denominator: 1n}, primitive: Object.freeze([])};
  const lcm = coefficients.reduce((total, value) => total / integerGcd(total, value.denominator) * value.denominator, 1n);
  const integers = trim(coefficients.map((value) => value.numerator * (lcm / value.denominator)));
  const c = content(integers);
  return {content: rational(c, lcm), primitive: Object.freeze(integers.map((value) => value / c))};
}

/**
 * Reads a polynomial in one variable from a sparse polynomial view whose
 * coefficients are exact rationals. Returns null when any coefficient is not an
 * exact rational (for example sqrt(2) or a parameter).
 */
export function fromSparse(
  terms: readonly {readonly exponents: readonly number[]; readonly coefficient: MathNode}[],
  work = UNLIMITED
): QPolynomial | null {
  // Densification is charged by degree before any allocation.
  const top = terms.reduce((largest, term) => Math.max(largest, term.exponents[0] ?? 0), 0);
  work.charge(top + terms.length);
  const coefficients: ExactRational[] = [];
  for (const term of terms) {
    const exponent = term.exponents[0] ?? 0;
    const value = exactRationalValue(term.coefficient);
    if (value === null || term.exponents.slice(1).some((other) => other !== 0)) return null;
    const previous = coefficients[exponent] ?? {numerator: 0n, denominator: 1n};
    coefficients[exponent] = rational(
      previous.numerator * value.denominator + value.numerator * previous.denominator,
      previous.denominator * value.denominator
    );
  }
  return fromRationals(Array.from({length: coefficients.length}, (_, index) => coefficients[index] ?? {numerator: 0n, denominator: 1n}));
}

/** Builds a MathNode for content * p(variable), descending powers, with exact constants. */
export function toNode(
  polynomial: QPolynomial,
  variable: string,
  nodes: {parse(source: string): MathNode}
): MathNode {
  const {content: c, primitive} = polynomial;
  const terms: string[] = [];
  for (let index = primitive.length - 1; index >= 0; index -= 1) {
    const value = rational(primitive[index]! * c.numerator, c.denominator);
    if (value.numerator === 0n) continue;
    const coefficient = value.denominator === 1n
      ? exactIntegerSource(value.numerator)
      : `(${exactIntegerSource(value.numerator)}/${exactIntegerSource(value.denominator)})`;
    const monomial = index === 0 ? '' : index === 1 ? variable : `${variable}^${index}`;
    terms.push(monomial === '' ? coefficient : coefficient === '1' ? monomial : coefficient === '-1' ? `-${monomial}` : `${coefficient}*${monomial}`);
  }
  return nodes.parse(terms.length === 0 ? '0' : terms.join(' + ').replaceAll('+ -', '- '));
}

// ---------------------------------------------------------------------------
// Polynomials over the rationals (E2.5): dense ascending ExactRational arrays,
// the zero polynomial the empty array. Charged to the work budget.

export type RationalPolynomial = readonly ExactRational[];

const rationalZero: ExactRational = {numerator: 0n, denominator: 1n};

export function normalizeRational(numerator: bigint, denominator: bigint): ExactRational {
  return rational(numerator, denominator);
}

export function trimRational(coefficients: readonly ExactRational[]): RationalPolynomial {
  let end = coefficients.length;
  while (end > 0 && coefficients[end - 1]!.numerator === 0n) end -= 1;
  return Object.freeze(coefficients.slice(0, end));
}

/** content × primitive as a dense rational polynomial. */
export function toRationalPolynomial(p: QPolynomial): RationalPolynomial {
  return trimRational(p.primitive.map((c) => rational(c * p.content.numerator, p.content.denominator)));
}

export function addRational(a: RationalPolynomial, b: RationalPolynomial, work = UNLIMITED): RationalPolynomial {
  const length = Math.max(a.length, b.length);
  work.charge(length);
  return trimRational(Array.from({length}, (_, i) => {
    const x = a[i] ?? rationalZero;
    const y = b[i] ?? rationalZero;
    return rational(x.numerator * y.denominator + y.numerator * x.denominator, x.denominator * y.denominator);
  }));
}

export function scaleRational(a: RationalPolynomial, factor: ExactRational, work = UNLIMITED): RationalPolynomial {
  work.charge(a.length);
  return trimRational(a.map((c) => rational(c.numerator * factor.numerator, c.denominator * factor.denominator)));
}

export function subtractRational(a: RationalPolynomial, b: RationalPolynomial, work = UNLIMITED): RationalPolynomial {
  return addRational(a, scaleRational(b, {numerator: -1n, denominator: 1n}, work), work);
}

export function multiplyRational(a: RationalPolynomial, b: RationalPolynomial, work = UNLIMITED): RationalPolynomial {
  if (a.length === 0 || b.length === 0) return Object.freeze([]);
  work.charge(a.length * b.length * 2);
  const out = new Array<ExactRational>(a.length + b.length - 1).fill(rationalZero);
  for (let i = 0; i < a.length; i += 1) {
    for (let j = 0; j < b.length; j += 1) {
      const x = out[i + j]!;
      const num = a[i]!.numerator * b[j]!.numerator;
      const den = a[i]!.denominator * b[j]!.denominator;
      out[i + j] = rational(x.numerator * den + num * x.denominator, x.denominator * den);
    }
  }
  return trimRational(out);
}

export function equalRational(a: RationalPolynomial, b: RationalPolynomial): boolean {
  const x = trimRational(a);
  const y = trimRational(b);
  return x.length === y.length && x.every((c, i) => c.numerator === y[i]!.numerator && c.denominator === y[i]!.denominator);
}

/** a = q·b + r with deg r < deg b, over ℚ. */
export function divideRational(
  a: RationalPolynomial, b: RationalPolynomial, work = UNLIMITED
): {readonly quotient: RationalPolynomial; readonly remainder: RationalPolynomial} {
  const divisor = trimRational(b);
  if (divisor.length === 0) throw new RangeError('Division by the zero polynomial');
  let remainder: RationalPolynomial = trimRational(a);
  const lead = divisor[divisor.length - 1]!;
  const quotient = new Array<ExactRational>(Math.max(remainder.length - divisor.length + 1, 0)).fill(rationalZero);
  while (remainder.length >= divisor.length) {
    const top = remainder[remainder.length - 1]!;
    const shift = remainder.length - divisor.length;
    const factor = rational(top.numerator * lead.denominator, top.denominator * lead.numerator);
    quotient[shift] = factor;
    const term = new Array<ExactRational>(shift).fill(rationalZero).concat(divisor.map((c) =>
      rational(c.numerator * factor.numerator, c.denominator * factor.denominator)));
    remainder = subtractRational(remainder, trimRational(term), work);
  }
  const q = trimRational(quotient);
  if (!equalRational(addRational(multiplyRational(q, divisor, work), remainder, work), a)) {
    throw new RangeError('Division identity failed');
  }
  return {quotient: q, remainder};
}

/** s·a + t·b = g with g the monic gcd, over ℚ. Zero inputs give g = 0 or the monic other. */
export function extendedGcdRational(
  a: RationalPolynomial, b: RationalPolynomial, work = UNLIMITED
): {readonly g: RationalPolynomial; readonly s: RationalPolynomial; readonly t: RationalPolynomial} {
  const one: RationalPolynomial = Object.freeze([{numerator: 1n, denominator: 1n}]);
  const zero: RationalPolynomial = Object.freeze([]);
  let [r0, r1] = [trimRational(a), trimRational(b)];
  let [s0, s1] = [one, zero];
  let [t0, t1] = [zero, one];
  while (r1.length > 0) {
    const {quotient, remainder} = divideRational(r0, r1, work);
    [r0, r1] = [r1, remainder];
    [s0, s1] = [s1, subtractRational(s0, multiplyRational(quotient, s1, work), work)];
    [t0, t1] = [t1, subtractRational(t0, multiplyRational(quotient, t1, work), work)];
  }
  if (r0.length === 0) return {g: r0, s: s0, t: t0};
  const lead = r0[r0.length - 1]!;
  const inverse = rational(lead.denominator, lead.numerator);
  const result = {g: scaleRational(r0, inverse, work), s: scaleRational(s0, inverse, work), t: scaleRational(t0, inverse, work)};
  const check = addRational(multiplyRational(result.s, trimRational(a), work), multiplyRational(result.t, trimRational(b), work), work);
  if (!equalRational(check, result.g)) throw new RangeError('Bezout identity failed');
  return result;
}
