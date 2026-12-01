import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {analysisDependencies, importDependencies, importsymbolicjs} from '../src/index.js';
import type {DefiniteIntegralResult} from '../src/index.js';
import {definiteIntegralWith} from '../src/calculus/definite-integral.js';
import {SymbolicContext} from '../src/core/symbolic-context.js';

const math = importsymbolicjs(create(all!));
const integrate = (input: string, a: number, b: number) => math.definiteIntegral(input, 'x', a, b);
const exact = (input: string, result: DefiniteIntegralResult) => {
  expect(result, input).toMatchObject({kind: 'expression', verification: {status: 'proven'}});
  if (result.kind !== 'expression') throw new Error(JSON.stringify(result));
  return result.value;
};

describe('finite ordinary improper integrals', () => {
  it('certifies independent endpoint limits and keeps source holes and derivative cuts', () => {
    for (const [input, a, b, expected] of [
      ['(x^2-1)/(x-1)', 0, 2, 4],
      ['log(x)', 0, 1, -1],
      ['1/sqrt(x)', 0, 1, 2],
      ['1/sqrt(-x)', -1, 0, 2],
      ['1/sqrt(abs(x))', -1, 0, 2],
      ['1/sqrt(abs(x))', -1, 1, 4],
      ['1/sqrt(abs(x))', 1, -1, -4],
      ['x*asin(x)', -1, 1, Math.PI / 4]
    ] as const) expect(exact(input, integrate(input, a, b)).evaluate(), input).toBeCloseTo(expected);
    expect(integrate('1/sqrt(x^2+1)', -1, 1)).toMatchObject({kind: 'unsupported', reason: 'unproved-antiderivative'});
    expect(integrate('1/(x^3+x+1)', 0, 1)).toMatchObject({kind: 'unsupported', reason: 'unproved-antiderivative'});
    expect(exact('2/sqrt(x)', integrate('2/sqrt(x)', 0, 1)).evaluate()).toBe(4);
    expect(integrate('cos(x)/sqrt(abs(x))', -1, 1)).toMatchObject({kind: 'unsupported', reason: 'unproved-antiderivative'});
    expect(integrate('(x^2-2)/(x^2-2)', 0, 2)).toMatchObject({kind: 'unsupported', reason: 'unproved-antiderivative'});
    expect(integrate('sign(x)/x', -1, 1)).toMatchObject({kind: 'unsupported', reason: 'unproved-domain'});
    expect(integrate('exp(x^300)/x', 0, 1)).toMatchObject({kind: 'limit', limit: 'algebra-degree'});
    expect(integrate('1/sqrt(x)', -1, 1)).toMatchObject({kind: 'unsupported', reason: 'outside-domain'});
  });

  it('distinguishes signed infinity, mixed divergence and whole-piece oscillation', () => {
    const both = integrate('1/x', -1, 1);
    expect(both).toMatchObject({kind: 'divergent', reason: 'infinite'});
    expect(both).not.toHaveProperty('sign');
    expect(integrate('1/x', 0, 1)).toMatchObject({kind: 'divergent', reason: 'infinite', sign: 1});
    expect(integrate('1/(x*(1-x))', 0, 1)).toMatchObject({kind: 'divergent', reason: 'infinite', sign: 1});
    expect(integrate('1/(x*(1-x))', 1, 0)).toMatchObject({kind: 'divergent', reason: 'infinite', sign: -1});
    expect(integrate('2*sin(1/x)*cos(1/x)/x^2', 0, 1)).toMatchObject({kind: 'unsupported', reason: 'unproved-convergence'});
    expect(integrate('cos(1/x)/x^2', 0, 1)).toMatchObject({kind: 'divergent', reason: 'oscillation'});
  });

  it('preserves analysis installation parity, bounds and helper meaning', () => {
    const input = '1/sqrt(abs(x))';
    const group = importDependencies(create(all!), analysisDependencies);
    expect(exact(input, group.definiteIntegral(group.parse(input), 'x', -1, 1)).evaluate()).toBe(4);
    expect(math.definiteIntegral(input, 'x', -1, 1, {limits: {work: 80}})).toMatchObject({kind: 'limit'});
    const registry = math.symbolic.registry;
    const sqrt = registry.getFunction('sqrt')!;
    const changedSqrt = registry.withFunction({...sqrt, derivative: () => ({partials: [math.parse('0')]})});
    expect(definiteIntegralWith(new SymbolicContext(math.symbolic.math, changedSqrt))('1/sqrt(x)', 'x', 0, 1)).toMatchObject({
      kind: 'unsupported', reason: 'unproved-antiderivative'
    });
    const sin = registry.getFunction('sin')!;
    const restricted = registry.withFunction({...sin, antiderivative: (argument, nodes) => ({
      value: nodes.operator('-', 'unaryMinus', [nodes.call('cos', [argument])]),
      conditions: [{kind: 'positive', expression: argument}]
    })});
    expect(definiteIntegralWith(new SymbolicContext(math.symbolic.math, restricted))('sin(x)', 'x', -1, 1)).toMatchObject({
      kind: 'unsupported', reason: 'unproved-antiderivative'
    });
    const unknownContinuity = registry.withFunction({
      name: 'primitiveSine', minimumArguments: 1, maximumArguments: 1, continuity: 'on-domain',
      domain: () => ({obligations: []}),
      derivative: ([arg], helpers) => ({partials: [helpers.nodes.call('sin', [arg!])]})
    }).withFunction({...sin, antiderivative: (arg, nodes) => ({value: nodes.call('primitiveSine', [arg]), conditions: []})});
    expect(definiteIntegralWith(new SymbolicContext(math.symbolic.math, unknownContinuity))('sin(x)', 'x', 0, 1))
      .toMatchObject({kind: 'unsupported', reason: 'unproved-antiderivative'});
    const abs = registry.getFunction('abs')!;
    const changed = registry.withFunction({...abs, derivative: () => ({partials: [math.parse('0')]})});
    expect(definiteIntegralWith(new SymbolicContext(math.symbolic.math, changed))(input, 'x', -1, 1)).toMatchObject({kind: 'unsupported'});
  });
});
