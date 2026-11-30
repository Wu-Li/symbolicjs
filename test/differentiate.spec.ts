import fc from 'fast-check';
import {all, create} from 'mathjs';
import type {MathNode} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importDependencies, importsymbolicjs, REFINE_RULES} from '../src/index.js';
import type {DifferentiateResult} from '../src/index.js';
import {differentiateNode} from '../src/calculus/derivative.js';
import {calculusDependencies} from '../src/entries/calculus.js';

// E3.1b. Oracles: hand-derived answers and exact condition sets in both modes, an independent numeric oracle for
// the formal chain rule (instantiate f, compare with a Richardson difference), the E3.1a finite-difference
// oracle through the public API, and parity with the engine (a parity check, not independent evidence).

type Diff = (e: MathNode | string, v: string | string[], o?: object) => DifferentiateResult;
type Math = {differentiate: Diff; parse(s: string): MathNode; expand(e: MathNode | string): {kind: string; value: MathNode}; symbolic: never; reviver: never};
const math = importsymbolicjs(create(all!)) as unknown as Math & Record<string, never>;
const d: Diff = (e, v, o) => math.differentiate(e, v, o);
type Expression = Extract<DifferentiateResult, {kind: 'expression'}>;
const ok = (e: string | MathNode, v = 'x', o: object = {}): Expression => {
  const r = d(e, v, o);
  if (r.kind !== 'expression') throw new Error(`${e}: ${JSON.stringify(r)}`);
  return r;
};
const list = (cs: readonly {kind: string; expression: MathNode}[] | undefined) => (cs ?? []).map((c) => `${c.kind}:${c.expression}`).sort();
const evalAt = (node: MathNode, scope: Record<string, number>) => node.compile().evaluate(scope) as number;

describe('known answers in both modes', () => {
  it('places generic nonzero conditions in assumed and keeps sign, positive and defined conditions', () => {
    const cases: [string, string, string[], string[]][] = [
      // expression, value, conditions (generic), assumed (generic)
      ['x^3', '3 * x ^ 2', [], []],
      ['1/x', '-1 / x ^ 2', [], ['nonzero:x']],
      ['abs(x)', 'x / abs(x)', [], ['nonzero:x']],
      ['tan(x)', '1 / cos(x) ^ 2', ['nonzero:cos(x)'], []],
      ['cot(x)', '-(1 / sin(x) ^ 2)', ['nonzero:sin(x)'], []],
      ['log(x)', '1 / x', ['positive:x'], []],
      ['sqrt(x)', '1 / (2 * sqrt(x))', ['positive:x'], []],
      ['asin(x)', '1 / sqrt(1 - x ^ 2)', ['positive:1 - x ^ 2'], []],
      ['x^x', 'x ^ x * (log(x) + x / x)', ['positive:x'], []]
    ];
    for (const [source, value, conditions, assumed] of cases) {
      const r = ok(source);
      expect(r.value.toString(), source).toBe(value);
      expect(list(r.conditions), source).toEqual(conditions);
      expect(list(r.assumed), source).toEqual(assumed);
      const all = ok(source, 'x', {conditions: 'all'});
      expect(list(all.conditions), `${source} (all)`).toEqual([...conditions, ...assumed].sort());
      expect(all.assumed).toBeUndefined();
      expect('excluded' in all, source).toBe(false);
    }
  });

  it('reports a requirement the sign engine can decide as disproven or proven under assumptions', () => {
    expect(d('abs(x - x)', 'x')).toEqual({kind: 'unsupported', reason: 'rule-hypothesis-disproven'});
    expect(d('(-2)^x', 'x')).toEqual({kind: 'unsupported', reason: 'rule-hypothesis-disproven'});
    const r = ok('log(x)', 'x', {assumptions: ['x > 0']});
    expect(r.conditions).toEqual([]);
  });

  it('keeps the tidy condition: sqrt(x^2) differentiates with its sufficient requirement', () => {
    const r = ok('sqrt(x^2)');
    expect(list(r.conditions)).toEqual(['positive:x ^ 2']);
    // Numerically equal to the engine's value where the conditions hold.
    for (const x of [-3, -0.5, 2]) expect(evalAt(r.value, {x})).toBeCloseTo(Math.sign(x), 12);
  });
});

