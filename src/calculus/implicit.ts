import {withHelp} from '../help/documentation.js';
import {implicitDerivativeDoc} from '../help/catalog.js';
// E3.2: `implicitDerivative(equation, dependent, independent, options?)` (symbolicjs/calculus).
// See docs/roadmap/epic-3-differentiation.md (E3.2). With F = lhs - rhs, the value is -F_x / F_y at points with
// F = 0, F continuously differentiable near the point and F_y != 0 (implicit function theorem). Every condition
// stays in `conditions` in both modes (the curve has measure zero in the plane; decision D3).
import type {MathNode} from 'mathjs';
import {customFactory} from '../custom-factory.js';
import {EQUALITY_OPERATOR} from '../constants.js';
import {splitEquation} from '../parse-equation.js';
import type {SymbolicPredicate} from '../core/predicate.js';
import type {ExpressionStep} from '../core/expression-result.js';
import {predicateKey} from '../core/predicate.js';
import {createContext, finishResult, guard, isFailure, runEngine, unsupported, variableName} from './differentiate.js';
import type {DifferentiateHost, DifferentiateOptions, DifferentiateResult} from './differentiate.js';

const RELATIONAL = new Set(['equal', 'unequal', 'smaller', 'larger', 'smallerEq', 'largerEq']);

function checkSide(node: MathNode): MathNode {
  node.traverse((candidate) => {
    if (candidate.type === 'AssignmentNode' || candidate.type === 'BlockNode' || candidate.type === 'FunctionAssignmentNode') {
      throw new SyntaxError(`${candidate.type} is not allowed in an equation`);
    }
  });
  return node;
}

/** `F` such that the equation is `F = 0`: `lhs - rhs` for an equation, the expression itself otherwise. */
function residual(input: unknown, host: DifferentiateHost): MathNode {
  let lhs: MathNode | null = null;
  let rhs: MathNode | null = null;
  let expression: MathNode | null = null;
  if (typeof input === 'string') {
    if (input.includes(EQUALITY_OPERATOR)) {
      const sides = splitEquation(input);
      lhs = checkSide(host.nodes.parse(sides.lhs));
      rhs = checkSide(host.nodes.parse(sides.rhs));
    } else {
      expression = host.nodes.parse(input);
    }
  } else if ((input as {isEqualityNode?: boolean})?.isEqualityNode === true) {
    lhs = (input as unknown as {lhs: MathNode}).lhs;
    rhs = (input as unknown as {rhs: MathNode}).rhs;
  } else if ((input as MathNode)?.isNode) {
    expression = input as MathNode;
  } else {
    throw new TypeError('implicitDerivative expects an equation, a MathJS node or an expression string');
  }
  if (lhs !== null && rhs !== null) return host.nodes.operator('-', 'subtract', [lhs, rhs]);
  checkSide(expression!);
  if (expression!.type === 'OperatorNode' && RELATIONAL.has((expression as unknown as {fn: string}).fn)) {
    throw new TypeError('A relational expression is not an equation; use =:= or an expression meaning F = 0');
  }
  return expression!;
}

function run(equation: unknown, dependent: unknown, independent: unknown, options: DifferentiateOptions, host: DifferentiateHost): DifferentiateResult {
  const context = createContext(options, host);
  const y = variableName(dependent, host);
  const x = variableName(independent, host);
  if (x === y) throw new TypeError('dependent and independent variables must differ');
  const F = residual(equation, host);
  if (options.domain === 'complex') return unsupported('complex-domain');

  const union = new Map<string, SymbolicPredicate>();
  const steps: ExpressionStep[] = [];
  const parts: Record<'F_x' | 'F_y', MathNode> = {} as never;
  for (const [label, variable] of [['F_x', x], ['F_y', y]] as const) {
    const derived = runEngine(F, variable, context);
    if (isFailure(derived)) return derived;
    // Both x and y are later variables for F's partials: the implicit function theorem needs F in C^1 near the point.
    const failure = guard(derived.hypotheses, [x, y], false, context, union);
    if (failure) return failure;
    if (options.diagnostics) {
      for (const rule of derived.rules) steps.push(Object.freeze({rule: `differentiate:${label}:${rule.rule}`, before: rule.before, after: rule.after}));
    }
    parts[label] = derived.value;
  }
  const nonzero = host.predicates.nonzero(parts.F_y);
  union.set(predicateKey(nonzero), nonzero);
  const quotient = host.nodes.operator('/', 'divide', [parts.F_x, parts.F_y]);
  const value = host.nodes.operator('-', 'unaryMinus', [quotient]);
  return finishResult(value, union, steps, context, 'conditions');
}

/** `math.implicitDerivative(equation, dependent, independent, options?)`. */
export const createImplicitDerivative = /* @__PURE__ */ withHelp(customFactory('implicitDerivative', ['symbolic'], (dependencies) => {
  const host = (dependencies as {symbolic: DifferentiateHost}).symbolic;
  return (equation: unknown, dependent: string, independent: string, options: DifferentiateOptions = {}): DifferentiateResult =>
    run(equation, dependent, independent, options, host);
}), implicitDerivativeDoc);
