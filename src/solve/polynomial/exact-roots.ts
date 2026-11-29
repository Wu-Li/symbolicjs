// E2.2b: exact real roots of square-free integer cubics and quartics with no
// rational root, with every branch decided in exact arithmetic.
import type {MathNode} from 'mathjs';
import {exactRationalValue} from '../../core/exact-rational.js';
import type {ExactRational} from '../../core/exact-rational.js';
import {normalizeRadicals} from '../../core/radicals.js';
import {rationalRoots} from '../../algebra/squarefree.js';
import {cubicDiscriminant, realRootCount, sturmRealRootCount} from '../../algebra/root-count.js';
import {degree, fromRationals, integerGcd, toNode} from '../../algebra/univariate.js';
import type {IntegerPolynomial, PolynomialWork} from '../../algebra/univariate.js';
import type {CubicConstructionCertificate, QuarticConstructionCertificate} from '../../solve-types.js';
import {NumericPolynomialSolver} from './numeric.js';

type Q = ExactRational;

function normalize(numerator: bigint, denominator: bigint): Q {
  if (denominator === 0n) throw new RangeError('Division by zero in an exact construction');
  const sign = denominator < 0n ? -1n : 1n;
  const g = integerGcd(numerator, denominator) || 1n;
  return {numerator: (numerator / g) * sign, denominator: (denominator / g) * sign};
}
const q = (n: bigint, d = 1n): Q => normalize(n, d);
const add = (a: Q, b: Q): Q => normalize(a.numerator * b.denominator + b.numerator * a.denominator, a.denominator * b.denominator);
const sub = (a: Q, b: Q): Q => add(a, {numerator: -b.numerator, denominator: b.denominator});
const mul = (a: Q, b: Q): Q => normalize(a.numerator * b.numerator, a.denominator * b.denominator);
const div = (a: Q, b: Q): Q => normalize(a.numerator * b.denominator, a.denominator * b.numerator);
const sign = (a: Q): number => (a.numerator === 0n ? 0 : a.numerator > 0n ? 1 : -1);
const neg = (a: Q): Q => ({numerator: -a.numerator, denominator: a.denominator});

/** The exact sign of u + v sqrt(m), m > 0 rational, by exact squaring. */
export function signInQuadraticField(u: Q, v: Q, m: Q): number {
  const su = sign(u);
  const sv = sign(v);
  if (sv === 0) return su;
  if (su === 0) return sv;
  if (su === sv) return su;
  const difference = sub(mul(u, u), mul(mul(v, v), m)); // u^2 - v^2 m
  return sign(difference) === 0 ? 0 : sign(difference) > 0 ? su : sv;
}

/** An exact construction of every real root of an exact factor. */
export interface ExactRealRoots {
  readonly values: readonly MathNode[];
  readonly certificate: CubicConstructionCertificate | QuarticConstructionCertificate;
}

