import {createDifferentiate} from '../calculus/differentiate.js';
import {createImplicitDerivative} from '../calculus/implicit.js';
import {createCurl, createDivergence, createGradient, createHessian, createJacobian, createLaplacian} from '../calculus/vector.js';
import {combine, symbolicDependencies} from './core.js';
import type {SymbolicDependencies} from './core.js';

/** Symbolic differentiation and vector calculus; needs only the core install. */
export const calculusDependencies: SymbolicDependencies = /* @__PURE__ */ combine(
  symbolicDependencies,
  {
    createDifferentiate, createImplicitDerivative, createGradient, createHessian, createJacobian,
    createDivergence, createCurl, createLaplacian
  }
);
