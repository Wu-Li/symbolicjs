import {withHelp} from './help/documentation.js';
import {symbolicKernelDoc} from './help/catalog.js';
import {isConstantNode} from 'mathjs';
import type {MathJsInstance, MathNode} from 'mathjs';
import {nodeSymbols} from './analysis.js';
import {exactRationalValue} from './core/exact-rational.js';
import {conditionToPredicate, predicateToCondition} from './core/legacy-condition.js';
import {predicateKey} from './core/predicate.js';
import {finiteNumber, finiteScalar} from './core/scalar.js';
import {substituteSymbol} from './core/substitution.js';
import type {SymbolicContext} from './core/symbolic-context.js';
import {customFactory} from './custom-factory.js';
import type {AssumptionSet} from './core/assumptions.js';
import {isAssumptionSet, parseAssumptions} from './solve/assumptions.js';
import {DEFAULT_SOLVE_TOLERANCE} from './solve-types.js';
import type {
  SolveOptions,
  Condition,
  ConditionKind,
  VerificationResult
} from './solve-types.js';
import type {EqualityNode} from './types.js';

interface KernelDependencies {
  simplifyCore: MathJsInstance['simplifyCore'];
  symbolic: SymbolicContext;
}

export interface NormalizedConditions {
  readonly conditions: readonly Condition[];
  readonly contradictory: boolean;
}

function frozenVerification(
  status: VerificationResult['status'],
  reason?: string
): VerificationResult {
  return Object.freeze(reason ? {status, reason} : {status});
}

/** Nonzero finite constants small enough for MathJS tolerances to treat as zero. */
const TINY_CONSTANT = 1e-12;

function containsTinyConstant(node: MathNode): boolean {
  let found = false;
  node.traverse((candidate) => {
    if (found || !isConstantNode(candidate)) return;
    const value = finiteScalar(candidate.value);
    if (value && ((value.re !== 0 && Math.abs(value.re) <= TINY_CONSTANT) ||
      (value.im !== 0 && Math.abs(value.im) <= TINY_CONSTANT))) {
      found = true;
    }
  });
  return found;
}

export class SymbolicKernel {
  readonly #simplifyCore: KernelDependencies['simplifyCore'];
  readonly #symbolic: SymbolicContext;

  constructor(dependencies: KernelDependencies) {
    this.#simplifyCore = dependencies.simplifyCore;
    this.#symbolic = dependencies.symbolic;
  }

  /** Shared MathJS-native symbolic services behind this compatibility facade. */
  get symbolic(): SymbolicContext {
    return this.#symbolic;
  }

  substitute(node: MathNode, target: string, replacement: MathNode): MathNode {
    if (!node?.isNode || !replacement?.isNode) {
      throw new TypeError('MathJS nodes expected for substitution');
    }
    return substituteSymbol(node, target, replacement);
  }

  simplify(node: MathNode): MathNode {
    // MathJS simplifyCore treats constants within its equality tolerance as zero
    // (simplifyCore(1e-17 * 1) is 0), which silently changes values. Such trees are
    // returned unsimplified rather than altered.
    if (containsTinyConstant(node)) {
      return node;
    }
    try {
      return this.#simplifyCore(node) as MathNode;
    } catch {
      // MathJS 15 cannot always convert an evaluated Complex value back into
      // a node (for example, simplifyCore(sqrt(-1))). Keeping the original
      // immutable tree is the conservative symbolic result.
      return node;
    }
  }

  condition(kind: ConditionKind, expression: MathNode): Condition {
    if (!expression?.isNode) {
      throw new TypeError('MathJS node expected for condition');
    }
    return Object.freeze({kind, expression});
  }

