import {PolynomialWork} from '../algebra/univariate.js';
import {normalizeRational} from '../core/exact-rational.js';
import type {ExactRational} from '../core/exact-rational.js';
import {integerRoot} from '../core/radicals.js';

export type SeriesHistory = 'power' | 'log-free' | 'general';

export interface SeriesTerm<C> {
  readonly tick: number;
  readonly logPower: number;
  readonly coefficient: C;
}

/** Known terms below order/ramification. This is formal precision. Analytic
 * remainder estimates and the original expression's domain belong to callers. */
export interface TruncatedSeries<C> {
  readonly ramification: number;
  readonly order: number;
  readonly terms: readonly SeriesTerm<C>[];
  readonly history: SeriesHistory;
}

export interface CoefficientAlgebra<C> {
  rational(numerator: bigint, denominator?: bigint): C;
  add(left: C, right: C): C;
  multiply(left: C, right: C): C;
  divide(left: C, right: C): C;
  zero(value: C): 'zero' | 'nonzero' | 'undecided';
  realPower(value: C, numerator: bigint, denominator: bigint): C | undefined;
}

export class SeriesDecline extends Error {
  constructor(readonly reason: 'undecided-leading' | 'leading-unavailable' | 'logarithmic-input' | 'composition-domain' | 'leading-power') {
    super(reason);
  }
}

export class SeriesBound extends Error {
  constructor() { super('Series exponent or ramification bound exceeded'); }
}

const MAXIMUM_TICK = 4096;
const MAXIMUM_RAMIFICATION = 64;
const MAXIMUM_POWER = 256;
function integerBound(value: number, maximum: number): number {
  if (!Number.isSafeInteger(value) || Math.abs(value) > maximum) throw new SeriesBound();
  return value;
}

function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}

const termKey = (tick: number, logPower: number) => `${tick}:${logPower}`;
const possible = <C>(series: TruncatedSeries<C>): number => series.terms[0]?.tick ?? series.order;

export function rationalCoefficients(work: PolynomialWork): CoefficientAlgebra<ExactRational> {
  const checked = (n: bigint, d = 1n): ExactRational => {
    work.charge(Math.ceil((n.toString(2).length + d.toString(2).length) / 64));
    const result = normalizeRational(n, d);
    if (!result) throw new SeriesBound();
    return result;
  };
  const multiply = (a: ExactRational, b: ExactRational) =>
    checked(a.numerator * b.numerator, a.denominator * b.denominator);
  return {
    rational: checked,
    add: (a, b) => checked(a.numerator * b.denominator + b.numerator * a.denominator, a.denominator * b.denominator),
    multiply,
    divide: (a, b) => checked(a.numerator * b.denominator, a.denominator * b.numerator),
    zero: (value) => value.numerator === 0n ? 'zero' : 'nonzero',
    realPower: (a, numerator, denominator) => {
      if (a.numerator < 0n && denominator % 2n === 0n) return;
      const n = integerRoot(a.numerator < 0n ? -a.numerator : a.numerator, Number(denominator), (units) => work.charge(units));
      const d = integerRoot(a.denominator, Number(denominator), (units) => work.charge(units));
      if (n === null || d === null) return;
      let base = checked(a.numerator < 0n ? -n : n, d);
      if (numerator < 0n) base = checked(base.denominator, base.numerator);
      let result = checked(1n);
      for (let k = numerator < 0n ? -numerator : numerator; k > 0n; k >>= 1n) {
        if (k & 1n) result = multiply(result, base);
        if (k > 1n) base = multiply(base, base);
      }
      return result;
    }
  };
}

export class SeriesArithmetic<C> {
  constructor(readonly coefficients: CoefficientAlgebra<C>, readonly work: PolynomialWork) {}

  series(
    terms: readonly SeriesTerm<C>[], order: number, ramification = 1, history: SeriesHistory = 'general'
  ): TruncatedSeries<C> {
    integerBound(order, MAXIMUM_TICK);
    integerBound(ramification, MAXIMUM_RAMIFICATION);
    if (ramification < 1) throw new RangeError('Ramification must be positive');
    this.work.charge(terms.length + 1);
    const collected = new Map<string, SeriesTerm<C>>();
    for (const term of terms) {
      integerBound(term.tick, MAXIMUM_TICK);
      integerBound(term.logPower, MAXIMUM_TICK);
      if (term.tick >= order) continue;
      const key = termKey(term.tick, term.logPower);
      const previous = collected.get(key);
      const coefficient = previous ? this.coefficients.add(previous.coefficient, term.coefficient) : term.coefficient;
      if (this.coefficients.zero(coefficient) === 'zero') collected.delete(key);
      else collected.set(key, Object.freeze({...term, coefficient}));
    }
    const known = [...collected.values()];
    if (known.some((term) => (history === 'power' && (term.tick < 0 || term.tick % ramification !== 0)) ||
        (history !== 'general' && term.logPower !== 0))) throw new TypeError('Series term conflicts with its history');
    return Object.freeze({
      ramification, order, history,
      terms: Object.freeze(known.sort((a, b) => a.tick - b.tick || a.logPower - b.logPower))
    });
  }

