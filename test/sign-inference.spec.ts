import fc from 'fast-check';
import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import {exactRationalValue} from '../src/core/exact-rational.js';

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
