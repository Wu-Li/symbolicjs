import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {RealSet, importsymbolicjs} from '../src/index.js';
import type {InequalityOptions} from '../src/index.js';
import {solveInequalityWith} from '../src/inequalities/solve-inequality.js';
import type {DomainOfHost} from '../src/inequalities/domain.js';

const math = importsymbolicjs(create(all!));
const solve = (input: string, options?: InequalityOptions) => math.solveInequality(input, 'x', options);
const exact = (input: string, options?: InequalityOptions) => {
  const result = solve(input, options);
  if (result.kind !== 'set') throw new Error(`${input}: ${JSON.stringify(result)}`);
  return result;
};

describe('monotone inequality isolation', () => {
  it.each([
    ['exp(x)>2', '(log(2)≈0.693147, Infinity)'],
    ['2<exp(x)', '(log(2)≈0.693147, Infinity)'],
    ['log(x)<1', '(0, exp(1)≈2.718282)'],
    ['log(x-1)<=0', '(1, 2]'],
    ['sqrt(x)<3', '[0, 9)'],
    ['sqrt(x)>-1', '[0, Infinity)'],
    ['atan(x)<2', '(-Infinity, Infinity)'],
    ['atan(x)>=-2', '(-Infinity, Infinity)'],
    ['atan(x)==0', '{0}'],
    ['acos(x)<=0', '{1}'],
    ['acos(x)<4', '[-1, 1]'],
    ['acos(x)<acos(-x)', '(0, 1]'],
    ['sqrt(x)==0', '{0}'],
    ['sqrt(x)!=0', '(0, Infinity)'],
    ['sqrt(1/(x-1))<0', '∅'],
    ['sqrt(log(x))>=0', '[1, Infinity)'],
    ['log(x^((2^53+1)-2^53))<=0', '(0, 1]'],
    ['exp(x^2)>1', '(-Infinity, 0) ∪ (0, Infinity)'],
    ['exp(x)>exp(2*x)', '(-Infinity, 0)'],
    ['exp(x)^2>=4', '[log(2)≈0.693147, Infinity)'],
    ['exp(x)^2 > -4', '(-Infinity, Infinity)'],
    ['abs(2x-1)>=3', '(-Infinity, -1] ∪ [2, Infinity)'],
    ['abs(x)==1', '{-1} ∪ {1}'],
    ['abs(x)!=1', '(-Infinity, -1) ∪ (-1, 1) ∪ (1, Infinity)'],
    ['abs(x)>1', '(-Infinity, -1) ∪ (1, Infinity)'],
    ['abs(x)<=1', '[-1, 1]'],
    ['abs(x)<1', '(-1, 1)'],
    ['abs(x)<0', '∅'],
    ['abs(x)>=0', '(-Infinity, Infinity)'],
    ['abs(x)<=-1', '∅'],
    ['exp(x)/x>0', '(0, Infinity)'],
    ['log(x+2)/x == 0', '{-1}'],
    ['x*log(x+2)<=0', '[-1, 0]'],
    ['-2*exp(x)<-4', '(log(2)≈0.693147, Infinity)'],
    ['exp(x)/-2<-1', '(log(2)≈0.693147, Infinity)'],
    ['2+exp(x)>4', '(log(2)≈0.693147, Infinity)'],
    ['exp(x)-2>0', '(log(2)≈0.693147, Infinity)'],
    ['2-exp(x)<0', '(log(2)≈0.693147, Infinity)'],
    ['-exp(x)<-2', '(log(2)≈0.693147, Infinity)'],
    ['0*log(x)>0', '∅'],
    ['0*log(x)==0', '(0, Infinity)'],
    ['1<2 or log(x)>y', '(0, Infinity)'],
    ['log(x)>y or 1<2', '(0, Infinity)'],
    ['0>1 and log(x)>y', '∅'],
    ['0<1 or (log(x)>y and 1/(1/x)>0)', '(0, Infinity)'],
    ['sqrt(x)>-1 or 1/(1/x)>0', '(0, Infinity)'],
    ['-1 < log(x) <= 0', '(exp(-1)≈0.367879, 1]']
  ])('solves %s', (source, value) => expect(exact(source).value.toString()).toBe(value));

  it('rejects unrepresentable inverses, changed semantics, and branch-local conditions', () => {
    for (const input of ['exp(2*x)>2', 'atan(x)>1', 'acos(x)>1', 'log(x, 2)>0', 'exp(x)^2>=2', 'exp(x)>y']) {
      expect(solve(input)).toMatchObject({kind: 'unsupported', reason: 'unsupported-function'});
    }
    expect(solve('(exp(x)>2 and y>1) or x<0')).toMatchObject({kind: 'unsupported', reason: 'parametric-endpoints'});
    const host = math.symbolic as unknown as DomainOfHost;
    const changed = host.registry.withFunction({...host.registry.getFunction('exp')!, semantic: 'opaque'});
    const custom = Object.create(host, {registry: {value: changed}}) as DomainOfHost;
    // SymbolicContext has private state. Bind its methods to the original host while substituting the registry.
    Object.defineProperties(custom, {
      ask: {value: host.ask.bind(host)},
      assumptions: {value: host.assumptions.bind(host)}
    });
    expect(solveInequalityWith(custom)('exp(x)>2', 'x')).toMatchObject({kind: 'unsupported'});
  });

  it('preserves conjunctive conditions, endpoint revival and deterministic budgets', () => {
    const input = 'exp(x)>2 and y>1';
    expect(exact(input).conditions).toMatchObject([{kind: 'positive'}]);
    expect(solve(input, {limits: {work: 20}})).toMatchObject({kind: 'limit'});
    expect(solve('y>1 and exp(x)>2', {limits: {work: 20}})).toEqual(solve(input, {limits: {work: 20}}));
    const {value, steps} = exact(input, {interval: RealSet.interval(0, 1), diagnostics: true});
    expect(steps).toMatchObject([{rule: 'monotone-isolation'}]);
    expect(value.contains('7/10')).toBe(true);
    expect(value.contains('2/3')).toBe(false);
    expect(RealSet.fromJSON(JSON.parse(JSON.stringify(value)), math).equals(value)).toBe(true);
  });
});
