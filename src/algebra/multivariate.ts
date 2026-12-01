// E2.6a: exact multivariate gcd over the integers by the recursive primitive
// pseudo-remainder sequence (Collins; Knuth 4.6.1; Geddes–Czapor–Labahn, Alg. 7.1).
// Contents are taken in the remaining variables by recursive gcd, so no sampled or modular
// evidence is used. Variables are indexed in sorted-name order by the caller; the
// lexicographic order has index 0 most significant.
import {integerGcd, PolynomialWork, PolynomialWorkExceeded} from './univariate.js';

export interface MultivariateTerm {
  readonly exponents: readonly number[];
  readonly coefficient: bigint;
}
/** Exponent vector (joined) → term. Zero polynomial: empty. */
export type MultivariatePolynomial = ReadonlyMap<string, MultivariateTerm>;

export type MultivariateGcdLimit = 'polynomial-work' | 'algebra-degree' | 'algebra-variables';
export type MultivariateGcdResult =
  | {readonly kind: 'gcd'; readonly gcd: MultivariatePolynomial}
  | {readonly kind: 'limit'; readonly limit: MultivariateGcdLimit};

export interface MultivariateGcdOptions {
  readonly maximumVariables?: number;
  readonly maximumDegree?: number;
  readonly work?: PolynomialWork;
}

const keyOf = (exponents: readonly number[]): string => exponents.join(',');

export function polynomialFromTerms(terms: Iterable<MultivariateTerm>): MultivariatePolynomial {
  const out = new Map<string, MultivariateTerm>();
  for (const term of terms) {
    if (term.coefficient === 0n) continue;
    const key = keyOf(term.exponents);
    const previous = out.get(key);
    const coefficient = (previous?.coefficient ?? 0n) + term.coefficient;
    if (coefficient === 0n) out.delete(key);
    else out.set(key, {exponents: term.exponents, coefficient});
  }
  return out;
}

function compareExponents(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return a[i]! - b[i]!;
  return 0;
}

/** Terms in descending lexicographic order. */
export function sortedTerms(p: MultivariatePolynomial): MultivariateTerm[] {
  return [...p.values()].sort((a, b) => compareExponents(b.exponents, a.exponents));
}

function leadingTerm(p: MultivariatePolynomial): MultivariateTerm {
  let best: MultivariateTerm | undefined;
  for (const term of p.values()) if (best === undefined || compareExponents(term.exponents, best.exponents) > 0) best = term;
  return best!;
}

class Context {
  constructor(readonly work: PolynomialWork) {}
}

function scaleBy(p: MultivariatePolynomial, factor: bigint, context: Context): MultivariatePolynomial {
  context.work.charge(p.size + 1);
  return polynomialFromTerms([...p.values()].map((t) => ({exponents: t.exponents, coefficient: t.coefficient * factor})));
}

function negate(p: MultivariatePolynomial, context: Context): MultivariatePolynomial {
  return scaleBy(p, -1n, context);
}

function addPolynomials(a: MultivariatePolynomial, b: MultivariatePolynomial, context: Context): MultivariatePolynomial {
  context.work.charge(a.size + b.size + 1);
  return polynomialFromTerms([...a.values(), ...b.values()]);
}

function multiplyPolynomials(a: MultivariatePolynomial, b: MultivariatePolynomial, context: Context): MultivariatePolynomial {
  context.work.charge(a.size * b.size + 1);
  const terms: MultivariateTerm[] = [];
  for (const x of a.values()) {
    for (const y of b.values()) {
      terms.push({exponents: x.exponents.map((e, i) => e + y.exponents[i]!), coefficient: x.coefficient * y.coefficient});
    }
  }
  return polynomialFromTerms(terms);
}

/** Exact division in ℤ[X]; null when b does not divide a. */
function divideExact(a: MultivariatePolynomial, b: MultivariatePolynomial, context: Context): MultivariatePolynomial | null {
  if (b.size === 0) throw new RangeError('Division by the zero polynomial');
  const lead = leadingTerm(b);
  const divisor = [...b.values()];
  const remainder = new Map(a);
  const quotient: MultivariateTerm[] = [];
  while (remainder.size > 0) {
    const top = leadingTerm(remainder);
    if (top.coefficient % lead.coefficient !== 0n) return null;
    const exponents = top.exponents.map((e, i) => e - lead.exponents[i]!);
    if (exponents.some((e) => e < 0)) return null;
    const factor = top.coefficient / lead.coefficient;
    quotient.push({exponents, coefficient: factor});
    context.work.charge(divisor.length + 1);
    for (const t of divisor) {
      const shifted = t.exponents.map((e, i) => e + exponents[i]!);
      const key = keyOf(shifted);
      const coefficient = (remainder.get(key)?.coefficient ?? 0n) - t.coefficient * factor;
      if (coefficient === 0n) remainder.delete(key);
      else remainder.set(key, {exponents: shifted, coefficient});
    }
  }
  return polynomialFromTerms(quotient);
}

