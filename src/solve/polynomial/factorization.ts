// E2.2: exact square-free factorization and rational roots ahead of the degree dispatch.
import type {MathNode} from 'mathjs';
import {exactRationalValue} from '../../core/exact-rational.js';
import {normalizeRadicals} from '../../core/radicals.js';
import type {ExactRational} from '../../core/exact-rational.js';
import {factorRational} from '../../algebra/factor-rational.js';
import {isolateRealRoots, refineRootInterval} from '../../algebra/real-roots.js';
import type {RealRootInterval} from '../../algebra/real-roots.js';
import {rationalRoots, squareFreeDecomposition} from '../../algebra/squarefree.js';
import {
  degree as polynomialDegree,
  derivative,
  fromRationals,
  fromSparse,
  exactQuotient,
  gcd,
  multiply,
  power,
  primitivePart,
  PolynomialWork,
  PolynomialWorkExceeded,
  toNode
} from '../../algebra/univariate.js';
import type {IntegerPolynomial} from '../../algebra/univariate.js';
import {classifySolutions} from '../conditions.js';
import {createSearchScope, DEFAULT_SOLVE_TOLERANCE, limitResult} from '../../solve-types.js';
import type {
  Condition,
  PolynomialConstructionCertificate,
  RootEnclosure,
  Solution,
  SolveOptions,
  SolveResult,
  UnsupportedReason
} from '../../solve-types.js';
import type {EqualityNode} from '../../types.js';
import {CALLER_ASSUMPTIONS} from '../conditions.js';
import {crossCheckPasses, crossCheckValue, ExactRootPolynomialSolver} from './exact-roots.js';
import type {ExactRealRoots} from './exact-roots.js';
import {contradiction} from './core.js';
import type {Polynomial} from './core.js';

/** One exact square-free factor with its rational roots removed. */
interface FactorPiece {
  readonly multiplicity: number;
  readonly roots: readonly ExactRational[];
  /** The primitive cofactor left after the rational roots (degree 0 when none). */
  readonly remaining: IntegerPolynomial;
}

/** A numeric-routed real factor and the range of its solutions in the stage's list. */
interface NumericFactor {
  readonly factor: IntegerPolynomial;
  readonly factorNode: MathNode;
  readonly multiplicity: number;
  readonly first: number;
  readonly end: number;
}

/** The stage's outcome: a result, or the reason the pre-E2.2 path takes over. */
export interface StageOutcome {
  readonly result?: SolveResult;
  /** Recorded as a diagnostics step when the pre-E2.2 path takes over. */
  readonly skipped?: 'rational-root-search-skipped' | 'factorization-check-failed';
  /** Further diagnostics outcomes from the stage (E2.2b). */
  readonly steps?: readonly string[];
}

const NOT_RATIONAL: StageOutcome = Object.freeze({});

/** Whether a rational value lies in the closed interval [lower, upper]. */
function within(value: ExactRational, interval: RealRootInterval): boolean {
  const atLeast = (a: ExactRational, b: ExactRational) => a.numerator * b.denominator >= b.numerator * a.denominator;
  return atLeast(value, interval.lower) && atLeast(interval.upper, value);
}

function samePolynomial(left: IntegerPolynomial, right: IntegerPolynomial): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

export abstract class FactorizationPolynomialSolver extends ExactRootPolynomialSolver {
  /**
   * Splits an exactly rational residual into Yun factors, takes every rational
   * root exactly, routes each remaining factor by domain and degree, and
   * composes the statuses (E2.2). Returns no result when a coefficient is not an
   * exact rational, when the rational-root search is skipped, or when the
   * independent reconstruction check fails: the pre-E2.2 path then runs on the
   * original residual.
   */
  protected factorizationStage(
    equation: EqualityNode,
    target: string,
    residual: Polynomial,
    degree: number,
    domainConditions: readonly Condition[],
    options: SolveOptions | undefined,
    complexDomain: boolean
  ): StageOutcome {
    const values: ExactRational[] = [];
    for (let index = 0; index <= degree; index += 1) {
      const value = exactRationalValue(residual.get(index) ?? this.constant(0));
      if (!value) {
        return NOT_RATIONAL;
      }
      values.push(value);
    }
    const work = new PolynomialWork(this.context.limits.polynomialWork);
    try {
      const pieces = this.#exactPieces(fromRationals(values).primitive, work);
      if (pieces === 'skipped') {
        return Object.freeze({skipped: 'rational-root-search-skipped'});
      }
      if (pieces === 'mismatch') {
        return Object.freeze({skipped: 'factorization-check-failed'});
      }
      const split = this.#splitPieces(pieces, work, complexDomain);
      const outcome = this.#compose(equation, target, split.pieces, domainConditions, options, complexDomain, work);
      return split.steps.length === 0
        ? outcome
        : Object.freeze({...outcome, steps: Object.freeze([...split.steps, ...(outcome.steps ?? [])])});
    } catch (error) {
      if (error instanceof PolynomialWorkExceeded) {
        return Object.freeze({result: limitResult(target, 'polynomial-work')});
      }
      throw error;
    }
  }

