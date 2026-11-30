// E4.1b: the under/over approximation of a set whose extension endpoints cannot be ordered within the budget.
// `under ⊆ A ⊆ over`, both with rational and infinite endpoints only, so the total rational algebra applies.
// Each extension endpoint moves to the bound of its stored open enclosure `(l, h)`: `under` inward and CLOSED, `over`
// outward and OPEN (sound because the value is strictly inside); a lower bound moves to `h` (under) or `l` (over), an
// upper bound to `l` (under) or `h` (over). An extension point `[a, a]` is empty in `under` and `(l, h)` in `over`.
import {compareEndpoints, isCoreEndpoint, rationalEndpoint} from './endpoint.js';
import type {Ordering, RealSetEndpoint} from './endpoint.js';
import * as ops from './operations.js';
import type {RealSetPiece} from './operations.js';

export interface Approx {
  readonly under: readonly RealSetPiece[];
  readonly over: readonly RealSetPiece[];
}

/** Total on rational and infinite endpoints (all that a pair algebra ever holds). */
export const rationalOrder = (left: RealSetEndpoint, right: RealSetEndpoint): Ordering => {
  const order = compareEndpoints(left, right);
  if (order === 'undecided') throw new Error('Internal: an approximation holds only rational endpoints');
  return order;
};

const rationalEqual = (left: RealSetEndpoint, right: RealSetEndpoint) => rationalOrder(left, right) === 0;

export function approxOf(pieces: readonly RealSetPiece[]): Approx {
  const under: RealSetPiece[] = [];
  const over: RealSetPiece[] = [];
  for (const p of pieces) {
    const lowerUnder = isCoreEndpoint(p.lo) ? {at: p.lo, closed: p.loClosed} : {at: rationalEndpoint(p.lo.enclosure().hi), closed: true};
    const lowerOver = isCoreEndpoint(p.lo) ? {at: p.lo, closed: p.loClosed} : {at: rationalEndpoint(p.lo.enclosure().lo), closed: false};
    const upperUnder = isCoreEndpoint(p.hi) ? {at: p.hi, closed: p.hiClosed} : {at: rationalEndpoint(p.hi.enclosure().lo), closed: true};
    const upperOver = isCoreEndpoint(p.hi) ? {at: p.hi, closed: p.hiClosed} : {at: rationalEndpoint(p.hi.enclosure().hi), closed: false};
    under.push(ops.piece(lowerUnder.at, lowerUnder.closed, upperUnder.at, upperUnder.closed));
    over.push(ops.piece(lowerOver.at, lowerOver.closed, upperOver.at, upperOver.closed));
  }
  return {under: ops.normalize(under, rationalOrder), over: ops.normalize(over, rationalOrder)};
}

export const approxUnion = (a: Approx, b: Approx): Approx => ({
  under: ops.union(a.under, b.under, rationalOrder), over: ops.union(a.over, b.over, rationalOrder)
});
export const approxIntersect = (a: Approx, b: Approx): Approx => ({
  under: ops.intersect(a.under, b.under, rationalOrder), over: ops.intersect(a.over, b.over, rationalOrder)
});
export const approxComplement = (a: Approx): Approx => ({under: ops.complement(a.over), over: ops.complement(a.under)});
export const approxDifference = (a: Approx, b: Approx): Approx => ({
  under: ops.difference(a.under, b.over, rationalOrder), over: ops.difference(a.over, b.under, rationalOrder)
});

/** `over \ under`: the uncertain part, rational endpoints only. */
export const uncertain = (a: Approx): RealSetPiece[] => ops.difference(a.over, a.under, rationalOrder);
export {rationalEqual};
