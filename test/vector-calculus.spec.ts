import fc from 'fast-check';
import {all, create} from 'mathjs';
import type {MathNode} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import type {DifferentiateResult} from '../src/index.js';
import {createVectorOperations} from '../src/calculus/vector.js';

// E3.3. Oracles: hand-derived (asymmetric) answers with exact condition sets, central differences with a fixed
// seed, exact polynomial identities through `expand` (labelled consistency checks), a test-only registered function
// with inconsistent partials for decision 5, and the documented permutation behaviour per operation.

type Op = (input: unknown, variables: unknown, options?: object) => DifferentiateResult;
type Math = Record<'gradient' | 'hessian' | 'jacobian' | 'divergence' | 'curl' | 'laplacian', Op> & {
  differentiate: (e: string, v: string | string[], o?: object) => DifferentiateResult;
  expand(e: MathNode | string): {kind: string; value: MathNode};
  parse(s: string): MathNode; matrix(a: unknown[]): unknown; reviver: never; symbolic: never;
};
const math = importsymbolicjs(create(all!)) as unknown as Math;
type Expression = Extract<DifferentiateResult, {kind: 'expression'}>;
const ok = (r: DifferentiateResult): Expression => {
  if (r.kind !== 'expression') throw new Error(JSON.stringify(r));
  return r;
};
const list = (cs: readonly {kind: string; expression: MathNode}[] | undefined) => (cs ?? []).map((c) => `${c.kind}:${c.expression}`).sort();
const items = (node: MathNode) => (node as unknown as {items: MathNode[]}).items;
const evalAt = (node: MathNode, scope: Record<string, number>) => node.compile().evaluate(scope) as number;
const vec = (r: DifferentiateResult, scope: Record<string, number>) => items(ok(r).value).map((n) => evalAt(n, scope));
const mat = (r: DifferentiateResult, scope: Record<string, number>) => items(ok(r).value).map((row) => items(row).map((n) => evalAt(n, scope)));
const XYZ = ['x', 'y', 'z'];

describe('hand-derived known answers', () => {
  it('gradient, hessian, jacobian (asymmetric and non-square), divergence, curl, laplacian', () => {
    const p = {x: 0.7, y: -1.3, z: 0.4};
    const g = vec(math.gradient('x^2*y + sin(z)', XYZ), p);
    expect(g[0]).toBeCloseTo(2 * p.x * p.y, 12);
    expect(g[1]).toBeCloseTo(p.x ** 2, 12);
    expect(g[2]).toBeCloseTo(Math.cos(p.z), 12);
    const h = mat(math.hessian('x^2*y^3', ['x', 'y']), p);
    expect(h[0]![0]).toBeCloseTo(2 * p.y ** 3, 12);
    expect(h[0]![1]).toBeCloseTo(6 * p.x * p.y ** 2, 12);
    expect(h[1]![0]).toBeCloseTo(6 * p.x * p.y ** 2, 12);
    expect(h[1]![1]).toBeCloseTo(6 * p.x ** 2 * p.y, 12);
    const j = mat(math.jacobian(['x*y', 'x + y^2'], ['x', 'y']), p);
    expect(j).toEqual([[p.y, p.x], [1, 2 * p.y]].map((row) => row.map((v) => expect.closeTo(v, 12))));
    const rect = mat(math.jacobian(['x*y*z', 'x + z^2'], XYZ), p);
    expect(rect.length).toBe(2);
    expect(rect[0]!.length).toBe(3);
    expect(rect[1]![2]).toBeCloseTo(2 * p.z, 12);
    expect(rect[0]![0]).toBeCloseTo(p.y * p.z, 12);
    expect(evalAt(ok(math.divergence(['x^2', 'y^2', 'z^2'], XYZ)).value, p)).toBeCloseTo(2 * (p.x + p.y + p.z), 12);
    const c = vec(math.curl(['y*z', 'x*z^2', 'x^2*y'], XYZ), p); // [x^2 - 2xz, y - 2xy, z^2 - z]
    expect(c[0]).toBeCloseTo(p.x ** 2 - 2 * p.x * p.z, 12);
    expect(c[1]).toBeCloseTo(p.y - 2 * p.x * p.y, 12);
    expect(c[2]).toBeCloseTo(p.z ** 2 - p.z, 12);
    expect(vec(math.curl(['y', '-x', '0'], XYZ), p)).toEqual([0, 0, -2].map((v) => expect.closeTo(v, 12)));
    expect(evalAt(ok(math.laplacian('x^2 + y^2 + z^2', XYZ)).value, p)).toBeCloseTo(6, 12);
  });

  it('combines the conditions of every entry on the original domain', () => {
    const r = ok(math.gradient('log(x) + 1/y', ['x', 'y']));
    expect(list(r.conditions)).toEqual(['positive:x']);
    expect(list(r.assumed)).toEqual(['nonzero:y']);
    const all = ok(math.gradient('log(x) + 1/y', ['x', 'y'], {conditions: 'all'}));
    expect(list(all.conditions)).toEqual(['nonzero:y', 'positive:x']);
    expect('excluded' in all).toBe(false);
  });

  it('a one-variable gradient equals differentiate in value and conditions, in both modes', () => {
    for (const mode of ['generic', 'all']) {
      for (const source of ['1/x + log(x)', 'sqrt(x)*tan(x)']) {
        const g = ok(math.gradient(source, ['x'], {conditions: mode}));
        const d = ok(math.differentiate(source, 'x', {conditions: mode}));
        expect(items(g.value)[0]!.toString()).toBe(d.value.toString());
        expect(list(g.conditions)).toEqual(list(d.conditions));
        expect(list(g.assumed)).toEqual(list(d.assumed));
      }
    }
  });
});

