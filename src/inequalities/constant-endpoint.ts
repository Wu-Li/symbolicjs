// E4.1c: certified transcendental RealSet endpoints: pi, exp(r) and log(r) for rational r.
// Exact BigInt interval arithmetic: every operation rounds OUTWARD (floor the low end, ceil the high end), so the closed
// interval contains the true value for every working precision; precision only affects the width, which is checked
// exactly (retry with more bits, or null). Containment is strict because the value is transcendental. No floating point.
// See docs/roadmap/epic-4-real-sets-and-inequalities.md (E4.1c).
import {compareRationals, normalizeRational, parseRational} from '../core/exact-rational.js';
import type {ExactRational} from '../core/exact-rational.js';
import {CountingWork, DEFAULT_CONSTRUCTION_WORK, defineExtensionEndpoint, rationalEndpoint} from '../sets/endpoint.js';
import type {ExtensionEndpoint, OpenInterval, RealSetEndpoint, WorkCounter} from '../sets/endpoint.js';
import {EndpointBudgetError} from './algebraic-endpoint.js';
import {decimalText} from './format.js';

export type ConstantName = 'pi' | 'exp' | 'log';
export interface ConstantEndpoint extends ExtensionEndpoint {
  readonly kind: 'constant';
  readonly name: ConstantName;
  readonly argument?: ExactRational;
}

type Spec = {readonly name: 'pi'} | {readonly name: 'exp' | 'log'; readonly n: bigint; readonly d: bigint};

const MAXIMUM_EXP_ARGUMENT = 1024n;
const ARGUMENT_BITS = 1024;
const PRECISION_STEP = 32;
const MAXIMUM_BITS = 4096;
const WIDTH_7: ExactRational = Object.freeze({numerator: 1n, denominator: 10_000_000n});

class Stop extends Error {}

interface Iv {readonly lo: bigint; readonly hi: bigint}
const bitsOf = (x: bigint) => (x < 0n ? -x : x).toString(2).length;
const limbs = (x: bigint) => Math.max(1, Math.ceil(bitsOf(x) / 64));
const abs = (x: bigint) => (x < 0n ? -x : x);
const floorDiv = (a: bigint, b: bigint) => { const q = a / b; return a % b !== 0n && a < 0n ? q - 1n : q; };
const ceilDiv = (a: bigint, b: bigint) => { const q = a / b; return a % b !== 0n && a > 0n ? q + 1n : q; };

/** The arithmetic context: precision `p` (values are intervals of integers scaled by 2^p) and the work meter. */
class Arithmetic {
  constructor(readonly p: number, private readonly work: WorkCounter) {}
  charge(units: number): void {
    if (!this.work.charge(units)) throw new Stop();
  }
  fromRational(n: bigint, d: bigint): Iv {
    this.charge(limbs(n) + limbs(d) + Math.ceil(this.p / 64));
    return {lo: floorDiv(n << BigInt(this.p), d), hi: ceilDiv(n << BigInt(this.p), d)};
  }
  add(a: Iv, b: Iv): Iv {
    this.charge(limbs(a.lo) + limbs(b.lo));
    return {lo: a.lo + b.lo, hi: a.hi + b.hi};
  }
  sub(a: Iv, b: Iv): Iv {
    this.charge(limbs(a.lo) + limbs(b.lo));
    return {lo: a.lo - b.hi, hi: a.hi - b.lo};
  }
  /** Multiplication by the rational constant `n/d` (`d > 0`), rounded outward. */
  mulRat(a: Iv, n: bigint, d: bigint): Iv {
    this.charge(Math.max(limbs(a.lo), limbs(a.hi)) * Math.max(1, limbs(n), limbs(d)));
    return n >= 0n
      ? {lo: floorDiv(a.lo * n, d), hi: ceilDiv(a.hi * n, d)}
      : {lo: floorDiv(a.hi * n, d), hi: ceilDiv(a.lo * n, d)};
  }
  /** Interval product (correct for intervals containing zero), rounded outward. */
  mul(a: Iv, b: Iv): Iv {
    this.charge(Math.max(limbs(a.lo), limbs(a.hi)) * Math.max(limbs(b.lo), limbs(b.hi)));
    const products = [a.lo * b.lo, a.lo * b.hi, a.hi * b.lo, a.hi * b.hi];
    const low = products.reduce((m, x) => (x < m ? x : m));
    const high = products.reduce((m, x) => (x > m ? x : m));
    const shift = BigInt(this.p);
    return {lo: low >> shift, hi: -((-high) >> shift)};
  }
  widen(a: Iv, margin: bigint): Iv {
    return {lo: a.lo - margin, hi: a.hi + margin};
  }
  magnitude(a: Iv): bigint {
    return abs(a.lo) > abs(a.hi) ? abs(a.lo) : abs(a.hi);
  }
}

