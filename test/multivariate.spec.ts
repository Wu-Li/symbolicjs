import fc from 'fast-check';
import {describe, expect, it} from 'vitest';
import {
  addMultivariate, exactDivide, integerContent, multiplyMultivariate, multivariateGcd, polynomialFromTerms,
  primitiveKey, primitiveMultivariate, scaleMultivariate, sortedTerms
} from '../src/algebra/multivariate.js';
import type {MultivariatePolynomial} from '../src/algebra/multivariate.js';
import {PolynomialWork, integerGcd} from '../src/algebra/univariate.js';

// E2.6a. Variables x, y, z are indices 0, 1, 2 (sorted names). Expected gcds are hand-derived or
// constructed; the coprimality oracle below uses specialization and is never the implementation's evidence.

const N = 3;
/** Parses "2*x^2*y + x - 3" style input written as [coefficient, ex, ey, ez] tuples. */
const P = (...terms: [number, number?, number?, number?][]): MultivariatePolynomial =>
  polynomialFromTerms(terms.map(([c, x = 0, y = 0, z = 0]) => ({exponents: [x, y, z], coefficient: BigInt(c)})));
const work = new PolynomialWork(Number.POSITIVE_INFINITY);
const mul = (a: MultivariatePolynomial, b: MultivariatePolynomial) => multiplyMultivariate(a, b, work);
const add = (a: MultivariatePolynomial, b: MultivariatePolynomial) => addMultivariate(a, b, work);
const gcdOf = (a: MultivariatePolynomial, b: MultivariatePolynomial) => {
  const r = multivariateGcd(a, b);
  if (r.kind !== 'gcd') throw new Error(r.limit);
  return r.gcd;
};
const same = (a: MultivariatePolynomial, b: MultivariatePolynomial) => primitiveKey(a) === primitiveKey(b);

const X = P([1, 1]); const Y = P([1, 0, 1]); const Z = P([1, 0, 0, 1]); const ONE = P([1]);
const plus = (a: MultivariatePolynomial, k: number) => add(a, P([k]));

/** Specialization oracle: coprime when, for every kept variable, a specialization has gcd 1 and keeps its degrees. */
function certifiedCoprime(a: MultivariatePolynomial, b: MultivariatePolynomial, seed: number): boolean {
  if (integerGcd(integerContent(a), integerContent(b)) !== 1n) return false;
  let state = seed;
  const next = () => { state = (state * 1103515245 + 12345) & 0x7fffffff; return (state % 11) - 5; };
  for (let keep = 0; keep < N; keep += 1) {
    let certified = false;
    for (let attempt = 0; attempt < 12 && !certified; attempt += 1) {
      const point = Array.from({length: N}, () => next());
      const spec = (p: MultivariatePolynomial): bigint[] => {
        const out: bigint[] = [];
        for (const t of p.values()) {
          let c = t.coefficient;
          for (let i = 0; i < N; i += 1) if (i !== keep) c *= BigInt(point[i]!) ** BigInt(t.exponents[i]!);
          const e = t.exponents[keep]!;
          while (out.length <= e) out.push(0n);
          out[e]! += c;
        }
        while (out.length > 0 && out[out.length - 1] === 0n) out.pop();
        return out;
      };
      const degreeOf = (p: MultivariatePolynomial) => [...p.values()].reduce((m, t) => Math.max(m, t.exponents[keep]!), 0);
      const sa = spec(a); const sb = spec(b);
      if (sa.length - 1 !== degreeOf(a) || sb.length - 1 !== degreeOf(b)) continue; // leading coefficient vanished
      if (univariateGcdDegree(sa, sb) === 0) certified = true;
    }
    if (!certified) return false;
  }
  return true;
}

/** Degree of the gcd of two integer polynomials by the rational Euclidean algorithm (BigInt fractions). */
function univariateGcdDegree(a: bigint[], b: bigint[]): number {
  type Q = {n: bigint; d: bigint};
  const norm = (n: bigint, d: bigint): Q => { const g = integerGcd(n, d) || 1n; const s = d < 0n ? -1n : 1n; return {n: s * n / g, d: s * d / g}; };
  let x: Q[] = a.map((c) => norm(c, 1n)); let y: Q[] = b.map((c) => norm(c, 1n));
  const trim = (p: Q[]) => { while (p.length > 0 && p[p.length - 1]!.n === 0n) p.pop(); return p; };
  trim(x); trim(y);
  while (y.length > 0) {
    const r = [...x];
    while (r.length >= y.length && r.length > 0) {
      const lead = y[y.length - 1]!; const top = r[r.length - 1]!;
      const f = norm(top.n * lead.d, top.d * lead.n);
      const shift = r.length - y.length;
      y.forEach((c, i) => {
        const cur = r[i + shift]!;
        const prod = norm(f.n * c.n, f.d * c.d);
        r[i + shift] = norm(cur.n * prod.d - prod.n * cur.d, cur.d * prod.d);
      });
      trim(r);
    }
    x = y; y = trim(r);
  }
  return x.length - 1;
}

