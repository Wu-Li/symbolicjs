import {withHelp} from '../help/documentation.js';
import {algebraLimitsOf, isAlgebraLimitKey} from '../algebra/types.js';
import type {AlgebraLimits} from '../algebra/types.js';
import {domainOfDoc} from '../help/catalog.js';
// E4.2: `domainOf(expression, variable, options?)`: the exact set of real x at which the expression has a defined real finite value
// (the mathematical value under MathJS principal branches,
// and the real value of an odd root where the instance's `pow` returns it). The walk is an allowlist that this module owns; per-function meaning is the
// registry `domain` facet; target obligations become one sign chart (one work counter). See docs/roadmap/epic-4-real-sets-and-inequalities.md.
import {isConstantNode, isFunctionNode, isOperatorNode, isParenthesisNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {customFactory} from '../custom-factory.js';
import {exactRationalValue} from '../core/exact-rational.js';
import {exponentKind} from '../core/odd-root.js';
import {discoverFreeSymbols} from '../core/free-symbols.js';
import {predicateToCondition} from '../core/legacy-condition.js';
import type {PredicateFactory, SymbolicPredicate} from '../core/predicate.js';
import type {AssumptionSet} from '../core/assumptions.js';
import type {DomainFacetHelpers} from '../core/domain-facets.js';
import type {SymbolicRegistry} from '../core/registry.js';
import {resolveAssumptions} from '../core/refine.js';
import type {RefineHost} from '../core/refine.js';
import {isGenericCondition} from '../solve/conditions.js';
import type {Condition, ConditionsMode, SolveAssumption} from '../solve-types.js';
import {CountingWork, DEFAULT_CONSTRUCTION_WORK} from '../sets/endpoint.js';
import {RealSet, operate} from '../sets/real-set.js';
import {signChartSet} from './sign-chart.js';
import type {Obligation, Relation} from './sign-chart.js';
import type {SetResult, SetStep, SetUnsupportedReason} from './results.js';

export interface DomainOfLimits {
  /** One budget (E2 `PolynomialWork` units) for reading, factoring, isolation, endpoints and the `interval` intersection. */
  readonly work?: number;
}

export interface DomainOfOptions {
  /** Assumptions on parameters (an assumption that mentions the target is a `TypeError`: use `interval`). */
  readonly assumptions?: readonly SolveAssumption[] | AssumptionSet;
  readonly conditions?: ConditionsMode;
  readonly domain?: 'real' | 'complex';
  readonly diagnostics?: boolean;
  /** `domainOf` and `solveInequality` also take the algebra limits, for the views of their obligations. */
  readonly limits?: DomainOfLimits & Partial<AlgebraLimits>;
  /** Intersects the result. */
  readonly interval?: RealSet;
}

export const DOMAIN_OF_LIMIT_DEFAULTS: Required<DomainOfLimits> = Object.freeze({work: DEFAULT_CONSTRUCTION_WORK});

/** The symbolic services the operation uses (a `SymbolicContext` satisfies this). */
export interface DomainOfHost extends RefineHost {
  readonly math: {has(name: string): boolean};
  readonly registry: SymbolicRegistry;
  readonly nodes: RefineHost['nodes'] & {symbol(name: string): MathNode};
  readonly predicates: PredicateFactory;
  readonly algebra: {polynomial(node: MathNode, options: object): {kind: string; view?: {terms: readonly {coefficient: MathNode; exponents: readonly number[]}[]; requirements: readonly SymbolicPredicate[]}}};
}

class Decline extends Error {
  constructor(readonly reason: SetUnsupportedReason, readonly detail: string) { super(detail); }
}
const decline = (reason: SetUnsupportedReason, detail: string): never => { throw new Decline(reason, detail); };

class GuardLimit extends Error {
  constructor(readonly limit: 'polynomial-work' | 'algebra-degree') { super(limit); }
}

const RELATIONS = new Set(['positive', 'nonnegative', 'negative', 'nonpositive', 'zero', 'nonzero']);
const OPERATOR_ARITY: Readonly<Record<string, readonly [number, number]>> = Object.freeze({
  add: [1, Infinity], multiply: [1, Infinity], subtract: [2, 2], divide: [2, 2], pow: [2, 2], unaryMinus: [1, 1], unaryPlus: [1, 1]
});

function validate(options: DomainOfOptions, takesAlgebraLimits = false): number {
  if (options.conditions !== undefined && options.conditions !== 'generic' && options.conditions !== 'all') throw new TypeError('conditions must be "generic" or "all"');
  if (options.domain !== undefined && options.domain !== 'real' && options.domain !== 'complex') throw new TypeError('domain must be "real" or "complex"');
  if (options.interval !== undefined && !(options.interval instanceof RealSet)) throw new TypeError('interval must be a RealSet');
  const limits = {...DOMAIN_OF_LIMIT_DEFAULTS, ...(options.limits ?? {})};
  if (takesAlgebraLimits) algebraLimitsOf(limits);
  for (const [name, value] of Object.entries(limits)) {
    if (takesAlgebraLimits && isAlgebraLimitKey(name)) continue;
    if (!(name in DOMAIN_OF_LIMIT_DEFAULTS)) throw new RangeError(`Unknown limit "${name}"`);
    if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`Limit "${name}" must be a nonnegative safe integer`);
  }
  return limits.work;
}

