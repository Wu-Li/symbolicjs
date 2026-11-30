import {createSolveInequality} from '../inequalities/solve-inequality.js';
import {createDomainOf} from '../inequalities/domain.js';
import {createRealSetEndpoints} from '../inequalities/endpoints.js';
import {algebraDependencies} from './algebra.js';
import {combine} from './core.js';
import type {SymbolicDependencies} from './core.js';

/** Real sets and inequalities (E4): the non-core RealSet endpoint kinds and the real-set operations; needs the algebra install. */
export const inequalitiesDependencies: SymbolicDependencies = /* @__PURE__ */ combine(
  algebraDependencies,
  {createRealSetEndpoints, createDomainOf, createSolveInequality}
);