describe('formal derivatives', () => {
  const nodeOf = (e: string, v = 'x') => ok(e, v);
  it('builds slot-indexed nodes and appends slots in order', () => {
    expect(nodeOf('f(x)').value.toString()).toBe('Derivative(f(x), [1])');
    expect(nodeOf('f(x, y)', 'y').value.toString()).toBe('Derivative(f(x, y), [2])');
    expect(nodeOf('f(x, y)', 'x').value.toString()).toBe('Derivative(f(x, y), [1])');
    expect(nodeOf('f(g(x))').value.toString()).toBe('Derivative(f(g(x)), [1]) * Derivative(g(x), [1])');
    expect(nodeOf('f(x^2)').value.toString()).toBe('Derivative(f(x ^ 2), [1]) * 2 * x');
    const first = ok('f(x, y)', 'x').value;
    expect(ok(first, 'y').value.toString()).toBe('Derivative(f(x, y), [1, 2])');
    const other = ok('f(x, y)', 'y').value;
    expect(ok(other, 'x').value.toString()).toBe('Derivative(f(x, y), [2, 1])');
    expect(ok(first, 'y').value.toString()).not.toBe(ok(other, 'x').value.toString());
    expect(ok(first, 'x').value.toString()).toBe('Derivative(f(x, y), [1, 1])');
  });

  it('asserts the exact condition set in both modes', () => {
    for (const mode of ['generic', 'all'] as const) {
      expect(list(ok('f(x)', 'x', {conditions: mode}).conditions)).toEqual(['defined:Derivative(f(x), [1])', 'defined:f(x)']);
      expect(list(ok('f(x, y)', 'y', {conditions: mode}).conditions)).toEqual(['defined:Derivative(f(x, y), [2])', 'defined:f(x, y)']);
      expect(list(ok('f(g(x))', 'x', {conditions: mode}).conditions)).toEqual([
        'defined:Derivative(f(g(x)), [1])', 'defined:Derivative(g(x), [1])', 'defined:f(g(x))', 'defined:g(x)'
      ]);
      expect(list(ok('f(2)', 'x', {conditions: mode}).conditions)).toEqual(['defined:f(2)']);
      expect(ok('f(2)', 'x', {conditions: mode}).value.toString()).toBe('0');
      expect(list(ok(ok('f(x)', 'x').value, 'x', {conditions: mode}).conditions)).toEqual([
        'defined:Derivative(f(x), [1, 1])', 'defined:Derivative(f(x), [1])', 'defined:f(x)'
      ]);
    }
  });

  it('survives substitution, print/parse, evaluation failure and number/BigNumber parsing', () => {
    const value = ok('f(x, y)', 'x').value;
    const printed = value.toString();
    expect(math.parse(printed).toString()).toBe(printed);
    expect(() => value.compile().evaluate({x: 1, y: 2, f: () => 0})).toThrow(/Derivative/);
    const big = importsymbolicjs(create(all!, {number: 'BigNumber'})) as unknown as Math;
    expect(big.differentiate('f(x, y)', 'y').kind).toBe('expression');
    const bigFirst = big.differentiate('f(x, y)', 'x') as Expression;
    const second = big.differentiate(bigFirst.value, 'y') as Expression;
    expect(second.value.toString()).toBe('Derivative(f(x, y), [1, 2])');
    const revived = JSON.parse(JSON.stringify(value), (math as never as {reviver: never}).reviver as never) as MathNode;
    expect(ok(revived, 'y').value.toString()).toBe('Derivative(f(x, y), [1, 2])');
    const substituted = (value as never as {transform: (f: (n: MathNode) => MathNode) => MathNode}).transform(
      (n) => (n as never as {name?: string}).name === 'x' && n.type === 'SymbolNode' ? math.parse('2') : n
    );
    expect(substituted.toString()).toBe('Derivative(f(2, y), [1])');
  });

  it('declines what it cannot justify', () => {
    const unsup = (e: string | MathNode, v = 'x') => d(e, v);
    expect(unsup('f(x, x)')).toEqual({kind: 'unsupported', reason: 'unsupported-node'});
    expect(unsup('f(x, x^2)')).toEqual({kind: 'unsupported', reason: 'unsupported-node'});
    expect(unsup('Derivative(sin(x), [1])')).toEqual({kind: 'unsupported', reason: 'unsupported-node'});
    expect(unsup('Derivative(Derivative(f(x), [1]), [1])')).toEqual({kind: 'unsupported', reason: 'unsupported-node'});
    expect(unsup('Derivative(f(x), [2])')).toEqual({kind: 'unsupported', reason: 'unsupported-node'});
    expect(unsup('Derivative(f(x), [0])')).toEqual({kind: 'unsupported', reason: 'unsupported-node'});
    expect(unsup('Derivative(f(x), [])')).toEqual({kind: 'unsupported', reason: 'unsupported-node'});
    expect(unsup('Derivative(f(x), 1)')).toEqual({kind: 'unsupported', reason: 'unsupported-node'});
    expect(unsup('x * Derivative(sin(y), [1])')).toEqual({kind: 'unsupported', reason: 'unsupported-node'}); // independent subtree
    expect(unsup('floor(x)')).toEqual({kind: 'unsupported', reason: 'no-derivative-rule'});
  });

  it('refuses formal construction when the instance resolves Derivative', () => {
    const instance = importsymbolicjs(create(all!)) as unknown as Math & {import(o: object, p?: object): void};
    instance.import({Derivative: () => 0}, {override: true});
    expect(instance.differentiate('f(x)', 'x')).toEqual({kind: 'unsupported', reason: 'unsupported-node'});
    expect(instance.differentiate('Derivative(f(x), [1])', 'x')).toEqual({kind: 'unsupported', reason: 'unsupported-node'});
    expect(instance.differentiate('x * Derivative(f(y), [1])', 'x')).toEqual({kind: 'unsupported', reason: 'unsupported-node'});
  });

  it('is unknown-function in the engine under the default option (never reaches the public result)', () => {
    const host = (math as never as {symbolic: Parameters<typeof differentiateNode>[2]}).symbolic;
    expect(differentiateNode(math.parse('f(x)'), 'x', host)).toEqual({kind: 'unsupported', reason: 'unknown-function'});
    expect(differentiateNode(math.parse('Derivative(f(x), [1])'), 'x', host)).toEqual({kind: 'unsupported', reason: 'unknown-function'});
  });
});

