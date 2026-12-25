import {isFunctionNode, isOperatorNode, isParenthesisNode, isSymbolNode} from 'mathjs';
import {algebraLimitsOf} from '../algebra/types.js';
import type {MathNode} from 'mathjs';
import {exactIntegerSource, exactRationalValue, normalizeRational} from '../core/exact-rational.js';
import type {ExactRational} from '../core/exact-rational.js';
import {DEFAULT_DOMAIN_FACETS} from '../core/domain-facets.js';
import {DEFAULT_FUNCTION_FACETS} from '../core/function-facets.js';
import {inverseExp, inverseLog, inverseSqrt} from '../core/isolation-inverses.js';
import {integerRoot} from '../core/radicals.js';
import {resolveAssumptions} from '../core/refine.js';
import {structuralKey} from '../core/structural-key.js';
import type {Condition} from '../solve-types.js';
import {isGenericCondition} from '../solve/conditions.js';
import {compareEndpoints, NEGATIVE_INFINITY, POSITIVE_INFINITY, rationalEndpoint} from '../sets/endpoint.js';
import type {CountingWork, RealSetEndpoint} from '../sets/endpoint.js';
import {fromNormalizedPieces, operate, RealSet} from '../sets/real-set.js';
import {piece} from '../sets/operations.js';
import {PolynomialWorkExceeded} from '../algebra/univariate.js';
import {EndpointBudgetError} from './algebraic-endpoint.js';
import {constantEndpointWithWork} from './constant-endpoint.js';
import {collectDomainObligations, DomainDecline} from './domain.js';
import type {DomainOfHost, DomainOfOptions} from './domain.js';
import type {SetResult} from './results.js';
import {admits} from './sign-chart.js';
import type {Relation} from './sign-chart.js';
import type {Comparison, Formula} from './solve-inequality.js';
import {AdapterWork} from './work.js';

const flips: Record<Relation, Relation> = {
  positive: 'negative', nonnegative: 'nonpositive', negative: 'positive',
  nonpositive: 'nonnegative', zero: 'zero', nonzero: 'nonzero'
};
const comparisons: Record<Relation, readonly [string, string]> = {
  positive: ['>', 'larger'], nonnegative: ['>=', 'largerEq'], negative: ['<', 'smaller'],
  nonpositive: ['<=', 'smallerEq'], zero: ['==', 'equal'], nonzero: ['!=', 'unequal']
};

const semantics = {
  exp: 'exponential', log: 'logarithm', sqrt: 'square-root', abs: 'absolute',
  atan: 'inverse-circular', acos: 'inverse-circular'
} as const;
type Name = keyof typeof semantics;

const negate = ({numerator, denominator}: ExactRational): ExactRational => ({numerator: -numerator, denominator});
const unsupported = (detail: string): SetResult => Object.freeze({kind: 'unsupported', reason: 'unsupported-function', detail});
const limit = (): SetResult => Object.freeze({kind: 'limit', limit: 'polynomial-work'});

const unwrap = (node: MathNode): MathNode => isParenthesisNode(node) ? unwrap(node.content) : node;
const key = (c: Condition): string => `${c.kind}|${structuralKey(c.expression)}`;

function trustedCall(node: MathNode, host: DomainOfHost): {name: Name; argument: MathNode} | undefined {
  if (!isFunctionNode(node) || !isSymbolNode(node.fn) || node.args.length !== 1 || !Object.hasOwn(semantics, node.fn.name)) return;
  const name = node.fn.name as Name;
  const entry = host.registry.getFunction(name);
  const facts = DEFAULT_FUNCTION_FACETS[name]!;
  if (!entry || entry.semantic !== semantics[name] || entry.minimumArguments > 1 || entry.maximumArguments < 1 ||
      entry.domain !== DEFAULT_DOMAIN_FACETS[name] || entry.monotonicity !== facts.monotonicity ||
      (typeof facts.range === 'function' ? entry.range !== facts.range : JSON.stringify(entry.range) !== JSON.stringify(facts.range))) return;
  return {name, argument: node.args[0]!};
}

