import {isConstantNode, isOperatorNode, isParenthesisNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {exactIntegerSource, exactRationalValue} from '../core/exact-rational.js';
import type {ExactRational} from '../core/exact-rational.js';
import type {RefineHost} from '../core/refine.js';
import type {ExpressionLimitKind} from '../core/expression-result.js';
import {
  addMultivariate, exactDivide, integerContent, multiplyMultivariate, multivariateGcd,
  polynomialFromTerms, primitiveMultivariate, scaleMultivariate, sortedTerms, totalDegree
} from './multivariate.js';
import type {MultivariatePolynomial} from './multivariate.js';
import {integerGcd} from './univariate.js';
import type {PolynomialWork} from './univariate.js';

export type Poly = MultivariatePolynomial;
export interface RationalFunction {readonly n: Poly; readonly d: Poly}

export class MatrixLimit extends Error {
  constructor(readonly limit: ExpressionLimitKind) { super(limit); }
}

export class MatrixDecline extends Error {
  constructor(readonly reason: 'undefined-entry' | 'unsupported-entry' | 'non-square' | 'singular' | 'complex-domain') { super(reason); }
}

const bitLength = (n: bigint) => (n < 0n ? -n : n).toString(2).length;
export const polyKey = (p: Poly): string => sortedTerms(p).map((t) => `${t.exponents.join(',')}:${t.coefficient}`).join(';');

export class ExactField {
  readonly zero: Poly = new Map();
  readonly one: Poly;
  readonly work: PolynomialWork;
  readonly guards = new Map<string, Poly>();
  readonly #powers: readonly number[];

  constructor(
    readonly variables: readonly string[], readonly bindings: ReadonlyMap<string, ExactRational>,
    readonly maximumDegree: number, work: PolynomialWork, readonly nodes: RefineHost['nodes'] & {symbol(name: string): MathNode}
  ) {
    this.work = work;
    this.#powers = variables.map(() => 0);
    this.one = this.integer(1n);
  }

  integer(coefficient: bigint): Poly {
    return polynomialFromTerms([{exponents: this.#powers, coefficient}]);
  }

  constant(value: bigint): RationalFunction {
    return {n: this.integer(value), d: this.one};
  }

  get zeroValue(): RationalFunction { return {n: this.zero, d: this.one}; }
  get oneValue(): RationalFunction { return {n: this.one, d: this.one}; }

  check(p: Poly): Poly {
    if (p.size > 4096 || totalDegree(p) > this.maximumDegree || [...p.values()].some((t) => bitLength(t.coefficient) > 4096)) {
      throw new MatrixLimit('algebra-degree');
    }
    return p;
  }

  add(a: Poly, b: Poly): Poly { return this.check(addMultivariate(a, b, this.work)); }
  negative(p: Poly): Poly { return scaleMultivariate(p, -1n, this.work); }
  subtract(a: Poly, b: Poly): Poly { return this.add(a, this.negative(b)); }

  product(a: Poly, b: Poly): Poly {
    if (a.size && b.size && totalDegree(a) + totalDegree(b) > this.maximumDegree) throw new MatrixLimit('algebra-degree');
    const weight = (p: Poly) => [...p.values()].reduce((n, t) => n + Math.ceil(bitLength(t.coefficient) / 64), 0);
    this.work.charge(weight(a) * weight(b) + 1);
    return this.check(multiplyMultivariate(a, b, this.work));
  }

  quotient(a: Poly, b: Poly): Poly {
    const p = exactDivide(a, b, this.work);
    if (!p) throw new Error('Fraction-free arithmetic did not divide exactly');
    return this.check(p);
  }

  make(n: Poly, d: Poly): RationalFunction {
    if (d.size === 0) throw new MatrixDecline('undefined-entry');
    if (n.size === 0) return this.zeroValue;
    if (totalDegree(n) > 0 && totalDegree(d) > 0) {
      const result = multivariateGcd(n, d, {maximumDegree: this.maximumDegree, work: this.work});
      if (result.kind === 'limit') throw new MatrixLimit(result.limit);
      n = this.quotient(n, result.gcd);
      d = this.quotient(d, result.gcd);
    }
    const content = integerGcd(integerContent(n), integerContent(d));
    const divisor = sortedTerms(d)[0]!.coefficient < 0n ? -content : content;
    if (divisor !== 1n) {
      const scale = this.integer(divisor);
      n = this.quotient(n, scale);
      d = this.quotient(d, scale);
    }
    return {n, d};
  }

  plus(a: RationalFunction, b: RationalFunction): RationalFunction {
    return this.make(this.add(this.product(a.n, b.d), this.product(b.n, a.d)), this.product(a.d, b.d));
  }

  minus(a: RationalFunction, b: RationalFunction): RationalFunction {
    return this.plus(a, {n: this.negative(b.n), d: b.d});
  }

  times(a: RationalFunction, b: RationalFunction): RationalFunction {
    return this.make(this.product(a.n, b.n), this.product(a.d, b.d));
  }

  over(a: RationalFunction, b: RationalFunction): RationalFunction {
    return this.make(this.product(a.n, b.d), this.product(a.d, b.n));
  }

  equal(a: RationalFunction, b: RationalFunction): boolean {
    return this.subtract(this.product(a.n, b.d), this.product(b.n, a.d)).size === 0;
  }

  nonzeroGuard(p: Poly): void {
    if (!p.size) throw new MatrixDecline('undefined-entry');
    if (totalDegree(p) === 0) return;
    const normalized = primitiveMultivariate(p, this.work);
    this.guards.set(polyKey(normalized), normalized);
  }

  read(node: MathNode): RationalFunction {
    this.work.charge(1);
    if (isParenthesisNode(node)) return this.read(node.content);
    if (isConstantNode(node)) {
      const value = exactRationalValue(node);
      if (value) return {n: this.integer(value.numerator), d: this.integer(value.denominator)};
    } else if (isSymbolNode(node)) {
      const bound = this.bindings.get(node.name);
      if (bound) return {n: this.integer(bound.numerator), d: this.integer(bound.denominator)};
      const index = this.variables.indexOf(node.name);
      if (index >= 0) {
        const exponents = this.#powers.map((_x, i) => i === index ? 1 : 0);
        return {n: polynomialFromTerms([{exponents, coefficient: 1n}]), d: this.one};
      }
    } else if (isOperatorNode(node)) {
      return this.operator(node.fn, node.args);
    }
    throw new MatrixDecline('unsupported-entry');
  }

  private operator(fn: string, nodes: readonly MathNode[]): RationalFunction {
    const args = nodes.map((arg) => this.read(arg));
    const [a, b] = args;
    if (args.length === 1 && (fn === 'unaryMinus' || fn === 'unaryPlus')) {
      return fn === 'unaryPlus' ? a! : {n: this.negative(a!.n), d: a!.d};
    }
    if (fn === 'add' && args.length) return args.reduce((x, y) => this.plus(x, y));
    if (fn === 'multiply' && args.length) return args.reduce((x, y) => this.times(x, y));
    if (args.length !== 2) throw new MatrixDecline('unsupported-entry');
    if (fn === 'subtract') return this.minus(a!, b!);
    if (fn === 'divide') {
      this.nonzeroGuard(b!.n);
      return this.over(a!, b!);
    }
    if (fn === 'pow' && totalDegree(b!.n) === 0 && totalDegree(b!.d) === 0) {
      const degree = sortedTerms(b!.n)[0]?.coefficient ?? 0n;
      if (polyKey(b!.d) !== polyKey(this.one)) throw new MatrixDecline('unsupported-entry');
      if (degree < -256n || degree > 256n) throw new MatrixLimit('algebra-degree');
      if (degree < 0n) this.nonzeroGuard(a!.n);
      let factor = degree < 0n ? {n: a!.d, d: a!.n} : a!;
      let value = this.oneValue;
      for (let k = degree < 0n ? -degree : degree; k > 0n; k >>= 1n) {
        if (k & 1n) value = this.times(value, factor);
        if (k > 1n) factor = this.times(factor, factor);
      }
      return value;
    }
    throw new MatrixDecline('unsupported-entry');
  }

  emitPolynomial(p: Poly): MathNode {
    const terms = sortedTerms(p);
    this.work.charge(terms.length + 1);
    const integer = (n: bigint) => this.nodes.parse(exactIntegerSource(n));
    let result: MathNode | undefined;
    for (const term of terms) {
      const factors = term.exponents.flatMap((exponent, i) => {
        if (exponent === 0) return [];
        const variable = this.nodes.symbol(this.variables[i]!);
        return [exponent === 1 ? variable : this.nodes.operator('^', 'pow', [variable, this.nodes.constant(exponent)])];
      });
      const magnitude = term.coefficient < 0n ? -term.coefficient : term.coefficient;
      if (magnitude !== 1n || !factors.length) factors.unshift(integer(magnitude));
      const monomial = factors.reduce((a, b) => this.nodes.operator('*', 'multiply', [a, b]));
      if (term.coefficient < 0n) {
        result = result ? this.nodes.operator('-', 'subtract', [result, monomial]) : this.nodes.operator('-', 'unaryMinus', [monomial]);
      } else {
        result = result ? this.nodes.operator('+', 'add', [result, monomial]) : monomial;
      }
    }
    return result ?? this.nodes.constant(0);
  }

  emit(value: RationalFunction): MathNode {
    const numerator = this.emitPolynomial(value.n);
    if (polyKey(value.d) === polyKey(this.one)) return numerator;
    return this.nodes.operator('/', 'divide', [numerator, this.emitPolynomial(value.d)]);
  }
}