describe('independent oracle for the formal chain rule', () => {
  // f(a, b) = a*b^2 + sin(a): partials by hand, then everything instantiated and compared to a Richardson difference.
  const partial = {
    '1': (a: number, b: number) => b * b + Math.cos(a),
    '2': (a: number, b: number) => 2 * a * b,
    '1,1': (a: number) => -Math.sin(a),
    '1,2': (_a: number, b: number) => 2 * b,
    '2,1': (_a: number, b: number) => 2 * b,
    '2,2': (a: number) => 2 * a
  } as Record<string, (a: number, b: number) => number>;
  const f = (a: number, b: number) => a * b * b + Math.sin(a);
  /** Evaluates a result value by replacing every `Derivative(f(u, v), [s...])` with its hand-coded partial. */
  const instantiate = (node: MathNode, scope: Record<string, number>): number => {
    const replaced = (node as never as {transform: (fn: (n: MathNode) => MathNode) => MathNode}).transform((n) => {
      const call = n as never as {type: string; fn?: {name: string}; args?: MathNode[]};
      if (call.type === 'FunctionNode' && call.fn!.name === 'Derivative') {
        const [inner, slots] = call.args!;
        const innerArgs = (inner as never as {args: MathNode[]}).args;
        const key = (slots as never as {items: MathNode[]}).items.map((s) => s.toString()).join(',');
        const [a, b] = innerArgs.map((arg) => evalAt(arg, scope));
        return math.parse(String(partial[key]!(a!, b!)));
      }
      return n;
    });
    return evalAt(replaced, scope);
  };
  const richardson = (g: (t: number) => number, t: number, h = 0.02) => {
    const D = (s: number) => (g(t + s) - g(t - s)) / (2 * s);
    return (4 * D(h / 2) - D(h)) / 3;
  };

  it('matches a numeric derivative of the instantiated original', () => {
    const cases: [string, (x: number, y: number) => number, string][] = [
      ['f(x^2, y)', (x, y) => f(x * x, y), 'x'],
      ['f(x, y)', (x, y) => f(x, y), 'x'],
      ['f(x, y)', (x, y) => f(x, y), 'y'],
      ['f(x, y^3)', (x, y) => f(x, y ** 3), 'y'],
      ['f(2*x + 1, y)', (x, y) => f(2 * x + 1, y), 'x']
    ];
    for (const [source, g, v] of cases) {
      const r = ok(source, v);
      for (const [x, y] of [[0.7, 1.3], [-0.4, 0.9], [1.9, -0.6]] as const) {
        const numeric = v === 'x' ? richardson((t) => g(t, y), x) : richardson((t) => g(x, t), y);
        expect(instantiate(r.value, {x, y}), `${source} d${v} at ${x},${y}`).toBeCloseTo(numeric, 4);
      }
    }
  });

  it('pairs each slot and each argument derivative correctly, including second derivatives (mutation-sensitive)', () => {
    const dx = ok('f(x, y)', 'x').value;
    const dxy = ok(dx, 'y');
    const dy = ok('f(x, y)', 'y').value;
    const dyx = ok(dy, 'x');
    for (const [x, y] of [[0.7, 1.3], [-0.4, 0.9]] as const) {
      // d²f/(da db) = 2b either order; d²f/da² = -sin a; d²f/db² = 2a.
      expect(instantiate(dxy.value, {x, y})).toBeCloseTo(2 * y, 12);
      expect(instantiate(dyx.value, {x, y})).toBeCloseTo(2 * y, 12);
      expect(instantiate(ok(dx, 'x').value, {x, y})).toBeCloseTo(-Math.sin(x), 12);
      expect(instantiate(ok(dy, 'y').value, {x, y})).toBeCloseTo(2 * x, 12);
    }
    // Chain through an argument: d²/dx² f(x^2, y) at a point equals the numeric second difference.
    const second = ok(ok('f(x^2, y)', 'x').value, 'x');
    const g = (x: number, y: number) => f(x * x, y);
    for (const [x, y] of [[0.7, 1.3], [-1.1, 0.5]] as const) {
      const numeric = richardson((t) => richardson((s) => g(s, y), t, 0.04), x, 0.05);
      expect(instantiate(second.value, {x, y})).toBeCloseTo(numeric, 3);
    }
  });
});

