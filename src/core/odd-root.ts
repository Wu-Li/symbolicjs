// Real odd roots (Wu-Li/spoke#1203). An instance whose `pow` returns the real
// root of a negative base, as a `predictable` one does, means
// sgn(x)^p * |x|^(p/q) by x^(p/q) with q odd.
import type {MathNode} from 'mathjs';
import {exactRationalValue} from './exact-rational.js';

export interface OddRootNodes {
  operator(op: '^', fn: 'pow', args: MathNode[]): MathNode;
  constant(value: unknown): MathNode;
}

export type ExponentKind =
  | {readonly kind: 'odd-root'; readonly p: bigint; readonly q: bigint}
  /** `pow` takes a real root, and the exact reading is not that root. */
  | {readonly kind: 'ambiguous'}
  | {readonly kind: 'other'};

const OTHER: ExponentKind = Object.freeze({kind: 'other'});
const AMBIGUOUS: ExponentKind = Object.freeze({kind: 'ambiguous'});

function finite(node: MathNode): number | null {
  try {
    const value: unknown = node.compile().evaluate();
    if (typeof value !== 'number' && (value === null || typeof value !== 'object' || !('valueOf' in value))) return null;
    const result = Number(value);
    return Number.isFinite(result) ? result : null;
  } catch {
    return null;
  }
}

/** Reads the instance's configuration at each call. */
export function exponentKind(exponent: MathNode, nodes: OddRootNodes): ExponentKind {
  const exact = exactRationalValue(exponent);
  // No exact reading (pi, sqrt(2)): not a fraction that was meant and missed.
  if (exact === null || exact.denominator === 1n) return OTHER;
  const value = finite(exponent);
  if (value === null || Number.isInteger(value)) return OTHER;
  const sign = finite(nodes.operator('^', 'pow', [nodes.constant(-1), exponent]));
  if (sign === null) return OTHER;
  if (exact.denominator % 2n === 1n && sign === (exact.numerator % 2n === 0n ? 1 : -1)) {
    return {kind: 'odd-root', p: exact.numerator, q: exact.denominator};
  }
  return AMBIGUOUS;
}
