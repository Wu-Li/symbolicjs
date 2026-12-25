// E3.1a: first-order derivative engine over MathJS nodes (internal until E3.1b).
// See docs/roadmap/epic-3-differentiation.md (E3.1a). The value is the derivative at every real point
// where the node is defined and every returned requirement holds; requirements are the sufficient
// differentiability hypotheses of every rule used, including rules of arguments whose outer partial is zero.
import {
  isConstantNode, isFunctionNode, isOperatorNode, isParenthesisNode, isSymbolNode
} from 'mathjs';
import type {MathNode} from 'mathjs';
import {exactRationalValue} from '../core/exact-rational.js';
import {exponentKind} from '../core/odd-root.js';
import {predicateKey} from '../core/predicate.js';
import type {PredicateFactory, SymbolicPredicate} from '../core/predicate.js';
import type {AssumptionSet} from '../core/assumptions.js';
import type {DerivativeFacet, DerivativeFacetNodes} from '../core/derivative-facets.js';
import type {SymbolicRegistry} from '../core/registry.js';

export interface DerivativeRuleStep {
  readonly rule: string;
  readonly before: MathNode;
  readonly after: MathNode;
}

export type DifferentiateLimit = 'differentiate-steps';
export type DifferentiateUnsupportedReason =
  | 'no-derivative-rule'
  | 'unknown-function'
  | 'unsupported-node'
  | 'complex-domain'
  | 'rule-hypothesis-disproven'
  | 'unrepresentable-requirement';

export type DerivativeResult =
  | {
    readonly kind: 'derivative';
    readonly value: MathNode;
    readonly requirements: readonly SymbolicPredicate[];
    /** One entry per rule family, in the order each family first completes (diagnostics; not budgeted). */
    readonly rules: readonly DerivativeRuleStep[];
    /** Visited input nodes plus constructed output nodes, so a caller can share one budget across runs. */
    readonly steps: number;
    /** Every requirement before the caller's assumptions discharged any (E3.2's openness guard reads these). */
    readonly hypotheses: readonly SymbolicPredicate[];
  }
  | {readonly kind: 'unsupported'; readonly reason: DifferentiateUnsupportedReason}
  | {readonly kind: 'limit'; readonly limit: DifferentiateLimit};

/** The symbolic services the engine uses (a `SymbolicContext` satisfies this). */
export interface DerivativeHost {
  readonly math: {has(name: string): boolean};
  readonly registry: SymbolicRegistry;
  readonly nodes: DerivativeFacetNodes & {symbol(name: string): MathNode};
  readonly predicates: PredicateFactory;
  ask(predicate: SymbolicPredicate, options: object): {readonly truth: string};
  definedness(node: MathNode, options: object): {readonly truth: string; readonly requirements: readonly SymbolicPredicate[]};
}

export interface DerivativeOptions {
  readonly domain?: 'real' | 'complex';
  readonly assumptions?: AssumptionSet;
  /** Visited input nodes plus constructed output nodes (default 10,000). */
  readonly maximumSteps?: number;
  /**
   * `'unsupported'` (default): an unresolved function applied to the variable is `unknown-function`.
   * `'formal'`: it becomes the slot-indexed `Derivative(f(u...), [slot])` node (E3.1b; at most one
   * dependent argument slot, else `unsupported-node`).
   */
  readonly unknownFunctions?: 'unsupported' | 'formal';
}

export const DEFAULT_DIFFERENTIATE_STEPS = 10_000;

class Stop extends Error {
  constructor(readonly result: DerivativeResult) { super('stop'); }
}
const stop = (result: DerivativeResult): never => { throw new Stop(result); };

function strip(node: MathNode): MathNode {
  let current = node;
  while (isParenthesisNode(current)) current = current.content;
  return current;
}

const isZeroNode = (node: MathNode): boolean => isConstantNode(node) && exactRationalValue(node)?.numerator === 0n;