const degreeIn = (p: MultivariatePolynomial, v: number): number =>
  [...p.values()].reduce((largest, t) => Math.max(largest, t.exponents[v]!), 0);

export function totalDegree(p: MultivariatePolynomial): number {
  return [...p.values()].reduce((largest, t) => Math.max(largest, t.exponents.reduce((sum, e) => sum + e, 0)), 0);
}

/** Coefficients in the main variable v (each free of v). */
function coefficientsIn(p: MultivariatePolynomial, v: number): Map<number, MultivariatePolynomial> {
  const groups = new Map<number, MultivariateTerm[]>();
  for (const t of p.values()) {
    const e = t.exponents[v]!;
    const exponents = t.exponents.map((x, i) => (i === v ? 0 : x));
    groups.set(e, [...(groups.get(e) ?? []), {exponents, coefficient: t.coefficient}]);
  }
  return new Map([...groups].map(([e, terms]) => [e, polynomialFromTerms(terms)]));
}

function shiftedBy(p: MultivariatePolynomial, v: number, power: number): MultivariatePolynomial {
  return polynomialFromTerms([...p.values()].map((t) => ({
    exponents: t.exponents.map((x, i) => (i === v ? x + power : x)),
    coefficient: t.coefficient
  })));
}

function constant(value: bigint, variables: number): MultivariatePolynomial {
  return polynomialFromTerms([{exponents: new Array<number>(variables).fill(0), coefficient: value}]);
}

function normalizeSign(p: MultivariatePolynomial, context: Context): MultivariatePolynomial {
  return p.size > 0 && leadingTerm(p).coefficient < 0n ? negate(p, context) : p;
}

function pseudoRemainder(a: MultivariatePolynomial, b: MultivariatePolynomial, v: number, context: Context): MultivariatePolynomial {
  const degreeB = degreeIn(b, v);
  const leadB = coefficientsIn(b, v).get(degreeB)!;
  let r = a;
  while (r.size > 0 && degreeIn(r, v) >= degreeB) {
    const degreeR = degreeIn(r, v);
    const leadR = coefficientsIn(r, v).get(degreeR)!;
    const scaled = multiplyPolynomials(leadB, r, context);
    const subtrahend = multiplyPolynomials(shiftedBy(b, v, degreeR - degreeB), leadR, context);
    r = addPolynomials(scaled, negate(subtrahend, context), context);
  }
  return r;
}

function contentIn(p: MultivariatePolynomial, v: number, variables: number, context: Context): MultivariatePolynomial {
  let g: MultivariatePolynomial | null = null;
  for (const coefficient of coefficientsIn(p, v).values()) {
    g = g === null ? normalizeSign(coefficient, context) : gcdRecursive(g, coefficient, variables, context);
  }
  return g ?? constant(1n, variables);
}

function gcdRecursive(a: MultivariatePolynomial, b: MultivariatePolynomial, variables: number, context: Context): MultivariatePolynomial {
  if (a.size === 0) return normalizeSign(b, context);
  if (b.size === 0) return normalizeSign(a, context);
  let v = -1;
  for (let i = 0; i < variables && v < 0; i += 1) if (degreeIn(a, i) > 0 || degreeIn(b, i) > 0) v = i;
  if (v < 0) {
    const [x] = a.values();
    const [y] = b.values();
    return constant(integerGcd(x!.coefficient, y!.coefficient), variables);
  }
  const contentA = contentIn(a, v, variables, context);
  const contentB = contentIn(b, v, variables, context);
  const pa = divideExact(a, contentA, context)!;
  const pb = divideExact(b, contentB, context)!;
  const g0 = gcdRecursive(contentA, contentB, variables, context);
  if (degreeIn(pa, v) === 0 || degreeIn(pb, v) === 0) return g0;
  // Cheap exit: one primitive part divides the other.
  const [big, small] = degreeIn(pa, v) >= degreeIn(pb, v) ? [pa, pb] : [pb, pa];
  if (divideExact(big, small, context) !== null) return normalizeSign(multiplyPolynomials(g0, small, context), context);
  let x = big;
  let y = small;
  for (;;) {
    const r = pseudoRemainder(x, y, v, context);
    if (r.size === 0) return normalizeSign(multiplyPolynomials(g0, y, context), context);
    if (degreeIn(r, v) === 0) return g0;
    x = y;
    y = divideExact(r, contentIn(r, v, variables, context), context)!;
  }
}

