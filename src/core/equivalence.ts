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
import type {SparsePolynomialView} from '../algebra/types.js';
import {CanonicalizationEngine} from './canonicalize/engine.js';
import {StructuralEngine} from './structure.js';

export type EquivalenceTruth = 'proven' | 'disproven' | 'unknown';

export type EquivalenceEvidenceKind =
  | 'structural-identity'
  | 'polynomial-difference'
  | 'canonical-identity'
  | 'polynomial-coefficients'
  | 'rational-cross-product'
  | 'construction-certificate'
  | 'numeric-counterexample';

export type EquivalenceStage =
  | 'structural-identity'
  | 'polynomial-difference'
  | 'canonical-identity'
  | 'polynomial-coefficients'
  | 'rational-cross-product'
  | 'construction-certificate';

/** One attempted stage, reported when the operation enables diagnostics. */
export interface EquivalenceStageRecord {
  readonly stage: EquivalenceStage;
  readonly outcome: 'proven' | 'unknown' | 'skipped';
  readonly detail?: string;
}

/**
 * A caller-registered proof for one equivalence (for example, a solver's own
 * construction certificate). It is trusted: returning a value asserts that
 * left and right are equal under the returned requirements. Return null when the
 * certificate does not apply.
 */
export interface EquivalenceCertificate {
  readonly name: string;
  prove(
    left: MathNode,
    right: MathNode,
    context: OperationContext
  ): {readonly requirements?: readonly SymbolicPredicate[]} | null;
}

export interface EquivalenceEvidence {
  readonly kind: EquivalenceEvidenceKind;
  readonly detail?: string;
}

export interface EquivalenceResult {
  readonly truth: EquivalenceTruth;
  readonly profile: CanonicalizationProfile;
  readonly requirements: readonly SymbolicPredicate[];
  readonly evidence: readonly EquivalenceEvidence[];
  /** Stages attempted, in order; present only when diagnostics are enabled. */
  readonly trace?: readonly EquivalenceStageRecord[];
}

export interface EquivalenceOptions {
  readonly profile?: CanonicalizationProfile;
  readonly generators?: readonly string[];
  readonly certificates?: readonly EquivalenceCertificate[];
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

function withTrace(
  value: EquivalenceResult,
  trace: readonly EquivalenceStageRecord[] | undefined
): EquivalenceResult {
  return trace
    ? Object.freeze({...value, trace: Object.freeze(trace.map((entry) => Object.freeze({...entry})))})
    : value;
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
    const trace: EquivalenceStageRecord[] | undefined = context.diagnostics ? [] : undefined;
    const stages: readonly [EquivalenceStage, () => EquivalenceResult | null | 'skipped'][] = [
      ['structural-identity', () =>
        this.#structure.equals(left, right, {parentheses: 'preserve'}, context)
          ? result('proven', profile, [], [{kind: 'structural-identity'}])
          : null],
      ['polynomial-difference', () => options.generators === undefined
        ? this.#difference(left, right, context, profile)
        : 'skipped'],
      ['canonical-identity', () => this.#canonical(left, right, context, profile)],
      ['polynomial-coefficients', () => this.#polynomial(left, right, context, profile, options)],
      ['rational-cross-product', () => this.#rational(left, right, context, profile, options)],
      ['construction-certificate', () => (options.certificates?.length ?? 0) > 0
        ? this.#certificates(left, right, context, profile, options.certificates!)
        : 'skipped']
    ];
    for (const [stage, attempt] of stages) {
      const outcome = attempt();
      if (outcome === 'skipped') {
        trace?.push({stage, outcome: 'skipped'});
        continue;
      }
      if (outcome) {
        const detail = outcome.evidence[0]?.detail;
        trace?.push({stage, outcome: 'proven', ...(detail ? {detail} : {})});
        context.trace({stage: 'equivalence', rule: stage, outcome: 'proven'});
        return withTrace(outcome, trace);
      }
      trace?.push({stage, outcome: 'unknown'});
      context.trace({stage: 'equivalence', rule: stage, outcome: 'unknown'});
    }
    return withTrace(result('unknown', profile), trace);
  }

  #canonical(
    left: MathNode,
    right: MathNode,
    context: OperationContext,
    profile: CanonicalizationProfile
  ): EquivalenceResult | null {
    const leftCanonical = this.#canonicalization.canonicalize(left, context, {profile});
    const rightCanonical = this.#canonicalization.canonicalize(right, context, {profile});
    return !leftCanonical.limit && !rightCanonical.limit &&
      this.#structure.equals(
        leftCanonical.expression,
        rightCanonical.expression,
        {parentheses: 'preserve'},
        context
      )
      ? result(
        'proven',
        profile,
        [...leftCanonical.requirements, ...rightCanonical.requirements],
        [{kind: 'canonical-identity'}]
      )
      : null;
  }

  #generatorOptions(
    left: MathNode,
    right: MathNode,
    context: OperationContext,
    options: EquivalenceOptions
  ) {
    const generators = options.generators ?? Array.from(new Set([
      ...this.#algebra.freeSymbols(left),
      ...this.#algebra.freeSymbols(right)
    ])).sort();
    return generators.length === 0
      ? null
      : {
        generators,
        domain: context.domain,
        assumptions: context.assumptions,
        scope: context.scope,
        mode: context.mode
      } as const;
  }

