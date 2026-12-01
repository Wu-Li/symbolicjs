import fc from 'fast-check';
import {all, create} from 'mathjs';
import type {MathNode} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import type {DifferentiateResult} from '../src/index.js';

// E3.2 ordered, mixed and higher-order derivatives. Oracles: hand-derived values with exact condition sets in both
// modes, nested Richardson differences (fixed seed), hand-written boundary cases for the openness guard, and the
// instantiated chain-rule oracle for second derivatives of formal nodes.

type Diff = (e: MathNode | string, v: string | string[], o?: object) => DifferentiateResult;
type Math = {differentiate: Diff; parse(s: string): MathNode; reviver: never};
const math = importsymbolicjs(create(all!)) as unknown as Math;
const d: Diff = (e, v, o) => math.differentiate(e, v, o);
type Expression = Extract<DifferentiateResult, {kind: 'expression'}>;
const ok = (e: string | MathNode, v: string | string[], o: object = {}): Expression => {
  const r = d(e, v, o);
  if (r.kind !== 'expression') throw new Error(`${e} ${JSON.stringify(v)}: ${JSON.stringify(r)}`);
  return r;
};
const list = (cs: readonly {kind: string; expression: MathNode}[] | undefined) => (cs ?? []).map((c) => `${c.kind}:${c.expression}`).sort();
const evalAt = (node: MathNode, scope: Record<string, number>) => node.compile().evaluate(scope) as number;

describe('known answers and exact condition sets', () => {
  it('differentiates ordered and mixed partials', () => {
    for (const x of [-1.5, 0.5, 2]) {
      expect(evalAt(ok('x^3', ['x', 'x']).value, {x})).toBeCloseTo(6 * x, 12);
      expect(evalAt(ok('sin(x)', ['x', 'x', 'x']).value, {x})).toBeCloseTo(-Math.cos(x), 12);
      expect(ok('x^2', ['x', 'x', 'x']).value.toString()).toBe('0');
      for (const y of [-0.7, 1.3]) {
        for (const order of [['x', 'y'], ['y', 'x']]) {
          expect(evalAt(ok('x^2*y^3', order).value, {x, y})).toBeCloseTo(6 * x * y * y, 10);
        }
      }
    }
  });

  it('keeps every earlier order\'s conditions, in both modes', () => {
    const generic = ok('1/x', ['x', 'x']);
    expect(list(generic.conditions)).toEqual([]);
    expect(list(generic.assumed)).toEqual(['nonzero:x', 'nonzero:x ^ 2']);
    expect(list(ok('1/x', ['x', 'x'], {conditions: 'all'}).conditions)).toEqual(['nonzero:x', 'nonzero:x ^ 2']);
    const abs = ok('abs(x)', ['x', 'x']); // 0 wherever x != 0, undefined at 0: the order-1 condition survives
    expect(list(abs.assumed)).toEqual(['nonzero:x']);
    expect(list(abs.conditions)).toEqual(['nonzero:abs(x)']);
    for (const x of [-2, 3]) expect(evalAt(abs.value, {x})).toBeCloseTo(0, 12);
    expect(list(ok('tan(x)', ['x', 'x']).conditions)).toEqual(['nonzero:cos(x)', 'nonzero:cos(x) ^ 2']);
    for (const x of [0.3, 1.1]) expect(evalAt(ok('tan(x)', ['x', 'x']).value, {x})).toBeCloseTo(2 * Math.sin(x) / Math.cos(x) ** 3, 10);
  });

  it('returns the exact ordered formal slots and their conditions', () => {
    const xy = ok('f(x, y)', ['x', 'y']);
    const yx = ok('f(x, y)', ['y', 'x']);
    expect(xy.value.toString()).toBe('Derivative(f(x, y), [1, 2])');
    expect(yx.value.toString()).toBe('Derivative(f(x, y), [2, 1])');
    expect(xy.value.toString()).not.toBe(yx.value.toString()); // equality is never assumed by the code
    expect(list(xy.conditions)).toEqual([
      'defined:Derivative(f(x, y), [1, 2])', 'defined:Derivative(f(x, y), [1])', 'defined:Derivative(f(x, y), [2])', 'defined:f(x, y)'
    ]);
    expect(ok('f(x)', ['x', 'x', 'x']).value.toString()).toBe('Derivative(f(x), [1, 1, 1])');
    expect(d('f(x, x*y)', ['x', 'y'])).toEqual({kind: 'unsupported', reason: 'unsupported-node'});
    // Chain through the formal order: the earlier formal requirements are retained.
    expect(list(ok('x + f(y)', ['x', 'y']).conditions)).toEqual(['defined:Derivative(f(y), [1])', 'defined:f(y)']);
    expect(ok('x + f(y)', ['x', 'y']).value.toString()).toBe('0');
    expect(list(ok('f(x)', ['x', 'y', 'x']).conditions)).toEqual([
      'defined:Derivative(f(x), [1, 1])', 'defined:Derivative(f(x), [1])', 'defined:f(x)'
    ]);
  });

  it('excludes the origin of the non-symmetric classic and agrees on smooth mixed partials', () => {
    const classic = ok('x*y*(x^2 - y^2)/(x^2 + y^2)', ['x', 'y']);
    expect(list(classic.assumed)).toEqual(['nonzero:(x ^ 2 + y ^ 2) ^ 2', 'nonzero:x ^ 2 + y ^ 2']);
    expect(list(ok('x*y*(x^2 - y^2)/(x^2 + y^2)', ['x', 'y'], {conditions: 'all'}).conditions)).toContain('nonzero:x ^ 2 + y ^ 2');
    const g = 'sin(x*y)*exp(x)';
    for (const [x, y] of [[0.4, 1.2], [-0.8, 0.5], [1.3, -0.9]] as const) {
      expect(evalAt(ok(g, ['x', 'y']).value, {x, y})).toBeCloseTo(evalAt(ok(g, ['y', 'x']).value, {x, y}), 10);
    }
  });
});

