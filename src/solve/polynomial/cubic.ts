// Cubic polynomial solving: symbolic constructions with certificates and numeric cubic roots.
import type {MathNode} from 'mathjs';
import {DEFAULT_SOLVE_TOLERANCE} from '../../solve-types.js';
import type {
  Condition,
  CubicConstructionBranch,
  CubicConstructionCertificate,
  Solution,
  SolveOptions,
  SolveResult
} from '../../solve-types.js';
import type {EqualityNode} from '../../types.js';
import {QuadraticPolynomialSolver} from './quadratic.js';
import {classifySolutions} from '../conditions.js';
import {contradiction} from './core.js';
import type {Polynomial} from './core.js';

export abstract class CubicPolynomialSolver extends QuadraticPolynomialSolver {
  protected cubicCertificate(
    branch: CubicConstructionBranch,
    coefficients: readonly [MathNode, MathNode, MathNode, MathNode],
    p: MathNode,
    q: MathNode,
    discriminant: MathNode
  ): CubicConstructionCertificate {
    return Object.freeze({
      kind: 'cubic',
      branch,
      coefficients: Object.freeze([...coefficients]) as readonly [
        MathNode,
        MathNode,
        MathNode,
        MathNode
      ],
      depressedLinearCoefficient: p,
      depressedConstant: q,
      discriminant
    });
  }


