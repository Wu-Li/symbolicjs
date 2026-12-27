// Real odd roots (Wu-Li/spoke#1203): on a predictable instance x^(p/q) with an
// odd q is sgn(x)^p * |x|^(p/q), in every operation.
import {readFileSync} from 'node:fs';
import {all, create} from 'mathjs';
import type {ConfigOptions} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import {evenPowerResults} from './support/even-power-cases.js';

const instance = (config: ConfigOptions = {predictable: true}) =>
  importsymbolicjs(create(all!, config)) as unknown as Record<string, any>;
const math = instance();

const at = (node: any, scope: Record<string, number> = {}): number => Number(node.compile().evaluate(scope));

/** The set of a real-set result, asked at a number. */
function contains(result: any, point: number): boolean {
  expect(result.kind).toBe('set');
  const end = (bound: any) => bound.kind === 'infinity' ? bound.sign * Infinity :
    Number(bound.numerator) / Number(bound.denominator);
  return JSON.parse(JSON.stringify(result.value)).pieces.some((piece: any) =>
    (point > end(piece.lo) || piece.loClosed && point === end(piece.lo)) &&
    (point < end(piece.hi) || piece.hiClosed && point === end(piece.hi)));
}

const points = [-9, -8, -2, -1, -0.5, 0, 0.5, 1, 2, 8, 9];

describe('equations with a real odd root', () => {
  it.each([
    ['x^(1/3) =:= -2', [-8]], ['2*x^(1/3) =:= -4', [-8]], ['(x^(1/3))^2 =:= 4', [-8, 8]],
    ['x^(2/3) =:= 4', [-8, 8]], ['x^(-1/3) =:= 2', [0.125]], ['x^(-1/3) =:= -2', [-0.125]],
    ['nthRoot(x, 3) =:= -2', [-8]], ['cbrt(x) =:= -2', [-8]], ['x^0.2 =:= -2', [-32]],
    ['2*x^(1/3) =:= 4', [8]], ['x^(1/2) =:= 3', [9]], ['x^3 =:= -8', [-2]], ['nthRoot(x, 5) =:= -2', [-32]],
    ['x^(1/5) =:= -2', [-32]]
  ])('%s', (equation, expected) => {
    const result = math.solveEquation(equation, 'x');
    expect(result.kind).toBe('finite');
    expect(result.solutions.map((entry: any) => at(entry.value)).sort((a: number, b: number) => a - b)).toEqual(expected);
  });

  it.each([['300', 1], ['-300', -1], ['0.001', 1]])('solves x^0.504 =:= %s without leaving binary64', (o, sign) => {
    const result = math.solveEquation(`x^0.504 =:= ${o}`, 'x');
    expect(result.kind).toBe('finite');
    const [value] = result.solutions.map((entry: any) => at(entry.value));
    expect(value / (sign * Math.abs(Number(o)) ** (125 / 63))).toBeCloseTo(1, 9);
  });

  it.each([['nthRoot(x, 101) =:= 1.2345', 1.2345 ** 101], ['nthRoot(x, 101) =:= 0.0123', 0.0123 ** 101],
    ['x^(2/101) =:= 1.52399025', 1.2345 ** 101]])('keeps the root of %s', (equation, root) => {
    const result = math.solveEquation(equation, 'x');
    expect(result.kind).toBe('finite');
    const values = result.solutions.map((entry: any) => at(entry.value));
    for (const value of values) expect(Math.abs(value) / root).toBeCloseTo(1, 9);
  });

  it.each(['nthRoot(x, 101) =:= 0.00063', 'x^(-1/101) =:= 0.0008'])('leaves %s unsupported', (equation) => {
    expect(math.solveEquation(equation, 'x').kind).toBe('unsupported');
  });

  it('does not reject a root whose cube overflows', () => {
    for (const config of [{}, {predictable: true}]) {
      expect(instance(config).solveEquation('nthRoot(x, 3) =:= -1e110', 'x').kind).not.toBe('contradiction');
    }
  });

  it('evaluates a power of a negative number', () => {
    const [solution] = math.solveEquation('y =:= (-8)^(2/3)', 'y').solutions;
    expect(at(solution.value)).toBeCloseTo(4, 12);
  });

  it.each(['1/3', '0.3333333333333333'])('keeps a value found with a known exponent %s', (a) => {
    const [solution] = math.solveEquation('y =:= x^a', 'y').solutions;
    expect(at(solution.value, {x: -8, a: math.evaluate(a)})).toBeCloseTo(-2, 12);
    const closed = math.solveEquation(`y =:= (-8)^(${a})`, 'y');
    expect(closed.kind).toBe('finite');
    expect(at(closed.solutions[0].value)).toBeCloseTo(-2, 12);
  });

  it('states no solution only when there is none', () => {
    expect(math.solveEquation('x^(1/2) =:= -2', 'x').kind).toBe('contradiction');
    for (const equation of ['x^(1/3) + x =:= 2', 'x^a =:= 8', 'x^0.333333333333333 =:= -2', '(-8)^x =:= -2',
      '(-8)^x =:= -8']) {
      expect(math.solveEquation(equation, 'x').kind, equation).toBe('unsupported');
    }
  });
});

