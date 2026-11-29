// E2.5: public expand, factor, cancel, together and apart over exact rationals.
// See docs/roadmap/epic-2-polynomial-algebra.md (E2.5).
import {isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {customFactory} from '../custom-factory.js';
import {exactRationalValue} from '../core/exact-rational.js';
import type {ExactRational} from '../core/exact-rational.js';
import {conditionToPredicate, predicateToCondition} from '../core/legacy-condition.js';
import {predicateKey} from '../core/predicate.js';
import type {PredicateFactory, SymbolicPredicate} from '../core/predicate.js';
import type {AssumptionSet} from '../core/assumptions.js';
import type {ExpressionLimitKind, ExpressionResult, ExpressionStep} from '../core/expression-result.js';
import {isAssumptionSet, parseAssumptions} from '../solve/assumptions.js';
import {isGenericCondition} from '../solve/conditions.js';
import type {Condition, ConditionsMode, SolveAssumption} from '../solve-types.js';
import {DEFAULT_ALGEBRA_LIMITS} from './internal.js';
import {squareFreeDecomposition} from './squarefree.js';
import type {AlgebraEngine} from './engine.js';
import type {AlgebraLimits, RationalFunctionView} from './types.js';
import {DEFAULT_FACTOR_COMBINATIONS, DEFAULT_FACTOR_PRIMES, DEFAULT_HENSEL_STEPS, factorRational} from './factor-rational.js';
import type {RationalFactorization} from './factor-rational.js';
import {
  DEFAULT_POLYNOMIAL_WORK, degree, divideRational, equalRational, exactIntegerSource, exactQuotient,
  extendedGcdRational, fromRationals, fromSparse, gcd, multiplyRational, PolynomialWork, PolynomialWorkExceeded,
  scaleRational, toNode, toRationalPolynomial
} from './univariate.js';
import type {IntegerPolynomial, QPolynomial, RationalPolynomial} from './univariate.js';

export type AlgebraOperationReason =
  | 'not-polynomial'
  | 'non-rational-coefficients'
  | 'multivariate-unsupported'
  | 'verification-failed'
  | 'complex-domain';
export type AlgebraOperationResult = ExpressionResult<AlgebraOperationReason>;

/** The budgets a caller can raise; each one is its own `ExpressionLimitKind`. */
export interface AlgebraOperationLimits {
  readonly polynomialWork?: number;
  readonly factorPrimes?: number;
  readonly factorCombinations?: number;
  readonly henselSteps?: number;
  readonly maximumNodes?: number;
  readonly maximumDepth?: number;
  readonly maximumDegree?: number;
  readonly maximumMonomials?: number;
  readonly maximumConvolutions?: number;
  readonly maximumRebuildNodes?: number;
}

export interface AlgebraOperationOptions {
  /** The variable of `factor`, `cancel`, `together` and `apart` (ignored by `expand`). */
  readonly variable?: string;
  readonly assumptions?: readonly SolveAssumption[] | AssumptionSet;
  readonly conditions?: ConditionsMode;
  readonly domain?: 'real' | 'complex';
  readonly diagnostics?: boolean;
  readonly limits?: AlgebraOperationLimits;
}

/** Documented defaults of every limit key (see docs/api.md). */
export const ALGEBRA_OPERATION_LIMIT_DEFAULTS: Required<AlgebraOperationLimits> = Object.freeze({
  polynomialWork: DEFAULT_POLYNOMIAL_WORK,
  factorPrimes: DEFAULT_FACTOR_PRIMES,
  factorCombinations: DEFAULT_FACTOR_COMBINATIONS,
  henselSteps: DEFAULT_HENSEL_STEPS,
  maximumNodes: DEFAULT_ALGEBRA_LIMITS.maximumNodes,
  maximumDepth: DEFAULT_ALGEBRA_LIMITS.maximumDepth,
  maximumDegree: DEFAULT_ALGEBRA_LIMITS.maximumDegree,
  maximumMonomials: DEFAULT_ALGEBRA_LIMITS.maximumMonomials,
  maximumConvolutions: DEFAULT_ALGEBRA_LIMITS.maximumConvolutions,
  maximumRebuildNodes: DEFAULT_ALGEBRA_LIMITS.maximumRebuildNodes
});

const LIMIT_KINDS: Readonly<Record<string, ExpressionLimitKind>> = Object.freeze({
  algebraNodes: 'algebra-nodes',
  algebraDepth: 'algebra-depth',
  algebraDegree: 'algebra-degree',
  algebraMonomials: 'algebra-monomials',
  algebraConvolutions: 'algebra-convolutions',
  algebraRebuildNodes: 'algebra-rebuild-nodes',
  // The canonicalizer's node budget is the rebuild budget (`maximumRebuildNodes`).
  canonicalNodes: 'algebra-rebuild-nodes'
});

/** The symbolic services the operations use. */
export interface AlgebraOperationHost {
  ask(predicate: SymbolicPredicate, options: object): {readonly truth: string};
  assumptions(entries?: Iterable<{predicate: SymbolicPredicate; truth: 'proven'}>): AssumptionSet;
  readonly predicates: PredicateFactory;
  readonly nodes: {
    operator(op: string, fn: string, args: MathNode[]): MathNode;
    call(name: string, args: readonly MathNode[]): MathNode;
    constant(value: unknown): MathNode;
    parse(source: string): MathNode;
  };
  readonly algebra: AlgebraEngine;
}

type Operation = 'expand' | 'factor' | 'cancel' | 'together' | 'apart';
const unsupported = (reason: AlgebraOperationReason): AlgebraOperationResult => Object.freeze({kind: 'unsupported', reason});
const limitResult = (limit: ExpressionLimitKind): AlgebraOperationResult => Object.freeze({kind: 'limit', limit});

/** An early exit carrying the public result. */
class Exit extends Error {
  constructor(readonly result: AlgebraOperationResult) { super('exit'); }
}
const exit = (result: AlgebraOperationResult): never => { throw new Exit(result); };

function validate(options: AlgebraOperationOptions): Required<AlgebraOperationLimits> {
  if (options.conditions !== undefined && options.conditions !== 'generic' && options.conditions !== 'all') {
    throw new TypeError('conditions must be "generic" or "all"');
  }
  if (options.domain !== undefined && options.domain !== 'real' && options.domain !== 'complex') {
    throw new TypeError('domain must be "real" or "complex"');
  }
  if (options.variable !== undefined && (typeof options.variable !== 'string' || options.variable.trim() === '')) {
    throw new TypeError('variable must be a nonempty string');
  }
  const limits = {...ALGEBRA_OPERATION_LIMIT_DEFAULTS, ...(options.limits ?? {})};
  for (const [name, value] of Object.entries(limits)) {
    if (!(name in ALGEBRA_OPERATION_LIMIT_DEFAULTS)) throw new RangeError(`Unknown limit "${name}"`);
    if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`Limit "${name}" must be a nonnegative safe integer`);
  }
  return limits;
}

