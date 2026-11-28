import {createCompoundTrigonometricSolve} from '../compound-trigonometric.js';
import {combine} from './core.js';
import type {SymbolicDependencies} from './core.js';
import {polynomialSolveDependencies} from './polynomial.js';
import {trigonometricSolveDependencies} from './trigonometric.js';

/** Compound trigonometric equations; builds on the polynomial and trigonometric solvers. */
export const compoundTrigonometricSolveDependencies: SymbolicDependencies = /* @__PURE__ */ combine(
  polynomialSolveDependencies,
  trigonometricSolveDependencies,
  {createCompoundTrigonometricSolve}
);
