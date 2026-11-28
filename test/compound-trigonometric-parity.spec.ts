import {readFileSync} from 'node:fs';
import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import type {ParametricFamily, SolveResult} from '../src/index.js';
import {CompoundTrigonometricEngine} from '../src/compound-trigonometric.js';
import {LegacyCompoundTrigonometricEngine} from './support/legacy-compound-trigonometric.js';
import {summarizeSolveResult} from './support/semantic-result.js';

/**
 * Chapter 12 dual-run parity for compound trigonometric normalization, which now
 * applies the shared named rule pack through the rewrite engine instead of a
 * private rewrite function.
 */
const corpus: {cases: {equation: string; target: string}[]} = JSON.parse(
  readFileSync(new URL('./fixtures/compound-trigonometric-parity.json', import.meta.url), 'utf8')
);

/**
 * Accepted divergence: the shared matcher treats parentheses transparently, so
 * the existing cancellation identity now also applies to `sin(x) + (-sin(x))`,
 * which the parenthesis-sensitive legacy check missed.
 */
const ACCEPTED = new Set(['sin(x) + (-sin(x)) + tan(x) =:= 1']);

describe('Chapter 12 compound trigonometric parity', () => {
  it('matches the legacy engine on every corpus equation', () => {
    const math = importsymbolicjs(create(all!));
    const extra = math as unknown as {polynomialSolve: unknown; trigonometricSolve: unknown};
    const dependencies = {
      ConstantNode: math.ConstantNode,
      EqualityNode: math.EqualityNode,
      FunctionNode: math.FunctionNode,
      OperatorNode: math.OperatorNode,
      SymbolNode: math.SymbolNode,
      canonicalizeParametricFamilies: math.canonicalizeParametricFamilies,
      polynomialSolve: extra.polynomialSolve,
      trigonometricSolve: extra.trigonometricSolve,
      symbolicKernel: math.symbolicKernel
    } as never;
    const legacy = new LegacyCompoundTrigonometricEngine(dependencies);
    const current = new CompoundTrigonometricEngine(dependencies);
    const scope = {a: 2, b: 3, c: 1.5};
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
              return math.format(math.instantiateFamily(family, {[family.parameters[0]!.name]: integer})
                .evaluate(scope), 9);
            } catch {
              return 'undefined';
            }
          };
          return `${at(0)},${at(1)} [${family.conditions.map((condition) => condition.kind).sort().join(',')}]`;
        }).sort()
      });
    };
    const differences: string[] = [];

    expect(corpus.cases.length).toBeGreaterThan(50);
    for (const {equation, target} of corpus.cases) {
      const parsed = math.parseEquation(equation);
      const before = snapshot(legacy.solve(parsed, target));
      const after = snapshot(current.solve(parsed, target));
      if (before !== after) differences.push(equation);
    }

    expect(differences).toEqual([...ACCEPTED]);
  }, 120_000);
});
