import {createIsolateEquation} from '../isolate.js';
import {combine} from './core.js';
import type {SymbolicDependencies} from './core.js';
import {symbolicKernelDependencies} from './solve.js';

/** Single-occurrence isolation by inverse operations. */
export const isolateEquationDependencies: SymbolicDependencies = /* @__PURE__ */ combine(
  symbolicKernelDependencies,
  {createIsolateEquation}
);
