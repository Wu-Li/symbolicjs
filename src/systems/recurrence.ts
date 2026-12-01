import {withHelp} from '../help/documentation.js';
import {solveRecurrenceDoc} from '../help/catalog.js';
import {isArrayNode, isFunctionNode, isNode, isOperatorNode, isParenthesisNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {ExactField, MatrixDecline, MatrixLimit} from '../algebra/exact-field.js';
import {factorRational} from '../algebra/factor-rational.js';
import {matrixLimits, runMatrixOperation} from '../algebra/matrix.js';
import type {MatrixEntry, MatrixOptions} from '../algebra/matrix.js';
import {
  addRational, equalRational, multiply, power, scaleRational, trim, PolynomialWork, PolynomialWorkExceeded
} from '../algebra/univariate.js';
import type {IntegerPolynomial, RationalPolynomial} from '../algebra/univariate.js';
import {DEFAULT_DOMAIN_FACETS} from '../core/domain-facets.js';
import {DEFAULT_CIRCULAR_SEMANTICS} from '../core/registry.js';
import type {FunctionSemantics} from '../core/registry.js';
import {discoverFreeSymbols} from '../core/free-symbols.js';
import {compareRationals, exactIntegerSource, exactRationalValue, normalizeRational} from '../core/exact-rational.js';
import type {ExactRational} from '../core/exact-rational.js';
import type {ExpressionLimitKind} from '../core/expression-result.js';
import {customFactory} from '../custom-factory.js';
import {isEqualityNode} from '../equality-node.js';
import type {Condition, VerificationResult} from '../solve-types.js';
import type {EqualityNode} from '../types.js';
import type {ContinuousParameter, SystemDependencies, SystemStep} from './linear.js';

export interface RecurrenceOptions extends Omit<MatrixOptions, 'assumptions'> {
  readonly initial?: Readonly<Record<number, MatrixEntry>>;
}
export type RecurrenceResult =
  | {
    readonly kind: 'closed-form';
    readonly value: MathNode;
    readonly index: {readonly name: string; readonly domain: 'integer'; readonly from: number};
    readonly parameters: readonly ContinuousParameter[];
    readonly conditions: readonly Condition[];
    readonly verification: VerificationResult;
    readonly steps?: readonly SystemStep[];
  }
  | {readonly kind: 'unsupported'; readonly reason: 'complex-domain' | 'recurrence-shape' | 'forcing' |
      'zero-root-transient' | 'characteristic-roots' | 'initial-verification'}
  | {readonly kind: 'limit'; readonly limit: ExpressionLimitKind};

type Q = ExactRational;
const q0: Q = {numerator: 0n, denominator: 1n};
const q1: Q = {numerator: 1n, denominator: 1n};
const integer = (numerator: bigint): Q => ({numerator, denominator: 1n});
const equal = (a: Q, b: Q) => compareRationals(a, b) === 0;
const negate = (a: Q): Q => ({numerator: -a.numerator, denominator: a.denominator});
const open = (n: MathNode): MathNode => isParenthesisNode(n) ? open(n.content) : n;
const verified: VerificationResult = Object.freeze({status: 'proven', evidence: Object.freeze({method: 'construction'})});
const unsupported = (reason: Extract<RecurrenceResult, {kind: 'unsupported'}>['reason']): RecurrenceResult =>
  Object.freeze({kind: 'unsupported', reason});

class RecurrenceDecline extends Error {
  constructor(readonly reason: Extract<RecurrenceResult, {kind: 'unsupported'}>['reason']) { super(reason); }
}

function readInitial(initial: RecurrenceOptions['initial'], order: number) {
  if (initial === undefined) return {from: 0, entries: undefined};
  if (!initial || typeof initial !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(initial))) {
    throw new TypeError('Initial values must be a plain record');
  }
  const keys = Reflect.ownKeys(initial).map((key) => {
    if (typeof key !== 'string' || key.length > 17 || !/^(0|-?[1-9]\d*)$/.test(key) || !Number.isSafeInteger(Number(key))) {
      throw new TypeError('Initial keys must be canonical safe integers');
    }
    return BigInt(key);
  }).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  if (keys.length !== order || keys.some((key, i) => key !== keys[0]! + BigInt(i))) {
    throw new TypeError('Initial values must cover exactly order consecutive indices');
  }
  return {from: Number(keys[0]!), entries: keys.map((key) => initial[Number(key)]!)};
}

