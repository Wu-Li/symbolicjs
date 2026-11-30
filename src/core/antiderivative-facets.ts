import type {MathNode} from 'mathjs';
import type {NodeBuilder} from './node-builder.js';
import type {Condition} from '../solve-types.js';

export interface AntiderivativeFacetResult {
  readonly value: MathNode;
  readonly conditions: readonly Condition[];
}

export type AntiderivativeFacet = (
  argument: MathNode, nodes: Pick<NodeBuilder, 'call' | 'operator' | 'constant'>
) => AntiderivativeFacetResult | null;

const unary = (name: string, negative = false): AntiderivativeFacet => (argument, nodes) => {
  const value = nodes.call(name, [argument]);
  return {value: negative ? nodes.operator('-', 'unaryMinus', [value]) : value, conditions: []};
};

export const DEFAULT_ANTIDERIVATIVE_FACETS: Readonly<Record<string, AntiderivativeFacet>> = Object.freeze({
  exp: unary('exp'),
  sin: unary('cos', true),
  cos: unary('sin'),
  sinh: unary('cosh'),
  cosh: unary('sinh'),
  tan: (argument, nodes) => {
    const cosine = nodes.call('cos', [argument]);
    const value = nodes.call('log', [nodes.call('abs', [cosine])]);
    return {value: nodes.operator('-', 'unaryMinus', [value]), conditions: [{kind: 'nonzero', expression: cosine}]};
  },
  log: (argument, nodes) => {
    const product = nodes.operator('*', 'multiply', [argument, nodes.call('log', [argument])]);
    return {value: nodes.operator('-', 'subtract', [product, argument]), conditions: [{kind: 'positive', expression: argument}]};
  }
});
