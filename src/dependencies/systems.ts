import {createSolveRecurrence} from '../systems/recurrence.js';
import {createSolveSystem} from '../systems/linear.js';
import {algebraDependencies} from './algebra.js';
import {combine} from './core.js';
import type {SymbolicDependencies} from './core.js';
import {solverBaseDependencies} from './solve.js';

/** Exact algebraic systems. */
export const systemsDependencies: SymbolicDependencies = /* @__PURE__ */ combine(
  solverBaseDependencies, algebraDependencies, {createSolveSystem, createSolveRecurrence}
);
