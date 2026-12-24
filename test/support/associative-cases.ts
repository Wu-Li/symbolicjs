// The cases of the build-once comparison (Wu-Li/spoke#1258). The fixture
// records what 3a3a7f4, the term-by-term build, returned for each of them.

type Json = unknown;
type Math = Record<string, any>;

const atoms = ['x', 'y', 'z', 'a', '2', '-3', '0', '1', '-1', '1/3', '0.1', '0.2',
  '9007199254740991', 'x^2', '-x', 'sin(x)', 'pi', 'x*y', '2*x'];

function chains(): string[] {
  let seed = 1258;
  const next = (bound: number): number => {
    seed = (seed * 48271) % 2147483647;
    return seed % bound;
  };
  const result: string[] = [];
  for (let length = 1; length <= 40; length += 1) {
    for (const operator of [' + ', ' * ']) {
      result.push(Array.from({length}, () => `(${atoms[next(atoms.length)]})`).join(operator));
    }
  }
  return result.concat([
    'x + 1 - (1 + y + z + w)', 'x + (-x) + y', 'x - x + 1 - 1', '0*x*(1/0)',
    'b + a + c', 'x*1*y*0', '[1, 2] + x + y', 'x + y + [1, 2]',
    '9007199254740991 + 2 + x - 9007199254740991'
  ]);
}

export function collect(math: Math): Record<string, Json> {
  const results: Record<string, Json> = {};
  const print = (node: any): string => node.toString({parenthesis: 'all'});
  const requirements = (list: any[] = []): string[] => list.map((p) =>
    `${p.kind}:${p.domain ?? p.property}:${print(p.expression)}`);
  const record = (name: string, run: () => any): void => {
    try {
      const r = run();
      const view = r.view;
      results[name] = {
        kind: r.kind, reason: r.reason ?? null, limit: r.limit ?? null,
        value: r.value?.isNode ? print(r.value) : null,
        parts: view ? (view.terms ?? view.factors ?? []).map((t: any) =>
          t.isNode ? print(t) : `${t.exponents}:${print(t.coefficient)}`) : null,
        rebuilt: view?.rebuild ? print(view.rebuild()) : null,
        linear: view?.coefficients
          ? [...view.coefficients, view.constant].map(print)
          : null,
        requirements: requirements(view?.requirements ?? r.requirements),
        conditions: [r.conditions, r.assumed].map((list: any[] = []) =>
          list.map((c) => `${c.kind}:${print(c.expression)}`))
      };
    } catch (error) {
      results[name] = {thrown: (error as Error).name};
    }
  };
  const real = {domain: 'real', mode: 'conditional'};
  chains().forEach((source, index) => {
    for (const view of ['sum', 'product', 'linear', 'polynomial']) {
      record(`${view} #${index} ${source}`, () =>
        math.symbolic.algebra[view](math.parse(source), {
          ...real,
          ...(view === 'linear' ? {basis: ['x', 'y']} : {}),
          ...(view === 'polynomial' ? {generators: ['x', 'y', 'z', 'a']} : {})
        }));
    }
  });
  for (let budget = 9; budget <= 18; budget += 1) {
    record(`node budget ${budget}`, () => math.symbolic.algebra.sum(
      math.parse('x + 1 - (1 + y + z + w)'),
      {...real, algebraLimits: {maximumRebuildNodes: budget}}));
  }
  for (let steps = 1; steps <= 40; steps += 1) {
    record(`steps sum ${steps}`, () => math.symbolic.algebra.sum(
      math.parse('d + c + b + a + 3 + 2 + 1'), {...real, limits: {canonicalSteps: steps}}));
  }
  canonical(math, results);
  for (const operation of ['expand', 'factor', 'cancel', 'together', 'apart']) {
    for (const source of ['(x+1)^8', '(x+y)^6', '(x-1/3)^7', '(x+0.1)^4', '(x+pi)^4',
      '(x^2-1)/(x-1)', '1/(x^2-1) + 1/x']) {
      record(`${operation} ${source}`, () => math[operation](source));
    }
  }
  for (const power of [16, 32, 64]) {
    record(`expand (x+1)^${power}`, () => math.expand(`(x+1)^${power}`));
  }
  return results;
}

