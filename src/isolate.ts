import {withHelp} from './help/documentation.js';
import {isolateEquationDoc} from './help/catalog.js';
import {isSymbolNode} from 'mathjs';
import type {MathJsInstance, MathNode} from 'mathjs';
import {SolverContext} from './budget.js';
import {predicateToCondition} from './core/legacy-condition.js';
import {printSafe} from './core/presentation.js';
import {normalizeRadicals} from './core/radicals.js';
import type {SymbolicPredicate} from './core/predicate.js';
import type {RewriteRule, RewriteSearchState, RewriteStep} from './core/rewrite.js';
import {
  DEGENERATE_EXCLUSION_RULES,
  createIsolationRules,
  isNumericZero,
  isolationParts,
  isolationState
} from './solve/isolation/rules.js';
import {customFactory} from './custom-factory.js';
import {classifySolutions, excludedZeroCase, presentResult} from './solve/conditions.js';
import type {SymbolicKernel} from './kernel.js';
import {
  DEFAULT_SOLVE_TOLERANCE,
  limitResult,
  unsupportedResult
} from './solve-types.js';
import type {
  Condition,
  ContradictionResult,
  ExcludedCase,
  FiniteSolutions,
  IdentityResult,
  LimitResult,
  PartialResult,
  Solution,
  SolveOptions,
  SolveResult,
  UnsupportedResult
} from './solve-types.js';
import type {EqualityNode} from './types.js';

interface IsolationDependencies {
  ConstantNode: MathJsInstance['ConstantNode'];
  FunctionNode: MathJsInstance['FunctionNode'];
  OperatorNode: MathJsInstance['OperatorNode'];
  SymbolNode: MathJsInstance['SymbolNode'];
  symbolicKernel: SymbolicKernel;
}

function targetOccurrences(node: MathNode, target: string): number {
  let count = 0;
  node.traverse((candidate) => {
    if (isSymbolNode(candidate) && candidate.name === target) {
      count += 1;
    }
  });
  return count;
}

function frozenConditions(conditions: readonly Condition[]): readonly Condition[] {
  return Object.freeze([...conditions]);
}

function identity(target: string, conditions: readonly Condition[] = []): IdentityResult {
  return Object.freeze({kind: 'identity', target, conditions: frozenConditions(conditions)});
}

function contradiction(
  target: string,
  conditions: readonly Condition[] = []
): ContradictionResult {
  return Object.freeze({kind: 'contradiction', target, conditions: frozenConditions(conditions)});
}

function isLimitResult(value: unknown): value is LimitResult {
  return Boolean(
    value &&
    typeof value === 'object' &&
    (value as Partial<LimitResult>).kind === 'limit'
  );
}

export class IsolationEngine {
  readonly #dependencies: IsolationDependencies;

  constructor(dependencies: IsolationDependencies) {
    this.#dependencies = dependencies;
  }