  #polynomial(
    left: MathNode,
    right: MathNode,
    context: OperationContext,
    profile: CanonicalizationProfile,
    options: EquivalenceOptions
  ): EquivalenceResult | null {
    const algebraOptions = this.#generatorOptions(left, right, context, options);
    if (!algebraOptions) return null;
    const leftPolynomial = this.#algebra.polynomial(left, algebraOptions);
    const rightPolynomial = this.#algebra.polynomial(right, algebraOptions);
    return leftPolynomial.kind === 'view' && rightPolynomial.kind === 'view' &&
      this.#structure.equals(
        leftPolynomial.view.rebuild(),
        rightPolynomial.view.rebuild(),
        {parentheses: 'preserve'}
      )
      ? result(
        'proven',
        profile,
        [...leftPolynomial.view.requirements, ...rightPolynomial.view.requirements],
        [{kind: 'polynomial-coefficients'}]
      )
      : null;
  }

  #rational(
    left: MathNode,
    right: MathNode,
    context: OperationContext,
    profile: CanonicalizationProfile,
    options: EquivalenceOptions
  ): EquivalenceResult | null {
    const algebraOptions = this.#generatorOptions(left, right, context, options);
    if (!algebraOptions) return null;
    const leftRational = this.#algebra.rational(left, algebraOptions);
    const rightRational = this.#algebra.rational(right, algebraOptions);
    if (leftRational.kind !== 'view' || rightRational.kind !== 'view') return null;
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
    return leftCrossPolynomial.kind === 'view' && rightCrossPolynomial.kind === 'view' &&
      this.#structure.equals(
        leftCrossPolynomial.view.rebuild(),
        rightCrossPolynomial.view.rebuild(),
        {parentheses: 'preserve'}
      )
      ? result(
        'proven',
        profile,
        [
          ...leftRational.view.requirements,
          ...rightRational.view.requirements,
          ...leftCrossPolynomial.view.requirements,
          ...rightCrossPolynomial.view.requirements
        ],
        [{kind: 'rational-cross-product'}]
      )
      : null;
  }

  #certificates(
    left: MathNode,
    right: MathNode,
    context: OperationContext,
    profile: CanonicalizationProfile,
    certificates: readonly EquivalenceCertificate[]
  ): EquivalenceResult | null {
    for (const certificate of certificates) {
      if (!certificate || typeof certificate.name !== 'string' || certificate.name.length === 0 ||
        typeof certificate.prove !== 'function') {
        throw new TypeError('Equivalence certificates require a name and a prove() function');
      }
      const proof = certificate.prove(left, right, context);
      if (proof) {
        return result(
          'proven',
          profile,
          proof.requirements ?? [],
          [{kind: 'construction-certificate', detail: certificate.name}]
        );
      }
    }
    return null;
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
    return this.#differenceOf(
      context.nodes.operator('-', 'subtract', [left, right]),
      context,
      profile,
      [],
      0
    );
  }

  #differenceOf(
    difference: MathNode,
    context: OperationContext,
    profile: CanonicalizationProfile,
    carried: readonly SymbolicPredicate[],
    round: number
  ): EquivalenceResult | null {
    const free = [...this.#algebra.freeSymbols(difference)].sort();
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
    collect(difference);

    if (free.length === 0 && atoms.size === 0) {
      const exact = exactRationalValue(difference);
      return exact !== null && exact.numerator === 0n
        ? result('proven', profile, carried, [{kind: 'polynomial-difference', detail: 'exact-rational'}])
        : null;
    }

    const generators = [...free, ...atoms.values()];
    const algebraOptions = {
      generators,
      domain: context.domain,
      assumptions: context.assumptions,
      scope: context.scope,
      mode: context.mode
    } as const;
    // Requirements of atoms from earlier rounds are kept: reducing sqrt(x)^2 to x
    // removes the atom, but the identity still holds only where it was defined.
    const atomRequirements = [
      ...carried,
      ...[...atoms.values()].map((atom) => this.#predicates.finite(atom))
    ];
    const radicals = generators.map((generator) =>
      typeof generator === 'string' ? null : radicalOf(generator));
    const polynomial = this.#algebra.polynomial(difference, algebraOptions);
    if (polynomial.kind === 'view') {
      if (polynomial.view.terms.length === 0) {
        return result(
          'proven',
          profile,
          [...polynomial.view.requirements, ...atomRequirements],
          [{kind: 'polynomial-difference', detail: `atoms:${atoms.size}`}]
        );
      }
      const reduced = round < MAXIMUM_RADICAL_ROUNDS
        ? this.#reduceRadicals(polynomial.view, radicals, context)
        : null;
      return reduced === null
        ? null
        : this.#differenceOf(
          reduced,
          context,
          profile,
          [...polynomial.view.requirements, ...atomRequirements],
          round + 1
        );
    }
    // Division by an atom or symbol: the difference as a rational function. A zero
    // numerator proves the identity wherever the denominator is nonzero, and the
    // rational view carries that nonzero requirement. This is the ratio-style check
    // (for example 2*sin(x)/sin(x) = 2) without a separate product normal form.
    const rational = this.#algebra.rational(difference, algebraOptions);
    if (rational.kind !== 'view') {
      return null;
    }
    if (rational.view.numerator.terms.length === 0) {
      return result(
        'proven',
        profile,
        [...rational.view.requirements, ...atomRequirements],
        [{kind: 'polynomial-difference', detail: `rational:atoms:${atoms.size}`}]
      );
    }
    // Radicals are reduced in the numerator only when the denominator has none:
    // the numerator vanishes exactly where the difference does, given the
    // denominator's nonzero requirement, which is carried forward.
    const denominatorHasRadical = rational.view.denominator.terms.some((term) =>
      term.exponents.some((exponent, index) => exponent > 0 && radicals[index] !== null));
    const reduced = round < MAXIMUM_RADICAL_ROUNDS && !denominatorHasRadical
      ? this.#reduceRadicals(rational.view.numerator, radicals, context)
      : null;
    return reduced === null
      ? null
      : this.#differenceOf(
        reduced,
        context,
        profile,
        [...rational.view.requirements, ...atomRequirements],
        round + 1
      );
  }

  /**
   * Rebuilds a polynomial over radical atoms with every power r^e of a radical
   * r = nthRoot(u, n) (or sqrt(u), n = 2) with e >= n rewritten as
   * u^floor(e/n) * r^(e mod n). This is an identity wherever r is defined:
   * sqrt(u)^2 = u for every complex u, and MathJS's real nthRoot satisfies
   * nthRoot(u, n)^n = u wherever it is defined. Returns null when nothing reduces
   * or the rebuilt expression would exceed the node budget.
   */
  #reduceRadicals(
    view: SparsePolynomialView,
    radicals: readonly (Radical | null)[],
    context: OperationContext
  ): MathNode | null {
    const nodes = context.nodes;
    let changed = false;
    let size = 0;
    const terms = view.terms.map((term) => {
      const factors: MathNode[] = [term.coefficient];
      term.exponents.forEach((exponent, index) => {
        if (exponent === 0) return;
        const generator = view.generators[index]!;
        const radical = radicals[index];
        if (radical && exponent >= radical.index) {
          changed = true;
          const quotient = Math.floor(exponent / radical.index);
          const remainder = exponent % radical.index;
          factors.push(quotient === 1
            ? nodes.parenthesis(radical.radicand)
            : nodes.operator('^', 'pow', [nodes.parenthesis(radical.radicand), nodes.constant(quotient)]));
          size += quotient * nodeCount(radical.radicand);
          if (remainder > 0) {
            factors.push(remainder === 1
              ? generator
              : nodes.operator('^', 'pow', [generator, nodes.constant(remainder)]));
          }
          return;
        }
        factors.push(exponent === 1 ? generator : nodes.operator('^', 'pow', [generator, nodes.constant(exponent)]));
      });
      size += factors.length;
      return factors.reduce((product, factor) => nodes.operator('*', 'multiply', [product, factor]));
    });
    if (!changed || size > MAXIMUM_RADICAL_REDUCTION_NODES) {
      return null;
    }
    return terms.reduce((sum, term) => nodes.operator('+', 'add', [sum, term]));
  }
}

const MAXIMUM_RADICAL_ROUNDS = 4;
const MAXIMUM_RADICAL_REDUCTION_NODES = 5000;

interface Radical {
  readonly radicand: MathNode;
  readonly index: number;
}

/** sqrt(u) or nthRoot(u, n) with an integer literal n >= 2. */
function radicalOf(node: MathNode): Radical | null {
  const call = node as MathNode & {fn?: {name?: string}; args?: readonly MathNode[]};
  if (call.type !== 'FunctionNode' || !call.args) return null;
  const name = call.fn?.name;
  if (name === 'sqrt' && call.args.length === 1) {
    return {radicand: call.args[0]!, index: 2};
  }
  if (name === 'nthRoot' && call.args.length === 2) {
    const index = exactRationalValue(call.args[1]!);
    if (index !== null && index.denominator === 1n && index.numerator >= 2n && index.numerator <= 64n) {
      return {radicand: call.args[0]!, index: Number(index.numerator)};
    }
  }
  return null;
}

function nodeCount(node: MathNode): number {
  let count = 0;
  node.traverse(() => {
    count += 1;
  });
  return count;
}
