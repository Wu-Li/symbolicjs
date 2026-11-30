import fc from 'fast-check';
import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {RealSet, RealSetComparisonError, algebraicRoot, EndpointBudgetError, importsymbolicjs} from '../src/index.js';
import type {AlgebraicEndpoint, RealSetEndpoint} from '../src/index.js';
import {CountingWork, compareEndpoints, defineExtensionEndpoint, equalEndpoints} from '../src/sets/endpoint.js';
import type {ExtensionEndpoint, OpenInterval, WorkCounter} from '../src/sets/endpoint.js';
import {containsTri, equalsTri, operate, subsetTri} from '../src/sets/real-set.js';
import type {SetOperand, SetOutcome} from '../src/sets/real-set.js';
import type {ExactRational} from '../src/core/exact-rational.js';

// E4.1b. Oracles: exact integer references for algebraic order (squares and cubes), stub extension endpoints with hidden
// exact values for the partial construction (the truth is computed from the hidden values, not by the code under test),
// the complete cell oracle, forced budgets, and hand-checked mutants.

const alg = (coefficients: (number | string | bigint)[], index: number) => algebraicRoot(coefficients, {index}) as AlgebraicEndpoint;
const SQRT2 = alg([-2, 0, 1], 1);
const q = (n: number, d = 1): ExactRational => ({numerator: BigInt(n), denominator: BigInt(d)});
const ratEndpoint = (n: number, d = 1) => ({kind: 'rational', value: q(n, d)}) as RealSetEndpoint;
const cmp = (a: RealSetEndpoint, b: RealSetEndpoint, budget = 1_000_000) => compareEndpoints(a, b, new CountingWork(budget));

describe('the epic acceptance: -sqrt(2), +sqrt(2) and equal descriptions', () => {
  it('orders the two roots of x^2 - 2 and keeps them unequal', () => {
    const negative = alg([-2, 0, 1], 0);
    expect(cmp(negative, SQRT2)).toBe(-1);
    expect(cmp(SQRT2, negative)).toBe(1);
    expect(RealSet.point(negative).equals(RealSet.point(SQRT2))).toBe(false);
    expect(RealSet.interval(negative, SQRT2).contains(0)).toBe(true);
    expect(RealSet.interval(negative, SQRT2).contains(2)).toBe(false);
    expect(RealSet.interval(negative, SQRT2, {hiClosed: false}).contains(SQRT2)).toBe(false);
    expect(RealSet.interval(negative, SQRT2).contains(SQRT2)).toBe(true);
  });

  it('gives one endpoint for every description of the same root, with an identical bracket', () => {
    const descriptions: AlgebraicEndpoint[] = [
      SQRT2,
      algebraicRoot([-4, 0, 2], {index: 1}) as AlgebraicEndpoint,
      algebraicRoot([10, -2, -5, 1], {isolating: ['1', '2']}) as AlgebraicEndpoint, // (x - 5)(x^2 - 2)
      algebraicRoot([10, -2, -5, 1], {index: 1}) as AlgebraicEndpoint, // roots: -sqrt2, sqrt2, 5
      algebraicRoot([-2, 0, 1], {isolating: ['7/5', '3/2']}) as AlgebraicEndpoint
    ];
    const reference = descriptions[0]!;
    for (const endpoint of descriptions) {
      expect(endpoint.coefficients).toEqual(reference.coefficients);
      expect(endpoint.index).toBe(reference.index);
      expect(equalEndpoints(endpoint, reference)).toBe(true);
      expect(JSON.stringify(endpoint.enclosure(), (_k, v) => (typeof v === 'bigint' ? v.toString() : v)))
        .toBe(JSON.stringify(reference.enclosure(), (_k, v) => (typeof v === 'bigint' ? v.toString() : v)));
      expect(RealSet.point(endpoint).equals(RealSet.point(reference))).toBe(true);
      expect(endpoint.toString()).toBe(reference.toString());
    }
  });

  it('selects the right irreducible factor and rejects ambiguous or wrong selectors', () => {
    expect(String(algebraicRoot([10, -2, -5, 1], {isolating: ['1', '2']}))).toBe(String(SQRT2));
    expect(algebraicRoot([10, -2, -5, 1], {index: 2}).kind).toBe('rational'); // the root 5
    expect(() => algebraicRoot([10, -2, -5, 1], {isolating: ['-2', '2']})).toThrow(RangeError); // two roots
    expect(() => algebraicRoot([-2, 0, 1], {isolating: ['3', '4']})).toThrow(RangeError); // none
    expect(() => algebraicRoot([-2, 0, 1], {index: 2})).toThrow(RangeError);
    expect(() => algebraicRoot([-2, 0, 1], {index: -1})).toThrow(RangeError);
    expect(() => algebraicRoot([-2, 0, 1], {} as never)).toThrow(TypeError);
    expect(() => algebraicRoot([-2, 0, 1], {index: 0, isolating: ['1', '2']} as never)).toThrow(TypeError);
    expect(() => algebraicRoot([5], {index: 0})).toThrow(RangeError);
    expect(() => algebraicRoot(['x' as never], {index: 0})).toThrow(TypeError);
    // A root that sits exactly on an isolating end is handled.
    expect(algebraicRoot([-2, 1], {isolating: ['2', '3']}).kind).toBe('rational');
  });
});

