// E4.1a: the immutable RealSet over exact rational and infinite endpoints.
// See docs/roadmap/epic-4-real-sets-and-inequalities.md (E4.1a). A RealSet denotes exactly the union of its pieces;
// the operations are set-theoretic with no tolerance and no floating point.
import {normalizeRational} from '../core/exact-rational.js';
import type {ExactRational} from '../core/exact-rational.js';
import {
  CountingWork, DEFAULT_COMPARISON_WORK, DEFAULT_CONSTRUCTION_WORK, NEGATIVE_INFINITY, POSITIVE_INFINITY, compareEndpoints,
  endpointFromInput, equalEndpoints, isCoreEndpoint, isInfinity, isRational, rationalEndpoint
} from './endpoint.js';
import type {
  EndpointOrdering, ExtensionEndpoint, OpenInterval, Ordering, RealSetEndpoint, RealSetInput, WorkCounter
} from './endpoint.js';
import * as ops from './operations.js';
import type {RealSetPiece} from './operations.js';
import {approxComplement, approxDifference, approxIntersect, approxOf, approxUnion, rationalOrder, uncertain} from './approx.js';
import type {Approx} from './approx.js';

export type {ExactRational, ExtensionEndpoint, OpenInterval, RealSetEndpoint, RealSetInput, RealSetPiece, WorkCounter};
export {DEFAULT_COMPARISON_WORK, DEFAULT_CONSTRUCTION_WORK};

/** Optional last argument of the operations that compare endpoints: the work budget in `PolynomialWork` units. */
export interface RealSetOptions {
  readonly maxWork?: number;
}

/** Internal: the caller's own counter (E4.2 threads one budget through a whole operation). */
export interface InternalSetOptions extends RealSetOptions {
  readonly work?: CountingWork;
}

/** Thrown by a public operation when the budget cannot decide an order of two endpoints. */
export class RealSetComparisonError extends RangeError {
  readonly code = 'undecided-comparison' as const;
  constructor(readonly endpoints: readonly [string, string], readonly workUsed: number) {
    super(`Cannot order the endpoints ${endpoints[0]} and ${endpoints[1]} within the work budget (${workUsed} units used)`);
    this.name = 'RealSetComparisonError';
  }
}

class Undecided extends Error {
  constructor(readonly left: RealSetEndpoint, readonly right: RealSetEndpoint) { super('undecided'); }
}

export interface RealSetEndpointJSON {
  readonly kind: string;
  readonly sign?: -1 | 1;
  readonly numerator?: string;
  readonly denominator?: string;
  readonly [key: string]: unknown;
}
export interface RealSetPieceJSON {
  readonly lo: RealSetEndpointJSON;
  readonly loClosed: boolean;
  readonly hi: RealSetEndpointJSON;
  readonly hiClosed: boolean;
}
export interface RealSetJSON {
  readonly kind: 'real-set';
  readonly version: 1;
  readonly pieces: readonly RealSetPieceJSON[];
}
export interface RealSetPieceInput {
  readonly lo: RealSetInput;
  readonly hi: RealSetInput;
  /** Defaults to closed at a finite endpoint (an infinite endpoint is always open). */
  readonly loClosed?: boolean;
  readonly hiClosed?: boolean;
}

const TOKEN = Symbol('RealSet');

function counter(options: InternalSetOptions | undefined, fallback: number): CountingWork {
  if (options?.work) return options.work;
  const maximum = options?.maxWork ?? fallback;
  if (!Number.isSafeInteger(maximum) || maximum < 0) throw new RangeError('maxWork must be a nonnegative safe integer');
  return new CountingWork(maximum);
}

const strictOrder = (work: CountingWork) => (left: RealSetEndpoint, right: RealSetEndpoint): Ordering => {
  const order = compareEndpoints(left, right, work);
  if (order === 'undecided') throw new Undecided(left, right);
  return order;
};

const strictEqual = (work: CountingWork) => (left: RealSetEndpoint, right: RealSetEndpoint): boolean => {
  const same = equalEndpoints(left, right, work);
  if (same === 'undecided') throw new Undecided(left, right);
  return same;
};

function guarded<T>(work: CountingWork, run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (error instanceof Undecided) {
      throw new RealSetComparisonError([printEndpoint(error.left), printEndpoint(error.right)], work.used);
    }
    throw error;
  }
}

