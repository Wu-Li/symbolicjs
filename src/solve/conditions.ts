import type {MathNode} from 'mathjs';
import type {AssumptionSet} from '../core/assumptions.js';
import {predicateToCondition} from '../core/legacy-condition.js';
import {substituteSymbol} from '../core/substitution.js';
import {nodeSymbols} from '../analysis.js';
import {exactRationalValue} from '../core/exact-rational.js';
import type {
  Condition,
  ConditionsMode,
  ExcludedCase,
  FiniteSolutions,
  ParametricFamily,
  PartialResult,
  SearchScope,
  Solution,
  SolveOptions,
  SolveResult
} from '../solve-types.js';
import type {EqualityNode} from '../types.js';

/** The kernel services this module needs. */
export interface ConditionKernel {
  condition(kind: Condition['kind'], expression: MathNode): Condition;
  canonicalKey(node: MathNode): string;
  normalizeConditions(conditions: readonly Condition[], assumptions?: AssumptionSet): {
    readonly conditions: readonly Condition[];
    readonly contradictory: boolean;
  };
  readonly symbolic: {
    readonly algebra: {
      rational(node: MathNode, options: {
        readonly generators: readonly string[];
        readonly domain: 'real';
        readonly mode: 'conditional';
      }): {
        readonly kind: string;
        readonly view?: {readonly numerator: {readonly terms: readonly {readonly coefficient: MathNode}[]}};
      };
    };
  };
}

export interface Classification {
  readonly target: string;
  readonly equation: EqualityNode;
  readonly solutions: readonly Solution[];
  /** Parameter cases the solutions do not cover, such as `[zero: m]`. */
  readonly excluded?: readonly ExcludedCase[];
  /** Part of the equation could not be handled. */
  readonly unsupported?: boolean;
  readonly scope?: SearchScope;
}

/**
 * Classifies a solver's solutions in canonical (`conditions: 'all'`) form. The
 * result is partial when the solver could not handle every branch
 * (`unsupported-function`), when a solution is not proven
 * (`verification-inconclusive`), or when a parameter case is excluded
 * (`degenerate-case-excluded`), in that order of precedence. Excluded cases are
 * attached whenever there are any, whatever the reason.
 */
export function classifySolutions(input: Classification): FiniteSolutions | PartialResult {
  const excluded = input.excluded ?? [];
  const reason = input.unsupported
    ? 'unsupported-function'
    : input.solutions.some((solution) => solution.verification.status !== 'proven')
      ? 'verification-inconclusive'
      : excluded.length > 0
        ? 'degenerate-case-excluded'
        : null;
  const scope = input.scope === undefined ? {} : {scope: input.scope};
  if (reason === null) {
    return Object.freeze({kind: 'finite', target: input.target, solutions: input.solutions, ...scope});
  }
  return Object.freeze({
    kind: 'partial',
    target: input.target,
    solutions: input.solutions,
    remainder: input.equation,
    reason,
    ...(excluded.length > 0 ? {excluded: Object.freeze([...excluded])} : {}),
    ...scope
  });
}

/** One excluded case: the zero case of a nonzero requirement. */
export function excludedZeroCase(kernel: ConditionKernel, expression: MathNode): ExcludedCase {
  return Object.freeze({conditions: Object.freeze([kernel.condition('zero', expression)])});
}

/**
 * Whether a zero or nonzero condition only concerns a lower-dimensional parameter
 * set: its expression is a rational function of its free symbols whose numerator
 * is not the zero polynomial. Anything else (abs(m) - m, sin(m), constants, and
 * conditions on a family's integer parameters) is not generic.
 */
export function isGenericCondition(
  condition: Condition,
  kernel: ConditionKernel,
  parameters: readonly string[] = [],
  algebraLimits?: object
): boolean {
  if (condition.kind !== 'zero' && condition.kind !== 'nonzero') {
    return false;
  }
  const symbols = nodeSymbols(condition.expression);
  if (symbols.length === 0 || symbols.some((symbol) => parameters.includes(symbol))) {
    return false;
  }
  let rational;
  try {
    rational = kernel.symbolic.algebra.rational(condition.expression, {
      generators: symbols,
      domain: 'real',
      mode: 'conditional',
      ...(algebraLimits ? {algebraLimits} : {})
    });
  } catch {
    return false;
  }
  return rational.kind === 'view' &&
    rational.view!.numerator.terms.some((term) => nonzeroCoefficient(term.coefficient));
}

function nonzeroCoefficient(coefficient: MathNode): boolean {
  const exact = exactRationalValue(coefficient);
  if (exact !== null) {
    return exact.numerator !== 0n;
  }
  try {
    const value = coefficient.compile().evaluate();
    return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) > 1e-9;
  } catch {
    return false;
  }
}

type Entry = Solution | ParametricFamily;

