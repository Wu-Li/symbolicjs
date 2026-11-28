import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import {exactRationalEquals, exactRationalValue} from '../src/core/exact-rational.js';
import {exactlyEquals} from '../src/core/exact-value.js';
import {structuralKey} from '../src/core/structural-key.js';

function createMath(config?: Parameters<typeof create>[1]) {
  return importsymbolicjs(create(all!, config));
}

const value = (text: string) => {
  const math = createMath();
  const exact = exactRationalValue(math.parse(text));
  return exact === null ? null : `${exact.numerator}/${exact.denominator}`;
};

describe('exact rational evaluation', () => {
  it('reads literals as exact decimals and evaluates arithmetic exactly', () => {
    expect(value('0.1 + 0.2 - 0.3')).toBe('0/1');
    expect(value('-1 + 1/3 + 1/3 + 1/3')).toBe('0/1');
    expect(value('1 + 1e-17 - 1')).toBe('1/100000000000000000');
    expect(value('(2/3)^-2')).toBe('9/4');
    expect(value('-(-(3))')).toBe('3/1');
    expect(value('+2.5e3')).toBe('2500/1');
  });

  it('declines anything that is not exact constant arithmetic', () => {
    for (const source of ['x + 1', 'sqrt(4)', 'pi', '1/0', '2^0.5', '2^1000', '0^0', 'i']) {
      expect(value(source), source).toBeNull();
    }
  });

  it('supports configured BigNumber and Fraction constants', () => {
    const big = createMath({number: 'BigNumber'});
    const fraction = createMath({number: 'Fraction'});
    expect(exactRationalValue(big.parse('0.1 + 0.2'))).toEqual({numerator: 3n, denominator: 10n});
    expect(exactRationalValue(fraction.parse('1/3 + 1/6'))).toEqual({numerator: 1n, denominator: 2n});
    expect(exactRationalEquals(big.parse('0.5 * 2'), 1)).toBe(true);
    expect(exactRationalEquals(big.parse('x'), 1)).toBeNull();
  });

  it('compares scalar values without MathJS tolerances', () => {
    const math = createMath();
    expect(exactlyEquals(1e-17, 0)).toBe(false);
    expect(exactlyEquals(-0, 0)).toBe(true);
    expect(exactlyEquals(math.bignumber('1.0000000000001'), 1)).toBe(false);
    expect(exactlyEquals(math.bignumber(1), 1)).toBe(true);
    expect(exactlyEquals(math.fraction(2, 2), 1)).toBe(true);
    expect(exactlyEquals(math.complex(1, 0), 1)).toBe(true);
    expect(exactlyEquals(math.complex(1, 1e-30), 1)).toBe(false);
    expect(exactlyEquals(1n, 1)).toBe(true);
    expect(exactlyEquals('1', 1)).toBe(false);
  });
});

describe('exact symbolic decisions', () => {
  it('judges constant arithmetic exactly', () => {
    const math = createMath();
    const {predicates} = math.symbolic;
    const ask = (predicate: Parameters<typeof math.symbolic.ask>[0]) => math.symbolic.ask(predicate).truth;

    expect(ask(predicates.zero(math.parse('1 + 1e-17 - 1')))).toBe('disproven');
    expect(ask(predicates.nonzero(math.parse('1 + 1e-17 - 1')))).toBe('proven');
    expect(ask(predicates.zero(math.parse('0.1 + 0.2 - 0.3')))).toBe('proven');
    expect(ask(predicates.positive(math.parse('1e-300')))).toBe('proven');
    expect(ask(predicates.integer(math.parse('6/3')))).toBe('proven');
    expect(ask(predicates.integer(math.parse('7/3')))).toBe('disproven');
  });

  it('keeps tiny polynomial coefficients and removes exactly cancelling ones', () => {
    const math = createMath();
    const terms = (source: string) => {
      const view = math.symbolic.algebra.polynomial(math.parse(source), {
        generators: ['x'],
        mode: 'conditional'
      });
      expect(view.kind).toBe('view');
      return view.kind === 'view' ? view.view.terms.length : -1;
    };

    expect(terms('1e-17*x')).toBe(1);
    expect(terms('x + 1e-17*x - x')).toBe(1);
    expect(terms('0.1*x + 0.2*x - 0.3*x')).toBe(0);
    expect(terms('x/3 + x/3 + x/3 - x')).toBe(0);
  });

  it('removes division by one as a conditional scalar rewrite', () => {
    const math = createMath();
    const conditional = math.symbolic.canonicalize(math.parse('sin(a) / 1'), {
      profile: 'scalar',
      domain: 'real',
      mode: 'conditional'
    });
    expect(conditional.expression.toString()).toBe('sin(a)');
    expect(conditional.trace.map((step) => step.rule)).toContain('remove-division-by-one');
    expect(conditional.requirements.map((requirement) =>
      requirement.kind === 'property' ? requirement.property : requirement.domain
    )).toContain('scalar');

    const strict = math.symbolic.canonicalize(math.parse('a / 1'), {
      profile: 'scalar',
      domain: 'real',
      mode: 'strict'
    });
    expect(strict.expression.toString()).toBe('a / 1');
    expect(math.symbolic.canonicalize(math.parse('a / 1.0000000000001'), {
      profile: 'scalar',
      mode: 'conditional'
    }).expression.toString()).toContain('/');
  });
});

