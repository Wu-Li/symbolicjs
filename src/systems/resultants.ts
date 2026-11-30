import type {MathNode} from 'mathjs';
import {ExactField, MatrixDecline, MatrixLimit, polyKey} from '../algebra/exact-field.js';
import type {Poly} from '../algebra/exact-field.js';
import {determinantPolynomial} from '../algebra/matrix-elimination.js';
import {matrixLimits, matrixSpecializations} from '../algebra/matrix.js';
import type {MatrixOptions} from '../algebra/matrix.js';
import {polynomialFromTerms, primitiveMultivariate} from '../algebra/multivariate.js';
import type {MultivariateTerm} from '../algebra/multivariate.js';
import {gcd, PolynomialWorkExceeded} from '../algebra/univariate.js';
import {discoverFreeSymbols} from '../core/free-symbols.js';
import {resolveAssumptions} from '../core/refine.js';
import type {EqualityNode} from '../types.js';
import type {VerificationResult} from '../solve-types.js';
import type {SystemDependencies, SystemResult, SystemSolution} from './linear.js';
import {denseUnivariate, rationalRootCandidates} from './real-roots.js';
import type {SystemSearch} from './search.js';

const proof: VerificationResult = Object.freeze({status: 'proven', evidence: Object.freeze({method: 'symbolic'})});
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const degree = (p: Poly) => Math.max(...[...p.values()].map((term) => term.exponents[0] ?? 0));

function coefficients(polynomial: Poly): Poly[] {
  const buckets: MultivariateTerm[][] = Array.from({length: degree(polynomial) + 1}, () => []);
  for (const t of polynomial.values()) buckets[t.exponents[0]!]!.push({...t, exponents: [0, t.exponents[1]!]});
  return buckets.map((bucket) => polynomialFromTerms(bucket)).reverse();
}

/** The entries are coefficients in the first variable, with the second retained. */
export function sylvesterResultant(p: Poly, q: Poly, field: ExactField, maximumSize: number): Poly {
  if (!p.size || !q.size) return field.zero;
  const m = degree(p);
  const n = degree(q);
  const dimension = m + n;
  if (dimension > maximumSize) throw new MatrixLimit('algebra-degree');
  field.work.charge(p.size + q.size + dimension * dimension);
  const pc = coefficients(p);
  const qc = coefficients(q);
  const matrix = Array.from({length: dimension}, (_row, i) => {
    const input = i < n ? pc : qc;
    const start = i < n ? i : i - n;
    return Array.from({length: dimension}, (_column, j) => input[j - start] ?? field.zero);
  });
  return determinantPolynomial(matrix, field);
}

function orient(polys: readonly Poly[], guards: readonly Poly[], swap: boolean, field: ExactField) {
  const convert = (p: Poly) => {
    field.work.charge(p.size + 1);
    const terms = [...p.values()].map((t) => swap ? {...t, exponents: [t.exponents[1]!, t.exponents[0]!]} : t);
    return primitiveMultivariate(polynomialFromTerms(terms), field.work);
  };
  const rows = polys.map(convert).map((p) => ({p, key: polyKey(p)})).sort((a, b) => compare(a.key, b.key));
  const converted = guards.map(convert).map(polyKey).sort();
  return {rows: rows.map(({p}) => p), signature: JSON.stringify([rows.map(({key}) => key), converted]),
    dimension: rows.reduce((sum, {p}) => sum + degree(p), 0)};
}

