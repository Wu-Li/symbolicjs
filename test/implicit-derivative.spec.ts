import {all, create} from 'mathjs';
import type {MathNode} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import type {DifferentiateResult} from '../src/index.js';

// E3.2 implicit derivative. Oracle: for fixed x, Newton-solve y on the curve, difference y(x ± h) and compare with
// -F_x/F_y; hand-derived known answers; every condition stays in `conditions` in both modes (decision D3).

type Implicit = (e: unknown, y: string, x: string, o?: object) => DifferentiateResult;
type Math = {implicitDerivative: Implicit; parseEquation(s: string): unknown; parse(s: string): MathNode; reviver: never};
const math = importsymbolicjs(create(all!)) as unknown as Math;
const imp: Implicit = (e, y, x, o) => math.implicitDerivative(e, y, x, o);
type Expression = Extract<DifferentiateResult, {kind: 'expression'}>;
const ok = (e: unknown, y = 'y', x = 'x', o: object = {}): Expression => {
  const r = imp(e, y, x, o);
  if (r.kind !== 'expression') throw new Error(`${String(e)}: ${JSON.stringify(r)}`);
  return r;
};
const list = (cs: readonly {kind: string; expression: MathNode}[] | undefined) => (cs ?? []).map((c) => `${c.kind}:${c.expression}`).sort();
const evalAt = (node: MathNode, scope: Record<string, number>) => node.compile().evaluate(scope) as number;

describe('known answers', () => {
  it('differentiates the circle, a parabola and a parametric circle, with conditions in both modes', () => {
    for (const mode of ['generic', 'all'] as const) {
      for (const source of ['x^2 + y^2 =:= 1', 'x^2 + y^2 =:= r^2']) {
        const r = ok(source, 'y', 'x', {conditions: mode});
        expect(list(r.conditions), `${source} ${mode}`).toEqual(['nonzero:2 * y']);
        expect(r.assumed).toBeUndefined();
        for (const [x, y] of [[0.6, 0.8], [0.6, -0.8], [-0.28, 0.96]] as const) expect(evalAt(r.value, {x, y, r: 1})).toBeCloseTo(-x / y, 12);
      }
      const parabola = ok('y^2 =:= x', 'y', 'x', {conditions: mode});
      expect(list(parabola.conditions)).toEqual(['nonzero:2 * y']);
      for (const y of [-2, 0.5, 3]) expect(evalAt(parabola.value, {x: y * y, y})).toBeCloseTo(1 / (2 * y), 12);
    }
  });

  it('never moves a condition to assumed: the curve has measure zero in the plane', () => {
    for (const source of ['x^2 + y^2 =:= 0', '(y - x)^2 =:= 0']) {
      const r = ok(source);
      expect(r.assumed, source).toBeUndefined();
      expect(r.conditions.some((c) => c.kind === 'nonzero'), source).toBe(true);
    }
    const sign = ok('y - x + sign(y - x) =:= 0');
    expect(sign.value.toString()).toBe('1');
    expect(list(sign.conditions)).toEqual(['nonzero:y - x']);
    expect(sign.assumed).toBeUndefined();
  });

  it('fails a returned condition at the vertical tangent', () => {
    const r = ok('x^2 + y^2 =:= 1');
    const failing = r.conditions.some((c) => Math.abs(evalAt(c.expression, {x: 1, y: 0})) < 1e-12);
    expect(failing).toBe(true);
  });

  it('is a formal derivative for an unregistered F under the C^1 contract', () => {
    const r = ok('f(x, y) =:= 0');
    expect(r.value.toString()).toBe('-(Derivative(f(x, y), [1]) / Derivative(f(x, y), [2]))');
    expect(list(r.conditions)).toEqual([
      'defined:Derivative(f(x, y), [1])', 'defined:Derivative(f(x, y), [2])', 'defined:f(x, y)', 'nonzero:Derivative(f(x, y), [2])'
    ]);
  });

  it('rejects F without the dependent variable', () => {
    expect(imp('x^2 =:= 1', 'y', 'x')).toEqual({kind: 'unsupported', reason: 'rule-hypothesis-disproven'});
    expect(imp('x^2', 'y', 'x')).toEqual({kind: 'unsupported', reason: 'rule-hypothesis-disproven'});
  });
});

