import {isFunctionNode, isOperatorNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {ExactField, MatrixDecline} from '../algebra/exact-field.js';
import {AssumptionSet} from '../core/assumptions.js';
import {exactRationalValue} from '../core/exact-rational.js';
import {freshSymbolName, substituteSymbol, substituteSymbols} from '../core/substitution.js';
import {structuralKey} from '../core/structural-key.js';
import type {Condition} from '../solve-types.js';
import {Decline, IntegrationContext, unwrapIntegralNode} from './integrate.js';
import type {Candidate} from './integrate.js';

const key = (node: MathNode): string => structuralKey(node, {parentheses: 'transparent'});

export function substitution(source: MathNode, c: IntegrationContext): Candidate | undefined {
  const choices = new Map<string, MathNode>();
  const used = new Set<string>([c.target]);
  const names = (node: MathNode) => node.traverse((part) => {
    c.work.charge(1);
    if (isSymbolNode(part)) used.add(part.name);
  });
  const fresh = (base: string) => {
    let name = freshSymbolName(used, base);
    while (c.host.math.has(name)) {
      c.work.charge(1);
      used.add(name);
      name = freshSymbolName(used, base);
    }
    used.add(name);
    return name;
  };
  const add = (node: MathNode) => {
    const n = unwrapIntegralNode(node);
    if ((isOperatorNode(n) || isFunctionNode(n)) && c.symbols(n).includes(c.target)) choices.set(key(n), n);
  };
  names(source);
  source.traverse((node, _path, parent) => {
    c.work.charge(1);
    if (parent) add(node);
  });
  for (const {predicate} of c.assumptions?.entries() ?? []) names(predicate.expression);
  for (const excluded of c.generic.values()) {
    for (const condition of excluded.conditions) names(condition.expression);
    if (excluded.specialization) names(excluded.specialization);
  }
  if (!choices.size) return;
  const original = c.snapshot();
  const parameterAssumptions = (c.assumptions?.entries() ?? []).filter(
    ({predicate}) => !c.symbols(predicate.expression).includes(c.target));
  const pulledScope = (inner: IntegrationContext, g: MathNode, variable: string) => {
    const pulled = (condition: Condition) => ({
      ...condition, expression: substituteSymbol(condition.expression, variable, g)
    });
    const append = (condition: Condition) => {
      c.work.charge(1);
      const next = pulled(condition);
      const excluded = inner.generic.get(`${condition.kind}:${structuralKey(condition.expression)}`);
      const specialization = excluded?.specialization;
      c.require(next, excluded && {conditions: excluded.conditions.map(pulled),
        ...(specialization ? {specialization: substituteSymbol(specialization, variable, g)} : {})});
    };
    for (const condition of inner.conditions.values()) append(condition);
  };

  for (const [match, g] of choices) {
    c.work.charge(1);
    let accepted = false;
    try {
      const derivative = c.derivative(g);
      if (!derivative) continue;
      names(derivative);
      const variable = fresh('__symbolicjs_substitution');
      const coordinate = c.host.nodes.symbol(variable);
      const replace = (expression: MathNode) => expression.transform<MathNode>((node, path, parent) => {
        c.work.charge(1);
        if (parent && isFunctionNode(parent) && path === 'fn') return node;
        return key(node) === match ? coordinate : node;
      });
      const ratioInput = c.div(replace(source), replace(derivative));
      const atoms = new Map<string, string>();
      const restore = new Map<string, MathNode>();
      const encode = (node: MathNode): MathNode => {
        c.work.charge(1);
        const n = unwrapIntegralNode(node);
        if (isFunctionNode(n) || isOperatorNode(n) && n.fn === 'pow' &&
            exactRationalValue(n.args[1]!)?.denominator !== 1n) {
          const id = key(n);
          let name = atoms.get(id);
          if (!name) {
            name = fresh('__symbolicjs_ratio');
            atoms.set(id, name);
            restore.set(name, n);
          }
          return c.host.nodes.symbol(name);
        }
        if (isOperatorNode(n)) return c.host.nodes.operator(n.op, n.fn, n.args.map(encode));
        return n;
      };
      const encoded = encode(ratioInput);
      const field = new ExactField(c.symbols(encoded), new Map(), 128, c.work, c.host.nodes);
      const ratio = substituteSymbols(field.emit(field.read(encoded)), restore);
      if (c.symbols(ratio).includes(c.target)) continue;
      c.restore(original);
      const inner = new IntegrationContext(variable, {...c.options, assumptions: new AssumptionSet(parameterAssumptions)},
        c.host, c.counter);
      inner.normalizeAssumptions();

      let normalized = ratio;
      if (isOperatorNode(ratio) && ratio.fn === 'divide' && ratio.args.length === 2) {
        const denominator = unwrapIntegralNode(ratio.args[1]!);
        if (isOperatorNode(denominator) && denominator.fn === 'multiply') {
          const constant = denominator.args.filter((arg) => !inner.symbols(arg).includes(variable));
          const dependent = denominator.args.filter((arg) => inner.symbols(arg).includes(variable));
          if (constant.length && dependent.length) {
            const product = (parts: readonly MathNode[]) => parts.reduce((a, b) => inner.mul(a, b));
            normalized = inner.div(inner.div(ratio.args[0]!, product(dependent)), product(constant));
          }
        }
      }
      inner.domain(normalized);
      const primitive = inner.propose(normalized);
      if (!primitive) continue;
      pulledScope(inner, g, variable);
      let value = substituteSymbol(primitive.value, variable, g);
      if (c.trusted('abs')) {
        value = value.transform<MathNode>((node) => {
          c.work.charge(1);
          if (!isFunctionNode(node) || !isSymbolNode(node.fn) || node.fn.name !== 'abs' || node.args.length !== 1) return node;
          const argument = node.args[0]!;
          if (c.truth(c.host.predicates.positive(argument)) === 'proven') return argument;
          if (c.truth(c.host.predicates.negative(argument)) === 'proven') return c.neg(argument);
          return node;
        });
      }
      if (c.symbols(value).includes(variable)) continue;
      const verification = c.verify(source, value);
      if (verification.status === 'proven') {
        accepted = true;
        return {value, method: 'substitution', verification};
      }
    } catch (error) {
      if (!(error instanceof MatrixDecline) && !(error instanceof Decline)) throw error;
    } finally {
      if (!accepted) c.restore(original);
    }
  }
  return;
}
