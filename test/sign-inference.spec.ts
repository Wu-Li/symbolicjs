import fc from 'fast-check';
import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import {exactRationalValue} from '../src/core/exact-rational.js';
import {SymbolicRegistry} from '../src/core/registry.js';
import {POSITIVE} from '../src/core/sign.js';

const math = importsymbolicjs(create(all!));
const {symbolic} = math;
const {predicates} = symbolic;

function assumptions(facts: Record<string, 'positive' | 'negative' | 'nonnegative' | 'nonpositive'>) {
  let set = symbolic.assumptions();
  for (const [name, property] of Object.entries(facts)) {
    set = set.with(predicates.property(property, math.parse(name)));
  }
  return set;
}

function truth(
  property: 'positive' | 'negative' | 'nonnegative' | 'nonpositive' | 'zero' | 'nonzero',
  source: string,
  facts: Record<string, 'positive' | 'negative' | 'nonnegative' | 'nonpositive'> = {},
  domain: 'real' | 'complex' = 'real'
) {
  return symbolic.ask(predicates.property(property, math.parse(source)), {
    mode: 'conditional',
    domain,
    assumptions: assumptions(facts)
  }).truth;
}

describe('compositional sign inference', () => {
  it('proves signs of arithmetic under assumptions', () => {
    expect(truth('positive', 'F/m', {F: 'positive', m: 'positive'})).toBe('proven');
    expect(truth('nonnegative', 'a^2')).toBe('proven');
    expect(truth('positive', '1 + a^2')).toBe('proven');
    expect(truth('nonzero', '1 + a^2')).toBe('proven');
    expect(truth('negative', 'x*y', {x: 'positive', y: 'negative'})).toBe('proven');
    expect(truth('positive', 'x + y', {x: 'positive', y: 'nonnegative'})).toBe('proven');
    expect(truth('positive', '-x', {x: 'negative'})).toBe('proven');
    expect(truth('positive', 'x^(-2)', {x: 'negative'})).toBe('proven');
    expect(truth('negative', 'x^3', {x: 'negative'})).toBe('proven');
    expect(truth('positive', 'x^(1/2)', {x: 'positive'})).toBe('proven');
    expect(truth('positive', '2*pi')).toBe('proven');
  });

  it('decides exact constant subtrees exactly, never from floats', () => {
    expect(truth('negative', '2 - 3')).toBe('proven');
    expect(truth('positive', '2^3 - 9')).toBe('disproven');
    // Exactly 1, although binary64 evaluation gives -7.
    expect(truth('positive', '(100000000000000000 + 8) - 100000000000000000 - 7')).toBe('proven');
  });

  it('declines what it cannot prove', () => {
    expect(truth('positive', 'x - y', {x: 'positive', y: 'positive'})).toBe('unknown');
    expect(truth('nonnegative', 'a^2/b')).toBe('unknown');
    expect(truth('positive', 'x^(1/2)')).toBe('unknown');
    expect(truth('positive', 'a')).toBe('unknown');
    // No sign reasoning in the complex domain.
    expect(truth('nonnegative', 'a^2', {}, 'complex')).not.toBe('proven');
  });

  it('disproves signs only when the inferred set excludes them', () => {
    expect(truth('negative', '1 + a^2')).toBe('disproven');
    expect(truth('zero', 'x*y', {x: 'positive', y: 'positive'})).toBe('disproven');
    expect(truth('positive', 'x*y', {x: 'positive', y: 'negative'})).toBe('disproven');
  });

  it('keeps division requirements in conditional mode', () => {
    const judgment = symbolic.ask(predicates.positive(math.parse('1/x^2')), {mode: 'conditional', domain: 'real'});
    expect(judgment.truth).toBe('unknown');
    expect(judgment.requirements.map((requirement) => String(requirement.expression))).toContain('x ^ 2');
  });

  it('treats only genuinely free symbols as real in the real domain', () => {
    const real = (source: string, domain: 'real' | 'complex' = 'real') =>
      symbolic.ask(predicates.real(math.parse(source)), {mode: 'conditional', domain}).truth;
    expect(real('a')).toBe('proven');
    expect(real('i')).toBe('disproven');
    expect(real('a', 'complex')).not.toBe('proven');
    expect(symbolic.ask(predicates.real(math.parse('a')), {mode: 'conditional', domain: 'real', scope: {a: math.complex(0, 1)}}).truth)
      .toBe('disproven');
  });
});