/**
 * Applies a conditions mode to a canonical result. `all` returns it unchanged.
 * `generic` removes solutions and families valid only on a lower-dimensional
 * parameter set (a generic zero condition), removes generic nonzero conditions
 * from the rest, drops excluded cases inside a generic zero set, and discloses
 * each removal in `assumed` (one negation per removed solution or case). A
 * partial result whose only gap was such an excluded case becomes finite. When
 * nothing would remain, the result is returned unchanged. Idempotent.
 */
export function presentConditions(
  result: SolveResult,
  mode: ConditionsMode | undefined,
  kernel: ConditionKernel
): SolveResult {
  if ((mode ?? 'generic') === 'all') {
    return result;
  }
  if (result.kind !== 'finite' && result.kind !== 'partial' && result.kind !== 'parametric') {
    return result;
  }
  // e = 0 and -e = 0 are the same set, so zero and nonzero conditions compare
  // by their expression up to sign.
  const unsigned = (node: MathNode): MathNode => {
    const operator = node as MathNode & {fn?: unknown; args?: readonly MathNode[]};
    return operator.type === 'OperatorNode' && operator.fn === 'unaryMinus' && operator.args?.length === 1
      ? unsigned(operator.args[0]!)
      : operator.type === 'ParenthesisNode' ? unsigned((node as MathNode & {content: MathNode}).content) : node;
  };
  const key = (condition: Condition) => condition.kind + ':' + kernel.canonicalKey(
    condition.kind === 'zero' || condition.kind === 'nonzero' ? unsigned(condition.expression) : condition.expression);
  const assumed: Condition[] = [...(result.assumed ?? [])];
  const assumedKeys = new Set(assumed.map(key));
  let changed = false;
  const assume = (condition: Condition): void => {
    if (!assumedKeys.has(key(condition))) {
      assumedKeys.add(key(condition));
      assumed.push(condition);
    }
  };
  // Each removed solution, family, or excluded case lies inside the zero set of
  // its generic zero conditions, so removing it assumes one of their negations.
  // The negations are chosen together (a greedy cover, preferring ones already
  // assumed) so that, for example, both D = 0 cubic branches assume D != 0 once.
  const removals: Condition[][] = [];
  const present = <T extends Entry>(entries: readonly T[]): T[] => {
    const kept: T[] = [];
    for (const entry of entries) {
      const parameters = 'parameters' in entry ? entry.parameters.map((parameter) => parameter.name) : [];
      const genericZeros = entry.conditions.filter((condition) =>
        condition.kind === 'zero' && isGenericCondition(condition, kernel, parameters));
      if (genericZeros.length > 0) {
        changed = true;
        removals.push(genericZeros);
        continue;
      }
      // A nonzero condition implied by a kept sign condition on the same
      // expression needs no disclosure.
      const signed = new Set(entry.conditions
        .filter((condition) => condition.kind === 'positive' || condition.kind === 'negative')
        .map((condition) => key(kernel.condition('nonzero', condition.expression))));
      const conditions = entry.conditions.filter((condition) => {
        if (condition.kind === 'nonzero' && isGenericCondition(condition, kernel, parameters)) {
          if (!signed.has(key(condition))) assume(condition);
          return false;
        }
        return true;
      });
      if (conditions.length !== entry.conditions.length) {
        changed = true;
        kept.push(Object.freeze({...entry, conditions: Object.freeze(conditions)}) as unknown as T);
      } else {
        kept.push(entry);
      }
    }
    return kept;
  };

  const solutions = 'solutions' in result ? present(result.solutions) : [];
  const families = result.kind === 'parametric'
    ? present(result.families)
    : result.kind === 'partial' && result.families ? present(result.families) : [];
  const before = ('solutions' in result ? result.solutions.length : 0) +
    (result.kind === 'parametric' ? result.families.length : result.kind === 'partial' ? result.families?.length ?? 0 : 0);
  if (before > 0 && solutions.length + families.length === 0) {
    return result;
  }
  const excluded = (result.kind === 'partial' ? result.excluded ?? [] : []).filter((entry) => {
    const genericZeros = entry.conditions.filter((condition) =>
      condition.kind === 'zero' && isGenericCondition(condition, kernel));
    if (genericZeros.length > 0) {
      changed = true;
      removals.push(genericZeros);
      return false;
    }
    return true;
  });
  let uncovered = removals.map((zeros) => zeros.map((zero) => kernel.condition('nonzero', zero.expression)));
  while (uncovered.length > 0) {
    const score = new Map<string, {condition: Condition; count: number}>();
    for (const negations of uncovered) {
      for (const negation of new Map(negations.map((entry) => [key(entry), entry])).values()) {
        const entry = score.get(key(negation)) ?? {condition: negation, count: assumedKeys.has(key(negation)) ? 1e6 : 0};
        entry.count += 1;
        score.set(key(negation), entry);
      }
    }
    const best = [...score.values()].reduce((left, right) => right.count > left.count ? right : left);
    assume(best.condition);
    uncovered = uncovered.filter((negations) => !negations.some((negation) => key(negation) === key(best.condition)));
  }
  if (!changed) {
    return result;
  }

  const normalized = kernel.normalizeConditions(assumed);
  const disclosure = (normalized.contradictory ? assumed : normalized.conditions);
  const assumedField = disclosure.length > 0 ? {assumed: Object.freeze([...disclosure])} : {};
  const {assumed: _previous, ...base} = result as SolveResult & {assumed?: unknown};

  if (result.kind === 'parametric') {
    return Object.freeze({...base, families: Object.freeze(families), ...assumedField}) as SolveResult;
  }
  if (result.kind === 'finite') {
    return Object.freeze({...base, solutions: Object.freeze(solutions), ...assumedField}) as SolveResult;
  }
  const {excluded: _excluded, ...partial} = base as PartialResult;
  if (partial.reason === 'degenerate-case-excluded' && excluded.length === 0 &&
    solutions.length === 0 && families.length > 0) {
    const {remainder: _remainder, reason: _reason, solutions: _solutions, families: _families, ...rest} = partial;
    return Object.freeze({
      ...rest,
      kind: 'parametric',
      domain: 'real',
      families: Object.freeze(families),
      completeness: 'complete',
      ...assumedField
    }) as SolveResult;
  }
  if (partial.reason === 'degenerate-case-excluded' && excluded.length === 0 && families.length === 0) {
    const {remainder: _remainder, reason: _reason, families: _families, ...rest} = partial;
    return Object.freeze({
      ...rest,
      kind: 'finite',
      solutions: Object.freeze(solutions),
      ...assumedField
    }) as SolveResult;
  }
  return Object.freeze({
    ...partial,
    solutions: Object.freeze(solutions),
    ...(partial.families ? {families: Object.freeze(families)} : {}),
    ...(excluded.length > 0 ? {excluded: Object.freeze(excluded)} : {}),
    ...assumedField
  }) as SolveResult;
}

