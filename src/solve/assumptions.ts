import type {MathNode} from 'mathjs';
import type {AssumptionSet} from '../core/assumptions.js';
import type {PredicateFactory, SymbolicPredicate} from '../core/predicate.js';
import type {Condition, SolveAssumption} from '../solve-types.js';

/** What parsing assumptions needs from the instance. */
export interface AssumptionParsing {
  parse(source: string): MathNode;
  readonly predicates: PredicateFactory;
  readonly nodes: {
    operator(op: string, fn: string, args: MathNode[]): MathNode;
  };
  conditionToPredicate(condition: Condition): SymbolicPredicate;
}

const RELATION_PROPERTIES: Readonly<Record<string, 'positive' | 'nonnegative' | 'negative' | 'nonpositive' | 'nonzero' | 'zero'>> =
  Object.freeze({
    larger: 'positive',
    largerEq: 'nonnegative',
    smaller: 'negative',
    smallerEq: 'nonpositive',
    unequal: 'nonzero',
    equal: 'zero'
  });

function isZeroLiteral(node: MathNode): boolean {
  return node.type === 'ConstantNode' && (node as MathNode & {value: unknown}).value === 0;
}

function isCondition(value: unknown): value is Condition {
  return Boolean(value) && typeof value === 'object' &&
    typeof (value as {kind?: unknown}).kind === 'string' &&
    Boolean((value as {expression?: {isNode?: unknown}}).expression?.isNode);
}

/** Whether a value has the AssumptionSet shape (checked without importing it). */
export function isAssumptionSet(value: unknown): value is AssumptionSet {
  return Boolean(value) && typeof value === 'object' &&
    typeof (value as {entries?: unknown}).entries === 'function' &&
    typeof (value as {ask?: unknown}).ask === 'function' &&
    typeof (value as {with?: unknown}).with === 'function';
}

/** Shape check for `SolveOptions.assumptions`, used by option validation. */
export function validateAssumptionsShape(value: unknown): void {
  if (isAssumptionSet(value)) return;
  if (!Array.isArray(value) || value.some((entry) =>
    typeof entry !== 'string' && !(entry as {isNode?: unknown})?.isNode && !isCondition(entry))) {
    throw new TypeError(
      'Solve option "assumptions" must be an array of relation strings, MathJS nodes or conditions'
    );
  }
}

/**
 * Parses caller assumptions into predicates. A relation `l op r` becomes a
 * predicate on `l - r` (or on `l` when `r` is the literal 0): `>` positive, `>=`
 * nonnegative, `<` negative, `<=` nonpositive, `!=` nonzero, `==` zero. `and`
 * splits into its parts and a chained comparison (`0 < x < 1`) into consecutive
 * pairs. Anything else, including `=` (assignment), `or` and `not`, throws a
 * TypeError. The order of the input does not affect the result.
 */
export function parseAssumptions(
  input: readonly SolveAssumption[],
  parsing: AssumptionParsing
): readonly SymbolicPredicate[] {
  const predicates: SymbolicPredicate[] = [];
  const relation = (fn: string, left: MathNode, right: MathNode, source: string): void => {
    const property = RELATION_PROPERTIES[fn];
    if (!property) {
      throw new TypeError(`Unsupported assumption relation in "${source}"`);
    }
    const difference = isZeroLiteral(right)
      ? left
      : parsing.nodes.operator('-', 'subtract', [left, right]);
    predicates.push(parsing.predicates.property(property, difference));
  };
  const visit = (node: MathNode, source: string): void => {
    let current = node;
    while (current.type === 'ParenthesisNode') {
      current = (current as MathNode & {content: MathNode}).content;
    }
    if (current.type === 'AssignmentNode') {
      throw new TypeError(`Assumption "${source}" is an assignment; write "==" for equality`);
    }
    if (current.type === 'RelationalNode') {
      const chained = current as MathNode & {conditionals: readonly string[]; params: readonly MathNode[]};
      chained.conditionals.forEach((fn, index) =>
        relation(fn, chained.params[index]!, chained.params[index + 1]!, source));
      return;
    }
    if (current.type === 'OperatorNode') {
      const operator = current as MathNode & {fn: string; args: readonly MathNode[]};
      if (operator.fn === 'and') {
        operator.args.forEach((argument) => visit(argument, source));
        return;
      }
      if (operator.args.length === 2 && RELATION_PROPERTIES[operator.fn]) {
        relation(operator.fn, operator.args[0]!, operator.args[1]!, source);
        return;
      }
    }
    throw new TypeError(
      `Assumption "${source}" must be a relation (>, >=, <, <=, !=, ==), optionally joined with "and"`
    );
  };
  for (const entry of input) {
    if (isCondition(entry)) {
      predicates.push(parsing.conditionToPredicate(entry));
    } else if (typeof entry === 'string') {
      visit(parsing.parse(entry), entry);
    } else {
      visit(entry as MathNode, (entry as MathNode).toString());
    }
  }
  return Object.freeze(predicates);
}
