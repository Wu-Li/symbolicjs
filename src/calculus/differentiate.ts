import {withHelp} from '../help/documentation.js';
import {algebraLimitsOf, isAlgebraLimitKey} from '../algebra/types.js';
import type {AlgebraLimits} from '../algebra/types.js';
import {differentiateDoc} from '../help/catalog.js';
// E3.1b: the public first-order `differentiate` (symbolicjs/calculus).
// See docs/roadmap/epic-3-differentiation.md (E3.1b). The value is the derivative at every real point where the
// expression is defined and every returned condition holds. A formal `Derivative(f(u), [slot])` node is a
// derivative conditional on that partial of the user-defined `f` existing at the point (a documented contract,
// not a `Condition`).
import {isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {customFactory} from '../custom-factory.js';
import {exactRationalValue} from '../core/exact-rational.js';
import {discoverFreeSymbols} from '../core/free-symbols.js';
import {conditionToPredicate, predicateToCondition} from '../core/legacy-condition.js';
import {predicateKey} from '../core/predicate.js';
import type {SymbolicPredicate} from '../core/predicate.js';
import type {AssumptionSet} from '../core/assumptions.js';
import type {ExpressionResult, ExpressionStep} from '../core/expression-result.js';
import {DEFAULT_REFINE_STEPS, refineExpression, resolveAssumptions} from '../core/refine.js';
import type {RefineHost} from '../core/refine.js';
import {isGenericCondition} from '../solve/conditions.js';
import type {Condition, ConditionsMode, SolveAssumption} from '../solve-types.js';
import {DEFAULT_DIFFERENTIATE_STEPS, differentiateNode} from './derivative.js';
import type {DerivativeHost, DerivativeRuleStep} from './derivative.js';

export type DifferentiateReason =
  | 'no-derivative-rule'
  | 'unsupported-node'
  | 'complex-domain'
  | 'rule-hypothesis-disproven'
  | 'unrepresentable-requirement'
  | 'non-open-hypothesis';
export type DifferentiateResult = ExpressionResult<DifferentiateReason>;

/** The budgets a caller can raise; each one is its own `ExpressionLimitKind`. */
export interface DifferentiateLimits {
  /** Visited input nodes plus constructed output nodes of the rule engine. */
  readonly differentiateSteps?: number;
  /** Rewrites of the tidy step (a limit there keeps the untidied value). */
  readonly refineSteps?: number;
}

export interface DifferentiateOptions {
  readonly assumptions?: readonly SolveAssumption[] | AssumptionSet;
  readonly conditions?: ConditionsMode;
  readonly domain?: 'real' | 'complex';
  readonly diagnostics?: boolean;
  readonly limits?: DifferentiateLimits & Partial<AlgebraLimits>;
}

/** Documented defaults of every limit key (see docs/api.md). */
export const DIFFERENTIATE_LIMIT_DEFAULTS: Required<DifferentiateLimits> = Object.freeze({
  differentiateSteps: DEFAULT_DIFFERENTIATE_STEPS,
  refineSteps: DEFAULT_REFINE_STEPS
});

/** The symbolic services the operation uses (a `SymbolicContext` satisfies this). */
export type DifferentiateHost = DerivativeHost & RefineHost;

export const unsupported = (reason: DifferentiateReason): DifferentiateResult => Object.freeze({kind: 'unsupported', reason});

export function validate(options: DifferentiateOptions): Required<DifferentiateLimits> {
  if (options.conditions !== undefined && options.conditions !== 'generic' && options.conditions !== 'all') {
    throw new TypeError('conditions must be "generic" or "all"');
  }
  if (options.domain !== undefined && options.domain !== 'real' && options.domain !== 'complex') {
    throw new TypeError('domain must be "real" or "complex"');
  }
  algebraLimitsOf(options.limits);
  const own = Object.fromEntries(Object.entries(options.limits ?? {}).filter(([name]) => !isAlgebraLimitKey(name)));
  const limits: Required<DifferentiateLimits> = {...DIFFERENTIATE_LIMIT_DEFAULTS, ...own};
  for (const [name, value] of Object.entries(limits)) {
    if (!(name in DIFFERENTIATE_LIMIT_DEFAULTS)) throw new RangeError(`Unknown limit "${name}"`);
    if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`Limit "${name}" must be a nonnegative safe integer`);
  }
  return limits;
}

