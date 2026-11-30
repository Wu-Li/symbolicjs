import type {MathNode} from 'mathjs';
import {exactRationalValue} from './exact-rational.js';
import type {PredicateFactory, SymbolicPredicate} from './predicate.js';

/**
 * Experimental registry domain facets (E4.2): the single owner of "where is this call defined" for the real domain.
 * A facet maps a call's arguments to the obligations (each a `positive`, `nonnegative`, `nonzero`, `negative`,
 * `nonpositive` or `zero` predicate on a node built from the arguments) that are necessary and sufficient for a real
 * finite value under MathJS principal branches, or declines (`unsupported`). A function whose entry has no facet is
 * declined by `domainOf`, never assumed total.
 */
export interface DomainFacetNodes {
  constant(value: unknown): MathNode;
  operator(op: string, fn: string, args: MathNode[]): MathNode;
}

export interface DomainFacetHelpers {
  readonly nodes: DomainFacetNodes;
  readonly predicates: PredicateFactory;
}

export type DomainFacetResult =
  | {readonly obligations: readonly SymbolicPredicate[]}
  | {readonly unsupported: 'trigonometric' | 'unsupported-function'};

export type DomainFacet = (args: readonly MathNode[], helpers: DomainFacetHelpers) => DomainFacetResult;

const decline: DomainFacetResult = Object.freeze({unsupported: 'unsupported-function' as const});
const trigonometric: DomainFacetResult = Object.freeze({unsupported: 'trigonometric' as const});

const exactly = (count: number, build: (args: readonly MathNode[], h: DomainFacetHelpers) => DomainFacetResult): DomainFacet =>
  (args, helpers) => (args.length === count ? build(args, helpers) : decline);

const total = (count: number): DomainFacet => exactly(count, () => ({obligations: []}));
const one = (relation: 'positive' | 'nonnegative' | 'nonzero', adjust?: (u: MathNode, h: DomainFacetHelpers) => MathNode): DomainFacet =>
  exactly(1, ([u], h) => ({obligations: [h.predicates[relation](adjust ? adjust(u!, h) : u!)]}));

const minus = (a: MathNode, b: MathNode, h: DomainFacetHelpers) => h.nodes.operator('-', 'subtract', [a, b]);
const square = (u: MathNode, h: DomainFacetHelpers) => h.nodes.operator('^', 'pow', [u, h.nodes.constant(2)]);
const oneMinusSquare = (u: MathNode, h: DomainFacetHelpers) => minus(h.nodes.constant(1), square(u, h), h);
const squareMinusOne = (u: MathNode, h: DomainFacetHelpers) => minus(square(u, h), h.nodes.constant(1), h);

/** `nthRoot(u, n)` for an exact integer `n`: even needs `u ≥ 0`, negative needs `u ≠ 0`, zero is undefined everywhere. */
const nthRoot: DomainFacet = (args, h) => {
  if (args.length === 1) return {obligations: [h.predicates.nonnegative(args[0]!)]};
  if (args.length !== 2) return decline;
  const degree = exactRationalValue(args[1]!);
  if (degree === null || degree.denominator !== 1n) return decline;
  const n = degree.numerator;
  if (n === 0n) return {obligations: [h.predicates.nonzero(h.nodes.constant(0))]}; // MathJS throws: undefined for every u
  const obligations: SymbolicPredicate[] = [];
  if (n % 2n === 0n) obligations.push(h.predicates.nonnegative(args[0]!));
  if (n < 0n) obligations.push(h.predicates.nonzero(args[0]!));
  return {obligations};
};

export const DEFAULT_DOMAIN_FACETS: Readonly<Record<string, DomainFacet>> = Object.freeze({
  sin: total(1), cos: total(1), exp: total(1), atan: total(1), sinh: total(1), cosh: total(1), tanh: total(1),
  asinh: total(1), abs: total(1), sign: total(1), cbrt: total(1), square: total(1), cube: total(1), erf: total(1),
  expm1: total(1), acot: total(1), sech: total(1), atan2: total(2),
  sqrt: one('nonnegative'),
  nthRoot,
  log: (args, h) => {
    if (args.length === 1) return {obligations: [h.predicates.positive(args[0]!)]};
    if (args.length !== 2) return decline;
    return {obligations: [
      h.predicates.positive(args[0]!), h.predicates.positive(args[1]!), h.predicates.nonzero(minus(args[1]!, h.nodes.constant(1), h))
    ]};
  },
  log10: one('positive'), log2: one('positive'),
  log1p: one('positive', (u, h) => h.nodes.operator('+', 'add', [u, h.nodes.constant(1)])),
  asin: one('nonnegative', oneMinusSquare), acos: one('nonnegative', oneMinusSquare),
  acosh: one('nonnegative', (u, h) => minus(u, h.nodes.constant(1), h)),
  atanh: one('positive', oneMinusSquare),
  asec: one('nonnegative', squareMinusOne), acsc: one('nonnegative', squareMinusOne),
  coth: one('nonzero'), csch: one('nonzero'),
  tan: exactly(1, () => trigonometric), sec: exactly(1, () => trigonometric),
  csc: exactly(1, () => trigonometric), cot: exactly(1, () => trigonometric)
});

/** Functions the default registry lacks, registered as opaque so the facet has a home (maximum arguments). */
export const DOMAIN_ARITY: Readonly<Record<string, number>> = Object.freeze({atan2: 2, log: 2});
