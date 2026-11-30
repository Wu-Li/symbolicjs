import {isConstantNode, isFunctionNode, isOperatorNode, isParenthesisNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {PolynomialWorkExceeded} from '../algebra/univariate.js';
import {
  createContext as derivativeContext, derivativeChain, isFailure, projectResult, tidyEntry
} from '../calculus/differentiate.js';
import type {DifferentiateHost, DifferentiateLimits} from '../calculus/differentiate.js';
import {DEFAULT_DOMAIN_FACETS} from '../core/domain-facets.js';
import {DEFAULT_FUNCTION_FACETS} from '../core/function-facets.js';
import {discoverFreeSymbols} from '../core/free-symbols.js';
import {conditionToPredicate} from '../core/legacy-condition.js';
import {structuralKey} from '../core/structural-key.js';
import type {Condition} from '../solve-types.js';
import {CountingWork, compareEndpoints} from '../sets/endpoint.js';
import type {RealSetEndpoint} from '../sets/endpoint.js';
import {operate, RealSet} from '../sets/real-set.js';
import {validateDomainOptions} from '../inequalities/domain.js';
import type {DomainOfHost, DomainOfOptions} from '../inequalities/domain.js';
import type {SetResult} from '../inequalities/results.js';
import {solveInequalityWith} from '../inequalities/solve-inequality.js';

export interface AnalysisOptions extends Omit<DomainOfOptions, 'limits'> {
  readonly limits?: DifferentiateLimits & {readonly work?: number};
}

export type AnalysisHost = DomainOfHost & DifferentiateHost;
export type CompleteSet = Extract<SetResult, {kind: 'set'}>;
type Failure = Extract<SetResult, {kind: 'limit' | 'unsupported'}>;
export class AnalysisFailure extends Error {
  constructor(readonly result: Failure) { super(result.kind); }
}

type Relation = 'positive' | 'nonnegative' | 'negative' | 'nonpositive' | 'zero' | 'nonzero';
const comparisons: Record<Relation, readonly [string, string]> = {
  positive: ['>', 'larger'], nonnegative: ['>=', 'largerEq'], negative: ['<', 'smaller'],
  nonpositive: ['<=', 'smallerEq'], zero: ['==', 'equal'], nonzero: ['!=', 'unequal']
};

export const conditionKey = (c: Condition) => `${c.kind}|${structuralKey(c.expression)}`;
export const uniqueConditions = (conditions: readonly Condition[]) =>
  Object.freeze([...new Map(conditions.map((c) => [conditionKey(c), c])).values()]);

export function openExpression(node: MathNode): MathNode {
  return isParenthesisNode(node) ? openExpression(node.content) : node;
}

export function continuousOnKnownDomain(node: MathNode, host: DomainOfHost, work: CountingWork): boolean {
  if (!work.charge(1)) throw new PolynomialWorkExceeded();
  const n = openExpression(node);
  if (isConstantNode(n) || isSymbolNode(n)) return true;
  if (isOperatorNode(n)) {
    return ['add', 'subtract', 'multiply', 'divide', 'pow', 'unaryMinus', 'unaryPlus'].includes(n.fn) &&
      n.args.every((child) => continuousOnKnownDomain(child, host, work));
  }
  if (!isFunctionNode(n) || !isSymbolNode(n.fn)) return false;
  const name = n.fn.name;
  const entry = host.registry.getFunction(name);
  return entry?.continuity === 'on-domain' && DEFAULT_FUNCTION_FACETS[name]?.continuity === 'on-domain' &&
    n.args.length >= entry.minimumArguments && n.args.length <= entry.maximumArguments &&
    entry.domain === DEFAULT_DOMAIN_FACETS[name] && n.args.every((child) => continuousOnKnownDomain(child, host, work));
}

function flatten(node: MathNode, fn: 'add' | 'multiply', work: CountingWork): readonly MathNode[] {
  if (!work.charge(1)) throw new PolynomialWorkExceeded();
  const n = openExpression(node);
  return isOperatorNode(n) && n.fn === fn ? n.args.flatMap((child) => flatten(child, fn, work)) : [n];
}

function removePositiveExponential(node: MathNode, host: AnalysisHost, work: CountingWork): MathNode {
  const entry = host.registry.getFunction('exp');
  if (entry?.semantic !== 'exponential' || entry.domain !== DEFAULT_DOMAIN_FACETS.exp) return node;
  const terms = flatten(node, 'add', work).map((term) => flatten(term, 'multiply', work));
  const factor = terms[0]?.find((n) => isFunctionNode(n) && isSymbolNode(n.fn) && n.fn.name === 'exp' && n.args.length === 1);
  if (!factor) return node;
  const key = structuralKey(factor);
  const indices = terms.map((term) => term.findIndex((part) => structuralKey(part) === key));
  if (indices.some((index) => index < 0)) return node;
  const product = (nodes: readonly MathNode[]): MathNode =>
    nodes.reduce((a, b) => host.nodes.operator('*', 'multiply', [a, b]), host.nodes.constant(1));
  const residuals = terms.map((term, i) => product(term.filter((_part, j) => j !== indices[i])));
  return residuals.reduce((a, b) => host.nodes.operator('+', 'add', [a, b]));
}

export class AnalysisEvidence {
  readonly work: CountingWork;
  readonly expression: MathNode;
  readonly zero: MathNode;
  readonly setOptions: DomainOfOptions;
  readonly #solver: ReturnType<typeof solveInequalityWith>;
  readonly #derivative: ReturnType<typeof derivativeContext>;

  constructor(input: MathNode | string, readonly target: string, readonly options: AnalysisOptions, readonly host: AnalysisHost) {
    const {limits, interval: _interval, ...baseOptions} = options;
    const {work, ...derivativeLimits} = limits ?? {};
    this.setOptions = {...baseOptions, conditions: 'all', diagnostics: false, ...(work === undefined ? {} : {limits: {work}})};
    this.work = new CountingWork(validateDomainOptions(this.setOptions));
    if (options.interval !== undefined && !(options.interval instanceof RealSet)) throw new TypeError('interval must be a RealSet');
    this.#derivative = derivativeContext({...baseOptions, conditions: 'all', limits: derivativeLimits}, host);
    this.expression = typeof input === 'string' ? host.nodes.parse(input) : input;
    if (!this.expression?.isNode) throw new TypeError('Expected a MathJS node or expression string');
    this.zero = host.nodes.constant(0);
    this.#solver = solveInequalityWith(host);
  }

  order(a: RealSetEndpoint, b: RealSetEndpoint): -1 | 0 | 1 {
    if (!this.work.charge(1)) throw new PolynomialWorkExceeded();
    const result = compareEndpoints(a, b, this.work);
    if (result === 'undecided') throw new PolynomialWorkExceeded();
    return result;
  }

  set(op: 'intersect' | 'union' | 'difference', a: RealSet, b: RealSet): RealSet {
    const result = operate(op, a, b, {work: this.work});
    if (result.kind === 'partial') throw new PolynomialWorkExceeded();
    return result.value;
  }

  comparison(left: MathNode, relation: Relation, right = this.zero, guards: readonly Condition[] = []): CompleteSet | undefined {
    const [op, fn] = comparisons[relation];
    const input = this.host.nodes.operator(op, fn, [left, right]);
    let assumptions = this.#derivative.assumptions;
    for (const guard of guards) {
      try {
        assumptions = (assumptions ?? this.host.assumptions()).with(conditionToPredicate(this.host.predicates, guard), 'proven');
      } catch {
        return;
      }
    }
    const options = assumptions ? {...this.setOptions, assumptions} : this.setOptions;
    const result = this.#solver(input, this.target, options, this.work);
    if (result.kind === 'partial') throw new PolynomialWorkExceeded();
    if (result.kind === 'limit') throw new AnalysisFailure(result);
    return result.kind === 'set' ? result : undefined;
  }

  sign(node: MathNode, relation: Relation, guards: readonly Condition[]): CompleteSet | undefined {
    const result = this.comparison(node, relation, this.zero, guards);
    if (!result || result.conditions.some((c) => !guards.some((guard) => conditionKey(c) === conditionKey(guard)))) return;
    return result;
  }

  domain(node: MathNode): CompleteSet | undefined {
    return this.comparison(node, 'zero', node);
  }

  isContinuous(): boolean {
    return continuousOnKnownDomain(this.expression, this.host, this.work);
  }

  initialDomain(): CompleteSet {
    if (this.options.domain === 'complex') throw new AnalysisFailure(Object.freeze({kind: 'unsupported', reason: 'complex-domain'}));
    const domain = this.domain(this.expression);
    if (!domain) throw new AnalysisFailure(Object.freeze({kind: 'unsupported', reason: 'unsupported-function', detail: 'The original real domain could not be certified'}));
    return this.options.interval ? {...domain, value: this.set('intersect', domain.value, this.options.interval)} : domain;
  }

  derivative(domain: CompleteSet, order: 1 | 2) {
    const chain = derivativeChain(this.expression, Array.from({length: order}, () => this.target), this.#derivative);
    if (isFailure(chain)) {
      if (chain.kind === 'limit') throw new AnalysisFailure(chain);
      return;
    }
    const tidied = tidyEntry(chain.value, chain.union, chain.steps.slice(), this.#derivative);
    const result = projectResult(tidied.value, tidied.predicates, [], this.#derivative, 'conditions');
    if (result.kind === 'limit') throw new AnalysisFailure(result);
    if (result.kind !== 'expression') return;
    const raw = this.domain(chain.value);
    const tidyDomain = this.domain(result.value);
    if (!raw || !tidyDomain) return;
    let established = this.set('intersect', domain.value, this.set('intersect', raw.value, tidyDomain.value));
    const conditions = [...domain.conditions, ...raw.conditions, ...tidyDomain.conditions];
    for (const condition of result.conditions) {
      if (!discoverFreeSymbols(condition.expression, (name) => this.host.math.has(name)).includes(this.target)) {
        conditions.push(condition);
        continue;
      }
      const recognized = condition.kind === 'defined' ? this.domain(condition.expression) : this.comparison(condition.expression, condition.kind);
      if (!recognized) return;
      established = this.set('intersect', established, recognized.value);
      conditions.push(...recognized.conditions);
    }
    return {value: result.value, signValue: removePositiveExponential(result.value, this.host, this.work), established, conditions: uniqueConditions(conditions)};
  }
}
