import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs, mergePartialSolveResults} from '../src/index.js';
import type {
  Condition,
  FiniteSolutions,
  ParametricSolutions,
  PartialResult,
  SolveResult
} from '../src/index.js';
import {
  canonicalOptions,
  classifySolutions,
  isGenericCondition,
  presentConditions
} from '../src/solve/conditions.js';

const math = importsymbolicjs(create(all!));
const kernel = math.symbolicKernel;
const show = (condition: Condition) => `${condition.kind}:${condition.expression}`;
const assumed = (result: SolveResult) => ('assumed' in result ? result.assumed ?? [] : []).map(show);

/** Everyday literal equations, solved for every symbol. */
const EVERYDAY = [
  'x =:= y + 2', 'x =:= 2*y', 'x + y =:= 10', 'y =:= m*x + b', 'F =:= m*a', 'a =:= b*c',
  'v =:= d/t', 'x =:= y^2', 'E =:= m*c^2', 'A =:= pi*r^2', 'c^2 =:= a^2 + b^2', 'x =:= y - 3',
  '2*x + 3*y =:= 12', 'y =:= x/2 + 1', 'p*V =:= n*R*T', 'x =:= sqrt(y)', 'y =:= 3*x^2 + 2*x + 1',
  's =:= u*t + a*t^2/2', 'x =:= 5', 'x*y =:= 6'
];

describe('generic solutions (default conditions mode)', () => {
  it('solves everyday literal equations completely for every symbol', () => {
    const incomplete: string[] = [];
    for (const equation of EVERYDAY) {
      for (const [target, result] of math.solveEquationForAll(equation)) {
        if (result.kind !== 'finite') incomplete.push(`${equation} | ${target}: ${result.kind}`);
        else expect(result.solutions.every((solution) => solution.verification.status === 'proven')).toBe(true);
      }
    }
    expect(incomplete).toEqual([]);
  }, 60_000);

  it('records the excluded cases of the same equations when every condition is requested', () => {
    const result = math.solveEquation('F =:= m*a', 'a', {conditions: 'all'}) as PartialResult;
    expect(result).toMatchObject({kind: 'partial', reason: 'degenerate-case-excluded'});
    expect(result.excluded?.map((entry) => entry.conditions.map(show))).toEqual([['zero:m']]);
    expect(result.solutions[0]!.conditions.map(show)).toEqual(['nonzero:m']);

    const generic = math.solveEquation('F =:= m*a', 'a') as FiniteSolutions;
    expect(generic.kind).toBe('finite');
    expect(generic.solutions[0]!.conditions).toEqual([]);
    expect(assumed(generic)).toEqual(['nonzero:m']);
  });

  it('keeps sign conditions that real answers depend on', () => {
    const result = math.solveEquation('x =:= y^2', 'y') as FiniteSolutions;
    expect(result.kind).toBe('finite');
    expect(result.solutions.map((solution) => solution.conditions.map(show)))
      .toEqual([['nonnegative:x'], ['nonnegative:x']]);
    expect(result.assumed).toBeUndefined();
  });

  it('assumes away definedness exclusions that are generic', () => {
    const generic = math.solveEquation('x/a =:= b', 'x') as FiniteSolutions;
    expect(generic.kind).toBe('finite');
    expect(generic.solutions[0]!.conditions).toEqual([]);
    expect(assumed(generic)).toEqual(['nonzero:a']);

    const all = math.solveEquation('x/a =:= b', 'x', {conditions: 'all'}) as FiniteSolutions;
    expect(all.kind).toBe('finite');
    expect(all.solutions[0]!.conditions.map(show)).toEqual(['nonzero:a']);
    expect(all.assumed).toBeUndefined();
  });

  it('keeps exclusions that are not lower-dimensional', () => {
    const result = math.solveEquation('(abs(m) - m)*x =:= 1', 'x') as PartialResult;
    expect(result).toMatchObject({kind: 'partial', reason: 'degenerate-case-excluded'});
    expect(result.excluded?.map((entry) => entry.conditions.map(show))).toEqual([['zero:abs(m) - m']]);
    expect(result.assumed).toBeUndefined();
  });

  it('drops the zero-discriminant cubic branches with a single assumption', () => {
    const generic = math.solveEquation('x^3 + p*x + q =:= 0', 'x') as FiniteSolutions;
    const all = math.solveEquation('x^3 + p*x + q =:= 0', 'x', {conditions: 'all'}) as FiniteSolutions;
    expect(all.kind).toBe('finite');
    expect(all.solutions.some((solution) => solution.conditions.some((condition) => condition.kind === 'zero')))
      .toBe(true);
    expect(generic.kind).toBe('finite');
    expect(generic.solutions.length).toBeLessThan(all.solutions.length);
    expect(generic.solutions.every((solution) => solution.conditions.every((condition) => condition.kind !== 'zero')))
      .toBe(true);
    expect(assumed(generic)).toEqual(['nonzero:q ^ 2 / 4 + p ^ 3 / 27']);
  });

  it('presents compound trigonometric results once, at the outer boundary', () => {
    const generic = math.solveEquation('a*sin(x)^2 + sin(x) =:= 0', 'x') as ParametricSolutions;
    expect(generic.kind).toBe('parametric');
    expect(assumed(generic)).toEqual(['nonzero:a']);

    const all = math.solveEquation('a*sin(x)^2 + sin(x) =:= 0', 'x', {conditions: 'all'}) as PartialResult;
    expect(all).toMatchObject({kind: 'partial', reason: 'degenerate-case-excluded'});
    expect(all.excluded?.map((entry) => entry.conditions.map(show))).toEqual([['zero:a']]);
    expect(all.families?.length).toBe(generic.families.length);
  });

  it('applies the mode identically through the public solver functions', () => {
    const solvers = math as unknown as Record<string, (equation: unknown, target: string, options?: object) => SolveResult>;
    const equation = math.parseEquation('a*x =:= b');
    for (const name of ['isolateEquation', 'polynomialSolve']) {
      expect(solvers[name]!(equation, 'x').kind, name).toBe('finite');
      expect(solvers[name]!(equation, 'x', {conditions: 'all'}).kind, name).toBe('partial');
    }
    expect(assumed(solvers.trigonometricSolve!(math.parseEquation('sin(a*x) =:= 1/2'), 'x')))
      .toEqual(['nonzero:a']);
  });

  it('carries the disclosure through materialization and merging', () => {
    const family = math.solveEquation('sin(a*x) =:= 1/2', 'x') as ParametricSolutions;
    const materialized = math.materializeSolutions(family, {lower: 0, upper: 3}, {a: 1});
    expect(assumed(materialized)).toEqual(['nonzero:a']);

    const equation = math.parseEquation('x =:= 1');
    const left = {
      ...classifySolutions({target: 'x', equation, solutions: [], excluded: [
        {conditions: [kernel.condition('zero', math.parse('a'))]}
      ]}),
      assumed: [kernel.condition('nonzero', math.parse('b'))]
    } as PartialResult;
    const right = {...left, assumed: [kernel.condition('nonzero', math.parse('c'))]} as PartialResult;
    const merged = mergePartialSolveResults(equation, 'x', [left, right]);
    expect(merged.assumed?.map(show)).toEqual(['nonzero:b', 'nonzero:c']);
    expect(merged.excluded?.map((entry) => entry.conditions.map(show))).toEqual([['zero:a']]);
  });

  it('validates the option', () => {
    expect(() => math.solveEquation('x =:= 1', 'x', {conditions: 'some' as never})).toThrow(TypeError);
    expect(canonicalOptions({domain: 'complex'})).toEqual({domain: 'complex', conditions: 'all'});
    expect(canonicalOptions(undefined)).toEqual({conditions: 'all'});
  });
});