const PROFILES = ['scalar', 'real-algebraic', 'complex-safe', 'presentation',
  'polynomial', 'rational'];

const SOURCES = [
  'b + a + c', '(+a) + b + c', '0*x*(1/0)', '0*x*y', '2 + (-2) + x', '1 * (-x) * y',
  '-1 * x * y', '-1 * x * [1, 2]', 'sqrt((-x)^2) * y * z', '(-x)*(-y)*z*w',
  '[1, 2] + x + y', 'x + [1, 2] + y', 'x + y + [1, 2]', 'x + 2^53 + 2 + (-2) + y',
  '9007199254740991 + 2 + x + 9007199254740991', '3 * 4503599627370496 * x * 4 * y',
  'y * 3 * x * 2', 'a + b + c + (d + e) + f', 'z + y + x + w + v', 'x*1*y*0',
  'sin(x) + x + pi + 1/3 + x', 'x + (-x) + y', 'c + b + a + 0', '2 * x * 0.5 * y'
];

export function canonical(math: Math, results: Record<string, Json>): void {
  const print = (node: any): string => node.toString({parenthesis: 'all'});
  const describe = (name: string, node: any, options: Record<string, unknown>): void => {
    try {
      const r = math.symbolic.canonicalize(node, options);
      results[name] = {
        value: print(r.expression),
        key: math.symbolic.structure.key(r.expression, {parentheses: 'preserve'}),
        complete: r.complete,
        limit: r.limit?.limit ?? null,
        requirements: r.requirements.map((p: any) =>
          `${p.kind}:${p.domain ?? p.property}:${print(p.expression)}`)
      };
    } catch (error) {
      results[name] = {thrown: (error as Error).name};
    }
  };
  const real = (source: string): any => ({
    predicate: math.symbolic.predicates.real(math.parse(source)), truth: 'proven'
  });
  for (const source of SOURCES) {
    for (const profile of PROFILES) {
      for (const mode of ['conditional', 'strict']) {
        describe(`canonical ${profile} ${mode} ${source}`, math.parse(source), {profile, mode});
        describe(`canonical ${profile} ${mode} one pass ${source}`, math.parse(source),
          {profile, mode, maximumPasses: 1});
      }
    }
    describe(`canonical assumed x ${source}`, math.parse(source),
      {profile: 'real-algebraic', mode: 'conditional',
        assumptions: ['x', 'y', 'a', 'b'].map(real)});
    describe(`canonical assumed partial ${source}`, math.parse(source),
      {profile: 'scalar', mode: 'conditional', assumptions: [real('b + a'), real('x')]});
    for (let nodes = 3; nodes <= 12; nodes += 1) {
      describe(`canonical nodes ${nodes} ${source}`, math.parse(source),
        {profile: 'scalar', mode: 'conditional', maximumNodes: nodes});
    }
  }
  for (const profile of ['polynomial', 'rational']) {
    for (let steps = 1; steps <= 30; steps += 1) {
      describe(`steps ${profile} ${steps}`, math.parse('d + c + b + a + 3 + 2 + 1'),
        {profile, mode: 'conditional', maximumSteps: steps});
    }
  }
  const add = (left: any, right: any): any =>
    new math.OperatorNode('+', 'add', [left, right]);
  const shared = add(add(math.parse('c'), math.parse('b')), math.parse('a'));
  describe('canonical shared operand', add(shared, shared), {profile: 'scalar', mode: 'conditional'});
  const cyclic = add(math.parse('a'), math.parse('b'));
  const outer = add(add(cyclic, math.parse('c')), math.parse('d'));
  cyclic.args[0] = outer;
  describe('canonical cycle', outer, {profile: 'scalar', mode: 'conditional'});
}
