import {isConstantNode, isFunctionNode, isOperatorNode, isParenthesisNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {exactIntegerSource, exactRationalValue} from './exact-rational.js';
import type {ExactRational} from './exact-rational.js';

/** What radical normalization needs: the instance's parser and node builder. */
export interface RadicalHost {
  parse(source: string): MathNode;
  operator(op: string, fn: string, args: MathNode[]): MathNode;
  call(name: string, args: readonly MathNode[]): MathNode;
}

/** Trial-division bound for extracting perfect powers from a radicand. */
const PRIME_BOUND = 100_000;
/** Radicands with more digits are left unchanged. */
const MAXIMUM_DIGITS = 60;
const MAXIMUM_LOG_EXPONENT = 64n;

function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) [x, y] = [y, x % y];
  return x;
}

/** The exact integer n-th root of a nonnegative integer, or null. */
export function integerRoot(value: bigint, n: number, charge?: (units: number) => void): bigint | null {
  if (value < 2n) return value;
  let low = 0n;
  let high = 1n << (BigInt(value.toString(2).length) / BigInt(n) + 1n);
  while (low < high) {
    charge?.(Math.ceil(value.toString(2).length / 64) * n);
    const middle = (low + high + 1n) / 2n;
    if (middle ** BigInt(n) <= value) low = middle; else high = middle - 1n;
  }
  return low ** BigInt(n) === value ? low : null;
}

/**
 * Splits a nonnegative integer as outside^n * inside, extracting every n-th
 * power found by bounded trial division. Exact: inside may keep an unfound
 * large square factor, never a wrong one.
 */
function extractPowers(value: bigint, n: number): {outside: bigint; inside: bigint} {
  let rest = value;
  let outside = 1n;
  let inside = 1n;
  const bigN = BigInt(n);
  for (let prime = 2n; prime <= BigInt(PRIME_BOUND) && prime * prime <= rest; prime += prime === 2n ? 1n : 2n) {
    let exponent = 0n;
    while (rest % prime === 0n) {
      rest /= prime;
      exponent += 1n;
    }
    if (exponent > 0n) {
      outside *= prime ** (exponent / bigN);
      inside *= prime ** (exponent % bigN);
    }
  }
  const root = integerRoot(rest, n);
  if (root !== null) outside *= root; else inside *= rest;
  return {outside, inside};
}

function rationalSource(value: ExactRational): string {
  return value.denominator === 1n
    ? exactIntegerSource(value.numerator)
    : `${exactIntegerSource(value.numerator)}/${exactIntegerSource(value.denominator)}`;
}

/** A radicand: an exact nonnegative rational literal expression, within bounds. */
function radicand(node: MathNode): ExactRational | null {
  const value = exactRationalValue(node);
  if (value === null || value.numerator < 0n) return null;
  if (value.numerator.toString().length > MAXIMUM_DIGITS || value.denominator.toString().length > MAXIMUM_DIGITS) {
    return null;
  }
  return value;
}

function strip(node: MathNode): MathNode {
  let current = node;
  while (isParenthesisNode(current)) current = current.content;
  return current;
}

function rootCall(node: MathNode): {readonly name: 'sqrt' | 'nthRoot'; readonly argument: MathNode; readonly index: number} | null {
  const current = strip(node);
  if (!isFunctionNode(current) || !isSymbolNode(current.fn)) return null;
  if (current.fn.name === 'sqrt' && current.args.length === 1) {
    return {name: 'sqrt', argument: current.args[0]!, index: 2};
  }
  if (current.fn.name === 'nthRoot' && (current.args.length === 1 || current.args.length === 2)) {
    const index = current.args.length === 1 ? 2n : exactRationalValue(current.args[1]!)?.numerator;
    const denominator = current.args.length === 1 ? 1n : exactRationalValue(current.args[1]!)?.denominator;
    if (index === undefined || denominator !== 1n || index < 2n || index > 64n) return null;
    return {name: 'nthRoot', argument: current.args[0]!, index: Number(index)};
  }
  return null;
}

/**
 * root(p/q, n) for an exact nonnegative rational p/q: (A/q) * root(B, n), where
 * p*q^(n-1) = A^n * B. Exact by construction (A^n * B equals the integer), so the
 * value is unchanged; the denominator is rationalized.
 */
function normalizedRoot(root: NonNullable<ReturnType<typeof rootCall>>, host: RadicalHost): MathNode | null {
  const value = radicand(root.argument);
  if (value === null) return null;
  const n = root.index;
  const scaled = value.numerator * value.denominator ** BigInt(n - 1);
  const {outside, inside} = extractPowers(scaled, n);
  if (outside ** BigInt(n) * inside !== scaled) return null; // defensive: never change a value
  const divisor = gcd(outside, value.denominator);
  const coefficient = {numerator: outside / divisor, denominator: value.denominator / divisor};
  const rebuild = (radicandValue: bigint) => root.name === 'sqrt'
    ? host.call('sqrt', [host.parse(exactIntegerSource(radicandValue))])
    : host.call('nthRoot', [host.parse(exactIntegerSource(radicandValue)), host.parse(String(n))]);
  if (inside === 1n) return host.parse(rationalSource(coefficient));
  if (coefficient.numerator === 1n && coefficient.denominator === 1n) {
    // Already reduced: report no change unless the radicand itself changed.
    return value.denominator === 1n && inside === value.numerator ? null : rebuild(inside);
  }
  const radical = rebuild(inside);
  const scaledRadical = coefficient.numerator === 1n
    ? radical
    : host.operator('*', 'multiply', [host.parse(exactIntegerSource(coefficient.numerator)), radical]);
  return coefficient.denominator === 1n
    ? scaledRadical
    : host.operator('/', 'divide', [scaledRadical, host.parse(exactIntegerSource(coefficient.denominator))]);
}