describe('E2.6a multivariate gcd: hand-derived answers', () => {
  it('finds known gcds', () => {
    const yx1 = add(mul(Y, X), ONE); // y*x + 1
    expect(same(gcdOf(mul(yx1, add(X, mul(P([-1]), Y))), mul(yx1, add(add(X, Y), ONE))), yx1)).toBe(true);
    expect(same(gcdOf(mul(X, Y), mul(X, Z)), X)).toBe(true);
    const xy = add(mul(X, X), mul(P([-1]), mul(Y, Y)));
    expect(same(gcdOf(xy, add(X, mul(P([-1]), Y))), add(X, mul(P([-1]), Y)))).toBe(true);
    // gcd(x²y + x, xy² + y) = x·y + 1
    expect(same(gcdOf(P([1, 2, 1], [1, 1]), P([1, 1, 2], [1, 0, 1])), yx1)).toBe(true);
    expect(sortedTerms(gcdOf(P([1, 1], [1]), P([1, 1], [-1]))).map((t) => t.coefficient)).toEqual([1n]);
  });

  it('returns the primitive part: the integer content belongs to the caller', () => {
    const g = gcdOf(P([2, 1]), P([4, 1]));
    expect(sortedTerms(g).map((t) => [t.coefficient, ...t.exponents])).toEqual([[1n, 1, 0, 0]]);
    expect(sortedTerms(gcdOf(P([6, 1], [2]), P([4])))).toEqual(sortedTerms(ONE));
  });

  it('handles zero, constants, equal inputs and coprime pairs', () => {
    const f = add(mul(X, Y), mul(P([3]), Z));
    expect(same(gcdOf(P(), f), f)).toBe(true);
    expect(same(gcdOf(f, P()), f)).toBe(true);
    expect(same(gcdOf(f, f), f)).toBe(true);
    expect(same(gcdOf(P([6]), P([4])), ONE)).toBe(true);
    expect(same(gcdOf(X, Y), ONE)).toBe(true);
    expect(same(gcdOf(plus(X, 1), plus(X, 2)), ONE)).toBe(true);
    expect(() => multivariateGcd(P(), P())).toThrow(RangeError);
  });

  it('covers a common factor living only in a non-main variable, content and a large coefficient', () => {
    const yp1 = plus(Y, 1);
    const a = mul(yp1, X); const b = mul(yp1, plus(X, 1));
    expect(same(gcdOf(a, b), yp1)).toBe(true);
    const both = mul(yp1, add(mul(X, Y), ONE));
    expect(same(gcdOf(mul(both, plus(X, 3)), mul(both, plus(Z, 2))), both)).toBe(true);
    const big = add(mul(P([2 ** 40]), X), P([1])); // 2^40·x + 1
    const huge = mul(big, mul(big, P([2 ** 40])));
    expect(same(gcdOf(mul(huge, Y), mul(huge, Z)), mul(big, big))).toBe(true);
    expect(integerContent(gcdOf(mul(P([2]), X), mul(P([4]), X)))).toBe(1n);
  });

  it('completes a coefficient-swell pair (Knuth 4.6.1 lifted with y) under the default budget', () => {
    // u = x^8 + x^6 − 3x^4 − 3x^3 + 8x^2 + 2x − 5, v = 3x^6 + 5x^4 − 4x^2 − 9x + 21 (coprime), lifted by y.
    const u = P([1, 8], [1, 6], [-3, 4], [-3, 3], [8, 2], [2, 1], [-5]);
    const v = P([3, 6], [5, 4], [-4, 2], [-9, 1], [21]);
    const factor = add(mul(plus(Y, 2), X), plus(mul(Y, Y), 1)); // (y+2)x + y² + 1
    const work2 = new PolynomialWork(5_000_000);
    const r = multivariateGcd(mul(u, factor), mul(v, factor), {work: work2});
    expect(r.kind).toBe('gcd');
    if (r.kind === 'gcd') expect(same(r.gcd, factor)).toBe(true);
  });
});