  leading(value: TruncatedSeries<C>): SeriesTerm<C> {
    let first: SeriesTerm<C> | undefined;
    for (const term of value.terms) {
      this.work.charge(1);
      if (first && first.tick !== term.tick) break;
      if (this.coefficients.zero(term.coefficient) !== 'zero') first = term;
    }
    if (!first) throw new SeriesDecline('leading-unavailable');
    if (this.coefficients.zero(first.coefficient) !== 'nonzero') throw new SeriesDecline('undecided-leading');
    return first;
  }

  remap(value: TruncatedSeries<C>, ramification: number): TruncatedSeries<C> {
    if (value.ramification === ramification) return value;
    if (!Number.isSafeInteger(ramification) || ramification < value.ramification || ramification % value.ramification !== 0) {
      throw new RangeError('New grid must refine the original grid');
    }
    integerBound(ramification, MAXIMUM_RAMIFICATION);
    const factor = ramification / value.ramification;
    const order = integerBound(value.order * factor, MAXIMUM_TICK);
    this.work.charge(value.terms.length);
    return this.series(value.terms.map((t) => ({...t, tick: t.tick * factor})), order, ramification, value.history);
  }

  private common(left: TruncatedSeries<C>, right: TruncatedSeries<C>) {
    this.work.charge(1);
    const ramification = integerBound(left.ramification / gcd(left.ramification, right.ramification) * right.ramification, MAXIMUM_RAMIFICATION);
    const a = this.remap(left, ramification);
    const b = this.remap(right, ramification);
    const history: SeriesHistory = a.history === 'general' || b.history === 'general' ? 'general' :
      a.history === 'power' && b.history === 'power' ? 'power' : 'log-free';
    return {a, b, history, ramification};
  }

  add(left: TruncatedSeries<C>, right: TruncatedSeries<C>): TruncatedSeries<C> {
    const {a, b, history, ramification} = this.common(left, right);
    return this.series([...a.terms, ...b.terms], Math.min(a.order, b.order), ramification, history);
  }

  multiply(left: TruncatedSeries<C>, right: TruncatedSeries<C>): TruncatedSeries<C> {
    const {a, b, history, ramification} = this.common(left, right);
    const order = integerBound(Math.min(a.order + possible(b), b.order + possible(a)), MAXIMUM_TICK);
    const terms: SeriesTerm<C>[] = [];
    for (const x of a.terms) {
      for (const y of b.terms) {
        this.work.charge(1);
        const tick = x.tick + y.tick;
        if (tick >= order) break;
        terms.push({tick, logPower: x.logPower + y.logPower, coefficient: this.coefficients.multiply(x.coefficient, y.coefficient)});
      }
    }
    return this.series(terms, order, ramification, history);
  }

  reciprocal(value: TruncatedSeries<C>): TruncatedSeries<C> {
    if (value.history === 'general') throw new SeriesDecline('logarithmic-input');
    const lead = this.leading(value);
    const count = integerBound(value.order - lead.tick, MAXIMUM_TICK);
    const order = integerBound(value.order - 2 * lead.tick, MAXIMUM_TICK);
    this.work.charge(count);
    const c = this.coefficients;
    const unit = c.divide(c.rational(1n), lead.coefficient);
    const zero = c.rational(0n);
    const negativeUnit = c.multiply(c.rational(-1n), unit);
    const result = [unit];
    const tail = value.terms.slice(1);
    for (let k = 1; k < count; k++) {
      let sum = zero;
      for (const term of tail) {
        this.work.charge(1);
        const offset = term.tick - lead.tick;
        if (offset > k) break;
        sum = c.add(sum, c.multiply(term.coefficient, result[k - offset]!));
      }
      result.push(c.multiply(negativeUnit, sum));
    }
    return this.series(result.map((coefficient, i) => ({coefficient, tick: i - lead.tick, logPower: 0})), order,
      value.ramification, value.history === 'power' && lead.tick === 0 ? 'power' : 'log-free');
  }

