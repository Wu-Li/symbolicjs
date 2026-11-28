import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {
  CIRCULAR_FUNCTIONS,
  createCompoundTrigRewriteRules,
  importsymbolicjs,
  strategy
} from '../src/index.js';
import type {ParametricSolutions} from '../src/index.js';
import {DEFAULT_CIRCULAR_SEMANTICS, SymbolicRegistry} from '../src/core/registry.js';

function createMath() {
  return importsymbolicjs(create(all!));
}

describe('circular-function semantics in the registry', () => {
  it('installs circular facts in every default registry', () => {
    const math = createMath();
    const {registry} = math.symbolic;

    expect(registry.getFunction('sin')?.circular).toEqual({
      inverse: 'asin', periodMultiplier: 2, bounded: true, parity: 'odd'
    });
    expect(registry.getFunction('tan')?.circular?.periodMultiplier).toBe(1);
    expect(registry.getFunction('asin')?.circular).toBeUndefined();
    expect(CIRCULAR_FUNCTIONS).toBe(DEFAULT_CIRCULAR_SEMANTICS);
    expect(createMath().symbolic.registry).not.toBe(registry);
  });

  it('validates circular metadata', () => {
    expect(() => new SymbolicRegistry([], [{
      name: 'f', minimumArguments: 1, maximumArguments: 1, semantic: 'circular',
      circular: {inverse: '', periodMultiplier: 2, bounded: true, parity: 'odd'}
    }])).toThrow(TypeError);
    expect(() => new SymbolicRegistry([], [{
      name: 'f', minimumArguments: 1, maximumArguments: 1, semantic: 'circular',
      circular: {inverse: 'g', periodMultiplier: 0, bounded: true, parity: 'odd'}
    }])).toThrow(TypeError);
    const registry = new SymbolicRegistry([], [{
      name: 'f', minimumArguments: 1, maximumArguments: 1, semantic: 'circular',
      circular: {inverse: 'g', periodMultiplier: 2, bounded: false, parity: 'neither'}
    }]);
    expect(Object.isFrozen(registry.getFunction('f')?.circular)).toBe(true);
  });
});

describe('quotient nonzero judgments', () => {
  it('reduces nonzero(p / q) to its numerator and denominator', () => {
    const math = createMath();
    const {predicates} = math.symbolic;
    const judge = (source: string) => math.symbolic.ask(
      predicates.nonzero(math.parse(source)),
      {mode: 'conditional'}
    );

    const symbolic = judge('2 / a');
    expect(symbolic.truth).toBe('unknown');
    expect(symbolic.requirements.map((requirement) =>
      requirement.kind === 'property' ? `${requirement.property}:${requirement.expression}` : ''))
      .toEqual(['nonzero:a']);
    expect(judge('0 / a').truth).toBe('disproven');
    expect(math.symbolic.ask(predicates.nonzero(math.parse('2 / a')), {
      mode: 'conditional',
      assumptions: math.symbolic.assumptions().with(predicates.nonzero(math.parse('a')))
    }).truth).toBe('proven');
  });
});

describe('compound trigonometric rule pack', () => {
  it('includes the safe cancellation identities', () => {
    const math = createMath();
    const rules = createCompoundTrigRewriteRules(math.symbolic.nodes);
    const once = strategy.choice(...rules.map((rule) => strategy.rule(rule)));
    const apply = (source: string) => math.symbolic.rewriteExpression(math.parse(source), once).node.toString();

    expect(rules.map((rule) => rule.id)).toEqual(expect.arrayContaining([
      'arithmetic.additive-inverse',
      'arithmetic.subtract-self'
    ]));
    expect(apply('sin(x) + (-sin(x))')).toBe('0');
    expect(apply('-cos(x) + cos(x)')).toBe('0');
    expect(apply('tan(x) - tan(x)')).toBe('0');
    expect(apply('tan(x) - tan(y)')).toBe('tan(x) - tan(y)');
  });
});

describe('hygienic trig atom binding', () => {
  it('does not capture caller symbols named like internal atoms', () => {
    const math = createMath();
    const isolated = math.solveEquation('sin(x) =:= __symbolicjs_trig_atom / 2', 'x') as ParametricSolutions;
    expect(isolated.kind).toBe('parametric');
    expect(isolated.families.every((family) =>
      family.value.toString().includes('__symbolicjs_trig_atom / 2'))).toBe(true);

    const polynomial = math.solveEquation(
      'sin(x)^2 - __symbolicjs_trig_polynomial =:= 0',
      'x'
    );
    expect(['parametric', 'partial']).toContain(polynomial.kind);
  });
});
