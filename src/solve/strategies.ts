import {unsupportedResult} from '../solve-types.js';
import type {
  PartialResult,
  SolveOptions,
  SolveResult,
  UnsupportedReason
} from '../solve-types.js';
import type {EqualityNode} from '../types.js';

export type SolverDomain = 'real' | 'complex';

/** What a strategy's partial result does to dispatch. */
export type PartialPolicy =
  /** Return the partial result as is (the strategy owns its whole problem). */
  | 'terminal'
  /** Keep it for merging and continue with later strategies. */
  | 'collect'
  /** Keep it and return the merge of every partial collected so far. */
  | 'merge';

export interface SolverInput {
  readonly equation: EqualityNode;
  readonly target: string;
  readonly options: SolveOptions | undefined;
}

/** Read-only dispatch state visible to strategy policies. */
export interface DispatchState {
  readonly partials: readonly PartialResult[];
  /** Results of the strategies already run in this dispatch, by id. */
  readonly results: ReadonlyMap<string, SolveResult>;
  /** Unsupported reasons of strategies that declined. */
  readonly declined: ReadonlyMap<string, UnsupportedReason>;
}

/**
 * One registered equation-solving strategy. Dispatch runs applicable strategies in
 * priority order: a declined result passes to the next strategy, a partial result
 * follows the strategy's partial policy, and any other result ends dispatch.
 */
export interface SolverStrategy {
  readonly id: string;
  /** Lower runs first. Exact strategies precede approximate ones. */
  readonly priority: number;
  readonly domains: readonly SolverDomain[];
  /** Approximate strategies (numeric search) never outrank exact ones. */
  readonly approximate: boolean;
  /** The completeness the strategy can claim for its own results. */
  readonly completeness: 'complete' | 'partial-or-complete' | 'in-interval';
  readonly partialPolicy: PartialPolicy;
  /** A contradiction after earlier partial results is not terminal. */
  readonly contradictionDefersToPartials: boolean;
  applies(input: SolverInput, state: DispatchState): boolean;
  solve(input: SolverInput): SolveResult;
  /** Whether this result means "not mine": dispatch continues with the next strategy. */
  declines(result: SolveResult, input: SolverInput, state: DispatchState): boolean;
  /** Diagnostic rule id for a result (defaults to the strategy id). */
  traceRule?(result: SolveResult): string;
  /** Adjusts a terminal result using what earlier strategies reported. */
  finalize?(result: SolveResult, state: DispatchState): SolveResult;
}

function declinedWith(
  result: SolveResult,
  reasons: readonly UnsupportedReason[]
): boolean {
  return result.kind === 'unsupported' && reasons.includes(result.reason);
}

type Solver = (equation: EqualityNode, target: string, options?: SolveOptions) => SolveResult;

/**
 * The installed solvers. Each is optional: a solver that is not installed in the
 * MathJS instance contributes no strategy, and dispatch runs the others unchanged.
 */
export interface DefaultStrategyDependencies {
  readonly isolateEquation?: Solver | undefined;
  readonly trigonometricSolve?: Solver | undefined;
  readonly compoundTrigonometricSolve?: Solver | undefined;
  readonly polynomialSolve?: Solver | undefined;
  readonly numericSolve?: Solver | undefined;
}

/**
 * The current solvers as registered strategies, reproducing the former hard-coded
 * precedence exactly: exact before approximate, complete before partial, and the
 * numeric fallback only when explicitly requested. Strategies whose solver is not
 * installed are omitted.
 */
