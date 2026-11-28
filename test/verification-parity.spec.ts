import {readFileSync} from 'node:fs';
import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {importsymbolicjs} from '../src/index.js';
import type {SolveOptions} from '../src/index.js';
import {SymbolicKernel} from '../src/kernel.js';
import {LegacySymbolicKernel} from './support/legacy-verify.js';
import {summarizeSolveResult} from './support/semantic-result.js';

/**
 * Chapter 9 dual-run parity: every permanent fixture is solved with the frozen
 * legacy verifier and with the shared verification service. The only accepted
 * solver-level differences are the documented divergence inventory in
 * docs/architecture-migration/chapter-9.md. Any new difference fails this test.
 */
interface FixtureCase {
  readonly equation: string;
  readonly target: string;
  readonly options?: SolveOptions;
}

const FIXTURES = [
  'fixtures/baseline.json',
  'fixtures/conformance.json',
  'fixtures/architecture-migration-baseline.json'
];

/** Equations the old verifier could not prove but the shared verifier can. */
const ADDITIONAL: readonly FixtureCase[] = [
  {equation: 'a*x =:= b', target: 'x'},
  {equation: 'a*x + b*x =:= c', target: 'x'},
  {equation: 'x/a =:= b', target: 'x'},
  {equation: 'a/x =:= b', target: 'x'},
  {equation: '(x-a)^3 =:= 0', target: 'x'},
  {equation: '(x*x*x - 6*x*x + 11*x - 6)/a =:= 0', target: 'x'},
  {equation: 'sin(3*x - 1) =:= 1/2', target: 'x'},
  {equation: 'log(x, b) =:= y', target: 'x'},
  {equation: 'x =:= abs(a)', target: 'x'}
];

/** The accepted inventory: case id -> fields that changed and their new values. */
const ACCEPTED_DIVERGENCE: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
  'a*x =:= b|x': {verificationStatuses: ['proven']},
  'a*x + b*x =:= c|x': {verificationStatuses: ['proven']},
  'x/a =:= b|x': {kind: 'finite', verificationStatuses: ['proven'], reason: undefined},
  'a/x =:= b|x': {verificationStatuses: ['proven']},
  '(x-a)^3 =:= 0|x': {kind: 'finite', verificationStatuses: ['proven'], reason: undefined},
  // The approximate numeric root stays inconclusive; the exact roots 2 and 3 are
  // now proven through the rational cross-product stage.
  '(x*x*x - 6*x*x + 11*x - 6)/a =:= 0|x': {verificationStatuses: ['inconclusive', 'proven']}
};

function loadCases(): readonly FixtureCase[] {
  const cases = new Map<string, FixtureCase>();
  for (const path of FIXTURES) {
    const data: unknown = JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
    const records = Array.isArray(data)
      ? data
      : Object.values(data as Record<string, unknown>).find(Array.isArray) ?? [];
    for (const record of records as FixtureCase[]) {
      if (typeof record?.equation === 'string' && typeof record.target === 'string') {
        cases.set(`${record.equation}|${record.target}|${JSON.stringify(record.options ?? {})}`, record);
      }
    }
  }
  for (const record of ADDITIONAL) {
    cases.set(`${record.equation}|${record.target}|{}`, record);
  }
  return [...cases.values()];
}

function summarize(
  math: ReturnType<typeof importsymbolicjs>,
  record: FixtureCase
): Record<string, unknown> {
  try {
    const result = math.solveEquation(record.equation, record.target, record.options);
    return {
      ...summarizeSolveResult(result) as unknown as Record<string, unknown>,
      reason: (result as {reason?: string}).reason
    };
  } catch (error) {
    return {threw: String(error)};
  }
}

describe('Chapter 9 verification parity', () => {
  it('limits solver-level differences to the documented divergence inventory', () => {
    const math = importsymbolicjs(create(all!));
    const legacy = new LegacySymbolicKernel({
      OperatorNode: math.OperatorNode,
      simplifyCore: math.simplifyCore,
      symbolic: math.symbolic
    } as never);
    const shared = SymbolicKernel.prototype.verify;
    const kernel = math.symbolicKernel as SymbolicKernel & {verify: SymbolicKernel['verify']};
    const differences: Record<string, Record<string, unknown>> = {};

    for (const record of loadCases()) {
      kernel.verify = legacy.verify.bind(legacy);
      const before = summarize(math, record);
      kernel.verify = shared;
      const after = summarize(math, record);
      const changed = Object.fromEntries(Object.keys({...before, ...after})
        .filter((key) => key !== 'familyCount')
        .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
        .map((key) => [key, after[key]]));
      if (Object.keys(changed).length > 0) {
        differences[`${record.equation}|${record.target}`] = changed;
      }
    }
    delete (kernel as {verify?: unknown}).verify;

    expect(differences).toEqual(ACCEPTED_DIVERGENCE);
  }, 120_000);
});
