import {isFunctionNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {nodeSymbols} from '../../analysis.js';
import {inverseExp, inverseLog, inverseSqrt} from '../../core/isolation-inverses.js';
import {exactRationalValue} from '../../core/exact-rational.js';
import {exponentKind} from '../../core/odd-root.js';
import {pattern} from '../../core/pattern.js';
import type {Pattern} from '../../core/pattern.js';
import type {PredicateFactory} from '../../core/predicate.js';
import {rewriteRule} from '../../core/rewrite.js';
import type {RewriteBuildContext, RewriteRule} from '../../core/rewrite.js';
import type {NodeBuilder} from '../../core/node-builder.js';

/**
 * Transient isolation state: `__symbolicjs_isolate(expression, other)` stands for
 * the equation `expression = other`, where `expression` holds the only occurrence
 * of the target. It is never returned to callers.
 */
export const ISOLATION_STATE = '__symbolicjs_isolate';

/**
 * Rules whose inverse step excludes a degenerate case in which the original
 * equation may still have solutions (c*f = o with c = 0; l/f = o with o = 0).
 * A solution that still depends on one of these requirements cannot make the
 * result complete.
 */
export const DEGENERATE_EXCLUSION_RULES: ReadonlySet<string> = new Set([
  'isolate.multiply',
  'isolate.divide-denominator'
]);

/** Rules that produce two branches for the same state. */
export const BRANCHING_RULE_PAIRS: ReadonlySet<string> = new Set([
  'isolate.even-power.positive',
  'isolate.even-power.negative',
  'isolate.abs.positive',
  'isolate.abs.negative'
]);

export function isolationState(nodes: NodeBuilder, expression: MathNode, other: MathNode): MathNode {
  return nodes.call(ISOLATION_STATE, [expression, other]);
}

export function isolationParts(node: MathNode): {expression: MathNode; other: MathNode} | null {
  return isFunctionNode(node) && isSymbolNode(node.fn) && node.fn.name === ISOLATION_STATE &&
    node.args.length === 2
    ? {expression: node.args[0]!, other: node.args[1]!}
    : null;
}

function numericValue(node: MathNode): number | null {
  if (nodeSymbols(node).length > 0) return null;
  const exact = exactRationalValue(node);
  // A part beyond binary64 would read a tiny number as zero: evaluate the node instead.
  if (exact !== null && Number.isFinite(Number(exact.numerator)) && Number.isFinite(Number(exact.denominator))) {
    return Number(exact.numerator) / Number(exact.denominator);
  }
  try {
    const value: unknown = node.compile().evaluate();
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

/** The legacy isolation contract for the exponent of a target-dependent base. */
type PowerInverse =
  | {readonly kind: 'square'}
  | {readonly kind: 'reciprocal-root'; readonly degree: number}
  | {readonly kind: 'integer'; readonly exponent: number};

function powerInverse(exponentNode: MathNode): PowerInverse | null {
  const exponent = numericValue(exponentNode);
  if (exponent === null || exponent === 0) return null;
  if (exponent === 0.5) return {kind: 'square'};
  const reciprocal = 1 / exponent;
  const degree = Math.round(reciprocal);
  if (exponent > 0 && Math.abs(reciprocal - degree) < 1e-12 && degree > 1) {
    return {kind: 'reciprocal-root', degree};
  }
  return Number.isInteger(exponent) ? {kind: 'integer', exponent} : null;
}

/**
 * The single-occurrence isolation rule pack. Each currently supported inverse
 * operation is one named rule over the isolation state, guarded by target
 * dependency rather than occurrence counting, and each records the conditions its
 * inverse step needs as requirements.
 */
export function createIsolationRules(
  target: string,
  predicates: PredicateFactory
): readonly RewriteRule[] {
  const dependent = (name: string): Pattern => pattern.capture(name, {kind: 'depends-on', symbols: [target]});
  const free = (name: string): Pattern => pattern.capture(name, {kind: 'free-of', symbols: [target]});
  const other = pattern.capture('o');
  const state = (expression: Pattern): Pattern => pattern.function(ISOLATION_STATE, [expression, other]);
  const capture = (context: RewriteBuildContext, name: string): MathNode => context.bindings.captures[name]!;
  const next = (context: RewriteBuildContext, expression: MathNode, value: MathNode): MathNode =>
    isolationState(context.nodes, expression, value);
  const op = (context: RewriteBuildContext, symbol: string, fn: string, args: readonly MathNode[]) =>
    context.nodes.operator(symbol, fn, args);
  const minus = (context: RewriteBuildContext, node: MathNode) => op(context, '-', 'unaryMinus', [node]);
  const one = (context: RewriteBuildContext) => context.nodes.constant(1);

  const evenRoot = (context: RewriteBuildContext) => {
    const inverse = powerInverse(capture(context, 'n')) as {kind: 'integer'; exponent: number};
    const value = capture(context, 'o');
    const source = inverse.exponent < 0 ? op(context, '/', 'divide', [one(context), value]) : value;
    return {
      root: context.nodes.call('nthRoot', [source, context.nodes.constant(Math.abs(inverse.exponent))]),
      source
    };
  };
  const integerPower = (context: RewriteBuildContext, parity: 'even' | 'odd') => {
    const inverse = powerInverse(capture(context, 'n'));
    return inverse?.kind === 'integer' &&
      (Math.abs(inverse.exponent) % 2 === 0) === (parity === 'even');
  };
  const integerPowerRequirements = (context: RewriteBuildContext, even: boolean) => {
    const inverse = powerInverse(capture(context, 'n')) as {kind: 'integer'; exponent: number};
    const value = capture(context, 'o');
    return [
      ...(inverse.exponent < 0 ? [predicates.nonzero(value)] : []),
      ...(even ? [predicates.nonnegative(evenRoot(context).source)] : [])
    ];
  };
  const oddRoot = (context: RewriteBuildContext) => {
    const kind = exponentKind(capture(context, 'n'), context.nodes);
    return kind.kind === 'odd-root' ? kind : null;
  };
  const plainExponent = (context: RewriteBuildContext) => exponentKind(capture(context, 'n'), context.nodes).kind === 'other';
  const power = (context: RewriteBuildContext, base: MathNode, exponent: bigint) =>
    op(context, '^', 'pow', [base, context.nodes.constant(Number(exponent))]);
  /** The instance takes the real cube root of a negative number. */
  const realOddRoots = (context: RewriteBuildContext) => exponentKind(op(context, '/', 'divide',
    [context.nodes.constant(1), context.nodes.constant(3)]), context.nodes).kind === 'odd-root';
  /** A closed right side whose power leaves binary64 would be rejected as no solution. */
  const representable = (context: RewriteBuildContext, exponent: bigint) => {
    let value: number;
    try {
      value = Number(capture(context, 'o').compile().evaluate());
    } catch {
      return true; // symbolic
    }
    if (Number.isNaN(value)) return true;
    const raised = Math.abs(value) ** Number(exponent);
    // A subnormal has lost its digits, and its reciprocal can overflow.
    return Number.isFinite(raised) && (value === 0 || raised >= 2 ** -1022);
  };
  const rootIndex = (context: RewriteBuildContext) => {
    const value = exactRationalValue(capture(context, 'n'));
    return value !== null && value.denominator === 1n && value.numerator > 0n ? value.numerator : null;
  };

  const logBase = (context: RewriteBuildContext, base: MathNode) => [
    predicates.positive(base),
    predicates.nonzero(op(context, '-', 'subtract', [base, one(context)]))
  ];

  return Object.freeze([
    rewriteRule({
      id: 'isolate.unary-plus',
      description: '+f = o  =>  f = o',
      pattern: state(pattern.operator('+', [dependent('f')])),
      replace: (context) => next(context, capture(context, 'f'), capture(context, 'o'))
    }),
    rewriteRule({
      id: 'isolate.unary-minus',
      description: '-f = o  =>  f = -o',
      pattern: state(pattern.operator('-', [dependent('f')])),
      replace: (context) => next(context, capture(context, 'f'), minus(context, capture(context, 'o')))
    }),
    rewriteRule({
      id: 'isolate.add',
      description: 'f + c = o  =>  f = o - c',
      pattern: state(pattern.operator('+', [dependent('f'), free('c')], {commutative: true})),
      replace: (context) => next(context, capture(context, 'f'),
        op(context, '-', 'subtract', [capture(context, 'o'), capture(context, 'c')]))
    }),
    rewriteRule({
      id: 'isolate.subtract-minuend',
      description: 'f - c = o  =>  f = o + c',
      pattern: state(pattern.operator('-', [dependent('f'), free('c')])),
      replace: (context) => next(context, capture(context, 'f'),
        op(context, '+', 'add', [capture(context, 'o'), capture(context, 'c')]))
    }),
    rewriteRule({
      id: 'isolate.subtract-subtrahend',
      description: 'c - f = o  =>  f = c - o',
      pattern: state(pattern.operator('-', [free('c'), dependent('f')])),
      replace: (context) => next(context, capture(context, 'f'),
        op(context, '-', 'subtract', [capture(context, 'c'), capture(context, 'o')]))
    }),
    rewriteRule({
      id: 'isolate.multiply',
      description: 'c * f = o  =>  f = o / c  (c != 0; excludes the c = 0 case)',
      pattern: state(pattern.operator('*', [dependent('f'), free('c')], {commutative: true})),
      replace: (context) => next(context, capture(context, 'f'),
        op(context, '/', 'divide', [capture(context, 'o'), capture(context, 'c')])),
      requirements: ((context) => [predicates.nonzero(capture(context, 'c'))])
    }),
    rewriteRule({
      id: 'isolate.divide-numerator',
      description: 'f / r = o  =>  f = o * r  (r != 0)',
      pattern: state(pattern.operator('/', [dependent('f'), free('r')])),
      replace: (context) => next(context, capture(context, 'f'),
        op(context, '*', 'multiply', [capture(context, 'o'), capture(context, 'r')])),
      requirements: ((context) => [predicates.nonzero(capture(context, 'r'))])
    }),
    rewriteRule({
      id: 'isolate.divide-denominator',
      description: 'l / f = o  =>  f = l / o  (o != 0; excludes the o = 0 case)',
      pattern: state(pattern.operator('/', [free('l'), dependent('f')])),
      replace: (context) => next(context, capture(context, 'f'),
        op(context, '/', 'divide', [capture(context, 'l'), capture(context, 'o')])),
      requirements: ((context) => [predicates.nonzero(capture(context, 'o'))])
    }),
    rewriteRule({
      id: 'isolate.square-root-power',
      description: 'f ^ (1/2) = o  =>  f = o ^ 2  (o >= 0)',
      pattern: state(pattern.operator('^', [dependent('f'), free('n')])),
      condition: (context) => powerInverse(capture(context, 'n'))?.kind === 'square',
      replace: (context) => next(context, capture(context, 'f'),
        op(context, '^', 'pow', [capture(context, 'o'), context.nodes.constant(2)])),
      requirements: ((context) => [predicates.nonnegative(capture(context, 'o'))])
    }),
    rewriteRule({
      id: 'isolate.reciprocal-root-power',
      description: 'f ^ (1/n) = o  =>  f = o ^ n  (o >= 0 for even n)',
      pattern: state(pattern.operator('^', [dependent('f'), free('n')])),
      condition: (context) => plainExponent(context) && powerInverse(capture(context, 'n'))?.kind === 'reciprocal-root',
      replace: (context) => {
        const inverse = powerInverse(capture(context, 'n')) as {kind: 'reciprocal-root'; degree: number};
        return next(context, capture(context, 'f'),
          op(context, '^', 'pow', [capture(context, 'o'), context.nodes.constant(inverse.degree)]));
      },
      requirements: ((context) => {
        const inverse = powerInverse(capture(context, 'n')) as {kind: 'reciprocal-root'; degree: number};
        return inverse.degree % 2 === 0 ? [predicates.nonnegative(capture(context, 'o'))] : [];
      })
    }),
    rewriteRule({
      // t -> t^q is one to one on the reals for an odd q, so this is an equivalence.
      // For |p| > 1 the root stays on the left: o^q would overflow for a large q.
      id: 'isolate.odd-root-power',
      description: 'f ^ (1/q) = o  =>  f = o ^ q;  f ^ (p/q) = o  =>  nthRoot(f, q) ^ p = o  (q odd)',
      pattern: state(pattern.operator('^', [dependent('f'), free('n')])),
      condition: (context) => {
        const root = oddRoot(context);
        return root !== null && (root.p !== 1n && root.p !== -1n || representable(context, root.q));
      },
      replace: (context) => {
        const {p, q} = oddRoot(context)!;
        if (p !== 1n && p !== -1n) {
          const inner = context.nodes.call('nthRoot', [capture(context, 'f'), context.nodes.constant(Number(q))]);
          return next(context, power(context, inner, p), capture(context, 'o'));
        }
        const value = power(context, capture(context, 'o'), q);
        return next(context, capture(context, 'f'), p === 1n ? value : op(context, '/', 'divide', [one(context), value]));
      },
      requirements: ((context) => oddRoot(context)!.p < 0n ? [predicates.nonzero(capture(context, 'o'))] : [])
    }),
    rewriteRule({
      id: 'isolate.nth-root',
      description: 'nthRoot(f, n) = o  =>  f = o ^ n  (o >= 0 for even n)',
      pattern: state(pattern.function('nthRoot', [dependent('f'), free('n')])),
      condition: (context) => {
        const index = rootIndex(context);
        return index !== null && representable(context, index);
      },
      replace: (context) => next(context, capture(context, 'f'), power(context, capture(context, 'o'), rootIndex(context)!)),
      requirements: ((context) => rootIndex(context)! % 2n === 0n ? [predicates.nonnegative(capture(context, 'o'))] : [])
    }),
    rewriteRule({
      id: 'isolate.cube-root',
      description: 'cbrt(f) = o  =>  f = o ^ 3',
      pattern: state(pattern.function('cbrt', [dependent('f')])),
      condition: (context) => representable(context, 3n),
      replace: (context) => next(context, capture(context, 'f'), power(context, capture(context, 'o'), 3n))
    }),
    rewriteRule({
      id: 'isolate.odd-power',
      description: 'f ^ n = o, odd n  =>  f = nthRoot(o, |n|)  (o != 0 for n < 0)',
      pattern: state(pattern.operator('^', [dependent('f'), free('n')])),
      condition: (context) => integerPower(context, 'odd'),
      replace: (context) => next(context, capture(context, 'f'), evenRoot(context).root),
      requirements: ((context) => integerPowerRequirements(context, false))
    }),
    rewriteRule({
      id: 'isolate.even-power.positive',
      description: 'f ^ n = o, even n  =>  f = nthRoot(o, |n|)  (root source >= 0)',
      pattern: state(pattern.operator('^', [dependent('f'), free('n')])),
      condition: (context) => integerPower(context, 'even'),
      replace: (context) => next(context, capture(context, 'f'), evenRoot(context).root),
      requirements: ((context) => integerPowerRequirements(context, true))
    }),
    rewriteRule({
      id: 'isolate.even-power.negative',
      description: 'f ^ n = o, even n  =>  f = -nthRoot(o, |n|)  (root source >= 0)',
      pattern: state(pattern.operator('^', [dependent('f'), free('n')])),
      condition: (context) => integerPower(context, 'even'),
      replace: (context) => next(context, capture(context, 'f'), minus(context, evenRoot(context).root)),
      requirements: ((context) => integerPowerRequirements(context, true))
    }),
    rewriteRule({
      id: 'isolate.exponential',
      description: 'a ^ f = o  =>  f = log(o) / log(a)  (a > 0, a != 1, o > 0)',
      pattern: state(pattern.operator('^', [free('a'), dependent('f')])),
      // (-8)^(1/3) is -2: a base of zero or less is no exponential to invert.
      condition: (context) => {
        const base = exactRationalValue(capture(context, 'a'));
        return base === null || base.numerator > 0n || !realOddRoots(context);
      },
      replace: (context) => next(context, capture(context, 'f'), op(context, '/', 'divide', [
        context.nodes.call('log', [capture(context, 'o')]),
        context.nodes.call('log', [capture(context, 'a')])
      ])),
      requirements: ((context) => [
        predicates.positive(capture(context, 'a')),
        predicates.nonzero(op(context, '-', 'subtract', [capture(context, 'a'), one(context)])),
        predicates.positive(capture(context, 'o'))
      ])
    }),
    rewriteRule({
      id: 'isolate.sqrt',
      description: 'sqrt(f) = o  =>  f = o ^ 2  (o >= 0)',
      pattern: state(pattern.function('sqrt', [dependent('f')])),
      replace: (context) => next(context, capture(context, 'f'),
        inverseSqrt(context.nodes, capture(context, 'o'))),
      requirements: ((context) => [predicates.nonnegative(capture(context, 'o'))])
    }),
    rewriteRule({
      id: 'isolate.exp',
      description: 'exp(f) = o  =>  f = log(o)  (o > 0)',
      pattern: state(pattern.function('exp', [dependent('f')])),
      replace: (context) => next(context, capture(context, 'f'), inverseExp(context.nodes, capture(context, 'o'))),
      requirements: ((context) => [predicates.positive(capture(context, 'o'))])
    }),
    rewriteRule({
      id: 'isolate.natural-log',
      description: 'log(f) = o  =>  f = e ^ o',
      pattern: state(pattern.function('log', [dependent('f')])),
      replace: (context) => next(context, capture(context, 'f'),
        inverseLog(context.nodes, capture(context, 'o'), context.nodes.symbol('e'))),
      requirements: ((context) => logBase(context, context.nodes.symbol('e')))
    }),
    rewriteRule({
      id: 'isolate.log',
      description: 'log(f, b) = o  =>  f = b ^ o  (b > 0, b != 1)',
      pattern: state(pattern.function('log', [dependent('f'), free('b')])),
      replace: (context) => next(context, capture(context, 'f'),
        op(context, '^', 'pow', [capture(context, 'b'), capture(context, 'o')])),
      requirements: ((context) => logBase(context, capture(context, 'b')))
    }),
    rewriteRule({
      id: 'isolate.log10',
      description: 'log10(f) = o  =>  f = 10 ^ o',
      pattern: state(pattern.function('log10', [dependent('f')])),
      replace: (context) => next(context, capture(context, 'f'),
        op(context, '^', 'pow', [context.nodes.constant(10), capture(context, 'o')])),
      requirements: ((context) => logBase(context, context.nodes.constant(10)))
    }),
    rewriteRule({
      id: 'isolate.abs.positive',
      description: 'abs(f) = o  =>  f = o  (o >= 0)',
      pattern: state(pattern.function('abs', [dependent('f')])),
      replace: (context) => next(context, capture(context, 'f'), capture(context, 'o')),
      requirements: ((context) => [predicates.nonnegative(capture(context, 'o'))])
    }),
    rewriteRule({
      id: 'isolate.abs.negative',
      description: 'abs(f) = o  =>  f = -o  (o >= 0)',
      pattern: state(pattern.function('abs', [dependent('f')])),
      replace: (context) => next(context, capture(context, 'f'), minus(context, capture(context, 'o'))),
      requirements: ((context) => [predicates.nonnegative(capture(context, 'o'))])
    })
  ]);
}

/** Whether a node is a constant numeric zero (legacy candidate normalization). */
export function isNumericZero(node: MathNode): boolean {
  return numericValue(node) === 0;
}