describe('input forms and invariances', () => {
  const circle = (x: number, y: number) => -x / y;
  it('agrees across string, equation node, expression, parsed and revived inputs', () => {
    const forms: unknown[] = [
      'x^2 + y^2 =:= 1', math.parseEquation('x^2 + y^2 =:= 1'), 'x^2 + y^2 - 1', math.parse('x^2 + y^2 - 1'),
      JSON.parse(JSON.stringify(math.parseEquation('x^2 + y^2 =:= 1')), (math as never as {reviver: never}).reviver as never)
    ];
    const reference = ok(forms[0]);
    for (const form of forms) {
      const r = ok(form);
      expect(list(r.conditions)).toEqual(list(reference.conditions));
      expect(evalAt(r.value, {x: 0.6, y: 0.8})).toBeCloseTo(circle(0.6, 0.8), 12);
    }
  });

  it('is invariant under F -> -F, swapped sides and renaming', () => {
    const base = ok('x^2 + y^2 =:= 1');
    for (const form of ['1 =:= x^2 + y^2', '1 - x^2 - y^2 =:= 0', 'x^2 + y^2 - 1 =:= 0']) {
      const r = ok(form);
      expect(evalAt(r.value, {x: 0.6, y: 0.8})).toBeCloseTo(evalAt(base.value, {x: 0.6, y: 0.8}), 12);
      // The same zero set up to sign: the condition is `nonzero` of +-2*y.
      expect(r.conditions.map((c) => c.kind)).toEqual(['nonzero']);
      expect(Math.abs(evalAt(r.conditions[0]!.expression, {x: 0.6, y: 0.8}))).toBeCloseTo(1.6, 12);
      expect(Math.abs(evalAt(r.conditions[0]!.expression, {x: 1, y: 0}))).toBe(0);
    }
    const renamed = ok('u^2 + v^2 =:= 1', 'v', 'u');
    expect(renamed.value.toString()).toBe(base.value.toString().replaceAll('x', 'u').replaceAll('y', 'v'));
  });

  it('validates inputs', () => {
    expect(() => imp('x == 1', 'y', 'x')).toThrow(TypeError);
    expect(() => imp('y = 2', 'y', 'x')).toThrow(SyntaxError);
    expect(() => imp('x =:= 1 =:= 2', 'y', 'x')).toThrow(SyntaxError);
    expect(() => imp('x^2 + y', 'x', 'x')).toThrow(TypeError);
    expect(() => imp('x^2 + y', '', 'x')).toThrow(TypeError);
    expect(() => imp('x^2 + y', 'y', 'pi')).toThrow(TypeError);
    expect(() => imp(3, 'y', 'x')).toThrow(TypeError);
    expect(() => imp('x^2 + y', 'y', 'x', {conditions: 'some'} as never)).toThrow(TypeError);
    expect(imp('x^2 + y', 'y', 'x', {domain: 'complex'})).toEqual({kind: 'unsupported', reason: 'complex-domain'});
  });
});

describe('independent Newton oracle (fixed points)', () => {
  const solve = (F: (x: number, y: number) => number, Fy: (x: number, y: number) => number, x: number, y0: number) => {
    let y = y0;
    for (let i = 0; i < 60; i += 1) y -= F(x, y) / Fy(x, y);
    return y;
  };
  it('matches the slope of y(x) computed by differences', () => {
    const cases: [string, (x: number, y: number) => number, (x: number, y: number) => number, number[]][] = [
      ['y^3 + y =:= x^2', (x, y) => y ** 3 + y - x * x, (_x, y) => 3 * y * y + 1, [-1.2, 0.3, 0.9, 1.7]],
      ['y*exp(y) =:= x', (x, y) => y * Math.exp(y) - x, (_x, y) => (1 + y) * Math.exp(y), [0.2, 1, 2.5]],
      ['sin(y) + x*y =:= 2', (x, y) => Math.sin(y) + x * y - 2, (x, y) => Math.cos(y) + x, [1.5, 2.2, 3]]
    ];
    for (const [source, F, Fy, xs] of cases) {
      const r = ok(source);
      for (const x of xs) {
        const y = solve(F, Fy, x, 1);
        const h = 1e-4;
        const slope = (solve(F, Fy, x + h, y) - solve(F, Fy, x - h, y)) / (2 * h);
        expect(evalAt(r.value, {x, y}), `${source} at x=${x}`).toBeCloseTo(slope, 6);
      }
    }
  });
});

describe('budget and effects', () => {
  const minimum = (source: string, options: object = {}) => {
    for (let n = 0; n < 5000; n += 1) {
      if (imp(source, 'y', 'x', {...options, limits: {differentiateSteps: n}}).kind !== 'limit') return n;
    }
    return -1;
  };
  it('shares one budget between F_x and F_y and does not change with diagnostics', () => {
    const both = minimum('x^2*sin(y) + y^3 =:= 1');
    const xOnly = (() => {
      for (let n = 0; n < 5000; n += 1) {
        if ((math as never as {differentiate: (e: string, v: string, o: object) => DifferentiateResult}).differentiate('x^2*sin(y) + y^3 - 1', 'x', {limits: {differentiateSteps: n}}).kind !== 'limit') return n;
      }
      return -1;
    })();
    expect(both).toBeGreaterThan(xOnly);
    expect(imp('x^2*sin(y) + y^3 =:= 1', 'y', 'x', {limits: {differentiateSteps: both - 1}})).toEqual({kind: 'limit', limit: 'differentiate-steps'});
    expect(minimum('x^2*sin(y) + y^3 =:= 1', {diagnostics: true})).toBe(both);
    const traced = ok('x^2*sin(y) + y^3 =:= 1', 'y', 'x', {diagnostics: true});
    expect(traced.steps!.some((s) => s.rule.startsWith('differentiate:F_x:'))).toBe(true);
    expect(traced.steps!.some((s) => s.rule.startsWith('differentiate:F_y:'))).toBe(true);
    expect(Object.isFrozen(traced)).toBe(true);
  });
});
