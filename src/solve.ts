import {withHelp} from './help/documentation.js';
import {solveEquationDoc} from './help/catalog.js';
import {defaultSolverStrategies, dispatch} from './solve/strategies.js';
import type {DefaultStrategyDependencies, SolverStrategy} from './solve/strategies.js';
import {canonicalOptions, presentResult} from './solve/conditions.js';
import type {BoundaryKernel} from './solve/conditions.js';
import {customFactory} from './custom-factory.js';
import {SolverContext} from './budget.js';
import {unsupportedResult, validateSolveOptions} from './solve-types.js';
import type {
  ParametricFamily,
  PartialResult,
  Solution,
  SolveDiagnostics,
  SolveOptions,
  SolveResult,
  SolveTraceStep
} from './solve-types.js';
import type {EqualityNode} from './types.js';

interface SolveDependencies extends DefaultStrategyDependencies {
  /** Registered solver strategies; defaults to the built-in strategies. */
  strategies?: readonly SolverStrategy[];
  symbolicKernel?: BoundaryKernel;
  equationSymbols(equation: EqualityNode): readonly string[];
  parseEquation(source: string): EqualityNode;
}

/** Identity used to deduplicate merged values (printed source text by default). */
export type MergeIdentity = (node: import('mathjs').MathNode) => string;

const printedIdentity: MergeIdentity = (node) => node.toString({parenthesis: 'all'});

function conditionKey(
  conditions: readonly import('./solve-types.js').Condition[],
  identity: MergeIdentity
): string {
  return [...conditions].map((condition) =>
    condition.kind + ':' + identity(condition.expression)
  ).sort().join('|');
}

function uniqueSolutions(
  results: readonly PartialResult[],
  identity: MergeIdentity
): readonly Solution[] {
  const values = new Map<string, Solution>();
  for (const result of results) {
    for (const solution of result.solutions) {
      const key = identity(solution.value) + '|' +
        conditionKey(solution.conditions, identity);
      if (!values.has(key)) {
        values.set(key, solution);
      }
    }
  }
  return Object.freeze([...values.values()]);
}

function uniqueFamilies(
  results: readonly PartialResult[],
  identity: MergeIdentity
): readonly ParametricFamily[] {
  const values = new Map<string, ParametricFamily>();
  for (const result of results) {
    for (const family of result.families ?? []) {
      const key = identity(family.value) + '|' +
        family.parameters.map((parameter) => parameter.name).join(',') + '|' +
        conditionKey(family.conditions, identity);
      if (!values.has(key)) {
        values.set(key, family);
      }
    }
  }
  return Object.freeze([...values.values()]);
}

function uniqueConditions(conditions: readonly import('./solve-types.js').Condition[], identity: MergeIdentity): import('./solve-types.js').Condition[] {
  return [...new Map(conditions.map((condition) =>
    [condition.kind + ':' + identity(condition.expression), condition] as const)).values()];
}

/**
 * Merges partial results, deduplicating solutions and families. The dispatcher
 * passes the canonical structural identity so equal values merge even when they
 * print differently; the default identity is the printed source text.
 */
export function mergePartialSolveResults(
  equation: EqualityNode,
  target: string,
  results: readonly PartialResult[],
  identity: MergeIdentity = printedIdentity
): PartialResult {
  if (results.length === 0) {
    throw new RangeError('At least one partial result is required');
  }
  if (results.length === 1) {
    return results[0]!;
  }
  const families = uniqueFamilies(results, identity);
  const scope = results.find((result) => result.scope)?.scope;
  const assumed = uniqueConditions(results.flatMap((result) => result.assumed ?? []), identity);
  const excluded = [...new Map(results.flatMap((result) => result.excluded ?? []).map((entry) =>
    [conditionKey(entry.conditions, identity), entry] as const)).values()];
  return Object.freeze({
    kind: 'partial',
    target,
    solutions: uniqueSolutions(results, identity),
    ...(families.length === 0 ? {} : {families}),
    remainder: equation,
    reason: results.some((result) => result.reason === 'numeric-search-incomplete')
      ? 'numeric-search-incomplete'
      : results[0]!.reason,
    ...(assumed.length === 0 ? {} : {assumed: Object.freeze(assumed)}),
    ...(excluded.length === 0 ? {} : {excluded: Object.freeze(excluded)}),
    ...(scope === undefined ? {} : {scope})
  });
}

