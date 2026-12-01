import {createQuadrature} from '../calculus/quadrature.js';
import {createDefiniteIntegral} from '../calculus/definite-integral.js';
import {createIntegrate} from '../calculus/integrate.js';
import {createSingularities} from '../real-analysis/singularities.js';
import {createLimit} from '../real-analysis/limits.js';
import {createSeries} from '../real-analysis/taylor.js';
import {createMonotonicity, createConvexity} from '../real-analysis/intervals.js';
import {createCriticalPoints} from '../real-analysis/critical.js';
import {calculusDependencies} from './calculus.js';
import {combine} from './core.js';
import type {SymbolicDependencies} from './core.js';
import {inequalitiesDependencies} from './inequalities.js';
import {trigonometricSolveDependencies} from './trigonometric.js';

/** Real function analysis, with the isolated trigonometric strategy for periodic stationarity. */
export const analysisDependencies: SymbolicDependencies = /* @__PURE__ */ combine(
  calculusDependencies,
  inequalitiesDependencies,
  trigonometricSolveDependencies,
  {createCriticalPoints, createMonotonicity, createConvexity, createSeries, createLimit, createSingularities, createIntegrate, createDefiniteIntegral, createQuadrature}
);
