import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import {sampleSatisfies} from '../src/core/verify.js';

/**
 * The E1.1 proof gate (docs/roadmap/epic-1-assumptions-and-signs.md): rounded
 * evaluation of a closed compound expression is never evidence. A literal or a
 * caller-bound value is judged in its own representation; standard named
 * constants have only their justified facts. Principles 1, 4 and 5.
 */
const math = importsymbolicjs(create(all!));
const {symbolic} = math;
const p = symbolic.predicates;
const truth = (predicate: Parameters<typeof symbolic.ask>[0], options: Record<string, unknown> = {}) =>
  symbolic.ask(predicate, {mode: 'conditional', domain: 'real', ...options}).truth;

describe('closed-expression proof gate', () => {
  it('proves only what a sound rule justifies, and leaves the rest undecided', () => {
    expect(truth(p.positive(math.parse('exp(-1000)')))).toBe('proven'); // underflows to 0
    // Correct facts with no rule yet: undecided, never decided from a float.
    expect(truth(p.zero(math.parse('sin(pi)')))).toBe('unknown'); // binary64: 1.2e-16
    expect(truth(p.defined(math.parse('1/sin(pi)')))).not.toBe('proven');
    expect(truth(p.finite(math.parse('exp(1000)')))).not.toBe('disproven'); // binary64: Infinity
    expect(truth(p.positive(math.parse('sin(1)')))).toBe('unknown');
    const positiveX = symbolic.assumptions().with(p.positive(math.parse('x')));
    expect(truth(p.zero(math.parse('x*sin(pi)')), {assumptions: positiveX})).not.toBe('disproven');
  });

  it('applies to require and to a guarded rewrite', () => {
    expect(symbolic.require(p.positive(math.parse('sin(1)')), {mode: 'strict', domain: 'real'}).kind)
      .toBe('rejected');
    // sqrt(u^2) -> u needs u >= 0; a float value of sin(1) is not a proof of it.
    const rewritten = symbolic.canonicalize(math.parse('sqrt(sin(1)^2)'), {profile: 'real-algebraic'});
    expect(rewritten.expression.toString()).not.toBe('sin(1)');
  });

  it('judges literals and caller-bound values in their own representation', () => {
    expect(truth(p.positive(math.parse('0.1')))).toBe('proven');
    expect(truth(p.even(math.parse('4')))).toBe('proven');
    expect(truth(p.odd(math.parse('4')))).toBe('disproven');
    expect(truth(p.integer(math.parse('1e20')))).toBe('proven');
    expect(truth(p.positive(math.parse('x + 1')), {scope: {x: 2}})).toBe('proven');
    expect(truth(p.negative(math.parse('x')), {scope: {x: -3}})).toBe('proven');
    // Parsed and constructed nodes agree.
    expect(truth(p.positive(symbolic.nodes.constant(2)))).toBe(truth(p.positive(math.parse('2'))));

    const big = importsymbolicjs(create(all!, {number: 'BigNumber', precision: 64}));
    const tiny = new big.ConstantNode(big.bignumber('1e-400')); // toNumber() gives 0
    const bigP = big.symbolic.predicates;
    expect(big.symbolic.ask(bigP.zero(tiny), {mode: 'conditional', domain: 'real'}).truth).toBe('disproven');
    expect(big.symbolic.ask(bigP.positive(tiny), {mode: 'conditional', domain: 'real'}).truth).toBe('proven');
    const huge = new big.ConstantNode(big.bignumber('1e400')); // toNumber() gives Infinity
    expect(big.symbolic.ask(bigP.finite(huge), {mode: 'conditional', domain: 'real'}).truth).toBe('proven');
    expect(big.symbolic.ask(bigP.even(huge), {mode: 'conditional', domain: 'real'}).truth).toBe('proven');

    const fraction = new math.ConstantNode(math.fraction(1, 3));
    expect(truth(p.positive(fraction))).toBe('proven');
    expect(truth(p.integer(fraction))).toBe('disproven');
  });

  it('gives standard named constants only their justified facts, respecting shadowing', () => {
    expect(truth(p.positive(math.parse('pi')))).toBe('proven');
    expect(truth(p.real(math.parse('pi')))).toBe('proven');
    expect(truth(p.nonzero(math.parse('phi')))).toBe('proven');
    expect(truth(p.negative(math.parse('SQRT2')))).toBe('disproven');
    // A float lookup is not evidence of integrality or parity.
    expect(truth(p.integer(math.parse('pi')))).toBe('unknown');
    expect(truth(p.even(math.parse('e')))).toBe('unknown');
    // A scope binding shadows the constant and is judged as the caller's value.
    expect(truth(p.positive(math.parse('pi')), {scope: {pi: -1}})).toBe('disproven');
  });

  it('settles array and object literals by their static type', () => {
    expect(truth(p.scalar(math.parse('[1, 2]')))).toBe('disproven');
    expect(truth(p.real(math.parse('[1, 2]')))).toBe('disproven');
    expect(truth(p.positive(math.parse('{a: 1}')))).toBe('disproven');
  });

  it('does not call imported functions to prove a property', () => {
    let calls = 0;
    const instance = importsymbolicjs(create(all!));
    instance.import({counted: (value: number) => {
      calls += 1;
      return value;
    }});
    instance.symbolic.ask(instance.symbolic.predicates.positive(instance.parse('counted(2)')),
      {mode: 'conditional', domain: 'real'});
    expect(calls).toBe(0);
  });
});