const gcd = (a: bigint, b: bigint): bigint => { while (b !== 0n) [a, b] = [b, a % b]; return a < 0n ? -a : a; };

/** The obligations of `node`, collected by the allowlist walk. */
function walk(node: MathNode, target: string, host: DomainOfHost, askOptions: object, obligations: SymbolicPredicate[]): void {
  const {predicates} = host;
  const visit = (n: MathNode): void => {
    if (isConstantNode(n)) {
      if (exactRationalValue(n) === null) decline('unsupported-node', `a constant that is not a finite real number (${n.toString()})`);
      return;
    }
    if (isSymbolNode(n)) {
      if (n.name === target || !host.math.has(n.name)) return;
      // A configured name is accepted only as a standard positive constant (not shadowed, standard value): pi, e, tau, phi, ...
      if (host.ask(predicates.positive(n), askOptions).truth === 'proven') return;
      decline('unsupported-node', `the name ${n.name}`);
    }
    if (isParenthesisNode(n)) { visit(n.content); return; }
    if (isOperatorNode(n)) {
      const arity = OPERATOR_ARITY[n.fn];
      if (!arity || n.args.length < arity[0] || n.args.length > arity[1]) decline('unsupported-node', `the operator ${n.op}`);
      if (n.fn === 'pow') { power(n.args[0]!, n.args[1]!); return; }
      n.args.forEach(visit);
      if (n.fn === 'divide') obligations.push(predicates.nonzero(n.args[1]!));
      return;
    }
    if (isFunctionNode(n)) {
      if (!isSymbolNode(n.fn)) decline('unsupported-node', 'a call of a non-symbol');
      const name = (n.fn as {name: string}).name;
      const facet = host.registry.getFunction(name)?.domain;
      if (facet === undefined) decline('unsupported-function', `the function ${name} has no domain rule`);
      n.args.forEach(visit); // every argument contributes its own obligations
      let result: ReturnType<NonNullable<typeof facet>>;
      try {
        result = facet!(n.args, {nodes: host.nodes as unknown as DomainFacetHelpers['nodes'], predicates});
      } catch {
        return decline('unsupported-function', `the domain rule of ${name} failed`);
      }
      if (!result || typeof result !== 'object') decline('unsupported-function', `the domain rule of ${name} is malformed`);
      if ('unsupported' in result) return decline(result.unsupported, `the function ${name}`);
      for (const predicate of result.obligations) {
        if (predicate?.kind !== 'property' || !RELATIONS.has(predicate.property)) decline('unsupported-function', `the domain rule of ${name} returned an unsupported obligation`);
        obligations.push(predicate);
      }
      return;
    }
    decline('unsupported-node', `a ${n.type}`);
  };
  const power = (base: MathNode, exponent: MathNode): void => {
    visit(base);
    visit(exponent);
    const root = exponentKind(exponent, host.nodes);
    if (root.kind === 'ambiguous') decline('unsupported-function', 'a power that pow reads as another root than it is written');
    if (root.kind === 'odd-root') {
      if (root.p < 0n) obligations.push(predicates.nonzero(base));
      return;
    }
    const exact = exactRationalValue(exponent);
    if (exact !== null) {
      if (exact.denominator === 1n) {
        if (exact.numerator < 0n) obligations.push(predicates.nonzero(base));
      } else {
        obligations.push(exact.numerator < 0n ? predicates.positive(base) : predicates.nonnegative(base));
      }
      return;
    }
    // A constant positive base with a variable exponent is total in the exponent: an exact positive rational or a standard positive constant.
    const baseExact = exactRationalValue(base);
    const standard = isSymbolNode(base) && host.math.has(base.name) && base.name !== target &&
      host.ask(predicates.positive(base), askOptions).truth === 'proven';
    if ((baseExact !== null && baseExact.numerator > 0n) || standard) return;
    decline('unsupported-function', 'a power with a non-constant exponent');
  };
  visit(node);
}

interface Reduced {
  readonly obligation?: Obligation;
  /** A target-free predicate (decided or kept as a condition). */
  readonly free?: SymbolicPredicate;
}