describe('operations over a real odd root', () => {
  it.each(['x^(1/3)', 'x^(2/3)', '(x-1)^(2/3)', 'x^(-1/3)', 'nthRoot(x, 3)', 'x^(1/5)'])('domainOf %s', (source) => {
    const result = math.domainOf(source, 'x');
    for (const x of points) {
      expect(contains(result, x), `${source} at ${x}`).toBe(Number.isFinite(at(math.parse(source), {x})));
    }
  });

  it.each(['x^(1/3) < 0', 'x^(2/3) < 4', 'x^(-1/3) > 1', 'x^(1/3) < -2', 'nthRoot(x, 3) < 0'])(
    'solveInequality %s is right or unsupported', (source) => {
      const result = math.solveInequality(source, 'x');
      if (result.kind === 'unsupported') return;
      const [left, right] = source.split(/[<>]/);
      for (const x of points) {
        const difference = at(math.parse(left!), {x}) - at(math.parse(right!), {x});
        const holds = Number.isFinite(difference) && (source.includes('<') ? difference < 0 : difference > 0);
        expect(contains(result, x), `${source} at ${x}`).toBe(holds);
      }
    });

  it('limits', () => {
    expect(at(math.limit('x^(1/3)', 'x', -8).value)).toBeCloseTo(-2, 12);
    expect(at(math.limit('x^(1/3)', 'x', 0).value)).toBe(0);
    expect(math.limit('x^(-1/3)', 'x', 0, {direction: 'left'})).toMatchObject({kind: 'infinite', sign: -1});
    expect(math.limit('x^(-1/3)', 'x', 0, {direction: 'right'})).toMatchObject({kind: 'infinite', sign: 1});
    expect(math.limit('x^(-1/3)', 'x', 0)).toMatchObject({kind: 'does-not-exist', reason: 'different-one-sided-limits'});
  });

  it.each([['x^(1/3)', -8], ['nthRoot(x, 3)', -8], ['x^(2/3)', -8]] as const)('series of %s at %d', (source, point) => {
    const result = math.series(source, 'x', point, 4);
    expect(result.kind).toBe('expression');
    expect(at(result.value, {x: point + 0.01})).toBeCloseTo(at(math.parse(source), {x: point + 0.01}), 8);
  });

  it('keeps a series in a parameter under an odd root', () => {
    const result = math.series('a^(1/3)*x', 'x', 0, 3, {assumptions: ['a != 0']});
    expect(result.kind).toBe('expression');
    expect(at(result.value, {x: 2, a: -8})).toBeCloseTo(-4, 12);
  });

  it.each(['x^(1/3)', 'x^(-1/3)', 'x^(2/3)'])('integrate and differentiate %s on both sides of zero', (source) => {
    const antiderivative = math.integrate(source, 'x');
    const derivative = math.differentiate(source, 'x');
    expect(antiderivative.kind).toBe('expression');
    expect(derivative.kind).toBe('expression');
    for (const result of [antiderivative, derivative]) {
      for (const condition of result.conditions) expect(condition.kind).toBe('nonzero');
    }
    const h = 1e-6;
    for (const x of [-8, 8]) {
      const slope = (node: any) => (at(node, {x: x + h}) - at(node, {x: x - h})) / (2 * h);
      expect(slope(antiderivative.value)).toBeCloseTo(at(math.parse(source), {x}), 5);
      expect(at(derivative.value, {x})).toBeCloseTo(slope(math.parse(source)), 5);
    }
  });

  it('integrates across zero only where the integral converges', () => {
    for (const source of ['x^(1/3)', 'x^(-1/3)']) {
      const result = math.definiteIntegral(source, 'x', -1, 1);
      if (result.kind !== 'unsupported') expect(at(result.value), source).toBeCloseTo(0, 12);
    }
    expect(['divergent', 'unsupported']).toContain(math.definiteIntegral('x^(-5/3)', 'x', -1, 1).kind);
    const estimate = math.quadrature('x^(1/3)', 'x', -1, 2);
    expect(estimate.kind).toBe('approximate');
    expect(estimate.value).toBeCloseTo(0.75 * (2 ** (4 / 3) - 1), 4);
  });

  it('composes powers without a sign condition', () => {
    for (const source of ['(x^(1/3))^3', '(x^3)^(1/3)']) {
      const result = math.refine(source);
      expect(result.value.toString(), source).toBe('x');
      expect(result.conditions, source).toEqual([]);
    }
    const even = math.refine('(x^2)^(1/6)');
    for (const x of [-8, 8]) expect(at(even.value, {x})).toBeCloseTo(2, 12);
  });

  it('does not compose two roots into an exponent pow cannot read', () => {
    const result = math.refine('(x^(1/3001))^(1/5003)');
    expect(result.value === undefined || result.conditions.length > 0 ||
      Number.isFinite(at(result.value, {x: -8}))).toBe(true);
  });

  it.each(['singularities', 'criticalPoints'] as const)('%s of x^(1/3) puts no sign on x', (operation) => {
    const result = math[operation]('x^(1/3)', 'x');
    expect(JSON.stringify(result.conditions ?? [])).not.toMatch(/"(positive|nonnegative)"/);
  });

  it('refuses a domain for an exponent that pow reads as another root', () => {
    for (const operation of ['domainOf', 'integrate', 'differentiate', 'series'] as const) {
      const source = 'x^0.333333333333333';
      const result = operation === 'series' ? math.series(source, 'x', -8, 3) : math[operation](source, 'x');
      expect(result.kind, operation).toBe('unsupported');
    }
  });
});

