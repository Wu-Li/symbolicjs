import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {EndpointBudgetError, RealSet, RealSetComparisonError, algebraicRoot, importsymbolicjs, transcendentalConstant} from '../src/index.js';
import type {ConstantEndpoint, RealSetEndpoint} from '../src/index.js';
import {CountingWork, compareEndpoints, equalEndpoints} from '../src/sets/endpoint.js';
import type {OpenInterval} from '../src/sets/endpoint.js';
import {seriesEnclosure} from '../src/inequalities/constant-endpoint.js';
import type {ExactRational} from '../src/core/exact-rational.js';

// E4.1c. Independent oracle: a separate mathjs instance with 700-digit BigNumber arithmetic. A value is treated as the interval
// v ± 1e-110 (relative for large values) and must lie STRICTLY inside the open enclosure; overlap is inconclusive, not a pass.
// The zero-guard harness runs each series with a fixed term count and stated precision (no guard bits), so a dropped remainder,
// a flipped side or an inward rounding step is caught.

const bn = create(all!, {number: 'BigNumber', precision: 700}) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
const B = (x: bigint | number | string) => bn.bignumber(x.toString());
const ratio = (n: bigint, d: bigint) => B(n).div(B(d));
const ONE_E_110 = B('1e-110');
const strictlyInside = (lo: any, hi: any, v: any) => {
  return lo.lt(v.minus(ONE_E_110)) && hi.gt(v.plus(ONE_E_110));
};
const toBN = (r: ExactRational) => ratio(r.numerator, r.denominator);
const inOpen = (iv: OpenInterval, v: any) => strictlyInside(toBN(iv.lo), toBN(iv.hi), v);
const q = (n: number | bigint, d: number | bigint = 1): ExactRational => ({numerator: BigInt(n), denominator: BigInt(d)});
const rat = (n: number, d = 1) => ({kind: 'rational', value: q(n, d)}) as RealSetEndpoint;
const cmp = (a: RealSetEndpoint, b: RealSetEndpoint, budget = 5_000_000) => compareEndpoints(a, b, new CountingWork(budget));
const asConstant = (e: RealSetEndpoint) => e as ConstantEndpoint;
const PI = asConstant(transcendentalConstant('pi'));
const E = asConstant(transcendentalConstant('e'));
const LOG2 = asConstant(transcendentalConstant('log', 2));

const oracle = {
  pi: () => bn.pi,
  exp: (n: bigint, d: bigint) => bn.exp(ratio(n, d)),
  log: (n: bigint, d: bigint) => bn.log(ratio(n, d))
};

describe('zero-guard harness: containment by construction at every precision and term count', () => {
  const sweep = (name: string, run: (p: number, terms: number) => {lo: bigint; hi: bigint; p: number}, value: any) => {
    for (const p of [8, 12, 16, 24, 32, 48, 64]) {
      for (const terms of [1, 2, 3, 4, 5, 6]) {
        const {lo, hi} = run(p, terms);
        const scale = B(2n ** BigInt(p));
        expect(strictlyInside(B(lo).div(scale), B(hi).div(scale), value), `${name} p=${p} N=${terms}`).toBe(true);
      }
    }
  };

  it('atan(1/n), atanh(x), exp series, full exp, log and pi', () => {
    sweep('atan(1/5)', (p, t) => seriesEnclosure('atanInverse', 5n, 1n, p, t), bn.atan(ratio(1n, 5n)));
    sweep('atan(1/239)', (p, t) => seriesEnclosure('atanInverse', 239n, 1n, p, t), bn.atan(ratio(1n, 239n)));
    sweep('atanh(1/3)', (p, t) => seriesEnclosure('atanh', 1n, 3n, p, t), bn.atanh(ratio(1n, 3n)));
    sweep('atanh(-1/7)', (p, t) => seriesEnclosure('atanh', -1n, 7n, p, t), bn.atanh(ratio(-1n, 7n)));
    sweep('exp(1/2)', (p, t) => seriesEnclosure('exp', 1n, 2n, p, t), bn.exp(ratio(1n, 2n)));
    sweep('exp(-1/3)', (p, t) => seriesEnclosure('exp', -1n, 3n, p, t), bn.exp(ratio(-1n, 3n)));
    for (const [n, d] of [[3n, 2n], [-5n, 1n], [10n, 3n], [1n, 1000n], [37n, 4n]] as const) {
      sweep(`expFull(${n}/${d})`, (p, t) => seriesEnclosure('expFull', n, d, p, t), bn.exp(ratio(n, d)));
    }
    for (const [n, d] of [[2n, 1n], [3n, 1n], [7n, 3n], [140n, 99n], [99n, 70n], [1000n, 1n], [1n, 1000n], [1024n, 1n], [1n, 3n]] as const) {
      sweep(`log(${n}/${d})`, (p, t) => seriesEnclosure('log', n, d, p, t), bn.log(ratio(n, d)));
    }
    sweep('pi', (p, t) => seriesEnclosure('pi', 1n, 1n, p, t), bn.pi);
  });
});

