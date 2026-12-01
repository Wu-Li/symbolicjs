import {withHelp} from '../help/documentation.js';
import {monotonicityDoc, convexityDoc} from '../help/catalog.js';
import type {MathNode} from 'mathjs';
import {PolynomialWorkExceeded} from '../algebra/univariate.js';
import {customFactory} from '../custom-factory.js';
import type {SetResult, SetStep} from '../inequalities/results.js';
import {isGenericCondition} from '../solve/conditions.js';
import type {Condition} from '../solve-types.js';
import {isInfinity} from '../sets/endpoint.js';
import type {RealSetEndpoint} from '../sets/endpoint.js';
import {piece} from '../sets/operations.js';
import type {RealSetPiece} from '../sets/operations.js';
import {fromNormalizedPieces, RealSet} from '../sets/real-set.js';
import {AnalysisEvidence, AnalysisFailure, conditionKey, uniqueConditions} from './evidence.js';
import type {AnalysisHost, AnalysisOptions} from './evidence.js';

interface IntervalData {
  readonly target: string;
  readonly conditions: readonly Condition[];
  readonly assumed?: readonly Condition[];
  readonly steps?: readonly SetStep[];
}
interface MonotoneData {
  readonly operation: 'monotonicity';
  readonly increasing: readonly RealSetPiece[];
  readonly decreasing: readonly RealSetPiece[];
}
interface CurvatureData {
  readonly operation: 'convexity';
  readonly convex: readonly RealSetPiece[];
  readonly concave: readonly RealSetPiece[];
}
type Outcome<T> =
  | (IntervalData & T & {readonly kind: 'intervals'})
  | (IntervalData & T & {readonly kind: 'partial'; readonly unresolved: RealSet})
  | Extract<SetResult, {kind: 'unsupported' | 'limit'}>;
export type MonotonicityResult = Outcome<MonotoneData>;
export type ConvexityResult = Outcome<CurvatureData>;
export type IntervalsResult = MonotonicityResult | ConvexityResult;

type Order = (a: RealSetEndpoint, b: RealSetEndpoint) => -1 | 0 | 1;

function hasPoint(domain: RealSet, endpoint: RealSetEndpoint, order: Order): boolean {
  return !isInfinity(endpoint) && domain.pieces.some((p) => {
    const lo = order(p.lo, endpoint);
    const hi = order(endpoint, p.hi);
    return (lo < 0 || lo === 0 && p.loClosed) && (hi < 0 || hi === 0 && p.hiClosed);
  });
}

/** Endpoint closure follows bridge selection. Its output is an array so touching intervals remain distinct. */
export function closeCertifiedIntervals(
  pieces: readonly RealSetPiece[], domain: RealSet, continuous: boolean, order: Order,
  uncertain: (point: RealSetEndpoint) => void
): readonly RealSetPiece[] {
  const close = (alreadyClosed: boolean, endpoint: RealSetEndpoint): boolean => {
    if (alreadyClosed) return true;
    if (!hasPoint(domain, endpoint, order)) return false;
    if (!continuous) uncertain(endpoint);
    return continuous;
  };
  return Object.freeze(pieces.filter((p) => order(p.lo, p.hi) < 0).map((p) =>
    piece(p.lo, close(p.loClosed, p.lo), p.hi, close(p.hiClosed, p.hi))));
}

function bridge(
  pieces: readonly RealSetPiece[], zeros: readonly RealSetEndpoint[], order: Order
): readonly RealSetPiece[] {
  const merged: RealSetPiece[] = [];
  for (const p of pieces) {
    const previous = merged.at(-1);
    if (previous && order(previous.hi, p.lo) === 0 && zeros.some((root) => order(root, p.lo) === 0)) {
      merged[merged.length - 1] = piece(previous.lo, previous.loClosed, p.hi, p.hiClosed);
    } else merged.push(p);
  }
  return merged;
}

