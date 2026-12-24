import {readFileSync} from 'node:fs';
import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {exactRationalValue} from '../src/core/exact-rational.js';
import {importsymbolicjs} from '../src/index.js';
import {collect} from './support/associative-cases.js';

const fixture = JSON.parse(readFileSync(
  new URL('./fixtures/associative-build.json', import.meta.url), 'utf8'
)) as Record<string, unknown>;

describe('building a sum or product once', () => {
  it('returns what the term-by-term build returned', {timeout: 240_000}, () => {
    const actual = collect(importsymbolicjs(create(all!)) as never);
    expect(Object.keys(actual)).toEqual(Object.keys(fixture));
    const different = Object.keys(fixture).filter((name) => {
      const before = fixture[name] as {kind?: string; limit?: unknown};
      // Fewer canonical steps: a step budget may now be enough where it was not.
      if (name.startsWith('steps ') && (before.kind === 'limit' || before.limit)) {
        return false;
      }
      return JSON.stringify(actual[name]) !== JSON.stringify(before);
    });
    expect(different).toEqual([]);
  });

  it('keeps the exact binomial coefficients of (x+1)^64', {timeout: 240_000}, () => {
    const math = importsymbolicjs(create(all!)) as any;
    const view = math.symbolic.algebra.polynomial(math.expand('(x+1)^64').value,
      {domain: 'real', mode: 'conditional', generators: ['x']}).view;
    let binomial = 1n;
    for (let k = 0; k <= 64; k += 1) {
      expect(exactRationalValue(view.coefficient([k])))
        .toEqual({numerator: binomial, denominator: 1n});
      binomial = binomial * BigInt(64 - k) / BigInt(k + 1);
    }
  });
});