interface Context {
  readonly host: AlgebraOperationHost;
  readonly options: AlgebraOperationOptions;
  readonly limits: Required<AlgebraOperationLimits>;
  readonly work: PolynomialWork;
  readonly usage: {combinations: number; hensel: number};
  readonly assumptions: AssumptionSet | undefined;
  readonly variable: string;
}

const askOptions = (context: Context): object => ({
  domain: 'real',
  mode: 'conditional',
  ...(context.assumptions ? {assumptions: context.assumptions} : {})
});

function algebraOptions(context: Context, generators: readonly string[]): object {
  const algebraLimits: Partial<AlgebraLimits> = {
    maximumNodes: context.limits.maximumNodes,
    maximumDepth: context.limits.maximumDepth,
    maximumDegree: context.limits.maximumDegree,
    maximumMonomials: context.limits.maximumMonomials,
    maximumConvolutions: context.limits.maximumConvolutions,
    maximumRebuildNodes: context.limits.maximumRebuildNodes
  };
  return {
    generators,
    domain: 'real',
    mode: 'conditional',
    algebraLimits,
    ...(context.assumptions ? {assumptions: context.assumptions} : {})
  };
}

/** Unwraps a view result, mapping every failure to its public result. */
function viewOf<T>(result: {readonly kind: string; readonly view?: T; readonly limit?: string}): T {
  if (result.kind === 'view') return result.view as T;
  if (result.kind === 'limit') return exit(limitResult(LIMIT_KINDS[result.limit ?? ''] ?? 'algebra-nodes'));
  return exit(unsupported('not-polynomial'));
}

