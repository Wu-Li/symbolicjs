import {withHelp} from '../help/documentation.js';
import {singularitiesDoc} from '../help/catalog.js';
import type {MathNode} from 'mathjs';
import {MatrixLimit} from '../algebra/exact-field.js';
import {PolynomialWorkExceeded} from '../algebra/univariate.js';
import type {ExpressionLimitKind} from '../core/expression-result.js';
import {customFactory} from '../custom-factory.js';
import {EndpointBudgetError} from '../inequalities/algebraic-endpoint.js';
import type {DomainOfHost, DomainOfOptions} from '../inequalities/domain.js';
import {validateDomainOptions} from '../inequalities/domain.js';
import {solveInequalityWith} from '../inequalities/solve-inequality.js';
import {compareEndpoints, CountingWork, isInfinity, isRational} from '../sets/endpoint.js';
import type {RealSetEndpoint} from '../sets/endpoint.js';
import {containsTri} from '../sets/real-set.js';
import type {InternalSetOptions} from '../sets/real-set.js';
import {continuousOnKnownDomain} from './evidence.js';
import {LimitContext, sameLimitScope} from './limits.js';
import type {LimitScope, SideLimit} from './limits.js';
import type {SeriesResult} from './taylor.js';

export type SingularitiesOptions = DomainOfOptions;
export type SingularityClassification = 'removable' | 'pole' | 'jump' | 'essential' |
  'infinite-discontinuity' | 'boundary' | 'unclassified';
type Classification =
  | {readonly classification: 'pole'; readonly order: number}
  | {readonly classification: Exclude<SingularityClassification, 'pole'>};
export type Singularity = {readonly endpoint: RealSetEndpoint} & Classification;

type Data = LimitScope & {readonly target: string; readonly points: readonly Singularity[]};
export type SingularitiesResult =
  | (Data & {readonly kind: 'points'})
  | (Data & {readonly kind: 'partial'; readonly reason: 'unproved-domain' | 'unproved-classification' | 'unproved-breakpoints'})
  | {readonly kind: 'unsupported'; readonly reason: 'complex-domain'}
  | {readonly kind: 'limit'; readonly limit: ExpressionLimitKind};

interface Candidate {
  endpoint: RealSetEndpoint;
  left?: true;
  right?: true;
}

function certify(
  expression: MathNode, original: LimitScope, context: LimitContext
): Classification {
  const expansions = (['left', 'right'] as const).map((direction) => context.series(
    expression, context.variable, context.point, 1, {...context.options, direction}, context.polynomialWork));
  const leading = (s: SeriesResult) => {
    if (s.kind === 'limit') throw new MatrixLimit(s.limit);
    if (s.kind !== 'expression' || !sameLimitScope(s, original)) return;
    const terms = [...s.series.terms].sort((a, b) =>
      a.exponent.numerator * b.exponent.denominator - b.exponent.numerator * a.exponent.denominator ||
      b.logPower - a.logPower);
    for (const term of terms) {
      context.polynomialWork.charge(1);
      if (context.truth('zero', term.coefficient, original) === 'proven') continue;
      if (context.truth('nonzero', term.coefficient, original) === 'proven') return term;
      return;
    }
  };
  const a = leading(expansions[0]!);
  const b = leading(expansions[1]!);
  if (a && b && !a.logPower && !b.logPower && a.exponent.denominator === 1 && b.exponent.denominator === 1 &&
      a.exponent.numerator === b.exponent.numerator && a.exponent.numerator < 0) {
    const order = -a.exponent.numerator;
    const c = context.coefficients;
    const reflected = order % 2 ? c.neg(a.coefficient) : a.coefficient;
    if (context.compareValues(reflected, b.coefficient, original) === 'equal') return {classification: 'pole', order};
  }
  const sides = (['left', 'right'] as const).map((side) => context.side(expression, side));
  const applicable = (side: SideLimit) => {
    if (side.kind === 'limit') throw new MatrixLimit(side.limit);
    return sameLimitScope(side, original);
  };
  const [left, right] = sides as [SideLimit, SideLimit];
  const leftProven = applicable(left);
  const rightProven = applicable(right);
  if (leftProven && left.kind === 'infinite' || rightProven && right.kind === 'infinite') {
    return {classification: 'infinite-discontinuity'};
  }
  if (leftProven && left.kind === 'does-not-exist' && left.reason === 'oscillatory' ||
      rightProven && right.kind === 'does-not-exist' && right.reason === 'oscillatory') {
    return {classification: 'essential'};
  }
  if (leftProven && rightProven && left.kind === 'value' && right.kind === 'value') {
    const comparison = context.compareValues(left.value, right.value, original);
    if (comparison === 'equal') return {classification: 'removable'};
    if (comparison === 'different') return {classification: 'jump'};
  }
  return {classification: 'unclassified'};
}