describe('order against exact integer references', () => {
  it('orders sqrt(2) against every rational p/q by the sign of p^2 - 2 q^2', () => {
    fc.assert(fc.property(fc.integer({min: -200, max: 200}), fc.integer({min: 1, max: 120}), (p, d) => {
      const expected = p <= 0 ? 1 : p * p - 2 * d * d > 0 ? -1 : 1; // rational r < sqrt2  =>  sqrt2 > r  (compare(sqrt2, r) = 1)
      const order = cmp(SQRT2, ratEndpoint(p, d));
      expect(order).toBe(expected);
    }), {seed: 4301, numRuns: 400});
    expect(cmp(SQRT2, ratEndpoint(7, 5))).toBe(1);
    expect(cmp(SQRT2, ratEndpoint(99, 70))).toBe(-1);
    expect(cmp(alg([-2, 0, 0, 1], 0), ratEndpoint(5, 4))).toBe(1); // cbrt(2) > 5/4
  });

  it('orders algebraic numbers against each other as the known values do', () => {
    const phi = alg([-1, -1, 1], 1); // golden ratio
    const psi = alg([-1, -1, 1], 0);
    const sqrt3 = alg([-3, 0, 1], 1);
    const cbrt2 = alg([-2, 0, 0, 1], 0);
    const ordered = [psi, alg([-2, 0, 1], 0), cbrt2, SQRT2, phi, sqrt3];
    const values = [-0.618, -1.414, 1.26, 1.414, 1.618, 1.732];
    const sorted = [...ordered.keys()].sort((a, b) => values[a]! - values[b]!);
    for (let i = 0; i < sorted.length; i += 1) {
      for (let j = 0; j < sorted.length; j += 1) {
        const expected = Math.sign(values[sorted[i]!]! - values[sorted[j]!]!);
        expect(cmp(ordered[sorted[i]!]!, ordered[sorted[j]!]!)).toBe(expected);
        expect(cmp(ordered[sorted[j]!]!, ordered[sorted[i]!]!)).toBe(expected === 0 ? 0 : -expected);
      }
    }
  });

  it('decides the exact midpoint of the stored bracket and a bracket end at a small budget (the dyadic livelock regression)', () => {
    const {lo, hi} = SQRT2.enclosure();
    const mid = {numerator: lo.numerator * hi.denominator + hi.numerator * lo.denominator, denominator: 2n * lo.denominator * hi.denominator};
    expect(compareEndpoints(SQRT2, {kind: 'rational', value: mid} as RealSetEndpoint, new CountingWork(100_000))).not.toBe('undecided');
    expect(compareEndpoints(SQRT2, {kind: 'rational', value: lo} as RealSetEndpoint, new CountingWork(0))).toBe(1);
    expect(compareEndpoints(SQRT2, {kind: 'rational', value: hi} as RealSetEndpoint, new CountingWork(0))).toBe(-1);
  });
});