function requirementsToConditions(requirements: readonly SymbolicPredicate[], context: Context): Condition[] {
  const out: Condition[] = [];
  for (const requirement of requirements) {
    const condition = predicateToCondition(requirement);
    if (condition !== null) {
      out.push(condition);
      continue;
    }
    // Free symbols denote real scalars (the contract of `refine`): their domain predicates are discharged.
    const domainPredicate = requirement.kind === 'domain' || (requirement.kind === 'property' && requirement.property === 'scalar');
    if (domainPredicate && isSymbolNode(requirement.expression)) continue;
    return exit(unsupported('not-polynomial'));
  }
  return out;
}

function finish(
  value: MathNode, node: MathNode, requirements: readonly SymbolicPredicate[], extra: readonly MathNode[], context: Context, rule: string
): AlgebraOperationResult {
  const {host, options} = context;
  const all = new Map<string, Condition>();
  const add = (condition: Condition) => {
    const predicate = conditionToPredicate(host.predicates, condition);
    if (host.ask(predicate, askOptions(context)).truth === 'proven') return;
    const key = zeroSetKey(condition.expression, predicateKey(predicate), context);
    if (!all.has(key)) all.set(key, condition);
  };
  requirementsToConditions(requirements, context).forEach(add);
  for (const expression of extra) add(Object.freeze({kind: 'nonzero', expression}));
  const generic = (options.conditions ?? 'generic') === 'generic';
  const list = [...all.values()];
  const assumed = generic
    ? list.filter((condition) => isGenericCondition(condition, {symbolic: {algebra: host.algebra}} as never))
    : [];
  const kept = list.filter((condition) => !assumed.includes(condition));
  const steps: ExpressionStep[] = options.diagnostics ? [Object.freeze({rule, before: node, after: value})] : [];
  return Object.freeze({
    kind: 'expression',
    value,
    conditions: Object.freeze(kept),
    ...(assumed.length > 0 ? {assumed: Object.freeze(assumed)} : {}),
    ...(options.diagnostics ? {steps: Object.freeze(steps)} : {})
  });
}

const Q = (numerator: bigint, denominator = 1n): ExactRational => ({numerator, denominator});

/**
 * A key for the zero set of a condition's expression: the radical of its numerator and of its
 * denominator in the operation variable, so `x - 1`, `-1 + x` and `x^2 - 2*x + 1` coincide.
 */
function zeroSetKey(expression: MathNode, fallback: string, context: Context): string {
  try {
    const result = context.host.algebra.rational(expression, algebraOptions(context, [context.variable]) as never);
    if (result.kind !== 'view') return fallback;
    const view = (result as {view: RationalFunctionView}).view;
    const numerator = fromSparse(view.numerator.terms);
    const denominator = fromSparse(view.denominator.terms);
    if (numerator === null || denominator === null) return fallback;
    const radical = (p: IntegerPolynomial) => squareFreeDecomposition(p).map(({factor}) => factor.join(',')).join('|');
    return `${radical(numerator.primitive)}/${radical(denominator.primitive)}`;
  } catch {
    return fallback;
  }
}

interface Reader {
  readonly view: RationalFunctionView;
  readonly numerator: QPolynomial;
  readonly denominator: QPolynomial;
}