describe('openness guard (hand-written boundary cases)', () => {
  const nonOpen = {kind: 'unsupported', reason: 'non-open-hypothesis'};
  it('rejects strict requirements that are not stable', () => {
    expect(d('x + 1/floor(y)', ['x', 'y'])).toEqual(nonOpen); // floor has no rule
    expect(d('x + log(atan2(y, -1))', ['x', 'y'])).toEqual(nonOpen); // atan2 has no rule
  });

  it('does not constrain requirements on symbols that are never differentiated later', () => {
    const r = ok('x^2*z^(1/2)', ['x', 'x']);
    expect(list(r.conditions)).toEqual(['nonnegative:z']);
  });

  it('strengthens closed requirements on later variables, even when assumptions proved them', () => {
    expect(list(ok('y + x^(1/2)', ['y', 'x'], {assumptions: ['x >= 0']}).conditions)).toEqual(['positive:x']);
    expect(list(ok('y + x^(1/2)', ['y', 'x']).conditions)).toEqual(['positive:x']);
    const a = ok('x*sqrt(y)', ['x', 'y']);
    const b = ok('x*y^(1/2)', ['x', 'y']);
    expect(list(a.conditions)).toEqual(['positive:y']);
    expect(list(b.conditions)).toEqual(['positive:y']);
    for (const y of [0.5, 2, 7]) expect(evalAt(a.value, {x: 1, y})).toBeCloseTo(evalAt(b.value, {x: 1, y}), 12);
    for (const order of [['x', 'y'], ['y', 'x']]) expect(list(ok('x + y^(1/2)', order).conditions), order.join()).toContain('positive:y');
    expect(list(ok('x/(sqrt(y) - 1)', ['x', 'y']).conditions)).toEqual(['nonzero:sqrt(y) - 1', 'positive:y']);
  });
});

describe('independent numeric oracles', () => {
  const unary = ['sin', 'cos', 'exp', 'atan', 'sinh'];
  const richardson = (g: (t: number) => number, t: number, h: number) => {
    const D = (s: number) => (g(t + s) - g(t - s)) / (2 * s);
    return (4 * D(h / 2) - D(h)) / 3;
  };
  it('agrees with nested Richardson differences for mixed partials (fixed seed)', () => {
    fc.assert(fc.property(
      fc.constantFrom(...unary), fc.constantFrom(...unary), fc.integer({min: 1, max: 3}),
      fc.double({min: -1, max: 1, noNaN: true}), fc.double({min: -1, max: 1, noNaN: true}),
      (outer, inner, power, x0, y0) => {
        const source = `${outer}(x*y) + ${inner}(x)*y^${power}`;
        const fn = math.parse(source).compile();
        const g = (x: number, y: number) => fn.evaluate({x, y}) as number;
        const numeric = richardson((x) => richardson((y) => g(x, y), y0, 0.1), x0, 0.1);
        const result = ok(source, ['x', 'y']);
        const exact = evalAt(result.value, {x: x0, y: y0});
        const reversed = evalAt(ok(source, ['y', 'x']).value, {x: x0, y: y0});
        // Every earlier order's value is finite over the next order's stencil.
        const first = ok(source, 'x').value;
        for (const s of [-0.1, -0.05, 0.05, 0.1]) expect(Number.isFinite(evalAt(first, {x: x0, y: y0 + s}))).toBe(true);
        return Math.abs(exact - numeric) <= 1e-3 * Math.max(1, Math.abs(exact)) && Math.abs(exact - reversed) <= 1e-9 * Math.max(1, Math.abs(exact));
      }
    ), {seed: 77, numRuns: 40});
  });

  it('second derivatives of a formal chain match the instantiated function', () => {
    // f(a, b) = a*b^2 + sin(a): d²/dx² f(x^2, y) has partials f_a (= b^2 + cos a) and f_aa (= -sin a).
    const second = ok('f(x^2, y)', ['x', 'x']);
    const partial: Record<string, (a: number, b: number) => number> = {
      '1': (a, b) => b * b + Math.cos(a), '1,1': (a) => -Math.sin(a)
    };
    const instantiate = (node: MathNode, scope: Record<string, number>) => {
      const replaced = (node as never as {transform: (fn: (n: MathNode) => MathNode) => MathNode}).transform((n) => {
        const call = n as never as {type: string; fn?: {name: string}; args?: MathNode[]};
        if (call.type === 'FunctionNode' && call.fn!.name === 'Derivative') {
          const [inner, slots] = call.args!;
          const key = (slots as never as {items: MathNode[]}).items.map((s) => s.toString()).join(',');
          const [a, b] = (inner as never as {args: MathNode[]}).args.map((arg) => evalAt(arg, scope));
          return math.parse(String(partial[key]!(a!, b!)));
        }
        return n;
      });
      return evalAt(replaced, scope);
    };
    const f = (a: number, b: number) => a * b * b + Math.sin(a);
    for (const [x, y] of [[0.7, 1.3], [-1.1, 0.5]] as const) {
      const numeric = richardson((t) => richardson((s) => f(s * s, y), t, 0.03), x, 0.05);
      expect(instantiate(second.value, {x, y})).toBeCloseTo(numeric, 3);
    }
  });
});

