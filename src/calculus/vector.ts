import {withHelp} from '../help/documentation.js';
import {gradientDoc, hessianDoc, jacobianDoc, divergenceDoc, curlDoc, laplacianDoc} from '../help/catalog.js';
// E3.3: gradient, hessian, jacobian, divergence, curl and laplacian (symbolicjs/calculus).
// See docs/roadmap/epic-3-differentiation.md (E3.3). Every entry is its own ordered derivative chain on one shared
// step budget; the result's conditions are the union of every entry's, projected once. The failure reported is the
// first failing entry in the caller's row-major order.
import {isMatrix} from 'mathjs';
import type {MathNode} from 'mathjs';
import {customFactory} from '../custom-factory.js';
import type {SymbolicPredicate} from '../core/predicate.js';
import type {ExpressionStep} from '../core/expression-result.js';
import {
  createContext, derivativeChain, isFailure, projectResult, tidyEntry, unsupported, variablesOf
} from './differentiate.js';
import type {Context, DifferentiateHost, DifferentiateOptions, DifferentiateResult, Failure} from './differentiate.js';

type Operation = (input: unknown, variables: unknown, options?: DifferentiateOptions) => DifferentiateResult;

function scalarOf(input: unknown, host: DifferentiateHost): MathNode {
  const node = typeof input === 'string' ? host.nodes.parse(input) : input as MathNode;
  if (!node?.isNode || node.type === 'ArrayNode') {
    throw new TypeError('A scalar expression must be a string or a MathJS node (not an array or matrix)');
  }
  return node;
}

function entryOf(entry: unknown, host: DifferentiateHost): MathNode {
  if (typeof entry === 'string') {
    const node = host.nodes.parse(entry);
    if (node.type === 'ArrayNode') throw new TypeError('A field entry must be a scalar expression');
    return node;
  }
  const node = entry as MathNode;
  if (!node?.isNode || node.type === 'ArrayNode') {
    throw new TypeError('A field entry must be a string or a MathJS node (numbers must be written as strings)');
  }
  return node;
}

/** A one-dimensional field: a JS array, an `ArrayNode`, a dense matrix of nodes or a string parsing to an `ArrayNode`. */
function fieldOf(input: unknown, host: DifferentiateHost): MathNode[] {
  let entries: readonly unknown[];
  if (typeof input === 'string') {
    const parsed = host.nodes.parse(input);
    if (parsed.type !== 'ArrayNode') throw new TypeError('A field string must be a one-dimensional array such as "[y, -x, 0]"');
    entries = (parsed as unknown as {items: MathNode[]}).items;
  } else if (Array.isArray(input)) {
    entries = input;
  } else if ((input as MathNode)?.isNode && (input as MathNode).type === 'ArrayNode') {
    entries = (input as unknown as {items: MathNode[]}).items;
  } else if (isMatrix(input)) {
    const matrix = input as unknown as {type: string; size(): number[]; valueOf(): unknown};
    if (matrix.type !== 'DenseMatrix' || matrix.size().length !== 1) throw new TypeError('A field matrix must be a one-dimensional dense matrix');
    entries = matrix.valueOf() as unknown[];
  } else {
    throw new TypeError('A field must be an array, an ArrayNode, a one-dimensional matrix or an array string');
  }
  if (entries.length === 0) throw new TypeError('A field must not be empty');
  return entries.map((entry) => entryOf(entry, host));
}

/** An `ArrayNode` of `items`, built from a template parsed through the instance (the template is never mutated). */
function arrayOf(items: readonly MathNode[], host: DifferentiateHost): MathNode {
  const template = host.nodes.parse(`[${items.map(() => '0').join(', ')}]`);
  return template.map((_child, path) => items[Number(/\[(\d+)\]/.exec(path)![1])]!);
}

interface Accumulator {
  readonly predicates: Map<string, SymbolicPredicate>;
  readonly steps: ExpressionStep[];
}

const prefixed = (steps: readonly ExpressionStep[], label: string): ExpressionStep[] =>
  steps.map((step) => Object.freeze({...step, rule: `${label}:${step.rule}`}));

