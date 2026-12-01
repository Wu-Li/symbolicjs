// Bundles each install group from the built dist/ with esbuild (MathJS external,
// minified, tree-shaken through `"sideEffects": false`) and checks that every
// group pulls in only its own modules and stays within its size budget.
// Run after `npm run build`.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {gzipSync} from 'node:zlib';
import {relative, resolve} from 'node:path';
import {build} from 'esbuild';

const root = resolve(import.meta.dirname, '..');
const dist = resolve(root, 'dist');
const entry = (name) => JSON.stringify(resolve(dist, name));

const SOLVER_MODULES = {
  isolation: ['isolate.js', 'solve/isolation/rules.js'],
  polynomial: ['polynomial.js', 'solve/polynomial/core.js'],
  trigonometric: ['trigonometric.js'],
  compound: ['compound-trigonometric.js'],
  numeric: ['numeric-solve.js']
};
const BASE_MODULES = ['kernel.js', 'solve.js', 'solve-all.js', 'parametric.js'];
const ALGEBRA_OPERATION_MODULES = ['algebra/operations.js', 'algebra/factor-rational.js', 'algebra/modular.js', 'algebra/multivariate.js', 'algebra/matrix.js', 'algebra/exact-field.js', 'algebra/matrix-elimination.js'];
const CALCULUS_MODULES = ['calculus/derivative.js', 'calculus/differentiate.js', 'calculus/implicit.js', 'calculus/vector.js'];
const ANALYSIS_MODULES = ['real-analysis/critical.js', 'real-analysis/evidence.js', 'real-analysis/intervals.js', 'real-analysis/taylor.js', 'real-analysis/limits.js', 'calculus/series.js'];
const allSolvers = Object.values(SOLVER_MODULES).flat();
const except = (...keep) => Object.entries(SOLVER_MODULES)
  .filter(([name]) => !keep.includes(name)).flatMap(([, modules]) => modules);

const QUADRATURE_HELP = 'Estimates a real definite integral using adaptive Gauss';
const POLYNOMIAL_HELP = 'Exact factorization preserves multiplicities';