  /** Legacy conditions for one search step's requirements. */
  #conditions(requirements: readonly SymbolicPredicate[]): readonly Condition[] {
    return requirements
      .map((requirement) => predicateToCondition(requirement))
      .filter((condition): condition is Condition => condition !== null);
  }

  /**
   * The degenerate cases this path excludes and does not already rule out: the
   * c = 0 case of c*f = o, or the o = 0 case of l/f = o. A solution depending on
   * one does not cover that case, however strongly it verifies.
   */
  #excludedCases(trace: readonly RewriteStep[]): readonly ExcludedCase[] {
    const exclusions = trace
      .filter((step) => DEGENERATE_EXCLUSION_RULES.has(step.rule))
      .flatMap((step) => this.#conditions(step.requirements));
    if (exclusions.length === 0) {
      return [];
    }
    const kernel = this.#dependencies.symbolicKernel;
    const normalized = kernel.normalizeConditions(exclusions);
    const remaining = normalized.contradictory ? exclusions : normalized.conditions;
    return remaining
      .filter((condition) => condition.kind === 'nonzero')
      .map((condition) => excludedZeroCase(kernel, condition.expression));
  }

  #terminal(
    equation: EqualityNode,
    target: string,
    state: RewriteSearchState,
    context: SolverContext,
    tolerance: number
  ): {readonly solution: Solution; readonly excluded: readonly ExcludedCase[]} | LimitResult | null {
    const candidateLimit = context.consume('candidates');
    if (candidateLimit) {
      return candidateLimit;
    }
    const kernel = this.#dependencies.symbolicKernel;
    let candidate = kernel.simplify(isolationParts(state.node)!.other);
    if (isNumericZero(candidate)) {
      candidate = new this.#dependencies.ConstantNode(0);
    }
    // Exact radicals are presented before verification and deduplication, so the
    // verified value is the reported one and sqrt(12) and 2*sqrt(3) merge.
    candidate = printSafe(normalizeRadicals(candidate, kernel.symbolic.nodes), kernel.symbolic.nodes);
    const normalized = kernel.normalizeConditions([
      ...this.#conditions(state.requirements),
      ...kernel.conditionsForDefinedness(kernel.substitute(equation.lhs, target, candidate)),
      ...kernel.conditionsForDefinedness(kernel.substitute(equation.rhs, target, candidate))
    ]);
    if (normalized.contradictory) {
      return null;
    }
    const verification = kernel.verify(equation, target, candidate, normalized.conditions, tolerance);
    if (verification.status === 'rejected') {
      return null;
    }
    return {
      solution: Object.freeze({
        value: candidate,
        conditions: normalized.conditions,
        exact: true,
        verification
      }),
      excluded: this.#excludedCases(state.trace)
    };
  }

  solve(
    equation: EqualityNode,
    target: string,
    options?: SolveOptions
  ): SolveResult {
    const context = new SolverContext(target, options);
    const preflight = context.preflight(equation);
    if (preflight) {
      return preflight;
    }
    const kernel = this.#dependencies.symbolicKernel;
    const lhs = kernel.simplify(equation.lhs);
    const rhs = kernel.simplify(equation.rhs);
    const lhsOccurrences = targetOccurrences(lhs, target);
    const rhsOccurrences = targetOccurrences(rhs, target);
    if (lhsOccurrences + rhsOccurrences === 0) {
      const verification = kernel.verify(
        equation,
        target,
        new this.#dependencies.ConstantNode(0)
      );
      return verification.status === 'proven'
        ? identity(target)
        : contradiction(target);
    }
    // Strategy applicability: single-occurrence isolation needs exactly one target.
    if (lhsOccurrences + rhsOccurrences !== 1) {
      return unsupportedResult(target, 'no-rule');
    }

    const symbolic = kernel.symbolic;
    const start = lhsOccurrences === 1
      ? isolationState(symbolic.nodes, lhs, rhs)
      : isolationState(symbolic.nodes, rhs, lhs);
    const tolerance = options?.tolerance ?? DEFAULT_SOLVE_TOLERANCE;
    // Legacy solver budgets are charged at the same points as the former
    // queue-based engine: one recursion-depth unit per state, one rewrite-step
    // (or total-work) unit per expansion, and two branch units per branching rule.
    const search = symbolic.rewrite.search<LimitResult>(start, symbolic.operation({
      domain: 'real',
      mode: 'conditional'
    }), {
      rules: this.#rules(target),
      terminal: (node) => {
        const parts = isolationParts(node);
        return Boolean(parts && isSymbolNode(parts.expression) && parts.expression.name === target);
      },
      charge: (event, amount) => {
        if (event === 'state') return context.consume('recursion-depth') ?? undefined;
        if (event === 'expand') {
          return context.consume('rewrite-steps') ?? context.consume('total-work') ?? undefined;
        }
        return context.consume('branches', amount) ?? undefined;
      }
    });
    if (search.stopped) {
      return search.stopped;
    }
    if (search.limit) {
      // The engine's own step/state/frontier bounds sit above the solver budgets;
      // reaching one is reported as the solver's rewrite budget.
      return limitResult(target, 'rewrite-steps');
    }

    const solutions: Solution[] = [];
    const excluded = new Map<string, ExcludedCase>();
    for (const state of search.terminals) {
      const terminal = this.#terminal(equation, target, state, context, tolerance);
      if (isLimitResult(terminal)) {
        return terminal;
      }
      if (terminal) {
        solutions.push(terminal.solution);
        for (const entry of terminal.excluded) {
          excluded.set(entry.conditions.map((condition) =>
            condition.kind + ':' + kernel.canonicalKey(condition.expression)).join('&'), entry);
        }
      }
    }
    const unsupported = search.stuck.length > 0;

    const unique = new Map<string, Solution>();
    for (const solution of solutions) {
      unique.set(kernel.canonicalKey(solution.value), solution);
    }
    const ordered = Object.freeze([...unique.values()].sort((left, right) =>
      kernel.canonicalKey(left.value).localeCompare(kernel.canonicalKey(right.value))
    ));
    if (ordered.length === 0) {
      return unsupported
        ? unsupportedResult(target, 'unsupported-function')
        : contradiction(target);
    }
    return classifySolutions({
      target,
      equation,
      solutions: ordered,
      excluded: [...excluded.values()],
      unsupported
    });
  }

  readonly #ruleCache = new Map<string, readonly RewriteRule[]>();

  #rules(target: string): readonly RewriteRule[] {
    let rules = this.#ruleCache.get(target);
    if (!rules) {
      rules = createIsolationRules(target, this.#dependencies.symbolicKernel.symbolic.predicates);
      if (this.#ruleCache.size > 64) this.#ruleCache.clear();
      this.#ruleCache.set(target, rules);
    }
    return rules;
  }
}

export const createIsolateEquation = /* @__PURE__ */ withHelp(customFactory(
  'isolateEquation',
  [
    'ConstantNode',
    'FunctionNode',
    'OperatorNode',
    'SymbolNode',
    'symbolicKernel'
  ],
  (rawDependencies) => {
    const engine = new IsolationEngine(
      rawDependencies as unknown as IsolationDependencies
    );
    return (
      equation: EqualityNode,
      target: string,
      options?: SolveOptions
    ) => presentResult(
      engine.solve(equation, target, options),
      equation,
      options,
      (rawDependencies as unknown as IsolationDependencies).symbolicKernel
    );
  }
), isolateEquationDoc);
