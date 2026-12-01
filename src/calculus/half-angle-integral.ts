import {isFunctionNode, isOperatorNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {MatrixLimit} from '../algebra/exact-field.js';
import {PolynomialWorkExceeded} from '../algebra/univariate.js';
import {compareRationals, exactRationalValue, normalizeRational} from '../core/exact-rational.js';
import type {ExactRational} from '../core/exact-rational.js';
import {DEFAULT_FUNCTION_FACETS} from '../core/function-facets.js';
import {freshSymbolName} from '../core/substitution.js';
import {constantEndpointWithWork} from '../inequalities/constant-endpoint.js';
import type {ConstantEndpoint} from '../inequalities/constant-endpoint.js';
import {LimitContext} from '../real-analysis/limits.js';
import {rationalEndpoint} from '../sets/endpoint.js';
import type {DefiniteContext, DefiniteIntegralResult, IntegralBound} from './definite-integral.js';
import {IntegrationContext, unwrapIntegralNode} from './integrate.js';

const unit = {numerator: 1n, denominator: 1n};
const neg = (q: ExactRational): ExactRational => ({...q, numerator: -q.numerator});
const absolute = (n: bigint): bigint => n < 0n ? -n : n;
const floor = (n: bigint, d: bigint): bigint => n / d - (n < 0n && n % d !== 0n ? 1n : 0n);
type Angle = {readonly kind: 'rational' | 'multiple'; readonly value: ExactRational};

function checked(n: bigint, d: bigint): ExactRational {
  const q = normalizeRational(n, d);
  if (!q) throw new MatrixLimit('algebra-degree');
  return q;
}

function meter(c: DefiniteContext, ...items: readonly bigint[]): void {
  c.work.charge(1 + items.reduce((sum, n) => sum + Math.ceil(absolute(n).toString(2).length / 32), 0));
}

function readAngle(input: IntegralBound, c: DefiniteContext): Angle | undefined {
  if (typeof input === 'string') c.work.charge(input.length);
  const {nodes} = c.host;
  const node = typeof input === 'string' ? nodes.parse(input) : typeof input === 'number' ? nodes.constant(input) : input;
  if (!node?.isNode) return;
  node.traverse(() => c.work.charge(1));
  const q = exactRationalValue(node);
  if (q) return {kind: 'rational', value: q};
  const multiple = (expression: MathNode): ExactRational | undefined => {
    c.work.charge(1);
    const n = unwrapIntegralNode(expression);
    if (isSymbolNode(n) && n.name === 'pi') return unit;
    if (!isOperatorNode(n)) return;
    if (n.args.length === 1 && (n.fn === 'unaryPlus' || n.fn === 'unaryMinus')) {
      const value = multiple(n.args[0]!);
      return value && n.fn === 'unaryMinus' ? neg(value) : value;
    }
    if (n.args.length !== 2) return;
    const [a, b] = n.args as [MathNode, MathNode];
    const right = exactRationalValue(b);
    if (n.fn === 'divide' && right?.numerator) {
      const left = multiple(a);
      if (!left) return;
      meter(c, left.numerator, left.denominator, right.numerator, right.denominator);
      return checked(left.numerator * right.denominator, left.denominator * right.numerator);
    }
    if (n.fn !== 'multiply') return;
    const number = right ?? exactRationalValue(a);
    const other = number && multiple(right ? a : b);
    if (!number || !other) return;
    meter(c, number.numerator, number.denominator, other.numerator, other.denominator);
    return checked(number.numerator * other.numerator, number.denominator * other.denominator);
  };
  const value = multiple(node);
  return value ? {kind: 'multiple', value} : undefined;
}

export function halfAngleBranch(angle: Angle, direction: 'left' | 'right', pi: ConstantEndpoint,
  c: DefiniteContext): {readonly index: bigint; readonly cut: boolean} {
  const {numerator, denominator} = angle.value;
  meter(c, numerator, denominator);
  if (angle.kind === 'multiple') {
    const n = numerator + denominator;
    const d = 2n * denominator;
    const cut = n % d === 0n;
    return {index: floor(n, d) - (cut && direction === 'left' ? 1n : 0n), cut};
  }

  const at = (p: ExactRational): bigint => {
    const divisor = denominator * p.numerator;
    meter(c, numerator, denominator, p.numerator, p.denominator);
    return floor(numerator * p.denominator + divisor, 2n * divisor);
  };
  let interval = pi.enclosure();
  for (let bits = 16; bits <= 4096; bits *= 2) {
    const lo = at(interval.lo);
    const hi = at(interval.hi);
    if (lo === hi) return {index: lo, cut: false};
    const next = pi.enclose({numerator: 1n, denominator: 1n << BigInt(bits)}, c.counter);
    if (!next) {
      if (c.counter.used > c.counter.maximum) throw new PolynomialWorkExceeded();
      throw new MatrixLimit('algebra-degree');
    }
    interval = next;
  }
  throw new MatrixLimit('algebra-degree');
}

export function halfAngleIntegral(source: MathNode, lower: IntegralBound, upper: IntegralBound,
  c: DefiniteContext): DefiniteIntegralResult | undefined {
  const n = unwrapIntegralNode(source);
  if (!isOperatorNode(n) || n.fn !== 'divide' || n.args.length !== 2) return;
  n.traverse(() => c.work.charge(1));
  const numerator = exactRationalValue(n.args[0]!);
  if (!numerator) return;
  const denominator = unwrapIntegralNode(n.args[1]!);
  if (!isOperatorNode(denominator) || denominator.args.length !== 2 || !['add', 'subtract'].includes(denominator.fn)) return;
  const [first, second] = denominator.args as [MathNode, MathNode];
  const firstNumber = exactRationalValue(first);
  const constant = firstNumber ?? exactRationalValue(second);
  if (!constant) return;

  const cosine = (expression: MathNode): boolean => {
    const node = unwrapIntegralNode(expression);
    if (!isFunctionNode(node) || !isSymbolNode(node.fn) || node.fn.name !== 'cos' || node.args.length !== 1) return false;
    const argument = unwrapIntegralNode(node.args[0]!);
    return isSymbolNode(argument) && argument.name === c.target;
  };
  const weight = (expression: MathNode): ExactRational | undefined => {
    const node = unwrapIntegralNode(expression);
    if (cosine(node)) return unit;
    if (!isOperatorNode(node)) return;
    if (node.fn === 'unaryMinus' && node.args.length === 1 && cosine(node.args[0]!)) return neg(unit);
    if (node.fn !== 'multiply' || node.args.length !== 2) return;
    const [a, b] = node.args as [MathNode, MathNode];
    return cosine(a) ? exactRationalValue(b) ?? undefined : cosine(b) ? exactRationalValue(a) ?? undefined : undefined;
  };
  const factor = weight(firstNumber ? second : first);
  if (!factor) return;
  const subtract = denominator.fn === 'subtract';
  const a = subtract && !firstNumber ? neg(constant) : constant;
  const b = subtract && firstNumber ? neg(factor) : factor;
  meter(c, a.numerator, a.denominator, b.numerator, b.denominator);
  if (compareRationals(a, {...b, numerator: absolute(b.numerator)}) <= 0 || !c.trusted('cos', 'sin', 'tan', 'atan', 'sqrt')) return;

  const limit = new LimitContext(c.host, c.target, c.zero, c.scopeOptions(), c.counter.maximum, c.counter);
  if (!limit.coefficients.standardConstant('pi')) return;
  const atan = c.host.registry.getFunction('atan')!;
  const standard = DEFAULT_FUNCTION_FACETS.atan!;
  if (atan.continuity !== standard.continuity || atan.monotonicity !== standard.monotonicity ||
      JSON.stringify(atan.range) !== JSON.stringify(standard.range)) return;
  const firstBound = readAngle(lower, c);
  const secondBound = readAngle(upper, c);
  if (!firstBound || !secondBound) return;
  const pi = constantEndpointWithWork('pi', undefined, c.counter) as ConstantEndpoint;
  const compare = (left: Angle, right: Angle): -1 | 0 | 1 => {
    const x = left.value;
    const y = right.value;
    meter(c, x.numerator, x.denominator, y.numerator, y.denominator);
    if (left.kind === right.kind) return compareRationals(x, y);
    if (left.kind === 'multiple') return -compare(right, left) as -1 | 0 | 1;
    if (!y.numerator) return compareRationals(x, {numerator: 0n, denominator: 1n});
    const ratio = checked(x.numerator * y.denominator, x.denominator * y.numerator);
    const result = c.endpointOrder(rationalEndpoint(ratio), pi);
    return y.numerator > 0n ? result : -result as -1 | 0 | 1;
  };
  const order = compare(firstBound, secondBound);
  if (!order) return c.exact(c.zero);
  const [left, right] = order < 0 ? [firstBound, secondBound] : [secondBound, firstBound];
  const lowerBranch = halfAngleBranch(left, 'right', pi, c);
  const upperBranch = halfAngleBranch(right, 'left', pi, c);
  const {nodes} = c.host;
  const piNode = nodes.symbol('pi');
  const two = nodes.constant(2);
  const aNode = c.rational(a);
  const bNode = c.rational(b);
  const w = c.reduce(c.sub(aNode, bNode));
  const d = c.reduce(c.sub(c.pow(aNode, two), c.pow(bNode, two)));
  const root = c.call('sqrt', d);
  const used = new Set([c.target, ...(c.assumptions?.entries() ?? []).flatMap((entry) => c.symbols(entry.predicate.expression))]);
  let variable = freshSymbolName(used, '__symbolicjs_half_angle');
  while (c.host.math.has(variable)) {
    c.work.charge(1);
    used.add(variable);
    variable = freshSymbolName(used, '__symbolicjs_half_angle');
  }
  const local = new IntegrationContext(variable, c.scopeOptions(), c.host, c.counter);
  const transformed = c.div(two, c.add(c.reduce(c.add(aNode, bNode)), c.mul(w, c.pow(local.x, two))));
  const atom = (t: MathNode) => c.call('atan', c.div(c.mul(w, t), root));
  const primitive = c.div(c.mul(two, atom(local.x)), root);
  local.domain(transformed);
  if (local.verify(transformed, primitive).status !== 'proven' || local.conditions.size) return;

  const at = (angle: Angle, branch: ReturnType<typeof halfAngleBranch>, lower: boolean): MathNode => {
    if (branch.cut) return c.div(lower ? c.neg(piNode) : piNode, two);
    const shifts = 2n * branch.index;
    const multiple = (q: ExactRational) => q.numerator ? c.mul(c.rational(q), piNode) : c.zero;
    const shifted = angle.kind === 'multiple' ? multiple(checked(angle.value.numerator - shifts * angle.value.denominator, angle.value.denominator)) :
      shifts ? c.sub(c.rational(angle.value), multiple({numerator: shifts, denominator: 1n})) : c.rational(angle.value);
    if (exactRationalValue(shifted)?.numerator === 0n) return c.zero;
    return atom(c.call('tan', c.div(shifted, two)));
  };
  const lowerValue = at(left, lowerBranch, true);
  const upperValue = at(right, upperBranch, false);
  const jumps = upperBranch.index - lowerBranch.index;
  let angle = c.sub(upperValue, lowerValue);
  if (jumps) angle = c.add(angle, c.mul(c.rational({numerator: jumps, denominator: 1n}), piNode));
  const scale = c.rational(checked(2n * numerator.numerator * BigInt(-order), numerator.denominator));
  return c.exact(c.div(c.mul(scale, angle), root));
}
