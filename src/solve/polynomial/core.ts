// Shared polynomial-solver core: node builders, numeric probing, budget charging, residual extraction over shared views, and candidate verification.
import {isConstantNode, isOperatorNode} from 'mathjs';
import type {MathJsInstance, MathNode} from 'mathjs';
import {nodeSymbols} from '../../analysis.js';
import {SolverContext} from '../../budget.js';
import type {SymbolicKernel} from '../../kernel.js';
import {printSafe} from '../../core/presentation.js';
import {normalizeRadicals} from '../../core/radicals.js';
import {createSearchScope, limitResult} from '../../solve-types.js';
import {excludedZeroCase} from '../conditions.js';
import type {
  ExcludedCase,
  Condition,
  ContradictionResult,
  IdentityResult,
  LimitKind,
  LimitResult,
  PartialResult,
  QuarticConstructionCertificate,
  Solution
} from '../../solve-types.js';
import type {SparsePolynomialView} from '../../algebra/types.js';
import type {EqualityNode} from '../../types.js';


export type Polynomial = Map<number, MathNode>;

export interface RationalPolynomial {
  readonly numeratorView: SparsePolynomialView;
  readonly denominatorView: SparsePolynomialView;
  readonly numerator: Polynomial;
  readonly denominator: Polynomial;
}

export interface QuarticCandidateSpecification {
  readonly candidate: MathNode;
  readonly conditions: readonly Condition[];
  readonly certificate: QuarticConstructionCertificate;
  readonly multiplicity?: number;
}

export interface PolynomialDependencies {
  ConstantNode: MathJsInstance['ConstantNode'];
  complex: MathJsInstance['complex'];
  EqualityNode: import('../../types.js').EqualityNodeConstructor;
  FunctionNode: MathJsInstance['FunctionNode'];
  OperatorNode: MathJsInstance['OperatorNode'];
  simplify: MathJsInstance['simplify'];
  SymbolNode: MathJsInstance['SymbolNode'];
  symbolicKernel: SymbolicKernel;
}

export function approximateConditionViolated(
  kind: Condition['kind'],
  value: number,
  tolerance: number
): boolean {
  switch (kind) {
    case 'zero': return Math.abs(value) > tolerance;
    case 'nonzero': return Math.abs(value) <= tolerance;
    case 'positive': return value <= tolerance;
    case 'nonnegative': return value < -tolerance;
    case 'negative': return value >= -tolerance;
    case 'nonpositive': return value > tolerance;
    case 'defined': return false;
  }
}

/** Degree -> coefficient map of a univariate shared polynomial view. */
export function univariate(view: SparsePolynomialView): Polynomial {
  return new Map(view.terms.map((term) => [term.exponents[0] ?? 0, term.coefficient]));
}

export function mapAlgebraLimit(limit: string): LimitKind {
  return limit === 'algebraDepth'
    ? 'recursion-depth'
    : limit === 'algebraNodes'
      ? 'input-nodes'
      : limit === 'algebraRebuildNodes' || limit === 'canonicalNodes'
        ? 'symbolic-expression-nodes'
        : 'total-work';
}

export function identity(target: string, conditions: readonly Condition[]): IdentityResult {
  return Object.freeze({
    kind: 'identity',
    target,
    conditions: Object.freeze([...conditions])
  });
}

/**
 * A numeric root search's result. A numeric search gives no coverage argument
 * (E2.2: tolerance-based roots, filters and merges prove neither that every root
 * was found nor that none exists), so it is never complete: always `partial`
 * with reason `numeric-search-incomplete`, possibly with no solutions, and never
 * `contradiction`.
 */
export function numericIncomplete(
  target: string,
  equation: EqualityNode,
  solutions: readonly Solution[],
  domain: 'real' | 'complex'
): PartialResult {
  return Object.freeze({
    kind: 'partial',
    target,
    solutions: Object.freeze([...solutions]),
    remainder: equation,
    reason: 'numeric-search-incomplete',
    scope: createSearchScope(domain, 'partial')
  });
}

export function contradiction(
  target: string,
  conditions: readonly Condition[] = []
): ContradictionResult {
  return Object.freeze({
    kind: 'contradiction',
    target,
    conditions: Object.freeze([...conditions])
  });
}


export abstract class PolynomialSolverCore {
  protected readonly dependencies: PolynomialDependencies;

  constructor(dependencies: PolynomialDependencies) {
    this.dependencies = dependencies;
  }

  protected context!: SolverContext;

  protected limit: LimitResult | null = null;


  protected constant(value: number): MathNode {
    return new this.dependencies.ConstantNode(value);
  }


