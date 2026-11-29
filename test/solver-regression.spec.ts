import {readFileSync} from 'node:fs';
import {all, create} from 'mathjs';
import type {MathNode} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import type {ParametricFamily, SolveOptions, SolveResult} from '../src/index.js';
import {CompoundTrigonometricEngine} from '../src/compound-trigonometric.js';
import {IsolationEngine} from '../src/isolate.js';
import {PolynomialEngine} from '../src/polynomial.js';
import {TrigonometricEngine} from '../src/trigonometric.js';
import {summarizeSolveResult} from './support/semantic-result.js';

/**
 * Recorded-output regression suites for the solvers migrated in Chapters 9-13.
 *
 * Each corpus was first proven equivalent to the pre-migration implementation by
 * dual-running a frozen copy of it (see the chapter documents). The frozen copies
 * have been retired; their verified output is recorded under
 * `test/__snapshots__/regression/`. A behaviour change fails here. When a change
 * is intended, run `npx vitest run test/solver-regression.spec.ts -u` and review
 * the snapshot diff in the commit.
 */
interface Case {
  readonly equation: string;
  readonly target: string;
  readonly options?: SolveOptions;
}

function corpus(name: string): readonly Case[] {
  const data = JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')) as {
    cases: Case[];
  };
  return data.cases;
}

const math = importsymbolicjs(create(all!));
const raw = math as unknown as Record<string, unknown>;
const nodes = {
  ConstantNode: math.ConstantNode,
  EqualityNode: math.EqualityNode,
  FunctionNode: math.FunctionNode,
  OperatorNode: math.OperatorNode,
  SymbolNode: math.SymbolNode,
  symbolicKernel: math.symbolicKernel
};

function summary(result: SolveResult): Record<string, unknown> {
  const {valueIdentities: _presentation, ...rest} =
    summarizeSolveResult(result) as unknown as Record<string, unknown>;
  return {
    ...rest,
    reason: (result as {reason?: string}).reason,
    limit: (result as {limit?: string}).limit
  };
}

function familyValues(result: SolveResult, scope: Record<string, number>): readonly string[] | undefined {
  const families = (result as {families?: readonly ParametricFamily[]}).families;
  return families?.map((family) => {
    const at = (integer: number) => {
      try {
        return math.format(math.instantiateFamily(family, {[family.parameters[0]!.name]: integer})
          .evaluate(scope), 9);
      } catch {
        return 'undefined';
      }
    };
    return `${at(0)},${at(1)} [${family.conditions.map((condition) => condition.kind).sort().join(',')}]`;
  }).sort();
}

function attempt<T>(run: () => T): T | string {
  try {
    return run();
  } catch (error) {
    return `threw ${String(error)}`;
  }
}

function label(record: Case, options: SolveOptions | undefined = record.options): string {
  const suffix = options && Object.keys(options).length > 0 ? ` | ${JSON.stringify(options)}` : '';
  return `${record.equation} | ${record.target}${suffix}`;
}

async function record(name: string, lines: readonly string[]): Promise<void> {
  await expect(`${lines.join('\n')}\n`).toMatchFileSnapshot(`./__snapshots__/regression/${name}.txt`);
}

