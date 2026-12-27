import {withHelp} from '../help/documentation.js';
import {quadratureDoc} from '../help/catalog.js';
import type {MathNode} from 'mathjs';
import {MatrixLimit} from '../algebra/exact-field.js';
import {PolynomialWorkExceeded} from '../algebra/univariate.js';
import {exactRationalValue} from '../core/exact-rational.js';
import type {ExpressionLimitKind} from '../core/expression-result.js';
import {conditionToPredicate} from '../core/legacy-condition.js';
import {oddRootsAsPowers} from '../core/odd-root.js';
import {customFactory} from '../custom-factory.js';
import {EndpointBudgetError} from '../inequalities/algebraic-endpoint.js';
import {validateDomainOptions} from '../inequalities/domain.js';
import {continuousOnKnownDomain} from '../real-analysis/evidence.js';
import {CountingWork, isInfinity, isRational, rationalEndpoint} from '../sets/endpoint.js';
import type {RealSetEndpoint} from '../sets/endpoint.js';
import {fromNormalizedPieces} from '../sets/real-set.js';
import {DEFAULT_SOLVER_LIMITS} from '../solve-types.js';
import {DefiniteContext, DefiniteFailure, exactDefiniteWith} from './definite-integral.js';
import type {DefiniteIntegralReason, IntegralBound} from './definite-integral.js';
import {gaussKronrod, NumericEvaluationFailure} from './gauss-kronrod.js';
import type {NumericIntegral, NumericTolerance} from './gauss-kronrod.js';
import {Decline} from './integrate.js';
import type {IntegrateOptions, IntegrationHost} from './integrate.js';
import {realScalar} from './integration-evaluator.js';

export interface QuadratureOptions extends Omit<IntegrateOptions, 'limits'> {
  readonly absoluteTolerance?: number;
  readonly relativeTolerance?: number;
  readonly limits?: {
    readonly work?: number;
    readonly functionEvaluations?: number;
    readonly intervalSubdivisions?: number;
  };
}

export type NumericIntegralReason = 'numeric-bounds' | 'nonfinite-evaluation' | 'unfixed-parameter' | 'divergent-integral';
export type QuadratureReason = DefiniteIntegralReason | NumericIntegralReason;
export type QuadratureResult = NumericIntegral |
  {readonly kind: 'unsupported'; readonly reason: QuadratureReason} |
  {readonly kind: 'limit'; readonly limit: ExpressionLimitKind};

type Configuration = {
  readonly symbolic: IntegrateOptions;
  readonly work: number;
  readonly tolerance: NumericTolerance;
  readonly evaluations: number;
  readonly subdivisions: number;
};

export function quadratureConfiguration(options: QuadratureOptions): Configuration {
  const {absoluteTolerance: absolute = 1e-10, relativeTolerance: relative = 1e-10, limits, ...rest} = options;
  const {work: polynomial, functionEvaluations = DEFAULT_SOLVER_LIMITS.functionEvaluations,
    intervalSubdivisions = DEFAULT_SOLVER_LIMITS.intervalSubdivisions, ...unknown} = limits ?? {};
  if (Object.keys(unknown).length) throw new RangeError('Unknown integration limit');
  if (!Number.isFinite(absolute) || absolute < 0 || !Number.isFinite(relative) || relative < 0 || absolute + relative === 0) {
    throw new RangeError('Expected finite nonnegative tolerances with a positive absolute or relative tolerance');
  }
  for (const [name, value] of [['functionEvaluations', functionEvaluations], ['intervalSubdivisions', intervalSubdivisions]] as const) {
    if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`Invalid ${name} limit`);
  }
  const symbolic = {...rest, ...(polynomial === undefined ? {} : {limits: {work: polynomial}})};
  return {symbolic, work: validateDomainOptions(symbolic), tolerance: Object.freeze({absolute, relative}),
    evaluations: functionEvaluations, subdivisions: intervalSubdivisions};
}

const unsupported = (reason: QuadratureReason): QuadratureResult => Object.freeze({kind: 'unsupported', reason});
const limited = (limit: ExpressionLimitKind): QuadratureResult => Object.freeze({kind: 'limit', limit});

function numericEndpoint(endpoint: RealSetEndpoint): number {
  if (isInfinity(endpoint)) return endpoint.sign * Infinity;
  if (isRational(endpoint)) return Number(endpoint.value.numerator) / Number(endpoint.value.denominator);
  return endpoint.kind === 'constant' && endpoint.toJSON().name === 'pi' ? Math.PI : NaN;
}