export function singularitiesWith(host: DomainOfHost) {
  return (input: MathNode | string, target: string, options: SingularitiesOptions = {}): SingularitiesResult => {
    const maximum = validateDomainOptions(options);
    if (typeof target !== 'string' || !target.trim() || host.math.has(target)) throw new TypeError('Expected a free variable');
    if (options.domain === 'complex') return Object.freeze({kind: 'unsupported', reason: 'complex-domain'});
    const {interval, ...unrestricted} = options;
    const work = new CountingWork(maximum);
    const charge = (count: number) => { if (!work.charge(count)) throw new PolynomialWorkExceeded(); };
    try {
      if (typeof input === 'string') charge(input.length);
      const expression = typeof input === 'string' ? host.nodes.parse(input) : input;
      if (!expression?.isNode) throw new TypeError('Expected a MathJS expression');
      const equality = host.nodes.operator('==', 'equal', [expression, expression]);
      const domain = solveInequalityWith(host)(equality, target, unrestricted, work);
      if (domain.kind === 'limit') return domain;
      if (domain.kind !== 'set') return Object.freeze({
        kind: 'partial', reason: 'unproved-domain', target, conditions: Object.freeze([]), points: Object.freeze([])
      });
      const candidates: Candidate[] = [];
      const order = (a: RealSetEndpoint, b: RealSetEndpoint) => {
        charge(1);
        const result = compareEndpoints(a, b, work);
        if (result === 'undecided' && work.used > work.maximum) throw new PolynomialWorkExceeded();
        return result;
      };
      let uncertain = false;
      const add = (endpoint: RealSetEndpoint, side: 'left' | 'right') => {
        if (isInfinity(endpoint)) return;
        const previous = candidates.at(-1);
        const comparison = previous && order(previous.endpoint, endpoint);
        if (comparison === 'undecided') uncertain = true;
        else if (comparison === 0) previous![side] = true;
        else candidates.push({endpoint, [side]: true});
      };
      for (const piece of domain.value.pieces) {
        charge(1);
        const width = order(piece.lo, piece.hi);
        if (width === 'undecided') uncertain = true;
        if (width !== -1) continue;
        add(piece.lo, 'right');
        add(piece.hi, 'left');
      }
      const points: Singularity[] = [];
      for (const candidate of candidates) {
        charge(1);
        if (interval) {
          const included = containsTri(interval, candidate.endpoint, {work} as InternalSetOptions);
          if (included === 'undecided') {
            if (work.used > work.maximum) throw new PolynomialWorkExceeded();
            uncertain = true;
          }
          if (included !== true) continue;
        }
        const {endpoint} = candidate;
        if (!candidate.left || !candidate.right) {
          points.push(Object.freeze({endpoint, classification: 'boundary'}));
          continue;
        }
        const seed = new LimitContext(host, target, host.nodes.constant(0), unrestricted, maximum, work);
        const node = isRational(endpoint) ? seed.coefficients.q(endpoint.value) :
          endpoint.kind === 'constant' && endpoint.toJSON().name === 'pi' && seed.coefficients.standardConstant('pi')
            ? host.nodes.symbol('pi') : undefined;
        const context = node && new LimitContext(host, target, node, unrestricted, maximum, work);
        const result = context ? certify(expression, domain, context) : {classification: 'unclassified' as const};
        uncertain ||= result.classification === 'unclassified';
        points.push(Object.freeze({...result, endpoint}));
      }
      const data = {target, points: Object.freeze(points), conditions: domain.conditions,
        ...(domain.assumed?.length ? {assumed: domain.assumed} : {})};
      if (uncertain) return Object.freeze({kind: 'partial', reason: 'unproved-classification', ...data});
      if (!domain.value.isEmpty() && !continuousOnKnownDomain(expression, host, work)) {
        return Object.freeze({kind: 'partial', reason: 'unproved-breakpoints', ...data});
      }
      return Object.freeze({kind: 'points', ...data});
    } catch (error) {
      if (error instanceof MatrixLimit) return Object.freeze({kind: 'limit', limit: error.limit});
      if (error instanceof PolynomialWorkExceeded || error instanceof EndpointBudgetError) {
        return Object.freeze({kind: 'limit', limit: 'polynomial-work'});
      }
      throw error;
    }
  };
}

export const createSingularities = /* @__PURE__ */ withHelp(customFactory('singularities', ['symbolic'],
  (deps) => singularitiesWith((deps as {symbolic: DomainOfHost}).symbolic)), singularitiesDoc);
