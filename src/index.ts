/**
 * `symbolicjs`: everything. Re-exports every subpath entry, plus the `all`
 * collection and the all-in-one `importsymbolicjs` installer.
 */
export * from './entries/core.js';
export * from './entries/solve.js';
export * from './entries/isolation.js';
export * from './entries/polynomial.js';
export * from './entries/trigonometric.js';
export * from './entries/compound-trigonometric.js';
export * from './entries/numeric.js';
export * from './entries/algebra.js';
export * from './entries/calculus.js';
export * from './entries/inequalities.js';
export * from './entries/analysis.js';
export * from './entries/systems.js';
export {all} from './dependencies/all.js';
export {importsymbolicjs, symbolicjsFactories} from './install.js';
