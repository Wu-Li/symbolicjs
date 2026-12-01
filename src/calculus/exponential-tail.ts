import {isFunctionNode, isOperatorNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {exactRationalValue} from '../core/exact-rational.js';
import {DEFAULT_FUNCTION_FACETS} from '../core/function-facets.js';
import {structuralKey} from '../core/structural-key.js';
import {isInfinity} from '../sets/endpoint.js';
import type {Bound, DefiniteContext, DefiniteIntegralResult} from './definite-integral.js';
import {unwrapIntegralNode} from './integrate.js';

export function exponentialTail(source: MathNode, left: Bound, right: Bound,
  reversed: boolean, c: DefiniteContext): DefiniteIntegralResult | undefined {
  const isLeft = left.endpoint && isInfinity(left.endpoint);
  const isRight = right.endpoint && isInfinity(right.endpoint);
  if (!isLeft && !isRight || isLeft && isRight) return;
  const finite = (isLeft ? right : left).node;
  const n = unwrapIntegralNode(source);
  if (!isFunctionNode(n) || !isSymbolNode(n.fn) || n.fn.name !== 'exp' || n.args.length !== 1 || !c.trusted('exp')) return;
  const facet = c.host.registry.getFunction('exp')!;
  const expected = DEFAULT_FUNCTION_FACETS.exp!;
  if (facet.continuity !== expected.continuity || facet.monotonicity !== expected.monotonicity ||
      JSON.stringify(facet.range) !== JSON.stringify(expected.range)) return;

  const bare = (expression: MathNode): boolean => {
    const node = unwrapIntegralNode(expression);
    return isSymbolNode(node) && node.name === c.target;
  };
  const argument = unwrapIntegralNode(n.args[0]!);
  let exponent: MathNode | undefined;
  if (bare(argument)) exponent = c.one;
  else if (isOperatorNode(argument) && argument.fn === 'unaryMinus' && argument.args.length === 1 && bare(argument.args[0]!)) {
    exponent = c.neg(c.one);
  } else if (isOperatorNode(argument) && argument.fn === 'multiply' && argument.args.length === 2) {
    const [a, b] = argument.args as [MathNode, MathNode];
    exponent = bare(a) ? b : bare(b) ? a : undefined;
  }
  if (!exponent || c.symbols(exponent).includes(c.target)) return;
  c.domain(exponent);
  const k = c.reduce(c.specialize(exponent));
  const decay = isLeft ? k : c.reduce(c.neg(k));
  const p = c.host.predicates;
  const initial = c.snapshot();
  const slopeNonzero = () => {
    // Once a strict sign of the reflected slope is proven, k cannot be zero.
    c.assumptions = (c.assumptions ?? c.host.assumptions()).with(p.nonzero(k), 'proven');
  };
  const checkedPrimitive = () => {
    const exp = c.call('exp', c.mul(k, c.x));
    const value = c.div(exp, k);
    return c.verify(source, value).status === 'proven';
  };
  const nonpositive = c.truth(p.nonpositive(decay));
  const d = exactRationalValue(decay);
  if (nonpositive === 'proven' || d && d.numerator <= 0n) {
    const zero = c.truth(p.zero(decay));
    const negative = c.truth(p.negative(decay));
    if (negative !== 'proven' && c.verify(c.one, c.x).status !== 'proven') return;
    c.restore(initial);
    if (zero !== 'proven') {
      c.require({kind: 'negative', expression: decay});
      slopeNonzero();
      if (!checkedPrimitive()) return;
      c.restore(initial);
    }
    return Object.freeze({kind: 'divergent', reason: 'infinite', sign: reversed ? -1 : 1, ...c.disclose()});
  }

  const condition = Object.freeze({kind: 'positive' as const, expression: decay});
  c.require(condition);
  slopeNonzero();
  if (!checkedPrimitive()) return;
  c.restore(initial);
  const parametric = c.symbols(decay).length !== 0;
  if (parametric) c.conditions.set(`positive:${structuralKey(decay)}`, condition);
  const argumentAtBound = c.reduce(c.mul(k, finite));
  const v = exactRationalValue(argumentAtBound)?.numerator === 0n ? c.one : c.call('exp', argumentAtBound);
  const result = c.exact(c.reduce(c.div(reversed ? c.neg(v) : v, decay)));
  if (result.kind === 'expression' && parametric && c.options.conditions === 'all') {
    const excluded = Object.freeze({conditions: Object.freeze([{kind: 'nonpositive' as const, expression: decay}])});
    return Object.freeze({...result, excluded: Object.freeze([...(result.excluded ?? []), excluded])});
  }
  return result;
}