function differentiate(node: MathNode, variable: string, host: DerivativeHost, options: DerivativeOptions): DerivativeResult {
  if (options.domain === 'complex') return {kind: 'unsupported', reason: 'complex-domain'};
  const maximum = options.maximumSteps ?? DEFAULT_DIFFERENTIATE_STEPS;
  if (!Number.isSafeInteger(maximum) || maximum < 0) throw new RangeError('maximumSteps must be a nonnegative safe integer');
  let steps = 0;
  const charge = (amount = 1) => {
    steps += amount;
    if (steps > maximum) stop({kind: 'limit', limit: 'differentiate-steps'});
  };
  const requirements = new Map<string, SymbolicPredicate>();
  const require = (predicate: SymbolicPredicate) => { requirements.set(predicateKey(predicate), predicate); };
  const askOptions = {domain: 'real', mode: 'conditional', ...(options.assumptions ? {assumptions: options.assumptions} : {})};
  const truth = (predicate: SymbolicPredicate) => host.ask(predicate, askOptions).truth;
  const {predicates} = host;

  // Nodes built through here are charged.
  const raw = host.nodes;
  const nodes: DerivativeFacetNodes = {
    constant: (value) => { charge(); return raw.constant(value); },
    operator: (op, fn, args) => { charge(); return raw.operator(op, fn, args); },
    call: (name, args) => { charge(); return raw.call(name, args); },
    parse: (source) => { charge(); return raw.parse(source); }
  };
  const zero = () => nodes.constant(0);
  const num = (value: number) => nodes.constant(value);
  const neg = (a: MathNode): MathNode => isZeroNode(a) ? a : nodes.operator('-', 'unaryMinus', [a]);
  const add = (a: MathNode, b: MathNode) => isZeroNode(a) ? b : isZeroNode(b) ? a : nodes.operator('+', 'add', [a, b]);
  const sub = (a: MathNode, b: MathNode): MathNode => isZeroNode(b) ? a : isZeroNode(a) ? neg(b) : nodes.operator('-', 'subtract', [a, b]);
  const isOne = (n: MathNode) => isConstantNode(n) && exactRationalValue(n)?.numerator === 1n && exactRationalValue(n)?.denominator === 1n;
  const mul = (a: MathNode, b: MathNode) => isZeroNode(a) || isZeroNode(b) ? zero() : isOne(a) ? b : isOne(b) ? a : nodes.operator('*', 'multiply', [a, b]);
  const div = (a: MathNode, b: MathNode) => isZeroNode(a) ? zero() : isOne(b) ? a : nodes.operator('/', 'divide', [a, b]);
  const pow = (a: MathNode, b: MathNode): MathNode => isOne(b) ? a : nodes.operator('^', 'pow', [a, b]);

  const dependsMemo = new WeakMap<MathNode, boolean>();
  const depends = (n: MathNode): boolean => {
    const known = dependsMemo.get(n);
    if (known !== undefined) return known;
    let result = false;
    if (isSymbolNode(n)) result = n.name === variable;
    else if (isFunctionNode(n) && isSymbolNode(n.fn)) {
      // The callee is not an occurrence of the variable (MathJS visits it as a child).
      for (const argument of n.args) if (depends(argument)) result = true;
    } else n.forEach((child: MathNode) => { if (depends(child)) result = true; });
    dependsMemo.set(n, result);
    return result;
  };

  const facetOf = (name: string): DerivativeFacet | undefined => host.registry.getFunction(name)?.derivative;
  const callName = (n: MathNode): string | null => isFunctionNode(n) && isSymbolNode(n.fn) ? n.fn.name : null;

  const runFacet = (facet: DerivativeFacet, args: readonly MathNode[]): readonly (MathNode | null)[] | null => {
    const result = facet(args, {nodes, predicates, require});
    if (result === null) return null;
    if (!result || !Array.isArray(result.partials) || result.partials.length !== args.length ||
      result.partials.some((entry) => entry !== null && !(entry as MathNode)?.isNode)) {
      throw new TypeError('A derivative facet must return one node or null per argument');
    }
    return result.partials;
  };

  const resolves = (name: string) => host.registry.getFunction(name) !== undefined || host.math.has(name);
  const FORMAL = 'Derivative';

  /** A well-formed formal node: its call (parentheses stripped) and slots, or null. */
  const formalParts = (n: MathNode): {call: MathNode & {args: MathNode[]}; slots: number[]} | null => {
    const args = (n as unknown as {args: MathNode[]}).args;
    if (args.length !== 2) return null;
    const call = strip(args[0]!);
    const callee = callName(call);
    if (callee === null || callee === FORMAL || resolves(callee)) return null;
    const list = args[1]!;
    const entries = (list as unknown as {items?: MathNode[]}).items;
    if (list.type !== 'ArrayNode' || !entries || entries.length === 0) return null;
    const slots: number[] = [];
    const arity = (call as unknown as {args: MathNode[]}).args.length;
    for (const entry of entries) {
      const exact = isConstantNode(entry) ? exactRationalValue(entry) : null;
      if (exact === null || exact.denominator !== 1n || exact.numerator < 1n || exact.numerator > BigInt(arity)) return null;
      slots.push(Number(exact.numerator));
    }
    return {call: call as MathNode & {args: MathNode[]}, slots};
  };

  /** Rejects a resolved `Derivative` name and every malformed formal node. */
  const checkFormal = (n: MathNode): void => {
    if (callName(n) !== FORMAL) return;
    if (resolves(FORMAL) || formalParts(n) === null) stop({kind: 'unsupported', reason: 'unsupported-node'});
  };

  /** Facet requirements of every call in a subtree that does not depend on the variable. */
  const collect = (n: MathNode): void => {
    charge();
    if (isSymbolNode(n) && n.name === 'i' && host.math.has('i')) stop({kind: 'unsupported', reason: 'complex-domain'});
    checkFormal(n);
    const name = callName(n);    if (name !== null) {
      const facet = facetOf(name);
      if (facet !== undefined) runFacet(facet, (n as unknown as {args: MathNode[]}).args);
    }
    n.forEach((child: MathNode) => collect(child));
  };

  const classifyExponent = (base: MathNode, exponent: MathNode): void => {
    const root = exponentKind(exponent, host.nodes);
    if (root.kind === 'ambiguous') stop({kind: 'unsupported', reason: 'unsupported-node'});
    if (root.kind === 'odd-root') {
      // Differentiable at 0 only for an exponent above 1.
      if (root.p < root.q) require(predicates.nonzero(strip(base)));
      return;
    }
    const exact = exactRationalValue(exponent);
    if (exact !== null) {
      if (exact.denominator === 1n) {
        if (exact.numerator < 0n) require(predicates.nonzero(strip(base)));
        return; // integer c >= 0: none
      }
      require(predicates.positive(strip(base)));
      return;
    }
    if (truth(predicates.integer(exponent)) === 'proven') {
      if (truth(predicates.positive(exponent)) !== 'proven') require(predicates.nonzero(strip(base)));
      return;
    }
    require(predicates.positive(strip(base)));
  };

  /** v - 1, folded exactly when v is an exact rational. */
  const exponentMinusOne = (v: MathNode): MathNode => {
    const exact = exactRationalValue(v);
    if (exact === null) return sub(v, num(1));
    const numerator = exact.numerator - exact.denominator;
    const small = (x: bigint) => x >= BigInt(Number.MIN_SAFE_INTEGER) && x <= BigInt(Number.MAX_SAFE_INTEGER);
    if (!small(numerator) || !small(exact.denominator)) return sub(v, num(1));
    return exact.denominator === 1n
      ? num(Number(numerator))
      : nodes.operator('/', 'divide', [num(Number(numerator)), num(Number(exact.denominator))]);
  };

  const seenRules = new Map<string, DerivativeRuleStep>();
  const record = (rule: string, before: MathNode, after: MathNode): MathNode => {
    if (!seenRules.has(rule)) seenRules.set(rule, Object.freeze({rule, before, after}));
    return after;
  };

  const d = (n: MathNode): MathNode => {
    charge();
    if (!depends(n)) {
      collect(n);
      return zero();
    }
    if (isParenthesisNode(n)) return d(n.content);
    if (isSymbolNode(n)) return num(1); // reached only for the variable
    if (isOperatorNode(n)) return record(`operator:${n.fn}`, n, dOperator(n));
    if (isFunctionNode(n)) return record(callName(n) === FORMAL ? 'formal' : `function:${callName(n) ?? '?'}`, n, dFunction(n));
    return stop({kind: 'unsupported', reason: 'unsupported-node'});
  };

  const dOperator = (n: MathNode & {op: string; fn: string; args: MathNode[]}): MathNode => {
    const args = n.args;
    switch (n.fn) {
      case 'unaryMinus': return neg(d(args[0]!));
      case 'unaryPlus': return d(args[0]!);
      case 'add': return args.map(d).reduce((total, term) => add(total, term));
      case 'subtract': return sub(d(args[0]!), d(args[1]!));
      case 'multiply': {
        const derivatives = args.map(d);
        let total: MathNode = zero();
        args.forEach((_argument, i) => {
          if (isZeroNode(derivatives[i]!)) return;
          const others = args.filter((_other, j) => j !== i);
          total = add(total, others.reduce((product, other) => mul(product, other), derivatives[i]!));
        });
        return total;
      }
      case 'divide': {
        const [a, b] = args as [MathNode, MathNode];
        require(predicates.nonzero(strip(b)));
        const da = d(a);
        const db = d(b);
        if (isZeroNode(db)) return div(da, b);
        return div(sub(mul(da, b), mul(a, db)), pow(b, num(2)));
      }
      case 'pow': {
        const [u, v] = args as [MathNode, MathNode];
        if (!depends(v)) {
          const du = d(u);
          classifyExponent(u, v);
          const c = exactRationalValue(v);
          if (c !== null && c.numerator === 0n && c.denominator === 1n) return zero();
          if (c !== null && c.numerator === 1n && c.denominator === 1n) return du;
          return mul(mul(v, pow(u, exponentMinusOne(v))), du);
        }
        const dv = d(v);
        if (!depends(u)) {
          collect(u);
          const exact = exactRationalValue(u);
          const positiveLiteral = exact !== null && exact.numerator > 0n;
          const eulerConstant = isSymbolNode(u) && u.name === 'e' && host.math.has('e');
          if (!positiveLiteral && !eulerConstant) require(predicates.positive(strip(u)));
          return mul(mul(pow(u, v), nodes.call('log', [u])), dv);
        }
        const du = d(u);
        require(predicates.positive(strip(u)));
        return mul(pow(u, v), add(mul(dv, nodes.call('log', [u])), div(mul(v, du), u)));
      }
      default: return stop({kind: 'unsupported', reason: 'unsupported-node'});
    }
  };

  /** `d/dx f(u...)` (slots empty) or `d/dx Derivative(f(u...), slots)`: one dependent slot only. */
  const formal = (call: MathNode & {args: MathNode[]}, slots: readonly number[]): MathNode => {
    if (resolves(FORMAL)) return stop({kind: 'unsupported', reason: 'unsupported-node'});
    const derivatives = call.args.map((argument) => d(argument)); // every argument keeps its requirements
    const dependent = call.args.map((argument, i) => (depends(argument) ? i : -1)).filter((i) => i >= 0);
    if (dependent.length !== 1) return stop({kind: 'unsupported', reason: 'unsupported-node'});
    const slot = dependent[0]!;
    const list = nodes.parse(`[${[...slots, slot + 1].join(', ')}]`);
    const node = nodes.call(FORMAL, [call, list]);
    require(predicates.defined(node));
    return mul(node, derivatives[slot]!);
  };

  const dFunction = (n: MathNode & {fn: MathNode; args: MathNode[]}): MathNode => {
    const name = callName(n);
    if (name === null) return stop({kind: 'unsupported', reason: 'unsupported-node'});
    checkFormal(n);
    if (name === FORMAL) {
      const parts = formalParts(n)!;
      if (options.unknownFunctions !== 'formal') return stop({kind: 'unsupported', reason: 'unknown-function'});
      return formal(parts.call, parts.slots);
    }
    const facet = facetOf(name);
    if (facet === undefined) {
      if (!resolves(name) && options.unknownFunctions === 'formal') return formal(n, []);
      return stop({kind: 'unsupported', reason: host.registry.getFunction(name) !== undefined || host.math.has(name) ? 'no-derivative-rule' : 'unknown-function'});
    }
    const partials = runFacet(facet, n.args);
    if (partials === null) return stop({kind: 'unsupported', reason: 'no-derivative-rule'});
    let total: MathNode = zero();
    n.args.forEach((argument, i) => {
      const di = d(argument); // the argument's requirements are kept even when its partial is zero
      const partial = partials[i]!;
      if (depends(argument) && partial === null) stop({kind: 'unsupported', reason: 'no-derivative-rule'});
      if (partial !== null) total = add(total, mul(partial, di));
    });
    return total;
  };

  try {
    const value = d(node);
    // The original's definedness in the real domain, minus what facets discharge.
    const defined = host.definedness(node, {domain: 'real', mode: 'conditional', includeLeafDefinedness: false}); // no assumptions: the `ask` loop below discharges, so `hypotheses` stay complete
    if (defined.truth === 'disproven') return {kind: 'unsupported', reason: 'rule-hypothesis-disproven'};
    const all = new Map(requirements);
    for (const requirement of defined.requirements) {
      if (requirement.kind === 'property' && requirement.property === 'defined') {
        const name = callName(requirement.expression);
        if (name !== null && facetOf(name) !== undefined) continue; // implied by the facet's requirements
      }
      // Free symbols denote real scalars: their domain predicates are discharged.
      if ((requirement.kind === 'domain' || (requirement.kind === 'property' && requirement.property === 'scalar')) &&
        isSymbolNode(requirement.expression)) continue;
      all.set(predicateKey(requirement), requirement);
    }
    const hypotheses = Object.freeze([...all.values()]);
    const kept: SymbolicPredicate[] = [];
    for (const requirement of all.values()) {
      const t = truth(requirement);
      if (t === 'proven') continue;
      if (t === 'disproven') return {kind: 'unsupported', reason: 'rule-hypothesis-disproven'};
      if (requirement.kind !== 'property') return {kind: 'unsupported', reason: 'unrepresentable-requirement'};
      kept.push(requirement);
    }
    return Object.freeze({kind: 'derivative', value, requirements: Object.freeze(kept), rules: Object.freeze([...seenRules.values()]), steps, hypotheses});
  } catch (error) {
    if (error instanceof Stop) return Object.freeze(error.result);
    throw error;
  }
}

/**
 * The derivative of `node` with respect to `variable`. See the module comment for the claim.
 * Inputs are not mutated; the result record is frozen and shares subtrees with the input.
 */
export function differentiateNode(node: MathNode, variable: string, host: DerivativeHost, options: DerivativeOptions = {}): DerivativeResult {
  if (typeof variable !== 'string' || variable.trim() === '') throw new TypeError('variable must be a nonempty string');
  if (!node?.isNode) throw new TypeError('differentiateNode expects a MathJS node');
  return differentiate(node, variable, host, options);
}
