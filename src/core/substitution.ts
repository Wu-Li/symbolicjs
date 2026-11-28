import {isFunctionNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';

/**
 * Immutable, simultaneous symbol substitution shared by the solvers, verification,
 * and parametric families.
 *
 * - Simultaneous: replacements are not themselves substituted, so swapping
 *   `a -> b, b -> a` is safe.
 * - Function names are not variables: in `f(x)`, substituting `f` leaves the call
 *   untouched (MathJS `transform` would otherwise visit the `fn` symbol).
 * - The input tree is never mutated; unchanged subtrees are shared.
 */
export function substituteSymbols(
  node: MathNode,
  replacements: ReadonlyMap<string, MathNode>
): MathNode {
  if (!node?.isNode) {
    throw new TypeError('MathJS node expected for substitution');
  }
  for (const [name, replacement] of replacements) {
    if (typeof name !== 'string' || name.length === 0 || !replacement?.isNode) {
      throw new TypeError('Substitutions must map symbol names to MathJS nodes');
    }
  }
  if (replacements.size === 0) {
    return node;
  }
  return node.transform<MathNode>((candidate, path, parent) => {
    if (parent && isFunctionNode(parent) && path === 'fn') {
      return candidate;
    }
    return isSymbolNode(candidate) && replacements.has(candidate.name)
      ? replacements.get(candidate.name)!
      : candidate;
  });
}

export function substituteSymbol(
  node: MathNode,
  name: string,
  replacement: MathNode
): MathNode {
  return substituteSymbols(node, new Map([[name, replacement]]));
}

/**
 * A symbol name that occurs nowhere in `used`, derived from `base`. Used to bind
 * an atom (for example a trig call) for analysis without capturing caller symbols.
 */
export function freshSymbolName(used: Iterable<string>, base = '__symbolicjs_atom'): string {
  const taken = new Set(used);
  let name = base;
  for (let index = 0; taken.has(name); index += 1) {
    name = `${base}_${index}`;
  }
  return name;
}

/** Replaces one specific subtree (by identity) with a replacement, immutably. */
export function replaceSubtree(root: MathNode, atom: MathNode, replacement: MathNode): MathNode {
  if (!root?.isNode || !atom?.isNode || !replacement?.isNode) {
    throw new TypeError('MathJS nodes expected for subtree replacement');
  }
  return root.transform<MathNode>((candidate) => candidate === atom ? replacement : candidate);
}
