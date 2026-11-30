import fc from 'fast-check';
import {describe, expect, it} from 'vitest';
import {RealSet} from '../src/index.js';
import type {RealSetPieceInput} from '../src/index.js';
import {compareEndpoints} from '../src/sets/endpoint.js';
import type {RealSetEndpoint} from '../src/sets/endpoint.js';
import * as operations from '../src/sets/operations.js';
import {parseRational} from '../src/core/exact-rational.js';

// E4.1a. The oracle: a point is in the raw union by direct definition on the raw list (no normalisation). Raw
// endpoints are multiples of 1/2, so membership is constant on the open cells between consecutive endpoints and the
// grid of quarter-units covering the range (endpoints, midpoints, one point beyond each end) is a complete decision.

type Raw = {lo: number | null; hi: number | null; loClosed: boolean; hiClosed: boolean}; // endpoints in half-units; null = infinite
const toInput = (r: Raw): RealSetPieceInput => ({
  lo: r.lo === null ? -Infinity : `${r.lo}/2`,
  hi: r.hi === null ? Infinity : `${r.hi}/2`,
  loClosed: r.lo === null ? false : r.loClosed,
  hiClosed: r.hi === null ? false : r.hiClosed
});
const rawHas = (raw: readonly Raw[], q: number): boolean => raw.some((r) => { // q in quarter-units
  const lo = r.lo === null ? null : r.lo * 2;
  const hi = r.hi === null ? null : r.hi * 2;
  return (lo === null || q > lo || (q === lo && r.loClosed)) && (hi === null || q < hi || (q === hi && r.hiClosed));
});
const GRID = Array.from({length: 85}, (_v, i) => i - 42);
const has = (set: RealSet, q: number) => set.contains(`${q}/4`);

const rawPiece = fc.record({
  a: fc.integer({min: -8, max: 8}), b: fc.integer({min: -8, max: 8}),
  loInf: fc.boolean(), hiInf: fc.boolean(), loClosed: fc.boolean(), hiClosed: fc.boolean()
}).map(({a, b, loInf, hiInf, loClosed, hiClosed}): Raw | null => {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const raw: Raw = {lo: loInf ? null : lo, hi: hiInf ? null : hi, loClosed, hiClosed};
  if (!loInf && !hiInf && lo === hi) return {lo, hi, loClosed: true, hiClosed: true};
  return raw;
}).filter((r): r is Raw => r !== null);
const rawList = fc.array(rawPiece, {maxLength: 6});
const build = (raw: readonly Raw[]) => RealSet.from(raw.map(toInput));

/** Independent normal-form validator. */
function assertNormal(set: RealSet) {
  const pieces = set.pieces;
  pieces.forEach((p, i) => {
    if (p.lo.kind === 'infinity') expect(p.loClosed).toBe(false);
    if (p.hi.kind === 'infinity') expect(p.hiClosed).toBe(false);
    const order = compareEndpoints(p.lo, p.hi) as number;
    expect(order < 0 || (order === 0 && p.loClosed && p.hiClosed)).toBe(true);
    if (i > 0) {
      const gap = compareEndpoints(pieces[i - 1]!.hi, p.lo) as number;
      expect(gap < 0 || (gap === 0 && !pieces[i - 1]!.hiClosed && !p.loClosed)).toBe(true);
    }
  });
}

