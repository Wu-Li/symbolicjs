import {withHelp} from '../help/documentation.js';
import {solveSystemDoc} from '../help/catalog.js';
import {isArrayNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {ExactField, MatrixDecline, MatrixLimit, polyKey} from '../algebra/exact-field.js';
import type {Poly} from '../algebra/exact-field.js';
import {dot} from '../algebra/matrix-elimination.js';
import {matrixLimits, matrixSpecializations, runMatrixOperation} from '../algebra/matrix.js';
import type {MatrixDependencies, MatrixLimits, MatrixOptions, MatrixPartial} from '../algebra/matrix.js';
import {polynomialFromTerms} from '../algebra/multivariate.js';
import type {MultivariateTerm} from '../algebra/multivariate.js';
import {PolynomialWork, PolynomialWorkExceeded} from '../algebra/univariate.js';
import {discoverFreeSymbols} from '../core/free-symbols.js';
import {resolveAssumptions} from '../core/refine.js';
import {structuralKey} from '../core/structural-key.js';
import {substituteSymbols} from '../core/substitution.js';
import type {ExpressionLimitKind} from '../core/expression-result.js';
import {customFactory} from '../custom-factory.js';
import {solveTriangular} from './triangular.js';
import {solveResultant} from './resultants.js';
import {SystemSearch} from './search.js';
import {isEqualityNode} from '../equality-node.js';
import {isGenericCondition} from '../solve/conditions.js';
import type {Condition, ExcludedCase, VerificationResult} from '../solve-types.js';
import type {EqualityNode} from '../types.js';

export interface SystemLimits extends MatrixLimits {
  readonly branches?: number;
  readonly candidates?: number;
}
export interface SystemOptions extends Omit<MatrixOptions, 'limits'> {
  readonly limits?: SystemLimits;
}
export interface ContinuousParameter {
  readonly name: string;
  readonly domain: 'real';
}
export interface SystemSolution {
  readonly values: Readonly<Record<string, MathNode>>;
  readonly conditions: readonly Condition[];
  readonly verification: VerificationResult;
}
export interface SystemFamily extends SystemSolution {
  readonly parameters: readonly ContinuousParameter[];
}
export interface SystemStep {
  readonly rule: string;
  readonly detail: string;
}
interface TargetResult {
  readonly targets: readonly string[];
  readonly assumed?: readonly Condition[];
  readonly excluded?: readonly ExcludedCase[];
  readonly steps?: readonly SystemStep[];
}
export type SystemResult =
  | (TargetResult & {readonly kind: 'finite'; readonly solutions: readonly SystemSolution[]})
  | (TargetResult & {readonly kind: 'parametric'; readonly families: readonly SystemFamily[]})
  | (TargetResult & {readonly kind: 'identity' | 'contradiction'; readonly conditions: readonly Condition[]})
  | (TargetResult & {
    readonly kind: 'partial';
    readonly solutions: readonly SystemSolution[];
    readonly families?: readonly SystemFamily[];
    readonly reason: 'unresolved-pivot' | 'verification-inconclusive' | 'unresolved-branch';
    readonly unresolved?: readonly Condition[];
    readonly conditions: readonly Condition[];
  })
  | {readonly kind: 'unsupported'; readonly reason: 'nonlinear-system' | 'target-domain' | 'undefined-equation' | 'unsupported-equation' | 'complex-domain' | 'positive-dimensional' | 'zero-resultant'}
  | {readonly kind: 'limit'; readonly limit: ExpressionLimitKind};

export interface SystemDependencies extends MatrixDependencies {
  readonly parseEquation: (source: string) => EqualityNode;
}

const condition = (kind: Condition['kind'], expression: MathNode): Condition => Object.freeze({kind, expression});
const key = (c: Condition): string => `${c.kind}|${structuralKey(c.expression)}`;
const unique = (conditions: readonly Condition[]) => Object.freeze([...new Map(conditions.map((c) => [key(c), c]))]
  .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([_key, value]) => value));
const unsupported = (reason: Extract<SystemResult, {kind: 'unsupported'}>['reason']): SystemResult =>
  Object.freeze({kind: 'unsupported', reason});