describe('condition classification internals', () => {
  it('recognizes only lower-dimensional zero and nonzero conditions as generic', () => {
    const generic = (kind: Condition['kind'], source: string, parameters: string[] = []) =>
      isGenericCondition(kernel.condition(kind, math.parse(source)), kernel, parameters);

    expect(generic('nonzero', 'm')).toBe(true);
    expect(generic('zero', 'a + b')).toBe(true);
    expect(generic('nonzero', 'd / v')).toBe(true);
    expect(generic('nonzero', 'pi*a')).toBe(true);
    expect(generic('nonzero', 'abs(m) - m')).toBe(false);
    expect(generic('nonzero', 'sin(m)')).toBe(false);
    expect(generic('nonzero', '2')).toBe(false);
    expect(generic('positive', 'm')).toBe(false);
    // Excluding one member of an integer family is not lower-dimensional.
    expect(generic('nonzero', 'k', ['k'])).toBe(false);
  });

  it('orders partial reasons and attaches excluded cases whatever the reason', () => {
    const equation = math.parseEquation('x =:= 1');
    const proven = Object.freeze({
      value: math.parse('1'), conditions: [], exact: true, verification: {status: 'proven' as const}
    });
    const unproven = {...proven, verification: {status: 'inconclusive' as const}};
    const excluded = [{conditions: [kernel.condition('zero', math.parse('a'))]}];

    expect(classifySolutions({target: 'x', equation, solutions: [proven]}).kind).toBe('finite');
    expect(classifySolutions({target: 'x', equation, solutions: [proven], excluded}))
      .toMatchObject({kind: 'partial', reason: 'degenerate-case-excluded'});
    expect(classifySolutions({target: 'x', equation, solutions: [unproven], excluded}))
      .toMatchObject({kind: 'partial', reason: 'verification-inconclusive', excluded});
    expect(classifySolutions({target: 'x', equation, solutions: [proven], unsupported: true}))
      .toMatchObject({kind: 'partial', reason: 'unsupported-function'});
  });

  it('is idempotent, leaves other kinds alone, and never removes every solution', () => {
    const generic = math.solveEquation('F =:= m*a', 'a', {conditions: 'all'});
    const once = presentConditions(generic, 'generic', kernel);
    expect(presentConditions(once, 'generic', kernel)).toBe(once);
    expect(presentConditions(generic, 'all', kernel)).toBe(generic);
    const identity = math.solveEquation('x =:= x', 'x');
    expect(presentConditions(identity, 'generic', kernel)).toBe(identity);

    const onlyDegenerate = classifySolutions({
      target: 'x',
      equation: math.parseEquation('a*x =:= 0'),
      solutions: [Object.freeze({
        value: math.parse('1'),
        conditions: [kernel.condition('zero', math.parse('a'))],
        exact: true,
        verification: {status: 'proven' as const}
      })]
    });
    expect(presentConditions(onlyDegenerate, 'generic', kernel)).toBe(onlyDegenerate);
  });
});