describe('public enclose against the oracle', () => {
  const widths = [10n ** 7n, 10n ** 20n, 10n ** 40n, 10n ** 60n];
  const cases: [string, ConstantEndpoint, any, number][] = [
    ['pi', PI, oracle.pi(), 64],
    ['exp(1)', E, oracle.exp(1n, 1n), 64],
    ['log(2)', LOG2, oracle.log(2n, 1n), 64],
    ['exp(-3/2)', asConstant(transcendentalConstant('exp', '-3/2')), oracle.exp(-3n, 2n), 64],
    ['exp(10)', asConstant(transcendentalConstant('exp', 10)), oracle.exp(10n, 1n), 128],
    ['log(1/1000)', asConstant(transcendentalConstant('log', '1/1000')), oracle.log(1n, 1000n), 64],
    ['log(123456/789)', asConstant(transcendentalConstant('log', '123456/789')), oracle.log(123456n, 789n), 64],
    ['log(7/3)', asConstant(transcendentalConstant('log', '7/3')), oracle.log(7n, 3n), 64],
    ['log(1+1e-30)', asConstant(transcendentalConstant('log', `${10n ** 30n + 1n}/${10n ** 30n}`)), oracle.log(10n ** 30n + 1n, 10n ** 30n), 140],
    ['log(2^40) (x = 0)', asConstant(transcendentalConstant('log', 2n ** 40n)), oracle.log(2n ** 40n, 1n), 64],
    ['log(140/99)', asConstant(transcendentalConstant('log', '140/99')), oracle.log(140n, 99n), 64],
    ['log(99/70)', asConstant(transcendentalConstant('log', '99/70')), oracle.log(99n, 70n), 64],
    ['exp(1000)', asConstant(transcendentalConstant('exp', 1000)), oracle.exp(1000n, 1n), 2200]
  ];
  it('contains the value strictly, within the requested width, and wastes at most a stated number of bits', () => {
    for (const [name, endpoint, value, g] of cases) {
      for (const w of widths) {
        const width = q(1, w);
        const iv = endpoint.enclose(width, new CountingWork(50_000_000));
        expect(iv, `${name} width 1/${w}`).not.toBeNull();
        const {lo, hi} = iv!;
        expect(inOpen(iv!, value), `${name} contains at 1/${w}`).toBe(true);
        const span = (hi.numerator * lo.denominator - lo.numerator * hi.denominator);
        expect(span * width.denominator <= width.numerator * hi.denominator * lo.denominator, `${name} width <= 1/${w}`).toBe(true);
        expect(span * width.denominator * (2n ** BigInt(g)) >= width.numerator * hi.denominator * lo.denominator, `${name} not wasteful at 1/${w}`).toBe(true);
      }
    }
  });

  it('keeps exp(-1000) sound with a zero low end and never throws near the 4096-bit reach', () => {
    const tiny = asConstant(transcendentalConstant('exp', -1000));
    const iv = tiny.enclosure();
    expect(iv.lo.numerator).toBe(0n);
    expect(cmp(tiny, rat(0))).toBe(1);
    expect(cmp(tiny, rat(1, 10 ** 15 as number))).toBe(-1);
    expect(PI.enclose(q(1, 2n ** 4090n), new CountingWork(1e12))).toBeNull(); // beyond the reach: null, not a throw
    expect(PI.enclose(q(1, 2n ** 2000n), new CountingWork(1e12))).not.toBeNull();
    expect(PI.enclose(q(1, 10n ** 60n), new CountingWork(3))).toBeNull(); // budget
  });
});

