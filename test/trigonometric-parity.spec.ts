import {readFileSync} from 'node:fs';
import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import type {ParametricFamily, SolveResult} from '../src/index.js';
import {TrigonometricEngine} from '../src/trigonometric.js';
import {LegacyTrigonometricEngine} from './support/legacy-trigonometric.js';
import {summarizeSolveResult} from './support/semantic-result.js';

/**
 * Chapter 12 dual-run parity: the isolated trigonometric engine, which now uses
 * shared affine views and hygienic atom binding instead of degree-1 polynomial
 * solves over a placeholder, must match the frozen legacy engine on every corpus
 * equation: semantics, family values at sample bindings, and condition kinds.
 */
const corpus: {cases: {equation: string; target: string}[]} = JSON.parse(
  readFileSync(new URL('./fixtures/trigonometric-parity.json', import.meta.url), 'utf8')
);

describe('Chapter 12 trigonometric parity', () => {
  it('matches the legacy engine on every corpus equation', () => {
    const math = importsymbolicjs(create(all!));
    const dependencies = {
      ConstantNode: math.ConstantNode,
      EqualityNode: math.EqualityNode,
      FunctionNode: math.FunctionNode,
      OperatorNode: math.OperatorNode,
      SymbolNode: math.SymbolNode,
      canonicalizeParametricFamilies: math.canonicalizeParametricFamilies,
      polynomialSolve: (math as unknown as {polynomialSolve: unknown}).polynomialSolve,
      symbolicKernel: math.symbolicKernel
    } as never;
    const legacy = new LegacyTrigonometricEngine(dependencies);
    const current = new TrigonometricEngine(dependencies);
    const scope = {a: 2, b: 3, c: 0.5};
    const snapshot = (result: SolveResult) => {
      const {valueIdentities: _presentation, ...summary} =
        summarizeSolveResult(result) as unknown as Record<string, unknown>;
      const families = (result as {families?: readonly ParametricFamily[]}).families;
      return JSON.stringify({
        ...summary,
        reason: (result as {reason?: string}).reason,
        limit: (result as {limit?: string}).limit,
        families: families?.map((family) => {
          const at = (integer: number) => {
            try {
              const value = math.instantiateFamily(family, {[family.parameters[0]!.name]: integer});
              return math.format(value.evaluate(scope), 9);
            } catch {
              return 'undefined';
            }
          };
          return `${at(0)},${at(1)} [${family.conditions.map((condition) => condition.kind).sort().join(',')}]`;
        }).sort()
      });
    };
    const differences: string[] = [];

    expect(corpus.cases.length).toBeGreaterThan(80);
    for (const {equation, target} of corpus.cases) {
      const parsed = math.parseEquation(equation);
      const before = snapshot(legacy.solve(parsed, target));
      const after = snapshot(current.solve(parsed, target));
      if (before !== after) differences.push(`${equation}\n  ${before}\n  ${after}`);
    }

    expect(differences).toEqual([]);
  }, 120_000);
});