const printEndpoint = (endpoint: RealSetEndpoint): string => {
  if (!isCoreEndpoint(endpoint)) return endpoint.toString();
  if (isInfinity(endpoint)) return endpoint.sign === 1 ? 'Infinity' : '-Infinity';
  const {numerator, denominator} = (endpoint as {value: ExactRational}).value;
  return denominator === 1n ? `${numerator}` : `${numerator}/${denominator}`;
};

const texEndpoint = (endpoint: RealSetEndpoint): string => {
  if (!isCoreEndpoint(endpoint)) return endpoint.toTex();
  if (isInfinity(endpoint)) return endpoint.sign === 1 ? '\\infty' : '-\\infty';
  const {numerator, denominator} = (endpoint as {value: ExactRational}).value;
  if (denominator === 1n) return `${numerator}`;
  return `${numerator < 0n ? '-' : ''}\\frac{${numerator < 0n ? -numerator : numerator}}{${denominator}}`;
};

/** Structural identity without a budget: rationals and infinities by value, extension endpoints by `sameValue`. */
function sameStructure(left: RealSetEndpoint, right: RealSetEndpoint): boolean {
  if (isCoreEndpoint(left) && isCoreEndpoint(right)) return compareEndpoints(left, right) === 0;
  if (!isCoreEndpoint(left) && !isCoreEndpoint(right) && left.kind === right.kind) return left.sameValue(right) === true;
  return false;
}

const isPoint = (p: RealSetPiece): boolean => p.loClosed && p.hiClosed && sameStructure(p.lo, p.hi);

function validatePiece(lo: RealSetEndpoint, loClosed: boolean, hi: RealSetEndpoint, hiClosed: boolean, compare: ops.Cmp): RealSetPiece {
  if ((isInfinity(lo) && loClosed) || (isInfinity(hi) && hiClosed)) throw new RangeError('An infinite endpoint is always open');
  const candidate = ops.piece(lo, loClosed, hi, hiClosed);
  if (ops.isEmptyPiece(candidate, compare)) throw new RangeError('A piece must be non-empty: lo < hi, or lo = hi with both ends closed');
  return candidate;
}

function make(pieces: readonly RealSetPiece[]): RealSet {
  return new RealSet(TOKEN, pieces);
}

export class RealSet {
  readonly #pieces: readonly RealSetPiece[];

  /** Not constructible directly: use `RealSet.empty()`, `all()`, `point()`, `interval()`, `from()` or `fromJSON()`. */
  constructor(token: symbol, pieces: readonly RealSetPiece[]) {
    if (token !== TOKEN) throw new TypeError('Use RealSet.empty(), RealSet.interval(), RealSet.from() or RealSet.fromJSON()');
    this.#pieces = Object.freeze([...pieces]);
    Object.freeze(this);
  }

  static empty(): RealSet {
    return make([]);
  }

  static all(): RealSet {
    return make([ops.piece(NEGATIVE_INFINITY, false, POSITIVE_INFINITY, false)]);
  }

  static point(x: RealSetInput): RealSet {
    const endpoint = endpointFromInput(x);
    if (isInfinity(endpoint)) throw new RangeError('A point of the real line is finite');
    return make([ops.piece(endpoint, true, endpoint, true)]);
  }

  static interval(lo: RealSetInput, hi: RealSetInput, options: {loClosed?: boolean; hiClosed?: boolean; maxWork?: number} = {}): RealSet {
    return RealSet.from([{lo, hi, ...(options.loClosed !== undefined ? {loClosed: options.loClosed} : {}), ...(options.hiClosed !== undefined ? {hiClosed: options.hiClosed} : {})}], options);
  }

  static from(pieces: Iterable<RealSetPieceInput>, options?: RealSetOptions): RealSet {
    const work = counter(options, DEFAULT_COMPARISON_WORK);
    return guarded(work, () => {
      const compare = strictOrder(work);
      const built: RealSetPiece[] = [];
      for (const input of pieces) {
        if (!input || typeof input !== 'object') throw new TypeError('A piece must be an object {lo, hi, loClosed?, hiClosed?}');
        const lo = endpointFromInput(input.lo);
        const hi = endpointFromInput(input.hi);
        built.push(validatePiece(lo, input.loClosed ?? !isInfinity(lo), hi, input.hiClosed ?? !isInfinity(hi), compare));
      }
      return make(ops.normalize(built, compare));
    });
  }