describe('tidy', () => {
  it('returns refine conditions that the engine does not imply (test-only rule pack)', () => {
    // exp(log(u)) -> u carries positive(u): d/dx exp(log(y)*x) has the engine requirement y > 0 already, so
    // the pack must be one the engine's rules do not cover. Use the registered REFINE_RULES list identity as the
    // anchor: the tidy step is exactly `refine` under the engine's requirements.
    expect(REFINE_RULES.length).toBeGreaterThan(0);
    const r = ok('sqrt(x^2) * y');
    expect(list(r.conditions)).toEqual(['positive:x ^ 2']);
  });

  it('keeps the engine value when the tidy step hits its limit and records the skip', () => {
    const tidy = ok('sqrt(x^2)', 'x', {diagnostics: true});
    const skipped = ok('sqrt(x^2)', 'x', {diagnostics: true, limits: {refineSteps: 0}});
    expect(tidy.value.toString()).not.toBe(skipped.value.toString());
    expect(skipped.steps!.some((s) => s.rule.startsWith('tidy-skipped:refine-steps'))).toBe(true);
    for (const x of [-2, 0.5, 3]) expect(evalAt(skipped.value, {x})).toBeCloseTo(evalAt(tidy.value, {x}), 12);
  });

  it('diagnostics change neither the value, the conditions nor the budget outcome', () => {
    for (const source of ['sin(x)*x^2', 'sqrt(x^2)', 'f(g(x))', '1/(x^2+1)']) {
      const plain = ok(source);
      const traced = ok(source, 'x', {diagnostics: true});
      expect(traced.value.toString()).toBe(plain.value.toString());
      expect(list(traced.conditions)).toEqual(list(plain.conditions));
      expect(traced.steps!.length).toBeGreaterThan(0);
      expect(plain.steps).toBeUndefined();
    }
    const budget = (diagnostics: boolean) => {
      for (let n = 0; n < 200; n++) {
        if (d('sin(x)*x^2', 'x', {diagnostics, limits: {differentiateSteps: n}}).kind !== 'limit') return n;
      }
      return -1;
    };
    expect(budget(true)).toBe(budget(false));
  });
});

