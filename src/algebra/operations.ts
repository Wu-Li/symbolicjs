import {withHelp} from '../help/documentation.js';
import {expandDoc, factorDoc, cancelDoc, togetherDoc, apartDoc} from '../help/catalog.js';
import {partialFractionTerms} from './partial-fractions.js';
// E2.5: public expand, factor, cancel, together and apart over exact rationals.
// See docs/roadmap/epic-2-polynomial-algebra.md (E2.5).
import {isConstantNode, isFunctionNode, isOperatorNode, isParenthesisNode, isSymbolNode} from 'mathjs';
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
import {
  exactDivide, integerContent, multiplyMultivariate, multivariateGcd, polynomialFromTerms, primitiveKey,
  scaleMultivariate, sortedTerms
} from './multivariate.js';
import type {MultivariatePolynomial} from './multivariate.js';
import type {AlgebraEngine} from './engine.js';
import type {AlgebraLimits, RationalFunctionView} from './types.js';
import {DEFAULT_FACTOR_COMBINATIONS, DEFAULT_FACTOR_PRIMES, DEFAULT_HENSEL_STEPS, factorRational} from './factor-rational.js';
import type {RationalFactorization} from './factor-rational.js';
import {
  DEFAULT_POLYNOMIAL_WORK, degree, equalRational, exactIntegerSource, exactQuotient,
  fromRationals, fromSparse, gcd, multiplyRational, PolynomialWork, PolynomialWorkExceeded,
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
  /** Free symbols allowed in `cancel` and `together` (default 6). */
  readonly maximumVariables?: number;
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
  maximumRebuildNodes: DEFAULT_ALGEBRA_LIMITS.maximumRebuildNodes,
  maximumVariables: 6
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
  /** The generators of the view: the single variable, or every free symbol (sorted) for multivariate input. */
  readonly generators?: readonly string[];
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
  if (context.generators !== undefined && context.generators.length > 1) {
    // Multivariate: only exact duplicates merge (equal primitive polynomial, canonical sign).
    try {
      const result = context.host.algebra.rational(expression, algebraOptions(context, context.generators) as never);
      if (result.kind !== 'view') return fallback;
      const view = (result as {view: RationalFunctionView}).view;
      const numerator = readMultivariate(view.numerator.terms, context.generators);
      const denominator = readMultivariate(view.denominator.terms, context.generators);
      return numerator === null || denominator === null ? fallback : `${primitiveKey(numerator.poly)}/${primitiveKey(denominator.poly)}`;
    } catch {
      return fallback;
    }
  }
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
  const decomposition = partialFractionTerms(numerator, reduced.d, {
    factorPrimes: context.limits.factorPrimes,
    factorCombinations: context.limits.factorCombinations,
    henselSteps: context.limits.henselSteps,
    work: context.work,
    usage: context.usage
  });
  if (decomposition.kind === 'limit') {
    result.limit = limitResult(decomposition.limit);
    return null;
  }
  const pieces: MathNode[] = [];
  if (decomposition.quotient.length) pieces.push(ratNode(decomposition.quotient, context));
  for (const term of decomposition.terms) {
    const base = polyNode(term.factor, context);
    const bottom = term.power === 1 ? base : nodes.operator('^', 'pow', [base, nodes.constant(term.power)]);
    pieces.push(fraction(ratNode(term.numerator, context), bottom, context));
  }
  return pieces.length ? pieces.reduce((total, piece) => nodes.operator('+', 'add', [total, piece])) : integerNode(0n, context);
}


interface IntegerForm {
  /** The polynomial times `denominator`⁻¹ equals the view's polynomial. */
  readonly poly: MultivariatePolynomial;
  readonly denominator: bigint;
}

/** Reads sparse view terms over the generators as an integer polynomial and a common denominator. */
function readMultivariate(
  terms: readonly {readonly exponents: readonly number[]; readonly coefficient: MathNode}[],
  generators: readonly string[]
): IntegerForm | null {
  const values: {exponents: readonly number[]; value: ExactRational}[] = [];
  for (const term of terms) {
    const value = exactRationalValue(term.coefficient);
    if (value === null || term.exponents.length !== generators.length) return null;
    values.push({exponents: term.exponents, value});
  }
  const gcdOf = (a: bigint, b: bigint): bigint => { while (b !== 0n) [a, b] = [b, a % b]; return a < 0n ? -a : a; };
  const denominator = values.reduce((total, {value}) => total / gcdOf(total, value.denominator) * value.denominator, 1n);
  return {
    poly: polynomialFromTerms(values.map(({exponents, value}) => ({
      exponents, coefficient: value.numerator * (denominator / value.denominator)
    }))),
    denominator
  };
}

