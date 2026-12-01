import {withHelp} from './help/documentation.js';
import {compoundTrigonometricSolveDoc} from './help/catalog.js';
import {createCompoundTrigRewriteRules} from './core/rule-packs.js';
import {strategy} from './core/rewrite.js';
import type {RewriteStrategy} from './core/rewrite.js';
import {freshSymbolName} from './core/substitution.js';
import {
  isConstantNode,
  isFunctionNode,
  isOperatorNode,
  isParenthesisNode,
  isSymbolNode
} from 'mathjs';
import type {MathJsInstance, MathNode} from 'mathjs';
import {nodeSymbols} from './analysis.js';
import {SolverContext} from './budget.js';
import {customFactory} from './custom-factory.js';
import type {SymbolicKernel} from './kernel.js';
import {canonicalOptions, presentResult} from './solve/conditions.js';
import {limitResult, parametricResult, unsupportedResult} from './solve-types.js';
import type {
  Condition,
  LimitResult,
  ParametricFamily,
  ParametricSolutions,
  PartialResult,
  Solution,
  SolveOptions,
  SolveResult,
  UnsupportedResult
} from './solve-types.js';
import type {EqualityNode, EqualityNodeConstructor} from './types.js';

interface CompoundDependencies {
  ConstantNode: MathJsInstance['ConstantNode'];
  EqualityNode: EqualityNodeConstructor;
  FunctionNode: MathJsInstance['FunctionNode'];
  OperatorNode: MathJsInstance['OperatorNode'];
  SymbolNode: MathJsInstance['SymbolNode'];
  canonicalizeParametricFamilies(
    families: readonly ParametricFamily[],
    usedSymbols?: readonly string[]
  ): readonly ParametricFamily[];
  polynomialSolve(
    equation: EqualityNode,
    target: string,
    options?: SolveOptions,
    maximumDegree?: number
  ): SolveResult;
  trigonometricSolve(
    equation: EqualityNode,
    target: string,
    options?: SolveOptions
  ): SolveResult;
  symbolicKernel: SymbolicKernel;
}

interface NormalizedEquation {
  readonly equation: EqualityNode;
  readonly changed: boolean;
}

function unwrap(node: MathNode): MathNode {
  return isParenthesisNode(node) ? unwrap(node.content) : node;
}

function trigCall(node: MathNode, names: readonly string[]): boolean {
  const value = unwrap(node);
  return isFunctionNode(value) && isSymbolNode(value.fn) && names.includes(value.fn.name);
}

/**
 * Cheap structural pre-filter mirroring the shapes of the compound rule pack's
 * patterns, so the rewrite engine is only invoked on nodes a rule could match.
 * The rules themselves still decide every rewrite.
 */
function mayRewrite(node: MathNode): boolean {
  const value = unwrap(node);
  if (isFunctionNode(value)) {
    const argument = value.args.length === 1 ? unwrap(value.args[0]!) : null;
    return trigCall(value, ['sin', 'cos', 'tan']) &&
      argument !== null && isOperatorNode(argument) && argument.fn === 'unaryMinus';
  }
  if (!isOperatorNode(value) || value.args.length !== 2) {
    return false;
  }
  if (value.fn === 'subtract') {
    return true;
  }
  if (value.fn === 'add') {
    return value.args.some((argument) => {
      const inner = unwrap(argument);
      return (isOperatorNode(inner) && inner.fn === 'unaryMinus') ||
        (isOperatorNode(inner) && inner.fn === 'pow' && trigCall(inner.args[0]!, ['sin', 'cos']));
    });
  }
  return value.fn === 'multiply' && value.args.every((argument) => trigCall(argument, ['sin', 'cos']));
}

function isSolutions(value: readonly Solution[] | LimitResult | null): value is readonly Solution[] {
  return Array.isArray(value);
}

export class CompoundTrigonometricEngine {
  readonly #dependencies: CompoundDependencies;

  constructor(dependencies: CompoundDependencies) {
    this.#dependencies = dependencies;
  }

