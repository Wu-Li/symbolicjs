// Quartic polynomial solving: biquadratic and Ferrari constructions with certificates.
import type {MathNode} from 'mathjs';
import {nodeSymbols} from '../../analysis.js';
import {DEFAULT_SOLVE_TOLERANCE} from '../../solve-types.js';
import type {
  Condition,
  LimitResult,
  PolynomialConstructionCertificate,
  QuarticConstructionCertificate,
  Solution,
  SolveOptions,
  SolveResult
} from '../../solve-types.js';
import type {EqualityNode} from '../../types.js';
import {CubicPolynomialSolver} from './cubic.js';
import {contradiction, numericIncomplete} from './core.js';
import type {Polynomial, QuarticCandidateSpecification} from './core.js';

export abstract class QuarticPolynomialSolver extends CubicPolynomialSolver {
  protected quarticCertificate(
    branch: QuarticConstructionCertificate['branch'],
    coefficients: readonly [MathNode, MathNode, MathNode, MathNode, MathNode],
    p: MathNode,
    q: MathNode,
    r: MathNode,
    resolventRoot?: MathNode
  ): QuarticConstructionCertificate {
    return Object.freeze({
      kind: 'quartic',
      branch,
      coefficients: Object.freeze([...coefficients]) as readonly [
        MathNode,
        MathNode,
        MathNode,
        MathNode,
        MathNode
      ],
      depressedQuadraticCoefficient: p,
      depressedLinearCoefficient: q,
      depressedConstant: r,
      ...(resolventRoot === undefined ? {} : {resolventRoot})
    });
  }


  protected quarticConstructionSolution(
    equation: EqualityNode,
    target: string,
    candidate: MathNode,
    conditions: readonly Condition[],
    certificate: PolynomialConstructionCertificate,
    exact: boolean,
    tolerance: number,
    multiplicity = 1
  ): Solution | null {
    const value = exact
      ? this.dependencies.symbolicKernel.simplify(candidate)
      : this.algebraicSimplify(candidate);
    if (!this.chargeSymbolicNodes(value)) {
      return null;
    }
    if (!exact) {
      const solution = this.solution(
        equation,
        target,
        value,
        conditions,
        tolerance,
        false
      );
      return solution && Object.freeze({...solution, multiplicity, certificate});
    }
    const normalized = this.dependencies.symbolicKernel.normalizeConditions([
      ...conditions,
      ...this.dependencies.symbolicKernel.conditionsForDefinedness(value)
    ]);
    if (normalized.contradictory) {
      return null;
    }
    return Object.freeze({
      value,
      conditions: normalized.conditions,
      exact: true,
      verification: Object.freeze({
        status: 'proven',
        evidence: Object.freeze({method: 'construction'})
      }),
      multiplicity,
      certificate
    });
  }


  protected liftBiquadraticRoot(
    specifications: QuarticCandidateSpecification[],
    z: MathNode,
    conditions: readonly Condition[],
    shift: MathNode,
    certificate: QuarticConstructionCertificate,
    zMultiplicity: number,
    tolerance: number
  ): void {
    const zValue = this.numericValue(z);
    const condition = (kind: Condition['kind'], expression: MathNode) =>
      this.dependencies.symbolicKernel.condition(kind, expression);
    const appendPair = (pairConditions: readonly Condition[]): void => {
      const root = this.function('sqrt', [z]);
      specifications.push({
        candidate: this.subtractNodes(root, shift),
        conditions: pairConditions,
        certificate,
        multiplicity: zMultiplicity
      });
      specifications.push({
        candidate: this.subtractNodes(this.negateNode(root), shift),
        conditions: pairConditions,
        certificate,
        multiplicity: zMultiplicity
      });
    };
    const appendZero = (zeroConditions: readonly Condition[]): void => {
      specifications.push({
        candidate: this.negateNode(shift),
        conditions: zeroConditions,
        certificate,
        multiplicity: 2 * zMultiplicity
      });
    };
    if (zValue === null) {
      appendPair([...conditions, condition('positive', z)]);
      appendZero([...conditions, condition('zero', z)]);
    } else if (zValue > tolerance) {
      appendPair(conditions);
    } else if (Math.abs(zValue) <= tolerance) {
      appendZero(conditions);
    }
  }