describe('exhaustive membership oracle', () => {
  it('agrees with the raw definition for every operation, with canonical normal forms', () => {
    fc.assert(fc.property(rawList, rawList, (ra, rb) => {
      const A = build(ra);
      const B = build(rb);
      [A, B, A.union(B), A.intersect(B), A.difference(B), A.complement()].forEach(assertNormal);
      let subset = true;
      let same = true;
      for (const q of GRID) {
        const a = rawHas(ra, q);
        const b = rawHas(rb, q);
        expect(has(A, q)).toBe(a);
        expect(has(A.union(B), q)).toBe(a || b);
        expect(has(A.intersect(B), q)).toBe(a && b);
        expect(has(A.difference(B), q)).toBe(a && !b);
        expect(has(A.complement(), q)).toBe(!a);
        if (a && !b) subset = false;
        if (a !== b) same = false;
      }
      expect(A.isSubsetOf(B)).toBe(subset);
      expect(A.equals(B)).toBe(same);
      expect(JSON.stringify(A.toJSON()) === JSON.stringify(B.toJSON())).toBe(same); // canonicity
      expect(A.toString() === B.toString()).toBe(same);
      expect(A.isEmpty()).toBe(GRID.every((q) => !rawHas(ra, q)));
    }), {seed: 4101, numRuns: 300});
  });

  it('satisfies the algebraic laws on normal forms', () => {
    fc.assert(fc.property(rawList, rawList, rawList, (ra, rb, rc) => {
      const [A, B, C] = [build(ra), build(rb), build(rc)];
      const eq = (x: RealSet, y: RealSet) => expect(x.toString()).toBe(y.toString());
      eq(A.union(B), B.union(A));
      eq(A.intersect(B), B.intersect(A));
      eq(A.union(B).union(C), A.union(B.union(C)));
      eq(A.intersect(B).intersect(C), A.intersect(B.intersect(C)));
      eq(A.intersect(B.union(C)), A.intersect(B).union(A.intersect(C)));
      eq(A.union(B.intersect(C)), A.union(B).intersect(A.union(C)));
      eq(A.union(A), A);
      eq(A.intersect(A), A);
      eq(A.union(A.intersect(B)), A);
      eq(A.intersect(A.union(B)), A);
      eq(A.union(B).complement(), A.complement().intersect(B.complement()));
      eq(A.intersect(B).complement(), A.complement().union(B.complement()));
      eq(A.complement().complement(), A);
      eq(A.union(A.complement()), RealSet.all());
      eq(A.intersect(A.complement()), RealSet.empty());
      eq(A.difference(B), A.intersect(B.complement()));
      expect(A.isSubsetOf(A)).toBe(true);
      if (A.isSubsetOf(B) && B.isSubsetOf(A)) expect(A.equals(B)).toBe(true);
    }), {seed: 4102, numRuns: 200});
  });
});

describe('normal form and boundary cases', () => {
  const S = (pieces: [string | number, string | number, boolean, boolean][]) =>
    RealSet.from(pieces.map(([lo, hi, loClosed, hiClosed]) => ({lo, hi, loClosed, hiClosed})));
  it('merges touching pieces only when a side is closed', () => {
    expect(S([[1, 2, true, false], [2, 3, true, true]]).toString()).toBe('[1, 3]');
    expect(S([[1, 2, false, false], [2, 3, false, false]]).toString()).toBe('(1, 2) ∪ (2, 3)');
    expect(S([[1, 2, false, false], [2, 2, true, true], [2, 3, false, false]]).toString()).toBe('(1, 3)');
    expect(S([[1, 3, true, false], [1, 3, true, true]]).toString()).toBe('[1, 3]');
    expect(S([[1, 3, false, false], [1, 1, true, true]]).toString()).toBe('[1, 3)');
    expect(S([[1, 3, false, true], [3, 3, true, true]]).toString()).toBe('(1, 3]');
    expect(S([[1, 2, true, true], [2, 3, false, true]]).toString()).toBe('[1, 3]');
    expect(S([[1, 1, true, true], [1, 2, false, false]]).toString()).toBe('[1, 2)');
  });
  it('complements points, the empty set and the whole line', () => {
    expect(RealSet.point(2).complement().toString()).toBe('(-Infinity, 2) ∪ (2, Infinity)');
    expect(RealSet.empty().complement().toString()).toBe('(-Infinity, Infinity)');
    expect(RealSet.all().complement().isEmpty()).toBe(true);
    expect(RealSet.empty().toString()).toBe('∅');
  });
  it('rejects invalid pieces and infinite points', () => {
    expect(() => RealSet.point(Infinity)).toThrow(RangeError);
    expect(() => RealSet.interval(Infinity, Infinity)).toThrow(RangeError);
    expect(() => RealSet.interval(Infinity, 5)).toThrow(RangeError);
    expect(() => RealSet.interval(5, -Infinity)).toThrow(RangeError);
    expect(() => RealSet.interval(-Infinity, 0, {loClosed: true})).toThrow(RangeError);
    expect(() => RealSet.interval(2, 1)).toThrow(RangeError);
    expect(() => RealSet.interval(1, 1, {loClosed: false})).toThrow(RangeError);
    expect(RealSet.interval(1, 1).toString()).toBe('{1}');
    expect(RealSet.interval(-0, 0).toString()).toBe('{0}');
    expect(RealSet.point(-0).contains(0)).toBe(true);
    expect(() => new (RealSet as unknown as new (x: unknown) => unknown)({})).toThrow(TypeError);
    expect(() => RealSet.from([null as never])).toThrow(TypeError);
  });
});

