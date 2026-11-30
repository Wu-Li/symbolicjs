// E4.1a: the immutable RealSet over exact rational and infinite endpoints.
// See docs/roadmap/epic-4-real-sets-and-inequalities.md (E4.1a). A RealSet denotes exactly the union of its pieces;
// the operations are set-theoretic with no tolerance and no floating point.
import {normalizeRational} from '../core/exact-rational.js';
import type {ExactRational} from '../core/exact-rational.js';
import {NEGATIVE_INFINITY, POSITIVE_INFINITY, compareEndpoints, endpointFromInput} from './endpoint.js';
import type {RealSetEndpoint, RealSetInput} from './endpoint.js';
import * as ops from './operations.js';
import type {RealSetPiece} from './operations.js';

export type {ExactRational, RealSetEndpoint, RealSetInput, RealSetPiece};

export interface RealSetEndpointJSON {
  readonly kind: 'infinity' | 'rational';
  readonly sign?: -1 | 1;
  readonly numerator?: string;
  readonly denominator?: string;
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

const printEndpoint = (endpoint: RealSetEndpoint): string => {
  if (endpoint.kind === 'infinity') return endpoint.sign === 1 ? 'Infinity' : '-Infinity';
  const {numerator, denominator} = endpoint.value;
  return denominator === 1n ? `${numerator}` : `${numerator}/${denominator}`;
};

const texEndpoint = (endpoint: RealSetEndpoint): string => {
  if (endpoint.kind === 'infinity') return endpoint.sign === 1 ? '\\infty' : '-\\infty';
  const {numerator, denominator} = endpoint.value;
  if (denominator === 1n) return `${numerator}`;
  return `${numerator < 0n ? '-' : ''}\\frac{${numerator < 0n ? -numerator : numerator}}{${denominator}}`;
};

const isPoint = (p: RealSetPiece): boolean => p.loClosed && p.hiClosed && compareEndpoints(p.lo, p.hi) === 0;

function validatePiece(lo: RealSetEndpoint, loClosed: boolean, hi: RealSetEndpoint, hiClosed: boolean): RealSetPiece {
  if ((lo.kind === 'infinity' && loClosed) || (hi.kind === 'infinity' && hiClosed)) {
    throw new RangeError('An infinite endpoint is always open');
  }
  const candidate = ops.piece(lo, loClosed, hi, hiClosed);
  if (ops.isEmptyPiece(candidate)) throw new RangeError('A piece must be non-empty: lo < hi, or lo = hi with both ends closed');
  return candidate;
}

export class RealSet {
  readonly #pieces: readonly RealSetPiece[];

  /** Not constructible directly: use `RealSet.empty()`, `all()`, `point()`, `interval()`, `from()` or `fromJSON()`. */
  constructor(token: symbol, pieces: readonly RealSetPiece[]) {
    if (token !== TOKEN) throw new TypeError('Use RealSet.empty(), RealSet.interval(), RealSet.from() or RealSet.fromJSON()');
    this.#pieces = Object.freeze([...pieces]);
    Object.freeze(this);
  }

  static #make(pieces: readonly RealSetPiece[]): RealSet {
    return new RealSet(TOKEN, pieces);
  }

  static empty(): RealSet {
    return RealSet.#make([]);
  }

  static all(): RealSet {
    return RealSet.#make([ops.piece(NEGATIVE_INFINITY, false, POSITIVE_INFINITY, false)]);
  }

  static point(x: RealSetInput): RealSet {
    const endpoint = endpointFromInput(x);
    if (endpoint.kind === 'infinity') throw new RangeError('A point of the real line is finite');
    return RealSet.#make([ops.piece(endpoint, true, endpoint, true)]);
  }

  static interval(lo: RealSetInput, hi: RealSetInput, options: {loClosed?: boolean; hiClosed?: boolean} = {}): RealSet {
    return RealSet.from([{lo, hi, ...options}]);
  }

  static from(pieces: Iterable<RealSetPieceInput>): RealSet {
    const built: RealSetPiece[] = [];
    for (const input of pieces) {
      if (!input || typeof input !== 'object') throw new TypeError('A piece must be an object {lo, hi, loClosed?, hiClosed?}');
      const lo = endpointFromInput(input.lo);
      const hi = endpointFromInput(input.hi);
      built.push(validatePiece(lo, input.loClosed ?? lo.kind === 'rational', hi, input.hiClosed ?? hi.kind === 'rational'));
    }
    return RealSet.#make(ops.normalize(built));
  }

