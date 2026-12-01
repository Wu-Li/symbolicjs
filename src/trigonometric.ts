import {withHelp} from './help/documentation.js';
import {trigonometricSolveDoc} from './help/catalog.js';
import {
  isConstantNode,
  isFunctionNode,
  isSymbolNode
} from 'mathjs';
import type {MathJsInstance, MathNode} from 'mathjs';
import {nodeSymbols} from './analysis.js';
import {SolverContext} from './budget.js';
import {customFactory} from './custom-factory.js';
import type {SymbolicKernel} from './kernel.js';
import {presentResult} from './solve/conditions.js';
import {allocateIntegerParameter} from './parametric.js';
import {printSafe} from './core/presentation.js';
import {normalizeRadicals} from './core/radicals.js';
import {freshSymbolName, replaceSubtree} from './core/substitution.js';
import {conditionToPredicate} from './core/legacy-condition.js';
import {DEFAULT_CIRCULAR_SEMANTICS} from './core/registry.js';
import type {CircularSemantics} from './core/registry.js';
import {
  limitResult,
  parametricResult,
  unsupportedResult
} from './solve-types.js';
import type {
  Condition,
  FiniteSolutions,
  LimitResult,
  ParametricFamily,
  PartialResult,
  Solution,
  SolveOptions,
  SolveResult
} from './solve-types.js';
import type {EqualityNode, EqualityNodeConstructor} from './types.js';

/** Compatibility alias: circular-function facts now live in the symbolic registry. */
export type CircularFunctionDefinition = CircularSemantics;

/** Compatibility export of the default registry's circular-function facts. */
export const CIRCULAR_FUNCTIONS: Readonly<Record<string, CircularFunctionDefinition>> =
  DEFAULT_CIRCULAR_SEMANTICS;

interface TrigonometricDependencies {
  ConstantNode: MathJsInstance['ConstantNode'];
  EqualityNode: EqualityNodeConstructor;
  FunctionNode: MathJsInstance['FunctionNode'];
  OperatorNode: MathJsInstance['OperatorNode'];
  SymbolNode: MathJsInstance['SymbolNode'];
  canonicalizeParametricFamilies(
    families: readonly ParametricFamily[],
    usedSymbols?: readonly string[]
  ): readonly ParametricFamily[];
  symbolicKernel: SymbolicKernel;
}

interface PeriodicBranch {
  readonly value: MathNode;
  readonly conditions: readonly Condition[];
  readonly inverseFunction: string;
  readonly period: MathNode;
  readonly branch: string;
}

function isSolutionArray(
  value: readonly Solution[] | LimitResult | null
): value is readonly Solution[] {
  return Array.isArray(value);
}

function targetOccurrences(node: MathNode, target: string): number {
  let count = 0;
  node.traverse((candidate) => {
    if (isSymbolNode(candidate) && candidate.name === target) {
      count += 1;
    }
  });
  return count;
}

export class TrigonometricEngine {
  readonly #dependencies: TrigonometricDependencies;

  constructor(dependencies: TrigonometricDependencies) {
    this.#dependencies = dependencies;
  }