  divide(left: TruncatedSeries<C>, right: TruncatedSeries<C>): TruncatedSeries<C> {
    return this.multiply(left, this.reciprocal(right));
  }

  power(value: TruncatedSeries<C>, exponent: number): TruncatedSeries<C> {
    integerBound(exponent, MAXIMUM_POWER);
    if (exponent === 0) {
      const order = Math.max(1, Math.floor(value.order / value.ramification));
      return this.series([{coefficient: this.coefficients.rational(1n), tick: 0, logPower: 0}], order, 1, 'power');
    }
    let base = exponent < 0 ? this.reciprocal(value) : value;
    let result: TruncatedSeries<C> | undefined;
    for (let n = Math.abs(exponent); n > 0; n = Math.floor(n / 2)) {
      this.work.charge(1);
      if (n % 2) result = result ? this.multiply(result, base) : base;
      if (n > 1) base = this.multiply(base, base);
    }
    return result!;
  }

  compose(outer: TruncatedSeries<C>, inner: TruncatedSeries<C>): TruncatedSeries<C> {
    const v = possible(inner);
    if (outer.history !== 'power' || inner.history === 'general' || inner.order <= 0 || v <= 0) {
      throw new SeriesDecline('composition-domain');
    }
    this.work.charge(outer.terms.length + 1);
    let order = Math.ceil(outer.order / outer.ramification) * v;
    for (const term of outer.terms) {
      const degree = term.tick / outer.ramification;
      if (degree > 0) order = Math.min(order, inner.order + (degree - 1) * v);
    }
    integerBound(order, MAXIMUM_TICK);
    const terms: SeriesTerm<C>[] = [];
    for (const term of outer.terms) {
      const degree = term.tick / outer.ramification;
      if (degree === 0) terms.push(term);
      else if (degree * v < order) {
        for (const innerTerm of this.power(inner, degree).terms) {
          this.work.charge(1);
          if (innerTerm.tick >= order) break;
          terms.push({...innerTerm, coefficient: this.coefficients.multiply(term.coefficient, innerTerm.coefficient)});
        }
      }
    }
    return this.series(terms, order, inner.ramification, inner.history);
  }

  rationalPower(value: TruncatedSeries<C>, numerator: bigint, denominator: bigint): TruncatedSeries<C> {
    if (denominator === 0n) throw new RangeError('Power denominator must be nonzero');
    this.work.charge(Math.ceil((numerator.toString(2).length + denominator.toString(2).length) / 64));
    const exponent = normalizeRational(numerator, denominator);
    if (!exponent || exponent.numerator > BigInt(MAXIMUM_POWER) || exponent.numerator < -BigInt(MAXIMUM_POWER) ||
        exponent.denominator > BigInt(MAXIMUM_RAMIFICATION)) throw new SeriesBound();
    const m = Number(exponent.numerator);
    const n = Number(exponent.denominator);
    if (n === 1) return this.power(value, m);
    if (value.history === 'general') throw new SeriesDecline('logarithmic-input');
    const leading = this.leading(value);
    const c = this.coefficients;
    const factor = c.realPower(leading.coefficient, exponent.numerator, exponent.denominator);
    if (factor === undefined) throw new SeriesDecline('leading-power');
    const ramification = integerBound(value.ramification * n, MAXIMUM_RAMIFICATION);
    const relative = integerBound(value.order - leading.tick, MAXIMUM_TICK);
    const shift = integerBound(leading.tick * m, MAXIMUM_TICK);
    const cutoff = integerBound(relative * n + shift, MAXIMUM_TICK);
    const h = this.series(value.terms.slice(1).map((t) => ({
      ...t, tick: t.tick - leading.tick, coefficient: c.divide(t.coefficient, leading.coefficient)
    })), relative, value.ramification, value.history);
    const terms: SeriesTerm<C>[] = [{tick: shift, logPower: 0, coefficient: factor}];
    let binomial = c.rational(1n);
    let hPower = h;
    for (let k = 1; possible(hPower) < relative; k++) {
      this.work.charge(1);
      binomial = c.multiply(binomial, c.rational(exponent.numerator - BigInt(k - 1) * exponent.denominator, BigInt(k) * exponent.denominator));
      for (const t of hPower.terms) {
        this.work.charge(1);
        if (t.tick >= relative) break;
        terms.push({tick: t.tick * n + shift, logPower: 0, coefficient: c.multiply(factor, c.multiply(binomial, t.coefficient))});
      }
      hPower = this.multiply(hPower, h);
    }
    return this.series(terms, cutoff, ramification, 'log-free');
  }
}