export abstract class ExactRootPolynomialSolver extends NumericPolynomialSolver {
  #exact(value: Q, target: string): MathNode {
    return toNode(fromRationals([value]), target, this.dependencies.symbolicKernel.symbolic.nodes);
  }

  #sqrt(value: MathNode): MathNode {
    return this.function('sqrt', [value]);
  }

  #present(node: MathNode): MathNode {
    return normalizeRadicals(node, this.dependencies.symbolicKernel.symbolic.nodes);
  }

  /**
   * Every real root of a square-free integer cubic with no rational root
   * (E2.2b). With Δ the discriminant and D = (q/2)^2 + (p/3)^3 = −Δ/(108a⁴) of
   * the depressed cubic t³ + pt + q (x = t − b/(3a)):
   * - Δ < 0: one real root, Cardano with real cube roots (`one-real`);
   * - Δ > 0: three real roots, t_k = 2 sqrt(−p/3) cos(acos(z)/3 − 2πk/3) with
   *   z = (3q/(2p)) sqrt(−3/p), where p < 0 and z² = −27q²/(4p³) ∈ (0, 1) exactly
   *   (`three-real`), ordered k = 2 < k = 1 < k = 0.
   */
  protected exactCubicRoots(target: string, factor: IntegerPolynomial, work: PolynomialWork): ExactRealRoots {
    const [d, c, b, a] = factor.map((value) => q(value)) as [Q, Q, Q, Q];
    const delta = cubicDiscriminant(factor, work);
    // p = (3ac − b²)/(3a²), q = (2b³ − 9abc + 27a²d)/(27a³), shift = −b/(3a).
    const p = div(sub(mul(q(3n), mul(a, c)), mul(b, b)), mul(q(3n), mul(a, a)));
    const qq = div(
      add(sub(mul(q(2n), mul(b, mul(b, b))), mul(q(9n), mul(a, mul(b, c)))), mul(q(27n), mul(mul(a, a), d))),
      mul(q(27n), mul(a, mul(a, a)))
    );
    const shift = neg(div(b, mul(q(3n), a)));
    const halfQ = div(qq, q(2n));
    const thirdP = div(p, q(3n));
    const discriminantD = add(mul(halfQ, halfQ), mul(thirdP, mul(thirdP, thirdP)));
    const exact = (value: Q) => this.#exact(value, target);
    const shifted = (value: MathNode) => sign(shift) === 0
      ? value
      : sign(shift) > 0
        ? this.operator('+', 'add', [value, exact(shift)])
        : this.operator('-', 'subtract', [value, exact(neg(shift))]);
    let values: MathNode[];
    let branch: CubicConstructionCertificate['branch'];
    if (delta < 0n) {
      // D > 0: t = cbrt(−q/2 + sqrt(D)) + cbrt(−q/2 − sqrt(D)), real cube roots.
      const root = this.#sqrt(exact(discriminantD));
      const minusHalfQ = exact(neg(halfQ));
      const cube = (value: MathNode) => this.function('nthRoot', [value, this.constant(3)]);
      values = [this.#present(shifted(this.operator('+', 'add', [
        cube(this.operator('+', 'add', [minusHalfQ, root])),
        cube(this.operator('-', 'subtract', [minusHalfQ, root]))
      ])))];
      branch = 'one-real';
    } else {
      if (sign(p) >= 0) throw new RangeError('Three real roots require p < 0');
      const z = this.#present(this.operator('*', 'multiply', [
        exact(div(mul(q(3n), qq), mul(q(2n), p))),
        this.#sqrt(exact(div(q(-3n), p)))
      ]));
      const amplitude = this.#present(this.operator('*', 'multiply', [this.constant(2), this.#sqrt(exact(neg(thirdP)))]));
      const angle = this.operator('/', 'divide', [this.function('acos', [z]), this.constant(3)]);
      const pi = new this.dependencies.SymbolNode('pi');
      const root = (k: number) => {
        const argument = k === 0
          ? angle
          : this.operator('-', 'subtract', [angle, this.operator('/', 'divide', [
            this.operator('*', 'multiply', [this.constant(2 * k), pi]),
            this.constant(3)
          ])]);
        return this.#present(shifted(this.operator('*', 'multiply', [amplitude, this.function('cos', [argument])])));
      };
      values = [root(2), root(1), root(0)];
      branch = 'three-real';
    }
    const certificate: CubicConstructionCertificate = Object.freeze({
      kind: 'cubic',
      branch,
      coefficients: Object.freeze([a, b, c, d].map(exact)) as unknown as CubicConstructionCertificate['coefficients'],
      depressedLinearCoefficient: exact(p),
      depressedConstant: exact(qq),
      discriminant: exact(discriminantD)
    });
    return Object.freeze({values: Object.freeze(values), certificate});
  }

  /**
   * Every real root of a square-free integer quartic with no rational root
   * (E2.2b), or 'numeric' when no exact construction applies here (no positive
   * rational resolvent root, or a skipped resolvent search). Depressed
   * y⁴ + py² + qy + r with x = y − b/(4a):
   * - q = 0 (biquadratic): y² = w for the roots w of w² + pw + r, signs of w
   *   decided exactly in Q(sqrt(p² − 4r));
   * - otherwise Ferrari with the smallest positive rational root m of the
   *   resolvent m³ + 2pm² + (p² − 4r)m − q², splitting into
   *   (y² + sqrt(m) y + β)(y² − sqrt(m) y + γ); each quadratic's discriminant
   *   −m − 2p ± (2q/m) sqrt(m) has its sign decided exactly.
   * The constructed roots must number exactly the invariant real-root count.
   */
  protected exactQuarticRoots(target: string, factor: IntegerPolynomial, work: PolynomialWork): ExactRealRoots | 'numeric' {
    const [e, d, c, b, a] = factor.map((value) => q(value)) as [Q, Q, Q, Q, Q];
    const count = realRootCount(factor, work);
    const B = div(b, a);
    const C = div(c, a);
    const Dd = div(d, a);
    const E = div(e, a);
    const B2 = mul(B, B);
    const p = sub(C, div(mul(q(3n), B2), q(8n)));
    const qd = add(sub(Dd, div(mul(B, C), q(2n))), div(mul(B2, B), q(8n)));
    // r = E − B·D/4 + B²·C/16 − 3B⁴/256
    const r = sub(add(sub(E, div(mul(B, Dd), q(4n))), div(mul(B2, C), q(16n))), div(mul(q(3n), mul(B2, B2)), q(256n)));
    const shift = neg(div(B, q(4n)));
    const exact = (value: Q) => this.#exact(value, target);
    const shifted = (value: MathNode) => sign(shift) === 0
      ? value
      : sign(shift) > 0
        ? this.operator('+', 'add', [value, exact(shift)])
        : this.operator('-', 'subtract', [value, exact(neg(shift))]);
    const half = (value: MathNode) => this.operator('/', 'divide', [value, this.constant(2)]);
    const values: MathNode[] = [];
    let branch: QuarticConstructionCertificate['branch'] = sign(qd) === 0 ? 'biquadratic' : 'ferrari';
    let resolventRoot: Q | undefined;
    if (count === 0) {
      // No real root in every class, confirmed by an independent Sturm count
      // before any contradiction is reported.
      if (sturmRealRootCount(factor, work) !== 0) {
        throw new RangeError('The quartic root count and the Sturm count disagree');
      }
    } else if (sign(qd) === 0) {
      branch = 'biquadratic';
      const discriminant = sub(mul(p, p), mul(q(4n), r));
      if (sign(discriminant) > 0) {
        // w± = −p/2 ± sqrt(disc)/2 with w+ > w−; real y = ±sqrt(w) for w > 0
        // (w = 0 is excluded: 0 would be a rational root of the depressed
        // quartic). Exact order: −sqrt(w+) < −sqrt(w−) < sqrt(w−) < sqrt(w+).
        const roots = this.#sqrt(exact(discriminant));
        const positive: MathNode[] = [];
        for (const branchSign of [1, -1] as const) {
          const wSign = signInQuadraticField(neg(div(p, q(2n))), q(BigInt(branchSign), 2n), discriminant);
          if (wSign === 0) throw new RangeError('A zero biquadratic root contradicts the input class');
          if (wSign < 0) continue;
          const w = this.#present(this.operator(branchSign > 0 ? '+' : '-', branchSign > 0 ? 'add' : 'subtract', [
            exact(neg(div(p, q(2n)))),
            half(roots)
          ]));
          positive.push(this.#present(this.#sqrt(w))); // sqrt(w+) first, then sqrt(w−)
        }
        const negative = positive.map((y) => this.#present(shifted(this.operator('-', 'unaryMinus', [y]))));
        values.push(...negative, ...[...positive].reverse().map((y) => this.#present(shifted(y))));
      }
    } else {
      branch = 'ferrari';
      // The resolvent, scaled to a primitive integer polynomial.
      const resolvent = fromRationals([neg(mul(qd, qd)), sub(mul(p, p), mul(q(4n), r)), mul(q(2n), p), q(1n)]);
      const found = rationalRoots(resolvent.primitive, work);
      const positive = found.roots.filter((root) => sign(root) > 0)
        .sort((left, right) => sign(sub(left, right)));
      if (!found.complete || positive.length === 0) {
        return 'numeric';
      }
      const m = positive[0]!;
      resolventRoot = m;
      const sqrtM = this.#present(this.#sqrt(exact(m)));
      const u = sub(neg(m), mul(q(2n), p));
      const v = div(mul(q(2n), qd), m);
      // Quadratic 1: y² + sqrt(m) y + β, discriminant u + v sqrt(m), roots (−sqrt(m) ± sqrt(Δ1))/2.
      // Quadratic 2: y² − sqrt(m) y + γ, discriminant u − v sqrt(m), roots (sqrt(m) ± sqrt(Δ2))/2.
      for (const [vSign, center] of [[1, this.operator('-', 'unaryMinus', [sqrtM])], [-1, sqrtM]] as const) {
        const discriminantSign = signInQuadraticField(u, vSign > 0 ? v : neg(v), m);
        if (discriminantSign === 0) throw new RangeError('A repeated root contradicts a square-free quartic');
        if (discriminantSign < 0) continue;
        const discriminant = this.#present(this.operator(vSign > 0 ? '+' : '-', vSign > 0 ? 'add' : 'subtract', [
          exact(u),
          this.operator('*', 'multiply', [exact(v), this.#sqrt(exact(m))])
        ]));
        const root = this.#sqrt(discriminant);
        values.push(
          this.#present(shifted(half(this.operator('-', 'subtract', [center, root])))),
          this.#present(shifted(half(this.operator('+', 'add', [center, root]))))
        );
      }
    }
    if (values.length !== count) {
      throw new RangeError(`An exact quartic construction found ${values.length} of ${count} real roots`);
    }
    const certificate: QuarticConstructionCertificate = Object.freeze({
      kind: 'quartic',
      branch,
      coefficients: Object.freeze([a, b, c, d, e].map(exact)) as unknown as QuarticConstructionCertificate['coefficients'],
      depressedQuadraticCoefficient: exact(p),
      depressedLinearCoefficient: exact(qd),
      depressedConstant: exact(r),
      ...(resolventRoot === undefined ? {} : {resolventRoot: exact(resolventRoot)})
    });
    return Object.freeze({values: Object.freeze(values), certificate});
  }
}

