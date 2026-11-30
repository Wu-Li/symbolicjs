import {
  isConstantNode,
  isOperatorNode,
  isParenthesisNode
} from 'mathjs';
import type {MathNode} from 'mathjs';

/**
 * Exact rational value of a constant arithmetic expression, or `null`.
 *
 * Symbolic decisions such as "is this coefficient zero?" must not depend on
 * floating-point rounding: in IEEE arithmetic `1 + 1e-17 === 1`, and
 * `-1 + 1/3 + 1/3 + 1/3` is `-5.55e-17`. This evaluator reads each numeric
 * literal as the exact decimal it denotes (`0.1` is 1/10), uses arbitrary
 * precision integers, and supports only `+ - * /`, unary signs, parentheses, and
 * integer powers. Anything else (symbols, functions, complex values, non-finite
 * numbers, division by zero, or results exceeding the size bound) yields `null`,
 * and callers fall back to their conservative non-exact path.
 */
export interface ExactRational {
  readonly numerator: bigint;
  readonly denominator: bigint;
}

const MAXIMUM_BITS = 4096;
const MAXIMUM_EXPONENT = 256;

function abs(value: bigint): bigint {
  return value < 0n ? -value : value;
}

function gcd(left: bigint, right: bigint): bigint {
  let a = abs(left);
  let b = abs(right);
  while (b !== 0n) {
    [a, b] = [b, a % b];
  }
  return a;
}

function bits(value: bigint): number {
  return abs(value).toString(2).length;
}

function rational(numerator: bigint, denominator: bigint): ExactRational | null {
  if (denominator === 0n) return null;
  if (denominator < 0n) {
    numerator = -numerator;
    denominator = -denominator;
  }
  const divisor = gcd(numerator, denominator) || 1n;
  const reduced = {numerator: numerator / divisor, denominator: denominator / divisor};
  return bits(reduced.numerator) > MAXIMUM_BITS || bits(reduced.denominator) > MAXIMUM_BITS
    ? null
    : reduced;
}

/** Exact value of a decimal string such as "-1.25e-17". */
function fromDecimal(text: string): ExactRational | null {
  const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text.trim());
  if (!match) return null;
  const [, sign, whole = '', fraction = '', exponentText = '0'] = match;
  if (whole === '' && fraction === '') return null;
  const exponent = Number(exponentText) - fraction.length;
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > MAXIMUM_BITS) return null;
  let numerator = BigInt((whole + fraction) || '0');
  if (sign === '-') numerator = -numerator;
  return exponent >= 0
    ? rational(numerator * 10n ** BigInt(exponent), 1n)
    : rational(numerator, 10n ** BigInt(-exponent));
}

function fromValue(value: unknown): ExactRational | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? fromDecimal(value.toString()) : null;
  }
  if (typeof value === 'bigint') {
    return rational(value, 1n);
  }
  if (!value || typeof value !== 'object') return null;
  const candidate = value as {
    isBigNumber?: boolean;
    isFraction?: boolean;
    isFinite?: () => boolean;
    toString?: () => string;
    s?: unknown;
    n?: unknown;
    d?: unknown;
  };
  if (candidate.isBigNumber === true) {
    return typeof candidate.isFinite === 'function' && candidate.isFinite() &&
      typeof candidate.toString === 'function'
      ? fromDecimal(candidate.toString())
      : null;
  }
  if (candidate.isFraction === true) {
    const toBig = (part: unknown): bigint | null =>
      typeof part === 'bigint' ? part
        : typeof part === 'number' && Number.isSafeInteger(part) ? BigInt(part)
          : null;
    const sign = toBig(candidate.s);
    const numerator = toBig(candidate.n);
    const denominator = toBig(candidate.d);
    return sign === null || numerator === null || denominator === null
      ? null
      : rational(sign * numerator, denominator);
  }
  return null;
}

function add(left: ExactRational, right: ExactRational): ExactRational | null {
  return rational(
    left.numerator * right.denominator + right.numerator * left.denominator,
    left.denominator * right.denominator
  );
}

function multiply(left: ExactRational, right: ExactRational): ExactRational | null {
  return rational(left.numerator * right.numerator, left.denominator * right.denominator);
}

function power(base: ExactRational, exponent: ExactRational): ExactRational | null {
  if (exponent.denominator !== 1n || abs(exponent.numerator) > BigInt(MAXIMUM_EXPONENT)) {
    return null;
  }
  const n = exponent.numerator;
  if (n === 0n) return base.numerator === 0n ? null : {numerator: 1n, denominator: 1n};
  const magnitude = abs(n);
  const result = rational(base.numerator ** magnitude, base.denominator ** magnitude);
  if (!result) return null;
  return n > 0n ? result : rational(result.denominator, result.numerator);
}

export function exactRationalValue(node: MathNode): ExactRational | null {
  if (isConstantNode(node)) return fromValue(node.value);
  if (isParenthesisNode(node)) return exactRationalValue(node.content);
  if (!isOperatorNode(node)) return null;
  const args = node.args.map((argument) => exactRationalValue(argument));
  if (args.some((argument) => argument === null)) return null;
  const [left, right] = args as ExactRational[];
  switch (node.fn) {
    case 'unaryPlus':
      return args.length === 1 ? left! : null;
    case 'unaryMinus':
      return args.length === 1 ? {numerator: -left!.numerator, denominator: left!.denominator} : null;
    case 'add': {
      let total: ExactRational | null = {numerator: 0n, denominator: 1n};
      for (const argument of args as ExactRational[]) {
        total = total && add(total, argument);
      }
      return total;
    }
    case 'subtract':
      return args.length === 2
        ? add(left!, {numerator: -right!.numerator, denominator: right!.denominator})
        : null;
    case 'multiply': {
      let product: ExactRational | null = {numerator: 1n, denominator: 1n};
      for (const argument of args as ExactRational[]) {
        product = product && multiply(product, argument);
      }
      return product;
    }
    case 'divide':
      return args.length === 2 && right!.numerator !== 0n
        ? multiply(left!, {numerator: right!.denominator, denominator: right!.numerator})
        : null;
    case 'pow':
      return args.length === 2 ? power(left!, right!) : null;
    default:
      return null;
  }
}

