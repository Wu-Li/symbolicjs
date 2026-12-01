import type {MathNode} from 'mathjs';
import {nodeSymbols} from '../analysis.js';
import {AssumptionSet} from './assumptions.js';
import type {OperationContext, OperationContextOptions} from './operation-context.js';
import type {SymbolicPredicate} from './predicate.js';
import {predicateKey} from './predicate.js';
import {DefinednessAnalyzer} from './definedness.js';
import {EquivalenceEngine} from './equivalence.js';
import {exactRationalValue} from './exact-rational.js';
import {finiteScalar} from './scalar.js';
import {substituteSymbol} from './substitution.js';
import type {PredicateEngine} from './semantic-engine.js';

export type VerificationTruth = 'proven' | 'rejected' | 'inconclusive';

export interface VerificationEvidence {
  readonly kind: 'equivalence' | 'numeric-residual' | 'numeric-counterexample';
  readonly detail?: string;
}

export interface ExpressionVerificationResult {
  readonly status: VerificationTruth;
  readonly reason?: string;
  readonly requirements: readonly SymbolicPredicate[];
  readonly evidence: readonly VerificationEvidence[];
}

/** How definedness obligations of the substituted sides are derived. */
export type VerificationDefinednessPolicy = 'full' | 'legacy-solver';

export interface VerifyExpressionOptions extends OperationContextOptions {
  readonly tolerance?: number;
  readonly samples?: readonly number[];
  /**
   * Caller-supplied requirements the candidate must satisfy (for example, solver
   * branch conditions). Proven requirements are dropped, a disproven or mutually
   * inconsistent set rejects the candidate, and numeric samples that do not satisfy
   * every remaining requirement are skipped rather than counted as evidence.
   */
  readonly requirements?: readonly SymbolicPredicate[];
  /**
   * `full` (the default) includes leaf definedness of every substituted subexpression.
   * `legacy-solver` matches the obligations the existing solvers have always used.
   */
  readonly definedness?: VerificationDefinednessPolicy;
}

export type OperationContextFactory = (options: OperationContextOptions) => OperationContext;

const DEFAULT_SAMPLES = Object.freeze([-3, -1, 0.5, 2, 5]);
const DEFAULT_TOLERANCE = 1e-10;

function freezeRequirements(values: readonly SymbolicPredicate[]): readonly SymbolicPredicate[] {
  const unique = new Map<string, SymbolicPredicate>();
  for (const value of values) unique.set(predicateKey(value), value);
  return Object.freeze([...unique.values()].sort((left, right) =>
    predicateKey(left).localeCompare(predicateKey(right))
  ));
}

function result(
  status: VerificationTruth,
  reason: string | undefined,
  requirements: readonly SymbolicPredicate[],
  evidence: readonly VerificationEvidence[]
): ExpressionVerificationResult {
  return Object.freeze({
    status,
    ...(reason ? {reason} : {}),
    requirements: freezeRequirements(requirements),
    evidence: Object.freeze(evidence.map((entry) => Object.freeze({...entry})))
  });
}

/** `true`/`false` when comparable; `null` when either side is not a finite scalar. */
function close(left: unknown, right: unknown, tolerance: number): boolean | null {
  const lhs = finiteScalar(left);
  const rhs = finiteScalar(right);
  if (!lhs || !rhs) {
    return typeof left === 'boolean' && typeof right === 'boolean' ? left === right : null;
  }
  const distance = Math.hypot(lhs.re - rhs.re, lhs.im - rhs.im);
  return distance <= tolerance * Math.max(1, Math.hypot(lhs.re, lhs.im), Math.hypot(rhs.re, rhs.im));
}

interface NormalizedRequirements {
  readonly contradictory: boolean;
  readonly remaining: readonly SymbolicPredicate[];
}

/** Reusable candidate/substitution verification built on shared semantic services. */
export class VerificationEngine {
  readonly #equivalence: EquivalenceEngine;
  readonly #definedness: DefinednessAnalyzer;
  readonly #semantics: PredicateEngine;
  readonly #context: OperationContextFactory;

  constructor(
    equivalence: EquivalenceEngine,
    definedness: DefinednessAnalyzer,
    semantics: PredicateEngine,
    context: OperationContextFactory
  ) {
    this.#equivalence = equivalence;
    this.#definedness = definedness;
    this.#semantics = semantics;
    this.#context = context;
    Object.freeze(this);
  }