function polynomialSource(p: MultivariatePolynomial, generators: readonly string[]): string {
  const terms = sortedTerms(p);
  if (terms.length === 0) return '0';
  return terms.map((term) => {
    const monomial = generators
      .map((name, i) => (term.exponents[i]! === 0 ? '' : term.exponents[i]! === 1 ? name : `${name}^${term.exponents[i]}`))
      .filter((part) => part !== '').join('*');
    const magnitude = term.coefficient < 0n ? -term.coefficient : term.coefficient;
    const body = monomial === '' ? exactIntegerSource(magnitude) : magnitude === 1n ? monomial : `${exactIntegerSource(magnitude)}*${monomial}`;
    return term.coefficient < 0n ? `-${body}` : body;
  }).join(' + ').replaceAll('+ -', '- ');
}

const sameTerms = (a: MultivariatePolynomial, b: MultivariatePolynomial): boolean =>
  a.size === b.size && [...a].every(([key, term]) => b.get(key)?.coefficient === term.coefficient);

/** `cancel` and `together` over several free symbols (E2.6a): exact gcd, lowest terms. */
function multivariateFraction(operation: Operation, node: MathNode, context: Context): AlgebraOperationResult {
  const generators = context.generators!;
  const zeros = new Array<number>(generators.length).fill(0);
  const constantPoly = (value: bigint) => polynomialFromTerms([{exponents: zeros, coefficient: value}]);
  const view = viewOf<RationalFunctionView>(context.host.algebra.rational(node, algebraOptions(context, generators) as never));
  const numerator = readMultivariate(view.numerator.terms, generators);
  const denominator = readMultivariate(view.denominator.terms, generators);
  if (numerator === null || denominator === null) return exit(unsupported('non-rational-coefficients'));
  const nInt = numerator.poly;
  const dInt = denominator.poly;
  const gcdResult = multivariateGcd(nInt, dInt, {maximumDegree: context.limits.maximumDegree, work: context.work});
  if (gcdResult.kind === 'limit') return limitResult(gcdResult.limit);
  const g = gcdResult.gcd;
  const removed: MathNode[] = totalDegreeOf(g) >= 1 ? [context.host.nodes.parse(polynomialSource(g, generators))] : [];
  let value: MathNode;
  if (nInt.size === 0) {
    value = integerNode(0n, context);
  } else {
    const nQuotient = exactDivide(nInt, g, context.work);
    const dQuotient = exactDivide(dInt, g, context.work);
    if (nQuotient === null || dQuotient === null) throw new RangeError('The gcd does not divide an input');
    const cn = integerContent(nQuotient);
    const cd = integerContent(dQuotient);
    let n = exactDivide(nQuotient, constantPoly(cn), context.work)!;
    let d = exactDivide(dQuotient, constantPoly(cd), context.work)!;
    let scalarNumerator = denominator.denominator * cn;
    let scalarDenominator = numerator.denominator * cd;
    const divisor = ((a: bigint, b: bigint) => { while (b !== 0n) [a, b] = [b, a % b]; return a; })(scalarNumerator, scalarDenominator);
    scalarNumerator /= divisor;
    scalarDenominator /= divisor;
    if (sortedTerms(d)[0]!.coefficient < 0n) { d = scaleMultivariate(d, -1n, context.work); scalarNumerator = -scalarNumerator; }
    if (sortedTerms(n)[0]!.coefficient < 0n) { n = scaleMultivariate(n, -1n, context.work); scalarNumerator = -scalarNumerator; }
    const {nodes} = context.host;
    const isOne = (p: MultivariatePolynomial) => p.size === 1 && totalDegreeOf(p) === 0 && sortedTerms(p)[0]!.coefficient === 1n;
    const scaled = (scalar: bigint, p: MultivariatePolynomial): string =>
      isOne(p) ? exactIntegerSource(scalar) : scalar === 1n ? polynomialSource(p, generators) : `${exactIntegerSource(scalar)}*(${polynomialSource(p, generators)})`;
    const top = nodes.parse(scaled(scalarNumerator, n));
    const unit = isOne(d) && scalarDenominator === 1n;
    value = unit ? top : nodes.operator('/', 'divide', [top, nodes.parse(scaled(scalarDenominator, d))]);
  }
  // Read the emitted node back and check value·D₀ = N₀·D₁ exactly.
  const emitted = viewOf<RationalFunctionView>(context.host.algebra.rational(value, algebraOptions(context, generators) as never));
  const n1 = readMultivariate(emitted.numerator.terms, generators);
  const d1 = readMultivariate(emitted.denominator.terms, generators);
  if (n1 === null || d1 === null) return unsupported('verification-failed');
  const left = scaleMultivariate(multiplyMultivariate(n1.poly, dInt, context.work), numerator.denominator * d1.denominator, context.work);
  const right = scaleMultivariate(multiplyMultivariate(nInt, d1.poly, context.work), n1.denominator * denominator.denominator, context.work);
  if (!sameTerms(left, right)) return unsupported('verification-failed');
  return finish(value, node, view.requirements, removed, context, operation);
}

