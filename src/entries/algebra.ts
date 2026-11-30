/**
 * `symbolicjs/algebra`: `expand`, `factor`, `cancel`, `together` and `apart` over exact rationals.
 */
export {algebraDependencies} from '../dependencies/algebra.js';
export {ALGEBRA_OPERATION_LIMIT_DEFAULTS} from '../algebra/operations.js';
export type {
  AlgebraOperationLimits,
  AlgebraOperationOptions,
  AlgebraOperationReason,
  AlgebraOperationResult
} from '../algebra/operations.js';

export {MATRIX_LIMIT_DEFAULTS} from '../algebra/matrix.js';
export type {
  MatrixEntry, MatrixInput, MatrixLimits, MatrixOptions, MatrixPartial, MatrixResult, RankResult, RrefResult
} from '../algebra/matrix.js';