  /** Circular-function facts from this instance's symbolic registry. */
  #circular(name: string): CircularSemantics | undefined {
    return this.#dependencies.symbolicKernel.symbolic.registry.getFunction(name)?.circular;
  }

  #isInverse(name: string): boolean {
    return ['asin', 'acos', 'atan'].includes(name) &&
      this.#dependencies.symbolicKernel.symbolic.registry.getFunction(name)?.semantic ===
        'inverse-circular';
  }

  #constant(value: number): MathNode {
    return new this.#dependencies.ConstantNode(value);
  }

  #symbol(name: string): MathNode {
    return new this.#dependencies.SymbolNode(name);
  }

  #operator(op: string, fn: string, left: MathNode, right?: MathNode): MathNode {
    const args: MathNode[] = right === undefined ? [left] : [left, right];
    return new this.#dependencies.OperatorNode(
      op as never,
      fn as never,
      args
    );
  }

  #function(name: string, argument: MathNode): MathNode {
    return new this.#dependencies.FunctionNode(
      new this.#dependencies.SymbolNode(name),
      [argument]
    );
  }

  #add(left: MathNode, right: MathNode): MathNode {
    return this.#operator('+', 'add', left, right);
  }

  #subtract(left: MathNode, right: MathNode): MathNode {
    return this.#operator('-', 'subtract', left, right);
  }

  #multiply(left: MathNode, right: MathNode): MathNode {
    return this.#operator('*', 'multiply', left, right);
  }

  #divide(left: MathNode, right: MathNode): MathNode {
    return this.#operator('/', 'divide', left, right);
  }

  #negate(value: MathNode): MathNode {
    return this.#operator('-', 'unaryMinus', value);
  }

  #pow(left: MathNode, right: number): MathNode {
    return this.#operator('^', 'pow', left, this.#constant(right));
  }

  #condition(kind: Condition['kind'], expression: MathNode): Condition {
    return this.#dependencies.symbolicKernel.condition(kind, expression);
  }

  #numericValue(node: MathNode): number | null {
    if (nodeSymbols(node).length > 0) {
      return null;
    }
    try {
      const value = node.compile().evaluate();
      if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
      }
      if (
        value &&
        typeof value === 'object' &&
        'toNumber' in value &&
        typeof value.toNumber === 'function'
      ) {
        const converted = value.toNumber();
        return Number.isFinite(converted) ? converted : null;
      }
    } catch {
      return null;
    }
    return null;
  }

  #period(multiplier: number): MathNode {
    return multiplier === 1
      ? this.#symbol('pi')
      : this.#multiply(this.#constant(multiplier), this.#symbol('pi'));
  }

  #withPeriod(offset: MathNode, period: MathNode, parameter: string): MathNode {
    return this.#dependencies.symbolicKernel.simplify(this.#add(
      offset,
      this.#multiply(period, this.#symbol(parameter))
    ));
  }

  #rangeCondition(value: MathNode): Condition {
    return this.#condition('nonnegative', this.#subtract(
      this.#constant(1),
      this.#pow(value, 2)
    ));
  }

  #primaryBranches(
    name: 'sin' | 'cos' | 'tan',
    value: MathNode,
    parameter: string,
    inheritedConditions: readonly Condition[] = []
  ): readonly PeriodicBranch[] {
    const numeric = this.#numericValue(value);
    const tolerance = 1e-12;
    const period = this.#period(this.#circular(name)?.periodMultiplier ?? (name === 'tan' ? 1 : 2));
    const conditions = name === 'tan'
      ? [...inheritedConditions]
      : [...inheritedConditions, this.#rangeCondition(value)];
    if (numeric !== null && name !== 'tan' && (numeric < -1 || numeric > 1)) {
      return [];
    }

    if (name === 'sin') {
      if (numeric !== null && Math.abs(numeric) <= tolerance) {
        const compactPeriod = this.#period(1);
        return [{
          value: this.#withPeriod(this.#constant(0), compactPeriod, parameter),
          conditions,
          inverseFunction: 'asin',
          period: compactPeriod,
          branch: 'zero'
        }];
      }
      if (numeric !== null && Math.abs(numeric - 1) <= tolerance) {
        return [{
          value: this.#withPeriod(this.#divide(this.#symbol('pi'), this.#constant(2)), period, parameter),
          conditions,
          inverseFunction: 'asin',
          period,
          branch: 'maximum'
        }];
      }
      if (numeric !== null && Math.abs(numeric + 1) <= tolerance) {
        return [{
          value: this.#withPeriod(this.#negate(
            this.#divide(this.#symbol('pi'), this.#constant(2))
          ), period, parameter),
          conditions,
          inverseFunction: 'asin',
          period,
          branch: 'minimum'
        }];
      }
      const principal = this.#function('asin', value);
      return [
        {
          value: this.#withPeriod(principal, period, parameter),
          conditions,
          inverseFunction: 'asin',
          period,
          branch: 'principal'
        },
        {
          value: this.#withPeriod(
            this.#subtract(this.#symbol('pi'), principal),
            period,
            parameter
          ),
          conditions,
          inverseFunction: 'asin',
          period,
          branch: 'supplementary'
        }
      ];
    }

    if (name === 'cos') {
      if (numeric !== null && Math.abs(numeric) <= tolerance) {
        const compactPeriod = this.#period(1);
        return [{
          value: this.#withPeriod(
            this.#divide(this.#symbol('pi'), this.#constant(2)),
            compactPeriod,
            parameter
          ),
          conditions,
          inverseFunction: 'acos',
          period: compactPeriod,
          branch: 'zero'
        }];
      }
      if (numeric !== null && Math.abs(numeric - 1) <= tolerance) {
        return [{
          value: this.#withPeriod(this.#constant(0), period, parameter),
          conditions,
          inverseFunction: 'acos',
          period,
          branch: 'maximum'
        }];
      }
      if (numeric !== null && Math.abs(numeric + 1) <= tolerance) {
        return [{
          value: this.#withPeriod(this.#symbol('pi'), period, parameter),
          conditions,
          inverseFunction: 'acos',
          period,
          branch: 'minimum'
        }];
      }
      const principal = this.#function('acos', value);
      return [
        {
          value: this.#withPeriod(principal, period, parameter),
          conditions,
          inverseFunction: 'acos',
          period,
          branch: 'principal'
        },
        {
          value: this.#withPeriod(this.#negate(principal), period, parameter),
          conditions,
          inverseFunction: 'acos',
          period,
          branch: 'reflection'
        }
      ];
    }

    const principal = this.#function('atan', value);
    return [{
      value: this.#withPeriod(principal, period, parameter),
      conditions,
      inverseFunction: 'atan',
      period,
      branch: 'principal'
    }];
  }

  #periodicBranches(
    name: string,
    value: MathNode,
    parameter: string
  ): readonly PeriodicBranch[] {
    if (name === 'sin' || name === 'cos' || name === 'tan') {
      return this.#primaryBranches(name, value, parameter);
    }
    const numeric = this.#numericValue(value);
    if (name === 'sec' || name === 'csc') {
      if (numeric === 0) {
        return [];
      }
      const conditions = [
        this.#condition('nonzero', value),
        this.#condition('nonnegative', this.#subtract(this.#pow(value, 2), this.#constant(1)))
      ];
      return this.#primaryBranches(
        name === 'sec' ? 'cos' : 'sin',
        this.#divide(this.#constant(1), value),
        parameter,
        conditions
      );
    }
    if (name === 'cot') {
      const halfPi = this.#divide(this.#symbol('pi'), this.#constant(2));
      const period = this.#period(1);
      if (numeric !== null && Math.abs(numeric) <= 1e-12) {
        return [{
          value: this.#withPeriod(halfPi, period, parameter),
          conditions: [],
          inverseFunction: 'acot',
          period,
          branch: 'zero'
        }];
      }
      const nonzero = this.#condition('nonzero', value);
      const reciprocal = this.#primaryBranches(
        'tan',
        this.#divide(this.#constant(1), value),
        parameter,
        [nonzero]
      );
      if (numeric !== null) {
        return reciprocal;
      }
      return [
        ...reciprocal,
        {
          value: this.#withPeriod(halfPi, period, parameter),
          conditions: [this.#condition('zero', value)],
          inverseFunction: 'acot',
          period,
          branch: 'zero'
        }
      ];
    }
    return [];
  }

  #inverseConditions(name: string, value: MathNode): readonly Condition[] | null {
    const numeric = this.#numericValue(value);
    const halfPi = this.#divide(this.#symbol('pi'), this.#constant(2));
    if (numeric !== null) {
      const valid = name === 'asin'
        ? numeric >= -Math.PI / 2 && numeric <= Math.PI / 2
        : name === 'acos'
          ? numeric >= 0 && numeric <= Math.PI
          : numeric > -Math.PI / 2 && numeric < Math.PI / 2;
      return valid ? [] : null;
    }
    if (name === 'asin') {
      return [
        this.#condition('nonnegative', this.#add(value, halfPi)),
        this.#condition('nonnegative', this.#subtract(halfPi, value))
      ];
    }
    if (name === 'acos') {
      return [
        this.#condition('nonnegative', value),
        this.#condition('nonnegative', this.#subtract(this.#symbol('pi'), value))
      ];
    }
    return [
      this.#condition('positive', this.#add(value, halfPi)),
      this.#condition('positive', this.#subtract(halfPi, value))
    ];
  }

  /**
   * Solves `lhs = rhs` for an affine generator symbol (the target, or a fresh
   * symbol bound to a trig call) with the shared affine view: a*t + b = 0 gives
   * t = -b/a. This is a
   * construction, so the result is exact; it requires a != 0 unless proven and the
   * definedness of both sides with the generator bound to the candidate. A zero or
   * non-affine coefficient yields null, matching the former degree-1 polynomial
   * solve this replaces.
   */
  #solveAffine(
    lhs: MathNode,
    rhs: MathNode,
    generator: string,
    target: string
  ): readonly Solution[] | LimitResult | null {
    const kernel = this.#dependencies.symbolicKernel;
    const symbolic = kernel.symbolic;
    const view = symbolic.algebra.affine(
      symbolic.nodes.operator('-', 'subtract', [lhs, rhs]),
      {generator, domain: 'real', mode: 'conditional'}
    );
    if (view.kind === 'limit') {
      return limitResult(target, 'total-work');
    }
    if (view.kind !== 'view') {
      return null;
    }
    const {coefficient, constant} = view.view;
    const coefficientValue = this.#numericValue(coefficient);
    if (coefficientValue === 0) {
      return null;
    }
    const constantValue: unknown = isConstantNode(constant) ? constant.value : undefined;
    const negated = typeof constantValue === 'number' && Number.isFinite(constantValue)
      ? this.#constant(constantValue === 0 ? 0 : -constantValue)
      : this.#negate(constant);
    let value = kernel.simplify(this.#divide(negated, coefficient));
    if (this.#numericValue(value) === 0) {
      value = this.#constant(0);
    }
    value = printSafe(normalizeRadicals(value, symbolic.nodes), symbolic.nodes);
    const bind = (node: MathNode) => kernel.substitute(node, generator, value);
    const definedness = [
      ...kernel.conditionsForDefinedness(bind(lhs)),
      ...kernel.conditionsForDefinedness(bind(rhs))
    ];
    // a != 0 is required unless the definedness conditions already imply it (for
    // sin(x)/a = 1 the coefficient 1/a is nonzero wherever a != 0 holds).
    let coefficientImplied = coefficientValue !== null;
    if (!coefficientImplied) {
      try {
        const assumptions = definedness.reduce(
          (set, condition) => set.with(conditionToPredicate(symbolic.predicates, condition)),
          symbolic.assumptions()
        );
        coefficientImplied = symbolic.ask(symbolic.predicates.nonzero(coefficient), {
          domain: 'real',
          mode: 'conditional',
          assumptions
        }).truth === 'proven';
      } catch {
        // Inconsistent definedness: keep the explicit coefficient condition.
      }
    }
    const normalized = kernel.normalizeConditions([
      ...(coefficientImplied ? [] : [this.#condition('nonzero', coefficient)]),
      ...definedness
    ]);
    if (normalized.contradictory) {
      return null;
    }
    return Object.freeze([Object.freeze({
      value,
      conditions: normalized.conditions,
      exact: true,
      verification: Object.freeze({
        status: 'proven',
        evidence: Object.freeze({method: 'construction'})
      })
    })]);
  }

  #solveInverse(
    equation: EqualityNode,
    target: string,
    name: string,
    inner: MathNode,
    value: MathNode,
    outerConditions: readonly Condition[],
    options?: SolveOptions
  ): SolveResult {
    const range = this.#inverseConditions(name, value);
    if (range === null) {
      return Object.freeze({kind: 'contradiction', target, conditions: Object.freeze([])});
    }
    const direct = this.#function(
      name === 'asin' ? 'sin' : name === 'acos' ? 'cos' : 'tan',
      value
    );
    const candidates = this.#solveAffine(inner, direct, target, target);
    if (candidates === null) {
      return unsupportedResult(target, 'unsupported-trig-form');
    }
    if (!isSolutionArray(candidates)) {
      return candidates;
    }
    const solutions: Solution[] = [];
    for (const candidate of candidates) {
      const normalized = this.#dependencies.symbolicKernel.normalizeConditions([
        ...outerConditions,
        ...range,
        ...candidate.conditions
      ]);
      if (!normalized.contradictory) {
        solutions.push(Object.freeze({
          value: candidate.value,
          conditions: normalized.conditions,
          exact: true,
          verification: Object.freeze({
            status: 'proven',
            evidence: Object.freeze({method: 'construction'})
          })
        }));
      }
    }
    if (solutions.length === 0) {
      return Object.freeze({kind: 'contradiction', target, conditions: Object.freeze([])});
    }
    const frozen = Object.freeze(solutions);
    if (frozen.some((solution) => solution.conditions.length > 0)) {
      return Object.freeze({
        kind: 'partial',
        target,
        solutions: frozen,
        remainder: equation,
        reason: 'verification-inconclusive'
      });
    }
    return Object.freeze({kind: 'finite', target, solutions: frozen}) as FiniteSolutions;
  }

  solve(
    equation: EqualityNode,
    target: string,
    options?: SolveOptions
  ): SolveResult {
    if (options?.domain === 'complex') {
      return unsupportedResult(target, 'unsupported-domain');
    }
    const supportedNodes: MathNode[] = [];
    for (const root of [equation.lhs, equation.rhs]) {
      root.traverse((candidate) => {
        if (
          isFunctionNode(candidate) &&
          isSymbolNode(candidate.fn) &&
          (this.#circular(candidate.fn.name) !== undefined ||
            this.#isInverse(candidate.fn.name)) &&
          candidate.args.length === 1 &&
          targetOccurrences(candidate, target) > 0
        ) {
          supportedNodes.push(candidate);
        }
      });
    }
    if (supportedNodes.length === 0) {
      return unsupportedResult(target, 'no-rule');
    }
    if (supportedNodes.length !== 1) {
      return unsupportedResult(target, 'unsupported-trig-form');
    }
    const trigNode = supportedNodes[0]!;
    if (!isFunctionNode(trigNode) || !isSymbolNode(trigNode.fn)) {
      return unsupportedResult(target, 'unsupported-trig-form');
    }
    const name = trigNode.fn.name;
    const inner = trigNode.args[0]!;
    const used = new Set([
      ...nodeSymbols(equation.lhs),
      ...nodeSymbols(equation.rhs),
      target
    ]);
    // Affine degree-1 solving is charged against the polynomial-degree budget, as
    // the degree-1 polynomial solve it replaces was.
    const degreeLimit = new SolverContext(target, options).checkPolynomialDegree(1);
    if (degreeLimit) {
      return degreeLimit;
    }
    // Hygienic atom binding: the trig call is bound to a fresh symbol that occurs
    // nowhere in the equation, and the equation is analysed as affine in it.
    const atom = freshSymbolName(used, '__symbolicjs_trig_atom');
    const atomNode = this.#symbol(atom);
    const outerCandidates = this.#solveAffine(
      replaceSubtree(equation.lhs, trigNode, atomNode),
      replaceSubtree(equation.rhs, trigNode, atomNode),
      atom,
      target
    );
    if (outerCandidates === null) {
      return unsupportedResult(target, 'unsupported-trig-form');
    }
    if (!isSolutionArray(outerCandidates)) {
      return limitResult(target, outerCandidates.limit);
    }
    const context = new SolverContext(target, options);
    const families: ParametricFamily[] = [];

    for (const outerCandidate of outerCandidates) {
      if (nodeSymbols(outerCandidate.value).includes(target)) {
        return unsupportedResult(target, 'unsupported-trig-form');
      }
      if (this.#isInverse(name)) {
        return this.#solveInverse(
          equation,
          target,
          name,
          inner,
          outerCandidate.value,
          outerCandidate.conditions,
          options
        );
      }
      const parameter = allocateIntegerParameter(used);
      const branches = this.#periodicBranches(name, outerCandidate.value, parameter.name);
      if (branches.length === 0) {
        return Object.freeze({kind: 'contradiction', target, conditions: Object.freeze([])});
      }
      const branchLimit = context.consume('branches', branches.length);
      if (branchLimit) {
        return branchLimit;
      }
      for (const branch of branches) {
        const workLimit = context.consume('total-work');
        if (workLimit) {
          return workLimit;
        }
        const innerCandidates = this.#solveAffine(inner, branch.value, target, target);
        if (innerCandidates && !isSolutionArray(innerCandidates)) {
          return innerCandidates;
        }
        if (!innerCandidates) {
          return unsupportedResult(target, 'unsupported-trig-form');
        }
        for (const candidate of innerCandidates) {
          const familyLimit = context.consume('parametric-families');
          if (familyLimit) {
            return familyLimit;
          }
          const normalized = this.#dependencies.symbolicKernel.normalizeConditions([
            ...outerCandidate.conditions,
            ...branch.conditions,
            ...candidate.conditions
          ]);
          if (normalized.contradictory) {
            continue;
          }
          families.push(Object.freeze({
            value: candidate.value,
            parameters: Object.freeze([parameter]),
            conditions: normalized.conditions,
            exact: true,
            verification: Object.freeze({
              status: 'proven',
              evidence: Object.freeze({method: 'construction'})
            }),
            certificate: Object.freeze({
              kind: 'periodic',
              functionName: name,
              inverseFunction: branch.inverseFunction,
              period: branch.period,
              inner,
              branch: branch.branch
            })
          }));
        }
      }
    }

    if (families.length === 0) {
      return Object.freeze({kind: 'contradiction', target, conditions: Object.freeze([])});
    }
    return parametricResult(
      target,
      this.#dependencies.canonicalizeParametricFamilies(families, [...used])
    );
  }
}

export const createTrigonometricSolve = /* @__PURE__ */ withHelp(customFactory(
  'trigonometricSolve',
  [
    'ConstantNode',
    'EqualityNode',
    'FunctionNode',
    'OperatorNode',
    'SymbolNode',
    'canonicalizeParametricFamilies',
    'symbolicKernel'
  ],
  (rawDependencies) => {
    const engine = new TrigonometricEngine(
      rawDependencies as unknown as TrigonometricDependencies
    );
    return (
      equation: EqualityNode,
      target: string,
      options?: SolveOptions
    ) => presentResult(
      engine.solve(equation, target, options),
      equation,
      options,
      (rawDependencies as unknown as {symbolicKernel: SymbolicKernel}).symbolicKernel
    );
  }
), trigonometricSolveDoc);