describe('endpoint inputs', () => {
  it('reads numbers as the shortest decimal, like every other operation', () => {
    expect(RealSet.point(0.1).equals(RealSet.point('1/10'))).toBe(true);
    expect(RealSet.interval(0.1, Infinity, {loClosed: false}).contains('1/10')).toBe(false);
    expect(RealSet.interval(0.1, Infinity, {loClosed: false}).contains('0.10000000000000001')).toBe(true);
    const half = [0.5, '1/2', '0.5', ' .5 ', {numerator: 1n, denominator: 2n}, {numerator: 2n, denominator: 4n}, {numerator: -2n, denominator: -4n}];
    for (const form of half) expect(RealSet.point(form as never).toString(), String(form)).toBe('{1/2}');
    expect(RealSet.point('5e-1').toString()).toBe('{1/2}');
    expect(RealSet.point('1E2').toString()).toBe('{100}');
  });
  it('is exact where floats are not', () => {
    const two53 = 2n ** 53n;
    expect(RealSet.point(two53).equals(RealSet.point(two53 + 1n))).toBe(false);
    expect(RealSet.point('1/3').equals(RealSet.point('33333333333333333/100000000000000000'))).toBe(false);
    expect(RealSet.interval(two53, two53 + 1n).contains(two53 + 1n)).toBe(true);
    expect(RealSet.interval(two53, two53 + 1n, {hiClosed: false}).contains(two53 + 1n)).toBe(false);
  });
  it('copies an ExactRational so later mutation cannot change the set', () => {
    const value = {numerator: 1n, denominator: 3n};
    const set = RealSet.point(value);
    (value as {numerator: bigint}).numerator = 5n;
    expect(set.toString()).toBe('{1/3}');
  });
  it('keeps malformed, bound and zero apart', () => {
    expect(() => RealSet.point('abc')).toThrow(/not an exact rational/);
    expect(() => RealSet.point('1/0')).toThrow(RangeError);
    expect(() => RealSet.point('1e5000')).toThrow(/size bound/);
    expect(RealSet.point('0e5000').toString()).toBe('{0}');
    expect(() => RealSet.point(NaN)).toThrow(TypeError);
    expect(() => RealSet.point(true as never)).toThrow(TypeError);
    expect(() => RealSet.point({} as never)).toThrow(TypeError);
    expect(() => RealSet.point('')).toThrow(RangeError);
    expect(() => RealSet.point(2).contains(NaN)).toThrow(TypeError);
    expect(() => RealSet.point(2).contains(Infinity)).toThrow(RangeError);
    expect(parseRational(2 ** 0.5).kind).toBe('ok');
  });
});

