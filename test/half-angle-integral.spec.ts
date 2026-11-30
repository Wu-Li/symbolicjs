import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {analysisDependencies, importDependencies, importsymbolicjs} from '../src/index.js';
import type {DefiniteIntegralOptions, DefiniteIntegralResult, IntegralBound} from '../src/index.js';
import {exactRationalValue} from '../src/core/exact-rational.js';
import {constantEndpointWithWork} from '../src/inequalities/constant-endpoint.js';
import type {ConstantEndpoint} from '../src/inequalities/constant-endpoint.js';
import {DefiniteContext, definiteIntegralWith} from '../src/calculus/definite-integral.js';
import {halfAngleBranch} from '../src/calculus/half-angle-integral.js';
import {CountingWork} from '../src/sets/endpoint.js';
import {SymbolicContext} from '../src/core/symbolic-context.js';

const math = importsymbolicjs(create(all!));
const solve = (input: string, lo: IntegralBound, hi: IntegralBound, options?: DefiniteIntegralOptions) =>
  math.definiteIntegral(input, 'x', lo, hi, options);
function exact(result: DefiniteIntegralResult) {
  expect(result).toMatchObject({kind: 'expression', verification: {status: 'proven'}});
  if (result.kind !== 'expression') throw new Error(JSON.stringify(result));
  return result.value.evaluate() as number;
}

describe('exact finite half-angle charts', () => {
  it('adds every certified chart jump and uses inward values at exact cut bounds', () => {
    const input = '1/(2+cos(x))';
    const period = 2 * Math.PI / Math.sqrt(3);
    for (const [lo, hi, expected] of [
      ['-pi', 'pi', period], [0, '2*pi', period], ['pi', '2*pi', period / 2],
      ['-3*pi', '3*pi', 3 * period], ['2*pi', 0, -period], [0, 'pi/2', period / 6],
      ['pi', 'pi', 0], ['0*pi', 0, 0]
    ] as const) expect(exact(solve(input, lo, hi)), `${lo}..${hi}`).toBeCloseTo(expected, 10);
    const raw = (t: number) => 2 * Math.atan(Math.tan(t / 2) / Math.sqrt(3)) / Math.sqrt(3);
    expect(exact(solve(input, 3, 4))).toBeCloseTo(raw(4) - raw(3) + period, 12);
    expect(exact(solve('-2/(2-cos(x))', '-pi', 0))).toBeCloseTo(-period);
    expect(exact(solve('1/(cos(x)*2+3)', 0, '2*pi'))).toBeCloseTo(2 * Math.PI / Math.sqrt(5));
    expect(exact(solve('1/(2+-cos(x))', '-pi', 'pi'))).toBeCloseTo(period);
  });

  it('decides near cuts exactly when binary64 rounds both bounds together', () => {
    const work = new CountingWork(250_000);
    const context = new DefiniteContext('x', {}, math.symbolic, work);
    const pi = constantEndpointWithWork('pi', undefined, work) as ConstantEndpoint;
    const lower = '3.14159265358979323846264338327950288419716939937510';
    const upper = '3.14159265358979323846264338327950288419716939937511';
    const branch = (input: string) => halfAngleBranch({kind: 'rational', value: exactRationalValue(math.parse(input))!}, 'right', pi, context);
    const big = importsymbolicjs(create(all!, {number: 'BigNumber', precision: 80}));
    const exactBranch = (input: string) => halfAngleBranch({
      kind: 'rational', value: exactRationalValue(big.parse(input))!
    }, 'right', pi, context);
    expect(Number(lower)).toBe(Number(upper));
    expect(branch(lower)).toEqual(branch(upper));
    expect(exactBranch(lower)).toEqual({index: 0n, cut: false});
    expect(exactBranch(upper)).toEqual({index: 1n, cut: false});
    expect(exactBranch('-' + lower)).toEqual({index: 0n, cut: false});
    expect(exactBranch('-' + upper)).toEqual({index: -1n, cut: false});
  });

  it('preserves original masks, declared helper meaning and installed work limits', () => {
    expect(solve('1/(1+cos(x))', 0, '2*pi')).toMatchObject({kind: 'unsupported'});
    expect(solve('0/(1+cos(x))', 0, '2*pi')).toMatchObject({kind: 'unsupported'});
    expect(solve('1/(2+(x/x)*cos(x))', -1, '2*pi')).toMatchObject({kind: 'unsupported'});
    const registry = math.symbolic.registry;
    const atan = registry.getFunction('atan')!;
    const changed = registry.withFunction({...atan, range: {
      infimum: '-1', supremum: '1', infimumAttained: false, supremumAttained: false
    }});
    expect(definiteIntegralWith(new SymbolicContext(math.symbolic.math, changed))('1/(2+cos(x))', 'x', 0, '2*pi'))
      .toMatchObject({kind: 'unsupported'});
    expect(solve('1/(2+cos(x))', 0, 'pi+pi')).toMatchObject({kind: 'unsupported', reason: 'invalid-bound'});
    expect(solve('1/(2+cos(x))', 'x', 'pi')).toMatchObject({kind: 'unsupported', reason: 'invalid-bound'});
    expect(solve('1/(2+cos(x))', 0, 'a/2')).toMatchObject({kind: 'unsupported', reason: 'invalid-bound'});
    expect(solve('1/(2+cos(x))', 0, 'pi*pi')).toMatchObject({kind: 'unsupported', reason: 'invalid-bound'});
    expect(() => solve('1/(2+cos(x))', 0, '2*pi', {assumptions: ['x>0']})).toThrow(TypeError);
    const group = importDependencies(create(all!), analysisDependencies);
    group.import({__symbolicjs_half_angle: 7}, {override: true});
    expect(exact(group.definiteIntegral(group.parse('1/(2+cos(x))'), 'x', 0, '2*pi', {assumptions: ['__symbolicjs_half_angle_0>0']}))).toBeCloseTo(2 * Math.PI / Math.sqrt(3));
    expect(solve('1/(2+cos(x))', 0, '2*pi', {limits: {work: 40}})).toMatchObject({kind: 'limit'});
  });
});
