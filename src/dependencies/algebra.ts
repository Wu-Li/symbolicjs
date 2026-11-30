import {createDeterminant, createInverse, createNullspace, createRank, createRref} from '../algebra/matrix.js';
import {createApart, createCancel, createExpand, createFactor, createTogether} from '../algebra/operations.js';
import {combine, symbolicDependencies} from './core.js';
import type {SymbolicDependencies} from './core.js';

/** Exact polynomial and matrix algebra over the rationals. */
export const algebraDependencies: SymbolicDependencies = /* @__PURE__ */ combine(
  symbolicDependencies,
  {createExpand, createFactor, createCancel, createTogether, createApart, createDeterminant, createInverse, createNullspace, createRank, createRref}
);