/**
 * Options for a solver's internal calls to other solvers: every condition is kept
 * and no caller assumption is applied, so the outermost public boundary applies
 * the assumptions and presents the combined result exactly once.
 */
/**
 * Internal marker: the caller's assumptions, carried through `canonicalOptions`
 * so an engine can decline an exact route whose roots `applyAssumptions` would
 * judge by float sign (E2.2b, remedy A(a)). Never applied as assumptions.
 */
export const CALLER_ASSUMPTIONS: unique symbol = Symbol.for('symbolicjs.callerAssumptions');

export function canonicalOptions(options: SolveOptions | undefined): SolveOptions {
  const {assumptions, ...rest} = options ?? {};
  const carried = assumptions ?? (options as {[CALLER_ASSUMPTIONS]?: unknown} | undefined)?.[CALLER_ASSUMPTIONS];
  return {...rest, conditions: 'all', ...(carried === undefined ? {} : {[CALLER_ASSUMPTIONS]: carried})};
}

/** What applying assumptions needs from the kernel. */
export interface AssumptionKernel extends ConditionKernel {
  verify(
    equation: EqualityNode,
    target: string,
    candidate: MathNode,
    conditions?: readonly Condition[],
    tolerance?: number,
    assumptions?: AssumptionSet
  ): {readonly status: string};
}

/**
 * Applies caller assumptions to a canonical result, once, before presentation:
 * - conditions proven under the assumptions are dropped;
 * - a solution or family whose conditions (with the target's own assumptions
 *   instantiated at its value) contradict the assumptions is removed;
 * - an inconclusive candidate is re-verified under the assumptions;
 * - excluded cases the assumptions rule out are removed.
 * A complete finite result left with no solution becomes a contradiction; a
 * partial result stays partial. A target assumption on a family becomes a
 * family condition, which may involve its integer parameter.
 */
