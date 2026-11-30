import {factorRational} from './factor-rational.js';
import type {FactorRationalLimit, FactorRationalOptions} from './factor-rational.js';
import {divideRational, extendedGcdRational, multiplyRational, normalizeRational, toRationalPolynomial} from './univariate.js';
import type {IntegerPolynomial, PolynomialWork, RationalPolynomial} from './univariate.js';

export interface PartialFractionTerm {
  readonly numerator: RationalPolynomial;
  readonly factor: IntegerPolynomial;
  readonly power: number;
}

type Decomposition =
  | {readonly kind: 'decomposed'; readonly quotient: RationalPolynomial; readonly terms: readonly PartialFractionTerm[]}
  | {readonly kind: 'limit'; readonly limit: FactorRationalLimit};

const one = normalizeRational(1n, 1n);

export function partialFractionTerms(
  numerator: RationalPolynomial, denominator: IntegerPolynomial, options: FactorRationalOptions & {work: PolynomialWork}
): Decomposition {
  const {work} = options;
  const bottom = toRationalPolynomial({content: one, primitive: denominator});
  const {quotient, remainder} = divideRational(numerator, bottom, work);
  if (!remainder.length) return {kind: 'decomposed', quotient, terms: []};
  const outcome = factorRational(denominator, options);
  if (outcome.kind === 'limit') return outcome;
  const terms: PartialFractionTerm[] = [];
  for (const {factor, multiplicity} of outcome.factors) {
    const q = toRationalPolynomial({content: one, primitive: factor});
    let full: RationalPolynomial = [one];
    for (let i = 0; i < multiplicity; i++) full = multiplyRational(full, q, work);
    const {quotient: others, remainder: zero} = divideRational(bottom, full, work);
    if (zero.length) throw new RangeError('A prime power does not divide the denominator');
    const reducedOthers = divideRational(others, full, work).remainder;
    const {g, s} = extendedGcdRational(reducedOthers, full, work);
    if (g.length !== 1 || g[0]!.numerator !== g[0]!.denominator) throw new RangeError('Prime powers are not coprime');
    let rest = divideRational(multiplyRational(remainder, s, work), full, work).remainder;
    const factorTerms: PartialFractionTerm[] = [];
    for (let power = multiplicity; power >= 1; power--) {
      const step = divideRational(rest, q, work);
      if (step.remainder.length) factorTerms.push({numerator: step.remainder, factor, power});
      rest = step.quotient;
    }
    if (rest.length) throw new RangeError('A partial fraction exceeded its degree bound');
    terms.push(...factorTerms.reverse());
  }
  return {kind: 'decomposed', quotient, terms};
}
