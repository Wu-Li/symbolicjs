import {installHelp} from './help/install.js';
import type {HelpDocument} from './help/documentation.js';
import type {MathJsInstance} from 'mathjs';
import {isSymbolicjsValue} from './core/brand.js';
import type {SymbolicDependencies} from './dependencies/core.js';
import type {symbolicjsInstance} from './types.js';

interface Factory {
  readonly fn: string;
  readonly dependencies: readonly string[];
  readonly meta?: {readonly symbolicHelp?: HelpDocument};
}

/** Names of solvers that `solveEquation` discovers through optional dependencies. */
const OPTIONAL_SOLVERS = new Set([
  'isolateEquation',
  'polynomialSolve',
  'trigonometricSolve',
  'compoundTrigonometricSolve',
  'numericSolve'
]);

/** Factories installed through `importDependencies`, per MathJS instance. */
const installed = new WeakMap<object, Map<string, Factory>>();

function isFactory(value: unknown): value is Factory {
  return typeof value === 'function' &&
    typeof (value as {fn?: unknown}).fn === 'string' &&
    Array.isArray((value as {dependencies?: unknown}).dependencies);
}

function strip(dependency: string): string {
  return dependency.startsWith('?') ? dependency.slice(1) : dependency;
}

/**
 * Installs one or more dependency collections into a MathJS instance. It is safe
 * to call repeatedly: factories already present are skipped, and when a later
 * call adds a solver, the dispatchers installed earlier (`solveEquation`,
 * `solveEquationForAll`) are re-created so they dispatch to it.
 *
 * A plain `math.import(collection)` also works, provided every solver is imported
 * in the same call (or before `solveEquation` is first used) and no factory is
 * imported twice.
 */
export function importDependencies(
  math: MathJsInstance,
  ...collections: readonly SymbolicDependencies[]
): symbolicjsInstance {
  const requested = new Map<string, Factory>();
  for (const collection of collections) {
    for (const value of Object.values(collection)) {
      if (!isFactory(value)) {
        throw new TypeError('importDependencies expects symbolicjs dependency collections');
      }
      requested.set(value.fn, value);
    }
  }
  const namespace = math as unknown as Record<string, unknown>;
  // A name already on the instance is skipped only when symbolicjs created it
  // (through importDependencies or a plain math.import); a foreign function of
  // the same name is never shadowed or silently kept.
  for (const factory of requested.values()) {
    if (Object.hasOwn(namespace, factory.fn) && !isSymbolicjsValue(namespace[factory.fn])) {
      throw new TypeError(
        `Cannot install symbolicjs "${factory.fn}": the MathJS instance already ` +
        `defines a different "${factory.fn}"`
      );
    }
  }
  const added = [...requested.values()].filter((factory) => !Object.hasOwn(namespace, factory.fn));
  const known = installed.get(math) ?? new Map<string, Factory>();
  const addedNames = new Set(added.map((factory) => factory.fn));

  if (Object.hasOwn(namespace, 'solveEquation') && !known.has('solveEquation') &&
    added.some((factory) => OPTIONAL_SOLVERS.has(factory.fn))) {
    throw new Error(
      'Cannot add a solver: solveEquation was installed without importDependencies, ' +
      'so it cannot be re-created to dispatch to the new solver. Install every ' +
      'solver with importDependencies, or import them all in one math.import call.'
    );
  }

  // Re-create installed factories that can see a newly added name, transitively.
  const rewire = new Map<string, Factory>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const factory of known.values()) {
      if (rewire.has(factory.fn)) continue;
      if (factory.dependencies.some((dependency) => {
        const name = strip(dependency);
        return addedNames.has(name) || rewire.has(name);
      })) {
        rewire.set(factory.fn, factory);
        changed = true;
      }
    }
  }

  math.import(added as never);
  if (rewire.size > 0) {
    math.import([...rewire.values()] as never, {override: true});
  }
  for (const factory of added) known.set(factory.fn, factory);
  installed.set(math, known);
  installHelp(math, [...requested.values()].flatMap(({meta}) => meta?.symbolicHelp ? [meta.symbolicHelp] : []));
  return math as symbolicjsInstance;
}
