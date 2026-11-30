import {createDifferentiate} from '../calculus/differentiate.js';
import {createImplicitDerivative} from '../calculus/implicit.js';
import {combine, symbolicDependencies} from './core.js';
import type {SymbolicDependencies} from './core.js';

/** Symbolic differentiation (`differentiate`, `implicitDerivative`); needs only the core install. */
export const calculusDependencies: SymbolicDependencies = /* @__PURE__ */ combine(
  symbolicDependencies,
  {createDifferentiate, createImplicitDerivative}
);