  protected biquadraticSpecifications(
    coefficients: readonly [MathNode, MathNode, MathNode, MathNode, MathNode],
    p: MathNode,
    q: MathNode,
    r: MathNode,
    shift: MathNode,
    conditions: readonly Condition[],
    tolerance: number
  ): QuarticCandidateSpecification[] {
    const specifications: QuarticCandidateSpecification[] = [];
    const discriminant = this.algebraicSimplify(this.subtractNodes(
      this.powerNode(p, 2),
      this.multiplyNodes(this.constant(4), r)
    ));
    const discriminantValue = this.numericValue(discriminant);
    if (discriminantValue !== null && discriminantValue < -tolerance) {
      return specifications;
    }
    const certificate = this.quarticCertificate(
      'biquadratic',
      coefficients,
      p,
      q,
      r
    );
    const center = this.divideNodes(this.negateNode(p), this.constant(2));
    const condition = (kind: Condition['kind'], expression: MathNode) =>
      this.dependencies.symbolicKernel.condition(kind, expression);
    const appendDistinct = (branchConditions: readonly Condition[]): void => {
      const root = this.function('sqrt', [discriminant]);
      const denominator = this.constant(2);
      this.liftBiquadraticRoot(
        specifications,
        this.divideNodes(this.addNodes(this.negateNode(p), root), denominator),
        branchConditions,
        shift,
        certificate,
        1,
        tolerance
      );
      this.liftBiquadraticRoot(
        specifications,
        this.divideNodes(this.subtractNodes(this.negateNode(p), root), denominator),
        branchConditions,
        shift,
        certificate,
        1,
        tolerance
      );
    };
    if (discriminantValue === null) {
      appendDistinct([...conditions, condition('positive', discriminant)]);
      this.liftBiquadraticRoot(
        specifications,
        center,
        [...conditions, condition('zero', discriminant)],
        shift,
        certificate,
        2,
        tolerance
      );
    } else if (discriminantValue > tolerance) {
      appendDistinct(conditions);
    } else {
      this.liftBiquadraticRoot(
        specifications,
        center,
        conditions,
        shift,
        certificate,
        2,
        tolerance
      );
    }
    return specifications;
  }


  protected selectResolventSolutions(
    result: SolveResult,
    tolerance: number
  ): readonly Solution[] {
    if (result.kind !== 'finite' && result.kind !== 'partial') {
      return [];
    }
    const numeric = result.solutions.map((solution) => ({
      solution,
      value: this.numericValue(solution.value)
    }));
    if (numeric.every((entry) => entry.value !== null)) {
      const positive = numeric.filter((entry) => entry.value! > tolerance)
        .sort((left, right) => left.value! - right.value!);
      return positive.length === 0
        ? []
        : [positive[positive.length - 1]!.solution];
    }
    const selected: Solution[] = [];
    let selectedThreeReal = false;
    for (const solution of result.solutions) {
      const certificate = solution.certificate;
      if (!certificate || certificate.kind !== 'cubic') {
        continue;
      }
      if (certificate.branch === 'three-real') {
        if (!selectedThreeReal) {
          selected.push(solution);
          selectedThreeReal = true;
        }
      } else if (
        certificate.branch !== 'simple-and-double' ||
        solution.multiplicity !== 2
      ) {
        selected.push(solution);
      }
    }
    return selected;
  }


  protected liftFerrariQuadratic(
    specifications: QuarticCandidateSpecification[],
    center: MathNode,
    discriminant: MathNode,
    conditions: readonly Condition[],
    shift: MathNode,
    certificate: QuarticConstructionCertificate,
    tolerance: number
  ): void {
    const discriminantValue = this.numericValue(discriminant);
    const condition = (kind: Condition['kind'], expression: MathNode) =>
      this.dependencies.symbolicKernel.condition(kind, expression);
    const appendPair = (branchConditions: readonly Condition[]): void => {
      const root = this.function('sqrt', [discriminant]);
      specifications.push({
        candidate: this.subtractNodes(
          this.divideNodes(this.addNodes(center, root), this.constant(2)),
          shift
        ),
        conditions: branchConditions,
        certificate
      });
      specifications.push({
        candidate: this.subtractNodes(
          this.divideNodes(this.subtractNodes(center, root), this.constant(2)),
          shift
        ),
        conditions: branchConditions,
        certificate
      });
    };
    const appendRepeated = (branchConditions: readonly Condition[]): void => {
      specifications.push({
        candidate: this.subtractNodes(
          this.divideNodes(center, this.constant(2)),
          shift
        ),
        conditions: branchConditions,
        certificate,
        multiplicity: 2
      });
    };
    if (discriminantValue === null) {
      appendPair([...conditions, condition('positive', discriminant)]);
      appendRepeated([...conditions, condition('zero', discriminant)]);
    } else if (discriminantValue > tolerance) {
      appendPair(conditions);
    } else if (Math.abs(discriminantValue) <= tolerance) {
      appendRepeated(conditions);
    }
  }


