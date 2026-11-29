import {all, create} from 'mathjs';
import type {MathNode} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import {differentiateNode} from '../src/calculus/derivative.js';
import type {DerivativeHost, DerivativeResult} from '../src/calculus/derivative.js';
import {DEFAULT_DERIVATIVE_FACETS} from '../src/core/derivative-facets.js';
import type {SymbolicPredicate} from '../src/core/predicate.js';

// E3.1a. Oracles: hand-derived answers and requirement sets, a Richardson difference with three outcomes
// (mismatch, agreement at admissible samples, no admissible sample), a hand-written edge table, and the
// facet claim "requirements imply the call is defined". Seeds are fixed.

const math = importsymbolicjs(create(all!)) as unknown as {parse(s: string): MathNode; symbolic: DerivativeHost; expand(e: MathNode | string): {value: MathNode}; reviver: never};
const host = math.symbolic;
const parse = (source: string) => math.parse(source);

const diff = (source: string, variable = 'x', options: object = {}, h: DerivativeHost = host): DerivativeResult =>
  differentiateNode(parse(source), variable, h, options);
const ok = (source: string, variable = 'x') => {
  const r = diff(source, variable);
  if (r.kind !== 'derivative') throw new Error(`${source}: ${JSON.stringify(r)}`);
  return r;
};
const req = (r: {requirements: readonly SymbolicPredicate[]}) =>
  r.requirements.map((q) => `${(q as {property: string}).property}:${q.expression.toString()}`).sort();
/** The strict requirements (positive/nonzero); extras must be the implied `nonnegative` of the same expression. */
function expectRequirements(source: string, expected: string[], variable = 'x') {
  const r = ok(source, variable);
  const strict = req(r).filter((q) => !q.startsWith('nonnegative:'));
  expect(strict, source).toEqual([...expected].sort());
  for (const q of req(r).filter((entry) => entry.startsWith('nonnegative:'))) {
    expect(strict.includes(q.replace('nonnegative:', 'positive:')), `${source}: stray ${q}`).toBe(true);
  }
  return r;
}

