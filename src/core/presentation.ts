import {isConstantNode, isOperatorNode, isParenthesisNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import type {NodeBuilder} from './node-builder.js';

function negative(value: unknown): boolean {
  if (typeof value === 'number') return value < 0 || Object.is(value, -0);
  if (typeof value === 'bigint') return value < 0n;
  if (value && typeof value === 'object') {
    const candidate = value as {isNegative?: () => boolean; s?: unknown};
    if (typeof candidate.isNegative === 'function') return candidate.isNegative();
    if (typeof candidate.s === 'number' || typeof candidate.s === 'bigint') return Number(candidate.s) < 0;
  }
  return false;
}

/** Whether a constant's printed form would re-parse differently as this operand. */
function unsafeOperand(node: MathNode, base: boolean): boolean {
  if (!isConstantNode(node)) return false;
  const value = node.value as unknown as {isComplex?: boolean; isFraction?: boolean; d?: unknown};
  if (value && typeof value === 'object') {
    // Complex values print as "2 + 3i" and Fractions as "1/3": both need grouping.
    if (value.isComplex === true) return true;
    if (value.isFraction === true) return String(value.d) !== '1' || (base && negative(value));
  }
  // A negative base prints as "-5 ^ 2", which re-parses as -(5 ^ 2).
  return base && negative(node.value);
}

/**
 * Returns a tree whose `toString()` re-parses to the same value, by parenthesizing
 * constants whose printed form is ambiguous in their operand position. Evaluation
 * and structure are otherwise unchanged; a tree that is already safe is returned as is.
 */
export function printSafe(node: MathNode, nodes: NodeBuilder): MathNode {
  const unsafe = (candidate: MathNode, path: string, parent: MathNode | null): boolean =>
    Boolean(parent && isOperatorNode(parent) && parent.args.length === 2 &&
      !isParenthesisNode(candidate) &&
      unsafeOperand(candidate, parent.fn === 'pow' && path === 'args[0]'));
  let found = false;
  node.traverse((candidate, path, parent) => {
    found ||= unsafe(candidate, path, parent);
  });
  if (!found) {
    return node;
  }
  return node.transform<MathNode>((candidate, path, parent) =>
    unsafe(candidate, path, parent) ? nodes.parenthesis(candidate) : candidate
  );
}