  protected ferrariSpecifications(
    coefficients: readonly [MathNode, MathNode, MathNode, MathNode, MathNode],
    p: MathNode,
    q: MathNode,
    r: MathNode,
    shift: MathNode,
    conditions: readonly Condition[],
    tolerance: number,
    options?: SolveOptions
  ): QuarticCandidateSpecification[] | LimitResult {
    let resolventTarget = '__symbolicjs_quartic_resolvent';
    const usedSymbols = new Set(coefficients.flatMap((coefficient) =>
      nodeSymbols(coefficient)
    ));
    while (usedSymbols.has(resolventTarget)) {
      resolventTarget += '_';
    }
    const resolvent: Polynomial = new Map([
      [3, this.constant(1)],
      [2, this.multiplyNodes(this.constant(2), p)],
      [1, this.subtractNodes(
        this.powerNode(p, 2),
        this.multiplyNodes(this.constant(4), r)
      )],
      [0, this.negateNode(this.powerNode(q, 2))]
    ]);
    const resolventEquation = new this.dependencies.EqualityNode(
      this.polynomialNode(resolvent, resolventTarget),
      this.constant(0)
    );
    const result = this.cubicSolutions(
      resolventEquation,
      resolventTarget,
      resolvent,
      conditions,
      options
    );
    if (result.kind === 'limit') {
      return result;
    }
    const resolventSolutions = this.selectResolventSolutions(result, tolerance);
    const specifications: QuarticCandidateSpecification[] = [];
    const condition = (kind: Condition['kind'], expression: MathNode) =>
      this.dependencies.symbolicKernel.condition(kind, expression);
    for (const resolventSolution of resolventSolutions) {
      const m = resolventSolution.value;
      const mValue = this.numericValue(m);
      if (mValue !== null && mValue <= tolerance) {
        continue;
      }
      const branchConditions = [
        ...resolventSolution.conditions,
        ...conditions,
        ...(mValue === null ? [condition('positive', m)] : [])
      ];
      const alpha = this.function('sqrt', [m]);
      const beta = this.dependencies.symbolicKernel.simplify(this.divideNodes(
        this.subtractNodes(this.addNodes(p, m), this.divideNodes(q, alpha)),
        this.constant(2)
      ));
      const gamma = this.dependencies.symbolicKernel.simplify(this.divideNodes(
        this.addNodes(this.addNodes(p, m), this.divideNodes(q, alpha)),
        this.constant(2)
      ));
      const firstDiscriminant = this.dependencies.symbolicKernel.simplify(this.subtractNodes(
        m,
        this.multiplyNodes(this.constant(4), beta)
      ));
      const secondDiscriminant = this.dependencies.symbolicKernel.simplify(this.subtractNodes(
        m,
        this.multiplyNodes(this.constant(4), gamma)
      ));
      const certificate = this.quarticCertificate(
        'ferrari',
        coefficients,
        p,
        q,
        r,
        m
      );
      this.liftFerrariQuadratic(
        specifications,
        this.negateNode(alpha),
        firstDiscriminant,
        branchConditions,
        shift,
        certificate,
        tolerance
      );
      this.liftFerrariQuadratic(
        specifications,
        alpha,
        secondDiscriminant,
        branchConditions,
        shift,
        certificate,
        tolerance
      );
    }
    return specifications;
  }


