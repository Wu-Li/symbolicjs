import {all, create} from 'mathjs';
import type {MathNode} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs, pattern, rewriteRule, strategy} from '../src/index.js';
import type {RewriteSearchEvent} from '../src/core/rewrite.js';
import {
  createIsolationRules,
  isolationParts,
  isolationState
} from '../src/solve/isolation/rules.js';

function createMath() {
  return importsymbolicjs(create(all!));
}

/** Applies every isolation rule once to `expression = other` and lists the results. */
function step(expression: string, other = 'o', target = 'x') {
  const math = createMath();
  const symbolic = math.symbolic;
  const rules = createIsolationRules(target, symbolic.predicates);
  const start = isolationState(symbolic.nodes, math.parse(expression), math.parse(other));
  const result = symbolic.rewrite.search(start, symbolic.operation({mode: 'conditional'}), {
    rules,
    terminal: (node) => node !== start,
    maximumStates: 64
  });
  return {
    stuck: result.stuck.length,
    successors: result.terminals.map((state) => {
      const parts = isolationParts(state.node)!;
      return {
        rule: state.trace.map((entry) => entry.rule).join(','),
        expression: parts.expression.toString(),
        other: parts.other.toString(),
        requirements: state.requirements.map((requirement) => requirement.kind === 'property'
          ? `${requirement.property}:${requirement.expression}`
          : `${requirement.domain}:${requirement.expression}`).sort()
      };
    })
  };
}

describe('isolation rule pack', () => {
  it('inverts each supported operation with its requirements', () => {
    const cases: [string, string, string, string, readonly string[]][] = [
      ['+x', 'isolate.unary-plus', 'x', 'o', []],
      ['-x', 'isolate.unary-minus', 'x', '-o', []],
      ['x + c', 'isolate.add', 'x', 'o - c', []],
      ['x - c', 'isolate.subtract-minuend', 'x', 'o + c', []],
      ['c - x', 'isolate.subtract-subtrahend', 'x', 'c - o', []],
      ['c * x', 'isolate.multiply', 'x', 'o / c', ['nonzero:c']],
      ['x / r', 'isolate.divide-numerator', 'x', 'o * r', ['nonzero:r']],
      ['l / x', 'isolate.divide-denominator', 'x', 'l / o', ['nonzero:o']],
      ['x ^ 0.5', 'isolate.square-root-power', 'x', 'o ^ 2', ['nonnegative:o']],
      ['x ^ (1/3)', 'isolate.reciprocal-root-power', 'x', 'o ^ 3', []],
      ['x ^ (1/4)', 'isolate.reciprocal-root-power', 'x', 'o ^ 4', ['nonnegative:o']],
      ['x ^ 3', 'isolate.odd-power', 'x', 'nthRoot(o, 3)', []],
      ['x ^ -3', 'isolate.odd-power', 'x', 'nthRoot(1 / o, 3)', ['nonzero:o']],
      ['a ^ x', 'isolate.exponential', 'x', 'log(o) / log(a)', ['nonzero:a - 1', 'positive:a', 'positive:o']],
      ['sqrt(x)', 'isolate.sqrt', 'x', 'o ^ 2', ['nonnegative:o']],
      ['exp(x)', 'isolate.exp', 'x', 'log(o)', ['positive:o']],
      ['log(x)', 'isolate.natural-log', 'x', 'e ^ o', ['nonzero:e - 1', 'positive:e']],
      ['log(x, b)', 'isolate.log', 'x', 'b ^ o', ['nonzero:b - 1', 'positive:b']],
      ['log10(x)', 'isolate.log10', 'x', '10 ^ o', ['nonzero:10 - 1', 'positive:10']]
    ];
    for (const [expression, rule, nextExpression, other, requirements] of cases) {
      const {successors} = step(expression);
      expect(successors, expression).toEqual([{rule, expression: nextExpression, other, requirements}]);
    }
  });

  it('branches for even powers and absolute values', () => {
    expect(step('x ^ 2').successors.map((entry) => `${entry.rule}:${entry.other}`)).toEqual([
      'isolate.even-power.positive:nthRoot(o, 2)',
      'isolate.even-power.negative:-nthRoot(o, 2)'
    ]);
    expect(step('x ^ -2').successors[0]?.requirements).toEqual(['nonnegative:1 / o', 'nonzero:o']);
    expect(step('abs(x)').successors.map((entry) => `${entry.rule}:${entry.other}`)).toEqual([
      'isolate.abs.positive:o',
      'isolate.abs.negative:-o'
    ]);
  });

  it('matches both operand orientations and declines unsupported forms', () => {
    expect(step('x * c').successors.map((entry) => entry.other)).toEqual(['o / c']);
    expect(step('c + x').successors.map((entry) => entry.other)).toEqual(['o - c']);
    expect(step('(x) * c').successors[0]?.expression).toBe('x');
    for (const unsupported of ['x ^ 0', 'x ^ y', 'x ^ 0.3', 'sin(x)', 'log(2, x)']) {
      expect(step(unsupported), unsupported).toEqual({stuck: 1, successors: []});
    }
    expect(step('nthRoot(x, 3)').successors.map((entry) => entry.other)).toEqual(['o ^ 3']);
    expect(step('cbrt(x)').successors.map((entry) => entry.other)).toEqual(['o ^ 3']);
  });
});

