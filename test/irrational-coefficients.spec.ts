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

  // Found by the code review: rounding, an instance's number type or a rebound
  // constant must never read as a proof. Each keeps what 351126a returned.
  const cancelling = [
    ['BigNumber', '2*pi*x/3 - (2/3)*pi*x + x'],
    ['number', '10^(-400)*pi*x - 10^(-200)*10^(-200)*pi*x + x'],
    ['number', '(x/10^200)^7*(10^200)^5*pi - 10^(-200)*10^(-200)*pi*x^7 + x'],
    ['number', '1e-200*1e-200*pi*((x/1e200)^(7+1e-20)*(1e100*x)^(7+1e-20)*(1e100*x)^(7+1e-20) - x^(7+1e-20)*x^(7+1e-20)*x^(7+1e-20)) + x']
  ] as const;

  it.each(cancelling)('keeps the value on a %s instance for %s', (number, source) => {
    const math = importsymbolicjs(create(all!, {number})) as any;
    const result = math.expand(source);
    expect(result.kind).toBe('expression');
    expect(result.value.toString()).toBe('x');
  });

  it('does not throw on a Fraction instance', () => {
    const math = importsymbolicjs(create(all!, {number: 'Fraction'})) as any;
    expect(math.expand('sqrt(2)*x')).toMatchObject({kind: 'unsupported', reason: 'non-rational-coefficients'});
  });

  it('judges pi only while the instance still means it', () => {
    const math = importsymbolicjs(create(all!)) as any;
    math.import({pi: 3}, {override: true});
    expect(math.expand('pi*x - 3*x + x').value.toString()).toBe('x');
  });
});
