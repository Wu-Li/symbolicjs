// E4.1b: the exact algebraic RealSet endpoint. Canonical form: a primitive irreducible integer polynomial of degree >= 2 with
// positive leading coefficient and the 0-based index of the root among its distinct real roots (increasing). The stored
// bracket is a function of that canonical form only (refineRootInterval of the index-th isolating interval to width 1e-7).
// See docs/roadmap/epic-4-real-sets-and-inequalities.md (E4.1b).
import {compareRationals, normalizeRational} from '../core/exact-rational.js';
import type {ExactRational} from '../core/exact-rational.js';
import {factorRational} from '../algebra/factor-rational.js';
import {countRealRootsIn, isolateRealRoots, refineRootInterval} from '../algebra/real-roots.js';
import type {RealRootInterval} from '../algebra/real-roots.js';
import {PolynomialWork, PolynomialWorkExceeded, degree, evaluate, trim} from '../algebra/univariate.js';
import type {IntegerPolynomial} from '../algebra/univariate.js';
import {DEFAULT_CONSTRUCTION_WORK, defineExtensionEndpoint, endpointFromInput, rationalEndpoint} from '../sets/endpoint.js';
import type {ExtensionEndpoint, OpenInterval, RealSetEndpoint, WorkCounter} from '../sets/endpoint.js';

/** A construction or revival ran out of its work budget (units: E2 `PolynomialWork`). */
export class AlgebraicBudgetError extends RangeError {
  readonly code = 'budget' as const;
  constructor(message = 'The algebraic endpoint construction exceeded its work budget') {
    super(message);
    this.name = 'AlgebraicBudgetError';
  }
}

export interface AlgebraicEndpoint extends ExtensionEndpoint {
  readonly kind: 'algebraic';
  readonly coefficients: readonly bigint[];
  readonly index: number;
}

export type AlgebraicSelector =
  | {readonly index: number; readonly isolating?: undefined}
  | {readonly isolating: readonly [unknown, unknown]; readonly index?: undefined};

const MAXIMUM_DEGREE = 256;
const MAXIMUM_BITS = 4096;
const BRACKET_WIDTH: ExactRational = Object.freeze({numerator: 1n, denominator: 10_000_000n});
const bits = (value: bigint) => (value < 0n ? -value : value).toString(2).length;

/** Charges a core work counter as E2 polynomial work; exhaustion raises `PolynomialWorkExceeded` (converted at our boundary). */
class AdapterWork extends PolynomialWork {
  constructor(private readonly counter: WorkCounter) {
    super(Number.POSITIVE_INFINITY);
  }
  override charge(units: number): void {
    if (!this.counter.charge(units)) throw new PolynomialWorkExceeded();
  }
}

class Budget implements WorkCounter {
  readonly work: PolynomialWork;
  constructor(maximum: number) {
    this.work = new PolynomialWork(maximum);
  }
  charge(units: number): boolean {
    try { this.work.charge(units); return true; } catch (error) { if (error instanceof PolynomialWorkExceeded) return false; throw error; }
  }
}

/** Number of distinct real roots of `f` that are <= x, given the ascending isolation of its roots. */
function rootsAtMost(f: IntegerPolynomial, roots: readonly RealRootInterval[], x: ExactRational, work: PolynomialWork): number {
  if (roots.length === 0) return 0;
  const top = roots.reduce((largest, r) => (compareRationals(r.upper, largest) > 0 ? r.upper : largest), roots[0]!.upper);
  if (compareRationals(x, top) >= 0) return roots.length;
  return roots.length - countRealRootsIn(f, x, top, work);
}

function polynomialText(coefficients: readonly bigint[]): string {
  const terms: string[] = [];
  for (let power = coefficients.length - 1; power >= 0; power -= 1) {
    const c = coefficients[power]!;
    if (c === 0n) continue;
    const magnitude = c < 0n ? -c : c;
    const variable = power === 0 ? '' : power === 1 ? 'x' : `x^${power}`;
    const body = power === 0 ? `${magnitude}` : magnitude === 1n ? variable : `${magnitude}*${variable}`;
    terms.push(terms.length === 0 ? (c < 0n ? `-${body}` : body) : `${c < 0n ? '-' : '+'} ${body}`);
  }
  return terms.join(' ');
}

/** `value` rounded to `places` decimals (digits are not certified). */
function decimal(value: ExactRational, places = 6): string {
  const scale = 10n ** BigInt(places);
  let scaled = (value.numerator * scale * 2n + (value.numerator < 0n ? -value.denominator : value.denominator)) / (2n * value.denominator);
  const negative = scaled < 0n;
  if (negative) scaled = -scaled;
  const text = scaled.toString().padStart(places + 1, '0');
  return `${negative ? '-' : ''}${text.slice(0, -places)}.${text.slice(-places)}`;
}