function run(input: MathNode | string, target: string, options: AnalysisOptions, host: AnalysisHost, operation: 'monotonicity'): MonotonicityResult;
function run(input: MathNode | string, target: string, options: AnalysisOptions, host: AnalysisHost, operation: 'convexity'): ConvexityResult;
function run(
  input: MathNode | string, target: string, options: AnalysisOptions, host: AnalysisHost, operation: 'monotonicity' | 'convexity'
): IntervalsResult {
  try {
    const ctx = new AnalysisEvidence(input, target, options, host);
    const original = ctx.initialDomain();
    const domain = original.value;
    const order = ctx.order.bind(ctx);
    const strict = operation === 'monotonicity';
    const meaningful = domain.pieces.some((p) => order(p.lo, p.hi) < 0);
    const derivative = meaningful ? ctx.derivative(original, strict ? 1 : 2) : undefined;
    const unavailable = () => Object.freeze({
      kind: 'unsupported' as const, reason: 'unsupported-function' as const, detail: 'Derivative sign intervals could not be certified'
    });
    if (meaningful && !derivative) return unavailable();
    let positive: readonly RealSetPiece[] = Object.freeze([]);
    let negative: readonly RealSetPiece[] = Object.freeze([]);
    let unresolved = RealSet.empty();
    const guards = derivative?.conditions ?? original.conditions;
    if (derivative) {
      const a = ctx.sign(derivative.signValue, strict ? 'positive' : 'nonnegative', guards);
      const b = ctx.sign(derivative.signValue, strict ? 'negative' : 'nonpositive', guards);
      if (!a && !b) return unavailable();
      const pos = a ? ctx.set('intersect', a.value, derivative.established) : RealSet.empty();
      const neg = b ? ctx.set('intersect', b.value, derivative.established) : RealSet.empty();
      const continuous = ctx.isContinuous();
      unresolved = a && b ? ctx.set('difference', domain, derivative.established) : domain;
      const uncertain = (endpoint: RealSetEndpoint) => {
        unresolved = ctx.set('union', unresolved, fromNormalizedPieces([piece(endpoint, true, endpoint, true)]));
      };
      const zeroSet = strict && a && b ? ctx.set('difference', derivative.established, ctx.set('union', pos, neg)) : RealSet.empty();
      const isolated = zeroSet.pieces.filter((p) => order(p.lo, p.hi) === 0).map((p) => p.lo);
      if (!continuous) isolated.forEach(uncertain);
      const close = (set: RealSet) => closeCertifiedIntervals(
        continuous ? bridge(set.pieces, isolated, order) : set.pieces, domain, continuous, order, uncertain
      );
      positive = close(pos);
      negative = close(neg);
    }
    const params = uniqueConditions(guards);
    const originalKeys = new Set(original.conditions.map(conditionKey));
    const assumed = options.conditions === 'all' ? [] : params.filter((c) =>
      originalKeys.has(conditionKey(c)) && isGenericCondition(c, {symbolic: {algebra: host.algebra}} as never));
    const common = {
      target,
      conditions: Object.freeze(params.filter((condition) => !assumed.includes(condition))),
      ...(assumed.length ? {assumed: Object.freeze(assumed)} : {}),
      ...(options.diagnostics ? {steps: Object.freeze([Object.freeze({
        rule: 'certified-derivative-signs', obligation: derivative?.signValue.toString() ?? '', detail: domain.toString()
      })])} : {})
    };
    const coverage = unresolved.isEmpty() ? {kind: 'intervals' as const} : {kind: 'partial' as const, unresolved};
    return operation === 'monotonicity' ? Object.freeze({...common, ...coverage, operation, increasing: positive, decreasing: negative}) :
      Object.freeze({...common, ...coverage, operation, convex: positive, concave: negative});
  } catch (error) {
    if (error instanceof AnalysisFailure) return error.result;
    if (error instanceof PolynomialWorkExceeded) return Object.freeze({kind: 'limit', limit: 'polynomial-work'});
    throw error;
  }
}

export const createMonotonicity = /* @__PURE__ */ withHelp(customFactory('monotonicity', ['symbolic'], (dependencies) =>
  (input: MathNode | string, target: string, options: AnalysisOptions = {}): MonotonicityResult =>
    run(input, target, options, (dependencies as {symbolic: AnalysisHost}).symbolic, 'monotonicity')), monotonicityDoc);
export const createConvexity = /* @__PURE__ */ withHelp(customFactory('convexity', ['symbolic'], (dependencies) =>
  (input: MathNode | string, target: string, options: AnalysisOptions = {}): ConvexityResult =>
    run(input, target, options, (dependencies as {symbolic: AnalysisHost}).symbolic, 'convexity')), convexityDoc);