/** The integer k with base^k = value exactly (|k| <= 64), or null. */
function integerLogarithm(value: ExactRational, base: ExactRational): bigint | null {
  if (value.numerator <= 0n || base.numerator <= 0n || (base.numerator === base.denominator)) return null;
  for (let k = -MAXIMUM_LOG_EXPONENT; k <= MAXIMUM_LOG_EXPONENT; k += 1n) {
    const magnitude = k < 0n ? -k : k;
    const [n, d] = k < 0n
      ? [base.denominator ** magnitude, base.numerator ** magnitude]
      : [base.numerator ** magnitude, base.denominator ** magnitude];
    if (n * value.denominator === d * value.numerator) return k;
  }
  return null;
}

function logArgument(node: MathNode, name: string): MathNode | null {
  const current = strip(node);
  return isFunctionNode(current) && isSymbolNode(current.fn) && current.fn.name === name && current.args.length === 1
    ? current.args[0]!
    : null;
}

/**
 * Whether a node is already the canonical form of its exact value: an integer
 * constant, or a reduced p/q with q > 1, possibly negated.
 */
function canonicalRational(node: MathNode): boolean {
  const current = strip(node);
  if (isConstantNode(current)) return true;
  if (isOperatorNode(current) && current.fn === 'unaryMinus') {
    const inner = exactRationalValue(current.args[0]!);
    return inner !== null && inner.numerator > 0n && canonicalRational(current.args[0]!);
  }
  if (!(isOperatorNode(current) && current.fn === 'divide')) return false;
  const [top, bottom] = [strip(current.args[0]!), strip(current.args[1]!)];
  if (!isConstantNode(top) || !isConstantNode(bottom)) return false;
  const [p, q] = [exactRationalValue(top), exactRationalValue(bottom)];
  return p !== null && q !== null && p.denominator === 1n && q.denominator === 1n &&
    q.numerator > 1n && gcd(p.numerator, q.numerator) === 1n;
}

/** The exact value of a factor, or null when it is not a rational constant expression. */
function exactFactor(node: MathNode): ExactRational | null {
  return exactRationalValue(node);
}

/**
 * Products with exact factors: a factor of exactly 1 is dropped, and an exact
 * coefficient times a product with an exact leading coefficient combines
 * (3 * (3 * sqrt(2)) -> 9 * sqrt(2)).
 */
function foldProduct(current: MathNode, host: RadicalHost): MathNode | null {
  if (!isOperatorNode(current) || current.fn !== 'multiply' || current.args.length !== 2) return null;
  const [left, right] = current.args as [MathNode, MathNode];
  const a = exactFactor(left);
  const b = exactFactor(right);
  if (a && a.numerator === a.denominator) return right;
  if (b && b.numerator === b.denominator) return left;
  const inner = strip(right);
  if (a && isOperatorNode(inner) && inner.fn === 'multiply' && inner.args.length === 2) {
    const c = exactFactor(inner.args[0]!);
    if (c) {
      const product = {numerator: a.numerator * c.numerator, denominator: a.denominator * c.denominator};
      const divisor = gcd(product.numerator, product.denominator);
      return host.operator('*', 'multiply', [
        host.parse(rationalSource({numerator: product.numerator / divisor, denominator: product.denominator / divisor})),
        inner.args[1]!
      ]);
    }
  }
  return null;
}

/**
 * Quotients with an exact divisor: (c * r) / d -> (c/d) * r, -(m) / d -> -(m / d),
 * and x / 1 -> x, so 4*sqrt(3)/2 presents as 2*sqrt(3).
 */
function foldQuotient(current: MathNode, host: RadicalHost): MathNode | null {
  if (!isOperatorNode(current) || current.fn !== 'divide' || current.args.length !== 2) return null;
  const [top, bottom] = current.args as [MathNode, MathNode];
  const d = exactFactor(bottom);
  if (!d || d.numerator === 0n) return null;
  if (d.numerator === d.denominator) return top;
  const numerator = strip(top);
  if (isOperatorNode(numerator) && numerator.fn === 'unaryMinus' && exactFactor(numerator) === null) {
    return host.operator('-', 'unaryMinus', [host.operator('/', 'divide', [numerator.args[0]!, bottom])]);
  }
  if (isOperatorNode(numerator) && numerator.fn === 'multiply' && numerator.args.length === 2) {
    const c = exactFactor(numerator.args[0]!);
    if (c) {
      const p = c.numerator * d.denominator;
      const q = c.denominator * d.numerator;
      const sign = q < 0n ? -1n : 1n;
      const divisor = gcd(p, q);
      const [num, den] = [sign * p / divisor, sign * q / divisor];
      const rest = numerator.args[1]!;
      const scaled = num === 1n ? rest : host.operator('*', 'multiply', [host.parse(exactIntegerSource(num)), rest]);
      return den === 1n ? scaled : host.operator('/', 'divide', [scaled, host.parse(exactIntegerSource(den))]);
    }
  }
  return null;
}

