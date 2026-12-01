import {isConstantNode, isFunctionNode, isOperatorNode, isParenthesisNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {exactRationalValue} from '../core/exact-rational.js';
import type {ExactRational} from '../core/exact-rational.js';
import {add, multiply, scale, subtract} from '../algebra/univariate.js';
import type {IntegerPolynomial, PolynomialWork} from '../algebra/univariate.js';
import type {SetUnsupportedReason} from './results.js';

type Polynomial = IntegerPolynomial;
type Fraction = {readonly numerator: Polynomial; readonly denominator: Polynomial};
type Value = Fraction | 'parameter' | 'undefined';
const one = [1n];
const constant = (value: bigint): Polynomial => value === 0n ? [] : [value];
const degree = (p: Polynomial): number => p.length - 1;
export class FunctionSizeLimit extends Error {}
export class FunctionDecline extends Error {
  constructor(readonly reason: SetUnsupportedReason, detail: string) { super(detail); }
}

export interface ExactFunctionContext {
  readonly target: string;
  readonly at?: ExactRational;
  readonly work: PolynomialWork;
  readonly has: (name: string) => boolean;
  readonly guard: (node: MathNode, numerator?: Polynomial) => void;
}

function bounded(polynomial: Polynomial): Polynomial {
  if (degree(polynomial) > 256 || polynomial.some((x) => (x < 0n ? -x : x).toString(2).length > 4096)) {
    throw new FunctionSizeLimit();
  }
  return polynomial;
}

export function product(a: Polynomial, b: Polynomial, work: PolynomialWork): Polynomial {
  if (degree(a) + degree(b) > 256 && a.length && b.length) throw new FunctionSizeLimit();
  return bounded(multiply(a, b, work));
}

const scaled = (a: Polynomial, sign: bigint, work: PolynomialWork) => bounded(scale(a, sign, work));

export function difference(a: Fraction, b: Fraction, work: PolynomialWork): Fraction {
  return {
    numerator: bounded(subtract(product(a.numerator, b.denominator, work), product(b.numerator, a.denominator, work), work)),
    denominator: product(a.denominator, b.denominator, work)
  };
}

function pow(base: Polynomial, exponent: bigint, work: PolynomialWork): Polynomial {
  if (exponent > 256n) throw new FunctionSizeLimit();
  let result: Polynomial = one;
  for (let n = exponent; n > 0n; n >>= 1n) {
    if (n & 1n) result = product(result, base, work);
    if (n > 1n) base = product(base, base, work);
  }
  return result;
}

const arities: Record<string, readonly [number, number]> = {
  add: [1, Infinity], multiply: [1, Infinity], subtract: [2, 2], divide: [2, 2],
  pow: [2, 2], unaryMinus: [1, 1], unaryPlus: [1, 1]
};

export function readExactFunction(node: MathNode, ctx: ExactFunctionContext): Value {
  const {work} = ctx;
  work.charge(1);
  if (isParenthesisNode(node)) return readExactFunction(node.content, ctx);
  if (isConstantNode(node)) {
    const value = exactRationalValue(node);
    if (value !== null) return {numerator: constant(value.numerator), denominator: [value.denominator]};
    throw new FunctionDecline('unsupported-node', node.toString());
  }
  if (isSymbolNode(node)) {
    if (node.name === ctx.target) {
      return ctx.at ? {numerator: constant(ctx.at.numerator), denominator: [ctx.at.denominator]} :
        {numerator: [0n, 1n], denominator: one};
    }
    if (!ctx.has(node.name)) return 'parameter';
    throw new FunctionDecline('unsupported-function', node.toString());
  }
  if (isFunctionNode(node)) {
    const trigonometric = isSymbolNode(node.fn) && node.fn.name === 'tan';
    throw new FunctionDecline(trigonometric ? 'trigonometric' : 'unsupported-function', node.toString());
  }
  const arity = isOperatorNode(node) && Object.hasOwn(arities, node.fn) ? arities[node.fn] : undefined;
  if (!isOperatorNode(node) || !arity || node.args.length < arity[0] || node.args.length > arity[1]) {
    throw new FunctionDecline('unsupported-node', node.toString());
  }
  const args = node.args.map((arg) => readExactFunction(arg, ctx));
  if (args.includes('undefined')) return 'undefined';
  const [left, right] = args as (Fraction | 'parameter')[];
  const requireNonzero = (operand: MathNode, value: Fraction | 'parameter'): boolean => {
    if (value === 'parameter') { ctx.guard(operand); return true; }
    if (value.numerator.length === 0) return false;
    if (degree(value.numerator) > 0) ctx.guard(operand, value.numerator);
    return true;
  };
  if (node.fn === 'divide' && !requireNonzero(node.args[1]!, right!)) return 'undefined';
  if (node.fn === 'pow') {
    if (right === 'parameter' || degree(right!.numerator) > 0 || degree(right!.denominator) > 0) {
      throw new FunctionDecline('unsupported-function', 'exponent is not a constant integer');
    }
    const numerator = right!.numerator[0] ?? 0n;
    const denominator = right!.denominator[0]!;
    if (numerator % denominator !== 0n) throw new FunctionDecline('unsupported-function', 'exponent is not an integer');
    const exponent = numerator / denominator;
    if (exponent < 0n && !requireNonzero(node.args[0]!, left!)) return 'undefined';
    if (exponent === 0n) return {numerator: one, denominator: one};
    if (left === 'parameter') return left;
    return exponent > 0n
      ? {numerator: pow(left!.numerator, exponent, work), denominator: pow(left!.denominator, exponent, work)}
      : {numerator: pow(left!.denominator, -exponent, work), denominator: pow(left!.numerator, -exponent, work)};
  }
  if (args.includes('parameter')) return 'parameter';
  const fractions = args as Fraction[];
  const a = fractions[0]!;
  const b = fractions[1]!;
  switch (node.fn) {
    case 'unaryPlus': return a;
    case 'unaryMinus': return {numerator: scaled(a.numerator, -1n, work), denominator: a.denominator};
    case 'subtract': return difference(a, b, work);
    case 'divide': return {
      numerator: product(a.numerator, b.denominator, work),
      denominator: product(a.denominator, b.numerator, work)
    };
    case 'add': return fractions.reduce((x, y) => ({
      numerator: bounded(add(product(x.numerator, y.denominator, work), product(y.numerator, x.denominator, work), work)),
      denominator: product(x.denominator, y.denominator, work)
    }));
    default: return fractions.reduce((x, y) => ({
      numerator: product(x.numerator, y.numerator, work),
      denominator: product(x.denominator, y.denominator, work)
    }));
  }
}