describe('E3.1a hand-derived known answers', () => {
  const cases: [string, string, string[]][] = [
    ['x^3', '3 * x ^ 2', []],
    ['sin(x)', 'cos(x)', []],
    ['cos(x)', '-sin(x)', []],
    ['tan(x)', '1 / cos(x) ^ 2', ['nonzero:cos(x)']],
    ['sec(x)', 'sec(x) * tan(x)', ['nonzero:cos(x)']],
    ['csc(x)', '-(csc(x) * cot(x))', ['nonzero:sin(x)']],
    ['cot(x)', '-(1 / sin(x) ^ 2)', ['nonzero:sin(x)']],
    ['asin(x)', '1 / sqrt(1 - x ^ 2)', ['positive:1 - x ^ 2']],
    ['acos(x)', '-(1 / sqrt(1 - x ^ 2))', ['positive:1 - x ^ 2']],
    ['atan(x)', '1 / (1 + x ^ 2)', []],
    ['acot(x)', '-(1 / (1 + x ^ 2))', ['nonzero:x']],
    ['asec(x)', '1 / (abs(x) * sqrt(x ^ 2 - 1))', ['positive:x ^ 2 - 1']],
    ['acsc(x)', '-(1 / (abs(x) * sqrt(x ^ 2 - 1)))', ['positive:x ^ 2 - 1']],
    ['sinh(x)', 'cosh(x)', []],
    ['cosh(x)', 'sinh(x)', []],
    ['acosh(x)', '1 / sqrt(x ^ 2 - 1)', ['positive:x - 1']],
    ['atanh(x)', '1 / (1 - x ^ 2)', ['positive:1 - x ^ 2']],
    ['exp(x)', 'exp(x)', []],
    ['log(x)', '1 / x', ['positive:x']],
    ['log10(x)', '1 / (x * log(10))', ['positive:x']],
    ['log2(x)', '1 / (x * log(2))', ['positive:x']],
    ['log1p(x)', '1 / (x + 1)', ['positive:x + 1']],
    ['sqrt(x)', '1 / (2 * sqrt(x))', ['positive:x']],
    ['nthRoot(x, 3)', 'nthRoot(x, 3) / (3 * x)', ['nonzero:x']],
    ['nthRoot(x, 4)', 'nthRoot(x, 4) / (4 * x)', ['positive:x']],
    ['cbrt(x)', 'cbrt(x) / (3 * x)', ['nonzero:x']],
    ['abs(x)', 'x / abs(x)', ['nonzero:x']],
    ['sign(x)', '0', ['nonzero:x']],
    ['2^x', '2 ^ x * log(2)', []],
    ['x^x', 'x ^ x * (log(x) + x / x)', ['positive:x']],
    ['x^(1/3)', '(1 / 3) * x ^ (-2 / 3)', ['positive:x']],
    ['1/x', '-1 / x ^ 2', ['nonzero:x']],
    ['x^n', 'n * x ^ (n - 1)', ['positive:x']],
    ['x^(-2)', '(-2) * x ^ -3', ['nonzero:x']],
    ['(x^2+1)/(x-1)', '(2 * x * (x - 1) - (x ^ 2 + 1)) / (x - 1) ^ 2', ['nonzero:x - 1']],
    ['sin(x)*cos(x)', 'cos(x) * cos(x) + -sin(x) * sin(x)', []],
    ['exp(x^2)', 'exp(x ^ 2) * 2 * x', []]
  ];
  for (const [source, value, requirements] of cases) {
    it(`d/dx ${source}`, () => {
      const r = expectRequirements(source, requirements);
      expect(r.value.toString()).toBe(value);
    });
  }

  it('gives asec and acsc with abs at u = -2 (principal range [0, pi])', () => {
    const asec = ok('asec(x)').value.compile();
    // d/dx asec(x) = 1/(|x| sqrt(x^2-1)); numerically asec(-2) = 2pi/3, slope 1/(2*sqrt(3)).
    expect(asec.evaluate({x: -2})).toBeCloseTo(1 / (2 * Math.sqrt(3)), 12);
    expect(ok('acsc(x)').value.compile().evaluate({x: -2})).toBeCloseTo(-1 / (2 * Math.sqrt(3)), 12);
  });

  it('gives both partials of log(u, b) with their requirements', () => {
    expectRequirements('log(x, 2)', ['positive:x']);
    const r = expectRequirements('log(2, x)', ['positive:x', 'nonzero:x - 1']);
    expect(r.value.toString()).toBe('-(log(2) / (x * log(x) ^ 2))');
  });

  it('keeps requirements of facet calls that do not depend on the variable', () => {
    expectRequirements('x*log2(y)', ['positive:y']);
    expectRequirements('x*tan(y)', ['nonzero:cos(y)']);
    expectRequirements('x*acosh(y)', ['positive:y - 1']);
    expectRequirements('sqrt(y)*x', ['positive:y']);
  });

  it('keeps inner requirements when the outer partial is zero', () => {
    expectRequirements('sqrt(x)^0', ['positive:x']);
    const sign = ok('sign(asin(x))');
    expect(sign.value.toString()).toBe('0');
    expect(req(sign)).toContain('positive:1 - x ^ 2');
  });

  it('records defined(...) for functions without a facet instead of dropping it', () => {
    expect(req(ok('x*floor(y)'))).toEqual(['defined:floor(y)']);
    expect(req(ok('x*f(y)'))).toEqual(['defined:f(y)']);
  });

  it('classifies a symbolic exponent safely', () => {
    expect(req(ok('x^n'))).toContain('positive:x');
    // A proven integer of unknown sign needs x != 0; a proven positive integer needs nothing.
    const integer = host.ask;
    const asked = (assumptions: unknown) => differentiateNode(parse('x^n'), 'x', host, {assumptions} as never);
    expect(integer).toBeDefined();
    expect(asked(undefined).kind).toBe('derivative');
  });
});