/**
 * The screen for irrational coefficients (Wu-Li/spoke#1261). The views multiply
 * such a coefficient out as a growing tree. Here the one constant is a generator
 * instead, so every coefficient is rational and the view is cheap. It only
 * refuses, and only with a proof: `pi` and `e` are transcendental, and
 * `t^2 = n` reduces `sqrt(n)`. Anything it cannot settle returns `null` and is
 * computed as before.
 */
interface Atom {
  readonly name: 'pi' | 'e' | 'sqrt';
  /** The radicand of `sqrt`. */
  readonly radicand?: ExactRational;
  /** The atom's source; equal atoms have equal sources. */
  readonly key: string;
}

const isSquare = (value: bigint): boolean => {
  if (value < 2n) return true;
  let root = value;
  for (let next = (root + 1n) / 2n; next < root; next = (root + value / root) / 2n) root = next;
  return root * root === value;
};

function atomOf(node: MathNode, free: ReadonlySet<string>): Atom | null {
  if (isSymbolNode(node)) {
    return (node.name === 'pi' || node.name === 'e') && !free.has(node.name) ? {name: node.name, key: node.name} : null;
  }
  if (!isFunctionNode(node) || node.fn.name !== 'sqrt' || node.args.length !== 1) return null;
  const radicand = exactRationalValue(node.args[0]!);
  if (radicand === null || radicand.numerator <= 0n) return null;
  if (isSquare(radicand.numerator) && isSquare(radicand.denominator)) return null;
  return {name: 'sqrt', radicand, key: `sqrt(${radicand.numerator}/${radicand.denominator})`};
}

/**
 * The views fold a coefficient exactly only up to this size; above it they
 * evaluate in floating point, where a rounded or vanished term would read as a
 * proof.
 */
const MAXIMUM_COEFFICIENT_BITS = 4_000;

const bitsOf = (value: ExactRational): number =>
  value.numerator.toString(2).length + value.denominator.toString(2).length;

/**
 * A literal integer, possibly in parentheses or negated. The views evaluate any
 * other exponent in floating point, which can read `7+1e-20` as 7.
 */
function literalInteger(node: MathNode): number | null {
  if (isParenthesisNode(node)) return literalInteger(node.content);
  if (isOperatorNode(node) && node.fn === 'unaryMinus') {
    const value = literalInteger(node.args[0]!);
    return value === null ? null : -value;
  }
  const value = isConstantNode(node) ? exactRationalValue(node) : null;
  return value === null || value.denominator !== 1n ? null : Number(value.numerator);
}

interface Part {
  /** An upper bound on the size of the coefficients this part expands to. */
  readonly bits: number;
  readonly free: boolean;
  readonly atom: boolean;
}

