import {all, create} from 'mathjs';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import type {RationalFactorization} from '../src/algebra/factor-rational.js';
import type {SolveOptions, SolveResult} from '../src/index.js';

// E2.4b invariant seam (B2): a mocked factorRational returns bad factorizations or throws.
// The solver must leave only that cofactor unsplit, so the result equals the pre-split one.

const control = vi.hoisted(() => ({
  mode: 'real' as 'real' | 'wrong-product' | 'linear' | 'repeated' | 'content' | 'throws',
  calls: 0
}));

vi.mock('../src/algebra/factor-rational.js', async (importActual) => {
  const actual = await importActual<typeof import('../src/algebra/factor-rational.js')>();
  return {
    ...actual,
    factorRational: (f: readonly bigint[], options?: Parameters<typeof actual.factorRational>[1]): RationalFactorization => {
      control.calls += 1;
      const factor = (...c: number[]) => Object.freeze(c.map(BigInt));
      switch (control.mode) {
        case 'wrong-product': return {kind: 'factored', content: 1n, factors: [{factor: factor(-2, 0, 1), multiplicity: 1}, {factor: factor(-3, 0, 1), multiplicity: 1}]};
        case 'linear': return {kind: 'factored', content: 1n, factors: [{factor: factor(-1, 1), multiplicity: 1}, {factor: factor(1, 1), multiplicity: 1}]};
        case 'repeated': return {kind: 'factored', content: 1n, factors: [{factor: factor(-2, 0, 1), multiplicity: 2}]};
        case 'content': return {kind: 'factored', content: 2n, factors: [{factor: Object.freeze([...f]), multiplicity: 1}]};
        case 'throws': throw new RangeError('invariant');
        default: return actual.factorRational(f, options);
      }
    }
  };
});

const {importsymbolicjs} = await import('../src/index.js');
const math = importsymbolicjs(create(all!));
const solve = (source: string, options: SolveOptions = {}): SolveResult =>
  (math as unknown as {polynomialSolve: (e: unknown, t: string, o?: SolveOptions) => SolveResult})
    .polynomialSolve(math.parseEquation(source), 'x', {diagnostics: true, ...options});
const steps = (r: SolveResult) => (r.diagnostics?.steps ?? []).map((s) => (s as {outcome: string}).outcome);

const THREE = '(x^2-2)*(x^2-3)*(x^2-5) =:= 0';

describe('E2.4b invariant failures leave the cofactor unsplit', () => {
  beforeEach(() => { control.mode = 'real'; control.calls = 0; });

  it('matches the pre-split result for every bad factorization and a thrown RangeError', () => {
    control.mode = 'throws';
    const baseline = solve(THREE);
    expect(baseline.kind).toBe('partial');
    for (const mode of ['wrong-product', 'linear', 'repeated', 'content'] as const) {
      control.mode = mode;
      const result = solve(THREE);
      expect(result.kind, mode).toBe('partial');
      expect(steps(result), mode).toEqual(['factorization-invariant-failed']);
      expect((result as unknown as {solutions: unknown[]}).solutions.length).toBe(6);
    }
    control.mode = 'throws';
    expect(steps(baseline)).toEqual(['factorization-invariant-failed']);
    control.mode = 'real';
    expect(solve(THREE).kind).toBe('finite');
  });

  it('does not call factorRational for real quartics, cubics or complex cubics', () => {
    for (const [source, options] of [
      ['(x^2-2)*(x^2-3) =:= 0', {}],
      ['(x^2+x+1)*(x^2-3) =:= 0', {}],
      ['x^3-2 =:= 0', {domain: 'complex' as const}],
      ['x^4-x-1 =:= 0', {}]
    ] as const) {
      solve(source, options);
    }
    expect(control.calls).toBe(0);
    solve('(x^2+1)*(x^2+2) =:= 0', {domain: 'complex'});
    expect(control.calls).toBe(1);
  });
});
