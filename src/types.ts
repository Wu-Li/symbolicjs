import type {MatrixInput, MatrixOptions, MatrixResult, RankResult, RrefResult} from './algebra/matrix.js';
import type {MathJsInstance, MathNode, NodeCtor} from 'mathjs';
import type {SymbolicContext} from './core/symbolic-context.js';
import type {
  ParametricFamily,
  ParametricSolutions,
  PartialResult,
  RealInterval,
  SolveOptions,
  SolveResult
} from './solve-types.js';
import type {VerificationResult} from './solve-types.js';
import type {SymbolicKernel} from './kernel.js';

export interface EqualityNode extends MathNode {
  readonly type: 'EqualityNode';
  readonly isEqualityNode: true;
  readonly lhs: MathNode;
  readonly rhs: MathNode;
  toJSON(): EqualityNodeJSON;
}

export interface EqualityNodeConstructor {
  new(lhs: MathNode, rhs: MathNode): EqualityNode;
  readonly name: 'EqualityNode';
  fromJSON(json: EqualityNodeJSON): EqualityNode;
}

export interface EqualityNodeJSON {
  mathjs: 'EqualityNode';
  lhs: MathNode;
  rhs: MathNode;
}

export interface symbolicjsInstance extends MathJsInstance {
  help(search: string | Function): import('mathjs').Help;
  EqualityNode: EqualityNodeConstructor;
  parseEquation(expression: string): EqualityNode;
  /** Simplifies under assumptions (real domain); see `docs/api.md`, *refine*. */
  refine(
    expression: MathNode | string,
    options?: import('./core/refine.js').RefineOptions
  ): import('./core/refine.js').RefineResult;
  quadrature(
    expression: MathNode | string,
    variable: string,
    lower: import('./calculus/definite-integral.js').IntegralBound,
    upper: import('./calculus/definite-integral.js').IntegralBound,
    options?: import('./calculus/quadrature.js').QuadratureOptions
  ): import('./calculus/quadrature.js').QuadratureResult;
  definiteIntegral(
    expression: MathNode | string,
    variable: string,
    lower: import('./calculus/definite-integral.js').IntegralBound,
    upper: import('./calculus/definite-integral.js').IntegralBound,
    options?: import('./calculus/definite-integral.js').DefiniteIntegralOptions
  ): import('./calculus/definite-integral.js').DefiniteIntegralResult;
  integrate(
    expression: MathNode | string,
    variable: string,
    options?: import('./calculus/integrate.js').IntegrateOptions
  ): import('./calculus/integrate.js').AntiderivativeResult;
  singularities(
    expression: MathNode | string,
    variable: string,
    options?: import('./real-analysis/singularities.js').SingularitiesOptions
  ): import('./real-analysis/singularities.js').SingularitiesResult;
  limit(
    expression: MathNode | string,
    variable: string,
    point: import('./real-analysis/taylor.js').SeriesPoint,
    options?: import('./real-analysis/limits.js').LimitOptions
  ): import('./real-analysis/limits.js').LimitValueResult;
  series(
    expression: MathNode | string,
    variable: string,
    point: import('./real-analysis/taylor.js').SeriesPoint,
    order: number,
    options?: import('./real-analysis/taylor.js').SeriesOptions
  ): import('./real-analysis/taylor.js').SeriesResult;
  criticalPoints(
    expression: MathNode | string,
    target: string,
    options?: import('./real-analysis/evidence.js').AnalysisOptions
  ): import('./real-analysis/critical.js').CriticalPointsResult;
  monotonicity(
    expression: MathNode | string,
    target: string,
    options?: import('./real-analysis/evidence.js').AnalysisOptions
  ): import('./real-analysis/intervals.js').MonotonicityResult;
  convexity(
    expression: MathNode | string,
    target: string,
    options?: import('./real-analysis/evidence.js').AnalysisOptions
  ): import('./real-analysis/intervals.js').ConvexityResult;
  solveInequality(
    input: MathNode | string,
    target: string,
    options?: import('./inequalities/solve-inequality.js').InequalityOptions
  ): import('./inequalities/solve-inequality.js').InequalityResult;
  determinant(input: MatrixInput, options?: MatrixOptions): MatrixResult;
  inverse(input: MatrixInput, options?: MatrixOptions): MatrixResult;
  nullspace(input: MatrixInput, options?: MatrixOptions): MatrixResult;
  rank(input: MatrixInput, options?: MatrixOptions): RankResult;
  rref(input: MatrixInput, options?: MatrixOptions): RrefResult;
  equationSymbols(equation: EqualityNode): readonly string[];
  readonly symbolic: SymbolicContext;
  readonly symbolicKernel: SymbolicKernel;
  solveRecurrence(
    recurrence: EqualityNode | string,
    sequence: string,
    index: string,
    options?: import('./systems/recurrence.js').RecurrenceOptions
  ): import('./systems/recurrence.js').RecurrenceResult;
  solveSystem(
    equations: readonly (EqualityNode | string)[],
    targets: readonly string[],
    options?: import('./systems/linear.js').SystemOptions
  ): import('./systems/linear.js').SystemResult;
  solveEquation(
    equation: EqualityNode | string,
    target: string,
    options?: SolveOptions
  ): SolveResult;
  solveEquationForAll(
    equation: EqualityNode | string,
    options?: SolveOptions
  ): ReadonlyMap<string, SolveResult>;
  numericSolve(
    equation: EqualityNode,
    target: string,
    options?: SolveOptions
  ): SolveResult;
  canonicalizeParametricFamilies(
    families: readonly ParametricFamily[],
    usedSymbols?: readonly string[]
  ): readonly ParametricFamily[];
  instantiateFamily(
    family: ParametricFamily,
    assignments: Readonly<Record<string, number>>
  ): MathNode;
  materializeSolutions(
    result: ParametricSolutions | (PartialResult & {
      readonly families: readonly ParametricFamily[];
    }),
    interval: RealInterval,
    scope?: Readonly<Record<string, unknown>>,
    options?: SolveOptions
  ): SolveResult;
  verifyParametricFamily(
    equation: EqualityNode,
    target: string,
    family: ParametricFamily,
    integers?: readonly number[]
  ): VerificationResult;
}

export interface EqualityNodeDependencies {
  Node: NodeCtor;
  equal: MathJsInstance['equal'];
}

export interface ParseEquationDependencies {
  EqualityNode: EqualityNodeConstructor;
  parse: MathJsInstance['parse'];
}
