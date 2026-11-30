import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {analysisDependencies, importDependencies, importsymbolicjs} from '../src/index.js';
import type {AntiderivativeResult, IntegrateOptions} from '../src/index.js';
import {rationalPrimitive} from '../src/calculus/integration-rational.js';
import {IntegrationContext, integrateWith} from '../src/calculus/integrate.js';
import {SymbolicContext} from '../src/core/symbolic-context.js';
import {CountingWork} from '../src/sets/endpoint.js';

const math = importsymbolicjs(create(all!));
const integrate = (input: string, options?: IntegrateOptions) => math.integrate(input, 'x', options);
const proven = (input: string, result: AntiderivativeResult) => {
  expect(result, input).toMatchObject({kind: 'expression', verification: {status: 'proven'}});
  if (result.kind !== 'expression') throw new Error(JSON.stringify(result));
  return result;
};

describe('exact rational antiderivatives', () => {
  it('integrates exact partial fractions and retains original holes', () => {
    for (const input of ['1/(x^2-1)', '(x^3+1)/(x^2-x)', '1/((2*x-1)*(3*x+1))']) {
      expect(proven(input, integrate(input)).method).toBe('rational');
    }
    proven('1/(x-1)^3', integrate('1/(x-1)^3'));
    const retained = '(x^3+x+1)/(x^3+x+1)';
    expect(proven(retained, integrate(retained)).conditions.map((c) => c.kind)).toContain('nonzero');
    expect(integrate('1/(x^3+x+1)')).toMatchObject({kind: 'unsupported', reason: 'rootsum'});
  });

  it('completes the square with both signs and uses the repeated-factor recurrence', () => {
    for (const input of ['1/(x^2+1)', '1/(x^2+2*x+5)', '1/(x^2-2)', '1/(2*x^2+4*x+10)^3',
      '(3*x+5)/(2*x^2+4*x+10)^2', '(x+1)/(x^2+2*x+5)^2']) {
      proven(input, integrate(input));
    }
    const primitive = proven('1/(x^2-2)', integrate('1/(x^2-2)'));
    for (const x of [-3, 0, 3]) expect(Number.isFinite(primitive.value.evaluate({x}))).toBe(true);
    const translated = proven('1/(x^2+2*x+5)', integrate('1/(x^2+2*x+5)'));
    expect(translated.value.evaluate({x: 1})).toBeCloseTo(Math.atan(1) / 2);
  });

  it('requires symbolic discriminant evidence, including a proven zero branch', () => {
    const input = '1/(x^2+a)';
    expect(integrate(input)).toMatchObject({kind: 'unsupported', reason: 'no-rule'});
    for (const [assumption, a] of [['a>0', 4], ['a<0', -4], ['a==0', 0]] as const) {
      const result = proven(assumption, integrate(input, {assumptions: [assumption]}));
      expect(Number.isFinite(result.value.evaluate({a, x: 3}))).toBe(true);
    }
    const collapsed = proven('1/(a*x^2+1)', integrate('1/(a*x^2+1)', {assumptions: ['a==0']}));
    expect(collapsed.value.evaluate({a: 0, x: 2})).toBe(2);
    expect(integrate('1/(a*x^2+1)')).toMatchObject({kind: 'unsupported'});
    const product = '1/((x-a)*(x-b))';
    expect(integrate(product)).toMatchObject({kind: 'unsupported'});
    expect(proven(product, integrate(product, {assumptions: ['a!=b']})).method).toBe('rational');
    expect(proven('a/(2*x+b)', integrate('a/(2*x+b)')).method).toBe('rational');
  });

  it('reduces derivative numerators and reuses exact polynomial parts for residual integration', () => {
    const primitive = (source: string, options: IntegrateOptions = {}) => {
      const context = new IntegrationContext('x', options, math.symbolic, new CountingWork(2_000_000));
      context.normalizeAssumptions();
      const input = math.parse(source);
      context.domain(input);
      const result = rationalPrimitive(input, context);
      expect(result, source).toBeDefined();
      return result!;
    };
    expect(primitive('(2*x+1)/(x^2+x+2)').evaluate({x: 1})).toBeCloseTo(Math.log(4));
    expect(primitive('a*x^2+b').evaluate({a: 3, b: 2, x: 2})).toBe(12);
    expect(primitive('(x-x)/(x+1)').evaluate({x: 2})).toBe(0);
    expect(primitive('1/(x-1)', {assumptions: ['x<1']}).evaluate({x: -1})).toBeCloseTo(Math.log(2));
    const registry = math.symbolic.registry;
    const sqrt = registry.getFunction('sqrt')!;
    const changed = new SymbolicContext(math.symbolic.math, registry.withFunction({...sqrt, domain: () => ({obligations: []})}));
    expect(integrateWith(changed)('1/(x^2+2*x+5)', 'x')).toMatchObject({kind: 'unsupported'});
    expect(integrate('1/((a*x+1)*(x+1))')).toMatchObject({kind: 'unsupported'});
    expect(proven('1/(a*x+b)', integrate('1/(a*x+b)')).method).toBe('substitution');
    expect(integrate('1/(a*x^3+b*x^2+c*x+d+f+g+h+j+k)')).toMatchObject({kind: 'unsupported'});
  });

  it('shares the deterministic work bound with analysis and original verification', () => {
    const input = '1/(x^2+2*x+5)^2';
    expect(integrate(input, {limits: {work: 80}})).toMatchObject({kind: 'limit'});
    const group = importDependencies(create(all!), analysisDependencies);
    expect(proven(input, group.integrate(group.parse(input), 'x')).method).toBe('rational');
  });
});
