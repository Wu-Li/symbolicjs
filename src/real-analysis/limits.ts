import {isConstantNode, isFunctionNode, isOperatorNode, isParenthesisNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {ExactField, MatrixDecline, MatrixLimit} from '../algebra/exact-field.js';
import {sortedTerms} from '../algebra/multivariate.js';
import {PolynomialWorkExceeded} from '../algebra/univariate.js';
import {compareRationals, exactRationalValue} from '../core/exact-rational.js';
import {discoverFreeSymbols} from '../core/free-symbols.js';
import type {ExpressionLimitKind} from '../core/expression-result.js';
import {DEFAULT_FUNCTION_FACETS} from '../core/function-facets.js';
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
import {growthAtEnd} from './growth.js';
import {seriesWith, TaylorContext, TaylorFailure} from './taylor.js';
import type {SeriesDirection, SeriesOptions, SeriesPoint, SeriesResult} from './taylor.js';

export type LimitOptions = SeriesOptions;
export type LimitReason = 'not-defined-near-point' | 'different-one-sided-limits' | 'oscillatory';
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
export const sameLimitScope = (a: LimitScope, b: LimitScope): boolean => signature(a) === signature(b);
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

export class LimitContext {
  readonly work: CountingWork;
  readonly polynomialWork: AdapterWork;
  readonly coefficients: TaylorContext;
  readonly series: ReturnType<typeof seriesWith>;

  constructor(readonly host: DomainOfHost, readonly variable: string, readonly point: MathNode, readonly options: LimitOptions, maximum: number, work = new CountingWork(maximum)) {
    this.work = work;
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

  fromSeries(expansion: SeriesResult): SideLimit | undefined {
    if (expansion.kind === 'limit') return outcome(expansion);
    if (expansion.kind === 'expression') {
      const scope = disclosed(expansion);
      if (!this.compatible(scope)) return unavailable('unsupported-domain');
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
  }

  finiteSide(expression: MathNode, side: 'left' | 'right'): SideLimit {
    const expansion = this.series(expression, this.variable, this.point, 1, {...this.options, direction: side}, this.polynomialWork);
    const certified = this.fromSeries(expansion);
    if (certified) return certified;
    if (expansion.kind !== 'unsupported') throw new Error('Series outcome lost its certificate');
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

  assumptions(scope: LimitScope) {
    let current = resolveAssumptions(this.options.assumptions, this.host);
    for (const condition of [...scope.conditions, ...(scope.assumed ?? [])]) {
      condition.expression.traverse(() => this.polynomialWork.charge(1));
      let {kind, expression} = condition;
      expression = unwrap(expression);
      while (isOperatorNode(expression) && expression.fn === 'unaryMinus' && expression.args.length === 1) {
        const reflected = {positive: 'negative', negative: 'positive', nonpositive: 'nonnegative', nonnegative: 'nonpositive'} as const;
        if (kind in reflected) kind = reflected[kind as keyof typeof reflected];
        expression = unwrap(expression.args[0]!);
      }
      const predicate = conditionToPredicate(this.host.predicates, {kind, expression});
      if (this.host.ask(predicate, {domain: 'real', mode: 'strict', ...(current ? {assumptions: current} : {})}).truth === 'disproven') {
        throw new RangeError('Incompatible limit conditions');
      }
      current = (current ?? this.host.assumptions()).with(predicate, 'proven');
    }
    return current;
  }

  private compatible(scope: LimitScope): boolean {
    try { this.assumptions(scope); return true; }
    catch (error) { if (error instanceof TypeError || error instanceof RangeError) return false; throw error; }
  }

  scopes(a: LimitScope, b: LimitScope): LimitScope | undefined {
    if (signature(a) === signature(b)) return disclosed(a);
    const unique = (conditions: readonly Condition[]) =>
      Object.freeze([...new Map(conditions.map((c) => [condKey(c), c])).values()].sort((a, b) => {
        const x = condKey(a);
        const y = condKey(b);
        return x < y ? -1 : x > y ? 1 : 0;
      }));
    const conditions = unique([...a.conditions, ...b.conditions]);
    const required = new Set(conditions.map(condKey));
    const assumed = unique([...(a.assumed ?? []), ...(b.assumed ?? [])]).filter((c) => !required.has(condKey(c)));
    const exclusions = [...(a.excluded ?? []), ...(b.excluded ?? [])];
    const scope = {
      conditions,
      ...(assumed.length ? {assumed: Object.freeze(assumed)} : {}),
      ...(exclusions.length ? {excluded: Object.freeze(exclusions)} : {})
    };
    return this.compatible(scope) ? scope : undefined;
  }

  private reciprocalChart(expression: MathNode, end: -1 | 1): SideLimit | undefined {
    const {nodes} = this.host;
    expression.traverse(() => this.polynomialWork.charge(1));
    const replacement = nodes.operator('/', 'divide', [nodes.constant(end), nodes.symbol(this.variable)]);
    const transformed = substituteSymbol(expression, this.variable, replacement);
    return this.fromSeries(this.series(transformed, this.variable, 0, 1, {...this.options, direction: 'right'}, this.polynomialWork));
  }

  private strictSign(node: MathNode, scope: LimitScope): -1 | 1 | undefined {
    if (this.truth('positive', node, scope) === 'proven') return 1;
    if (this.truth('negative', node, scope) === 'proven') return -1;
  }

  private outer(name: string, inner: SideLimit): SideLimit | undefined {
    if (inner.kind === 'limit' || inner.kind === 'does-not-exist' && inner.reason === 'not-defined-near-point') return inner;
    if (inner.kind !== 'value' && inner.kind !== 'infinite') return;
    if (inner.kind === 'value') {
      const expr = this.host.nodes.call(name, [inner.value]);
      const assumptions = this.assumptions(inner);
      const expansion = this.series(expr, this.variable, 0, 1, {
        ...this.options, direction: 'right', ...(assumptions ? {assumptions} : {})
      }, this.polynomialWork);
      const value = this.fromSeries(expansion);
      if (!value || value.kind === 'unsupported') return;
      if (value.kind === 'limit') return value;
      const scope = this.scopes(inner, value);
      return scope ? outcome(value, scope) : undefined;
    }
    const sign = inner.sign;
    if (name === 'abs') return outcome({kind: 'infinite', sign: 1}, inner);
    if (!['exp', 'atan', 'log', 'sqrt'].includes(name)) return;
    const entry = this.host.registry.getFunction(name)!;
    const standard = DEFAULT_FUNCTION_FACETS[name]!;
    if (entry.continuity !== 'on-domain' || entry.monotonicity !== standard.monotonicity ||
        (typeof standard.range === 'function' ? entry.range !== standard.range : JSON.stringify(entry.range) !== JSON.stringify(standard.range))) return;
    if (name === 'exp') return sign < 0 ? valueOf(this.coefficients.zero, inner) : outcome({kind: 'infinite', sign: 1}, inner);
    if (name === 'atan') {
      if (!this.coefficients.standardConstant('pi')) return;
      return valueOf(this.host.nodes.operator('/', 'divide', [
        sign === 1 ? this.host.nodes.symbol('pi') : this.coefficients.neg(this.host.nodes.symbol('pi')),
        this.host.nodes.constant(2)
      ]), inner);
    }
    return sign < 0 ? absent(inner) : outcome({kind: 'infinite', sign: 1}, inner);
  }

  private extended(
    fn: string, left: SideLimit, right: SideLimit
  ): SideLimit | undefined {
    if (left.kind !== 'value' && left.kind !== 'infinite' || right.kind !== 'value' && right.kind !== 'infinite') return;
    const scope = this.scopes(left, right);
    if (!scope) return;
    if (fn === 'add' || fn === 'subtract') {
      if (left.kind === 'value' && right.kind === 'value') {
        return valueOf(this.coefficients.binary('add', left.value,
          fn === 'subtract' ? this.coefficients.neg(right.value) : right.value), scope);
      }
      const a = left.kind === 'infinite' ? left.sign : undefined;
      const b = right.kind === 'infinite' ? fn === 'subtract' ? -right.sign as -1 | 1 : right.sign : undefined;
      if (a !== undefined && b !== undefined && a !== b) return;
      return outcome({kind: 'infinite', sign: (a ?? b)!}, scope);
    }
    if (fn === 'multiply' || fn === 'divide') {
      if (left.kind === 'value' && right.kind === 'value') {
        if (fn === 'divide' && this.truth('nonzero', right.value, scope) !== 'proven') return;
        return valueOf(this.coefficients.binary(fn, left.value, right.value), scope);
      }
      if (fn === 'divide' && right.kind === 'infinite') {
        return left.kind === 'value' ? valueOf(this.coefficients.zero, scope) : undefined;
      }
      const a = left.kind === 'infinite' ? left.sign : this.strictSign(left.value, scope);
      const b = right.kind === 'infinite' ? right.sign : this.strictSign(right.value, scope);
      if (a === undefined || b === undefined) return;
      return outcome({kind: 'infinite', sign: a === b ? 1 : -1}, scope);
    }
  }

  private oscillation(expression: MathNode, child: (arg: MathNode) => SideLimit): SideLimit | undefined {
    const {nodes} = this.host;
    const c = this.coefficients;
    type Bounded = {phase: MathNode; center: MathNode; amplitude: MathNode};
    const bounded = (input: MathNode): Bounded | undefined => {
      this.polynomialWork.charge(1);
      const n = unwrap(input);
      if (isFunctionNode(n) && isSymbolNode(n.fn) && (n.fn.name === 'sin' || n.fn.name === 'cos') && n.args.length === 1) {
        if (this.host.registry.getFunction(n.fn.name)?.continuity !== 'on-domain') return;
        try { c.standardModel(n.fn.name, 1); }
        catch (error) { if (error instanceof TaylorFailure) return; throw error; }
        return {phase: n.args[0]!, center: c.zero, amplitude: c.one};
      }
      if (!isOperatorNode(n) || n.args.length !== 2 || !['add', 'subtract', 'multiply'].includes(n.fn)) return;
      const a = c.exact(n.args[0]!);
      const b = c.exact(n.args[1]!);
      if (!a && !b || a && b) return;
      const factor = bounded(a ? n.args[1]! : n.args[0]!);
      if (!factor) return;
      const q = c.q((a ?? b)!);
      if (n.fn === 'multiply') return {...factor, center: c.binary('multiply', q, factor.center),
        amplitude: c.binary('multiply', q, factor.amplitude)};
      if (n.fn === 'subtract' && a) return {...factor, center: c.binary('add', q, c.neg(factor.center)), amplitude: c.neg(factor.amplitude)};
      return {...factor, center: c.binary('add', factor.center, n.fn === 'subtract' ? c.neg(q) : q)};
    };

    const witness = (term: MathNode, offsetNode?: MathNode, negated = false): SideLimit | undefined => {
      const n = unwrap(term);
      let factor = bounded(n);
      let multiplier = valueOf(c.one);
      if (!factor && isOperatorNode(n) && n.fn === 'multiply' && n.args.length === 2) {
        const left = bounded(n.args[0]!);
        factor = left ?? bounded(n.args[1]!);
        if (factor) multiplier = child(n.args[left ? 1 : 0]!);
      }
      if (!factor) return;
      const phase = child(factor.phase);
      const offset = offsetNode ? child(offsetNode) : valueOf(c.zero);
      for (const proof of [phase, multiplier, offset]) if (proof.kind === 'limit') return proof;
      if ((phase.kind !== 'value' && phase.kind !== 'infinite') ||
          (multiplier.kind !== 'value' && multiplier.kind !== 'infinite') || offset.kind !== 'value') return;
      const productScope = this.scopes(phase, multiplier);
      const scope = productScope && this.scopes(productScope, offset);
      if (!scope) return;
      const minus = c.binary('add', factor.center, c.neg(factor.amplitude));
      const plus = c.binary('add', factor.center, factor.amplitude);
      const leftSign = this.strictSign(minus, scope);
      const rightSign = this.strictSign(plus, scope);
      if (this.truth('zero', factor.amplitude, scope) === 'proven' &&
          this.truth('zero', factor.center, scope) === 'proven') return valueOf(offset.value, scope);
      if (multiplier.kind === 'value' && this.truth('zero', multiplier.value, scope) === 'proven') return valueOf(offset.value, scope);
      if (multiplier.kind === 'infinite' && leftSign !== undefined && leftSign === rightSign) {
        const sign = (leftSign * multiplier.sign * (negated ? -1 : 1)) as -1 | 1;
        return outcome({kind: 'infinite', sign}, scope);
      }
      if (phase.kind !== 'infinite' || this.truth('nonzero', factor.amplitude, scope) !== 'proven') return;
      const incompatible = multiplier.kind === 'value' ? this.strictSign(multiplier.value, scope) !== undefined :
        leftSign !== undefined && rightSign !== undefined && leftSign !== rightSign;
      if (!incompatible) return;
      let admissiblePowers = true;
      factor.phase.traverse((part) => {
        this.polynomialWork.charge(1);
        if (isOperatorNode(part) && part.fn === 'pow' && c.exact(part.args[1]!)?.denominator !== 1n) admissiblePowers = false;
      });
      if (!admissiblePowers || !continuousOnKnownDomain(factor.phase, this.host, this.work)) return;
      return outcome({kind: 'does-not-exist', reason: 'oscillatory'}, scope);
    };

    const n = unwrap(expression);
    if (isOperatorNode(n) && n.args.length === 2 && (n.fn === 'add' || n.fn === 'subtract')) {
      const [a, b] = n.args as [MathNode, MathNode];
      const offset = n.fn === 'subtract' ? nodes.operator('-', 'unaryMinus', [b]) : b;
      return witness(n) ?? witness(a, offset) ?? witness(b, a, n.fn === 'subtract');
    }
    return witness(n);
  }

  side(expression: MathNode, direction: 'left' | 'right', end?: -1 | 1, depth = 0): SideLimit {
    this.polynomialWork.charge(1);
    if (depth > 64) return outcome({kind: 'limit', limit: 'recursion-depth'});
    const base = end ? this.rationalEnd(expression, end) : this.finiteSide(expression, direction);
    if (base.kind !== 'unsupported' || base.reason === 'invalid-point') return base;
    if (end) {
      const reciprocal = this.reciprocalChart(expression, end);
      if (reciprocal && reciprocal.kind !== 'unsupported') return reciprocal;
    }
    const composed = this.compose(expression, base, direction, end, depth);
    if (composed.kind !== 'unsupported') return composed;
    if (end) {
      const growth = growthAtEnd(expression, this.variable, end, this.coefficients);
      if (growth?.kind === 'zero') return valueOf(this.coefficients.zero);
      if (growth?.kind === 'absent') return absent();
      if (growth?.kind === 'infinite') return outcome({kind: 'infinite', sign: growth.sign});
      if (growth?.kind === 'finite') return valueOf(growth.value);
    }
    return composed;
  }

  private compose(expression: MathNode, base: SideLimit, direction: 'left' | 'right', end: -1 | 1 | undefined, depth: number): SideLimit {
    const node = unwrap(expression);
    const child = (arg: MathNode) => this.side(arg, direction, end, depth + 1);
    if (isFunctionNode(node) && isSymbolNode(node.fn) && node.args.length === 1) {
      const name = node.fn.name;
      try { this.coefficients.standardModel(name, 1); }
      catch (error) { if (error instanceof TaylorFailure) return base; throw error; }
      const argument = unwrap(node.args[0]!);
      if (name === 'log' && isFunctionNode(argument) && isSymbolNode(argument.fn) &&
          argument.fn.name === 'exp' && argument.args.length === 1) {
        try {
          this.coefficients.standardModel('exp', 1);
          return child(argument.args[0]!);
        } catch (error) { if (!(error instanceof TaylorFailure)) throw error; }
      }
      return this.outer(name, child(argument)) ?? this.oscillation(node, child) ?? base;
    }
    if (!isOperatorNode(node)) return base;
    if (node.args.length === 1 && (node.fn === 'unaryMinus' || node.fn === 'unaryPlus')) {
      const result = child(node.args[0]!);
      if (node.fn === 'unaryPlus') return result;
      if (result.kind === 'value') return valueOf(this.coefficients.neg(result.value), result);
      if (result.kind === 'infinite') return outcome({kind: 'infinite', sign: result.sign === 1 ? -1 : 1}, result);
      return result;
    }
    if (node.args.length !== 2 || !['add', 'subtract', 'multiply', 'divide', 'pow'].includes(node.fn)) return base;
    const a = child(node.args[0]!);
    if (a.kind === 'limit' || a.kind === 'does-not-exist' && a.reason === 'not-defined-near-point') return a;
    const b = child(node.args[1]!);
    if (b.kind === 'limit' || b.kind === 'does-not-exist' && b.reason === 'not-defined-near-point') return b;
    if (node.fn !== 'pow') return this.extended(node.fn, a, b) ?? this.oscillation(node, child) ?? base;
    if (a.kind !== 'value' && a.kind !== 'infinite' || b.kind !== 'value' && b.kind !== 'infinite') return base;
    const scope = this.scopes(a, b);
    if (!scope) return base;
    const exponent = this.coefficients.exact(node.args[1]!);
    if (exponent?.denominator === 1n) {
      const k = exponent.numerator;
      if (k === 0n) return valueOf(this.coefficients.one, scope);
      if (a.kind === 'infinite') {
        if (k < 0n) return valueOf(this.coefficients.zero, scope);
        return outcome({kind: 'infinite', sign: k % 2n === 0n ? 1 : a.sign}, scope);
      }
      if (k < 0n && this.truth('nonzero', a.value, scope) !== 'proven') return base;
      const powered = this.host.nodes.operator('^', 'pow', [a.value, this.coefficients.q(exponent)]);
      const exact = this.coefficients.exact(powered);
      return valueOf(exact ? this.coefficients.q(exact) : powered, scope);
    }
    const positive = a.kind === 'infinite' ? a.sign === 1 : this.truth('positive', a.value, scope) === 'proven';
    if (!positive) return base;
    try {
      this.coefficients.standardModel('log', 1);
      this.coefficients.standardModel('exp', 1);
    } catch (error) { if (error instanceof TaylorFailure) return base; throw error; }
    // The strict positive base and both whole-side operand certificates make this an identity on the original side.
    const log = this.host.nodes.call('log', [node.args[0]!]);
    const product = this.host.nodes.operator('*', 'multiply', [node.args[1]!, log]);
    const transformed = child(product);
    const projected = this.outer('exp', transformed);
    if (!projected) return base;
    const combined = this.scopes(scope, projected);
    return combined ? outcome(projected, combined) : base;
  }

  merge(left: SideLimit, right: SideLimit): SideLimit {
    if (left.kind === 'limit') return left;
    if (right.kind === 'limit') return right;
    if (left.kind === 'does-not-exist' && left.reason === 'oscillatory') return left;
    if (right.kind === 'does-not-exist' && right.reason === 'oscillatory') return right;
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
    const comparison = this.compareValues(left.value, right.value, left);
    if (comparison === 'equal') return left;
    if (comparison === 'different') return mismatch();
    return outcome({kind: 'unsupported', reason: 'unproved-two-sided'}, left);
  }

  compareValues(left: MathNode, right: MathNode, scope: LimitScope): 'equal' | 'different' | 'undecided' {
    const a = this.coefficients.exact(left);
    const b = this.coefficients.exact(right);
    if (a && b) return compareRationals(a, b) === 0 ? 'equal' : 'different';
    if (structuralKey(left) === structuralKey(right)) return 'equal';
    const difference = this.coefficients.binary('add', left, this.coefficients.neg(right));
    if (this.truth('zero', difference, scope) === 'proven') return 'equal';
    if (this.truth('nonzero', difference, scope) === 'proven') return 'different';
    return 'undecided';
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
        return finish(ctx.side(expression, end === 1 ? 'left' : 'right', end));
      }
      if (direction !== 'two-sided') return finish(ctx.side(expression, direction));
      const left = ctx.side(expression, 'left');
      if (left.kind === 'limit') return finish(left);
      return finish(ctx.merge(left, ctx.side(expression, 'right')));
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
