import {polyKey} from './exact-field.js';
import type {ExactField, Poly, RationalFunction} from './exact-field.js';

export type Matrix<T> = readonly (readonly T[])[];
type PivotChoice = {readonly row: number} | {readonly unresolved: Poly; readonly contextualZero: boolean} | undefined;
type Choose = (matrix: Matrix<Poly>, start: number, column: number) => PivotChoice;

interface Forward {
  readonly rows: Poly[][];
  readonly pivots: readonly number[];
  readonly selectedRows: readonly number[];
  readonly swaps: number;
  readonly last: Poly;
  readonly unresolved?: {readonly unresolved: Poly; readonly contextualZero: boolean};
}

/** Bareiss steps are exact polynomial identities. Only invertibility of the
 * corresponding row operation depends on a real pivot's nonzero condition. */
export function forward(
  input: Matrix<Poly>, width: number, f: ExactField, choose: Choose, transform?: RationalFunction[][]
): Forward {
  const rows = input.map((row) => [...row]);
  const rowNames = rows.map((_row, i) => i);
  const pivots: number[] = [];
  let previous = f.one;
  let swaps = 0;
  let unresolved: Forward['unresolved'];
  for (let column = 0; column < width && pivots.length < rows.length; column++) {
    const start = pivots.length;
    f.work.charge(rows.length - start + 1);
    const choice = choose(rows, start, column);
    if (!choice) continue;
    if ('unresolved' in choice) { unresolved = choice; break; }
    const {row} = choice;
    if (row !== start) {
      [rows[row], rows[start]] = [rows[start]!, rows[row]!];
      [rowNames[row], rowNames[start]] = [rowNames[start]!, rowNames[row]!];
      if (transform) [transform[row], transform[start]] = [transform[start]!, transform[row]!];
      swaps++;
    }
    const chosen = rows[start]!;
    const pivot = chosen[column]!;
    for (let i = start + 1; i < rows.length; i++) {
      const trailing = rows[i]!;
      const factor = trailing[column]!;
      for (let j = column + 1; j < width; j++) {
        trailing[j] = f.quotient(f.subtract(f.product(pivot, trailing[j]!), f.product(factor, chosen[j]!)), previous);
      }
      trailing[column] = f.zero;
      if (transform) {
        const scale = f.make(pivot, previous);
        const cross = f.make(factor, previous);
        transform[i] = transform[i]!.map((value, j) =>
          f.minus(f.times(scale, value), f.times(cross, transform[start]![j]!)));
      }
    }
    pivots.push(column);
    previous = pivot;
  }
  return {
    rows, pivots, selectedRows: rowNames.slice(0, pivots.length), swaps, last: previous,
    ...(unresolved ? {unresolved} : {})
  };
}

export function determinantPolynomial(input: Matrix<Poly>, field: ExactField): Poly {
  const n = input.length;
  const reduction = forward(input, n, field, (rows, start, col) => {
    const row = rows.findIndex((candidate, i) => i >= start && candidate[col]!.size > 0);
    return row < 0 ? undefined : {row};
  });
  if (reduction.pivots.length < n) return field.zero;
  return reduction.swaps % 2 ? field.negative(reduction.last) : reduction.last;
}

export function clearRows(input: Matrix<RationalFunction>, field: ExactField) {
  const scales = input.map((row) => row.reduce((scale, value) => field.product(scale, value.d), field.one));
  const rows = input.map((row, i) => row.map((value) =>
    field.product(value.n, field.quotient(scales[i]!, value.d))));
  return {scales, rows};
}

export function certifyRank(original: Matrix<Poly>, reduced: Forward, width: number, field: ExactField): void {
  const {selectedRows, pivots, last, rows, unresolved} = reduced;
  if (pivots.length) {
    const minor = selectedRows.map((i) => pivots.map((j) => original[i]![j]!));
    const certificate = determinantPolynomial(minor, field);
    if (!certificate.size || polyKey(certificate) !== polyKey(last)) throw new Error('Rank minor failed exact verification');
  }
  if (unresolved || pivots.length === Math.min(original.length, width)) return;
  if (rows.slice(pivots.length).some((row) => row.some((value) => value.size > 0))) {
    throw new Error('Rank upper-bound block is nonzero');
  }
}

export function dot(a: readonly RationalFunction[], b: readonly RationalFunction[], field: ExactField): RationalFunction {
  return a.reduce((sum, value, i) => field.plus(sum, field.times(value, b[i]!)), field.zeroValue);
}

export function toRref(
  original: Matrix<RationalFunction>, reduced: Forward, transform: RationalFunction[][], field: ExactField
): RationalFunction[][] {
  const rows = reduced.rows.map((row) => row.map((value) => field.make(value, field.one)));
  for (let i = reduced.pivots.length - 1; i >= 0; i--) {
    const col = reduced.pivots[i]!;
    const pivot = rows[i]![col]!;
    rows[i] = rows[i]!.map((value) => field.over(value, pivot));
    transform[i] = transform[i]!.map((value) => field.over(value, pivot));
    for (let k = 0; k < i; k++) {
      const factor = rows[k]![col]!;
      rows[k] = rows[k]!.map((value, j) => field.minus(value, field.times(factor, rows[i]![j]!)));
      transform[k] = transform[k]!.map((value, j) => field.minus(value, field.times(factor, transform[i]![j]!)));
    }
  }
  rows.forEach((row, i) => {
    if (row.findIndex((value) => value.n.size > 0) !== (reduced.pivots[i] ?? -1)) throw new Error('RREF pivot syntax failed');
    reduced.pivots.forEach((col, k) => {
      if (!field.equal(row[col]!, field.constant(i === k ? 1n : 0n))) throw new Error('RREF pivot column failed');
    });
    row.forEach((cell, j) => {
      if (!field.equal(dot(transform[i]!, original.map((r) => r[j]!), field), cell)) throw new Error('RREF row equivalence failed');
    });
  });
  return rows;
}

export function nullBasis(
  original: Matrix<RationalFunction>, rref: Matrix<RationalFunction>, pivots: readonly number[], width: number, field: ExactField
): RationalFunction[][] {
  const free = Array.from({length: width}, (_x, i) => i).filter((i) => !pivots.includes(i));
  return free.map((column, k) => {
    const vector = Array.from({length: width}, (_x, i) => field.constant(i === column ? 1n : 0n));
    pivots.forEach((index, row) => {
      const value = rref[row]![column]!;
      vector[index] = {n: field.negative(value.n), d: value.d};
    });
    if (free.some((j, i) => !field.equal(vector[j]!, field.constant(i === k ? 1n : 0n))) ||
        original.some((row) => dot(row, vector, field).n.size !== 0)) {
      throw new Error('Nullspace basis failed exact verification');
    }
    return vector;
  });
}
