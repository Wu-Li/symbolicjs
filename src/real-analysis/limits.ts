import {isConstantNode, isOperatorNode, isParenthesisNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {ExactField, MatrixDecline, MatrixLimit} from '../algebra/exact-field.js';
import {sortedTerms} from '../algebra/multivariate.js';
import {PolynomialWorkExceeded} from '../algebra/univariate.js';
import {compareRationals, exactRationalValue} from '../core/exact-rational.js';
import {discoverFreeSymbols} from '../core/free-symbols.js';
import type {ExpressionLimitKind} from '../core/expression-result.js';
import {conditionToPredicate} from '../core/legacy-condition.js';
import {resolveAssumptions} from '../core/refine.js';
import {structuralKey} from '../core/structural-key.js';
import {substituteSymbol} from '../core/substitution.js';
import {customFactory} from '../custom-factory.js';
import {EndpointBudgetError} from '../inequalities/algebraic-endpoint.js';
import {constantEndpointWithWork} from '../inequalities/constant-endpoint.js';
import {validateDomainOptions} from '../inequalities/domain.js';
import type {DomainOfHost} from '../inequalities/domain.js';
import {solveInequalityWith} from '../inequalities/solve-inequality.js';
import {AdapterWork} from '../inequalities/work.js';
import {compareEndpoints, CountingWork, rationalEndpoint} from '../sets/endpoint.js';
import type {RealSetEndpoint} from '../sets/endpoint.js';
import {containsTri} from '../sets/real-set.js';
import type {InternalSetOptions} from '../sets/real-set.js';
import type {Condition, ExcludedCase} from '../solve-types.js';
import {continuousOnKnownDomain} from './evidence.js';
import {seriesWith, TaylorContext} from './taylor.js';
import type {SeriesDirection, SeriesOptions, SeriesPoint} from './taylor.js';

export type LimitOptions = SeriesOptions;
export type LimitReason = 'not-defined-near-point' | 'different-one-sided-limits';
export type LimitUnsupportedReason = 'unsupported-domain' | 'unproved-leading' | 'unproved-two-sided' | 'invalid-point' | 'complex-domain';
export interface LimitScope {
  readonly conditions: readonly Condition[];
  readonly assumed?: readonly Condition[];
  readonly excluded?: readonly ExcludedCase[];
}
type Payload =
  | {readonly kind: 'value'; readonly value: MathNode}
  | {readonly kind: 'infinite'; readonly sign: -1 | 1}
  | {readonly kind: 'does-not-exist'; readonly reason: LimitReason}
  | {readonly kind: 'unsupported'; readonly reason: LimitUnsupportedReason}
  | {readonly kind: 'limit'; readonly limit: ExpressionLimitKind};
export type SideLimit = Payload & LimitScope;
export type LimitValueResult = SideLimit & {readonly direction: SeriesDirection};

const emptyScope: LimitScope = Object.freeze({conditions: Object.freeze([])});
const condKey = (c: Condition) => `${c.kind}:${structuralKey(c.expression)}`;
const signature = (scope: LimitScope) => JSON.stringify([
  scope.conditions.map(condKey).sort(), scope.assumed?.map(condKey).sort() ?? [],
  scope.excluded?.map((x) => JSON.stringify([x.conditions.map(condKey).sort(), x.specialization && structuralKey(x.specialization)])).sort() ?? []
]);
const disclosed = ({conditions, assumed, excluded}: LimitScope): LimitScope => ({
  conditions, ...(assumed?.length ? {assumed} : {}), ...(excluded?.length ? {excluded} : {})
});
const outcome = (payload: Payload, scope: LimitScope = emptyScope): SideLimit => ({...payload, ...disclosed(scope)});
const unavailable = (reason: LimitUnsupportedReason): SideLimit => outcome({kind: 'unsupported', reason});
const absent = (scope?: LimitScope): SideLimit => outcome({kind: 'does-not-exist', reason: 'not-defined-near-point'}, scope);
const valueOf = (value: MathNode, scope?: LimitScope): SideLimit => outcome({kind: 'value', value}, scope);
const unwrap = (n: MathNode): MathNode => isParenthesisNode(n) ? unwrap(n.content) : n;

function infinity(node: MathNode, host: DomainOfHost): -1 | 1 | undefined {
  const n = unwrap(node);
  if (isConstantNode(n)) return n.value === Infinity ? 1 : n.value === -Infinity ? -1 : undefined;
  if (isSymbolNode(n) && n.name === 'Infinity') {
    const math = host.math as typeof host.math & {lookup(name: string): unknown};
    return math.lookup('Infinity') === Infinity ? 1 : undefined;
  }
  if (isOperatorNode(n) && n.fn === 'unaryMinus' && n.args.length === 1) {
    const inside = infinity(n.args[0]!, host);
    return inside === undefined ? undefined : inside === 1 ? -1 : 1;
  }
}

class LimitContext {
  readonly work: CountingWork;
  readonly polynomialWork: AdapterWork;
  readonly coefficients: TaylorContext;
  readonly series: ReturnType<typeof seriesWith>;

  constructor(readonly host: DomainOfHost, readonly variable: string, readonly point: MathNode, readonly options: LimitOptions, maximum: number) {
    this.work = new CountingWork(maximum);
    this.polynomialWork = new AdapterWork(this.work);
    this.coefficients = new TaylorContext(variable, point, 1, 'right', options, host, this.polynomialWork);
    this.series = seriesWith(host);
  }

  truth(property: 'positive' | 'negative' | 'zero' | 'nonzero', node: MathNode, scope: LimitScope): string {
    const exact = this.coefficients.exact(node);
    if (exact) return this.coefficients.truth(property, node);
    let assumptions = resolveAssumptions(this.options.assumptions, this.host);
    try {
      for (const condition of [...scope.conditions, ...(scope.assumed ?? [])]) {
        assumptions = (assumptions ?? this.host.assumptions()).with(conditionToPredicate(this.host.predicates, condition), 'proven');
      }
    } catch {
      return 'unknown';
    }
    this.polynomialWork.charge(1);
    return this.host.ask(this.host.predicates[property](node), {
      domain: 'real', mode: 'strict', ...(assumptions ? {assumptions} : {})
    }).truth;
  }

  rationalEnd(expression: MathNode, end: -1 | 1): SideLimit {
    if (discoverFreeSymbols(expression, (name) => this.host.math.has(name)).some((name) => name !== this.variable)) {
      return unavailable('unsupported-domain');
    }
    const field = new ExactField([this.variable], new Map(), 128, this.polynomialWork, this.host.nodes);
    try {
      const f = field.read(expression);
      // Original denominator masks are nonzero univariate polynomials, which have finitely many zeros.
      if (!f.n.size) return valueOf(this.coefficients.zero);
      const [n] = sortedTerms(f.n);
      const [d] = sortedTerms(f.d);
      this.polynomialWork.charge(f.n.size + f.d.size);
      const degree = n!.exponents[0]! - d!.exponents[0]!;
      if (degree < 0) return valueOf(this.coefficients.zero);
      if (degree === 0) return valueOf(this.coefficients.q(this.coefficients.numeric.rational(n!.coefficient, d!.coefficient)));
      const positive = (n!.coefficient > 0n) === (d!.coefficient > 0n);
      const sign = positive !== (end === -1 && degree % 2 === 1) ? 1 : -1;
      return outcome({kind: 'infinite', sign});
    } catch (error) {
      if (error instanceof MatrixDecline) return error.reason === 'undefined-entry' ? absent() : unavailable('unsupported-domain');
      throw error;
    }
  }

  private endpoint(): RealSetEndpoint | undefined {
    const q = this.coefficients.exact(this.point);
    if (q) return rationalEndpoint(q);
    const n = unwrap(this.point);
    if (isSymbolNode(n) && n.name === 'pi' && this.coefficients.standardConstant('pi')) {
      return constantEndpointWithWork('pi', undefined, this.work);
    }
  }

  private compare(a: RealSetEndpoint, b: RealSetEndpoint) {
    const result = compareEndpoints(a, b, this.work);
    if (result === 'undecided' && this.work.used > this.work.maximum) throw new PolynomialWorkExceeded();
    return result;
  }

  finiteSide(expression: MathNode, side: 'left' | 'right'): SideLimit {
    const expansion = this.series(expression, this.variable, this.point, 1, {...this.options, direction: side}, this.polynomialWork);
    if (expansion.kind === 'limit') return outcome(expansion);
    if (expansion.kind === 'expression') {
      const scope = disclosed(expansion);
      // A certified source expansion gives a whole original punctured side.
      const ordered = [...expansion.series.terms].sort((a, b) =>
        a.exponent.numerator * b.exponent.denominator - b.exponent.numerator * a.exponent.denominator ||
        b.logPower - a.logPower);
      for (const term of ordered) {
        const {coefficient, exponent, logPower} = term;
        if (exponent.numerator > 0 || exponent.numerator === 0 && logPower < 0) return valueOf(this.coefficients.zero, scope);
        if (exponent.numerator === 0 && logPower === 0) return valueOf(coefficient, scope);
        if (this.truth('zero', coefficient, scope) === 'proven') continue;
        const positive = this.truth('positive', coefficient, scope) === 'proven';
        const negative = this.truth('negative', coefficient, scope) === 'proven';
        if (!positive && !negative) return outcome({kind: 'unsupported', reason: 'unproved-leading'}, scope);
        const sign = positive !== (logPower % 2 !== 0) ? 1 : -1;
        return outcome({kind: 'infinite', sign}, scope);
      }
      return valueOf(this.coefficients.zero, scope);
    }
    if (expansion.reason === 'invalid-point') return unavailable('invalid-point');

    const endpoint = this.endpoint();
    if (!endpoint) return unavailable('unsupported-domain');
    const equality = this.host.nodes.operator('==', 'equal', [expression, expression]);
    const domain = solveInequalityWith(this.host)(equality, this.variable, this.options, this.work);
    if (domain.kind === 'limit') return outcome(domain);
    if (domain.kind !== 'set') return unavailable('unsupported-domain');
    let unknown = false;
    let accumulates = false;
    for (const piece of domain.value.pieces) {
      this.polynomialWork.charge(1);
      const lo = this.compare(piece.lo, endpoint);
      const hi = this.compare(piece.hi, endpoint);
      if (lo === 'undecided' || hi === 'undecided') { unknown = true; continue; }
      if (side === 'left' ? lo < 0 && hi >= 0 : lo <= 0 && hi > 0) { accumulates = true; break; }
    }
    if (!accumulates) return unknown ? outcome({kind: 'unsupported', reason: 'unsupported-domain'}, domain) : absent(domain);
    const setOptions: InternalSetOptions = {work: this.work};
    const membership = containsTri(domain.value, endpoint, setOptions);
    if (membership === 'undecided' && this.work.used > this.work.maximum) throw new PolynomialWorkExceeded();
    if (membership !== true || !continuousOnKnownDomain(expression, this.host, this.work)) {
      return outcome({kind: 'unsupported', reason: 'unproved-leading'}, domain);
    }
    expression.traverse(() => this.polynomialWork.charge(1));
    const substituted = substituteSymbol(expression, this.variable, this.point);
    const q = this.coefficients.exact(substituted);
    return valueOf(q ? this.coefficients.q(q) : substituted, domain);
  }

  merge(left: SideLimit, right: SideLimit): SideLimit {
    if (left.kind === 'limit') return left;
    if (right.kind === 'limit') return right;
    if (signature(left) !== signature(right)) return unavailable('unproved-two-sided');
    if (left.kind === 'unsupported' || right.kind === 'unsupported') {
      return outcome({kind: 'unsupported', reason: left.kind === 'unsupported' && right.kind === 'unsupported' &&
        left.reason === right.reason ? left.reason : 'unproved-two-sided'}, left);
    }
    if (left.kind === 'does-not-exist') return right;
    if (right.kind === 'does-not-exist') return left;
    const mismatch = () => outcome({kind: 'does-not-exist', reason: 'different-one-sided-limits'}, left);
    if (left.kind === 'infinite') return right.kind === 'infinite' && left.sign === right.sign ? left : mismatch();
    if (right.kind === 'infinite') return mismatch();
    const a = this.coefficients.exact(left.value);
    const b = this.coefficients.exact(right.value);
    if (a && b) return compareRationals(a, b) === 0 ? left : mismatch();
    if (structuralKey(left.value) === structuralKey(right.value)) return left;
    const difference = this.coefficients.binary('add', left.value, this.coefficients.neg(right.value));
    if (this.truth('zero', difference, left) === 'proven') return left;
    if (this.truth('nonzero', difference, left) === 'proven') return mismatch();
    return outcome({kind: 'unsupported', reason: 'unproved-two-sided'}, left);
  }
}

export function limitWith(host: DomainOfHost) {
  return (input: MathNode | string, variable: string, point: SeriesPoint, options: LimitOptions = {}): LimitValueResult => {
    const maximum = validateDomainOptions(options);
    const direction = options.direction ?? 'two-sided';
    if (!['two-sided', 'left', 'right'].includes(direction)) throw new TypeError('Invalid limit direction');
    if (typeof variable !== 'string' || !variable.trim() || host.math.has(variable)) throw new TypeError('Expected a free variable');
    const finish = (value: SideLimit): LimitValueResult => Object.freeze({...value, direction});
    if (options.domain === 'complex') return finish(unavailable('complex-domain'));
    const {nodes} = host;
    try {
      const pointNode = typeof point === 'string' ? nodes.parse(point) : typeof point === 'number' ? nodes.constant(point) : point;
      if (!pointNode?.isNode) throw new TypeError('Expected a MathJS point');
      const ctx = new LimitContext(host, variable, pointNode, options, maximum);
      if (typeof input === 'string') ctx.polynomialWork.charge(input.length);
      if (typeof point === 'string') ctx.polynomialWork.charge(point.length);
      const expression = typeof input === 'string' ? nodes.parse(input) : input;
      if (!expression?.isNode) throw new TypeError('Expected a MathJS expression');
      const end = infinity(pointNode, host);
      if (end) {
        if (direction === (end === 1 ? 'right' : 'left')) return finish(absent());
        return finish(ctx.rationalEnd(expression, end));
      }
      if (direction !== 'two-sided') return finish(ctx.finiteSide(expression, direction));
      const left = ctx.finiteSide(expression, 'left');
      if (left.kind === 'limit') return finish(left);
      return finish(ctx.merge(left, ctx.finiteSide(expression, 'right')));
    } catch (error) {
      if (error instanceof MatrixLimit) return finish(outcome({kind: 'limit', limit: error.limit}));
      if (error instanceof PolynomialWorkExceeded || error instanceof EndpointBudgetError) {
        return finish(outcome({kind: 'limit', limit: 'polynomial-work'}));
      }
      throw error;
    }
  };
}

export const createLimit = customFactory('limit', ['symbolic'], (deps) => limitWith((deps as {symbolic: DomainOfHost}).symbolic));
