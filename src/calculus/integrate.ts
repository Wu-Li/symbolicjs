import {withHelp} from '../help/documentation.js';
import {integrateDoc} from '../help/catalog.js';
import {isConstantNode, isFunctionNode, isOperatorNode, isParenthesisNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {ExactField, MatrixDecline, MatrixLimit} from '../algebra/exact-field.js';
import {sortedTerms} from '../algebra/multivariate.js';
import {PolynomialWorkExceeded} from '../algebra/univariate.js';
import {DEFAULT_ANTIDERIVATIVE_FACETS} from '../core/antiderivative-facets.js';
import {exactIntegerSource, exactRationalValue, normalizeRational} from '../core/exact-rational.js';
import {exponentKind, oddRootsAsPowers} from '../core/odd-root.js';
import type {ExactRational} from '../core/exact-rational.js';
import type {ExpressionResult} from '../core/expression-result.js';
import {discoverFreeSymbols} from '../core/free-symbols.js';
import {conditionToPredicate, predicateToCondition} from '../core/legacy-condition.js';
import type {SymbolicPredicate} from '../core/predicate.js';
import {resolveAssumptions} from '../core/refine.js';
import {structuralKey} from '../core/structural-key.js';
import {substituteSymbol} from '../core/substitution.js';
import {createDefaultSymbolicRegistry} from '../core/registry.js';
import {customFactory} from '../custom-factory.js';
import {validateDomainOptions} from '../inequalities/domain.js';
import type {DomainOfHost, DomainOfOptions} from '../inequalities/domain.js';
import {AdapterWork} from '../inequalities/work.js';
import {CountingWork} from '../sets/endpoint.js';
import type {Condition, ExcludedCase, VerificationResult} from '../solve-types.js';
import {differentiateNode} from './derivative.js';
import type {DifferentiateHost} from './differentiate.js';
import {substitution} from './integration-substitution.js';
import {partsPrimitive, trigonometricPrimitive} from './integration-parts.js';
import {rationalPrimitive} from './integration-rational.js';
import {IntegralNormalForm} from './integration-normal-form.js';
import {disproveIntegralDerivative} from './integration-sampling.js';

export type IntegrateOptions = Omit<DomainOfOptions, 'interval'>;
export type AntiderivativeReason = 'complex-domain' | 'no-rule' | 'unsupported-domain' | 'verification-failed' | 'rootsum';
export type AntiderivativeMethod = 'constant' | 'linearity' | 'power' | 'table' | 'affine' | 'substitution' | 'rational' | 'parts' | 'trigonometric-powers';
type Outcome = ExpressionResult<AntiderivativeReason>;
export type AntiderivativeResult = Exclude<Outcome, {kind: 'expression'}> |
  (Extract<Outcome, {kind: 'expression'}> & {readonly method: AntiderivativeMethod; readonly verification: VerificationResult});
export type Candidate = {readonly value: MathNode; readonly method: AntiderivativeMethod; readonly verification?: VerificationResult};
export type IntegrationHost = DifferentiateHost & DomainOfHost;
export class Decline extends Error {
  constructor(readonly reason: AntiderivativeReason) { super(reason); }
}
const defaults = createDefaultSymbolicRegistry();
export const unwrapIntegralNode = (n: MathNode): MathNode => isParenthesisNode(n) ? unwrapIntegralNode(n.content) : n;
const conditionKey = (c: Condition) => `${c.kind}:${structuralKey(c.expression)}`;
const conditions = new Set(['zero', 'nonzero', 'positive', 'nonnegative', 'negative', 'nonpositive', 'defined']);
const operators = new Set(['add', 'subtract', 'multiply', 'divide', 'pow', 'unaryMinus', 'unaryPlus']);

export class IntegrationContext {
  readonly work: AdapterWork;
  readonly conditions = new Map<string, Condition>();
  readonly bindings = new Map<string, ExactRational>();
  readonly generic = new Map<string, ExcludedCase>();
  readonly zero: MathNode;
  readonly one: MathNode;
  readonly x: MathNode;
  assumptions;
  constructor(readonly target: string, readonly options: IntegrateOptions, readonly host: IntegrationHost, readonly counter: CountingWork) {
    this.work = new AdapterWork(counter);
    this.assumptions = resolveAssumptions(options.assumptions, host);
    this.zero = host.nodes.constant(0);
    this.one = host.nodes.constant(1);
    this.x = host.nodes.symbol(target);
  }

  snapshot() {
    return {assumptions: this.assumptions, conditions: new Map(this.conditions), generic: new Map(this.generic)};
  }

  restore(scope: ReturnType<IntegrationContext['snapshot']>): void {
    this.assumptions = scope.assumptions;
    this.conditions.clear();
    this.generic.clear();
    for (const [key, value] of scope.conditions) this.conditions.set(key, value);
    for (const [key, value] of scope.generic) this.generic.set(key, value);
  }

  normalizeAssumptions(): void {
    for (const {predicate, truth} of this.assumptions?.entries() ?? []) {
      if (predicate.kind !== 'property') continue;
      const expression = this.reduce(predicate.expression);
      const variables = this.symbols(expression);
      if (variables.includes(this.target) && (predicate.property === 'zero' || predicate.property === 'defined')) {
        throw new Decline('unsupported-domain');
      }
      this.assumptions = this.assumptions!.with(this.host.predicates.property(predicate.property, expression), truth);
      if (predicate.property !== 'zero' || truth !== 'proven' || variables.length !== 1 || variables[0] === this.target) continue;
      const field = new ExactField(variables, new Map(), 128, this.work, this.host.nodes);
      try {
        const f = field.read(expression);
        const [linear, constant] = sortedTerms(f.n);
        if (!linear || linear.exponents[0] !== 1) continue;
        const binding = normalizeRational(-(constant?.coefficient ?? 0n), linear.coefficient);
        if (binding) this.bindings.set(variables[0]!, binding);
      } catch (error) { if (!(error instanceof MatrixDecline)) throw error; }
    }
  }

  specialize(expression: MathNode): MathNode {
    let result = expression;
    for (const [variable, value] of this.bindings) {
      result.traverse(() => this.work.charge(1));
      result = substituteSymbol(result, variable, this.rational(value));
    }
    return result;
  }

  call(name: string, arg: MathNode): MathNode { return this.host.nodes.call(name, [arg]); }
  add(a: MathNode, b: MathNode): MathNode { return this.host.nodes.operator('+', 'add', [a, b]); }
  sub(a: MathNode, b: MathNode): MathNode { return this.host.nodes.operator('-', 'subtract', [a, b]); }
  mul(a: MathNode, b: MathNode): MathNode { return this.host.nodes.operator('*', 'multiply', [a, b]); }
  div(a: MathNode, b: MathNode): MathNode { return this.host.nodes.operator('/', 'divide', [a, b]); }
  pow(a: MathNode, b: MathNode): MathNode { return this.host.nodes.operator('^', 'pow', [a, b]); }
  neg(a: MathNode): MathNode { return this.host.nodes.operator('-', 'unaryMinus', [a]); }

  rational(q: ExactRational): MathNode {
    const n = this.host.nodes.parse(exactIntegerSource(q.numerator));
    return q.denominator === 1n ? n : this.div(n, this.host.nodes.parse(exactIntegerSource(q.denominator)));
  }

  symbols(node: MathNode): string[] {
    node.traverse(() => this.work.charge(1));
    return [...discoverFreeSymbols(node, (name) => this.host.math.has(name))].sort();
  }

  reduce(node: MathNode): MathNode {
    const variables = this.symbols(node);
    if (variables.length > 8) return node;
    const field = new ExactField(variables, new Map(), 128, this.work, this.host.nodes);
    try { return field.emit(field.read(node)); }
    catch (error) { if (error instanceof MatrixDecline) return node; throw error; }
  }

  trusted(...names: string[]): boolean {
    return names.every((name) => {
      const entry = this.host.registry.getFunction(name);
      const standard = defaults.getFunction(name);
      return !!entry && !!standard && entry.semantic === standard.semantic &&
        entry.domain === standard.domain && entry.derivative === standard.derivative &&
        entry.minimumArguments === standard.minimumArguments && entry.maximumArguments === standard.maximumArguments;
    });
  }

  truth(predicate: SymbolicPredicate): string {
    this.work.charge(8);
    const direct = this.assumptions?.ask(predicate).truth;
    if (direct && direct !== 'unknown') return direct;
    return this.host.ask(predicate, {domain: 'real', mode: 'strict', ...(this.assumptions ? {assumptions: this.assumptions} : {})}).truth;
  }

  require(original: Condition, generic?: ExcludedCase): void {
    const {predicates} = this.host;
    this.work.charge(1);
    if (!original || !conditions.has(original.kind) || !original.expression?.isNode) throw new Decline('unsupported-domain');
    let {kind, expression} = original;
    expression = this.reduce(expression);
    const dependent = this.symbols(expression).includes(this.target);
    if (dependent) {
      if (kind === 'zero' || kind === 'defined') throw new Decline('unsupported-domain');
      if (kind === 'nonnegative') kind = 'positive';
      if (kind === 'nonpositive') kind = 'negative';
    }
    if (kind === 'positive' && this.trusted('abs') && isFunctionNode(expression) &&
        isSymbolNode(expression.fn) && expression.fn.name === 'abs' && expression.args.length === 1) {
      return this.require({kind: 'nonzero', expression: expression.args[0]!});
    }
    if (kind === 'nonzero' && this.trusted('sqrt') && isFunctionNode(expression) &&
        isSymbolNode(expression.fn) && expression.fn.name === 'sqrt' && expression.args.length === 1) {
      return this.require({kind: 'positive', expression: expression.args[0]!});
    }
    const condition = Object.freeze({kind, expression});
    const key = conditionKey(condition);
    if (this.conditions.has(key)) return;
    const predicate = conditionToPredicate(predicates, condition);
    const truth = this.truth(predicate);
    if (truth === 'proven') return;
    if (truth === 'disproven') throw new Decline('unsupported-domain');
    try { this.assumptions = (this.assumptions ?? this.host.assumptions()).with(predicate, 'proven'); }
    catch (error) { if (error instanceof TypeError || error instanceof RangeError) throw new Decline('unsupported-domain'); throw error; }
    this.conditions.set(key, condition);
    if (generic && !dependent) this.generic.set(key, generic);
  }

  domain(input: MathNode, depth = 0): void {
    this.work.charge(1);
    if (depth > 64) throw new MatrixLimit('recursion-depth');
    const n = unwrapIntegralNode(input);
    if (isConstantNode(n) && exactRationalValue(n)) return;
    if (isSymbolNode(n) && (!this.host.math.has(n.name) || this.truth(this.host.predicates.positive(n)) === 'proven')) return;
    if (isOperatorNode(n) && operators.has(n.fn)) {
      const args = n.args;
      const valid = n.fn === 'add' || n.fn === 'multiply' ? args.length > 0 :
        n.fn === 'unaryMinus' || n.fn === 'unaryPlus' ? args.length === 1 : args.length === 2;
      if (!valid) throw new Decline('unsupported-domain');
      for (const arg of args) this.domain(arg, depth + 1);
      if (n.fn === 'divide') this.require({kind: 'nonzero', expression: args[1]!});
      if (n.fn === 'pow') {
        const root = exponentKind(args[1]!, this.host.nodes);
        if (root.kind === 'ambiguous') throw new Decline('unsupported-domain');
        const q = exactRationalValue(this.reduce(args[1]!));
        if (root.kind === 'odd-root') {
          if (root.p < 0n) this.require({kind: 'nonzero', expression: args[0]!});
        } else if (!q || q.denominator !== 1n) this.require({kind: 'positive', expression: args[0]!});
        else if (q.numerator < 0n) this.require({kind: 'nonzero', expression: args[0]!});
      }
      return;
    }
    if (isFunctionNode(n) && isSymbolNode(n.fn)) {
      const {name} = n.fn;
      const entry = this.host.registry.getFunction(name);
      if (!entry?.domain || !entry.continuity || entry.continuity !== 'on-domain' ||
          n.args.length < entry.minimumArguments || n.args.length > entry.maximumArguments) throw new Decline('unsupported-domain');
      for (const arg of n.args) this.domain(arg, depth + 1);
      if (n.args.length === 1 && (name === 'tan' || name === 'sec') && this.trusted(name, 'cos')) {
        return this.require({kind: 'nonzero', expression: this.call('cos', n.args[0]!)});
      }
      const scope = entry.domain(n.args, {nodes: this.host.nodes, predicates: this.host.predicates});
      if (!scope || 'unsupported' in scope || !Array.isArray(scope.obligations)) throw new Decline('unsupported-domain');
      for (const predicate of scope.obligations) {
        const condition = predicateToCondition(predicate);
        if (!condition || condition.kind === 'defined') throw new Decline('unsupported-domain');
        this.domain(condition.expression, depth + 1);
        this.require(condition);
      }
      return;
    }
    throw new Decline('unsupported-domain');
  }

  derivative(node: MathNode): MathNode | undefined {
    const reserve = Math.min(10_000, this.counter.maximum - this.counter.used);
    this.work.charge(reserve);
    const result = differentiateNode(node, this.target, this.host, {
      domain: 'real', maximumSteps: reserve, ...(this.assumptions ? {assumptions: this.assumptions} : {})
    });
    if (result.kind === 'limit') throw new MatrixLimit(result.limit);
    if (result.kind !== 'derivative') return;
    for (const predicate of result.hypotheses) {
      const condition = predicateToCondition(predicate);
      if (condition?.kind === 'defined') this.domain(condition.expression);
      else if (condition) this.require(condition);
      else if (!isSymbolNode(predicate.expression)) throw new Decline('unsupported-domain');
    }
    return result.value;
  }

  affine(node: MathNode): MathNode | undefined {
    const variables = [this.target, ...this.symbols(node).filter((v) => v !== this.target)];
    if (variables.length > 8) return;
    const field = new ExactField(variables, new Map(), 128, this.work, this.host.nodes);
    try {
      const value = field.read(node);
      const denominator = sortedTerms(value.d);
      if (denominator.some((term) => term.exponents[0]! > 0)) return;
      const terms = sortedTerms(value.n);
      if (terms.some((term) => term.exponents[0]! > 1)) return;
      const slope = new Map([...value.n].filter(([, term]) => term.exponents[0] === 1));
      if (!slope.size) return;
      const slopeNode = field.emit({n: slope, d: value.d});
      return this.reduce(this.div(slopeNode, this.x));
    } catch (error) { if (error instanceof MatrixDecline) return; throw error; }
  }

  power(exponent: MathNode): MathNode {
    const plusOne = this.reduce(this.add(this.specialize(exponent), this.one));
    const q = exactRationalValue(exponent);
    const root = exponentKind(exponent, this.host.nodes);
    if (root.kind === 'ambiguous') throw new Decline('unsupported-domain');
    if (root.kind !== 'odd-root' && (!q || q.denominator !== 1n)) this.require({kind: 'positive', expression: this.x});
    else if (root.kind === 'odd-root' && root.p < 0n) this.require({kind: 'nonzero', expression: this.x});
    const minusOne = this.truth(this.host.predicates.zero(plusOne));
    const log = () => {
      if (!this.trusted('log', 'abs')) throw new Decline('no-rule');
      this.require({kind: 'nonzero', expression: this.x});
      return this.call('log', this.call('abs', this.x));
    };
    if (q && q.numerator === -q.denominator || minusOne === 'proven') return log();
    const condition = Object.freeze({kind: 'zero' as const, expression: plusOne});
    this.require({kind: 'nonzero', expression: plusOne},
      {conditions: Object.freeze([condition]), specialization: this.pow(this.x, this.neg(this.one))});
    return this.div(this.pow(this.x, plusOne), plusOne);
  }

  table(n: MathNode): {argument: MathNode; facet: (arg: MathNode) => MathNode | undefined} | undefined {
    if (isFunctionNode(n) && isSymbolNode(n.fn) && n.args.length === 1) {
      const entry = this.host.registry.getFunction(n.fn.name);
      const callback = entry?.antiderivative;
      if (!callback || entry.minimumArguments > 1 || entry.maximumArguments < 1 ||
          callback === DEFAULT_ANTIDERIVATIVE_FACETS[n.fn.name] && !this.trusted(n.fn.name)) return;
      return {argument: n.args[0]!, facet: (arg) => {
        const proposed = callback(arg, this.host.nodes);
        if (!proposed?.value?.isNode || !Array.isArray(proposed.conditions)) return;
        for (const condition of proposed.conditions) this.require(condition);
        return proposed.value;
      }};
    }
    if (!isOperatorNode(n) || n.args.length !== 2) return;
    const [raw, other] = n.args;
    const base = unwrapIntegralNode(raw!);
    if (n.fn === 'pow' && exactRationalValue(other!)?.numerator === 2n && exactRationalValue(other!)?.denominator === 1n &&
      isFunctionNode(base) && isSymbolNode(base.fn) && base.fn.name === 'sec' && base.args.length === 1 && this.trusted('sec', 'tan')) {
      return {argument: base.args[0]!, facet: (arg) => this.call('tan', arg)};
    }
    if (n.fn !== 'divide' || exactRationalValue(raw!)?.numerator !== 1n || exactRationalValue(raw!)?.denominator !== 1n || !this.trusted('atan')) return;
    const denominator = unwrapIntegralNode(other!);
    if (!isOperatorNode(denominator) || denominator.fn !== 'add' || denominator.args.length !== 2) return;
    const index = denominator.args.findIndex((part) => {
      const q = exactRationalValue(part);
      return q?.numerator === 1n && q.denominator === 1n;
    });
    if (index === -1) return;
    const square = unwrapIntegralNode(denominator.args[1 - index]!);
    if (!isOperatorNode(square) || square.fn !== 'pow' || square.args.length !== 2) return;
    const q = exactRationalValue(square.args[1]!);
    if (q?.numerator === 2n && q.denominator === 1n) return {argument: square.args[0]!, facet: (arg) => this.call('atan', arg)};
  }

  propose(input: MathNode, depth = 0): Candidate | undefined {
    this.work.charge(1);
    if (depth > 64) throw new MatrixLimit('recursion-depth');
    const n = unwrapIntegralNode(input);
    if (!this.symbols(n).includes(this.target)) return {value: this.mul(n, this.x), method: 'constant'};
    if (isSymbolNode(n) && n.name === this.target) return {value: this.power(this.one), method: 'power'};
    if (isOperatorNode(n)) {
      const [a, b] = n.args;
      if (a && n.args.length === 1 && (n.fn === 'unaryMinus' || n.fn === 'unaryPlus')) {
        const result = this.propose(a, depth + 1);
        if (result) return {value: n.fn === 'unaryMinus' ? this.neg(result.value) : result.value, method: 'linearity'};
      }
      if (n.fn === 'add' || n.fn === 'subtract') {
        const parts = n.args.map((child) => this.propose(child, depth + 1));
        if (parts.every((part) => part !== undefined)) return {method: 'linearity',
          value: this.host.nodes.operator(n.op, n.fn, parts.map((part) => part!.value))};
      }
      if (n.fn === 'multiply') {
        const constants = n.args.filter((arg) => !this.symbols(arg).includes(this.target));
        const dependent = n.args.filter((arg) => this.symbols(arg).includes(this.target));
        if (constants.length && dependent.length) {
          const result = this.propose(dependent.reduce((a, b) => this.mul(a, b)), depth + 1);
          if (result) return {value: [...constants, result.value].reduce((a, b) => this.mul(a, b)), method: 'linearity'};
        }
      }
      if (n.fn === 'divide' && a && b && !this.symbols(b).includes(this.target)) {
        const result = this.propose(a, depth + 1);
        if (result) return {value: this.div(result.value, b), method: 'linearity'};
      }
      const base = a && unwrapIntegralNode(a);
      if (n.fn === 'pow' && base && isSymbolNode(base) && base.name === this.target && b && !this.symbols(b).includes(this.target)) {
        return {value: this.power(this.reduce(b)), method: 'power'};
      }
      const exponent = b && unwrapIntegralNode(b);
      const numerator = a && exactRationalValue(a);
      if (n.fn === 'divide' && numerator && exponent) {
        if (isSymbolNode(exponent) && exponent.name === this.target) {
          return {value: this.mul(this.rational(numerator), this.power(this.neg(this.one))), method: 'power'};
        }
        if (isOperatorNode(exponent) && exponent.fn === 'pow' && exponent.args.length === 2) {
          const variable = unwrapIntegralNode(exponent.args[0]!);
          const q = exactRationalValue(exponent.args[1]!);
          if (isSymbolNode(variable) && variable.name === this.target && q?.denominator === 1n) {
            return {value: this.mul(this.rational(numerator), this.power(this.rational({...q, numerator: -q.numerator}))), method: 'power'};
          }
        }
      }
    }
    const table = this.table(n);
    if (!table) return;
    const argument = this.reduce(this.specialize(table.argument));
    if (!this.symbols(argument).includes(this.target) && isFunctionNode(n) && isSymbolNode(n.fn)) {
      return {value: this.mul(this.call(n.fn.name, argument), this.x), method: 'constant'};
    }
    const slope = this.affine(argument);
    if (!slope) return;
    const predicate = Object.freeze({kind: 'zero' as const, expression: slope});
    this.require({kind: 'nonzero', expression: slope}, {conditions: Object.freeze([predicate])});
    const value = table.facet(table.argument);
    if (!value) return;
    const q = exactRationalValue(slope);
    return q?.numerator === 1n && q.denominator === 1n ? {value, method: 'table'} : {value: this.div(value, slope), method: 'affine'};
  }

  verify(source: MathNode, value: MathNode): VerificationResult {
    this.domain(value);
    const derivative = this.derivative(value);
    if (!derivative) return {status: 'inconclusive', reason: 'derivative-unavailable'};
    this.domain(derivative);
    if (new IntegralNormalForm(this).equal(this.specialize(source), this.specialize(derivative))) return {status: 'proven', evidence: {method: 'symbolic'}};
    const residual = disproveIntegralDerivative(source, derivative, this);
    return residual === undefined ? {status: 'inconclusive', reason: 'identity-unproved'} :
      {status: 'rejected', reason: 'sample-mismatch', evidence: {method: 'sample', residual}};
  }

  disclose() {
    const conditions = [...this.conditions.values()];
    if (this.options.conditions === 'all') {
      const excluded = [...this.generic.values()];
      return {conditions: Object.freeze(conditions), ...(excluded.length ? {excluded: Object.freeze(excluded)} : {})};
    }
    const assumed = conditions.filter((c) => this.generic.has(conditionKey(c)));
    return {conditions: Object.freeze(conditions.filter((c) => !assumed.includes(c))),
      ...(assumed.length ? {assumed: Object.freeze(assumed)} : {})};
  }
}

export function integrateWith(host: IntegrationHost) {
  return (input: MathNode | string, variable: string, options: IntegrateOptions = {}, shared?: CountingWork): AntiderivativeResult => {
    const maximum = validateDomainOptions(options);
    if (typeof variable !== 'string' || !variable.trim() || host.math.has(variable)) throw new TypeError('Expected a free variable');
    if (options.domain === 'complex') return Object.freeze({kind: 'unsupported', reason: 'complex-domain'});
    const context = new IntegrationContext(variable, options, host, shared ?? new CountingWork(maximum));
    try {
      if (typeof input === 'string') context.work.charge(input.length);
      const given = typeof input === 'string' ? host.nodes.parse(input) : input;
      if (!given?.isNode) throw new TypeError('Expected a MathJS expression');
      const expression = oddRootsAsPowers(given, host.nodes);
      context.normalizeAssumptions();
      context.domain(expression);
      const initial = context.snapshot();
      const baseline = context.propose(expression);
      const baselineVerification = baseline && context.verify(expression, baseline.value);
      const prior = context.snapshot();
      let candidate = baseline;
      let verification = baselineVerification;
      if (verification?.status !== 'proven') {
        context.restore(initial);
        const substituted = substitution(expression, context);
        if (substituted) {
          candidate = substituted;
          verification = substituted.verification;
        } else {
          context.restore(initial);
          try {
            const value = rationalPrimitive(expression, context);
            const proof = value && context.verify(expression, value);
            if (value && proof?.status === 'proven') {
              candidate = {value, method: 'rational'};
              verification = proof;
            } else context.restore(prior);
          } catch (error) {
            if (!(error instanceof Decline) || error.reason === 'rootsum' && !baseline) throw error;
            context.restore(prior);
          }
        }
      }
      if (verification?.status !== 'proven') {
        for (const [method, strategy] of [['parts', partsPrimitive], ['trigonometric-powers', trigonometricPrimitive]] as const) {
          context.restore(initial);
          try {
            const value = strategy(expression, context);
            const proof = value && context.verify(expression, value);
            if (value && proof?.status === 'proven') {
              candidate = {value, method};
              verification = proof;
              break;
            }
          } catch (error) {
            if (!(error instanceof Decline)) throw error;
          }
        }
        if (verification?.status !== 'proven') context.restore(prior);
      }
      if (!candidate || !verification) return Object.freeze({kind: 'unsupported', reason: 'no-rule'});
      if (verification.status === 'rejected') return Object.freeze({kind: 'unsupported', reason: 'verification-failed'});
      return Object.freeze({kind: 'expression', ...candidate, ...context.disclose(), verification: Object.freeze(verification)});
    } catch (error) {
      if (error instanceof Decline) return Object.freeze({kind: 'unsupported', reason: error.reason});
      if (error instanceof MatrixLimit) return Object.freeze({kind: 'limit', limit: error.limit});
      if (error instanceof PolynomialWorkExceeded) return Object.freeze({kind: 'limit', limit: 'polynomial-work'});
      throw error;
    }
  };
}

export const createIntegrate = /* @__PURE__ */ withHelp(customFactory('integrate', ['symbolic'],
  (deps) => integrateWith((deps as {symbolic: IntegrationHost}).symbolic)), integrateDoc);