describe('solver regression corpora', () => {
  it('verification: solver results over the permanent fixtures', async () => {
    const cases = new Map<string, Case>();
    for (const path of ['baseline.json', 'conformance.json', 'architecture-migration-baseline.json']) {
      const data: unknown = JSON.parse(readFileSync(new URL(`./fixtures/${path}`, import.meta.url), 'utf8'));
      const records = Array.isArray(data)
        ? data
        : Object.values(data as Record<string, unknown>).find(Array.isArray) ?? [];
      for (const entry of records as Case[]) {
        if (typeof entry?.equation === 'string' && typeof entry.target === 'string') {
          cases.set(label(entry), entry);
        }
      }
    }
    // Equations whose verification the shared verifier strengthened in Chapter 9.
    for (const equation of [
      'a*x =:= b', 'a*x + b*x =:= c', 'x/a =:= b', 'a/x =:= b', '(x-a)^3 =:= 0',
      '(x*x*x - 6*x*x + 11*x - 6)/a =:= 0', 'sin(3*x - 1) =:= 1/2', 'log(x, b) =:= y', 'x =:= abs(a)'
    ]) {
      cases.set(label({equation, target: 'x'}), {equation, target: 'x'});
    }

    const lines = [...cases.entries()].map(([key, entry]) => {
      const result = attempt(() => math.solveEquation(entry.equation, entry.target, entry.options));
      const {familyCount: _count, limit: _limit, ...value} = typeof result === 'string'
        ? {threw: result} as Record<string, unknown>
        : summary(result);
      return `${key} => ${JSON.stringify(value)}`;
    });
    await record('verification', lines);
  }, 120_000);

  it('isolation: kinds, printed values, and conditions', async () => {
    const engine = new IsolationEngine(nodes as never);
    const cases = corpus('isolation-parity.json');
    expect(cases.length).toBeGreaterThan(100);
    const lines = cases.map((entry) => {
      const result = engine.solve(math.parseEquation(entry.equation), entry.target);
      const solutions = (result as {solutions?: readonly {value: MathNode;
        conditions: readonly {kind: string; expression: MathNode}[]}[]}).solutions;
      return `${label(entry)} => ${JSON.stringify({
        ...summarizeSolveResult(result) as unknown as Record<string, unknown>,
        reason: (result as {reason?: string}).reason,
        limit: (result as {limit?: string}).limit,
        values: solutions?.map((solution) => `${solution.value} [${solution.conditions
          .map((condition) => `${condition.kind}:${condition.expression}`).join(', ')}]`)
      })}`;
    });
    await record('isolation', lines);
  }, 120_000);

  it('polynomial: semantics, numeric values, and print round trips', async () => {
    const engine = new PolynomialEngine({
      ...nodes,
      complex: math.complex,
      simplify: math.simplify
    } as never);
    const scope = {a: 2, b: 3, c: 5};
    const cases = corpus('polynomial-parity.json');
    expect(cases.length).toBeGreaterThan(200);
    const roundTripFailures: string[] = [];
    const lines = cases.map((entry) => {
      const result = engine.solve(math.parseEquation(entry.equation), entry.target, entry.options);
      const values = ((result as {solutions?: readonly {value: MathNode}[]}).solutions ?? []).map((solution) => {
        let expected: string;
        try {
          expected = math.format(solution.value.evaluate(scope), 12);
        } catch {
          return 'undefined';
        }
        let printed: string;
        try {
          printed = math.format(math.evaluate(solution.value.toString(), scope), 12);
        } catch {
          printed = 'unparseable';
        }
        if (printed !== expected) {
          roundTripFailures.push(`${entry.equation}: ${solution.value} -> ${printed} != ${expected}`);
        }
        return expected;
      });
      const {limit: _limit, ...semantics} = summary(result);
      return `${label(entry)} => ${JSON.stringify({...semantics, values})}`;
    });
    expect(roundTripFailures).toEqual([]);
    await record('polynomial', lines);
  }, 120_000);

  it('trigonometric: semantics, family values, and condition kinds', async () => {
    const engine = new TrigonometricEngine({
      ...nodes,
      canonicalizeParametricFamilies: math.canonicalizeParametricFamilies,
      polynomialSolve: raw.polynomialSolve
    } as never);
    const cases = corpus('trigonometric-parity.json');
    expect(cases.length).toBeGreaterThan(80);
    const lines = cases.map((entry) => {
      const result = engine.solve(math.parseEquation(entry.equation), entry.target);
      return `${label(entry)} => ${JSON.stringify({
        ...summary(result),
        families: familyValues(result, {a: 2, b: 3, c: 0.5})
      })}`;
    });
    await record('trigonometric', lines);
  }, 120_000);

  it('compound trigonometric: semantics, family values, and condition kinds', async () => {
    const engine = new CompoundTrigonometricEngine({
      ...nodes,
      canonicalizeParametricFamilies: math.canonicalizeParametricFamilies,
      polynomialSolve: raw.polynomialSolve,
      trigonometricSolve: raw.trigonometricSolve
    } as never);
    const cases = corpus('compound-trigonometric-parity.json');
    expect(cases.length).toBeGreaterThan(50);
    const lines = cases.map((entry) => {
      const result = engine.solve(math.parseEquation(entry.equation), entry.target);
      return `${label(entry)} => ${JSON.stringify({
        ...summary(result),
        families: familyValues(result, {a: 2, b: 3, c: 1.5})
      })}`;
    });
    await record('compound-trigonometric', lines);
  }, 120_000);

  it('dispatch: result semantics and dispatch traces under each option set', async () => {
    const optionSets: readonly SolveOptions[] = [
      {},
      {diagnostics: true},
      {domain: 'complex'},
      {numericFallback: true, interval: {lower: -4, upper: 4}, diagnostics: true},
      {conditions: 'all'}
    ];
    const cases = corpus('dispatch-parity.json');
    expect(cases.length).toBeGreaterThan(100);
    const lines = cases.flatMap((entry) => optionSets.map((options) => {
      const result = attempt(() => math.solveEquation(entry.equation, entry.target, options));
      const value = typeof result === 'string' ? result : JSON.stringify({
        ...summary(result),
        dispatch: result.diagnostics?.steps
          .filter((step) => step.stage === 'dispatch')
          .map((step) => `${step.rule}:${step.outcome}`)
      });
      return `${label(entry, options)} => ${value}`;
    }));
    await record('dispatch', lines);
  }, 300_000);
});
