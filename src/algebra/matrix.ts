import {withHelp} from '../help/documentation.js';
import {determinantDoc, inverseDoc, rrefDoc, rankDoc, nullspaceDoc} from '../help/catalog.js';
import {isArrayNode, isMatrix, isNode, isOperatorNode, isParenthesisNode, isSymbolNode} from 'mathjs';
import type {ArrayNode, BigNumber, Fraction, MathJsInstance, MathNode, Matrix as MathJsMatrix} from 'mathjs';
import {customFactory} from '../custom-factory.js';
import {exactRationalValue, compareRationals} from '../core/exact-rational.js';
import type {ExactRational} from '../core/exact-rational.js';
import type {ExpressionResult, ExpressionStep} from '../core/expression-result.js';
import {discoverFreeSymbols} from '../core/free-symbols.js';
import {resolveAssumptions} from '../core/refine.js';
import type {RefineHost} from '../core/refine.js';
import {isGenericCondition} from '../solve/conditions.js';
import type {Condition, ConditionsMode, ExcludedCase, SolveAssumption} from '../solve-types.js';
import type {AssumptionSet} from '../core/assumptions.js';
import {ExactField, MatrixDecline, MatrixLimit, polyKey} from './exact-field.js';
import type {Poly} from './exact-field.js';
import {certifyRank, clearRows, determinantPolynomial, dot, forward, nullBasis, toRref} from './matrix-elimination.js';
import {primitiveMultivariate, totalDegree} from './multivariate.js';
import {PolynomialWork, PolynomialWorkExceeded} from './univariate.js';

export type MatrixEntry = MathNode | string | number | bigint | BigNumber | Fraction;
export type MatrixInput = ArrayNode | MathJsMatrix | readonly (readonly MatrixEntry[])[];

export interface MatrixLimits {
  readonly work?: number;
  readonly rows?: number;
  readonly columns?: number;
  readonly variables?: number;
  readonly degree?: number;
}

export interface MatrixOptions {
  readonly assumptions?: readonly SolveAssumption[] | AssumptionSet;
  readonly conditions?: ConditionsMode;
  readonly domain?: 'real' | 'complex';
  readonly diagnostics?: boolean;
  readonly limits?: MatrixLimits;
}

export const MATRIX_LIMIT_DEFAULTS: Required<MatrixLimits> = Object.freeze({
  work: 5_000_000, rows: 16, columns: 16, variables: 6, degree: 128
});

type FailureReason = MatrixDecline['reason'];

export interface MatrixPartial {
  readonly kind: 'partial';
  readonly reason: 'unresolved-pivot';
  readonly rankLowerBound: number;
  readonly conditions: readonly Condition[];
  readonly assumed?: readonly Condition[];
  readonly unresolved: readonly Condition[];
  readonly excluded?: readonly ExcludedCase[];
}

interface Disclosure {
  readonly conditions: readonly Condition[];
  readonly assumed?: readonly Condition[];
  readonly excluded?: readonly ExcludedCase[];
  readonly steps?: readonly ExpressionStep[];
}

export type MatrixResult = ExpressionResult<FailureReason> | MatrixPartial;
export type RrefResult = (Extract<ExpressionResult<FailureReason>, {kind: 'expression'}> & {readonly pivots: readonly number[]}) |
  Exclude<MatrixResult, {kind: 'expression'}>;
export type RankResult = ({readonly kind: 'value'; readonly value: number} & Disclosure) |
  Exclude<MatrixResult, {kind: 'expression'}>;

interface MatrixHost extends RefineHost {
  readonly nodes: RefineHost['nodes'] & {symbol(name: string): MathNode};
  readonly math: {has(name: string): boolean};
}

export interface MatrixDependencies {
  readonly symbolic: MatrixHost;
  readonly ArrayNode: MathJsInstance['ArrayNode'];
}

const unwrap = (node: MathNode): MathNode => isParenthesisNode(node) ? unwrap(node.content) : node;
const condition = (kind: Condition['kind'], expression: MathNode): Condition => Object.freeze({kind, expression});

