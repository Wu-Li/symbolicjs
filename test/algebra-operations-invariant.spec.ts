import {all, create} from 'mathjs';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import type {AlgebraOperationResult} from '../src/index.js';

// E2.5 (review 2, item 3): an invariant failure inside factorRational is never thrown to the caller.

const control = vi.hoisted(() => ({mode: 'real' as 'real' | 'throws' | 'wrong'}));

vi.mock('../src/algebra/factor-rational.js', async (importActual) => {
  const actual = await importActual<typeof import('../src/algebra/factor-rational.js')>();
  return {
    ...actual,
    factorRational: (f: readonly bigint[], options?: Parameters<typeof actual.factorRational>[1]) => {
      if (control.mode === 'throws') throw new RangeError('invariant');
      if (control.mode === 'wrong') {
        // A factorization that does not multiply back to the input.
        return {kind: 'factored' as const, content: 1n, factors: [{factor: Object.freeze([-7n, 0n, 1n]), multiplicity: 1}]};
      }
      return actual.factorRational(f, options);
    }
  };
});

const {importsymbolicjs} = await import('../src/index.js');
const math = importsymbolicjs(create(all!)) as unknown as Record<string, (e: string, o?: object) => AlgebraOperationResult>;

describe('E2.5 invariant failures at the public boundary', () => {
  beforeEach(() => { control.mode = 'real'; });

  it('returns verification-failed for a thrown RangeError and for a factorization that does not multiply back', () => {
    expect(math.factor!('(x^2-2)*(x^2-3)').kind).toBe('expression');
    for (const mode of ['throws', 'wrong'] as const) {
      control.mode = mode;
      expect(math.factor!('(x^2-2)*(x^2-3)'), mode).toEqual({kind: 'unsupported', reason: 'verification-failed'});
      expect(math.apart!('1/((x^2-2)*(x^2-3))'), mode).toEqual({kind: 'unsupported', reason: 'verification-failed'});
    }
    control.mode = 'real';
    expect(math.factor!('(x^2-2)*(x^2-3)').kind).toBe('expression');
  });
});

describe('E2.5 names', () => {
  it('collides with no MathJS 15 name', () => {
    const plain = create(all!);
    for (const name of ['expand', 'factor', 'cancel', 'together', 'apart']) {
      expect(Object.hasOwn(plain, name), name).toBe(false);
    }
  });
});
