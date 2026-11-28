import {readFileSync} from 'node:fs';
import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import type {SolveOptions, SolveResult} from '../src/index.js';
import {legacySolveEquation} from './support/legacy-solve.js';
import type {SolveDependencies} from './support/legacy-solve.js';
import {summarizeSolveResult} from './support/semantic-result.js';

/**
 * Chapter 13 dual-run parity: dispatch through the solver-strategy registry must
 * reproduce the frozen hard-coded dispatcher (result semantics and the diagnostic
 * dispatch trace) for every corpus equation under several option sets.
 */
const corpus: {cases: {equation: string; target: string}[]} = JSON.parse(
  readFileSync(new URL('./fixtures/dispatch-parity.json', import.meta.url), 'utf8')
);

const OPTION_SETS: readonly SolveOptions[] = [
  {},
  {diagnostics: true},
  {domain: 'complex'},
  {numericFallback: true, interval: {lower: -4, upper: 4}, diagnostics: true}
];

describe('Chapter 13 dispatch parity', () => {
  it('matches the hard-coded dispatcher on every corpus equation and option set', () => {
    const math = importsymbolicjs(create(all!));
    const raw = math as unknown as SolveDependencies;
    const legacyDependencies: SolveDependencies = {
      equationSymbols: raw.equationSymbols,
      parseEquation: raw.parseEquation,
      isolateEquation: raw.isolateEquation,
      polynomialSolve: raw.polynomialSolve,
      trigonometricSolve: raw.trigonometricSolve,
      compoundTrigonometricSolve: raw.compoundTrigonometricSolve,
      numericSolve: raw.numericSolve
    };
    const snapshot = (result: SolveResult | string) => {
      if (typeof result === 'string') return result;
      const {valueIdentities: _presentation, ...summary} =
        summarizeSolveResult(result) as unknown as Record<string, unknown>;
      return JSON.stringify({
        ...summary,
        reason: (result as {reason?: string}).reason,
        limit: (result as {limit?: string}).limit,
        dispatch: result.diagnostics?.steps
          .filter((step) => step.stage === 'dispatch')
          .map((step) => `${step.rule}:${step.outcome}`)
      });
    };
    const attempt = (solve: () => SolveResult) => {
      try {
        return solve();
      } catch (error) {
        return `threw ${String(error)}`;
      }
    };
    const differences: string[] = [];

    expect(corpus.cases.length).toBeGreaterThan(100);
    for (const {equation, target} of corpus.cases) {
      for (const options of OPTION_SETS) {
        const before = snapshot(attempt(() => legacySolveEquation(legacyDependencies, equation, target, options)));
        const after = snapshot(attempt(() => math.solveEquation(equation, target, options)));
        if (before !== after) {
          differences.push(`${equation} ${JSON.stringify(options)}\n  ${before}\n  ${after}`);
        }
      }
    }

    expect(differences).toEqual([]);
  }, 300_000);
});
