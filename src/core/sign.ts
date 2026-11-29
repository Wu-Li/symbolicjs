import {isConstantNode, isFunctionNode, isOperatorNode, isParenthesisNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {exactRationalValue} from './exact-rational.js';
import type {OperationContext} from './operation-context.js';
import type {Judgment, PredicateFactory, SymbolicPredicate, SymbolicProperty} from './predicate.js';
import type {OperatorSemantic} from './registry.js';

/** A set of possible real signs, as a bit mask. */
export type SignSet = number;
export const NEGATIVE: SignSet = 1;
export const ZERO: SignSet = 2;
export const POSITIVE: SignSet = 4;
export const ANY_SIGN: SignSet = NEGATIVE | ZERO | POSITIVE;

/** The signs a sign property admits. */
export const PROPERTY_SIGNS: Readonly<Partial<Record<SymbolicProperty, SignSet>>> = Object.freeze({
  zero: ZERO,
  nonzero: NEGATIVE | POSITIVE,
  positive: POSITIVE,
  nonnegative: ZERO | POSITIVE,
  negative: NEGATIVE,
  nonpositive: NEGATIVE | ZERO
});

/** An inferred sign set and the requirements under which it holds. */
export interface SignInference {
  readonly set: SignSet;
  readonly requirements: readonly SymbolicPredicate[];
}

export interface SignHost {
  ask(predicate: SymbolicPredicate, context: OperationContext): Judgment;
  readonly predicates: PredicateFactory;
  operatorSemantic(fn: string): OperatorSemantic;
  /** The registry sign facet of a function, if any. */
  signFacet(name: string): SignFacet | undefined;
  /** Whether a symbol is resolved by the instance namespace or the scope. */
  isResolved(name: string, context: OperationContext): boolean;
}

/** What a registry sign facet may use. */
export interface SignFacetHelpers {
  /** The inferred sign set of an argument (or of an expression built from one). */
  sign(node: MathNode): SignSet;
  /** Records a requirement under which the facet's answer holds. */
  require(predicate: SymbolicPredicate): void;
  readonly predicates: PredicateFactory;
  readonly nodes: OperationContext['nodes'];
}

/**
 * A registry sign facet: the possible real signs of a call, given its arguments,
 * or null when the facet does not apply (for example a two-argument log).
 */
export type SignFacet = (args: readonly MathNode[], helpers: SignFacetHelpers) => SignSet | null;

/** Nodes visited per top-level query; exhaustion gives an unknown sign. */
export const SIGN_NODE_BUDGET = 20000;

const ORDERED: readonly [SymbolicProperty, SignSet][] = [
  ['positive', POSITIVE],
  ['negative', NEGATIVE],
  ['zero', ZERO],
  ['nonnegative', ZERO | POSITIVE],
  ['nonpositive', NEGATIVE | ZERO],
  ['nonzero', NEGATIVE | POSITIVE]
];

function each(set: SignSet): SignSet[] {
  return [NEGATIVE, ZERO, POSITIVE].filter((sign) => (set & sign) !== 0);
}

function addSigns(left: SignSet, right: SignSet): SignSet {
  if (left === ZERO) return right;
  if (right === ZERO) return left;
  return left === right ? left : ANY_SIGN;
}

function multiplySigns(left: SignSet, right: SignSet): SignSet {
  if (left === ZERO || right === ZERO) return ZERO;
  return left === right ? POSITIVE : NEGATIVE;
}

function combine(left: SignSet, right: SignSet, operation: (a: SignSet, b: SignSet) => SignSet): SignSet {
  let result = 0;
  for (const a of each(left)) {
    for (const b of each(right)) {
      result |= operation(a, b);
    }
  }
  return result;
}

function negateSigns(set: SignSet): SignSet {
  return (set & ZERO) | ((set & NEGATIVE) ? POSITIVE : 0) | ((set & POSITIVE) ? NEGATIVE : 0);
}

function rationalSign(numerator: bigint): SignSet {
  return numerator === 0n ? ZERO : numerator > 0n ? POSITIVE : NEGATIVE;
}

/**
 * Real-domain sign inference over arithmetic. Leaves are exact rational
 * constants, symbols decided by the assumptions (or, when resolved by the
 * namespace or scope, by the host's judgment of their value), and function
 * calls judged by the host. Never decides a sign from a floating-point value.
 */
export function signOf(
  node: MathNode,
  context: OperationContext,
  host: SignHost
): SignInference | null {
  if (context.domain !== 'real') {
    return null;
  }
  let visited = 0;
  const requirements = new Map<string, SymbolicPredicate>();
  const require = (predicate: SymbolicPredicate): void => {
    const judgment = host.ask(predicate, context);
    if (judgment.truth === 'proven') return;
    for (const requirement of judgment.truth === 'unknown' && judgment.requirements.length > 0
      ? judgment.requirements
      : [predicate]) {
      requirements.set(requirement.expression.toString() + '|' + JSON.stringify(
        requirement.kind === 'domain' ? requirement.domain : requirement.property
      ), requirement);
    }
  };

  /** Sign of a leaf judged by the host (never the query's own root). */
  const judged = (leaf: MathNode): SignSet => {
    let set = ANY_SIGN;
    for (const [property, signs] of ORDERED) {
      const judgment = host.ask(host.predicates.property(property, leaf), context);
      if (judgment.truth === 'proven') {
        set &= signs;
      } else if (judgment.truth === 'disproven') {
        set &= ~signs & ANY_SIGN;
      }
      if (set === POSITIVE || set === NEGATIVE || set === ZERO) break;
    }
    return set === 0 ? ANY_SIGN : set;
  };

  const exactConstants = new WeakSet<MathNode>();
  const constantSubtree = (current: MathNode): boolean => {
    if (isParenthesisNode(current)) return constantSubtree(current.content);
    if (isConstantNode(current)) return exactRationalValue(current) !== null;
    return exactConstants.has(current);
  };

  const helpers: SignFacetHelpers = {
    sign: (argument) => visit(argument, false),
    require,
    predicates: host.predicates,
    nodes: context.nodes
  };

  /** Signs the assumptions state directly about this exact expression. */
  const assumed = (current: MathNode): SignSet => {
    if (context.assumptions.size === 0) return ANY_SIGN;
    let set = ANY_SIGN;
    for (const [property, signs] of ORDERED) {
      const truth = context.assumptions.ask(host.predicates.property(property, current)).truth;
      if (truth === 'proven') set &= signs;
      else if (truth === 'disproven') set &= ~signs & ANY_SIGN;
    }
    return set === 0 ? ANY_SIGN : set;
  };

  /**
   * Signs of a symbol implied by assumed bounds of the form x - c or x + c with an
   * exact constant c (x > 1 is stored as positive(x - 1)).
   */
  const bounded = (name: string): SignSet => {
    let set = ANY_SIGN;
    for (const entry of context.assumptions.entries()) {
      const predicate = entry.predicate;
      if (entry.truth !== 'proven' || predicate.kind !== 'property') continue;
      let expression = predicate.expression;
      while (isParenthesisNode(expression)) expression = expression.content;
      if (!isOperatorNode(expression) || expression.args.length !== 2) continue;
      const [left, right] = expression.args as [MathNode, MathNode];
      if (!isSymbolNode(left) || left.name !== name) continue;
      const offset = exactRationalValue(right);
      if (offset === null || (expression.fn !== 'subtract' && expression.fn !== 'add')) continue;
      // x - c with c the bound.
      const c = expression.fn === 'subtract' ? offset.numerator : -offset.numerator;
      switch (predicate.property) {
        case 'positive': if (c >= 0n) set &= POSITIVE; break;
        case 'nonnegative': set &= c > 0n ? POSITIVE : c === 0n ? ZERO | POSITIVE : ANY_SIGN; break;
        case 'negative': if (c <= 0n) set &= NEGATIVE; break;
        case 'nonpositive': set &= c < 0n ? NEGATIVE : c === 0n ? NEGATIVE | ZERO : ANY_SIGN; break;
        case 'zero': set &= rationalSign(c); break;
        case 'nonzero': if (c === 0n) set &= NEGATIVE | POSITIVE; break;
        default: break;
      }
    }
    return set === 0 ? ANY_SIGN : set;
  };

  function visit(current: MathNode, root: boolean): SignSet {
    if (!isSymbolNode(current) && !isConstantNode(current) && !isParenthesisNode(current)) {
      const stated = assumed(current);
      const computed = visitStructure(current, root);
      const both = stated & computed;
      return both === 0 ? computed : both;
    }
    return visitStructure(current, root);
  }

  function visitStructure(current: MathNode, root: boolean): SignSet {
    visited += 1;
    if (visited > SIGN_NODE_BUDGET) {
      return ANY_SIGN;
    }
    if (isParenthesisNode(current)) {
      return visit(current.content, root);
    }
    if (isConstantNode(current)) {
      const exact = exactRationalValue(current);
      return exact === null ? ANY_SIGN : rationalSign(exact.numerator);
    }
    if (isSymbolNode(current)) {
      if (host.isResolved(current.name, context)) {
        return root ? ANY_SIGN : judged(current);
      }
      return assumed(current) & bounded(current.name);
    }
    if (isFunctionNode(current)) {
      const name = isSymbolNode(current.fn) ? current.fn.name : undefined;
      const facet = name === undefined ? undefined : host.signFacet(name);
      if (facet) {
        const set = facet(current.args, helpers);
        if (set !== null && set !== 0) return set;
      }
      return root ? ANY_SIGN : judged(current);
    }
    if (!isOperatorNode(current)) {
      return ANY_SIGN;
    }
    const args = current.args;
    const semantic = host.operatorSemantic(current.fn);
    if (semantic === 'power') {
      if (args.length !== 2) return ANY_SIGN;
      const set = power(args[0]!, args[1]!);
      if (constantSubtree(args[0]!) && constantSubtree(args[1]!)) {
        const exact = exactRationalValue(current);
        if (exact !== null) {
          exactConstants.add(current);
          return rationalSign(exact.numerator);
        }
      }
      return set;
    }
    const signs = args.map((argument) => visit(argument, false));
    // A constant subtree is decided exactly (2 - 3 is negative), computed only
    // when every operand is an exact constant, so large trees stay linear.
    if (args.every((argument) => constantSubtree(argument))) {
      const exact = exactRationalValue(current);
      if (exact !== null) {
        exactConstants.add(current);
        return rationalSign(exact.numerator);
      }
    }
    switch (semantic) {
      case 'negation':
        return signs.length === 1 ? negateSigns(signs[0]!) : ANY_SIGN;
      case 'addition':
        return signs.reduce((total, sign) => combine(total, sign, addSigns), ZERO);
      case 'subtraction':
        return signs.length === 2 ? combine(signs[0]!, negateSigns(signs[1]!), addSigns) : ANY_SIGN;
      case 'multiplication':
        return signs.reduce((total, sign) => combine(total, sign, multiplySigns), POSITIVE);
      case 'division': {
        if (signs.length !== 2) return ANY_SIGN;
        const nonzero = signs[1]! & ~ZERO;
        if (nonzero === 0) return ANY_SIGN;
        if (signs[1]! & ZERO) require(host.predicates.nonzero(args[1]!));
        return combine(signs[0]!, nonzero, multiplySigns);
      }
      default:
        return ANY_SIGN;
    }
  };

  const power = (base: MathNode, exponent: MathNode): SignSet => {
    const value = exactRationalValue(exponent);
    const baseSigns = visit(base, false);
    if (value !== null && value.denominator === 1n) {
      const n = value.numerator;
      if (n === 0n) return POSITIVE;
      const even = n % 2n === 0n;
      let signs = baseSigns;
      if (n < 0n) {
        if (signs & ZERO) require(host.predicates.nonzero(base));
        signs &= ~ZERO;
        if (signs === 0) return ANY_SIGN;
      }
      if (!even) return signs;
      return (signs & ZERO) | ((signs & (NEGATIVE | POSITIVE)) ? POSITIVE : 0);
    }
    // Any other exponent: a positive base gives a positive power; otherwise the
    // real value may not exist, so nothing is inferred.
    return baseSigns === POSITIVE ? POSITIVE : ANY_SIGN;
  };

  const set = visit(node, true);
  return visited > SIGN_NODE_BUDGET || set === ANY_SIGN
    ? null
    : Object.freeze({set, requirements: Object.freeze([...requirements.values()])});
}
