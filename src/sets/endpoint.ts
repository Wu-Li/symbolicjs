// E4.1a/b: endpoints of a RealSet: exact rationals, infinities and branded extension endpoints (algebraic, later
// certified constants), the core work counter and the dispatcher that orders any two endpoints.
// See docs/roadmap/epic-4-real-sets-and-inequalities.md (E4.1b).
import {compareRationals, normalizeRational, parseRational} from '../core/exact-rational.js';
import type {ExactRational} from '../core/exact-rational.js';

export interface InfinityEndpoint {readonly kind: 'infinity'; readonly sign: -1 | 1}
export interface RationalEndpoint {readonly kind: 'rational'; readonly value: ExactRational}
export type CoreEndpoint = InfinityEndpoint | RationalEndpoint;

/** An open rational interval `(lo, hi)`, `lo < hi`, that contains an endpoint's value strictly. */
export interface OpenInterval {readonly lo: ExactRational; readonly hi: ExactRational}

/** A deterministic work counter in the extension's units; `charge` returns false once the budget is exhausted. */
export interface WorkCounter {charge(units: number): boolean}

/**
 * An extension endpoint (see `defineExtensionEndpoint`, internal). `enclosure()` is stored, total and pure.
 * `enclose(width, work)` is pure and deterministic: an open interval of width at most `width` that contains the value
 * strictly, or `null` when `work` is exhausted. `sameValue` is `true`/`false` for same-kind canonical forms and
 * `undefined` when it cannot say.
 */
export interface ExtensionEndpoint {
  readonly kind: string;
  enclosure(): OpenInterval;
  enclose(width: ExactRational, work: WorkCounter): OpenInterval | null;
  sameValue(other: ExtensionEndpoint): boolean | undefined;
  toString(): string;
  toTex(): string;
  toJSON(): {readonly kind: string; readonly [key: string]: unknown};
}

/** An open union: `kind` will gain members (certified constants). */
export type RealSetEndpoint = CoreEndpoint | ExtensionEndpoint;

/** What the public constructors, `contains` and `fromJSON` accept as an endpoint. */
export type RealSetInput = number | bigint | string | ExactRational | RealSetEndpoint;

export type Ordering = -1 | 0 | 1;
/** The order of two endpoints; `'undecided'` when the work budget cannot decide it. */
export type EndpointOrdering = Ordering | 'undecided';

export const NEGATIVE_INFINITY: InfinityEndpoint = Object.freeze({kind: 'infinity', sign: -1});
export const POSITIVE_INFINITY: InfinityEndpoint = Object.freeze({kind: 'infinity', sign: 1});

const BRAND = new WeakSet<object>();

/** Registers an immutable extension endpoint (internal: not a public export). */
export function defineExtensionEndpoint<T extends ExtensionEndpoint>(endpoint: T): T {
  if (typeof endpoint.kind !== 'string' || endpoint.kind === '' || endpoint.kind === 'infinity' || endpoint.kind === 'rational') {
    throw new TypeError('An extension endpoint needs its own kind');
  }
  Object.freeze(endpoint);
  BRAND.add(endpoint);
  return endpoint;
}

export const isExtensionEndpoint = (value: unknown): value is ExtensionEndpoint =>
  typeof value === 'object' && value !== null && BRAND.has(value);

export const isInfinity = (endpoint: RealSetEndpoint): endpoint is InfinityEndpoint => endpoint.kind === 'infinity';
export const isRational = (endpoint: RealSetEndpoint): endpoint is RationalEndpoint => endpoint.kind === 'rational';
export const isCoreEndpoint = (endpoint: RealSetEndpoint): endpoint is CoreEndpoint =>
  endpoint.kind === 'infinity' || endpoint.kind === 'rational';

/** A counter with a maximum; the dispatcher and the extensions charge it. */
export class CountingWork implements WorkCounter {
  used = 0;
  constructor(readonly maximum: number) {}
  charge(units: number): boolean {
    this.used += units;
    return this.used <= this.maximum;
  }
}

