import {isFunctionNode, isOperatorNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {exactRationalValue} from '../core/exact-rational.js';
import type {SymbolicPredicate} from '../core/predicate.js';
import {substituteSymbol} from '../core/substitution.js';
import {unwrapIntegralNode} from './integrate.js';
import type {IntegrationContext} from './integrate.js';

const elementary = Object.freeze({
  sin: Math.sin, cos: Math.cos, tan: Math.tan, sec: (x: number) => 1 / Math.cos(x),
  exp: Math.exp, log: Math.log, sqrt: Math.sqrt, abs: Math.abs, sinh: Math.sinh, cosh: Math.cosh,
  asin: Math.asin, atan: Math.atan
});

export function disproveIntegralDerivative(source: MathNode, derivative: MathNode, c: IntegrationContext): number | undefined {
  const assumptions = c.assumptions?.entries() ?? [];
  const symbols = [...new Set([...c.symbols(source), ...c.symbols(derivative),
    ...assumptions.flatMap(({predicate}) => c.symbols(predicate.expression))])].sort();
  const bindings = new Map<string, number>();
  const evaluate = (expression: MathNode): number => {
    c.work.charge(1);
    const n = unwrapIntegralNode(expression);
    const known = exactRationalValue(n);
    if (known) return Number(known.numerator) / Number(known.denominator);
    if (isSymbolNode(n)) return bindings.get(n.name) ?? NaN;
    if (isFunctionNode(n) && isSymbolNode(n.fn) && n.args.length === 1 &&
        Object.hasOwn(elementary, n.fn.name) && c.trusted(n.fn.name)) {
      return elementary[n.fn.name as keyof typeof elementary](evaluate(n.args[0]!));
    }
    if (!isOperatorNode(n)) return NaN;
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
      case 'pow': return a! ** b!;
      default: return NaN;
    }
  };
  const satisfies = (p: SymbolicPredicate): boolean | undefined => {
    let node = p.expression;
    for (const [name, value] of bindings) {
      node.traverse(() => c.work.charge(1));
      node = substituteSymbol(node, name, c.host.nodes.constant(value));
    }
    const q = exactRationalValue(node);
    const numeric = q ? q.numerator > 0n ? 1 : q.numerator < 0n ? -1 : 0 : evaluate(p.expression);
    if (!Number.isFinite(numeric)) return;
    if (p.kind === 'domain') return p.domain === 'real' ? true : undefined;
    if (!q && Math.abs(numeric) <= 1e-8) return;
    switch (p.property) {
      case 'positive': return numeric > 0;
      case 'negative': return numeric < 0;
      case 'zero': return numeric === 0;
      case 'nonzero': return numeric !== 0;
      case 'nonpositive': return numeric <= 0;
      case 'nonnegative': return numeric >= 0;
      case 'defined': return true;
      default: return;
    }
  };
  let seed = 0x1f4738d9;
  for (let i = 0; i < 16; i++) {
    for (const symbol of symbols) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      bindings.set(symbol, i === 0 ? 1 : i === 1 ? -1 : ((seed % 63) - 31) / 8);
    }
    if (!assumptions.every(({predicate, truth}) => satisfies(predicate) === (truth === 'proven'))) continue;
    const a = evaluate(source);
    const b = evaluate(derivative);
    const residual = Math.abs(a - b);
    if (Number.isFinite(residual) && residual > 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))) return residual;
  }
}
