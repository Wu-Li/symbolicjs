import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {analysisDependencies, importDependencies, importsymbolicjs, RealSet} from '../src/index.js';
import type {SingularitiesOptions, SingularitiesResult} from '../src/index.js';

const math = importsymbolicjs(create(all!));
const classify = (input: string, options?: SingularitiesOptions) => math.singularities(input, 'x', options);
const classes = (result: SingularitiesResult) => {
  if (result.kind !== 'points' && result.kind !== 'partial') throw new Error(JSON.stringify(result));
  return result.points.map((point) => point.classification);
};

describe('certified real singularities', () => {
  it('distinguishes removable holes, jumps, Laurent poles, blowup and oscillation', () => {
    expect(classes(classify('sin(x)/x'))).toEqual(['removable']);
    expect(classes(classify('abs(x)/x'))).toEqual(['jump']);
    expect(classify('1/(x-1)^2')).toMatchObject({kind: 'points', points: [{classification: 'pole', order: 2}]});
    expect(classify('1/x')).toMatchObject({kind: 'points', points: [{classification: 'pole', order: 1}]});
    expect(classes(classify('1/abs(x)'))).toEqual(['infinite-discontinuity']);
    expect(classes(classify('1/sqrt(abs(x))'))).toEqual(['infinite-discontinuity']);
    expect(classes(classify('sin(1/x)'))).toEqual(['essential']);
    expect(classify('1/(x^2*(1-x))')).toMatchObject({kind: 'points', points: [
      {classification: 'pole', order: 2},
      {classification: 'pole', order: 1}
    ]});
    expect(classify('(x-pi)/(x-pi)')).toMatchObject({kind: 'partial', reason: 'unproved-domain'});
  });

  it('preserves exact original boundaries, ignores isolated points and filters queries after proof', () => {
    expect(classes(classify('log(x)'))).toEqual(['boundary']);
    expect(classify('sqrt(2-x^2)')).toMatchObject({kind: 'points', points: [
      {classification: 'boundary', endpoint: {kind: 'algebraic'}},
      {classification: 'boundary', endpoint: {kind: 'algebraic'}}
    ]});
    expect(classify('sqrt(-x^2)')).toMatchObject({kind: 'points', points: []});
    expect(classify('x', {interval: RealSet.interval(-1, 1)})).toMatchObject({kind: 'points', points: []});
    expect(classify('1/x', {interval: RealSet.interval(0, 1, {loClosed: true})})).toMatchObject({kind: 'points', points: [{classification: 'pole'}]});
    expect(classify('1/x', {interval: RealSet.interval(1, 2)})).toMatchObject({kind: 'points', points: []});
  });

  it('separates undecided scope, coverage and work from absence of singularities', () => {
    expect(classify('a/x')).toMatchObject({kind: 'partial', points: [{classification: 'unclassified'}]});
    expect(classes(classify('a/x', {assumptions: ['a==0']}))).toEqual(['removable']);
    expect(classify('a/x', {assumptions: ['a!=0']})).toMatchObject({kind: 'points', points: [{classification: 'pole', order: 1}]});
    expect(classify('(x^2-2)/(x^2-2)')).toMatchObject({kind: 'partial', reason: 'unproved-classification'});
    expect(classify('tan(x)')).toMatchObject({kind: 'partial', reason: 'unproved-domain'});
    expect(classify('sign(x)')).toMatchObject({kind: 'partial', reason: 'unproved-breakpoints'});
    expect(classify('sqrt(x)', {domain: 'complex'})).toMatchObject({kind: 'unsupported', reason: 'complex-domain'});
    expect(classify('1/(x-1)^2', {limits: {work: 12}})).toMatchObject({kind: 'limit', limit: 'polynomial-work'});
    expect(classify('1/(x-1)^2', {limits: {work: 3000}})).toMatchObject({kind: 'points'});
  });

  it('agrees across full and analysis-only installs and parsed nodes', () => {
    const group = importDependencies(create(all!), analysisDependencies);
    const expression = group.parse('sin(x)/x');
    expect(group.singularities(expression, 'x')).toEqual(classify('sin(x)/x'));
    expect(() => group.singularities(expression, 'pi')).toThrow(TypeError);
    expect(() => group.singularities(null as unknown as string, 'x')).toThrow(TypeError);
    expect(classify('1/x', {limits: {work: 0}})).toMatchObject({kind: 'limit', limit: 'polynomial-work'});
    for (const work of [30, 60, 120, 240]) {
      expect(classify('1/abs(x)', {limits: {work}})).toMatchObject({kind: 'limit', limit: 'polynomial-work'});
    }
  });
});
