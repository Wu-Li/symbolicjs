import {withHelp} from '../help/documentation.js';
import {refineDoc} from '../help/catalog.js';
import {isFunctionNode, isOperatorNode, isParenthesisNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {conditionToPredicate, predicateToCondition} from './legacy-condition.js';
import {exactRationalValue} from './exact-rational.js';
import {exponentKind} from './odd-root.js';
import {normalizeRadicals} from './radicals.js';
import {predicateKey} from './predicate.js';
import type {SymbolicPredicate} from './predicate.js';
import type {AssumptionSet} from './assumptions.js';
import type {ExpressionResult, ExpressionStep} from './expression-result.js';
import {isAssumptionSet, parseAssumptions} from '../solve/assumptions.js';
import {isGenericCondition} from '../solve/conditions.js';
import type {Condition, ConditionsMode, SolveAssumption} from '../solve-types.js';
import {customFactory} from '../custom-factory.js';

export type RefineUnsupportedReason = 'complex-domain';
export type RefineResult = ExpressionResult<RefineUnsupportedReason>;

export interface RefineOptions {
  readonly assumptions?: readonly SolveAssumption[] | AssumptionSet;
  /** `conditional` (default) returns unproven side conditions; `strict` rewrites only when proven. */
  readonly mode?: 'conditional' | 'strict';
  readonly conditions?: ConditionsMode;
  readonly domain?: 'real' | 'complex';
  readonly diagnostics?: boolean;
  /** Also rewrite log(a*b) as log(a) + log(b) when a > 0 and b > 0. */
  readonly expandLogs?: boolean;
  readonly limits?: {readonly refineSteps?: number};
}

/** The symbolic services refine uses. */
export interface RefineHost {
  ask(predicate: SymbolicPredicate, options: object): {readonly truth: string};
  definedness(node: MathNode, options: object): {readonly truth: string; readonly requirements: readonly SymbolicPredicate[]};
  assumptions(entries?: Iterable<{predicate: SymbolicPredicate; truth: 'proven'}>): AssumptionSet;
  readonly predicates: import('./predicate.js').PredicateFactory;
  readonly nodes: {
    operator(op: string, fn: string, args: MathNode[]): MathNode;
    call(name: string, args: readonly MathNode[]): MathNode;
    constant(value: unknown): MathNode;
    parse(source: string): MathNode;
  };
  readonly algebra: unknown;
}

interface Rewrite {
  readonly value: MathNode;
  /** Exact side conditions under which the rewrite is an identity. */
  readonly side: readonly SymbolicPredicate[];
  /**
   * Whether unproven side conditions may be returned (conditional mode). Only
   * when they follow from the left side's own definedness: a rewrite never
   * narrows the domain, so log(x^2) -> 2*log(x) needs x > 0 to be proven.
   */
  readonly conditional: boolean;
}

interface Rule {
  readonly id: string;
  apply(node: MathNode, host: RefineHost, options: RefineOptions): Rewrite | null;
}

export const DEFAULT_REFINE_STEPS = 500;

function strip(node: MathNode): MathNode {
  let current = node;
  while (isParenthesisNode(current)) current = current.content;
  return current;
}

function call(node: MathNode, name: string, arity?: number): readonly MathNode[] | null {
  const current = strip(node);
  if (!isFunctionNode(current) || !isSymbolNode(current.fn) || current.fn.name !== name) return null;
  return arity === undefined || current.args.length === arity ? current.args : null;
}

function power(node: MathNode): readonly [MathNode, MathNode] | null {
  const current = strip(node);
  return isOperatorNode(current) && current.fn === 'pow' && current.args.length === 2
    ? [current.args[0]!, current.args[1]!]
    : null;
}

function integer(node: MathNode): bigint | null {
  const value = exactRationalValue(node);
  return value !== null && value.denominator === 1n ? value.numerator : null;
}

/** The product of two exponents, folded exactly when both are rational. */
function multiplied(left: MathNode, right: MathNode, host: RefineHost): MathNode {
  const a = exactRationalValue(left);
  const b = exactRationalValue(right);
  if (a !== null && b !== null) {
    const numerator = a.numerator * b.numerator;
    const denominator = a.denominator * b.denominator;
    return denominator === 1n
      ? host.nodes.constant(Number(numerator))
      : host.nodes.operator('/', 'divide', [host.nodes.constant(Number(numerator)), host.nodes.constant(Number(denominator))]);
  }
  return host.nodes.operator('*', 'multiply', [left, right]);
}

/**
 * The refine rule pack. Each rule is a trusted axiom: an identity that holds on
 * the real domain wherever its exact side condition and the left side's
 * definedness hold (both are carried into the result). Each has a positive and a
 * counterexample test, and a sampling property test checks agreement inside the
 * assumption region.
 */
export const REFINE_RULES: readonly Rule[] = Object.freeze([
  {
    // sqrt(u^2) = |u| for real u.
    id: 'refine.sqrt-square',
    apply(node, host) {
      const args = call(node, 'sqrt', 1) ?? (() => {
        const root = call(node, 'nthRoot', 2);
        return root && integer(root[1]!) === 2n ? [root[0]!] : null;
      })();
      const base = args && power(args[0]!);
      if (!base || integer(base[1]) !== 2n) return null;
      return {value: host.nodes.call('abs', [base[0]]), side: [host.predicates.real(base[0])], conditional: true};
    }
  },
  {
    // nthRoot(u^n, n) = u for odd n, |u| for even n, real u.
    id: 'refine.nth-root-power',
    apply(node, host) {
      const args = call(node, 'nthRoot', 2);
      const base = args && power(args[0]!);
      const n = args ? integer(args[1]!) : null;
      if (!args || !base || n === null || n < 2n || integer(base[1]) !== n) return null;
      return {
        value: n % 2n === 0n ? host.nodes.call('abs', [base[0]]) : base[0],
        side: [host.predicates.real(base[0])],
        conditional: true
      };
    }
  },
  {
    // |u| = u for u >= 0 and -u for u <= 0. Choosing a branch is never conditional.
    id: 'refine.abs-sign',
    apply(node, host, options) {
      const args = call(node, 'abs', 1);
      if (!args) return null;
      const argument = args[0]!;
      const real = host.predicates.real(argument);
      const ask = (predicate: SymbolicPredicate) => host.ask(predicate, contextOptions(options)).truth === 'proven';
      if (ask(host.predicates.nonnegative(argument))) return {value: argument, side: [real], conditional: false};
      if (ask(host.predicates.nonpositive(argument))) {
        return {value: host.nodes.operator('-', 'unaryMinus', [argument]), side: [real], conditional: false};
      }
      return null;
    }
  },
  {
    // exp(log(u)) = u for u > 0.
    id: 'refine.exp-log',
    apply(node, host) {
      const args = call(node, 'exp', 1);
      const inner = args && call(args[0]!, 'log', 1);
      return inner ? {value: inner[0]!, side: [host.predicates.positive(inner[0]!)], conditional: true} : null;
    }
  },
  {
    // log(exp(u)) = u for real u.
    id: 'refine.log-exp',
    apply(node, host) {
      const args = call(node, 'log', 1);
      const inner = args && call(args[0]!, 'exp', 1);
      return inner ? {value: inner[0]!, side: [host.predicates.real(inner[0]!)], conditional: true} : null;
    }
  },
  {
    // log(a*b*...) = log(a) + log(b) + ... for positive factors (opt-in).
    id: 'refine.log-product',
    apply(node, host, options) {
      if (!options.expandLogs) return null;
      const args = call(node, 'log', 1);
      const product = args && strip(args[0]!);
      if (!product || !isOperatorNode(product) || product.fn !== 'multiply' || product.args.length < 2) return null;
      return {
        value: host.nodes.operator('+', 'add', product.args.map((factor) => host.nodes.call('log', [factor]))),
        side: product.args.map((factor) => host.predicates.positive(factor)),
        conditional: false
      };
    }
  },
  {
    // log(a^n) = n*log(a) for a > 0 and real n.
    id: 'refine.log-power',
    apply(node, host) {
      const args = call(node, 'log', 1);
      const base = args && power(args[0]!);
      if (!base) return null;
      return {
        value: host.nodes.operator('*', 'multiply', [base[1], host.nodes.call('log', [base[0]])]),
        side: [host.predicates.positive(base[0]), host.predicates.real(base[1])],
        conditional: false
      };
    }
  },
  {
    // (a^b)^c = a^(b*c) for an integer literal c, or for a > 0.
    id: 'refine.power-power',
    apply(node, host) {
      const outer = power(node);
      const inner = outer && power(outer[0]);
      if (!outer || !inner) return null;
      const value = host.nodes.operator('^', 'pow', [inner[0], multiplied(inner[1], outer[1], host)]);
      const kinds = [inner[1], outer[1]].map((exponent) => exponentKind(exponent, host.nodes).kind);
      if (kinds.includes('ambiguous')) return null;
      // Integers and real odd roots compose for every base.
      // The product must still be read as a root: pow knows denominators only up to 1e7.
      const composes = integer(outer[1]) !== null ||
        kinds.includes('odd-root') && [inner[1], outer[1]].every((exponent, index) =>
          kinds[index] === 'odd-root' || integer(exponent) !== null) &&
        (integer(multiplied(inner[1], outer[1], host)) !== null ||
          exponentKind(multiplied(inner[1], outer[1], host), host.nodes).kind === 'odd-root');
      return composes
        ? {value, side: [], conditional: true}
        : {value, side: [host.predicates.positive(inner[0])], conditional: false};
    }
  },
  {
    // sqrt(a)*sqrt(b) = sqrt(a*b) for a >= 0 and b >= 0.
    id: 'refine.sqrt-product',
    apply(node, host) {
      const product = strip(node);
      if (!isOperatorNode(product) || product.fn !== 'multiply' || product.args.length !== 2) return null;
      const [left, right] = [call(product.args[0]!, 'sqrt', 1), call(product.args[1]!, 'sqrt', 1)];
      if (!left || !right) return null;
      return {
        value: host.nodes.call('sqrt', [host.nodes.operator('*', 'multiply', [left[0]!, right[0]!])]),
        side: [host.predicates.nonnegative(left[0]!), host.predicates.nonnegative(right[0]!)],
        conditional: true
      };
    }
  },
  {
    // u^1 = u (tidies power-power results).
    id: 'refine.unit-power',
    apply(node) {
      const base = power(node);
      return base && integer(base[1]) === 1n ? {value: base[0], side: [], conditional: true} : null;
    }
  }
]);

let activeAssumptions: AssumptionSet | undefined;
function contextOptions(options: RefineOptions): object {
  return {
    domain: 'real',
    mode: options.mode ?? 'conditional',
    ...(activeAssumptions ? {assumptions: activeAssumptions} : {})
  };
}

class RefineLimit extends Error {}

/** The caller's assumptions as an `AssumptionSet` (strings and conditions are parsed against the host). */
export function resolveAssumptions(
  input: readonly SolveAssumption[] | AssumptionSet | undefined,
  host: RefineHost
): AssumptionSet | undefined {
  return input === undefined
    ? undefined
    : isAssumptionSet(input)
      ? input
      : host.assumptions(parseAssumptions(input, {
        parse: (source) => host.nodes.parse(source),
        predicates: host.predicates,
        nodes: host.nodes,
        conditionToPredicate: (condition) => conditionToPredicate(host.predicates, condition)
      }).map((predicate) => ({predicate, truth: 'proven' as const})));
}

/**
 * Simplifies an expression under assumptions, real domain only, to a bounded
 * fixpoint. Returns the rewritten value and the conditions under which it equals
 * the input: unproven side conditions (conditional mode) and the definedness of
 * every rewritten subexpression, so a rewrite never widens the domain.
 */
export function refineExpression(
  expression: MathNode,
  options: RefineOptions,
  host: RefineHost
): RefineResult {
  if (options.domain === 'complex') {
    return Object.freeze({kind: 'unsupported', reason: 'complex-domain'});
  }
  const assumptions = resolveAssumptions(options.assumptions, host);
  const previous = activeAssumptions;
  activeAssumptions = assumptions;
  try {
    return refineWithin(expression, options, host);
  } finally {
    activeAssumptions = previous;
  }
}

function refineWithin(expression: MathNode, options: RefineOptions, host: RefineHost): RefineResult {
  const strict = options.mode === 'strict';
  const maximum = options.limits?.refineSteps ?? DEFAULT_REFINE_STEPS;
  const conditions = new Map<string, Condition>();
  const steps: ExpressionStep[] = [];
  let applied = 0;
  const ask = (predicate: SymbolicPredicate) => host.ask(predicate, contextOptions(options)).truth;

  const tryRule = (node: MathNode): MathNode | null => {
    for (const rule of REFINE_RULES) {
      const rewrite = rule.apply(node, host, options);
      if (!rewrite) continue;
      const pending: Condition[] = [];
      let usable = true;
      for (const side of rewrite.side) {
        const truth = ask(side);
        if (truth === 'proven') continue;
        const condition = predicateToCondition(side);
        if (truth === 'disproven' || strict || !rewrite.conditional || condition === null) {
          usable = false;
          break;
        }
        pending.push(condition);
      }
      if (!usable) continue;
      // The left side's definedness is carried, so the domain never widens.
      const defined = host.definedness(node, {...contextOptions(options), includeLeafDefinedness: false});
      if (defined.truth === 'disproven') continue;
      if (defined.truth !== 'proven') {
        const carried = defined.requirements.map((requirement) => predicateToCondition(requirement));
        if (carried.some((condition) => condition === null) || (strict && carried.length > 0)) continue;
        pending.push(...(carried as Condition[]));
      }
      applied += 1;
      if (applied > maximum) throw new RefineLimit();
      for (const condition of pending) {
        conditions.set(predicateKey(conditionToPredicate(host.predicates, condition)), condition);
      }
      if (options.diagnostics) steps.push(Object.freeze({rule: rule.id, before: node, after: rewrite.value}));
      return rewrite.value;
    }
    return null;
  };

  const pass = (node: MathNode): MathNode => {
    const rebuilt = node.map((child) => pass(child));
    return tryRule(rebuilt) ?? rebuilt;
  };

  // Exact numeric radicals and logarithms are reduced first (value-preserving).
  let current = normalizeRadicals(expression, host.nodes);
  try {
    for (;;) {
      const next = pass(current);
      if (next.equals(current)) break;
      current = next;
    }
  } catch (error) {
    if (error instanceof RefineLimit) return Object.freeze({kind: 'limit', limit: 'refine-steps'});
    throw error;
  }

  const all = [...conditions.values()];
  const generic = (options.conditions ?? 'generic') === 'generic';
  const kept = generic
    ? all.filter((condition) => !(condition.kind === 'nonzero' &&
      isGenericCondition(condition, {symbolic: {algebra: host.algebra}} as never)))
    : all;
  const assumed = all.filter((condition) => !kept.includes(condition));
  return Object.freeze({
    kind: 'expression',
    value: current,
    conditions: Object.freeze(kept),
    ...(assumed.length > 0 ? {assumed: Object.freeze(assumed)} : {}),
    ...(options.diagnostics ? {steps: Object.freeze(steps)} : {})
  });
}


/** `math.refine(expression, options?)`: simplification under assumptions. */
export const createRefine = /* @__PURE__ */ withHelp(customFactory(
  'refine',
  ['symbolic'],
  (dependencies) => {
    const symbolic = (dependencies as {symbolic: RefineHost}).symbolic;
    return (expression: MathNode | string, options: RefineOptions = {}): RefineResult => {
      const node = typeof expression === 'string' ? symbolic.nodes.parse(expression) : expression;
      if (!node?.isNode) {
        throw new TypeError('refine expects a MathJS node or expression string');
      }
      return refineExpression(node, options, symbolic);
    };
  }
), refineDoc);