/** The integer content of a polynomial (positive), 0 for the zero polynomial. */
export function integerContent(p: MultivariatePolynomial): bigint {
  let g = 0n;
  for (const t of p.values()) g = integerGcd(g, t.coefficient);
  return g;
}

/** Primitive part with a positive lexicographic leading coefficient. */
export function primitiveMultivariate(p: MultivariatePolynomial, work: PolynomialWork = new PolynomialWork(Number.POSITIVE_INFINITY)): MultivariatePolynomial {
  if (p.size === 0) return p;
  const context = new Context(work);
  const content = integerContent(p);
  return normalizeSign(scaleDivide(p, content, context), context);
}

function scaleDivide(p: MultivariatePolynomial, divisor: bigint, context: Context): MultivariatePolynomial {
  context.work.charge(p.size + 1);
  return polynomialFromTerms([...p.values()].map((t) => ({exponents: t.exponents, coefficient: t.coefficient / divisor})));
}

const unlimited = (work?: PolynomialWork) => new Context(work ?? new PolynomialWork(Number.POSITIVE_INFINITY));
export const exactDivide = (a: MultivariatePolynomial, b: MultivariatePolynomial, work?: PolynomialWork) =>
  divideExact(a, b, unlimited(work));
export const multiplyMultivariate = (a: MultivariatePolynomial, b: MultivariatePolynomial, work?: PolynomialWork) =>
  multiplyPolynomials(a, b, unlimited(work));
export const addMultivariate = (a: MultivariatePolynomial, b: MultivariatePolynomial, work?: PolynomialWork) =>
  addPolynomials(a, b, unlimited(work));
export const scaleMultivariate = (a: MultivariatePolynomial, factor: bigint, work?: PolynomialWork) =>
  scaleBy(a, factor, unlimited(work));

/**
 * The primitive part of gcd(a, b) in ℤ[X] with a positive lexicographic leading coefficient
 * (the integer content is the caller's). gcd(0, b) = pp(b); gcd(0, 0) is a `RangeError`.
 * Only the inputs are degree-checked; intermediate growth is bounded by the work budget.
 */
export function multivariateGcd(
  a: MultivariatePolynomial,
  b: MultivariatePolynomial,
  options: MultivariateGcdOptions = {}
): MultivariateGcdResult {
  if (a.size === 0 && b.size === 0) throw new RangeError('The gcd of two zero polynomials is undefined');
  const variables = (a.size > 0 ? leadingTerm(a) : leadingTerm(b)).exponents.length;
  if (options.maximumVariables !== undefined && variables > options.maximumVariables) {
    return Object.freeze({kind: 'limit', limit: 'algebra-variables'});
  }
  if (options.maximumDegree !== undefined && (totalDegree(a) > options.maximumDegree || totalDegree(b) > options.maximumDegree)) {
    return Object.freeze({kind: 'limit', limit: 'algebra-degree'});
  }
  const work = options.work ?? new PolynomialWork(Number.POSITIVE_INFINITY);
  const context = new Context(work);
  try {
    const raw = gcdRecursive(a, b, variables, context);
    const g = primitiveMultivariate(raw, work);
    for (const p of [a, b]) {
      if (p.size > 0 && divideExact(p, g, context) === null) throw new RangeError('The gcd does not divide an input');
    }
    return Object.freeze({kind: 'gcd', gcd: g});
  } catch (error) {
    if (error instanceof PolynomialWorkExceeded) return Object.freeze({kind: 'limit', limit: 'polynomial-work'});
    throw error;
  }
}

/** A canonical key of the primitive part (positive leading coefficient): equal for p and −p, 2p. */
export function primitiveKey(p: MultivariatePolynomial): string {
  return sortedTerms(primitiveMultivariate(p)).map((t) => `${t.coefficient}:${keyOf(t.exponents)}`).join(';');
}