  /** Restores a set from `toJSON()` output. `math` is reserved for later endpoint kinds. */
  static fromJSON(json: unknown, _math?: unknown): RealSet {
    const keys = (value: unknown, expected: readonly string[], what: string): Record<string, unknown> => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`${what} must be an object`);
      const actual = Object.keys(value);
      if (actual.length !== expected.length || !expected.every((key) => actual.includes(key))) {
        throw new TypeError(`${what} must have exactly the keys ${expected.join(', ')}`);
      }
      return value as Record<string, unknown>;
    };
    const document = keys(json, ['kind', 'version', 'pieces'], 'A RealSet document');
    if (document.kind !== 'real-set') throw new TypeError('Not a real-set document');
    if (document.version !== 1) throw new TypeError(`Unsupported real-set document version ${String(document.version)}`);
    if (!Array.isArray(document.pieces)) throw new TypeError('pieces must be an array');
    const readEndpoint = (value: unknown): RealSetEndpoint => {
      if (value && typeof value === 'object' && (value as {kind?: unknown}).kind === 'infinity') {
        const e = keys(value, ['kind', 'sign'], 'An infinity endpoint');
        if (e.sign !== 1 && e.sign !== -1) throw new TypeError('An infinity endpoint needs sign 1 or -1');
        return e.sign === 1 ? POSITIVE_INFINITY : NEGATIVE_INFINITY;
      }
      if (value && typeof value === 'object' && (value as {kind?: unknown}).kind === 'rational') {
        const e = keys(value, ['kind', 'numerator', 'denominator'], 'A rational endpoint');
        if (typeof e.numerator !== 'string' || !/^-?(0|[1-9]\d*)$/.test(e.numerator)) throw new TypeError('A rational numerator must be a decimal integer string');
        if (typeof e.denominator !== 'string' || !/^(0|[1-9]\d*)$/.test(e.denominator)) throw new TypeError('A rational denominator must be a decimal integer string');
        if (BigInt(e.denominator) === 0n) throw new RangeError('A rational denominator must not be zero');
        const reduced = normalizeRational(BigInt(e.numerator), BigInt(e.denominator));
        if (reduced === null) throw new RangeError('The endpoint exceeds the exact-rational size bound (4096 bits)');
        return endpointFromInput(reduced);
      }
      throw new TypeError('An endpoint kind is unsupported or missing (expected "infinity" or "rational")');
    };
    const built = document.pieces.map((entry: unknown) => {
      const p = keys(entry, ['lo', 'loClosed', 'hi', 'hiClosed'], 'A piece');
      if (typeof p.loClosed !== 'boolean' || typeof p.hiClosed !== 'boolean') throw new TypeError('Piece closedness must be boolean');
      return validatePiece(readEndpoint(p.lo), p.loClosed, readEndpoint(p.hi), p.hiClosed);
    });
    return RealSet.#make(ops.normalize(built));
  }

  get pieces(): readonly RealSetPiece[] {
    return this.#pieces;
  }

  isEmpty(): boolean {
    return this.#pieces.length === 0;
  }

  contains(x: RealSetInput): boolean {
    const endpoint = endpointFromInput(x);
    if (endpoint.kind === 'infinity') throw new RangeError('Infinity is not a point of the real line');
    return ops.contains(this.#pieces, endpoint);
  }

  union(other: RealSet): RealSet {
    return RealSet.#make(ops.union(this.#pieces, RealSet.#piecesOf(other)));
  }

  intersect(other: RealSet): RealSet {
    return RealSet.#make(ops.intersect(this.#pieces, RealSet.#piecesOf(other)));
  }

  difference(other: RealSet): RealSet {
    return RealSet.#make(ops.difference(this.#pieces, RealSet.#piecesOf(other)));
  }

  complement(): RealSet {
    return RealSet.#make(ops.complement(this.#pieces));
  }

  equals(other: RealSet): boolean {
    return ops.equal(this.#pieces, RealSet.#piecesOf(other));
  }

  isSubsetOf(other: RealSet): boolean {
    return ops.difference(this.#pieces, RealSet.#piecesOf(other)).length === 0;
  }

  static #piecesOf(other: unknown): readonly RealSetPiece[] {
    if (!(other instanceof RealSet)) throw new TypeError('A RealSet was expected');
    return other.#pieces;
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
    const endpoint = (e: RealSetEndpoint): RealSetEndpointJSON => e.kind === 'infinity'
      ? {kind: 'infinity', sign: e.sign}
      : {kind: 'rational', numerator: e.value.numerator.toString(), denominator: e.value.denominator.toString()};
    return {
      kind: 'real-set',
      version: 1,
      pieces: this.#pieces.map((p) => ({lo: endpoint(p.lo), loClosed: p.loClosed, hi: endpoint(p.hi), hiClosed: p.hiClosed}))
    };
  }
}