  verifySubstitution(
    left: MathNode,
    right: MathNode,
    target: string,
    candidate: MathNode,
    context: OperationContext,
    options: VerifyExpressionOptions = {}
  ): ExpressionVerificationResult {
    const tolerance = options.tolerance ?? DEFAULT_TOLERANCE;
    if (!Number.isFinite(tolerance) || tolerance <= 0) {
      throw new RangeError('Verification tolerance must be positive and finite');
    }

    const lhs = substituteSymbol(left, target, candidate);
    const rhs = substituteSymbol(right, target, candidate);
    const legacy = options.definedness === 'legacy-solver';
    const definednessOptions = {
      domain: context.domain,
      ...(legacy ? {includeLeafDefinedness: false, legacySolverCompatibility: true} : {})
    };
    const normalized = this.#normalize([
      ...(options.requirements ?? []),
      ...this.#definedness.requirements(lhs, definednessOptions),
      ...this.#definedness.requirements(rhs, definednessOptions)
    ], context);
    if (normalized.contradictory) {
      return result('rejected', 'contradictory-conditions', [], []);
    }
    const requirements = normalized.remaining;

    const symbols = [...new Set([
      ...nodeSymbols(lhs),
      ...nodeSymbols(rhs),
      ...requirements.flatMap((requirement) => nodeSymbols(requirement.expression))
    ])].filter((name) => name !== target).sort();

    // Closed constant candidates (typical numeric roots) are verified numerically
    // with the solver tolerance, as they always have been; a symbolic proof would
    // not change their status and its polynomial expansion is the costliest stage.
    if (symbols.length > 0) {
      let equivalent = this.#equivalence.equivalent(lhs, rhs, context);
      if (equivalent.truth !== 'proven' && context.domain === 'real' &&
        (requirements.length > 0 || context.assumptions.size > 0)) {
        // The candidate is only claimed where its requirements hold, so they may be
        // assumed when proving it, for example sqrt(x^2) = x where x >= 0. The
        // real-algebraic profile applies such sign-dependent radical rewrites.
        equivalent = this.#equivalence.equivalent(
          lhs,
          rhs,
          context.with({assumptions: requirements.map((predicate) => ({predicate, truth: 'proven' as const}))}),
          {profile: 'real-algebraic'}
        );
      }
      if (equivalent.truth === 'proven') {
        // A proof is only as good as its requirements: if they are disproven or
        // inconsistent with the candidate's requirements, fall back to evidence.
        const proof = this.#normalize([...requirements, ...equivalent.requirements], context);
        if (!proof.contradictory) {
          return result('proven', undefined, proof.remaining, [
            {kind: 'equivalence', detail: equivalent.evidence.map((entry) => entry.kind).join(',')}
          ]);
        }
      }
      // The equivalence engine proves or returns unknown; counterexamples come
      // from the requirement-aware sampling below.
    }

    if (symbols.length === 0) {
      if (lhs.equals(rhs)) {
        return result('proven', undefined, requirements, [
          {kind: 'equivalence', detail: 'structural-identity'}
        ]);
      }
      const exactLeft = exactRationalValue(lhs);
      const exactRight = exactRationalValue(rhs);
      if (exactLeft && exactRight &&
        exactLeft.numerator === exactRight.numerator &&
        exactLeft.denominator === exactRight.denominator) {
        return result('proven', undefined, requirements, [
          {kind: 'equivalence', detail: 'exact-rational'}
        ]);
      }
      try {
        const comparison = close(
          context.math.evaluate(lhs, context.scope),
          context.math.evaluate(rhs, context.scope),
          tolerance
        );
        return comparison === true
          ? result('proven', undefined, requirements, [{kind: 'numeric-residual'}])
          : result('rejected', 'numeric-mismatch', requirements, [{kind: 'numeric-counterexample'}]);
      } catch {
        return result('rejected', 'undefined-candidate', requirements, []);
      }
    }

    const samples = options.samples ?? DEFAULT_SAMPLES;
    let agreement = 0;
    for (let index = 0; index < samples.length; index += 1) {
      const sample = Object.fromEntries(symbols.map((symbol, offset) => [
        symbol,
        samples[(index + offset) % samples.length]!
      ]));
      const scope = {...context.scope, ...sample};
      if (!this.#holds(requirements, context, scope)) {
        continue;
      }
      try {
        const comparison = close(
          context.math.evaluate(lhs, scope),
          context.math.evaluate(rhs, scope),
          tolerance
        );
        if (comparison === false) {
          return result('rejected', 'sample-mismatch', requirements, [{kind: 'numeric-counterexample'}]);
        }
        if (comparison === true) agreement += 1;
      } catch {
        // An unusable sample is not evidence for or against the candidate.
      }
    }

    return result(
      'inconclusive',
      agreement > 0 ? 'numeric-evidence-only' : 'no-valid-samples',
      requirements,
      agreement > 0 ? [{kind: 'numeric-residual'}] : []
    );
  }

  #normalize(
    requirements: readonly SymbolicPredicate[],
    context: OperationContext
  ): NormalizedRequirements {
    const remaining = new Map<string, SymbolicPredicate>();
    let assumptions = new AssumptionSet();
    for (const requirement of requirements) {
      const judgment = this.#semantics.ask(requirement, context);
      if (judgment.truth === 'proven') continue;
      if (judgment.truth === 'disproven') {
        return {contradictory: true, remaining: []};
      }
      try {
        assumptions = assumptions.with(requirement);
      } catch {
        return {contradictory: true, remaining: []};
      }
      remaining.set(predicateKey(requirement), requirement);
    }
    return {contradictory: false, remaining: [...remaining.values()]};
  }

  #holds(
    requirements: readonly SymbolicPredicate[],
    context: OperationContext,
    scope: Readonly<Record<string, unknown>>
  ): boolean {
    // A sample outside the caller's assumptions is no evidence either way. The
    // assumptions are evaluated at the sample directly: asking the engine would
    // answer from the assumption set itself, whatever the sample.
    for (const entry of context.assumptions.entries()) {
      const holds = sampleSatisfies(entry.predicate, () => context.math.evaluate(entry.predicate.expression, scope));
      if (holds !== (entry.truth === 'proven')) return false;
    }
    if (requirements.length === 0) return true;
    const sampleContext = this.#context({
      domain: context.domain,
      mode: context.mode,
      assumptions: context.assumptions,
      limits: context.limits,
      scope
    });
    // Sampling is numeric evidence, never proof: a requirement the engine cannot
    // prove at the sample is checked by evaluating it there.
    return requirements.every((requirement) =>
      this.#semantics.ask(requirement, sampleContext).truth === 'proven' ||
      sampleSatisfies(requirement, () => context.math.evaluate(requirement.expression, scope))
    );
  }
}

