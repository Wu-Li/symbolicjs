/**
 * Conversion of evaluated MathJS values to finite JavaScript numbers for numeric
 * evidence (sampling, tolerance comparison, interval placement). These are explicit
 * approximation boundaries: symbolic decisions use exact-rational.ts instead.
 */
export interface FiniteScalar {
  readonly re: number;
  readonly im: number;
}

export function finiteNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'bigint') {
    const converted = Number(value);
    return Number.isFinite(converted) ? converted : null;
  }
  if (!value || typeof value !== 'object') {
    return null;
  }
  const candidate = value as {
    isComplex?: boolean;
    re?: unknown;
    im?: unknown;
    toNumber?: () => number;
    valueOf?: () => unknown;
  };
  if (candidate.isComplex === true) {
    return candidate.im === 0 && typeof candidate.re === 'number' && Number.isFinite(candidate.re)
      ? candidate.re
      : null;
  }
  const converted = typeof candidate.toNumber === 'function'
    ? candidate.toNumber()
    : typeof candidate.valueOf === 'function'
      ? candidate.valueOf()
      : undefined;
  return typeof converted === 'number' && Number.isFinite(converted) ? converted : null;
}

export function finiteScalar(value: unknown): FiniteScalar | null {
  if (value && typeof value === 'object' && (value as {isComplex?: boolean}).isComplex === true) {
    const {re, im} = value as {re: unknown; im: unknown};
    return typeof re === 'number' && typeof im === 'number' &&
      Number.isFinite(re) && Number.isFinite(im)
      ? {re, im}
      : null;
  }
  const real = finiteNumber(value);
  return real === null ? null : {re: real, im: 0};
}
