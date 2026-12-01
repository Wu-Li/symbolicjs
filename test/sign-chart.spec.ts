import fc from 'fast-check';
import {describe, expect, it} from 'vitest';
import {CountingWork, compareEndpoints} from '../src/sets/endpoint.js';
import {RealSet} from '../src/index.js';
import {polynomialSignSet, signChartSet} from '../src/inequalities/sign-chart.js';
import type {Relation} from '../src/inequalities/sign-chart.js';

// E4.2 sign chart. Independent oracle: polynomials built from KNOWN factors (rational linear factors and x^2 - d for non-square d),
// membership decided by exact integer arithmetic on the known factored form at a fine rational grid, never through Sturm sequences.

const P = (...c: number[]) => c.map(BigInt);
const run = (obligations: {polynomial: bigint[]; relation: Relation}[], budget = 50_000_000) => signChartSet(obligations, new CountingWork(budget));
const setOf = (obligations: {polynomial: bigint[]; relation: Relation}[], budget?: number) => {
  const r = run(obligations, budget);
  if (r.kind !== 'set') throw new Error(JSON.stringify(r));
  return r.value;
};
const RELATIONS: Relation[] = ['positive', 'nonnegative', 'negative', 'nonpositive', 'zero', 'nonzero'];
const admits = (relation: Relation, sign: number) => ({
  positive: sign > 0, nonnegative: sign >= 0, negative: sign < 0, nonpositive: sign <= 0, zero: sign === 0, nonzero: sign !== 0
})[relation];

function assertNormal(set: RealSet) {
  set.pieces.forEach((p, i) => {
    const order = compareEndpoints(p.lo, p.hi) as number;
    expect(order < 0 || (order === 0 && p.loClosed && p.hiClosed)).toBe(true);
    if (p.lo.kind === 'infinity') expect(p.loClosed).toBe(false);
    if (p.hi.kind === 'infinity') expect(p.hiClosed).toBe(false);
    if (i > 0) {
      const gap = compareEndpoints(set.pieces[i - 1]!.hi, p.lo) as number;
      expect(gap < 0 || (gap === 0 && !set.pieces[i - 1]!.hiClosed && !p.loClosed)).toBe(true);
    }
  });
}

/** A polynomial from known factors: scale * prod (x - r)^m * prod (x^2 - d)^k; exact evaluation at p/q. */
interface Known {rationals: [number, number][]; quadratics: [number, number][]; scale: number}
function coefficients(k: Known): bigint[] {
  let poly: bigint[] = [BigInt(k.scale)];
  const times = (f: bigint[]) => { const out = Array.from({length: poly.length + f.length - 1}, () => 0n); poly.forEach((a, i) => f.forEach((b, j) => { out[i + j] = out[i + j]! + a * b; })); poly = out; };
  for (const [r, m] of k.rationals) for (let i = 0; i < m; i += 1) times([BigInt(-r), 1n]);
  for (const [d, m] of k.quadratics) for (let i = 0; i < m; i += 1) times([BigInt(-d), 0n, 1n]);
  return poly;
}
/** Exact sign at x = p/64 (all factors evaluated by integer arithmetic). */
function knownSign(k: Known, p: number): number {
  let sign = Math.sign(k.scale);
  for (const [r, m] of k.rationals) sign *= Math.sign(p - r * 64) ** m || 0;
  for (const [d, m] of k.quadratics) sign *= Math.sign(p * p - d * 4096) ** m || 0;
  return sign;
}

const knownArb = fc.record({
  roots: fc.uniqueArray(fc.integer({min: -5, max: 5}), {maxLength: 3}),
  mult: fc.array(fc.integer({min: 1, max: 3}), {minLength: 3, maxLength: 3}),
  quad: fc.uniqueArray(fc.constantFrom(2, 3, 5, 6, 7), {maxLength: 2}),
  qmult: fc.array(fc.integer({min: 1, max: 2}), {minLength: 2, maxLength: 2}),
  scale: fc.constantFrom(-3, -1, 1, 2)
}).map((r): Known => ({
  rationals: r.roots.map((x, i) => [x, r.mult[i]!] as [number, number]),
  quadratics: r.quad.map((d, i) => [d, r.qmult[i]!] as [number, number]),
  scale: r.scale
})).filter((k) => k.rationals.length + k.quadratics.length > 0);

describe('known answers by construction (independent of Sturm)', () => {
  it('agrees with exact evaluation of the known factors on a fine rational grid, for every relation', () => {
    fc.assert(fc.property(knownArb, fc.constantFrom(...RELATIONS), (k, relation) => {
      const set = setOf([{polynomial: coefficients(k), relation}]);
      assertNormal(set);
      for (let p = -12 * 64; p <= 12 * 64; p += 1) {
        expect(set.contains(`${p}/64`), `${relation} at ${p}/64 of ${JSON.stringify(k)}`).toBe(admits(relation, knownSign(k, p)));
      }
      // Each root endpoint: exact rationals are integers where the polynomial vanishes; closedness matches the relation at a root.
      for (const piece of set.pieces) {
        for (const [e, closed] of [[piece.lo, piece.loClosed], [piece.hi, piece.hiClosed]] as const) {
          if (e.kind === 'infinity') continue;
          expect(closed, `closedness of ${String(e)}`).toBe(admits(relation, 0));
        }
      }
    }), {seed: 4401, numRuns: 120});
  });

  it('combines several obligations into one set and keeps every polynomial\'s own sign', () => {
    fc.assert(fc.property(knownArb, knownArb, fc.constantFrom(...RELATIONS), fc.constantFrom(...RELATIONS), (a, b, ra, rb) => {
      const set = setOf([{polynomial: coefficients(a), relation: ra}, {polynomial: coefficients(b), relation: rb}]);
      assertNormal(set);
      for (let p = -12 * 64; p <= 12 * 64; p += 3) {
        expect(set.contains(`${p}/64`)).toBe(admits(ra, knownSign(a, p)) && admits(rb, knownSign(b, p)));
      }
    }), {seed: 4402, numRuns: 60});
  });
});

