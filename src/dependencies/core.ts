import type {FactoryFunction} from 'mathjs';
import {createEquationSymbols} from '../analysis.js';
import {createSymbolicContext} from '../core/symbolic-context.js';
import {createEqualityNode} from '../equality-node.js';
import {createParseEquation} from '../parse-equation.js';
import {createRefine} from '../core/refine.js';

/**
 * A MathJS dependency collection: an object of `create*` factories holding one
 * function's factory and every symbolicjs factory it needs. Pass it to
 * `math.import(...)`, spread it into `create({...all, ...})`, or combine several
 * with `importDependencies(math, ...)`. MathJS built-ins (`parse`, `simplify`,
 * node classes) are expected from the instance, as with `create(all)`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type SymbolicDependencies = Readonly<Record<string, FactoryFunction<any>>>;

/** Merges collections; marked pure at call sites so bundlers can drop unused ones. */
export function combine(...collections: readonly SymbolicDependencies[]): SymbolicDependencies {
  return Object.assign({}, ...collections) as SymbolicDependencies;
}

export const EqualityNodeDependencies: SymbolicDependencies = {createEqualityNode};

export const symbolicDependencies: SymbolicDependencies = {
  createEqualityNode,
  createSymbolicContext
};

export const parseEquationDependencies: SymbolicDependencies = {
  createEqualityNode,
  createParseEquation
};

export const equationSymbolsDependencies: SymbolicDependencies = {createEquationSymbols};

export const refineDependencies: SymbolicDependencies = /* @__PURE__ */ combine(
  symbolicDependencies,
  {createRefine}
);

/** Core install: equations, `=:=` parsing, equation symbols, `math.symbolic` and `refine`. No solvers. */
export const coreDependencies: SymbolicDependencies = /* @__PURE__ */ combine(
  symbolicDependencies,
  refineDependencies,
  parseEquationDependencies,
  equationSymbolsDependencies
);
