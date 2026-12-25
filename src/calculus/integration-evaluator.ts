import {isFunctionNode, isOperatorNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {exactRationalValue} from '../core/exact-rational.js';
import {exponentKind} from '../core/odd-root.js';
import type {IntegrationContext} from './integrate.js';
import {unwrapIntegralNode} from './integrate.js';

const elementary = Object.freeze({
  sin: Math.sin, cos: Math.cos, tan: Math.tan, sec: (x: number) => 1 / Math.cos(x),
  exp: Math.exp, log: Math.log, sqrt: Math.sqrt, abs: Math.abs, sinh: Math.sinh, cosh: Math.cosh,
  asin: Math.asin, atan: Math.atan
});

const lookup = (c: IntegrationContext, name: string): unknown =>
  (c.host.math as typeof c.host.math & {lookup(name: string): unknown}).lookup(name);

export function realScalar(expression: MathNode, c: IntegrationContext, bindings: ReadonlyMap<string, number>, configured = false): number {
  const evaluate = (child: MathNode) => realScalar(child, c, bindings, configured);
  c.work.charge(1);
  const n = unwrapIntegralNode(expression);
  const known = exactRationalValue(n);
  if (known) return Number(known.numerator) / Number(known.denominator);
  if (isSymbolNode(n)) {
    if (bindings.has(n.name)) return bindings.get(n.name)!;
    if (!configured) return NaN;
    const value = lookup(c, n.name);
    if (n.name === 'pi' && value === Math.PI || n.name === 'e' && value === Math.E) return value as number;
    return NaN;
  }
  if (isFunctionNode(n) && isSymbolNode(n.fn) && n.args.length === 1 &&
      Object.hasOwn(elementary, n.fn.name) && c.trusted(n.fn.name)) {
    if (configured) {
      const value = lookup(c, n.fn.name) as ((...args: never[]) => unknown) & {signatures?: Record<string, unknown>};
      if (typeof value !== 'function' || !Object.hasOwn(value, 'signatures') ||
          typeof value.signatures?.number !== 'function') return NaN;
    }
    return elementary[n.fn.name as keyof typeof elementary](evaluate(n.args[0]!));
  }
  if (!isOperatorNode(n)) return NaN;
  const valid = n.fn === 'add' || n.fn === 'multiply' ? n.args.length > 0 :
    n.fn === 'unaryMinus' || n.fn === 'unaryPlus' ? n.args.length === 1 : n.args.length === 2;
  if (!valid) return NaN;
  const values = n.args.map(evaluate);
  if (!values.every(Number.isFinite)) return NaN;
  const [a, b] = values;
  switch (n.fn) {
    case 'unaryPlus': return a!;
    case 'unaryMinus': return -a!;
    case 'add': return values.reduce((sum, v) => sum + v, 0);
    case 'multiply': return values.reduce((product, v) => product * v, 1);
    case 'subtract': return a! - b!;
    case 'divide': return a! / b!;
    case 'pow': {
      const root = a! < 0 ? exponentKind(n.args[1]!, c.host.nodes) : undefined;
      if (root?.kind !== 'odd-root') return a! ** b!;
      return (root.p % 2n === 0n ? 1 : -1) * (-a!) ** b!;
    }
    default: return NaN;
  }
}
