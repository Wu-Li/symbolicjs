import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import {finiteNumber, finiteScalar} from '../src/core/scalar.js';
import {substituteSymbol, substituteSymbols} from '../src/core/substitution.js';

function createMath(config?: Parameters<typeof create>[1]) {
  return importsymbolicjs(create(all!, config));
}

describe('shared symbol substitution', () => {
  it('substitutes simultaneously and immutably', () => {
    const math = createMath();
    const source = math.parse('a - b');
    const swapped = substituteSymbols(source, new Map([
      ['a', math.parse('b')],
      ['b', math.parse('a')]
    ]));

    expect(swapped.toString()).toBe('b - a');
    expect(source.toString()).toBe('a - b');
    expect(substituteSymbols(source, new Map())).toBe(source);
  });

  it('leaves function names alone', () => {
    const math = createMath();
    expect(substituteSymbol(math.parse('sin(x) + sin'), 'sin', math.parse('2')).toString())
      .toBe('sin(x) + 2');
    expect(math.symbolicKernel.substitute(math.parse('f(f)'), 'f', math.parse('y')).toString())
      .toBe('f(y)');
  });

  it('validates its inputs', () => {
    const math = createMath();
    expect(() => substituteSymbols(null as never, new Map())).toThrow(TypeError);
    expect(() => substituteSymbols(math.parse('x'), new Map([['x', 1 as never]])))
      .toThrow(TypeError);
    expect(() => substituteSymbols(math.parse('x'), new Map([['', math.parse('1')]])))
      .toThrow(TypeError);
  });
});

describe('finite scalar conversion', () => {
  it('converts configured numeric values at an explicit approximation boundary', () => {
    const math = createMath();
    expect(finiteNumber(2)).toBe(2);
    expect(finiteNumber(Number.NaN)).toBeNull();
    expect(finiteNumber(5n)).toBe(5);
    expect(finiteNumber(math.bignumber('0.5'))).toBe(0.5);
    expect(finiteNumber(math.fraction(1, 4))).toBe(0.25);
    expect(finiteNumber(math.complex(3, 0))).toBe(3);
    expect(finiteNumber(math.complex(3, 1))).toBeNull();
    expect(finiteNumber('3')).toBeNull();
    expect(finiteNumber({valueOf: () => 'x'})).toBeNull();
    expect(finiteScalar(math.complex(1, -2))).toEqual({re: 1, im: -2});
    expect(finiteScalar(math.complex(Number.NaN, 0))).toBeNull();
    expect(finiteScalar(7)).toEqual({re: 7, im: 0});
    expect(finiteScalar(null)).toBeNull();
  });

  it('verifies Fraction-valued constant candidates', () => {
    const math = createMath({number: 'Fraction'});
    expect(math.symbolicKernel.verify(
      math.parseEquation('2 * x =:= 1'),
      'x',
      math.parse('1/2')
    ).status).toBe('proven');
  });
});