describe('forced budgets', () => {
  const CLOSE = alg([-2n * 10n ** 24n - 1n, 0n, 10n ** 24n], 1);
  it('is irreducible and orders close roots only with enough work, monotonically', () => {
    expect(CLOSE.coefficients.length).toBe(3);
    let previous: ReturnType<typeof compareEndpoints> | null = null;
    let decidedAt = -1;
    for (let budget = 0; budget <= 2 ** 22; budget = budget === 0 ? 1 : budget * 2) {
      const order = compareEndpoints(SQRT2, CLOSE, new CountingWork(budget));
      expect(order === 'undecided' || order === -1, `budget ${budget}`).toBe(true);
      if (previous !== null && previous !== 'undecided') expect(order).toBe(previous);
      if (order !== 'undecided' && decidedAt < 0) decidedAt = budget;
      previous = order;
    }
    expect(decidedAt).toBeGreaterThan(0);
    expect(cmp(SQRT2, CLOSE)).toBe(-1); // default-scale budget decides
    expect(compareEndpoints(SQRT2, CLOSE, new CountingWork(0))).toBe('undecided');
  });

  it('throws RealSetComparisonError publicly and returns a sound partial internally', () => {
    expect(() => RealSet.interval(SQRT2, CLOSE, {maxWork: 3})).toThrowError(RealSetComparisonError);
    try { RealSet.interval(SQRT2, CLOSE, {maxWork: 3}); } catch (error) {
      expect((error as RealSetComparisonError).code).toBe('undecided-comparison');
      expect(error).toBeInstanceOf(RangeError);
      expect((error as RealSetComparisonError).endpoints[0]).toContain('root(');
    }
    const built = RealSet.interval(SQRT2, CLOSE);
    expect(built.contains(1)).toBe(false);
    const A = RealSet.interval(0, SQRT2);
    const B = RealSet.interval(CLOSE, 5);
    const exact = operate('union', A, B, {maxWork: 1_000_000});
    expect(exact.kind).toBe('set');
    const partial = operate('union', A, B, {maxWork: 2});
    expect(partial.kind).toBe('partial');
    if (partial.kind === 'partial') {
      expect(partial.inside.contains(1)).toBe(true);
      expect(partial.inside.contains(6)).toBe(false);
      const {lo, hi} = SQRT2.enclosure();
      expect(partial.undecided.contains({numerator: lo.numerator * hi.denominator + hi.numerator * lo.denominator, denominator: 2n * lo.denominator * hi.denominator})).toBe(true);
      expect(partial.undecided.contains(lo)).toBe(false); // an open enclosure end is decided (inside or outside, not uncertain)
      expect(partial.undecided.contains(1)).toBe(false);
    }
  });
});

// ---- Stub extension endpoints with hidden exact values ----

let kindCounter = 0;
interface Stub extends ExtensionEndpoint {readonly hidden: ExactRational; readonly calls: number}
function stub(value: ExactRational, halfWidth: ExactRational, hard: boolean, kind = 'stub'): Stub {
  const lo = {numerator: value.numerator * halfWidth.denominator - halfWidth.numerator * value.denominator, denominator: value.denominator * halfWidth.denominator};
  const hi = {numerator: value.numerator * halfWidth.denominator + halfWidth.numerator * value.denominator, denominator: value.denominator * halfWidth.denominator};
  const norm = (r: ExactRational) => { let a = r.numerator < 0n ? -r.numerator : r.numerator; let b = r.denominator; while (b) [a, b] = [b, a % b]; return {numerator: r.numerator / (a || 1n), denominator: r.denominator / (a || 1n)}; };
  const enclosure: OpenInterval = {lo: norm(lo), hi: norm(hi)};
  const id = `${value.numerator}/${value.denominator}#${kindCounter++}`;
  const state = {calls: 0};
  const self: Stub = {
    kind, hidden: value, get calls() { return state.calls; },
    enclosure: () => enclosure,
    enclose(width: ExactRational, work: WorkCounter): OpenInterval | null {
      state.calls += 1;
      if (hard || !work.charge(1)) return null;
      // centred interval of span width/2 around the hidden value
      const d = {numerator: width.numerator, denominator: width.denominator * 4n};
      return {
        lo: norm({numerator: value.numerator * d.denominator - d.numerator * value.denominator, denominator: value.denominator * d.denominator}),
        hi: norm({numerator: value.numerator * d.denominator + d.numerator * value.denominator, denominator: value.denominator * d.denominator})
      };
    },
    sameValue: () => undefined,
    toString: () => `stub(${id})`,
    toTex: () => `\\text{stub}`,
    toJSON: () => ({kind, id})
  } as Stub;
  return defineExtensionEndpoint(self);
}

