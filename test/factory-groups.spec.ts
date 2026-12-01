import {all as mathjsAll, create} from 'mathjs';
import type {MathJsInstance} from 'mathjs';
import {describe, expect, it} from 'vitest';
import * as everything from '../src/index.js';
import * as core from '../src/entries/core.js';
import * as solve from '../src/entries/solve.js';
import * as isolation from '../src/entries/isolation.js';
import * as polynomial from '../src/entries/polynomial.js';
import * as trigonometric from '../src/entries/trigonometric.js';
import * as compound from '../src/entries/compound-trigonometric.js';
import * as numeric from '../src/entries/numeric.js';
import * as algebra from '../src/entries/algebra.js';
import * as calculus from '../src/entries/calculus.js';
import * as systems from '../src/entries/systems.js';
import * as analysis from '../src/entries/analysis.js';
import * as inequalities from '../src/entries/inequalities.js';
import type {SymbolicDependencies} from '../src/index.js';

const {all, importDependencies, importsymbolicjs, symbolicjsFactories} = everything;

function fresh(): MathJsInstance {
  return create(mathjsAll!);
}

function names(collection: SymbolicDependencies): readonly string[] {
  return Object.values(collection).map((factory) => (factory as unknown as {fn: string}).fn).sort();
}

function has(math: object, name: string): boolean {
  return Object.hasOwn(math, name);
}

const SOLVERS = [
  ['isolateEquation', isolation.isolateEquationDependencies],
  ['polynomialSolve', polynomial.polynomialSolveDependencies],
  ['trigonometricSolve', trigonometric.trigonometricSolveDependencies],
  ['compoundTrigonometricSolve', compound.compoundTrigonometricSolveDependencies],
  ['numericSolve', numeric.numericSolveDependencies]
] as const;

