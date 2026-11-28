import {readFileSync} from 'node:fs';
import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import type {SolveOptions, SolveResult} from '../src/index.js';
import {PolynomialEngine} from '../src/polynomial.js';
import {LegacyPolynomialEngine} from './support/legacy-polynomial.js';
import {summarizeSolveResult} from './support/semantic-result.js';

/**
 * Chapter 10a dual-run parity: the polynomial engine built on shared exact views
 * must match the frozen legacy engine's semantics and solution values on every
 * corpus equation. Presentation may differ (exact constant folding, print-safe
 * grouping); every printed value must re-parse to the value of its node.
 */
const corpus: {cases: {equation: string; target: string; options: SolveOptions}[]} = JSON.parse(
  readFileSync(new URL('./fixtures/polynomial-parity.json', import.meta.url), 'utf8')
);

type Solved = {solutions?: readonly {value: import('mathjs').MathNode}[]};

describe('Chapter 10a polynomial parity', () => {
  it('matches the legacy engine semantically and numerically on every corpus equation', () => {
    const math = importsymbolicjs(create(all!));
    const dependencies = {
      ConstantNode: math.ConstantNode,
      complex: math.complex,
      EqualityNode: math.EqualityNode,
      FunctionNode: math.FunctionNode,
      OperatorNode: math.OperatorNode,
      simplify: math.simplify,
      SymbolNode: math.SymbolNode,
      symbolicKernel: math.symbolicKernel
    } as never;
    const legacy = new LegacyPolynomialEngine(dependencies);
    const current = new PolynomialEngine(dependencies);
    const semantics = (result: SolveResult) => {
      const {valueIdentities: _presentation, ...summary} =
        summarizeSolveResult(result) as unknown as Record<string, unknown>;
      return JSON.stringify({...summary, reason: (result as {reason?: string}).reason});
    };
    const scope = {a: 2, b: 3, c: 5};
    const numeric = (node: import('mathjs').MathNode) => math.format(node.evaluate(scope), 12);
    const failures: string[] = [];

    expect(corpus.cases.length).toBeGreaterThan(200);
    for (const {equation, target, options} of corpus.cases) {
      const parsed = math.parseEquation(equation);
      const before = legacy.solve(parsed, target, options);
      const after = current.solve(parsed, target, options);
      if (semantics(before) !== semantics(after)) {
        failures.push(`semantics ${equation}: ${semantics(before)} -> ${semantics(after)}`);
        continue;
      }
      const left = (before as Solved).solutions ?? [];
      const right = (after as Solved).solutions ?? [];
      for (let index = 0; index < right.length; index += 1) {
        const value = right[index]!.value;
        let printed: string;
        try {
          printed = math.format(math.evaluate(value.toString(), scope), 12);
        } catch {
          printed = 'unparseable';
        }
        let expected: string;
        try {
          expected = numeric(value);
        } catch {
          continue;
        }
        if (printed !== expected) failures.push(`round-trip ${equation}: ${value} -> ${printed} != ${expected}`);
        if (left[index] && numeric(left[index]!.value) !== expected) {
          failures.push(`value ${equation}: ${left[index]!.value} != ${value}`);
        }
      }
    }

    expect(failures).toEqual([]);
  }, 120_000);
});