describe('stub extension endpoints (dispatcher contract)', () => {
  it('never calls enclose on a strictly disjoint pair, is exactly antisymmetric and compares different kinds by enclosures', () => {
    const a = stub(q(1), q(1, 100), false);
    const b = stub(q(3), q(1, 100), false, 'other');
    expect(cmp(a, b)).toBe(-1);
    expect(cmp(b, a)).toBe(1);
    expect(a.calls + b.calls).toBe(0);
    const near = stub(q(1) , q(1, 10), false);
    for (const [x, y] of [[a, near], [near, a], [a, ratEndpoint(1)], [ratEndpoint(1), a], [a, ratEndpoint(2)]] as [RealSetEndpoint, RealSetEndpoint][]) {
      const forward = compareEndpoints(x, y, new CountingWork(500));
      const backward = compareEndpoints(y, x, new CountingWork(500));
      expect(backward).toBe(forward === 'undecided' ? 'undecided' : forward === 0 ? 0 : -forward);
    }
    const before = a.calls;
    expect(cmp(a, ratEndpoint(2))).toBe(-1);
    expect(a.calls).toBe(before); // 1 + 1/100 < 2: decided from the stored enclosure
  });

  it('never decides equal values and ends undecided at the budget', () => {
    const a = stub(q(1), q(1, 10), false);
    expect(compareEndpoints(a, ratEndpoint(1), new CountingWork(100))).toBe('undecided');
    expect(compareEndpoints(a, stub(q(1), q(1, 10), false, 'other'), new CountingWork(100))).toBe('undecided');
    expect(compareEndpoints(stub(q(1), q(1, 10), true), ratEndpoint(1), new CountingWork(100))).toBe('undecided');
  });

  it('refuses a JSON-shaped extension endpoint and a bad kind', () => {
    expect(() => RealSet.point({kind: 'algebraic', coefficients: ['-2', '0', '1'], index: 1} as never)).toThrow(TypeError);
    expect(() => defineExtensionEndpoint({kind: 'rational'} as never)).toThrow(TypeError);
    expect(compareEndpoints(ratEndpoint(1), ratEndpoint(1, 2))).toBe(1);
  });

  it('rejects an enclose result that violates the contract', () => {
    const base = stub(q(1), q(1, 10), false);
    const bad = defineExtensionEndpoint({...base, enclose: () => ({lo: q(0), hi: q(100)}), sameValue: () => undefined, kind: 'bad', toJSON: () => ({kind: 'bad'})} as ExtensionEndpoint);
    expect(compareEndpoints(bad, ratEndpoint(1), new CountingWork(100))).toBe('undecided');
  });
});

// ---- The partial construction against independent truth ----

type RawPiece = {lo: number; hi: number; loClosed: boolean; hiClosed: boolean; loStub: number; hiStub: number}; // endpoints in half-units; stub: 0 plain, 1 easy stub, 2 hard stub
const rawPiece = fc.record({
  a: fc.integer({min: -6, max: 6}), b: fc.integer({min: -6, max: 6}), loClosed: fc.boolean(), hiClosed: fc.boolean(),
  loStub: fc.integer({min: 0, max: 2}), hiStub: fc.integer({min: 0, max: 2})
}).map(({a, b, ...rest}): RawPiece => {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return lo === hi ? {lo, hi, loClosed: true, hiClosed: true, loStub: rest.loStub, hiStub: rest.loStub} : {lo, hi, ...rest};
});
const rawList = fc.array(rawPiece, {maxLength: 4});
const half = (n: number) => q(n, 2);

