import {createPolynomialSolve} from '../polynomial.js';
import {combine} from './core.js';
import type {SymbolicDependencies} from './core.js';
import {symbolicKernelDependencies} from './solve.js';

/** Polynomial equations through degree 4, real and complex. */
export const polynomialSolveDependencies: SymbolicDependencies = /* @__PURE__ */ combine(
  symbolicKernelDependencies,
  {createPolynomialSolve}
);
