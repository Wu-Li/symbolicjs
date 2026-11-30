import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {analysisDependencies, importDependencies, importsymbolicjs} from '../src/index.js';
import type {AntiderivativeResult, IntegrateOptions} from '../src/index.js';
import {SymbolicContext} from '../src/core/symbolic-context.js';
import {CountingWork} from '../src/sets/endpoint.js';
import {IntegralNormalForm} from '../src/calculus/integration-normal-form.js';
import {disproveIntegralDerivative} from '../src/calculus/integration-sampling.js';
import {IntegrationContext, integrateWith} from '../src/calculus/integrate.js';

const math = importsymbolicjs(create(all!));
const integrate = (input: string, options?: IntegrateOptions) => math.integrate(input, 'x', options);
const expression = (result: AntiderivativeResult) => {
  if (result.kind !== 'expression') throw new Error(JSON.stringify(result));
  return result;
};
const proven = (result: AntiderivativeResult) => {
  const value = expression(result);
  expect(value.verification).toMatchObject({status: 'proven', evidence: {method: 'symbolic'}});
  return value;
};

describe('verified antiderivatives', () => {
  it('integrates constants, powers, quotients and linear combinations through exact differentiation', () => {
    for (const [input, answer] of [
      ['5', '5 * x'], ['x^3', 'x ^ 4 / 4'], ['x', 'x ^ 2 / 2'],
      ['x^0', 'x ^ 1 / 1'], ['a*x', 'a * x ^ 2 / 2'], ['x^-1', 'log(abs(x))'],
      ['2/x', '2 * log(abs(x))'], ['x^-2', 'x ^ (-1) / -1'],
      ['x^(1/2)', 'x ^ (3 / 2) / (3 / 2)'], ['sinh(x)', 'cosh(x)'],
      ['cosh(x)', 'sinh(x)'], ['log(x)', 'x * log(x) - x'], ['1/(x^2+1)', 'atan(x)'],
      ['sin(x)+2*cos(x)', '-cos(x) + 2 * sin(x)'], ['+sin(x)', '-cos(x)'],
      ['-sin(x)', '-(-cos(x))'], ['sin(x)/2', '-cos(x) / 2']
    ] as const) expect(proven(integrate(input)).value.toString(), input).toBe(answer);
    const logarithm = proven(integrate('x^-1'));
    expect(logarithm.conditions).toMatchObject([{kind: 'nonzero'}]);
    expect(logarithm.value.evaluate({x: -2})).toBeCloseTo(Math.log(2));
    expect(logarithm.value.evaluate({x: 2})).toBeCloseTo(Math.log(2));
    expect(proven(integrate('2/x^3')).value.evaluate({x: 2})).toBe(-1 / 4);
    expect(proven(integrate('0*x^-1')).conditions).toMatchObject([{kind: 'nonzero'}]);
    expect(integrate('0*(1/(x-x))')).toMatchObject({kind: 'unsupported', reason: 'unsupported-domain'});
  });

  it('uses declared function meanings, exact affine slopes and pole guards', () => {
    const affine = proven(integrate('exp(a*x+b)'));
    expect(affine.value.toString()).toBe('exp(a * x + b) / a');
    expect(affine.assumed?.map((c) => c.expression.toString())).toEqual(['a']);
    expect(proven(integrate('exp(a*x+b)', {assumptions: ['a==0']})).value.toString()).toBe('exp(b) * x');
    for (const [input, answer] of [['tan(x)', '-log(abs(cos(x)))'], ['sec(x)^2', 'tan(x)']] as const) {
      const result = proven(integrate(input));
      expect(result.value.toString()).toBe(answer);
      expect(result.conditions.map((c) => [c.kind, c.expression.toString()])).toEqual([['nonzero', 'cos(x)']]);
    }
    expect(integrate('exp(x^2)')).toMatchObject({kind: 'unsupported', reason: 'no-rule'});
    expect(integrate('sqrt(x)')).toMatchObject({kind: 'unsupported', reason: 'no-rule'});
  });

  it('keeps the real power scope and handles exact fixed exponents under assumptions', () => {
    const general = proven(integrate('x^n'));
    expect(general.conditions.map((c) => [c.kind, c.expression.toString()])).toEqual([['positive', 'x']]);
    expect(general.assumed?.map((c) => [c.kind, c.expression.toString()])).toEqual([['nonzero', 'n + 1']]);
    const allCases = proven(integrate('x^n', {conditions: 'all'}));
    expect(allCases.conditions).toHaveLength(2);
    expect(allCases.excluded?.[0]?.specialization?.toString()).toBe('x ^ (-1)');
    expect(proven(integrate('x^n', {assumptions: ['n==0']})).assumed).toBeUndefined();
    for (const assumptions of [['n==-1', 'a>0'], ['a>0', '-1==n']]) {
      const branch = proven(integrate('x^n', {assumptions}));
      expect(branch.value.toString()).toBe('log(abs(x))');
      expect(branch.conditions).toMatchObject([{kind: 'positive'}]);
    }
    expect(integrate('x', {assumptions: ['x==0']})).toMatchObject({kind: 'unsupported', reason: 'unsupported-domain'});
  });

  it('checks proposed registry primitives independently and keeps untrusted sampling inert', () => {
    const registry = math.symbolic.registry;
    const sin = registry.getFunction('sin')!;
    const local = importsymbolicjs(create(all!));
    let calls = 0;
    local.import({sin: () => { calls++; return 42; }}, {override: true});
    const wrong = registry.withFunction({...sin, antiderivative: (argument) => ({value: argument, conditions: []})});
    const changedHost = new SymbolicContext(local.symbolic.math, wrong);
    expect(integrateWith(changedHost)('sin(x)', 'x')).toMatchObject({
      kind: 'unsupported', reason: 'verification-failed'
    });
    expect(calls).toBe(0);
    const pointOnly = registry.withFunction({...sin, antiderivative: (argument) => ({
      value: argument, conditions: [{kind: 'zero', expression: argument}]
    })});
    expect(integrateWith(new SymbolicContext(local.symbolic.math, pointOnly))('sin(x)', 'x')).toMatchObject({
      kind: 'unsupported', reason: 'unsupported-domain'
    });
    const declined = registry.withFunction({...sin, antiderivative: () => null});
    expect(integrateWith(new SymbolicContext(local.symbolic.math, declined))('sin(x)', 'x')).toMatchObject({
      kind: 'unsupported', reason: 'no-rule'
    });
    const malformed = registry.withFunction({...sin, antiderivative: (argument) => ({
      value: argument, conditions: [{kind: 'made-up' as never, expression: argument}]
    })});
    expect(integrateWith(new SymbolicContext(local.symbolic.math, malformed))('sin(x)', 'x')).toMatchObject({
      kind: 'unsupported', reason: 'unsupported-domain'
    });
    const restricted = registry.withFunction({...sin, antiderivative: (arg, nodes) => ({
      value: nodes.operator('-', 'unaryMinus', [nodes.call('cos', [arg])]),
      conditions: [{kind: 'nonpositive', expression: arg}]
    })});
    const negative = integrateWith(new SymbolicContext(local.symbolic.math, restricted))('sin(x)', 'x');
    expect(proven(negative).conditions).toMatchObject([{kind: 'negative'}]);
    const uncertain = registry.withFunction({
      name: 'unknownPrimitive', minimumArguments: 1, maximumArguments: 1, continuity: 'on-domain',
      domain: () => ({obligations: []})
    }).withFunction({...sin, antiderivative: (arg, nodes) => ({value: nodes.call('unknownPrimitive', [arg]), conditions: []})});
    expect(integrateWith(new SymbolicContext(local.symbolic.math, uncertain))('sin(x)', 'x')).toMatchObject({
      kind: 'expression', verification: {status: 'inconclusive', reason: 'derivative-unavailable'}
    });
    const tangent = registry.getFunction('tan')!;
    const changedTangent = registry.withFunction({...tangent, semantic: 'opaque'});
    expect(integrateWith(new SymbolicContext(local.symbolic.math, changedTangent))('tan(x)', 'x')).toMatchObject({
      kind: 'unsupported', reason: 'unsupported-domain'
    });
    const changed = registry.withFunction({...sin, semantic: 'opaque'});
    expect(integrateWith(new SymbolicContext(local.symbolic.math, changed))('sin(x)', 'x')).toMatchObject({
      kind: 'unsupported', reason: 'no-rule'
    });
    expect(() => registry.withFunction({...sin, antiderivative: false as never})).toThrow(TypeError);
  });

  it('declines malformed or unknown domains, handles nonlinear assumptions and meters depth', () => {
    expect(integrate('[x,2]')).toMatchObject({kind: 'unsupported', reason: 'unsupported-domain'});
    expect(integrate('exp(x^300)')).toMatchObject({kind: 'limit', limit: 'algebra-degree'});
    expect(proven(integrate('sin(x)-cos(x)')).method).toBe('linearity');
    expect(integrate('2*exp(x^2)')).toMatchObject({kind: 'unsupported', reason: 'no-rule'});
    expect(integrate('exp(x^2)/2')).toMatchObject({kind: 'unsupported', reason: 'no-rule'});
    expect(integrate('tan(x)+exp(x^2)')).toMatchObject({kind: 'unsupported', reason: 'no-rule'});
    expect(proven(integrate('x^2', {assumptions: ['exp(a)==1']})).method).toBe('power');
    const real = math.symbolic.assumptions().with(math.symbolic.predicates.domain(math.parse('a'), 'real'));
    expect(proven(integrate('x^2', {assumptions: real})).method).toBe('power');
    expect(integrate('unknown(x)')).toMatchObject({kind: 'unsupported', reason: 'unsupported-domain'});
    expect(integrate('floor(x)')).toMatchObject({kind: 'unsupported', reason: 'unsupported-domain'});
    expect(integrate('log(-1)')).toMatchObject({kind: 'unsupported', reason: 'unsupported-domain'});
    expect(proven(integrate('x^2', {assumptions: ['a^2==1']})).method).toBe('power');
    expect(proven(integrate('x^2', {assumptions: ['a+b+c+d+f+g+h+j+k>0']})).method).toBe('power');
    expect(integrate('sin(exp(x))')).toMatchObject({kind: 'unsupported', reason: 'no-rule'});
    expect(integrate('exp(x/(1+x))')).toMatchObject({kind: 'unsupported', reason: 'no-rule'});
    const nested = 'exp('.repeat(70) + 'x' + ')'.repeat(70);
    expect(integrate(nested)).toMatchObject({kind: 'limit', limit: 'recursion-depth'});
    expect(integrate('x^3', {limits: {work: 240}})).toMatchObject({kind: 'limit'});
  });

  it('preserves install, revival, typed boundaries and bounded retry', () => {
    const group = importDependencies(create(all!), analysisDependencies);
    const input = JSON.parse(JSON.stringify(group.parse('exp(2*x)'), group.replacer), group.reviver);
    expect(proven(group.integrate(input, 'x'))).toEqual(proven(integrate('exp(2*x)')));
    expect(integrate('x^3', {domain: 'complex'})).toMatchObject({kind: 'unsupported', reason: 'complex-domain'});
    expect(() => group.integrate(input, 'pi')).toThrow(TypeError);
    expect(() => group.integrate(null as unknown as string, 'x')).toThrow(TypeError);
    expect(integrate('x^3', {limits: {work: 0}})).toMatchObject({kind: 'limit', limit: 'polynomial-work'});
    expect(integrate('x^3', {limits: {work: 40}})).toMatchObject({kind: 'limit'});
    expect(proven(integrate('x^3')).method).toBe('power');
  });
});


