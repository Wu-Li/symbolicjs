import {createSymbolicKernel} from '../kernel.js';
import {
  createCanonicalizeParametricFamilies,
  createInstantiateFamily,
  createMaterializeSolutions,
  createVerifyParametricFamily
} from '../parametric.js';
import {createSolveEquationForAll} from '../solve-all.js';
import {createSolveEquation} from '../solve.js';
import {
  coreDependencies,
  equationSymbolsDependencies,
  parseEquationDependencies,
  symbolicDependencies
} from './core.js';
import {combine} from './core.js';
import type {SymbolicDependencies} from './core.js';

export const symbolicKernelDependencies: SymbolicDependencies = /* @__PURE__ */ combine(
  symbolicDependencies,
  {createSymbolicKernel}
);

export const canonicalizeParametricFamiliesDependencies: SymbolicDependencies = /* @__PURE__ */ combine(
  symbolicKernelDependencies,
  {createCanonicalizeParametricFamilies}
);

export const instantiateFamilyDependencies: SymbolicDependencies = /* @__PURE__ */ combine(
  symbolicKernelDependencies,
  {createInstantiateFamily}
);

export const materializeSolutionsDependencies: SymbolicDependencies = /* @__PURE__ */ combine(
  symbolicKernelDependencies,
  {createMaterializeSolutions}
);

export const verifyParametricFamilyDependencies: SymbolicDependencies = /* @__PURE__ */ combine(
  symbolicKernelDependencies,
  {createVerifyParametricFamily}
);

/**
 * `solveEquation` dispatches to whichever individual solvers are installed in the
 * same instance; on its own it answers `unsupported`.
 */
export const solveEquationDependencies: SymbolicDependencies = /* @__PURE__ */ combine(
  symbolicKernelDependencies,
  parseEquationDependencies,
  equationSymbolsDependencies,
  {createSolveEquation}
);

export const solveEquationForAllDependencies: SymbolicDependencies = /* @__PURE__ */ combine(
  solveEquationDependencies,
  {createSolveEquationForAll}
);

/**
 * Solver base install: the core install plus the solver kernel, the
 * `solveEquation` and `solveEquationForAll` dispatchers, and the parametric-family
 * tools. Add individual solvers to it.
 */
export const solverBaseDependencies: SymbolicDependencies = /* @__PURE__ */ combine(
  coreDependencies,
  symbolicKernelDependencies,
  canonicalizeParametricFamiliesDependencies,
  instantiateFamilyDependencies,
  materializeSolutionsDependencies,
  verifyParametricFamilyDependencies,
  solveEquationForAllDependencies
);
