import {isConstantNode, isOperatorNode, isParenthesisNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import type {PolynomialWork} from '../algebra/univariate.js';
import {conditionToPredicate} from '../core/legacy-condition.js';
import {substituteSymbol} from '../core/substitution.js';
import type {AssumptionSet} from '../core/assumptions.js';
import type {DomainOfHost} from '../inequalities/domain.js';
import type {Condition} from '../solve-types.js';

const unwrap = (node: MathNode): MathNode => isParenthesisNode(node) ? unwrap(node.content) : node;

export function infiniteEnd(node: MathNode, host: DomainOfHost, work: PolynomialWork): -1 | 1 | undefined {
  work.charge(1);
  if (isParenthesisNode(node)) return infiniteEnd(node.content, host, work);
  if (isConstantNode(node)) return node.value === Infinity ? 1 : node.value === -Infinity ? -1 : undefined;
  if (isSymbolNode(node) && node.name === 'Infinity') {
    const math = host.math as typeof host.math & {lookup(name: string): unknown};
    return math.lookup('Infinity') === Infinity ? 1 : undefined;
  }
  if (isOperatorNode(node) && node.fn === 'unaryMinus' && node.args.length === 1) {
    const inner = infiniteEnd(node.args[0]!, host, work);
    if (inner !== undefined) return inner === 1 ? -1 : 1;
  }
}

export function reciprocalChart(expression: MathNode, variable: string, end: -1 | 1, host: DomainOfHost, work: PolynomialWork): MathNode {
  const {nodes} = host;
  expression.traverse(() => work.charge(1));
  const replacement = nodes.operator('/', 'divide', [nodes.constant(end), nodes.symbol(variable)]);
  return substituteSymbol(expression, variable, replacement);
}

export function fittedAssumptions(
  host: DomainOfHost, work: PolynomialWork, current: AssumptionSet | undefined, conditions: readonly Condition[]
): AssumptionSet | undefined {
  for (const condition of conditions) {
    condition.expression.traverse(() => work.charge(1));
    let {kind, expression} = condition;
    expression = unwrap(expression);
    while (isOperatorNode(expression) && expression.fn === 'unaryMinus' && expression.args.length === 1) {
      const reflected = {positive: 'negative', negative: 'positive', nonpositive: 'nonnegative', nonnegative: 'nonpositive'} as const;
      if (kind in reflected) kind = reflected[kind as keyof typeof reflected];
      expression = unwrap(expression.args[0]!);
    }
    const predicate = conditionToPredicate(host.predicates, {kind, expression});
    if (host.ask(predicate, {domain: 'real', mode: 'strict', ...(current ? {assumptions: current} : {})}).truth === 'disproven') {
      throw new RangeError('Incompatible local conditions');
    }
    current = (current ?? host.assumptions()).with(predicate, 'proven');
  }
  return current;
}