/**
 * The general algebra reader can interpret exponent arithmetic in binary64.
 * Give it an exactly read integer exponent and leave the original source walk
 * responsible for all domain masks in its base and exponent.
 */
function guardPolynomial(expression: MathNode, host: DomainOfHost, counter: CountingWork): MathNode {
  const charge = (count: number) => { if (!counter.charge(count)) throw new GuardLimit('polynomial-work'); };
  const visit = (input: MathNode): {node: MathNode; size: number} => {
    charge(1);
    if (isOperatorNode(input) && input.fn === 'pow' && input.args.length === 2) {
      const base = visit(input.args[0]!);
      const exponent = visit(input.args[1]!);
      charge(exponent.size);
      const q = exactRationalValue(exponent.node);
      if (q?.denominator !== 1n) {
        return decline('unsupported-function', `the obligation ${expression.toString()} has a noninteger or undecided exponent`);
      }
      const maximum = BigInt(Number.MAX_SAFE_INTEGER);
      if (q.numerator > maximum || q.numerator < -maximum) throw new GuardLimit('algebra-degree');
      return {node: host.nodes.operator('^', 'pow', [base.node, host.nodes.constant(Number(q.numerator))]),
        size: 1 + base.size + exponent.size};
    }
    let size = 1;
    const node = input.map((child) => {
      const mapped = visit(child);
      size += mapped.size;
      return mapped.node;
    });
    return {node, size};
  };
  return visit(expression).node;
}

/** Reads a target obligation as an integer polynomial (positive scaling only) or a target-free predicate on its constant coefficient. */
function reduce(predicate: SymbolicPredicate, target: string, host: DomainOfHost, askOptions: object, counter: CountingWork, algebraLimits?: object): Reduced | {limit: true} {
  const relation = (predicate as {property: string}).property as Relation;
  const guard = guardPolynomial(predicate.expression, host, counter);
  const view = host.algebra.polynomial(guard, {generators: [target], domain: 'real', mode: 'conditional', ...(algebraLimits ? {algebraLimits} : {})});
  if (view.kind === 'limit') return {limit: true};
  if (view.kind !== 'view' || !view.view) return decline('unsupported-function', `the obligation ${predicate.expression.toString()} is not a polynomial in ${target}`);
  // Scalar and real-domain facts about symbols are discharged (free symbols denote real scalars); a sign obligation on the target is not.
  if (view.view.requirements.some((r) => r.kind === 'property' && RELATIONS.has((r as {property: string}).property) &&
    discoverFreeSymbols(r.expression, (name) => host.math.has(name)).includes(target))) {
    return decline('unsupported-function', `the obligation ${predicate.expression.toString()} is not a polynomial in ${target}`);
  }
  if (!counter.charge(view.view.terms.length + 1)) return {limit: true};
  const terms: {degree: number; value: ReturnType<typeof exactRationalValue>; node: MathNode}[] = view.view.terms
    .map((t) => ({degree: t.exponents[0] ?? 0, value: exactRationalValue(t.coefficient), node: t.coefficient}));
  const high = terms.filter((t) => t.degree > 0);
  const constant = terms.filter((t) => t.degree === 0);
  const rationalOnly = terms.every((t) => t.value !== null);
  if (!rationalOnly) {
    const parametric = terms.some((t) => t.value === null && discoverFreeSymbols(t.node, (name) => host.math.has(name)).length > 0);
    if (high.length === 0 && constant.length === 1 && parametric) {
      return {free: host.predicates[relation](constant[0]!.node)}; // degree 0 in the target: a parameter condition on the reduced coefficient
    }
    return decline(parametric ? 'parametric-endpoints' : 'unsupported-function',
      parametric ? `a coefficient of ${predicate.expression.toString()} depends on a parameter` : `a coefficient of ${predicate.expression.toString()} is not rational`);
  }
  let scale = 1n;
  for (const t of terms) scale = (scale * t.value!.denominator) / gcd(scale, t.value!.denominator);
  const maxDegree = terms.reduce((m, t) => Math.max(m, t.degree), 0);
  const dense: bigint[] = Array.from({length: maxDegree + 1}, () => 0n);
  for (const t of terms) dense[t.degree] = dense[t.degree]! + (t.value!.numerator * (scale / t.value!.denominator));
  return {obligation: {polynomial: dense, relation}};
}