describe('registry sign facets', () => {
  it('gives function calls their signs under the stated requirements', () => {
    expect(truth('negative', '-sqrt(x)', {x: 'positive'})).toBe('proven');
    expect(truth('positive', 'sqrt(x)', {x: 'positive'})).toBe('proven');
    expect(truth('positive', 'exp(a)')).toBe('proven');
    expect(truth('nonnegative', 'abs(a)')).toBe('proven');
    expect(truth('positive', 'cosh(a) + exp(b)')).toBe('proven');
    expect(truth('positive', 'x*exp(-x)', {x: 'positive'})).toBe('proven');
    expect(truth('negative', 'nthRoot(x, 3)', {x: 'negative'})).toBe('proven');
    expect(truth('nonnegative', 'nthRoot(x, 4)', {x: 'nonnegative'})).toBe('proven');
    expect(truth('negative', 'atan(x) + sinh(x) + tanh(x) + cbrt(x) + cube(x)', {x: 'negative'})).toBe('proven');
    expect(truth('nonnegative', 'square(a) + abs(b)')).toBe('proven');
    expect(truth('positive', 'sign(x)', {x: 'positive'})).toBe('proven');
    expect(truth('positive', 'asin(x)', {x: 'positive'})).not.toBe('disproven');
  });

  it('compares logarithm arguments with 1 and needs the one-argument form', () => {
    const greaterThanOne = symbolic.assumptions().with(predicates.positive(math.parse('x - 1')));
    const ask = (property: 'positive' | 'negative', source: string, set = greaterThanOne) =>
      symbolic.ask(predicates.property(property, math.parse(source)), {mode: 'conditional', domain: 'real', assumptions: set}).truth;
    expect(ask('positive', 'log(x)')).toBe('proven');
    expect(ask('positive', 'log10(x) + log2(x)')).toBe('proven');
    expect(truth('positive', 'log(x)', {x: 'positive'})).toBe('unknown');
    expect(truth('negative', 'log(x)', {x: 'positive'})).toBe('unknown');
    const unit = symbolic.assumptions().with(predicates.positive(math.parse('x'))).with(predicates.negative(math.parse('x - 1')));
    expect(ask('negative', 'log(x)', unit)).toBe('proven');
    // log(x, b) depends on its base.
    expect(ask('positive', 'log(x, 2)')).toBe('unknown');
  });

  it('derives symbol signs from assumed bounds', () => {
    const bound = (source: string) => symbolic.assumptions().with(predicates.positive(math.parse(source)));
    const positive = (set: ReturnType<typeof bound>) =>
      symbolic.ask(predicates.positive(math.parse('x')), {mode: 'conditional', domain: 'real', assumptions: set}).truth;
    expect(positive(bound('x - 1'))).toBe('proven');
    expect(positive(bound('x - 0'))).toBe('proven');
    expect(positive(bound('x + 1'))).toBe('unknown');
  });

  it('returns the requirements it cannot prove', () => {
    const judgment = symbolic.ask(predicates.positive(math.parse('exp(f(x))')), {mode: 'conditional', domain: 'real'});
    expect(judgment.truth).toBe('unknown');
    expect(judgment.requirements.map((requirement) => String(requirement.expression))).toEqual(['f(x)']);
    expect(symbolic.ask(predicates.nonnegative(math.parse('acos(x)')), {mode: 'conditional', domain: 'real'})
      .requirements.map((requirement) => String(requirement.expression))).toContain('1 - x ^ 2');
  });

  it('validates and stores caller sign facets', () => {
    const registry = new SymbolicRegistry().withFunction({
      name: 'softplus', minimumArguments: 1, maximumArguments: 1, sign: () => POSITIVE
    });
    expect(registry.getFunction('softplus')?.sign?.([], {} as never)).toBe(POSITIVE);
    expect(() => new SymbolicRegistry().withFunction({
      name: 'bad', minimumArguments: 1, maximumArguments: 1, sign: 1 as never
    })).toThrow(TypeError);
  });
});

describe('sign inference agrees with exact evaluation', () => {
  type Facts = Record<string, 'positive' | 'negative' | 'nonnegative' | 'nonpositive'>;
  const leaf = fc.oneof(
    fc.constantFrom('x', 'y', 'z'),
    fc.integer({min: -4, max: 4}).map(String)
  );
  const expression: fc.Arbitrary<string> = fc.letrec<{node: string}>((tie) => ({
    node: fc.oneof(
      {depthSize: 'small', withCrossShrink: true},
      leaf,
      fc.tuple(tie('node'), fc.constantFrom('+', '-', '*', '/'), tie('node')).map(([l, op, r]) => `(${l}) ${op} (${r})`),
      fc.tuple(tie('node'), fc.integer({min: -3, max: 3})).map(([base, n]) => `(${base})^(${n})`),
      tie('node').map((inner) => `-(${inner})`)
    )
  })).node;
  const property = fc.constantFrom('positive', 'negative', 'nonnegative', 'nonpositive') as
    fc.Arbitrary<'positive' | 'negative' | 'nonnegative' | 'nonpositive'>;
  const facts: fc.Arbitrary<Facts> = fc.record({x: property, y: property, z: property});
  const sample = (fact: string): number[] => {
    switch (fact) {
      case 'positive': return [1, 2, 1 / 3];
      case 'negative': return [-1, -2, -1 / 3];
      case 'nonnegative': return [0, 1, 3];
      default: return [0, -1, -3];
    }
  };

  it('never proves a sign that a satisfying rational sample contradicts', () => {
    let decided = 0;
    fc.assert(fc.property(expression, facts, property, (source, assumed, asked) => {
      const verdict = truth(asked, source, assumed);
      decided += verdict === 'unknown' ? 0 : 1;
      if (verdict === 'unknown') return;
      const holds = verdict === 'proven';
      for (const x of sample(assumed.x!)) {
        for (const y of sample(assumed.y!)) {
          for (const z of sample(assumed.z!)) {
            const substituted = math.parse(source).transform((node) =>
              node.type === 'SymbolNode' && ['x', 'y', 'z'].includes((node as unknown as {name: string}).name)
                ? math.parse(`(${String({x, y, z}[(node as unknown as {name: 'x' | 'y' | 'z'}).name])})`)
                : node);
            const value = exactRationalValue(substituted);
            if (value === null) continue; // undefined at this sample (division by zero)
            const sign = value.numerator === 0n ? 0 : value.numerator > 0n ? 1 : -1;
            const satisfied = asked === 'positive' ? sign > 0
              : asked === 'negative' ? sign < 0
                : asked === 'nonnegative' ? sign >= 0 : sign <= 0;
            expect(satisfied, `${asked}(${source}) with x=${x}, y=${y}, z=${z}`).toBe(holds);
          }
        }
      }
    }), {seed: 20261128, numRuns: 300});
    // The property is only meaningful if many judgments are decided.
    expect(decided).toBeGreaterThan(60);
  }, 60_000);
});