/** Default budgets in `PolynomialWork` units: comparisons and set operations; construction and revival. */
export const DEFAULT_COMPARISON_WORK = 100_000;
export const DEFAULT_CONSTRUCTION_WORK = 5_000_000;

const MAXIMUM_BITS = 4096;
const bitLength = (value: bigint) => (value < 0n ? -value : value).toString(2).length;

function compareCore(left: CoreEndpoint, right: CoreEndpoint): Ordering {
  if (left.kind === 'infinity' || right.kind === 'infinity') {
    const l = left.kind === 'infinity' ? left.sign : 0;
    const r = right.kind === 'infinity' ? right.sign : 0;
    return l === r ? 0 : l < r ? -1 : 1;
  }
  return compareRationals(left.value, right.value);
}

const subtract = (a: ExactRational, b: ExactRational) =>
  normalizeRational(a.numerator * b.denominator - b.numerator * a.denominator, a.denominator * b.denominator);
const multiply = (a: ExactRational, b: ExactRational) => normalizeRational(a.numerator * b.numerator, a.denominator * b.denominator);

function validInterval(interval: OpenInterval | null, width: ExactRational | null): interval is OpenInterval {
  if (!interval || typeof interval !== 'object' || typeof interval.lo?.numerator !== 'bigint' || typeof interval.hi?.numerator !== 'bigint') return false;
  if (compareRationals(interval.lo, interval.hi) >= 0) return false;
  if (width === null) return true;
  const span = subtract(interval.hi, interval.lo);
  return span !== null && compareRationals(span, width) <= 0;
}

/**
 * The order of two endpoints, total for rationals and infinities. With an extension the arguments are put in canonical order
 * (core kinds first, then the `kind` string, then the canonical `toJSON` string) so the answer and the work are identical for
 * `(a, b)` and `(b, a)`; equal kind and equal key is `0`. Stored open enclosures decide a disjoint pair; otherwise `enclose` is
 * called in rounds on the schedule `w0 = half the widest enclosure width`, `w <- w^2` (cost linear in the digits). The dispatcher
 * charges one unit per round itself and checks every `enclose` result; it never catches exceptions.
 */
export function compareEndpoints(left: RealSetEndpoint, right: RealSetEndpoint, work?: WorkCounter): EndpointOrdering {
  if (isCoreEndpoint(left) && isCoreEndpoint(right)) return compareCore(left, right);
  if (isInfinity(left)) return left.sign;
  if (isInfinity(right)) return right.sign === 1 ? -1 : 1;
  const counter = work ?? new CountingWork(DEFAULT_COMPARISON_WORK);

  // Canonical order.
  let flip = false;
  let x = left;
  let y = right;
  const rank = (e: RealSetEndpoint) => (isCoreEndpoint(e) ? 0 : 1);
  if (rank(x) > rank(y)) flip = true;
  else if (rank(x) === rank(y)) {
    const ex = x as ExtensionEndpoint;
    const ey = y as ExtensionEndpoint;
    if (ex.kind === ey.kind) {
      const kx = JSON.stringify(ex.toJSON());
      const ky = JSON.stringify(ey.toJSON());
      if (kx === ky) return 0;
      if (kx > ky) flip = true;
    } else if (ex.kind > ey.kind) flip = true;
  }
  if (flip) [x, y] = [y, x];

  const result = decide(x, y, counter);
  return result === 'undecided' ? result : flip ? (result === -1 ? 1 : result === 1 ? -1 : 0) : result;
}

