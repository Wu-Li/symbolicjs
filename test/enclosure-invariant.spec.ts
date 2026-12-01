import {all, create} from 'mathjs';
import {describe, expect, it, vi} from 'vitest';

// E2.7b (review R1): an invariant failure inside isolation leaves the pre-E2.7b result.
vi.mock('../src/algebra/real-roots.js', () => ({
  isolateRealRoots: () => { throw new RangeError('forced invariant failure'); },
  refineRootInterval: () => { throw new RangeError('forced invariant failure'); }
}));

const {importsymbolicjs} = await import('../src/index.js');

describe('enclosure post-pass failure isolation', () => {
  it('returns the same partial result with no enclosures and an isolation-invariant step', () => {
    const math = importsymbolicjs(create(all!));
    const result = math.solveEquation('x^5 - x - 1 =:= 0', 'x', {diagnostics: true});
    expect(result).toMatchObject({kind: 'partial', reason: 'numeric-search-incomplete'});
    const solutions = 'solutions' in result ? result.solutions : [];
    expect(solutions).toHaveLength(1);
    expect(solutions[0]!.enclosure).toBeUndefined();
    expect(solutions[0]!.exact).toBe(false);
    expect((result.diagnostics?.steps ?? []).some((step) => step.outcome === 'isolation-invariant')).toBe(true);
  });
});