describe('budget, effects and representation', () => {
  const minimum = (source: string, variables: string[], options: object = {}) => {
    for (let n = 0; n < 5000; n += 1) {
      if (d(source, variables, {...options, limits: {differentiateSteps: n}}).kind !== 'limit') return n;
    }
    return -1;
  };

  it('shares one budget across orders and retries equally', () => {
    const one = minimum('sin(x)*x^2', ['x']);
    const two = minimum('sin(x)*x^2', ['x', 'x']);
    const three = minimum('sin(x)*x^2', ['x', 'x', 'x']);
    expect(one).toBeGreaterThan(0);
    expect(two).toBeGreaterThan(one);
    expect(three).toBeGreaterThan(two);
    expect(d('sin(x)*x^2', ['x', 'x'], {limits: {differentiateSteps: two - 1}})).toEqual({kind: 'limit', limit: 'differentiate-steps'});
    expect(d('sin(x)*x^2', ['x', 'x'], {limits: {differentiateSteps: two}}).kind).toBe('expression');
    expect(d('sin(x)*x^2', ['x', 'x'], {limits: {differentiateSteps: two}})).toEqual(d('sin(x)*x^2', ['x', 'x']));
    // Diagnostics change neither the budget outcome nor the result.
    expect(minimum('sin(x)*x^2', ['x', 'x'], {diagnostics: true})).toBe(two);
    expect(ok('sin(x)*x^2', ['x', 'x'], {diagnostics: true}).value.toString()).toBe(ok('sin(x)*x^2', ['x', 'x']).value.toString());
    // Certificate runs are charged to the same counter.
    const guarded = minimum('x/(sqrt(y) - 1)', ['x', 'y']);
    expect(guarded).toBeGreaterThan(minimum('x/(sqrt(y) - 1)', ['x']));
    // Recorded workload (default budget 10,000): steps to reach orders 1..4.
    expect(three).toBeLessThan(10_000);
    expect(minimum('sin(x)*x^2', ['x', 'x', 'x', 'x'])).toBeLessThan(10_000);
  });

  it('carries the order index in diagnostics and renames consistently', () => {
    const traced = ok('x^2*sin(x)', ['x', 'x'], {diagnostics: true});
    expect(traced.steps!.some((step) => step.rule.startsWith('differentiate:order-2:'))).toBe(true);
    const renamed = ok('t^2*sin(t)', ['t', 't']);
    expect(renamed.value.toString()).toBe(traced.value.toString().replaceAll('x', 't'));
    const parsed = math.parse('x^2*sin(x)');
    const revived = JSON.parse(JSON.stringify(parsed), (math as never as {reviver: never}).reviver as never) as MathNode;
    expect(ok(revived, ['x', 'x']).value.toString()).toBe(traced.value.toString());
  });

  it('validates the variable arrays', () => {
    expect(() => d('x', [])).toThrow(TypeError);
    expect(() => d('x', ['x', 3 as never])).toThrow(TypeError);
    expect(() => d('x', ['x', 'e'])).toThrow(TypeError);
    expect(d('x', ['x', 'x'], {domain: 'complex'})).toEqual({kind: 'unsupported', reason: 'complex-domain'});
  });
});