/** The single atom of the input, or `null` when the screen must not judge it. */
function soleAtom(node: MathNode, free: ReadonlySet<string>): Atom | null {
  let found: Atom | null = null;
  /** A constant without the atom is exact as a whole, or the screen steps back. */
  const exact = (part: MathNode, seen: Part): boolean => seen.free || seen.atom || exactRationalValue(part) !== null;
  /** `divides`: the node is in a divisor, or in the base of a negative power. */
  const visit = (part: MathNode, divides: boolean): Part | null => {
    const atom = atomOf(part, free);
    if (atom !== null) {
      if (divides || (found !== null && found.key !== atom.key)) return null;
      found = atom;
      return {bits: atom.radicand ? bitsOf(atom.radicand) : 1, free: false, atom: true};
    }
    if (isParenthesisNode(part)) return visit(part.content, divides);
    if (isSymbolNode(part)) return free.has(part.name) ? {bits: 1, free: true, atom: false} : null;
    if (isConstantNode(part)) {
      const value = exactRationalValue(part);
      return value === null ? null : {bits: bitsOf(value), free: false, atom: false};
    }
    const call = isFunctionNode(part);
    if (!call && !isOperatorNode(part)) return null;
    const args = part.args as MathNode[];
    const negative = !call && part.fn === 'pow' && (exactRationalValue(args[1]!)?.numerator ?? 0n) < 0n;
    const parts: Part[] = [];
    for (let index = 0; index < args.length; index += 1) {
      const seen = visit(args[index]!, divides || (negative && index === 0) || (!call && part.fn === 'divide' && index === 1));
      if (seen === null) return null;
      parts.push(seen);
    }
    const holdsFree = parts.some((seen) => seen.free);
    const holdsAtom = parts.some((seen) => seen.atom);
    // A call without a free symbol is an atom (handled above) or unknown.
    if (call && !holdsFree) return null;
    let bits = parts.reduce((total, seen) => total + seen.bits, 1);
    if (!call && part.fn === 'pow') {
      const exponent = literalInteger(args[1]!);
      if (exponent === null) return null;
      bits = parts[0]!.bits * Math.abs(exponent);
    }
    if (bits > MAXIMUM_COEFFICIENT_BITS) return null;
    const seen = {bits, free: holdsFree, atom: holdsAtom};
    if ((holdsFree || holdsAtom) && !args.every((argument, index) => exact(argument, parts[index]!))) return null;
    return seen;
  };
  const whole = visit(node, false);
  return whole !== null && exact(node, whole) ? found : null;
}

/**
 * A BigNumber is rounded where a number constant is kept exact, so a difference
 * of two equal terms can survive. Safe integers become numbers; any other
 * BigNumber makes the screen step back.
 */
function withExactConstants(node: MathNode, context: Context): MathNode | null {
  let judged = true;
  const result = node.transform((part) => {
    const value = isConstantNode(part) ? part.value as {isBigNumber?: boolean; isInteger?(): boolean} : null;
    if (!value?.isBigNumber) return part;
    const integer = Number(value);
    if (value.isInteger!() && Number.isSafeInteger(integer)) return context.host.nodes.constant(integer);
    judged = false;
    return part;
  });
  return judged ? result : null;
}

/** Whether the instance still evaluates the atom to the number it names. */
function standardValue(atom: Atom, context: Context): boolean {
  const {radicand} = atom;
  const expected = radicand ? Math.sqrt(Number(radicand.numerator) / Number(radicand.denominator))
    : atom.name === 'pi' ? Math.PI : Math.E;
  // An instance may lack the constant, or evaluate `sqrt` of its number type by throwing.
  try {
    const value = Number(context.host.nodes.parse(atom.key).compile().evaluate());
    return Math.abs(value - expected) <= 1e-9 * expected;
  } catch {
    return false;
  }
}

const assumptionMentions = (context: Context, name: string): boolean =>
  (context.assumptions?.entries() ?? []).some(({predicate}) => Object.values(predicate).flat().some((part) =>
    (part as MathNode | null)?.isNode === true &&
    (part as MathNode).filter((child) => isSymbolNode(child) && child.name === name).length > 0));

type Terms = readonly {readonly exponents: readonly number[]; readonly coefficient: MathNode}[];

