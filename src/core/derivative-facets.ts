import type {MathNode} from 'mathjs';
import {exactRationalValue} from './exact-rational.js';
import type {PredicateFactory, SymbolicPredicate} from './predicate.js';

/**
 * Experimental registry derivative facets (E3.1a). A facet gives the partial derivative of a call with
 * respect to each argument, as written, and records through `require` the sufficient hypotheses under
 * which the formula holds. Contract: the recorded requirements imply that the call is defined (the
 * engine therefore drops the call's own `defined(f(args))`, which the `opaque` semantic would otherwise
 * require forever). A null facet result, or a null partial for an argument that depends on the variable,
 * is "no derivative rule".
 */
export interface DerivativeFacetNodes {
  constant(value: unknown): MathNode;
  operator(op: string, fn: string, args: MathNode[]): MathNode;
  call(name: string, args: readonly MathNode[]): MathNode;
  parse(source: string): MathNode;
}

export interface DerivativeFacetHelpers {
  readonly nodes: DerivativeFacetNodes;
  readonly predicates: PredicateFactory;
  /** Records a requirement under which the facet's partials hold. */
  require(predicate: SymbolicPredicate): void;
}

export interface DerivativeFacetResult {
  /** One entry per argument; null means "no rule for this slot". */
  readonly partials: readonly (MathNode | null)[];
}

export type DerivativeFacet = (
  args: readonly MathNode[],
  helpers: DerivativeFacetHelpers
) => DerivativeFacetResult | null;

const one = (partial: MathNode): DerivativeFacetResult => ({partials: [partial]});

function build(helpers: DerivativeFacetHelpers) {
  const n = helpers.nodes;
  const c = (value: number) => n.constant(value);
  const add = (a: MathNode, b: MathNode) => n.operator('+', 'add', [a, b]);
  const sub = (a: MathNode, b: MathNode) => n.operator('-', 'subtract', [a, b]);
  const mul = (a: MathNode, b: MathNode) => n.operator('*', 'multiply', [a, b]);
  const div = (a: MathNode, b: MathNode) => n.operator('/', 'divide', [a, b]);
  const pow = (a: MathNode, b: MathNode) => n.operator('^', 'pow', [a, b]);
  const neg = (a: MathNode) => n.operator('-', 'unaryMinus', [a]);
  const call = (name: string, ...args: MathNode[]) => n.call(name, args);
  return {c, add, sub, mul, div, pow, neg, call, p: helpers.predicates, n};
}

type Single = (u: MathNode, h: DerivativeFacetHelpers, b: ReturnType<typeof build>) => MathNode;

const single = (rule: Single): DerivativeFacet => (args, helpers) =>
  args.length === 1 ? one(rule(args[0]!, helpers, build(helpers))) : null;

/** 1 - u^2 and u^2 - 1, built once per use. */
const oneMinusSquare = (u: MathNode, b: ReturnType<typeof build>) => b.sub(b.c(1), b.pow(u, b.c(2)));
const squareMinusOne = (u: MathNode, b: ReturnType<typeof build>) => b.sub(b.pow(u, b.c(2)), b.c(1));

