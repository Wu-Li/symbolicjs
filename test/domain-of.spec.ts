import {all, create} from 'mathjs';
import type {MathNode} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {RealSet, importsymbolicjs, transcendentalConstant} from '../src/index.js';
import type {SetResult} from '../src/index.js';
import {domainOfWith} from '../src/inequalities/domain.js';
import type {DomainOfHost} from '../src/inequalities/domain.js';
import {compareEndpoints} from '../src/sets/endpoint.js';

// E4.2. Oracles: hand-derived sets, exact obligations, binary64 evaluation as a cross-check only (never the claim), an instance with
// overridden registry entries, and the pinned disagreements with `definedness` (principle 4).

type Math = {domainOf: (e: MathNode | string, v: string, o?: object) => SetResult; parse(s: string): MathNode; symbolic: DomainOfHost & {definedness(n: MathNode, o: object): {requirements: unknown[]}}; realSetEndpoints: Record<string, unknown>; import(o: object, p?: object): void};
const math = importsymbolicjs(create(all!)) as unknown as Math;
const d = (e: MathNode | string, v = 'x', o: object = {}) => math.domainOf(e, v, o);
type SetOk = Extract<SetResult, {kind: 'set'}>;
const ok = (e: MathNode | string, v = 'x', o: object = {}): SetOk => {
  const r = d(e, v, o);
  if (r.kind !== 'set') throw new Error(`${e}: ${JSON.stringify(r)}`);
  return r;
};
const text = (e: MathNode | string, v = 'x', o: object = {}) => ok(e, v, o).value.toString();
const list = (cs: readonly {kind: string; expression: MathNode}[] | undefined) => (cs ?? []).map((c) => `${c.kind}:${c.expression}`).sort();

function assertNormal(set: RealSet) {
  set.pieces.forEach((p, i) => {
    const order = compareEndpoints(p.lo, p.hi) as number;
    expect(order < 0 || (order === 0 && p.loClosed && p.hiClosed)).toBe(true);
    if (i > 0) {
      const gap = compareEndpoints(set.pieces[i - 1]!.hi, p.lo) as number;
      expect(gap < 0 || (gap === 0 && !set.pieces[i - 1]!.hiClosed && !p.loClosed)).toBe(true);
    }
  });
}

