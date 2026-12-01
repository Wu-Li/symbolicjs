/**
 * Marks values created by symbolicjs factories, so installation can tell a
 * symbolicjs function already on an instance (skip it) from a foreign function of
 * the same name (refuse to shadow it). Extensible values also carry a registry
 * symbol, so a second copy of the package recognises them.
 */
const SYMBOLICJS_BRAND = Symbol.for('symbolicjs.factory-value');
const FACTORY_NAME = Symbol.for('symbolicjs.factory-name');
const branded = new WeakMap<object, string>();

export function brand<T>(value: T, name: string): T {
  if (value !== null && (typeof value === 'object' || typeof value === 'function')) {
    branded.set(value as object, name);
    if (Object.isExtensible(value)) {
      Object.defineProperties(value, {
        [SYMBOLICJS_BRAND]: {value: true},
        [FACTORY_NAME]: {value: name}
      });
    }
  }
  return value;
}

export function isSymbolicjsValue(value: unknown): boolean {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) {
    return false;
  }
  return branded.has(value as object) ||
    (value as Record<symbol, unknown>)[SYMBOLICJS_BRAND] === true;
}

export function isSymbolicjsFactoryValue(value: unknown, name: string): boolean {
  return isSymbolicjsValue(value) &&
    (branded.get(value as object) ?? (value as Record<symbol, unknown>)[FACTORY_NAME]) === name;
}
