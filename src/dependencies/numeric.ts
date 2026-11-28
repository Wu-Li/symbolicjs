import {createNumericSolve} from '../numeric-solve.js';
import {combine} from './core.js';
import type {SymbolicDependencies} from './core.js';
import {symbolicKernelDependencies} from './solve.js';

/** Bounded numeric root search, used only when `numericFallback` is requested. */
export const numericSolveDependencies: SymbolicDependencies = /* @__PURE__ */ combine(
  symbolicKernelDependencies,
  {createNumericSolve}
);
