// Affine and quadratic polynomial solving (real and complex symbolic).
import {createSearchScope, DEFAULT_SOLVE_TOLERANCE} from '../../solve-types.js';
import type {
  Condition,
  Solution,
  SolveOptions,
  SolveResult
} from '../../solve-types.js';
import type {MathNode} from 'mathjs';
import type {EqualityNode} from '../../types.js';
import {PolynomialSolverCore} from './core.js';
import {exactRationalValue} from '../../core/exact-rational.js';
import type {ExactRational} from '../../core/exact-rational.js';
import {fromRationals, toNode} from '../../algebra/univariate.js';
import {classifySolutions} from '../conditions.js';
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
      excluded: Object.freeze(this.leadingExclusion(a)),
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
    let a = residual.get(2)!;
    let b = residual.get(1) ?? this.constant(0);
    const c = residual.get(0) ?? this.constant(0);
    const aValue = this.numericValue(a);
    // E2.2 (review Q): with exactly rational coefficients the discriminant's sign
    // and zero are decided in bigint arithmetic, never by a rounded float, on
    // every route. Other coefficients keep the float decision (a known gap).
    const exact = [a, b, c].map((coefficient) => exactRationalValue(coefficient));
    let discriminant: MathNode;
    let discriminantSign: number | null;
    if (exact.every((value) => value !== null)) {
      const [ea, eb, ec] = exact as [ExactRational, ExactRational, ExactRational];
      // D = b^2 - 4ac over the common denominator b.d^2 * a.d * c.d.
      const numerator = eb.numerator * eb.numerator * ea.denominator * ec.denominator -
        4n * ea.numerator * ec.numerator * eb.denominator * eb.denominator;
      const denominator = eb.denominator * eb.denominator * ea.denominator * ec.denominator;
      discriminantSign = numerator === 0n ? 0 : numerator > 0n ? 1 : -1;
      const nodes = this.dependencies.symbolicKernel.symbolic.nodes;
      const constant = (value: ExactRational) => toNode(fromRationals([value]), target, nodes);
      discriminant = constant({numerator, denominator});
      a = constant(ea);
      b = constant(eb);
    } else {
      discriminant = this.dependencies.symbolicKernel.simplify(
        this.operator('-', 'subtract', [
          this.powerNode(b, 2),
          this.operator('*', 'multiply', [
            this.constant(4),
            this.operator('*', 'multiply', [a, c])
          ])
        ])
      );
      const value = this.numericValue(discriminant);
      discriminantSign = value === null ? null : Math.sign(value);
    }
    if (discriminantSign !== null && discriminantSign < 0) {
      return contradiction(target, domainConditions);
    }

    const commonConditions = [...domainConditions];
    if (aValue === null) {
      commonConditions.push(this.dependencies.symbolicKernel.condition('nonzero', a));
    }
    if (discriminantSign === null) {
      commonConditions.push(this.dependencies.symbolicKernel.condition(
        'nonnegative',
        discriminant
      ));
    }
    const denominator = this.operator('*', 'multiply', [this.constant(2), a]);
    const negativeB = this.negateNode(b);
    const root = this.function('sqrt', [discriminant]);
    const candidates = discriminantSign === 0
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
    // A symbolic discriminant is not a gap: each root carries nonnegative(D), so
    // the conditional set is complete. A symbolic leading coefficient excludes
    // the a = 0 (linear) case.
    return classifySolutions({target, equation, solutions, excluded: this.leadingExclusion(a)});
  }
}
