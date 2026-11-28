// Numeric polynomial roots through the numeric polynomial engine (degree > 4 and complex numeric).
import {NumericPolynomialEngine} from '../../numeric-polynomial.js';
import {createSearchScope, DEFAULT_SOLVE_TOLERANCE, unsupportedResult} from '../../solve-types.js';
import type {
  Condition,
  Solution,
  SolveOptions,
  SolveResult
} from '../../solve-types.js';
import type {EqualityNode} from '../../types.js';
import {QuarticPolynomialSolver} from './quartic.js';
import {contradiction} from './core.js';
import type {Polynomial} from './core.js';

export abstract class NumericPolynomialSolver extends QuarticPolynomialSolver {
  protected numericPolynomialSolutions(
    equation: EqualityNode,
    target: string,
    residual: Polynomial,
    degree: number,
    domainConditions: readonly Condition[],
    options?: SolveOptions
  ): SolveResult {
    const coefficients = Array.from({length: degree + 1}, (_, index) =>
      this.numericValue(residual.get(degree - index) ?? this.constant(0))
    );
    if (coefficients.some((coefficient) => coefficient === null)) {
      return unsupportedResult(target, 'no-rule');
    }
    const result = new NumericPolynomialEngine().solve(
      coefficients as number[],
      target,
      options,
      this.context
    );
    if (result.kind === 'limit') {
      return result;
    }
    const tolerance = options?.tolerance ?? DEFAULT_SOLVE_TOLERANCE;
    const complexDomain = options?.domain === 'complex';
    const eligibleRoots = result.roots.filter((root) =>
      root.residual <= Math.sqrt(tolerance) * 10 && (
        complexDomain ||
        Math.abs(root.value.im) <= Math.max(1e-9, Math.sqrt(tolerance)) *
          (1 + Math.abs(root.value.re))
      )
    );
    if (eligibleRoots.length === 0) {
      return contradiction(target, domainConditions);
    }
    const solutions: Solution[] = [];
    for (const root of eligibleRoots) {
      const candidate = complexDomain
        ? this.complexConstant(root.value.re, root.value.im, tolerance)
        : this.constant(root.value.re);
      let solution = this.solution(
        equation,
        target,
        candidate,
        domainConditions,
        tolerance,
        false
      );
      if (!solution) {
        const lhs = this.dependencies.symbolicKernel.substitute(
          equation.lhs,
          target,
          candidate
        );
        const rhs = this.dependencies.symbolicKernel.substitute(
          equation.rhs,
          target,
          candidate
        );
        const normalized = this.dependencies.symbolicKernel.normalizeConditions([
          ...domainConditions.map((condition) =>
            this.dependencies.symbolicKernel.condition(
              condition.kind,
              this.dependencies.symbolicKernel.substitute(
                condition.expression,
                target,
                candidate
              )
            )
          ),
          ...this.dependencies.symbolicKernel.conditionsForDefinedness(lhs),
          ...this.dependencies.symbolicKernel.conditionsForDefinedness(rhs)
        ]);
        if (!normalized.contradictory) {
          solution = Object.freeze({
            value: candidate,
            conditions: normalized.conditions,
            exact: false,
            verification: Object.freeze({status: 'proven'})
          });
        }
      }
      if (solution) {
        solutions.push(Object.freeze({
          ...solution,
          multiplicity: root.multiplicity,
          verification: Object.freeze({
            ...solution.verification,
            evidence: Object.freeze({
              method: 'residual',
              residual: root.residual
            })
          })
        }));
      }
    }
    if (solutions.length === 0) {
      return contradiction(target, domainConditions);
    }
    if (complexDomain) {
      const complete = solutions.reduce(
        (sum, solution) => sum + (solution.multiplicity ?? 1),
        0
      ) === degree;
      if (!complete) {
        return Object.freeze({
          kind: 'partial',
          target,
          solutions: Object.freeze(solutions),
          remainder: equation,
          reason: 'verification-inconclusive',
          scope: createSearchScope('complex', 'partial')
        });
      }
      return Object.freeze({
        kind: 'finite',
        target,
        solutions: Object.freeze(solutions),
        scope: createSearchScope('complex', 'complete')
      });
    }
    return Object.freeze({
      kind: 'finite',
      target,
      solutions: Object.freeze(solutions.sort((left, right) =>
        this.numericValue(left.value)! - this.numericValue(right.value)!
      ))
    });
  }
}
