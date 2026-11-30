import {DEFAULT_ANTIDERIVATIVE_FACETS} from './antiderivative-facets.js';
import type {AntiderivativeFacet} from './antiderivative-facets.js';
import {DEFAULT_DERIVATIVE_FACETS, DERIVATIVE_ONLY_FUNCTIONS} from './derivative-facets.js';
import type {DerivativeFacet} from './derivative-facets.js';
import {DEFAULT_DOMAIN_FACETS, DOMAIN_ARITY} from './domain-facets.js';
import type {DomainFacet} from './domain-facets.js';
import {BEHAVIOUR_ONLY_FUNCTIONS, DEFAULT_FUNCTION_FACETS, DEFAULT_SERIES_MODELS} from './function-facets.js';
import type {Continuity, MonotonicityFacet, RangeFacetValue, SeriesModel} from './function-facets.js';
import {DEFAULT_SIGN_FACETS, SIGN_ONLY_FUNCTIONS} from './sign-facets.js';
import type {SignFacet} from './sign.js';
export type SymbolicOperatorProperty =
  | 'always'
  | 'scalar'
  | 'never'
  | 'unknown';

export type OperatorSemantic =
  | 'addition'
  | 'subtraction'
  | 'negation'
  | 'multiplication'
  | 'division'
  | 'power'
  | 'opaque';

export type FunctionSemantic =
  | 'absolute'
  | 'circular'
  | 'inverse-circular'
  | 'exponential'
  | 'logarithm'
  | 'nth-root'
  | 'square-root'
  | 'opaque';

export interface OperatorSemantics {
  readonly name: string;
  readonly symbol: string;
  readonly arities: readonly number[];
  readonly commutative: SymbolicOperatorProperty;
  readonly associative: SymbolicOperatorProperty;
  readonly semantic?: OperatorSemantic;
}

/** Solver-relevant facts about a circular function (sin, cos, tan, and reciprocals). */
export interface CircularSemantics {
  /** Principal inverse used to construct solution branches. */
  readonly inverse: string;
  /** Period as a multiple of pi. */
  readonly periodMultiplier: number;
  /** Whether the range is [-1, 1] (sin, cos); otherwise unbounded or reciprocal. */
  readonly bounded: boolean;
  readonly parity: 'odd' | 'even' | 'neither';
}

export interface FunctionSemantics {
  readonly name: string;
  readonly minimumArguments: number;
  readonly maximumArguments: number;
  readonly semantic?: FunctionSemantic;
  readonly circular?: CircularSemantics;
  /** Experimental: the possible real signs of a call (see `src/core/sign.ts`). */
  readonly sign?: SignFacet;
  /** Experimental: strict monotonicity on the real domain of definition. */
  readonly monotonicity?: MonotonicityFacet;
  /** Experimental: the real interval of values, over the domain of definition. */
  readonly range?: RangeFacetValue;
  /** Experimental: continuity on the domain of definition. */
  readonly continuity?: Continuity;
  /** Experimental: the partial derivatives of a call (see `src/core/derivative-facets.ts`). */
  readonly derivative?: DerivativeFacet;
  /** Experimental: where a call is defined over the reals (see `src/core/domain-facets.ts`). */
  readonly domain?: DomainFacet;
  /** Experimental: certificate model for local series. */
  readonly series?: SeriesModel;
  readonly antiderivative?: AntiderivativeFacet;
}

/** Built-in circular-function facts, installed in every default registry. */
export const DEFAULT_CIRCULAR_SEMANTICS: Readonly<Record<string, CircularSemantics>> = Object.freeze({
  sin: Object.freeze({inverse: 'asin', periodMultiplier: 2, bounded: true, parity: 'odd'}),
  cos: Object.freeze({inverse: 'acos', periodMultiplier: 2, bounded: true, parity: 'even'}),
  tan: Object.freeze({inverse: 'atan', periodMultiplier: 1, bounded: false, parity: 'odd'}),
  sec: Object.freeze({inverse: 'acos', periodMultiplier: 2, bounded: false, parity: 'even'}),
  csc: Object.freeze({inverse: 'asin', periodMultiplier: 2, bounded: false, parity: 'odd'}),
  cot: Object.freeze({inverse: 'atan', periodMultiplier: 1, bounded: false, parity: 'odd'})
});