function run(expression: unknown, variable: unknown, options: DomainOfOptions, host: DomainOfHost): SetResult {
  const maximum = validate(options, true);
  if (typeof variable !== 'string' || variable.trim() === '') throw new TypeError('variable must be a nonempty string');
  if (!discoverFreeSymbols(host.nodes.symbol(variable), (name) => host.math.has(name)).includes(variable)) {
    throw new TypeError(`"${variable}" is a constant of this instance, not a variable`);
  }
  const node = typeof expression === 'string' ? host.nodes.parse(expression) : expression as MathNode;
  if (!node?.isNode) throw new TypeError('domainOf expects a MathJS node or expression string');
  const assumptions = resolveAssumptions(options.assumptions, host);
  if (assumptions?.entries().some((entry) => discoverFreeSymbols(entry.predicate.expression, (name) => host.math.has(name)).includes(variable))) {
    throw new TypeError(`An assumption mentions ${variable}; restrict the domain with the interval option instead`);
  }
  if (options.domain === 'complex') return Object.freeze({kind: 'unsupported', reason: 'complex-domain'});
  const askOptions = {domain: 'real', mode: 'conditional', ...(assumptions ? {assumptions} : {})};
  const counter = new CountingWork(maximum);

  try {
    const raw: SymbolicPredicate[] = [];
    walk(node, variable, host, askOptions, raw);
    const seen = new Set<string>();
    const unique = raw.filter((p) => { const k = `${(p as {property: string}).property}|${p.expression.toString()}`; return seen.has(k) ? false : (seen.add(k), true); });

    const conditions = new Map<string, Condition>();
    let empty = false;
    const keepFree = (predicate: SymbolicPredicate) => {
      const truth = host.ask(predicate, askOptions).truth;
      if (truth === 'proven') return;
      if (truth === 'disproven') { empty = true; return; }
      const condition = predicateToCondition(predicate);
      if (condition === null) return decline('unsupported-function', `a parameter obligation on ${predicate.expression.toString()}`);
      conditions.set(`${condition.kind}|${condition.expression.toString()}`, condition);
    };
    const chartInput: Obligation[] = [];
    const steps: SetStep[] = [];
    for (const predicate of unique) {
      const symbols = discoverFreeSymbols(predicate.expression, (name) => host.math.has(name));
      if (!symbols.includes(variable)) { keepFree(predicate); continue; }
      const reduced = reduce(predicate, variable, host, askOptions, counter, algebraLimitsOf(options.limits));
      if ('limit' in reduced) return Object.freeze({kind: 'limit', limit: 'polynomial-work'});
      if (reduced.free) keepFree(reduced.free);
      else chartInput.push(reduced.obligation!);
      if (options.diagnostics) steps.push({rule: 'domain-obligation', obligation: `${(predicate as {property: string}).property}(${predicate.expression.toString()})`, detail: ''});
    }

    let value = RealSet.all();
    if (empty) value = RealSet.empty();
    else if (chartInput.length > 0) {
      const chart = signChartSet(chartInput, counter);
      if (chart.kind === 'limit') return Object.freeze({kind: 'limit', limit: chart.limit});
      value = chart.value;
    }
    if (options.interval !== undefined) {
      const outcome = operate('intersect', value, options.interval, {work: counter});
      if (outcome.kind === 'partial') {
        return Object.freeze({kind: 'partial', target: variable, inside: outcome.inside, undecided: outcome.undecided, reason: 'undecided-order'});
      }
      value = outcome.value;
    }
    const list = empty ? [] : [...conditions.values()];
    const generic = (options.conditions ?? 'generic') === 'generic';
    const assumed = generic ? list.filter((c) => isGenericCondition(c, {symbolic: {algebra: host.algebra}} as never, [], algebraLimitsOf(options.limits))) : [];
    const kept = list.filter((c) => !assumed.includes(c));
    if (options.diagnostics) steps.push({rule: 'domain-set', obligation: '', detail: value.toString()});
    return Object.freeze({
      kind: 'set', target: variable, value, conditions: Object.freeze(kept),
      ...(assumed.length > 0 ? {assumed: Object.freeze(assumed)} : {}),
      ...(options.diagnostics ? {steps: Object.freeze(steps)} : {})
    });
  } catch (error) {
    if (error instanceof GuardLimit) return Object.freeze({kind: 'limit', limit: error.limit});
    if (error instanceof Decline) return Object.freeze({kind: 'unsupported', reason: error.reason, detail: error.detail});
    throw error;
  }
}

/** `domainOf` over one host (the factory uses the instance's; tests may pass a host with a custom registry). */
export const domainOfWith = (host: DomainOfHost) =>
  (expression: MathNode | string, variable: string, options: DomainOfOptions = {}): SetResult => run(expression, variable, options, host);

/** `math.domainOf(expression, variable, options?)`. */
export const createDomainOf = /* @__PURE__ */ withHelp(customFactory('domainOf', ['symbolic'], (dependencies) =>
  domainOfWith((dependencies as {symbolic: DomainOfHost}).symbolic)), domainOfDoc);

export {Decline as DomainDecline, validate as validateDomainOptions, walk as collectDomainObligations};
