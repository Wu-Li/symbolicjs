import {isFunctionNode, isOperatorNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {MatrixLimit} from '../algebra/exact-field.js';
import {exactRationalValue, normalizeRational} from '../core/exact-rational.js';
import {continuousOnKnownDomain} from '../real-analysis/evidence.js';
import {LimitContext} from '../real-analysis/limits.js';
import {isInfinity, isRational, rationalEndpoint} from '../sets/endpoint.js';
import type {RealSetEndpoint} from '../sets/endpoint.js';
import {fromNormalizedPieces} from '../sets/real-set.js';
import type {RealSet} from '../sets/real-set.js';
import type {Condition} from '../solve-types.js';
import {DefiniteFailure} from './definite-integral.js';
import type {Bound, DefiniteContext, DefiniteIntegralResult} from './definite-integral.js';
import {IntegrationContext, integrateWith, unwrapIntegralNode} from './integrate.js';

const zeroEndpoint = rationalEndpoint({numerator: 0n, denominator: 1n});

function boundAt(endpoint: RealSetEndpoint, c: DefiniteContext): Bound {
  if (isRational(endpoint)) return {endpoint, node: c.rational(endpoint.value)};
  throw new DefiniteFailure('unproved-antiderivative');
}

function openSpan(a: RealSetEndpoint, b: RealSetEndpoint): RealSet {
  return fromNormalizedPieces([{lo: a, hi: b, loClosed: false, hiClosed: false}]);
}

function squareRootPrimitive(source: MathNode, lo: RealSetEndpoint, hi: RealSetEndpoint, c: DefiniteContext): MathNode | undefined {
  if (!c.trusted('sqrt')) return;
  const divide = unwrapIntegralNode(source);
  if (!isOperatorNode(divide) || divide.fn !== 'divide' || divide.args.length !== 2) return;
  const numerator = exactRationalValue(divide.args[0]!);
  if (numerator?.numerator !== 1n || numerator.denominator !== 1n) return;
  const root = unwrapIntegralNode(divide.args[1]!);
  if (!isFunctionNode(root) || !isSymbolNode(root.fn) || root.fn.name !== 'sqrt' || root.args.length !== 1) return;
  const positive = c.endpointOrder(lo, zeroEndpoint) >= 0;
  const negative = c.endpointOrder(hi, zeroEndpoint) <= 0;
  if (!positive && !negative) return;
  const bare = (n: MathNode) => {
    const open = unwrapIntegralNode(n);
    return isSymbolNode(open) && open.name === c.target;
  };
  const arg = unwrapIntegralNode(root.args[0]!);
  const absolute = isFunctionNode(arg) && isSymbolNode(arg.fn) && arg.fn.name === 'abs' &&
    arg.args.length === 1 && bare(arg.args[0]!) && c.trusted('abs');
  const minus = isOperatorNode(arg) && arg.fn === 'unaryMinus' && arg.args.length === 1 && bare(arg.args[0]!);
  if (!absolute && !(positive ? bare(arg) : minus)) return;

  // The strict sign follows from the ordered open piece, including at a zero boundary.
  const local = new IntegrationContext(c.target, c.scopeOptions(), c.host, c.counter);
  local.require({kind: positive ? 'positive' : 'negative', expression: c.x});
  const signed = positive ? c.x : c.neg(c.x);
  const sqrt = c.call('sqrt', signed);
  const specialized = c.div(c.one, sqrt);
  const value = c.mul(c.host.nodes.constant(positive ? 2 : -2), sqrt);
  local.domain(specialized);
  if (local.verify(specialized, value).status !== 'proven') return;
  const within = openSpan(lo, hi);
  for (const condition of local.conditions.values()) {
    if (!c.absent(within, c.guard(condition), 'unproved-antiderivative').isEmpty()) return;
  }
  return value;
}

function anchor(lo: RealSetEndpoint, hi: RealSetEndpoint, c: DefiniteContext): void {
  // Pick a fixed rational interior point and certify its strict membership.
  const left = isInfinity(lo) ? undefined : isRational(lo) ? lo.value : lo.enclosure().hi;
  const right = isInfinity(hi) ? undefined : isRational(hi) ? hi.value : hi.enclosure().lo;
  const p = left && right
    ? normalizeRational(left.numerator * right.denominator + right.numerator * left.denominator, 2n * left.denominator * right.denominator)
    : left ? normalizeRational(left.numerator + left.denominator, left.denominator)
      : right ? normalizeRational(right.numerator - right.denominator, right.denominator) : zeroEndpoint.value;
  if (!p) throw new DefiniteFailure('unproved-antiderivative');
  const point = rationalEndpoint(p);
  if (c.endpointOrder(lo, point) !== -1 || c.endpointOrder(point, hi) !== -1) throw new DefiniteFailure('unproved-antiderivative');
}

export function ordinaryImproper(expression: MathNode, left: Bound, right: Bound, reversed: boolean, c: DefiniteContext): DefiniteIntegralResult {
  const lo = left.endpoint;
  const hi = right.endpoint;
  if (!lo || !hi) throw new DefiniteFailure('unproved-domain');
  const span = openSpan(lo, hi);
  const sourceDomain = c.realDomain(expression, 'unproved-domain');
  if (!continuousOnKnownDomain(expression, c.host, c.counter)) throw new DefiniteFailure('unproved-domain');
  const cuts: Bound[] = [left, right];
  const collect = (gap: RealSet, reason: 'outside-domain' | 'unproved-antiderivative') => {
    for (const part of gap.pieces) {
      c.work.charge(1);
      if (c.endpointOrder(part.lo, part.hi) < 0) throw new DefiniteFailure(reason);
      if (!cuts.some((bound) => c.endpointOrder(bound.endpoint!, part.lo) === 0)) cuts.push(boundAt(part.lo, c));
    }
  };
  collect(c.absent(span, sourceDomain, 'unproved-domain'), 'outside-domain');

  const original = c.snapshot();
  const originalCuts = cuts.length;
  const primitive = integrateWith(c.host)(expression, c.target, c.scopeOptions(), c.counter);
  if (primitive.kind === 'limit') throw new MatrixLimit(primitive.limit);
  let global: MathNode | undefined;
  if (primitive.kind === 'expression' && primitive.verification.status === 'proven') {
    const parameter = (condition: Condition) => !c.symbols(condition.expression).includes(c.target);
    try {
      c.scope({...primitive, conditions: primitive.conditions.filter(parameter), assumed: (primitive.assumed ?? []).filter(parameter)});
      if (!continuousOnKnownDomain(primitive.value, c.host, c.counter)) throw new DefiniteFailure('unproved-antiderivative');
      for (const condition of [...primitive.conditions, ...(primitive.assumed ?? [])].filter((condition) => !parameter(condition))) {
        collect(c.absent(span, c.guard(condition), 'unproved-antiderivative'), 'unproved-antiderivative');
      }
      const candidateDomain = c.realDomain(primitive.value, 'unproved-antiderivative');
      collect(c.absent(span, candidateDomain, 'unproved-antiderivative'), 'unproved-antiderivative');
      global = primitive.value;
    } catch (error) {
      if (!(error instanceof DefiniteFailure)) throw error;
      c.restore(original);
      cuts.length = originalCuts;
    }
  }

  cuts.sort((a, b) => c.endpointOrder(a.endpoint!, b.endpoint!));
  const pieces = cuts.slice(1).map((end, i) => {
    c.work.charge(1);
    const start = cuts[i]!;
    const value = global ?? squareRootPrimitive(expression, start.endpoint!, end.endpoint!, c);
    if (!value) throw new DefiniteFailure('unproved-antiderivative');
    anchor(start.endpoint!, end.endpoint!, c);
    return {start, end, value};
  });

  let sum = c.zero;
  const signs: (-1 | 1)[] = [];
  let oscillation = false;
  let undecided = false;
  for (const {start, end, value} of pieces) {
    const inward = (bound: Bound, direction: 'left' | 'right') => {
      const ctx = new LimitContext(c.host, c.target, bound.node, c.scopeOptions(), c.counter.maximum, c.counter);
      const endpoint = bound.endpoint!;
      const result = ctx.side(value, direction, isInfinity(endpoint) ? endpoint.sign : undefined);
      if (result.kind === 'limit') throw new MatrixLimit(result.limit);
      if (result.kind === 'value') {
        c.scope(result);
        return result.value;
      }
      if (result.kind === 'infinite') {
        c.scope(result);
        signs.push((result.sign * (direction === 'right' ? -1 : 1) * (reversed ? -1 : 1)) as -1 | 1);
      } else if (result.kind === 'does-not-exist' && result.reason === 'oscillatory') {
        c.scope(result);
        oscillation = true;
      } else undecided = true;
    };
    const a = inward(start, 'right');
    const b = inward(end, 'left');
    if (a && b) sum = c.add(sum, c.sub(b, a));
  }
  if (oscillation) return Object.freeze({kind: 'divergent', reason: 'oscillation', ...c.disclose()});
  if (signs.length) {
    const sign = signs[0]!;
    return Object.freeze({kind: 'divergent', reason: 'infinite', ...c.disclose(),
      ...(!undecided && signs.every((next) => next === sign) ? {sign} : {})});
  }
  if (undecided) throw new DefiniteFailure('unproved-convergence');
  return c.exact(c.reduce(reversed ? c.neg(sum) : sum));
}
