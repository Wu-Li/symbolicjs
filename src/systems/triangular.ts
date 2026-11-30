import {isFunctionNode, isParenthesisNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {ExactField, MatrixDecline, MatrixLimit, polyKey} from '../algebra/exact-field.js';
import type {Poly} from '../algebra/exact-field.js';
import {factorRational} from '../algebra/factor-rational.js';
import {matrixLimits, matrixSpecializations} from '../algebra/matrix.js';
import type {MatrixOptions} from '../algebra/matrix.js';
import {polynomialFromTerms, primitiveMultivariate, totalDegree} from '../algebra/multivariate.js';
import type {MultivariateTerm} from '../algebra/multivariate.js';
import {isolateRealRoots} from '../algebra/real-roots.js';
import {gcd, PolynomialWorkExceeded} from '../algebra/univariate.js';
import type {IntegerPolynomial, PolynomialWork} from '../algebra/univariate.js';
import {DEFAULT_DOMAIN_FACETS} from '../core/domain-facets.js';
import {DEFAULT_FUNCTION_FACETS} from '../core/function-facets.js';
import {exactIntegerSource, exactRationalValue, normalizeRational} from '../core/exact-rational.js';
import type {ExactRational} from '../core/exact-rational.js';
import {discoverFreeSymbols} from '../core/free-symbols.js';
import {inverseExp} from '../core/isolation-inverses.js';
import {resolveAssumptions} from '../core/refine.js';
import type {FunctionSemantics} from '../core/registry.js';
import {structuralKey} from '../core/structural-key.js';
import {substituteSymbols} from '../core/substitution.js';
import type {Condition, VerificationResult} from '../solve-types.js';
import type {EqualityNode} from '../types.js';
import type {SystemDependencies, SystemResult, SystemSolution} from './linear.js';

interface Pair {readonly lhs: MathNode; readonly rhs: MathNode}
interface State {
  readonly equations: readonly Pair[];
  readonly active: readonly string[];
  readonly guards: readonly Condition[];
  readonly assigned: readonly (readonly [string, MathNode])[];
}
type Equation = {readonly pair: Pair; readonly polynomial?: Poly};
type Affine = {readonly equation: Equation; readonly column: number; readonly a: Poly; readonly b: Poly; readonly priority: number};

const proof: VerificationResult = Object.freeze({status: 'proven', evidence: Object.freeze({method: 'symbolic'})});
const byKey = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const unwrap = (node: MathNode): MathNode => isParenthesisNode(node) ? unwrap(node.content) : node;
const condition = (kind: 'zero' | 'nonzero', expression: MathNode): Condition => Object.freeze({kind, expression});
const eqKey = (eq: Pair) => `${structuralKey(eq.lhs)}|${structuralKey(eq.rhs)}`;
const constant = (p: Poly): bigint | undefined => totalDegree(p) === 0 ? [...p.values()][0]?.coefficient ?? 0n : undefined;

function trusted(name: 'exp' | 'log', entry: FunctionSemantics | undefined): boolean {
  return entry?.semantic === (name === 'exp' ? 'exponential' : 'logarithm') &&
    entry.minimumArguments === 1 && entry.maximumArguments === (name === 'exp' ? 1 : 2) &&
    entry.domain === DEFAULT_DOMAIN_FACETS[name] && entry.monotonicity === DEFAULT_FUNCTION_FACETS[name]?.monotonicity;
}

function call(node: MathNode, name: string): MathNode | undefined {
  const n = unwrap(node);
  return isFunctionNode(n) && isSymbolNode(n.fn) && n.fn.name === name && n.args.length === 1 ? n.args[0] : undefined;
}

function affine(p: Poly, column: number, work: PolynomialWork): {a: Poly; b: Poly} | undefined {
  const a: MultivariateTerm[] = [];
  const b: MultivariateTerm[] = [];
  work.charge(p.size + 1);
  for (const term of p.values()) {
    const degree = term.exponents[column]!;
    if (degree > 1) return;
    if (degree === 1) a.push({...term, exponents: term.exponents.map((x, i) => i === column ? 0 : x)});
    else b.push(term);
  }
  if (a.length) return {a: polynomialFromTerms(a), b: polynomialFromTerms(b)};
}

function dense(p: Poly): IntegerPolynomial | undefined {
  if ([...p.values()].some((term) => term.exponents.slice(1).some((x) => x !== 0))) return;
  const out = Array<bigint>(totalDegree(p) + 1).fill(0n);
  for (const term of p.values()) out[term.exponents[0]!] = term.coefficient;
  return out;
}

export function solveTriangular(
  input: readonly (EqualityNode | string)[], callerTargets: readonly string[], options: MatrixOptions,
  deps: SystemDependencies, work: PolynomialWork, maximumBranches: number, maximumCandidates: number
): SystemResult | undefined {
  const host = deps.symbolic;
  const {nodes} = host;
  const registry = (host as typeof host & {registry: {getFunction(name: string): FunctionSemantics | undefined}}).registry;
  const exp = trusted('exp', registry.getFunction('exp'));
  const log = trusted('log', registry.getFunction('log'));
  const limits = matrixLimits(options);
  const assumptions = resolveAssumptions(options.assumptions, host);
  const askOptions = {domain: 'real', mode: 'strict', ...(assumptions ? {assumptions} : {})};
  const {bindings} = matrixSpecializations(assumptions, host);
  const targets = Object.freeze([...callerTargets]);
  const targetSet = new Set(targets);
  const zero = nodes.constant(0);
  const one = nodes.constant(1);
  const has = (name: string) => host.math.has(name);
  const free = (node: MathNode) => discoverFreeSymbols(node, has);
  const qNode = (q: ExactRational) => {
    const n = nodes.parse(exactIntegerSource(q.numerator));
    return q.denominator === 1n ? n : nodes.operator('/', 'divide', [n, nodes.parse(exactIntegerSource(q.denominator))]);
  };
  const apply = (pair: Pair, map: ReadonlyMap<string, MathNode>): Pair => ({
    lhs: substituteSymbols(pair.lhs, map), rhs: substituteSymbols(pair.rhs, map)
  });
  const known = (p: Poly, f: ExactField, relation: 'zero' | 'nonzero') => {
    const n = constant(p);
    if (n !== undefined) return (n === 0n) === (relation === 'zero') ? 'proven' : 'disproven';
    return host.ask(host.predicates[relation](f.emitPolynomial(p)), askOptions).truth;
  };
  const reduce = (node: MathNode): MathNode => node.transform<MathNode>((child) => {
    work.charge(1);
    const arg = exp ? call(child, 'exp') : undefined;
    if (!arg) return child;
    if (exactRationalValue(arg)?.numerator === 0n) return one;
    const inner = log ? call(arg, 'log') : undefined;
    const q = inner ? exactRationalValue(inner) : null;
    return q && q.numerator > 0n ? qNode(q) : child;
  });

  try {
    const originals = input.map((entry) => {
      if (typeof entry === 'string') work.charge(entry.length);
      return typeof entry === 'string' ? deps.parseEquation(entry) : entry;
    });
    const names = [...new Set(originals.flatMap((eq) => [...free(eq.lhs), ...free(eq.rhs)]))]
      .filter((n) => !bindings.has(n) && !targetSet.has(n)).sort();
    const field = (active: readonly string[], extra: readonly string[] = []) =>
      new ExactField([...active, ...names, ...extra], bindings, limits.degree, work, nodes);
    const solutions = new Map<string, SystemSolution>();
    let branches = 0;
    let candidates = 0;
    let unresolved = false;
    let positiveDimensional = false;
    let attempted = false;
    let undefinedInput = false;
    function emitCandidate(state: State, guards: readonly Condition[]): void {
      const assignments = new Map<string, MathNode>();
      for (const [target, value] of [...state.assigned].reverse()) {
        assignments.set(target, reduce(substituteSymbols(value, assignments)));
      }
      const f = field([]);
      const conditions = new Map<string, Condition>();
      function certify(p: Poly, relation: 'zero' | 'nonzero'): boolean {
        const truth = known(p, f, relation);
        if (truth === 'disproven') return false;
        if (truth === 'proven') return true;
        const normalized = primitiveMultivariate(p, work);
        const id = polyKey(normalized);
        if (conditions.has(id) && conditions.get(id)!.kind !== relation) return false;
        conditions.set(id, condition(relation, f.emitPolynomial(normalized)));
        return true;
      }
      try {
        for (const node of assignments.values()) {
          if (free(node).some((name) => targetSet.has(name))) { unresolved = true; return; }
          // Only the certified elementary logarithm is allowed outside the field.
          const inner = log ? call(node, 'log') : undefined;
          if (inner && (exactRationalValue(inner)?.numerator ?? 0n) > 0n) continue;
          f.read(node);
        }
        for (const guard of guards) {
          const value = f.read(reduce(substituteSymbols(guard.expression, assignments)));
          if (!certify(value.n, guard.kind === 'zero' ? 'zero' : 'nonzero')) return;
        }
        for (const input of originals) {
          const pair = apply(input, assignments);
          const value = f.minus(f.read(reduce(pair.lhs)), f.read(reduce(pair.rhs)));
          if (!certify(value.n, 'zero')) return;
        }
        for (const p of f.guards.values()) {
          if (!certify(p, 'nonzero')) return;
        }
      } catch (error) {
        if (!(error instanceof MatrixDecline)) throw error;
        if (error.reason !== 'undefined-entry') unresolved = true;
        return;
      }
      const values = Object.freeze(Object.fromEntries(targets.map((target) => {
        const node = assignments.get(target)!;
        const inner = log ? call(node, 'log') : undefined;
        return [target, inner ? node : f.emit(f.read(node))];
      })));
      const finalConditions = Object.freeze([...conditions.entries()].sort(([a], [b]) => byKey(a, b)).map(([, value]) => value));
      const id = targets.map((name) => structuralKey(values[name]!)).join('|') + finalConditions.map((c) =>
        `${c.kind}|${structuralKey(c.expression)}`).join('|');
      solutions.set(id, Object.freeze({values, conditions: finalConditions, verification: proof}));
    }

    function assign(state: State, eqs: readonly Pair[], guards: readonly Condition[], target: string, value: MathNode): void {
      work.charge(1);
      if (state.active.length === 1 && ++candidates > maximumCandidates) throw new MatrixLimit('candidates');
      const map = new Map([[target, value]]);
      visit({
        active: state.active.filter((name) => name !== target),
        equations: eqs.map((eq) => apply(eq, map)),
        guards: guards.map((g) => Object.freeze({...g, expression: substituteSymbols(g.expression, map)})),
        assigned: [...state.assigned, [target, value]]
      });
    }

    function exponential(eq: Pair, target: string): ExactRational | undefined {
      if (!exp || !log) return;
      let atom = '_u0';
      for (let i = 0; has(atom) || names.includes(atom) || targetSet.has(atom); i++) {
        work.charge(1);
        atom = `_u${i + 1}`;
      }
      let matched = false;
      const replace = (root: MathNode) => root.transform<MathNode>((child) => {
        work.charge(1);
        const argument = call(child, 'exp');
        const u = argument && unwrap(argument);
        if (!u || !isSymbolNode(u) || u.name !== target) return child;
        matched = true;
        return nodes.symbol(atom);
      });
      const left = replace(eq.lhs);
      const right = replace(eq.rhs);
      if (!matched) return;
      const f = field([], [atom]);
      try {
        const value = f.minus(f.read(left), f.read(right));
        // The accepted wrapper only has nonzero rational denominators. A zero
        // multiplier cannot erase a possibly undefined argument.
        if (f.guards.size) return;
        const coefficients = affine(value.n, names.length, work);
        if (!coefficients) return;
        const a = constant(coefficients.a);
        const b = constant(coefficients.b);
        if (a && b !== undefined) return normalizeRational(-b, a) ?? undefined;
      } catch (error) {
        if (!(error instanceof MatrixDecline)) throw error;
      }
    }

    function visit(state: State): void {
      if (++branches > maximumBranches) throw new MatrixLimit('branches');
      work.charge(1);
      const guards = [...state.guards];
      if (state.active.length === 0) { emitCandidate(state, guards); return; }
      const f = field(state.active);
      const equations: Equation[] = [];
      let contradiction = false;
      for (const pair of state.equations) {
        f.guards.clear();
        try {
          const value = f.minus(f.read(reduce(pair.lhs)), f.read(reduce(pair.rhs)));
          for (const p of f.guards.values()) guards.push(condition('nonzero', f.emitPolynomial(p)));
          if (value.n.size === 0) continue;
          const targetFree = [...value.n.values()].every((t) => t.exponents.slice(0, state.active.length).every((e) => e === 0));
          if (targetFree) {
            const truth = known(value.n, f, 'zero');
            if (truth === 'disproven') { attempted = true; contradiction = true; continue; }
            if (truth !== 'proven') guards.push(condition('zero', f.emitPolynomial(value.n)));
            continue;
          }
          equations.push({pair, polynomial: value.n});
        } catch (error) {
          if (!(error instanceof MatrixDecline)) throw error;
          if (error.reason === 'undefined-entry') {
            if (branches === 1) undefinedInput = true;
            return;
          }
          equations.push({pair});
        }
      }
      if (contradiction) return;
      let choice: Affine | undefined;
      for (const equation of equations) {
        if (!equation.polynomial) continue;
        for (let column = 0; column < state.active.length; column++) {
          const split = affine(equation.polynomial, column, work);
          if (!split) continue;
          const parametric = [...equation.polynomial.values()].some((term) =>
            term.exponents.slice(state.active.length).some((e) => e !== 0));
          const priority = (parametric ? 0 : 2) + (constant(split.a) === undefined ? 0 : 1);
          if (!choice || priority > choice.priority) choice = {equation, column, ...split, priority};
        }
      }
      if (choice) {
        attempted = true;
        const {equation, column, a, b} = choice;
        const name = state.active[column]!;
        const left = f.emitPolynomial(a);
        const remaining = equations.filter((r) => r !== equation).map((r) => r.pair);
        const truth = known(a, f, 'nonzero');
        if (truth !== 'disproven') {
          const next = truth === 'proven' ? guards : [...guards, condition('nonzero', left)];
          assign(state, remaining, next, name, f.emit(f.make(f.negative(b), a)));
        }
        if (truth !== 'proven') {
          visit({...state, equations: [...remaining, {lhs: left, rhs: zero}, {lhs: f.emitPolynomial(b), rhs: zero}], guards});
        }
        return;
      }
      if (state.active.length === 1) {
        const target = state.active[0]!;
        const polys = equations.flatMap((r) => {
          const p = r.polynomial && dense(r.polynomial);
          return p ? [p] : [];
        });
        if (polys.length) {
          attempted = true;
          const p = polys.reduce((a, b) => gcd(a, b, work));
          if (p.length < 2) return;
          const factorization = factorRational(p, {work});
          if (factorization.kind === 'limit') throw new MatrixLimit(factorization.limit);
          for (const {factor} of factorization.factors) {
            if (factor.length === 2) {
              const q = normalizeRational(-factor[0]!, factor[1]!);
              if (!q) throw new MatrixLimit('algebra-degree');
              assign(state, equations.map((r) => r.pair), guards, target, qNode(q));
            } else if (isolateRealRoots(factor, work).length) unresolved = true;
          }
          return;
        }
        for (const equation of equations) {
          const q = exponential(equation.pair, target);
          if (!q) continue;
          attempted = true;
          if (q.numerator > 0n) {
            const value = q.numerator === q.denominator ? zero : inverseExp(nodes, qNode(q));
            assign(state, equations.map((r) => r.pair), guards, target, value);
          }
          return;
        }
      }
      if (equations.length === 0) positiveDimensional = true;
      else unresolved = true;
    }

    visit({equations: originals.map((r) => ({lhs: r.lhs, rhs: r.rhs})).sort((a, b) => byKey(eqKey(a), eqKey(b))),
      active: [...targets].sort(), guards: [], assigned: []});
    if (undefinedInput) return Object.freeze({kind: 'unsupported', reason: 'undefined-equation'});
    if (!attempted) return undefined;
    const results = Object.freeze([...solutions.entries()].sort(([a], [b]) => byKey(a, b)).map(([, value]) => value));
    const base = {
      targets,
      ...(options.diagnostics ? {steps: Object.freeze([Object.freeze({rule: 'triangular-substitution', detail: `${branches} branches`})])} : {})
    };
    if (positiveDimensional && !results.length && !unresolved) return Object.freeze({kind: 'unsupported', reason: 'positive-dimensional'});
    if (unresolved || positiveDimensional) return Object.freeze({
      kind: 'partial', reason: 'unresolved-branch', solutions: results, conditions: Object.freeze([]), ...base
    });
    return results.length ? Object.freeze({kind: 'finite', solutions: results, ...base}) :
      Object.freeze({kind: 'contradiction', conditions: Object.freeze([]), ...base});
  } catch (error) {
    if (error instanceof MatrixLimit) return Object.freeze({kind: 'limit', limit: error.limit});
    if (error instanceof PolynomialWorkExceeded) return Object.freeze({kind: 'limit', limit: 'polynomial-work'});
    throw error;
  }
}
