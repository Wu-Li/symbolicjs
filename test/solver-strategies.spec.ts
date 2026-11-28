import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs, mergePartialSolveResults} from '../src/index.js';
import type {PartialResult, SolveResult} from '../src/index.js';
import {defaultSolverStrategies, dispatch} from '../src/solve/strategies.js';
import type {SolverStrategy} from '../src/solve/strategies.js';

function createMath() {
  return importsymbolicjs(create(all!));
}

const math = createMath();
const equation = math.parseEquation('x =:= 1');
const input = {equation, target: 'x', options: undefined};

function partial(value: string): PartialResult {
  return Object.freeze({
    kind: 'partial',
    target: 'x',
    solutions: Object.freeze([Object.freeze({
      value: math.parse(value),
      conditions: Object.freeze([]),
      exact: true,
      verification: Object.freeze({status: 'inconclusive' as const})
    })]),
    remainder: equation,
    reason: 'verification-inconclusive'
  });
}

function stub(
  id: string,
  result: SolveResult,
  overrides: Partial<SolverStrategy> = {}
): SolverStrategy {
  return {
    id,
    priority: 10,
    domains: ['real'],
    approximate: false,
    completeness: 'partial-or-complete',
    partialPolicy: 'collect',
    contradictionDefersToPartials: true,
    applies: () => true,
    solve: () => result,
    declines: (value) => value.kind === 'unsupported',
    ...overrides
  };
}

function run(strategies: readonly SolverStrategy[], domain: 'real' | 'complex' = 'real') {
  const trace: string[] = [];
  const result = dispatch(strategies, input, domain, {
    trace: (rule, outcome) => trace.push(`${rule}:${outcome}`),
    merge: (partials) => mergePartialSolveResults(equation, 'x', partials)
  });
  return {result, trace};
}

const unsupported = Object.freeze({kind: 'unsupported', target: 'x', reason: 'no-rule'}) as SolveResult;
const contradiction = Object.freeze({kind: 'contradiction', target: 'x', conditions: Object.freeze([])}) as SolveResult;

describe('solver strategy registry', () => {
  it('orders exact strategies before approximate ones regardless of priority', () => {
    const strategies = defaultSolverStrategies({
      isolateEquation: () => unsupported,
      trigonometricSolve: () => unsupported,
      compoundTrigonometricSolve: () => unsupported,
      polynomialSolve: () => unsupported,
      numericSolve: () => unsupported
    });
    expect(strategies.map((strategy) => strategy.id)).toEqual([
      'complex-polynomial',
      'single-occurrence-isolation',
      'trigonometric',
      'compound-trigonometric',
      'rational-polynomial',
      'bounded-numeric-search'
    ]);
    expect(strategies.at(-1)?.approximate).toBe(true);
    expect(Object.isFrozen(strategies)).toBe(true);
  });

  it('runs only strategies registered for the domain', () => {
    const {trace} = run([
      stub('real-only', unsupported),
      stub('complex-only', unsupported, {domains: ['complex']})
    ], 'complex');
    expect(trace).toEqual(['complex-only:unsupported']);
  });

  it('collects, merges, and defers contradictions according to partial policies', () => {
    const collected = run([
      stub('first', partial('1')),
      stub('second', contradiction),
      stub('third', unsupported)
    ]);
    expect(collected.result.kind).toBe('partial');
    expect(collected.trace).toEqual([
      'first:partial', 'second:contradiction', 'third:unsupported', 'merge-partial-results:1'
    ]);

    const merged = run([
      stub('first', partial('1')),
      stub('merging', partial('2'), {partialPolicy: 'merge'}),
      stub('never', unsupported)
    ]);
    expect((merged.result as PartialResult).solutions).toHaveLength(2);
    expect(merged.trace.at(-1)).toBe('merge-partial-results:2');

    const terminal = run([stub('owner', partial('1'), {partialPolicy: 'terminal'}), stub('never', unsupported)]);
    expect(terminal.trace).toEqual(['owner:partial']);
  });

  it('applies finalize and falls back to the last result', () => {
    const finalized = run([stub('only', contradiction, {
      contradictionDefersToPartials: false,
      finalize: () => unsupported
    })]);
    expect(finalized.result).toBe(unsupported);
    expect(run([stub('declines', unsupported)]).result).toBe(unsupported);
    expect(run([]).result).toMatchObject({kind: 'unsupported', reason: 'no-rule'});
  });

  it('lets a new strategy join dispatch without changing the dispatcher', () => {
    const recognizer = stub('custom-family', Object.freeze({
      kind: 'finite',
      target: 'x',
      solutions: Object.freeze([])
    }) as SolveResult, {
      priority: 35,
      applies: (value) => value.equation.toString().includes('=:=')
    });
    const builtIn = defaultSolverStrategies({
      isolateEquation: () => unsupported,
      trigonometricSolve: () => unsupported,
      compoundTrigonometricSolve: () => unsupported,
      polynomialSolve: () => unsupported,
      numericSolve: () => unsupported
    });
    const ordered = [...builtIn, recognizer].sort((left, right) =>
      Number(left.approximate) - Number(right.approximate) || left.priority - right.priority);
    const {result, trace} = run(ordered);

    expect(result.kind).toBe('finite');
    expect(trace).toEqual([
      'single-occurrence-isolation:unsupported',
      'trigonometric:unsupported',
      'compound-trigonometric:unsupported',
      'custom-family:finite'
    ]);
  });
});

describe('partial merging by canonical identity', () => {
  it('merges values that are structurally equal after canonicalization', () => {
    const results = [partial('a + 1'), partial('1 + a')];
    expect(mergePartialSolveResults(equation, 'x', results).solutions).toHaveLength(2);
    expect(mergePartialSolveResults(equation, 'x', results, (node) =>
      math.symbolicKernel.canonicalKey(node)).solutions).toHaveLength(1);
  });
});
