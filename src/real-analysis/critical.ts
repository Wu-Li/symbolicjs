import {withHelp} from '../help/documentation.js';
import {criticalPointsDoc} from '../help/catalog.js';
import {isFunctionNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {PolynomialWorkExceeded} from '../algebra/univariate.js';
import {customFactory} from '../custom-factory.js';
import {DEFAULT_DOMAIN_FACETS} from '../core/domain-facets.js';
import type {MathAdapter} from '../core/math-adapter.js';
import {DEFAULT_CIRCULAR_SEMANTICS} from '../core/registry.js';
import type {SetResult, SetStep} from '../inequalities/results.js';
import {isGenericCondition} from '../solve/conditions.js';
import type {Condition, ParametricFamily, SolveOptions, SolveResult} from '../solve-types.js';
import type {RealSetEndpoint} from '../sets/endpoint.js';
import {isInfinity} from '../sets/endpoint.js';
import {fromNormalizedPieces, RealSet} from '../sets/real-set.js';
import type {EqualityNode, EqualityNodeConstructor} from '../types.js';
import {AnalysisEvidence, AnalysisFailure, conditionKey, openExpression, uniqueConditions} from './evidence.js';
import type {AnalysisHost, AnalysisOptions} from './evidence.js';

export type CriticalPointOrigin = 'stationary' | 'derivative-unestablished' | 'boundary';
export type CriticalPointClassification = 'minimum' | 'maximum' | 'neither' | 'unknown';

export interface CriticalPoint {
  readonly endpoint: RealSetEndpoint;
  readonly origin: CriticalPointOrigin;
  readonly classification: CriticalPointClassification;
}

interface CriticalData {
  readonly target: string;
  readonly points: readonly CriticalPoint[];
  readonly stationaryIntervals: RealSet;
  readonly conditions: readonly Condition[];
  readonly assumed?: readonly Condition[];
  readonly steps?: readonly SetStep[];
}

export type CriticalPointsResult =
  | ({readonly kind: 'points'} & CriticalData)
  | ({
    readonly kind: 'partial';
    readonly unresolvedStationarity: RealSet;
    readonly classificationIncomplete: boolean;
    readonly families?: readonly ParametricFamily[];
  } & CriticalData)
  | Extract<SetResult, {kind: 'unsupported' | 'limit'}>;

interface Dependencies {
  symbolic: AnalysisHost;
  EqualityNode: EqualityNodeConstructor;
  trigonometricSolve: (e: EqualityNode, target: string, options: SolveOptions) => SolveResult;
}

const wholeLine = (set: RealSet): boolean => set.pieces.length === 1 &&
  isInfinity(set.pieces[0]!.lo) && isInfinity(set.pieces[0]!.hi);

const priority: Record<CriticalPointOrigin, number> = {boundary: 3, stationary: 2, 'derivative-unestablished': 1};

function classify(
  endpoint: RealSetEndpoint, domain: RealSet, pos: RealSet, neg: RealSet, continuous: boolean,
  ctx: AnalysisEvidence
): CriticalPointClassification {
  if (!continuous) return 'unknown';
  const reaches = (set: RealSet, side: 'left' | 'right') => set.pieces.some((p) =>
    side === 'left' ? ctx.order(p.lo, endpoint) < 0 && ctx.order(p.hi, endpoint) >= 0
      : ctx.order(p.lo, endpoint) <= 0 && ctx.order(p.hi, endpoint) > 0);
  const left = reaches(domain, 'left');
  const right = reaches(domain, 'right');
  if (!left && !right) return 'unknown';
  const sign = (side: 'left' | 'right') => reaches(pos, side) ? 1 : reaches(neg, side) ? -1 : 0;
  const a = left ? sign('left') : 0;
  const b = right ? sign('right') : 0;
  if ((left && a === 0) || (right && b === 0)) return 'unknown';
  if (left && right && a === b) return 'neither';
  return (left ? a < 0 : b > 0) ? 'minimum' : 'maximum';
}

function periodicFamilies(
  value: MathNode, ctx: AnalysisEvidence, deps: Dependencies
): readonly ParametricFamily[] | undefined {
  const node = openExpression(value);
  if (!isFunctionNode(node) || !isSymbolNode(node.fn) || node.args.length !== 1) return;
  const name = node.fn.name;
  if (name !== 'sin' && name !== 'cos') return;
  const arg = openExpression(node.args[0]!);
  if (!isSymbolNode(arg) || arg.name !== ctx.target) return;
  const entry = ctx.host.registry.getFunction(name);
  const semantics = DEFAULT_CIRCULAR_SEMANTICS[name]!;
  if (entry?.semantic !== 'circular' || entry.domain !== DEFAULT_DOMAIN_FACETS[name] ||
      JSON.stringify(entry.circular) !== JSON.stringify(semantics) ||
      ctx.host.registry.getFunction(semantics.inverse)?.semantic !== 'inverse-circular') return;
  const pi = (ctx.host.math as MathAdapter).lookup('pi') as number | {toNumber?: () => number} | undefined;
  if ((typeof pi === 'number' ? pi : pi?.toNumber?.()) !== Math.PI) return;
  const totalWork = 256;
  if (!ctx.work.charge(totalWork)) throw new PolynomialWorkExceeded();
  const equation = new deps.EqualityNode(node, ctx.zero);
  const result = deps.trigonometricSolve(equation, ctx.target, {
    domain: 'real', conditions: 'all', limits: {totalWork, branches: 4, candidates: 4, parametricFamilies: 4}
  });
  if (result.kind === 'limit') throw new AnalysisFailure(Object.freeze({kind: 'limit', limit: result.limit}));
  if (result.kind !== 'parametric' || result.completeness !== 'complete' || result.assumed?.length ||
      result.families.some((f) => !f.exact || f.verification.status !== 'proven' || f.conditions.length)) return;
  return result.families;
}

function run(input: MathNode | string, target: string, options: AnalysisOptions, deps: Dependencies): CriticalPointsResult {
  try {
    const ctx = new AnalysisEvidence(input, target, options, deps.symbolic);
    const original = ctx.initialDomain();
    const domain = original.value;
    const derivative = domain.isEmpty() ? undefined : ctx.derivative(original, 1);
    let unresolved = domain;
    let stationary = RealSet.empty();
    let positive = RealSet.empty();
    let negative = RealSet.empty();
    let incomplete = false;
    let gapsKnown = false;
    let families: readonly ParametricFamily[] | undefined;
    const guards = [...original.conditions];
    if (derivative) {
      guards.push(...derivative.conditions);
      const zero = ctx.sign(derivative.signValue, 'zero', guards);
      const pos = ctx.sign(derivative.signValue, 'positive', guards);
      const neg = ctx.sign(derivative.signValue, 'negative', guards);
      if (zero) {
        gapsKnown = true;
        guards.push(...zero.conditions);
        stationary = ctx.set('intersect', zero.value, derivative.established);
        unresolved = ctx.set('difference', domain, derivative.established);
      } else if (!options.interval && !guards.length &&
          wholeLine(domain) && wholeLine(derivative.established)) {
        families = periodicFamilies(derivative.value, ctx, deps);
        if (families) unresolved = RealSet.empty();
      }
      if (pos && neg) {
        guards.push(...pos.conditions, ...neg.conditions);
        positive = ctx.set('intersect', pos.value, derivative.established);
        negative = ctx.set('intersect', neg.value, derivative.established);
      } else {
        incomplete = true;
      }
    } else if (!domain.isEmpty()) {
      incomplete = true;
    }

    const candidates: {endpoint: RealSetEndpoint; origin: CriticalPointOrigin}[] = [];
    const add = (endpoint: RealSetEndpoint, origin: CriticalPointOrigin) => {
      if (!isInfinity(endpoint)) candidates.push({endpoint, origin});
    };
    const isolated = (set: RealSet, origin: CriticalPointOrigin) => fromNormalizedPieces(set.pieces.filter((p) => {
      if (ctx.order(p.lo, p.hi) !== 0) return true;
      add(p.lo, origin);
      return false;
    }));
    const stationaryIntervals = isolated(stationary, 'stationary');
    // Only isolated gaps in otherwise established derivative coverage are individual candidates.
    if (gapsKnown) unresolved = isolated(unresolved, 'derivative-unestablished');
    for (const p of domain.pieces) {
      if (p.loClosed) add(p.lo, 'boundary');
      if (p.hiClosed) add(p.hi, 'boundary');
    }
    candidates.sort((a, b) => ctx.order(a.endpoint, b.endpoint) || priority[b.origin] - priority[a.origin]);
    const continuous = candidates.length > 0 && ctx.isContinuous();
    if (candidates.length > 0 && !continuous) incomplete = true;
    const points = candidates.filter((candidate, i) => !i || ctx.order(candidates[i - 1]!.endpoint, candidate.endpoint) !== 0)
      .map((p) => Object.freeze({...p, classification: classify(p.endpoint, domain, positive, negative, continuous, ctx)}));
    const allConditions = uniqueConditions(guards);
    const originalKeys = new Set(original.conditions.map(conditionKey));
    const assumed = options.conditions === 'all' ? [] :
      allConditions.filter((c) => originalKeys.has(conditionKey(c)) && isGenericCondition(c, {symbolic: {algebra: deps.symbolic.algebra}} as never));
    const base = {
      target, points: Object.freeze(points), stationaryIntervals,
      conditions: Object.freeze(allConditions.filter((c) => !assumed.includes(c))),
      ...(assumed.length ? {assumed: Object.freeze(assumed)} : {}),
      ...(options.diagnostics ? {steps: Object.freeze([Object.freeze({
        rule: 'critical-derivative-regions', obligation: derivative?.signValue.toString() ?? '', detail: domain.toString()
      })])} : {})
    };
    return unresolved.isEmpty() && !incomplete ? Object.freeze({kind: 'points', ...base}) :
      Object.freeze({kind: 'partial', ...base, unresolvedStationarity: unresolved, classificationIncomplete: incomplete,
        ...(families ? {families} : {})});
  } catch (error) {
    if (error instanceof AnalysisFailure) return error.result;
    if (error instanceof PolynomialWorkExceeded) return Object.freeze({kind: 'limit', limit: 'polynomial-work'});
    throw error;
  }
}

export const createCriticalPoints = /* @__PURE__ */ withHelp(customFactory('criticalPoints', ['symbolic', 'EqualityNode', 'trigonometricSolve'], (dependencies) =>
  (input: MathNode | string, target: string, options: AnalysisOptions = {}): CriticalPointsResult =>
    run(input, target, options, dependencies as unknown as Dependencies)), criticalPointsDoc);
