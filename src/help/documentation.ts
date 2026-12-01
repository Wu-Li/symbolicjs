export interface HelpDocument {
  readonly name: string;
  readonly category: string;
  readonly description: string;
  readonly syntax: readonly string[];
  readonly examples: readonly string[];
  readonly seealso: readonly string[];
}

/** Attach metadata to the original MathJS factory, preserving its identity and flags. */
export function withHelp<T extends Function>(factory: T, symbolicHelp: HelpDocument): T {
  const metadata = factory as T & {meta?: Record<string, unknown>};
  metadata.meta = {...metadata.meta, symbolicHelp};
  return factory;
}
