import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {analysisDependencies, importDependencies, importsymbolicjs} from '../src/index.js';
import type {SeriesPoint, SeriesResult} from '../src/index.js';

const math = importsymbolicjs(create(all!));
const terms = (result: SeriesResult) => {
  if (result.kind !== 'expression') throw new Error(JSON.stringify(result));
  return result.series.terms.map(({exponent, logPower, coefficient}) =>
    [exponent.numerator, exponent.denominator, logPower, coefficient.toString()]);
};

describe('reciprocal end expansions', () => {
  it('reports signed exact coefficients and the remainder in a positive reciprocal coordinate', () => {
    const e = '1/(x-1)';
    const expansion = (p: SeriesPoint) => math.series(e, 'x', p, 4, {diagnostics: true});
    expect(terms(expansion(Infinity))).toEqual([[1, 1, 0, '1'], [2, 1, 0, '1'], [3, 1, 0, '1']]);
    expect(terms(expansion('-Infinity'))).toEqual([[1, 1, 0, '-1'], [2, 1, 0, '1'], [3, 1, 0, '-1']]);
    const result = expansion(Infinity);
    if (result.kind !== 'expression') throw new Error(JSON.stringify(result));
    expect(result.series).toMatchObject({order: 4, direction: 'two-sided', variable: 'x'});
    expect(result.steps?.[0]?.rule).toBe('reciprocal-end-series');
    expect(result.steps?.[0]?.before.toString()).toBe('1 / (x - 1)');
    expect(result.steps?.[0]?.after).toBe(result.value);
    expect(result.value.evaluate({x: 2})).toBe(7 / 8);
    const point = JSON.parse(JSON.stringify(result.series.point, math.replacer), math.reviver);
    expect(terms(expansion(point))).toEqual(terms(result));
    expect(terms(math.series('x', 'x', math.parse('-(Infinity)'), 2))).toEqual([[-1, 1, 0, '-1']]);
    const finite = math.series('x', 'x', 1e100, 2);
    expect(terms(finite).map((entry) => entry[0])).toEqual([0, 1]);
  });

  it('keeps reciprocal branch, logarithm and original-domain conditions', () => {
    expect(terms(math.series('sqrt(x)', 'x', Infinity, 2))).toEqual([[-1, 2, 0, '1']]);
    expect(terms(math.series('sqrt(-x)', 'x', -Infinity, 2))).toEqual([[-1, 2, 0, '1']]);
    expect(math.series('sqrt(-x)', 'x', Infinity, 2)).toMatchObject({kind: 'unsupported'});
    expect(terms(math.series('log(x)', 'x', Infinity, 2))).toEqual([[0, 1, 1, '-1']]);
    expect(math.series('log(x)', 'x', -Infinity, 2)).toMatchObject({kind: 'unsupported'});
    expect(math.series('x', 'x', Infinity, 2, {direction: 'right'})).toMatchObject({kind: 'unsupported', reason: 'inaccessible-direction'});
    expect(math.series('x', 'x', -Infinity, 2, {direction: 'left'})).toMatchObject({kind: 'unsupported', reason: 'inaccessible-direction'});
    expect(math.series('1/(a+1/x)', 'x', Infinity, 2, {conditions: 'all'})).toMatchObject({
      kind: 'expression', conditions: [{kind: 'nonzero'}], excluded: [{conditions: [{kind: 'zero'}]}]
    });
    expect(math.series('0/(x-x)', 'x', Infinity, 2)).toMatchObject({kind: 'unsupported'});
    expect(math.series('log(a+1/x)+log(-a+1/x)', 'x', Infinity, 2)).toMatchObject({
      kind: 'unsupported', reason: 'unproved-regularity'
    });
  });

  it('replays installed node inputs with an explicit work bound and checks the configured endpoint name', () => {
    const group = importDependencies(create(all!), analysisDependencies);
    const expression = group.parse('1/(x-1)');
    expect(group.series(expression, 'x', Infinity, 4, {limits: {work: 80}})).toMatchObject({
      kind: 'limit', limit: 'polynomial-work'
    });
    expect(terms(group.series(expression, 'x', Infinity, 4))).toEqual(terms(math.series('1/(x-1)', 'x', 'Infinity', 4)));
    const namedInfinity = new group.SymbolNode('Infinity');
    expect(terms(group.series(expression, 'x', namedInfinity, 4))).toHaveLength(3);
    group.import({Infinity: 17}, {override: true});
    expect(group.series(expression, 'x', namedInfinity, 4)).toMatchObject({kind: 'unsupported'});
    expect(terms(group.series(expression, 'x', 'Infinity', 4))).toHaveLength(3);
    expect(terms(group.series(expression, 'x', Infinity, 4))).toHaveLength(3);
    expect(group.series(expression, 'x', Infinity, 65)).toMatchObject({kind: 'limit', limit: 'algebra-degree'});
    expect(() => group.series(expression, 'x', null as unknown as number, 4)).toThrow(TypeError);
  });
});
