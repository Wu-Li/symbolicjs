import {createApart, createCancel, createExpand, createFactor, createTogether} from '../algebra/operations.js';
import {combine, symbolicDependencies} from './core.js';
import type {SymbolicDependencies} from './core.js';

/** Exact polynomial algebra over the rationals: expand, factor, cancel, together and apart. */
export const algebraDependencies: SymbolicDependencies = /* @__PURE__ */ combine(
  symbolicDependencies,
  {createExpand, createFactor, createCancel, createTogether, createApart}
);