describe('order against exact references', () => {
  it('orders the classical constants against exact rationals in both argument orders', () => {
    const checks: [RealSetEndpoint, RealSetEndpoint, -1 | 1][] = [
      [rat(69, 100), LOG2, -1], [LOG2, rat(7, 10), -1],
      [rat(31415926, 10 ** 7), PI, -1], [PI, rat(31415927, 10 ** 7), -1],
      [rat(2718281, 10 ** 6), E, -1], [E, rat(2718282, 10 ** 6), -1],
      [PI, rat(22, 7), -1], [PI, rat(355, 113), -1], [rat(333, 106), PI, -1]
    ];
    for (const [a, b, expected] of checks) {
      expect(cmp(a, b)).toBe(expected);
      expect(cmp(b, a)).toBe(-expected);
    }
    const sqrt2 = algebraicRoot([-2, 0, 1], {index: 1});
    expect(cmp(LOG2, sqrt2)).toBe(-1);
    expect(cmp(sqrt2, PI)).toBe(-1);
    expect(cmp(E, transcendentalConstant('log', 15))).toBe(1);
    expect(cmp(PI, E)).toBe(1);
    expect(cmp(E, PI)).toBe(-1);
  });
});

describe('equality discipline', () => {
  it('sameValue is exactly as the theorems allow', () => {
    const expHalf = asConstant(transcendentalConstant('exp', '1/2'));
    const log3 = asConstant(transcendentalConstant('log', 3));
    expect(PI.sameValue(PI)).toBe(true);
    expect(LOG2.sameValue(asConstant(transcendentalConstant('log', '4/2')))).toBe(true);
    expect(LOG2.sameValue(log3)).toBe(false);
    expect(expHalf.sameValue(E)).toBe(false);
    expect(PI.sameValue(LOG2)).toBe(false); // e^pi is transcendental: pi != log(s) for rational s
    expect(LOG2.sameValue(PI)).toBe(false);
    expect(PI.sameValue(E)).toBeUndefined(); // open: is ln(pi) rational?
    expect(E.sameValue(PI)).toBeUndefined();
    expect(E.sameValue(LOG2)).toBeUndefined(); // open without Schanuel
    expect(LOG2.sameValue(E)).toBeUndefined();
    expect(PI.sameValue(algebraicRoot([-2, 0, 1], {index: 1}) as never)).toBeUndefined();
  });

  it('collapses exp(0) and log(1), keeps e and exp(1) identical, and refuses what it cannot represent', () => {
    expect(transcendentalConstant('exp', 0).kind).toBe('rational');
    expect(transcendentalConstant('log', 1).kind).toBe('rational');
    expect(JSON.stringify(E.toJSON())).toBe(JSON.stringify(asConstant(transcendentalConstant('exp', 1)).toJSON()));
    expect(JSON.stringify(PI.toJSON())).toBe('{"kind":"constant","name":"pi"}');
    expect(JSON.stringify(LOG2.toJSON())).toBe('{"kind":"constant","name":"log","argument":{"numerator":"2","denominator":"1"}}');
    expect(() => transcendentalConstant('log', 0)).toThrow(RangeError);
    expect(() => transcendentalConstant('log', -2)).toThrow(RangeError);
    expect(() => transcendentalConstant('exp', 1025)).toThrow(RangeError);
    expect(() => transcendentalConstant('atan' as never, 1)).toThrow(/supported constants/);
    expect(() => transcendentalConstant('pi', 1)).toThrow(TypeError);
    expect(() => transcendentalConstant('e', 2)).toThrow(TypeError);
    expect(() => transcendentalConstant('exp')).toThrow(TypeError);
    expect(() => transcendentalConstant('exp', {} as never)).toThrow(TypeError);
    expect(() => transcendentalConstant('pi', undefined, {maxWork: 1})).toThrow(EndpointBudgetError);
    expect(String(E)).toMatch(/^exp\(1\)≈2\.718282$/);
    expect(String(LOG2)).toMatch(/^log\(2\)≈0\.693147$/);
  });

  it('orders close pairs only with enough work, never as equal', () => {
    const expClose = asConstant(transcendentalConstant('exp', '11447298858494/10000000000000')); // ln(pi) = 1.14472988584940017...
    expect(PI.sameValue(expClose)).toBeUndefined();
    expect(cmp(expClose, PI)).toBe(-1); // exp(1.1447298858494) < pi by about 5e-16
    expect(cmp(PI, expClose)).toBe(1);
    expect(compareEndpoints(PI, expClose, new CountingWork(0))).toBe('undecided');
    const log3014 = asConstant(transcendentalConstant('log', '30199/10000'));
    const expTenth = asConstant(transcendentalConstant('exp', '1/10'));
    const expected = oracle.log(30199n, 10000n).lt(oracle.exp(1n, 10n)) ? -1 : 1;
    expect(cmp(log3014, expTenth)).toBe(expected);
    expect(cmp(expTenth, log3014)).toBe(-expected);
    const a = asConstant(transcendentalConstant('log', `${10n ** 30n + 1n}/${10n ** 30n}`));
    const b = asConstant(transcendentalConstant('log', `${10n ** 30n + 2n}/${10n ** 30n}`));
    expect(equalEndpoints(a, b, new CountingWork(0))).toBe(false); // injectivity: no comparison needed
    expect(cmp(a, b)).toBe(-1);
    expect(cmp(PI, rat(3141592653589793, 10 ** 15))).toBe(1);
    expect(compareEndpoints(PI, rat(3141592653589793, 10 ** 15), new CountingWork(0))).toBe('undecided');
  });

  it('terminates by value against a very close algebraic endpoint, and throws at a tiny budget', () => {
    const c = 6931471805599453094172321214581765680755001343602552n; // floor(log(2) * 10^52)
    const close = algebraicRoot([-c * c, 0n, 10n ** 104n], {index: 1}); // sqrt((c/10^52)^2) is rational: perturb to stay irrational
    expect(close.kind === 'rational' || close.kind === 'algebraic').toBe(true);
    const irrational = algebraicRoot([-(c * c + 1n), 0n, 10n ** 104n], {index: 1}); // sqrt(c^2 + 1) / 10^52, ~1e-104 from c/10^52
    expect(irrational.kind).toBe('algebraic');
    const A = RealSet.point(LOG2);
    const Bset = RealSet.point(irrational);
    expect(A.equals(Bset, {maxWork: 50_000_000})).toBe(false);
    expect(() => A.equals(Bset, {maxWork: 2})).toThrowError(RealSetComparisonError);
  });
});

