/**
 * Exact scalar comparison for symbolic decisions. MathJS `equal` compares with the
 * configured relative and absolute tolerances (1e-12 / 1e-15 by default), so it
 * treats 1e-17 as zero and 1 + 1e-13 as one. Symbolic rewrites that drop a zero
 * coefficient or a unit factor must only do so when the value is exactly that
 * number, so this comparison never applies a tolerance.
 */
export function exactlyEquals(value: unknown, expected: number): boolean {
  if (typeof value === 'number') {
    return value === expected;
  }
  if (typeof value === 'bigint') {
    return Number.isSafeInteger(expected) && value === BigInt(expected);
  }
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as {
    isBigNumber?: boolean;
    isFraction?: boolean;
    isComplex?: boolean;
    eq?: (other: number) => boolean;
    equals?: (other: number) => boolean;
    re?: unknown;
    im?: unknown;
  };
  if (candidate.isBigNumber === true && typeof candidate.eq === 'function') {
    return candidate.eq(expected);
  }
  if (candidate.isFraction === true && typeof candidate.equals === 'function') {
    return candidate.equals(expected);
  }
  if (candidate.isComplex === true) {
    return candidate.im === 0 && candidate.re === expected;
  }
  return false;
}
