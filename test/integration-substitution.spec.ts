import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {analysisDependencies, importDependencies, importsymbolicjs} from '../src/index.js';
import type {AntiderivativeResult, IntegrateOptions} from '../src/index.js';

const math = importsymbolicjs(create(all!));
const integrate = (expression: string, options?: IntegrateOptions) => math.integrate(expression, 'x', options);
const substitution = (result: AntiderivativeResult) => {
  expect(result).toMatchObject({kind: 'expression', method: 'substitution', verification: {status: 'proven'}});
  if (result.kind !== 'expression') throw new Error(JSON.stringify(result));
  return result;
};

describe('verified derivative-divides substitution', () => {
  it('recognizes composite table calls, log derivatives and either factor ordering', () => {
    for (const [input, x, expected] of [
      ['2*x*cos(x^2)', 0, 0],
      ['cos((x^2))*2*x', 1, Math.sin(1)],
      ['x/(x^2+1)', 2, Math.log(5) / 2],
      ['x/(1+x^2)', 2, Math.log(5) / 2],
      ['exp(x)/(1+exp(x))', 0, Math.log(2)],
      ['sin(x)*cos(x)', 1, Math.sin(1) ** 2 / 2],
      ['cos(x)*sin(x)', 1, -(Math.cos(1) ** 2) / 2]
    ] as const) {
      const raw = integrate(input);
      expect(raw, input).toMatchObject({kind: 'expression'});
      const result = substitution(raw);
      expect(result.value.evaluate({x}), input).toBeCloseTo(expected);
      expect(result.conditions, input).toEqual([]);
    }
  });

  it('checks the original derivative and leaves original holes visible', () => {
    const close = integrate('(2*x+1/10^12)*cos(x^2)');
    expect(close.kind === 'expression' && close.verification.status === 'proven').toBe(false);
    const masked = substitution(integrate('2*x*cos(x^2)/(x/x)'));
    expect(masked.conditions.map((c) => [c.kind, c.expression.toString()])).toEqual([['nonzero', 'x']]);
    expect(substitution(integrate('2*x*cos(x^2)')).conditions).toEqual([]);
    expect(integrate('2*x*cos(x^2)/(x-x)')).toMatchObject({kind: 'unsupported', reason: 'unsupported-domain'});
  });

  it('avoids caller and configured names and shares the work budget', () => {
    const group = importDependencies(create(all!), analysisDependencies);
    group.import({__symbolicjs_substitution: 10, __symbolicjs_ratio: 11}, {override: true});
    const input = group.parse('2*x*cos(x^2)');
    const result = substitution(group.integrate(input, 'x', {assumptions: ['__symbolicjs_substitution_0 > 0']}));
    expect(result.value.toString()).toBe(substitution(integrate('2*x*cos(x^2)')).value.toString());
    expect(result.conditions).toEqual([]);
    expect(integrate('2*x*cos(x^2)', {limits: {work: 200}})).toMatchObject({kind: 'limit'});
    expect(substitution(integrate('2*x*cos(x^2)')).verification.status).toBe('proven');
  });
});