/** `atan(1/n) = Σ (−1)^j / ((2j+1) n^(2j+1))`: alternating and decreasing, so the remainder is the first omitted term. */
function atanInverse(a: Arithmetic, n: bigint, terms: number | null): Iv {
  let t = a.fromRational(1n, n);
  let sum: Iv = {lo: 0n, hi: 0n};
  for (let j = 0; ; j += 1) {
    if (terms !== null ? j >= terms : t.hi <= 1n) return a.widen(sum, ceilDiv(t.hi, BigInt(2 * j + 1)));
    const term = a.mulRat(t, 1n, BigInt(2 * j + 1));
    sum = j % 2 === 0 ? a.add(sum, term) : a.sub(sum, term);
    t = a.mulRat(t, 1n, n * n);
  }
}

/** `atanh(x) = Σ x^(2j+1)/(2j+1)` for `x = nx/dx`, `|x| ≤ 1/5` (tail factor 25/24) or `|x| ≤ 1/3` (9/8). */
function atanh(a: Arithmetic, nx: bigint, dx: bigint, terms: number | null): Iv {
  const small = 25n * nx * nx <= dx * dx; // |x| <= 1/5
  const tailNum = small ? 25n : 9n;
  const tailDen = small ? 24n : 8n;
  let t = a.fromRational(nx, dx);
  let sum: Iv = {lo: 0n, hi: 0n};
  for (let j = 0; ; j += 1) {
    const m = a.magnitude(t);
    if (terms !== null ? j >= terms : m <= 1n) return a.widen(sum, ceilDiv(m * tailNum, tailDen * BigInt(2 * j + 1)));
    sum = a.add(sum, a.mulRat(t, 1n, BigInt(2 * j + 1)));
    t = a.mulRat(t, nx * nx, dx * dx);
  }
}

/** `exp(x) = Σ x^j/j!` for `x = nx/dx`, `|x| ≤ 1/2`; the remainder is bounded by `2·|x|^j/j!` (e^ξ < 2). */
function expSeries(a: Arithmetic, nx: bigint, dx: bigint, terms: number | null): Iv {
  let t = a.fromRational(1n, 1n);
  let sum: Iv = {lo: 0n, hi: 0n};
  for (let j = 0; ; j += 1) {
    const m = a.magnitude(t);
    if (terms !== null ? j >= terms : m <= 1n) return a.widen(sum, 2n * m);
    sum = a.add(sum, t);
    t = a.mulRat(t, nx, dx * BigInt(j + 1));
  }
}

/** The smallest `k ≥ 0` with `2|n| ≤ d·2^k`, so `|n/(d 2^k)| ≤ 1/2`. */
function squarings(n: bigint, d: bigint): number {
  let k = 0;
  while (2n * abs(n) > d << BigInt(k)) k += 1;
  return k;
}

function expInterval(a: Arithmetic, n: bigint, d: bigint, terms: number | null): Iv {
  const k = squarings(n, d);
  let e = expSeries(a, n, d << BigInt(k), terms);
  for (let i = 0; i < k; i += 1) e = a.mul(e, e);
  return e;
}

