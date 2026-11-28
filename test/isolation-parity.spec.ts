import {readFileSync} from 'node:fs';
import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import type {SolveResult} from '../src/index.js';
import {IsolationEngine} from '../src/isolate.js';
import {LegacyIsolationEngine} from './support/legacy-isolate.js';
import {summarizeSolveResult} from './support/semantic-result.js';

/**
 * Chapter 11 dual-run parity: the rule-based isolation engine must reproduce the
 * frozen queue-based engine exactly on the parity corpus, including printed
 * solution values and conditions.
 */
const corpus: {cases: {equation: string; target: string}[]} = JSON.parse(
  readFileSync(new URL('./fixtures/isolation-parity.json', import.meta.url), 'utf8')
);

function snapshot(result: SolveResult): unknown {
  const solutions = (result as {solutions?: readonly {value: {toString(): string};
    conditions: readonly {kind: string; expression: {toString(): string}}[]}[]}).solutions;
  return {
    ...summarizeSolveResult(result) as unknown as Record<string, unknown>,
    reason: (result as {reason?: string}).reason,
    limit: (result as {limit?: string}).limit,
    values: solutions?.map((solution) => `${solution.value} [${solution.conditions
      .map((condition) => `${condition.kind}:${condition.expression}`).join(', ')}]`)
  };
}

describe('Chapter 11 isolation parity', () => {
  it('matches the legacy engine on every corpus equation', () => {
    const math = importsymbolicjs(create(all!));
    const dependencies = {
      ConstantNode: math.ConstantNode,
      FunctionNode: math.FunctionNode,
      OperatorNode: math.OperatorNode,
      SymbolNode: math.SymbolNode,
      symbolicKernel: math.symbolicKernel
    } as never;
    const legacy = new LegacyIsolationEngine(dependencies);
    const current = new IsolationEngine(dependencies);
    const differences: string[] = [];

    expect(corpus.cases.length).toBeGreaterThan(100);
    for (const {equation, target} of corpus.cases) {
      const parsed = math.parseEquation(equation);
      const before = JSON.stringify(snapshot(legacy.solve(parsed, target)));
      const after = JSON.stringify(snapshot(current.solve(parsed, target)));
      if (before !== after) differences.push(`${equation} | ${target}\n  ${before}\n  ${after}`);
    }

    expect(differences).toEqual([]);
  }, 120_000);
});