function stubbed(raw: readonly RawPiece[]): {set: RealSet | null; truth: RealSet; stubs: Stub[]} {
  const stubs: Stub[] = [];
  const endpoint = (n: number, mode: number): RealSetEndpoint | string => {
    if (mode === 0) return `${n}/2`;
    const s = stub(half(n), q(1, 4), mode === 2);
    stubs.push(s);
    return s;
  };
  const truth = RealSet.from(raw.map((r) => ({lo: `${r.lo}/2`, hi: `${r.hi}/2`, loClosed: r.loClosed, hiClosed: r.hiClosed})));
  try {
    const set = RealSet.from(raw.map((r) => {
      const lo = endpoint(r.lo, r.loStub);
      const hi = r.lo === r.hi ? lo : endpoint(r.hi, r.hiStub);
      return {lo: lo as never, hi: hi as never, loClosed: r.loClosed, hiClosed: r.hiClosed};
    }), {maxWork: 50});
    return {set, truth, stubs};
  } catch (error) {
    if (error instanceof RealSetComparisonError) return {set: null, truth, stubs}; // the operand itself is undecided: skipped
    throw error;
  }
}

/** The complete cell oracle: every endpoint, a rational strictly inside each cell between consecutive ones, and one beyond each end. */
function oracleGrid(...sets: RealSet[]): string[] {
  const values = new Set<number>();
  for (const s of sets) for (const p of s.pieces) for (const e of [p.lo, p.hi]) if (e.kind === 'rational') {
    values.add(Number((e as {value: ExactRational}).value.numerator) / Number((e as {value: ExactRational}).value.denominator));
  }
  const sorted = [...values].sort((x, y) => x - y);
  const points: number[] = [];
  if (sorted.length === 0) points.push(0);
  else {
    points.push(sorted[0]! - 1, ...sorted, sorted[sorted.length - 1]! + 1);
    for (let i = 0; i + 1 < sorted.length; i += 1) points.push((sorted[i]! + sorted[i + 1]!) / 2);
  }
  return points.map((x) => String(x));
}

function checkOutcome(outcome: SetOutcome, truth: RealSet, operands: RealSet[], stubs: Stub[]) {
  const grid = oracleGrid(truth, ...(outcome.kind === 'partial' ? [outcome.inside, outcome.undecided] : []), ...operands);
  const enclosures = stubs.map((s) => s.enclosure());
  const stubPoints = enclosures.flatMap((e) => [e.lo, e.hi]).map((r) => String(Number(r.numerator) / Number(r.denominator)));
  for (const x of [...grid, ...stubPoints]) {
    const inTruth = truth.contains(x);
    if (outcome.kind === 'partial') {
      const inside = outcome.inside.contains(x);
      const unknown = outcome.undecided.contains(x);
      if (inside) expect(inTruth, `inside ⊆ truth at ${x}`).toBe(true);
      if (inTruth) expect(inside || unknown, `truth ⊆ inside ∪ undecided at ${x}`).toBe(true);
      expect(inside && unknown, `disjoint at ${x}`).toBe(false);
    } else {
      const decided = containsTri(outcome.value, x, {maxWork: 1_000_000});
      expect(decided === 'undecided' || decided === inTruth, `set outcome at ${x}`).toBe(true);
    }
  }
  if (outcome.kind === 'partial') {
    // tightness: undecided lies within the union of the stubs' open enclosures
    let cover = RealSet.empty();
    for (const e of enclosures) cover = cover.union(RealSet.interval(e.lo, e.hi, {loClosed: false, hiClosed: false}));
    expect(outcome.undecided.isSubsetOf(cover)).toBe(true);
    for (const piece of [...outcome.inside.pieces, ...outcome.undecided.pieces]) {
      expect(piece.lo.kind === 'rational' || piece.lo.kind === 'infinity').toBe(true);
      expect(piece.hi.kind === 'rational' || piece.hi.kind === 'infinity').toBe(true);
    }
  }
}