function freezeCircular(value: CircularSemantics | undefined): CircularSemantics | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value.inverse !== 'string' || value.inverse === '' ||
    !Number.isFinite(value.periodMultiplier) || value.periodMultiplier <= 0 ||
    typeof value.bounded !== 'boolean' ||
    !['odd', 'even', 'neither'].includes(value.parity)) {
    throw new TypeError('Invalid circular function semantics');
  }
  return Object.freeze({...value});
}

const OPERATOR_SEMANTICS = new Set<OperatorSemantic>([
  'addition',
  'subtraction',
  'negation',
  'multiplication',
  'division',
  'power',
  'opaque'
]);

const FUNCTION_SEMANTICS = new Set<FunctionSemantic>([
  'absolute',
  'circular',
  'inverse-circular',
  'exponential',
  'logarithm',
  'nth-root',
  'square-root',
  'opaque'
]);

function name(value: string, label: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new TypeError(`${label} must be a nonempty string`);
  }
  return value;
}

function nonnegativeInteger(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a nonnegative safe integer`);
  }
  return value;
}

function operatorSemantic(value: OperatorSemantic | undefined): OperatorSemantic {
  const semantic = value ?? 'opaque';
  if (!OPERATOR_SEMANTICS.has(semantic)) {
    throw new TypeError('Unknown operator semantic');
  }
  return semantic;
}

function functionSemantic(value: FunctionSemantic | undefined): FunctionSemantic {
  const semantic = value ?? 'opaque';
  if (!FUNCTION_SEMANTICS.has(semantic)) {
    throw new TypeError('Unknown function semantic');
  }
  return semantic;
}

function freezeOperator(value: OperatorSemantics): OperatorSemantics {
  const arities = [...value.arities].map((arity) =>
    nonnegativeInteger(arity, `Operator ${value.name} arity`)
  );
  if (arities.length === 0) {
    throw new TypeError(`Operator ${value.name} must declare at least one arity`);
  }
  return Object.freeze({
    name: name(value.name, 'Operator name'),
    symbol: name(value.symbol, 'Operator symbol'),
    arities: Object.freeze([...new Set(arities)].sort((left, right) => left - right)),
    commutative: value.commutative,
    associative: value.associative,
    semantic: operatorSemantic(value.semantic)
  });
}

function freezeFunction(value: FunctionSemantics): FunctionSemantics {
  const minimumArguments = nonnegativeInteger(
    value.minimumArguments,
    `Function ${value.name} minimumArguments`
  );
  const maximumArguments = nonnegativeInteger(
    value.maximumArguments,
    `Function ${value.name} maximumArguments`
  );
  if (maximumArguments < minimumArguments) {
    throw new RangeError(`Function ${value.name} argument range is reversed`);
  }
  const circular = freezeCircular(value.circular);
  if (value.sign !== undefined && typeof value.sign !== 'function') {
    throw new TypeError(`Function ${value.name} sign facet must be a function`);
  }
  const monotonicity = value.monotonicity;
  if (monotonicity !== undefined && typeof monotonicity !== 'function' &&
    !['increasing', 'decreasing', 'none'].includes(monotonicity)) {
    throw new TypeError(`Function ${value.name} monotonicity facet is invalid`);
  }
  const range = value.range;
  if (range !== undefined && typeof range !== 'function' && (
    typeof range.infimum !== 'string' || typeof range.supremum !== 'string' ||
    typeof range.infimumAttained !== 'boolean' || typeof range.supremumAttained !== 'boolean'
  )) {
    throw new TypeError(`Function ${value.name} range facet is invalid`);
  }
  if (value.continuity !== undefined && !['on-domain', 'piecewise', 'unknown'].includes(value.continuity)) {
    throw new TypeError(`Function ${value.name} continuity facet is invalid`);
  }
  if (value.derivative !== undefined && typeof value.derivative !== 'function') {
    throw new TypeError(`Function ${value.name} derivative facet must be a function`);
  }
  if (value.domain !== undefined && typeof value.domain !== 'function') {
    throw new TypeError(`Function ${value.name} domain facet must be a function`);
  }
  if (value.antiderivative !== undefined && typeof value.antiderivative !== 'function') {
    throw new TypeError(`Function ${value.name} antiderivative facet must be a function`);
  }
  if (value.series !== undefined && !Object.hasOwn(DEFAULT_SERIES_MODELS, value.series)) {
    throw new TypeError(`Function ${value.name} series facet is invalid`);
  }
  return Object.freeze({
    name: name(value.name, 'Function name'),
    minimumArguments,
    maximumArguments,
    semantic: functionSemantic(value.semantic),
    ...(circular ? {circular} : {}),
    ...(value.sign ? {sign: value.sign} : {}),
    ...(monotonicity === undefined ? {} : {monotonicity}),
    ...(range === undefined ? {} : {range: typeof range === 'function' ? range : Object.freeze({...range})}),
    ...(value.continuity === undefined ? {} : {continuity: value.continuity}),
    ...(value.derivative === undefined ? {} : {derivative: value.derivative}),
    ...(value.domain === undefined ? {} : {domain: value.domain}),
    ...(value.series === undefined ? {} : {series: value.series}),
    ...(value.antiderivative === undefined ? {} : {antiderivative: value.antiderivative})
  });
}

/** Immutable, persistent symbolic metadata scoped to one SymbolicContext. */
export class SymbolicRegistry {
  readonly #operators: ReadonlyMap<string, OperatorSemantics>;
  readonly #functions: ReadonlyMap<string, FunctionSemantics>;

  constructor(
    operators: Iterable<OperatorSemantics> = [],
    functions: Iterable<FunctionSemantics> = []
  ) {
    this.#operators = new Map(
      [...operators].map((operator) => {
        const frozen = freezeOperator(operator);
        return [frozen.name, frozen] as const;
      })
    );
    this.#functions = new Map(
      [...functions].map((fn) => {
        const frozen = freezeFunction(fn);
        return [frozen.name, frozen] as const;
      })
    );
    Object.freeze(this);
  }

  getOperator(name: string): OperatorSemantics | undefined {
    return this.#operators.get(name);
  }

  getFunction(name: string): FunctionSemantics | undefined {
    return this.#functions.get(name);
  }

  operatorNames(): readonly string[] {
    return Object.freeze([...this.#operators.keys()].sort());
  }

  functionNames(): readonly string[] {
    return Object.freeze([...this.#functions.keys()].sort());
  }

  withOperator(operator: OperatorSemantics): SymbolicRegistry {
    const frozen = freezeOperator(operator);
    return new SymbolicRegistry(
      [
        ...[...this.#operators.values()].filter((entry) => entry.name !== frozen.name),
        frozen
      ],
      this.#functions.values()
    );
  }

  withFunction(fn: FunctionSemantics): SymbolicRegistry {
    const frozen = freezeFunction(fn);
    return new SymbolicRegistry(
      this.#operators.values(),
      [
        ...[...this.#functions.values()].filter((entry) => entry.name !== frozen.name),
        frozen
      ]
    );
  }
}

const DEFAULT_OPERATORS: readonly OperatorSemantics[] = Object.freeze([
  Object.freeze({
    name: 'add', symbol: '+', arities: Object.freeze([2]),
    commutative: 'scalar', associative: 'scalar', semantic: 'addition'
  }),
  Object.freeze({
    name: 'subtract', symbol: '-', arities: Object.freeze([2]),
    commutative: 'never', associative: 'never', semantic: 'subtraction'
  }),
  Object.freeze({
    name: 'unaryMinus', symbol: '-', arities: Object.freeze([1]),
    commutative: 'never', associative: 'never', semantic: 'negation'
  }),
  Object.freeze({
    name: 'multiply', symbol: '*', arities: Object.freeze([2]),
    commutative: 'scalar', associative: 'scalar', semantic: 'multiplication'
  }),
  Object.freeze({
    name: 'divide', symbol: '/', arities: Object.freeze([2]),
    commutative: 'never', associative: 'never', semantic: 'division'
  }),
  Object.freeze({
    name: 'pow', symbol: '^', arities: Object.freeze([2]),
    commutative: 'never', associative: 'never', semantic: 'power'
  })
]);

const DEFAULT_FUNCTIONS: readonly FunctionSemantics[] = Object.freeze([
  Object.freeze({
    name: 'abs', minimumArguments: 1, maximumArguments: 1,
    semantic: 'absolute'
  }),
  ...['acos', 'asin', 'atan'].map<FunctionSemantics>((functionName) => Object.freeze({
    name: functionName,
    minimumArguments: 1,
    maximumArguments: 1,
    semantic: 'inverse-circular'
  })),
  ...['cos', 'cot', 'csc', 'sec', 'sin', 'tan'].map<FunctionSemantics>(
    (functionName) => Object.freeze({
      name: functionName,
      minimumArguments: 1,
      maximumArguments: 1,
      semantic: 'circular',
      circular: DEFAULT_CIRCULAR_SEMANTICS[functionName]!
    })
  ),
  Object.freeze({
    name: 'atan2', minimumArguments: 2, maximumArguments: 2,
    semantic: 'circular'
  }),
  Object.freeze({
    name: 'exp', minimumArguments: 1, maximumArguments: 1,
    semantic: 'exponential'
  }),
  Object.freeze({
    name: 'log', minimumArguments: 1, maximumArguments: 2,
    semantic: 'logarithm'
  }),
  Object.freeze({
    name: 'log10', minimumArguments: 1, maximumArguments: 1,
    semantic: 'logarithm'
  }),
  Object.freeze({
    name: 'nthRoot', minimumArguments: 1, maximumArguments: 2,
    semantic: 'nth-root'
  }),
  Object.freeze({
    name: 'sqrt', minimumArguments: 1, maximumArguments: 1,
    semantic: 'square-root'
  })
]);

/** The default functions with their sign facets, plus sign-only functions. */
const withFacets = (entry: FunctionSemantics): FunctionSemantics => Object.freeze({
  ...entry,
  ...(DEFAULT_ANTIDERIVATIVE_FACETS[entry.name] ? {antiderivative: DEFAULT_ANTIDERIVATIVE_FACETS[entry.name]!} : {}),
  ...(DEFAULT_SIGN_FACETS[entry.name] ? {sign: DEFAULT_SIGN_FACETS[entry.name]!} : {}),
  ...(DEFAULT_FUNCTION_FACETS[entry.name] ?? {}),
  ...(DEFAULT_DERIVATIVE_FACETS[entry.name] ? {derivative: DEFAULT_DERIVATIVE_FACETS[entry.name]!} : {}),
  ...(DEFAULT_DOMAIN_FACETS[entry.name] ? {domain: DEFAULT_DOMAIN_FACETS[entry.name]!} : {}),
  ...(Object.hasOwn(DEFAULT_SERIES_MODELS, entry.name) ? {series: DEFAULT_SERIES_MODELS[entry.name as SeriesModel]} : {})
});

const KNOWN_FUNCTION_NAMES = new Set<string>([
  ...DEFAULT_FUNCTIONS.map((f) => f.name),
  ...[...SIGN_ONLY_FUNCTIONS, ...BEHAVIOUR_ONLY_FUNCTIONS, ...DERIVATIVE_ONLY_FUNCTIONS].map((f) => f.name)
]);
/** Functions only the domain table knows (`coth`, `csch`, `sech`, `log2`, ...), registered opaque so the facet has a home. */
const DOMAIN_ONLY_FUNCTIONS = Object.keys(DEFAULT_DOMAIN_FACETS).filter((n) => !KNOWN_FUNCTION_NAMES.has(n))
  .map((n) => Object.freeze({name: n, maximumArguments: DOMAIN_ARITY[n] ?? 1}));

const DEFAULT_FUNCTIONS_WITH_FACETS: readonly FunctionSemantics[] = Object.freeze([
  ...DEFAULT_FUNCTIONS.map(withFacets),
  ...[...SIGN_ONLY_FUNCTIONS, ...BEHAVIOUR_ONLY_FUNCTIONS, ...DERIVATIVE_ONLY_FUNCTIONS, ...DOMAIN_ONLY_FUNCTIONS].map((entry) => withFacets({
    name: entry.name,
    minimumArguments: 1,
    maximumArguments: entry.maximumArguments,
    semantic: 'opaque'
  }))
]);

export function createDefaultSymbolicRegistry(): SymbolicRegistry {
  return new SymbolicRegistry(DEFAULT_OPERATORS, DEFAULT_FUNCTIONS_WITH_FACETS);
}