function build(g: IntegerPolynomial, index: number, root: RealRootInterval): AlgebraicEndpoint {
  const coefficients = Object.freeze([...g]);
  const bracket: OpenInterval = Object.freeze({lo: root.lower, hi: root.upper});
  const midpoint = normalizeRational(
    root.lower.numerator * root.upper.denominator + root.upper.numerator * root.lower.denominator,
    2n * root.lower.denominator * root.upper.denominator
  )!;
  const text = `root(${polynomialText(coefficients)}, ${index})≈${decimal(midpoint)}`;
  const endpoint: AlgebraicEndpoint = {
    kind: 'algebraic',
    coefficients,
    index,
    enclosure: () => bracket,
    enclose(width: ExactRational, work: WorkCounter): OpenInterval | null {
      if (compareRationals(width, BRACKET_WIDTH) >= 0) return bracket;
      try {
        const refined = refineRootInterval(g, root, width, new AdapterWork(work));
        if (refined.exact) return null; // an irreducible polynomial of degree >= 2 has no rational root
        return Object.freeze({lo: refined.lower, hi: refined.upper});
      } catch (error) {
        if (error instanceof PolynomialWorkExceeded) return null;
        throw error;
      }
    },
    sameValue(other: ExtensionEndpoint): boolean | undefined {
      if (other.kind !== 'algebraic') return undefined;
      const o = other as AlgebraicEndpoint;
      return o.index === index && o.coefficients.length === coefficients.length && o.coefficients.every((c, i) => c === coefficients[i]);
    },
    toString: () => text,
    toTex: () => `\\operatorname{root}_{${index}}\\left(${polynomialText(coefficients).replace(/\^(\d+)/g, '^{$1}').replace(/\*/g, '')}\\right)\\approx ${decimal(midpoint)}`,
    toJSON: () => ({kind: 'algebraic', coefficients: coefficients.map(String), index})
  };
  return defineExtensionEndpoint(endpoint);
}

/** The canonical endpoint of the `index`-th real root of the irreducible `g` (degree >= 2, primitive, positive leading). */
function canonical(g: IntegerPolynomial, index: number, work: PolynomialWork): AlgebraicEndpoint {
  const roots = isolateRealRoots(g, work);
  const root = roots[index];
  if (root === undefined) throw new RangeError(`The polynomial has only ${roots.length} real roots; index ${index} is out of range`);
  const refined = refineRootInterval(g, root, BRACKET_WIDTH, work);
  if (refined.exact) throw new RangeError('The polynomial is not irreducible (it has a rational root)');
  return build(g, index, refined);
}

function readCoefficient(value: unknown): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  if (typeof value === 'string' && /^-?(0|[1-9]\d*)$/.test(value.trim())) return BigInt(value.trim());
  throw new TypeError('Coefficients must be integers (bigint, safe integer number or decimal integer string)');
}

/**
 * The real root of an integer polynomial selected by `{index}` (the k-th distinct real root, ascending) or
 * `{isolating: [lo, hi]}` (a closed rational interval holding exactly one distinct real root). Coefficients are ascending
 * (`[-2, 0, 1]` is `x^2 - 2`). Returns a rational endpoint when the root is rational. `maxWork` (E2 `PolynomialWork` units,
 * default 5,000,000) covers factoring, isolation and the bracket; running out is an `AlgebraicBudgetError`.
 */