  /**
   * Restores a set from `toJSON()` output. A non-core endpoint kind is revived by `math.realSetEndpoints` (installed by
   * `symbolicjs/inequalities`); the document must already be in normal form (as `toJSON` writes it).
   */
  static fromJSON(json: unknown, math?: unknown, options?: RealSetOptions): RealSet {
    const keysOf = (value: unknown, expected: readonly string[], what: string): Record<string, unknown> => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`${what} must be an object`);
      const actual = Object.keys(value);
      if (actual.length !== expected.length || !expected.every((key) => actual.includes(key))) {
        throw new TypeError(`${what} must have exactly the keys ${expected.join(', ')}`);
      }
      return value as Record<string, unknown>;
    };
    const document = keysOf(json, ['kind', 'version', 'pieces'], 'A RealSet document');
    if (document.kind !== 'real-set') throw new TypeError('Not a real-set document');
    if (document.version !== 1) throw new TypeError(`Unsupported real-set document version ${String(document.version)}`);
    if (!Array.isArray(document.pieces)) throw new TypeError('pieces must be an array');
    const work = counter(options, DEFAULT_CONSTRUCTION_WORK);
    const readEndpoint = (value: unknown): RealSetEndpoint => {
      const kind = value && typeof value === 'object' ? (value as {kind?: unknown}).kind : undefined;
      if (kind === 'infinity') {
        const e = keysOf(value, ['kind', 'sign'], 'An infinity endpoint');
        if (e.sign !== 1 && e.sign !== -1) throw new TypeError('An infinity endpoint needs sign 1 or -1');
        return e.sign === 1 ? POSITIVE_INFINITY : NEGATIVE_INFINITY;
      }
      if (kind === 'rational') {
        const e = keysOf(value, ['kind', 'numerator', 'denominator'], 'A rational endpoint');
        if (typeof e.numerator !== 'string' || !/^-?(0|[1-9]\d*)$/.test(e.numerator)) throw new TypeError('A rational numerator must be a decimal integer string');
        if (typeof e.denominator !== 'string' || !/^(0|[1-9]\d*)$/.test(e.denominator)) throw new TypeError('A rational denominator must be a decimal integer string');
        if (BigInt(e.denominator) === 0n) throw new RangeError('A rational denominator must not be zero');
        const reduced = normalizeRational(BigInt(e.numerator), BigInt(e.denominator));
        if (reduced === null) throw new RangeError('The endpoint exceeds the exact-rational size bound (4096 bits)');
        return rationalEndpoint(reduced);
      }
      if (typeof kind !== 'string') throw new TypeError('An endpoint kind is missing');
      const registry = (math as {realSetEndpoints?: unknown} | undefined)?.realSetEndpoints;
      const entry = registry && typeof registry === 'object' && Object.hasOwn(registry, kind)
        ? (registry as Record<string, {reviver?: (json: unknown, work: WorkCounter) => RealSetEndpoint}>)[kind]
        : undefined;
      if (!entry || typeof entry.reviver !== 'function') {
        throw new TypeError(`The endpoint kind "${kind}" is unsupported (install symbolicjs/inequalities and pass its math instance)`);
      }
      const revived = entry.reviver(value, work);
      if (!revived || typeof revived !== 'object' || (isCoreEndpoint(revived) ? false : revived.kind !== kind)) {
        throw new TypeError(`The reviver for "${kind}" returned an unexpected value`);
      }
      return revived;
    };
    return guarded(work, () => {
      const compare = strictOrder(work);
      const built = (document.pieces as unknown[]).map((entry: unknown) => {
        const p = keysOf(entry, ['lo', 'loClosed', 'hi', 'hiClosed'], 'A piece');
        if (typeof p.loClosed !== 'boolean' || typeof p.hiClosed !== 'boolean') throw new TypeError('Piece closedness must be boolean');
        return validatePiece(readEndpoint(p.lo), p.loClosed, readEndpoint(p.hi), p.hiClosed, compare);
      });
      built.forEach((current: RealSetPiece, index: number) => {
        if (index === 0) return;
        const previous = built[index - 1]!;
        const gap = compare(previous.hi, current.lo);
        if (!(gap < 0 || (gap === 0 && !previous.hiClosed && !current.loClosed))) {
          throw new RangeError('The pieces are not in normal form (sorted, disjoint and non-adjacent)');
        }
      });
      return make(built);
    });
  }

  get pieces(): readonly RealSetPiece[] {
    return this.#pieces;
  }

  isEmpty(): boolean {
    return this.#pieces.length === 0;
  }

  contains(x: RealSetInput, options?: RealSetOptions): boolean {
    const endpoint = endpointFromInput(x);
    if (isInfinity(endpoint)) throw new RangeError('Infinity is not a point of the real line');
    const work = counter(options, DEFAULT_COMPARISON_WORK);
    return guarded(work, () => ops.contains(this.#pieces, endpoint, strictOrder(work)));
  }

  union(other: RealSet, options?: RealSetOptions): RealSet {
    const work = counter(options, DEFAULT_COMPARISON_WORK);
    return guarded(work, () => make(ops.union(this.#pieces, piecesOf(other), strictOrder(work))));
  }

  intersect(other: RealSet, options?: RealSetOptions): RealSet {
    const work = counter(options, DEFAULT_COMPARISON_WORK);
    return guarded(work, () => make(ops.intersect(this.#pieces, piecesOf(other), strictOrder(work))));
  }

  difference(other: RealSet, options?: RealSetOptions): RealSet {
    const work = counter(options, DEFAULT_COMPARISON_WORK);
    return guarded(work, () => make(ops.difference(this.#pieces, piecesOf(other), strictOrder(work))));
  }

  /** The complement in ℝ: no endpoint comparison is made. */
  complement(): RealSet {
    return make(ops.complement(this.#pieces));
  }

  equals(other: RealSet, options?: RealSetOptions): boolean {
    const work = counter(options, DEFAULT_COMPARISON_WORK);
    return guarded(work, () => ops.equal(this.#pieces, piecesOf(other), strictEqual(work)));
  }

  isSubsetOf(other: RealSet, options?: RealSetOptions): boolean {
    const work = counter(options, DEFAULT_COMPARISON_WORK);
    return guarded(work, () => ops.difference(this.#pieces, piecesOf(other), strictOrder(work)).length === 0);
  }

  toString(): string {
    if (this.#pieces.length === 0) return '∅';
    return this.#pieces.map((p) => isPoint(p)
      ? `{${printEndpoint(p.lo)}}`
      : `${p.loClosed ? '[' : '('}${printEndpoint(p.lo)}, ${printEndpoint(p.hi)}${p.hiClosed ? ']' : ')'}`).join(' ∪ ');
  }

  toTex(): string {
    if (this.#pieces.length === 0) return '\\varnothing';
    return this.#pieces.map((p) => isPoint(p)
      ? `\\{${texEndpoint(p.lo)}\\}`
      : `${p.loClosed ? '[' : '('}${texEndpoint(p.lo)}, ${texEndpoint(p.hi)}${p.hiClosed ? ']' : ')'}`).join(' \\cup ');
  }

  toJSON(): RealSetJSON {
    const endpoint = (e: RealSetEndpoint): RealSetEndpointJSON => {
      if (!isCoreEndpoint(e)) return e.toJSON();
      return isInfinity(e)
        ? {kind: 'infinity', sign: e.sign}
        : {kind: 'rational', numerator: e.value.numerator.toString(), denominator: e.value.denominator.toString()};
    };
    return {
      kind: 'real-set',
      version: 1,
      pieces: this.#pieces.map((p) => ({lo: endpoint(p.lo), loClosed: p.loClosed, hi: endpoint(p.hi), hiClosed: p.hiClosed}))
    };
  }
}

function piecesOf(other: unknown): readonly RealSetPiece[] {
  if (!(other instanceof RealSet)) throw new TypeError('A RealSet was expected');
  return other.pieces;
}

// ---- Internal: outcomes with partial results and three-valued predicates (not exported from any entry). ----

/** A set known only to lie between `inside` and `inside ∪ undecided` (both with rational endpoints only). */
export interface PartialSet {
  readonly inside: RealSet;
  readonly undecided: RealSet;
}
export type SetOperand = RealSet | PartialSet;
export type SetOutcome =
  | {readonly kind: 'set'; readonly value: RealSet}
  | {readonly kind: 'partial'; readonly inside: RealSet; readonly undecided: RealSet};

/** Internal: a set from pieces already in certified normal form (sorted, disjoint, non-adjacent); no comparison is made. */
export function fromNormalizedPieces(pieces: readonly RealSetPiece[]): RealSet {
  return make(pieces);
}

function operandApprox(operand: SetOperand): Approx {
  if (operand instanceof RealSet) return approxOf(operand.pieces);
  const inside = approxOf(operand.inside.pieces);
  const unknown = approxOf(operand.undecided.pieces);
  return {under: inside.under, over: ops.union(inside.over, unknown.over, rationalOrder)};
}

function outcomeOf(approx: Approx): SetOutcome {
  const unknown = uncertain(approx);
  return unknown.length === 0
    ? {kind: 'set', value: make(approx.under)}
    : {kind: 'partial', inside: make(approx.under), undecided: make(unknown)};
}

/**
 * One set operation that never throws on an undecided comparison: the exact result when the budget decides every
 * comparison and no operand is partial, otherwise the sound under/over approximation (`inside ⊆ truth ⊆ inside ∪ undecided`).
 */
export function operate(
  operation: 'union' | 'intersect' | 'difference' | 'complement', left: SetOperand, right?: SetOperand, options?: InternalSetOptions
): SetOutcome {
  const work = counter(options, DEFAULT_COMPARISON_WORK);
  const exact = left instanceof RealSet && (operation === 'complement' || right instanceof RealSet);
  if (exact) {
    try {
      const compare = strictOrder(work);
      const a = (left as RealSet).pieces;
      const b = right instanceof RealSet ? right.pieces : [];
      const pieces = operation === 'union' ? ops.union(a, b, compare)
        : operation === 'intersect' ? ops.intersect(a, b, compare)
          : operation === 'difference' ? ops.difference(a, b, compare)
            : ops.complement(a);
      return {kind: 'set', value: make(pieces)};
    } catch (error) {
      if (!(error instanceof Undecided)) throw error;
    }
  }
  const a = operandApprox(left);
  const b = right === undefined ? a : operandApprox(right);
  return outcomeOf(
    operation === 'union' ? approxUnion(a, b)
      : operation === 'intersect' ? approxIntersect(a, b)
        : operation === 'difference' ? approxDifference(a, b)
          : approxComplement(a)
  );
}

/** Three-valued membership: `true`/`false` only when decided, `'undecided'` otherwise. */
export function containsTri(set: SetOperand, x: RealSetInput, options?: RealSetOptions): boolean | 'undecided' {
  const endpoint = endpointFromInput(x);
  if (isInfinity(endpoint)) throw new RangeError('Infinity is not a point of the real line');
  const work = counter(options, DEFAULT_COMPARISON_WORK);
  if (set instanceof RealSet) {
    try { return ops.contains(set.pieces, endpoint, strictOrder(work)); } catch (error) { if (!(error instanceof Undecided)) throw error; }
  }
  if (!isRational(endpoint)) return 'undecided';
  const approx = operandApprox(set);
  if (ops.contains(approx.under, endpoint, rationalOrder)) return true;
  return ops.contains(approx.over, endpoint, rationalOrder) ? 'undecided' : false;
}

export function subsetTri(a: SetOperand, b: SetOperand, options?: RealSetOptions): boolean | 'undecided' {
  const work = counter(options, DEFAULT_COMPARISON_WORK);
  if (a instanceof RealSet && b instanceof RealSet) {
    try { return ops.difference(a.pieces, b.pieces, strictOrder(work)).length === 0; } catch (error) { if (!(error instanceof Undecided)) throw error; }
  }
  const d = approxDifference(operandApprox(a), operandApprox(b));
  if (d.over.length === 0) return true;
  return d.under.length > 0 ? false : 'undecided';
}

export function equalsTri(a: SetOperand, b: SetOperand, options?: RealSetOptions): boolean | 'undecided' {
  const work = counter(options, DEFAULT_COMPARISON_WORK);
  if (a instanceof RealSet && b instanceof RealSet) {
    try { return ops.equal(a.pieces, b.pieces, strictEqual(work)); } catch (error) { if (!(error instanceof Undecided)) throw error; }
  }
  const forward = subsetTri(a, b, options);
  const backward = subsetTri(b, a, options);
  if (forward === true && backward === true) return true;
  if (forward === false || backward === false) return false;
  return 'undecided';
}

export type {EndpointOrdering};