describe('consistency checks (exact on polynomials)', () => {
  const zero = (node: MathNode) => expect(ok(math.expand(node) as never).value.toString()).toBe('0');
  it('curl(gradient f) = 0, div(curl F) = 0 and laplacian = div(gradient)', () => {
    for (const f of ['x^3*y^2*z + x*y*z^4', 'x^2*y + y^2*z + z^2*x']) {
      const gradient = ok(math.gradient(f, XYZ)).value;
      for (const component of items(ok(math.curl(gradient, XYZ)).value)) zero(component);
      const lap = ok(math.laplacian(f, XYZ)).value;
      const div = ok(math.divergence(gradient, XYZ)).value;
      zero(math.parse(`(${lap}) - (${div})`));
    }
    const F = ['y*z^2 + x^3', 'x^2*z + y^3*x', 'x*y + z^3*y'];
    const curl = ok(math.curl(F, XYZ)).value;
    zero(ok(math.divergence(curl, XYZ)).value);
  });
});

describe('decision 5: ordered Hessian entries', () => {
  it('pins positions with a registered function whose partials are inconsistent', () => {
    const host = (math as never as {symbolic: Parameters<typeof createVectorOperations>[0]}).symbolic;
    const registry = (host as unknown as {registry: {withFunction(f: object): unknown}}).registry.withFunction({
      name: 'g', minimumArguments: 2, maximumArguments: 2, semantic: 'opaque',
      derivative: (args: MathNode[], helpers: {nodes: {constant(v: number): MathNode}}) => ({partials: [args[1]!, helpers.nodes.constant(0)]})
    });
    const ops = createVectorOperations({
      ...(host as object), registry,
      ask: (p: unknown, o: object) => (host as never as {ask(p: unknown, o: object): unknown}).ask(p, o),
      definedness: (n: unknown, o: object) => (host as never as {definedness(n: unknown, o: object): unknown}).definedness(n, o),
      assumptions: (e?: unknown) => (host as never as {assumptions(e?: unknown): unknown}).assumptions(e)
    } as never);
    const h = mat(ops.hessian('g(x, y)', ['x', 'y']), {x: 0.3, y: 0.9});
    expect(h).toEqual([[0, 1], [0, 0]]); // H[0][1] = d/dy(d/dx g) = 1, H[1][0] = d/dx(d/dy g) = 0
  });

  it('keeps the formal slot orders distinct and equals jacobian(gradient f) structurally', () => {
    const h = ok(math.hessian('f(x, y)', ['x', 'y']));
    const rows = items(h.value).map((row) => items(row).map((n) => n.toString()));
    expect(rows).toEqual([
      ['Derivative(f(x, y), [1, 1])', 'Derivative(f(x, y), [1, 2])'],
      ['Derivative(f(x, y), [2, 1])', 'Derivative(f(x, y), [2, 2])']
    ]);
    const composed = ok(math.jacobian(ok(math.gradient('f(x, y)', ['x', 'y'])).value, ['x', 'y']));
    expect(items(composed.value).map((row) => items(row).map((n) => n.toString()))).toEqual(rows);
    // Each entry equals differentiate(f, [xi, xj]) in value and condition set (a parity check).
    const d12 = ok(math.differentiate('f(x, y)', ['x', 'y']));
    expect(items(items(h.value)[0]!)[1]!.toString()).toBe(d12.value.toString());
    for (const condition of list(d12.conditions)) expect(list(h.conditions)).toContain(condition);
  });

  it('excludes the origin for the non-symmetric classic and keeps both mixed entries equal away from it', () => {
    const classic = ok(math.hessian('x*y*(x^2 - y^2)/(x^2 + y^2)', ['x', 'y'], {conditions: 'all'}));
    expect(list(classic.conditions)).toContain('nonzero:x ^ 2 + y ^ 2');
    for (const [x, y] of [[0.5, 1.1], [-0.8, 0.3]] as const) {
      const m = items(classic.value).map((row) => items(row).map((n) => evalAt(n, {x, y})));
      expect(m[0]![1]).toBeCloseTo(m[1]![0]!, 9);
    }
  });

  it('inherits the openness guard and reports the first failing entry in the caller\'s row-major order', () => {
    expect(math.hessian('x*floor(y)', ['x', 'y'])).toEqual({kind: 'unsupported', reason: 'non-open-hypothesis'});
    expect(math.hessian('x*floor(y)', ['y', 'x'])).toEqual({kind: 'unsupported', reason: 'no-derivative-rule'});
  });

  it('is not a claim about curl(gradient f) for an unregistered f', () => {
    const c = ok(math.curl(ok(math.gradient('f(x, y, z)', XYZ)).value, XYZ));
    for (const component of items(c.value)) expect(component.toString()).not.toBe('0');
  });
});