/** A validated variable name: a nonempty string that this instance treats as a free symbol. */
export function variableName(input: unknown, host: DifferentiateHost): string {
  if (typeof input !== 'string' || input.trim() === '') throw new TypeError('variable must be a nonempty string');
  const free = discoverFreeSymbols(host.nodes.symbol(input), (n) => host.math.has(n));
  if (!free.includes(input)) throw new TypeError(`"${input}" is a constant of this instance, not a variable`);
  return input;
}

export function variablesOf(input: unknown, host: DifferentiateHost): string[] {
  if (!Array.isArray(input)) return [variableName(input, host)];
  if (input.length === 0) throw new TypeError('variables must not be empty');
  if (input.some((entry) => typeof entry !== 'string')) throw new TypeError('variables must be strings');
  return input.map((entry) => variableName(entry, host));
}

/** Whether a `nonzero` condition's exact rational view is identically zero (it can never hold). */
function identicallyZero(condition: Condition, host: DifferentiateHost, algebraLimits?: object): boolean {
  if (condition.kind !== 'nonzero') return false;
  let symbols: readonly string[];
  try { symbols = discoverFreeSymbols(condition.expression, (n) => host.math.has(n)); } catch { return false; }
  if (symbols.length === 0) return false;
  try {
    const rational = (host.algebra as {rational(e: MathNode, o: object): {kind: string; view?: {numerator: {terms: readonly {coefficient: MathNode}[]}}}})
      .rational(condition.expression, {generators: symbols, domain: 'real', mode: 'conditional', ...(algebraLimits ? {algebraLimits} : {})});
    return rational.kind === 'view' &&
      rational.view!.numerator.terms.every((term) => exactRationalValue(term.coefficient)?.numerator === 0n);
  } catch {
    return false;
  }
}

/** Everything one call shares: validated options, the caller's assumptions and the budget counter. */
export interface Context {
  readonly host: DifferentiateHost;
  readonly options: DifferentiateOptions;
  readonly limits: Required<DifferentiateLimits>;
  readonly assumptions: AssumptionSet | undefined;
  readonly askOptions: object;
  used: number;
}

export function createContext(options: DifferentiateOptions, host: DifferentiateHost): Context {
  const limits = validate(options);
  const assumptions = resolveAssumptions(options.assumptions, host);
  return {host, options, limits, assumptions, askOptions: {domain: 'real', mode: 'conditional', ...(assumptions ? {assumptions} : {})}, used: 0};
}

export type Failure = Extract<DifferentiateResult, {kind: 'unsupported' | 'limit'}>;
export const isFailure = (value: unknown): value is Failure =>
  typeof value === 'object' && value !== null && ((value as {kind?: string}).kind === 'unsupported' || (value as {kind?: string}).kind === 'limit');

export interface Derived {
  readonly value: MathNode;
  readonly requirements: readonly SymbolicPredicate[];
  readonly hypotheses: readonly SymbolicPredicate[];
  readonly rules: readonly DerivativeRuleStep[];
}

/** One engine run on the shared budget. */
export function runEngine(node: MathNode, variable: string, context: Context): Derived | Failure {
  const result = differentiateNode(node, variable, context.host, {
    domain: 'real',
    ...(context.assumptions ? {assumptions: context.assumptions} : {}),
    maximumSteps: Math.max(0, context.limits.differentiateSteps - context.used),
    unknownFunctions: 'formal'
  });
  if (result.kind === 'limit') return Object.freeze({kind: 'limit', limit: 'differentiate-steps'});
  if (result.kind === 'unsupported') return unsupported(result.reason === 'unknown-function' ? 'unsupported-node' : result.reason) as Failure;
  context.used += result.steps;
  return result;
}

const nonOpen = (): Failure => unsupported('non-open-hypothesis') as Failure;

function formalOrUnregistered(expression: MathNode, host: DifferentiateHost): boolean {
  let current = expression;
  while (current.type === 'ParenthesisNode') current = (current as unknown as {content: MathNode}).content;
  const fn = (current as unknown as {fn?: MathNode}).fn;
  if (current.type !== 'FunctionNode' || !fn || fn.type !== 'SymbolNode') return false;
  const name = (fn as unknown as {name: string}).name;
  return name === 'Derivative' || (host.registry.getFunction(name) === undefined && !host.math.has(name));
}

