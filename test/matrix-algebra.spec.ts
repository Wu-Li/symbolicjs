import {all, create} from 'mathjs';
import {describe, expect, it} from 'vitest';
import {algebraDependencies, importsymbolicjs, importDependencies} from '../src/index.js';
import type {MatrixInput, MatrixOptions, MatrixResult, RankResult, RrefResult} from '../src/index.js';
import {exactRationalValue} from '../src/core/exact-rational.js';

const math = importsymbolicjs(create(all!));
const expression = <T extends MatrixResult>(r: T): Extract<T, {kind: 'expression'}> => {
  if (r.kind !== 'expression') throw new Error(r.kind);
  return r as Extract<T, {kind: 'expression'}>;
};
const rank = (m: MatrixInput, options?: MatrixOptions): Extract<RankResult, {kind: 'value'}> => {
  const r = math.rank(m, options);
  if (r.kind !== 'value') throw new Error(r.kind);
  return r;
};
const rref = (m: MatrixInput): Extract<RrefResult, {kind: 'expression'}> => expression(math.rref(m));
const determinant = (m: MatrixInput, options?: MatrixOptions) => expression(math.determinant(m, options));
const inverse = (m: MatrixInput, options?: MatrixOptions) => expression(math.inverse(m, options));

function determinantOracle(matrix: readonly (readonly bigint[])[]): bigint {
  if (!matrix.length) return 1n;
  return matrix[0]!.reduce((total, entry, j) => total + (j % 2 ? -entry : entry) *
    determinantOracle(matrix.slice(1).map((row) => row.filter((_value, k) => k !== j))), 0n);
}

