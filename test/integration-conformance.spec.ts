import {all, create} from 'mathjs';
import {expect, it} from 'vitest';
import {analysisDependencies, importDependencies} from '../src/index.js';
import corpus from './fixtures/integration-conformance.json' with {type: 'json'};

const math = importDependencies(create(all!), analysisDependencies);
const revived = (input: string) => JSON.parse(JSON.stringify(math.parse(input), math.replacer), math.reviver);

it('preserves the integration certificates and heuristic error contract through analysis installation and node revival', () => {
  for (const {input, at, value, method} of corpus.antiderivatives) {
    const result = math.integrate(revived(input), 'y');
    expect(result, input).toMatchObject({kind: 'expression', method, verification: {status: 'proven'}});
    if (result.kind === 'expression') expect(result.value.evaluate({y: at}), input).toBeCloseTo(value, 12);
  }
  for (const {input, lower, upper, kind, value, reason} of corpus.definite) {
    const result = math.definiteIntegral(revived(input), 'y', lower, upper, {numericFallback: true});
    expect(result.kind, input).toBe(kind);
    if (result.kind === 'expression') {
      expect(result.verification.status).toBe('proven');
      expect(result.value.evaluate(), input).toBeCloseTo(value!, 12);
    }
    if (result.kind === 'divergent') {
      expect(result.reason, input).toBe(reason);
      expect(result.sign, input).toBeUndefined();
    }
  }
  for (const {input, lower, upper, value} of corpus.quadrature) {
    const result = math.quadrature(revived(input), 'y', lower, upper);
    expect(result, input).toMatchObject({kind: 'approximate', errorKind: 'heuristic', converged: true});
    if (result.kind === 'approximate') {
      expect(result.value, input).toBeCloseTo(value, 10);
      expect(result.errorEstimate).toBeGreaterThanOrEqual(0);
      expect(result.evaluations).toBeGreaterThan(0);
    }
  }
});