describe('registry behaviour facets', () => {
  const registry = math.symbolic.registry;
  const facet = (value: unknown, args: readonly unknown[]): unknown =>
    typeof value === 'function' ? (value as (args: readonly unknown[]) => unknown)(args) : value;

  it('records strict monotonicity, ranges and continuity on the domain of definition', () => {
    expect(registry.getFunction('exp')?.monotonicity).toBe('increasing');
    expect(registry.getFunction('acos')?.monotonicity).toBe('decreasing');
    expect(registry.getFunction('cosh')?.monotonicity).toBe('none');
    expect(registry.getFunction('atan')?.range).toEqual({
      infimum: '-pi/2', infimumAttained: false, supremum: 'pi/2', supremumAttained: false
    });
    expect(registry.getFunction('sqrt')?.range).toMatchObject({infimum: '0', infimumAttained: true});
    expect(registry.getFunction('sign')?.continuity).toBe('piecewise');
    expect(registry.getFunction('floor')?.continuity).toBe('piecewise');
    expect(registry.getFunction('sin')?.continuity).toBe('on-domain');
    // sec takes values outside (-1, 1): no single-interval range.
    expect(registry.getFunction('sec')?.range).toBeUndefined();
    // Every function with a monotonicity facet has a range, except where the
    // range is not one interval.
    for (const name of ['exp', 'log10', 'sqrt', 'cbrt', 'atan', 'asin', 'acos', 'sinh', 'tanh', 'cube']) {
      expect(registry.getFunction(name)?.range, name).toBeDefined();
    }
  });

  it('makes argument-dependent facets explicit', () => {
    const log = registry.getFunction('log')!;
    expect(facet(log.monotonicity, [math.parse('x')])).toBe('increasing');
    expect(facet(log.monotonicity, [math.parse('x'), math.parse('2')])).toBeNull();
    const root = registry.getFunction('nthRoot')!;
    expect(facet(root.range, [math.parse('x'), math.parse('3')])).toMatchObject({infimum: '-Infinity'});
    expect(facet(root.range, [math.parse('x'), math.parse('4')])).toMatchObject({infimum: '0'});
    expect(facet(root.range, [math.parse('x')])).toMatchObject({infimum: '0'});
    expect(facet(root.monotonicity, [math.parse('x'), math.parse('y')])).toBeNull();
  });

  it('validates caller facets', () => {
    const base = {name: 'f', minimumArguments: 1, maximumArguments: 1};
    expect(() => new SymbolicRegistry().withFunction({...base, monotonicity: 'up' as never})).toThrow(TypeError);
    expect(() => new SymbolicRegistry().withFunction({...base, range: {infimum: 0} as never})).toThrow(TypeError);
    expect(() => new SymbolicRegistry().withFunction({...base, continuity: 'smooth' as never})).toThrow(TypeError);
    const valid = new SymbolicRegistry().withFunction({
      ...base, monotonicity: 'increasing', continuity: 'on-domain',
      range: {infimum: '0', infimumAttained: false, supremum: '1', supremumAttained: false}
    });
    expect(Object.isFrozen(valid.getFunction('f')?.range)).toBe(true);
  });
});

describe('sign inference budget', () => {
  it('returns an undecided sign, never a guess, once the node budget is spent', () => {
    // A sum of squares far larger than the per-query budget.
    // One flat n-ary sum (a parsed chain would nest 12000 levels deep).
    const terms = Array.from({length: 12000}, (_, index) => math.parse(`a${index}^2`));
    const expression = symbolic.nodes.operator('+', 'add', [math.parse('1'), ...terms]);
    const judgment = symbolic.ask(predicates.positive(expression), {mode: 'conditional', domain: 'real'});
    expect(judgment.truth).not.toBe('disproven');
    expect(judgment.truth).toBe('unknown');
    // The same shape within budget is proven.
    expect(truth('positive', '1 + a^2 + b^2')).toBe('proven');
  });
});