describe('independent numeric oracle (fixed seed)', () => {
  const D = (g: (t: number) => number, t: number, h = 0.02) => {
    const d = (s: number) => (g(t + s) - g(t - s)) / (2 * s);
    return (4 * d(h / 2) - d(h)) / 3;
  };
  it('agrees with central differences for asymmetric random fields', () => {
    const fns = ['sin', 'cos', 'exp', 'atan'];
    fc.assert(fc.property(
      fc.constantFrom(...fns), fc.constantFrom(...fns), fc.double({min: -0.8, max: 0.8, noNaN: true}),
      fc.double({min: -0.8, max: 0.8, noNaN: true}), fc.double({min: -0.8, max: 0.8, noNaN: true}),
      (a, b, x0, y0, z0) => {
        const F = [`${a}(y*z) + x`, `${b}(x)*z^2`, `x*y + ${a}(z)*y`];
        const fn = F.map((s) => math.parse(s).compile());
        const at = (i: number, x: number, y: number, z: number) => fn[i]!.evaluate({x, y, z}) as number;
        const scope = {x: x0, y: y0, z: z0};
        const dFx = (i: number) => D((t) => at(i, t, y0, z0), x0);
        const dFy = (i: number) => D((t) => at(i, x0, t, z0), y0);
        const dFz = (i: number) => D((t) => at(i, x0, y0, t), z0);
        const close = (u: number, v: number) => Math.abs(u - v) <= 1e-4 * Math.max(1, Math.abs(v));
        const div = evalAt(ok(math.divergence(F, XYZ)).value, scope);
        const curl = vec(math.curl(F, XYZ), scope);
        const jac = mat(math.jacobian(F, XYZ), scope);
        const lapSource = `${a}(x*y) + ${b}(z)*x^2`;
        const lf = math.parse(lapSource).compile();
        const lap = evalAt(ok(math.laplacian(lapSource, XYZ)).value, scope);
        const lapNumeric = ([0, 1, 2] as number[]).reduce((total, k) => total + D((u) => D((t) => {
          const s = [x0, y0, z0]; s[k] = t; return lf.evaluate({x: s[0], y: s[1], z: s[2]}) as number;
        }, u, 0.05), [x0, y0, z0][k]!, 0.05), 0);
        return close(div, dFx(0) + dFy(1) + dFz(2)) &&
          close(curl[0]!, dFy(2) - dFz(1)) && close(curl[1]!, dFz(0) - dFx(2)) && close(curl[2]!, dFx(1) - dFy(0)) &&
          close(jac[0]![1]!, dFy(0)) && close(jac[2]![2]!, dFz(2)) && Math.abs(lap - lapNumeric) <= 5e-3 * Math.max(1, Math.abs(lap));
      }
    ), {seed: 101, numRuns: 25});
  });
});