describe('partial construction against hidden truth', () => {
  it('is sound and tight for every operation (complete cell oracle, seeded)', () => {
    fc.assert(fc.property(rawList, rawList, (ra, rb) => {
      const A = stubbed(ra);
      const B = stubbed(rb);
      if (A.set === null || B.set === null) return;
      const stubs = [...A.stubs, ...B.stubs];
      for (const budget of [0, 3, 60]) {
        checkOutcome(operate('union', A.set, B.set, {maxWork: budget}), A.truth.union(B.truth), [A.truth, B.truth], stubs);
        checkOutcome(operate('intersect', A.set, B.set, {maxWork: budget}), A.truth.intersect(B.truth), [A.truth, B.truth], stubs);
        checkOutcome(operate('difference', A.set, B.set, {maxWork: budget}), A.truth.difference(B.truth), [A.truth, B.truth], stubs);
        checkOutcome(operate('complement', A.set, undefined, {maxWork: budget}), A.truth.complement(), [A.truth], A.stubs);
      }
    }), {seed: 4302, numRuns: 120});
  });

  it('handles the chain case and equal-valued stubs with a sound partial', () => {
    const a = stub(q(1), q(1, 4), true);
    const b = stub(q(1), q(1, 4), true, 'other');
    const c = stub(q(2), q(1, 4), false);
    const A = RealSet.from([{lo: 0, hi: a}]);
    const B = RealSet.from([{lo: b, hi: c}]);
    const out = operate('union', A, B, {maxWork: 5});
    expect(out.kind).toBe('partial'); // a ~ b undecided (equal values, hard), a < c decided
    checkOutcome(out, RealSet.interval(0, 2), [RealSet.interval(0, 1), RealSet.interval(1, 2)], [a, b, c]);
  });

  it('answers the three-valued predicates only when the hidden truth agrees', () => {
    fc.assert(fc.property(rawList, rawList, (ra, rb) => {
      const A = stubbed(ra);
      const B = stubbed(rb);
      if (A.set === null || B.set === null) return;
      for (const budget of [0, 3, 60]) {
        const subset = subsetTri(A.set, B.set, {maxWork: budget});
        const same = equalsTri(A.set, B.set, {maxWork: budget});
        if (subset !== 'undecided') expect(subset).toBe(A.truth.isSubsetOf(B.truth));
        if (same !== 'undecided') expect(same).toBe(A.truth.equals(B.truth));
        for (const x of oracleGrid(A.truth, B.truth)) {
          const inside = containsTri(A.set, x, {maxWork: budget});
          if (inside !== 'undecided') expect(inside).toBe(A.truth.contains(x));
        }
      }
    }), {seed: 4303, numRuns: 120});
  });
});