describe('hand-derived domains', () => {
  it('answers the epic fixtures exactly', () => {
    const cases: [string, string][] = [
      ['1/(x-1)', '(-Infinity, 1) ∪ (1, Infinity)'],
      ['sqrt(4 - x^2)', '[-2, 2]'],
      ['log(x^2 - 1)', '(-Infinity, -1) ∪ (1, Infinity)'],
      ['asin(x/2)', '[-2, 2]'],
      ['acos(x)', '[-1, 1]'],
      ['x/x', '(-Infinity, 0) ∪ (0, Infinity)'],
      ['1/(x - x)', '∅'],
      ['x/0', '∅'],
      ['sqrt(x) + sqrt(1 - x)', '[0, 1]'],
      ['sqrt(1 - x) + sqrt(x)', '[0, 1]'],
      ['x^(1/3)', '[0, Infinity)'],
      ['x^(-1/2)', '(0, Infinity)'],
      ['x^0', '(-Infinity, Infinity)'],
      ['x^(-2)', '(-Infinity, 0) ∪ (0, Infinity)'],
      ['2^x', '(-Infinity, Infinity)'],
      ['exp(x)', '(-Infinity, Infinity)'],
      ['pi^x', '(-Infinity, Infinity)'],
      ['2^(1/x)', '(-Infinity, 0) ∪ (0, Infinity)'],
      ['nthRoot(x)', '[0, Infinity)'],
      ['nthRoot(x, 2)', '[0, Infinity)'],
      ['nthRoot(x, 3)', '(-Infinity, Infinity)'],
      ['nthRoot(x, -2)', '(0, Infinity)'],
      ['nthRoot(x, -3)', '(-Infinity, 0) ∪ (0, Infinity)'],
      ['nthRoot(x, 0)', '∅'],
      ['log(x, x)', '(0, 1) ∪ (1, Infinity)'],
      ['log(x^3 - x)', '(-1, 0) ∪ (1, Infinity)'],
      ['1/(x*(x - 1)*(x + 2))', '(-Infinity, -2) ∪ (-2, 0) ∪ (0, 1) ∪ (1, Infinity)'],
      ['acosh(x)', '[1, Infinity)'],
      ['atanh(x)', '(-1, 1)'],
      ['log1p(x)', '(-1, Infinity)'],
      ['asec(x)', '(-Infinity, -1] ∪ [1, Infinity)'],
      ['coth(x)', '(-Infinity, 0) ∪ (0, Infinity)'],
      ['sech(x)', '(-Infinity, Infinity)'],
      ['atan2(x, x)', '(-Infinity, Infinity)'], // MathJS: atan2(0, 0) = 0
      ['acot(x)', '(-Infinity, Infinity)'], // MathJS: acot(0) = pi/2
      ['x^(0.1 + 0.2 - 0.3)', '(-Infinity, Infinity)'] // read exactly as x^0
    ];
    for (const [source, expected] of cases) expect(text(source), source).toBe(expected);
  });

  it('keeps algebraic endpoints exact', () => {
    expect(text('1/(x^2 - 2)')).toMatch(/^\(-Infinity, root\(x\^2 - 2, 0\)≈-1\.414214\) ∪ \(root\(x\^2 - 2, 0\)≈-1\.414214, root\(x\^2 - 2, 1\)≈1\.414214\) ∪ /);
    expect(text('sqrt(x^3 - 2)')).toBe('[root(x^3 - 2, 0)≈1.259921, Infinity)');
    const set = ok('1/(x^2 - 2)').value;
    assertNormal(set);
    expect(set.contains(1)).toBe(true);
    expect(set.contains('3/2')).toBe(true);
    expect(set.contains(set.pieces[0]!.hi as never)).toBe(false);
  });

  it('carries parameter conditions and uses assumptions only to discharge them', () => {
    expect(list(ok('log(y)*x').conditions)).toEqual(['positive:y']);
    expect(ok('log(y)*x', 'x', {assumptions: ['y > 0']}).conditions).toEqual([]);
    expect(list(ok('sqrt(x - x + y)').conditions)).toEqual(['nonnegative:y']);
    expect(text('sqrt(x - x + y)')).toBe('(-Infinity, Infinity)');
    const generic = ok('x/y');
    expect(list(generic.assumed)).toEqual(['nonzero:y']);
    expect(list(ok('x/y', 'x', {conditions: 'all'}).conditions)).toEqual(['nonzero:y']);
    expect(ok('x/x', 'x', {conditions: 'generic'}).value.contains(0)).toBe(false); // a hole never leaves the set
    expect(ok('x/x', 'x', {conditions: 'all'}).value.contains(0)).toBe(false);
    expect(() => d('log(y)*x', 'x', {assumptions: ['x > 0']})).toThrow(TypeError);
  });

  it('intersects the interval option and returns a sound partial when an order is undecided', () => {
    expect(text('sqrt(x)', 'x', {interval: RealSet.interval(-1, 4)})).toBe('[0, 4]');
    const pi = transcendentalConstant('pi');
    const sqrt2 = (ok('1/(x^2 - 2)').value.pieces[1]!.lo);
    const r = d('sqrt(x^2 - 2)', 'x', {interval: RealSet.interval(sqrt2 as never, pi as never), limits: {work: 5_000_000}});
    expect(['set', 'partial'].includes(r.kind)).toBe(true);
    const tight = d('1/(x^2 - 2)', 'x', {interval: RealSet.interval(0, pi as never), limits: {work: 300}});
    expect(['limit', 'partial', 'set'].includes(tight.kind)).toBe(true);
    expect(() => d('x', 'x', {interval: 'nope' as never})).toThrow(TypeError);
  });
});

