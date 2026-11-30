/** Real function analysis on certified domains. */
export {analysisDependencies} from '../dependencies/analysis.js';
export type {AnalysisOptions} from '../real-analysis/evidence.js';
export type {CriticalPoint, CriticalPointClassification, CriticalPointOrigin, CriticalPointsResult} from '../real-analysis/critical.js';
export type {ConvexityResult, IntervalsResult, MonotonicityResult} from '../real-analysis/intervals.js';

export type {SeriesCoefficient, SeriesDirection, SeriesExpansion, SeriesOptions, SeriesPoint, SeriesResult} from '../real-analysis/taylor.js';
export type {LimitOptions, LimitReason, LimitUnsupportedReason, LimitValueResult} from '../real-analysis/limits.js';
export type {SingularitiesOptions, SingularitiesResult, Singularity, SingularityClassification} from '../real-analysis/singularities.js';
export type {AntiderivativeMethod, AntiderivativeReason, AntiderivativeResult, IntegrateOptions} from '../calculus/integrate.js';
export type {AntiderivativeFacet, AntiderivativeFacetResult} from '../core/antiderivative-facets.js';
export type {DefiniteIntegralOptions, DefiniteIntegralReason, DefiniteIntegralResult, IntegralBound} from '../calculus/definite-integral.js';
export type {NumericIntegral, NumericTolerance} from '../calculus/gauss-kronrod.js';
export type {NumericIntegralReason, QuadratureOptions, QuadratureReason, QuadratureResult} from '../calculus/quadrature.js';