  protected complexConstant(real: number, imaginary: number, tolerance: number): MathNode {
    const zeroTolerance = Math.max(Number.EPSILON * 100, tolerance * 10);
    const normalizedReal = Math.abs(real) <= zeroTolerance * (1 + Math.abs(imaginary))
      ? 0
      : real;
    const normalizedImaginary = Math.abs(imaginary) <= zeroTolerance * (1 + Math.abs(real))
      ? 0
      : imaginary;
    const re = Object.is(normalizedReal, -0) ? 0 : normalizedReal;
    const im = Object.is(normalizedImaginary, -0) ? 0 : normalizedImaginary;
    return im === 0
      ? this.constant(re)
      : new this.dependencies.ConstantNode(
        this.dependencies.complex(re, im) as never
      );
  }


  protected operator(op: string, fn: string, args: MathNode[]): MathNode {
    return new this.dependencies.OperatorNode(op as never, fn as never, args);
  }


  protected function(name: string, args: MathNode[]): MathNode {
    return new this.dependencies.FunctionNode(
      new this.dependencies.SymbolNode(name),
      args
    );
  }


  protected algebraicSimplify(node: MathNode): MathNode {
    try {
      return this.dependencies.simplify(node) as MathNode;
    } catch {
      return node;
    }
  }


  protected addNodes(left: MathNode, right: MathNode): MathNode {
    return this.operator('+', 'add', [left, right]);
  }


  protected subtractNodes(left: MathNode, right: MathNode): MathNode {
    return this.operator('-', 'subtract', [left, right]);
  }


  protected multiplyNodes(left: MathNode, right: MathNode): MathNode {
    return this.operator('*', 'multiply', [left, right]);
  }


  protected divideNodes(left: MathNode, right: MathNode): MathNode {
    return this.operator('/', 'divide', [left, right]);
  }


  /** Negation; a finite numeric constant is negated exactly instead of wrapped. */
  protected negateNode(value: MathNode): MathNode {
    if (isConstantNode(value) && typeof value.value === 'number' && Number.isFinite(value.value)) {
      return this.constant(value.value === 0 ? 0 : -value.value);
    }
    return this.operator('-', 'unaryMinus', [value]);
  }


  protected powerNode(value: MathNode, exponent: number): MathNode {
    return this.operator('^', 'pow', [value, this.constant(exponent)]);
  }


  /** The excluded a = 0 case when a leading coefficient is symbolic. */
  protected leadingExclusion(coefficient: MathNode): ExcludedCase[] {
    // A constant leading coefficient (including a complex one such as sqrt(-1))
    // is a nonzero number, so it excludes nothing.
    return this.numericValue(coefficient) === null && nodeSymbols(coefficient).length > 0
      ? [excludedZeroCase(this.dependencies.symbolicKernel, coefficient)]
      : [];
  }

  protected numericValue(node: MathNode): number | null {
    const simplified = this.dependencies.symbolicKernel.simplify(node);
    if (nodeSymbols(simplified).length > 0) {
      return null;
    }
    try {
      const value = simplified.compile().evaluate();
      return typeof value === 'number' && Number.isFinite(value) ? value : null;
    } catch {
      return null;
    }
  }


  protected charge(): boolean {
    this.limit ??= this.context.consume('rewrite-steps');
    this.limit ??= this.context.consume('total-work');
    return this.limit === null;
  }


  protected rational(
    node: MathNode,
    target: string,
    domain: 'real' | 'complex' = 'real'
  ): RationalPolynomial | null {
    const algebra = this.dependencies.symbolicKernel.symbolic.algebra;
    if (algebra.dependsOn(node, [target])) {
      let containsOperator = false;
      node.traverse((candidate) => {
        if (isOperatorNode(candidate)) {
          containsOperator = true;
        }
      });
      if (containsOperator && !this.charge()) {
        return null;
      }
    }

    const result = algebra.rational(node, {
      generators: [target],
      domain,
      mode: 'conditional',
      algebraLimits: this.algebraLimits()
    });
    if (result.kind === 'limit') {
      this.limit ??= limitResult(target, mapAlgebraLimit(result.limit));
      return null;
    }
    if (result.kind === 'not-representable') {
      return null;
    }

    return Object.freeze({
      numeratorView: result.view.numerator,
      denominatorView: result.view.denominator,
      numerator: univariate(result.view.numerator),
      denominator: univariate(result.view.denominator)
    });
  }