function readRational(node: MathNode, context: Context): Reader {
  const view = viewOf<RationalFunctionView>(context.host.algebra.rational(node, algebraOptions(context, [context.variable]) as never));
  const numerator = fromSparse(view.numerator.terms, context.work);
  const denominator = fromSparse(view.denominator.terms, context.work);
  if (numerator === null || denominator === null) return exit(unsupported('non-rational-coefficients'));
  return {view, numerator, denominator};
}

interface Reduced {
  readonly scalar: ExactRational;
  readonly n: IntegerPolynomial;
  readonly d: IntegerPolynomial;
  readonly g: IntegerPolynomial;
}

function reduce(reader: Reader, context: Context): Reduced {
  const {numerator, denominator} = reader;
  const g = numerator.primitive.length === 0 ? denominator.primitive : gcd(numerator.primitive, denominator.primitive, context.work);
  if (numerator.primitive.length === 0) {
    return {scalar: Q(0n), n: Object.freeze([]), d: Object.freeze([1n]), g};
  }
  const scalarNumerator = numerator.content.numerator * denominator.content.denominator;
  const scalarDenominator = numerator.content.denominator * denominator.content.numerator;
  const sign = scalarDenominator < 0n ? -1n : 1n;
  const n = exactQuotient(numerator.primitive, g, context.work);
  const d = exactQuotient(denominator.primitive, g, context.work);
  const divisor = ((a: bigint, b: bigint) => { while (b !== 0n) [a, b] = [b, a % b]; return a < 0n ? -a : a; })(scalarNumerator, scalarDenominator);
  return {scalar: Q(sign * scalarNumerator / divisor, sign * scalarDenominator / divisor), n, d, g};
}

const integerNode = (value: bigint, context: Context): MathNode => context.host.nodes.parse(exactIntegerSource(value));
const polyNode = (p: IntegerPolynomial, context: Context): MathNode =>
  toNode({content: Q(1n), primitive: p}, context.variable, context.host.nodes);
const ratNode = (p: RationalPolynomial, context: Context): MathNode =>
  toNode(fromRationals(p), context.variable, context.host.nodes);

function product(parts: readonly MathNode[], context: Context): MathNode {
  return parts.reduce((total, part) => context.host.nodes.operator('*', 'multiply', [total, part]));
}

function fraction(numerator: MathNode, denominator: MathNode | null, context: Context): MathNode {
  return denominator === null ? numerator : context.host.nodes.operator('/', 'divide', [numerator, denominator]);
}

/** a·n over b·d as a node (n and d primitive integer polynomials). */
function emitFraction(r: Reduced, context: Context): MathNode {
  if (r.n.length === 0) return integerNode(0n, context);
  const a = r.scalar.numerator;
  const b = r.scalar.denominator;
  const top = toNode({content: Q(a), primitive: r.n}, context.variable, context.host.nodes);
  const unit = degree(r.d) === 0 && b === 1n;
  return fraction(top, unit ? null : toNode({content: Q(b), primitive: r.d}, context.variable, context.host.nodes), context);
}

function factored(coefficient: bigint, p: IntegerPolynomial, context: Context, result: {limit?: AlgebraOperationResult}): MathNode | null {
  const outcome: RationalFactorization = factorRational(p, {
    factorPrimes: context.limits.factorPrimes,
    factorCombinations: context.limits.factorCombinations,
    henselSteps: context.limits.henselSteps,
    work: context.work,
    usage: context.usage
  });
  if (outcome.kind === 'limit') {
    result.limit = limitResult(outcome.limit);
    return null;
  }
  const parts: MathNode[] = [];
  if (coefficient !== 1n || outcome.factors.length === 0) parts.push(integerNode(coefficient * outcome.content, context));
  for (const {factor, multiplicity} of outcome.factors) {
    const base = polyNode(factor, context);
    parts.push(multiplicity === 1 ? base : context.host.nodes.operator('^', 'pow', [base, context.host.nodes.constant(multiplicity)]));
  }
  return product(parts, context);
}