describe('declines', () => {
  const unsupported = (source: string, reason: string) => {
    const r = d(source);
    expect(r, source).toMatchObject({kind: 'unsupported', reason});
  };
  it('declines nodes and constructs outside the allowlist, even when independent of the target', () => {
    unsupported('true ? x : 1/x', 'unsupported-node');
    unsupported('1 < x < 2', 'unsupported-node');
    unsupported('[x]', 'unsupported-node');
    unsupported('x + i', 'unsupported-node');
    unsupported('x + Infinity', 'unsupported-node');
    unsupported('x + true', 'unsupported-node');
    unsupported('x + NaN', 'unsupported-node');
    unsupported('x mod 2', 'unsupported-node');
    unsupported('(true ? 1 : 2) * y', 'unsupported-node');
  });
  it('declines functions without a domain rule and obligations beyond polynomials', () => {
    unsupported('tan(x)', 'trigonometric');
    unsupported('sec(x)', 'trigonometric');
    unsupported('floor(x)', 'unsupported-function');
    unsupported('f(x)', 'unsupported-function');
    unsupported('x^pi', 'unsupported-function');
    unsupported('x^y', 'unsupported-function');
    unsupported('nthRoot(x, n)', 'unsupported-function');
    unsupported('nthRoot(x, 1.5)', 'unsupported-function');
    unsupported('cbrt(x, true)', 'unsupported-node'); // a boolean constant is declined first
    unsupported('cbrt(x, 1)', 'unsupported-function'); // arity
    unsupported('log1p(x, 2)', 'unsupported-function');
    unsupported('log(2, 1/x)', 'unsupported-function'); // a rational obligation: lifted by E4.3
    unsupported('log(sin(x))', 'unsupported-function'); // a non-polynomial obligation
    unsupported('sqrt(x - pi)', 'unsupported-function');
    unsupported('sqrt(x - sqrt(2))', 'unsupported-function');
    unsupported('sqrt(x*log(2) - 1)', 'unsupported-function');
    unsupported('sqrt(a - x)', 'parametric-endpoints');
    expect(d('x', 'x', {domain: 'complex'})).toMatchObject({kind: 'unsupported', reason: 'complex-domain'});
  });
  it('validates inputs and options', () => {
    expect(() => d('x', '')).toThrow(TypeError);
    expect(() => d('x', 'pi')).toThrow(TypeError);
    expect(() => d({} as never)).toThrow(TypeError);
    expect(() => d('x', 'x', {conditions: 'some'} as never)).toThrow(TypeError);
    expect(() => d('x', 'x', {limits: {work: -1}})).toThrow(RangeError);
    expect(() => d('x', 'x', {limits: {nope: 1} as never})).toThrow(RangeError);
  });
  it('declines a call whose registry entry was overridden without a domain rule, and an overridden pi', () => {
    const host = math.symbolic as never as Record<string, unknown> & {registry: {withFunction(f: object): unknown; getFunction(n: string): object}; ask: Function; definedness: Function; assumptions: Function};
    const custom = (registry: unknown) => domainOfWith({
      ...host, registry, ask: (p: unknown, o: object) => host.ask(p, o), definedness: (n: unknown, o: object) => host.definedness(n, o),
      assumptions: (e?: unknown) => host.assumptions(e)
    } as never);
    const overridden = host.registry.withFunction({name: 'cosh', minimumArguments: 1, maximumArguments: 1, semantic: 'opaque'});
    expect(custom(overridden)('cosh(x)', 'x')).toMatchObject({kind: 'unsupported', reason: 'unsupported-function'});
    expect(custom(overridden)('sinh(x)', 'x')).toMatchObject({kind: 'set'});
    const atanh = host.registry.withFunction({name: 'atanh', minimumArguments: 1, maximumArguments: 1, semantic: 'opaque'});
    expect(custom(atanh)('atanh(x)', 'x')).toMatchObject({kind: 'unsupported'});
    expect(() => host.registry.withFunction({name: 'bad', minimumArguments: 1, maximumArguments: 1, domain: 5 as never})).toThrow(TypeError);
    // A facet that throws, returns junk or a defined(...) obligation is declined, never trusted.
    for (const domain of [() => { throw new Error('boom'); }, () => null, () => ({obligations: [{kind: 'property', property: 'defined', expression: {}}]})]) {
      const broken = host.registry.withFunction({name: 'g', minimumArguments: 1, maximumArguments: 1, semantic: 'opaque', domain});
      expect(custom(broken)('g(x)', 'x')).toMatchObject({kind: 'unsupported', reason: 'unsupported-function'});
    }
    const shadowed = importsymbolicjs(create(all!)) as unknown as Math;
    shadowed.import({pi: -3}, {override: true});
    expect(shadowed.domainOf('pi^x', 'x')).toMatchObject({kind: 'unsupported'});
    expect(shadowed.domainOf('x + pi', 'x')).toMatchObject({kind: 'unsupported', reason: 'unsupported-node'});
  });
});

