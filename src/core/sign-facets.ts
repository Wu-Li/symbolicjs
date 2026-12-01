import type {MathNode} from 'mathjs';
import {exactRationalValue} from './exact-rational.js';
import {NEGATIVE, POSITIVE, ZERO} from './sign.js';
import type {SignFacet, SignFacetHelpers, SignSet} from './sign.js';

/**
 * Default registry sign facets. Each states the requirement under which its
 * answer holds (a real argument, a nonnegative radicand, a positive logarithm
 * argument, an inverse-sine argument in [-1, 1]); none decides from a float.
 */

const real = (argument: MathNode, helpers: SignFacetHelpers): void =>
  helpers.require(helpers.predicates.real(argument));

/** Signs of u^2 from the signs of u. */
function squared(set: SignSet): SignSet {
  return (set & ZERO) | ((set & (NEGATIVE | POSITIVE)) ? POSITIVE : 0);
}

function single(args: readonly MathNode[]): MathNode | null {
  return args.length === 1 ? args[0]! : null;
}

/** sign(u - value), built with the context's node builder. */
function compared(argument: MathNode, value: number, helpers: SignFacetHelpers): SignSet {
  return helpers.sign(helpers.nodes.operator('-', 'subtract', [argument, helpers.nodes.constant(value)]));
}

const sameSign = (requireReal: boolean): SignFacet => (args, helpers) => {
  const argument = single(args);
  if (!argument) return null;
  if (requireReal) real(argument, helpers);
  return helpers.sign(argument);
};

const positive: SignFacet = (args, helpers) => {
  const argument = single(args);
  if (!argument) return null;
  real(argument, helpers);
  return POSITIVE;
};

const squareRoot = (argument: MathNode, helpers: SignFacetHelpers): SignSet | null => {
  helpers.require(helpers.predicates.nonnegative(argument));
  const set = helpers.sign(argument) & (ZERO | POSITIVE);
  return set === 0 ? null : set;
};

const logarithm: SignFacet = (args, helpers) => {
  const argument = single(args);
  if (!argument) return null; // log(x, b) depends on the base
  helpers.require(helpers.predicates.positive(argument));
  return compared(argument, 1, helpers);
};

/** The argument of asin or acos must lie in [-1, 1]. */
function unitInterval(argument: MathNode, helpers: SignFacetHelpers): void {
  helpers.require(helpers.predicates.nonnegative(helpers.nodes.operator('-', 'subtract', [
    helpers.nodes.constant(1),
    helpers.nodes.operator('^', 'pow', [argument, helpers.nodes.constant(2)])
  ])));
}

export const DEFAULT_SIGN_FACETS: Readonly<Record<string, SignFacet>> = Object.freeze({
  exp: positive,
  cosh: positive,
  abs: (args, helpers) => {
    const argument = single(args);
    if (!argument) return null;
    real(argument, helpers);
    return squared(helpers.sign(argument));
  },
  sign: sameSign(true),
  square: (args, helpers) => {
    const argument = single(args);
    if (!argument) return null;
    real(argument, helpers);
    return squared(helpers.sign(argument));
  },
  cube: sameSign(true),
  cbrt: sameSign(true),
  atan: sameSign(true),
  sinh: sameSign(true),
  tanh: sameSign(true),
  sqrt: (args, helpers) => {
    const argument = single(args);
    return argument ? squareRoot(argument, helpers) : null;
  },
  nthRoot: (args, helpers) => {
    const [argument, index] = args;
    if (!argument || args.length > 2) return null;
    if (index === undefined) return squareRoot(argument, helpers);
    const n = exactRationalValue(index);
    if (n === null || n.denominator !== 1n || n.numerator < 2n) return null;
    if (n.numerator % 2n === 0n) return squareRoot(argument, helpers);
    real(argument, helpers);
    return helpers.sign(argument);
  },
  log: logarithm,
  log10: logarithm,
  log2: logarithm,
  asin: (args, helpers) => {
    const argument = single(args);
    if (!argument) return null;
    unitInterval(argument, helpers);
    return helpers.sign(argument);
  },
  acos: (args, helpers) => {
    const argument = single(args);
    if (!argument) return null;
    unitInterval(argument, helpers);
    // acos(u) = 0 exactly at u = 1; positive below it.
    const belowOne = compared(argument, 1, helpers);
    return (belowOne & ~NEGATIVE) === 0 ? POSITIVE : ZERO | POSITIVE;
  }
});

/** Functions given a sign facet that the default registry did not list. */
export const SIGN_ONLY_FUNCTIONS: readonly {readonly name: string; readonly maximumArguments: number}[] =
  Object.freeze(['cosh', 'sign', 'square', 'cube', 'cbrt', 'sinh', 'tanh', 'log2']
    .map((name) => Object.freeze({name, maximumArguments: 1})));

