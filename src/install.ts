import type {MathJsInstance} from 'mathjs';
import {all} from './dependencies/all.js';
import {importDependencies} from './import-dependencies.js';
import type {symbolicjsInstance} from './types.js';

/** Every symbolicjs factory, as a list (the values of the `all` collection). */
export const symbolicjsFactories = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.values(all));

/** Installs everything: equivalent to `importDependencies(math, all)`. */
export function importsymbolicjs(math: MathJsInstance): symbolicjsInstance {
  return importDependencies(math, all);
}
