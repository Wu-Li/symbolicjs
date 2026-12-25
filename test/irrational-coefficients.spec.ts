import {readFileSync} from 'node:fs';
import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import {collect} from './support/irrational-cases.js';

const fixture = JSON.parse(readFileSync(
  new URL('./fixtures/irrational-coefficients.json', import.meta.url), 'utf8'
)) as Record<string, unknown>;

// The rows that differ from 351126a by design: a limit met while computing an
// irrational coefficient, and a value that rounding made wrong.
const refused = new Set<string>(['expand', 'factor', 'cancel', 'together', 'apart']
  .flatMap((operation) => [
    `${operation} (pi - 3141592653589793/10^15)*x + x`,
    `${operation} (x+pi)^6 {"limits":{"maximumRebuildNodes":200}}`
  ]));

describe('an irrational coefficient', () => {
  it('leaves every other outcome as 351126a returned it', {timeout: 240_000}, () => {
    const actual = collect(importsymbolicjs(create(all!)) as never);
    expect(Object.keys(actual)).toEqual(Object.keys(fixture));
    const different = Object.keys(fixture).filter((name) => JSON.stringify(actual[name]) !== JSON.stringify(fixture[name]));
    expect(different.filter((name) => !refused.has(name))).toEqual([]);
    for (const name of refused) {
      expect(actual[name]).toMatchObject({kind: 'unsupported', reason: 'non-rational-coefficients'});
    }
  });
});