describe('determinism and operand order', () => {
  it('gives the same status and sufficient budget for swapped union, intersect and equals; single-operand operations make no comparisons', () => {
    const minimum = (run: (budget: number) => boolean) => { for (let n = 0; n < 40; n += 1) if (run(n)) return n; return -1; };
    fc.assert(fc.property(rawList, rawList, (ra, rb) => {
      const A = stubbed(ra);
      const B = stubbed(rb);
      if (A.set === null || B.set === null) return;
      for (const op of ['union', 'intersect'] as const) {
        for (const budget of [0, 2, 8]) {
          const forward = operate(op, A.set, B.set, {maxWork: budget});
          const backward = operate(op, B.set, A.set, {maxWork: budget});
          expect(backward.kind).toBe(forward.kind);
          if (forward.kind === 'partial' && backward.kind === 'partial') {
            expect(backward.inside.toString()).toBe(forward.inside.toString());
            expect(backward.undecided.toString()).toBe(forward.undecided.toString());
          } else if (forward.kind === 'set' && backward.kind === 'set') {
            expect(backward.value.toString()).toBe(forward.value.toString());
          }
        }
        expect(minimum((n) => operate(op, A.set!, B.set!, {maxWork: n}).kind === 'set'))
          .toBe(minimum((n) => operate(op, B.set!, A.set!, {maxWork: n}).kind === 'set'));
      }
      expect(equalsTri(A.set, B.set, {maxWork: 3})).toBe(equalsTri(B.set, A.set, {maxWork: 3}));
      const before = [...A.stubs, ...B.stubs].reduce((total, s) => total + s.calls, 0);
      A.set.complement(); A.set.isEmpty(); A.set.toString(); A.set.toTex(); A.set.toJSON();
      expect([...A.stubs, ...B.stubs].reduce((total, s) => total + s.calls, 0)).toBe(before);
    }), {seed: 4304, numRuns: 30});
  });

  it('repeats difference and subset deterministically and matches A ∩ ¬B', () => {
    const A = RealSet.from([{lo: 0, hi: stub(q(3), q(1, 2), false)}]);
    const B = RealSet.from([{lo: stub(q(1), q(1, 2), false), hi: 2}]);
    for (const budget of [0, 3, 1000]) {
      const first = operate('difference', A, B, {maxWork: budget});
      const second = operate('difference', A, B, {maxWork: budget});
      expect(second).toEqual(first);
      const viaComplement = operate('intersect', A, B.complement(), {maxWork: budget});
      expect(viaComplement.kind).toBe(first.kind);
    }
  });
});

