// E4.1a: set algebra over raw piece lists, parametrised by the endpoint comparator. Internal; never throws on
// well-formed pieces. Pieces are `{lo, loClosed, hi, hiClosed}`; a point is the closed degenerate piece [a, a].
import {NEGATIVE_INFINITY, POSITIVE_INFINITY, compareEndpoints} from './endpoint.js';
import type {EndpointComparator, RealSetEndpoint} from './endpoint.js';

export interface RealSetPiece {
  readonly lo: RealSetEndpoint;
  readonly loClosed: boolean;
  readonly hi: RealSetEndpoint;
  readonly hiClosed: boolean;
}

export const piece = (lo: RealSetEndpoint, loClosed: boolean, hi: RealSetEndpoint, hiClosed: boolean): RealSetPiece =>
  Object.freeze({lo, loClosed, hi, hiClosed});

type Compare = EndpointComparator;

/** A piece denotes the empty set when its bounds cross or meet without both being closed. */
export function isEmptyPiece(p: RealSetPiece, compare: Compare = compareEndpoints): boolean {
  const order = compare(p.lo, p.hi);
  return order > 0 || (order === 0 && !(p.loClosed && p.hiClosed));
}

/** Lower bounds: at one value a closed bound comes first. */
const compareLower = (a: RealSetPiece, b: RealSetPiece, compare: Compare): number => {
  const order = compare(a.lo, b.lo);
  return order !== 0 ? order : a.loClosed === b.loClosed ? 0 : a.loClosed ? -1 : 1;
};

/** Upper bounds: at one value an open bound comes first. */
const compareUpper = (a: RealSetPiece, b: RealSetPiece, compare: Compare): number => {
  const order = compare(a.hi, b.hi);
  return order !== 0 ? order : a.hiClosed === b.hiClosed ? 0 : a.hiClosed ? 1 : -1;
};

/** Sorts, drops empty pieces and merges overlapping or touching ones (touching needs one closed side). */
export function normalize(pieces: readonly RealSetPiece[], compare: Compare = compareEndpoints): RealSetPiece[] {
  const sorted = pieces.filter((p) => !isEmptyPiece(p, compare)).sort((a, b) => compareLower(a, b, compare));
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

export const union = (a: readonly RealSetPiece[], b: readonly RealSetPiece[], compare: Compare = compareEndpoints) =>
  normalize([...a, ...b], compare);

export function complement(a: readonly RealSetPiece[], compare: Compare = compareEndpoints): RealSetPiece[] {
  const gaps: RealSetPiece[] = [];
  let lo: RealSetEndpoint = NEGATIVE_INFINITY;
  let loClosed = false;
  for (const p of a) {
    gaps.push(piece(lo, loClosed, p.lo, !p.loClosed));
    lo = p.hi;
    loClosed = !p.hiClosed;
  }
  gaps.push(piece(lo, loClosed, POSITIVE_INFINITY, false));
  return normalize(gaps, compare);
}

export function intersect(a: readonly RealSetPiece[], b: readonly RealSetPiece[], compare: Compare = compareEndpoints): RealSetPiece[] {
  const out: RealSetPiece[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const left = a[i]!;
    const right = b[j]!;
    const lower = compareLower(left, right, compare) >= 0 ? left : right;
    const upper = compareUpper(left, right, compare) <= 0 ? left : right;
    const candidate = piece(lower.lo, lower.loClosed, upper.hi, upper.hiClosed);
    if (!isEmptyPiece(candidate, compare)) out.push(candidate);
    if (compareUpper(left, right, compare) <= 0) i += 1;
    else j += 1;
  }
  return normalize(out, compare);
}

export const difference = (a: readonly RealSetPiece[], b: readonly RealSetPiece[], compare: Compare = compareEndpoints) =>
  intersect(a, complement(b, compare), compare);

export function equal(a: readonly RealSetPiece[], b: readonly RealSetPiece[], compare: Compare = compareEndpoints): boolean {
  return a.length === b.length && a.every((p, index) => {
    const q = b[index]!;
    return p.loClosed === q.loClosed && p.hiClosed === q.hiClosed && compare(p.lo, q.lo) === 0 && compare(p.hi, q.hi) === 0;
  });
}

export function contains(a: readonly RealSetPiece[], x: RealSetEndpoint, compare: Compare = compareEndpoints): boolean {
  return a.some((p) => {
    const below = compare(p.lo, x);
    const above = compare(x, p.hi);
    return (below < 0 || (below === 0 && p.loClosed)) && (above < 0 || (above === 0 && p.hiClosed));
  });
}