export function matrixLimits(options: MatrixOptions): Required<MatrixLimits> {
  if (options.conditions !== undefined && options.conditions !== 'all' && options.conditions !== 'generic') throw new TypeError('Invalid conditions mode');
  if (options.domain !== undefined && options.domain !== 'real' && options.domain !== 'complex') throw new TypeError('Invalid matrix domain');
  const limits = {...MATRIX_LIMIT_DEFAULTS, ...options.limits};
  for (const [name, value] of Object.entries(limits)) {
    if (!Object.hasOwn(MATRIX_LIMIT_DEFAULTS, name) || !Number.isSafeInteger(value) || value < 0) throw new RangeError(`Invalid matrix limit "${name}"`);
  }
  return limits;
}

function matrixRows(input: MatrixInput, host: MatrixHost, limits: Required<MatrixLimits>, work: PolynomialWork): MathNode[][] {
  if (isMatrix(input)) {
    const dimensions = input.size();
    if (dimensions.length !== 2) throw new TypeError('Expected a rectangular matrix');
    if (dimensions[0]! > limits.rows || dimensions[1]! > limits.columns) throw new MatrixLimit('algebra-degree');
  }
  const raw = isArrayNode(input) ? input.items : isMatrix(input) ? input.toArray() : input;
  if (!Array.isArray(raw)) throw new TypeError('Expected a rectangular matrix');
  if (raw.length > limits.rows) throw new MatrixLimit('algebra-degree');
  const entries = raw.map((row: unknown) => {
    const items = isArrayNode(row) ? row.items : row;
    if (!Array.isArray(items)) throw new TypeError('Expected a rectangular matrix');
    if (items.length > limits.columns) throw new MatrixLimit('algebra-degree');
    work.charge(items.length + 1);
    return items;
  });
  if (entries.some((row) => row.length !== entries[0]!.length)) throw new TypeError('Expected a rectangular matrix');
  return entries.map((row) => row.map((value: unknown) => {
    if (typeof value === 'string') work.charge(value.length);
    const node = isNode(value) ? value : typeof value === 'string' ? host.nodes.parse(value) : host.nodes.constant(value);
    node.traverse(() => work.charge(1));
    return node;
  }));
}

function exactBinding(node: MathNode, host: MatrixHost): readonly [string, ExactRational] | undefined {
  const n = unwrap(node);
  const symbol = (value: MathNode) => {
    const candidate = unwrap(value);
    return isSymbolNode(candidate) && !host.math.has(candidate.name) ? candidate.name : undefined;
  };
  const bare = symbol(n);
  if (bare) return [bare, {numerator: 0n, denominator: 1n}];
  if (!isOperatorNode(n) || n.fn !== 'subtract' || n.args.length !== 2) return;
  const [left, right] = n.args as [MathNode, MathNode];
  const a = symbol(left);
  const b = symbol(right);
  const x = a ? exactRationalValue(right) : null;
  const y = b ? exactRationalValue(left) : null;
  if (a && x) return [a, x];
  if (b && y) return [b, y];
}

export function matrixSpecializations(assumptions: AssumptionSet | undefined, host: MatrixHost) {
  const bindings = new Map<string, ExactRational>();
  let residualEqualities = false;
  let residualAssumptions = false;
  for (const {predicate, truth} of assumptions?.entries() ?? []) {
    if (predicate.kind !== 'property' || !(predicate.property === 'zero' && truth === 'proven' ||
        predicate.property === 'nonzero' && truth === 'disproven')) { residualAssumptions = true; continue; }
    const binding = exactBinding(predicate.expression, host);
    if (!binding) { residualEqualities = true; residualAssumptions = true; continue; }
    const [name, value] = binding;
    const existing = bindings.get(name);
    if (existing !== undefined && compareRationals(existing, value) !== 0) throw new TypeError(`Inconsistent exact bindings for ${name}`);
    bindings.set(name, value);
  }
  return {bindings, residualEqualities, residualAssumptions};
}

type Operation = 'determinant' | 'inverse' | 'rref' | 'rank' | 'nullspace';

