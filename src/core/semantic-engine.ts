import {exactRationalValue} from './exact-rational.js';
import {
  isConstantNode,
  isFunctionNode,
  isOperatorNode,
  isParenthesisNode,
  isSymbolNode
} from 'mathjs';
import type {MathNode} from 'mathjs';
import {DefinednessAnalyzer} from './definedness.js';
import {discoverFreeSymbols} from './free-symbols.js';
import {domainImplies} from './domains.js';
import type {SymbolicDomain} from './domains.js';
import {MathAdapter} from './math-adapter.js';
import {OperationContext} from './operation-context.js';
import {
  createJudgment,
  predicateKey,
  PredicateFactory
} from './predicate.js';
import type {
  Judgment,
  RequirementResult,
  SymbolicEvidence,
  SymbolicPredicate,
  SymbolicProperty
} from './predicate.js';
import {SymbolicRegistry} from './registry.js';
import {PROPERTY_SIGNS, signOf} from './sign.js';
import type {SignHost} from './sign.js';

interface Evaluation {
  readonly succeeded: boolean;
  readonly value?: unknown;
}

interface NumericScalar {
  readonly re: number;
  readonly im: number;
  /** Exact signs of the real and imaginary parts, read from the representation. */
  readonly reSign: -1 | 0 | 1;
  readonly imSign: -1 | 0 | 1;
  readonly integer: boolean;
  /** Exact parity of an integer value, when the representation provides it. */
  readonly parity: 'even' | 'odd' | null;
  readonly rational: boolean;
  readonly finite: boolean;
}

function numberSign(value: number): -1 | 0 | 1 {
  return value > 0 ? 1 : value < 0 ? -1 : 0;
}

function numberParity(value: number): 'even' | 'odd' | null {
  return Number.isInteger(value) ? (Math.abs(value % 2) === 1 ? 'odd' : 'even') : null;
}

/**
 * Standard mathematical constants. When the name resolves to the standard value,
 * the constant has only these justified facts, never facts read from a rounded
 * lookup value. Scope bindings shadow them.
 */
const NAMED_CONSTANTS: Readonly<Record<string, number>> = Object.freeze({
  pi: Math.PI,
  PI: Math.PI,
  tau: 2 * Math.PI,
  e: Math.E,
  E: Math.E,
  phi: (1 + Math.sqrt(5)) / 2,
  SQRT2: Math.SQRT2,
  SQRT1_2: Math.SQRT1_2,
  LN2: Math.LN2,
  LN10: Math.LN10,
  LOG2E: Math.LOG2E,
  LOG10E: Math.LOG10E
});

/** Facts every standard positive real constant justifiably has. */
const POSITIVE_CONSTANT_FACTS: Readonly<Record<string, boolean>> = Object.freeze({
  defined: true, finite: true, scalar: true, commutative: true,
  nonzero: true, positive: true, nonnegative: true,
  zero: false, negative: false, nonpositive: false
});

function propertyPredicate(
  factory: PredicateFactory,
  property: SymbolicProperty,
  expression: MathNode
): SymbolicPredicate {
  return factory.property(property, expression);
}

/** Conservative 3-valued semantic queries over MathJS expression trees. */
export class PredicateEngine {
  readonly #math: MathAdapter;
  readonly #predicates: PredicateFactory;
  readonly #registry: SymbolicRegistry;
  readonly #definedness: DefinednessAnalyzer;

  constructor(
    math: MathAdapter,
    predicates: PredicateFactory,
    registry: SymbolicRegistry,
    definedness: DefinednessAnalyzer
  ) {
    this.#math = math;
    this.#predicates = predicates;
    this.#registry = registry;
    this.#definedness = definedness;
    Object.freeze(this);
  }

  ask(predicate: SymbolicPredicate, context: OperationContext): Judgment {
    return context.memoize(
      predicate.expression,
      `predicate:${predicateKey(predicate)}`,
      () => this.#askUncached(predicate, context)
    );
  }

  require(
    predicate: SymbolicPredicate,
    context: OperationContext
  ): RequirementResult {
    const judgment = this.ask(predicate, context);
    if (judgment.truth === 'proven') {
      return Object.freeze({kind: 'satisfied', judgment});
    }
    if (judgment.truth === 'disproven') {
      return Object.freeze({kind: 'rejected', reason: 'disproven', judgment});
    }
    if (context.mode === 'conditional') {
      return Object.freeze({
        kind: 'conditional',
        requirements: judgment.requirements,
        judgment
      });
    }
    return Object.freeze({kind: 'rejected', reason: 'unproven', judgment});
  }