/** Each case: realistic consumer code, excluded modules and help pages, and a byte budget. */
const CASES = [
  {
    name: 'main entry, parse only',
    source: `import {all, create} from 'mathjs';
      import {importDependencies, parseEquationDependencies} from 'symbolicjs';
      const math = importDependencies(create(all), parseEquationDependencies);
      const equation = math.parseEquation('x + 1 =:= 3').compile();
      if (equation.evaluate({x: 2}) !== true || equation.evaluate({x: 1}) !== false) {
        throw new Error('Parse-only bundle evaluated the equation incorrectly');
      }
      if (math.help('parseEquation').toJSON().name !== 'parseEquation') {
        throw new Error('Parse-only bundle omitted equation help');
      }`,
    excludes: ['core/symbolic-context.js', 'algebra/engine.js', ...BASE_MODULES, ...allSolvers],
    excludedHelp: [QUADRATURE_HELP, POLYNOMIAL_HELP],
    budget: 6_200,
    execute: true
  },
  {
    name: 'core',
    source: `import {coreDependencies, importDependencies} from ${entry('entries/core.js')};
      export default (math) => importDependencies(math, coreDependencies);`,
    excludes: [...BASE_MODULES, ...allSolvers, ...ALGEBRA_OPERATION_MODULES, ...CALCULUS_MODULES],
    budget: 148_000
  },
  {
    name: 'core RealSet',
    source: `import {RealSet} from ${entry('entries/core.js')};
      export default () => RealSet.interval(0, 1).union(RealSet.fromJSON(RealSet.point('1/3').toJSON())).toString();`,
    excludes: [
      ...BASE_MODULES, ...allSolvers, ...ALGEBRA_OPERATION_MODULES, ...CALCULUS_MODULES, 'core/symbolic-context.js', 'algebra/engine.js',
      'algebra/real-roots.js', 'algebra/univariate.js', 'algebra/squarefree.js', 'algebra/root-count.js', 'inequalities/algebraic-endpoint.js', 'inequalities/constant-endpoint.js', 'inequalities/domain.js', 'inequalities/sign-chart.js',
      'inequalities/results.js', 'inequalities/work.js'
    ],
    budget: 14_500
  },
  {
    name: 'inequalities',
    source: `import {inequalitiesDependencies} from ${entry('entries/inequalities.js')};
      import {importDependencies} from ${entry('entries/core.js')};
      export default (math) => importDependencies(math, inequalitiesDependencies);`,
    excludes: [...BASE_MODULES, ...allSolvers, ...CALCULUS_MODULES],
    budget: 252_000
  },
  {
    name: 'analysis',
    source: `import {analysisDependencies} from ${entry('entries/analysis.js')};
      import {importDependencies} from ${entry('entries/core.js')};
      export default (math) => importDependencies(math, analysisDependencies);`,
    excludes: ['solve.js', 'solve-all.js', ...except('trigonometric')],
    budget: 425_000
  },
  {
    name: 'systems',
    source: `import {systemsDependencies} from ${entry('entries/systems.js')};
      import {importDependencies} from ${entry('entries/core.js')};
      export default (math) => importDependencies(math, systemsDependencies);`,
    excludes: [...allSolvers, ...CALCULUS_MODULES, ...ANALYSIS_MODULES, 'inequalities/solve-inequality.js'],
    budget: 260_000
  },
  {
    name: 'algebra',
    source: `import {algebraDependencies} from ${entry('entries/algebra.js')};
      import {importDependencies} from ${entry('entries/core.js')};
      export default (math) => importDependencies(math, algebraDependencies);`,
    excludes: [...BASE_MODULES, ...allSolvers, ...CALCULUS_MODULES],
    excludedHelp: [QUADRATURE_HELP, POLYNOMIAL_HELP],
    budget: 192_000
  },
  {
    name: 'calculus',
    source: `import {calculusDependencies} from ${entry('entries/calculus.js')};
      import {importDependencies} from ${entry('entries/core.js')};
      export default (math) => importDependencies(math, calculusDependencies);`,
    excludes: [...BASE_MODULES, ...allSolvers, ...ALGEBRA_OPERATION_MODULES, ...ANALYSIS_MODULES],
    excludedHelp: [POLYNOMIAL_HELP],
    budget: 165_000
  },
  {
    name: 'solver base',
    source: `import {importDependencies, solverBaseDependencies} from ${entry('entries/solve.js')};
      export default (math) => importDependencies(math, solverBaseDependencies);`,
    excludes: [...allSolvers, 'algebra/multivariate.js', ...CALCULUS_MODULES],
    budget: 179_000
  },
  ...[
    ['isolation', 'isolateEquationDependencies', [], 193_000],
    ['polynomial', 'polynomialSolveDependencies', [], 248_000],
    ['trigonometric', 'trigonometricSolveDependencies', [], 190_000],
    ['compound-trigonometric', 'compoundTrigonometricSolveDependencies', ['polynomial', 'trigonometric', 'compound'], 269_000],
    ['numeric', 'numericSolveDependencies', [], 186_000]
  ].map(([name, collection, keep, budget]) => ({
    name: `base + ${name}`,
    source: `import {importDependencies, solverBaseDependencies} from ${entry('entries/solve.js')};
      import {${collection}} from ${entry(`entries/${name}.js`)};
      export default (math) => importDependencies(math, solverBaseDependencies, ${collection});`,
    excludes: except(...(keep.length > 0 ? keep : [name])),
    budget
  })),
  {
    name: 'all (importsymbolicjs)',
    source: `import {importsymbolicjs} from ${entry('index.js')};
      export default importsymbolicjs;`,
    excludes: [],
    budget: 540_000
  },
  {
    name: 'main entry, one helper',
    source: `import {pattern} from ${entry('index.js')};
      export default pattern;`,
    excludes: [...BASE_MODULES, ...allSolvers],
    budget: 5_000
  }
];

const rows = [];
for (const testCase of CASES) {
  const result = await build({
    absWorkingDir: root,
    stdin: {contents: testCase.source, resolveDir: root, loader: 'js'},
    bundle: true,
    minify: true,
    format: 'esm',
    platform: 'neutral',
    external: ['mathjs'],
    write: false,
    metafile: true,
    logLevel: 'silent'
  });
  const artifact = result.outputFiles[0];
  for (const helpText of testCase.excludedHelp ?? []) {
    assert.ok(!artifact.text.includes(helpText), `${testCase.name} bundle includes unrelated help: ${helpText}`);
  }
  const output = artifact.contents;
  // Only modules that contribute code; the metafile also lists modules that were
  // parsed and then tree-shaken away entirely.
  const [bundle] = Object.values(result.metafile.outputs);
  const inputs = Object.entries(bundle.inputs)
    .filter(([, input]) => input.bytesInOutput > 0)
    .map(([path]) => relative(dist, resolve(root, path)).replaceAll('\\', '/'));
  const leaked = testCase.excludes.filter((module) => inputs.includes(module));
  assert.deepEqual(leaked, [], `${testCase.name} bundle includes ${leaked.join(', ')}`);
  assert.ok(
    output.length <= testCase.budget,
    `${testCase.name} bundle is ${output.length} bytes, over its ${testCase.budget}-byte budget`
  );
  if (testCase.execute) {
    execFileSync(process.execPath, ['--input-type=module', '-'], {
      cwd: root,
      input: output,
      stdio: ['pipe', 'inherit', 'inherit']
    });
  }
  rows.push({
    group: testCase.name,
    modules: inputs.length,
    minified: output.length,
    gzip: gzipSync(output).length,
    budget: testCase.budget
  });
}
console.table(rows);