/** The integer `k` with `2^(2k−1) ≤ r² ≤ 2^(2k+1)`, so `m = r/2^k ∈ [1/√2, √2]` (unique: √2 is irrational). */
function logShift(n: bigint, d: bigint): number {
  const aa = n * n;
  const bb = d * d;
  const estimate = bitsOf(n) - bitsOf(d);
  for (let k = estimate - 2; k <= estimate + 2; k += 1) {
    // bb·2^(2k) ≤ 2·aa  and  aa ≤ bb·2^(2k+1), with negative exponents moved to the other side
    const lower = k >= 0 ? (bb << BigInt(2 * k)) <= 2n * aa : bb <= (2n * aa) << BigInt(-2 * k);
    const upper = k >= 0 ? aa <= bb << BigInt(2 * k + 1) : (aa << BigInt(-2 * k)) <= bb << 1n;
    if (lower && upper) return k;
  }
  throw new Error('Internal: no shift found');
}

function logInterval(a: Arithmetic, n: bigint, d: bigint, terms: number | null): Iv {
  const k = logShift(n, d);
  const mn = k >= 0 ? n : n << BigInt(-k);
  const md = k >= 0 ? d << BigInt(k) : d;
  const part = a.mulRat(atanh(a, mn - md, mn + md, terms), 2n, 1n);
  if (k === 0) return part;
  const ln2 = a.mulRat(atanh(a, 1n, 3n, terms), 2n, 1n);
  return a.add(a.mulRat(ln2, BigInt(k), 1n), part);
}

function piInterval(a: Arithmetic, terms: number | null): Iv {
  return a.sub(a.mulRat(atanInverse(a, 5n, terms), 16n, 1n), a.mulRat(atanInverse(a, 239n, terms), 4n, 1n));
}

function evaluate(a: Arithmetic, spec: Spec, terms: number | null): Iv {
  if (spec.name === 'pi') return piInterval(a, terms);
  return spec.name === 'exp' ? expInterval(a, spec.n, spec.d, terms) : logInterval(a, spec.n, spec.d, terms);
}

/** Internal test hook: one series with a fixed term count and a stated precision (no guard bits, no width check). */
export function seriesEnclosure(
  series: 'atanInverse' | 'atanh' | 'exp' | 'expFull' | 'log' | 'pi', n: bigint, d: bigint, precisionBits: number, terms: number
): {lo: bigint; hi: bigint; p: number} {
  const arithmetic = new Arithmetic(precisionBits, {charge: () => true});
  const iv = series === 'atanInverse' ? atanInverse(arithmetic, n, terms)
    : series === 'atanh' ? atanh(arithmetic, n, d, terms)
      : series === 'exp' ? expSeries(arithmetic, n, d, terms)
        : series === 'expFull' ? expInterval(arithmetic, n, d, terms)
          : series === 'log' ? logInterval(arithmetic, n, d, terms)
            : piInterval(arithmetic, terms);
  return {lo: iv.lo, hi: iv.hi, p: precisionBits};
}

/** An open enclosure of width at most `width`, or `null` when the work or the 4096-bit reach runs out. */
function enclosureOf(spec: Spec, width: ExactRational, work: WorkCounter): OpenInterval | null {
  let p = Math.max(8, bitsOf(width.denominator) - bitsOf(width.numerator) + 1);
  if (spec.name === 'pi') p += 16;
  else if (spec.name === 'exp') p += 16 + squarings(spec.n, spec.d) + (spec.n > 0n ? Math.ceil(1.4427 * Number(spec.n / spec.d + 1n)) : 0);
  else p += 18 + bitsOf(BigInt(logShift(spec.n, spec.d)));
  for (; p <= MAXIMUM_BITS; p += PRECISION_STEP) {
    try {
      const iv = evaluate(new Arithmetic(p, work), spec, null);
      let {lo, hi} = iv;
      if (spec.name === 'exp' && lo < 0n) lo = 0n; // exp > 0 strictly, so the open interval (0, hi) still contains the value
      if (lo >= hi) { lo -= 1n; hi += 1n; }
      if (bitsOf(lo) > MAXIMUM_BITS || bitsOf(hi) > MAXIMUM_BITS) return null;
      if ((hi - lo) * width.denominator > width.numerator << BigInt(p)) continue; // too wide at this precision: retry
      const low = normalizeRational(lo, 1n << BigInt(p));
      const high = normalizeRational(hi, 1n << BigInt(p));
      return low && high ? Object.freeze({lo: low, hi: high}) : null;
    } catch (error) {
      if (error instanceof Stop) return null;
      throw error;
    }
  }
  return null;
}