  #constant(value: number): MathNode {
    return new this.#dependencies.ConstantNode(value);
  }

  #symbol(name: string): MathNode {
    return new this.#dependencies.SymbolNode(name);
  }

  #operator(op: string, fn: string, args: MathNode[]): MathNode {
    return new this.#dependencies.OperatorNode(op as never, fn as never, args);
  }

  #add(left: MathNode, right: MathNode): MathNode {
    return this.#operator('+', 'add', [left, right]);
  }

  #subtract(left: MathNode, right: MathNode): MathNode {
    return this.#operator('-', 'subtract', [left, right]);
  }

  #multiply(left: MathNode, right: MathNode): MathNode {
    return this.#operator('*', 'multiply', [left, right]);
  }

  #divide(left: MathNode, right: MathNode): MathNode {
    return this.#operator('/', 'divide', [left, right]);
  }

  #negate(value: MathNode): MathNode {
    return this.#operator('-', 'unaryMinus', [value]);
  }

  #pow(value: MathNode, exponent: number): MathNode {
    return this.#operator('^', 'pow', [value, this.#constant(exponent)]);
  }

  #function(name: string, argument: MathNode): MathNode {
    return new this.#dependencies.FunctionNode(this.#symbol(name), [argument]);
  }

  #functionParts(node: MathNode, name?: string): {name: string; argument: MathNode} | null {
    if (
      !isFunctionNode(node) ||
      !isSymbolNode(node.fn) ||
      node.args.length !== 1 ||
      (name !== undefined && node.fn.name !== name)
    ) {
      return null;
    }
    return {name: node.fn.name, argument: node.args[0]!};
  }

  #rulesCache: RewriteStrategy | undefined;

  /** The compound identities as one choice over the shared named rule pack. */
  #rules(): RewriteStrategy {
    this.#rulesCache ??= strategy.choice(
      ...createCompoundTrigRewriteRules(this.#dependencies.symbolicKernel.symbolic.nodes)
        .map((rule) => strategy.rule(rule))
    );
    return this.#rulesCache;
  }

  #normalize(
    equation: EqualityNode,
    target: string,
    context: SolverContext
  ): NormalizedEquation | LimitResult | UnsupportedResult {
    let current = equation;
    let changed = false;
    const visited = new Set<string>();
    while (true) {
      const key = `${current.lhs.toString({parenthesis: 'all'})}=:=${
        current.rhs.toString({parenthesis: 'all'})
      }`;
      if (visited.has(key)) {
        return unsupportedResult(target, 'unsupported-trig-form');
      }
      visited.add(key);
      let rewrites = 0;
      const symbolic = this.#dependencies.symbolicKernel.symbolic;
      const operation = symbolic.operation();
      const rules = this.#rules();
      // One pass applies the first matching rule at each node, top-down, without
      // revisiting a replacement (as the former private rewrite loop did).
      const transform = (root: MathNode) => root.transform<MathNode>((candidate) => {
        if (!mayRewrite(candidate)) {
          return candidate;
        }
        const rewritten = symbolic.rewrite.transform(candidate, rules, operation);
        if (rewritten.changed) {
          rewrites += 1;
          return rewritten.node;
        }
        return candidate;
      });
      const lhs = transform(current.lhs);
      const rhs = transform(current.rhs);
      if (rewrites === 0) {
        return {equation: current, changed};
      }
      const limit = context.consume('rewrite-steps', rewrites) ??
        context.consume('total-work', rewrites);
      if (limit) {
        return limit;
      }
      let nodes = 0;
      lhs.traverse(() => { nodes += 1; });
      rhs.traverse(() => { nodes += 1; });
      const sizeLimit = context.consume('symbolic-expression-nodes', nodes);
      if (sizeLimit) {
        return sizeLimit;
      }
      current = new this.#dependencies.EqualityNode(
        this.#dependencies.symbolicKernel.simplify(lhs),
        this.#dependencies.symbolicKernel.simplify(rhs)
      );
      changed = true;
    }
  }

  #targetTrigNodes(equation: EqualityNode, target: string): MathNode[] {
    const nodes: MathNode[] = [];
    for (const root of [equation.lhs, equation.rhs]) {
      root.traverse((candidate) => {
        const parts = this.#functionParts(candidate);
        if (
          parts &&
          (parts.name === 'sin' || parts.name === 'cos' || parts.name === 'tan') &&
          nodeSymbols(parts.argument).includes(target)
        ) {
          nodes.push(candidate);
        }
      });
    }
    return nodes;
  }

  #replaceEquivalent(root: MathNode, atom: MathNode, replacement: MathNode): MathNode {
    return root.transform<MathNode>((candidate) =>
      candidate.equals(atom) ? replacement : candidate
    );
  }

  #candidateValues(result: SolveResult): readonly Solution[] | LimitResult | null {
    if (result.kind === 'limit') {
      return result;
    }
    if (result.kind === 'finite' || result.kind === 'partial') {
      return result.solutions;
    }
    return null;
  }

  #mergeFamilies(
    target: string,
    equation: EqualityNode,
    entries: readonly {
      result: ParametricSolutions;
      conditions: readonly Condition[];
    }[],
    partial: boolean,
    auxiliary?: PartialResult
  ): SolveResult {
    const excluded = auxiliary?.excluded ?? [];
    const families: ParametricFamily[] = [];
    for (const entry of entries) {
      for (const family of entry.result.families) {
        const normalized = this.#dependencies.symbolicKernel.normalizeConditions([
          ...entry.conditions,
          ...family.conditions
        ]);
        if (!normalized.contradictory) {
          families.push(Object.freeze({...family, conditions: normalized.conditions}));
        }
      }
    }
    const canonical = this.#dependencies.canonicalizeParametricFamilies(
      families,
      [...new Set([
        ...nodeSymbols(equation.lhs),
        ...nodeSymbols(equation.rhs),
        target
      ])]
    );
    // E2.2: an incomplete auxiliary is never evidence of an empty set, so an
    // empty canonical family over it stays partial.
    if (canonical.length === 0 && !partial) {
      return Object.freeze({kind: 'contradiction', target, conditions: Object.freeze([])});
    }
    if (partial) {
      return Object.freeze({
        kind: 'partial',
        target,
        solutions: Object.freeze([]),
        families: canonical,
        remainder: equation,
        // The auxiliary polynomial's own gap, the stronger of it and the lift's
        // own: a coverage reason passes through unchanged (E2.2, never promotable);
        // an excluded coefficient case alone stays; otherwise an unproven root.
        reason: auxiliary && auxiliary.reason !== 'degenerate-case-excluded' &&
            auxiliary.reason !== 'verification-inconclusive'
          ? auxiliary.reason
          : auxiliary?.reason === 'degenerate-case-excluded' && !this.#unproven(canonical)
            ? 'degenerate-case-excluded'
            : 'verification-inconclusive',
        ...(excluded.length > 0 ? {excluded: Object.freeze([...excluded])} : {})
      }) as PartialResult;
    }
    return parametricResult(target, canonical);
  }

  #polynomialInOneAtom(
    equation: EqualityNode,
    target: string,
    nodes: readonly MathNode[],
    options?: SolveOptions
  ): SolveResult | null {
    const atom = nodes[0];
    if (!atom || !nodes.every((node) => node.equals(atom))) {
      return null;
    }
    // Hygienic atom binding: a fresh symbol that occurs nowhere in the equation.
    const temporaryName = freshSymbolName(
      [...nodeSymbols(equation.lhs), ...nodeSymbols(equation.rhs)],
      '__symbolicjs_trig_polynomial'
    );
    const temporary = this.#symbol(temporaryName);
    const reduced = new this.#dependencies.EqualityNode(
      this.#replaceEquivalent(equation.lhs, atom, temporary),
      this.#replaceEquivalent(equation.rhs, atom, temporary)
    );
    if (
      nodeSymbols(reduced.lhs).includes(target) ||
      nodeSymbols(reduced.rhs).includes(target)
    ) {
      return null;
    }
    // Inner calls keep every condition; the outer boundary presents once.
    const auxiliary = this.#dependencies.polynomialSolve(reduced, temporaryName, canonicalOptions(options), 3);
    if (auxiliary.kind === 'limit') {
      return Object.freeze({...auxiliary, target});
    }
    const values = this.#candidateValues(auxiliary);
    if (!values || !isSolutions(values)) {
      return null;
    }
    const lifted: {result: ParametricSolutions; conditions: readonly Condition[]}[] = [];
    let unsupportedLift = false;
    for (const solution of values) {
      const direct = this.#dependencies.trigonometricSolve(
        new this.#dependencies.EqualityNode(atom, solution.value),
        target,
        canonicalOptions(options)
      );
      if (direct.kind === 'limit') {
        return direct;
      }
      if (direct.kind === 'parametric') {
        lifted.push({result: direct, conditions: solution.conditions});
      } else if (direct.kind === 'unsupported') {
        unsupportedLift = true;
      }
    }
    if (unsupportedLift) {
      return null;
    }
    if (lifted.length === 0 && auxiliary.kind !== 'partial') {
      return Object.freeze({kind: 'contradiction', target, conditions: Object.freeze([])});
    }
    return this.#mergeFamilies(
      target,
      equation,
      lifted,
      auxiliary.kind === 'partial',
      auxiliary.kind === 'partial' ? auxiliary : undefined
    );
  }

  #unproven(families: readonly ParametricFamily[]): boolean {
    return families.some((family) => family.verification.status !== 'proven');
  }

  #isZero(node: MathNode): boolean {
    return this.#dependencies.symbolicKernel.canonicalKey(node) === 'number:0';
  }

  #amplitudePhase(
    equation: EqualityNode,
    target: string,
    nodes: readonly MathNode[],
    context: SolverContext,
    options?: SolveOptions
  ): SolveResult | null {
    const sine = nodes.find((node) => this.#functionParts(node, 'sin'));
    const cosine = nodes.find((node) => this.#functionParts(node, 'cos'));
    if (!sine || !cosine) {
      return null;
    }
    const sineArgument = this.#functionParts(sine, 'sin')!.argument;
    const cosineArgument = this.#functionParts(cosine, 'cos')!.argument;
    if (!sineArgument.equals(cosineArgument)) {
      return null;
    }
    const residual = this.#subtract(equation.lhs, equation.rhs);
    const linear = this.#dependencies.symbolicKernel.symbolic.algebra.linear(
      residual,
      {
        basis: [sine, cosine],
        domain: 'real',
        mode: 'conditional',
        algebraLimits: {
          maximumNodes: context.limits.inputNodes,
          maximumDepth: context.limits.recursionDepth,
          maximumConvolutions: context.limits.totalWork,
          maximumRebuildNodes: Math.max(
            1,
            context.limits.symbolicExpressionNodes
          )
        }
      }
    );
    if (linear.kind === 'limit') {
      const mapped: LimitResult['limit'] = linear.limit === 'algebraDepth'
        ? 'recursion-depth'
        : linear.limit === 'algebraNodes'
          ? 'input-nodes'
          : linear.limit === 'algebraRebuildNodes' ||
              linear.limit === 'canonicalNodes'
            ? 'symbolic-expression-nodes'
            : 'total-work';
      return limitResult(target, mapped);
    }
    if (linear.kind === 'not-representable') {
      return null;
    }
    const a = this.#dependencies.symbolicKernel.simplify(
      linear.view.coefficients[0]!
    );
    const b = this.#dependencies.symbolicKernel.simplify(
      linear.view.coefficients[1]!
    );
    const c = this.#dependencies.symbolicKernel.simplify(
      this.#negate(linear.view.constant)
    );
    if (this.#isZero(a) && this.#isZero(b)) {
      return null;
    }
    const radius = this.#function('sqrt', this.#add(this.#pow(a, 2), this.#pow(b, 2)));
    const phase = new this.#dependencies.FunctionNode(this.#symbol('atan2'), [b, a]);
    const transformed = new this.#dependencies.EqualityNode(
      this.#function('sin', this.#add(sineArgument, phase)),
      this.#divide(c, radius)
    );
    const direct = this.#dependencies.trigonometricSolve(transformed, target, canonicalOptions(options));
    if (direct.kind !== 'parametric') {
      return direct.kind === 'unsupported' ? null : direct;
    }
    const radiusCondition = this.#dependencies.symbolicKernel.condition('positive', radius);
    const symbolicAmplitude = nodeSymbols(a).length > 0 || nodeSymbols(b).length > 0;
    return this.#mergeFamilies(
      target,
      equation,
      [{result: direct, conditions: [radiusCondition]}],
      symbolicAmplitude
    );
  }

  #constantClassification(equation: EqualityNode, target: string): SolveResult | null {
    if (
      nodeSymbols(equation.lhs).includes(target) ||
      nodeSymbols(equation.rhs).includes(target)
    ) {
      return null;
    }
    try {
      const lhs = equation.lhs.compile().evaluate();
      const rhs = equation.rhs.compile().evaluate();
      if (typeof lhs === 'number' && typeof rhs === 'number') {
        return Math.abs(lhs - rhs) <= 1e-12 * Math.max(1, Math.abs(lhs), Math.abs(rhs))
          ? Object.freeze({kind: 'identity', target, conditions: Object.freeze([])})
          : Object.freeze({kind: 'contradiction', target, conditions: Object.freeze([])});
      }
    } catch {
      return null;
    }
    return null;
  }

  solve(equation: EqualityNode, target: string, options?: SolveOptions): SolveResult {
    if (options?.domain === 'complex') {
      return unsupportedResult(target, 'unsupported-domain');
    }
    const context = new SolverContext(target, options);
    const normalized = this.#normalize(equation, target, context);
    if ('kind' in normalized) {
      return normalized;
    }
    const constant = this.#constantClassification(normalized.equation, target);
    if (constant) {
      return constant;
    }
    const nodes = this.#targetTrigNodes(normalized.equation, target);
    if (nodes.length === 0) {
      return unsupportedResult(target, 'no-rule');
    }
    const polynomial = this.#polynomialInOneAtom(
      normalized.equation,
      target,
      nodes,
      options
    );
    if (polynomial) {
      return polynomial;
    }
    const amplitude = this.#amplitudePhase(
      normalized.equation,
      target,
      nodes,
      context,
      options
    );
    return amplitude ?? unsupportedResult(target, 'unsupported-trig-form');
  }
}

export const createCompoundTrigonometricSolve = /* @__PURE__ */ withHelp(customFactory(
  'compoundTrigonometricSolve',
  [
    'ConstantNode',
    'EqualityNode',
    'FunctionNode',
    'OperatorNode',
    'SymbolNode',
    'canonicalizeParametricFamilies',
    'polynomialSolve',
    'trigonometricSolve',
    'symbolicKernel'
  ],
  (rawDependencies) => {
    const engine = new CompoundTrigonometricEngine(
      rawDependencies as unknown as CompoundDependencies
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
), compoundTrigonometricSolveDoc);
