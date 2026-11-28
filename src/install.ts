import type {MathJsInstance} from 'mathjs';
import {createEqualityNode} from './equality-node.js';
import {createSymbolicContext} from './core/symbolic-context.js';
import {createParseEquation} from './parse-equation.js';
import {createEquationSymbols} from './analysis.js';
import {createSolveEquation} from './solve.js';
import {createSymbolicKernel} from './kernel.js';
import {createIsolateEquation} from './isolate.js';
import {createPolynomialSolve} from './polynomial.js';
import {createSolveEquationForAll} from './solve-all.js';
import {
  createCanonicalizeParametricFamilies,
  createInstantiateFamily,
  createMaterializeSolutions,
  createVerifyParametricFamily
} from './parametric.js';
import {createTrigonometricSolve} from './trigonometric.js';
import {createCompoundTrigonometricSolve} from './compound-trigonometric.js';
import {createNumericSolve} from './numeric-solve.js';
import type {symbolicjsInstance} from './types.js';

/**
 * Core symbolic infrastructure: equations and the instance-local `math.symbolic`
 * service. It has no dependency on any solver.
 */
export const symbolicCoreFactories = [
  createEqualityNode,
  createSymbolicContext,
  createParseEquation,
  createEquationSymbols
] as const;

/** Equation solvers, the solver kernel facade, and parametric-family tools. */
export const symbolicSolverFactories = [
  createSymbolicKernel,
  createIsolateEquation,
  createPolynomialSolve,
  createSolveEquation,
  createSolveEquationForAll,
  createCanonicalizeParametricFamilies,
  createInstantiateFamily,
  createMaterializeSolutions,
  createVerifyParametricFamily,
  createTrigonometricSolve,
  createCompoundTrigonometricSolve,
  createNumericSolve
] as const;

/** The all-in-one factory list: core infrastructure followed by the solvers. */
export const symbolicjsFactories = [
  ...symbolicCoreFactories,
  ...symbolicSolverFactories
] as const;

export function importsymbolicjs(math: MathJsInstance): symbolicjsInstance {
  math.import([...symbolicjsFactories]);
  return math as symbolicjsInstance;
}