it('normalizes only the declared exact identities in derivative comparisons', () => {
  const context = new IntegrationContext('x', {}, math.symbolic, new CountingWork(100_000));
  const equal = (a: string, b: string) => new IntegralNormalForm(context).equal(math.parse(a), math.parse(b));
  expect(equal('exp(x)^2', 'exp(2*x)')).toBe(true);
  expect(equal('x*exp(x)*exp(2*x)', 'x*exp(3*x)')).toBe(true);
  expect(equal('sin(x)^2+cos(x)^2', '1')).toBe(true);
  expect(equal('sin(x)^2+cos(2*x)^2', '1')).toBe(false);
  expect(equal('1/(x-x)', '0')).toBe(false);
});

it('samples only admissible real substitutions with deterministic counterexamples', () => {
  const assumptionSet = math.symbolic.assumptions();
  const p = math.symbolic.predicates;
  const node = (value: string) => math.parse(value);
  const assumptions = assumptionSet
    .with(p.positive(node('x')))
    .with(p.nonnegative(node('x-1')))
    .with(p.nonpositive(node('1-x')))
    .with(p.negative(node('-x')))
    .with(p.nonzero(node('sec(x)')))
    .with(p.zero(node('x-1')))
    .with(p.defined(node('x')))
    .with(p.domain(node('x'), 'real'));
  const context = new IntegrationContext('x', {assumptions}, math.symbolic, new CountingWork(500_000));
  const residual = () => disproveIntegralDerivative(
    node('+x - (-x) + 3*x/(2+x)^2 + sec(x)'), node('0'), context);
  expect(residual()).toBeCloseTo(2 + 1 / 3 + 1 / Math.cos(1));
  expect(residual()).toBe(residual());
  expect(disproveIntegralDerivative(node('x^2'), node('x*x'), context)).toBeUndefined();
  expect(disproveIntegralDerivative(node('opaque(x)'), node('0'), context)).toBeUndefined();
  expect(disproveIntegralDerivative(node('[x,x]'), node('0'), context)).toBeUndefined();
  expect(disproveIntegralDerivative(node('[x,x]+1'), node('0'), context)).toBeUndefined();
  expect(disproveIntegralDerivative(node('mod(x,2)'), node('0'), context)).toBeUndefined();
  expect(disproveIntegralDerivative(node('x!'), node('0'), context)).toBeUndefined();
  const tight = new IntegrationContext('x', {assumptions: ['sin(x)==0', 'x>0']}, math.symbolic, new CountingWork(500_000));
  expect(disproveIntegralDerivative(node('x'), node('0'), tight)).toBeUndefined();
});
