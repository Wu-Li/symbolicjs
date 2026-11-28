import {createTrigonometricSolve} from '../trigonometric.js';
import {combine} from './core.js';
import type {SymbolicDependencies} from './core.js';
import {canonicalizeParametricFamiliesDependencies} from './solve.js';

/** Isolated trigonometric equations with periodic solution families. */
export const trigonometricSolveDependencies: SymbolicDependencies = /* @__PURE__ */ combine(
  canonicalizeParametricFamiliesDependencies,
  {createTrigonometricSolve}
);
