/**
 * `symbolicjs/inequalities`: algebraic `RealSet` endpoints (`algebraicRoot`), `math.realSetEndpoints` and `solveInequality` and `domainOf`.
 */
export {inequalitiesDependencies} from '../dependencies/inequalities.js';
export {EndpointBudgetError, algebraicRoot} from '../inequalities/algebraic-endpoint.js';
export type {AlgebraicEndpoint, AlgebraicSelector} from '../inequalities/algebraic-endpoint.js';
export {transcendentalConstant} from '../inequalities/constant-endpoint.js';
export type {ConstantEndpoint, ConstantName} from '../inequalities/constant-endpoint.js';
export {DOMAIN_OF_LIMIT_DEFAULTS} from '../inequalities/domain.js';
export type {DomainOfLimits, DomainOfOptions} from '../inequalities/domain.js';
export type {SetResult, SetStep, SetUnsupportedReason} from '../inequalities/results.js';
export type {InequalityOptions, InequalityResult} from '../inequalities/solve-inequality.js';