function rewrite(node: MathNode, host: RadicalHost): MathNode | null {
  const root = rootCall(node);
  if (root) return normalizedRoot(root, host);
  const current = strip(node);
  if (isFunctionNode(current) && isSymbolNode(current.fn)) {
    // log(a, b), log10(a), log2(a) with an exact integer logarithm.
    const args = current.args;
    const base = current.fn.name === 'log10' ? {numerator: 10n, denominator: 1n}
      : current.fn.name === 'log2' ? {numerator: 2n, denominator: 1n}
        : current.fn.name === 'log' && args.length === 2 ? exactRationalValue(args[1]!) : null;
    const value = (current.fn.name === 'log10' || current.fn.name === 'log2' || current.fn.name === 'log') &&
      args.length >= 1 ? exactRationalValue(args[0]!) : null;
    if (base && value) {
      const k = integerLogarithm(value, base);
      if (k !== null) return host.parse(exactIntegerSource(k));
    }
    return null;
  }
  if (isOperatorNode(current) && current.fn === 'divide' && current.args.length === 2) {
    // log(a)/log(b) with an exact integer ratio.
    const a = logArgument(current.args[0]!, 'log');
    const b = logArgument(current.args[1]!, 'log');
    const av = a && exactRationalValue(a);
    const bv = b && exactRationalValue(b);
    if (av && bv) {
      const k = integerLogarithm(av, bv);
      if (k !== null) return host.parse(exactIntegerSource(k));
    }
    // x / root(B, n) with an exact integer radicand: rationalize the denominator.
    const denominator = rootCall(current.args[1]!);
    const radicandValue = denominator && exactRationalValue(denominator.argument);
    if (denominator && radicandValue && radicandValue.denominator === 1n && radicandValue.numerator > 1n &&
      radicandValue.numerator.toString().length <= MAXIMUM_DIGITS) {
      const B = radicandValue.numerator;
      const n = denominator.index;
      const lifted = denominator.name === 'sqrt'
        ? host.call('sqrt', [host.parse(exactIntegerSource(B))])
        : host.call('nthRoot', [host.parse(exactIntegerSource(B ** BigInt(n - 1))), host.parse(String(n))]);
      return host.operator('/', 'divide', [
        host.operator('*', 'multiply', [current.args[0]!, lifted]),
        host.parse(exactIntegerSource(B))
      ]);
    }
  }
  const product = foldProduct(current, host);
  if (product) return product;
  const quotient = foldQuotient(current, host);
  if (quotient) return quotient;
  // Additive identity: x + 0 -> x, 0 + x -> x, x - 0 -> x.
  if (isOperatorNode(current) && (current.fn === 'add' || current.fn === 'subtract') && current.args.length === 2) {
    const [left, right] = current.args as [MathNode, MathNode];
    const zero = (node: MathNode) => exactFactor(node)?.numerator === 0n;
    if (zero(right)) return left;
    if (current.fn === 'add' && zero(left)) return right;
    if (current.fn === 'subtract' && zero(left)) return host.operator('-', 'unaryMinus', [right]);
  }
  if (isOperatorNode(current) && !canonicalRational(current)) {
    // Exact constant folding: (5 - 1)/2 -> 2.
    const value = exactRationalValue(current);
    // A fraction with a part beyond binary64 would evaluate as Infinity/Infinity: keep it unfolded.
    if (value !== null && (value.denominator === 1n ||
        [value.numerator, value.denominator].every((part) => Number.isFinite(Number(part))))) {
      return host.parse(rationalSource(value));
    }
  }
  return null;
}

/**
 * Presents exact numeric radicals and logarithms in reduced form: perfect powers
 * extracted (sqrt(12) -> 2*sqrt(3)), denominators rationalized
 * (1/sqrt(2) -> sqrt(2)/2), integer logarithm ratios evaluated
 * (log(8)/log(2) -> 3) and exact constant subtrees folded. Only exact,
 * nonnegative rational radicands in bounded size are touched; the value of every
 * rewritten node is unchanged.
 */
export function normalizeRadicals(node: MathNode, host: RadicalHost): MathNode {
  let current = node;
  for (let round = 0; round < 8; round += 1) {
    let changed = false;
    const visit = (value: MathNode): MathNode => {
      const rebuilt = value.map((child) => visit(child));
      const replacement = rewrite(rebuilt, host);
      if (replacement && !replacement.equals(rebuilt)) {
        changed = true;
        return replacement;
      }
      return rebuilt;
    };
    const next = visit(current);
    if (!changed) return current;
    current = next;
  }
  return current;
}