/**
 * E3.2 openness guard (docs/roadmap/epic-3-differentiation.md). A requirement of an earlier order that mentions a
 * variable of `later` must be stable under perturbation of those variables: `nonnegative`/`nonpositive` are
 * strengthened to `positive`/`negative`; strict kinds and `defined` of an unregistered or formal call pass; anything
 * else is `non-open-hypothesis`. With `certify`, each such requirement's expression is also differentiated (formal
 * mode, on the shared budget) with respect to every later variable it mentions, and the certificate's own
 * requirements are filtered the same way (without a further certificate) and added.
 */
export function guard(
  hypotheses: readonly SymbolicPredicate[], later: readonly string[], certify: boolean, context: Context,
  into: Map<string, SymbolicPredicate>
): Failure | null {
  const {host} = context;
  const put = (predicate: SymbolicPredicate) => { into.set(predicateKey(predicate), predicate); };
  for (const hypothesis of hypotheses) {
    let symbols: readonly string[];
    try { symbols = discoverFreeSymbols(hypothesis.expression, (n) => host.math.has(n)); } catch { symbols = []; }
    const mention = later.filter((name) => symbols.includes(name));
    if (mention.length === 0) { put(hypothesis); continue; }
    if (hypothesis.kind !== 'property') return nonOpen();
    let strict: SymbolicPredicate = hypothesis;
    switch (hypothesis.property) {
      case 'nonnegative': strict = host.predicates.positive(hypothesis.expression); break;
      case 'nonpositive': strict = host.predicates.negative(hypothesis.expression); break;
      case 'positive': case 'negative': case 'nonzero': break;
      case 'defined': if (!formalOrUnregistered(hypothesis.expression, host)) return nonOpen(); break;
      default: return nonOpen();
    }
    put(strict);
    if (!certify) continue;
    for (const name of mention) {
      const certificate = runEngine(hypothesis.expression, name, context);
      if (isFailure(certificate)) return certificate.kind === 'limit' ? certificate : nonOpen();
      const failure = guard(certificate.hypotheses, later, false, context, into);
      if (failure) return failure;
    }
  }
  return null;
}

export interface Chain {
  readonly value: MathNode;
  readonly union: Map<string, SymbolicPredicate>;
  readonly steps: ExpressionStep[];
}

/** The ordered derivatives of `node` by `variables`, each of the untidied value of the previous order. */
export function derivativeChain(node: MathNode, variables: readonly string[], context: Context): Chain | Failure {
  const union = new Map<string, SymbolicPredicate>();
  const steps: ExpressionStep[] = [];
  let current = node;
  for (let order = 0; order < variables.length; order += 1) {
    const derived = runEngine(current, variables[order]!, context);
    if (isFailure(derived)) return derived;
    if (context.options.diagnostics) {
      const prefix = variables.length > 1 ? `order-${order + 1}:` : '';
      for (const rule of derived.rules) steps.push(Object.freeze({rule: `differentiate:${prefix}${rule.rule}`, before: rule.before, after: rule.after}));
    }
    if (order < variables.length - 1) {
      const failure = guard(derived.hypotheses, variables.slice(order + 1), true, context, union);
      if (failure) return failure;
    } else {
      for (const requirement of derived.requirements) union.set(predicateKey(requirement), requirement);
    }
    current = derived.value;
  }
  return Object.freeze({value: current, union, steps});
}

/**
 * Tidies one entry by `refine` under that entry's own requirements (sound: its value is claimed only where they
 * hold) and merges refine's conditions in. Returns the value and the entry's predicates. `prefix` labels diagnostics.
 */
export function tidyEntry(
  value: MathNode, union: ReadonlyMap<string, SymbolicPredicate>, steps: ExpressionStep[], context: Context, prefix = ''
): {value: MathNode; predicates: Map<string, SymbolicPredicate>} {
  const {host, options, limits, assumptions} = context;
  const predicates = new Map(union);
  // A requirement the assumption set cannot hold (or that conflicts with the caller's) is simply not assumed.
  let tidyAssumptions: AssumptionSet | undefined = assumptions ?? host.assumptions();
  for (const predicate of predicates.values()) {
    if (predicate.kind !== 'property') continue;
    try { tidyAssumptions = tidyAssumptions.with(predicate, 'proven'); } catch { /* not assumed */ }
  }
  const tidy = refineExpression(value, {
    conditions: 'all',
    domain: 'real',
    diagnostics: options.diagnostics ?? false,
    limits: {refineSteps: limits.refineSteps},
    ...(tidyAssumptions ? {assumptions: tidyAssumptions} : {})
  }, host);
  if (tidy.kind === 'expression') {
    value = tidy.value;
    for (const condition of tidy.conditions) {
      const predicate = conditionToPredicate(host.predicates, condition);
      predicates.set(predicateKey(predicate), predicate);
    }
    if (options.diagnostics && tidy.steps) {
      for (const step of tidy.steps) steps.push(prefix === '' ? step : Object.freeze({...step, rule: `${prefix}${step.rule}`}));
    }
  } else if (options.diagnostics) {
    const why = tidy.kind === 'limit' ? tidy.limit : tidy.reason;
    steps.push(Object.freeze({rule: `${prefix}tidy-skipped:${why}`, before: value, after: value}));
  }
  return {value, predicates};
}