/** Whether a constant expression is exactly the given integer, when decidable exactly. */
export function exactRationalEquals(
  node: MathNode,
  expected: number
): boolean | null {
  const value = exactRationalValue(node);
  if (value === null || !Number.isSafeInteger(expected)) return null;
  return value.denominator === 1n && value.numerator === BigInt(expected);
}

const SAFE_INTEGER = BigInt(Number.MAX_SAFE_INTEGER);
const BASE = 4294967296n; // 2^32

/**
 * Source for an integer that stays exact in any instance configuration: a safe
 * integer literal, or an exact arithmetic expression over safe integers
 * (h*4294967296 + l), which exact rational evaluation reads back losslessly.
 */
export function exactIntegerSource(value: bigint): string {
  if (abs(value) <= SAFE_INTEGER) return value.toString();
  const sign = value < 0n ? '-' : '';
  const magnitude = abs(value);
  return `${sign}(${exactIntegerSource(magnitude / BASE)} * ${BASE} + ${magnitude % BASE})`;
}

/** Reduced form with a positive denominator, or `null` for a zero denominator or a value beyond the size bound. */
export function normalizeRational(numerator: bigint, denominator: bigint): ExactRational | null {
  const reduced = rational(numerator, denominator);
  return reduced === null ? null : Object.freeze(reduced);
}

/** Exact order of two rationals. */
export function compareRationals(left: ExactRational, right: ExactRational): -1 | 0 | 1 {
  const difference = left.numerator * right.denominator - right.numerator * left.denominator;
  return difference < 0n ? -1 : difference > 0n ? 1 : 0;
}

/** The outcome of reading an arbitrary value as an exact rational (see `parseRational`). */
export type RationalParse =
  | {readonly kind: 'ok'; readonly value: ExactRational}
  | {readonly kind: 'malformed'}
  | {readonly kind: 'bound'}
  | {readonly kind: 'type'};

const DECIMAL = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i;
const FRACTION = /^([+-]?\d+)\s*\/\s*(\d+)$/;

function parseDecimal(text: string): RationalParse {
  const match = DECIMAL.exec(text);
  if (!match) return {kind: 'malformed'};
  const [, sign, whole = '', fraction = '', exponentText = '0'] = match;
  if (whole === '' && fraction === '') return {kind: 'malformed'};
  let numerator = BigInt((whole + fraction) || '0');
  if (numerator === 0n) return {kind: 'ok', value: Object.freeze({numerator: 0n, denominator: 1n})};
  const exponent = Number(exponentText) - fraction.length;
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > MAXIMUM_BITS) return {kind: 'bound'};
  if (sign === '-') numerator = -numerator;
  const value = exponent >= 0 ? rational(numerator * 10n ** BigInt(exponent), 1n) : rational(numerator, 10n ** BigInt(-exponent));
  return value === null ? {kind: 'bound'} : {kind: 'ok', value: Object.freeze(value)};
}

/**
 * One reader for endpoints and bounds: a JS number is the shortest decimal it prints as (`0.1` is 1/10, as everywhere in
 * symbolicjs), a bigint, a string (a decimal, or `p/q`), a BigNumber, a Fraction or an `{numerator, denominator}` pair.
 * `malformed`, `bound` (beyond the size bound) and `type` are kept apart so callers can report them; a zero
 * mantissa is zero whatever the exponent.
 */
export function parseRational(input: unknown): RationalParse {
  const finish = (value: ExactRational | null): RationalParse =>
    value === null ? {kind: 'bound'} : {kind: 'ok', value: Object.freeze(value)};
  if (typeof input === 'bigint') return finish(rational(input, 1n));
  if (typeof input === 'number') {
    if (Number.isNaN(input)) return {kind: 'type'};
    return Number.isFinite(input) ? parseDecimal(input.toString()) : {kind: 'malformed'};
  }
  if (typeof input === 'string') {
    const text = input.trim();
    const fraction = FRACTION.exec(text);
    if (fraction) {
      const denominator = BigInt(fraction[2]!);
      return denominator === 0n ? {kind: 'malformed'} : finish(rational(BigInt(fraction[1]!), denominator));
    }
    return parseDecimal(text);
  }
  if (input && typeof input === 'object') {
    const candidate = input as {numerator?: unknown; denominator?: unknown; isBigNumber?: boolean; isFraction?: boolean};
    if (typeof candidate.numerator === 'bigint' && typeof candidate.denominator === 'bigint') {
      return candidate.denominator === 0n ? {kind: 'malformed'} : finish(rational(candidate.numerator, candidate.denominator));
    }
    if (candidate.isBigNumber === true || candidate.isFraction === true) {
      const value = fromValue(input);
      return value === null ? {kind: 'malformed'} : {kind: 'ok', value: Object.freeze(value)};
    }
  }
  return {kind: 'type'};
}
