import {withHelp} from './help/documentation.js';
import {polynomialSolveDoc} from './help/catalog.js';
import type {MathNode} from 'mathjs';
import {SolverContext} from './budget.js';
import {customFactory} from './custom-factory.js';
import {classifySolutions, presentResult} from './solve/conditions.js';
import {DEFAULT_SOLVE_TOLERANCE, unsupportedResult} from './solve-types.js';
import type {
  Condition,
  FiniteSolutions,
  PartialResult,
  SolveOptions,
  SolveResult
} from './solve-types.js';
import type {EqualityNode} from './types.js';
import {FactorizationPolynomialSolver} from './solve/polynomial/factorization.js';
import {identity, contradiction} from './solve/polynomial/core.js';
import type {Polynomial, PolynomialDependencies} from './solve/polynomial/core.js';

export {approximateConditionViolated} from './solve/polynomial/core.js';

export class PolynomialEngine extends FactorizationPolynomialSolver {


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
    const staged = this.factorizationStage(
      equation,
      target,
      residual,
      degree,
      domain.conditions,
      options,
      complexDomain
    );
    const result = staged.result ?? this.dispatchResidual(
      equation,
      target,
      residual,
      degree,
      domain.conditions,
      options,
      complexDomain
    );
    const outcomes = [...(staged.steps ?? []), ...(staged.skipped ? [staged.skipped] : [])];
    return outcomes.length > 0 && options?.diagnostics
      ? Object.freeze({
        ...result,
        diagnostics: Object.freeze({steps: Object.freeze([
          ...(result.diagnostics?.steps ?? []),
          ...outcomes.map((outcome) => Object.freeze({stage: 'analysis', rule: 'exact-factorization', outcome}))
        ])})
      }) as SolveResult
      : result;
  }


  /** The pre-E2.2 dispatch on the whole residual by degree and domain. */
  protected dispatchResidual(
    equation: EqualityNode,
    target: string,
    residual: Polynomial,
    degree: number,
    domainConditions: readonly Condition[],
    options: SolveOptions | undefined,
    complexDomain: boolean
  ): SolveResult {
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
        domainConditions,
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
        domainConditions,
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
          domainConditions
        );
      }
      return this.quadraticSolutions(
        equation,
        target,
        residual,
        domainConditions,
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
        domainConditions,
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
        domainConditions,
        options
      );
    }

    const coefficient = residual.get(1)!;
    const constant = residual.get(0) ?? this.constant(0);
    const coefficientValue = this.numericValue(coefficient);
    if (coefficientValue === 0) {
      return this.numericValue(constant) === 0
        ? identity(target, domainConditions)
        : contradiction(target, domainConditions);
    }
    const candidate = this.operator('/', 'divide', [
      this.negateNode(constant),
      coefficient
    ]);
    const conditions = coefficientValue === null
      ? [...domainConditions, this.dependencies.symbolicKernel.condition(
        'nonzero',
        coefficient
      )]
      : domainConditions;
    const solution = this.solution(
      equation,
      target,
      candidate,
      conditions,
      options?.tolerance ?? DEFAULT_SOLVE_TOLERANCE
    );
    if (!solution) {
      return contradiction(target, domainConditions);
    }
    return classifySolutions({
      target,
      equation,
      solutions: Object.freeze([solution]),
      excluded: this.leadingExclusion(coefficient)
    });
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

export const createPolynomialSolve = /* @__PURE__ */ withHelp(customFactory(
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
    ) => presentResult(
      engine.solve(equation, target, options, maximumDegree),
      equation,
      options,
      (rawDependencies as unknown as PolynomialDependencies).symbolicKernel
    );
  }
), polynomialSolveDoc);
