import {MatrixLimit} from '../algebra/exact-field.js';
import type {Poly} from '../algebra/exact-field.js';
import {factorRational} from '../algebra/factor-rational.js';
import {totalDegree} from '../algebra/multivariate.js';
import {isolateRealRoots} from '../algebra/real-roots.js';
import type {IntegerPolynomial, PolynomialWork} from '../algebra/univariate.js';
import {normalizeRational} from '../core/exact-rational.js';
import type {ExactRational} from '../core/exact-rational.js';

export function denseUnivariate(p: Poly, column: number, work: PolynomialWork): IntegerPolynomial | undefined {
  work.charge(p.size + 1);
  if ([...p.values()].some((term) => term.exponents.some((x, i) => i !== column && x !== 0))) return;
  const out = Array<bigint>(totalDegree(p) + 1).fill(0n);
  for (const term of p.values()) out[term.exponents[column]!] = term.coefficient;
  return out;
}

/** Complete certified count, even when a real root lacks a supported output node. */
export function rationalRootCandidates(p: IntegerPolynomial, work: PolynomialWork) {
  const values: ExactRational[] = [];
  let unrepresented = false;
  if (p.length > 1) {
    const factorization = factorRational(p, {work});
    if (factorization.kind === 'limit') throw new MatrixLimit(factorization.limit);
    for (const {factor} of factorization.factors) {
      if (factor.length === 2) {
        const q = normalizeRational(-factor[0]!, factor[1]!);
        if (!q) throw new MatrixLimit('algebra-degree');
        values.push(q);
      } else if (isolateRealRoots(factor, work).length) unrepresented = true;
    }
  }
  return {values, unrepresented};
}