describe('canonical form, JSON and revivers', () => {
  const math = importsymbolicjs(create(all!)) as unknown as {realSetEndpoints: Record<string, unknown>};
  it('round-trips sets with algebraic endpoints and keeps the JSON a function of the denoted set', () => {
    const a = RealSet.from([{lo: alg([-2, 0, 1], 0), hi: SQRT2}, {lo: 3, hi: 4}]);
    const b = RealSet.from([{lo: 3, hi: 4}, {lo: algebraicRoot([-4, 0, 2], {index: 0}) as never, hi: algebraicRoot([10, -2, -5, 1], {isolating: ['1', '2']}) as never}]);
    expect(JSON.stringify(a.toJSON())).toBe(JSON.stringify(b.toJSON()));
    expect(a.equals(b)).toBe(true);
    const revived = RealSet.fromJSON(JSON.parse(JSON.stringify(a)), math);
    expect(revived.equals(a)).toBe(true);
    expect(revived.toString()).toBe(a.toString());
    const reviveBracket = (revived.pieces[0]!.hi as unknown as AlgebraicEndpoint).enclosure();
    expect(reviveBracket).toEqual(SQRT2.enclosure());
    expect(JSON.stringify(a.toJSON())).toContain('"kind":"algebraic"');
  });

  it('rejects malformed, non-canonical and untrusted documents', () => {
    const doc = (endpoint: unknown) => ({kind: 'real-set', version: 1, pieces: [{lo: {kind: 'rational', numerator: '0', denominator: '1'}, loClosed: true, hi: endpoint, hiClosed: true}]});
    const bad = (endpoint: unknown, error: ErrorConstructor, m: unknown = math) => expect(() => RealSet.fromJSON(doc(endpoint), m)).toThrow(error);
    bad({kind: 'algebraic', coefficients: ['-2', '0', '1'], index: 1, extra: 1}, TypeError);
    bad({kind: 'algebraic', coefficients: ['-2', '0', '2'], index: 1}, RangeError); // not primitive
    bad({kind: 'algebraic', coefficients: ['2', '0', '-1'], index: 0}, RangeError); // negative leading
    bad({kind: 'algebraic', coefficients: ['-1', '1'], index: 0}, RangeError); // degree one
    bad({kind: 'algebraic', coefficients: ['-4', '0', '1'], index: 0}, RangeError); // reducible
    bad({kind: 'algebraic', coefficients: ['-2', '0', '1'], index: 5}, RangeError); // out of range
    bad({kind: 'algebraic', coefficients: ['-2', '0', '1'], index: 1.5}, TypeError);
    bad({kind: 'algebraic', coefficients: ['-2', '0x1', '1'], index: 1}, TypeError);
    bad({kind: 'algebraic', coefficients: ['1'.padEnd(1500, '0'), '0', '1'], index: 0}, TypeError);
    bad({kind: 'algebraic', coefficients: Array.from({length: 400}, () => '1'), index: 0}, RangeError);
    bad({kind: '__proto__'}, TypeError);
    bad({kind: 'unknown'}, TypeError);
    bad({kind: 'algebraic', coefficients: ['-2', '0', '1'], index: 1}, TypeError, null); // no math
    bad({kind: 'algebraic', coefficients: ['-2', '0', '1'], index: 1}, TypeError, {realSetEndpoints: Object.create(null)});
    expect(() => RealSet.fromJSON({kind: 'real-set', version: 1, pieces: [
      {lo: {kind: 'rational', numerator: '5', denominator: '1'}, loClosed: true, hi: {kind: 'rational', numerator: '6', denominator: '1'}, hiClosed: true},
      {lo: {kind: 'rational', numerator: '1', denominator: '1'}, loClosed: true, hi: {kind: 'rational', numerator: '2', denominator: '1'}, hiClosed: true}
    ]})).toThrow(RangeError); // not in normal form
  });

  it('revives under the same maxWork it was built with', () => {
    const json = JSON.parse(JSON.stringify(RealSet.interval(0, SQRT2)));
    expect(() => RealSet.fromJSON(json, math, {maxWork: 1})).toThrow(EndpointBudgetError);
    expect(RealSet.fromJSON(json, math, {maxWork: 5_000_000}).equals(RealSet.interval(0, SQRT2))).toBe(true);
    expect(() => algebraicRoot([-2, 0, 1], {index: 1}, {maxWork: 1})).toThrow(EndpointBudgetError);
    expect(() => RealSet.point(0).union(RealSet.point(1), {maxWork: -1})).toThrow(RangeError);
  });

  it('charges the revival of every endpoint to the one maxWork of the call', () => {
    const one = JSON.parse(JSON.stringify(RealSet.interval(0, SQRT2)));
    const many = JSON.parse(JSON.stringify(RealSet.from([
      {lo: alg([-2, 0, 1], 0), hi: SQRT2}, {lo: alg([-3, 0, 1], 0), hi: alg([-3, 0, 1], 1)}, {lo: alg([-5, 0, 1], 0), hi: alg([-5, 0, 1], 1)}
    ].map((p) => ({lo: p.lo, hi: p.hi, loClosed: true, hiClosed: true})).slice(0, 1).concat([{lo: alg([-7, 0, 1], 1), hi: alg([-11, 0, 1], 1), loClosed: true, hiClosed: true}]))));
    const minimum = (doc: unknown) => { for (let n = 1; n < 20_000_000; n = Math.ceil(n * 1.25)) { try { RealSet.fromJSON(doc, math, {maxWork: n}); return n; } catch { /* too small */ } } return -1; };
    const single = minimum(one);
    const total = minimum(many);
    expect(single).toBeGreaterThan(0);
    expect(total).toBeGreaterThan(single * 1.5); // the endpoints add up on one counter
    expect(() => RealSet.fromJSON(many, math, {maxWork: Math.floor(total * 0.7)})).toThrow(EndpointBudgetError);
  });

  it('the defaults decide the epic fixtures', () => {
    expect(() => RealSet.interval(alg([-2, 0, 1], 0), SQRT2)).not.toThrow();
    expect(RealSet.interval(alg([-1, -1, 1], 0), alg([-1, -1, 1], 1)).contains(0)).toBe(true);
    expect(RealSet.interval(alg([-2, 0, 0, 1], 0), alg([-5, 0, 0, 0, 1], 1)).contains(1.3)).toBe(true);
  });
});