describe('printing and JSON', () => {
  it('prints the documented forms', () => {
    const set = RealSet.from([
      {lo: -Infinity, hi: 2}, {lo: 3, hi: 5}, {lo: '-1/3', hi: '-1/3'}, {lo: 7, hi: Infinity, loClosed: false}
    ]);
    expect(set.toString()).toBe('(-Infinity, 2] ∪ [3, 5] ∪ (7, Infinity)');
    expect(RealSet.interval(-Infinity, 2, {hiClosed: false}).union(RealSet.interval(3, 5)).toString()).toBe('(-Infinity, 2) ∪ [3, 5]');
    expect(RealSet.from([{lo: '-1/3', hi: '2/3'}, {lo: 4, hi: 4}]).toString()).toBe('[-1/3, 2/3] ∪ {4}');
    expect(RealSet.from([{lo: '-1/3', hi: '2/3', hiClosed: false}, {lo: 4, hi: 4}]).toTex()).toBe('[-\\frac{1}{3}, \\frac{2}{3}) \\cup \\{4\\}');
    expect(RealSet.all().toTex()).toBe('(-\\infty, \\infty)');
    expect(RealSet.empty().toTex()).toBe('\\varnothing');
  });

  it('round-trips and rejects malformed documents strictly', () => {
    const set = RealSet.from([{lo: -Infinity, hi: '-1/3'}, {lo: 2, hi: 2}, {lo: '5/2', hi: Infinity}]);
    expect(RealSet.fromJSON(JSON.parse(JSON.stringify(set))).equals(set)).toBe(true);
    expect(RealSet.fromJSON(set.toJSON()).toString()).toBe(set.toString());
    const doc = set.toJSON() as unknown as {pieces: {lo: Record<string, unknown>}[]};
    const bad = (mutate: (copy: typeof doc) => unknown, error: ErrorConstructor) => {
      const copy = JSON.parse(JSON.stringify(set));
      expect(() => RealSet.fromJSON(mutate(copy) ?? copy), String(error)).toThrow(error);
    };
    bad((c) => { (c as unknown as Record<string, unknown>).extra = 1; }, TypeError);
    bad((c) => { (c as unknown as {version: number}).version = 2; }, TypeError);
    bad((c) => { (c as unknown as {kind: string}).kind = 'set'; }, TypeError);
    bad((c) => { c.pieces[1]!.lo.kind = 'algebraic'; }, TypeError);
    bad((c) => { c.pieces[1]!.lo.numerator = '0x10'; }, TypeError);
    bad((c) => { c.pieces[1]!.lo.numerator = ''; }, TypeError);
    bad((c) => { c.pieces[1]!.lo.numerator = ' 1'; }, TypeError);
    bad((c) => { c.pieces[1]!.lo.denominator = '0'; }, RangeError);
    bad((c) => { c.pieces[1]!.lo.extra = true; }, TypeError);
    bad((c) => { (c.pieces[1] as unknown as {loClosed: unknown}).loClosed = 1; }, TypeError);
    bad((c) => { (c.pieces[0] as unknown as {hiClosed: boolean}).hiClosed = false; (c.pieces[0] as unknown as {loClosed: boolean}).loClosed = true; }, RangeError);
    expect(() => RealSet.fromJSON(null)).toThrow(TypeError);
    expect(() => RealSet.fromJSON({kind: 'real-set', version: 1, pieces: 3})).toThrow(TypeError);
    // A non-reduced rational is accepted and reduced.
    expect(RealSet.fromJSON({kind: 'real-set', version: 1, pieces: [{lo: {kind: 'rational', numerator: '2', denominator: '4'}, loClosed: true, hi: {kind: 'rational', numerator: '1', denominator: '1'}, hiClosed: true}]}).toString()).toBe('[1/2, 1]');
  });

  it('is immutable and never mutates operands', () => {
    const a = RealSet.interval(0, 2);
    const b = RealSet.interval(1, 3);
    const before = [a.toString(), b.toString()];
    a.union(b); a.intersect(b); a.difference(b); a.complement();
    expect([a.toString(), b.toString()]).toEqual(before);
    expect(Object.isFrozen(a)).toBe(true);
    expect(Object.isFrozen(a.pieces)).toBe(true);
    expect(Object.isFrozen(a.pieces[0])).toBe(true);
    expect(Object.isFrozen(a.pieces[0]!.lo)).toBe(true);
    expect(() => { (a.pieces as unknown as unknown[]).push(1); }).toThrow(TypeError);
    expect(() => a.union({} as never)).toThrow(TypeError);
  });
});

describe('the comparator is a real parameter of the internal algebra', () => {
  it('gives the same answers through a counting comparator', () => {
    let calls = 0;
    const counting = (l: RealSetEndpoint, r: RealSetEndpoint) => { calls += 1; return compareEndpoints(l, r) as -1 | 0 | 1; };
    const a = RealSet.from([{lo: 0, hi: 2}, {lo: 5, hi: 6}]).pieces;
    const b = RealSet.from([{lo: 1, hi: 5, hiClosed: false}]).pieces;
    const viaCounting = operations.union(a, b, counting);
    expect(calls).toBeGreaterThan(0);
    expect(viaCounting).toEqual(operations.union(a, b, counting));
    expect(operations.intersect(a, b, counting)).toEqual(RealSet.from([{lo: 1, hi: 2}]).pieces);
    calls = 0;
    operations.complement(a); // no comparison at all
    expect(calls).toBe(0);
  });
});