/**
 * One entry: the sum of signed ordered derivatives (`terms`), tidied under its own requirements. A failing term is
 * the failure of the whole result.
 */
function entry(
  terms: readonly {node: MathNode; variables: readonly string[]; sign: 1 | -1}[], label: string, context: Context,
  host: DifferentiateHost, into: Accumulator
): MathNode | Failure {
  let value: MathNode | null = null;
  const union = new Map<string, SymbolicPredicate>();
  const steps: ExpressionStep[] = [];
  for (const term of terms) {
    const chain = derivativeChain(term.node, term.variables, context);
    if (isFailure(chain)) return chain;
    for (const [key, predicate] of chain.union) union.set(key, predicate);
    steps.push(...prefixed(chain.steps, terms.length > 1 ? `${label}-${terms.indexOf(term)}` : label));
    if (value === null) {
      value = term.sign === 1 ? chain.value : host.nodes.operator('-', 'unaryMinus', [chain.value]);
    } else {
      value = host.nodes.operator(term.sign === 1 ? '+' : '-', term.sign === 1 ? 'add' : 'subtract', [value, chain.value]);
    }
  }
  const tidied = tidyEntry(value!, union, steps, context, `${label}:`);
  for (const [key, predicate] of tidied.predicates) into.predicates.set(key, predicate);
  into.steps.push(...steps);
  return tidied.value;
}

type Spec = {terms: readonly {node: MathNode; variables: readonly string[]; sign: 1 | -1}[]; label: string};

/** Evaluates the specs in order (row-major) and assembles the result with `build`. */
function assemble(
  specs: readonly Spec[], context: Context, host: DifferentiateHost, build: (values: MathNode[]) => MathNode
): DifferentiateResult {
  const accumulator: Accumulator = {predicates: new Map(), steps: []};
  const values: MathNode[] = [];
  for (const spec of specs) {
    const value = entry(spec.terms, spec.label, context, host, accumulator);
    if (isFailure(value)) return value;
    values.push(value);
  }
  return projectResult(build(values), accumulator.predicates, accumulator.steps, context, 'projected');
}

function prepare(
  options: DifferentiateOptions, variablesInput: unknown, host: DifferentiateHost, requiredLength?: number
): {context: Context; variables: string[]} {
  const context = createContext(options, host);
  const variables = variablesOf(variablesInput, host);
  if (new Set(variables).size !== variables.length) throw new TypeError('variables must be distinct');
  if (requiredLength !== undefined && variables.length !== requiredLength) {
    throw new TypeError(`This operation needs exactly ${requiredLength} variables`);
  }
  return {context, variables};
}

/** The six operations over one symbolic host (also used directly by tests with a custom registry). */
export function createVectorOperations(host: DifferentiateHost): Record<
  'gradient' | 'hessian' | 'jacobian' | 'divergence' | 'curl' | 'laplacian', Operation
