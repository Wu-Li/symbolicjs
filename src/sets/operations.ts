// E4.1a/b: set algebra over normal-form piece lists, parametrised by a TOTAL endpoint comparator (the caller makes an
// undecided comparison raise its own signal). Binary operations are merges of the two normal forms with tie handling
// that depends only on values, so the sequence of endpoint pairs compared is the same for swapped operands. Single-operand
// operations (`complement`) perform no comparisons. Internal; never exported from an entry.
import {NEGATIVE_INFINITY, POSITIVE_INFINITY, equalEndpoints, isInfinity} from './endpoint.js';
import type {Ordering, RealSetEndpoint} from './endpoint.js';

export interface RealSetPiece {
  readonly lo: RealSetEndpoint;
  readonly loClosed: boolean;
  readonly hi: RealSetEndpoint;
  readonly hiClosed: boolean;
}

export type Cmp = (left: RealSetEndpoint, right: RealSetEndpoint) => Ordering;
/** Total equality of endpoints (structural for canonical kinds); may raise the caller's undecided signal. */
export type Eq = (left: RealSetEndpoint, right: RealSetEndpoint) => boolean;

export const piece = (lo: RealSetEndpoint, loClosed: boolean, hi: RealSetEndpoint, hiClosed: boolean): RealSetPiece =>
  Object.freeze({lo, loClosed, hi, hiClosed});

export function isEmptyPiece(p: RealSetPiece, compare: Cmp): boolean {
  const order = compare(p.lo, p.hi);
  return order > 0 || (order === 0 && !(p.loClosed && p.hiClosed));
}

/** Lower bounds: at one value a closed bound comes first. */
export const compareLower = (a: RealSetPiece, b: RealSetPiece, compare: Cmp): number => {
  const order = compare(a.lo, b.lo);
  return order !== 0 ? order : a.loClosed === b.loClosed ? 0 : a.loClosed ? -1 : 1;
};

/** Upper bounds: at one value an open bound comes first. */
export const compareUpper = (a: RealSetPiece, b: RealSetPiece, compare: Cmp): number => {
  const order = compare(a.hi, b.hi);
  return order !== 0 ? order : a.hiClosed === b.hiClosed ? 0 : a.hiClosed ? 1 : -1;
};

/** Stable merge sort written here (no engine-dependent comparison sequence): lower bound ascending, then upper descending. */
export function sortPieces(pieces: readonly RealSetPiece[], compare: Cmp): RealSetPiece[] {
  if (pieces.length <= 1) return [...pieces];
  const middle = pieces.length >> 1;
  const left = sortPieces(pieces.slice(0, middle), compare);
  const right = sortPieces(pieces.slice(middle), compare);
  const out: RealSetPiece[] = [];
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    const order = compareLower(left[i]!, right[j]!, compare) || -compareUpper(left[i]!, right[j]!, compare);
    out.push(order <= 0 ? left[i++]! : right[j++]!);
  }
  while (i < left.length) out.push(left[i++]!);
  while (j < right.length) out.push(right[j++]!);
  return out;
}

/** Folds pieces sorted by lower bound into normal form: merges overlapping or touching pieces (touching needs a closed side). */
function fold(sorted: readonly RealSetPiece[], compare: Cmp): RealSetPiece[] {
  const out: RealSetPiece[] = [];
  for (const next of sorted) {
    const last = out[out.length - 1];
    if (last !== undefined) {
      const order = compare(last.hi, next.lo);
      const touches = order > 0 || (order === 0 && (last.hiClosed || next.loClosed));
      if (touches) {
        if (compareUpper(next, last, compare) > 0) out[out.length - 1] = piece(last.lo, last.loClosed, next.hi, next.hiClosed);
        continue;
      }
    }
    out.push(next);
  }
  return out;
}

/** Normal form of an arbitrary piece list: drops empty pieces, sorts, merges. */
export function normalize(pieces: readonly RealSetPiece[], compare: Cmp): RealSetPiece[] {
  return fold(sortPieces(pieces.filter((p) => !isEmptyPiece(p, compare)), compare), compare);
}

/** Merge of two normal forms. On equal lower bounds the larger upper bound goes first (identical pieces collapse). */
export function union(a: readonly RealSetPiece[], b: readonly RealSetPiece[], compare: Cmp): RealSetPiece[] {
  const merged: RealSetPiece[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i >= a.length) { merged.push(b[j++]!); continue; }
    if (j >= b.length) { merged.push(a[i++]!); continue; }
    const lower = compareLower(a[i]!, b[j]!, compare);
    if (lower < 0) { merged.push(a[i++]!); continue; }
    if (lower > 0) { merged.push(b[j++]!); continue; }
    const upper = compareUpper(a[i]!, b[j]!, compare);
    if (upper > 0) merged.push(a[i++]!);
    else if (upper < 0) merged.push(b[j++]!);
    else { merged.push(a[i]!); i += 1; j += 1; }
  }
  return fold(merged, compare);
}

/** Complement of a normal form: no comparisons (interior gaps of a normal form are non-empty). */
export function complement(a: readonly RealSetPiece[]): RealSetPiece[] {
  const out: RealSetPiece[] = [];
  let lo: RealSetEndpoint = NEGATIVE_INFINITY;
  let loClosed = false;
  for (const p of a) {
    if (!isInfinity(p.lo)) out.push(piece(lo, loClosed, p.lo, !p.loClosed));
    lo = p.hi;
    loClosed = !p.hiClosed;
  }
  if (!isInfinity(lo) || lo.sign !== 1) out.push(piece(lo, loClosed, POSITIVE_INFINITY, false));
  return out;
}

export function intersect(a: readonly RealSetPiece[], b: readonly RealSetPiece[], compare: Cmp): RealSetPiece[] {
  const out: RealSetPiece[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const left = a[i]!;
    const right = b[j]!;
    const lowerOrder = compareLower(left, right, compare);
    const upperOrder = compareUpper(left, right, compare);
    const lower = lowerOrder >= 0 ? left : right;
    const upper = upperOrder <= 0 ? left : right;
    const candidate = piece(lower.lo, lower.loClosed, upper.hi, upper.hiClosed);
    if (!isEmptyPiece(candidate, compare)) out.push(candidate);
    if (upperOrder < 0) i += 1;
    else if (upperOrder > 0) j += 1;
    else { i += 1; j += 1; }
  }
  return fold(out, compare);
}

export const difference = (a: readonly RealSetPiece[], b: readonly RealSetPiece[], compare: Cmp) =>
  intersect(a, complement(b), compare);

export function equal(a: readonly RealSetPiece[], b: readonly RealSetPiece[], same: Eq): boolean {
  return a.length === b.length && a.every((p, index) => {
    const q = b[index]!;
    return p.loClosed === q.loClosed && p.hiClosed === q.hiClosed && same(p.lo, q.lo) && same(p.hi, q.hi);
  });
}

export function contains(a: readonly RealSetPiece[], x: RealSetEndpoint, compare: Cmp): boolean {
  return a.some((p) => {
    const below = compare(p.lo, x);
    const above = compare(x, p.hi);
    return (below < 0 || (below === 0 && p.loClosed)) && (above < 0 || (above === 0 && p.hiClosed));
  });
}

export {equalEndpoints};