describe('install groups', () => {
  it('composes the all collection from the base install and every solver', () => {
    expect(names(all)).toEqual([...new Set(symbolicjsFactories.map((factory) =>
      (factory as unknown as {fn: string}).fn))].sort());
    expect(names(all)).toEqual([...new Set([
      ...names(solve.solverBaseDependencies),
      ...SOLVERS.flatMap(([, collection]) => names(collection)),
      ...names(algebra.algebraDependencies),
      ...names(calculus.calculusDependencies),
      ...names(inequalities.inequalitiesDependencies),
      ...names(analysis.analysisDependencies),
      ...names(systems.systemsDependencies)
    ])].sort());
    expect(names(core.coreDependencies)).toEqual(['EqualityNode', 'equationSymbols', 'parseEquation', 'refine', 'symbolic']);
    expect(names(solve.solverBaseDependencies)).not.toContain('polynomialSolve');
    expect(names(compound.compoundTrigonometricSolveDependencies)).toEqual(expect.arrayContaining([
      'polynomialSolve', 'trigonometricSolve', 'compoundTrigonometricSolve'
    ]));
  });

  it('re-exports every subpath entry from the main entry', () => {
    for (const entry of [core, solve, isolation, polynomial, trigonometric, compound, numeric, algebra, calculus, inequalities, analysis, systems]) {
      for (const [name, value] of Object.entries(entry)) {
        expect((everything as Record<string, unknown>)[name], name).toBe(value);
      }
    }
  });

  it('installs the algebra group alone, without solvers', () => {
    const math = fresh();
    importDependencies(math, algebra.algebraDependencies);
    for (const name of ['expand', 'factor', 'cancel', 'together', 'apart', 'symbolic', 'determinant', 'inverse', 'rref', 'rank', 'nullspace']) expect(has(math, name), name).toBe(true);
    expect(has(math, 'solveEquation')).toBe(false);
    expect(has(math, 'polynomialSolve')).toBe(false);
    expect(has(math, 'solveSystem')).toBe(false);
    expect(names(algebra.algebraDependencies)).toEqual(['apart', 'cancel', 'determinant', 'expand', 'factor', 'inverse', 'nullspace', 'rank', 'rref', 'symbolic', 'together', 'EqualityNode'].sort());
  });

  it('installs the calculus group alone, without solvers or algebra operations', () => {
    const math = fresh();
    importDependencies(math, calculus.calculusDependencies);
    for (const name of ['differentiate', 'implicitDerivative', 'gradient', 'hessian', 'jacobian', 'divergence', 'curl', 'laplacian', 'symbolic']) expect(has(math, name), name).toBe(true);
    for (const name of ['solveEquation', 'expand', 'factor', 'cancel']) expect(has(math, name), name).toBe(false);
    expect(has(math, 'derivative')).toBe(true); // MathJS's own derivative is untouched
    const own = math as never as {derivative(e: string, v: string): {toString(): string}};
    expect(own.derivative('x^2', 'x').toString()).toBe('2 * x');
    expect(names(calculus.calculusDependencies)).toEqual(['curl', 'differentiate', 'divergence', 'gradient', 'hessian', 'implicitDerivative', 'jacobian', 'laplacian', 'symbolic', 'EqualityNode'].sort());
  });

  it('installs the inequalities group with the algebra install and exposes the endpoint map', () => {
    const math = fresh();
    importDependencies(math, inequalities.inequalitiesDependencies);
    expect(has(math, 'realSetEndpoints')).toBe(true);
    expect(has(math, 'expand')).toBe(true);
    for (const name of ['solveEquation', 'differentiate']) expect(has(math, name), name).toBe(false);
    const map = (math as never as {realSetEndpoints: Record<string, unknown>}).realSetEndpoints;
    expect(Object.keys(map).sort()).toEqual(['algebraic', 'constant']);
    expect(Object.isFrozen(map)).toBe(true);
    expect(Object.getPrototypeOf(map)).toBe(null);
    expect(names(inequalities.inequalitiesDependencies)).toEqual(expect.arrayContaining(['realSetEndpoints', 'domainOf', 'solveInequality', 'expand', 'symbolic']));
    expect(has(math, 'domainOf')).toBe(true);
    expect(has(math, 'solveInequality')).toBe(true);
  });

  it('installs critical points without the solver dispatcher or numeric strategy', () => {
    const math = fresh();
    importDependencies(math, analysis.analysisDependencies);
    for (const name of ['criticalPoints', 'monotonicity', 'convexity', 'series', 'limit', 'differentiate', 'solveInequality', 'trigonometricSolve']) expect(has(math, name), name).toBe(true);
    for (const name of ['solveEquation', 'numericSolve']) expect(has(math, name), name).toBe(false);
    const calculusOnly = fresh();
    importDependencies(calculusOnly, calculus.calculusDependencies);
    for (const name of ['criticalPoints', 'monotonicity', 'convexity', 'series', 'limit']) expect(has(calculusOnly, name), name).toBe(false);
  });

  it('installs systems with the exact algebra and solver base', () => {
    const math = fresh();
    importDependencies(math, systems.systemsDependencies);
    for (const name of ['solveSystem', 'solveRecurrence', 'solveEquation', 'inverse']) expect(has(math, name), name).toBe(true);
    for (const name of ['polynomialSolve', 'criticalPoints', 'differentiate']) expect(has(math, name), name).toBe(false);
  });

  it('installs the core group alone', () => {
    const math = fresh();
    math.import(core.coreDependencies as never);
    const installed = math as unknown as everything.symbolicjsInstance;

    expect(installed.parseEquation('x + 1 =:= 3').isEqualityNode).toBe(true);
    expect(installed.symbolic.equivalent(math.parse('(x + 1)^2'), math.parse('x^2 + 2*x + 1'), {
      mode: 'conditional'
    }).truth).toBe('proven');
    expect(has(math, 'symbolicKernel')).toBe(false);
    expect(has(math, 'solveEquation')).toBe(false);
  });

  it('installs the solver base without solvers, answering unsupported', () => {
    const math = importDependencies(fresh(), solve.solverBaseDependencies);
    expect(math.solveEquation('x + 1 =:= 3', 'x')).toMatchObject({kind: 'unsupported', reason: 'no-rule'});
    expect(math.solveEquation('x + 1 =:= 3', 'x', {domain: 'complex'}))
      .toMatchObject({kind: 'unsupported', reason: 'unsupported-domain'});
    expect(has(math, 'polynomialSolve')).toBe(false);
  });

  it('installs each solver as an independent group', () => {
    for (const [name, collection] of SOLVERS) {
      const math = fresh();
      math.import(collection as never);
      expect(typeof (math as unknown as Record<string, unknown>)[name], name).toBe('function');
      expect(has(math, 'solveEquation'), name).toBe(false);
    }
  });

  it('dispatches only to the installed solvers', () => {
    const math = fresh();
    math.import({...solve.solverBaseDependencies, ...polynomial.polynomialSolveDependencies} as never);
    const installed = math as unknown as everything.symbolicjsInstance;

    expect(installed.solveEquation('x^2 =:= 4', 'x').kind).toBe('finite');
    expect(installed.solveEquation('x^2 =:= 4', 'x', {domain: 'complex'}).kind).toBe('finite');
    expect(installed.solveEquation('sin(x) =:= 1/2', 'x').kind).toBe('unsupported');
    const trace = installed.solveEquation('x^2 =:= 4', 'x', {diagnostics: true}).diagnostics!.steps
      .filter((step) => step.stage === 'dispatch').map((step) => step.rule);
    expect(trace).toEqual(['rational-polynomial']);
  });

  it('runs the numeric fallback without the polynomial solver', () => {
    const math = importDependencies(fresh(), solve.solverBaseDependencies, numeric.numericSolveDependencies);
    const result = math.solveEquation('x^5 + x =:= 3', 'x', {
      numericFallback: true,
      interval: {lower: -4, upper: 4},
      diagnostics: true
    });
    expect(result.kind).toBe('partial');
    expect(result.diagnostics!.steps.filter((step) => step.stage === 'dispatch').map((step) => step.rule))
      .toEqual(['bounded-numeric-search']);
  });

  it('works with create() and with one math.import of several groups', () => {
    const created = create({
      ...mathjsAll,
      ...solve.solverBaseDependencies,
      ...trigonometric.trigonometricSolveDependencies
    } as never) as unknown as everything.symbolicjsInstance;
    expect(created.solveEquation('sin(x) =:= 1/2', 'x').kind).toBe('parametric');
  });

  it('adds groups incrementally and re-creates dispatchers that were already used', () => {
    const math = importDependencies(fresh(), core.coreDependencies);
    const symbolic = math.symbolic;
    importDependencies(math, solve.solverBaseDependencies);
    expect(math.symbolic).toBe(symbolic);
    expect(math.symbolicKernel.symbolic).toBe(symbolic);
    expect(math.solveEquation('x + 1 =:= 3', 'x').kind).toBe('unsupported');
    expect(math.solveEquationForAll('x + 1 =:= 3').get('x')?.kind).toBe('unsupported');

    importDependencies(math, isolation.isolateEquationDependencies);
    expect(math.solveEquation('x + 1 =:= 3', 'x').kind).toBe('finite');
    expect(math.solveEquationForAll('x + 1 =:= 3').get('x')?.kind).toBe('finite');
    expect(math.evaluate('solveEquation("x + 1 =:= 3", "x")').kind).toBe('finite');

    // Repeating an install, or installing everything over it, is harmless.
    importDependencies(math, isolation.isolateEquationDependencies);
    importsymbolicjs(math);
    expect(math.solveEquation('sin(x) =:= 1/2', 'x').kind).toBe('parametric');
    expect(math.symbolic).toBe(symbolic);
  });

  it('refuses to add a solver behind a dispatcher it cannot re-create', () => {
    const math = fresh();
    math.import(solve.solverBaseDependencies as never);
    expect(() => importDependencies(math, polynomial.polynomialSolveDependencies))
      .toThrow(/solveEquation was installed without importDependencies/);
    expect(() => importDependencies(math, {notAFactory: 1 as never}))
      .toThrow(TypeError);
  });

  it('skips symbolicjs functions installed by a plain math.import', () => {
    const math = fresh();
    math.import({...solve.solverBaseDependencies, ...polynomial.polynomialSolveDependencies} as never);
    // Re-installing groups that overlap the plain import is harmless.
    expect(() => importDependencies(math, core.coreDependencies, solve.solverBaseDependencies)).not.toThrow();
    expect(importDependencies(math, core.coreDependencies).solveEquation('x^2 =:= 4', 'x').kind).toBe('finite');
  });

  it('refuses to shadow or silently keep a foreign function of the same name', () => {
    const math = fresh();
    math.import({parseEquation: () => 'foreign'} as never);
    expect(() => importDependencies(math, core.coreDependencies))
      .toThrow(/already defines a different "parseEquation"/);
    // MathJS's own functions are foreign too.
    const named = {createDerivative: Object.assign(() => () => 0, {fn: 'derivative', dependencies: []})};
    expect(() => importDependencies(fresh(), named as never)).toThrow(/different "derivative"/);
  });

  it('keeps instances independent', () => {
    expect(importsymbolicjs(fresh()).symbolic).not.toBe(importsymbolicjs(fresh()).symbolic);
  });
});
