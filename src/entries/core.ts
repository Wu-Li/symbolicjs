/**
 * `symbolicjs/core`: equations, `=:=` parsing, equation symbols, and the
 * instance-local `math.symbolic` service, with no solvers.
 */
export {
  EQUALITY_NODE_NAME,
  EQUALITY_OPERATOR
} from '../constants.js';
export {
  createEqualityNode,
  isEqualityNode
} from '../equality-node.js';
export {
  createParseEquation,
  splitEquation
} from '../parse-equation.js';
export {
  createEquationSymbols,
  equationSymbols,
  nodeSymbols
} from '../analysis.js';
export {pattern} from '../core/pattern.js';
export type {
  Pattern,
  PatternGuard,
  MatchBindings,
  MatchResult
} from '../core/pattern.js';
export type {PatternMatchResult, MatchLimit} from '../core/matcher.js';
export {rewriteRule, strategy} from '../core/rewrite.js';
export {
  createCompoundTrigRewriteRules,
  createFoundationalRewriteRules
} from '../core/rule-packs.js';
export type {
  RewriteBuildContext,
  RewriteCostDirection,
  RewriteLimit,
  RewriteOptions,
  RewriteRule,
  RewriteStep,
  RewriteSearchEvent,
  RewriteSearchOptions,
  RewriteSearchResult,
  RewriteSearchState,
  RewriteStrategy,
  TransformResult
} from '../core/rewrite.js';
export type {
  EquivalenceCertificate,
  EquivalenceEvidence,
  EquivalenceEvidenceKind,
  EquivalenceOptions,
  EquivalenceResult,
  EquivalenceStage,
  EquivalenceStageRecord,
  EquivalenceTruth
} from '../core/equivalence.js';
export type {
  ExpressionVerificationResult,
  VerificationEvidence as SymbolicVerificationEvidence,
  VerificationDefinednessPolicy,
  VerificationTruth as SymbolicVerificationTruth,
  VerifyExpressionOptions
} from '../core/verify.js';
export type {
  symbolicjsInstance,
  EqualityNode,
  EqualityNodeConstructor,
  EqualityNodeJSON
} from '../types.js';
export {
  EqualityNodeDependencies,
  coreDependencies,
  equationSymbolsDependencies,
  parseEquationDependencies,
  refineDependencies,
  symbolicDependencies
} from '../dependencies/core.js';
export {createRefine, REFINE_RULES} from '../core/refine.js';
export type {RefineOptions, RefineResult, RefineUnsupportedReason} from '../core/refine.js';
export type {ExpressionLimitKind, ExpressionResult, ExpressionStep} from '../core/expression-result.js';
export type {SymbolicDependencies} from '../dependencies/core.js';
export {importDependencies} from '../import-dependencies.js';
export {RealSet, RealSetComparisonError} from '../sets/real-set.js';
export type {
  ExactRational, ExtensionEndpoint, OpenInterval, RealSetEndpoint, RealSetEndpointJSON, RealSetInput, RealSetJSON, RealSetOptions,
  RealSetPiece, RealSetPieceInput, WorkCounter
} from '../sets/real-set.js';
