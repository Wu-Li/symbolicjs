import type {MathJsInstance} from 'mathjs';
import {isSymbolicjsFactoryValue} from '../core/brand.js';
import type {HelpDocument} from './documentation.js';

type HelpLookup = (...args: unknown[]) => unknown;
type HelpConstructor = new (document: HelpDocument) => unknown;
type HelpState = {readonly lookup: HelpLookup; readonly documents: Map<string, HelpDocument>};
const instances = new WeakMap<MathJsInstance, HelpState>();

/** Extend the public MathJS lookup without touching its shared documentation. */
export function installHelp(math: MathJsInstance, entries: Iterable<HelpDocument>): void {
  const documents = [...entries];
  if (!documents.length) return;
  const namespace = math as unknown as Record<string, unknown>;
  const native = namespace.help;
  const Help = namespace.Help;
  if (typeof native !== 'function' || typeof Help !== 'function') return;

  let state = instances.get(math);
  if (!state || state.lookup !== native) {
    const lookupDocuments = state?.documents ?? new Map<string, HelpDocument>();
    const lookup: HelpLookup = (...args) => {
      if (args.length !== 1) return Reflect.apply(native, math, args);
      const [search] = args;
      const name = typeof search === 'string' ? search :
        [...lookupDocuments.keys()].find((key) => namespace[key] === search && isSymbolicjsFactoryValue(search, key));
      const document = name === undefined ? undefined : lookupDocuments.get(name);
      if (document && isSymbolicjsFactoryValue(namespace[document.name], document.name)) {
        return new (Help as HelpConstructor)({...document, syntax: [...document.syntax],
          examples: [...document.examples], seealso: [...document.seealso]});
      }
      return Reflect.apply(native, math, args);
    };
    math.import({help: lookup}, {override: true});
    state = {lookup, documents: lookupDocuments};
    instances.set(math, state);
  }
  for (const document of documents) state.documents.set(document.name, document);
}