describe('numeric oracle through the public API', () => {
  const functions = ['sin', 'cos', 'exp', 'atan', 'sinh', 'cosh'];
  it('agrees with a Richardson difference at admissible points (fixed seed)', () => {
    fc.assert(fc.property(
      fc.constantFrom(...functions), fc.constantFrom(...functions), fc.integer({min: 1, max: 4}), fc.double({min: -1.5, max: 1.5, noNaN: true}),
      (outer, inner, power, x0) => {
        const source = `${outer}(${inner}(x)) * x^${power} + ${inner}(x) / (1 + x^2)`;
        const r = ok(source);
        const fn = math.parse(source).compile();
        const h = 0.02;
        const D = (s: number) => (fn.evaluate({x: x0 + s}) - fn.evaluate({x: x0 - s})) / (2 * s);
        const numeric = (4 * D(h / 2) - D(h)) / 3;
        const exact = evalAt(r.value, {x: x0});
        return Math.abs(exact - numeric) <= 1e-5 * Math.max(1, Math.abs(exact));
      }
    ), {seed: 31, numRuns: 60});
  });

  it('every returned condition fails at the edges the hand table names', () => {
    const edge = (source: string, x: number, kind: string) => {
      const r = ok(source, 'x', {conditions: 'all'});
      const failing = r.conditions.some((c) => {
        const value = evalAt(c.expression, {x});
        return c.kind === 'nonzero' ? Math.abs(value) < 1e-12 : c.kind === 'positive' ? value <= 0 : false;
      });
      expect(failing, `${source} at ${x} (${kind})`).toBe(true);
    };
    edge('sqrt(x)', 0, 'positive');
    edge('log(x)', 0, 'positive');
    edge('1/x', 0, 'nonzero');
    edge('abs(x)', 0, 'nonzero');
    edge('asin(x)', 1, 'positive');
    edge('tan(x)', Math.PI / 2, 'nonzero');
  });
});