export function defaultSolverStrategies(
  dependencies: DefaultStrategyDependencies
): readonly SolverStrategy[] {
  const run = (solver: keyof DefaultStrategyDependencies) =>
    (input: SolverInput) => dependencies[solver]!(input.equation, input.target, input.options);
  const solverOf: Readonly<Record<string, keyof DefaultStrategyDependencies>> = {
    'complex-polynomial': 'polynomialSolve',
    'single-occurrence-isolation': 'isolateEquation',
    trigonometric: 'trigonometricSolve',
    'compound-trigonometric': 'compoundTrigonometricSolve',
    'rational-polynomial': 'polynomialSolve',
    'bounded-numeric-search': 'numericSolve'
  };
  const trigReasons: readonly UnsupportedReason[] = ['no-rule', 'unsupported-trig-form'];

  const strategies: SolverStrategy[] = [
    {
      id: 'complex-polynomial',
      priority: 0,
      domains: ['complex'],
      approximate: false,
      completeness: 'partial-or-complete',
      partialPolicy: 'terminal',
      contradictionDefersToPartials: false,
      applies: () => true,
      solve: run('polynomialSolve'),
      declines: () => false,
      finalize: (result) => declinedWith(result, ['no-rule'])
        ? unsupportedResult((result as {target: string}).target, 'unsupported-domain')
        : result
    },
    {
      id: 'single-occurrence-isolation',
      priority: 10,
      domains: ['real'],
      approximate: false,
      completeness: 'partial-or-complete',
      partialPolicy: 'terminal',
      contradictionDefersToPartials: false,
      applies: () => true,
      solve: run('isolateEquation'),
      declines: (result, input) => result.kind === 'unsupported' && (
        result.reason === 'no-rule' ||
        result.reason === 'unsupported-function' ||
        Boolean(input.options?.numericFallback)
      )
    },
    {
      id: 'trigonometric',
      priority: 20,
      domains: ['real'],
      approximate: false,
      completeness: 'partial-or-complete',
      partialPolicy: 'collect',
      contradictionDefersToPartials: true,
      applies: () => true,
      solve: run('trigonometricSolve'),
      declines: (result) => declinedWith(result, trigReasons)
    },
    {
      id: 'compound-trigonometric',
      priority: 30,
      domains: ['real'],
      approximate: false,
      completeness: 'partial-or-complete',
      partialPolicy: 'collect',
      contradictionDefersToPartials: true,
      applies: () => true,
      solve: run('compoundTrigonometricSolve'),
      declines: (result) => declinedWith(result, trigReasons)
    },
    {
      id: 'rational-polynomial',
      priority: 40,
      domains: ['real'],
      approximate: false,
      completeness: 'partial-or-complete',
      partialPolicy: 'merge',
      contradictionDefersToPartials: true,
      applies: () => true,
      solve: run('polynomialSolve'),
      // Unsupported only passes on when earlier partials will be merged or the
      // caller asked for the numeric fallback; otherwise it is the final answer.
      declines: (result, input, state) => result.kind === 'unsupported' &&
        (state.partials.length > 0 || Boolean(input.options?.numericFallback)),
      traceRule: (result) => {
        if ((result.kind !== 'finite' && result.kind !== 'partial') ||
          !result.solutions.some((solution) => !solution.exact)) {
          return 'rational-polynomial';
        }
        if (result.solutions.some((solution) => solution.verification.evidence?.method === 'residual')) {
          return 'numeric-polynomial';
        }
        return result.solutions.some((solution) => {
          const certificate = solution.certificate?.kind === 'factorization'
            ? solution.certificate.inner
            : solution.certificate;
          return certificate?.kind === 'quartic';
        })
          ? 'numeric-quartic'
          : 'numeric-cubic';
      },
      // An unsupported polynomial answer is reported as a trig form when a trig
      // strategy recognized the shape but could not solve it.
      finalize: (result, state) => declinedWith(result, ['no-rule']) &&
        (state.declined.get('compound-trigonometric') === 'unsupported-trig-form' ||
          state.declined.get('trigonometric') === 'unsupported-trig-form')
        ? unsupportedResult((result as {target: string}).target, 'unsupported-trig-form')
        : result
    },
    {
      id: 'bounded-numeric-search',
      priority: 100,
      domains: ['real'],
      approximate: true,
      completeness: 'in-interval',
      partialPolicy: 'terminal',
      contradictionDefersToPartials: false,
      // Reached only when every exact strategy declined, so an installed
      // polynomial strategy has already reported unsupported.
      applies: (input, state) => Boolean(input.options?.numericFallback) &&
        state.partials.length === 0,
      solve: run('numericSolve'),
      declines: () => false
    }
  ];
  return Object.freeze(strategies.filter((entry) => dependencies[solverOf[entry.id]!] !== undefined).sort((left, right) =>
    Number(left.approximate) - Number(right.approximate) || left.priority - right.priority
  ));
}

export interface DispatchHooks {
  trace(rule: string, outcome: string): void;
  merge(partials: readonly PartialResult[]): PartialResult;
}

/** Runs registered strategies for one domain in order and applies their policies. */
export function dispatch(
  strategies: readonly SolverStrategy[],
  input: SolverInput,
  domain: SolverDomain,
  hooks: DispatchHooks
): SolveResult {
  const partials: PartialResult[] = [];
  const results = new Map<string, SolveResult>();
  const declined = new Map<string, UnsupportedReason>();
  const state: DispatchState = {partials, results, declined};
  const merged = () => {
    hooks.trace('merge-partial-results', String(partials.length));
    return hooks.merge(partials);
  };
  let last: SolveResult | undefined;

  for (const strategy of strategies) {
    if (!strategy.domains.includes(domain) || !strategy.applies(input, state)) {
      continue;
    }
    const result = strategy.solve(input);
    results.set(strategy.id, result);
    last = result;
    hooks.trace(strategy.traceRule?.(result) ?? strategy.id, result.kind);
    if (strategy.declines(result, input, state)) {
      if (result.kind === 'unsupported') declined.set(strategy.id, result.reason);
      continue;
    }
    if (result.kind === 'partial' && strategy.partialPolicy !== 'terminal') {
      partials.push(result);
      if (strategy.partialPolicy === 'merge') return merged();
      continue;
    }
    if (result.kind === 'contradiction' && strategy.contradictionDefersToPartials && partials.length > 0) {
      continue;
    }
    return strategy.finalize?.(result, state) ?? result;
  }
  if (partials.length > 0) {
    return merged();
  }
  return last ?? unsupportedResult(input.target, 'no-rule');
}