export function runMatrixOperation(
  operation: Operation, input: MatrixInput, options: MatrixOptions, deps: MatrixDependencies,
  policy: {readonly work?: PolynomialWork; readonly allowGenericPivots?: boolean} = {}
): MatrixResult | RrefResult | RankResult {
  const host = deps.symbolic;
  const limits = matrixLimits(options);
  const assumptions = resolveAssumptions(options.assumptions, host);
  try {
    const work = policy.work ?? new PolynomialWork(limits.work);
    const inputRows = matrixRows(input, host, limits, work);
    const width = inputRows[0]?.length ?? 0;
    const height = inputRows.length;
    if (options.domain === 'complex') throw new MatrixDecline('complex-domain');
    if ((operation === 'inverse' || operation === 'determinant') && width !== height) throw new MatrixDecline('non-square');
    const {bindings, residualEqualities} = matrixSpecializations(assumptions, host);
    const variables = [...new Set(inputRows.flatMap((row) => row.flatMap((node) =>
      discoverFreeSymbols(node, (name) => host.math.has(name) || bindings.has(name)))))].sort();
    if (variables.length > limits.variables) throw new MatrixLimit('algebra-variables');
    const field = new ExactField(variables, bindings, limits.degree, work, host.nodes);
    const a = inputRows.map((row) => row.map((node) => field.read(node)));
    const {rows, scales} = clearRows(a, field);
    const conditions = new Map<string, Condition>();
    const assumed: Condition[] = [];
    const excluded: ExcludedCase[] = [];
    const branchGuards: Condition[] = [];
    const askOptions = {domain: 'real', mode: 'strict', ...(assumptions ? {assumptions} : {})};
    const query = (p: Poly) => {
      field.work.charge(1);
      if (!p.size) return 'disproven';
      if (totalDegree(p) === 0) return 'proven';
      return host.ask(host.predicates.nonzero(field.emitPolynomial(p)), askOptions).truth;
    };
    const canBeGeneric = (p: Poly, c: Condition) => p.size > 0 && !residualEqualities && policy.allowGenericPivots !== false &&
      isGenericCondition(c, {symbolic: {algebra: host.algebra}} as never);
    const zeroCase = (c: Condition) => {
      const zero = condition('zero', c.expression);
      const specialization = isSymbolNode(c.expression) ? host.nodes.operator('==', 'equal', [c.expression, host.nodes.constant(0)]) : undefined;
      return Object.freeze({
        conditions: Object.freeze([...branchGuards, zero]),
        ...(specialization ? {specialization} : {})
      });
    };
    const addGuard = (p: Poly, branch: boolean) => {
      const normalized = primitiveMultivariate(p, field.work);
      const key = polyKey(normalized);
      const c = condition('nonzero', field.emitPolynomial(normalized));
      if (conditions.has(key)) return;
      conditions.set(key, c);
      if (options.conditions !== 'all' && canBeGeneric(p, c)) assumed.push(c);
      if (branch) {
        if (options.conditions === 'all') excluded.push(zeroCase(c));
        branchGuards.push(c);
      }
    };
    for (const guard of field.guards.values()) {
      const result = query(guard);
      if (result === 'disproven') throw new MatrixDecline('undefined-entry');
      if (result !== 'proven') addGuard(guard, false);
    }
    const disclosure = (): Disclosure => ({
      conditions: Object.freeze([...conditions.values()].filter((c) => !assumed.includes(c))),
      ...(assumed.length ? {assumed: Object.freeze([...assumed])} : {}),
      ...(excluded.length ? {excluded: Object.freeze([...excluded])} : {})
    });
    const array = (values: readonly (readonly MathNode[])[]) => new deps.ArrayNode(values.map((row) => new deps.ArrayNode([...row])));
    const steps = (value: MathNode) => options.diagnostics ? {steps: Object.freeze([Object.freeze({
      rule: `matrix-${operation}`, before: array(inputRows), after: value
    })])} : {};
    const expression = (value: MathNode) => Object.freeze({kind: 'expression' as const, value, ...disclosure(), ...steps(value)});

    if (operation === 'determinant' || operation === 'inverse') {
      const det = determinantPolynomial(rows, field);
      const scale = scales.reduce((p, q) => field.product(p, q), field.one);
      const determinant = field.make(det, scale);
      if (operation === 'determinant') return expression(field.emit(determinant));
      const known = query(determinant.n);
      if (known === 'disproven') throw new MatrixDecline('singular');
      if (known !== 'proven') addGuard(determinant.n, true);
      const inverse = rows.map((_row, i) => rows.map((_other, j) => {
        const sub = rows.filter((_r, k) => k !== j).map((row) => row.filter((_p, k) => k !== i));
        const minor = determinantPolynomial(sub, field);
        const signed = (i + j) % 2 ? field.negative(minor) : minor;
        const value = field.make(field.product(signed, scales[j]!), det);
        // Formal equality alone does not establish definedness of the emitted inverse.
        field.quotient(det, value.d);
        return value;
      }));
      a.forEach((row, i) => inverse.forEach((_col, j) => {
        if (!field.equal(dot(row, inverse.map((r) => r[j]!), field), field.constant(i === j ? 1n : 0n))) {
          throw new Error('Inverse identity failed exact verification');
        }
      }));
      return expression(array(inverse.map((row) => row.map((entry) => field.emit(entry)))));
    }

    const transform = rows.map((_row, i) => rows.map((_column, j) => field.make(i === j ? scales[i]! : field.zero, field.one)));
    const pivotOrder = forward(rows, width, field, (matrix, start, column) => {
      let open: {row: number; p: Poly} | undefined;
      let contextualZero: Poly | undefined;
      let proven: number | undefined;
      for (let i = start; i < height; i++) {
        const p = matrix[i]![column]!;
        if (!p.size) continue;
        if (totalDegree(p) === 0) return {row: i};
        const known = query(p);
        if (known === 'proven') proven ??= i;
        else if (known === 'disproven') contextualZero ??= p;
        else open ??= {row: i, p};
      }
      if (proven !== undefined) return {row: proven};
      if (!open) return contextualZero ? {unresolved: contextualZero, contextualZero: true} : undefined;
      const c = condition('nonzero', field.emitPolynomial(open.p));
      if (!canBeGeneric(open.p, c)) return {unresolved: open.p, contextualZero: false};
      addGuard(open.p, true);
      return {row: open.row};
    }, transform);
    certifyRank(rows, pivotOrder, width, field);
    if (pivotOrder.unresolved) {
      const {unresolved, contextualZero} = pivotOrder.unresolved;
      const c = condition(contextualZero ? 'zero' : 'nonzero', field.emitPolynomial(unresolved));
      if (options.conditions === 'all') excluded.push(zeroCase(c));
      return Object.freeze({kind: 'partial', reason: 'unresolved-pivot', rankLowerBound: pivotOrder.pivots.length,
        unresolved: Object.freeze([c]), ...disclosure()});
    }

    const rref = toRref(a, pivotOrder, transform, field);
    const {pivots} = pivotOrder;
    if (operation === 'rank') return Object.freeze({kind: 'value', value: pivots.length, ...disclosure(), ...steps(host.nodes.constant(pivots.length))});
    const result = operation === 'rref' ? rref : nullBasis(a, rref, pivots, width, field);
    const value = expression(array(result.map((row) => row.map((entry) => field.emit(entry)))));
    return operation === 'rref' ? Object.freeze({...value, pivots: Object.freeze([...pivots])}) : value;
  } catch (error) {
    if (error instanceof MatrixDecline) return Object.freeze({kind: 'unsupported', reason: error.reason});
    if (error instanceof MatrixLimit) return Object.freeze({kind: 'limit', limit: error.limit});
    if (error instanceof PolynomialWorkExceeded) return Object.freeze({kind: 'limit', limit: 'polynomial-work'});
    throw error;
  }
}

function make<T extends MatrixResult | RrefResult | RankResult>(operation: Operation) {
  return customFactory(operation, ['symbolic', 'ArrayNode'], (dependencies) =>
    (input: MatrixInput, options: MatrixOptions = {}): T => runMatrixOperation(operation, input, options, dependencies as unknown as MatrixDependencies) as T);
}

export const createDeterminant = /* @__PURE__ */ withHelp(make<MatrixResult>('determinant'), determinantDoc);
export const createInverse = /* @__PURE__ */ withHelp(make<MatrixResult>('inverse'), inverseDoc);
export const createRref = /* @__PURE__ */ withHelp(make<RrefResult>('rref'), rrefDoc);
export const createRank = /* @__PURE__ */ withHelp(make<RankResult>('rank'), rankDoc);
export const createNullspace = /* @__PURE__ */ withHelp(make<MatrixResult>('nullspace'), nullspaceDoc);