/** Reads the emitted value back and checks value · D₀ = N₀ · D₁ exactly (review 2, item 4). */
function verifyAgainst(value: MathNode, source: Reader, context: Context): void {
  const emitted = readRational(value, context);
  const left = multiplyRational(toRationalPolynomial(emitted.numerator), toRationalPolynomial(source.denominator), context.work);
  const right = multiplyRational(toRationalPolynomial(source.numerator), toRationalPolynomial(emitted.denominator), context.work);
  if (!equalRational(left, right)) exit(unsupported('verification-failed'));
}

function partialFractions(reduced: Reduced, context: Context, result: {limit?: AlgebraOperationResult}): MathNode | null {
  const {nodes} = context.host;
  const numerator = scaleRational(toRationalPolynomial({content: Q(1n), primitive: reduced.n}), reduced.scalar, context.work);
  const denominator = toRationalPolynomial({content: Q(1n), primitive: reduced.d});
  const {quotient, remainder} = divideRational(numerator, denominator, context.work);
  const pieces: MathNode[] = [];
  if (quotient.length > 0) pieces.push(ratNode(quotient, context));
  if (remainder.length > 0) {
    const outcome = factorRational(reduced.d, {
      factorPrimes: context.limits.factorPrimes,
      factorCombinations: context.limits.factorCombinations,
      henselSteps: context.limits.henselSteps,
      work: context.work,
      usage: context.usage
    });
    if (outcome.kind === 'limit') {
      result.limit = limitResult(outcome.limit);
      return null;
    }
    const powers = outcome.factors.map(({factor, multiplicity}) => {
      const q = toRationalPolynomial({content: Q(1n), primitive: factor});
      let full: RationalPolynomial = Object.freeze([Q(1n)]);
      for (let i = 0; i < multiplicity; i += 1) full = multiplyRational(full, q, context.work);
      return {factor, q, multiplicity, full};
    });
    const terms: {readonly b: RationalPolynomial; readonly factor: IntegerPolynomial; readonly k: number; readonly index: number}[] = [];
    for (const [index, entry] of powers.entries()) {
      const {quotient: others, remainder: zero} = divideRational(denominator, entry.full, context.work);
      if (zero.length !== 0) throw new RangeError('A prime power does not divide the denominator');
      const reducedOthers = divideRational(others, entry.full, context.work).remainder;
      const {g, s} = extendedGcdRational(reducedOthers, entry.full, context.work);
      if (g.length !== 1 || g[0]!.numerator !== g[0]!.denominator) throw new RangeError('Prime powers are not coprime');
      let rest: RationalPolynomial = divideRational(multiplyRational(remainder, s, context.work), entry.full, context.work).remainder;
      for (let j = 0; j < entry.multiplicity; j += 1) {
        const step = divideRational(rest, entry.q, context.work);
        if (step.remainder.length > 0) terms.push({b: step.remainder, factor: entry.factor, k: entry.multiplicity - j, index});
        rest = step.quotient;
      }
      if (rest.length !== 0) throw new RangeError('A partial fraction exceeded its degree bound');
    }
    terms.sort((x, y) => x.index - y.index || x.k - y.k);
    for (const term of terms) {
      const base = polyNode(term.factor, context);
      const bottom = term.k === 1 ? base : nodes.operator('^', 'pow', [base, nodes.constant(term.k)]);
      pieces.push(fraction(ratNode(term.b, context), bottom, context));
    }
  }
  if (pieces.length === 0) return integerNode(0n, context);
  return pieces.reduce((total, piece) => nodes.operator('+', 'add', [total, piece]));
}

