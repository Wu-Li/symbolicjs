// E4.2: the shared multi-polynomial sign chart. Given obligations `(polynomial, relation)` it returns the exact RealSet where all hold.
// One work counter covers factoring, isolation and endpoint construction. Each distinct primitive polynomial is factored once; the
// product of the distinct irreducible factors is isolated once; signs are read at exact rational samples strictly inside every cell;
// the pieces are built in certified order with no endpoint comparison, so obligations are never compared with each other.
// See docs/roadmap/epic-4-real-sets-and-inequalities.md (E4.2, review 14).
import {normalizeRational} from '../core/exact-rational.js';
import type {ExactRational} from '../core/exact-rational.js';
import {factorRational} from '../algebra/factor-rational.js';
import {isolateRealRoots} from '../algebra/real-roots.js';
import type {RealRootInterval} from '../algebra/real-roots.js';
import {PolynomialWorkExceeded, degree, evaluate, multiply, primitivePart, trim} from '../algebra/univariate.js';
import type {IntegerPolynomial} from '../algebra/univariate.js';
import type {ExpressionLimitKind} from '../core/expression-result.js';
import {NEGATIVE_INFINITY, POSITIVE_INFINITY, rationalEndpoint} from '../sets/endpoint.js';
import type {RealSetEndpoint, WorkCounter} from '../sets/endpoint.js';
import {piece} from '../sets/operations.js';
import type {RealSetPiece} from '../sets/operations.js';
import {RealSet, fromNormalizedPieces} from '../sets/real-set.js';
import {canonicalEndpoint, EndpointBudgetError, rootsAtMost} from './algebraic-endpoint.js';
import {AdapterWork} from './work.js';

export type Relation = 'positive' | 'nonnegative' | 'negative' | 'nonpositive' | 'zero' | 'nonzero';
export interface Obligation {
  /** Integer coefficients, ascending, **sign preserved** (never replaced by its primitive positive-leading form). */
  readonly polynomial: IntegerPolynomial;
  readonly relation: Relation;
}

export type ChartResult =
  | {readonly kind: 'set'; readonly value: RealSet}
  | {readonly kind: 'limit'; readonly limit: ExpressionLimitKind; readonly phase: string};

const MAXIMUM_DEGREE = 256;
const MAXIMUM_BITS = 4096;
const bits = (value: bigint) => (value < 0n ? -value : value).toString(2).length;

export const admits = (relation: Relation, sign: number): boolean => {
  switch (relation) {
    case 'positive': return sign > 0;
    case 'nonnegative': return sign >= 0;
    case 'negative': return sign < 0;
    case 'nonpositive': return sign <= 0;
    case 'zero': return sign === 0;
    default: return sign !== 0;
  }
};

const key = (p: IntegerPolynomial) => p.join(',');
const signOf = (value: bigint) => (value > 0n ? 1 : value < 0n ? -1 : 0);
function chartRational(numerator: bigint, denominator: bigint): ExactRational {
  const value = normalizeRational(numerator, denominator);
  if (!value) throw new PolynomialWorkExceeded();
  return value;
}

const midpoint = (a: ExactRational, b: ExactRational): ExactRational =>
  chartRational(a.numerator * b.denominator + b.numerator * a.denominator, 2n * a.denominator * b.denominator);

/** The exact set where every obligation holds, or a limit. Never a partial set. */
interface ChartFormula {
  readonly test: (holds: (obligation: Obligation) => boolean) => boolean;
  readonly verify: (value: RealSet, samples: readonly ExactRational[]) => void;
}

export function signChartSet(obligations: readonly Obligation[], counter: WorkCounter, formula?: ChartFormula): ChartResult {
  const work = new AdapterWork(counter);
  try {
    return chart(obligations, work, formula);
  } catch (error) {
    if (error instanceof PolynomialWorkExceeded || error instanceof EndpointBudgetError) {
      return {kind: 'limit', limit: 'polynomial-work', phase: 'sign-chart'};
    }
    throw error;
  }
}

