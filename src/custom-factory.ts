import {factory} from 'mathjs';
import {brand} from './core/brand.js';

type CustomFactory = (
  name: string,
  dependencies: string[],
  create: (dependencies: Record<string, unknown>) => unknown,
  meta?: Record<string, unknown>
) => ReturnType<typeof factory>;

/** MathJS `factory`, branding what each symbolicjs factory creates. */
export const customFactory: CustomFactory = (name, dependencies, create, meta) =>
  (factory as unknown as CustomFactory)(name, dependencies, (resolved) => brand(create(resolved), name), meta);