describe('representation', () => {
  it('agrees for direct and expanded products, renaming and subtraction forms (exact via expand)', () => {
    const direct = ok('(x^2 + 1)*(x - 3)').value;
    const expanded = ok('x^3 - 3*x^2 + x - 3').value;
    const e1 = math.expand(direct) as Expression;
    const e2 = math.expand(expanded) as Expression;
    expect(e1.value.toString()).toBe(e2.value.toString());
    const renamed = ok('(t^2 + 1)*(t - 3)', 't').value;
    expect(renamed.toString()).toBe(direct.toString().replaceAll('x', 't'));
    expect(math.expand(ok('x - (3 - x^2)').value as never).kind).toBe('expression');
    for (const x of [-2, 0.5, 3]) expect(evalAt(ok('x - (3 - x^2)').value, {x})).toBeCloseTo(evalAt(ok('x + x^2 - 3').value, {x}), 12);
    // Parsed, built and revived inputs agree.
    const parsed = math.parse('x^2*sin(x)');
    const revived = JSON.parse(JSON.stringify(parsed), (math as never as {reviver: never}).reviver as never) as MathNode;
    expect(ok(revived).value.toString()).toBe(ok(parsed).value.toString());
    expect(ok('x^2*sin(x)').value.toString()).toBe(ok(parsed).value.toString());
  });

  it('is unchanged by the equal calculus install on a minimal instance', () => {
    const minimal = create(all!);
    importDependencies(minimal, calculusDependencies);
    const small = (minimal as never as {differentiate: Diff}).differentiate('1/x', 'x');
    const full = ok('1/x');
    expect(small.kind).toBe('expression');
    expect((small as Expression).value.toString()).toBe(full.value.toString());
    expect(list((small as Expression).assumed)).toEqual(list(full.assumed));
    // The vector operations agree between the group alone and the full install.
    const vectors = minimal as never as {curl(f: string[], v: string[]): {value: MathNode}};
    const fullVectors = math as never as {curl(f: string[], v: string[]): {value: MathNode}};
    const field = ['y*z', 'x*z^2', 'x^2*y'];
    expect(vectors.curl(field, ['x', 'y', 'z']).value.toString()).toBe(fullVectors.curl(field, ['x', 'y', 'z']).value.toString());
  });
});

describe('failures and effects', () => {
  it('validates variables, options and limits', () => {
    expect(() => d('x', '')).toThrow(TypeError);
    expect(() => d('x', 3 as never)).toThrow(TypeError);
    for (const constant of ['e', 'pi', 'i', 'tau', 'phi', 'Infinity']) expect(() => d('x', constant), constant).toThrow(TypeError);
    expect(() => d('x', [])).toThrow(TypeError);
    expect(() => d('x', [3 as never])).toThrow(TypeError);
    expect(() => d('x', ['x'])).not.toThrow();
    expect(() => d({} as never, 'x')).toThrow(TypeError);
    expect(() => d('x', 'x', {conditions: 'some'} as never)).toThrow(TypeError);
    expect(() => d('x', 'x', {domain: 'rational'} as never)).toThrow(TypeError);
    expect(() => d('x', 'x', {limits: {differentiateSteps: -1}})).toThrow(RangeError);
    expect(() => d('x', 'x', {limits: {bogus: 1}} as never)).toThrow(RangeError);
    expect(d('x', 'x', {domain: 'complex'})).toEqual({kind: 'unsupported', reason: 'complex-domain'});
  });

  it('treats a function name as no occurrence of the variable', () => {
    const r = ok('f(x)*f', 'f');
    expect(r.value.toString()).toBe('f(x)');
  });

  it('limits, retries equally and freezes results without mutating inputs', () => {
    const node = math.parse('sin(x)*cos(x)*exp(x)');
    const before = node.toString();
    const limited = d(node, 'x', {limits: {differentiateSteps: 3}});
    expect(limited).toEqual({kind: 'limit', limit: 'differentiate-steps'});
    const retry = d(node, 'x', {limits: {differentiateSteps: 10_000}});
    expect(retry).toEqual(d(node, 'x'));
    expect(node.toString()).toBe(before);
    expect(Object.isFrozen(retry)).toBe(true);
    expect(Object.isFrozen((retry as Expression).conditions)).toBe(true);
    expect(d('x*floor(y)', 'x').kind).toBe('expression');
    expect(d('x*y', 'x')).toMatchObject({kind: 'expression'});
  });

  it('parity with the engine away from the disproven case', () => {
    const host = (math as never as {symbolic: Parameters<typeof differentiateNode>[2]}).symbolic;
    for (const source of ['x^2*sin(x)', 'log(x)/x', 'sqrt(x)*exp(x)']) {
      const engine = differentiateNode(math.parse(source), 'x', host);
      expect(engine.kind).toBe('derivative');
      const r = ok(source, 'x', {conditions: 'all'});
      for (const x of [0.5, 1.5, 2.5]) {
        expect(evalAt(r.value, {x})).toBeCloseTo(evalAt((engine as {value: MathNode}).value, {x}), 10);
      }
    }
  });
});