describe('representation-exact value judgments', () => {
  it('judges complex, bigint, fraction and BigNumber values exactly', () => {
    const complex = new math.ConstantNode(math.complex(0, 2) as never);
    expect(truth(p.real(complex))).toBe('disproven');
    expect(truth(p.complex(complex))).toBe('proven');
    expect(truth(p.nonzero(complex))).toBe('proven');
    expect(truth(p.positive(complex))).toBe('disproven');
    expect(truth(p.even(new math.ConstantNode(math.complex(4, 0) as never)))).toBe('proven');
    expect(truth(p.odd(math.parse('x')), {scope: {x: 7n}})).toBe('proven');
    expect(truth(p.negative(math.parse('x')), {scope: {x: -7n}})).toBe('proven');
    expect(truth(p.zero(math.parse('x')), {scope: {x: 0n}})).toBe('proven');
    expect(truth(p.negative(new math.ConstantNode(math.fraction(-1, 3))))).toBe('proven');
    expect(truth(p.zero(new math.ConstantNode(math.fraction(0))))).toBe('proven');
    expect(truth(p.odd(new math.ConstantNode(math.fraction(3))))).toBe('proven');
    expect(truth(p.integer(math.parse('0.5')))).toBe('disproven');
    expect(truth(p.finite(math.parse('x')), {scope: {x: Number.NaN}})).toBe('disproven');

    const big = importsymbolicjs(create(all!, {number: 'BigNumber'}));
    const ask = (predicate: Parameters<typeof big.symbolic.ask>[0]) =>
      big.symbolic.ask(predicate, {mode: 'conditional', domain: 'real'}).truth;
    const bp = big.symbolic.predicates;
    expect(ask(bp.negative(new big.ConstantNode(big.bignumber('-1e-400'))))).toBe('proven');
    expect(ask(bp.odd(new big.ConstantNode(big.bignumber('3'))))).toBe('proven');
    expect(ask(bp.integer(new big.ConstantNode(big.bignumber('2.5'))))).toBe('disproven');
    expect(ask(bp.finite(new big.ConstantNode(big.bignumber(Number.NaN))))).toBe('disproven');
    expect(ask(bp.zero(new big.ConstantNode(big.bignumber('0'))))).toBe('proven');
  });

  it('judges a non-standard or imported namespace value as the caller supplied it', () => {
    const instance = importsymbolicjs(create(all!));
    instance.import({g: 9.81, pi: -3}, {override: true});
    const ip = instance.symbolic.predicates;
    const ask = (predicate: Parameters<typeof instance.symbolic.ask>[0]) =>
      instance.symbolic.ask(predicate, {mode: 'conditional', domain: 'real'}).truth;
    expect(ask(ip.positive(instance.parse('g')))).toBe('proven');
    // pi no longer resolves to the standard constant, so its value is judged.
    expect(ask(ip.negative(instance.parse('pi')))).toBe('proven');
    expect(truth(p.domain(math.parse('pi'), 'integer'))).toBe('unknown');
    expect(truth(p.domain(math.parse('pi'), 'complex'))).toBe('proven');
  });
});

describe('verification sample checks', () => {
  const check = (kind: string, source: string, value: unknown) => {
    const expression = math.parse(source);
    const predicate = ['real', 'complex', 'integer', 'rational'].includes(kind)
      ? p.domain(expression, kind as 'real')
      : p.property(kind as 'positive', expression);
    return sampleSatisfies(predicate, () => {
      if (value instanceof Error) throw value;
      return value;
    });
  };

  it('evaluates unproven requirements at a sample as evidence only', () => {
    expect(check('defined', 'u', true)).toBe(true);
    expect(check('positive', 'u', true)).toBe(false);
    expect(check('positive', 'u', 2)).toBe(true);
    expect(check('nonnegative', 'u', 0)).toBe(true);
    expect(check('negative', 'u', -1)).toBe(true);
    expect(check('nonpositive', 'u', 1)).toBe(false);
    expect(check('zero', 'u', 0)).toBe(true);
    expect(check('nonzero', 'u', math.complex(0, 1))).toBe(true);
    expect(check('positive', 'u', math.complex(1, 1))).toBe(false);
    expect(check('finite', 'u', Number.POSITIVE_INFINITY)).toBe(false);
    expect(check('defined', 'u', new Error('undefined'))).toBe(false);
    expect(check('positive', 'u', 'text')).toBe(false);
    expect(check('real', 'u', math.complex(0, 1))).toBe(false);
    expect(check('real', 'u', 3)).toBe(true);
    expect(check('integer', 'u', 3)).toBe(true);
    expect(check('complex', 'u', math.complex(0, 1))).toBe(true);
    expect(check('rational', 'u', 3)).toBe(false);
    expect(check('even', 'u', 4)).toBe(false);
    expect(check('scalar', 'u', 4)).toBe(true);
  });
});