const text = (spec: Spec): string => (spec.name === 'pi' ? 'pi' : `${spec.name}(${spec.d === 1n ? spec.n : `${spec.n}/${spec.d}`})`);
const tex = (spec: Spec): string => {
  if (spec.name === 'pi') return '\\pi';
  const argument = spec.d === 1n ? `${spec.n}` : `${spec.n < 0n ? '-' : ''}\\frac{${abs(spec.n)}}{${spec.d}}`;
  return `\\${spec.name}\\left(${argument}\\right)`;
};
const argumentOf = (spec: Spec): ExactRational | undefined => (spec.name === 'pi' ? undefined : Object.freeze({numerator: spec.n, denominator: spec.d}));

function build(spec: Spec, stored: OpenInterval): ConstantEndpoint {
  const midpoint = normalizeRational(
    stored.lo.numerator * stored.hi.denominator + stored.hi.numerator * stored.lo.denominator,
    2n * stored.lo.denominator * stored.hi.denominator
  )!;
  const label = `${text(spec)}≈${decimalText(midpoint)}`;
  const argument = argumentOf(spec);
  const endpoint: ConstantEndpoint = {
    kind: 'constant',
    name: spec.name,
    ...(argument ? {argument} : {}),
    enclosure: () => stored,
    enclose(width: ExactRational, work: WorkCounter): OpenInterval | null {
      return compareRationals(width, WIDTH_7) >= 0 ? stored : enclosureOf(spec, width, work);
    },
    sameValue(other: ExtensionEndpoint): boolean | undefined {
      if (other.kind !== 'constant') return undefined;
      const o = other as ConstantEndpoint;
      if (o.name === spec.name) {
        if (spec.name === 'pi') return true;
        return o.argument!.numerator === spec.n && o.argument!.denominator === spec.d;
      }
      if ((o.name === 'pi' && spec.name === 'log') || (o.name === 'log' && spec.name === 'pi')) return false; // e^pi is transcendental (Gelfond–Schneider)
      return undefined; // pi against exp(r), exp(r) against log(s): open
    },
    toString: () => label,
    toTex: () => `${tex(spec)}\\approx ${decimalText(midpoint)}`,
    toJSON: () => (spec.name === 'pi'
      ? {kind: 'constant', name: 'pi'}
      : {kind: 'constant', name: spec.name, argument: {numerator: spec.n.toString(), denominator: spec.d.toString()}})
  };
  return defineExtensionEndpoint(endpoint);
}

function construct(spec: Spec, work: WorkCounter): ConstantEndpoint {
  const stored = enclosureOf(spec, WIDTH_7, work);
  if (stored === null) throw new EndpointBudgetError(`The enclosure of ${text(spec)} ran out of budget`);
  return build(spec, stored);
}

const SUPPORTED = "supported constants: 'pi', 'e', 'exp' (rational argument) and 'log' (positive rational argument)";

