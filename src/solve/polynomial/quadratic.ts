// Affine and quadratic polynomial solving (real and complex symbolic).
import {createSearchScope, DEFAULT_SOLVE_TOLERANCE} from '../../solve-types.js';
import type {
  Condition,
  Solution,
  SolveOptions,
  SolveResult
} from '../../solve-types.js';
import type {EqualityNode} from '../../types.js';
import {PolynomialSolverCore} from './core.js';
import {contradiction} from './core.js';
import type {Polynomial} from './core.js';

export abstract class QuadraticPolynomialSolver extends PolynomialSolverCore {
  protected complexSymbolicQuadraticSolutions(
    equation: EqualityNode,
    target: string,
    residual: Polynomial,
    domainConditions: readonly Condition[]
  ): SolveResult {
    const a = residual.get(2)!;
    const b = residual.get(1) ?? this.constant(0);
    const c = residual.get(0) ?? this.constant(0);
    const discriminant = this.dependencies.symbolicKernel.simplify(
      this.subtractNodes(
        this.powerNode(b, 2),
        this.multiplyNodes(this.constant(4), this.multiplyNodes(a, c))
      )
    );
    const conditions = this.dependencies.symbolicKernel.normalizeConditions([
      ...domainConditions,
      this.dependencies.symbolicKernel.condition('nonzero', a)
    ]);
    if (conditions.contradictory) {
      return contradiction(target, domainConditions);
    }
    const denominator = this.multiplyNodes(this.constant(2), a);
    const negativeB = this.negateNode(b);
    const squareRoot = this.function('sqrt', [discriminant]);
    const candidates = [
      this.divideNodes(this.addNodes(negativeB, squareRoot), denominator),
      this.divideNodes(this.subtractNodes(negativeB, squareRoot), denominator)
    ];
    this.limit ??= this.context.consume('branches', candidates.length);
    if (this.limit) {
      return this.limit;
    }
    const unique = new Map<string, Solution>();
    for (const candidate of candidates) {
      this.limit ??= this.context.consume('candidates');
      if (this.limit) {
        return this.limit;
      }
      const value = this.algebraicSimplify(candidate);
      const key = value.toString({parenthesis: 'all'});
      unique.set(key, Object.freeze({
        value,
        conditions: conditions.conditions,
        exact: true,
        verification: Object.freeze({
          status: 'proven',
          evidence: Object.freeze({method: 'construction'})
        })
      }));
    }
    return Object.freeze({
      kind: 'partial',
      target,
      solutions: Object.freeze([...unique.values()]),
      remainder: equation,
      reason: 'verification-inconclusive',
      scope: createSearchScope('complex', 'partial')
    });
  }


  protected quadraticSolutions(
    equation: EqualityNode,
    target: string,
    residual: Polynomial,
    domainConditions: readonly Condition[],
    options?: SolveOptions
  ): SolveResult {
    const a = residual.get(2)!;
    const b = residual.get(1) ?? this.constant(0);
    const c = residual.get(0) ?? this.constant(0);
    const aValue = this.numericValue(a);
    const discriminant = this.dependencies.symbolicKernel.simplify(
      this.operator('-', 'subtract', [
        this.powerNode(b, 2),
        this.operator('*', 'multiply', [
          this.constant(4),
          this.operator('*', 'multiply', [a, c])
        ])
      ])
    );
    const discriminantValue = this.numericValue(discriminant);
    if (discriminantValue !== null && discriminantValue < 0) {
      return contradiction(target, domainConditions);
    }

    const commonConditions = [...domainConditions];
    if (aValue === null) {
      commonConditions.push(this.dependencies.symbolicKernel.condition('nonzero', a));
    }
    if (discriminantValue === null) {
      commonConditions.push(this.dependencies.symbolicKernel.condition(
        'nonnegative',
        discriminant
      ));
    }
    const denominator = this.operator('*', 'multiply', [this.constant(2), a]);
    const negativeB = this.negateNode(b);
    const root = this.function('sqrt', [discriminant]);
    const candidates = discriminantValue === 0
      ? [this.operator('/', 'divide', [negativeB, denominator])]
      : [
        this.operator('/', 'divide', [
          this.operator('+', 'add', [negativeB, root]),
          denominator
        ]),
        this.operator('/', 'divide', [
          this.operator('-', 'subtract', [negativeB, root]),
          denominator
        ])
      ];
    if (candidates.length > 1) {
      this.limit ??= this.context.consume('branches', candidates.length);
      if (this.limit) {
        return this.limit;
      }
    }

    const unique = new Map<string, Solution>();
    for (const candidate of candidates) {
      this.limit ??= this.context.consume('candidates');
      if (this.limit) {
        return this.limit;
      }
      const solution = this.solution(
        equation,
        target,
        candidate,
        commonConditions,
        options?.tolerance ?? DEFAULT_SOLVE_TOLERANCE
      );
      if (solution) {
        unique.set(
          this.dependencies.symbolicKernel.canonicalKey(solution.value),
          solution
        );
      }
    }
    const solutions = Object.freeze([...unique.values()].sort((left, right) =>
      this.dependencies.symbolicKernel.canonicalKey(left.value)
        .localeCompare(this.dependencies.symbolicKernel.canonicalKey(right.value))
    ));
    if (solutions.length === 0) {
      return contradiction(target, domainConditions);
    }
    const conditional =
      aValue === null ||
      discriminantValue === null ||
      solutions.some((solution) => solution.verification.status !== 'proven');
    if (conditional) {
      return Object.freeze({
        kind: 'partial',
        target,
        solutions,
        remainder: equation,
        reason: 'verification-inconclusive'
      });
    }
    return Object.freeze({kind: 'finite', target, solutions});
  }
}