/**
 * Maps the predicates to conditions and places them: `'projected'` follows the `conditions` option, `'conditions'`
 * never moves any to `assumed`. `value` may be an `ArrayNode` (E3.3).
 */
export function projectResult(
  value: MathNode, predicates: ReadonlyMap<string, SymbolicPredicate>, steps: ExpressionStep[], context: Context,
  placement: 'projected' | 'conditions'
): DifferentiateResult {
  const {host, options, askOptions} = context;
  const algebraLimits = algebraLimitsOf(options.limits);
  const kept = new Map<string, Condition>();
  for (const predicate of predicates.values()) {
    const truth = host.ask(predicate, askOptions).truth;
    if (truth === 'proven') continue;
    if (truth === 'disproven') return unsupported('rule-hypothesis-disproven');
    const condition = predicateToCondition(predicate);
    if (condition === null) {
      // Free symbols denote real scalars (the contract of `refine`): their domain predicates are discharged.
      const domainPredicate = predicate.kind === 'domain' || (predicate.kind === 'property' && predicate.property === 'scalar');
      if (domainPredicate && isSymbolNode(predicate.expression)) continue;
      return unsupported('unrepresentable-requirement');
    }
    if (identicallyZero(condition, host, algebraLimits)) return unsupported('rule-hypothesis-disproven');
    kept.set(predicateKey(predicate), condition);
  }
  // `positive(e)` implies `nonnegative(e)`: the weaker duplicate is dropped.
  for (const [key, condition] of [...kept]) {
    if (condition.kind === 'nonnegative' && kept.has(predicateKey(conditionToPredicate(host.predicates, {kind: 'positive', expression: condition.expression})))) {
      kept.delete(key);
    }
  }
  const list = [...kept.values()];
  const generic = placement === 'projected' && (options.conditions ?? 'generic') === 'generic';
  const assumed = generic ? list.filter((condition) => isGenericCondition(condition, {symbolic: {algebra: host.algebra}} as never, [], algebraLimits)) : [];
  const conditions = list.filter((condition) => !assumed.includes(condition));
  return Object.freeze({
    kind: 'expression',
    value,
    conditions: Object.freeze(conditions),
    ...(assumed.length > 0 ? {assumed: Object.freeze(assumed)} : {}),
    ...(options.diagnostics ? {steps: Object.freeze(steps)} : {})
  });
}

/** Tidy then project: the single-value form used by `differentiate` and `implicitDerivative`. */
export function finishResult(
  value: MathNode, union: Map<string, SymbolicPredicate>, steps: ExpressionStep[], context: Context,
  placement: 'projected' | 'conditions'
): DifferentiateResult {
  const tidied = tidyEntry(value, union, steps, context);
  return projectResult(tidied.value, tidied.predicates, steps, context, placement);
}

function run(expression: MathNode | string, variablesInput: unknown, options: DifferentiateOptions, host: DifferentiateHost): DifferentiateResult {
  const context = createContext(options, host);
  const variables = variablesOf(variablesInput, host);
  const node = typeof expression === 'string' ? host.nodes.parse(expression) : expression;
  if (!node?.isNode) throw new TypeError('differentiate expects a MathJS node or expression string');
  if (options.domain === 'complex') return unsupported('complex-domain');
  const chain = derivativeChain(node, variables, context);
  if (isFailure(chain)) return chain;
  return finishResult(chain.value, chain.union, chain.steps, context, 'projected');
}

/** `math.differentiate(expression, variable | [variable, ...], options?)`. */
export const createDifferentiate = /* @__PURE__ */ withHelp(customFactory('differentiate', ['symbolic'], (dependencies) => {
  const host = (dependencies as {symbolic: DifferentiateHost}).symbolic;
  return (expression: MathNode | string, variables: string | readonly string[], options: DifferentiateOptions = {}): DifferentiateResult =>
    run(expression, variables, options, host);
}), differentiateDoc);
