import fc from 'fast-check';
import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {coreDependencies, importDependencies, importsymbolicjs, REFINE_RULES} from '../src/index.js';
import type {RefineResult} from '../src/index.js';

const math = importsymbolicjs(create(all!));
const show = (result: RefineResult) => result.kind === 'expression'
  ? `${result.value} [${result.conditions.map((condition) => `${condition.kind}:${condition.expression}`).join(', ')}]`
  : result.kind;

describe('refine rules', () => {
  it('rewrites each rule where its side condition holds, and not otherwise', () => {
    const cases: [string, object, string][] = [
      ['sqrt(x^2)', {}, 'abs(x) []'],
      ['sqrt(f(x)^2)', {}, 'sqrt(f(x) ^ 2) []'], // f(x) is not known to be real
      ['nthRoot(x^3, 3)', {}, 'x []'],
      ['nthRoot(x^4, 4)', {}, 'abs(x) []'],
      ['abs(x)', {assumptions: ['x >= 0']}, 'x []'],
      ['abs(x)', {assumptions: ['x < 0']}, '-x []'],
      ['abs(x)', {}, 'abs(x) []'], // no branch is chosen without a proof
      ['exp(log(u))', {}, 'u [positive:u]'],
      ['log(exp(u))', {}, 'u []'],
      ['log(a*b)', {expandLogs: true, assumptions: ['a > 0', 'b > 0']}, 'log(a) + log(b) []'],
      ['log(a*b)', {expandLogs: true}, 'log(a * b) []'], // a, b < 0 is also defined
      ['log(a*b)', {assumptions: ['a > 0', 'b > 0']}, 'log(a * b) []'], // opt-in only
      ['log(a^3)', {assumptions: ['a > 0']}, '3 * log(a) []'],
      ['log(x^2)', {}, 'log(x ^ 2) []'], // would narrow the domain
      ['(x^(1/2))^2', {}, 'x [nonnegative:x]'], // keeps the definedness of x^(1/2)
      ['(x^2)^(1/2)', {}, '(x ^ 2) ^ (1 / 2) []'],
      ['(x^2)^(1/2)', {assumptions: ['x > 0']}, 'x []'],
      ['sqrt(a)*sqrt(b)', {}, 'sqrt(a * b) [nonnegative:a, nonnegative:b]']
    ];
    for (const [source, options, expected] of cases) {
      expect(show(math.refine(source, options)), `${source} ${JSON.stringify(options)}`).toBe(expected);
    }
  });

  it('rewrites only proven cases in strict mode, and returns no conditions', () => {
    expect(show(math.refine('exp(log(u))', {mode: 'strict'}))).toBe('exp(log(u)) []');
    expect(show(math.refine('exp(log(u))', {mode: 'strict', assumptions: ['u > 0']}))).toBe('u []');
    expect(show(math.refine('(x^(1/2))^2', {mode: 'strict'}))).toBe('(x ^ (1 / 2)) ^ 2 []');
  });

  it('is real-domain only, bounded, and reports its steps', () => {
    expect(math.refine('sqrt(x^2)', {domain: 'complex'})).toEqual({kind: 'unsupported', reason: 'complex-domain'});
    expect(math.refine('exp(log(exp(log(u))))', {limits: {refineSteps: 1}})).toEqual({kind: 'limit', limit: 'refine-steps'});
    const traced = math.refine('exp(log(exp(log(u))))', {diagnostics: true});
    expect(traced.kind === 'expression' && traced.steps?.map((step) => step.rule)).toEqual(['refine.exp-log', 'refine.exp-log']);
    expect(() => math.refine(3 as never)).toThrow(TypeError);
    expect(REFINE_RULES.map((rule) => rule.id)).toContain('refine.sqrt-square');
  });

  it('accepts an expression string or node, and installs with the core group', () => {
    const core = importDependencies(create(all!), coreDependencies);
    expect(show(core.refine(core.parse('sqrt(x^2)')))).toBe('abs(x) []');
  });
});

describe('refine agrees with the original inside the assumption region', () => {
  const atom = fc.constantFrom('x', 'y', '(x + y)', '(2*x)');
  const shape = fc.tuple(fc.constantFrom(
    'sqrt(A^2)', 'abs(A)', 'exp(log(A))', 'log(exp(A))', 'log(A^3)', '(A^2)^(1/2)', 'sqrt(A)*sqrt(B)', 'nthRoot(A^3, 3)'
  ), atom, atom).map(([template, a, b]) => template.replaceAll('A', a).replaceAll('B', b));

  it('never changes the value at a sample satisfying the assumptions and conditions', () => {
    fc.assert(fc.property(shape, fc.boolean(), (source, positive) => {
      const result = math.refine(source, {assumptions: positive ? ['x > 0', 'y > 0'] : []});
      if (result.kind !== 'expression') return;
      for (const [x, y] of [[0.5, 2], [3, 0.25], [-1.5, 2], [2, -0.75], [-2, -3]] as const) {
        if (positive && (x <= 0 || y <= 0)) continue;
        const scope = {x, y};
        const holds = result.conditions.every((condition) => {
          const value = Number(condition.expression.compile().evaluate(scope));
          return condition.kind === 'positive' ? value > 0
            : condition.kind === 'nonnegative' ? value >= 0
              : condition.kind === 'nonzero' ? value !== 0 : true;
        });
        let original: unknown;
        try {
          original = math.evaluate(source, scope);
        } catch {
          continue;
        }
        if (!holds || typeof original !== 'number' || !Number.isFinite(original)) continue;
        expect(Number(result.value.compile().evaluate(scope)), `${source} at ${x}, ${y}`).toBeCloseTo(original, 9);
      }
    }), {seed: 20261128, numRuns: 200});
  });
});