const proven: VerificationResult = Object.freeze({status: 'proven', evidence: Object.freeze({method: 'symbolic'})});
const noSolutions: readonly SystemSolution[] = Object.freeze([]);
const containsTarget = (p: Poly, targetCount: number) =>
  [...p.values()].some((t) => t.exponents.slice(0, targetCount).some((e) => e !== 0));

function readRows(equations: readonly EqualityNode[], count: number, field: ExactField): Poly[][] | SystemResult {
  const rows: Poly[][] = [];
  for (const equation of equations) {
    const f = field.minus(field.read(equation.lhs), field.read(equation.rhs));
    if (containsTarget(f.d, count) || [...field.guards.values()].some((p) => containsTarget(p, count))) {
      return unsupported('target-domain');
    }
    const buckets: MultivariateTerm[][] = Array.from({length: count + 1}, () => []);
    for (const term of f.n.values()) {
      field.work.charge(term.exponents.length + 1);
      const degree = term.exponents.slice(0, count).reduce((a, b) => a + b, 0);
      if (degree > 1) return unsupported('nonlinear-system');
      const col = degree === 0 ? count : term.exponents.indexOf(1);
      const exponents = term.exponents.map((e, i) => i < count ? 0 : e);
      buckets[col]!.push({exponents, coefficient: degree === 0 ? -term.coefficient : term.coefficient});
    }
    rows.push(buckets.map((bucket) => polynomialFromTerms(bucket)));
  }
  return rows.map((row) => ({row, key: JSON.stringify(row.map(polyKey))}))
    .sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
    .map(({row}) => row);
}

function arrayRows(node: MathNode): MathNode[][] {
  if (!isArrayNode(node)) throw new Error('Matrix result has no ArrayNode');
  return node.items.map((row) => {
    if (!isArrayNode(row)) throw new Error('Matrix result has no row ArrayNode');
    return [...row.items];
  });
}

