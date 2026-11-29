/**
 * Marks values created by symbolicjs factories, so installation can tell a
 * symbolicjs function already on an instance (skip it) from a foreign function of
 * the same name (refuse to shadow it). Extensible values also carry a registry
 * symbol, so a second copy of the package recognises them.
 */
const SYMBOLICJS_BRAND = Symbol.for('symbolicjs.factory-value');
const branded = new WeakSet<object>();

export function brand<T>(value: T): T {
  if (value !== null && (typeof value === 'object' || typeof value === 'function')) {
    branded.add(value as object);
    if (Object.isExtensible(value)) {
      Object.defineProperty(value, SYMBOLICJS_BRAND, {value: true});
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
