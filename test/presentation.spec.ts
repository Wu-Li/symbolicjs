import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import type {FiniteSolutions} from '../src/index.js';
import {printSafe} from '../src/core/presentation.js';

function createMath() {
  return importsymbolicjs(create(all!));
}

describe('print-safe solver output', () => {
  it('parenthesizes constants whose printed form would re-parse differently', () => {
    const math = createMath();
    const {nodes} = math.symbolic;
    const negativeBase = new math.OperatorNode('^', 'pow', [new math.ConstantNode(-5), new math.ConstantNode(2)]);
    const complexFactor = new math.OperatorNode('*', 'multiply', [
      new math.SymbolNode('x'),
      new math.ConstantNode(math.complex(2, 3) as never)
    ]);
    const fractionExponent = new math.OperatorNode('^', 'pow', [
      new math.SymbolNode('x'),
      new math.ConstantNode(math.fraction(1, 3) as never)
    ]);

    expect(negativeBase.toString()).toBe('-5 ^ 2');
    expect(printSafe(negativeBase, nodes).toString()).toBe('(-5) ^ 2');
    expect(math.evaluate(printSafe(negativeBase, nodes).toString())).toBe(25);
    expect(math.evaluate(printSafe(complexFactor, nodes).toString(), {x: 2}))
      .toEqual(math.complex(4, 6));
    expect(printSafe(fractionExponent, nodes).toString()).toContain('(');

    const safe = math.parse('x ^ -2 - -5 * 2');
    expect(printSafe(safe, nodes)).toBe(safe);
  });

  it('prints quadratic roots that re-parse to their values', () => {
    const math = createMath();
    const result = math.solveEquation('x*x - 5*x + 6 =:= 0', 'x') as FiniteSolutions;

    expect(result.kind).toBe('finite');
    for (const solution of result.solutions) {
      expect(math.evaluate(solution.value.toString())).toBeCloseTo(solution.value.evaluate());
    }
    expect(result.solutions.map((solution) => solution.value.toString()).join(' ')).not.toContain('--');
  });
});

describe('tolerance-free simplification and tiny coefficients', () => {
  it('does not let MathJS simplifyCore zero tiny constants', () => {
    const math = createMath();
    // simplifyCore(1e-17 * 1) is 0 under MathJS tolerances.
    expect(math.simplifyCore(math.parse('1e-17 * 1')).toString()).toBe('0');
    expect(math.symbolicKernel.simplify(math.parse('1e-17 * 1')).toString()).toBe('1e-17 * 1');
    expect(math.symbolicKernel.simplify(math.parse('2 * 1')).toString()).toBe('2');
  });

  it('keeps both roots of a quadratic with a tiny coefficient', () => {
    const math = createMath();
    const result = math.solveEquation('x*x + 1e-17*x =:= 0', 'x') as FiniteSolutions;
    const values = result.solutions.map((solution) => Number(solution.value.evaluate())).sort();

    expect(result.kind).toBe('finite');
    expect(values).toHaveLength(2);
    expect(values[0]).toBeCloseTo(-1e-17, 30);
    expect(values[1]).toBe(0);
  });
});
