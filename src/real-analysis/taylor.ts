import {withHelp} from '../help/documentation.js';
import {seriesDoc} from '../help/catalog.js';
import {isConstantNode, isFunctionNode, isOperatorNode, isParenthesisNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {ExactField, MatrixDecline, MatrixLimit} from '../algebra/exact-field.js';
import {PolynomialWork, PolynomialWorkExceeded} from '../algebra/univariate.js';
import {SeriesArithmetic, SeriesBound, SeriesDecline, rationalCoefficients} from '../calculus/series.js';
import type {CoefficientAlgebra, SeriesTerm, TruncatedSeries} from '../calculus/series.js';
import {exactIntegerSource, exactRationalValue, normalizeRational} from '../core/exact-rational.js';
import {oddRootsAsPowers} from '../core/odd-root.js';
import {exponentKind} from '../core/odd-root.js';
import type {ExactRational} from '../core/exact-rational.js';
import type {ExpressionResult} from '../core/expression-result.js';
import {discoverFreeSymbols} from '../core/free-symbols.js';
import type {SeriesModel} from '../core/function-facets.js';
import {resolveAssumptions} from '../core/refine.js';
import {createDefaultSymbolicRegistry} from '../core/registry.js';
import {structuralKey} from '../core/structural-key.js';
import {customFactory} from '../custom-factory.js';
import type {DomainOfHost, DomainOfLimits, DomainOfOptions} from '../inequalities/domain.js';
import {validateDomainOptions} from '../inequalities/domain.js';
import type {Condition, ExcludedCase} from '../solve-types.js';
import {fittedAssumptions, infiniteEnd, reciprocalChart} from './reciprocal-chart.js';

export type SeriesDirection = 'two-sided' | 'left' | 'right';
export type SeriesPoint = MathNode | string | number;
export interface SeriesOptions extends Omit<DomainOfOptions, 'interval' | 'limits'> {
  readonly direction?: SeriesDirection;
  readonly limits?: DomainOfLimits;
}
export interface SeriesCoefficient {
  readonly exponent: {readonly numerator: number; readonly denominator: number};
  readonly logPower: number;
  readonly coefficient: MathNode;
}
export interface SeriesExpansion {
  readonly variable: string;
  readonly point: MathNode;
  readonly direction: SeriesDirection;
  readonly ramification: number;
  readonly terms: readonly SeriesCoefficient[];
  readonly order: number;
}
type FailureReason = 'unsupported-node' | 'unsupported-function' | 'unproved-regularity' | 'invalid-point' | 'inaccessible-direction' | 'complex-domain';
export type SeriesResult = (Extract<ExpressionResult<FailureReason>, {kind: 'expression'}> & {readonly series: SeriesExpansion}) |
  Exclude<ExpressionResult<FailureReason>, {kind: 'expression'}>;

type Series = TruncatedSeries<MathNode>;
type Property = 'positive' | 'negative' | 'zero' | 'nonzero';
const defaultRegistry = createDefaultSymbolicRegistry();
const nonnegativeInteger = (q: ExactRational) => q.denominator === 1n && q.numerator >= 0n;
const maximumOrder = 64;

export class TaylorFailure extends Error {
  constructor(readonly reason: FailureReason) { super(reason); }
}

export class TaylorContext {
  readonly kernel: SeriesArithmetic<MathNode>;
  readonly numeric: CoefficientAlgebra<ExactRational>;
  readonly zero: MathNode;
  readonly one: MathNode;
  readonly guards = new Map<string, Condition>();
  readonly facts = new Map<string, Set<Property>>();
  #assumptions: ReturnType<typeof resolveAssumptions>;
  readonly #isConfiguredName: (name: string) => boolean;
  #oddRoot = false;
  center: MathNode;
  punctured = false;

  constructor(
    readonly variable: string, point: MathNode, readonly order: number, readonly direction: SeriesDirection,
    readonly options: SeriesOptions, readonly host: DomainOfHost, readonly work: PolynomialWork
  ) {
    this.center = point;
    this.zero = host.nodes.constant(0);
    this.one = host.nodes.constant(1);
    this.#assumptions = resolveAssumptions(options.assumptions, host);
    this.#isConfiguredName = (name) => host.math.has(name);
    if (this.#assumptions?.entries().some((a) => this.free(a.predicate.expression).includes(variable))) {
      throw new TypeError('Series assumptions may only mention parameters');
    }
    this.numeric = rationalCoefficients(work);
    this.kernel = new SeriesArithmetic({
      rational: (n, d) => this.q(this.numeric.rational(n, d)),
      add: (a, b) => this.binary('add', a, b),
      multiply: (a, b) => this.binary('multiply', a, b),
      divide: (a, b) => this.binary('divide', a, b),
      zero: (a) => this.truth('zero', a) === 'proven' ? 'zero' :
        this.truth('nonzero', a) === 'proven' ? 'nonzero' : 'undecided',
      realPower: (value, numerator, denominator) => {
        const v = this.exact(value);
        if (v) {
          const q = this.numeric.realPower(v, numerator, denominator);
          if (q) return this.q(q);
        }
        const exponent = this.q(this.numeric.rational(numerator, denominator));
        if (this.truth('positive', value) === 'proven') return this.host.nodes.operator('^', 'pow', [value, exponent]);
        if (denominator % 2n !== 0n && this.truth('negative', value) === 'proven') {
          const power = this.host.nodes.operator('^', 'pow', [this.neg(value), exponent]);
          return numerator % 2n === 0n ? power : this.neg(power);
        }
        // Under a real odd root a value that is only known not to vanish keeps its power.
        if (this.#oddRoot && this.truth('nonzero', value) === 'proven') {
          return this.host.nodes.operator('^', 'pow', [value, exponent]);
        }
      }
    }, work);
  }

  free(node: MathNode): string[] {
    return [...discoverFreeSymbols(node, this.#isConfiguredName)];
  }

  exact(node: MathNode): ExactRational | null {
    node.traverse(() => this.work.charge(1));
    return exactRationalValue(node);
  }

  q(value: ExactRational): MathNode {
    this.work.charge(1);
    const n = this.host.nodes.parse(exactIntegerSource(value.numerator));
    return value.denominator === 1n ? n : this.host.nodes.operator('/', 'divide', [n, this.host.nodes.parse(exactIntegerSource(value.denominator))]);
  }

  private readRational(node: MathNode) {
    node.traverse(() => this.work.charge(1));
    const variables = this.free(node).sort();
    if (variables.length > 6) return;
    const f = new ExactField(variables, new Map(), 128, this.work, this.host.nodes);
    try { return {f, value: f.read(node)}; }
    catch (error) { if (!(error instanceof MatrixDecline)) throw error; }
  }

  binary(fn: 'add' | 'multiply' | 'divide', a: MathNode, b: MathNode): MathNode {
    const x = this.exact(a);
    const y = this.exact(b);
    if (x && y) return this.q(this.numeric[fn](x, y));
    if (fn === 'add') {
      if (x?.numerator === 0n) return b;
      if (y?.numerator === 0n) return a;
    } else if (fn === 'multiply') {
      if (x?.numerator === 0n || y?.numerator === 0n) return this.zero;
      if (x && x.numerator === x.denominator) return b;
      if (y && y.numerator === y.denominator) return a;
    } else if (y && y.numerator === y.denominator) return a;
    const op = fn === 'add' ? '+' : fn === 'multiply' ? '*' : '/';
    const expression = this.host.nodes.operator(op, fn, [a, b]);
    const rational = this.readRational(expression);
    return rational ? rational.f.emit(rational.value) : expression;
  }

  neg(a: MathNode): MathNode {
    const q = this.exact(a);
    return q ? this.q({numerator: -q.numerator, denominator: q.denominator}) :
      this.host.nodes.operator('-', 'unaryMinus', [a]);
  }

  fact(property: Property, expression: MathNode): void {
    const key = structuralKey(expression);
    const existing = this.facts.get(key) ?? new Set<Property>();
    existing.add(property);
    if (property === 'positive' || property === 'negative') existing.add('nonzero');
    this.facts.set(key, existing);
  }

  truth(property: Property, expression: MathNode): string {
    const value = this.exact(expression);
    if (value) {
      const sign = value.numerator < 0n ? -1 : value.numerator > 0n ? 1 : 0;
      const matches = property === 'zero' ? sign === 0 : property === 'nonzero' ? sign !== 0 :
        property === 'positive' ? sign > 0 : sign < 0;
      return matches ? 'proven' : 'disproven';
    }
    const facts = this.facts.get(structuralKey(expression));
    if (facts?.has(property)) return 'proven';
    const opposites: Record<Property, readonly Property[]> = {
      positive: ['negative', 'zero'], negative: ['positive', 'zero'], nonzero: ['zero'], zero: ['nonzero']
    };
    if (opposites[property].some((p) => facts?.has(p))) return 'disproven';
    this.work.charge(1);
    return this.host.ask(this.host.predicates[property](expression), {
      domain: 'real', mode: 'strict', ...(this.#assumptions ? {assumptions: this.#assumptions} : {})
    }).truth;
  }

  require(property: 'nonzero' | 'positive', expression: MathNode): void {
    const truth = this.truth(property, expression);
    if (truth === 'proven') { this.fact(property, expression); return; }
    if (truth === 'disproven' || !this.free(expression).length) throw new TaylorFailure('unproved-regularity');
    const predicate = this.host.predicates[property](expression);
    try { this.#assumptions = (this.#assumptions ?? this.host.assumptions()).with(predicate, 'proven'); }
    catch { throw new TaylorFailure('unproved-regularity'); }
    this.fact(property, expression);
    this.guards.set(`${property}|${structuralKey(expression)}`, Object.freeze({kind: property, expression}));
  }

  standardConstant(name: string): boolean {
    const expected = name === 'pi' ? Math.PI : name === 'e' ? Math.E : undefined;
    if (expected === undefined) return false;
    const math = this.host.math as typeof this.host.math & {lookup(name: string): unknown};
    const actual = math.lookup(name) as number | {toNumber?: () => number} | undefined;
    return (typeof actual === 'number' ? actual : actual?.toNumber?.()) === expected;
  }

  standardModel(name: string, count: number): SeriesModel {
    const entry = this.host.registry.getFunction(name);
    const expected = defaultRegistry.getFunction(name);
    if (!entry?.series || entry.series !== expected?.series || entry.semantic !== expected.semantic ||
        entry.minimumArguments !== expected.minimumArguments || entry.maximumArguments !== expected.maximumArguments ||
        entry.domain !== expected.domain || entry.derivative !== expected.derivative ||
        count < entry.minimumArguments || count > entry.maximumArguments || (name !== 'nthRoot' && count !== 1)) {
      throw new TaylorFailure('unsupported-function');
    }
    return entry.series;
  }

  terms(terms: readonly SeriesTerm<MathNode>[], order = this.order, q = 1): Series {
    return this.kernel.series(terms, order, q, 'power');
  }

  scalar(value: MathNode): Series {
    return this.terms([{tick: 0, logPower: 0, coefficient: value}]);
  }

  constant(value: Series): MathNode {
    if (value.order <= 0) throw new SeriesDecline('leading-unavailable');
    if (value.history === 'general' || value.terms.some((term) => term.tick < 0)) throw new TaylorFailure('unproved-regularity');
    return value.terms.find((t) => t.tick === 0)?.coefficient ?? this.zero;
  }

  private acceptLeading(value: Series, property: 'positive' | 'nonzero') {
    if (value.history === 'general') throw new SeriesDecline('logarithmic-input');
    const series = this.kernel.series(value.terms, value.order, value.ramification, value.history);
    const first = series.terms[0];
    if (!first) throw new SeriesDecline('leading-unavailable');
    this.require(property, first.coefficient);
    return {series, leading: this.kernel.leading(series)};
  }

  clip(value: Series): Series {
    if (value.order < this.order * value.ramification) return value;
    return this.kernel.series(value.terms, this.order * value.ramification, value.ramification, value.history);
  }

  scale(value: Series, scale: MathNode): Series {
    return this.kernel.series(value.terms.map((t) => ({...t, coefficient: this.binary('multiply', t.coefficient, scale)})), value.order, value.ramification, value.history);
  }

  local(value: MathNode, slope: 1 | -1): Series {
    return this.terms([{tick: 0, logPower: 0, coefficient: value},
      {tick: 1, logPower: 0, coefficient: slope === 1 ? this.one : this.neg(this.one)}]);
  }

  private piMultiple(node: MathNode): ExactRational | undefined {
    if (!this.standardConstant('pi')) return;
    const f = new ExactField(['pi'], new Map(), 8, this.work, this.host.nodes);
    try {
      const a = f.read(node);
      const n = [...a.n.values()][0];
      const d = [...a.d.values()][0];
      if (a.n.size === 1 && a.d.size === 1 && n?.exponents[0] === 1 && d?.exponents[0] === 0) {
        return normalizeRational(n.coefficient, d.coefficient) ?? undefined;
      }
    } catch (error) { if (!(error instanceof MatrixDecline)) throw error; }
  }

  modelConstant(name: string, c: MathNode): MathNode {
    this.standardModel(name, 1);
    const q = this.exact(c);
    if (q?.numerator === 0n) {
      if (['exp', 'cos', 'cosh'].includes(name)) return this.one;
      if (['sin', 'sinh', 'atan', 'asin'].includes(name)) return this.zero;
    }
    if (name === 'log' && q && q.numerator === q.denominator) return this.zero;
    if (name === 'sin' || name === 'cos') {
      const angle = this.piMultiple(c);
      if (angle) {
        const modulus = 2n * angle.denominator;
        const normalized = (angle.numerator % modulus + modulus) % modulus;
        if (normalized % angle.denominator === 0n) {
          return name === 'sin' ? this.zero : normalized === 0n ? this.one : this.neg(this.one);
        }
        if (2n * normalized % angle.denominator === 0n) {
          return name === 'cos' ? this.zero : 2n * normalized === angle.denominator ? this.one : this.neg(this.one);
        }
        const value = this.host.nodes.call(name, [c]);
        this.fact('nonzero', value);
        return value;
      }
    }
    const value = this.host.nodes.call(name, [c]);
    if (name === 'exp' || name === 'cosh') this.fact('positive', value);
    return value;
  }

  private compose(value: Series, outer: Series): Series {
    const h = this.kernel.series(value.terms.filter((t) => t.tick !== 0), value.order, value.ramification, value.history);
    return this.clip(this.kernel.compose(outer, h));
  }

  model(name: string, args: readonly Series[], raw: readonly MathNode[]): Series {
    this.standardModel(name, args.length);
    let value = args[0]!;
    if (name === 'sqrt' || name === 'nthRoot') {
      const q = args.length === 1 ? this.numeric.rational(2n) : this.exact(raw[1]!);
      if (!q || !nonnegativeInteger(q) || q.numerator < 1n) throw new TaylorFailure('unsupported-function');
      if (this.punctured) {
        const oddReal = name === 'nthRoot' && q.numerator % 2n !== 0n;
        const prepared = this.acceptLeading(value, oddReal ? 'nonzero' : 'positive');
        value = prepared.series;
      } else this.require('positive', this.constant(value));
      return this.clip(this.kernel.rationalPower(value, 1n, q.numerator));
    }
    if (name === 'tan' || name === 'tanh' || name === 'cot') {
      const sine = this.model(name === 'tanh' ? 'sinh' : 'sin', [value], raw);
      const cosine = this.model(name === 'tanh' ? 'cosh' : 'cos', [value], raw);
      const divisor = name === 'cot' ? sine : cosine;
      const dividend = name === 'cot' ? cosine : sine;
      const certified = this.punctured ? this.acceptLeading(divisor, 'nonzero').series : divisor;
      if (!this.punctured) this.require('nonzero', this.constant(certified));
      return this.clip(this.kernel.divide(dividend, certified));
    }
    if (name === 'log' && this.punctured) {
      const {series: original, leading} = this.acceptLeading(value, 'positive');
      value = original;
      if (leading.tick !== 0) {
        const unit = this.kernel.series(value.terms.map((term, i) => ({
          ...term, tick: term.tick - leading.tick,
          coefficient: i === 0 ? this.one : this.binary('divide', term.coefficient, leading.coefficient)
        })), value.order - leading.tick, value.ramification, 'log-free');
        const analytic = this.model('log', [unit], raw);
        return this.clip(this.kernel.series([...analytic.terms, {
          tick: 0, logPower: 0, coefficient: this.modelConstant('log', leading.coefficient)
        }, {
          tick: 0, logPower: 1, coefficient: this.q(this.numeric.rational(BigInt(leading.tick), BigInt(value.ramification)))
        }], analytic.order, analytic.ramification, 'general'));
      }
    }
    if (name === 'abs') {
      if (value.history === 'general') throw new TaylorFailure('unproved-regularity');
      const c = this.punctured ? this.zero : this.constant(value);
      const center = this.truth('zero', c);
      const leading = center === 'proven' && value.terms.length ? this.kernel.leading(value) : undefined;
      if (center === 'proven' && !leading) return value;
      if (leading && this.direction === 'two-sided' && (leading.tick / value.ramification) % 2 !== 0) {
        throw new TaylorFailure('unproved-regularity');
      }
      const signExpression = leading?.coefficient ?? c;
      if (this.truth('positive', signExpression) === 'proven') return value;
      if (this.truth('negative', signExpression) === 'proven') return this.scale(value, this.neg(this.one));
      throw new TaylorFailure('unproved-regularity');
    }
    const c = this.constant(value);
    if (name === 'atan' || name === 'asin') {
      const affine = this.local(c, 1);
      const squared = this.clip(this.kernel.power(affine, 2));
      const radicand = this.kernel.add(this.scalar(this.one), name === 'atan' ? squared : this.scale(squared, this.neg(this.one)));
      const unit = this.constant(radicand);
      if (name === 'atan') this.fact('positive', unit); else this.require('positive', unit);
      const derivative = name === 'atan' ? this.kernel.reciprocal(radicand) : this.kernel.rationalPower(radicand, -1n, 2n);
      const outer = this.terms([{tick: 0, logPower: 0, coefficient: this.modelConstant(name, c)},
        ...derivative.terms.map((t) => ({tick: t.tick + derivative.ramification, logPower: 0,
          coefficient: this.binary('divide', t.coefficient, this.host.nodes.constant(t.tick / derivative.ramification + 1))}))],
      this.order * derivative.ramification, derivative.ramification);
      return this.compose(value, outer);
    }
    if (name === 'log') {
      this.require('positive', c);
      const terms: SeriesTerm<MathNode>[] = [{tick: 0, logPower: 0, coefficient: this.modelConstant('log', c)}];
      let inversePower = this.one;
      for (let k = 1; k < this.order; k++) {
        inversePower = this.binary('divide', inversePower, c);
        terms.push({tick: k, logPower: 0, coefficient: this.binary('multiply', inversePower, this.q(this.numeric.rational(k % 2 ? 1n : -1n, BigInt(k))))});
      }
      return this.compose(value, this.terms(terms));
    }
    if (['exp', 'sin', 'cos', 'sinh', 'cosh'].includes(name)) {
      const a = this.modelConstant(name, c);
      const b = name === 'exp' ? a : this.modelConstant(({sin: 'cos', cos: 'sin', sinh: 'cosh', cosh: 'sinh'})[name]! as string, c);
      let factorial = 1n;
      const coefficients = Array.from({length: this.order}, (_x, k): SeriesTerm<MathNode> => {
        this.work.charge(1);
        if (k > 0) factorial *= BigInt(k);
        let coefficient = k % 2 ? b : a;
        const negative = name === 'sin' && k % 4 >= 2 || name === 'cos' && k % 4 >= 1 && k % 4 <= 2;
        if (negative) coefficient = this.neg(coefficient);
        return {tick: k, logPower: 0, coefficient: this.binary('multiply', coefficient, this.q(this.numeric.rational(1n, factorial)))};
      });
      return this.compose(value, this.terms(coefficients));
    }
    throw new TaylorFailure('unsupported-function');
  }

  expand(node: MathNode): Series {
    this.work.charge(1);
    if (isParenthesisNode(node)) return this.expand(node.content);
    if (isConstantNode(node)) {
      const q = this.exact(node);
      if (!q) throw new TaylorFailure('unsupported-node');
      return this.scalar(this.q(q));
    }
    if (isSymbolNode(node)) {
      if (node.name === this.variable) return this.local(this.center, this.direction === 'left' ? -1 : 1);
      if (this.#isConfiguredName(node.name) && !this.standardConstant(node.name)) throw new TaylorFailure('unsupported-node');
      return this.scalar(node);
    }
    if (isFunctionNode(node) && isSymbolNode(node.fn)) {
      this.standardModel(node.fn.name, node.args.length);
      return this.model(node.fn.name, node.args.map((arg) => this.expand(arg)), node.args);
    }
    if (!isOperatorNode(node)) throw new TaylorFailure('unsupported-node');
    const args = node.args.map((arg) => this.expand(arg));
    const [a, b] = args;
    if (node.fn === 'add' && args.length) return this.clip(args.reduce((x, y) => this.kernel.add(x, y)));
    if (node.fn === 'multiply' && args.length) return args.reduce((x, y) => this.clip(this.kernel.multiply(x, y)));
    if (args.length === 1 && (node.fn === 'unaryMinus' || node.fn === 'unaryPlus')) {
      return node.fn === 'unaryMinus' ? this.scale(a!, this.neg(this.one)) : a!;
    }
    if (args.length !== 2) throw new TaylorFailure('unsupported-node');
    if (node.fn === 'subtract') return this.clip(this.kernel.add(a!, this.scale(b!, this.neg(this.one))));
    if (node.fn === 'divide') {
      const divisor = this.punctured ? this.acceptLeading(b!, 'nonzero').series : b!;
      if (!this.punctured) this.require('nonzero', this.constant(divisor));
      return this.clip(this.kernel.divide(a!, divisor));
    }
    if (node.fn === 'pow') {
      const exponent = this.exact(node.args[1]!);
      if (!exponent) throw new TaylorFailure('unsupported-node');
      let base = a!;
      const root = exponentKind(node.args[1]!, this.host.nodes);
      if (root.kind === 'ambiguous') throw new TaylorFailure('unsupported-node');
      const guard = root.kind === 'odd-root' ? 'nonzero' :
        exponent.denominator !== 1n ? 'positive' : exponent.numerator < 0n ? 'nonzero' : undefined;
      if (guard) {
        if (this.punctured) base = this.acceptLeading(base, guard).series;
        else this.require(guard, this.constant(base));
      }
      this.#oddRoot = root.kind === 'odd-root';
      try {
        const value = exponent.numerator === 0n ? this.scalar(this.one) :
          this.kernel.rationalPower(base, exponent.numerator, exponent.denominator);
        return this.clip(value);
      } finally {
        this.#oddRoot = false;
      }
    }
    throw new TaylorFailure('unsupported-node');
  }

  disclosure() {
    const all = [...this.guards.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([, c]) => c);
    const generic: Condition[] = [];
    for (const condition of all) {
      if (condition.kind !== 'nonzero') continue;
      const rational = this.readRational(condition.expression);
      if (rational && rational.value.n.size > 0 && rational.f.variables.length > 0 && !this.exact(condition.expression)) {
        generic.push(condition);
      }
    }
    const assumed = this.options.conditions === 'all' || this.options.assumptions ? [] : generic;
    const excluded: ExcludedCase[] = this.options.conditions === 'all' ? generic.map((c) =>
      Object.freeze({conditions: Object.freeze([Object.freeze({kind: 'zero' as const, expression: c.expression})])})) : [];
    return {
      conditions: Object.freeze(all.filter((c) => !assumed.includes(c))),
      ...(assumed.length ? {assumed: Object.freeze(assumed)} : {}),
      ...(excluded.length ? {excluded: Object.freeze(excluded)} : {})
    };
  }
}

export function seriesWith(host: DomainOfHost) {
  return function runSeries(input: MathNode | string, variable: string, point: SeriesPoint, order: number, options: SeriesOptions = {}, shared?: PolynomialWork): SeriesResult {
    const maximum = validateDomainOptions(options);
    if (typeof variable !== 'string' || !variable.trim() || host.math.has(variable)) throw new TypeError('Expected a free variable');
    if (!Number.isSafeInteger(order) || order < 1) throw new RangeError('Series order must be a positive safe integer');
    const direction = options.direction ?? 'two-sided';
    if (!['two-sided', 'left', 'right'].includes(direction)) throw new TypeError('Invalid series direction');
    if (options.domain === 'complex') return Object.freeze({kind: 'unsupported', reason: 'complex-domain'});
    if (order > maximumOrder) return Object.freeze({kind: 'limit', limit: 'algebra-degree'});
    const work = shared ?? new PolynomialWork(maximum);
    const {nodes} = host;
    try {
      if (typeof input === 'string') work.charge(input.length);
      if (typeof point === 'string') work.charge(point.length);
      const given = typeof input === 'string' ? nodes.parse(input) : input;
      const expression = given?.isNode ? oddRootsAsPowers(given, nodes) : given;
      const pointNode = typeof point === 'string' ? nodes.parse(point) : typeof point === 'number' ? nodes.constant(point) : point;
      if (!expression?.isNode || !pointNode?.isNode) throw new TypeError('Expected a MathJS expression and point');
      const end = infiniteEnd(pointNode, host, work);
      if (end !== undefined) {
        if (direction === (end === 1 ? 'right' : 'left')) throw new TaylorFailure('inaccessible-direction');
        const transformed = reciprocalChart(expression, variable, end, host, work);
        const local = runSeries(transformed, variable, 0, order, {...options, direction: 'right', diagnostics: false}, work);
        if (local.kind !== 'expression') return local;
        const guards = [...local.conditions, ...(local.assumed ?? [])];
        try { fittedAssumptions(host, work, resolveAssumptions(options.assumptions, host), guards); }
        catch (error) {
          if (error instanceof TypeError || error instanceof RangeError) throw new TaylorFailure('unproved-regularity');
          throw error;
        }
        const value = reciprocalChart(local.value, variable, end, host, work);
        return Object.freeze({...local, value, series: Object.freeze({...local.series, point: pointNode, direction}),
          ...(options.diagnostics ? {steps: Object.freeze([Object.freeze({
            rule: 'reciprocal-end-series', before: expression, after: value
          })])} : {})});
      }
      const probe = (size: number, side: SeriesDirection, punctured: boolean) => {
        const ctx = new TaylorContext(variable, pointNode, size, side, options, host, work);
        if (ctx.free(pointNode).includes(variable)) throw new TaylorFailure('invalid-point');
        ctx.center = ctx.constant(ctx.expand(pointNode));
        ctx.punctured = punctured;
        return {ctx, value: ctx.expand(expression)};
      };
      type Probe = ReturnType<typeof probe>;
      const sufficient = (value: Series) => value.history === 'general' ?
        value.order > order * value.ramification : value.order >= order * value.ramification;
      const termsOf = (value: Series): readonly SeriesCoefficient[] => Object.freeze(value.terms
        .filter((term) => term.tick < order * value.ramification || term.tick === order * value.ramification && term.logPower > 0)
        .map((term) => {
          work.charge(1);
          const q = normalizeRational(BigInt(term.tick), BigInt(value.ramification))!;
          return Object.freeze({coefficient: term.coefficient, logPower: term.logPower,
            exponent: Object.freeze({numerator: Number(q.numerator), denominator: Number(q.denominator)})});
        }));
      const sideProbe = (side: 'left' | 'right'): Probe => {
        for (let size = order; ; size = Math.min(maximumOrder, Math.max(size + 1, 2 * size))) {
          try {
            const attempt = probe(size, side, true);
            if (sufficient(attempt.value)) return attempt;
            if (size === maximumOrder) throw new SeriesBound();
          } catch (error) {
            if (!(error instanceof SeriesDecline) || error.reason !== 'leading-unavailable' || size === maximumOrder) throw error;
          }
        }
      };
      let chosen: Probe;
      let regular = true;
      try {
        chosen = probe(order, direction, false);
        if (!sufficient(chosen.value)) throw new TaylorFailure('unproved-regularity');
      } catch (error) {
        if (!(error instanceof TaylorFailure && error.reason === 'unproved-regularity') && !(error instanceof SeriesDecline)) throw error;
        regular = false;
        chosen = sideProbe(direction === 'left' ? 'left' : 'right');
        if (direction === 'two-sided') {
          const left = sideProbe('left');
          const a = termsOf(left.value);
          const b = termsOf(chosen.value);
          const sameGuards = left.ctx.guards.size === chosen.ctx.guards.size && [...left.ctx.guards.keys()].every((key) => chosen.ctx.guards.has(key));
          if (!sameGuards || a.length !== b.length || a.some((term, i) => {
            const other = b[i]!;
            if (term.logPower !== 0 || other.logPower !== 0 || term.exponent.denominator !== 1 ||
                other.exponent.denominator !== 1 || term.exponent.numerator !== other.exponent.numerator) return true;
            const reflected = term.exponent.numerator % 2 === 0 ? term.coefficient : chosen.ctx.neg(term.coefficient);
            return structuralKey(reflected) !== structuralKey(other.coefficient) &&
              chosen.ctx.truth('zero', chosen.ctx.binary('add', reflected, chosen.ctx.neg(other.coefficient))) !== 'proven';
          })) throw new TaylorFailure('unproved-regularity');
        }
      }
      const {ctx, value} = chosen;
      const x = host.nodes.symbol(variable);
      const t = direction === 'left' ? nodes.operator('-', 'subtract', [ctx.center, x]) :
        ctx.exact(ctx.center)?.numerator === 0n ? x : nodes.operator('-', 'subtract', [x, ctx.center]);
      const resultTerms = termsOf(value);
      const rebuilt = resultTerms.map(({coefficient, exponent, logPower}) => {
        let term = coefficient;
        if (exponent.numerator) {
          const power = exponent.numerator === 1 && exponent.denominator === 1 ? t :
            nodes.operator('^', 'pow', [t, ctx.q(ctx.numeric.rational(BigInt(exponent.numerator), BigInt(exponent.denominator)))]);
          term = ctx.binary('multiply', term, power);
        }
        if (logPower !== 0) {
          ctx.standardModel('log', 1);
          const log = nodes.call('log', [t]);
          term = ctx.binary('multiply', term, logPower === 1 ? log : nodes.operator('^', 'pow', [log, nodes.constant(logPower)]));
        }
        return term;
      });
      const sum = rebuilt.length ? rebuilt.reduce((a, b) => nodes.operator('+', 'add', [a, b])) : ctx.zero;
      const ramification = regular ? 1 : value.ramification;
      const series = Object.freeze({variable, point: pointNode, direction, ramification, terms: resultTerms, order});
      return Object.freeze({kind: 'expression', value: sum, series, ...ctx.disclosure(),
        ...(options.diagnostics ? {steps: Object.freeze([Object.freeze({
          rule: regular ? 'regular-taylor-series' : 'punctured-local-series', before: expression, after: sum
        })])} : {})});
    } catch (error) {
      if (error instanceof TaylorFailure) return Object.freeze({kind: 'unsupported', reason: error.reason});
      if (error instanceof SeriesDecline) return Object.freeze({kind: 'unsupported', reason: 'unproved-regularity'});
      if (error instanceof MatrixLimit) return Object.freeze({kind: 'limit', limit: error.limit});
      if (error instanceof SeriesBound || error instanceof MatrixDecline) return Object.freeze({kind: 'limit', limit: 'algebra-degree'});
      if (error instanceof PolynomialWorkExceeded) return Object.freeze({kind: 'limit', limit: 'polynomial-work'});
      throw error;
    }
  };
}

export const createSeries = /* @__PURE__ */ withHelp(customFactory('series', ['symbolic'], (deps) => {
  const series = seriesWith((deps as {symbolic: DomainOfHost}).symbolic);
  return (input: MathNode | string, variable: string, point: SeriesPoint, order: number, options?: SeriesOptions) =>
    series(input, variable, point, order, options);
}), seriesDoc);