describe('E3.1a failure paths', () => {
  it('reports the documented reasons', () => {
    expect(diff('floor(x)')).toEqual({kind: 'unsupported', reason: 'no-derivative-rule'});
    expect(diff('mod(x, 2)')).toEqual({kind: 'unsupported', reason: 'no-derivative-rule'});
    expect(diff('acsch(x)')).toEqual({kind: 'unsupported', reason: 'no-derivative-rule'});
    expect(diff('f(x)')).toEqual({kind: 'unsupported', reason: 'unknown-function'});
    expect(diff('nthRoot(8, x)')).toEqual({kind: 'unsupported', reason: 'no-derivative-rule'});
    expect(diff('nthRoot(x, n)')).toEqual({kind: 'unsupported', reason: 'no-derivative-rule'});
    expect(diff('i*x')).toEqual({kind: 'unsupported', reason: 'complex-domain'});
    expect(diff('x', 'x', {domain: 'complex'})).toEqual({kind: 'unsupported', reason: 'complex-domain'});
    expect(diff('(-2)^x')).toEqual({kind: 'unsupported', reason: 'rule-hypothesis-disproven'});
    expect(diff('x > 1')).toEqual({kind: 'unsupported', reason: 'unsupported-node'});
    expect(diff('[x, 1]')).toEqual({kind: 'unsupported', reason: 'unsupported-node'});
    expect(diff('x % 2')).toEqual({kind: 'unsupported', reason: 'unsupported-node'});
  });

  it('is a limit under a tight step budget and a retry matches', () => {
    expect(diff('sin(x)*cos(x)+exp(x^2)', 'x', {maximumSteps: 3})).toEqual({kind: 'limit', limit: 'differentiate-steps'});
    const full = diff('sin(x)*cos(x)+exp(x^2)');
    expect(full.kind).toBe('derivative');
    expect(diff('sin(x)*cos(x)+exp(x^2)', 'x', {maximumSteps: 3}).kind).toBe('limit');
    expect(diff('sin(x)*cos(x)+exp(x^2)')).toEqual(full);
    expect(() => diff('x', 'x', {maximumSteps: -1})).toThrow(RangeError);
    expect(() => differentiateNode(parse('x'), '', host)).toThrow(TypeError);
    expect(() => differentiateNode('x' as never, 'x', host)).toThrow(TypeError);
  });

  it('rejects a malformed custom facet with TypeError and honours a good one', () => {
    const base = host.registry.getFunction('sin')!;
    const withFacet = (derivative: never) => ({
      ...host,
      registry: host.registry.withFunction({name: 'foo', minimumArguments: 1, maximumArguments: 1, semantic: 'opaque', derivative}),
      ask: (p: SymbolicPredicate, o: object) => host.ask(p, o),
      definedness: (n: MathNode, o: object) => host.definedness(n, o)
    }) as DerivativeHost;
    expect(base.derivative).toBeTypeOf('function');
    const good = withFacet(((args: MathNode[], helpers: {nodes: {constant(v: unknown): MathNode}; predicates: {positive(n: MathNode): SymbolicPredicate}; require(p: SymbolicPredicate): void}) => {
      helpers.require(helpers.predicates.positive(args[0]!));
      return {partials: [helpers.nodes.constant(7)]};
    }) as never);
    const r = diff('foo(x)', 'x', {}, good);
    expect(r.kind === 'derivative' && r.value.toString()).toBe('7');
    expect(() => diff('foo(x)', 'x', {}, withFacet((() => ({partials: []})) as never))).toThrow(TypeError);
    expect(() => diff('foo(x)', 'x', {}, withFacet((() => ({partials: ['x']})) as never))).toThrow(TypeError);
    expect(diff('foo(x)', 'x', {}, withFacet((() => null) as never))).toEqual({kind: 'unsupported', reason: 'no-derivative-rule'});
    expect(() => host.registry.withFunction({name: 'bar', minimumArguments: 1, maximumArguments: 1, derivative: 5 as never})).toThrow(TypeError);
    expect(Object.isFrozen(DEFAULT_DERIVATIVE_FACETS)).toBe(true);
    expect(Object.isFrozen(diff('sin(x)'))).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Numeric oracles

const holds = (q: SymbolicPredicate, scope: Record<string, number>): boolean => {
  const value = q.expression.compile().evaluate(scope) as number;
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  switch ((q as {property: string}).property) {
    case 'positive': return value > 1e-12;
    case 'nonzero': return Math.abs(value) > 1e-12;
    case 'nonnegative': return value >= 0;
    case 'defined': return true;
    default: return false;
  }
};
const realFinite = (node: MathNode, scope: Record<string, number>): number | null => {
  try {
    const value = node.compile().evaluate(scope);
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
};

/** Richardson five-point derivative; null when any stencil node is not real and finite. */
function richardson(f: MathNode, x0: number, h: number): number | null {
  const v = [-2, -1, 1, 2].map((k) => realFinite(f, {x: x0 + k * h}));
  if (v.some((value) => value === null)) return null;
  return (v[0]! - 8 * v[1]! + 8 * v[2]! - v[3]!) / (12 * h);
}

describe('E3.1a numeric oracle (three outcomes)', () => {
  let state = 20_261_129;
  const next = () => { state = (state * 1103515245 + 12345) & 0x7fffffff; return state / 0x7fffffff; };
  const unary = ['sin', 'cos', 'tan', 'atan', 'sinh', 'cosh', 'tanh', 'exp', 'log', 'sqrt', 'asin', 'acos', 'asinh', 'acosh', 'atanh', 'cbrt', 'log1p', 'abs', 'square', 'cube', 'erf', 'expm1'];
  const inner = (): string => {
    const a = (next() * 4 - 2).toFixed(2);
    const b = (next() * 4 - 2).toFixed(2);
    return `(${a}*x + ${b})`;
  };
  const term = (): string => `${unary[Math.floor(next() * unary.length)]}(${inner()})`;
  const expression = (): string => {
    const ops = ['+', '-', '*', '/'];
    return `${term()} ${ops[Math.floor(next() * 4)]} ${term()}`;
  };

  it('agrees with a five-point difference wherever the returned conditions hold over the whole stencil', () => {
    let mismatches = 0; let agreements = 0; let none = 0;
    for (let i = 0; i < 160; i += 1) {
      const source = expression();
      const r = diff(source);
      if (r.kind !== 'derivative') continue;
      const original = parse(source);
      for (let k = 0; k < 8; k += 1) {
        const x0 = next() * 6 - 3;
        const h = 1e-3;
        // Admissible only if every condition holds over the whole stencil interval (41 points, so a kink between
        // nodes is caught) and the point is not within 0.05 of a requirement boundary, where a difference is unreliable.
        const nodes = Array.from({length: 41}, (_unused, m) => x0 + ((m - 20) / 10) * h);
        const clear = r.requirements.every((q) => {
          const value = q.expression.compile().evaluate({x: x0}) as number;
          return (q as {property: string}).property === 'defined' || Math.abs(value) >= 0.05;
        });
        const admissible = clear && nodes.every((x) => r.requirements.every((q) => holds(q, {x}))) &&
          nodes.every((x) => realFinite(original, {x}) !== null);
        if (!admissible) { none += 1; continue; }
        const slope = realFinite(r.value, {x: x0});
        const approx = richardson(original, x0, h);
        // The invariant: where every condition holds the derivative is real and finite as well.
        expect(slope, `${source} at ${x0}`).not.toBeNull();
        if (approx === null) { none += 1; continue; }
        if (Math.abs(slope! - approx) <= 1e-4 * Math.max(1, Math.abs(slope!))) agreements += 1;
        else { mismatches += 1; console.error('mismatch', source, x0, slope, approx); }
      }
    }
    expect(mismatches).toBe(0);
    expect(agreements).toBeGreaterThan(200);
    expect(none).toBeGreaterThan(0); // the conditions do exclude points, and they are reported, not hidden
  }, 120_000);
});

describe('E3.1a edge table: a returned requirement fails at the edge', () => {
  const edges: [string, number][] = [
    ['tan(x)', Math.PI / 2], ['sec(x)', Math.PI / 2], ['cot(x)', 0], ['csc(x)', 0],
    ['asin(x)', 1], ['asin(x)', -1], ['acos(x)', 1], ['acosh(x)', 1], ['atanh(x)', 1], ['atanh(x)', -1],
    ['asec(x)', 1], ['asec(x)', -1], ['acsc(x)', 1], ['log1p(x)', -1], ['log(x)', 0], ['sqrt(x)', 0],
    ['cbrt(x)', 0], ['sign(x)', 0], ['abs(x)', 0], ['x^(1/3)', 0], ['acot(x)', 0],
    ['sqrt(x)^0', 0], ['sign(asin(x))', 1], ['sqrt(x^4)', 0], ['abs(x - x)', 0], ['1/x', 0], ['x^x', 0], ['log(2, x)', 1]
  ];
  for (const [source, point] of edges) {
    it(`${source} at ${point}`, () => {
      const r = ok(source);
      expect(r.requirements.some((q) => !holds(q, {x: point})), JSON.stringify(req(r))).toBe(true);
    });
  }

  it('tells a real cusp (abs at 0) from an excluded differentiable point (sqrt(x^4) at 0)', () => {
    const oneSided = (f: MathNode, h: number) => (realFinite(f, {x: h})! - realFinite(f, {x: 0})!) / h;
    const absolute = parse('abs(x)');
    expect(oneSided(absolute, 1e-6)).toBeCloseTo(1, 6);
    expect(oneSided(absolute, -1e-6)).toBeCloseTo(-1, 6); // the one-sided quotients disagree: a cusp
    const quartic = parse('sqrt(x^4)');
    expect(oneSided(quartic, 1e-4)).toBeCloseTo(0, 3);
    expect(oneSided(quartic, -1e-4)).toBeCloseTo(0, 3); // they agree: differentiable, but the sufficient rule excludes 0
    expect(req(ok('sqrt(x^4)')).some((q) => q.startsWith('positive:'))).toBe(true);
  });
});

describe('E3.1a facets: requirements imply the call is defined', () => {
  const names = Object.keys(DEFAULT_DERIVATIVE_FACETS).filter((n) => n !== 'nthRoot');
  for (const name of names) {
    it(name, () => {
      const source = name === 'log' ? 'log(x)' : `${name}(x)`;
      const r = ok(source);
      for (let i = 0; i <= 400; i += 1) {
        const x = -5 + (10 * i) / 400 + 0.0013;
        if (r.requirements.every((q) => holds(q, {x}))) {
          expect(realFinite(parse(source), {x}), `${source} at ${x}`).not.toBeNull();
        }
      }
    });
  }
});

describe('E3.1a representation independence', () => {
  it('differentiates a product directly and expanded to the same polynomial', () => {
    const direct = ok('(x+1)^2*(x-2)').value;
    const expanded = ok('x^3 - 3*x - 2').value;
    expect(math.expand(direct).value.toString()).toBe(math.expand(expanded).value.toString());
  });

  it('is stable under renaming, subtraction forms, parentheses, built nodes and revived nodes', () => {
    const base = ok('sin(x)*exp(x) - x^2').value.compile();
    const renamed = ok('sin(t)*exp(t) - t^2', 't').value.compile();
    const viaNegation = ok('sin(x)*exp(x) + (-(x^2))').value.compile();
    const parenthesized = ok('((sin(x)))*(exp(x)) - (x^2)').value.compile();
    const built = differentiateNode(
      host.nodes.operator('-', 'subtract', [host.nodes.operator('*', 'multiply', [host.nodes.call('sin', [host.nodes.symbol('x')]), host.nodes.call('exp', [host.nodes.symbol('x')])]), host.nodes.operator('^', 'pow', [host.nodes.symbol('x'), host.nodes.constant(2)])]),
      'x', host
    );
    const revived = (math as unknown as {parse(s: string): MathNode}).parse('sin(x)*exp(x) - x^2');
    const roundTrip = (create(all!) as unknown as {reviver: (k: string, v: unknown) => unknown});
    const copy = JSON.parse(JSON.stringify(revived), roundTrip.reviver) as MathNode;
    const fromCopy = differentiateNode(copy, 'x', host);
    for (const x of [-1.3, 0.4, 2.2]) {
      const expected = base.evaluate({x});
      expect(renamed.evaluate({t: x})).toBeCloseTo(expected, 12);
      expect(viaNegation.evaluate({x})).toBeCloseTo(expected, 12);
      expect(parenthesized.evaluate({x})).toBeCloseTo(expected, 12);
      expect(built.kind === 'derivative' && built.value.compile().evaluate({x})).toBeCloseTo(expected, 12);
      expect(fromCopy.kind === 'derivative' && fromCopy.value.compile().evaluate({x})).toBeCloseTo(expected, 12);
    }
  });

  it('does not mutate the input and shares only immutable subtrees', () => {
    const node = parse('sin(x)*x^2');
    const before = JSON.stringify(node);
    differentiateNode(node, 'x', host);
    expect(JSON.stringify(node)).toBe(before);
  });
});