/** Some coefficient of the free monomials is provably irrational. The atom is the last generator. */
function provenIrrational(terms: Terms, atom: Atom): boolean {
  const irrationalPart = new Map<string, ExactRational>();
  for (const term of terms) {
    const value = exactRationalValue(term.coefficient);
    if (value === null) return false;
    const degreeInAtom = term.exponents[term.exponents.length - 1] ?? 0;
    if (atom.name !== 'sqrt') {
      if (degreeInAtom > 0 && value.numerator !== 0n) return true;
    } else if (degreeInAtom % 2 === 1) {
      const half = BigInt((degreeInAtom - 1) / 2);
      const numerator = value.numerator * atom.radicand!.numerator ** half;
      const denominator = value.denominator * atom.radicand!.denominator ** half;
      const key = term.exponents.slice(0, -1).join(',');
      const sum = irrationalPart.get(key) ?? {numerator: 0n, denominator: 1n};
      irrationalPart.set(key, {
        numerator: sum.numerator * denominator + numerator * sum.denominator,
        denominator: sum.denominator * denominator
      });
    }
  }
  return [...irrationalPart.values()].some((sum) => sum.numerator !== 0n);
}

function irrationalScreen(
  operation: Operation, node: MathNode, free: readonly string[], generators: readonly string[], context: Context
): AlgebraOperationResult | null {
  if (free.some((name) => !generators.includes(name))) return null;
  const atom = soleAtom(node, new Set(free));
  if (atom === null || generators.includes(atom.name) || !standardValue(atom, context) ||
    assumptionMentions(context, atom.name)) return null;
  const taken = new Set([...generators, ...node.filter((child) => isSymbolNode(child))
    .map((child) => (child as MathNode & {name: string}).name)]);
  let fresh = '_t';
  while (taken.has(fresh) || assumptionMentions(context, fresh)) fresh += '_';
  const exact = withExactConstants(node.transform((part) => atomOf(part, new Set(free))?.key === atom.key
    ? context.host.nodes.parse(fresh) : part), context);
  if (exact === null) return null;
  const options = algebraOptions(context, [...generators, fresh]) as never;
  let terms: Terms;
  if (operation === 'expand') {
    const result = context.host.algebra.polynomial(exact, options);
    if (result.kind !== 'view') return null;
    terms = result.view.terms;
  } else {
    // The atom is in no divisor, so the denominator is free of it.
    const result = context.host.algebra.rational(exact, options);
    if (result.kind !== 'view' || result.view.denominator.terms.some((term) => exactRationalValue(term.coefficient) === null)) return null;
    terms = result.view.numerator.terms;
  }
  return provenIrrational(terms, atom) ? unsupported('non-rational-coefficients') : null;
}

const totalDegreeOf = (p: MultivariatePolynomial): number =>
  [...p.values()].reduce((largest, t) => Math.max(largest, t.exponents.reduce((sum, e) => sum + e, 0)), 0);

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
    const screen = (generators: readonly string[]): AlgebraOperationResult | null =>
      irrationalScreen(operation, node, free, generators, {...base, variable: generators[0] ?? '_v'});
    if (operation === 'expand') {
      return screen(free.length > 0 ? free : ['_v']) ?? expand(node, free, {...base, variable: free[0] ?? '_v'});
    }
    if (operation === 'cancel' || operation === 'together') {
      if (free.length > limits.maximumVariables) return limitResult('algebra-variables');
      if (free.length > 1) {
        const generators = [...free].sort();
        return screen(generators) ?? multivariateFraction(operation, node, {...base, variable: free[0]!, generators});
      }
    }
    if (operation === 'factor' ? options.variable === undefined && free.length > 1 : free.length > 1) {
      return unsupported('multivariate-unsupported');
    }
    const variable = options.variable ?? free[0] ?? '_v';
    const refused = screen([variable]);
    if (refused !== null) return refused;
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

export const createExpand = /* @__PURE__ */ withHelp(make('expand'), expandDoc);
export const createFactor = /* @__PURE__ */ withHelp(make('factor'), factorDoc);
export const createCancel = /* @__PURE__ */ withHelp(make('cancel'), cancelDoc);
export const createTogether = /* @__PURE__ */ withHelp(make('together'), togetherDoc);
export const createApart = /* @__PURE__ */ withHelp(make('apart'), apartDoc);