export function applyAssumptions(
  result: SolveResult,
  assumptions: AssumptionSet | undefined,
  kernel: AssumptionKernel,
  equation: EqualityNode,
  tolerance: number
): SolveResult {
  if (!assumptions || assumptions.size === 0) {
    return result;
  }
  const target = 'target' in result ? result.target : undefined;
  if (target === undefined) {
    return result;
  }
  // Assumptions about the target restrict candidates; the rest are parameter facts.
  const targetFacts = assumptions.entries()
    .filter((entry) => entry.truth === 'proven' && nodeSymbols(entry.predicate.expression).includes(target))
    .map((entry) => predicateToCondition(entry.predicate))
    .filter((condition): condition is Condition => condition !== null);
  const instantiate = (value: MathNode): Condition[] => targetFacts.map((fact) =>
    kernel.condition(fact.kind, substituteSymbol(fact.expression, target, value)));

  if (result.kind === 'identity' || result.kind === 'contradiction') {
    const normalized = kernel.normalizeConditions(result.conditions, assumptions);
    if (result.kind === 'identity' && normalized.contradictory) {
      return Object.freeze({kind: 'contradiction', target, conditions: Object.freeze([])}) as SolveResult;
    }
    return normalized.contradictory || normalized.conditions.length === result.conditions.length
      ? result
      : Object.freeze({...result, conditions: normalized.conditions}) as SolveResult;
  }
  if (result.kind !== 'finite' && result.kind !== 'partial' && result.kind !== 'parametric') {
    return result;
  }

  const solutions: Solution[] = [];
  for (const solution of 'solutions' in result ? result.solutions : []) {
    const normalized = kernel.normalizeConditions([...solution.conditions, ...instantiate(solution.value)], assumptions);
    if (normalized.contradictory) continue;
    let verification = solution.verification;
    if (verification.status === 'inconclusive') {
      const again = kernel.verify(equation, target, solution.value, normalized.conditions, tolerance, assumptions);
      if (again.status === 'rejected') continue;
      if (again.status === 'proven') verification = again as Solution['verification'];
    }
    solutions.push(Object.freeze({...solution, conditions: normalized.conditions, verification}));
  }
  const families: ParametricFamily[] = [];
  for (const family of result.kind === 'parametric' ? result.families : result.kind === 'partial' ? result.families ?? [] : []) {
    const normalized = kernel.normalizeConditions([...family.conditions, ...instantiate(family.value)], assumptions);
    if (!normalized.contradictory) {
      families.push(Object.freeze({...family, conditions: normalized.conditions}));
    }
  }
  const excluded = (result.kind === 'partial' ? result.excluded ?? [] : []).filter((entry) =>
    !kernel.normalizeConditions(entry.conditions, assumptions).contradictory);

  const assumedConditions = Object.freeze(assumptions.entries()
    .filter((entry) => entry.truth === 'proven')
    .map((entry) => predicateToCondition(entry.predicate))
    .filter((condition): condition is Condition => condition !== null));
  if (result.kind === 'finite' && solutions.length === 0 && result.solutions.length > 0) {
    // Every candidate contradicts the assumptions: under them, there is no solution.
    return Object.freeze({kind: 'contradiction', target, conditions: assumedConditions}) as SolveResult;
  }
  if (result.kind === 'parametric') {
    return families.length === 0
      ? Object.freeze({kind: 'contradiction', target, conditions: assumedConditions}) as SolveResult
      : Object.freeze({...result, families: Object.freeze(families)}) as SolveResult;
  }
  if (result.kind === 'finite') {
    return Object.freeze({...result, solutions: Object.freeze(solutions)}) as SolveResult;
  }
  // Partial: reclassify when the assumptions resolved every gap.
  const resolved = (result.reason === 'verification-inconclusive' || result.reason === 'degenerate-case-excluded') &&
    excluded.length === 0 &&
    solutions.every((solution) => solution.verification.status === 'proven') &&
    families.every((family) => family.verification.status === 'proven') &&
    solutions.length + families.length > 0;
  const {remainder: _remainder, reason: _reason, excluded: _excluded, families: _families, solutions: _solutions, ...rest} =
    result as PartialResult;
  if (resolved && families.length === 0) {
    return Object.freeze({...rest, kind: 'finite', solutions: Object.freeze(solutions)}) as SolveResult;
  }
  if (resolved && solutions.length === 0) {
    return Object.freeze({...rest, kind: 'parametric', domain: 'real', families: Object.freeze(families),
      completeness: 'complete'}) as SolveResult;
  }
  const {excluded: _previous, ...partial} = result as PartialResult;
  return Object.freeze({
    ...partial,
    solutions: Object.freeze(solutions),
    ...(result.families ? {families: Object.freeze(families)} : {}),
    ...(excluded.length > 0 ? {excluded: Object.freeze(excluded)} : {})
  }) as SolveResult;
}

/** The kernel services a public solver boundary needs. */
export interface BoundaryKernel extends AssumptionKernel {
  assumptionSet(input: SolveOptions['assumptions']): AssumptionSet | undefined;
}

/**
 * Applies the caller's assumptions, then the conditions mode: the single step at
 * every public solver boundary. Internal calls use `canonicalOptions` instead.
 */
export function presentResult(
  result: SolveResult,
  equation: EqualityNode,
  options: SolveOptions | undefined,
  kernel: BoundaryKernel
): SolveResult {
  const assumed = applyAssumptions(
    result,
    kernel.assumptionSet(options?.assumptions),
    kernel,
    equation,
    options?.tolerance ?? 1e-12
  );
  return presentConditions(assumed, options?.conditions, kernel);
}