describe('representation and permutation', () => {
  it('agrees across array, node, ArrayNode, matrix, string and revived forms and renames consistently', () => {
    const base = ok(math.curl(['y*z', 'x*z^2', 'x^2*y'], XYZ));
    const arrayNode = math.parse('[y*z, x*z^2, x^2*y]');
    const forms: unknown[] = [
      ['y*z', 'x*z^2', 'x^2*y'].map((s) => math.parse(s)), arrayNode, math.matrix(['y*z', 'x*z^2', 'x^2*y'].map((s) => math.parse(s))),
      '[y*z, x*z^2, x^2*y]', JSON.parse(JSON.stringify(arrayNode), (math as never as {reviver: never}).reviver as never)
    ];
    for (const form of forms) {
      const r = ok(math.curl(form, XYZ));
      expect(items(r.value).map(String)).toEqual(items(base.value).map(String));
      expect(list(r.conditions)).toEqual(list(base.conditions));
    }
    const renamed = ok(math.curl(['v*w', 'u*w^2', 'u^2*v'], ['u', 'v', 'w']));
    expect(items(renamed.value).map((n) => n.toString().replaceAll('u', 'x').replaceAll('v', 'y').replaceAll('w', 'z'))).toEqual(items(base.value).map(String));
  });

  it('transforms per operation under a permutation of the variables', () => {
    const p = {x: 0.7, y: -1.3, z: 0.4};
    const f = 'x^2*y + sin(z)*x';
    const g1 = vec(math.gradient(f, ['x', 'y', 'z']), p);
    const g2 = vec(math.gradient(f, ['z', 'x', 'y']), p);
    expect(g2).toEqual([g1[2], g1[0], g1[1]].map((v) => expect.closeTo(v!, 12)));
    const h1 = mat(math.hessian(f, ['x', 'y', 'z']), p);
    const h2 = mat(math.hessian(f, ['z', 'x', 'y']), p);
    const order = [2, 0, 1];
    expect(h2).toEqual(order.map((i) => order.map((j) => expect.closeTo(h1[i]![j]!, 12))));
    const F = ['y*z', 'x*z^2', 'x^2*y'];
    const j1 = mat(math.jacobian(F, ['x', 'y', 'z']), p);
    const j2 = mat(math.jacobian([F[2], F[0], F[1]], ['z', 'x', 'y']), p);
    expect(j2).toEqual([2, 0, 1].map((i) => order.map((j) => expect.closeTo(j1[i]![j]!, 12))));
    // divergence (field permuted with the variables) and laplacian are invariant
    const div1 = evalAt(ok(math.divergence(F, ['x', 'y', 'z'])).value, p);
    expect(evalAt(ok(math.divergence([F[2], F[0], F[1]], ['z', 'x', 'y'])).value, p)).toBeCloseTo(div1, 12);
    expect(evalAt(ok(math.laplacian(f, ['z', 'x', 'y'])).value, p)).toBeCloseTo(evalAt(ok(math.laplacian(f, ['x', 'y', 'z'])).value, p), 12);
    // curl is a pseudovector: a cyclic permutation (even) permutes the components, a swap (odd) also flips the sign
    const c1 = vec(math.curl(F, ['x', 'y', 'z']), p);
    const cyc = vec(math.curl([F[2], F[0], F[1]], ['z', 'x', 'y']), p);
    expect(cyc).toEqual([c1[2], c1[0], c1[1]].map((v) => expect.closeTo(v!, 12)));
    const swapped = vec(math.curl([F[1], F[0], F[2]], ['y', 'x', 'z']), p);
    expect(swapped).toEqual([-c1[1]!, -c1[0]!, -c1[2]!].map((v) => expect.closeTo(v, 12)));
  });
});