/** Whether a requirement holds for one numeric sample value (evidence only). */
export function sampleSatisfies(requirement: SymbolicPredicate, evaluate: () => unknown): boolean {
  let value: unknown;
  try {
    value = evaluate();
  } catch {
    return false;
  }
  if (typeof value === 'boolean') {
    return requirement.kind === 'property' &&
      ['defined', 'finite', 'scalar', 'commutative'].includes(requirement.property);
  }
  const complex = value as {re?: unknown; im?: unknown} | null;
  const [re, im] = typeof value === 'number'
    ? [value, 0]
    : complex && typeof complex.re === 'number' && typeof complex.im === 'number'
      ? [complex.re, complex.im]
      : [Number.NaN, Number.NaN];
  if (!Number.isFinite(re) || !Number.isFinite(im)) return false;
  if (requirement.kind === 'domain') {
    return requirement.domain === 'complex' || (requirement.domain === 'real' && im === 0) ||
      (requirement.domain === 'integer' && im === 0 && Number.isInteger(re));
  }
  switch (requirement.property) {
    case 'defined': case 'finite': case 'scalar': case 'commutative': return true;
    case 'zero': return re === 0 && im === 0;
    case 'nonzero': return re !== 0 || im !== 0;
    case 'positive': return im === 0 && re > 0;
    case 'nonnegative': return im === 0 && re >= 0;
    case 'negative': return im === 0 && re < 0;
    case 'nonpositive': return im === 0 && re <= 0;
    default: return false;
  }
}