function run(operation: Operation, expression: MathNode | string, options: AlgebraOperationOptions, host: AlgebraOperationHost): AlgebraOperationResult {
  const limits = validate(options);
  const node = typeof expression === 'string' ? host.nodes.parse(expression) : expression;
  if (!node?.isNode) throw new TypeError(`${operation} expects a MathJS node or expression string`);
  if (options.domain === 'complex') return unsupported('complex-domain');
  const assumptions = options.assumptions === undefined
    ? undefined
    : isAssumptionSet(options.assumptions)
      ? options.assumptions
      : host.assumptions(parseAssumptions(options.assumptions, {
        parse: (source) => host.nodes.parse(source),
        predicates: host.predicates,
        nodes: host.nodes,
        conditionToPredicate: (condition) => conditionToPredicate(host.predicates, condition)
      }).map((predicate) => ({predicate, truth: 'proven' as const})));
  const free = host.algebra.freeSymbols(node);
  const base = {
    host, options, limits, assumptions, work: new PolynomialWork(limits.polynomialWork), usage: {combinations: 0, hensel: 0}
  };
  try {
    if (operation === 'expand') return expand(node, free, {...base, variable: free[0] ?? '_v'});
    if (operation === 'factor' ? options.variable === undefined && free.length > 1 : free.length > 1) {
      return unsupported('multivariate-unsupported');
    }
    const variable = options.variable ?? free[0] ?? '_v';
    const context: Context = {...base, variable};
    const reader = readRational(node, context);
    const reduced = reduce(reader, context);
    const removed = degree(reduced.g) >= 1 ? [polyNode(reduced.g, context)] : [];
    const result: {limit?: AlgebraOperationResult} = {};
    let value: MathNode | null;
    if (operation === 'factor') {
      if (reduced.n.length === 0) {
        value = integerNode(0n, context);
      } else {
        const top = factored(reduced.scalar.numerator, reduced.n, context, result);
        const bottom = top === null ? null : factored(reduced.scalar.denominator, reduced.d, context, result);
        const unit = bottom !== null && degree(reduced.d) === 0 && reduced.scalar.denominator === 1n;
        value = top === null || bottom === null ? null : fraction(top, unit ? null : bottom, context);
      }
    } else if (operation === 'apart') {
      value = partialFractions(reduced, context, result);
    } else {
      value = emitFraction(reduced, context);
    }
    if (value === null) return result.limit!;
    verifyAgainst(value, reader, context);
    return finish(value, node, reader.view.requirements, removed, context, operation);
  } catch (error) {
    if (error instanceof Exit) return error.result;
    if (error instanceof PolynomialWorkExceeded) return limitResult('polynomial-work');
    if (error instanceof RangeError) return unsupported('verification-failed');
    throw error;
  }
}

function expand(node: MathNode, free: readonly string[], context: Context): AlgebraOperationResult {
  const {host} = context;
  const generators = free.length > 0 ? free : ['_v'];
  const view = viewOf<import('./types.js').SparsePolynomialView>(
    host.algebra.polynomial(node, algebraOptions(context, generators) as never)
  );
  if (view.terms.some((term) => exactRationalValue(term.coefficient) === null)) {
    return unsupported('non-rational-coefficients');
  }
  const value = view.rebuild();
  const emitted = viewOf<import('./types.js').SparsePolynomialView>(
    host.algebra.polynomial(value, algebraOptions(context, generators) as never)
  );
  const key = (terms: typeof view.terms) => terms.map((term) => {
    const c = exactRationalValue(term.coefficient)!;
    return `${term.exponents.join(',')}:${c.numerator}/${c.denominator}`;
  }).sort().join(';');
  if (key(view.terms) !== key(emitted.terms)) return unsupported('verification-failed');
  return finish(value, node, view.requirements, [], context, 'expand');
}

const make = (operation: Operation) => customFactory(operation, ['symbolic'], (dependencies) => {
  const host = (dependencies as {symbolic: AlgebraOperationHost}).symbolic;
  return (expression: MathNode | string, options: AlgebraOperationOptions = {}): AlgebraOperationResult =>
    run(operation, expression, options, host);
});

export const createExpand = make('expand');
export const createFactor = make('factor');
export const createCancel = make('cancel');
export const createTogether = make('together');
export const createApart = make('apart');