  protected quarticSolutions(
    equation: EqualityNode,
    target: string,
    residual: Polynomial,
    domainConditions: readonly Condition[],
    options?: SolveOptions
  ): SolveResult {
    const coefficients = [4, 3, 2, 1, 0].map((degree) =>
      residual.get(degree) ?? this.constant(0)
    ) as [MathNode, MathNode, MathNode, MathNode, MathNode];
    const [a, b, c, d, e] = coefficients;
    const tolerance = options?.tolerance ?? DEFAULT_SOLVE_TOLERANCE;
    const exact = coefficients.some((coefficient) =>
      this.numericValue(coefficient) === null
    );
    const conditions = [...domainConditions];
    if (this.numericValue(a) === null) {
      conditions.push(this.dependencies.symbolicKernel.condition('nonzero', a));
    }
    const aSquared = this.powerNode(a, 2);
    const aCubed = this.powerNode(a, 3);
    const p = this.algebraicSimplify(this.divideNodes(
      this.subtractNodes(
        this.multiplyNodes(this.multiplyNodes(this.constant(8), a), c),
        this.multiplyNodes(this.constant(3), this.powerNode(b, 2))
      ),
      this.multiplyNodes(this.constant(8), aSquared)
    ));
    const q = this.algebraicSimplify(this.divideNodes(
      this.addNodes(
        this.subtractNodes(
          this.powerNode(b, 3),
          this.multiplyNodes(
            this.multiplyNodes(this.constant(4), a),
            this.multiplyNodes(b, c)
          )
        ),
        this.multiplyNodes(
          this.multiplyNodes(this.constant(8), aSquared),
          d
        )
      ),
      this.multiplyNodes(this.constant(8), aCubed)
    ));
    const r = this.algebraicSimplify(this.divideNodes(
      this.addNodes(
        this.subtractNodes(
          this.addNodes(
            this.negateNode(this.multiplyNodes(
              this.constant(3),
              this.powerNode(b, 4)
            )),
            this.multiplyNodes(
              this.multiplyNodes(this.constant(16), a),
              this.multiplyNodes(this.powerNode(b, 2), c)
            )
          ),
          this.multiplyNodes(
            this.multiplyNodes(this.constant(64), aSquared),
            this.multiplyNodes(b, d)
          )
        ),
        this.multiplyNodes(
          this.multiplyNodes(this.constant(256), aCubed),
          e
        )
      ),
      this.multiplyNodes(this.constant(256), this.powerNode(a, 4))
    ));
    const shift = this.algebraicSimplify(this.divideNodes(
      b,
      this.multiplyNodes(this.constant(4), a)
    ));
    if (!this.chargeSymbolicNodes(p, q, r, shift)) {
      return this.limit!;
    }

    const qValue = this.numericValue(q);
    const condition = (kind: Condition['kind'], expression: MathNode) =>
      this.dependencies.symbolicKernel.condition(kind, expression);
    const specifications: QuarticCandidateSpecification[] = [];
    if (qValue === null || Math.abs(qValue) <= tolerance) {
      specifications.push(...this.biquadraticSpecifications(
        coefficients,
        p,
        q,
        r,
        shift,
        qValue === null ? [...conditions, condition('zero', q)] : conditions,
        tolerance
      ));
    }
    if (qValue === null || Math.abs(qValue) > tolerance) {
      const ferrari = this.ferrariSpecifications(
        coefficients,
        p,
        q,
        r,
        shift,
        qValue === null ? [...conditions, condition('nonzero', q)] : conditions,
        tolerance,
        options
      );
      if (!Array.isArray(ferrari)) {
        return ferrari;
      }
      specifications.push(...ferrari);
    }
    if (specifications.length > 1) {
      this.limit ??= this.context.consume('branches', specifications.length);
      if (this.limit) {
        return this.limit;
      }
    }
    const unique = new Map<string, Solution>();
    for (const specification of specifications) {
      this.limit ??= this.context.consume('candidates');
      if (this.limit) {
        return this.limit;
      }
      const solution = this.quarticConstructionSolution(
        equation,
        target,
        specification.candidate,
        specification.conditions,
        specification.certificate,
        exact,
        tolerance,
        specification.multiplicity
      );
      if (this.limit) {
        return this.limit;
      }
      if (solution) {
        const conditionKey = solution.conditions.map((entry) =>
          entry.kind + ':' + entry.expression.toString({parenthesis: 'all'})
        ).join('|');
        const valueKey = exact
          ? solution.value.toString({parenthesis: 'all'})
          : this.dependencies.symbolicKernel.canonicalKey(solution.value);
        unique.set(
          valueKey + '|' + conditionKey,
          solution
        );
      }
    }
    let solutionValues = [...unique.values()];
    if (!exact) {
      solutionValues.sort((left, right) =>
        this.numericValue(left.value)! - this.numericValue(right.value)!
      );
      const deduplicated: Solution[] = [];
      for (const solution of solutionValues) {
        const prior = deduplicated[deduplicated.length - 1];
        const value = this.numericValue(solution.value)!;
        if (prior) {
          const priorValue = this.numericValue(prior.value)!;
          if (
            Math.abs(value - priorValue) <= tolerance * Math.max(
              1,
              Math.abs(value),
              Math.abs(priorValue)
            )
          ) {
            deduplicated[deduplicated.length - 1] = Object.freeze({
              ...prior,
              multiplicity: (prior.multiplicity ?? 1) + (solution.multiplicity ?? 1)
            });
            continue;
          }
        }
        deduplicated.push(solution);
      }
      solutionValues = deduplicated;
    }
    const solutions = Object.freeze(solutionValues);
    if (!exact) {
      // Tolerance-based branch choices and merges: never complete (E2.2).
      return numericIncomplete(target, equation, solutions, 'real');
    }
    if (solutions.length === 0) {
      return contradiction(target, domainConditions);
    }
    const excluded = this.leadingExclusion(a);
    return Object.freeze({
      kind: 'partial',
      target,
      solutions,
      remainder: equation,
      reason: 'verification-inconclusive',
      ...(excluded.length > 0 ? {excluded: Object.freeze(excluded)} : {})
    });
  }
}
