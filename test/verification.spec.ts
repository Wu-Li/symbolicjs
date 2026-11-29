import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';

function createMath() {
  return importsymbolicjs(create(all!));
}

describe('shared substitution verification', () => {
  it('proves exact substitutions symbolically', () => {
    const math = createMath();
    const result = math.symbolic.verifySubstitution(
      math.parse('x + 1'),
      math.parse('3'),
      'x',
      math.parse('2'),
      {domain: 'real', mode: 'conditional'}
    );

    expect(result.status).toBe('proven');
    expect(result.evidence.some((entry) => entry.kind === 'equivalence')).toBe(true);
  });

  it('rejects constant numeric mismatches', () => {
    const math = createMath();
    const result = math.symbolic.verifySubstitution(
      math.parse('x + 1'),
      math.parse('3'),
      'x',
      math.parse('3'),
      {domain: 'real', mode: 'conditional'}
    );

    expect(result).toMatchObject({status: 'rejected', reason: 'numeric-mismatch'});
  });

  it('keeps sampled agreement inconclusive', () => {
    const math = createMath();
    const result = math.symbolic.verifySubstitution(
      math.parse('x'),
      math.parse('exp(2*a)'),
      'x',
      math.parse('exp(a)^2'),
      {domain: 'real', mode: 'conditional'}
    );

    expect(result).toMatchObject({status: 'inconclusive', reason: 'numeric-evidence-only'});
  });

  it('uses caller-supplied samples for numeric evidence', () => {
    const math = createMath();
    const result = math.symbolic.verifySubstitution(
      math.parse('x'),
      math.parse('exp(2*a)'),
      'x',
      math.parse('exp(a)^2'),
      {domain: 'real', mode: 'conditional', samples: [-2, 4]}
    );

    expect(result).toMatchObject({status: 'inconclusive', reason: 'numeric-evidence-only'});
  });

  it('proves radical identities, using the candidate requirements as assumptions', () => {
    const math = createMath();
    const verify = (lhs: string, rhs: string, candidate: string, requirements: string[] = []) =>
      math.symbolic.verifySubstitution(math.parse(lhs), math.parse(rhs), 'x', math.parse(candidate), {
        domain: 'real',
        mode: 'conditional',
        requirements: requirements.map((source) => math.symbolic.predicates.nonnegative(math.parse(source)))
      }).status;

    expect(verify('x', 'abs(a)', 'sqrt(a^2)')).toBe('proven');
    expect(verify('a', 'x^2', 'nthRoot(a, 2)', ['a'])).toBe('proven');
    expect(verify('a', 'x^2', '-sqrt(a)', ['a'])).toBe('proven');
    expect(verify('a', 'sqrt(x)', 'a^2', ['a'])).toBe('proven');
    // Without a >= 0, sqrt(a^2) = a is false for negative a.
    expect(verify('a', 'sqrt(x)', 'a^2')).not.toBe('proven');
  });

  it('uses samples only to disprove parameterized false candidates', () => {
    const math = createMath();
    const result = math.symbolic.verifySubstitution(
      math.parse('x'),
      math.parse('a + 1'),
      'x',
      math.parse('a + 2'),
      {domain: 'real', mode: 'conditional'}
    );

    expect(result.status).toBe('rejected');
  });

  it('preserves definedness requirements', () => {
    const math = createMath();
    const result = math.symbolic.verifySubstitution(
      math.parse('1 / x'),
      math.parse('1'),
      'x',
      math.parse('y'),
      {domain: 'real', mode: 'conditional'}
    );

    expect(result.requirements.some((requirement) =>
      requirement.kind === 'property' && requirement.property === 'nonzero'
    )).toBe(true);
  });

  it('reports undefined constant candidates without treating them as mismatches', () => {
    const math = createMath();
    const result = math.symbolic.verifySubstitution(
      math.parse('x'),
      math.parse('missingFunction(1)'),
      'x',
      math.parse('1'),
      {domain: 'real', mode: 'conditional'}
    );

    expect(result).toMatchObject({status: 'rejected', reason: 'undefined-candidate'});
    expect(result.evidence).toEqual([]);
  });

  it('reports no valid samples when every parameterized evaluation is undefined', () => {
    const math = createMath();
    const result = math.symbolic.verifySubstitution(
      math.parse('x'),
      math.parse('missingFunction(a)'),
      'x',
      math.parse('a'),
      {domain: 'real', mode: 'conditional'}
    );

    expect(result).toMatchObject({status: 'inconclusive', reason: 'no-valid-samples'});
    expect(result.evidence).toEqual([]);
  });

  it('accepts configured BigNumber scalar evaluations', () => {
    const math = importsymbolicjs(create(all!, {number: 'BigNumber'}));
    const result = math.symbolic.verifySubstitution(
      math.parse('x'),
      math.parse('1 / 3'),
      'x',
      math.parse('1 / 3'),
      {domain: 'real', mode: 'conditional'}
    );

    expect(result.status).toBe('proven');
  });

  it('handles boolean-valued constant verification', () => {
    const math = createMath();
    const result = math.symbolic.verifySubstitution(
      math.parse('x'),
      math.parse('2 < 3'),
      'x',
      math.parse('true'),
      {mode: 'conditional'}
    );

    expect(result.status).toBe('proven');
  });

  it('rejects mixed boolean and numeric constants', () => {
    const math = createMath();
    const result = math.symbolic.verifySubstitution(
      math.parse('x'),
      math.parse('1'),
      'x',
      math.parse('true'),
      {mode: 'conditional'}
    );

    expect(result.status).toBe('rejected');
  });

  it('compares finite complex scalar values', () => {
    const math = createMath();
    const result = math.symbolic.verifySubstitution(
      math.parse('x'),
      math.parse('2 + 3i'),
      'x',
      math.parse('2 + 4i'),
      {domain: 'complex', mode: 'conditional'}
    );

    expect(result.status).toBe('rejected');
  });

  it('rejects contradictory caller requirements', () => {
    const math = createMath();
    const {predicates} = math.symbolic;
    const result = math.symbolic.verifySubstitution(
      math.parse('x'),
      math.parse('1'),
      'x',
      math.parse('1'),
      {
        domain: 'real',
        mode: 'conditional',
        requirements: [predicates.negative(math.parse('1'))]
      }
    );

    expect(result).toMatchObject({status: 'rejected', reason: 'contradictory-conditions'});
  });

  it('skips samples that violate caller requirements', () => {
    const math = createMath();
    const {predicates} = math.symbolic;
    // log(x, b) = y with x = b^y needs b > 0 and b != 1; unrestricted samples
    // (b = -3) would evaluate outside the real domain and look like a mismatch.
    const verify = (requirements: readonly ReturnType<typeof predicates.positive>[]) =>
      math.symbolic.verifySubstitution(
        math.parse('log(x, b)'),
        math.parse('y'),
        'x',
        math.parse('b ^ y'),
        {domain: 'real', mode: 'conditional', requirements}
      );

    expect(verify([
      predicates.positive(math.parse('b')),
      predicates.nonzero(math.parse('b - 1'))
    ]).status).not.toBe('rejected');
  });

  it('reports no valid samples when requirements exclude every sample', () => {
    const math = createMath();
    const result = math.symbolic.verifySubstitution(
      math.parse('x'),
      math.parse('exp(2*a)'),
      'x',
      math.parse('exp(a) ^ 2'),
      {
        domain: 'real',
        mode: 'conditional',
        requirements: [math.symbolic.predicates.positive(math.parse('a - 10'))]
      }
    );

    expect(result).toMatchObject({status: 'inconclusive', reason: 'no-valid-samples'});
  });

  it('does not accept a proof whose requirements are disproven', () => {
    const math = createMath();
    const result = math.symbolic.verifySubstitution(
      math.parse('x - log(0)'),
      math.parse('0'),
      'x',
      math.parse('log(0)'),
      {domain: 'real', mode: 'conditional', definedness: 'legacy-solver'}
    );

    expect(result.status).not.toBe('proven');
  });

  it('evaluates candidates whose printed form does not round-trip', () => {
    const math = createMath();
    // (--3 - sqrt(-3 ^ 2 - 4 * 2)) / (2 * 2) as built by the solver: the printed
    // form re-parses with -(3 ^ 2) and would evaluate to a complex value.
    const negativeThree = new math.ConstantNode(-3);
    const discriminant = new math.OperatorNode('-', 'subtract', [
      new math.OperatorNode('^', 'pow', [negativeThree, new math.ConstantNode(2)]),
      new math.OperatorNode('*', 'multiply', [new math.ConstantNode(4), new math.ConstantNode(2)])
    ]);
    const root = new math.OperatorNode('/', 'divide', [
      new math.OperatorNode('-', 'subtract', [
        new math.OperatorNode('-', 'unaryMinus', [negativeThree]),
        new math.FunctionNode('sqrt', [discriminant])
      ]),
      new math.OperatorNode('*', 'multiply', [new math.ConstantNode(2), new math.ConstantNode(2)])
    ]);
    const result = math.symbolic.verifySubstitution(
      math.parse('2 * x^2 - 3 * x + 1'),
      math.parse('0'),
      'x',
      root,
      {domain: 'real', mode: 'conditional'}
    );

    expect(result.status).toBe('proven');
  });

  it('rejects invalid tolerance', () => {
    const math = createMath();
    expect(() => math.symbolic.verifySubstitution(
      math.parse('x'),
      math.parse('1'),
      'x',
      math.parse('1'),
      {tolerance: 0}
    )).toThrow(RangeError);
  });
});
