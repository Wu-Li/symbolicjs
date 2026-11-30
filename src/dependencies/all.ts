import {analysisDependencies} from './analysis.js';
import {algebraDependencies} from './algebra.js';
import {calculusDependencies} from './calculus.js';
import {inequalitiesDependencies} from './inequalities.js';
import {combine} from './core.js';
import type {SymbolicDependencies} from './core.js';
import {systemsDependencies} from './systems.js';
import {solverBaseDependencies} from './solve.js';
import {compoundTrigonometricSolveDependencies} from './compound-trigonometric.js';
import {isolateEquationDependencies} from './isolation.js';
import {numericSolveDependencies} from './numeric.js';
import {polynomialSolveDependencies} from './polynomial.js';
import {trigonometricSolveDependencies} from './trigonometric.js';

/** Everything: the solver base install plus every individual solver. */
export const all: SymbolicDependencies = /* @__PURE__ */ combine(
  solverBaseDependencies,
  isolateEquationDependencies,
  polynomialSolveDependencies,
  trigonometricSolveDependencies,
  compoundTrigonometricSolveDependencies,
  numericSolveDependencies,
  algebraDependencies,
  calculusDependencies,
  inequalitiesDependencies,
  analysisDependencies,
  systemsDependencies
);
