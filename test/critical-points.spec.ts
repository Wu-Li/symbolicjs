import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {analysisDependencies, importDependencies, importsymbolicjs, RealSet} from '../src/index.js';
import type {AnalysisOptions, CriticalPoint, CriticalPointsResult} from '../src/entries/analysis.js';

const math = importsymbolicjs(create(all!));
const solve = (expression: string, options?: AnalysisOptions) => math.criticalPoints(expression, 'x', options);
const complete = (r: CriticalPointsResult) => {
  if (r.kind !== 'points') throw new Error(r.kind);
  return r;
};
const partial = (r: CriticalPointsResult) => {
  if (r.kind !== 'partial') throw new Error(r.kind);
  return r;
};
const describePoint = (p: CriticalPoint) => [
  RealSet.interval(p.endpoint, p.endpoint).toString(), p.origin, p.classification
];

describe('criticalPoints', () => {
  it.each([
    ['x^3-3*x', [['{-1}', 'stationary', 'maximum'], ['{1}', 'stationary', 'minimum']]],
    ['abs(x)', [['{0}', 'derivative-unestablished', 'minimum']]],
    ['abs(x^2)', [['{0}', 'derivative-unestablished', 'minimum']]],
    ['x^4', [['{0}', 'stationary', 'minimum']]],
    ['x^3', [['{0}', 'stationary', 'neither']]],
    ['x*exp(-x)', [['{1}', 'stationary', 'maximum']]],
    ['exp(-x)*x', [['{1}', 'stationary', 'maximum']]],
    ['-exp(x)', []],
    ['log(x^((2^53+1)-2^53))', []],
    ['1/x', []],
    ['sqrt(x)', [['{0}', 'boundary', 'minimum']]],
    ['-sqrt(x)', [['{0}', 'boundary', 'maximum']]]
  ])('classifies %s against the original domain', (expression, expected) => {
    expect(complete(solve(expression)).points.map(describePoint)).toEqual(expected);
  });

  it('preserves stationary intervals and excluded points', () => {
    const constant = complete(solve('3'));
    expect(constant.stationaryIntervals.toString()).toBe('(-Infinity, Infinity)');
    expect(constant.points).toEqual([]);
    const cancellation = complete(solve('x/x'));
    expect(cancellation.stationaryIntervals.toString()).toBe('(-Infinity, 0) ∪ (0, Infinity)');
    const empty = complete(solve('1/0'));
    expect(empty.stationaryIntervals.isEmpty()).toBe(true);
    expect(empty.points).toEqual([]);
  });

  it('classifies only from actual neighborhoods and deduplicates included edges', () => {
    const interval = RealSet.interval(-2, -1).union(RealSet.interval(0, 2));
    const result = complete(solve('x^2', {interval}));
    expect(result.points.map(describePoint)).toEqual([
      ['{-2}', 'boundary', 'maximum'], ['{-1}', 'boundary', 'minimum'],
      ['{0}', 'boundary', 'minimum'], ['{2}', 'boundary', 'maximum']
    ]);
    expect(complete(solve('x^2', {interval: RealSet.interval(1, 1)})).points.map(describePoint))
      .toEqual([['{1}', 'boundary', 'unknown']]);
    const clipped = RealSet.interval(0, 1);
    expect(complete(solve('sqrt(x)', {interval: clipped})).points.map(describePoint))
      .toEqual([['{0}', 'boundary', 'minimum'], ['{1}', 'boundary', 'maximum']]);
    expect(partial(solve('sin(x)', {interval: clipped})).points.map(describePoint))
      .toEqual([['{0}', 'boundary', 'unknown'], ['{1}', 'boundary', 'unknown']]);
  });

  it('keeps exact periodic families distinct from unresolved stationarity and classification', () => {
    const direct = partial(solve('sin(x)'));
    expect(direct.unresolvedStationarity.isEmpty()).toBe(true);
    expect(direct.classificationIncomplete).toBe(true);
    expect(direct.families).toHaveLength(1);
    const family = direct.families![0]!;
    expect(family).toMatchObject({exact: true, conditions: [], verification: {status: 'proven'}});
    expect(family.value.toString()).toBe('_k0 * pi + pi / 2');
    expect(partial(solve('-cos(x)')).families).toBeUndefined();
    for (const input of ['sin(x)+1e-13*x', 'sin(2*x)']) {
      const unresolved = partial(solve(input));
      expect(unresolved.families).toBeUndefined();
      expect(unresolved.unresolvedStationarity.toString()).toBe('(-Infinity, Infinity)');
    }
    const instance = importsymbolicjs(create(all!));
    instance.import({pi: 3}, {override: true});
    expect(partial(instance.criticalPoints('sin(x)', 'x')).families).toBeUndefined();
  });

  it('preserves applicable parameter guards without combining contrary sign conditions', () => {
    const result = partial(solve('x/a', {conditions: 'all'}));
    expect(result.conditions).toMatchObject([{kind: 'nonzero'}]);
    expect(result.stationaryIntervals.isEmpty()).toBe(true);
    expect(result.unresolvedStationarity.isEmpty()).toBe(true);
    expect(result.classificationIncomplete).toBe(true);
    const assumed = partial(solve('x/a'));
    expect(assumed.assumed).toMatchObject([{kind: 'nonzero'}]);
    expect(assumed.conditions).toEqual([]);
    expect(solve('x^a')).toMatchObject({kind: 'unsupported'});
  });

  it('preserves local limits and validates input', () => {
    const input = 'x^3-3*x';
    expect(solve(input, {limits: {work: 1}})).toMatchObject({kind: 'limit', limit: 'polynomial-work'});
    expect(solve(input, {limits: {differentiateSteps: 0}})).toMatchObject({kind: 'limit', limit: 'differentiate-steps'});
    expect(solve(input, {domain: 'complex'})).toMatchObject({kind: 'unsupported', reason: 'complex-domain'});
    expect(solve('f(x)')).toMatchObject({kind: 'unsupported', reason: 'unsupported-function'});
    expect(() => math.criticalPoints(input, 'pi')).toThrow(TypeError);
    expect(() => solve(input, {assumptions: ['x>0']})).toThrow(TypeError);
    expect(() => solve(input, {limits: {work: -1}})).toThrow(RangeError);
    expect(() => solve(input, {interval: {} as RealSet})).toThrow(TypeError);
    expect(complete(solve(input))).toMatchObject({kind: 'points'});
  });

  it('agrees across install groups, names and node inputs and revives exact endpoints', () => {
    const installed = importDependencies(create(all!), analysisDependencies);
    const direct = complete(solve('x^3-6*x'));
    const renamed = complete(installed.criticalPoints(installed.parse('t^3-6*t'), 't', {diagnostics: true}));
    expect(renamed.steps).toMatchObject([{rule: 'critical-derivative-regions'}]);
    expect(renamed.points.map(describePoint)).toEqual(direct.points.map(describePoint));
    for (const point of direct.points) {
      const singleton = RealSet.interval(point.endpoint, point.endpoint);
      expect(RealSet.fromJSON(JSON.parse(JSON.stringify(singleton)), installed).equals(singleton)).toBe(true);
    }
    expect(Object.isFrozen(direct)).toBe(true);
    expect(Object.isFrozen(direct.points)).toBe(true);
    expect(Object.isFrozen(direct.points[0])).toBe(true);
  });
});