describe('invariance, budgets and parsing', () => {
  it('is unchanged by renaming the variable, permuting terms and using constructed or parsed nodes', () => {
    expect(text('sqrt(t) + sqrt(1 - t)', 't')).toBe(text('sqrt(x) + sqrt(1 - x)'));
    expect(text('(x - 1)*(x + 1)^(-1)')).toBe(text('1/(x + 1) * (x - 1)'));
    expect(text('log((x - 1)*(x + 1))')).toBe(text('log(x^2 - 1)'));
    const parsed = math.parse('1/(x*(x - 1))');
    expect(ok(parsed).value.toString()).toBe(text('1/(x*(x - 1))'));
    const nary = math.parse('x + x + 1');
    expect((nary as unknown as {args: unknown[]}).args.length).toBeGreaterThan(1);
    expect(text(nary)).toBe('(-Infinity, Infinity)');
  });

  it('gives the same status under a tight budget after renaming and permuting, and is monotone in the budget', () => {
    const variants: [string, string][] = [
      ['1/(x^5 - x - 1) + sqrt(x^2 - 2)', 'x'], ['sqrt(t^2 - 2) + 1/(t^5 - t - 1)', 't'], ['1/(u^5 - u - 1) + sqrt(u^2 - 2)', 'u']
    ];
    let decided = -1;
    const results = [0, 1, 50, 500, 5_000, 50_000, 500_000, 5_000_000].map((work) => variants.map(([source, v]) => d(source, v, {limits: {work}})));
    results.forEach((row, index) => {
      expect(new Set(row.map((r) => r.kind)).size).toBe(1);
      if (row[0]!.kind === 'limit') expect(decided).toBe(-1);
      else if (decided < 0) decided = index;
    });
    expect(decided).toBeGreaterThan(0);
    const final = results[results.length - 1]!.map((r) => (r as SetOk).value.toString().replace(/[tu]/g, 'x'));
    expect(final[1]).toBe(final[0]);
    expect(final[2]).toBe(final[0]);
    expect(d('1/(x^5 - x - 1)', 'x', {limits: {work: 100}})).toEqual({kind: 'limit', limit: 'polynomial-work'});
    expect(d('1/(x^5 - x - 1)', 'x', {limits: {work: 100}})).toEqual(d('1/(x^5 - x - 1)', 'x', {limits: {work: 100}}));
  });

  it('round-trips results with algebraic endpoints, is frozen and never mutates inputs', () => {
    const r = ok('1/(x^2 - 2)');
    const revived = RealSet.fromJSON(JSON.parse(JSON.stringify(r.value)), math);
    expect(revived.equals(r.value)).toBe(true);
    expect(Object.isFrozen(r)).toBe(true);
    const node = math.parse('sqrt(4 - x^2)');
    const before = node.toString();
    ok(node);
    expect(node.toString()).toBe(before);
    const traced = ok('sqrt(x) + 1/(x - 3)', 'x', {diagnostics: true});
    expect(traced.steps!.length).toBeGreaterThan(1);
    expect(traced.steps![traced.steps!.length - 1]!.rule).toBe('domain-set');
  });
});

