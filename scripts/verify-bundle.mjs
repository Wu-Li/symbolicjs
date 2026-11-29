// Bundles each install group from the built dist/ with esbuild (MathJS external,
// minified, tree-shaken through `"sideEffects": false`) and checks that every
// group pulls in only its own modules and stays within its size budget.
// Run after `npm run build`.
import assert from 'node:assert/strict';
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
const allSolvers = Object.values(SOLVER_MODULES).flat();
const except = (...keep) => Object.entries(SOLVER_MODULES)
  .filter(([name]) => !keep.includes(name)).flatMap(([, modules]) => modules);

/** Each case: realistic consumer code, modules it must not contain, and a byte budget. */
const CASES = [
  {
    name: 'core',
    source: `import {coreDependencies, importDependencies} from ${entry('entries/core.js')};
      export default (math) => importDependencies(math, coreDependencies);`,
    excludes: [...BASE_MODULES, ...allSolvers],
    budget: 133_000
  },
  {
    name: 'solver base',
    source: `import {importDependencies, solverBaseDependencies} from ${entry('entries/solve.js')};
      export default (math) => importDependencies(math, solverBaseDependencies);`,
    excludes: allSolvers,
    budget: 161_000
  },
  ...[
    ['isolation', 'isolateEquationDependencies', [], 176_000],
    ['polynomial', 'polynomialSolveDependencies', [], 197_000],
    ['trigonometric', 'trigonometricSolveDependencies', [], 172_000],
    ['compound-trigonometric', 'compoundTrigonometricSolveDependencies', ['polynomial', 'trigonometric', 'compound'], 219_000],
    ['numeric', 'numericSolveDependencies', [], 168_000]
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
    budget: 236_000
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
  const output = result.outputFiles[0].contents;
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
  rows.push({
    group: testCase.name,
    modules: inputs.length,
    minified: output.length,
    gzip: gzipSync(output).length,
    budget: testCase.budget
  });
}
console.table(rows);
