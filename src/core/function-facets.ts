import type {MathNode} from 'mathjs';
import {exactRationalValue} from './exact-rational.js';

/**
 * Experimental registry facets about a function's behaviour on its real domain of
 * definition. Facets apply to the call as written; a facet given as a function
 * of the arguments returns null when it does not apply (for example a
 * two-argument log). They are data for later operations (inequalities, limits);
 * nothing in this release decides a solver result from them.
 */

/** Strict monotonicity on the real domain of definition. */
export type Monotonicity = 'increasing' | 'decreasing' | 'none';

/** One real interval of values: bounds as MathJS expression source. */
export interface RangeFacet {
  readonly infimum: string;
  readonly infimumAttained: boolean;
  readonly supremum: string;
  readonly supremumAttained: boolean;
}

/** Continuity on the domain of definition. */
export type Continuity = 'on-domain' | 'piecewise' | 'unknown';

export type MonotonicityFacet = Monotonicity | ((args: readonly MathNode[]) => Monotonicity | null);
export type RangeFacetValue = RangeFacet | ((args: readonly MathNode[]) => RangeFacet | null);

function range(infimum: string, infimumAttained: boolean, supremum: string, supremumAttained: boolean): RangeFacet {
  return Object.freeze({infimum, infimumAttained, supremum, supremumAttained});
}

const REALS = range('-Infinity', false, 'Infinity', false);
const NONNEGATIVE = range('0', true, 'Infinity', false);
const POSITIVE = range('0', false, 'Infinity', false);
const UNIT = range('-1', true, '1', true);

const oneArgument = <T>(value: T) => (args: readonly MathNode[]): T | null => args.length === 1 ? value : null;

/** Even or odd integer root index, or null when not an integer literal >= 2. */
function rootParity(args: readonly MathNode[]): 'even' | 'odd' | null {
  if (args.length === 1) return 'even';
  if (args.length !== 2) return null;
  const index = exactRationalValue(args[1]!);
  if (index === null || index.denominator !== 1n || index.numerator < 2n) return null;
  return index.numerator % 2n === 0n ? 'even' : 'odd';
}

export interface DefaultFunctionFacets {
  readonly monotonicity?: MonotonicityFacet;
  readonly range?: RangeFacetValue;
  readonly continuity?: Continuity;
}

export const DEFAULT_FUNCTION_FACETS: Readonly<Record<string, DefaultFunctionFacets>> = Object.freeze({
  exp: {monotonicity: 'increasing', range: POSITIVE, continuity: 'on-domain'},
  log: {monotonicity: oneArgument<Monotonicity>('increasing'), range: oneArgument(REALS), continuity: 'on-domain'},
  log10: {monotonicity: 'increasing', range: REALS, continuity: 'on-domain'},
  log2: {monotonicity: 'increasing', range: REALS, continuity: 'on-domain'},
  sqrt: {monotonicity: 'increasing', range: NONNEGATIVE, continuity: 'on-domain'},
  nthRoot: {
    monotonicity: (args) => rootParity(args) === null ? null : 'increasing',
    range: (args) => rootParity(args) === null ? null : rootParity(args) === 'even' ? NONNEGATIVE : REALS,
    continuity: 'on-domain'
  },
  cbrt: {monotonicity: 'increasing', range: REALS, continuity: 'on-domain'},
  cube: {monotonicity: 'increasing', range: REALS, continuity: 'on-domain'},
  square: {monotonicity: 'none', range: NONNEGATIVE, continuity: 'on-domain'},
  abs: {monotonicity: 'none', range: NONNEGATIVE, continuity: 'on-domain'},
  sign: {monotonicity: 'none', range: UNIT, continuity: 'piecewise'},
  atan: {monotonicity: 'increasing', range: range('-pi/2', false, 'pi/2', false), continuity: 'on-domain'},
  asin: {monotonicity: 'increasing', range: range('-pi/2', true, 'pi/2', true), continuity: 'on-domain'},
  acos: {monotonicity: 'decreasing', range: range('0', true, 'pi', true), continuity: 'on-domain'},
  sinh: {monotonicity: 'increasing', range: REALS, continuity: 'on-domain'},
  tanh: {monotonicity: 'increasing', range: range('-1', false, '1', false), continuity: 'on-domain'},
  cosh: {monotonicity: 'none', range: range('1', true, 'Infinity', false), continuity: 'on-domain'},
  sin: {monotonicity: 'none', range: UNIT, continuity: 'on-domain'},
  cos: {monotonicity: 'none', range: UNIT, continuity: 'on-domain'},
  tan: {monotonicity: 'none', range: REALS, continuity: 'on-domain'},
  cot: {monotonicity: 'none', range: REALS, continuity: 'on-domain'},
  // sec and csc take values outside (-1, 1), which is not one interval: no range.
  sec: {monotonicity: 'none', continuity: 'on-domain'},
  csc: {monotonicity: 'none', continuity: 'on-domain'},
  atan2: {monotonicity: 'none', continuity: 'piecewise'},
  floor: {monotonicity: 'none', continuity: 'piecewise'},
  ceil: {monotonicity: 'none', continuity: 'piecewise'},
  round: {monotonicity: 'none', continuity: 'piecewise'},
  fix: {monotonicity: 'none', continuity: 'piecewise'},
  mod: {monotonicity: 'none', continuity: 'piecewise'}
});

/** Functions given only behaviour facets (registered with the opaque semantic). */
export const BEHAVIOUR_ONLY_FUNCTIONS: readonly {readonly name: string; readonly maximumArguments: number}[] =
  Object.freeze([
    ...['floor', 'ceil', 'fix'].map((name) => Object.freeze({name, maximumArguments: 2})),
    Object.freeze({name: 'round', maximumArguments: 2}),
    Object.freeze({name: 'mod', maximumArguments: 2})
  ]);

export const DEFAULT_SERIES_MODELS = Object.freeze({
  exp: 'exp', sin: 'sin', cos: 'cos', tan: 'tan', cot: 'cot', log: 'log',
  sqrt: 'sqrt', nthRoot: 'nthRoot', atan: 'atan', asin: 'asin',
  sinh: 'sinh', cosh: 'cosh', tanh: 'tanh', abs: 'abs'
} as const);
export type SeriesModel = keyof typeof DEFAULT_SERIES_MODELS;