  protected cubicConstructionSolution(
    candidate: MathNode,
    conditions: readonly Condition[],
    certificate: CubicConstructionCertificate,
    multiplicity = 1
  ): Solution | null {
    const value = this.algebraicSimplify(candidate);
    if (!this.chargeSymbolicNodes(value)) {
      return null;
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


  protected symbolicCubicSolutions(
    equation: EqualityNode,
    target: string,
    coefficients: readonly [MathNode, MathNode, MathNode, MathNode],
    domainConditions: readonly Condition[]
  ): SolveResult {
    const [a, b, c, d] = coefficients;
    const three = this.constant(3);
    const commonConditions = [...domainConditions];
    if (this.numericValue(a) === null) {
      commonConditions.push(this.dependencies.symbolicKernel.condition('nonzero', a));
    }

    const aSquared = this.powerNode(a, 2);
    const aCubed = this.powerNode(a, 3);
    const bSquared = this.powerNode(b, 2);
    const bCubed = this.powerNode(b, 3);
    const p = this.algebraicSimplify(this.divideNodes(
      this.subtractNodes(this.multiplyNodes(this.multiplyNodes(three, a), c), bSquared),
      this.multiplyNodes(three, aSquared)
    ));
    const q = this.algebraicSimplify(this.divideNodes(
      this.addNodes(
        this.subtractNodes(
          this.multiplyNodes(this.constant(2), bCubed),
          this.multiplyNodes(
            this.multiplyNodes(this.constant(9), a),
            this.multiplyNodes(b, c)
          )
        ),
        this.multiplyNodes(
          this.multiplyNodes(this.constant(27), aSquared),
          d
        )
      ),
      this.multiplyNodes(this.constant(27), aCubed)
    ));
    const halfQ = this.divideNodes(q, this.constant(2));
    const thirdP = this.divideNodes(p, three);
    const discriminant = this.algebraicSimplify(this.addNodes(
      this.powerNode(halfQ, 2),
      this.powerNode(thirdP, 3)
    ));
    const shift = this.algebraicSimplify(this.divideNodes(
      b,
      this.multiplyNodes(three, a)
    ));
    if (!this.chargeSymbolicNodes(p, q, discriminant, shift)) {
      return this.limit!;
    }

    const discriminantValue = this.numericValue(discriminant);
    const qValue = this.numericValue(q);
    const specifications: {
      candidate: MathNode;
      conditions: readonly Condition[];
      branch: CubicConstructionBranch;
      multiplicity?: number;
    }[] = [];
    const condition = (kind: Condition['kind'], expression: MathNode) =>
      this.dependencies.symbolicKernel.condition(kind, expression);

    const addOneReal = (): void => {
      const rootDiscriminant = this.function('sqrt', [discriminant]);
      const negativeHalfQ = this.negateNode(halfQ);
      const u = this.function('nthRoot', [
        this.addNodes(negativeHalfQ, rootDiscriminant),
        this.constant(3)
      ]);
      const v = this.function('nthRoot', [
        this.subtractNodes(negativeHalfQ, rootDiscriminant),
        this.constant(3)
      ]);
      specifications.push({
        candidate: this.subtractNodes(this.addNodes(u, v), shift),
        conditions: [...commonConditions, condition('positive', discriminant)],
        branch: 'one-real'
      });
    };

    const addZeroDiscriminant = (): void => {
      if (qValue === null || qValue === 0) {
        specifications.push({
          candidate: this.negateNode(shift),
          conditions: [
            ...commonConditions,
            condition('zero', discriminant),
            condition('zero', q)
          ],
          branch: 'triple-root',
          multiplicity: 3
        });
      }
      if (qValue === null || qValue !== 0) {
        const u = this.function('nthRoot', [
          this.negateNode(halfQ),
          this.constant(3)
        ]);
        const zeroConditions = [
          ...commonConditions,
          condition('zero', discriminant),
          condition('nonzero', q)
        ];
        specifications.push({
          candidate: this.subtractNodes(
            this.multiplyNodes(this.constant(2), u),
            shift
          ),
          conditions: zeroConditions,
          branch: 'simple-and-double'
        });
        specifications.push({
          candidate: this.subtractNodes(this.negateNode(u), shift),
          conditions: zeroConditions,
          branch: 'simple-and-double',
          multiplicity: 2
        });
      }
    };

    const addThreeReal = (): void => {
      const radius = this.multiplyNodes(
        this.constant(2),
        this.function('sqrt', [this.negateNode(thirdP)])
      );
      const cosineArgument = this.algebraicSimplify(this.multiplyNodes(
        this.divideNodes(
          this.multiplyNodes(three, q),
          this.multiplyNodes(this.constant(2), p)
        ),
        this.function('sqrt', [this.divideNodes(this.constant(-3), p)])
      ));
      const theta = this.divideNodes(
        this.function('acos', [cosineArgument]),
        three
      );
      const rangeCondition = condition('nonnegative', this.subtractNodes(
        this.constant(1),
        this.powerNode(cosineArgument, 2)
      ));
      for (let index = 0; index < 3; index += 1) {
        const angle = index === 0
          ? theta
          : this.subtractNodes(
            theta,
            this.divideNodes(
              this.multiplyNodes(
                this.constant(2 * index),
                new this.dependencies.SymbolNode('pi')
              ),
              three
            )
          );
        specifications.push({
          candidate: this.subtractNodes(
            this.multiplyNodes(radius, this.function('cos', [angle])),
            shift
          ),
          conditions: [
            ...commonConditions,
            condition('negative', discriminant),
            condition('negative', p),
            rangeCondition
          ],
          branch: 'three-real'
        });
      }
    };

    if (discriminantValue === null || discriminantValue > 0) {
      addOneReal();
    }
    if (discriminantValue === null || discriminantValue === 0) {
      addZeroDiscriminant();
    }
    if (discriminantValue === null || discriminantValue < 0) {
      addThreeReal();
    }

    if (specifications.length > 1) {
      this.limit ??= this.context.consume('branches', specifications.length);
      if (this.limit) {
        return this.limit;
      }
    }
    const solutions: Solution[] = [];
    for (const specification of specifications) {
      this.limit ??= this.context.consume('candidates');
      if (this.limit) {
        return this.limit;
      }
      const solution = this.cubicConstructionSolution(
        specification.candidate,
        specification.conditions,
        this.cubicCertificate(
          specification.branch,
          coefficients,
          p,
          q,
          discriminant
        ),
        specification.multiplicity
      );
      if (this.limit) {
        return this.limit;
      }
      if (solution) {
        solutions.push(solution);
      }
    }
    if (solutions.length === 0) {
      return contradiction(target, domainConditions);
    }
    // The discriminant split (D > 0, D = 0, D < 0) is exhaustive, so the set is
    // complete when every root verifies, apart from the a = 0 case.
    return classifySolutions({
      target,
      equation,
      solutions: Object.freeze(solutions),
      excluded: this.leadingExclusion(a)
    });
  }


  protected cubicSolutions(
    equation: EqualityNode,
    target: string,
    residual: Polynomial,
    domainConditions: readonly Condition[],
    options?: SolveOptions
  ): SolveResult {
    const coefficientNodes = [3, 2, 1, 0].map((degree) =>
      residual.get(degree) ?? this.constant(0)
    ) as [MathNode, MathNode, MathNode, MathNode];
    const coefficients = coefficientNodes.map((coefficient) =>
      this.numericValue(coefficient)
    );
    if (coefficients.some((coefficient) => coefficient === null)) {
      return this.symbolicCubicSolutions(
        equation,
        target,
        coefficientNodes,
        domainConditions
      );
    }
    const [a, b, c, d] = coefficients as [number, number, number, number];
    const tolerance = options?.tolerance ?? DEFAULT_SOLVE_TOLERANCE;
    if (!Number.isFinite(tolerance) || tolerance <= 0) {
      throw new RangeError('Solve tolerance must be positive and finite');
    }
    const normalizedB = b / a;
    const normalizedC = c / a;
    const normalizedD = d / a;
    const p = normalizedC - normalizedB ** 2 / 3;
    const q = 2 * normalizedB ** 3 / 27 - normalizedB * normalizedC / 3 + normalizedD;
    const discriminant = (q / 2) ** 2 + (p / 3) ** 3;
    const scale = Math.max(1, Math.abs(q / 2) ** 2, Math.abs(p / 3) ** 3);
    const discriminantTolerance = tolerance * scale;
    let roots: number[];

    if (discriminant > discriminantTolerance) {
      const sqrtDiscriminant = Math.sqrt(discriminant);
      roots = [
        Math.cbrt(-q / 2 + sqrtDiscriminant) +
        Math.cbrt(-q / 2 - sqrtDiscriminant) -
        normalizedB / 3
      ];
    } else if (discriminant < -discriminantTolerance) {
      const radius = 2 * Math.sqrt(-p / 3);
      const cosine = Math.max(-1, Math.min(
        1,
        (3 * q / (2 * p)) * Math.sqrt(-3 / p)
      ));
      const theta = Math.acos(cosine) / 3;
      roots = [0, 1, 2].map((index) =>
        radius * Math.cos(theta - 2 * Math.PI * index / 3) - normalizedB / 3
      );
    } else if (Math.abs(q) <= tolerance) {
      roots = [-normalizedB / 3];
    } else {
      const repeated = Math.cbrt(-q / 2);
      roots = [2 * repeated - normalizedB / 3, -repeated - normalizedB / 3];
    }

    const evaluate = (value: number) =>
      ((a * value + b) * value + c) * value + d;
    const derivative = (value: number) => (3 * a * value + 2 * b) * value + c;
    const polished: number[] = [];
    for (const root of roots) {
      let value = root;
      for (let iteration = 0; iteration < 8; iteration += 1) {
        this.limit ??= this.context.consume('numeric-iterations');
        if (this.limit) {
          return this.limit;
        }
        const residualValue = evaluate(value);
        const residualScale = Math.max(
          1,
          Math.abs(a * value ** 3),
          Math.abs(b * value ** 2),
          Math.abs(c * value),
          Math.abs(d)
        );
        if (Math.abs(residualValue) <= tolerance * residualScale) {
          break;
        }
        const slope = derivative(value);
        if (!Number.isFinite(slope) || Math.abs(slope) <= tolerance) {
          break;
        }
        value -= residualValue / slope;
      }
      if (Number.isFinite(value)) {
        polished.push(Object.is(value, -0) ? 0 : value);
      }
    }
    polished.sort((left, right) => left - right);
    const uniqueRoots = polished.filter((value, index) => {
      if (index === 0) {
        return true;
      }
      const prior = polished[index - 1]!;
      return Math.abs(value - prior) > tolerance * Math.max(1, Math.abs(value), Math.abs(prior));
    });
    if (uniqueRoots.length > 1) {
      this.limit ??= this.context.consume('branches', uniqueRoots.length);
      if (this.limit) {
        return this.limit;
      }
    }

    const solutions: Solution[] = [];
    for (const root of uniqueRoots) {
      this.limit ??= this.context.consume('candidates');
      if (this.limit) {
        return this.limit;
      }
      const solution = this.solution(
        equation,
        target,
        this.constant(root),
        domainConditions,
        tolerance,
        false
      );
      if (solution) {
        solutions.push(solution);
      }
    }
    if (solutions.length === 0) {
      return contradiction(target, domainConditions);
    }
    return Object.freeze({
      kind: 'finite',
      target,
      solutions: Object.freeze(solutions)
    });
  }
}
