import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {
  symbolicCoreFactories,
  symbolicjsFactories,
  symbolicSolverFactories
} from '../src/install.js';
import {importsymbolicjs, symbolicjsFactories as publicFactories} from '../src/index.js';
import type {symbolicjsInstance} from '../src/index.js';

describe('internal factory groups', () => {
  it('partitions the all-in-one factory list without changing its order', () => {
    expect([...symbolicjsFactories]).toEqual([...symbolicCoreFactories, ...symbolicSolverFactories]);
    expect(publicFactories).toBe(symbolicjsFactories);
    expect(new Set(symbolicjsFactories).size).toBe(symbolicjsFactories.length);
  });

  it('installs the core group alone with a working math.symbolic service', () => {
    const math = create(all!) as unknown as symbolicjsInstance;
    math.import([...symbolicCoreFactories]);

    const equation = math.parseEquation('x + 1 =:= 3');
    expect(equation.isEqualityNode).toBe(true);
    expect(math.symbolic.equivalent(math.parse('(x + 1)^2'), math.parse('x^2 + 2*x + 1'), {
      mode: 'conditional'
    }).truth).toBe('proven');
    expect((math as unknown as Record<string, unknown>).solveEquation).toBeUndefined();
  });

  it('adds the solver group to the same instance later', () => {
    const math = create(all!) as unknown as symbolicjsInstance;
    math.import([...symbolicCoreFactories]);
    const symbolic = math.symbolic;
    math.import([...symbolicSolverFactories]);

    expect(math.symbolic).toBe(symbolic);
    expect(math.symbolicKernel.symbolic).toBe(symbolic);
    expect(math.solveEquation('x + 1 =:= 3', 'x').kind).toBe('finite');
    expect(importsymbolicjs(create(all!)).symbolic).not.toBe(symbolic);
  });
});
