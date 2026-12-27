import {withHelp} from '../help/documentation.js';
import {definiteIntegralDoc} from '../help/catalog.js';
import {isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {MatrixLimit} from '../algebra/exact-field.js';
import {PolynomialWorkExceeded} from '../algebra/univariate.js';
import {exactRationalValue} from '../core/exact-rational.js';
import type {ExpressionResult} from '../core/expression-result.js';
import {oddRootsAsPowers} from '../core/odd-root.js';
import {structuralKey} from '../core/structural-key.js';
import {substituteSymbol} from '../core/substitution.js';
import {customFactory} from '../custom-factory.js';
import {EndpointBudgetError} from '../inequalities/algebraic-endpoint.js';
import {constantEndpointWithWork} from '../inequalities/constant-endpoint.js';
import {validateDomainOptions} from '../inequalities/domain.js';
import {solveInequalityWith} from '../inequalities/solve-inequality.js';
import {continuousOnKnownDomain} from '../real-analysis/evidence.js';
import {LimitContext} from '../real-analysis/limits.js';
import {infiniteEnd} from '../real-analysis/reciprocal-chart.js';
import type {SeriesPoint} from '../real-analysis/taylor.js';
import {compareEndpoints, CountingWork, isInfinity, NEGATIVE_INFINITY, POSITIVE_INFINITY, rationalEndpoint} from '../sets/endpoint.js';
import type {RealSetEndpoint} from '../sets/endpoint.js';
import {fromNormalizedPieces, operate} from '../sets/real-set.js';
import type {RealSet} from '../sets/real-set.js';
import type {Condition, ExcludedCase, VerificationResult} from '../solve-types.js';
import {halfAngleIntegral} from './half-angle-integral.js';
import {exponentialTail} from './exponential-tail.js';
import {ordinaryImproper} from './ordinary-improper.js';
import {quadratureConfiguration, runQuadrature} from './quadrature.js';
import type {NumericIntegralReason, QuadratureOptions, QuadratureResult} from './quadrature.js';
import {Decline as IntegrationDecline, IntegrationContext, integrateWith, unwrapIntegralNode} from './integrate.js';
import type {IntegrateOptions, IntegrationHost} from './integrate.js';

export type IntegralBound = SeriesPoint;
export interface DefiniteIntegralOptions extends QuadratureOptions {
  readonly numericFallback?: boolean;
}
export type DefiniteIntegralReason = 'complex-domain' | 'invalid-bound' | 'unordered-bounds' |
  'unproved-domain' | 'outside-domain' | 'unproved-antiderivative' | 'improper-required' | 'unproved-convergence' | NumericIntegralReason;
type Outcome = ExpressionResult<DefiniteIntegralReason>;
export type DefiniteIntegralResult = Exclude<Outcome, {kind: 'expression'}> |
  (Extract<Outcome, {kind: 'expression'}> & {
    readonly method: 'fundamental-theorem';
    readonly verification: VerificationResult & {readonly status: 'proven'};
  }) | Extract<QuadratureResult, {kind: 'approximate'}> | (IntegralScope & {readonly kind: 'divergent'; readonly reason: 'infinite' | 'oscillation'; readonly sign?: -1 | 1});

export type Bound = {readonly node: MathNode; readonly endpoint?: RealSetEndpoint};
type IntegralScope = {
  readonly conditions: readonly Condition[];
  readonly assumed?: readonly Condition[];
  readonly excluded?: readonly ExcludedCase[];
};

export class DefiniteFailure extends Error {
  constructor(readonly reason: DefiniteIntegralReason) { super(reason); }
}
const predicates = {
  zero: ['==', 'equal'], nonzero: ['!=', 'unequal'], positive: ['>', 'larger'],
  negative: ['<', 'smaller'], nonnegative: ['>=', 'largerEq'], nonpositive: ['<=', 'smallerEq']
} as const;

const whole = (set: RealSet): boolean =>
  set.pieces.length === 1 && isInfinity(set.pieces[0]!.lo) && isInfinity(set.pieces[0]!.hi);

export class DefiniteContext extends IntegrationContext {
  override normalizeAssumptions(): void {
    super.normalizeAssumptions();
    if (this.assumptions?.entries().some(({predicate}) => this.symbols(predicate.expression).includes(this.target))) {
      throw new TypeError('Definite integration assumptions must concern parameters');
    }
  }

  readBound(input: IntegralBound): Bound {
    if (typeof input === 'string') this.work.charge(input.length);
    const {nodes} = this.host;
    const node = typeof input === 'string' ? nodes.parse(input) : typeof input === 'number' ? nodes.constant(input) : input;
    if (!node?.isNode) throw new TypeError('Expected an integral bound');
    if (this.symbols(node).includes(this.target)) throw new DefiniteFailure('invalid-bound');
    const end = infiniteEnd(node, this.host, this.work);
    if (end) return {node, endpoint: end < 0 ? NEGATIVE_INFINITY : POSITIVE_INFINITY};
    const q = exactRationalValue(this.specialize(node));
    if (q) return {node: this.rational(q), endpoint: rationalEndpoint(q)};
    const open = unwrapIntegralNode(node);
    if (isSymbolNode(open)) {
      if (!this.host.math.has(open.name)) return {node};
      const limit = new LimitContext(this.host, this.target, this.zero, this.options, this.counter.maximum, this.counter);
      if (open.name === 'pi' && limit.coefficients.standardConstant('pi')) {
        return {node, endpoint: constantEndpointWithWork('pi', undefined, this.counter)};
      }
    }
    throw new DefiniteFailure('invalid-bound');
  }

  endpointOrder(left: RealSetEndpoint, right: RealSetEndpoint): -1 | 0 | 1 {
    this.work.charge(1);
    const order = compareEndpoints(left, right, this.counter);
    if (order === 'undecided') {
      if (this.counter.used > this.counter.maximum) throw new PolynomialWorkExceeded();
      throw new DefiniteFailure('unordered-bounds');
    }
    return order;
  }

  boundOrder(left: Bound, right: Bound): -1 | 0 | 1 {
    if (left.endpoint && right.endpoint) return this.endpointOrder(left.endpoint, right.endpoint);
    if (left.endpoint && isInfinity(left.endpoint)) return left.endpoint.sign;
    if (right.endpoint && isInfinity(right.endpoint)) return right.endpoint.sign === 1 ? -1 : 1;
    if (structuralKey(left.node) === structuralKey(right.node)) return 0;
    const p = this.host.predicates;
    const difference = this.reduce(this.sub(right.node, left.node));
    if (this.truth(p.zero(difference)) === 'proven') return 0;
    const reverse = this.reduce(this.neg(difference));
    if (this.truth(p.positive(difference)) === 'proven' || this.truth(p.negative(reverse)) === 'proven') return -1;
    if (this.truth(p.negative(difference)) === 'proven' || this.truth(p.positive(reverse)) === 'proven') return 1;
    throw new DefiniteFailure('unordered-bounds');
  }

  scopeOptions(): IntegrateOptions {
    return {...this.options, ...(this.assumptions ? {assumptions: this.assumptions} : {})};
  }

  scope(scope: IntegralScope): void {
    for (const condition of [...scope.conditions, ...(scope.assumed ?? [])]) {
      if (this.symbols(condition.expression).includes(this.target)) throw new DefiniteFailure('unproved-antiderivative');
      const predicateKey = structuralKey(condition.expression);
      const generic = scope.excluded?.find((entry) =>
        entry.conditions.some((guard) => guard.kind === 'zero' && structuralKey(guard.expression) === predicateKey));
      this.require(condition, generic ?? (scope.assumed?.includes(condition) && condition.kind === 'nonzero'
        ? {conditions: [{kind: 'zero', expression: condition.expression}]} : undefined));
    }
  }

  proveSet(relation: MathNode, reason: DefiniteIntegralReason): RealSet {
    const result = solveInequalityWith(this.host)(relation, this.target, this.scopeOptions(), this.counter);
    if (result.kind === 'limit') throw new MatrixLimit(result.limit);
    if (result.kind !== 'set') throw new DefiniteFailure(reason);
    this.scope(result);
    return result.value;
  }

  realDomain(expression: MathNode, reason: DefiniteIntegralReason): RealSet {
    const equality = this.host.nodes.operator('==', 'equal', [expression, expression]);
    return this.proveSet(equality, reason);
  }

  absent(span: RealSet, domain: RealSet, reason: DefiniteIntegralReason): RealSet {
    const result = operate('difference', span, domain, {work: this.counter});
    if (this.counter.used > this.counter.maximum) throw new PolynomialWorkExceeded();
    if (result.kind !== 'set') throw new DefiniteFailure(reason);
    return result.value;
  }

  guard(condition: Condition): RealSet {
    if (condition.kind === 'defined') throw new DefiniteFailure('unproved-antiderivative');
    const [op, fn] = predicates[condition.kind];
    const relation = this.host.nodes.operator(op, fn, [condition.expression, this.zero]);
    return this.proveSet(relation, 'unproved-antiderivative');
  }

  valueAt(primitive: MathNode, bound: Bound, side: 'left' | 'right'): MathNode {
    this.work.charge(1);
    if (bound.endpoint) {
      const ctx = new LimitContext(this.host, this.target, bound.node, this.scopeOptions(), this.counter.maximum, this.counter);
      const limit = ctx.side(primitive, side);
      if (limit.kind === 'limit') throw new MatrixLimit(limit.limit);
      if (limit.kind === 'value') {
        this.scope(limit);
        return limit.value;
      }
    }
    primitive.traverse(() => this.work.charge(1));
    return this.reduce(substituteSymbol(primitive, this.target, bound.node));
  }

  exact(value: MathNode): DefiniteIntegralResult {
    return Object.freeze({kind: 'expression', value, method: 'fundamental-theorem', ...this.disclose(),
      verification: Object.freeze({status: 'proven', evidence: Object.freeze({method: 'symbolic'})})});
  }

  proper(expression: MathNode, left: Bound, right: Bound, reversed: boolean): DefiniteIntegralResult {
    const lo = left.endpoint;
    const hi = right.endpoint;
    if (lo && isInfinity(lo) || hi && isInfinity(hi)) throw new DefiniteFailure('improper-required');
    const span = lo && hi ? fromNormalizedPieces([{lo, hi, loClosed: true, hiClosed: true}]) : undefined;
    const domain = this.realDomain(expression, 'unproved-domain');
    if (span) {
      const missing = this.absent(span, domain, 'unproved-domain');
      if (missing.pieces.some((piece) => this.endpointOrder(piece.lo, piece.hi) < 0)) throw new DefiniteFailure('outside-domain');
      if (!missing.isEmpty()) throw new DefiniteFailure('improper-required');
    } else if (!whole(domain)) throw new DefiniteFailure('unproved-domain');
    if (!continuousOnKnownDomain(expression, this.host, this.counter)) throw new DefiniteFailure('unproved-domain');
    const primitive = integrateWith(this.host)(expression, this.target, this.scopeOptions(), this.counter);
    if (primitive.kind === 'limit') throw new MatrixLimit(primitive.limit);
    if (primitive.kind !== 'expression' || primitive.verification.status !== 'proven') throw new DefiniteFailure('unproved-antiderivative');
    const isParameter = (condition: Condition) => !this.symbols(condition.expression).includes(this.target);
    this.scope({...primitive, conditions: primitive.conditions.filter(isParameter), assumed: (primitive.assumed ?? []).filter(isParameter)});
    for (const condition of [...primitive.conditions, ...(primitive.assumed ?? [])].filter((condition) => !isParameter(condition))) {
      const available = this.guard(condition);
      if (span ? !this.absent(span, available, 'unproved-antiderivative').isEmpty() : !whole(available)) {
        throw new DefiniteFailure('unproved-antiderivative');
      }
    }
    const primitiveDomain = this.realDomain(primitive.value, 'unproved-antiderivative');
    if ((span ? !this.absent(span, primitiveDomain, 'unproved-antiderivative').isEmpty() : !whole(primitiveDomain)) ||
        !continuousOnKnownDomain(primitive.value, this.host, this.counter)) throw new DefiniteFailure('unproved-antiderivative');
    const difference = this.sub(this.valueAt(primitive.value, right, 'left'), this.valueAt(primitive.value, left, 'right'));
    return this.exact(this.reduce(reversed ? this.neg(difference) : difference));
  }
}

export function exactDefiniteWith(host: IntegrationHost) {
  return (input: MathNode | string, variable: string, lower: IntegralBound, upper: IntegralBound,
    options: IntegrateOptions = {}, shared?: CountingWork): DefiniteIntegralResult => {
    const maximum = validateDomainOptions(options);
    if (typeof variable !== 'string' || !variable.trim() || host.math.has(variable)) throw new TypeError('Expected a free variable');
    if (options.domain === 'complex') return Object.freeze({kind: 'unsupported', reason: 'complex-domain'});
    const context = new DefiniteContext(variable, options, host, shared ?? new CountingWork(maximum));
    try {
      context.normalizeAssumptions();
      if (typeof input === 'string') context.work.charge(input.length);
      const given = typeof input === 'string' ? host.nodes.parse(input) : input;
      if (!given?.isNode) throw new TypeError('Expected a MathJS expression');
      const expression = oddRootsAsPowers(given, host.nodes);
      const beforeChart = context.snapshot();
      try {
        const chart = halfAngleIntegral(expression, lower, upper, context);
        if (chart) return chart;
      } catch (error) {
        if (!(error instanceof IntegrationDecline)) throw error;
      }
      context.restore(beforeChart);
      const start = context.readBound(lower);
      const end = context.readBound(upper);
      const order = context.boundOrder(start, end);
      if (order === 0) {
        if (start.endpoint && isInfinity(start.endpoint)) throw new DefiniteFailure('invalid-bound');
        return context.exact(context.zero);
      }
      const [left, right] = order < 0 ? [start, end] : [end, start];
      const initial = context.snapshot();
      try { return context.proper(expression, left, right, order > 0); }
      catch (error) {
        if (!(error instanceof DefiniteFailure) || error.reason !== 'improper-required' && error.reason !== 'unproved-antiderivative') throw error;
        context.restore(initial);
        const specialized = exponentialTail(expression, left, right, order > 0, context);
        if (specialized) return specialized;
        context.restore(initial);
        return ordinaryImproper(expression, left, right, order > 0, context);
      }
    } catch (error) {
      if (error instanceof DefiniteFailure) return Object.freeze({kind: 'unsupported', reason: error.reason});
      if (error instanceof IntegrationDecline) return Object.freeze({kind: 'unsupported', reason: 'unproved-antiderivative'});
      if (error instanceof MatrixLimit) return Object.freeze({kind: 'limit', limit: error.limit});
      if (error instanceof PolynomialWorkExceeded || error instanceof EndpointBudgetError) {
        return Object.freeze({kind: 'limit', limit: 'polynomial-work'});
      }
      throw error;
    }
  };
}

export function definiteIntegralWith(host: IntegrationHost) {
  const exact = exactDefiniteWith(host);
  return (input: MathNode | string, variable: string, lower: IntegralBound, upper: IntegralBound,
    options: DefiniteIntegralOptions = {}): DefiniteIntegralResult => {
    const {numericFallback, ...numeric} = options;
    if (numericFallback !== undefined && typeof numericFallback !== 'boolean') throw new TypeError('Expected a boolean numericFallback');
    const configuration = quadratureConfiguration(numeric);
    const work = new CountingWork(configuration.work);
    const result = exact(input, variable, lower, upper, configuration.symbolic, work);
    if (!numericFallback || result.kind !== 'unsupported' ||
        ['invalid-bound', 'unordered-bounds', 'outside-domain', 'complex-domain'].includes(result.reason)) return result;
    return runQuadrature(host, input, variable, lower, upper, configuration, work);
  };
}

export const createDefiniteIntegral = /* @__PURE__ */ withHelp(customFactory('definiteIntegral', ['symbolic'],
  (deps) => definiteIntegralWith((deps as {symbolic: IntegrationHost}).symbolic)), definiteIntegralDoc);
