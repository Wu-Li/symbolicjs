import type {MathNode} from 'mathjs';
import type {RefineHost} from './refine.js';

/** Principal inverse builders for the isolation rules. The caller owns range and domain guards. */
export function inverseSqrt(nodes: RefineHost['nodes'], value: MathNode): MathNode {
  return nodes.operator('^', 'pow', [value, nodes.constant(2)]);
}

export function inverseExp(nodes: RefineHost['nodes'], value: MathNode): MathNode {
  return nodes.call('log', [value]);
}

export function inverseLog(nodes: RefineHost['nodes'], value: MathNode, e: MathNode): MathNode {
  return nodes.operator('^', 'pow', [e, value]);
}
