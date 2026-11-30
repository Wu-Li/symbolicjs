// E4.1a: endpoints of a RealSet (exact rationals and infinities). See docs/roadmap/epic-4-real-sets-and-inequalities.md.
import {compareRationals, parseRational} from '../core/exact-rational.js';
import type {ExactRational} from '../core/exact-rational.js';

export interface InfinityEndpoint {readonly kind: 'infinity'; readonly sign: -1 | 1}
export interface RationalEndpoint {readonly kind: 'rational'; readonly value: ExactRational}
/** An open union: `kind` will gain members (algebraic and certified endpoints) in later releases. */
export type RealSetEndpoint = InfinityEndpoint | RationalEndpoint;

/** What the public constructors, `contains` and `fromJSON` accept as an endpoint. */
export type RealSetInput = number | bigint | string | ExactRational | RealSetEndpoint;

export const NEGATIVE_INFINITY: InfinityEndpoint = Object.freeze({kind: 'infinity', sign: -1});
export const POSITIVE_INFINITY: InfinityEndpoint = Object.freeze({kind: 'infinity', sign: 1});

/** The order of two endpoints (total for rationals and infinities). */
export type EndpointComparator = (left: RealSetEndpoint, right: RealSetEndpoint) => -1 | 0 | 1;

export const compareEndpoints: EndpointComparator = (left, right) => {
  if (left.kind === 'infinity' || right.kind === 'infinity') {
    const l = left.kind === 'infinity' ? left.sign : 0;
    const r = right.kind === 'infinity' ? right.sign : 0;
    return l === r ? 0 : l < r ? -1 : 1;
  }
  return compareRationals(left.value, right.value);
};

export function rationalEndpoint(value: ExactRational): RationalEndpoint {
  return Object.freeze({kind: 'rational', value: Object.freeze({numerator: value.numerator, denominator: value.denominator})});
}

/** Reads one endpoint input (see `parseRational`); `±Infinity` and `'±Infinity'` are the infinite endpoints. */
export function endpointFromInput(input: unknown): RealSetEndpoint {
  if (input === Infinity) return POSITIVE_INFINITY;
  if (input === -Infinity) return NEGATIVE_INFINITY;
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
  }
  const parsed = parseRational(input);
  switch (parsed.kind) {
    case 'ok': return rationalEndpoint(parsed.value);
    case 'malformed': throw new RangeError('The endpoint is not an exact rational');
    case 'bound': throw new RangeError('The endpoint exceeds the exact-rational size bound (4096 bits)');
    default: throw new TypeError('An endpoint must be a number, bigint, string, exact rational or infinity');
  }
}
