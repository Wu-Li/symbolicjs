import {isFunctionNode, isOperatorNode, isParenthesisNode, isSymbolNode} from 'mathjs';
import type {MathNode} from 'mathjs';
import {ExactField, MatrixDecline} from '../algebra/exact-field.js';
import {sortedTerms} from '../algebra/multivariate.js';
import {exactRationalValue} from '../core/exact-rational.js';
import {structuralKey} from '../core/structural-key.js';
import type {IntegrationContext} from './integrate.js';

const unwrap = (node: MathNode): MathNode => isParenthesisNode(node) ? unwrap(node.content) : node;

export class IntegralNormalForm {
  readonly #atoms = new Map<string, MathNode>();
  readonly #squares = new Map<string, MathNode>();
  constructor(readonly context: IntegrationContext) {}

  #atom(expression: MathNode): MathNode {
    const key = structuralKey(expression);
    const found = this.#atoms.get(key);
    if (found) return found;
    const symbol = this.context.host.nodes.symbol(`integralAtom${this.#atoms.size}`);
    this.#atoms.set(key, symbol);
    return symbol;
  }

  encode(input: MathNode): MathNode {
    const c = this.context;
    c.work.charge(1);
    const n = unwrap(input);
    const number = exactRationalValue(n);
    if (number) return c.rational(number);
    if (isFunctionNode(n) && isSymbolNode(n.fn) && n.args.length === 1) {
      const argument = c.reduce(n.args[0]!);
      if (n.fn.name === 'tan' && c.trusted('tan', 'sin', 'cos')) {
        return c.div(this.#atom(c.call('sin', argument)), this.encode(c.call('cos', argument)));
      }
      if (n.fn.name === 'sec' && c.trusted('sec', 'cos')) {
        return c.div(c.one, this.encode(c.call('cos', argument)));
      }
      const atom = this.#atom(c.call(n.fn.name, argument));
      const name = this.#name(atom);
      if (!this.#squares.has(name)) {
        const two = c.host.nodes.constant(2);
        if (n.fn.name === 'cos' && c.trusted('sin', 'cos')) {
          this.#squares.set(name, c.sub(c.one, c.pow(this.#atom(c.call('sin', argument)), two)));
        }
        if ((n.fn.name === 'abs' || n.fn.name === 'sqrt') && c.trusted(n.fn.name)) this.#squares.set(name, n.fn.name === 'abs' ? c.pow(this.encode(argument), two) : this.encode(argument));
      }
      return atom;
    }
    if (!isOperatorNode(n)) return this.#atom(n);
    if (n.fn === 'pow' && n.args.length === 2) {
      const base = unwrap(n.args[0]!);
      const exponent = c.reduce(n.args[1]!);
      const integer = exactRationalValue(exponent);
      if (isFunctionNode(base) && isSymbolNode(base.fn) && base.args.length === 1 && integer?.denominator === 1n) {
        const argument = c.reduce(base.args[0]!);
        if (base.fn.name === 'exp' && c.trusted('exp')) {
          return this.#atom(c.call('exp', c.reduce(c.mul(argument, exponent))));
        }
      }
      if (!integer || integer.denominator !== 1n) return this.#atom(c.pow(c.reduce(base), exponent));
      return c.pow(this.encode(base), exponent);
    }
    if (n.fn === 'multiply' && c.trusted('exp')) {
      const flatten = (part: MathNode): MathNode[] => {
        c.work.charge(1);
        const open = unwrap(part);
        return isOperatorNode(open) && open.fn === 'multiply' ? open.args.flatMap(flatten) : [open];
      };
      const exponents: MathNode[] = [];
      const factors = flatten(n).filter((factor) => {
        const part = unwrap(factor);
        if (!isFunctionNode(part) || !isSymbolNode(part.fn) || part.fn.name !== 'exp' || part.args.length !== 1) return true;
        exponents.push(part.args[0]!);
        return false;
      });
      if (exponents.length > 1) return [...factors.map((part) => this.encode(part)),
        this.#atom(c.call('exp', c.reduce(exponents.reduce((a, b) => c.add(a, b)))))]
        .reduce((a, b) => c.mul(a, b));
    }
    return c.host.nodes.operator(n.op, n.fn, n.args.map((arg) => this.encode(arg)));
  }

  #name(node: MathNode): string { return (node as {name?: string}).name!; }

  equal(left: MathNode, right: MathNode): boolean {
    if (structuralKey(left) === structuralKey(right)) return true;
    const a = this.encode(left);
    const b = this.encode(right);
    const names = [...this.#atoms.values()].map((node) => this.#name(node));
    const field = new ExactField(names, new Map(), 128, this.context.work, this.context.host.nodes);
    try {
      const difference = field.minus(field.read(a), field.read(b));
      if (!difference.n.size) return true;
      if (!this.#squares.size) return false;
      const c = this.context;
      const powers = names.map((name) => this.#squares.get(name));
      let current = difference;
      for (let pass = 0; pass <= this.#squares.size; pass++) {
        let changed = false;
        let reduced = field.zeroValue;
        for (const term of sortedTerms(current.n)) {
          let value = field.constant(term.coefficient);
          for (const [index, exponent] of term.exponents.entries()) {
            c.work.charge(1);
            if (!exponent) continue;
            const square = powers[index];
            const count = square ? Math.floor(exponent / 2) : 0;
            const variable = c.host.nodes.symbol(names[index]!);
            if (square && count) {
              value = field.times(value, field.read(c.pow(square, c.host.nodes.constant(count))));
              changed = true;
            }
            const remaining = exponent - 2 * count;
            if (remaining) value = field.times(value, field.read(c.pow(variable, c.host.nodes.constant(remaining))));
          }
          reduced = field.plus(reduced, value);
        }
        if (!reduced.n.size) return true;
        if (!changed) return false;
        current = reduced;
      }
      return false;
    } catch (error) {
      if (error instanceof MatrixDecline) return false;
      throw error;
    }
  }
}