describe('budgets, sets and JSON', () => {
  it('sweeps a close pair monotonically and never throws or returns 0', () => {
    const expClose = asConstant(transcendentalConstant('exp', '11447298858494/10000000000000'));
    let previous: ReturnType<typeof compareEndpoints> | null = null;
    let decided = false;
    for (let budget = 0; budget <= 2 ** 20; budget = budget === 0 ? 1 : budget * 2) {
      const order = compareEndpoints(expClose, PI, new CountingWork(budget));
      expect(order === 'undecided' || order === -1, `budget ${budget}`).toBe(true);
      if (previous !== null && previous !== 'undecided') expect(order).toBe(previous);
      if (order !== 'undecided') decided = true;
      previous = order;
    }
    expect(decided).toBe(true);
    expect(() => RealSet.interval(expClose, PI, {maxWork: 2})).toThrowError(RealSetComparisonError);
  });

  it('forms sets with algebraic endpoints and round-trips through fromJSON with the instance map', () => {
    const math = importsymbolicjs(create(all!)) as unknown as {realSetEndpoints: Record<string, unknown>};
    expect(Object.keys(math.realSetEndpoints).sort()).toEqual(['algebraic', 'constant']);
    const sqrt2 = algebraicRoot([-2, 0, 1], {index: 1});
    const set = RealSet.interval(LOG2, PI).union(RealSet.interval(sqrt2, E)).union(RealSet.point(5));
    expect(set.contains(1)).toBe(true);
    expect(set.contains(0)).toBe(false);
    expect(set.contains(3)).toBe(true);
    expect(set.contains(4)).toBe(false);
    expect(set.contains(5)).toBe(true);
    expect(set.complement().contains(4)).toBe(true);
    const revived = RealSet.fromJSON(JSON.parse(JSON.stringify(set)), math);
    expect(revived.equals(set)).toBe(true);
    expect(revived.toString()).toBe(set.toString());
    expect(RealSet.interval(LOG2, PI).intersect(RealSet.interval(sqrt2, E)).toString()).toBe(`[${String(sqrt2)}, ${String(E)}]`);
  });

  it('charges every revived constant to the one budget and hardens the reviver', () => {
    const math = importsymbolicjs(create(all!)) as unknown as {realSetEndpoints: Record<string, unknown>};
    const doc = JSON.parse(JSON.stringify(RealSet.from([{lo: LOG2, hi: PI}, {lo: 4, hi: asConstant(transcendentalConstant('exp', 3)) as never}])));
    const minimum = (d: unknown) => { for (let n = 1; n < 50_000_000; n = Math.ceil(n * 1.25)) { try { RealSet.fromJSON(d, math, {maxWork: n}); return n; } catch { /* too small */ } } return -1; };
    const single = minimum(JSON.parse(JSON.stringify(RealSet.interval(LOG2, PI))));
    const total = minimum(doc);
    expect(total).toBeGreaterThan(single * 1.2);
    expect(() => RealSet.fromJSON(doc, math, {maxWork: Math.floor(total * 0.6)})).toThrow(EndpointBudgetError);

    const doc1 = (endpoint: unknown) => ({kind: 'real-set', version: 1, pieces: [{lo: {kind: 'rational', numerator: '0', denominator: '1'}, loClosed: true, hi: endpoint, hiClosed: true}]});
    const bad = (endpoint: unknown, error: ErrorConstructor) => expect(() => RealSet.fromJSON(doc1(endpoint), math)).toThrow(error);
    const arg = (n: string, d = '1') => ({numerator: n, denominator: d});
    bad({kind: 'constant', name: 'pi', extra: 1}, TypeError);
    bad({kind: 'constant', name: 'pi', argument: arg('1')}, TypeError);
    bad({kind: 'constant', name: 'log'}, TypeError);
    bad({kind: 'constant', name: '__proto__'}, TypeError);
    bad({kind: 'constant', name: 'atan', argument: arg('1')}, TypeError);
    bad({kind: 'constant', name: 'log', argument: arg('2', '4')}, RangeError); // not reduced
    bad({kind: 'constant', name: 'log', argument: arg('0')}, RangeError);
    bad({kind: 'constant', name: 'log', argument: arg('-3')}, RangeError);
    bad({kind: 'constant', name: 'log', argument: arg('1')}, RangeError); // log(1) is the rational 0
    bad({kind: 'constant', name: 'exp', argument: arg('0')}, RangeError); // exp(0) is the rational 1
    bad({kind: 'constant', name: 'exp', argument: arg('2000')}, RangeError);
    bad({kind: 'constant', name: 'exp', argument: {numerator: '1', denominator: '0'}}, TypeError);
    bad({kind: 'constant', name: 'exp', argument: arg('0x10')}, TypeError);
    bad({kind: 'constant', name: 'exp', argument: {numerator: '1'}}, TypeError);
    bad({kind: 'constant', name: 'exp', argument: arg('9'.repeat(500))}, RangeError);
    expect(RealSet.fromJSON(doc1({kind: 'constant', name: 'exp', argument: arg('1')}), math).contains(2)).toBe(true);
  });
});
