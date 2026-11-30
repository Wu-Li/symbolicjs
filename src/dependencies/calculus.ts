import {createDifferentiate} from '../calculus/differentiate.js';
import {combine, symbolicDependencies} from './core.js';
import type {SymbolicDependencies} from './core.js';

/** First-order symbolic differentiation (`differentiate`); needs only the core install. */
export const calculusDependencies: SymbolicDependencies = /* @__PURE__ */ combine(
  symbolicDependencies,
  {createDifferentiate}
);
