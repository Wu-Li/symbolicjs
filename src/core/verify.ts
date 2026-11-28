import {isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {nodeSymbols} from '../analysis.js';
import {AssumptionSet} from './assumptions.js';
import type {OperationContext, OperationContextOptions} from './operation-context.js';
import type {SymbolicPredicate} from './predicate.js';
import {predicateKey} from './predicate.js';
import {DefinednessAnalyzer} from './definedness.js';
import {EquivalenceEngine} from './equivalence.js';
import {exactRationalValue} from './exact-rational.js';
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

function substitute(node: MathNode, target: string, replacement: MathNode): MathNode {
  return node.transform<MathNode>((candidate) =>
    isSymbolNode(candidate) && candidate.name === target ? replacement : candidate
  );
}

function finiteScalar(value: unknown): {re: number; im: number} | null {
  if (typeof value === 'number') return Number.isFinite(value) ? {re: value, im: 0} : null;
  if (typeof value === 'bigint') {
    const converted = Number(value);
    return Number.isFinite(converted) ? {re: converted, im: 0} : null;
  }
  if (value && typeof value === 'object' && 're' in value && 'im' in value &&
    typeof value.re === 'number' && typeof value.im === 'number') {
    return Number.isFinite(value.re) && Number.isFinite(value.im)
      ? {re: value.re, im: value.im}
      : null;
  }
  if (value && typeof value === 'object' && 'toNumber' in value && typeof value.toNumber === 'function') {
    const converted = value.toNumber();
    return Number.isFinite(converted) ? {re: converted, im: 0} : null;
  }
  return null;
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

    const lhs = substitute(left, target, candidate);
    const rhs = substitute(right, target, candidate);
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
      const equivalent = this.#equivalence.equivalent(lhs, rhs, context);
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
    if (requirements.length === 0) return true;
    const sampleContext = this.#context({
      domain: context.domain,
      mode: context.mode,
      assumptions: context.assumptions,
      limits: context.limits,
      scope
    });
    return requirements.every((requirement) =>
      this.#semantics.ask(requirement, sampleContext).truth === 'proven'
    );
  }
}
