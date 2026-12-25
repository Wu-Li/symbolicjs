// Inputs without a real odd root: E2 of Wu-Li/spoke#1203 changes none of them.
// The fixture records what 351126a returned for each.

type Math = Record<string, any>;

const bases = ['x^(1/2)', 'x^(3/2)', 'x^(-1/2)', 'x^0.25', 'x^3', 'x^(-2)', 'x^a', 'x^pi', 'x^sqrt(2)',
  'x^sqrt(4)', '(x-1)^(1/4)', 'sqrt(x)', '2^x'];
const unary = ['domainOf', 'integrate', 'differentiate', 'refine', 'series', 'singularities'] as const;

export function evenPowerResults(math: Math): Record<string, unknown> {
  const results: Record<string, unknown> = {};
  const text = (value: unknown) => JSON.stringify(value, (key, entry) => {
    if (entry?.isNode) return entry.toString({parenthesis: 'all'});
    if (typeof entry === 'bigint') return `${entry}n`;
    return ['steps', 'diagnostics', 'trace', 'view', 'help'].includes(key) ? undefined : entry;
  });
  const record = (name: string, run: () => unknown) => {
    try { results[name] = text(run()) ?? null; }
    catch (error) { results[name] = `thrown ${(error as Error).name}`; }
  };
  for (const base of bases) {
    record(`solveEquation ${base} =:= 4`, () => math.solveEquation(`${base} =:= 4`, 'x'));
    record(`solveEquation ${base} =:= -2`, () => math.solveEquation(`${base} =:= -2`, 'x'));
    record(`solveInequality ${base} < 4`, () => math.solveInequality(`${base} < 4`, 'x'));
    record(`limit ${base}`, () => math.limit(base, 'x', 4));
    record(`definiteIntegral ${base}`, () => math.definiteIntegral(base, 'x', 1, 2));
    record(`quadrature ${base}`, () => math.quadrature(base, 'x', 1, 2));
    for (const operation of unary) {
      record(`${operation} ${base}`, () => operation === 'refine' ? math.refine(base) :
        operation === 'series' ? math.series(base, 'x', 4, 3) : math[operation](base, 'x'));
    }
  }
  return results;
}