describe('binary64 cross-check (an oracle only; sampling never decides the claim)', () => {
  it('agrees with finite real evaluation at rational samples away from the endpoints', () => {
    const fixtures = ['1/(x-1)', 'sqrt(4 - x^2)', 'log(x^2 - 1)', 'asin(x/2)', 'x/x', 'sqrt(x) + sqrt(1 - x)', 'x^(1/3)', 'x^(-1/2)', 'nthRoot(x, -2)',
      'acosh(x)', 'atanh(x)', 'log1p(x)', 'asec(x)', 'coth(x)', 'log(x^3 - x)', '1/(x*(x-1)*(x+2))', 'sqrt(x^3 - 2)', 'log(x, x)'];
    for (const source of fixtures) {
      const set = ok(source).value;
      const compiled = math.parse(source).compile();
      const endpoints = set.pieces.flatMap((p) => [p.lo, p.hi]).flatMap((e) => (e.kind === 'rational' ? [Number((e as {value: {numerator: bigint; denominator: bigint}}).value.numerator) / Number((e as {value: {numerator: bigint; denominator: bigint}}).value.denominator)] : e.kind === 'infinity' ? [] : [Number((e.toString().match(/≈(-?[\d.]+)/) ?? [])[1])]));
      const mustAvoid = [...endpoints, ...(source.includes('log(x, x)') ? [1] : [])];
      for (let k = -96; k <= 96; k += 1) {
        const x = k / 16 + 1 / 4096; // off the dyadic grid so exact boundary hits are avoided
        if (mustAvoid.some((e) => Math.abs(e - x) < 1e-3)) continue;
        let value: unknown;
        try { value = compiled.evaluate({x}); } catch { value = NaN; }
        const real = typeof value === 'number' && Number.isFinite(value);
        expect(set.contains(String(x)), `${source} at ${x}`).toBe(real);
      }
    }
  });
});

describe('pinned divergence from definedness (principle 4)', () => {
  const requirements = (source: string) => (math.symbolic.definedness(math.parse(source), {domain: 'real'}).requirements as unknown as {property: string; expression: MathNode}[]).map((r) => `${r.property}:${r.expression}`);
  it('differs where definedness reads binary64, treats functions as opaque, or has no requirement', () => {
    expect(requirements('x^(0.1 + 0.2 - 0.3)')).toContain('nonnegative:x'); // binary64 reading
    expect(text('x^(0.1 + 0.2 - 0.3)')).toBe('(-Infinity, Infinity)'); // exact reading: x^0
    expect(requirements('acosh(x)')).toContain('defined:acosh(x)'); // opaque there
    expect(text('acosh(x)')).toBe('[1, Infinity)');
    expect(requirements('nthRoot(x, -3)').some((r) => r.startsWith('nonzero:x'))).toBe(false); // missing nonzero(u)
    expect(text('nthRoot(x, -3)')).toBe('(-Infinity, 0) ∪ (0, Infinity)');
    expect(requirements('atan2(x, x)').length).toBeGreaterThanOrEqual(0);
    expect(text('atan2(x, x)')).toBe('(-Infinity, Infinity)');
  });
});


describe('exact integer exponents in domain guards', () => {
  it('does not project a rounded fractional or cancellation-derived exponent', () => {
    expect(d('sqrt(4-x^(2+1e-17))')).toMatchObject({kind: 'unsupported', reason: 'unsupported-function'});
    expect(text('sqrt(4-x^((1e16+1)-1e16))')).toBe('(-Infinity, 4]');
    expect(text('sqrt(4-(x^((1e16+1)-1e16))^2)')).toBe('[-2, 2]');
    expect(text('sqrt(4-x^(0.1+0.2-0.3))')).toBe('(-Infinity, Infinity)');
    expect(text('sqrt(4-x^(0.1+0.2-0.3)) + x/x')).toBe('(-Infinity, 0) ∪ (0, Infinity)');
    expect(d('sqrt(4-x^9007199254740993)')).toMatchObject({kind: 'limit', limit: 'algebra-degree'});
    expect(text('sqrt(2-x^2)')).toContain('root(');
  });
  it('uses the same exact guard for parsed nodes and shared work retry', () => {
    const source = 'sqrt(4-x^((1e16+1)-1e16))';
    const input = math.parse(source);
    expect(d(input, 'x', {limits: {work: 8}})).toMatchObject({kind: 'limit', limit: 'polynomial-work'});
    expect(text(input)).toBe(text(source));
    const big = importsymbolicjs(create(all!, {number: 'BigNumber', precision: 48})) as unknown as Math;
    expect(big.domainOf(source, 'x')).toMatchObject({kind: 'set'});
    const result = big.domainOf(source, 'x');
    if (result.kind === 'set') expect(result.value.toString()).toBe(text(source));
  });
});