/**
 * A float evaluation of an exact construction node, used only as a cross-check
 * (never to decide a branch or completeness). Null for an unrecognized node.
 */
export function crossCheckValue(node: MathNode): number | null {
  const value = exactRationalValue(node);
  if (value) return Number(value.numerator) / Number(value.denominator);
  const n = node as unknown as {type: string; fn?: unknown; args?: MathNode[]; name?: string; content?: MathNode; value?: unknown};
  if (n.type === 'ParenthesisNode') return crossCheckValue(n.content!);
  if (n.type === 'SymbolNode') return n.name === 'pi' ? Math.PI : n.name === 'e' ? Math.E : null;
  const args = (n.args ?? []).map(crossCheckValue);
  if (args.some((argument) => argument === null)) return null;
  const [x, y] = args as number[];
  if (n.type === 'OperatorNode') {
    switch (n.fn) {
      case 'add': return (args as number[]).reduce((s, t) => s + t, 0);
      case 'multiply': return (args as number[]).reduce((s, t) => s * t, 1);
      case 'subtract': return x! - y!;
      case 'divide': return x! / y!;
      case 'unaryMinus': return -x!;
      case 'unaryPlus': return x!;
      case 'pow': return x! ** y!;
      default: return null;
    }
  }
  if (n.type === 'FunctionNode') {
    const name = (n.fn as {name?: string}).name;
    switch (name) {
      case 'sqrt': return x! >= 0 ? Math.sqrt(x!) : null;
      case 'nthRoot': return y === 3 ? Math.cbrt(x!) : y !== undefined && x! >= 0 ? x! ** (1 / y) : null;
      case 'cos': return Math.cos(x!);
      case 'acos': return x! >= -1 && x! <= 1 ? Math.acos(x!) : null;
      case 'abs': return Math.abs(x!);
      default: return null;
    }
  }
  return null;
}

/** The relative residual check of a cross-check value against an integer factor. */
export function crossCheckPasses(factor: IntegerPolynomial, value: number): boolean {
  if (!Number.isFinite(value) || degree(factor) < 1) return false;
  let residual = 0;
  let scale = 0;
  for (let index = factor.length - 1; index >= 0; index -= 1) {
    residual = residual * value + Number(factor[index]!);
  }
  for (let index = 0; index < factor.length; index += 1) {
    scale += Math.abs(Number(factor[index]!)) * Math.abs(value) ** index;
  }
  return Math.abs(residual) <= 1e-7 * Math.max(scale, 1);
}