function run(
  equations: readonly (EqualityNode | string)[], targets: readonly string[], options: MatrixOptions,
  deps: SystemDependencies, work: PolynomialWork
): SystemResult {
  const host = deps.symbolic;
  const limits = matrixLimits(options);
  if (!Array.isArray(equations) || !equations.length) throw new TypeError('Expected at least one equation');
  if (!Array.isArray(targets) || !targets.length) throw new TypeError('Expected at least one target');
  if (targets.some((name) => typeof name !== 'string' || !name.trim() || host.math.has(name)) ||
      new Set(targets).size !== targets.length) throw new TypeError('Targets must be distinct free symbols');
  if (options.domain === 'complex') return unsupported('complex-domain');
  const callerTargets = Object.freeze([...targets]);
  const ordered = [...targets].sort();
  const count = ordered.length;
  const targetSet = new Set(ordered);
  const has = (name: string) => host.math.has(name);
  const free = (node: MathNode) => discoverFreeSymbols(node, has);
  const assumptions = resolveAssumptions(options.assumptions, host);
  if (assumptions?.entries().some((entry) => free(entry.predicate.expression).some((name) => targetSet.has(name)))) {
    throw new TypeError('System assumptions may only mention parameters');
  }
  const {bindings, residualAssumptions} = matrixSpecializations(assumptions, host);
  const askOptions = {domain: 'real', mode: 'strict', ...(assumptions ? {assumptions} : {})};
  try {
    if (equations.length > limits.rows || count > limits.columns) return Object.freeze({kind: 'limit', limit: 'algebra-degree'});
    const parsed = equations.map((entry) => {
      if (typeof entry === 'string') work.charge(entry.length);
      const equation = typeof entry === 'string' ? deps.parseEquation(entry) : entry;
      if (!isEqualityNode(equation)) throw new TypeError('Expected an EqualityNode or equation string');
      equation.lhs.traverse(() => work.charge(1));
      equation.rhs.traverse(() => work.charge(1));
      return equation;
    });
    const used = new Set(parsed.flatMap((equation) => [...free(equation.lhs), ...free(equation.rhs)]));
    const names = [...used].filter((name) => !targetSet.has(name) && !bindings.has(name)).sort();
    if (names.length > limits.variables) return Object.freeze({kind: 'limit', limit: 'algebra-variables'});
    const f = new ExactField([...ordered, ...names], bindings, limits.degree, work, host.nodes);
    const rows = readRows(parsed, count, f);
    if (!Array.isArray(rows)) return rows;
    const inputConditions: Condition[] = [];
    for (const p of f.guards.values()) {
      const expr = f.emitPolynomial(p);
      const judgment = host.ask(host.predicates.nonzero(expr), askOptions).truth;
      if (judgment === 'disproven') return unsupported('undefined-equation');
      if (judgment !== 'proven') inputConditions.push(condition('nonzero', expr));
    }
    const matrixOptions = {...options, conditions: 'all' as const, diagnostics: false, limits: {...options.limits, columns: Math.min(Number.MAX_SAFE_INTEGER, limits.columns + 1)}};
    const policy = {work, allowGenericPivots: !residualAssumptions};
    const metadata = (matrixConditions: readonly Condition[], excluded?: readonly ExcludedCase[], rule = 'linear-rref') => {
      const all = unique([...inputConditions, ...matrixConditions]);
      const assumed = options.conditions !== 'all' && !residualAssumptions ? all.filter((c) =>
        isGenericCondition(c, {symbolic: {algebra: host.algebra}} as never)) : [];
      const cases = excluded?.map((c) => Object.freeze({...c, conditions: unique([...inputConditions, ...c.conditions])}));
      return {
        targets: callerTargets, conditions: Object.freeze(all.filter((c) => !assumed.includes(c))),
        ...(assumed.length ? {assumed: Object.freeze(assumed)} : {}),
        ...(options.conditions === 'all' && cases?.length ? {excluded: Object.freeze(cases)} : {}),
        ...(options.diagnostics ? {steps: Object.freeze([Object.freeze({rule, detail: `${parsed.length} equations in ${count} targets`})])} : {})
      };
    };
    const partial = (matrix: MatrixPartial): SystemResult => Object.freeze({
      kind: 'partial', reason: 'unresolved-pivot', solutions: noSolutions, unresolved: matrix.unresolved,
      ...metadata(matrix.conditions, matrix.excluded)
    });
    const verify = (assignments: ReadonlyMap<string, MathNode>, field: ExactField): boolean => {
      // The field witness restricts the real branch before replay. Row pivots or
      // the determinant account for denominators introduced by the solution.
      return parsed.every((equation) => {
        work.charge(1);
        return field.equal(field.read(substituteSymbols(equation.lhs, assignments)),
          field.read(substituteSymbols(equation.rhs, assignments)));
      });
    };
    const valuesFor = (assignments: ReadonlyMap<string, MathNode>) =>
      Object.freeze(Object.fromEntries(callerTargets.map((name) => [name, assignments.get(name)!])));
    const solutionField = (extra: readonly string[] = []) => new ExactField([...names, ...extra], bindings, limits.degree, work, host.nodes);

    if (rows.every((row) => row.every((entry) => !entry.size))) {
      return Object.freeze({kind: 'identity', ...metadata([], undefined, 'linear-identity')});
    }
    const augmented = rows.map((row) => row.map((entry) => f.emitPolynomial(entry)));
    if (rows.length === count) {
      const coefficients = augmented.map((row) => row.slice(0, count));
      const inv = runMatrixOperation('inverse', coefficients, matrixOptions, deps, policy);
      if (inv.kind === 'limit') return inv;
      if (inv.kind === 'partial') return partial(inv);
      if (inv.kind === 'expression') {
        const a = solutionField();
        const rhs = augmented.map((row) => a.read(row[count]!));
        const values = arrayRows(inv.value).map((row) => a.emit(dot(row.map((entry) => a.read(entry)), rhs, a)));
        const assignments = new Map(ordered.map((name, i) => [name, values[i]!]));
        const meta = metadata(inv.conditions, inv.excluded, 'linear-determinant');
        if (!verify(assignments, a)) return Object.freeze({
          kind: 'partial', reason: 'verification-inconclusive', solutions: noSolutions, ...meta
        });
        const entry = Object.freeze({values: valuesFor(assignments), conditions: meta.conditions, verification: proven});
        if (residualAssumptions && inv.excluded?.length) {
          return Object.freeze({kind: 'partial', reason: 'unresolved-pivot', solutions: Object.freeze([entry]),
            unresolved: unique(inv.excluded.flatMap((c) => c.conditions)), ...meta});
        }
        const {conditions: _conditions, ...disclosure} = meta;
        return Object.freeze({kind: 'finite', solutions: Object.freeze([entry]), ...disclosure});
      }
      if (inv.kind !== 'unsupported' || inv.reason !== 'singular') return unsupported('unsupported-equation');
    }

    const reduced = runMatrixOperation('rref', augmented, matrixOptions, deps, policy);
    if (reduced.kind === 'limit') return reduced;
    if (reduced.kind === 'partial') return partial(reduced);
    if (reduced.kind !== 'expression' || !('pivots' in reduced)) return unsupported('unsupported-equation');
    const pivots = reduced.pivots as readonly number[];
    const meta = metadata(reduced.conditions, reduced.excluded);
    if (pivots.includes(count)) return Object.freeze({kind: 'contradiction', ...meta});

    const freeColumns = ordered.map((_target, i) => i).filter((i) => !pivots.includes(i));
    let index = 0;
    const assumptionNames = assumptions?.entries().flatMap((entry) => free(entry.predicate.expression)) ?? [];
    const taken = new Set([...used, ...targetSet, ...assumptionNames]);
    const parameters = freeColumns.map((): ContinuousParameter => {
      let name: string;
      do { work.charge(1); name = `_t${index++}`; } while (taken.has(name) || has(name));
      taken.add(name);
      return Object.freeze({name, domain: 'real'});
    });
    const field = solutionField(parameters.map((p) => p.name));
    const parameterNodes = parameters.map((p) => host.nodes.symbol(p.name));
    const values = new Map<string, MathNode>();
    freeColumns.forEach((column, i) => values.set(ordered[column]!, parameterNodes[i]!));
    const entries = arrayRows(reduced.value);
    pivots.forEach((column, i) => {
      const row = entries[i]!;
      const freePart = dot(freeColumns.map((j) => field.read(row[j]!)), parameterNodes.map((n) => field.read(n)), field);
      values.set(ordered[column]!, field.emit(field.minus(field.read(row[count]!), freePart)));
    });
    if (!verify(values, field)) return Object.freeze({kind: 'partial', reason: 'verification-inconclusive', solutions: noSolutions, ...meta});
    const result = Object.freeze({values: valuesFor(values), conditions: meta.conditions, verification: proven});
    const {conditions: _conditions, ...disclosure} = meta;
    if (!parameters.length) return Object.freeze({kind: 'finite', solutions: Object.freeze([result]), ...disclosure});
    const family = Object.freeze({...result, parameters: Object.freeze(parameters)});
    return Object.freeze({kind: 'parametric', families: Object.freeze([family]), ...disclosure});
  } catch (error) {
    if (error instanceof MatrixDecline) return unsupported(error.reason === 'undefined-entry' ? 'undefined-equation' : 'unsupported-equation');
    if (error instanceof MatrixLimit) return Object.freeze({kind: 'limit', limit: error.limit});
    if (error instanceof PolynomialWorkExceeded) return Object.freeze({kind: 'limit', limit: 'polynomial-work'});
    throw error;
  }
}