export function solveMonotone(
  parse: () => Formula<Comparison>, target: string, options: DomainOfOptions, host: DomainOfHost,
  counter: CountingWork, rational: (node: MathNode) => SetResult
): SetResult {
  const work = new AdapterWork(counter);
  const {nodes} = host;
  const constant = (q: ExactRational) => nodes.parse(`(${exactIntegerSource(q.numerator)}) / (${exactIntegerSource(q.denominator)})`);
  const fixed = (value: RealSet, conditions: readonly Condition[] = []): SetResult => Object.freeze({kind: 'set', target, value, conditions: Object.freeze(conditions)});
  const truth = (value: boolean) => fixed(value ? RealSet.all() : RealSet.empty());
  const all = RealSet.all();
  const zeroNode = nodes.constant(0);
  const toNode = ({left, right, relation}: Comparison) => {
    const [op, fn] = comparisons[relation];
    return nodes.operator(op, fn, [left, right]);
  };
  const completeWithoutConditions = (r: SetResult, op: 'union' | 'intersect'): boolean =>
    r.kind === 'set' && !r.conditions.length && (op === 'union' ? r.value.pieces.length === 1 &&
      r.value.pieces[0]!.lo === NEGATIVE_INFINITY && r.value.pieces[0]!.hi === POSITIVE_INFINITY : r.value.isEmpty());
  const combine = (op: 'union' | 'intersect', a: SetResult, b: SetResult): SetResult => {
    work.charge(1);
    if (completeWithoutConditions(a, op)) return a;
    if (completeWithoutConditions(b, op)) return b;
    if (a.kind === 'limit' || b.kind === 'limit') return a.kind === 'limit' ? a : b;
    if (a.kind === 'unsupported' || b.kind === 'unsupported') return a.kind === 'unsupported' ? a : b;
    const conditions = [...(a.kind === 'set' ? a.conditions : []), ...(b.kind === 'set' ? b.conditions : [])];
    if (op === 'union' && conditions.length) return Object.freeze({kind: 'unsupported', reason: 'parametric-endpoints'});
    const outcome = operate(op, a.kind === 'set' ? a.value : a, b.kind === 'set' ? b.value : b, {work: counter});
    if (outcome.kind === 'partial') return conditions.length ? limit() : Object.freeze({...outcome, target, reason: 'undecided-order'});
    return fixed(outcome.value, [...new Map(conditions.map((c) => [key(c), c])).values()]);
  };

  const cut = (endpoint: RealSetEndpoint, relation: Relation): SetResult => {
    const lhs = () => piece(NEGATIVE_INFINITY, false, endpoint, relation === 'nonpositive');
    const rhs = () => piece(endpoint, relation === 'nonnegative', POSITIVE_INFINITY, false);
    if (relation === 'zero') return fixed(fromNormalizedPieces([piece(endpoint, true, endpoint, true)]));
    if (relation === 'nonzero') return fixed(fromNormalizedPieces([lhs(), rhs()]));
    return fixed(fromNormalizedPieces([relation === 'negative' || relation === 'nonpositive' ? lhs() : rhs()]));
  };

  const checked = (n: bigint, d: bigint): ExactRational => {
    work.charge(1);
    const q = normalizeRational(n, d);
    if (!q) throw new PolynomialWorkExceeded();
    return q;
  };
  const endpoint = (name: 'pi' | 'exp' | 'log', q?: ExactRational): RealSetEndpoint => {
    try { return constantEndpointWithWork(name, q, counter); }
    catch (error) {
      if (error instanceof EndpointBudgetError) throw error;
      if (error instanceof RangeError) throw new DomainDecline('unsupported-function', 'inverse threshold is beyond the endpoint bounds');
      throw error;
    }
  };

  function solveLeaf(leaf: Comparison): SetResult {
    work.charge(1);
    const direct = rational(toNode(leaf));
    if (direct.kind !== 'unsupported' || direct.reason !== 'unsupported-function') return direct;
    const a = unwrap(leaf.left);
    const b = unwrap(leaf.right);
    const f = trustedCall(a, host);
    const g = trustedCall(b, host);
    if (f && g && f.name === g.name && f.name !== 'abs') {
      return solveLeaf({kind: 'comparison', left: f.argument, right: g.argument,
        relation: f.name === 'acos' ? flips[leaf.relation] : leaf.relation});
    }
    const v = exactRationalValue(b);
    if (v) return isolate(a, v, leaf.relation);
    const w = exactRationalValue(a);
    if (w) return isolate(b, w, flips[leaf.relation]);
    return unsupported('comparison needs a representable exact threshold');
  }

  const compare = (left: MathNode, relation: Relation, right: MathNode) =>
    solveLeaf({kind: 'comparison', left, right, relation});

  function isolate(node: MathNode, q: ExactRational, relation: Relation): SetResult {
    work.charge(1);
    const f = trustedCall(node, host);
    if (f) {
      const {name, argument} = f;
      if (name === 'abs') {
        if (q.numerator < 0n) return truth(admits(relation, 1));
        const outside = relation === 'positive' || relation === 'nonnegative' || relation === 'zero';
        return combine(outside ? 'union' : 'intersect',
          compare(argument, relation, constant(q)), compare(argument, flips[relation], constant(negate(q))));
      }
      if ((name === 'sqrt' || name === 'acos') && q.numerator < 0n || name === 'exp' && q.numerator <= 0n) {
        return truth(admits(relation, 1));
      }
      if (name === 'sqrt') return compare(argument, relation, inverseSqrt(nodes, constant(q)));
      if (name === 'atan' || name === 'acos') {
        const scaled = name === 'atan' ? 2n : 1n;
        const pi = endpoint('pi');
        const magnitude = q.numerator < 0n ? -q.numerator : q.numerator;
        const order = compareEndpoints(rationalEndpoint(checked(scaled * magnitude, q.denominator)), pi, counter);
        if (order === 'undecided') return limit();
        if (order >= 0) return truth(admits(relation, q.numerator < 0n ? 1 : -1));
        if (q.numerator === 0n) return compare(argument, name === 'acos' ? flips[relation] : relation, nodes.constant(name === 'acos' ? 1 : 0));
        return unsupported('inverse threshold is outside the certified endpoint vocabulary');
      }
      const inverse = name === 'exp' ? inverseExp(nodes, constant(q)) : inverseLog(nodes, constant(q), nodes.parse('e'));
      const inverseName = name === 'exp' ? 'log' : 'exp';
      if (name === 'exp' && q.numerator === q.denominator) return compare(argument, relation, zeroNode);
      if (name === 'log' && q.numerator === 0n) return compare(argument, relation, nodes.constant(1));
      const u = unwrap(argument);
      if (isSymbolNode(u) && u.name === target) return cut(endpoint(inverseName, q), relation);
      return unsupported(`unrepresentable preimage of ${inverse.toString()}`);
    }
    if (!isOperatorNode(node)) return unsupported('no certified inverse');
    if (node.fn === 'unaryMinus' && node.args.length === 1) return compare(node.args[0]!, flips[relation], constant(negate(q)));
    if (node.args.length !== 2) return unsupported('no certified inverse');
    const [a, b] = node.args.map(unwrap) as [MathNode, MathNode];
    const l = exactRationalValue(a);
    const r = exactRationalValue(b);
    const n = q.numerator;
    const d = q.denominator;
    if (node.fn === 'pow' && r && r.denominator === 1n && r.numerator > 0n && r.numerator % 2n === 0n) {
      if (n < 0n) return truth(admits(relation, 1));
      if (r.numerator > 256n) return limit();
      const index = Number(r.numerator);
      const numerator = integerRoot(n, index, (units) => work.charge(units));
      const denominator = integerRoot(d, index, (units) => work.charge(units));
      if (numerator === null || denominator === null) return unsupported('power threshold has no rational inverse');
      const root = checked(numerator, denominator);
      const outside = relation === 'positive' || relation === 'nonnegative' || relation === 'zero';
      return combine(outside ? 'union' : 'intersect',
        compare(a, relation, constant(root)), compare(a, flips[relation], constant(negate(root))));
    }
    if (node.fn === 'add' || node.fn === 'subtract') {
      if (r) return compare(a, relation, constant(checked(n * r.denominator + (node.fn === 'add' ? -1n : 1n) * r.numerator * d, d * r.denominator)));
      if (l) return node.fn === 'add'
        ? compare(b, relation, constant(checked(n * l.denominator - l.numerator * d, d * l.denominator)))
        : compare(b, flips[relation], constant(checked(l.numerator * d - n * l.denominator, d * l.denominator)));
    }
    if (node.fn === 'multiply' && (l || r)) {
      const c = (l ?? r)!;
      if (c.numerator === 0n) return truth(admits(relation, n > 0n ? -1 : n < 0n ? 1 : 0));
      return compare(l ? b : a, c.numerator < 0n ? flips[relation] : relation, constant(checked(n * c.denominator, d * c.numerator)));
    }
    if (node.fn === 'divide' && r) {
      if (r.numerator === 0n) return truth(false);
      return compare(a, r.numerator < 0n ? flips[relation] : relation, constant(checked(n * r.numerator, d * r.denominator)));
    }
    if (n === 0n && (node.fn === 'multiply' || node.fn === 'divide')) {
      const factor = node.fn === 'divide' ? b : a;
      const expr = node.fn === 'divide' ? a : b;
      const positive = combine('intersect', compare(factor, 'positive', zeroNode), compare(expr, relation, zeroNode));
      const negative = combine('intersect', compare(factor, 'negative', zeroNode), compare(expr, flips[relation], zeroNode));
      const nonzero = combine('union', positive, negative);
      return node.fn === 'multiply' && admits(relation, 0) ? combine('union', nonzero, compare(factor, 'zero', zeroNode)) : nonzero;
    }
    return unsupported('arithmetic preimage is outside the certified decision class');
  }

  try {
    const formula = parse();
    const guards = new Map<string, Comparison>();
    const assumptions = resolveAssumptions(options.assumptions, host);
    const askOptions = {domain: 'real', mode: 'strict', ...(assumptions ? {assumptions} : {})};
    function collect(part: Formula<Comparison>): void {
      work.charge(1);
      if (part.kind !== 'comparison') { part.children.forEach(collect); return; }
      for (const operand of [part.left, part.right]) {
        const raw: Parameters<typeof collectDomainObligations>[4] = [];
        collectDomainObligations(operand, target, host, askOptions, raw);
        for (const predicate of raw) {
          if (predicate.kind !== 'property') continue;
          const relation = predicate.property as Relation;
          guards.set(`${relation}|${structuralKey(predicate.expression)}`,
            {kind: 'comparison', left: predicate.expression, right: zeroNode, relation});
        }
      }
    }
    collect(formula);
    let domain = fixed(all);
    for (const guard of guards.values()) {
      const exact = solveLeaf(guard);
      if (exact.kind !== 'set') return exact.kind === 'partial' ? limit() : exact;
      domain = combine('intersect', domain, exact);
    }
    if (domain.kind !== 'set') return domain;
    if (domain.value.isEmpty()) return truth(false);
    function evaluate(part: Formula<Comparison>): SetResult {
      if (part.kind === 'comparison') {
        if (structuralKey(part.left) === structuralKey(part.right)) return truth(admits(part.relation, 0));
        return solveLeaf(part);
      }
      const op = part.kind === 'and' ? 'intersect' : 'union';
      return part.children.map(evaluate).reduce((a, b) => combine(op, a, b));
    }
    const result = combine('intersect', domain, evaluate(formula));
    if (result.kind !== 'set') return result;
    const guardKeys = new Set(domain.conditions.map(key));
    const assumed = options.conditions === 'all' ? [] : result.conditions.filter((c) =>
      guardKeys.has(key(c)) && isGenericCondition(c, {symbolic: {algebra: host.algebra}} as never, [], algebraLimitsOf(options.limits)));
    let value = result.value;
    if (options.interval) {
      const clipped = combine('intersect', result, fixed(options.interval));
      if (clipped.kind !== 'set') return clipped;
      value = clipped.value;
    }
    return Object.freeze({
      kind: 'set', target, value, conditions: Object.freeze(result.conditions.filter((c) => !assumed.includes(c))),
      ...(assumed.length ? {assumed: Object.freeze(assumed)} : {}),
      ...(options.diagnostics ? {steps: Object.freeze([Object.freeze({rule: 'monotone-isolation', obligation: '', detail: value.toString()})])} : {})
    });
  } catch (error) {
    if (error instanceof DomainDecline) return Object.freeze({kind: 'unsupported', reason: error.reason, detail: error.detail});
    if (error instanceof PolynomialWorkExceeded || error instanceof EndpointBudgetError) return limit();
    throw error;
  }
}