describe('configured-instance evaluation', () => {
  it('evaluates nodes losslessly, unlike their printed source', () => {
    const math = createMath();
    const base = new math.ConstantNode(-3);
    const square = new math.OperatorNode('^', 'pow', [base, new math.ConstantNode(2)]);

    // MathJS prints this tree as "-3 ^ 2", which re-parses as -(3 ^ 2).
    expect(math.evaluate(square.toString({parenthesis: 'all'}))).toBe(-9);
    expect(math.symbolic.math.evaluate(square)).toBe(9);

    const complexProduct = new math.OperatorNode('*', 'multiply', [
      new math.SymbolNode('x'),
      new math.ConstantNode(math.complex(2, 3) as never)
    ]);
    expect(math.symbolic.math.evaluate(complexProduct, {x: 2})).toEqual(math.complex(4, 6));
  });

  it('keeps the configured numeric type', () => {
    const math = createMath({number: 'BigNumber'});
    const evaluated = math.symbolic.math.evaluate(math.parse('1/3'));
    expect(math.isBigNumber(evaluated)).toBe(true);
  });
});

describe('memoized structural keys', () => {
  it('produce the same keys as unmemoized encoding', () => {
    const math = createMath();
    const node = math.parse('sin(x + (y * 2)) / (x + (y * 2)) + [1, 2]');
    const operation = math.symbolic.operation();
    for (const parentheses of ['preserve', 'transparent'] as const) {
      const direct = structuralKey(node, {parentheses});
      expect(math.symbolic.structure.key(node, {parentheses}, operation)).toBe(direct);
      // Second call is served from the operation memo.
      expect(math.symbolic.structure.key(node, {parentheses}, operation)).toBe(direct);
    }
    expect(math.symbolic.structure.key(node, {parentheses: 'preserve'}, operation))
      .not.toBe(math.symbolic.structure.key(node, {parentheses: 'transparent'}, operation));
  });

  it('do not leak across operations after a caller mutates a node', () => {
    const math = createMath();
    const node = math.parse('x + 1') as import('mathjs').OperatorNode;
    const first = math.symbolic.operation();
    const before = math.symbolic.structure.key(node, {}, first);
    (node.args as import('mathjs').MathNode[])[1] = new math.ConstantNode(2);
    expect(math.symbolic.structure.key(node, {}, math.symbolic.operation())).not.toBe(before);
    expect(math.symbolic.structure.key(node)).toBe(structuralKey(math.parse('x + 2')));
  });
});