export function algebraicRoot(
  coefficients: readonly (bigint | number | string)[], selector: AlgebraicSelector, options: {maxWork?: number} = {}
): RealSetEndpoint {
  if (!Array.isArray(coefficients)) throw new TypeError('coefficients must be an array');
  if (!selector || typeof selector !== 'object' || ('index' in selector) === ('isolating' in selector)) {
    throw new TypeError('The selector must have exactly one of index and isolating');
  }
  const maximum = options.maxWork ?? DEFAULT_CONSTRUCTION_WORK;
  if (!Number.isSafeInteger(maximum) || maximum < 0) throw new RangeError('maxWork must be a nonnegative safe integer');
  const f = trim(coefficients.map(readCoefficient));
  if (degree(f) < 1) throw new RangeError('The polynomial must have positive degree');
  if (f.length - 1 > MAXIMUM_DEGREE || f.some((c) => bits(c) > MAXIMUM_BITS)) throw new RangeError('The polynomial exceeds the degree or coefficient size bound');
  const work = new PolynomialWork(maximum);
  try {
    const roots = isolateRealRoots(f, work);
    let selected: number;
    if (selector.isolating !== undefined) {
      const [lo, hi] = (selector.isolating as readonly unknown[]).map((v) => {
        const e = endpointFromInput(v);
        if (e.kind !== 'rational') throw new RangeError('The isolating interval needs finite rational ends');
        return (e as {value: ExactRational}).value;
      }) as [ExactRational, ExactRational];
      if (compareRationals(lo, hi) > 0) throw new RangeError('The isolating interval needs lo <= hi');
      const atLo = evaluate(f, lo, work).numerator === 0n ? 1 : 0;
      const atMost = (x: ExactRational) => rootsAtMost(f, roots, x, work);
      const inside = atMost(hi) - atMost(lo) + atLo;
      if (inside !== 1) throw new RangeError(`The interval holds ${inside} distinct real roots; it must hold exactly one`);
      selected = atMost(lo) - atLo;
    } else {
      const k = selector.index;
      if (!Number.isSafeInteger(k) || k < 0) throw new RangeError('index must be a nonnegative safe integer');
      if (k >= roots.length) throw new RangeError(`The polynomial has only ${roots.length} distinct real roots`);
      selected = k;
    }
    const interval = roots[selected]!;
    if (interval.exact) return rationalEndpoint(interval.lower);
    const factored = factorRational(f, {work});
    if (factored.kind === 'limit') throw new AlgebraicBudgetError(`Factoring ran out of budget (${factored.limit})`);
    for (const {factor} of factored.factors) {
      if (degree(factor) < 1 || countRealRootsIn(factor, interval.lower, interval.upper, work) !== 1) continue;
      if (degree(factor) === 1) {
        const rational = normalizeRational(-factor[0]!, factor[1]!);
        return rationalEndpoint(rational!);
      }
      const factorRoots = isolateRealRoots(factor, work);
      const index = rootsAtMost(factor, factorRoots, interval.lower, work);
      return canonical(factor, index, work);
    }
    throw new RangeError('No irreducible factor vanishes on the selected root');
  } catch (error) {
    if (error instanceof PolynomialWorkExceeded) throw new AlgebraicBudgetError();
    throw error;
  }
}

const COEFFICIENT = /^-?(0|[1-9]\d*)$/;

/** Revives (and re-validates) an untrusted `{kind: 'algebraic', coefficients, index}` document. */
export function reviveAlgebraic(json: unknown, maxWork: number = DEFAULT_CONSTRUCTION_WORK): AlgebraicEndpoint {
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw new TypeError('An algebraic endpoint must be an object');
  const keys = Object.keys(json);
  if (keys.length !== 3 || !['kind', 'coefficients', 'index'].every((k) => keys.includes(k))) {
    throw new TypeError('An algebraic endpoint must have exactly the keys kind, coefficients, index');
  }
  const {coefficients, index} = json as {coefficients: unknown; index: unknown};
  if (!Array.isArray(coefficients) || coefficients.length < 3 || coefficients.length > MAXIMUM_DEGREE + 1) {
    throw new RangeError(`An algebraic endpoint needs a polynomial of degree 2 to ${MAXIMUM_DEGREE}`);
  }
  if (!coefficients.every((c) => typeof c === 'string' && COEFFICIENT.test(c) && c.length <= 1300)) {
    throw new TypeError('Coefficients must be decimal integer strings');
  }
  if (typeof index !== 'number' || !Number.isSafeInteger(index) || index < 0) throw new TypeError('index must be a nonnegative safe integer');
  const g = (coefficients as string[]).map((c) => BigInt(c));
  if (g.some((c) => bits(c) > MAXIMUM_BITS)) throw new RangeError('The coefficients exceed the size bound');
  const lead = g[g.length - 1]!;
  if (lead <= 0n) throw new RangeError('The leading coefficient must be positive');
  let divisor = 0n;
  for (const c of g) {
    let a = divisor;
    let b = c < 0n ? -c : c;
    while (b !== 0n) [a, b] = [b, a % b];
    divisor = a;
  }
  if (divisor !== 1n) throw new RangeError('The polynomial must be primitive');
  const work = new PolynomialWork(maxWork);
  try {
    const factored = factorRational(g, {work});
    if (factored.kind === 'limit') throw new AlgebraicBudgetError(`Validation ran out of budget (${factored.limit})`);
    if (factored.factors.length !== 1 || factored.factors[0]!.multiplicity !== 1 || degree(factored.factors[0]!.factor) !== g.length - 1) {
      throw new RangeError('The polynomial must be irreducible over the rationals');
    }
    return canonical(g, index, work);
  } catch (error) {
    if (error instanceof PolynomialWorkExceeded) throw new AlgebraicBudgetError();
    throw error;
  }
}

