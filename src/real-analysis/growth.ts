import {isFunctionNode, isOperatorNode, isParenthesisNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {ExactField, MatrixDecline} from '../algebra/exact-field.js';
import type {RationalFunction} from '../algebra/exact-field.js';
import {sortedTerms, totalDegree} from '../algebra/multivariate.js';
import type {ExactRational} from '../core/exact-rational.js';
import type {TaylorContext} from './taylor.js';
import {TaylorFailure} from './taylor.js';

export type GrowthEnd = {kind: 'zero' | 'absent'} |
  {kind: 'infinite'; sign: -1 | 1} | {kind: 'finite'; value: MathNode};

interface Scale {
  readonly coefficient: ExactRational;
  readonly power: ExactRational;
  readonly logarithm: bigint;
  readonly exponential: RationalFunction;
}

const zero = {numerator: 0n, denominator: 1n};
const one = {numerator: 1n, denominator: 1n};

export function growthAtEnd(expression: MathNode, variable: string, end: -1 | 1, ctx: TaylorContext): GrowthEnd | undefined {
  const {host, work} = ctx;
  const field = new ExactField([variable], new Map(), 128, work, host.nodes);
  const identity = {coefficient: one, power: zero, logarithm: 0n, exponential: field.zeroValue};
  const exact = (fn: 'add' | 'multiply' | 'divide', a: ExactRational, b: ExactRational) =>
    ctx.exact(ctx.binary(fn, ctx.q(a), ctx.q(b))) ?? undefined;
  const unsignedVariable = (node: MathNode): boolean => {
    if (isParenthesisNode(node)) return unsignedVariable(node.content);
    if (end > 0) return isSymbolNode(node) && node.name === variable;
    return isOperatorNode(node) && node.fn === 'unaryMinus' && node.args.length === 1 &&
      isSymbolNode(node.args[0]!) && node.args[0]!.name === variable;
  };

  const read = (node: MathNode): Scale | undefined => {
    work.charge(1);
    if (isParenthesisNode(node)) return read(node.content);
    const constant = ctx.exact(node);
    if (constant) return {...identity, coefficient: constant};
    if (isSymbolNode(node) && node.name === variable) {
      return {...identity, coefficient: {numerator: BigInt(end), denominator: 1n}, power: one};
    }
    if (isFunctionNode(node) && isSymbolNode(node.fn) && node.args.length === 1) {
      const arg = node.args[0]!;
      if (node.fn.name === 'exp') {
        ctx.standardModel('exp', 1);
        if (host.registry.getFunction('exp')?.continuity !== 'on-domain') return;
        const p = field.read(arg);
        if (totalDegree(p.d) === 0) return {...identity, exponential: p};
      }
      if (node.fn.name === 'log' && unsignedVariable(arg)) {
        ctx.standardModel('log', 1);
        if (host.registry.getFunction('log')?.continuity !== 'on-domain') return;
        return {...identity, logarithm: 1n};
      }
    }
    if (!isOperatorNode(node)) return;
    const [a, b] = node.args;
    if (!a) return;
    if (!b && (node.fn === 'unaryPlus' || node.fn === 'unaryMinus')) {
      const x = read(a);
      if (!x || node.fn === 'unaryPlus') return x;
      return {...x, coefficient: {...x.coefficient, numerator: -x.coefficient.numerator}};
    }
    if (node.fn === 'add' || node.fn === 'subtract') {
      const constant = field.read(node);
      if (totalDegree(constant.n) === 0 && totalDegree(constant.d) === 0) {
        const coefficient = ctx.numeric.rational(sortedTerms(constant.n)[0]?.coefficient ?? 0n, sortedTerms(constant.d)[0]!.coefficient);
        return {...identity, coefficient};
      }
    }
    if (!b || node.args.length !== 2 || !['multiply', 'divide', 'pow'].includes(node.fn)) return;
    const x = read(a);
    if (!x) return;
    if (node.fn === 'pow') {
      const q = ctx.exact(b);
      if (!q) return;
      if (!x.coefficient.numerator && q.numerator < 0n) throw new MatrixDecline('undefined-entry');
      if (q.denominator !== 1n && (x.coefficient.numerator !== 1n || x.coefficient.denominator !== 1n || x.logarithm)) return;
      const coefficient = ctx.exact(host.nodes.operator('^', 'pow', [ctx.q(x.coefficient), ctx.q(q)])) ??
        (x.coefficient.numerator === 1n && x.coefficient.denominator === 1n ? one : undefined);
      const power = exact('multiply', x.power, q);
      if (!coefficient || !power) return;
      return {coefficient, power, logarithm: x.logarithm * q.numerator,
        exponential: field.times(x.exponential, {n: field.integer(q.numerator), d: field.integer(q.denominator)})};
    }
    const y = read(b);
    if (!y) return;
    const division = node.fn === 'divide';
    if (division && !y.coefficient.numerator) throw new MatrixDecline('undefined-entry');
    const coefficient = exact(division ? 'divide' : 'multiply', x.coefficient, y.coefficient);
    const power = exact('add', x.power, division ? {...y.power, numerator: -y.power.numerator} : y.power);
    if (!coefficient || !power) return;
    return {coefficient, power, logarithm: x.logarithm + (division ? -y.logarithm : y.logarithm),
      exponential: division ? field.minus(x.exponential, y.exponential) : field.plus(x.exponential, y.exponential)};
  };
  try {
    const form = read(expression);
    if (!form) return;
    if (!form.coefficient.numerator) return {kind: 'zero'};
    const lead = sortedTerms(form.exponential.n)[0];
    const degree = lead?.exponents[0] ?? 0;
    const direction = degree
      ? lead!.coefficient * (end < 0 && degree % 2 ? -1n : 1n)
      : form.power.numerator || form.logarithm;
    if (direction < 0n) return {kind: 'zero'};
    if (direction > 0n) return {kind: 'infinite', sign: form.coefficient.numerator > 0n ? 1 : -1};
    const coefficient = ctx.q(form.coefficient);
    if (!lead) return {kind: 'finite', value: coefficient};
    const exponent = ctx.numeric.rational(lead.coefficient, sortedTerms(form.exponential.d)[0]!.coefficient);
    return {kind: 'finite', value: ctx.binary('multiply', coefficient, host.nodes.call('exp', [ctx.q(exponent)]))};
  } catch (error) {
    if (error instanceof TaylorFailure) return;
    if (error instanceof MatrixDecline) return error.reason === 'undefined-entry' ? {kind: 'absent'} : undefined;
    throw error;
  }
}
