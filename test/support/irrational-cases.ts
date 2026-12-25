// The cases of the irrational-coefficient comparison (Wu-Li/spoke#1261). The
// fixture records what 351126a returned for each of them.

type Math = Record<string, any>;

const irrationals = ['pi', 'e', 'sqrt(2)', 'sqrt(8)', 'sqrt(x^2)', 'log(2)', 'sin(1)', '2^(1/3)'];

/** Inputs in one constant: most keep it, some cancel it. */
function inputs(c: string): string[] {
  return [
    `(x+${c})^2`, `(x+${c})^5`, `(x+y+${c})^3`, `${c}*x + ${c}`, `x^2 - ${c}^2`,
    `(x+${c})^2 - 2*${c}*x - ${c}^2`, `(x+${c})*(x-${c})`, `${c}*x - ${c}*x + x^2`,
    `${c} - ${c}`, `(x + ${c} - ${c})^4`, `0*${c} + (x+1)^3`, `${c}^2*x + x`,
    `x/${c} + x`, `(${c}*x)/(${c}*x + ${c})`, `(x+${c})^3/(x+${c})`,
    `1/(x+${c}) + 1/(x-${c})`, `${c}/${c}*x + 1`
  ];
}

export const operations = ['expand', 'factor', 'cancel', 'together', 'apart'] as const;

export function cases(): string[] {
  return irrationals.flatMap(inputs).concat([
    '(x+sqrt(2))*(x-sqrt(2))', '(x+sqrt(2))*(x-sqrt(2))*(x^2+2)', '(sqrt(2)*sqrt(3) - sqrt(6))*x + 1',
    '(pi+e)*x - pi*x - e*x + x^2', '(x+pi)*(x+e) - x^2 - (pi+e)*x', '(1+sqrt(2))*(1-sqrt(2))*x + x',
    'sqrt(2)*sqrt(2)*x', 'sqrt(12)*x - 2*sqrt(3)*x + x', 'exp(1)*x - e*x + x'
  ]);
}

/** Rows from the plan review: atoms, constant divisors, skips and options. */
const reviewed: readonly string[] = [
  'sqrt(12)*x - 2*sqrt(3)*x + x', 'tau*x - 2*pi*x + x', 'sin(0)*x + x', 'pi/pi*x - x + x^2',
  '0*(1/x) + pi*x', '(pi - 3141592653589793/10^15)*x + x', 'log(4)*x - 2*log(2)*x + x',
  'x^(pi/pi)', 'sqrt(11)/(x*(sqrt(11)*sqrt(11) - 11))',
  'sqrt(11) + 1/(1/(x*(sqrt(11)*sqrt(11)-11)))', '1/10^400*pi*x + x', 'i*x - i*x + x', '_c0*x + pi', 'pi^0*x', '(x/pi+1)^4', 'x*pi^-1 - x/pi + x',
  'sqrt(1/2)*x - sqrt(2)*x/2 + x', '(x+pi)^2 - 2*pi*x - pi^2',
  ...Array.from({length: 14}, (_, i) => i + 2).filter((n) => n !== 4 && n !== 9)
    .map((n) => `sqrt(${n})*sqrt(${n})*x - ${n}*x + x`)
];

const optioned: readonly [string, Record<string, unknown>][] = [
  ['(x+pi)^4', {variable: 'x'}], ['(x+y+pi)^2', {variable: 'x'}],
  ['pi*x - pi*x + x', {assumptions: ['pi > 0']}], ['(x+pi)^2', {assumptions: ['x > 0']}],
  ['(x+pi)^2 - 2*pi*x - pi^2', {conditions: 'all'}], ['(x+pi)^4', {conditions: 'all'}],
  ...[{maximumMonomials: 3}, {maximumDegree: 3}, {maximumRebuildNodes: 8}, {maximumRebuildNodes: 40},
    {maximumRebuildNodes: 200}, {maximumConvolutions: 5}].map((limits): [string, Record<string, unknown>] =>
    ['(x+pi)^6', {limits}]),
  ['x+y+pi', {limits: {maximumVariables: 1}}],
  ['e^2 - 1', {variable: 'e'}], ['pi^2 - 1', {variable: 'pi'}], ['(e^2-1)/(e-1)', {variable: 'e'}]
];

export function collect(math: Math): Record<string, unknown> {
  const results: Record<string, unknown> = {};
  const print = (node: any): string => node.toString({parenthesis: 'all'});
  const rows: [string, Record<string, unknown> | undefined][] = [
    ...[...cases(), ...reviewed].map((source): [string, undefined] => [source, undefined]),
    ...optioned.map(([source, options]): [string, Record<string, unknown>] => [source, options])
  ];
  for (const [source, options] of rows) {
    for (const operation of operations) {
      const name = `${operation} ${source}${options ? ' ' + JSON.stringify(options) : ''}`;
      try {
        const r = options ? math[operation](source, options) : math[operation](source);
        results[name] = {
          kind: r.kind, reason: r.reason ?? null, limit: r.limit ?? null,
          value: r.value?.isNode ? print(r.value) : null,
          conditions: [r.conditions, r.assumed].map((list: any[] = []) =>
            list.map((c) => `${c.kind}:${print(c.expression)}`))
        };
      } catch (error) {
        results[name] = {thrown: (error as Error).name};
      }
    }
  }
  return results;
}
