import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {analysisDependencies, importDependencies, importsymbolicjs} from '../src/index.js';
import type {AntiderivativeMethod, AntiderivativeResult, IntegrateOptions} from '../src/index.js';
import {SymbolicContext} from '../src/core/symbolic-context.js';
import {integrateWith} from '../src/calculus/integrate.js';
import {differentiateNode} from '../src/calculus/derivative.js';

const math = importsymbolicjs(create(all!));
const integrate = (expression: string, options?: IntegrateOptions) => math.integrate(expression, 'x', options);
const proven = (input: string, result: AntiderivativeResult, method?: AntiderivativeMethod) => {
  expect(result, input).toMatchObject({kind: 'expression', verification: {status: 'proven'}, ...(method ? {method} : {})});
  if (result.kind !== 'expression') throw new Error(JSON.stringify(result));
  return result;
};

describe('integration by parts and circular powers', () => {
  it('uses exact tabular and cyclic parts with independently known primitive values', () => {
    for (const [input, x, expected] of [
      ['x*exp(x)', 2, Math.exp(2)],
      ['x*exp(-2*x+1)', 1, -3 * Math.exp(-1) / 4],
      ['x^2*sin(x)', 0, 2],
      ['x^2*cos(x)', 1, 2 * Math.cos(1) - Math.sin(1)],
      ['exp(x)*cos(x)', 0, 1 / 2],
      ['exp(2*x+1)*sin(3*x)', 0, -3 * Math.E / 13],
      ['x*atan(x)', 1, Math.PI / 4 - 1 / 2],
      ['x*log(x)', 1, -1 / 4]
    ] as const) {
      const result = proven(input, integrate(input), 'parts');
      expect(result.value.evaluate({x}), input).toBeCloseTo(expected);
    }
    expect(proven('log(x)', integrate('log(x)')).verification.status).toBe('proven');
    const arcsine = proven('x*asin(x)', integrate('x*asin(x)'), 'parts');
    expect(arcsine.conditions).toEqual(expect.arrayContaining([expect.objectContaining({kind: 'positive'})]));
    expect(arcsine.value.evaluate({x: 0.5})).toBeCloseTo((-0.5 * Math.asin(0.5) + 0.5 * Math.sqrt(0.75)) / 4);
    expect(integrate('x*exp(x^2+1)+exp(x^2)')).toMatchObject({kind: 'unsupported'});
    expect(integrate('x*exp(a*x+1)')).toMatchObject({kind: 'unsupported'});
  });

  it('proves checked odd, even and tangent/secant reductions on their original domains', () => {
    for (const input of ['sin(x)^3', 'cos(x)^4', 'sin(x)^2*cos(x)^2', 'sin(x)^3*cos(x)^2',
      'sin(x)^2*cos(x)^3', 'tan(x)^2', 'tan(x)^3', 'sec(x)^3', 'sec(x)^4', 'sec(x)^0']) {
      const result = proven(input, integrate(input));
      const derivative = differentiateNode(result.value, 'x', math.symbolic);
      expect(derivative.kind, input).toBe('derivative');
      if (derivative.kind !== 'derivative') continue;
      for (const x of [0.35, 2.6]) {
        expect(derivative.value.evaluate({x}), input).toBeCloseTo(math.evaluate(input, {x}));
      }
      if (input.startsWith('sec') || input.startsWith('tan')) {
        expect(result.conditions.map((c) => c.expression.toString()), input).toContain('cos(x)');
      }
    }
    expect(proven('atan(x)', integrate('atan(x)'), 'parts').value.evaluate({x: 1})).toBeCloseTo(Math.PI / 4 - Math.log(2) / 2);
    expect(proven('sec(x)', integrate('sec(x)')).value.evaluate({x: 0})).toBe(0);
    expect(integrate('sin(x)^-2')).toMatchObject({kind: 'unsupported'});
    expect(integrate('sin(x)^2*cos(2*x)^2')).toMatchObject({kind: 'unsupported'});
  });

  it('preserves trusted helper semantics and uses the caller meter and installed path', () => {
    const abs = math.symbolic.registry.getFunction('abs')!;
    const changed = new SymbolicContext(math.symbolic.math, math.symbolic.registry.withFunction({...abs, domain: () => ({obligations: []})}));
    expect(integrateWith(changed)('sec(x)^3', 'x')).toMatchObject({kind: 'unsupported'});
    const input = 'sin(x)^2*cos(x)^2';
    expect(integrate(input, {limits: {work: 30}})).toMatchObject({kind: 'limit'});
    const group = importDependencies(create(all!), analysisDependencies);
    const revived = JSON.parse(JSON.stringify(group.parse(input), group.replacer), group.reviver);
    expect(proven(input, group.integrate(revived, 'x')).value.toString()).toBe(proven(input, integrate(input)).value.toString());
    expect(integrate('cos(x)^33')).toMatchObject({kind: 'limit', limit: 'algebra-degree'});
  });
});