  #askUncached(
    predicate: SymbolicPredicate,
    context: OperationContext
  ): Judgment {
    const assumed = context.assumptions.ask(predicate);
    if (assumed.truth !== 'unknown') {
      return assumed;
    }

    const exact = this.#fromExactRational(predicate);
    if (exact) {
      return exact;
    }

    // Only a literal or a caller-bound value is judged by value, in its own
    // representation. A compound closed expression is never evaluated to prove
    // a property: rounding (underflow, cancellation) is not evidence. Standard
    // named constants have only their justified facts.
    const named = this.#namedConstant(predicate, context);
    if (named) {
      return named;
    }
    const evaluation = this.#leafValue(predicate.expression, context);
    if (evaluation.succeeded) {
      const evaluated = this.#fromValue(
        predicate,
        evaluation.value,
        predicate.expression
      );
      if (evaluated) {
        return evaluated;
      }
    }

    const structural = this.#fromStructure(predicate, context);
    return structural ?? createJudgment('unknown', [predicate]);
  }

  /** The value of a literal or of a symbol bound by the scope or namespace. */
  #leafValue(expression: MathNode, context: OperationContext): Evaluation {
    if (isConstantNode(expression)) {
      return Object.freeze({succeeded: true, value: expression.value});
    }
    if (isSymbolNode(expression)) {
      if (Object.prototype.hasOwnProperty.call(context.scope, expression.name)) {
        return Object.freeze({succeeded: true, value: context.scope[expression.name]});
      }
      if (this.#math.has(expression.name)) {
        return Object.freeze({succeeded: true, value: this.#math.lookup(expression.name)});
      }
    }
    return Object.freeze({succeeded: false});
  }

  /** Justified facts of a standard named constant that the scope does not shadow. */
  #namedConstant(predicate: SymbolicPredicate, context: OperationContext): Judgment | null {
    const expression = predicate.expression;
    if (!isSymbolNode(expression) ||
      Object.prototype.hasOwnProperty.call(context.scope, expression.name) ||
      !Object.prototype.hasOwnProperty.call(NAMED_CONSTANTS, expression.name) ||
      !this.#math.has(expression.name)) {
      return null;
    }
    const value = this.#math.lookup(expression.name) as {toNumber?: () => number} | number;
    const numeric = typeof value === 'number' ? value : value?.toNumber?.();
    if (numeric !== NAMED_CONSTANTS[expression.name]) {
      return null; // not the standard constant: judge it as a caller value
    }
    const evidence: readonly SymbolicEvidence[] = [{source: 'structure', detail: `named-constant:${expression.name}`}];
    if (predicate.kind === 'domain') {
      return predicate.domain === 'real' || predicate.domain === 'complex'
        ? createJudgment('proven', [], evidence)
        : createJudgment('unknown', [predicate], evidence);
    }
    const fact = POSITIVE_CONSTANT_FACTS[predicate.property];
    return fact === undefined
      ? createJudgment('unknown', [predicate], evidence)
      : createJudgment(fact ? 'proven' : 'disproven', [], evidence);
  }

  #guard(name: string, value: unknown): boolean {
    const guard = this.#math.lookup(name);
    if (typeof guard === 'function') {
      try {
        if (Boolean((guard as (candidate: unknown) => unknown)(value))) {
          return true;
        }
      } catch {
        // Fall through to MathJS's instance marker contract.
      }
    }
    if (!value || typeof value !== 'object') {
      return false;
    }
    const prototype = Object.getPrototypeOf(value) as Record<string, unknown> | null;
    return prototype?.[name] === true;
  }

  #numeric(
    value: unknown,
    expression: MathNode
  ): NumericScalar | null {
    if (typeof value === 'number') {
      return {
        re: value,
        im: 0,
        reSign: numberSign(value),
        imSign: 0,
        integer: Number.isInteger(value),
        parity: numberParity(value),
        rational: Number.isFinite(value) && (Number.isInteger(value) || isConstantNode(expression)),
        finite: Number.isFinite(value)
      };
    }
    if (typeof value === 'bigint') {
      return {
        re: Number(value),
        im: 0,
        reSign: value > 0n ? 1 : value < 0n ? -1 : 0,
        imSign: 0,
        integer: true,
        parity: value % 2n === 0n ? 'even' : 'odd',
        rational: true,
        finite: true
      };
    }
    if (this.#guard('isComplex', value)) {
      const complex = value as {readonly re: number; readonly im: number};
      return {
        re: complex.re,
        im: complex.im,
        reSign: numberSign(complex.re),
        imSign: numberSign(complex.im),
        integer: complex.im === 0 && Number.isInteger(complex.re),
        parity: complex.im === 0 ? numberParity(complex.re) : null,
        rational: complex.im === 0 && Number.isInteger(complex.re),
        finite: Number.isFinite(complex.re) && Number.isFinite(complex.im)
      };
    }
    if (this.#guard('isFraction', value)) {
      // Read the sign, numerator and denominator directly: converting a tiny
      // fraction to a number can underflow to zero.
      const candidate = value as {
        readonly s?: number | bigint;
        readonly n?: number | bigint;
        readonly d?: number | bigint;
        valueOf?: () => number;
      };
      const numerator = BigInt(candidate.n ?? 0);
      const denominator = BigInt(candidate.d ?? 1);
      const sign = numerator === 0n ? 0 : BigInt(candidate.s ?? 1) < 0n ? -1 : 1;
      const integer = denominator === 1n;
      return {
        re: Number(candidate.valueOf?.()),
        im: 0,
        reSign: sign,
        imSign: 0,
        integer,
        parity: integer ? (numerator % 2n === 0n ? 'even' : 'odd') : null,
        rational: true,
        finite: true
      };
    }
    if (this.#guard('isBigNumber', value)) {
      // Use the BigNumber's own predicates: toNumber can underflow or overflow.
      const candidate = value as {
        isInteger(): boolean;
        isFinite(): boolean;
        isZero(): boolean;
        isNegative(): boolean;
        isNaN(): boolean;
        mod(divisor: number): {isZero(): boolean};
        toNumber(): number;
      };
      const finite = candidate.isFinite();
      const integer = finite && candidate.isInteger();
      return {
        re: candidate.toNumber(),
        im: 0,
        reSign: candidate.isNaN() ? 0 : candidate.isZero() ? 0 : candidate.isNegative() ? -1 : 1,
        imSign: 0,
        integer,
        parity: integer ? (candidate.mod(2).isZero() ? 'even' : 'odd') : null,
        rational: finite && (integer || isConstantNode(expression)),
        finite
      };
    }
    return null;
  }

  /**
   * Exact judgment for constant arithmetic expressions. Floating-point evaluation
   * would decide `1 + 1e-17 - 1` is zero; exact rationals decide it correctly.
   */
  #fromExactRational(predicate: SymbolicPredicate): Judgment | null {
    const value = exactRationalValue(predicate.expression);
    if (value === null) {
      return null;
    }
    const {numerator: n, denominator: d} = value;
    let holds: boolean | null;
    if (predicate.kind === 'domain') {
      holds = predicate.domain === 'integer' ? d === 1n : true;
    } else {
      switch (predicate.property) {
        case 'defined':
        case 'finite':
        case 'scalar':
        case 'commutative':
          holds = true;
          break;
        case 'zero': holds = n === 0n; break;
        case 'nonzero': holds = n !== 0n; break;
        case 'positive': holds = n > 0n; break;
        case 'nonnegative': holds = n >= 0n; break;
        case 'negative': holds = n < 0n; break;
        case 'nonpositive': holds = n <= 0n; break;
        case 'even': holds = d === 1n && n % 2n === 0n; break;
        case 'odd': holds = d === 1n && n % 2n !== 0n; break;
        default: holds = null;
      }
    }
    return holds === null
      ? null
      : createJudgment(holds ? 'proven' : 'disproven', [], [{
        source: 'evaluation',
        detail: `exact:${predicate.expression.toString()}`
      }]);
  }

  #fromValue(
    predicate: SymbolicPredicate,
    value: unknown,
    expression: MathNode
  ): Judgment | null {
    const numeric = this.#numeric(value, expression);
    const evidence: readonly SymbolicEvidence[] = [{
      source: 'evaluation',
      detail: expression.toString()
    }];

    if (predicate.kind === 'domain') {
      if (!numeric || !numeric.finite) {
        return createJudgment('disproven', [], evidence);
      }
      let truth: Judgment['truth'];
      switch (predicate.domain) {
        case 'complex':
          truth = 'proven';
          break;
        case 'real':
          truth = numeric.imSign === 0 ? 'proven' : 'disproven';
          break;
        case 'integer':
          truth = numeric.imSign === 0 && numeric.integer ? 'proven' : 'disproven';
          break;
        case 'rational':
          if (numeric.imSign !== 0) {
            truth = 'disproven';
          } else if (numeric.rational) {
            truth = 'proven';
          } else {
            return null;
          }
          break;
      }
      return createJudgment(truth, [], evidence);
    }

    let truth: Judgment['truth'] | null = null;
    switch (predicate.property) {
      case 'defined':
        truth = value !== undefined && value !== null &&
          (!numeric || numeric.finite)
          ? 'proven'
          : 'disproven';
        break;
      case 'finite':
        truth = numeric?.finite === true ? 'proven' : 'disproven';
        break;
      case 'scalar':
      case 'commutative':
        truth = numeric ? 'proven' : 'disproven';
        break;
      case 'zero':
        truth = numeric && numeric.finite
          ? numeric.reSign === 0 && numeric.imSign === 0 ? 'proven' : 'disproven'
          : null;
        break;
      case 'nonzero':
        truth = numeric && numeric.finite
          ? numeric.reSign !== 0 || numeric.imSign !== 0 ? 'proven' : 'disproven'
          : null;
        break;
      case 'positive':
        truth = numeric && numeric.finite
          ? numeric.imSign === 0 && numeric.reSign > 0 ? 'proven' : 'disproven'
          : null;
        break;
      case 'nonnegative':
        truth = numeric && numeric.finite
          ? numeric.imSign === 0 && numeric.reSign >= 0 ? 'proven' : 'disproven'
          : null;
        break;
      case 'negative':
        truth = numeric && numeric.finite
          ? numeric.imSign === 0 && numeric.reSign < 0 ? 'proven' : 'disproven'
          : null;
        break;
      case 'nonpositive':
        truth = numeric && numeric.finite
          ? numeric.imSign === 0 && numeric.reSign <= 0 ? 'proven' : 'disproven'
          : null;
        break;
      case 'even':
        truth = numeric && numeric.finite
          ? numeric.integer && numeric.parity === 'even' ? 'proven' : 'disproven'
          : null;
        break;
      case 'odd':
        truth = numeric && numeric.finite
          ? numeric.integer && numeric.parity === 'odd' ? 'proven' : 'disproven'
          : null;
        break;
    }
    return truth ? createJudgment(truth, [], evidence) : null;
  }

  #withExpression(
    predicate: SymbolicPredicate,
    expression: MathNode
  ): SymbolicPredicate {
    return predicate.kind === 'domain'
      ? this.#predicates.domain(expression, predicate.domain)
      : this.#predicates.property(predicate.property, expression);
  }

  #requirements(
    predicates: readonly SymbolicPredicate[],
    context: OperationContext,
    detail: string
  ): Judgment {
    const unique = new Map<string, SymbolicPredicate>();
    const evidence: SymbolicEvidence[] = [];
    let disproven = false;
    for (const predicate of predicates) {
      const judgment = this.ask(predicate, context);
      evidence.push(...judgment.evidence);
      if (judgment.truth === 'disproven') {
        disproven = true;
      } else if (judgment.truth === 'unknown') {
        for (const requirement of judgment.requirements) {
          unique.set(predicateKey(requirement), requirement);
        }
      }
    }
    evidence.push({source: 'structure', detail});
    if (disproven) {
      return createJudgment('disproven', [], evidence);
    }
    if (unique.size === 0) {
      return createJudgment('proven', [], evidence);
    }
    return createJudgment('unknown', [...unique.values()], evidence);
  }

  #definedFromStructure(
    predicate: SymbolicPredicate,
    context: OperationContext
  ): Judgment | null {
    if (predicate.kind !== 'property' || predicate.property !== 'defined') {
      return null;
    }
    const requirements = this.#definedness.requirements(predicate.expression, {
      domain: context.domain,
      includeLeafDefinedness: true
    });
    const predicateIdentity = predicateKey(predicate);
    const requiresSelf = requirements.some((requirement) =>
      predicateKey(requirement) === predicateIdentity
    );
    const dependencies = requirements.filter((requirement) =>
      predicateKey(requirement) !== predicateIdentity
    );
    const dependencyJudgment = dependencies.length === 0
      ? null
      : this.#requirements(dependencies, context, 'definedness-requirements');
    if (dependencyJudgment?.truth === 'disproven') {
      return dependencyJudgment;
    }
    if (requiresSelf) {
      return createJudgment(
        'unknown',
        [predicate],
        dependencyJudgment?.evidence ?? []
      );
    }
    return dependencyJudgment;
  }

  #fromStructure(
    predicate: SymbolicPredicate,
    context: OperationContext
  ): Judgment | null {
    const expression = predicate.expression;
    if (isParenthesisNode(expression)) {
      return this.ask(this.#withExpression(predicate, expression.content), context);
    }

    // Static type evidence: an array or object literal is not a scalar number.
    if (expression.type === 'ArrayNode' || expression.type === 'ObjectNode') {
      const nonScalar = predicate.kind === 'domain' ||
        predicate.property === 'scalar' ||
        ['zero', 'nonzero', 'positive', 'negative', 'nonnegative', 'nonpositive', 'even', 'odd']
          .includes(predicate.property);
      if (nonScalar) {
        return createJudgment('disproven', [], [{source: 'structure', detail: 'non-scalar-literal'}]);
      }
    }

    const defined = this.#definedFromStructure(predicate, context);
    if (defined) {
      return defined;
    }

    // A real-domain operation ranges its genuinely free symbols over the reals;
    // names the namespace or scope resolve are judged by value instead.
    if (
      predicate.kind === 'domain' &&
      isSymbolNode(expression) &&
      context.domain === 'real' &&
      (predicate.domain === 'real' || predicate.domain === 'complex') &&
      !this.#isResolved(expression.name, context)
    ) {
      return createJudgment('proven', [], [{source: 'structure', detail: 'real-domain-symbol'}]);
    }

    // Compositional sign inference decides a sign property outright only when
    // its requirements are proven; otherwise the finer rules below are kept.
    let signJudgment: Judgment | null = null;
    const admitted = predicate.kind === 'property' ? PROPERTY_SIGNS[predicate.property] : undefined;
    if (admitted !== undefined) {
      const inference = signOf(expression, context, this.#signHost);
      if (inference) {
        const inside = (inference.set & ~admitted) === 0;
        const disjoint = (inference.set & admitted) === 0;
        if (inside || disjoint) {
          const requirements = inference.requirements.length === 0
            ? createJudgment('proven')
            : this.#requirements(inference.requirements, context, 'sign-requirements');
          if (requirements.truth === 'proven') {
            return createJudgment(inside ? 'proven' : 'disproven', [], [
              {source: 'structure', detail: 'sign-inference'}
            ]);
          }
          if (inside && requirements.truth === 'unknown') {
            signJudgment = requirements;
          }
        }
      }
    }

    const rule = isOperatorNode(expression)
      ? this.#operatorJudgment(predicate, expression, context)
      : isFunctionNode(expression) && isSymbolNode(expression.fn)
        ? this.#functionJudgment(predicate, expression, context)
        : null;
    if (rule && rule.truth !== 'unknown') {
      return rule;
    }
    if (signJudgment && (rule === null || rule.requirements.length === 0)) {
      return signJudgment;
    }
    return rule;
  }

  #isResolved(name: string, context: OperationContext): boolean {
    return Object.prototype.hasOwnProperty.call(context.scope, name) || this.#math.has(name);
  }

  get #signHost(): SignHost {
    return {
      ask: (predicate, context) => this.ask(predicate, context),
      predicates: this.#predicates,
      operatorSemantic: (fn) => this.#registry.getOperator(fn)?.semantic ?? 'opaque',
      signFacet: (name) => this.#registry.getFunction(name)?.sign,
      isResolved: (name, context) => this.#isResolved(name, context)
    };
  }

  #operatorJudgment(
    predicate: SymbolicPredicate,
    expression: import('mathjs').OperatorNode<
      import('mathjs').OperatorNodeOp,
      import('mathjs').OperatorNodeFn,
      MathNode[]
    >,
    context: OperationContext
  ): Judgment | null {
    const semantics = this.#registry.getOperator(expression.fn)?.semantic ?? 'opaque';
    const args = expression.args;

    if (predicate.kind === 'domain') {
      if (semantics === 'division' && predicate.domain === 'integer') {
        return null;
      }
      if (
        semantics === 'addition' ||
        semantics === 'subtraction' ||
        semantics === 'negation' ||
        semantics === 'multiplication' ||
        semantics === 'division'
      ) {
        const requirements: SymbolicPredicate[] = args.map((argument) =>
          this.#predicates.domain(argument, predicate.domain)
        );
        if (semantics === 'division' && args[1]) {
          requirements.push(this.#predicates.nonzero(args[1]));
        }
        return this.#requirements(
          requirements,
          context,
          `${semantics}-domain-${predicate.domain}`
        );
      }
      return null;
    }

    if (predicate.property === 'scalar' || predicate.property === 'commutative') {
      return this.#requirements(
        args.map((argument) => this.#predicates.scalar(argument)),
        context,
        `${semantics}-${predicate.property}`
      );
    }

    if (semantics === 'negation' && args[0]) {
      const mapped: Partial<Record<SymbolicProperty, SymbolicProperty>> = {
        zero: 'zero',
        nonzero: 'nonzero',
        positive: 'negative',
        nonnegative: 'nonpositive',
        negative: 'positive',
        nonpositive: 'nonnegative',
        finite: 'finite',
        even: 'even',
        odd: 'odd'
      };
      const property = mapped[predicate.property];
      return property
        ? this.ask(propertyPredicate(this.#predicates, property, args[0]), context)
        : null;
    }

    if (semantics === 'multiplication') {
      if (predicate.property === 'zero') {
        const judgments = args.map((argument) =>
          this.ask(this.#predicates.zero(argument), context)
        );
        if (judgments.some((judgment) => judgment.truth === 'proven')) {
          return createJudgment('proven', [], [{
            source: 'structure', detail: 'zero-factor'
          }]);
        }
      }
      if (predicate.property === 'nonzero') {
        return this.#requirements(
          args.map((argument) => this.#predicates.nonzero(argument)),
          context,
          'nonzero-product'
        );
      }
    }

    // A defined quotient is nonzero exactly when its numerator is nonzero; the
    // denominator must be nonzero for the quotient to be defined at all.
    if (predicate.property === 'nonzero' && semantics === 'division' && args.length === 2) {
      return this.#requirements(
        args.map((argument) => this.#predicates.nonzero(argument)),
        context,
        'nonzero-quotient'
      );
    }

    if (
      predicate.property === 'finite' &&
      (semantics === 'addition' ||
        semantics === 'subtraction' ||
        semantics === 'negation' ||
        semantics === 'multiplication' ||
        semantics === 'division')
    ) {
      const requirements = args.map((argument) => this.#predicates.finite(argument));
      if (semantics === 'division' && args[1]) {
        requirements.push(this.#predicates.nonzero(args[1]));
      }
      return this.#requirements(requirements, context, `${semantics}-finite`);
    }

    return null;
  }

  #functionJudgment(
    predicate: SymbolicPredicate,
    expression: import('mathjs').FunctionNode,
    context: OperationContext
  ): Judgment | null {
    if (!isSymbolNode(expression.fn)) {
      return null;
    }
    const semantics = this.#registry.getFunction(expression.fn.name)?.semantic ?? 'opaque';
    if (semantics === 'opaque') {
      return null;
    }
    const argument = expression.args[0];
    if (!argument) {
      return null;
    }

    if (predicate.kind === 'domain') {
      if (predicate.domain === 'integer' || predicate.domain === 'rational') {
        return null;
      }
      const argumentDomain: SymbolicDomain = predicate.domain === 'complex'
        ? 'complex'
        : 'real';
      const requirements = [
        this.#predicates.domain(argument, argumentDomain),
        this.#predicates.defined(expression)
      ];
      const result = this.#requirements(
        requirements,
        context,
        `${semantics}-${predicate.domain}`
      );
      return result.truth === 'proven' &&
        domainImplies(argumentDomain, predicate.domain)
        ? result
        : result;
    }

    if (predicate.property === 'scalar' || predicate.property === 'commutative') {
      return this.#requirements(
        expression.args.map((entry) => this.#predicates.scalar(entry)),
        context,
        `${semantics}-${predicate.property}`
      );
    }

    // In the real domain, signs of calls come from the registry sign facets
    // (compositional inference, above). These rules carry explicit realness or
    // radicand requirements, so they also hold in other domains.
    if (predicate.property === 'positive' && semantics === 'exponential') {
      return this.#requirements(
        [this.#predicates.real(argument)],
        context,
        'real-exponential-positive'
      );
    }
    if (
      predicate.property === 'nonnegative' &&
      (semantics === 'absolute' || semantics === 'square-root')
    ) {
      const requirements = semantics === 'absolute'
        ? [this.#predicates.real(argument)]
        : [this.#predicates.nonnegative(argument)];
      return this.#requirements(
        requirements,
        context,
        `${semantics}-nonnegative`
      );
    }
    return null;
  }
}