describe('exact decision branch contracts', () => {
  it('judges every property of exact constants', () => {
    const math = createMath();
    const {predicates} = math.symbolic;
    const truth = (predicate: Parameters<typeof math.symbolic.ask>[0]) => math.symbolic.ask(predicate).truth;
    const half = math.parse('1/2');
    const minusFour = math.parse('-8/2');

    for (const domain of ['complex', 'real', 'rational'] as const) {
      expect(truth(predicates.domain(half, domain))).toBe('proven');
    }
    expect(truth(predicates.integer(half))).toBe('disproven');
    for (const property of ['defined', 'finite', 'scalar', 'commutative'] as const) {
      expect(truth(predicates.property(property, half))).toBe('proven');
    }
    expect(truth(predicates.negative(minusFour))).toBe('proven');
    expect(truth(predicates.nonpositive(math.parse('0')))).toBe('proven');
    expect(truth(predicates.nonnegative(minusFour))).toBe('disproven');
    expect(truth(predicates.property('even', minusFour))).toBe('proven');
    expect(truth(predicates.property('odd', minusFour))).toBe('disproven');
    expect(truth(predicates.property('odd', half))).toBe('disproven');
    expect(truth(predicates.property('odd', math.parse('6/2')))).toBe('proven');
  });

  it('declines values and operators outside exact arithmetic', () => {
    const math = createMath();
    const big = createMath({number: 'BigNumber'});
    expect(exactRationalValue(new math.ConstantNode(Number.POSITIVE_INFINITY))).toBeNull();
    expect(exactRationalValue(new math.ConstantNode('text' as never))).toBeNull();
    expect(exactRationalValue(new math.ConstantNode(math.complex(1, 0) as never))).toBeNull();
    expect(exactRationalValue(big.parse('Infinity'))).toBeNull();
    expect(exactRationalValue(new math.ConstantNode(big.bignumber('Infinity') as never))).toBeNull();
    expect(exactRationalValue(math.parse('0 ^ -1'))).toBeNull();
    expect(exactRationalValue(math.parse('5 mod 2'))).toBeNull();
    expect(exactRationalValue(math.parse('(1e300 * 1e300) ^ 5'))).toBeNull();
    expect(exactRationalValue(new math.OperatorNode('+', 'unaryPlus', [
      new math.ConstantNode(1),
      new math.ConstantNode(2)
    ]))).toBeNull();
    expect(exactRationalValue(new math.ConstantNode(7n as never))).toEqual({numerator: 7n, denominator: 1n});
    expect(exactRationalValue(math.parse('2 - 5'))).toEqual({numerator: -3n, denominator: 1n});
    expect(exactRationalValue(math.parse('2 ^ -3'))).toEqual({numerator: 1n, denominator: 8n});
    expect(exactRationalEquals(math.parse('1/2'), 0.5)).toBeNull();
    expect(exactRationalEquals(math.parse('4/2'), 2)).toBe(true);
  });

  it('keeps canonical keys exact across numeric configurations', () => {
    const math = createMath();
    const key = (source: string, instance = math) => instance.symbolicKernel.canonicalKey(instance.parse(source));

    expect(key('2/4')).toBe('number:0.5');
    expect(key('1/3')).toBe('rational:1/3');
    expect(key('1/3')).not.toBe(key('0.3333333333333333'));
    expect(key('sqrt(2)')).toBe('number:' + Math.SQRT2.toString());
    expect(key('sqrt(-1)').startsWith('canonical:')).toBe(true);
    const big = createMath({number: 'BigNumber'});
    expect(key('sqrt(2)', big)).toMatch(/^number:1\.41421356/);
    const bigint = createMath({number: 'bigint'});
    expect(bigint.symbolicKernel.canonicalKey(new bigint.FunctionNode('abs', [new bigint.ConstantNode(5n as never)])))
      .toBe('number:5');
  });

  it('verifies bigint-configured evaluations and inconsistent requirement sets', () => {
    const bigint = createMath({number: 'bigint'});
    expect(bigint.symbolic.verifySubstitution(
      new bigint.FunctionNode('abs', [new bigint.SymbolNode('x')]),
      new bigint.ConstantNode(3n as never),
      'x',
      new bigint.ConstantNode(-3n as never),
      {mode: 'conditional'}
    ).status).toBe('proven');

    const math = createMath();
    const {predicates} = math.symbolic;
    expect(math.symbolic.verifySubstitution(
      math.parse('x'),
      math.parse('a'),
      'x',
      math.parse('a'),
      {
        domain: 'real',
        mode: 'conditional',
        requirements: [predicates.positive(math.parse('a')), predicates.negative(math.parse('a'))]
      }
    )).toMatchObject({status: 'rejected', reason: 'contradictory-conditions'});
  });
});

describe('exact root folding', () => {
  it('does not fold irrational roots that square back at BigNumber precision', () => {
    const big = createMath({number: 'BigNumber'});
    const canonical = (source: string) => big.symbolic.canonicalize(big.parse(source), {
      profile: 'scalar',
      mode: 'conditional'
    }).expression.toString();

    // At 64 digits, sqrt(2)^2 rounds to exactly 2, so a precision-based check
    // would treat the 64-digit decimal as the exact root.
    expect(canonical('sqrt(2)')).toBe('sqrt(2)');
    expect(canonical('sqrt(4)')).toBe('2');
    expect(canonical('sqrt(2.25)')).toBe('1.5');
  });
});
