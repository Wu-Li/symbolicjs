import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {algebraicRoot, analysisDependencies, importDependencies, importsymbolicjs, RealSet} from '../src/index.js';
import type {IntervalsResult} from '../src/index.js';
import {compareEndpoints} from '../src/sets/endpoint.js';
import type {RealSetPiece} from '../src/sets/operations.js';
import {closeCertifiedIntervals} from '../src/real-analysis/intervals.js';

const math = importsymbolicjs(create(all!));
const show = (pieces: readonly RealSetPiece[]) => pieces.map((p) => RealSet.from([p]).toString());
const complete = <T extends IntervalsResult>(result: T): Extract<T, {kind: 'intervals'}> => {
  if (result.kind !== 'intervals') throw new Error(result.kind);
  return result as Extract<T, {kind: 'intervals'}>;
};

describe('monotonicity and convexity', () => {
  it.each([
    ['x^3', ['(-Infinity, Infinity)'], []],
    ['-x^3', [], ['(-Infinity, Infinity)']],
    ['x^2', ['[0, Infinity)'], ['(-Infinity, 0]']],
    ['1/x', [], ['(-Infinity, 0)', '(0, Infinity)']],
    ['log(x)', ['(0, Infinity)'], []],
    ['x/x', [], []],
    ['3', [], []]
  ])('finds strict monotonicity of %s', (input, increasing, decreasing) => {
    const result = complete(math.monotonicity(input, 'x'));
    expect(show(result.increasing)).toEqual(increasing);
    expect(show(result.decreasing)).toEqual(decreasing);
  });

  it.each([
    ['x^4', ['(-Infinity, Infinity)'], []],
    ['-x^4', [], ['(-Infinity, Infinity)']],
    ['x^3', ['[0, Infinity)'], ['(-Infinity, 0]']],
    ['log(x)', [], ['(0, Infinity)']],
    ['1/x', ['(0, Infinity)'], ['(-Infinity, 0)']],
    ['3*x+1', ['(-Infinity, Infinity)'], ['(-Infinity, Infinity)']],
    ['3', ['(-Infinity, Infinity)'], ['(-Infinity, Infinity)']],
    ['x/x', ['(-Infinity, 0)', '(0, Infinity)'], ['(-Infinity, 0)', '(0, Infinity)']]
  ])('finds the curvature of %s', (input, convex, concave) => {
    const result = complete(math.convexity(input, 'x'));
    expect(show(result.convex)).toEqual(convex);
    expect(show(result.concave)).toEqual(concave);
  });

  it('certifies both Gaussian cuts independently and respects an algebraic clip', () => {
    const result = complete(math.convexity('exp(-x*x)', 'x'));
    const lo = algebraicRoot([-1, 0, 2], {index: 0});
    const hi = algebraicRoot([-1, 0, 2], {index: 1});
    expect(result.convex).toHaveLength(2);
    expect(result.concave).toHaveLength(1);
    expect(compareEndpoints(result.convex[0]!.hi, lo)).toBe(0);
    expect(compareEndpoints(result.convex[1]!.lo, hi)).toBe(0);
    expect(RealSet.from(result.concave).equals(RealSet.interval(lo, hi))).toBe(true);
    const clipped = complete(math.convexity('exp(-x^2)', 'x', {interval: RealSet.interval(lo, 2)}));
    expect(RealSet.from(clipped.concave).equals(RealSet.interval(lo, hi))).toBe(true);
    expect(RealSet.from(clipped.convex).equals(RealSet.interval(hi, 2))).toBe(true);
  });

  it('retains derivative uncertainty and keeps closure separate from bridging', () => {
    const partial = math.monotonicity('abs(x)', 'x');
    expect(partial.kind).toBe('partial');
    if (partial.kind !== 'partial') throw new Error(partial.kind);
    expect(show(partial.decreasing)).toEqual(['(-Infinity, 0]']);
    expect(show(partial.increasing)).toEqual(['[0, Infinity)']);
    expect(partial.unresolved.toString()).toBe('{0}');
    expect(math.convexity('abs(x)', 'x')).toMatchObject({kind: 'unsupported'});
    const missingOrigin = RealSet.interval(-2, 0, {hiClosed: false}).union(RealSet.interval(0, 2, {loClosed: false}));
    const domain = RealSet.interval(-2, 2);
    const order = (a: RealSetPiece['lo'], b: RealSetPiece['lo']) => {
      const value = compareEndpoints(a, b);
      if (value === 'undecided') throw new Error('rational comparison');
      return value;
    };
    const closed = closeCertifiedIntervals(missingOrigin.pieces, domain, true, order, () => { throw new Error('unexpected'); });
    expect(show(closed)).toEqual(['[-2, 0]', '[0, 2]']);
    const unknown: unknown[] = [];
    expect(show(closeCertifiedIntervals(missingOrigin.pieces, domain, false, order, (point) => unknown.push(point))))
      .toEqual(['[-2, 0)', '(0, 2]']);
    expect(unknown).toHaveLength(2);
  });

  it('keeps disconnected clips, empty domains and singletons separate', () => {
    const interval = RealSet.interval(1, 2).union(RealSet.interval(-2, -1));
    expect(show(complete(math.monotonicity('x^3', 'x', {interval})).increasing)).toEqual(['[-2, -1]', '[1, 2]']);
    expect(complete(math.convexity('x^2', 'x', {interval: RealSet.interval(0, 0)})).convex).toEqual([]);
    expect(complete(math.monotonicity('1/0', 'x')).increasing).toEqual([]);
    expect(complete(math.monotonicity('x^3', 'x', {interval: RealSet.empty()})).decreasing).toEqual([]);
  });

  it('does not claim sign evidence under unproved parameter conditions', () => {
    for (const conditions of ['generic', 'all'] as const) {
      expect(math.monotonicity('a*x', 'x', {conditions})).toMatchObject({kind: 'unsupported'});
      const positive = complete(math.monotonicity('a*x', 'x', {conditions, assumptions: ['a>0']}));
      expect(show(positive.increasing)).toEqual(['(-Infinity, Infinity)']);
      expect(positive.conditions).toEqual([]);
      const curvature = complete(math.convexity('x/a', 'x', {conditions}));
      expect((conditions === 'all' ? curvature.conditions : curvature.assumed)?.map((c) => c.kind)).toEqual(['nonzero']);
      const partial = math.monotonicity('a*x', 'x', {conditions, assumptions: ['a>=0']});
      expect(partial.kind).toBe('partial');
      if (partial.kind !== 'partial') throw new Error(partial.kind);
      expect(partial.unresolved.toString()).toBe('(-Infinity, Infinity)');
    }
  });

  it('retains typed declines and retryable work limits, and agrees on group installs', () => {
    const input = 'exp(-x^2)';
    expect(math.convexity(input, 'x', {limits: {work: 20}})).toMatchObject({kind: 'limit', limit: 'polynomial-work'});
    expect(math.convexity(input, 'x', {limits: {differentiateSteps: 1}})).toMatchObject({kind: 'limit', limit: 'differentiate-steps'});
    expect(math.monotonicity('sin(x)', 'x')).toMatchObject({kind: 'unsupported'});
    expect(math.monotonicity('f(x)', 'x')).toMatchObject({kind: 'unsupported'});
    const installed = importDependencies(create(all!), analysisDependencies);
    const a = complete(math.convexity(input, 'x'));
    const b = complete(installed.convexity(installed.parse('exp(-(t^2))'), 't', {diagnostics: true}));
    expect(show(a.convex)).toEqual(show(b.convex));
    expect(show(a.concave)).toEqual(show(b.concave));
    expect(b.steps).toMatchObject([{rule: 'certified-derivative-signs'}]);
    expect(Object.isFrozen(a)).toBe(true);
    expect(Object.isFrozen(a.convex)).toBe(true);
    expect(Object.isFrozen(a.convex[0])).toBe(true);
  });
});
