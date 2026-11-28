import type {MathNode} from 'mathjs';
import {SolverContext} from './budget.js';
import {customFactory} from './custom-factory.js';
import {DEFAULT_SOLVE_TOLERANCE, unsupportedResult} from './solve-types.js';
import type {
  FiniteSolutions,
  PartialResult,
  SolveOptions,
  SolveResult
} from './solve-types.js';
import type {EqualityNode} from './types.js';
import {NumericPolynomialSolver} from './solve/polynomial/numeric.js';
import {identity, contradiction} from './solve/polynomial/core.js';
import type {PolynomialDependencies} from './solve/polynomial/core.js';

export {approximateConditionViolated} from './solve/polynomial/core.js';

export class PolynomialEngine extends NumericPolynomialSolver {


  solve(
    equation: EqualityNode,
    target: string,
    options?: SolveOptions,
    maximumDegree?: number
  ): SolveResult {
    const complexDomain = options?.domain === 'complex';
    if (complexDomain && options?.interval) {
      return unsupportedResult(target, 'unsupported-domain');
    }
    this.context = new SolverContext(target, options);
    this.limit = this.context.preflight(equation);
    if (this.limit) {
      return this.limit;
    }
    const algebraDomain = complexDomain ? 'complex' : 'real';
    const left = this.rational(equation.lhs, target, algebraDomain);
    const right = this.rational(equation.rhs, target, algebraDomain);
    if (this.limit) {
      return this.limit;
    }
    if (!left || !right) {
      return unsupportedResult(target, 'no-rule');
    }
    const residual = this.residual(left, right, target, algebraDomain);
    if (this.limit) {
      return this.limit;
    }
    if (!residual) {
      return unsupportedResult(target, 'no-rule');
    }
    const degree = Math.max(-1, ...residual.keys());
    if (maximumDegree !== undefined && degree > maximumDegree) {
      return unsupportedResult(target, 'no-rule');
    }
    const rawDomainConditions = [
      ...this.dependencies.symbolicKernel.conditionsForDefinedness(equation.lhs),
      ...this.dependencies.symbolicKernel.conditionsForDefinedness(equation.rhs)
    ];
    const domain = this.dependencies.symbolicKernel.normalizeConditions(
      complexDomain
        ? rawDomainConditions.filter((condition) =>
          condition.kind === 'nonzero' || condition.kind === 'defined'
        )
        : rawDomainConditions
    );
    if (domain.contradictory) {
      return contradiction(target);
    }
    if (degree <= 0) {
      const constant = residual.get(0) ?? this.constant(0);
      const value = this.numericValue(constant);
      if (value === 0) {
        return identity(target, domain.conditions);
      }
      if (value !== null) {
        return contradiction(target, domain.conditions);
      }
      return unsupportedResult(target, 'no-rule');
    }
    const coefficientsAreNumeric = [...residual.values()].every((coefficient) =>
      this.numericValue(coefficient) !== null
    );
    if (complexDomain && degree >= 2 && coefficientsAreNumeric) {
      const degreeLimit = this.context.checkNumericPolynomialDegree(degree);
      if (degreeLimit) {
        return degreeLimit;
      }
      return this.numericPolynomialSolutions(
        equation,
        target,
        residual,
        degree,
        domain.conditions,
        options
      );
    }
    if (degree > 4) {
      if (!coefficientsAreNumeric) {
        const degreeLimit = this.context.checkPolynomialDegree(degree);
        return degreeLimit ?? unsupportedResult(target, 'no-rule');
      }
      const degreeLimit = this.context.checkNumericPolynomialDegree(degree);
      if (degreeLimit) {
        return degreeLimit;
      }
      return this.numericPolynomialSolutions(
        equation,
        target,
        residual,
        degree,
        domain.conditions,
        options
      );
    }
    const polynomialDegreeLimit = this.context.checkPolynomialDegree(degree);
    if (polynomialDegreeLimit) {
      return polynomialDegreeLimit;
    }
    if (degree === 2) {
      if (complexDomain) {
        return this.complexSymbolicQuadraticSolutions(
          equation,
          target,
          residual,
          domain.conditions
        );
      }
      return this.quadraticSolutions(
        equation,
        target,
        residual,
        domain.conditions,
        options
      );
    }
    if (degree === 3) {
      if (complexDomain) {
        return unsupportedResult(target, 'no-rule');
      }
      return this.cubicSolutions(
        equation,
        target,
        residual,
        domain.conditions,
        options
      );
    }
    if (degree === 4) {
      if (complexDomain) {
        return unsupportedResult(target, 'no-rule');
      }
      return this.quarticSolutions(
        equation,
        target,
        residual,
        domain.conditions,
        options
      );
    }

    const coefficient = residual.get(1)!;
    const constant = residual.get(0) ?? this.constant(0);
    const coefficientValue = this.numericValue(coefficient);
    if (coefficientValue === 0) {
      return this.numericValue(constant) === 0
        ? identity(target, domain.conditions)
        : contradiction(target, domain.conditions);
    }
    const candidate = this.operator('/', 'divide', [
      this.negateNode(constant),
      coefficient
    ]);
    const conditions = coefficientValue === null
      ? [...domain.conditions, this.dependencies.symbolicKernel.condition(
        'nonzero',
        coefficient
      )]
      : domain.conditions;
    const solution = this.solution(
      equation,
      target,
      candidate,
      conditions,
      options?.tolerance ?? DEFAULT_SOLVE_TOLERANCE
    );
    if (!solution) {
      return contradiction(target, domain.conditions);
    }
    const solutions = Object.freeze([solution]);
    if (
      coefficientValue === null ||
      solution.verification.status !== 'proven'
    ) {
      const partial: PartialResult = Object.freeze({
        kind: 'partial',
        target,
        solutions,
        remainder: equation,
        reason: 'verification-inconclusive'
      });
      return partial;
    }
    const finite: FiniteSolutions = Object.freeze({
      kind: 'finite',
      target,
      solutions
    });
    return finite;
  }


  debugPolynomial(node: MathNode, target: string): string | null {
    this.context = new SolverContext(target);
    this.limit = null;
    const rational = this.rational(node, target);
    return rational
      ? this.polynomialNode(rational.numerator, target).toString()
      : null;
  }
}

export const createPolynomialSolve = customFactory(
  'polynomialSolve',
  [
    'ConstantNode',
    'complex',
    'EqualityNode',
    'FunctionNode',
    'OperatorNode',
    'simplify',
    'SymbolNode',
    'symbolicKernel'
  ],
  (rawDependencies) => {
    const engine = new PolynomialEngine(
      rawDependencies as unknown as PolynomialDependencies
    );
    return (
      equation: EqualityNode,
      target: string,
      options?: SolveOptions,
      maximumDegree?: number
    ) => engine.solve(equation, target, options, maximumDegree);
  }
);