describe('fixtures', () => {
  it('keeps the sign of each polynomial (no primitive-part normalisation of the sampled polynomial)', () => {
    expect(setOf([{polynomial: P(1, 0, -1), relation: 'positive'}]).toString()).toBe('(-1, 1)');
    expect(setOf([{polynomial: P(-1, 0, 1), relation: 'positive'}]).toString()).toBe('(-Infinity, -1) ∪ (1, Infinity)');
    expect(setOf([{polynomial: P(1, 0, -1), relation: 'positive'}, {polynomial: P(-1, 0, 1), relation: 'positive'}]).isEmpty()).toBe(true);
    expect(setOf([{polynomial: P(1, 0, -1), relation: 'nonnegative'}, {polynomial: P(-1, 0, 1), relation: 'nonnegative'}]).toString()).toBe('{-1} ∪ {1}');
  });

  it('handles every relation on x^2 - 2, x^4, (x-1)^2 (x+1), x^5 - x - 1 and the degenerate polynomials', () => {
    expect(setOf([{polynomial: P(-2, 0, 1), relation: 'nonpositive'}]).contains('7/5')).toBe(true);
    expect(setOf([{polynomial: P(-2, 0, 1), relation: 'nonpositive'}]).contains('3/2')).toBe(false);
    expect(setOf([{polynomial: P(0, 0, 0, 0, 1), relation: 'nonzero'}]).toString()).toBe('(-Infinity, 0) ∪ (0, Infinity)');
    expect(setOf([{polynomial: P(0, 0, 0, 0, 1), relation: 'zero'}]).toString()).toBe('{0}');
    expect(setOf([{polynomial: P(0, 0, 0, 0, 1), relation: 'positive'}]).toString()).toBe('(-Infinity, 0) ∪ (0, Infinity)');
    expect(setOf([{polynomial: P(1, -1, -1, 1), relation: 'nonnegative'}]).toString()).toBe('[-1, Infinity)'); // (x-1)^2 (x+1)
    expect(setOf([{polynomial: P(1, -1, -1, 1), relation: 'positive'}]).toString()).toBe('(-1, 1) ∪ (1, Infinity)');
    expect(setOf([{polynomial: P(-1, -1, 0, 0, 0, 1), relation: 'negative'}]).contains(1)).toBe(true);
    expect(setOf([{polynomial: P(-1, -1, 0, 0, 0, 1), relation: 'negative'}]).contains(2)).toBe(false);
    expect(setOf([{polynomial: P(0), relation: 'zero'}]).toString()).toBe('(-Infinity, Infinity)');
    expect(setOf([{polynomial: P(0), relation: 'positive'}]).isEmpty()).toBe(true);
    expect(setOf([{polynomial: P(5), relation: 'positive'}]).toString()).toBe('(-Infinity, Infinity)');
    expect(setOf([{polynomial: P(-5), relation: 'nonnegative'}]).isEmpty()).toBe(true);
    expect(setOf([{polynomial: P(1, 0, 1), relation: 'positive'}]).toString()).toBe('(-Infinity, Infinity)'); // no real roots
    expect(setOf([{polynomial: P(1, 0, 1), relation: 'negative'}]).isEmpty()).toBe(true);
    expect(setOf([]).toString()).toBe('(-Infinity, Infinity)');
  });

  it('shares roots across polynomials with one endpoint object per root', () => {
    const set = setOf([{polynomial: P(-2, 0, 1), relation: 'nonzero'}, {polynomial: P(2, 0, -1), relation: 'nonzero'}, {polynomial: P(-4, 0, 2), relation: 'nonzero'}]);
    expect(set.pieces).toHaveLength(3);
    expect(set.pieces[0]!.hi).toBe(set.pieces[1]!.lo); // the very same endpoint object
    expect(set.pieces[1]!.hi).toBe(set.pieces[2]!.lo);
  });

  it('is a limit under a forced small budget, monotone in the budget, and never a wrong set', () => {
    const quintic = [{polynomial: P(-1, -1, 0, 0, 0, 1), relation: 'positive' as Relation}];
    const reference = setOf(quintic).toString();
    let decided = -1;
    for (const budget of [0, 1, 10, 100, 1_000, 10_000, 100_000, 1_000_000, 10_000_000]) {
      const r = run(quintic, budget);
      if (r.kind === 'limit') { expect(decided, `budget ${budget}`).toBe(-1); expect(r.limit).toBe('polynomial-work'); } else {
        expect(r.value.toString()).toBe(reference);
        if (decided < 0) decided = budget;
      }
    }
    expect(decided).toBeGreaterThan(0);
    expect(polynomialSignSet(P(-2, 0, 1), 'zero', new CountingWork(3)).kind).toBe('limit');
  });

  it('reports size bounds as a limit', () => {
    const big = [{polynomial: Array.from({length: 300}, () => 1n), relation: 'positive' as Relation}];
    expect(run(big)).toMatchObject({kind: 'limit', limit: 'algebra-degree'});
    const wide = [{polynomial: [1n << 5000n, 1n], relation: 'positive' as Relation}];
    expect(run(wide)).toMatchObject({kind: 'limit', limit: 'algebra-degree'});
  });
});
