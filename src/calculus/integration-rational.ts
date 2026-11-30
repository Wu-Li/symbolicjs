import {isOperatorNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {ExactField, MatrixDecline, MatrixLimit} from '../algebra/exact-field.js';
import type {Poly} from '../algebra/exact-field.js';
import {polynomialFromTerms, sortedTerms} from '../algebra/multivariate.js';
import {partialFractionTerms} from '../algebra/partial-fractions.js';
import {exactRationalValue, normalizeRational} from '../core/exact-rational.js';
import type {IntegrationContext} from './integrate.js';
import {Decline, unwrapIntegralNode} from './integrate.js';

export function rationalPrimitive(source: MathNode, c: IntegrationContext): MathNode | undefined {
  const variables = [c.target, ...c.symbols(source).filter((v) => v !== c.target && !c.bindings.has(v))];
  if (variables.length > 8) return;
  const field = new ExactField(variables, c.bindings, 128, c.work, c.host.nodes);
  const number = (n: number | bigint) => c.rational({numerator: BigInt(n), denominator: 1n});
  const zero = (n: MathNode) => exactRationalValue(c.reduce(n))?.numerator === 0n;
  const power = (p: MathNode, k: number) => c.pow(p, number(k));
  const integralPower = (base: MathNode, k: number): MathNode => {
    if (k === 1) {
      if (!c.trusted('log', 'abs')) throw new Decline('no-rule');
      const {predicates} = c.host;
      const positive = c.truth(predicates.positive(base)) === 'proven';
      const negative = !positive && c.truth(predicates.negative(base)) === 'proven';
      return c.call('log', positive ? base : negative ? c.neg(base) : c.call('abs', base));
    }
    return c.div(power(base, 1 - k), number(1 - k));
  };

  const fraction = (p: MathNode, q: MathNode, d: readonly MathNode[], k: number): MathNode | undefined => {
    const [constant, linear, leading] = d;
    if (!linear) return;
    if (d.length === 2) {
      if (c.truth(c.host.predicates.nonzero(linear)) !== 'proven') return;
      const line = c.reduce(c.add(c.mul(linear, c.x), constant!));
      return c.mul(c.reduce(c.div(q, linear)), integralPower(line, k));
    }
    if (d.length !== 3 || c.truth(c.host.predicates.nonzero(leading!)) !== 'proven') return;

    const two = number(2);
    const twiceA = c.mul(two, leading!);
    const derivativeScale = c.reduce(c.div(p, twiceA));
    const residual = c.reduce(c.sub(q, c.mul(derivativeScale, linear)));
    const polynomial = c.reduce(c.add(c.add(c.mul(leading!, power(c.x, 2)), c.mul(linear, c.x)), constant!));
    const derivativePart = zero(derivativeScale) ? c.zero : c.mul(derivativeScale, integralPower(polynomial, k));
    if (zero(residual)) return derivativePart;

    const shift = c.reduce(c.div(linear, twiceA));
    const t = c.reduce(c.add(c.x, shift));
    const s = c.reduce(c.sub(c.div(constant!, leading!), power(shift, 2)));
    const predicates = c.host.predicates;
    let residualIntegral: MathNode;
    if (c.truth(predicates.zero(s)) === 'proven') {
      residualIntegral = integralPower(t, 2 * k);
    } else {
      const positive = c.truth(predicates.positive(s)) === 'proven';
      if (!positive && c.truth(predicates.negative(s)) !== 'proven') return;
      if (!c.trusted('sqrt', positive ? 'atan' : 'log', 'abs')) return;
      const r = c.call('sqrt', positive ? s : c.reduce(c.neg(s)));
      residualIntegral = positive ? c.div(c.call('atan', c.div(t, r)), r) : c.div(
        c.sub(integralPower(c.sub(t, r), 1), integralPower(c.add(t, r), 1)), c.mul(two, r));
      const bottom = c.add(power(t, 2), s);
      for (let j = 2; j <= k; j++) {
        c.work.charge(1);
        const scale = c.mul(number(2 * (j - 1)), s);
        const first = c.div(t, c.mul(scale, power(bottom, j - 1)));
        residualIntegral = c.add(first, c.mul(c.div(number(2 * j - 3), scale), residualIntegral));
      }
    }
    const scale = c.reduce(c.div(residual, power(leading!, k)));
    const residualPart = c.mul(scale, residualIntegral);
    return zero(derivativePart) ? residualPart : c.add(derivativePart, residualPart);
  };

  const coefficients = (poly: Poly): MathNode[] => {
    const groups: Map<number, typeof poly> = new Map();
    for (const t of sortedTerms(poly)) {
      c.work.charge(1);
      const degree = t.exponents[0]!;
      const entries = groups.get(degree)?.values() ?? [];
      groups.set(degree, polynomialFromTerms([...entries, {...t, exponents: [0, ...t.exponents.slice(1)]}]));
    }
    const maximum = Math.max(-1, ...groups.keys());
    return Array.from({length: maximum + 1}, (_, i) => field.emitPolynomial(groups.get(i) ?? field.zero));
  };

  const splitSymbolicProduct = (): MathNode | undefined => {
    const node = unwrapIntegralNode(source);
    if (!isOperatorNode(node) || node.fn !== 'divide' || node.args.length !== 2) return;
    const denominator = unwrapIntegralNode(node.args[1]!);
    if (!isOperatorNode(denominator) || denominator.fn !== 'multiply' || denominator.args.length !== 2) return;
    const left = denominator.args[0]!;
    const right = denominator.args[1]!;
    const a = c.affine(left);
    const b = c.affine(right);
    const nonzero = (value: MathNode) => c.truth(c.host.predicates.nonzero(value)) === 'proven';
    if (!a || !b || !nonzero(a) || !nonzero(b)) return;
    const u = c.reduce(c.sub(left, c.mul(a, c.x)));
    const v = c.reduce(c.sub(right, c.mul(b, c.x)));
    const determinant = c.reduce(c.sub(c.mul(b, u), c.mul(a, v)));
    if (!nonzero(determinant) && !nonzero(c.reduce(c.neg(determinant)))) return;
    c.assumptions = (c.assumptions ?? c.host.assumptions()).with(c.host.predicates.nonzero(determinant), 'proven');
    const top = field.read(node.args[0]!);
    const denominatorCoefficients = coefficients(top.d);
    const pieces = coefficients(top.n);
    if (denominatorCoefficients.length !== 1 || pieces.length > 2) return;
    const scalar = denominatorCoefficients[0]!;
    const p = c.reduce(c.div(pieces[1] ?? c.zero, scalar));
    const q = c.reduce(c.div(pieces[0] ?? c.zero, scalar));
    const leftWeight = c.reduce(c.div(c.sub(c.mul(p, u), c.mul(a, q)), c.mul(a, determinant)));
    const rightWeight = c.reduce(c.div(c.sub(c.mul(b, q), c.mul(p, v)), c.mul(b, determinant)));
    return c.add(c.mul(leftWeight, integralPower(left, 1)), c.mul(rightWeight, integralPower(right, 1)));
  };

  try {
    const rational = field.read(source);
    const top = coefficients(rational.n);
    const bottom = coefficients(rational.d);
    if (!top.length) return c.zero;
    if (variables.length > 1) {
      if (bottom.length === 1) {
        const terms = top.map((coefficient, i) =>
          c.mul(c.reduce(c.div(coefficient, bottom[0]!)), c.power(number(i))));
        return terms.reduce((a, b) => c.add(a, b));
      }
      const split = splitSymbolicProduct();
      if (split) return split;
      if (bottom.length === 2 && top.length === 1 || bottom.length === 3 && top.length <= 2) {
        return fraction(top[1] ?? c.zero, top[0] ?? c.zero, bottom, 1);
      }
      return;
    }
    const topCoefficients = top.map((coefficient) => exactRationalValue(coefficient)!);
    const bottomCoefficients = bottom.map((coefficient) => exactRationalValue(coefficient)!.numerator);
    const decomposition = partialFractionTerms(topCoefficients, bottomCoefficients, {work: c.work});
    if (decomposition.kind === 'limit') throw new MatrixLimit(decomposition.limit);
    const parts: MathNode[] = [];
    for (const [i, coefficient] of decomposition.quotient.entries()) {
      if (!coefficient.numerator) continue;
      parts.push(c.mul(c.rational(normalizeRational(coefficient.numerator, coefficient.denominator * BigInt(i + 1))!), power(c.x, i + 1)));
    }
    for (const {numerator, factor, power: order} of decomposition.terms) {
      if (factor.length > 3) throw new Decline('rootsum');
      const result = fraction(numerator[1] ? c.rational(numerator[1]) : c.zero,
        c.rational(numerator[0] ?? {numerator: 0n, denominator: 1n}), factor.map(number), order);
      if (!result) return;
      parts.push(result);
    }
    return parts.length ? parts.reduce((a, b) => c.add(a, b)) : c.zero;
  } catch (error) {
    if (error instanceof MatrixDecline) return;
    throw error;
  }
}