describe('E2.6a multivariate gcd: constructed products with a certified coprimality oracle', () => {
  const small = fc.array(fc.tuple(fc.integer({min: -3, max: 3}), fc.integer({min: 0, max: 2}), fc.integer({min: 0, max: 2}), fc.integer({min: 0, max: 1})), {minLength: 1, maxLength: 4});
  it('recovers the constructed gcd', () => {
    let checked = 0;
    fc.assert(fc.property(small, small, small, fc.integer({min: 1, max: 3}), (ga, aa, bb, content) => {
      const g = polynomialFromTerms(ga.map(([c, x, y, z]) => ({exponents: [x, y, z], coefficient: BigInt(c)})));
      const a = polynomialFromTerms(aa.map(([c, x, y, z]) => ({exponents: [x, y, z], coefficient: BigInt(c)})));
      const b = polynomialFromTerms(bb.map(([c, x, y, z]) => ({exponents: [x, y, z], coefficient: BigInt(c)})));
      if (g.size === 0 || a.size === 0 || b.size === 0) return;
      if (!certifiedCoprime(a, b, 12345 + checked)) return;
      checked += 1;
      const expected = primitiveMultivariate(g);
      const result = gcdOf(scaleMultivariate(mul(g, a), BigInt(content), work), mul(g, b));
      expect(same(result, expected)).toBe(true);
      // The gcd divides both inputs and the cofactors multiply back.
      const ga2 = mul(g, a);
      const q = exactDivide(ga2, result, work);
      expect(q).not.toBeNull();
      expect(primitiveKey(mul(q!, result))).toBe(primitiveKey(ga2));
      const first = sortedTerms(result)[0]!;
      expect(first.coefficient > 0n).toBe(true);
      expect(integerContent(result)).toBe(1n);
    }), {seed: 20_261_129, numRuns: 200});
    expect(checked).toBeGreaterThan(5);
  }, 120_000);
});

describe('E2.6a limits and effects', () => {
  it('returns limits before work, and polynomial-work on blow-up with an equal retry', () => {
    const dense = (offset: number): MultivariatePolynomial => {
      let p = P();
      for (let i = 0; i <= 6; i += 1) for (let j = 0; j <= 6 - i; j += 1) p = add(p, P([offset + i * 7 + j + 1, i, j]));
      return p;
    };
    const common = add(mul(X, Y), plus(Z, 3));
    const a = mul(dense(1), common);
    const b = mul(dense(50), common);
    expect(multivariateGcd(a, b, {maximumVariables: 2})).toEqual({kind: 'limit', limit: 'algebra-variables'});
    expect(multivariateGcd(a, b, {maximumDegree: 2})).toEqual({kind: 'limit', limit: 'algebra-degree'});
    expect(multivariateGcd(a, b, {work: new PolynomialWork(500)})).toEqual({kind: 'limit', limit: 'polynomial-work'});
    const retry = multivariateGcd(a, b, {work: new PolynomialWork(Number.POSITIVE_INFINITY)});
    expect(retry.kind).toBe('gcd');
    if (retry.kind === 'gcd') expect(same(retry.gcd, common)).toBe(true);
    expect(multivariateGcd(a, b)).toEqual(retry);
  });

  it('does not depend on a renaming of the variables or on scaling', () => {
    const a = mul(add(mul(X, Y), ONE), plus(X, 2));
    const b = mul(add(mul(X, Y), ONE), plus(Z, 3));
    const g = gcdOf(a, b);
    // Rename x <-> z (the sorted order changes): the gcd is the renamed gcd up to sign.
    const swap = (p: MultivariatePolynomial) => polynomialFromTerms([...p.values()].map((t) => ({exponents: [t.exponents[2]!, t.exponents[1]!, t.exponents[0]!], coefficient: t.coefficient})));
    expect(primitiveKey(gcdOf(swap(a), swap(b)))).toBe(primitiveKey(swap(g)));
    expect(same(gcdOf(scaleMultivariate(a, 7n, work), scaleMultivariate(b, -3n, work)), g)).toBe(true);
  });

  it('does not mutate its inputs and returns frozen results', () => {
    const a = P([1, 2], [-1, 0, 2]); const b = P([1, 1], [-1, 0, 1]);
    const before = primitiveKey(a);
    const r = multivariateGcd(a, b);
    expect(primitiveKey(a)).toBe(before);
    expect(Object.isFrozen(r)).toBe(true);
  });
});