function run(
  input: EqualityNode | string, sequence: string, index: string, options: RecurrenceOptions, deps: SystemDependencies
): RecurrenceResult {
  const host = deps.symbolic;
  const {nodes} = host;
  const limits = matrixLimits(options);
  const has = (name: string) => host.math.has(name);
  const validName = (name: unknown): name is string => typeof name === 'string' && !!name.trim() && !has(name);
  if (!validName(sequence) || !validName(index) || sequence === index) throw new TypeError('Expected distinct free sequence and index names');
  if (options.domain === 'complex') return unsupported('complex-domain');

  const work = new PolynomialWork(limits.work);
  const checked = (n: bigint, d = 1n) => {
    work.charge(Math.ceil((n.toString(2).length + d.toString(2).length) / 64));
    const q = normalizeRational(n, d);
    if (!q) throw new MatrixLimit('algebra-degree');
    return q;
  };
  const plus = (a: Q, b: Q) => checked(a.numerator * b.denominator + b.numerator * a.denominator, a.denominator * b.denominator);
  const minus = (a: Q, b: Q) => plus(a, negate(b));
  const times = (a: Q, b: Q) => checked(a.numerator * b.numerator, a.denominator * b.denominator);
  const over = (a: Q, b: Q) => checked(a.numerator * b.denominator, a.denominator * b.numerator);
  const raised = (root: Q, exponent: bigint): Q => {
    let base = exponent < 0n ? checked(root.denominator, root.numerator) : root;
    let value = q1;
    for (let k = exponent < 0n ? -exponent : exponent; k > 0n; k >>= 1n) {
      if (k & 1n) value = times(value, base);
      if (k > 1n) base = times(base, base);
    }
    return value;
  };
  const qNode = (q: Q) => {
    work.charge(1);
    const n = nodes.parse(exactIntegerSource(q.numerator));
    return q.denominator === 1n ? n : nodes.operator('/', 'divide', [n, nodes.parse(exactIntegerSource(q.denominator))]);
  };
  const add = (a: MathNode, b: MathNode) => nodes.operator('+', 'add', [a, b]);
  const mul = (a: MathNode, b: MathNode) => nodes.operator('*', 'multiply', [a, b]);
  const pow = (a: MathNode, b: MathNode) => nodes.operator('^', 'pow', [a, b]);
  const sum = (terms: readonly MathNode[]) => terms.length ? terms.reduce(add) : nodes.constant(0);
  const qValue = (entry: MatrixEntry): Q | null => {
    if (typeof entry === 'string') work.charge(entry.length);
    const node = typeof entry === 'string' ? nodes.parse(entry) : isNode(entry) ? entry : nodes.constant(entry);
    node.traverse(() => work.charge(1));
    return exactRationalValue(node);
  };

  try {
    if (typeof input === 'string') work.charge(input.length);
    const equation = typeof input === 'string' ? deps.parseEquation(input) : input;
    if (!isEqualityNode(equation)) throw new TypeError('Expected an EqualityNode or equation string');
    const taken = new Set([sequence, index, ...discoverFreeSymbols(equation.lhs, has), ...discoverFreeSymbols(equation.rhs, has)]);
    const fresh = (base: string) => {
      let i = 0;
      while (taken.has(`${base}${i}`) || has(`${base}${i}`)) { work.charge(1); i++; }
      const name = `${base}${i}`;
      taken.add(name);
      return name;
    };
    const shiftField = new ExactField([index], new Map(), limits.degree, work, nodes);
    const shifts = new Map<number, string>();
    const bases = new Map<string, Q>();
    const lower = (root: MathNode) => root.transform<MathNode>((node) => {
      work.charge(1);
      if (isFunctionNode(node) && isSymbolNode(node.fn) && node.fn.name === sequence) {
        if (node.args.length !== 1) throw new RecurrenceDecline('recurrence-shape');
        shiftField.guards.clear();
        const argument = shiftField.read(node.args[0]!);
        const d = [...argument.d.values()][0]?.coefficient;
        const linear = [...argument.n.values()].find((t) => t.exponents[0] === 1)?.coefficient;
        const offset = [...argument.n.values()].find((t) => t.exponents[0] === 0)?.coefficient ?? 0n;
        if (shiftField.guards.size || !d || argument.d.size !== 1 || [...argument.d.values()][0]!.exponents[0] !== 0 ||
            linear !== d || [...argument.n.values()].some((t) => t.exponents[0]! > 1) || offset % d !== 0n || offset / d < 0n) {
          throw new RecurrenceDecline('recurrence-shape');
        }
        const k = offset / d;
        if (k > BigInt(Math.min(limits.rows, limits.columns, limits.degree, 256))) throw new MatrixLimit('algebra-degree');
        const shift = Number(k);
        let name = shifts.get(shift);
        if (!name) { name = fresh('_rec'); shifts.set(shift, name); }
        return nodes.symbol(name);
      }
      if (isOperatorNode(node) && node.fn === 'pow' && node.args.length === 2) {
        const exponent = open(node.args[1]!);
        if (isSymbolNode(exponent) && exponent.name === index) {
          const base = exactRationalValue(node.args[0]!);
          if (!base || base.numerator === 0n) throw new RecurrenceDecline('forcing');
          if (equal(base, q1)) return nodes.constant(1);
          const existing = [...bases].find(([, value]) => equal(base, value));
          const name = existing?.[0] ?? fresh('_power');
          bases.set(name, base);
          return nodes.symbol(name);
        }
      }
      return node;
    });
    const lhs = lower(equation.lhs);
    const rhs = lower(equation.rhs);
    const offsets = [...shifts.keys()].sort((a, b) => a - b);
    if (!offsets.length) return unsupported('recurrence-shape');
    const basisAtoms = [...bases.keys()];
    const f = new ExactField([index, ...offsets.map((k) => shifts.get(k)!), ...basisAtoms], new Map(), limits.degree, work, nodes);
    const residual = f.minus(f.read(lhs), f.read(rhs));
    if (f.guards.size) return unsupported('recurrence-shape');
    const coefficients: bigint[] = Array<bigint>(offsets.at(-1)! + 1).fill(0n);
    const force = new Map<string | undefined, bigint[]>();
    for (const term of residual.n.values()) {
      work.charge(term.exponents.length + 1);
      const nDegree = term.exponents[0]!;
      const slot = term.exponents.slice(1, offsets.length + 1);
      const rootPower = term.exponents.slice(offsets.length + 1);
      const degree = slot.reduce((a, b) => a + b, 0);
      if (degree > 0) {
        if (degree !== 1 || nDegree !== 0 || rootPower.some((x) => x > 0)) return unsupported('recurrence-shape');
        coefficients[offsets[slot.indexOf(1)]!] = term.coefficient;
      } else {
        if (rootPower.reduce((a, b) => a + b, 0) > 1) return unsupported('forcing');
        const tag = basisAtoms[rootPower.indexOf(1)];
        const polynomial = force.get(tag) ?? [];
        polynomial[nDegree] = -term.coefficient;
        force.set(tag, polynomial);
      }
    }
    const characteristic = trim(coefficients);
    const order = characteristic.length - 1;
    if (order < 1) return unsupported('recurrence-shape');
    const initial = readInitial(options.initial, order);
    const exactInitial = initial.entries?.map(qValue);
    if (exactInitial?.some((value) => value === null)) return unsupported('initial-verification');
    if (force.size > 1) return unsupported('forcing');
    const forced = [...force.entries()][0];
    const forcingBase = forced?.[0] === undefined ? q1 : bases.get(forced[0])!;
    const forcing: RationalPolynomial = forced ? Array.from(forced[1], (q) => integer(q ?? 0n)) : [];
    if (characteristic[0] === 0n) return unsupported('zero-root-transient');

    const factored = factorRational(characteristic, {work});
    if (factored.kind === 'limit') throw new MatrixLimit(factored.limit);
    const reconstructed = factored.factors.reduce((value, {factor, multiplicity}) =>
      multiply(value, power(factor, multiplicity, work), work), [factored.content] as IntegerPolynomial);
    if (reconstructed.length !== characteristic.length || reconstructed.some((c, i) => c !== characteristic[i])) {
      throw new Error('Characteristic factor product failed exact verification');
    }
    const rational = factored.factors.every(({factor}) => factor.length === 2);
    const quadratic = order === 2 && factored.factors.length === 1 && factored.factors[0]!.factor.length === 3;
    if (!rational && !quadratic) return unsupported('characteristic-roots');
    const roots = rational ? factored.factors.map(({factor, multiplicity}) => ({
      root: checked(-factor[0]!, factor[1]!), multiplicity
    })) : [];

    const solve = (rows: readonly (readonly Q[])[]): Q[] => {
      const result = runMatrixOperation('rref', rows.map((row) => row.map(qNode)), {
        conditions: 'all', limits: {...options.limits, columns: Math.min(Number.MAX_SAFE_INTEGER, limits.columns + 1)}
      }, deps, {work});
      if (result.kind === 'limit') throw new MatrixLimit(result.limit);
      if (result.kind !== 'expression' || !('pivots' in result) || !isArrayNode(result.value) ||
          (result.pivots as readonly number[]).some((p, j) => p !== j) || (result.pivots as readonly number[]).length !== rows.length) {
        throw new RecurrenceDecline('initial-verification');
      }
      return result.value.items.map((row) => {
        if (!isArrayNode(row)) throw new Error('Recurrence matrix result was not a row');
        const q = exactRationalValue(row.items.at(-1)!);
        if (!q) throw new RecurrenceDecline('initial-verification');
        return q;
      });
    };
    const t = nodes.symbol(index);
    const elapsed = initial.from ? nodes.operator('-', 'subtract', [t, nodes.constant(initial.from)]) : t;
    const evaluatePolynomial = (p: RationalPolynomial, n: bigint): Q =>
      [...p].reverse().reduce((value, coefficient) => plus(times(value, integer(n)), coefficient), q0);

    let particular: RationalPolynomial = [];
    if (forcing.length) {
      const resonance = roots.find(({root}) => equal(root, forcingBase))?.multiplicity ?? 0;
      const action = (polynomial: RationalPolynomial): RationalPolynomial => characteristic.reduce((acc, c, j) => {
        if (c === 0n) return acc;
        const shifted = polynomial.reduce((value, q, k) =>
          addRational(value, scaleRational(power([BigInt(j), 1n], k, work).map(integer), q, work), work), [] as RationalPolynomial);
        return addRational(acc, scaleRational(shifted, times(integer(c), raised(forcingBase, BigInt(j))), work), work);
      }, [] as RationalPolynomial);
      const unit = (degree: number): RationalPolynomial => [...Array<Q>(degree).fill(q0), q1];
      const columns = forcing.map((_q, i) => action(unit(resonance + i)));
      const solved = solve(forcing.map((q, i) => [...columns.map((column) => column[i] ?? q0), q]));
      particular = [...Array<Q>(resonance).fill(q0), ...solved];
      if (!equalRational(action(particular), forcing)) throw new Error('Particular polynomial failed exact verification');
    }
    const evaluateParticular = (n: bigint) => particular.length
      ? times(evaluatePolynomial(particular, n), raised(forcingBase, n)) : q0;
    const homogeneousInitial = exactInitial?.map((q, i) =>
      minus(q!, evaluateParticular(BigInt(initial.from) + BigInt(i))));
    const parameters: ContinuousParameter[] = [];
    const freeParameter = (): MathNode => {
      const name = fresh('C');
      parameters.push(Object.freeze({name, domain: 'real'}));
      return nodes.symbol(name);
    };

    let homogeneous: MathNode;
    if (rational) {
      const basis = roots.flatMap(({root, multiplicity}) =>
        Array.from({length: multiplicity}, (_x, j) => ({root, j})));
      if (basis.length !== order) throw new Error('Homogeneous basis has wrong size');
      const first = (root: Q, j: number, offset: number) =>
        times(raised(integer(BigInt(offset)), BigInt(j)), raised(root, BigInt(offset)));
      const constants = homogeneousInitial ? solve(homogeneousInitial.map((q, i) =>
        [...basis.map(({root, j}) => first(root, j, i)), q])) : undefined;
      if (constants && homogeneousInitial) {
        for (let i = 0; i < order; i++) {
          const valid = basis.reduce((acc, {root, j}, k) => plus(acc, times(constants[k]!, first(root, j, i))), q0);
          if (!equal(valid, homogeneousInitial[i]!)) return unsupported('initial-verification');
        }
      }
      homogeneous = sum(basis.flatMap(({root, j}, i) => {
        const coefficient = constants?.[i];
        if (coefficient?.numerator === 0n) return [];
        const timePower = j > 1 ? pow(elapsed, nodes.constant(j)) : j === 1 ? elapsed : nodes.constant(1);
        const mode = equal(root, q1) ? timePower : j ? mul(timePower, pow(qNode(root), elapsed)) : pow(qNode(root), elapsed);
        return [coefficient && equal(coefficient, q1) ? mode : mul(coefficient ? qNode(coefficient) : freeParameter(), mode)];
      }));
    } else {
      const [c, b, a] = characteristic as readonly [bigint, bigint, bigint];
      const discriminant = checked(b * b - 4n * a * c).numerator;
      const radical = discriminant < 0n ? -discriminant : discriminant;
      const alpha = checked(-b, 2n * a);
      const betaScale = checked(1n, 2n * (a < 0n ? -a : a));
      const registry = (host as typeof host & {registry: {getFunction(name: string): FunctionSemantics | undefined}}).registry;
      const matching = (name: string, semantic: FunctionSemantics['semantic']) => {
        const fn = registry.getFunction(name);
        return !!fn && fn.semantic === semantic && fn.minimumArguments === 1 && fn.maximumArguments === 1 &&
          fn.domain === DEFAULT_DOMAIN_FACETS[name];
      };
      if (!matching('sqrt', 'square-root')) return unsupported('characteristic-roots');
      const sqrt = (q: Q) => nodes.call('sqrt', [qNode(q)]);
      const radicalNode = sqrt(integer(radical));
      type Element = readonly [Q, Q];
      const scalar = (q: Q): Element => [q, q0];
      const addElement = (x: Element, y: Element): Element => [plus(x[0], y[0]), plus(x[1], y[1])];
      const negateElement = (x: Element): Element => [negate(x[0]), negate(x[1])];
      const timesElement = (x: Element, y: Element): Element => [
        plus(times(x[0], y[0]), times(integer(radical), times(x[1], y[1]))),
        plus(times(x[0], y[1]), times(x[1], y[0]))
      ];
      const divideElement = (x: Element, y: Element): Element => {
        const conjugate: Element = [y[0], negate(y[1])];
        const norm = timesElement(y, conjugate)[0];
        return timesElement(x, timesElement(conjugate, scalar(over(q1, norm))));
      };
      const matches = (x: Element, q: Q) => equal(x[0], q) && equal(x[1], q0);
      const emitElement = (x: Element) => {
        if (x[1].numerator === 0n) return qNode(x[0]);
        const term = equal(x[1], q1) ? radicalNode : mul(qNode(x[1]), radicalNode);
        return x[0].numerator === 0n ? term : add(qNode(x[0]), term);
      };
      const beta: Element = [q0, betaScale];
      if (discriminant > 0n) {
        const r1: Element = [alpha, betaScale];
        const r2: Element = [alpha, negate(betaScale)];
        const vanishes = (r: Element) => matches(addElement(timesElement(scalar(integer(a)), timesElement(r, r)),
          addElement(timesElement(scalar(integer(b)), r), scalar(integer(c)))), q0);
        if (!vanishes(r1) || !vanishes(r2)) throw new Error('Quadratic roots failed exact verification');
        const coefficient = (h0: Q, h1: Q) =>
          divideElement(addElement(scalar(h1), negateElement(timesElement(scalar(h0), r2))), addElement(r1, negateElement(r2)));
        let c0: MathNode;
        let c1: MathNode;
        if (homogeneousInitial) {
          const [h0, h1] = homogeneousInitial as [Q, Q];
          const x = coefficient(h0, h1);
          const y = addElement(scalar(h0), negateElement(x));
          if (!matches(addElement(x, y), h0) ||
              !matches(addElement(timesElement(x, r1), timesElement(y, r2)), h1)) return unsupported('initial-verification');
          c0 = emitElement(x);
          c1 = emitElement(y);
        } else {
          c0 = freeParameter();
          c1 = freeParameter();
        }
        homogeneous = add(mul(c0, pow(emitElement(r1), elapsed)), mul(c1, pow(emitElement(r2), elapsed)));
      } else {
        if (!matching('acos', 'inverse-circular') || !matching('sin', 'circular') || !matching('cos', 'circular') ||
            ['sin', 'cos'].some((name) => JSON.stringify(registry.getFunction(name)?.circular) !== JSON.stringify(DEFAULT_CIRCULAR_SEMANTICS[name]))) {
          return unsupported('characteristic-roots');
        }
        const alphaSquared = times(alpha, alpha);
        const betaSquared = timesElement(beta, beta)[0];
        const residualReal = plus(plus(times(integer(a), minus(alphaSquared, betaSquared)), times(integer(b), alpha)), integer(c));
        if (residualReal.numerator !== 0n || plus(times(integer(2n * a), alpha), integer(b)).numerator !== 0n) {
          throw new Error('Complex quadratic roots failed exact verification');
        }
        const rhoSquared = plus(alphaSquared, betaSquared);
        if (rhoSquared.numerator <= 0n || compareRationals(alphaSquared, rhoSquared) >= 0) {
          throw new Error('Quadratic polar basis has an invalid principal angle');
        }
        const unitRadius = equal(rhoSquared, q1);
        const rho = unitRadius ? nodes.constant(1) : sqrt(rhoSquared);
        const cosine = unitRadius || alpha.numerator === 0n ? qNode(alpha) : nodes.operator('/', 'divide', [qNode(alpha), rho]);
        const theta = nodes.call('acos', [cosine]);
        const angle = mul(elapsed, theta);
        let c0: MathNode;
        let c1: MathNode;
        if (homogeneousInitial) {
          const [h0, h1] = homogeneousInitial as [Q, Q];
          const wave = divideElement(scalar(minus(h1, times(alpha, h0))), beta);
          if (!matches(addElement(scalar(times(alpha, h0)), timesElement(wave, beta)), h1)) return unsupported('initial-verification');
          c0 = qNode(h0);
          c1 = emitElement(wave);
        } else {
          c0 = freeParameter();
          c1 = freeParameter();
        }
        const wave = add(mul(c0, nodes.call('cos', [angle])), mul(c1, nodes.call('sin', [angle])));
        homogeneous = unitRadius ? wave : mul(pow(rho, elapsed), wave);
      }
    }
    const polynomialNode = sum(particular.flatMap((q, degree) => q.numerator === 0n ? [] :
      [degree ? mul(qNode(q), degree === 1 ? t : pow(t, nodes.constant(degree))) : qNode(q)]));
    const inhomogeneous = equal(forcingBase, q1) ? polynomialNode : mul(polynomialNode, pow(qNode(forcingBase), t));
    const value = particular.length ? add(homogeneous, inhomogeneous) : homogeneous;
    return Object.freeze({kind: 'closed-form', value, index: Object.freeze({name: index, domain: 'integer', from: initial.from}),
      parameters: Object.freeze(parameters), conditions: Object.freeze([]), verification: verified,
      ...(options.diagnostics ? {steps: Object.freeze([Object.freeze({rule: 'characteristic-certificate', detail: `order ${order}`})])} : {})});
  } catch (error) {
    if (error instanceof RecurrenceDecline) return unsupported(error.reason);
    if (error instanceof MatrixDecline) return unsupported('recurrence-shape');
    if (error instanceof MatrixLimit) return Object.freeze({kind: 'limit', limit: error.limit});
    if (error instanceof PolynomialWorkExceeded) return Object.freeze({kind: 'limit', limit: 'polynomial-work'});
    throw error;
  }
}

export const createSolveRecurrence = /* @__PURE__ */ withHelp(customFactory('solveRecurrence', ['symbolic', 'parseEquation', 'ArrayNode'], (dependencies) =>
  (recurrence: EqualityNode | string, sequence: string, index: string, options: RecurrenceOptions = {}): RecurrenceResult =>
    run(recurrence, sequence, index, options, dependencies as unknown as SystemDependencies)), solveRecurrenceDoc);