export const DEFAULT_DERIVATIVE_FACETS: Readonly<Record<string, DerivativeFacet>> = Object.freeze({
  sin: single((u, _h, b) => b.call('cos', u)),
  cos: single((u, _h, b) => b.neg(b.call('sin', u))),
  tan: single((u, h, b) => { h.require(b.p.nonzero(b.call('cos', u))); return b.div(b.c(1), b.pow(b.call('cos', u), b.c(2))); }),
  sec: single((u, h, b) => { h.require(b.p.nonzero(b.call('cos', u))); return b.mul(b.call('sec', u), b.call('tan', u)); }),
  csc: single((u, h, b) => { h.require(b.p.nonzero(b.call('sin', u))); return b.neg(b.mul(b.call('csc', u), b.call('cot', u))); }),
  cot: single((u, h, b) => { h.require(b.p.nonzero(b.call('sin', u))); return b.neg(b.div(b.c(1), b.pow(b.call('sin', u), b.c(2)))); }),
  asin: single((u, h, b) => { h.require(b.p.positive(oneMinusSquare(u, b))); return b.div(b.c(1), b.call('sqrt', oneMinusSquare(u, b))); }),
  acos: single((u, h, b) => { h.require(b.p.positive(oneMinusSquare(u, b))); return b.neg(b.div(b.c(1), b.call('sqrt', oneMinusSquare(u, b)))); }),
  atan: single((u, _h, b) => b.div(b.c(1), b.add(b.c(1), b.pow(u, b.c(2))))),
  acot: single((u, h, b) => { h.require(b.p.nonzero(u)); return b.neg(b.div(b.c(1), b.add(b.c(1), b.pow(u, b.c(2))))); }),
  // Principal asec in [0, pi]: the derivative is 1/(|u| sqrt(u^2 - 1)), not 1/(u sqrt(u^2 - 1)).
  asec: single((u, h, b) => {
    h.require(b.p.positive(squareMinusOne(u, b)));
    return b.div(b.c(1), b.mul(b.call('abs', u), b.call('sqrt', squareMinusOne(u, b))));
  }),
  acsc: single((u, h, b) => {
    h.require(b.p.positive(squareMinusOne(u, b)));
    return b.neg(b.div(b.c(1), b.mul(b.call('abs', u), b.call('sqrt', squareMinusOne(u, b)))));
  }),
  sinh: single((u, _h, b) => b.call('cosh', u)),
  cosh: single((u, _h, b) => b.call('sinh', u)),
  tanh: single((u, _h, b) => b.sub(b.c(1), b.pow(b.call('tanh', u), b.c(2)))),
  asinh: single((u, _h, b) => b.div(b.c(1), b.call('sqrt', b.add(b.pow(u, b.c(2)), b.c(1))))),
  acosh: single((u, h, b) => { h.require(b.p.positive(b.sub(u, b.c(1)))); return b.div(b.c(1), b.call('sqrt', squareMinusOne(u, b))); }),
  atanh: single((u, h, b) => { h.require(b.p.positive(oneMinusSquare(u, b))); return b.div(b.c(1), oneMinusSquare(u, b)); }),
  exp: single((u, _h, b) => b.call('exp', u)),
  expm1: single((u, _h, b) => b.call('exp', u)),
  erf: single((u, _h, b) => b.mul(b.div(b.c(2), b.call('sqrt', b.n.parse('pi'))), b.call('exp', b.neg(b.pow(u, b.c(2)))))),
  log: (args, helpers) => {
    const b = build(helpers);
    if (args.length === 1) {
      helpers.require(b.p.positive(args[0]!));
      return one(b.div(b.c(1), args[0]!));
    }
    if (args.length !== 2) return null;
    const [u, base] = args as [MathNode, MathNode];
    helpers.require(b.p.positive(u));
    helpers.require(b.p.positive(base));
    helpers.require(b.p.nonzero(b.sub(base, b.c(1))));
    return {
      partials: [
        b.div(b.c(1), b.mul(u, b.call('log', base))),
        b.neg(b.div(b.call('log', u), b.mul(base, b.pow(b.call('log', base), b.c(2)))))
      ]
    };
  },
  log10: single((u, h, b) => { h.require(b.p.positive(u)); return b.div(b.c(1), b.mul(u, b.call('log', b.c(10)))); }),
  log2: single((u, h, b) => { h.require(b.p.positive(u)); return b.div(b.c(1), b.mul(u, b.call('log', b.c(2)))); }),
  log1p: single((u, h, b) => { h.require(b.p.positive(b.add(u, b.c(1)))); return b.div(b.c(1), b.add(u, b.c(1))); }),
  sqrt: single((u, h, b) => { h.require(b.p.positive(u)); return b.div(b.c(1), b.mul(b.c(2), b.call('sqrt', u))); }),
  nthRoot: (args, helpers) => {
    const b = build(helpers);
    if (args.length === 1) {
      helpers.require(b.p.positive(args[0]!));
      return one(b.div(b.c(1), b.mul(b.c(2), b.call('sqrt', args[0]!))));
    }
    if (args.length !== 2) return null;
    const index = exactRationalValue(args[1]!);
    if (index === null || index.denominator !== 1n || index.numerator < 2n) return null;
    const [u, k] = args as [MathNode, MathNode];
    helpers.require(index.numerator % 2n === 0n ? b.p.positive(u) : b.p.nonzero(u));
    return {partials: [b.div(b.call('nthRoot', u, k), b.mul(k, u)), null]};
  },
  cbrt: single((u, h, b) => { h.require(b.p.nonzero(u)); return b.div(b.call('cbrt', u), b.mul(b.c(3), u)); }),
  abs: single((u, h, b) => { h.require(b.p.nonzero(u)); return b.div(u, b.call('abs', u)); }),
  sign: single((u, h, b) => { h.require(b.p.nonzero(u)); return b.c(0); }),
  square: single((u, _h, b) => b.mul(b.c(2), u)),
  cube: single((u, _h, b) => b.mul(b.c(3), b.pow(u, b.c(2))))
});

/** Functions the default registry lacks, registered as opaque so the facet has a home. */
export const DERIVATIVE_ONLY_FUNCTIONS: readonly {readonly name: string; readonly maximumArguments: number}[] =
  Object.freeze([
    ...['acot', 'asec', 'acsc', 'acosh', 'atanh', 'asinh', 'erf', 'expm1'].map((name) =>
      Object.freeze({name, maximumArguments: 1})),
    Object.freeze({name: 'log1p', maximumArguments: 2})
  ]);
