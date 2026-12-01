import type {MathNode} from 'mathjs';
import type {Condition, ExcludedCase, LimitKind} from '../solve-types.js';

/** Budgets an expression operation can exhaust: the solver limits plus its own. */
export type ExpressionLimitKind =
  | LimitKind
  | 'refine-steps'
  | 'differentiate-steps'
  | 'factor-primes'
  | 'factor-combinations'
  | 'hensel-steps'
  | 'algebra-nodes'
  | 'algebra-depth'
  | 'algebra-degree'
  | 'algebra-monomials'
  | 'algebra-convolutions'
  | 'algebra-rebuild-nodes'
  | 'algebra-variables';

/** One applied rewrite, recorded when diagnostics are requested. */
export interface ExpressionStep {
  readonly rule: string;
  readonly before: MathNode;
  readonly after: MathNode;
}

/**
 * The shared result of expression-valued operations (`refine`, and later the
 * algebra, calculus and series operations). `value` equals the input wherever
 * every condition holds. In generic mode, generic nonzero conditions move to
 * `assumed`; `excluded` is present only in `'all'` mode.
 */
export type ExpressionResult<R extends string> =
  | {
    readonly kind: 'expression';
    readonly value: MathNode;
    readonly conditions: readonly Condition[];
    readonly assumed?: readonly Condition[];
    readonly excluded?: readonly ExcludedCase[];
    readonly steps?: readonly ExpressionStep[];
  }
  | {readonly kind: 'unsupported'; readonly reason: R}
  | {readonly kind: 'limit'; readonly limit: ExpressionLimitKind};