  conditionsForDefinedness(node: MathNode): readonly Condition[] {
    const analysis = this.#symbolic.definedness(node, {
      domain: 'real',
      mode: 'conditional',
      includeLeafDefinedness: false,
      legacySolverCompatibility: true
    });
    return Object.freeze(analysis.requirements
      .map((predicate) => predicateToCondition(predicate))
      .filter((condition): condition is Condition => condition !== null));
  }

  /**
   * Builds the caller's assumption set from `SolveOptions.assumptions`. Throws a
   * RangeError when the assumptions contradict each other (as detected by the
   * assumption set) and a TypeError for an unsupported form.
   */
  assumptionSet(input: SolveOptions['assumptions']): AssumptionSet | undefined {
    if (input === undefined) return undefined;
    if (isAssumptionSet(input)) return input;
    const symbolic = this.#symbolic;
    const predicates = parseAssumptions(input, {
      parse: (source) => symbolic.nodes.parse(source),
      predicates: symbolic.predicates,
      nodes: symbolic.nodes,
      conditionToPredicate: (condition) => conditionToPredicate(symbolic.predicates, condition)
    });
    return symbolic.assumptions(predicates.map((predicate) => ({predicate, truth: 'proven' as const})));
  }

  normalizeConditions(conditions: readonly Condition[], given?: AssumptionSet): NormalizedConditions {
    const unique = new Map<string, Condition>();
    let assumptions = given ?? this.#symbolic.assumptions();

    for (const condition of conditions) {
      const expression = this.simplify(condition.expression);
      const normalized = this.condition(condition.kind, expression);
      const predicate = conditionToPredicate(this.#symbolic.predicates, normalized);
      const judgment = this.#symbolic.ask(predicate, {
        domain: 'real',
        ...(given ? {assumptions: given} : {})
      });
      if (judgment.truth === 'proven') {
        continue;
      }
      if (judgment.truth === 'disproven') {
        return Object.freeze({conditions: Object.freeze([]), contradictory: true});
      }
      try {
        assumptions = assumptions.with(predicate);
      } catch {
        return Object.freeze({conditions: Object.freeze([]), contradictory: true});
      }
      // Deduplicate by structural identity: distinct trees can print identically
      // (MathJS prints ConstantNode(-3) ^ 2 and -(3 ^ 2) both as "-3 ^ 2").
      unique.set(predicateKey(predicate), normalized);
    }

    let remaining = [...unique.values()].sort((lhs, rhs) =>
      (lhs.kind + ':' + lhs.expression.toString())
        .localeCompare(rhs.kind + ':' + rhs.expression.toString())
    );
    // Under caller assumptions, judge each condition against the assumptions and
    // the solution's other conditions, which hold together. Conditions are visited
    // in sorted order and a dropped one no longer supports the rest, so two
    // mutually implying conditions are never both dropped and the input order
    // does not matter. Without assumptions, conditions are judged alone, as before.
    if (given && remaining.length > 1) {
      const kept: Condition[] = [];
      for (let index = 0; index < remaining.length; index += 1) {
        const condition = remaining[index]!;
        const others = [...kept, ...remaining.slice(index + 1)]
          .map((other) => ({predicate: conditionToPredicate(this.#symbolic.predicates, other), truth: 'proven' as const}));
        let context: AssumptionSet;
        try {
          context = given.withAll(others);
        } catch {
          return Object.freeze({conditions: Object.freeze([]), contradictory: true});
        }
        const truth = this.#symbolic.ask(conditionToPredicate(this.#symbolic.predicates, condition), {
          domain: 'real',
          assumptions: context
        }).truth;
        if (truth === 'disproven') {
          return Object.freeze({conditions: Object.freeze([]), contradictory: true});
        }
        if (truth !== 'proven') kept.push(condition);
      }
      remaining = kept;
    }

    return Object.freeze({
      conditions: Object.freeze(remaining),
      contradictory: false
    });
  }

  canonicalKey(node: MathNode): string {
    const canonical = this.#symbolic.canonicalize(node, {
      profile: 'scalar',
      domain: 'real',
      mode: 'conditional'
    }).expression;
    if (nodeSymbols(canonical).length === 0) {
      const exact = exactRationalValue(canonical);
      if (exact !== null) {
        // Keep the legacy "number:" key whenever the exact value is exactly a
        // float, so keys stay stable; values a float would round (1/3) get an
        // exact key and are no longer merged with a nearby literal.
        const approximate = Number(exact.numerator) / Number(exact.denominator);
        const roundTrip = Number.isFinite(approximate)
          ? exactRationalValue(this.#symbolic.nodes.constant(approximate))
          : null;
        return roundTrip &&
          roundTrip.numerator === exact.numerator &&
          roundTrip.denominator === exact.denominator
          ? 'number:' + (approximate === 0 ? '0' : approximate.toString())
          : `rational:${exact.numerator}/${exact.denominator}`;
      }
      try {
        const value = finiteNumber(this.#symbolic.math.evaluate(canonical));
        if (value !== null) {
          // Irrational constants (sqrt(2), pi) are keyed by their value.
          return 'number:' + (value === 0 ? '0' : value.toString());
        }
      } catch {
        // Fall through to the canonical structural identity.
      }
    }
    const key = this.#symbolic.structure.key(canonical, {
      parentheses: 'transparent'
    });
    return 'canonical:' +
      this.#symbolic.structure.fingerprint(canonical, {
        parentheses: 'transparent'
      }) + ':' + key;
  }

  /**
   * Legacy candidate-verification contract over the shared verification service.
   * Conditions become requirements; obligations use the solvers' long-standing
   * legacy definedness policy, and verification runs in conditional real mode.
   */
  verify(
    equation: EqualityNode,
    target: string,
    candidate: MathNode,
    conditions: readonly Condition[] = [],
    tolerance = DEFAULT_SOLVE_TOLERANCE,
    assumptions?: AssumptionSet
  ): VerificationResult {
    if (!Number.isFinite(tolerance) || tolerance <= 0) {
      throw new RangeError('Verification tolerance must be positive and finite');
    }
    const verification = this.#symbolic.verifySubstitution(
      equation.lhs,
      equation.rhs,
      target,
      candidate,
      {
        domain: 'real',
        mode: 'conditional',
        tolerance,
        definedness: 'legacy-solver',
        ...(assumptions ? {assumptions} : {}),
        requirements: conditions.map((condition) =>
          conditionToPredicate(this.#symbolic.predicates, condition)
        )
      }
    );
    return frozenVerification(verification.status, verification.reason);
  }
}

export const createSymbolicKernel = /* @__PURE__ */ withHelp(customFactory(
  'symbolicKernel',
  ['simplifyCore', 'symbolic'],
  (rawDependencies) => new SymbolicKernel(
    rawDependencies as unknown as KernelDependencies
  )
), symbolicKernelDoc);
