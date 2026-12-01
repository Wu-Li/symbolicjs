import {all, create} from 'mathjs';
import {expect, it} from 'vitest';
import {analysisDependencies, importDependencies} from '../src/index.js';
import corpus from './fixtures/local-analysis-conformance.json' with {type: 'json'};

const math = importDependencies(create(all!), analysisDependencies);
const revive = (input: string) => JSON.parse(JSON.stringify(math.parse(input), math.replacer), math.reviver);

it('certifies exact local analysis from revived inputs in an analysis-only install', () => {
  for (const {input, point, order, term} of corpus.series) {
    const result = math.series(revive(input), 'y', point, order);
    expect(result.kind, input).toBe('expression');
    if (result.kind !== 'expression') continue;
    const {exponent, logPower, coefficient} = result.series.terms[0]!;
    expect([exponent.numerator, exponent.denominator, logPower, coefficient.toString()], input).toEqual(term);
  }
  for (const {input, point, kind, reason, value} of corpus.limits) {
    const result = math.limit(revive(input), 'y', point);
    expect(result.kind, input).toBe(kind);
    if (result.kind === 'value') expect(result.value.toString(), input).toBe(value);
    if (result.kind === 'does-not-exist') expect(result.reason, input).toBe(reason);
  }
  for (const {input, classification} of corpus.singularities) {
    const result = math.singularities(revive(input), 'y');
    expect(result, input).toMatchObject({kind: 'points', points: [{classification}]});
  }
});
