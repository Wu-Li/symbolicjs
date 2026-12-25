import {withHelp} from '../help/documentation.js';
import {algebraLimitsOf} from '../algebra/types.js';
import {solveInequalityDoc} from '../help/catalog.js';
import {isOperatorNode, isParenthesisNode, isRelationalNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {customFactory} from '../custom-factory.js';
import {PolynomialWorkExceeded} from '../algebra/univariate.js';
import {discoverFreeSymbols} from '../core/free-symbols.js';
import {predicateToCondition} from '../core/legacy-condition.js';
import {resolveAssumptions} from '../core/refine.js';
import {structuralKey} from '../core/structural-key.js';
import type {Condition} from '../solve-types.js';
import {isGenericCondition} from '../solve/conditions.js';
import {CountingWork} from '../sets/endpoint.js';
import {containsTri, operate} from '../sets/real-set.js';
import type {InternalSetOptions} from '../sets/real-set.js';
import {validateDomainOptions} from './domain.js';
import type {DomainOfHost, DomainOfOptions} from './domain.js';
import {difference, FunctionDecline, FunctionSizeLimit, product, readExactFunction} from './exact-function.js';
import type {ExactFunctionContext} from './exact-function.js';
import type {SetResult} from './results.js';
import {admits, signChartSet} from './sign-chart.js';
import type {Obligation, Relation} from './sign-chart.js';
import {solveMonotone} from './monotone.js';
import {AdapterWork} from './work.js';

export type InequalityOptions = DomainOfOptions;
export type InequalityResult = SetResult;

const relations: Record<string, Relation> = {
  smaller: 'negative', smallerEq: 'nonpositive', larger: 'positive',
  largerEq: 'nonnegative', equal: 'zero', unequal: 'nonzero'
};

export interface Comparison {
  readonly kind: 'comparison';
  readonly relation: Relation;
  readonly left: MathNode;
  readonly right: MathNode;
}

export type Formula<T> = T | {readonly kind: 'and' | 'or'; readonly children: readonly Formula<T>[]};

function relation(fn: string): Relation {
  if (!Object.hasOwn(relations, fn)) throw new TypeError('Expected a real comparison');
  return relations[fn]!;
}

export function parseFormula(node: MathNode, work: AdapterWork): Formula<Comparison> {
  work.charge(1);
  if (isParenthesisNode(node)) return parseFormula(node.content, work);
  if (isRelationalNode(node) && node.conditionals.length && node.params.length === node.conditionals.length + 1) {
    return {kind: 'and', children: node.conditionals.map((fn, index) => ({
      kind: 'comparison', relation: relation(fn), left: node.params[index]!, right: node.params[index + 1]!
    }))};
  }
  if (isOperatorNode(node) && node.args.length === 2) {
    const [left, right] = node.args as [MathNode, MathNode];
    if (node.fn === 'and' || node.fn === 'or') {
      const ordered = structuralKey(left) <= structuralKey(right) ? [left, right] : [right, left];
      return {kind: node.fn, children: ordered.map((child) => parseFormula(child, work))};
    }
    return {kind: 'comparison', relation: relation(node.fn), left, right};
  }
  throw new TypeError('Expected a real comparison, relation chain, or and/or expression');
}

function mapFormula<T extends {kind: 'comparison'}, U>(
  formula: Formula<T>, transform: (leaf: T) => U
): Formula<U> {
  return formula.kind === 'comparison' ? transform(formula) :
    {kind: formula.kind, children: formula.children.map((child) => mapFormula(child, transform))};
}

type Resolved =
  | {readonly kind: 'truth'; readonly value: boolean}
  | {readonly kind: 'obligation'; readonly obligation: Obligation}
  | {readonly kind: 'condition'; readonly condition: Condition}
  | {readonly kind: 'deferred'};

const truth = (value: boolean): Resolved => ({kind: 'truth', value});
const isBranch = <T extends Resolved>(value: Formula<T>): value is {kind: 'and' | 'or'; children: readonly Formula<T>[]} =>
  value.kind === 'and' || value.kind === 'or';

function simplify(formula: Formula<Resolved>): Formula<Resolved> {
  if (!isBranch(formula)) return formula;
  const conjunction = formula.kind === 'and';
  const children = formula.children.map(simplify);
  if (children.some((child) => child.kind === 'truth' && child.value !== conjunction)) return truth(!conjunction);
  const remaining = children.filter((child) => child.kind !== 'truth');
  if (remaining.length === 0) return truth(conjunction);
  if (remaining.length === 1) return remaining[0]!;
  return {kind: formula.kind, children: remaining};
}

const sign = (n: bigint): number => n < 0n ? -1 : n > 0n ? 1 : 0;
const conditionKey = (condition: Condition): string => `${condition.kind}|${structuralKey(condition.expression)}`;
const limit = (kind: 'polynomial-work' | 'algebra-degree'): SetResult => Object.freeze({kind: 'limit', limit: kind});

function run(input: MathNode | string, target: string, options: InequalityOptions, host: DomainOfHost, shared?: CountingWork): SetResult {
  const maximum = validateDomainOptions(options, true);
  const has = (name: string) => host.math.has(name);
  if (typeof target !== 'string' || !target.trim() || !discoverFreeSymbols(host.nodes.symbol(target), has).includes(target)) {
    throw new TypeError('target must be a free symbol');
  }
  const assumptions = resolveAssumptions(options.assumptions, host);
  const mentionsTarget = (node: MathNode) => discoverFreeSymbols(node, has).includes(target);
  if (assumptions?.entries().some((entry) => mentionsTarget(entry.predicate.expression))) {
    throw new TypeError('An assumption mentions the target; restrict the domain with the interval option instead');
  }
  const node = typeof input === 'string' ? host.nodes.parse(input) : input;
  if (!node?.isNode) throw new TypeError('Expected a MathJS node or expression string');
  if (options.domain === 'complex') return Object.freeze({kind: 'unsupported', reason: 'complex-domain'});

  const counter = shared ?? new CountingWork(maximum);
  const work = new AdapterWork(counter);
  const askOptions = {domain: 'real', mode: 'strict', ...(assumptions ? {assumptions} : {})};
  const guards: Obligation[] = [];
  const domainConditions = new Map<string, Condition>();
  const truthConditions = new Map<string, Condition>();
  const established = new Map<Comparison, Resolved>();
  let empty = false;
  const parameter = (node: MathNode, relation: Relation): Resolved => {
    work.charge(1);
    const predicate = host.predicates[relation](node);
    const judgment = host.ask(predicate, askOptions);
    if (judgment.truth === 'proven' || judgment.truth === 'disproven') return truth(judgment.truth === 'proven');
    return {kind: 'condition', condition: predicateToCondition(predicate)!};
  };
  const context: ExactFunctionContext = {
    target, has, work,
    guard: (expression, numerator) => {
      work.charge(1);
      if (numerator) { guards.push({relation: 'nonzero', polynomial: numerator}); return; }
      if (mentionsTarget(expression)) throw new FunctionDecline('parametric-endpoints', 'mixed target and parameter divisor');
      const result = parameter(expression, 'nonzero');
      if (result.kind === 'truth' && !result.value) empty = true;
      if (result.kind === 'condition') domainConditions.set(conditionKey(result.condition), result.condition);
    }
  };

  try {
    const formula = parseFormula(node, work);
    const resolved = mapFormula(formula, (leaf) => {
      const a = readExactFunction(leaf.left, context);
      const b = readExactFunction(leaf.right, context);
      let result: Resolved;
      if (a === 'undefined' || b === 'undefined') {
        empty = true;
        result = truth(false);
      } else if (structuralKey(leaf.left) === structuralKey(leaf.right)) {
        result = truth(admits(leaf.relation, 0));
      } else if (a === 'parameter' || b === 'parameter') {
        result = mentionsTarget(leaf.left) || mentionsTarget(leaf.right) ? {kind: 'deferred'} :
          parameter(host.nodes.operator('-', 'subtract', [leaf.left, leaf.right]), leaf.relation);
      } else {
        const f = difference(a, b, work);
        const polynomial = product(f.numerator, f.denominator, work);
        result = polynomial.length < 2 ? truth(admits(leaf.relation, sign(polynomial[0] ?? 0n))) :
          {kind: 'obligation', obligation: {polynomial, relation: leaf.relation}};
      }
      established.set(leaf, result);
      return result;
    });
    const atoms: Obligation[] = [...guards];
    const prepare = (part: Formula<Resolved>, conjunctive: boolean): Formula<Resolved> => {
      work.charge(1);
      if (isBranch(part)) {
        return {kind: part.kind, children: part.children.map((child) => prepare(child, conjunctive && part.kind === 'and'))};
      }
      if (part.kind === 'condition' && conjunctive) {
        truthConditions.set(conditionKey(part.condition), part.condition);
        return truth(true);
      }
      if (part.kind === 'condition' || part.kind === 'deferred') {
        throw new FunctionDecline('parametric-endpoints', 'an unresolved parameter comparison affects the set');
      }
      if (part.kind === 'obligation') atoms.push(part.obligation);
      return part;
    };
    const plan = empty ? truth(false) : prepare(simplify(resolved), true);
    const check = (part: Formula<Resolved>, holds: (o: Obligation) => boolean): boolean => {
      work.charge(1);
      if (isBranch(part)) {
        return part.kind === 'and' ? part.children.every((child) => check(child, holds)) :
          part.children.some((child) => check(child, holds));
      }
      return part.kind === 'truth' ? part.value : part.kind === 'obligation' && holds(part.obligation);
    };
    const chart = signChartSet(atoms, counter, {
      test: (holds) => guards.every(holds) && check(plan, holds),
      verify: (value, samples) => {
        for (const at of samples) {
          let undefinedOperand = false;
          const original = mapFormula(formula, (leaf): Resolved => {
            const point = {...context, at, guard: () => undefined};
            const a = readExactFunction(leaf.left, point);
            const b = readExactFunction(leaf.right, point);
            if (a === 'undefined' || b === 'undefined') {
              undefinedOperand = true;
              return truth(false);
            }
            if (a === 'parameter' || b === 'parameter') {
              const known = established.get(leaf)!;
              return known.kind === 'condition' && truthConditions.has(conditionKey(known.condition)) ? truth(true) : known;
            }
            const f = difference(a, b, work);
            return truth(admits(leaf.relation, sign(f.numerator[0] ?? 0n) * sign(f.denominator[0]!)));
          });
          const expected = empty || undefinedOperand ? false : simplify(original);
          if (expected !== false && expected.kind !== 'truth') throw new PolynomialWorkExceeded();
          const setOptions: InternalSetOptions = {work: counter};
          const member = containsTri(value, at, setOptions);
          if (member === 'undecided') throw new PolynomialWorkExceeded();
          if (member !== (expected !== false && expected.value)) throw new Error('Inequality sign chart failed exact membership verification');
        }
      }
    });
    if (chart.kind === 'limit') return Object.freeze({kind: 'limit', limit: chart.limit});
    let value = chart.value;
    const assumed: Condition[] = [];
    const conditions = new Map(truthConditions);
    if (!empty) {
      for (const [key, condition] of domainConditions) {
        if (conditions.has(key)) continue;
        if (options.conditions !== 'all' && isGenericCondition(condition, {symbolic: {algebra: host.algebra}} as never, [], algebraLimitsOf(options.limits))) assumed.push(condition);
        else conditions.set(key, condition);
      }
    }
    if (options.interval) {
      const clipped = operate('intersect', value, options.interval, {work: counter});
      if (clipped.kind === 'partial') {
        return conditions.size || assumed.length ? limit('polynomial-work') :
          Object.freeze({kind: 'partial', target, inside: clipped.inside, undecided: clipped.undecided, reason: 'undecided-order'});
      }
      value = clipped.value;
    }
    const steps = options.diagnostics ? Object.freeze([Object.freeze({
      rule: 'inequality-sign-chart', obligation: node.toString(), detail: value.toString()
    })]) : undefined;
    return Object.freeze({
      kind: 'set', target, value, conditions: Object.freeze([...conditions.values()]),
      ...(assumed.length ? {assumed: Object.freeze(assumed)} : {}), ...(steps ? {steps} : {})
    });
  } catch (error) {
    if (error instanceof FunctionDecline) return Object.freeze({kind: 'unsupported', reason: error.reason, detail: error.message});
    if (error instanceof FunctionSizeLimit) return limit('algebra-degree');
    if (error instanceof PolynomialWorkExceeded) return limit('polynomial-work');
    throw error;
  }
}

export function solveInequalityWith(host: DomainOfHost) {
  return (input: MathNode | string, target: string, options: InequalityOptions = {}, shared?: CountingWork): InequalityResult => {
    const counter = shared ?? new CountingWork(validateDomainOptions(options, true));
    const node = typeof input === 'string' ? host.nodes.parse(input) : input;
    const rational = run(node, target, options, host, counter);
    if (rational.kind !== 'unsupported' || rational.reason !== 'unsupported-function') return rational;
    const residualOptions = {
      ...options, conditions: 'all' as const, diagnostics: false
    };
    delete residualOptions.interval;
    return solveMonotone(() => parseFormula(node, new AdapterWork(counter)), target, options, host, counter, (leaf) =>
      run(leaf, target, residualOptions, host, counter));
  };
}

export const createSolveInequality = /* @__PURE__ */ withHelp(customFactory('solveInequality', ['symbolic'], (dependencies) => {
  const solve = solveInequalityWith((dependencies as {symbolic: DomainOfHost}).symbolic);
  return (input: MathNode | string, target: string, options?: InequalityOptions): InequalityResult => solve(input, target, options);
}), solveInequalityDoc);
