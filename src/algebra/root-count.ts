// E2.2b: exact discriminants, real-root counts and Sturm sequences for cubic and
// quartic integer polynomials (coefficients in ascending order).
import {degree, derivative, integerGcd, pseudoDivide, trim} from './univariate.js';
import type {IntegerPolynomial, PolynomialWork} from './univariate.js';

function coefficientsOf(q: IntegerPolynomial, expected: number): bigint[] {
  if (degree(q) !== expected) {
    throw new RangeError(`Expected a polynomial of degree ${expected}`);
  }
  return [...q];
}

/** disc(a x^3 + b x^2 + c x + d) = 18abcd − 4b³d + b²c² − 4ac³ − 27a²d². */
export function cubicDiscriminant(q: IntegerPolynomial, work?: PolynomialWork): bigint {
  const [d, c, b, a] = coefficientsOf(q, 3) as [bigint, bigint, bigint, bigint];
  work?.charge(16);
  return 18n * a * b * c * d - 4n * b ** 3n * d + b * b * c * c - 4n * a * c ** 3n - 27n * a * a * d * d;
}

/** The closed-form discriminant of a x^4 + b x^3 + c x^2 + d x + e. */
export function quarticDiscriminant(q: IntegerPolynomial, work?: PolynomialWork): bigint {
  const [e, d, c, b, a] = coefficientsOf(q, 4) as [bigint, bigint, bigint, bigint, bigint];
  work?.charge(64);
  return 256n * a ** 3n * e ** 3n
    - 192n * a * a * b * d * e * e
    - 128n * a * a * c * c * e * e
    + 144n * a * a * c * d * d * e
    - 27n * a * a * d ** 4n
    + 144n * a * b * b * c * e * e
    - 6n * a * b * b * d * d * e
    - 80n * a * b * c * c * d * e
    + 18n * a * b * c * d ** 3n
    + 16n * a * c ** 4n * e
    - 4n * a * c ** 3n * d * d
    - 27n * b ** 4n * e * e
    + 18n * b ** 3n * c * d * e
    - 4n * b ** 3n * d ** 3n
    - 4n * b * b * c ** 3n * e
    + b * b * c * c * d * d;
}

/** The quartic invariants P = 8ac − 3b² and dQuartic = 64a³e − 16a²c² + 16ab²c − 16a²bd − 3b⁴. */
export function quarticInvariants(q: IntegerPolynomial): {readonly p: bigint; readonly dQuartic: bigint} {
  const [e, d, c, b, a] = coefficientsOf(q, 4) as [bigint, bigint, bigint, bigint, bigint];
  return Object.freeze({
    p: 8n * a * c - 3n * b * b,
    dQuartic: 64n * a ** 3n * e - 16n * a * a * c * c + 16n * a * b * b * c - 16n * a * a * b * d - 3n * b ** 4n
  });
}

/**
 * The number of distinct real roots of a square-free cubic or quartic from its
 * exact invariants (Wikipedia, "Quartic function", Nature of the roots; the
 * boundary cases P = 0 and dQuartic = 0 with Δ > 0 have no real root, derived
 * in docs/roadmap/epic-2-polynomial-algebra.md, E2.2b). Throws for Δ = 0, which
 * a square-free input excludes.
 */
export function realRootCount(q: IntegerPolynomial, work?: PolynomialWork): number {
  const n = degree(q);
  if (n === 3) {
    const delta = cubicDiscriminant(q, work);
    if (delta === 0n) throw new RangeError('A square-free cubic has a nonzero discriminant');
    return delta > 0n ? 3 : 1;
  }
  const delta = quarticDiscriminant(q, work);
  if (delta === 0n) throw new RangeError('A square-free quartic has a nonzero discriminant');
  if (delta < 0n) return 2;
  const {p, dQuartic} = quarticInvariants(q);
  return p < 0n && dQuartic < 0n ? 4 : 0;
}

/** Divides by the positive gcd of the coefficients, keeping every sign. */
function positiveContent(p: IntegerPolynomial): IntegerPolynomial {
  const g = p.reduce((total, coefficient) => integerGcd(total, coefficient), 0n);
  return g <= 1n ? p : trim(p.map((coefficient) => coefficient / g));
}

function signChanges(signs: readonly number[]): number {
  let changes = 0;
  let previous = 0;
  for (const sign of signs) {
    if (sign === 0) continue;
    if (previous !== 0 && sign !== previous) changes += 1;
    previous = sign;
  }
  return changes;
}

/**
 * The Sturm chain of q: p0 = q, p1 = q', p(k+1) = −rem(p(k−1), p(k)). Pseudo-
 * remainders are corrected by the sign of lc^δ, and contents are removed by
 * positive divisors only, so every element is a positive multiple of the true
 * remainder and keeps its sign. For a square-free q the chain ends in a nonzero
 * constant.
 */
export function sturmChain(q: IntegerPolynomial, work?: PolynomialWork): readonly IntegerPolynomial[] {
  const chain: IntegerPolynomial[] = [positiveContent(q), positiveContent(derivative(q, work))];
  while (degree(chain[chain.length - 1]!) > 0) {
    const a = chain[chain.length - 2]!;
    const b = chain[chain.length - 1]!;
    const {remainder} = pseudoDivide(a, b, work);
    if (remainder.length === 0) break;
    const exponent = degree(a) - degree(b) + 1;
    const leadingSign = b[b.length - 1]! < 0n && exponent % 2 === 1 ? -1n : 1n;
    chain.push(positiveContent(trim(remainder.map((coefficient) => -coefficient * leadingSign))));
  }
  return Object.freeze(chain);
}

/** Sign changes of a Sturm chain's signs, skipping zeros. */
export {signChanges as sturmVariations};

/**
 * The number of distinct real roots by Sturm's theorem, exactly: sign changes of
 * the chain at −∞ minus those at +∞.
 */
export function sturmRealRootCount(q: IntegerPolynomial, work?: PolynomialWork): number {
  const chain = sturmChain(q, work);
  const atPositive = chain.map((p) => (p[p.length - 1]! > 0n ? 1 : -1));
  const atNegative = chain.map((p) => {
    const sign = p[p.length - 1]! > 0n ? 1 : -1;
    return degree(p) % 2 === 0 ? sign : -sign;
  });
  return signChanges(atNegative) - signChanges(atPositive);
}