describe('inputs without a real odd root', () => {
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/even-powers.json', import.meta.url), 'utf8')) as
    Record<string, Record<string, unknown>>;

  it.each(['default', 'predictable'])('are unchanged on a %s instance', {timeout: 240_000}, (name) => {
    const actual = evenPowerResults(instance(name === 'default' ? {} : {predictable: true}));
    expect(actual).toEqual(fixture[name]);
  });

  it('solves x^sqrt(4) on a default instance as before', () => {
    expect(instance({}).solveEquation('x^sqrt(4) =:= 9', 'x').kind).toBe('finite');
  });

  it('a default instance keeps refusing a negative base', () => {
    const plain = instance({});
    expect(plain.solveEquation('x^(1/3) =:= -2', 'x').kind).toBe('contradiction');
    expect(contains(plain.domainOf('x^(1/3)', 'x'), -8)).toBe(false);
  });
});

// Wu-Li/spoke#1362: the calculus operations answer for nthRoot(x, n) as for x^(1/n).
describe('nthRoot in the integrals and in series', () => {
  const text = (result: any) => result.value === undefined ? undefined : String(result.value);
  const summary = (result: any) => [result.kind, result.reason, text(result), result.method, result.verification?.status];

  it.each([3, 5, 7])('integrate and definiteIntegral of nthRoot(x, %i) are those of x^(1/%i)', (n) => {
    const root = `nthRoot(x, ${n})`, power = `x^(1/${n})`;
    expect(math.integrate(root, 'x').kind).toBe('expression');
    expect(summary(math.integrate(root, 'x'))).toEqual(summary(math.integrate(power, 'x')));
    for (const [lower, upper] of [[0, 8], [-1, 2], [-8, -1]]) {
      const result = math.definiteIntegral(root, 'x', lower, upper);
      expect(result.kind, `${root} on ${lower}..${upper}`).toBe('expression');
      expect(summary(result)).toEqual(summary(math.definiteIntegral(power, 'x', lower, upper)));
    }
  });

  it('definiteIntegral of nthRoot(x, 3) on 0..8 is 12', () => {
    expect(text(math.definiteIntegral('nthRoot(x, 3)', 'x', 0, 8))).toBe('12');
  });

  it.each([3, 5, 7])('quadrature of nthRoot(x, %i) is that of x^(1/%i)', (n) => {
    for (const [lower, upper] of [[0, 8], [-1, 2]]) {
      const result = math.quadrature(`nthRoot(x, ${n})`, 'x', lower, upper);
      expect(result.kind, `${n} on ${lower}..${upper}`).toBe('approximate');
      expect(summary(result)).toEqual(summary(math.quadrature(`x^(1/${n})`, 'x', lower, upper)));
    }
  });

  it.each([3, 5, 7])('series of nthRoot(x, %i) is that of x^(1/%i)', (n) => {
    for (const point of [1, -8, 0]) {
      const result = math.series(`nthRoot(x, ${n})`, 'x', point, 3);
      expect(result.kind, `${n} at ${point}`).not.toBe('limit');
      expect(summary(result)).toEqual(summary(math.series(`x^(1/${n})`, 'x', point, 3)));
    }
    if (n < 7) expect(math.series(`nthRoot(x, ${n})`, 'x', -8, 3).kind).toBe('expression');
  });

  it('reads a root inside a larger expression', () => {
    for (const [root, power] of [['2*nthRoot(x, 3) + x', '2*x^(1/3) + x'], ['nthRoot(x + 1, 3)', '(x + 1)^(1/3)']]) {
      const result = math.integrate(root, 'x');
      expect(result.kind, root).toBe('expression');
      expect(summary(result)).toEqual(summary(math.integrate(power, 'x')));
    }
  });

  it('keeps answering as before on an instance whose pow does not take the real root', () => {
    const plain = instance({});
    for (const operation of ['integrate', 'quadrature'] as const) {
      const result = operation === 'integrate' ? plain.integrate('nthRoot(x, 3)', 'x') : plain.quadrature('nthRoot(x, 3)', 'x', -1, 2);
      expect(result.kind, operation).toBe('unsupported');
    }
    expect(plain.definiteIntegral('nthRoot(x, 3)', 'x', 0, 8).kind).toBe('unsupported');
  });
});
