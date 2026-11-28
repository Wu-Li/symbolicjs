import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';

function createMath() {
  return importsymbolicjs(create(all!));
}

describe('expression equivalence', () => {
  it('proves raw structural identity', () => {
    const math = createMath();
    const x = math.parse('x + 1');
    const result = math.symbolic.equivalent(x, x);

    expect(result.truth).toBe('proven');
    expect(result.evidence).toEqual([{kind: 'structural-identity'}]);
  });

  it('proves canonical scalar identity', () => {
    const math = createMath();
    // sin(x + 0) and sin(x) are different atoms to the difference stage, so this
    // identity needs canonicalization inside the function argument.
    const result = math.symbolic.equivalent(
      math.parse('sin(x + 0)'),
      math.parse('sin(x)'),
      {mode: 'conditional'}
    );

    expect(result.truth).toBe('proven');
    expect(result.evidence.some((entry) => entry.kind === 'canonical-identity')).toBe(true);
  });

  it('proves identities through the normalized polynomial difference over atoms', () => {
    const math = createMath();
    const proven = (left: string, right: string) => math.symbolic.equivalent(
      math.parse(left),
      math.parse(right),
      {domain: 'real', mode: 'conditional'}
    );

    const family = proven(
      '3 * -(-1 - (2 * _k0 * pi + asin(1 / 2))) / 3 - 1',
      'asin(1 / 2) + 2 * pi * _k0'
    );
    expect(family.truth).toBe('proven');
    expect(family.evidence).toEqual([{kind: 'polynomial-difference', detail: 'atoms:2'}]);
    expect(family.requirements.map((requirement) =>
      requirement.kind === 'property' ? `${requirement.property}:${requirement.expression}` : ''
    )).toEqual(expect.arrayContaining(['finite:pi', 'finite:asin(1 / 2)']));

    expect(proven('-(-sin(a)) / 1', 'sin(a)').truth).toBe('proven');
    expect(proven('x * sin(x) - sin(x) * x', '0').truth).toBe('proven');
    expect(proven('(x + 1)^2', 'x^2 + 2*x + 1').truth).toBe('proven');
    // Literals are exact decimals: 0.1 + 0.2 is exactly 0.3.
    expect(proven('x + 0.1 + 0.2', 'x + 0.3').truth).toBe('proven');
    expect(proven('x/3 + x/3 + x/3', 'x').truth).toBe('proven');
  });

  it('never proves an identity from floating-point rounding', () => {
    const math = createMath();
    const truth = (left: string, right: string) => math.symbolic.equivalent(
      math.parse(left),
      math.parse(right),
      {domain: 'real', mode: 'conditional'}
    ).truth;

    // In IEEE arithmetic 1 + 1e-17 === 1, and MathJS equal() treats 1e-17 as 0.
    expect(truth('x + 1e-17*x', 'x')).toBe('unknown');
    expect(truth('x + 1e-17', 'x')).toBe('unknown');
    expect(truth('1e-13*x^2 + x', 'x')).toBe('unknown');
    expect(truth('1 + 1e-17', '1')).toBe('unknown');
    expect(truth('0.1 + 0.2', '0.3')).toBe('proven');
  });

  it('treats atoms as finite indeterminates and keeps their finiteness requirement', () => {
    const math = createMath();
    const result = math.symbolic.equivalent(
      math.parse('log(0) - log(0)'),
      math.parse('0'),
      {domain: 'real', mode: 'conditional'}
    );

    expect(result.truth).toBe('proven');
    expect(result.requirements.map((requirement) => requirement.kind === 'property'
      ? `${requirement.property}:${requirement.expression}`
      : '')).toContain('finite:log(0)');
    expect(math.symbolic.equivalent(math.parse('sin(x)^2 + cos(x)^2'), math.parse('1'), {
      domain: 'real',
      mode: 'conditional'
    }).truth).toBe('unknown');
  });

  it('proves polynomial coefficient equality', () => {
    const math = createMath();
    const result = math.symbolic.equivalent(
      math.parse('(x + 1) * (x + 1)'),
      math.parse('x^2 + 2*x + 1'),
      {generators: ['x'], domain: 'real', mode: 'conditional'}
    );

    expect(result.truth).toBe('proven');
    expect(result.evidence.some((entry) => entry.kind === 'polynomial-coefficients')).toBe(true);
  });

  it('proves rational equality while preserving denominator requirements', () => {
    const math = createMath();
    const result = math.symbolic.equivalent(
      math.parse('(x^2 - 1) / (x - 1)'),
      math.parse('x + 1'),
      {generators: ['x'], domain: 'real', mode: 'conditional'}
    );

    expect(result.truth).toBe('proven');
    expect(result.requirements.length).toBeGreaterThan(0);
  });

  it('does not prove domain-sensitive identities without sufficient assumptions', () => {
    const math = createMath();
    const result = math.symbolic.equivalent(
      math.parse('sqrt(x^2)'),
      math.parse('x'),
      {domain: 'real', mode: 'strict'}
    );

    expect(result.truth).toBe('unknown');
  });
});
