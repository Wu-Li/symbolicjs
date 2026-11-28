import {
  isConstantNode,
  isOperatorNode,
  isParenthesisNode,
  isSymbolNode
} from 'mathjs';
import type {MathNode} from 'mathjs';
import type {CanonicalizationProfile} from './canonicalize/types.js';
import type {OperationContext} from './operation-context.js';
import type {PredicateFactory, SymbolicPredicate} from './predicate.js';
import {predicateKey} from './predicate.js';
import {exactRationalValue} from './exact-rational.js';
import {AlgebraEngine} from '../algebra/engine.js';
import {CanonicalizationEngine} from './canonicalize/engine.js';
import {StructuralEngine} from './structure.js';

export type EquivalenceTruth = 'proven' | 'disproven' | 'unknown';

export type EquivalenceEvidenceKind =
  | 'structural-identity'
  | 'polynomial-difference'
  | 'canonical-identity'
  | 'polynomial-coefficients'
  | 'rational-cross-product'
  | 'numeric-counterexample';

export interface EquivalenceEvidence {
  readonly kind: EquivalenceEvidenceKind;
  readonly detail?: string;
}

export interface EquivalenceResult {
  readonly truth: EquivalenceTruth;
  readonly profile: CanonicalizationProfile;
  readonly requirements: readonly SymbolicPredicate[];
  readonly evidence: readonly EquivalenceEvidence[];
}

export interface EquivalenceOptions {
  readonly profile?: CanonicalizationProfile;
  readonly generators?: readonly string[];
}

function freezeRequirements(
  requirements: readonly SymbolicPredicate[]
): readonly SymbolicPredicate[] {
  const unique = new Map<string, SymbolicPredicate>();
  for (const requirement of requirements) {
    unique.set(predicateKey(requirement), requirement);
  }
  return Object.freeze([...unique.values()]);
}

function result(
  truth: EquivalenceTruth,
  profile: CanonicalizationProfile,
  requirements: readonly SymbolicPredicate[] = [],
  evidence: readonly EquivalenceEvidence[] = []
): EquivalenceResult {
  return Object.freeze({
    truth,
    profile,
    requirements: freezeRequirements(requirements),
    evidence: Object.freeze(evidence.map((entry) => Object.freeze({...entry})))
  });
}

/** Conservative staged equivalence over MathJS nodes. */
export class EquivalenceEngine {
  readonly #structure: StructuralEngine;
  readonly #canonicalization: CanonicalizationEngine;
  readonly #algebra: AlgebraEngine;
  readonly #predicates: PredicateFactory;

  constructor(
    structure: StructuralEngine,
    canonicalization: CanonicalizationEngine,
    algebra: AlgebraEngine,
    predicates: PredicateFactory
  ) {
    this.#structure = structure;
    this.#canonicalization = canonicalization;
    this.#algebra = algebra;
    this.#predicates = predicates;
    Object.freeze(this);
  }

  equivalent(
    left: MathNode,
    right: MathNode,
    context: OperationContext,
    options: EquivalenceOptions = {}
  ): EquivalenceResult {
    const profile = options.profile ?? 'scalar';

    if (this.#structure.equals(left, right, {parentheses: 'preserve'}, context)) {
      return result('proven', profile, [], [{kind: 'structural-identity'}]);
    }

    if (options.generators === undefined) {
      const difference = this.#difference(left, right, context, profile);
      if (difference) {
        return difference;
      }
    }

    const leftCanonical = this.#canonicalization.canonicalize(left, context, {profile});
    const rightCanonical = this.#canonicalization.canonicalize(right, context, {profile});
    if (!leftCanonical.limit && !rightCanonical.limit &&
      this.#structure.equals(
        leftCanonical.expression,
        rightCanonical.expression,
        {parentheses: 'preserve'}
      )) {
      return result(
        'proven',
        profile,
        [...leftCanonical.requirements, ...rightCanonical.requirements],
        [{kind: 'canonical-identity'}]
      );
    }

    const generators = options.generators ?? Array.from(new Set([
      ...this.#algebra.freeSymbols(left),
      ...this.#algebra.freeSymbols(right)
    ])).sort();