function decide(x: RealSetEndpoint, y: RealSetEndpoint, work: WorkCounter): EndpointOrdering {
  if (!isCoreEndpoint(x) && !isCoreEndpoint(y) && x.kind === y.kind && x.sameValue(y) === true) return 0;
  const interval = (e: RealSetEndpoint): OpenInterval => {
    if (isCoreEndpoint(e)) {
      const value = (e as RationalEndpoint).value;
      return {lo: value, hi: value};
    }
    return e.enclosure();
  };
  let ix = interval(x);
  let iy = interval(y);
  let width: ExactRational | null = null;
  for (;;) {
    if (compareRationals(ix.hi, iy.lo) <= 0) return -1;
    if (compareRationals(iy.hi, ix.lo) <= 0) return 1;
    if (!work.charge(1)) return 'undecided';
    if (width === null) {
      let widest: ExactRational | null = null;
      for (const e of [x, y]) {
        if (isCoreEndpoint(e)) continue;
        const enclosure = e.enclosure();
        const span = subtract(enclosure.hi, enclosure.lo);
        if (span !== null && (widest === null || compareRationals(span, widest) > 0)) widest = span;
      }
      width = widest === null ? null : normalizeRational(widest.numerator, widest.denominator * 2n);
    } else {
      const one = {numerator: 1n, denominator: 1n};
      width = compareRationals(width, one) < 0
        ? multiply(width, width)
        : normalizeRational(width.numerator, width.denominator * 2n);
    }
    if (width === null || bitLength(width.denominator) > MAXIMUM_BITS) return 'undecided';
    if (!isCoreEndpoint(x)) {
      const next = x.enclose(width, work);
      if (!validInterval(next, width)) return 'undecided';
      ix = next;
    }
    if (!isCoreEndpoint(y)) {
      const next = y.enclose(width, work);
      if (!validInterval(next, width)) return 'undecided';
      iy = next;
    }
  }
}

/** Whether two endpoints denote one value, without a budget: structural for rationals, infinities and same-kind canonical forms. */
export function equalEndpoints(left: RealSetEndpoint, right: RealSetEndpoint, work?: WorkCounter): boolean | 'undecided' {
  if (isCoreEndpoint(left) && isCoreEndpoint(right)) return compareCore(left, right) === 0;
  if (!isCoreEndpoint(left) && !isCoreEndpoint(right) && left.kind === right.kind) {
    const same = left.sameValue(right);
    if (typeof same === 'boolean') return same;
  }
  const order = compareEndpoints(left, right, work);
  return order === 'undecided' ? order : order === 0;
}

export function rationalEndpoint(value: ExactRational): RationalEndpoint {
  return Object.freeze({kind: 'rational', value: Object.freeze({numerator: value.numerator, denominator: value.denominator})});
}

/** Reads one endpoint input (see `parseRational`); `±Infinity` and `'±Infinity'` are the infinite endpoints. */
export function endpointFromInput(input: unknown): RealSetEndpoint {
  if (input === Infinity) return POSITIVE_INFINITY;
  if (input === -Infinity) return NEGATIVE_INFINITY;
  if (isExtensionEndpoint(input)) return input;
  if (typeof input === 'string') {
    const text = input.trim();
    if (text === 'Infinity' || text === '+Infinity') return POSITIVE_INFINITY;
    if (text === '-Infinity') return NEGATIVE_INFINITY;
  }
  if (input && typeof input === 'object') {
    const candidate = input as {kind?: unknown; sign?: unknown; value?: unknown};
    if (candidate.kind === 'infinity' && (candidate.sign === 1 || candidate.sign === -1)) {
      return candidate.sign === 1 ? POSITIVE_INFINITY : NEGATIVE_INFINITY;
    }
    if (candidate.kind === 'rational' && candidate.value) return endpointFromInput(candidate.value);
    if (typeof candidate.kind === 'string') {
      throw new TypeError('An extension endpoint must be created by its constructor (a JSON-shaped endpoint is not accepted)');
    }
  }
  const parsed = parseRational(input);
  switch (parsed.kind) {
    case 'ok': return rationalEndpoint(parsed.value);
    case 'malformed': throw new RangeError('The endpoint is not an exact rational');
    case 'bound': throw new RangeError('The endpoint exceeds the exact-rational size bound (4096 bits)');
    default: throw new TypeError('An endpoint must be a number, bigint, string, exact rational or infinity');
  }
}