  /**
   * E2.4b: splits each rational-root-free cofactor of degree >= 5 (real) or >= 4 (complex)
   * into irreducible factors so the exact routes can take them. The split is optional: any
   * limit, failed invariant or exceeded formula-degree gate leaves that cofactor unsplit
   * (its numeric route is exactly what it had before) and records a step. Attempts run on
   * child budgets inside one allowance of half the unspent shared budget; only a success
   * is charged to the shared budget.
   */
  #splitPieces(
    pieces: readonly FactorPiece[],
    work: PolynomialWork,
    complexDomain: boolean
  ): {readonly pieces: readonly FactorPiece[]; readonly steps: readonly string[]} {
    const threshold = complexDomain ? 4 : 5;
    if (!pieces.some((piece) => polynomialDegree(piece.remaining) >= threshold)) {
      return {pieces, steps: []};
    }
    const limits = this.context.limits;
    const allowance = Math.floor((work.maximum - work.used) / 2);
    const usage = {combinations: 0, hensel: 0};
    const steps: string[] = [];
    let spent = 0;
    const out: FactorPiece[] = [];
    for (const piece of pieces) {
      if (polynomialDegree(piece.remaining) < threshold) {
        out.push(piece);
        continue;
      }
      const cap = allowance - spent;
      if (cap <= 0) {
        steps.push('factorization-limit:polynomial-work (work 0)');
        out.push(piece);
        continue;
      }
      const child = new PolynomialWork(cap);
      let factors: readonly IntegerPolynomial[] | null = null;
      let note = '';
      try {
        const result = factorRational(piece.remaining, {
          factorPrimes: limits.factorPrimes,
          factorCombinations: limits.factorCombinations,
          henselSteps: limits.henselSteps,
          work: child,
          usage
        });
        if (result.kind === 'limit') {
          note = `factorization-limit:${result.limit}`;
        } else if (this.#validSplit(piece.remaining, result, child)) {
          if (result.factors.some(({factor}) => (complexDomain
            ? polynomialDegree(factor) === 2
            : polynomialDegree(factor) <= 4) && polynomialDegree(factor) > limits.polynomialDegree)) {
            note = 'factorization-limit:polynomial-degree';
          } else {
            factors = result.factors.map(({factor}) => factor);
          }
        } else {
          note = 'factorization-invariant-failed';
        }
      } catch (error) {
        if (error instanceof PolynomialWorkExceeded) {
          note = 'factorization-limit:polynomial-work';
        } else if (error instanceof RangeError) {
          note = 'factorization-invariant-failed';
        } else {
          throw error;
        }
      }
      const used = Math.min(child.used, cap);
      spent += used;
      if (factors === null) {
        steps.push(note === 'factorization-invariant-failed' ? note : `${note} (work ${used})`);
        out.push(piece);
        continue;
      }
      work.charge(used);
      if (piece.roots.length > 0) {
        // The rational roots stay with their own piece (no cofactor).
        out.push(Object.freeze({multiplicity: piece.multiplicity, roots: piece.roots, remaining: Object.freeze([1n])}));
      }
      for (const factor of factors) {
        out.push(Object.freeze({multiplicity: piece.multiplicity, roots: Object.freeze([]), remaining: factor}));
      }
    }
    return {pieces: Object.freeze(out), steps: Object.freeze(steps)};
  }

  /**
   * The independent invariant on a returned factorization (E2.4b): content 1, every
   * multiplicity 1, every factor of degree >= 2, and the exact product equal to the
   * cofactor. Irreducibility carries no weight: each factor divides the cofactor, so
   * none has a rational root, which is all the routes need. Charged to the child budget.
   */
  #validSplit(
    cofactor: IntegerPolynomial,
    result: Extract<ReturnType<typeof factorRational>, {kind: 'factored'}>,
    work: PolynomialWork
  ): boolean {
    if (result.content !== 1n || result.factors.length < 1) {
      return false;
    }
    if (result.factors.some(({factor, multiplicity}) => multiplicity !== 1 || polynomialDegree(factor) < 2)) {
      return false;
    }
    const product = result.factors.reduce<IntegerPolynomial>(
      (total, {factor}) => multiply(total, factor, work),
      [1n]
    );
    if (!samePolynomial(product, cofactor)) {
      return false;
    }
    for (let index = 0; index < result.factors.length; index += 1) {
      for (let other = index + 1; other < result.factors.length; other += 1) {
        if (polynomialDegree(gcd(result.factors[index]!.factor, result.factors[other]!.factor, work)) !== 0) {
          return false;
        }
      }
    }
    return true;
  }

  /** Yun, the rational-root search and the independent invariant (B4). */
  #exactPieces(
    primitive: IntegerPolynomial,
    work: PolynomialWork
  ): readonly FactorPiece[] | 'skipped' | 'mismatch' {
    const factors = squareFreeDecomposition(primitive, work);
    // B4: f = prod a_i^i exactly, each a_i square-free, pairwise coprime.
    const rebuilt = factors.reduce<IntegerPolynomial>(
      (product, {factor, multiplicity}) => multiply(product, power(factor, multiplicity, work), work),
      [1n]
    );
    if (!samePolynomial(primitivePart(rebuilt, work), primitivePart(primitive, work))) {
      return 'mismatch';
    }
    for (let index = 0; index < factors.length; index += 1) {
      const factor = factors[index]!.factor;
      if (polynomialDegree(gcd(factor, derivative(factor, work), work)) !== 0) {
        return 'mismatch';
      }
      for (let other = index + 1; other < factors.length; other += 1) {
        if (polynomialDegree(gcd(factor, factors[other]!.factor, work)) !== 0) {
          return 'mismatch';
        }
      }
    }
    const pieces: FactorPiece[] = [];
    for (const {factor, multiplicity} of factors) {
      const found = rationalRoots(factor, work);
      if (!found.complete) {
        return 'skipped';
      }
      pieces.push(Object.freeze({multiplicity, roots: found.roots, remaining: found.remaining}));
    }
    return Object.freeze(pieces);
  }

  #compose(
    equation: EqualityNode,
    target: string,
    pieces: readonly FactorPiece[],
    domainConditions: readonly Condition[],
    options: SolveOptions | undefined,
    complexDomain: boolean,
    work: PolynomialWork
  ): StageOutcome {
    const steps: string[] = [];
    const declineExact = !complexDomain && this.#assumptionsOnTarget(options, target);
    const tolerance = options?.tolerance ?? DEFAULT_SOLVE_TOLERANCE;
    const nodes = this.dependencies.symbolicKernel.symbolic.nodes;
    const exactNode = (value: ExactRational) => toNode(fromRationals([value]), target, nodes);
    const solutions: Solution[] = [];
    let gap: UnsupportedReason | null = null;
    const components: SolveResult[] = [];
    // Numeric-routed real factors, for the enclosure post-pass (E2.7b).
    const numericFactors: NumericFactor[] = [];

    // Distinct rational roots are branches, as for every other construction.
    const rootCount = pieces.reduce((count, piece) => count + piece.roots.length, 0);
    if (rootCount > 1) {
      this.limit ??= this.context.consume('branches', rootCount);
      if (this.limit) {
        return Object.freeze({result: this.limit});
      }
    }
    for (const piece of pieces) {
      for (const root of piece.roots) {
        this.limit ??= this.context.consume('candidates');
        if (this.limit) {
          return Object.freeze({result: this.limit});
        }
        const candidate = exactNode(root);
        const solution = this.solution(equation, target, candidate, domainConditions, tolerance);
        if (solution) {
          solutions.push(Object.freeze(piece.multiplicity > 1 ? {...solution, multiplicity: piece.multiplicity} : solution));
        } else if (!this.#exactlyRejected(equation, target, candidate, domainConditions, complexDomain)) {
          // An exact root of the residual that is neither accepted nor exactly
          // rejected: no claim rests on it, the pre-E2.2 path decides.
          return Object.freeze({skipped: 'factorization-check-failed'});
        }
      }
      let remaining = piece.remaining;
      if (polynomialDegree(remaining) < 1) {
        continue;
      }
      // An exact route is gated exactly: every divisor of the target in the
      // equation is decided against the factor by an exact gcd, never by
      // evaluating a condition at an irrational root ((x^2-2)^2/(x^2-2) = 0
      // rejects both roots). A quartic sharing a quadratic with a divisor is
      // deflated by it, and the quadratic cofactor takes the exact quadratic route.
      const wantsExact = polynomialDegree(remaining) === 2 ||
        (!complexDomain && polynomialDegree(remaining) <= 4);
      if (wantsExact && polynomialDegree(remaining) > 2 && declineExact) {
        steps.push('exact-route-declined-under-assumptions');
      }
      const exactRoute = wantsExact && !(polynomialDegree(remaining) > 2 && declineExact);
      if (exactRoute) {
        const gate = this.#divisorGate(equation, target, remaining, work);
        if (gate === 'undecided') {
          return Object.freeze({skipped: 'factorization-check-failed', steps: Object.freeze(steps)});
        }
        if (gate === 'rejected') {
          continue; // every root of the factor is a hole, rejected exactly
        }
        if (polynomialDegree(gate) !== polynomialDegree(remaining)) {
          steps.push('divisor-deflated-factor');
        }
        remaining = gate;
      }
      const factorDegree = polynomialDegree(remaining);
      if (exactRoute && factorDegree >= 3) {
        // The formula degree limit and the branch and candidate budgets apply as
        // for every other formula route (B6).
        const degreeLimit = this.context.checkPolynomialDegree(factorDegree);
        if (degreeLimit) {
          return Object.freeze({result: degreeLimit, steps: Object.freeze(steps)});
        }
        let constructed: ExactRealRoots | 'numeric';
        try {
          constructed = factorDegree === 3
            ? this.exactCubicRoots(target, remaining, work)
            : this.exactQuarticRoots(target, remaining, work);
        } catch (error) {
          if (!(error instanceof RangeError)) {
            throw error;
          }
          // An invariant of the exact construction failed: no claim rests on it.
          steps.push('exact-construction-invariant-failed');
          return Object.freeze({skipped: 'factorization-check-failed', steps: Object.freeze(steps)});
        }
        if (constructed !== 'numeric') {
          if (constructed.values.length > 1) {
            this.limit ??= this.context.consume('branches', constructed.values.length);
          }
          for (let index = 0; index < constructed.values.length && !this.limit; index += 1) {
            this.limit ??= this.context.consume('candidates');
          }
          if (this.limit) {
            return Object.freeze({result: this.limit, steps: Object.freeze(steps)});
          }
          const component = this.#exactRealComponent(target, remaining, constructed, domainConditions, piece.multiplicity);
          if (component === null) {
            steps.push('exact-construction-cross-check-failed');
            return Object.freeze({skipped: 'factorization-check-failed', steps: Object.freeze(steps)});
          }
          components.push(component);
          if (component.kind === 'finite') {
            solutions.push(...component.solutions);
          }
          continue;
        }
        steps.push('quartic-resolvent-not-rational');
      }
      const factorResidual: Polynomial = new Map(remaining.map((coefficient, index) =>
        [index, exactNode({numerator: coefficient, denominator: 1n})]
      ));
      const component = this.#routeFactor(
        equation,
        target,
        factorResidual,
        remaining,
        factorDegree,
        domainConditions,
        options,
        complexDomain
      );
      if (component === null) {
        // A domain condition at an exact complex root could not be decided
        // exactly: no claim rests on the stage, the pre-E2.2 path decides.
        return Object.freeze({skipped: 'factorization-check-failed'});
      }
      if (component.kind === 'limit') {
        return Object.freeze({result: component});
      }
      if (exactRoute && factorDegree === 2 && this.#exactRootCount(remaining, complexDomain) !==
        (component.kind === 'finite' ? component.solutions.length : component.kind === 'contradiction' ? 0 : -1)) {
        // The owner dropped or added a root against the exact count (a float
        // verification at large coefficients, for example): no claim rests on
        // the stage, the pre-E2.2 path decides.
        return Object.freeze({skipped: 'factorization-check-failed', steps: Object.freeze(steps)});
      }
      components.push(component);
      const factorNode = toNode(fromRationals(remaining.map((numerator) => ({numerator, denominator: 1n}))), target, nodes);
      if (component.kind === 'unsupported') {
        gap ??= component.reason;
        continue;
      }
      if (!exactRoute || factorDegree >= 3) {
        // No exact construction applied (a numeric or previous-owner route):
        // whatever the owner reports, the factor's roots are not accounted for
        // exactly, so it is a coverage gap. (In a BigNumber instance the
        // previous quartic owner treats numeric coefficients as symbolic and
        // reports verification-inconclusive, which must not read as complete.)
        gap ??= 'numeric-search-incomplete';
      }
      if (component.kind !== 'finite' && component.kind !== 'partial') {
        // contradiction (an exactly decided empty real quadratic) or another
        // exact kind: no roots from this factor.
        continue;
      }
      const firstSolution = solutions.length;
      for (const solution of component.solutions) {
        solutions.push(Object.freeze({
          ...solution,
          // A simple root keeps its owner's shape (multiplicity only when stated).
          ...(piece.multiplicity > 1 || solution.multiplicity !== undefined ? {multiplicity: piece.multiplicity} : {}),
          ...(solution.certificate ? {certificate: this.#wrap(solution.certificate, factorNode, piece.multiplicity)} : {})
        }));
      }
      if (!complexDomain && (!exactRoute || factorDegree >= 3) && solutions.length > firstSolution) {
        numericFactors.push({factor: remaining, factorNode, multiplicity: piece.multiplicity, first: firstSolution, end: solutions.length});
      }
      if (component.kind === 'partial') {
        // Coverage reasons are gaps; a proof reason (verification-inconclusive,
        // degenerate-case-excluded) is reclassified from the solutions below.
        if (component.reason !== 'verification-inconclusive' &&
          component.reason !== 'degenerate-case-excluded') {
          gap ??= component.reason;
        }
      }
    }

    this.#attachEnclosures(numericFactors, solutions, tolerance, work, steps, exactNode);

    // R7: with nothing accepted, a single unsupported factor keeps its own shape.
    if (solutions.length === 0 && components.length === 1 && components[0]!.kind === 'unsupported') {
      return Object.freeze({result: components[0]!, steps: Object.freeze(steps)});
    }
    const ordered = this.#ordered(solutions, complexDomain);
    const domain = complexDomain ? 'complex' : 'real';
    if (gap !== null) {
      return Object.freeze({result: Object.freeze({
        kind: 'partial',
        target,
        solutions: Object.freeze(ordered),
        remainder: equation,
        reason: gap,
        scope: createSearchScope(domain, 'partial')
      }), steps: Object.freeze(steps)});
    }
    if (ordered.length === 0) {
      return Object.freeze({result: contradiction(target, domainConditions), steps: Object.freeze(steps)});
    }
    return Object.freeze({result: classifySolutions({
      target,
      equation,
      solutions: Object.freeze(ordered),
      ...(complexDomain ? {scope: createSearchScope('complex', 'complete')} : {})
    }), steps: Object.freeze(steps)});
  }

  /**
   * E2.7b post-pass. Attaches a certified `enclosure` to numeric solutions that can
   * be matched one-to-one with the isolating intervals of their factor. It never
   * changes a value, status or completeness; any failure (budget, invariant)
   * leaves the solutions exactly as the stage built them.
   */
  #attachEnclosures(
    numericFactors: readonly NumericFactor[],
    solutions: Solution[],
    tolerance: number,
    work: PolynomialWork,
    steps: string[],
    exactNode: (value: ExactRational) => MathNode
  ): void {
    if (numericFactors.length === 0) {
      return;
    }
    const replacements = new Map<number, Solution>();
    const notes: string[] = [];
    try {
      for (const entry of numericFactors) {
        const roots = isolateRealRoots(entry.factor, work);
        const values: (ExactRational | null)[] = [];
        for (let index = entry.first; index < entry.end; index += 1) {
          values.push(exactRationalValue(solutions[index]!.value));
        }
        if (roots.length !== entry.end - entry.first) {
          notes.push(`isolation-count-mismatch (certified ${roots.length}, found ${entry.end - entry.first})`);
        }
        // Unrefined matching: each value in exactly one closed interval, each interval
        // holding exactly one value.
        const holders = new Map<number, number[]>();
        values.forEach((value, offset) => {
          if (value === null) return;
          const inside = roots.flatMap((root, rootIndex) => within(value, root) ? [rootIndex] : []);
          if (inside.length === 1) {
            holders.set(inside[0]!, [...(holders.get(inside[0]!) ?? []), offset]);
          }
        });
        for (const [rootIndex, offsets] of holders) {
          if (offsets.length !== 1) continue;
          const offset = offsets[0]!;
          const value = values[offset]!;
          const magnitude = Math.max(1, Math.abs(Number(value.numerator) / Number(value.denominator)));
          const exponent = Math.max(-200, Math.floor(Math.log2(tolerance * magnitude)));
          const width = exponent >= 0
            ? {numerator: 2n ** BigInt(exponent), denominator: 1n}
            : {numerator: 1n, denominator: 2n ** BigInt(-exponent)};
          const refined = refineRootInterval(entry.factor, roots[rootIndex]!, width, work);
          if (refined.exact) {
            throw new RangeError('A factor without rational roots reported an exact root');
          }
          if (!within(value, refined)) continue;
          const enclosure: RootEnclosure = Object.freeze({
            kind: 'isolating-interval',
            factor: entry.factorNode,
            multiplicity: entry.multiplicity,
            lower: exactNode(refined.lower),
            upper: exactNode(refined.upper)
          });
          replacements.set(entry.first + offset, Object.freeze({...solutions[entry.first + offset]!, enclosure}));
        }
      }
    } catch (error) {
      if (error instanceof PolynomialWorkExceeded) {
        steps.push('isolation-polynomial-work');
        return;
      }
      if (error instanceof RangeError) {
        steps.push('isolation-invariant');
        return;
      }
      throw error;
    }
    steps.push(...notes);
    for (const [index, solution] of replacements) {
      solutions[index] = solution;
    }
  }

  /** Routes one exact square-free factor (B1, B6). */
  #routeFactor(
    equation: EqualityNode,
    target: string,
    factor: Polynomial,
    coefficients: IntegerPolynomial,
    degree: number,
    domainConditions: readonly Condition[],
    options: SolveOptions | undefined,
    complexDomain: boolean
  ): SolveResult | null {
    if (degree === 1) {
      // Unreachable: the rational-root search removes every linear factor.
      throw new RangeError('A linear factor survived the rational-root search');
    }
    if (complexDomain ? degree === 2 : degree <= 4) {
      const limit = this.context.checkPolynomialDegree(degree);
      if (limit) {
        return limit;
      }
      if (complexDomain) {
        return this.#exactComplexQuadratic(equation, target, coefficients, domainConditions);
      }
      return degree === 2
        ? this.quadraticSolutions(equation, target, factor, domainConditions, options)
        : degree === 3
          ? this.cubicSolutions(equation, target, factor, domainConditions, options)
          : this.quarticSolutions(equation, target, factor, domainConditions, options);
    }
    const limit = this.context.checkNumericPolynomialDegree(degree);
    if (limit) {
      return limit;
    }
    return this.numericPolynomialSolutions(equation, target, factor, degree, domainConditions, options);
  }

  /**
   * Both roots of an exact square-free quadratic q = c2 x^2 + c1 x + c0 over C,
   * as re ± im i with exact rational parts and reduced radicals. Each is a root of
   * the residual by construction, and the two account for the factor's degree.
   *
   * Conditions on the target were decided exactly by the divisor gate before
   * this route (the condition kernel's sign reasoning is real-domain and would
   * read `i` as a real symbol); target-free conditions are carried on the
   * solutions.
   */
  #exactComplexQuadratic(
    equation: EqualityNode,
    target: string,
    [c0, c1, c2]: IntegerPolynomial,
    domainConditions: readonly Condition[]
  ): SolveResult | null {
    const nodes = this.dependencies.symbolicKernel.symbolic.nodes;
    const algebra = this.dependencies.symbolicKernel.symbolic.algebra;
    const kernel = this.dependencies.symbolicKernel;
    // Target-free conditions (on parameters) are carried on the solutions.
    const kept = domainConditions.filter((condition) => !algebra.dependsOn(condition.expression, [target]));
    const conditions = kernel.normalizeConditions(kept);
    if (conditions.contradictory) {
      return contradiction(target, domainConditions);
    }
    const exact = (numerator: bigint, denominator: bigint) =>
      toNode(fromRationals([{numerator, denominator}]), target, nodes);
    const discriminant = c1! * c1! - 4n * c2! * c0!;
    const twiceLeading = 2n * c2!;
    // re = -c1 / (2 c2); the radical part is sqrt(|D|) / (2 c2).
    const real = exact(-c1!, twiceLeading);
    const radical = normalizeRadicals(
      this.operator('/', 'divide', [
        this.function('sqrt', [exact(discriminant < 0n ? -discriminant : discriminant, 1n)]),
        exact(twiceLeading, 1n)
      ]),
      nodes
    );
    const imaginaryUnit = new this.dependencies.SymbolNode('i');
    const part = discriminant < 0n ? this.operator('*', 'multiply', [radical, imaginaryUnit]) : radical;
    let values: MathNode[];
    if (c1 === 0n && discriminant < 0n) {
      // Pure imaginary ±r i. MathJS evaluates -(r i) and -i with a -0 real part;
      // complex values promise normalized zero components, so the negative root
      // is -i * r (negation before the real factor), or the exact constant -i.
      const unit = exactRationalValue(radical);
      const isUnit = unit !== null && unit.numerator === 1n && unit.denominator === 1n;
      values = isUnit
        ? [new this.dependencies.ConstantNode(this.dependencies.complex(0, -1) as never), imaginaryUnit]
        : [
          this.operator('*', 'multiply', [this.operator('-', 'unaryMinus', [imaginaryUnit]), radical]),
          normalizeRadicals(part, nodes)
        ];
    } else {
      values = (c1 === 0n ? [this.negateNode(part), part] : [
        this.operator('-', 'subtract', [real, part]),
        this.operator('+', 'add', [real, part])
      ]).map((value) => normalizeRadicals(value, nodes));
    }
    this.limit ??= this.context.consume('branches', values.length);
    if (this.limit) {
      return this.limit;
    }
    const solutions: Solution[] = [];
    for (const value of values) {
      this.limit ??= this.context.consume('candidates');
      if (this.limit) {
        return this.limit;
      }
      solutions.push(Object.freeze({
        value,
        conditions: conditions.conditions,
        exact: true,
        verification: Object.freeze({status: 'proven', evidence: Object.freeze({method: 'construction'})})
      }));
    }
    return Object.freeze({kind: 'finite', target, solutions: Object.freeze(solutions), scope: createSearchScope('complex', 'complete')});
  }

  /**
   * The roots of an exact cubic or quartic construction as solutions, after the
   * divisor gate: `construction` evidence on the exact factor, target-free
   * conditions carried. A float cross-check of every final node against the
   * factor can only send the factor back to the previous path (null); it never
   * drops a root or completes on its own.
   */
  #exactRealComponent(
    target: string,
    factor: IntegerPolynomial,
    constructed: ExactRealRoots,
    domainConditions: readonly Condition[],
    multiplicity: number
  ): SolveResult | null {
    const algebra = this.dependencies.symbolicKernel.symbolic.algebra;
    const kept = this.dependencies.symbolicKernel.normalizeConditions(
      domainConditions.filter((condition) => !algebra.dependsOn(condition.expression, [target]))
    );
    if (kept.contradictory) {
      return contradiction(target, domainConditions);
    }
    for (const value of constructed.values) {
      const approximate = crossCheckValue(value);
      if (approximate === null || !crossCheckPasses(factor, approximate)) {
        return null;
      }
    }
    if (constructed.values.length === 0) {
      return contradiction(target, domainConditions);
    }
    const nodes = this.dependencies.symbolicKernel.symbolic.nodes;
    const factorNode = toNode(fromRationals(factor.map((numerator) => ({numerator, denominator: 1n}))), target, nodes);
    const certificate = this.#wrap(constructed.certificate, factorNode, multiplicity);
    return Object.freeze({
      kind: 'finite',
      target,
      solutions: Object.freeze(constructed.values.map((value) => Object.freeze({
        value,
        conditions: kept.conditions,
        exact: true,
        verification: Object.freeze({status: 'proven', evidence: Object.freeze({method: 'construction'})}),
        ...(multiplicity > 1 ? {multiplicity} : {}),
        certificate
      })))
    });
  }

  /** Whether the caller's assumptions (direct, or carried internally) mention the target. */
  #assumptionsOnTarget(options: SolveOptions | undefined, target: string): boolean {
    const carried = options?.assumptions ??
      (options as {[CALLER_ASSUMPTIONS]?: unknown} | undefined)?.[CALLER_ASSUMPTIONS];
    if (carried === undefined) {
      return false;
    }
    if (!Array.isArray(carried)) {
      return true; // an AssumptionSet: conservatively on the target
    }
    const algebra = this.dependencies.symbolicKernel.symbolic.algebra;
    const nodes = this.dependencies.symbolicKernel.symbolic.nodes;
    return carried.some((entry: unknown) => {
      try {
        const node = typeof entry === 'string'
          ? nodes.parse(entry)
          : entry && typeof entry === 'object' && 'expression' in entry
            ? (entry as Condition).expression
            : entry as MathNode;
        return algebra.dependsOn(node, [target]);
      } catch {
        return true;
      }
    });
  }

  /**
   * Decides the equation's divisors on the target at the roots of an exact
   * square-free factor q with no rational root, exactly. For a quadratic q
   * (irreducible over Q), gcd(q, P) is 1 or q: either no root of q makes P
   * vanish, or both do. 'undecided' when a divisor is not an exactly rational
   * polynomial or the target occurs under a function.
   */
  #divisorGate(
    equation: EqualityNode,
    target: string,
    q: IntegerPolynomial,
    work: PolynomialWork
  ): IntegerPolynomial | 'rejected' | 'undecided' {
    const algebra = this.dependencies.symbolicKernel.symbolic.algebra;
    const divisors = this.#divisors([equation.lhs, equation.rhs], target);
    if (!divisors) {
      return 'undecided';
    }
    let current = q;
    for (const divisor of divisors) {
      const view = algebra.polynomial(divisor, {
        generators: [target],
        domain: 'complex',
        mode: 'conditional',
        algebraLimits: this.algebraLimits()
      });
      const polynomial = view.kind === 'view' ? fromSparse(view.view.terms) : null;
      if (!polynomial) {
        return 'undecided';
      }
      if (polynomial.primitive.length === 0) {
        return 'rejected';
      }
      const shared = gcd(current, polynomial.primitive, work);
      const common = polynomialDegree(shared);
      if (common === polynomialDegree(current)) {
        return 'rejected';
      }
      if (common > 0) {
        // q is square-free with no rational root, so a proper common factor is
        // a quadratic of a quartic (degree 1 or 3 would give a rational root).
        if (common !== 2 || polynomialDegree(current) !== 4) {
          return 'undecided';
        }
        current = exactQuotient(current, shared, work);
      }
    }
    return current;
  }

  /** The exact number of roots of a square-free quadratic factor in the domain. */
  #exactRootCount(q: IntegerPolynomial, complexDomain: boolean): number {
    const [c0, c1, c2] = q as [bigint, bigint, bigint];
    return complexDomain || c1 * c1 - 4n * c2 * c0 > 0n ? 2 : 0;
  }

  /**
   * Every divisor in the trees that depends on the target: the right side of a
   * division and the base of a negative integer power. Null when the target
   * occurs under a function or a non-integer power, whose domain is not a
   * divisor condition.
   */
  #divisors(roots: readonly MathNode[], target: string): MathNode[] | null {
    const algebra = this.dependencies.symbolicKernel.symbolic.algebra;
    const divisors: MathNode[] = [];
    let supported = true;
    for (const root of roots) {
      root.traverse((node) => {
        if (!supported || !algebra.dependsOn(node, [target])) {
          return;
        }
        if (node.type === 'FunctionNode') {
          supported = false;
          return;
        }
        if (node.type !== 'OperatorNode') {
          return;
        }
        const operator = node as unknown as {fn: string; args: MathNode[]};
        if (operator.fn === 'divide') {
          if (algebra.dependsOn(operator.args[1]!, [target])) {
            divisors.push(operator.args[1]!);
          }
        } else if (operator.fn === 'pow') {
          const exponent = exactRationalValue(operator.args[1]!);
          if (!exponent || exponent.denominator !== 1n) {
            supported = false;
          } else if (exponent.numerator < 0n) {
            divisors.push(operator.args[0]!);
          }
        }
      });
    }
    return supported ? divisors : null;
  }

  /** Whether substitution makes the domain conditions exactly contradictory. */
  #exactlyRejected(
    equation: EqualityNode,
    target: string,
    candidate: MathNode,
    domainConditions: readonly Condition[],
    complexDomain: boolean
  ): boolean {
    const kernel = this.dependencies.symbolicKernel;
    const substitute = (node: MathNode) => kernel.substitute(node, target, candidate);
    // In the complex domain only nonzero and defined requirements apply, as for
    // the engine's own domain conditions.
    const applicable = (conditions: readonly Condition[]) => complexDomain
      ? conditions.filter((condition) => condition.kind === 'nonzero' || condition.kind === 'defined')
      : conditions;
    return kernel.normalizeConditions(applicable([
      ...domainConditions.map((condition) => kernel.condition(condition.kind, substitute(condition.expression))),
      ...kernel.conditionsForDefinedness(substitute(equation.lhs)),
      ...kernel.conditionsForDefinedness(substitute(equation.rhs))
    ])).contradictory;
  }

  #wrap(
    certificate: PolynomialConstructionCertificate,
    factor: MathNode,
    multiplicity: number
  ): PolynomialConstructionCertificate {
    return certificate.kind === 'factorization'
      ? certificate
      : Object.freeze({kind: 'factorization', factor, multiplicity, inner: certificate});
  }

  /** Real roots by value, complex roots by (re, im); ties keep the first. */
  #ordered(solutions: readonly Solution[], complexDomain: boolean): Solution[] {
    const key = (solution: Solution): [number, number] => {
      try {
        const value: unknown = solution.value.compile().evaluate();
        if (typeof value === 'number') return [value, 0];
        if (value && typeof value === 'object' && 're' in value && 'im' in value) {
          return [Number((value as {re: unknown}).re), Number((value as {im: unknown}).im)];
        }
        return [Number(value), 0];
      } catch {
        return [Number.NaN, 0];
      }
    };
    const keyed = solutions.map((solution) => ({solution, key: key(solution)}));
    keyed.sort((left, right) => {
      const [leftRe, leftIm] = left.key;
      const [rightRe, rightIm] = right.key;
      // Values within float noise keep the owners' order (exact for E2.2b roots).
      const close = Math.abs(leftRe - rightRe) <= 1e-9 * Math.max(1, Math.abs(leftRe), Math.abs(rightRe));
      if (!close && !(Number.isNaN(leftRe) || Number.isNaN(rightRe))) return leftRe - rightRe;
      return complexDomain && leftIm !== rightIm ? leftIm - rightIm : 0;
    });
    return keyed.map((entry) => entry.solution);
  }
}