export function solveResultant(
  input: readonly (EqualityNode | string)[], targets: readonly string[], options: MatrixOptions,
  deps: SystemDependencies, search: SystemSearch
): SystemResult | undefined {
  if (input.length !== 2 || targets.length !== 2) return;
  const {work} = search;
  const {symbolic: host} = deps;
  const limits = matrixLimits(options);
  const assumptions = resolveAssumptions(options.assumptions, host);
  const {bindings} = matrixSpecializations(assumptions, host);
  const makeField = (variables: readonly string[], fixed = bindings) =>
    new ExactField(variables, fixed, limits.degree, work, host.nodes);
  const variables = [...targets].sort();
  const targetSet = new Set(variables);
  const unknown = (node: MathNode) =>
    discoverFreeSymbols(node, (n) => host.math.has(n) || bindings.has(n)).some((n) => !targetSet.has(n));
  try {
    const equations = input.map((entry) => {
      if (typeof entry === 'string') work.charge(entry.length);
      const equation = typeof entry === 'string' ? deps.parseEquation(entry) : entry;
      equation.lhs.traverse(() => work.charge(1));
      equation.rhs.traverse(() => work.charge(1));
      return equation;
    });
    if (equations.some((eq) => unknown(eq.lhs) || unknown(eq.rhs))) return;
    const f = makeField(variables);
    const rows = equations.map((row) => f.minus(f.read(row.lhs), f.read(row.rhs)).n);
    if (rows.some((p) => !p.size)) return;
    const guards = [...f.guards.values()];
    const direct = orient(rows, guards, false, f);
    const swapped = orient(rows, guards, true, f);
    if (!direct.dimension && !swapped.dimension) return;
    let swap = !direct.dimension || swapped.dimension !== 0 && (
      swapped.dimension < direct.dimension || swapped.dimension === direct.dimension && swapped.signature < direct.signature);
    const determinant = (orientation: typeof direct) =>
      sylvesterResultant(orientation.rows[0]!, orientation.rows[1]!, f, Math.min(limits.rows, limits.columns));
    let res = determinant(swap ? swapped : direct);
    const alternate = swap ? direct : swapped;
    if (!res.size && alternate.dimension > 0) {
      swap = !swap;
      res = determinant(alternate);
    }
    const eliminated = variables[swap ? 1 : 0]!;
    const retained = variables[swap ? 0 : 1]!;
    if (!res.size) return Object.freeze({kind: 'unsupported', reason: 'zero-resultant'});
    const univariate = denseUnivariate(res, 1, work);
    if (!univariate) throw new Error('Resultant still contains the eliminated variable');
    const outer = rationalRootCandidates(univariate, work);
    let unresolved = outer.unrepresented;
    const solved = new Map<string, SystemSolution>();

    for (const value of outer.values) {
      search.branch();
      const fixed = new Map([...bindings, [retained, value] as const]);
      const fiber = makeField([eliminated], fixed);
      let polynomials;
      try {
        polynomials = equations.map((eq) => fiber.minus(fiber.read(eq.lhs), fiber.read(eq.rhs)).n);
      } catch (error) {
        // With the retained value fixed, a zero original divisor invalidates only this fiber.
        if (error instanceof MatrixDecline && error.reason === 'undefined-entry') continue;
        throw error;
      }
      const nonzero = polynomials.filter((p) => p.size > 0);
      if (!nonzero.length) { unresolved = true; continue; }
      const reduced = nonzero.map((p) => denseUnivariate(p, 0, work)!).reduce((a, b) => gcd(a, b, work));
      const inner = rationalRootCandidates(reduced, work);
      unresolved ||= inner.unrepresented;
      for (const candidate of inner.values) {
        search.candidate();
        const assigned = new Map(fixed).set(eliminated, candidate);
        const verifier = makeField([], assigned);
        try {
          if (!equations.every((eq) => verifier.equal(verifier.read(eq.lhs), verifier.read(eq.rhs)))) continue;
        } catch (error) {
          if (error instanceof MatrixDecline && error.reason === 'undefined-entry') continue;
          throw error;
        }
        const values = Object.freeze(Object.fromEntries(targets.map((name) => {
          const q = assigned.get(name)!;
          return [name, verifier.emit(verifier.make(verifier.integer(q.numerator), verifier.integer(q.denominator)))];
        })));
        const key = targets.map((name) => {
          const q = assigned.get(name)!;
          return `${q.numerator}/${q.denominator}`;
        }).join('|');
        solved.set(key, Object.freeze({values, conditions: Object.freeze([]), verification: proof}));
      }
    }

    const solutions = Object.freeze([...solved.entries()].sort(([a], [b]) => compare(a, b)).map(([, value]) => value));
    const base = {targets: Object.freeze([...targets]), ...(options.diagnostics ? {
      steps: Object.freeze([Object.freeze({rule: 'sylvester-resultant', detail: `eliminated ${eliminated}`})])
    } : {})};
    if (unresolved) return Object.freeze({kind: 'partial', reason: 'unresolved-branch', solutions, conditions: Object.freeze([]), ...base});
    return solutions.length ? Object.freeze({kind: 'finite', solutions, ...base}) :
      Object.freeze({kind: 'contradiction', conditions: Object.freeze([]), ...base});
  } catch (error) {
    if (error instanceof MatrixDecline) return error.reason === 'undefined-entry' ?
      Object.freeze({kind: 'unsupported', reason: 'undefined-equation'}) : undefined;
    if (error instanceof MatrixLimit) return Object.freeze({kind: 'limit', limit: error.limit});
    if (error instanceof PolynomialWorkExceeded) return Object.freeze({kind: 'limit', limit: 'polynomial-work'});
    throw error;
  }
}