export const createSolveSystem = /* @__PURE__ */ withHelp(customFactory('solveSystem', ['symbolic', 'parseEquation', 'ArrayNode'], (dependencies) =>
  (equations: readonly (EqualityNode | string)[], targets: readonly string[], options: SystemOptions = {}): SystemResult => {
    const {branches = 64, candidates = 64, ...matrix} = options.limits ?? {};
    if (![branches, candidates].every((value) => Number.isSafeInteger(value) && value >= 0)) {
      throw new RangeError('Branch and candidate limits must be nonnegative safe integers');
    }
    const remaining: MatrixOptions = {...options, limits: matrix};
    const work = new PolynomialWork(matrixLimits(remaining).work);
    const deps = dependencies as unknown as SystemDependencies;
    const linear = run(equations, targets, remaining, deps, work);
    if (linear.kind !== 'unsupported' || linear.reason === 'complex-domain' || linear.reason === 'undefined-equation') return linear;
    const search = new SystemSearch(work, branches, candidates);
    const triangular = solveTriangular(equations, targets, remaining, deps, search);
    if (triangular && triangular.kind !== 'partial') return triangular;
    const resultant = solveResultant(equations, targets, remaining, deps, search);
    if (resultant && (resultant.kind === 'finite' || resultant.kind === 'contradiction' || resultant.kind === 'limit')) return resultant;
    return triangular ?? resultant ?? linear;
  }), solveSystemDoc);