/** One polynomial against one relation (a thin convenience over the chart). */
export const polynomialSignSet = (polynomial: IntegerPolynomial, relation: Relation, counter: WorkCounter): ChartResult =>
  signChartSet([{polynomial, relation}], counter);

function chart(input: readonly Obligation[], work: AdapterWork, formula?: ChartFormula): ChartResult {
  const obligationKey = (o: Obligation) => `${o.relation}|${key(trim(o.polynomial))}`;
  const constants = new Map<Obligation, boolean>();
  const finish = (value: RealSet, samples: readonly ExactRational[]): ChartResult => {
    formula?.verify(value, samples);
    return {kind: 'set', value};
  };
  // 1. Constant and zero polynomials decide their obligation outright; the rest are deduplicated on exact (relation, polynomial).
  const active = new Map<string, Obligation>();
  for (const obligation of input) {
    const p = trim(obligation.polynomial);
    if (p.length > MAXIMUM_DEGREE + 1 || p.some((c) => bits(c) > MAXIMUM_BITS)) {
      return {kind: 'limit', limit: 'algebra-degree', phase: 'size'};
    }
    if (degree(p) < 1) {
      const sign = p.length === 0 ? 0 : signOf(p[0]!);
      const holds = admits(obligation.relation, sign);
      if (!formula && !holds) return {kind: 'set', value: RealSet.empty()};
      constants.set(obligation, holds);
      continue;
    }
    active.set(`${obligation.relation}|${key(p)}`, {polynomial: p, relation: obligation.relation});
  }
  const obligations = [...active.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, o]) => o);
  if (obligations.length === 0) {
    const member = formula?.test((o) => constants.get(o)!) ?? true;
    return finish(member ? RealSet.all() : RealSet.empty(), [{numerator: 0n, denominator: 1n}]);
  }

  // 2. Factor each distinct primitive positive-leading polynomial once (canonical order); merge the irreducible factors by equality.
  const primitives = new Map<string, IntegerPolynomial>();
  for (const {polynomial} of obligations) {
    const prim = primitivePart(polynomial, work);
    primitives.set(key(prim), prim);
  }
  const factorsOf = new Map<string, Set<string>>(); // primitive key -> keys of its irreducible factors
  const irreducibles = new Map<string, IntegerPolynomial>();
  for (const [primitiveKey, prim] of [...primitives.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const factored = factorRational(prim, {work});
    if (factored.kind === 'limit') return {kind: 'limit', limit: factored.limit, phase: 'factor'};
    const keys = new Set<string>();
    for (const {factor} of factored.factors) {
      if (degree(factor) < 1) continue;
      if (factor.length > MAXIMUM_DEGREE + 1 || factor.some((c) => bits(c) > MAXIMUM_BITS)) return {kind: 'limit', limit: 'algebra-degree', phase: 'size'};
      keys.add(key(factor));
      irreducibles.set(key(factor), factor);
    }
    factorsOf.set(primitiveKey, keys);
  }
  const factorList = [...irreducibles.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, g]) => g);

  // 3. Isolate the product of the distinct irreducibles once; every interval holds one root of exactly one factor.
  let roots: readonly RealRootInterval[] = [];
  if (factorList.length > 0) {
    let product: IntegerPolynomial = factorList[0]!;
    for (const g of factorList.slice(1)) product = multiply(product, g, work);
    roots = isolateRealRoots(product, work);
  }
  const isolation = new Map<string, readonly RealRootInterval[]>();
  const rootsOfFactor = (g: IntegerPolynomial) => {
    const known = isolation.get(key(g));
    if (known) return known;
    const fresh = isolateRealRoots(g, work);
    isolation.set(key(g), fresh);
    return fresh;
  };
  const ownerOf = (interval: RealRootInterval): IntegerPolynomial => {
    for (const g of factorList) {
      if (interval.exact) {
        if (evaluate(g, interval.lower, work).numerator === 0n) return g;
      } else {
        const atLower = signOf(evaluate(g, interval.lower, work).numerator);
        const atUpper = signOf(evaluate(g, interval.upper, work).numerator);
        if (atLower !== 0 && atUpper !== 0 && atLower !== atUpper) return g;
      }
    }
    throw new RangeError('No irreducible factor vanishes on a certified root interval');
  };

  // 4. One canonical endpoint per root (a rational, or an algebraic endpoint of the owning irreducible factor).
  const owners = roots.map(ownerOf);
  const endpoints: RealSetEndpoint[] = roots.map((interval, i) => {
    const g = owners[i]!;
    if (degree(g) === 1) return rationalEndpoint(chartRational(-g[0]!, g[1]!));
    if (interval.exact) return rationalEndpoint(interval.lower);
    const index = rootsAtMost(g, rootsOfFactor(g), interval.lower, work);
    return canonicalEndpoint(g, index, work, rootsOfFactor(g));
  });

  // 5. Signs of every original polynomial at an exact sample strictly inside each cell.
  const samples: ExactRational[] = [];
  if (roots.length === 0) samples.push({numerator: 0n, denominator: 1n});
  else {
    samples.push(chartRational(roots[0]!.lower.numerator - roots[0]!.lower.denominator, roots[0]!.lower.denominator));
    for (let i = 1; i < roots.length; i += 1) samples.push(midpoint(roots[i - 1]!.upper, roots[i]!.lower));
    const last = roots[roots.length - 1]!.upper;
    samples.push(chartRational(last.numerator + last.denominator, last.denominator));
  }
  const cellSigns = samples.map((sample) => obligations.map(({polynomial}) => signOf(evaluate(polynomial, sample, work).numerator)));

  // 6. Membership of each cell and each root; a root's sign is 0 where the polynomial vanishes, else the left cell's sign.
  const vanishes = (o: Obligation, rootIndex: number): boolean => {
    const prim = primitivePart(o.polynomial, work);
    return factorsOf.get(key(prim))!.has(key(owners[rootIndex]!));
  };
  const indices = new Map(obligations.map((o, i) => [obligationKey(o), i]));
  const matches = (sign: (o: Obligation, index: number) => number): boolean => {
    if (!formula) return obligations.every((o, i) => admits(o.relation, sign(o, i)));
    work.charge(obligations.length);
    return formula.test((o) => {
      const index = indices.get(obligationKey(o));
      return index === undefined ? constants.get(o)! : admits(o.relation, sign(obligations[index]!, index));
    });
  };
  const cellMember = cellSigns.map((signs) => matches((_o, k) => signs[k]!));
  const rootMember = roots.map((_r, i) => matches((o, k) => vanishes(o, i) ? 0 : cellSigns[i]![k]!));

  // 7. Maximal runs of members, in certified order, with no comparison.
  const pieces: RealSetPiece[] = [];
  const items: {member: boolean; cell: number | null; root: number | null}[] = [];
  for (let j = 0; j <= roots.length; j += 1) {
    items.push({member: cellMember[j]!, cell: j, root: null});
    if (j < roots.length) items.push({member: rootMember[j]!, cell: null, root: j});
  }
  let start = -1;
  const close = (end: number) => {
    const first = items[start]!;
    const last = items[end]!;
    const lo: RealSetEndpoint = first.root !== null ? endpoints[first.root]! : first.cell === 0 ? NEGATIVE_INFINITY : endpoints[first.cell! - 1]!;
    const hi: RealSetEndpoint = last.root !== null ? endpoints[last.root]! : last.cell === roots.length ? POSITIVE_INFINITY : endpoints[last.cell!]!;
    pieces.push(piece(lo, first.root !== null, hi, last.root !== null));
  };
  items.forEach((item, index) => {
    if (item.member && start < 0) start = index;
    if (!item.member && start >= 0) { close(index - 1); start = -1; }
  });
  if (start >= 0) close(items.length - 1);
  return finish(fromNormalizedPieces(pieces), [...samples, ...endpoints.flatMap((endpoint) => endpoint.kind === 'rational' && 'value' in endpoint ? [endpoint.value] : [])]);
}