describe('exact matrix operations', () => {
  it('uses the signed last Bareiss pivot and agrees with cofactor expansion', () => {
    expect(determinant([[2, 0, 0], [0, 3, 0], [0, 0, 5]]).value.toString()).toBe('30');
    expect(determinant([[0, 2], [1, 3]]).value.toString()).toBe('-2');
    for (let seed = 0; seed < 27; seed++) {
      const values = Array.from({length: 3}, (_a, i) => Array.from({length: 3}, (_b, j) =>
        BigInt(((seed + i * i + i * j * seed + j ** 3 * (seed + 1)) % 7) - 3)));
      expect(exactRationalValue(determinant(values).value)).toEqual({numerator: determinantOracle(values), denominator: 1n});
    }
    expect(determinant([[1, 2], [2, 4]]).value.toString()).toBe('0');
    expect(determinant([]).value.toString()).toBe('1');
  });

  it('accepts exact configured numeric values and retains nested original holes', () => {
    expect(determinant(math.matrix([[1, 2], [3, 4]])).value.toString()).toBe('-2');
    expect(determinant(math.parse('[[1/3, 0], [0, 3/7]]') as MatrixInput).value.toString()).toBe('1 / 7');
    const big = determinant([[math.bignumber('9007199254740993'), 0], [0, math.fraction(1, 3)]]);
    expect(exactRationalValue(big.value)).toEqual({numerator: 3002399751580331n, denominator: 1n});
    expect(determinant([[0.1]]).value.toString()).toBe('1 / 10');
    expect(determinant([['1/(1/a)']]).value.toString()).toBe('a');
    expect(determinant([['1/(1/a)']]).assumed?.map((c) => c.expression.toString())).toEqual(['a']);
    expect(determinant([['(1/a)^0']]).assumed?.map((c) => c.expression.toString())).toEqual(['a']);
    expect(determinant([['a^((2^53+1)-2^53)']]).value.toString()).toBe('a');
    expect(determinant([['a^-2']]).value.toString()).toBe('1 / a ^ 2');
    expect(math.determinant([['a/(a-a)']])).toMatchObject({kind: 'unsupported', reason: 'undefined-entry'});
    expect(math.determinant([['a/a']], {assumptions: ['a==0']})).toMatchObject({kind: 'unsupported', reason: 'undefined-entry'});
  });

  it('emits exact inverses with only the determinant guard and the input domain', () => {
    expect(inverse([[1, 2], [3, 4]]).value.toString()).toBe('[[-2, 1], [3 / 2, -1 / 2]]');
    expect(inverse([['a', 1], [1, 0]]).conditions).toEqual([]);
    expect(inverse([['a', 1], [1, 0]]).value.toString()).toBe('[[0, 1], [1, -a]]');
    expect(inverse([['a/a']]).assumed?.map((c) => c.expression.toString())).toEqual(['a']);
    expect(inverse([['1/a']]).value.toString()).toBe('[[a]]');
    const symbolic = inverse([['a', 'b'], ['c', 'd']], {conditions: 'all', diagnostics: true});
    expect(symbolic.conditions.map((c) => c.expression.toString())).toEqual(['a * d - b * c']);
    expect(symbolic.excluded?.[0]?.conditions[0]?.kind).toBe('zero');
    expect(symbolic.steps).toMatchObject([{rule: 'matrix-inverse'}]);
    const numeric = symbolic.value.evaluate({a: 1, b: 2, c: 3, d: 4});
    expect(math.multiply([[1, 2], [3, 4]], numeric).toArray()).toEqual([[1, 0], [0, 1]]);
    expect(math.inverse([[1, 2], [2, 4]])).toMatchObject({kind: 'unsupported', reason: 'singular'});
    expect(inverse([]).value.toString()).toBe('[]');
  });

  it('returns rank certificates and exact nullspace bases for rectangular matrices', () => {
    const a = [[0, 1, 2], [1, 0, 3]];
    const b = [...a].reverse();
    expect(rref(a)).toMatchObject({pivots: [0, 1]});
    expect(rref(a).value.toString()).toBe('[[1, 0, 3], [0, 1, 2]]');
    expect(rref(a).value.toString()).toBe(rref(b).value.toString());
    expect(rank(a).value).toBe(rank(b).value);
    expect(expression(math.nullspace(a)).value.toString()).toBe('[[-3, -2, 1]]');
    expect(expression(math.nullspace(b)).value.toString()).toBe('[[-3, -2, 1]]');
    expect(expression(math.nullspace([[1, 2, 3], [2, 4, 6]])).value.toString()).toBe('[[-2, 1, 0], [-3, 0, 1]]');
    expect(expression(math.nullspace([[0, 0]])).value.toString()).toBe('[[1, 0], [0, 1]]');
    expect(rank([[0, 0], [0, 0]]).value).toBe(0);
    expect(rank([[], []]).value).toBe(0);
    expect(rref([[0, 0, 0], [0, 1, 3]]).pivots).toEqual([1]);
  });

  it('reports generic and specialized ranks without treating residual equalities as generic', () => {
    const matrix = [[1, 0], [0, 'a']];
    expect(rank(matrix)).toMatchObject({value: 2, conditions: [], assumed: [{kind: 'nonzero'}]});
    const all = rank(matrix, {conditions: 'all'});
    expect(all.conditions).toMatchObject([{kind: 'nonzero'}]);
    expect(all.excluded?.[0]?.specialization?.toString()).toBe('a == 0');
    for (const conditions of ['all', 'generic'] as const) {
      expect(rank(matrix, {conditions, assumptions: ['a==0']})).toMatchObject({value: 1, conditions: []});
      expect(rank(matrix, {conditions, assumptions: ['a!=0']})).toMatchObject({value: 2, conditions: []});
      expect(rank([['a', 'b'], [0, 1]], {conditions, assumptions: ['0==a']})).toMatchObject({value: 1, conditions: []});
      const partial = math.rank([['a']], {conditions, assumptions: ['a*b==0']});
      expect(partial).toMatchObject({kind: 'partial', rankLowerBound: 0, unresolved: [{kind: 'nonzero'}]});
    }
    expect(rank([['a-2']], {assumptions: ['2==a']}).value).toBe(0);
    expect(rank([['a-2']], {assumptions: ['a==2']}).value).toBe(0);
    expect(() => math.rank([['a']], {assumptions: ['a==0', 'a==1']})).toThrow(TypeError);
    expect(() => math.rank([['a']], {assumptions: ['a==1', 'a==0']})).toThrow(TypeError);
    expect(math.rank([['a*b']], {assumptions: ['a*b==0']})).toMatchObject({kind: 'partial', unresolved: [{kind: 'zero'}]});
  });

  it('validates bounds and returns typed failures and reusable retries', () => {
    expect(() => math.rank([[1], [1, 2]])).toThrow(TypeError);
    expect(() => math.rank([1, 2] as unknown as MatrixInput)).toThrow(TypeError);
    expect(() => math.rank(math.matrix([1, 2]))).toThrow(TypeError);
    expect(() => math.rank([[1]], {limits: {work: -1}})).toThrow(RangeError);
    expect(math.determinant([[1, 2]])).toMatchObject({kind: 'unsupported', reason: 'non-square'});
    expect(math.rref([[1]], {domain: 'complex'})).toMatchObject({kind: 'unsupported', reason: 'complex-domain'});
    expect(math.rank([['sqrt(a)']])).toMatchObject({kind: 'unsupported', reason: 'unsupported-entry'});
    expect(math.rank([['a^(1+1e-17)']])).toMatchObject({kind: 'unsupported', reason: 'unsupported-entry'});
    expect(math.rank([['a^257']])).toMatchObject({kind: 'limit', limit: 'algebra-degree'});
    expect(math.rank([['a+b']], {limits: {variables: 1}})).toMatchObject({kind: 'limit', limit: 'algebra-variables'});
    expect(math.rank([[1]], {limits: {rows: 0}})).toMatchObject({kind: 'limit', limit: 'algebra-degree'});
    expect(math.inverse([[1, 2], [3, 4]], {limits: {work: 30}})).toMatchObject({kind: 'limit', limit: 'polynomial-work'});
    expect(inverse([[1, 2], [3, 4]]).kind).toBe('expression');
  });

  it('agrees across installs, revives ArrayNodes, and preserves caller inputs', () => {
    const group = importDependencies(create(all!), algebraDependencies);
    const input = Object.freeze([Object.freeze([1, 2]), Object.freeze([3, 4])]);
    const result = expression(group.inverse(input));
    expect(result.value.toString()).toBe(inverse(input).value.toString());
    const revived = group.symbolic.math.revive<{toString(): string}>(JSON.stringify(result.value));
    expect(revived.toString()).toBe(result.value.toString());
    expect(input).toEqual([[1, 2], [3, 4]]);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.conditions)).toBe(true);
    expect(Object.isFrozen(rref(input).pivots)).toBe(true);
  });
});