  /**
   * The residual numerator N_l * D_r - N_r * D_l as a shared sparse-polynomial
   * view. Coefficient arithmetic is exact (Chapter 9): the former private map
   * arithmetic simplified products with MathJS simplifyCore, which turns
   * 1e-17 * 1 into 0.
   */
  protected residual(
    left: RationalPolynomial,
    right: RationalPolynomial,
    target: string,
    domain: 'real' | 'complex'
  ): Polynomial | null {
    // Legacy budget parity: two cross products and one subtraction.
    if (!this.charge() || !this.charge() || !this.charge()) {
      return null;
    }
    const nodes = this.dependencies.symbolicKernel.symbolic.nodes;
    const cross = nodes.operator('-', 'subtract', [
      nodes.operator('*', 'multiply', [left.numeratorView.rebuild(), right.denominatorView.rebuild()]),
      nodes.operator('*', 'multiply', [right.numeratorView.rebuild(), left.denominatorView.rebuild()])
    ]);
    const view = this.dependencies.symbolicKernel.symbolic.algebra.polynomial(cross, {
      generators: [target],
      domain,
      mode: 'conditional',
      algebraLimits: this.algebraLimits()
    });
    if (view.kind === 'limit') {
      this.limit ??= limitResult(target, mapAlgebraLimit(view.limit));
      return null;
    }
    return view.kind === 'view' ? univariate(view.view) : null;
  }


  protected algebraLimits() {
    return {
      maximumNodes: this.context.limits.inputNodes,
      maximumDepth: this.context.limits.recursionDepth,
      maximumDegree: 1_000_000,
      maximumMonomials: Math.max(1, this.context.limits.symbolicExpressionNodes),
      maximumConvolutions: this.context.limits.totalWork,
      maximumRebuildNodes: Math.max(1, this.context.limits.symbolicExpressionNodes)
    };
  }


  protected polynomialNode(polynomial: Polynomial, target: string): MathNode {
    const terms = [...polynomial.entries()]
      .sort(([left], [right]) => left - right)
      .map(([degree, coefficient]) => {
        if (degree === 0) {
          return coefficient;
        }
        const variable = new this.dependencies.SymbolNode(target);
        const power = degree === 1
          ? variable
          : this.operator('^', 'pow', [variable, this.constant(degree)]);
        return this.operator('*', 'multiply', [coefficient, power]);
      });
    return terms.reduce<MathNode>(
      (sum, term) => this.operator('+', 'add', [sum, term]),
      this.constant(0)
    );
  }


  protected solution(
    equation: EqualityNode,
    target: string,
    candidate: MathNode,
    conditions: readonly Condition[],
    tolerance: number,
    exact = true
  ): Solution | null {
    // Exact radicals are presented before verification and deduplication.
    if (exact) {
      candidate = normalizeRadicals(candidate, this.dependencies.symbolicKernel.symbolic.nodes);
    }
    const rawConditions = [
      ...conditions.map((condition) => this.dependencies.symbolicKernel.condition(
        condition.kind,
        this.dependencies.symbolicKernel.substitute(
          condition.expression,
          target,
          candidate
        )
      )),
      ...this.dependencies.symbolicKernel.conditionsForDefinedness(
        this.dependencies.symbolicKernel.substitute(
          equation.lhs,
          target,
          candidate
        )
      ),
      ...this.dependencies.symbolicKernel.conditionsForDefinedness(
        this.dependencies.symbolicKernel.substitute(
          equation.rhs,
          target,
          candidate
        )
      )
    ];
    if (!exact && rawConditions.some((condition) => {
      const value = this.numericValue(condition.expression);
      if (value === null) {
        return false;
      }
      return approximateConditionViolated(condition.kind, value, tolerance);
    })) {
      return null;
    }
    const normalized = this.dependencies.symbolicKernel.normalizeConditions(rawConditions);
    if (normalized.contradictory) {
      return null;
    }
    const verification = this.dependencies.symbolicKernel.verify(
      equation,
      target,
      candidate,
      normalized.conditions,
      tolerance
    );
    let value = this.dependencies.symbolicKernel.simplify(candidate);
    if (this.numericValue(value) === 0) {
      value = this.constant(0);
    }
    // Solution values must print as source text that re-parses to the same value.
    value = printSafe(
      exact ? normalizeRadicals(value, this.dependencies.symbolicKernel.symbolic.nodes) : value,
      this.dependencies.symbolicKernel.symbolic.nodes
    );
    return verification.status === 'rejected' ? null : Object.freeze({
      value,
      conditions: normalized.conditions,
      exact,
      verification
    });
  }


  protected chargeSymbolicNodes(...nodes: readonly MathNode[]): boolean {
    let count = 0;
    for (const node of nodes) {
      node.traverse(() => { count += 1; });
    }
    this.limit ??= this.context.consume('symbolic-expression-nodes', count);
    this.limit ??= this.context.consume('total-work', count);
    return this.limit === null;
  }
}