export function solveEquation(
  dependencies: SolveDependencies,
  equationInput: EqualityNode | string,
  target: string,
  options?: SolveOptions
): SolveResult {
  validateSolveOptions(options);
  const steps: SolveTraceStep[] | null = options?.diagnostics ? [] : null;
  const trace = (step: SolveTraceStep): void => {
    steps?.push(Object.freeze(step));
  };
  const finish = (result: SolveResult): SolveResult => {
    if (!steps) {
      return result;
    }
    if (result.diagnostics) {
      steps.push(...result.diagnostics.steps);
    }
    const verified = result.kind === 'finite' || result.kind === 'partial'
      ? result.solutions
      : result.kind === 'parametric'
        ? result.families
        : [];
    for (const solution of verified) {
      trace({
        stage: 'verification',
        rule: 'candidate-verification',
        expression: target + ' = ' + solution.value.toString(),
        conditions: Object.freeze(solution.conditions.map((condition) =>
          condition.kind + ':' + condition.expression.toString()
        )),
        outcome: solution.verification.status
      });
    }
    trace({stage: 'result', rule: 'classification', outcome: result.kind});
    const diagnostics: SolveDiagnostics = Object.freeze({
      steps: Object.freeze([...steps])
    });
    return Object.freeze({...result, diagnostics}) as SolveResult;
  };
  if (typeof target !== 'string' || target.trim() !== target || target === '') {
    throw new TypeError('Target must be a nonempty, trimmed symbol name');
  }
  const equation = typeof equationInput === 'string'
    ? dependencies.parseEquation(equationInput)
    : equationInput;
  if (!equation?.isEqualityNode) {
    throw new TypeError('EqualityNode or equation string expected');
  }

  const symbols = dependencies.equationSymbols(equation);
  trace({
    stage: 'analysis',
    rule: 'free-symbols',
    expression: equation.toString(),
    outcome: symbols.join(',')
  });
  if (!symbols.includes(target)) {
    return finish(unsupportedResult(target, 'invalid-target'));
  }

  const context = new SolverContext(target, options);
  const limit = context.preflight(equation);
  if (limit) {
    return finish(limit);
  }
  const strategies = dependencies.strategies ?? defaultSolverStrategies(dependencies);
  const domain = options?.domain === 'complex' ? 'complex' : 'real';
  if (domain === 'complex' && !strategies.some((entry) => entry.domains.includes('complex'))) {
    // No installed solver handles the complex domain.
    return finish(unsupportedResult(target, 'unsupported-domain'));
  }
  // Strategies keep every condition; the dispatched result is presented once.
  const dispatched = dispatch(
    strategies,
    {equation, target, options: canonicalOptions(options)},
    domain,
    {
      trace: (rule, outcome) => trace({stage: 'dispatch', rule, outcome}),
      merge: (partials) => mergePartialSolveResults(
        equation,
        target,
        partials,
        dependencies.symbolicKernel
          ? (node) => dependencies.symbolicKernel!.canonicalKey(node)
          : undefined
      )
    }
  );
  return finish(dependencies.symbolicKernel
    ? presentResult(dispatched, equation, options, dependencies.symbolicKernel)
    : dispatched);
}

export const createSolveEquation = /* @__PURE__ */ withHelp(customFactory(
  'solveEquation',
  [
    'equationSymbols',
    'parseEquation',
    '?isolateEquation',
    '?trigonometricSolve',
    '?compoundTrigonometricSolve',
    '?polynomialSolve',
    '?numericSolve',
    'symbolicKernel'
  ],
  (rawDependencies) => {
    const base = rawDependencies as unknown as SolveDependencies;
    // Built once per instance: dispatch order is a registered, inspectable list.
    const dependencies: SolveDependencies = {...base, strategies: defaultSolverStrategies(base)};
    return (
      equation: EqualityNode | string,
      target: string,
      options?: SolveOptions
    ) => solveEquation(dependencies, equation, target, options);
  }
), solveEquationDoc);
