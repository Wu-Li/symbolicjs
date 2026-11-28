import type {MathNode} from 'mathjs';
import type {OperationContextOptions} from './operation-context.js';
import type {MatchBindings, Pattern} from './pattern.js';
import type {SymbolicPredicate} from './predicate.js';
import type {NodeBuilder} from './node-builder.js';

export type RewriteCostDirection = 'decrease' | 'nonincrease' | 'any';

export interface RewriteBuildContext {
  readonly nodes: NodeBuilder;
  readonly bindings: MatchBindings;
}

export interface RewriteRule {
  readonly id: string;
  readonly description: string;
  readonly pattern: Pattern;
  readonly replace: (context: RewriteBuildContext) => MathNode;
  /** Side condition beyond the pattern's guards; the rule declines when false. */
  readonly condition?: (context: RewriteBuildContext) => boolean;
  /**
   * Obligations this transformation introduces (for example, dividing both sides
   * by a captured coefficient requires it to be nonzero). They are returned with
   * the result and recorded on the step, never discarded.
   */
  readonly requirements?: (context: RewriteBuildContext) => readonly SymbolicPredicate[];
  readonly domain?: string;
  readonly profile?: string;
  readonly costDirection: RewriteCostDirection;
  readonly provenance?: Readonly<Record<string, string>>;
}

export interface RewriteStep {
  readonly rule: string;
  readonly before: string;
  readonly after: string;
  readonly requirements: readonly SymbolicPredicate[];
}

export interface TransformResult {
  readonly node: MathNode;
  readonly changed: boolean;
  readonly requirements: readonly SymbolicPredicate[];
  readonly trace: readonly RewriteStep[];
  readonly limit?: RewriteLimit;
}

export interface RewriteLimit {
  readonly kind: 'limit';
  readonly limit:
    | 'rewriteSteps'
    | 'rewriteBranches'
    | 'rewriteStates'
    | 'rewriteFrontier'
    | 'rewriteNodeGrowth';
  readonly used: number;
  readonly maximum: number;
}

export interface RewriteOptions extends OperationContextOptions {
  readonly maximumSteps?: number;
  readonly maximumBranches?: number;
  readonly maximumStates?: number;
  readonly maximumFrontier?: number;
  readonly maximumNodeGrowth?: number;
}

/** One state reached by a bounded rewrite search. */
export interface RewriteSearchState {
  readonly node: MathNode;
  readonly requirements: readonly SymbolicPredicate[];
  readonly trace: readonly RewriteStep[];
}

/** A budget event raised by search, in the order the search performs them. */
export type RewriteSearchEvent = 'state' | 'expand' | 'branch';

export interface RewriteSearchOptions<Stop> extends RewriteOptions {
  /** Rules tried at the root of every state; every applicable rule yields a successor. */
  readonly rules: readonly RewriteRule[];
  /** States that are accepted as results and not expanded further. */
  readonly terminal: (node: MathNode) => boolean;
  /**
   * Caller budget hook. Called with 'state' when a state is dequeued, 'expand'
   * before rules are tried on a non-terminal state, and 'branch' with the number
   * of successors when a state branches. Returning a value stops the search and
   * reports that value as `stopped`.
   */
  readonly charge?: (event: RewriteSearchEvent, amount: number) => Stop | undefined;
}

export interface RewriteSearchResult<Stop> {
  readonly terminals: readonly RewriteSearchState[];
  /** Non-terminal states to which no rule applies. */
  readonly stuck: readonly RewriteSearchState[];
  readonly stopped?: Stop;
  readonly limit?: RewriteLimit;
}

export type RewriteStrategy =
  | {readonly kind: 'rule'; readonly rule: RewriteRule}
  | {readonly kind: 'top-down'; readonly strategy: RewriteStrategy}
  | {readonly kind: 'bottom-up'; readonly strategy: RewriteStrategy}
  | {readonly kind: 'choice'; readonly strategies: readonly RewriteStrategy[]}
  | {readonly kind: 'sequence'; readonly strategies: readonly RewriteStrategy[]}
  | {readonly kind: 'repeat'; readonly strategy: RewriteStrategy}
  | {readonly kind: 'best-of'; readonly strategies: readonly RewriteStrategy[]}
  | {readonly kind: 'best-first'; readonly strategies: readonly RewriteStrategy[]}
  | {readonly kind: 'branch'; readonly strategies: readonly RewriteStrategy[]};

function nonempty(value: string, label: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new TypeError(`${label} must be nonempty`);
  }
  return value;
}

export function rewriteRule(rule: Omit<RewriteRule, 'costDirection'> & {
  readonly costDirection?: RewriteCostDirection;
}): RewriteRule {
  nonempty(rule.id, 'Rewrite rule id');
  nonempty(rule.description, 'Rewrite rule description');
  if (typeof rule.replace !== 'function') {
    throw new TypeError('Rewrite replacement builder must be a function');
  }
  if (rule.condition !== undefined && typeof rule.condition !== 'function') {
    throw new TypeError('Rewrite rule condition must be a function');
  }
  if (rule.requirements !== undefined && typeof rule.requirements !== 'function') {
    throw new TypeError('Rewrite rule requirements builder must be a function');
  }
  return Object.freeze({...rule, costDirection: rule.costDirection ?? 'any'});
}

function strategies(kind: 'choice' | 'sequence' | 'best-of' | 'best-first' | 'branch', values: readonly RewriteStrategy[]): RewriteStrategy {
  if (!Array.isArray(values) || values.length === 0) {
    throw new TypeError(`${kind} strategy requires at least one child strategy`);
  }
  return Object.freeze({kind, strategies: Object.freeze([...values])}) as RewriteStrategy;
}

export const strategy = Object.freeze({
  rule(rule: RewriteRule): RewriteStrategy {
    return Object.freeze({kind: 'rule', rule});
  },
  topDown(value: RewriteStrategy): RewriteStrategy {
    return Object.freeze({kind: 'top-down', strategy: value});
  },
  bottomUp(value: RewriteStrategy): RewriteStrategy {
    return Object.freeze({kind: 'bottom-up', strategy: value});
  },
  choice(...values: readonly RewriteStrategy[]): RewriteStrategy {
    return strategies('choice', values);
  },
  sequence(...values: readonly RewriteStrategy[]): RewriteStrategy {
    return strategies('sequence', values);
  },
  repeat(value: RewriteStrategy): RewriteStrategy {
    return Object.freeze({kind: 'repeat', strategy: value});
  },
  bestOf(...values: readonly RewriteStrategy[]): RewriteStrategy {
    return strategies('best-of', values);
  },
  bestFirst(...values: readonly RewriteStrategy[]): RewriteStrategy {
    return strategies('best-first', values);
  },
  branch(...values: readonly RewriteStrategy[]): RewriteStrategy {
    return strategies('branch', values);
  }
});