function specOf(name: string, argument: unknown): Spec | RealSetEndpoint {
  if (name === 'pi' || name === 'e') {
    if (argument !== undefined) throw new TypeError(`'${name}' takes no argument`);
    return name === 'pi' ? {name: 'pi'} : {name: 'exp', n: 1n, d: 1n};
  }
  if (name !== 'exp' && name !== 'log') throw new RangeError(`Unsupported constant "${name}"; ${SUPPORTED}`);
  if (argument === undefined) throw new TypeError(`'${name}' needs a rational argument`);
  const parsed = parseRational(argument);
  if (parsed.kind === 'type') throw new TypeError('The argument must be a number, bigint, string or exact rational');
  if (parsed.kind !== 'ok') throw new RangeError('The argument is not an exact rational within the size bound');
  const {numerator: n, denominator: d} = parsed.value;
  if (bitsOf(n) > ARGUMENT_BITS || bitsOf(d) > ARGUMENT_BITS) throw new RangeError(`The argument exceeds ${ARGUMENT_BITS} bits`);
  if (name === 'exp') {
    if (n === 0n) return rationalEndpoint({numerator: 1n, denominator: 1n});
    if (abs(n) > MAXIMUM_EXP_ARGUMENT * d) throw new RangeError(`exp is supported for |r| <= ${MAXIMUM_EXP_ARGUMENT}`);
    return {name: 'exp', n, d};
  }
  if (n <= 0n) throw new RangeError('log needs a positive argument');
  if (n === d) return rationalEndpoint({numerator: 0n, denominator: 1n});
  return {name: 'log', n, d};
}

/**
 * `pi`, `e`, `exp(r)` or `log(r)` as a RealSet endpoint with certified enclosures. `maxWork` (E2 `PolynomialWork` units, default
 * 5,000,000) covers the construction; running out is an `EndpointBudgetError`. `exp(0)` and `log(1)` are the rationals 1 and 0.
 */
export function transcendentalConstant(
  name: 'pi' | 'e' | 'exp' | 'log', argument?: unknown, options: {maxWork?: number} = {}
): RealSetEndpoint {
  const maximum = options.maxWork ?? DEFAULT_CONSTRUCTION_WORK;
  if (!Number.isSafeInteger(maximum) || maximum < 0) throw new RangeError('maxWork must be a nonnegative safe integer');
  return constantEndpointWithWork(name, argument, new CountingWork(maximum));
}

export function constantEndpointWithWork(
  name: 'pi' | 'e' | 'exp' | 'log', argument: unknown, work: WorkCounter
): RealSetEndpoint {
  const spec = specOf(name, argument);
  return 'kind' in spec ? spec : construct(spec, work);
}

const INTEGER = /^-?(0|[1-9]\d*)$/;

/** Revives an untrusted `{kind: 'constant', name, argument?}` document, charging the caller's work counter. */
export function reviveConstant(json: unknown, counter: WorkCounter = new CountingWork(DEFAULT_CONSTRUCTION_WORK)): ConstantEndpoint {
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw new TypeError('A constant endpoint must be an object');
  const record = json as Record<string, unknown>;
  const keys = Object.keys(record).sort().join(',');
  const name = record.name;
  if (name === 'pi') {
    if (keys !== 'kind,name') throw new TypeError('A pi endpoint must have exactly the keys kind, name');
    return construct({name: 'pi'}, counter);
  }
  if (name !== 'exp' && name !== 'log') throw new TypeError('The constant name must be pi, exp or log');
  if (keys !== 'argument,kind,name') throw new TypeError('An exp or log endpoint must have exactly the keys kind, name, argument');
  const argument = record.argument as Record<string, unknown> | null;
  if (!argument || typeof argument !== 'object' || Object.keys(argument).sort().join(',') !== 'denominator,numerator') {
    throw new TypeError('The argument must have exactly the keys numerator, denominator');
  }
  if (typeof argument.numerator !== 'string' || !INTEGER.test(argument.numerator) || typeof argument.denominator !== 'string' || !/^[1-9]\d*$/.test(argument.denominator)) {
    throw new TypeError('The argument must be decimal integer strings with a positive denominator');
  }
  if (argument.numerator.length > 400 || argument.denominator.length > 400) throw new RangeError('The argument exceeds the size bound');
  const n = BigInt(argument.numerator);
  const d = BigInt(argument.denominator);
  let a = abs(n);
  let b = d;
  while (b !== 0n) [a, b] = [b, a % b];
  if (a !== 1n) throw new RangeError('The argument must be a reduced fraction');
  const spec = specOf(name, {numerator: n, denominator: d});
  if ('kind' in spec) throw new RangeError(`${name}(${argument.numerator}/${argument.denominator}) is a rational, not a constant endpoint`);
  return construct(spec, counter);
}
