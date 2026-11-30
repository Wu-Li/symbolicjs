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
import type {DerivativeHost} from './derivative.js';

export type DifferentiateReason =
  | 'no-derivative-rule'
  | 'unsupported-node'
  | 'complex-domain'
  | 'rule-hypothesis-disproven'
  | 'unrepresentable-requirement';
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
  readonly limits?: DifferentiateLimits;
}

/** Documented defaults of every limit key (see docs/api.md). */
export const DIFFERENTIATE_LIMIT_DEFAULTS: Required<DifferentiateLimits> = Object.freeze({
  differentiateSteps: DEFAULT_DIFFERENTIATE_STEPS,
  refineSteps: DEFAULT_REFINE_STEPS
});

/** The symbolic services the operation uses (a `SymbolicContext` satisfies this). */
export type DifferentiateHost = DerivativeHost & RefineHost;

const unsupported = (reason: DifferentiateReason): DifferentiateResult => Object.freeze({kind: 'unsupported', reason});

function validate(options: DifferentiateOptions): Required<DifferentiateLimits> {
  if (options.conditions !== undefined && options.conditions !== 'generic' && options.conditions !== 'all') {
    throw new TypeError('conditions must be "generic" or "all"');
  }
  if (options.domain !== undefined && options.domain !== 'real' && options.domain !== 'complex') {
    throw new TypeError('domain must be "real" or "complex"');
  }
  const limits = {...DIFFERENTIATE_LIMIT_DEFAULTS, ...(options.limits ?? {})};
  for (const [name, value] of Object.entries(limits)) {
    if (!(name in DIFFERENTIATE_LIMIT_DEFAULTS)) throw new RangeError(`Unknown limit "${name}"`);
    if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`Limit "${name}" must be a nonnegative safe integer`);
  }
  return limits;
}

function variableOf(input: unknown, host: DifferentiateHost): string {
  let name = input;
  if (Array.isArray(input)) {
    if (input.length === 0) throw new TypeError('variables must not be empty');
    if (input.some((entry) => typeof entry !== 'string')) throw new TypeError('variables must be strings');
    if (input.length > 1) throw new RangeError('Higher-order and mixed derivatives are not available yet (E3.2)');
    name = input[0];
  }
  if (typeof name !== 'string' || name.trim() === '') throw new TypeError('variable must be a nonempty string');
  const free = discoverFreeSymbols(host.nodes.symbol(name), (n) => host.math.has(n));
  if (!free.includes(name)) throw new TypeError(`"${name}" is a constant of this instance, not a variable`);
  return name;
}

/** Whether a `nonzero` condition's exact rational view is identically zero (it can never hold). */
function identicallyZero(condition: Condition, host: DifferentiateHost): boolean {
  if (condition.kind !== 'nonzero') return false;
  let symbols: readonly string[];
  try { symbols = discoverFreeSymbols(condition.expression, (n) => host.math.has(n)); } catch { return false; }
  if (symbols.length === 0) return false;
  try {
    const rational = (host.algebra as {rational(e: MathNode, o: object): {kind: string; view?: {numerator: {terms: readonly {coefficient: MathNode}[]}}}})
      .rational(condition.expression, {generators: symbols, domain: 'real', mode: 'conditional'});
    return rational.kind === 'view' &&
      rational.view!.numerator.terms.every((term) => exactRationalValue(term.coefficient)?.numerator === 0n);
  } catch {
    return false;
  }
}

function run(expression: MathNode | string, variableInput: unknown, options: DifferentiateOptions, host: DifferentiateHost): DifferentiateResult {
  const limits = validate(options);
  const variable = variableOf(variableInput, host);
  const node = typeof expression === 'string' ? host.nodes.parse(expression) : expression;
  if (!node?.isNode) throw new TypeError('differentiate expects a MathJS node or expression string');
  if (options.domain === 'complex') return unsupported('complex-domain');
  const assumptions = resolveAssumptions(options.assumptions, host);
  const askOptions = {domain: 'real', mode: 'conditional', ...(assumptions ? {assumptions} : {})};

  const result = differentiateNode(node, variable, host, {
    domain: 'real',
    ...(assumptions ? {assumptions} : {}),
    maximumSteps: limits.differentiateSteps,
    unknownFunctions: 'formal'
  });
  if (result.kind === 'limit') return Object.freeze({kind: 'limit', limit: 'differentiate-steps'});
  if (result.kind === 'unsupported') {
    return unsupported(result.reason === 'unknown-function' ? 'unsupported-node' : result.reason);
  }

  const steps: ExpressionStep[] = options.diagnostics
    ? result.rules.map((rule) => Object.freeze({rule: `differentiate:${rule.rule}`, before: rule.before, after: rule.after}))
    : [];

  // Tidy: the engine's requirements are proven in the value's own context; refine's conditions join them.
  let value = result.value;
  const predicates = new Map<string, SymbolicPredicate>();
  for (const requirement of result.requirements) predicates.set(predicateKey(requirement), requirement);
  // A requirement the assumption set cannot hold (or that conflicts with the caller's) is simply not assumed.
  let tidyAssumptions: AssumptionSet | undefined = assumptions ?? host.assumptions();
  for (const predicate of result.requirements) {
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
    const tidied = tidy.value;
    value = tidied;
    for (const condition of tidy.conditions) {
      const predicate = conditionToPredicate(host.predicates, condition);
      predicates.set(predicateKey(predicate), predicate);
    }
    if (options.diagnostics && tidy.steps) steps.push(...tidy.steps);
  } else if (options.diagnostics) {
    const why = tidy.kind === 'limit' ? tidy.limit : tidy.reason;
    steps.push(Object.freeze({rule: `tidy-skipped:${why}`, before: value, after: value}));
  }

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
    if (identicallyZero(condition, host)) return unsupported('rule-hypothesis-disproven');
    kept.set(predicateKey(predicate), condition);
  }
  // `positive(e)` implies `nonnegative(e)`: the weaker duplicate is dropped.
  for (const [key, condition] of [...kept]) {
    if (condition.kind === 'nonnegative' && kept.has(predicateKey(conditionToPredicate(host.predicates, {kind: 'positive', expression: condition.expression})))) {
      kept.delete(key);
    }
  }
  const list = [...kept.values()];
  const generic = (options.conditions ?? 'generic') === 'generic';
  const assumed = generic ? list.filter((condition) => isGenericCondition(condition, {symbolic: {algebra: host.algebra}} as never)) : [];
  const conditions = list.filter((condition) => !assumed.includes(condition));
  return Object.freeze({
    kind: 'expression',
    value,
    conditions: Object.freeze(conditions),
    ...(assumed.length > 0 ? {assumed: Object.freeze(assumed)} : {}),
    ...(options.diagnostics ? {steps: Object.freeze(steps)} : {})
  });
}

/** `math.differentiate(expression, variable | [variable], options?)`. */
export const createDifferentiate = customFactory('differentiate', ['symbolic'], (dependencies) => {
  const host = (dependencies as {symbolic: DifferentiateHost}).symbolic;
  return (expression: MathNode | string, variable: string | readonly string[], options: DifferentiateOptions = {}): DifferentiateResult =>
    run(expression, variable, options, host);
});
