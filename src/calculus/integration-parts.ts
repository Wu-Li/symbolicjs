import {isFunctionNode, isOperatorNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {ExactField, MatrixDecline, MatrixLimit} from '../algebra/exact-field.js';
import {sortedTerms} from '../algebra/multivariate.js';
import {exactRationalValue, normalizeRational} from '../core/exact-rational.js';
import type {ExactRational} from '../core/exact-rational.js';
import {rationalPrimitive} from './integration-rational.js';
import type {IntegrationContext} from './integrate.js';
import {unwrapIntegralNode} from './integrate.js';

const maximumOrder = 32;
const zero: ExactRational = {numerator: 0n, denominator: 1n};

function factors(node: MathNode, c: IntegrationContext): readonly MathNode[] {
  c.work.charge(1);
  const n = unwrapIntegralNode(node);
  return isOperatorNode(n) && n.fn === 'multiply' ? n.args.flatMap((child) => factors(child, c)) : [n];
}

function unary(node: MathNode): {name: string; argument: MathNode} | undefined {
  const n = unwrapIntegralNode(node);
  if (isFunctionNode(n) && isSymbolNode(n.fn) && n.args.length === 1) return {name: n.fn.name, argument: n.args[0]!};
}

const bare = (node: MathNode, c: IntegrationContext): boolean => {
  const n = unwrapIntegralNode(node);
  return isSymbolNode(n) && n.name === c.target;
};

export function partsPrimitive(source: MathNode, c: IntegrationContext): MathNode | undefined {
  const pieces = factors(source, c);
  const recognized = pieces.map(unary).flatMap((entry, i) =>
    entry && ['exp', 'sin', 'cos', 'log', 'atan', 'asin'].includes(entry.name) ? [{...entry, i}] : []);
  const [main, other] = recognized;
  if (!main || recognized.length > 2 ||
      pieces.length === 1 && main.name !== 'asin' && main.name !== 'atan') return;
  const polynomial = pieces.filter((_part, i) => !recognized.some((entry) => entry.i === i)).reduce((a, b) => c.mul(a, b), c.one);
  const field = new ExactField([c.target], c.bindings, 128, c.work, c.host.nodes);
  const integer = (n: number) => c.host.nodes.constant(n);
  const power = (node: MathNode, exponent: number) => c.pow(node, integer(exponent));
  const nonzero = (n: MathNode) => c.truth(c.host.predicates.nonzero(n)) === 'proven';
  const affine = (argument: MathNode) => {
    const slope = c.affine(argument);
    return slope && nonzero(slope) ? slope : undefined;
  };

  try {
    const poly = field.read(polynomial);
    const [d] = sortedTerms(poly.d);
    if (!d || d.exponents[0] !== 0) return;
    const terms = sortedTerms(poly.n);
    const degree = terms[0]?.exponents[0] ?? 0;
    if (degree > maximumOrder) throw new MatrixLimit('algebra-degree');
    const coefficients: ExactRational[] = new Array<ExactRational>(degree + 1).fill(zero);
    for (const {exponents, coefficient} of terms) coefficients[exponents[0]!] = normalizeRational(coefficient, d.coefficient)!;
    const emit = (row: readonly ExactRational[]) => row.reduce((sum, q, i) =>
      q.numerator ? c.add(sum, c.mul(c.rational(q), power(c.x, i))) : sum, c.zero);

    if (other) {
      const exponential = [main, other].find((entry) => entry.name === 'exp');
      const circular = [main, other].find((entry) => entry.name === 'sin' || entry.name === 'cos');
      if (degree || !exponential || !circular || !c.trusted('exp', 'sin', 'cos')) return;
      const a = affine(exponential.argument);
      const b = affine(circular.argument);
      if (!a || !b) return;
      const norm = c.reduce(c.add(power(a, 2), power(b, 2)));
      if (!nonzero(norm)) return;
      const sin = c.call('sin', circular.argument);
      const cos = c.call('cos', circular.argument);
      const trig = circular.name === 'sin' ? c.sub(c.mul(a, sin), c.mul(b, cos)) : c.add(c.mul(a, cos), c.mul(b, sin));
      return c.div(c.mul(c.rational(coefficients[0]!), c.mul(c.call('exp', exponential.argument), trig)), norm);
    }

    const {name, argument} = main;
    if (name === 'exp' || name === 'sin' || name === 'cos') {
      if (!c.trusted(name, ...(name === 'exp' ? [] : ['sin', 'cos']))) return;
      const slope = affine(argument);
      if (!slope) return;
      let row = coefficients;
      let next = name;
      let sign = 1;
      let sum = c.zero;
      for (let i = 0; i <= degree; i++) {
        c.work.charge(1);
        if (next === 'sin') { next = 'cos'; sign *= -1; }
        else if (next === 'cos') next = 'sin';
        const coefficient = c.div(c.mul(integer(sign), emit(row)), power(slope, i + 1));
        sum = c.add(sum, c.mul(coefficient, c.call(next, argument)));
        row = row.slice(1).map((q, j) => normalizeRational(q.numerator * BigInt(j + 1), q.denominator)!);
        sign *= -1;
      }
      return sum;
    }

    if (!bare(argument, c) || !c.trusted(name)) return;
    const integrated = [zero, ...coefficients.map((q, i) => normalizeRational(q.numerator, q.denominator * BigInt(i + 1))!)];
    const v = emit(integrated);
    const f = c.call(name, argument);
    let residual: MathNode | undefined;
    if (name === 'asin') {
      if (!c.trusted('sqrt')) return;
      const radicand = c.sub(c.one, power(c.x, 2));
      c.require({kind: 'positive', expression: radicand});
      const root = c.call('sqrt', radicand);
      const moments = [f, c.neg(root)];
      for (let i = 2; i < integrated.length; i++) {
        c.work.charge(1);
        moments.push(c.div(c.sub(c.mul(integer(i - 1), moments[i - 2]!), c.mul(power(c.x, i - 1), root)), integer(i)));
      }
      residual = integrated.reduce((sum, q, i) =>
        q.numerator ? c.add(sum, c.mul(c.rational(q), moments[i]!)) : sum, c.zero);
    } else {
      const derivative = c.derivative(f);
      if (derivative) residual = rationalPrimitive(c.mul(v, derivative), c);
    }
    return residual ? c.sub(c.mul(v, f), residual) : undefined;
  } catch (error) {
    if (error instanceof MatrixDecline) return;
    throw error;
  }
}

export function trigonometricPrimitive(source: MathNode, c: IntegrationContext): MathNode | undefined {
  const powers = {sin: 0, cos: 0, tan: 0, sec: 0};
  const encountered = new Set<string>();
  const expression = unwrapIntegralNode(source);
  const single = unary(expression);
  if (single && single.name !== 'sec') return;
  for (const term of factors(expression, c)) {
    let node = term;
    let count = 1;
    if (isOperatorNode(node) && node.fn === 'pow' && node.args.length === 2) {
      const exponent = exactRationalValue(node.args[1]!);
      if (exponent?.denominator !== 1n || exponent.numerator < 0n) return;
      count = Number(exponent.numerator);
      node = node.args[0]!;
    }
    const entry = unary(node);
    if (!entry || !Object.hasOwn(powers, entry.name) || !bare(entry.argument, c) || !c.trusted(entry.name)) return;
    const name = entry.name as keyof typeof powers;
    encountered.add(name);
    if (!Number.isSafeInteger(count)) throw new MatrixLimit('algebra-degree');
    powers[name] += count;
    if (powers[name] > maximumOrder) throw new MatrixLimit('algebra-degree');
  }
  if (!encountered.size) return;
  const integer = (n: number | bigint) => c.rational({numerator: BigInt(n), denominator: 1n});
  const pow = (node: MathNode, n: number) => n === 0 ? c.one : n === 1 ? node : c.pow(node, integer(n));
  const sine = c.call('sin', c.x);
  const cosine = c.call('cos', c.x);
  const tangent = c.call('tan', c.x);
  const secant = c.call('sec', c.x);
  if (encountered.has('tan') || encountered.has('sec')) {
    if (encountered.size > 1 || !c.trusted('tan', 'sec', 'cos', 'log', 'abs')) return;
    const sec = encountered.has('sec');
    const n = sec ? powers.sec : powers.tan;
    let primitive = c.x;
    if (n % 2) {
      if (sec) {
        const sum = c.add(secant, tangent);
        // Under the source cosine guard, (sec+tan)(sec-tan) is exactly one.
        c.assumptions = (c.assumptions ?? c.host.assumptions()).with(c.host.predicates.nonzero(sum), 'proven');
        primitive = c.call('log', c.call('abs', sum));
      } else {
        primitive = c.neg(c.call('log', c.call('abs', cosine)));
      }
    }
    for (let k = n % 2 + 2; k <= n; k += 2) {
      c.work.charge(1);
      primitive = sec ? c.div(c.add(c.mul(pow(secant, k - 2), tangent), c.mul(integer(k - 2), primitive)), integer(k - 1)) :
        c.sub(c.div(pow(tangent, k - 1), integer(k - 1)), primitive);
    }
    return primitive;
  }
  if (!c.trusted('sin', 'cos')) return;
  const {sin: m, cos: n} = powers;
  if (m % 2 || n % 2) {
    const sineOdd = m % 2 !== 0;
    const k = Math.floor((sineOdd ? m : n) / 2);
    const basePower = sineOdd ? n : m;
    const u = sineOdd ? cosine : sine;
    let coefficient = sineOdd ? -1n : 1n;
    let sum = c.zero;
    for (let j = 0; j <= k; j++) {
      c.work.charge(1);
      const degree = basePower + 2 * j + 1;
      sum = c.add(sum, c.div(c.mul(integer(coefficient), pow(u, degree)), integer(degree)));
      coefficient = -coefficient * BigInt(k - j) / BigInt(j + 1);
    }
    return sum;
  }
  let result = c.x;
  for (let j = 2; j <= n; j += 2) {
    c.work.charge(1);
    result = c.div(c.add(c.mul(sine, pow(cosine, j - 1)), c.mul(integer(j - 1), result)), integer(j));
  }
  for (let j = 2; j <= m; j += 2) {
    c.work.charge(1);
    result = c.div(c.sub(c.mul(integer(j - 1), result), c.mul(pow(sine, j - 1), pow(cosine, n + 1))), integer(j + n));
  }
  return result;
}