export function runQuadrature(host: IntegrationHost, input: MathNode | string, variable: string,
  lower: IntegralBound, upper: IntegralBound, config: Configuration, work: CountingWork): QuadratureResult {
  if (typeof variable !== 'string' || !variable.trim() || host.math.has(variable)) throw new TypeError('Expected a free variable');
  if (config.symbolic.domain === 'complex') return unsupported('complex-domain');
  const c = new DefiniteContext(variable, config.symbolic, host, work);
  const {tolerance, evaluations, subdivisions} = config;
  try {
    c.normalizeAssumptions();
    if (typeof input === 'string') c.work.charge(input.length);
    const given = typeof input === 'string' ? host.nodes.parse(input) : input;
    if (!given?.isNode) throw new TypeError('Expected a MathJS expression');
    const original = oddRootsAsPowers(given, host.nodes);
    const start = c.readBound(lower);
    const end = c.readBound(upper);
    const order = c.boundOrder(start, end);
    const [left, right] = order <= 0 ? [start, end] : [end, start];
    if (!left.endpoint || !right.endpoint) return unsupported('numeric-bounds');
    const lo = left.endpoint;
    const hi = right.endpoint;
    if (order === 0) {
      if (isInfinity(lo)) return unsupported('invalid-bound');
      return gaussKronrod([], false, tolerance, evaluations, subdivisions)!;
    }
    const expression = c.specialize(original);
    if (c.symbols(expression).some((name) => name !== variable)) return unsupported('unfixed-parameter');
    const span = fromNormalizedPieces([{lo, hi, loClosed: !isInfinity(lo), hiClosed: !isInfinity(hi)}]);
    const domain = c.realDomain(expression, 'unproved-domain');
    if (c.conditions.size || !continuousOnKnownDomain(expression, host, work)) return unsupported('unproved-domain');
    const missing = c.absent(span, domain, 'unproved-domain');
    const cuts: RealSetEndpoint[] = [lo, hi];
    for (const part of missing.pieces) {
      c.work.charge(1);
      if (c.endpointOrder(part.lo, part.hi) < 0) return unsupported('outside-domain');
      if (cuts.every((cut) => c.endpointOrder(cut, part.lo) !== 0)) cuts.push(part.lo);
    }
    if (!missing.isEmpty() || isInfinity(lo) || isInfinity(hi)) {
      const proof = exactDefiniteWith(host)(expression, variable, left.node, right.node, config.symbolic, work);
      if (proof.kind === 'limit') return proof;
      if (proof.kind === 'divergent') return unsupported('divergent-integral');
      if (proof.kind !== 'expression' || [...proof.conditions, ...(proof.assumed ?? [])].some((condition) =>
        c.truth(conditionToPredicate(host.predicates, condition)) !== 'proven')) return unsupported('unproved-convergence');
    }
    cuts.sort((a, b) => c.endpointOrder(a, b));
    const bindings = new Map<string, number>();
    const charts = cuts.slice(1).map((b, i) => {
      const a = cuts[i]!;
      const left = numericEndpoint(a);
      const right = numericEndpoint(b);
      const unboundedLeft = isInfinity(a);
      const unboundedRight = isInfinity(b);
      if ((!unboundedLeft && !Number.isFinite(left)) || (!unboundedRight && !Number.isFinite(right)) || !(left < right)) {
        throw new DefiniteFailure('numeric-bounds');
      }
      const lowerChart = unboundedLeft ? unboundedRight ? -1 : 0 : unboundedRight ? 0 : left;
      const upperChart = unboundedLeft || unboundedRight ? 1 : right;
      const evaluate = (point: number): number => {
        let x = point;
        let jacobian = 1;
        if (unboundedLeft && unboundedRight) {
          const scale = 1 - point * point;
          x = point / scale;
          jacobian = (1 + point * point) / (scale * scale);
        } else if (unboundedLeft || unboundedRight) {
          const scale = 1 - point;
          const shift = point / scale;
          x = unboundedLeft ? right - shift : left + shift;
          jacobian = 1 / (scale * scale);
        }
        if (!Number.isFinite(x) || !Number.isFinite(jacobian) || !(left < x && x < right)) throw new NumericEvaluationFailure();
        const exact = exactRationalValue(host.nodes.constant(x));
        if (!exact) throw new NumericEvaluationFailure();
        const sample = rationalEndpoint(exact);
        if (c.endpointOrder(a, sample) !== -1 || c.endpointOrder(sample, b) !== -1) throw new NumericEvaluationFailure();
        bindings.set(variable, x);
        return realScalar(expression, c, bindings, true) * jacobian;
      };
      return {lo: lowerChart, hi: upperChart, evaluate};
    });
    return gaussKronrod(charts, order > 0, tolerance, evaluations, subdivisions) ?? unsupported('numeric-bounds');
  } catch (error) {
    if (error instanceof NumericEvaluationFailure) return unsupported('nonfinite-evaluation');
    if (error instanceof DefiniteFailure) return unsupported(error.reason);
    if (error instanceof Decline) return unsupported('unproved-domain');
    if (error instanceof MatrixLimit) return limited(error.limit);
    if (error instanceof PolynomialWorkExceeded || error instanceof EndpointBudgetError) return limited('polynomial-work');
    throw error;
  }
}

export function quadratureWith(host: IntegrationHost) {
  return (input: MathNode | string, variable: string, lower: IntegralBound, upper: IntegralBound,
    options: QuadratureOptions = {}): QuadratureResult => {
    const configuration = quadratureConfiguration(options);
    return runQuadrature(host, input, variable, lower, upper, configuration, new CountingWork(configuration.work));
  };
}

export const createQuadrature = /* @__PURE__ */ withHelp(customFactory('quadrature', ['symbolic'],
  (deps) => quadratureWith((deps as {symbolic: IntegrationHost}).symbolic)), quadratureDoc);