    if (generators.length > 0) {
      const algebraOptions = {
        generators,
        domain: context.domain,
        assumptions: context.assumptions,
        scope: context.scope,
        mode: context.mode
      } as const;
      const leftPolynomial = this.#algebra.polynomial(left, algebraOptions);
      const rightPolynomial = this.#algebra.polynomial(right, algebraOptions);
      if (leftPolynomial.kind === 'view' && rightPolynomial.kind === 'view') {
        const rebuiltLeft = leftPolynomial.view.rebuild();
        const rebuiltRight = rightPolynomial.view.rebuild();
        if (this.#structure.equals(rebuiltLeft, rebuiltRight, {parentheses: 'preserve'})) {
          return result(
            'proven',
            profile,
            [...leftPolynomial.view.requirements, ...rightPolynomial.view.requirements],
            [{kind: 'polynomial-coefficients'}]
          );
        }
      }

      const leftRational = this.#algebra.rational(left, algebraOptions);
      const rightRational = this.#algebra.rational(right, algebraOptions);
      if (leftRational.kind === 'view' && rightRational.kind === 'view') {
        const leftCross = context.nodes.operator('*', 'multiply', [
          leftRational.view.numerator.rebuild(),
          rightRational.view.denominator.rebuild()
        ]);
        const rightCross = context.nodes.operator('*', 'multiply', [
          rightRational.view.numerator.rebuild(),
          leftRational.view.denominator.rebuild()
        ]);
        const leftCrossPolynomial = this.#algebra.polynomial(leftCross, algebraOptions);
        const rightCrossPolynomial = this.#algebra.polynomial(rightCross, algebraOptions);
        if (leftCrossPolynomial.kind === 'view' && rightCrossPolynomial.kind === 'view' &&
          this.#structure.equals(
            leftCrossPolynomial.view.rebuild(),
            rightCrossPolynomial.view.rebuild(),
            {parentheses: 'preserve'}
          )) {
          return result(
            'proven',
            profile,
            [
              ...leftRational.view.requirements,
              ...rightRational.view.requirements,
              ...leftCrossPolynomial.view.requirements,
              ...rightCrossPolynomial.view.requirements
            ],
            [{kind: 'rational-cross-product'}]
          );
        }
      }
    }

    return result('unknown', profile);
  }

  /**
   * Normalized-difference stage. Every maximal non-polynomial subexpression (a
   * function call, a namespace constant such as pi, or a power whose exponent is
   * not a nonnegative integer literal) is treated as an independent indeterminate.
   * If left - right is the zero polynomial over the free symbols and those atoms,
   * the identity holds for every value of the atoms, so this is a proof rather than
   * numeric evidence. Each atom must be finite (log(0) - log(0) is not 0), so the
   * proof carries a finiteness requirement per atom. Polynomial coefficients use
   * exact rational arithmetic, so floating-point rounding cannot create a proof.
   */
  #difference(
    left: MathNode,
    right: MathNode,
    context: OperationContext,
    profile: CanonicalizationProfile
  ): EquivalenceResult | null {
    const difference = context.nodes.operator('-', 'subtract', [left, right]);
    const free = Array.from(new Set([
      ...this.#algebra.freeSymbols(left),
      ...this.#algebra.freeSymbols(right)
    ])).sort();
    const atoms = new Map<string, MathNode>();
    const collect = (node: MathNode): void => {
      if (isParenthesisNode(node)) {
        collect(node.content);
        return;
      }
      if (isConstantNode(node)) {
        return;
      }
      if (isSymbolNode(node)) {
        if (!free.includes(node.name)) {
          atoms.set(this.#structure.key(node, {parentheses: 'transparent'}, context), node);
        }
        return;
      }
      if (isOperatorNode(node)) {
        const polynomialOperator = ['add', 'subtract', 'multiply', 'divide', 'unaryMinus', 'unaryPlus']
          .includes(node.fn);
        const integerPower = node.fn === 'pow' && node.args[1] !== undefined && (() => {
          const exponent = exactRationalValue(node.args[1]!);
          return exponent !== null && exponent.denominator === 1n && exponent.numerator >= 0n;
        })();
        if (polynomialOperator) {
          node.args.forEach(collect);
          return;
        }
        if (integerPower) {
          collect(node.args[0]!);
          return;
        }
      }
      atoms.set(this.#structure.key(node, {parentheses: 'transparent'}, context), node);
    };
    collect(left);
    collect(right);

    if (free.length === 0 && atoms.size === 0) {
      const exact = exactRationalValue(difference);
      return exact !== null && exact.numerator === 0n
        ? result('proven', profile, [], [{kind: 'polynomial-difference', detail: 'exact-rational'}])
        : null;
    }

    const generators = [...free, ...atoms.values()];
    const polynomial = this.#algebra.polynomial(difference, {
      generators,
      domain: context.domain,
      assumptions: context.assumptions,
      scope: context.scope,
      mode: context.mode
    });
    if (polynomial.kind !== 'view' || polynomial.view.terms.length !== 0) {
      return null;
    }
    return result(
      'proven',
      profile,
      [
        ...polynomial.view.requirements,
        ...[...atoms.values()].map((atom) => this.#predicates.finite(atom))
      ],
      [{kind: 'polynomial-difference', detail: `atoms:${atoms.size}`}]
    );
  }
}