> {
  const complex = (options: DifferentiateOptions) => options.domain === 'complex';
  const sum = (values: MathNode[]) => values.reduce((total, value) => host.nodes.operator('+', 'add', [total, value]));

  const gradient: Operation = (input, variablesInput, options = {}) => {
    const {context, variables} = prepare(options, variablesInput, host);
    const f = scalarOf(input, host);
    if (complex(options)) return unsupported('complex-domain');
    return assemble(
      variables.map((v, i) => ({label: `entry-${i}`, terms: [{node: f, variables: [v], sign: 1 as const}]})),
      context, host, (values) => arrayOf(values, host)
    );
  };

  const hessian: Operation = (input, variablesInput, options = {}) => {
    const {context, variables} = prepare(options, variablesInput, host);
    const f = scalarOf(input, host);
    if (complex(options)) return unsupported('complex-domain');
    const specs: Spec[] = [];
    variables.forEach((vi, i) => variables.forEach((vj, j) => {
      specs.push({label: `entry-${i}-${j}`, terms: [{node: f, variables: [vi, vj], sign: 1}]});
    }));
    const n = variables.length;
    return assemble(specs, context, host, (values) =>
      arrayOf(Array.from({length: n}, (_row, i) => arrayOf(values.slice(i * n, (i + 1) * n), host)), host));
  };

  const jacobian: Operation = (input, variablesInput, options = {}) => {
    const {context, variables} = prepare(options, variablesInput, host);
    if (!Array.isArray(input) && !(input as MathNode)?.isNode && !isMatrix(input) && typeof input !== 'string') {
      throw new TypeError('jacobian expects a list of expressions');
    }
    if ((input as MathNode)?.isNode && (input as MathNode).type !== 'ArrayNode') throw new TypeError('jacobian expects a list of expressions, not a scalar');
    const expressions = fieldOf(input, host);
    if (complex(options)) return unsupported('complex-domain');
    const specs: Spec[] = [];
    expressions.forEach((e, i) => variables.forEach((v, j) => {
      specs.push({label: `entry-${i}-${j}`, terms: [{node: e, variables: [v], sign: 1}]});
    }));
    const n = variables.length;
    return assemble(specs, context, host, (values) =>
      arrayOf(expressions.map((_e, i) => arrayOf(values.slice(i * n, (i + 1) * n), host)), host));
  };

  const divergence: Operation = (input, variablesInput, options = {}) => {
    const {context, variables} = prepare(options, variablesInput, host);
    const field = fieldOf(input, host);
    if (field.length !== variables.length) throw new TypeError('divergence needs one component per variable');
    if (complex(options)) return unsupported('complex-domain');
    return assemble(
      [{label: 'term', terms: field.map((component, i) => ({node: component, variables: [variables[i]!], sign: 1 as const}))}],
      context, host, (values) => values[0]!
    );
  };

  const curl: Operation = (input, variablesInput, options = {}) => {
    const {context, variables} = prepare(options, variablesInput, host, 3);
    const field = fieldOf(input, host);
    if (field.length !== 3) throw new TypeError('curl needs exactly three components');
    if (complex(options)) return unsupported('complex-domain');
    const [x, y, z] = variables as [string, string, string];
    const [f1, f2, f3] = field as [MathNode, MathNode, MathNode];
    const term = (node: MathNode, variable: string, sign: 1 | -1) => ({node, variables: [variable], sign});
    return assemble([
      {label: 'component-0', terms: [term(f3, y, 1), term(f2, z, -1)]},
      {label: 'component-1', terms: [term(f1, z, 1), term(f3, x, -1)]},
      {label: 'component-2', terms: [term(f2, x, 1), term(f1, y, -1)]}
    ], context, host, (values) => arrayOf(values, host));
  };

  const laplacian: Operation = (input, variablesInput, options = {}) => {
    const {context, variables} = prepare(options, variablesInput, host);
    const f = scalarOf(input, host);
    if (complex(options)) return unsupported('complex-domain');
    return assemble(
      [{label: 'term', terms: variables.map((v) => ({node: f, variables: [v, v], sign: 1 as const}))}],
      context, host, (values) => values.length === 1 ? values[0]! : sum(values)
    );
  };

  return {gradient, hessian, jacobian, divergence, curl, laplacian};
}

const make = (name: 'gradient' | 'hessian' | 'jacobian' | 'divergence' | 'curl' | 'laplacian') =>
  customFactory(name, ['symbolic'], (dependencies) => {
    const operations = createVectorOperations((dependencies as {symbolic: DifferentiateHost}).symbolic);
    return operations[name];
  });

export const createGradient = /* @__PURE__ */ withHelp(make('gradient'), gradientDoc);
export const createHessian = /* @__PURE__ */ withHelp(make('hessian'), hessianDoc);
export const createJacobian = /* @__PURE__ */ withHelp(make('jacobian'), jacobianDoc);
export const createDivergence = /* @__PURE__ */ withHelp(make('divergence'), divergenceDoc);
export const createCurl = /* @__PURE__ */ withHelp(make('curl'), curlDoc);
export const createLaplacian = /* @__PURE__ */ withHelp(make('laplacian'), laplacianDoc);