describe('bounded rewrite search', () => {
  it('charges budget events in order and stops on request', () => {
    const math = createMath();
    const symbolic = math.symbolic;
    const rules = createIsolationRules('x', symbolic.predicates);
    const start = isolationState(symbolic.nodes, math.parse('abs(2 * x)'), math.parse('4'));
    const events: string[] = [];
    const terminal = (node: MathNode) => {
      const parts = isolationParts(node);
      return Boolean(parts && parts.expression.toString() === 'x');
    };
    const complete = symbolic.rewrite.search(start, symbolic.operation({mode: 'conditional'}), {
      rules,
      terminal,
      charge: (event: RewriteSearchEvent, amount: number) => {
        events.push(`${event}:${amount}`);
        return undefined;
      }
    });
    expect(complete.terminals).toHaveLength(2);
    expect(events).toEqual([
      'state:1', 'expand:1', 'branch:2',
      'state:1', 'expand:1',
      'state:1', 'expand:1',
      'state:1', 'state:1'
    ]);

    const stopped = symbolic.rewrite.search(start, symbolic.operation({mode: 'conditional'}), {
      rules,
      terminal,
      charge: (event: RewriteSearchEvent) => event === 'branch' ? 'stop' : undefined
    });
    expect(stopped.stopped).toBe('stop');
    expect(stopped.terminals).toEqual([]);
  });

  it('visits converging branches once and reports the frontier limit', () => {
    const math = createMath();
    const symbolic = math.symbolic;
    const toggle = (from: string, to: string) => rewriteRule({
      id: `toggle-${from}-${to}`,
      description: 'test rule',
      pattern: pattern.capture('value'),
      condition: (context) => context.bindings.captures.value!.toString() === from,
      replace: (context) => context.nodes.parse(to)
    });
    const result = symbolic.rewrite.search(math.parse('a'), symbolic.operation(), {
      rules: [toggle('a', 'b'), toggle('a', 'c'), toggle('b', 'd'), toggle('c', 'd')],
      terminal: (node) => node.toString() === 'd'
    });
    expect(result.terminals.map((state) => state.node.toString())).toEqual(['d']);

    const wide = symbolic.rewrite.search(math.parse('a'), symbolic.operation(), {
      rules: [toggle('a', 'b'), toggle('a', 'c')],
      terminal: () => false,
      maximumFrontier: 1
    });
    expect(wide.limit).toMatchObject({kind: 'limit', limit: 'rewriteFrontier'});
    expect(() => symbolic.rewrite.search(math.parse('a'), symbolic.operation(), {
      rules: undefined as never,
      terminal: () => true
    })).toThrow(TypeError);
  });

  it('applies rule conditions and requirements in ordinary strategies', () => {
    const math = createMath();
    const {predicates} = math.symbolic;
    const divideOut = rewriteRule({
      id: 'divide-out',
      description: 'c * x / c => x for nonzero c',
      pattern: pattern.operator('/', [
        pattern.operator('*', [pattern.capture('c'), pattern.capture('x')]),
        pattern.same('c')
      ]),
      condition: (context) => context.bindings.captures.c!.toString() !== '0',
      replace: (context) => context.bindings.captures.x!,
      requirements: (context) => [predicates.nonzero(context.bindings.captures.c!)]
    });
    const applied = math.symbolic.rewriteExpression(math.parse('a * y / a'), strategy.rule(divideOut));
    expect(applied.node.toString()).toBe('y');
    expect(applied.requirements.map((requirement) =>
      requirement.kind === 'property' ? `${requirement.property}:${requirement.expression}` : '')).toEqual(['nonzero:a']);
    expect(applied.trace[0]?.requirements).toHaveLength(1);
    expect(math.symbolic.rewriteExpression(math.parse('0 * y / 0'), strategy.rule(divideOut)).changed)
      .toBe(false);
    expect(() => rewriteRule({...divideOut, condition: 1 as never})).toThrow(TypeError);
    expect(() => rewriteRule({...divideOut, requirements: 1 as never})).toThrow(TypeError);
  });
});