describe('failures, budget and effects', () => {
  it('validates inputs before the complex-domain check', () => {
    const bad = (fn: () => unknown) => expect(fn).toThrow(TypeError);
    bad(() => math.gradient('x', ['x', 'x'], {domain: 'complex'}));
    bad(() => math.gradient('x', []));
    bad(() => math.gradient('x', ['pi']));
    bad(() => math.gradient('x', [3]));
    bad(() => math.gradient(['x'], ['x']));
    bad(() => math.hessian(math.parse('[x]'), ['x']));
    bad(() => math.laplacian(3, ['x']));
    bad(() => math.jacobian('x', ['x']));
    bad(() => math.jacobian(math.parse('x'), ['x']));
    bad(() => math.jacobian([], ['x']));
    bad(() => math.divergence(['x', 'y'], XYZ));
    bad(() => math.divergence(['x', 3], ['x', 'y']));
    bad(() => math.divergence([['x'], ['y']], ['x', 'y']));
    bad(() => math.divergence(math.parse('[[x], [y]]'), ['x', 'y']));
    bad(() => math.curl(['x', 'y'], ['x', 'y']));
    bad(() => math.curl(['x', 'y'], XYZ));
    bad(() => math.curl(['x', 'y', 'z'], ['x', 'y', 'y']));
    bad(() => math.curl(['x', 'y', 'z', 'x'], XYZ));
    expect(math.gradient('x', ['x'], {domain: 'complex'})).toEqual({kind: 'unsupported', reason: 'complex-domain'});
    expect(math.gradient('x', 'x').kind).toBe('expression'); // a single string is a one-element array
  });

  it('returns a vacuous union with both conditions', () => {
    const r = ok(math.divergence(['sqrt(x)', 'sqrt(-x)'], ['x', 'y'], {conditions: 'all'}));
    expect(list(r.conditions)).toEqual(expect.arrayContaining(['positive:x']));
    expect(r.conditions.length).toBeGreaterThanOrEqual(2);
  });

  it('shares one budget, retries equally, is stable under diagnostics and does not mutate inputs', () => {
    const minimum = (variables: string[], options: object = {}) => {
      for (let n = 0; n < 5000; n += 1) {
        if (math.hessian('x*y^2 + sin(x*z)', variables, {...options, limits: {differentiateSteps: n}}).kind !== 'limit') return n;
      }
      return -1;
    };
    const total = minimum(XYZ);
    expect(total).toBeGreaterThan(0);
    expect(total).toBeLessThan(10_000);
    expect(minimum(['z', 'y', 'x'])).toBe(total); // success under a budget does not depend on the variable order
    expect(minimum(XYZ, {diagnostics: true})).toBe(total);
    expect(math.hessian('x*y^2 + sin(x*z)', XYZ, {limits: {differentiateSteps: total - 1}})).toEqual({kind: 'limit', limit: 'differentiate-steps'});
    expect(math.hessian('x*y^2 + sin(x*z)', XYZ, {limits: {differentiateSteps: total}})).toEqual(math.hessian('x*y^2 + sin(x*z)', XYZ));
    const field = ['y*z', 'x*z^2'].map((s) => math.parse(s));
    const before = field.map(String);
    const traced = ok(math.jacobian(field, ['x', 'y', 'z'], {diagnostics: true}));
    expect(field.map(String)).toEqual(before);
    expect(traced.steps!.some((step) => step.rule.startsWith('entry-1-2:'))).toBe(true);
    expect(Object.isFrozen(traced)).toBe(true);
    expect(ok(math.curl(['y', '-x', '0'], XYZ, {diagnostics: true})).steps!.some((s) => s.rule.startsWith('component-2-'))).toBe(true);
    expect(ok(math.laplacian('x^2*y', ['x', 'y'], {diagnostics: true})).steps!.some((s) => s.rule.startsWith('term-1:'))).toBe(true);
  });
});
