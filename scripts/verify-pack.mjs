import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const root = resolve(import.meta.dirname, '..');
const temporary = mkdtempSync(join(tmpdir(), 'symbolicjs-pack-'));

try {
  const pack = JSON.parse(execFileSync(
    'npm',
    ['pack', '--json', '--pack-destination', temporary],
    {cwd: root, encoding: 'utf8'}
  ));
  const [artifact] = pack;
  const tarball = join(temporary, artifact.filename);
  const consumer = join(temporary, 'consumer');
  const packedPaths = artifact.files.map((entry) => entry.path);
  const distBytes = artifact.files
    .filter((entry) => entry.path.startsWith('dist/'))
    .reduce((total, entry) => total + entry.size, 0);
  console.log(`Package bytes: dist ${distBytes}, unpacked ${artifact.unpackedSize}, tarball ${artifact.size}`);

  for (const required of [
    'README.md',
    'LICENSE',
    'CHANGELOG.md',
    'dist/index.js',
    'dist/index.d.ts',
    'docs/algorithms.md',
    'docs/api.md',
    'docs/function-reference.md',
    'docs/architecture-migration/README.md',
    'docs/architecture-migration/baseline-metrics.json',
    'docs/architecture-migration/chapter-1.md',
    'docs/architecture-migration/chapter-2.md',
    'docs/architecture-migration/chapter-3.md',
    'docs/architecture-migration/chapter-4.md',
    'docs/architecture-migration/chapter-5.md',
    'docs/architecture-migration/mathjs-api-boundary.md',
    'docs/architecture-migration/module-map.json',
    'docs/architecture-migration/public-api.json',
    'docs/conformance.md',
    'docs/performance.md',
    'docs/security.md',
    'docs/testing.md',
    'docs/upgrading-to-0.7.md',
    'docs/upgrading-to-0.8.md',
    'docs/upgrading-to-0.9.md',
    'docs/upgrading-to-0.10.md'
  ]) {
    assert.ok(packedPaths.includes(required), `Packed artifact omitted ${required}`);
  }
  assert.equal(packedPaths.some((path) => /^(src|test|scripts|\.github)\//.test(path)), false);
  assert.equal(packedPaths.some((path) => path.startsWith('docs/roadmap/')), false);
  for (const excluded of [
    'docs/advanced-solving-plan.md',
    'docs/implementation-plan.md',
    'docs/mathematics-software.md',
    'docs/symbolicjs-mathjs-native-symbolic-layer-plan.md'
  ]) {
    assert.ok(!packedPaths.includes(excluded), `Packed artifact included ${excluded}`);
  }

  execFileSync('mkdir', ['-p', consumer]);
  writeFileSync(join(consumer, 'package.json'), JSON.stringify({
    private: true,
    type: 'module'
  }));
  execFileSync(
    'npm',
    ['install', '--ignore-scripts', '--no-package-lock', tarball, 'mathjs@15.2.0'],
    {cwd: consumer, stdio: 'pipe'}
  );

  const packageJson = JSON.parse(readFileSync(
    join(consumer, 'node_modules/symbolicjs/package.json'),
    'utf8'
  ));
  assert.deepEqual(packageJson.files, ['CHANGELOG.md', 'dist', 'docs']);
  assert.deepEqual(packageJson.dependencies ?? {}, {});
  assert.equal(packageJson.peerDependencies.mathjs, '>=15.2.0 <16');

  const entryProbes = Object.keys(packageJson.exports).map((entry, index) => {
    const specifier = packageJson.name + entry.slice(1);
    return `export * as entry${index} from ${JSON.stringify(specifier)};`;
  });
  entryProbes.push(
    `import {all, create, type Help} from 'mathjs';`,
    `import {importsymbolicjs} from 'symbolicjs';`,
    `const math = importsymbolicjs(create(all!));`,
    `export const help: Help = math.help('parseEquation');`
  );
  writeFileSync(join(consumer, 'entries.mts'), entryProbes.join('\n'));
  execFileSync(process.execPath, [
    join(root, 'node_modules/typescript/bin/tsc'), '--noEmit', '--strict', '--skipLibCheck', 'false',
    '--module', 'NodeNext', '--target', 'ES2022', 'entries.mts'
  ], {cwd: consumer, stdio: 'inherit'});

  const {all, create} = await import(
    pathToFileURL(join(consumer, 'node_modules/mathjs/lib/esm/index.js')).href
  );
  const {importsymbolicjs} = await import(
    pathToFileURL(join(consumer, 'node_modules/symbolicjs/dist/index.js')).href
  );
  const math = importsymbolicjs(create(all));
  const help = math.help('parseEquation').toJSON();
  assert.equal(help.name, 'parseEquation');
  assert.deepEqual(math.help(math.parseEquation).toJSON(), help);
  assert.deepEqual(math.evaluate('help("parseEquation")').toJSON(), help);
  assert.match(math.help('parseEquation').toString(), /x \+ 1 =:= 3/);
  const equation = math.parseEquation('x + 1 =:= 3');

  assert.equal(equation.type, 'EqualityNode');
  assert.equal(equation.toString(), 'x + 1 =:= 3');
  assert.equal(equation.compile().evaluate({x: 2}), true);
  const symbolicNode = math.symbolic.nodes.symbol('x');
  assert.equal(symbolicNode.type, 'SymbolNode');
  const operation = math.symbolic.operation({limits: {steps: 1}});
  assert.equal(operation.consume('steps'), null);
  assert.deepEqual(operation.consume('steps'), {
    kind: 'limit', limit: 'steps', used: 2, maximum: 1
  });
  const predicate = math.symbolic.predicates.positive(symbolicNode);
  assert.equal(math.symbolic.ask(predicate).truth, 'unknown');
  assert.equal(
    math.symbolic.require(predicate, {mode: 'conditional'}).kind,
    'conditional'
  );
  const structure = math.symbolic.structure.analyze(
    math.parse('x + 1'),
    {target: 'x'}
  );
  assert.equal(structure.cost.metrics.targetOccurrences, 1);
  assert.match(structure.fingerprint, /^s1-[0-9a-f]{16}$/);
  const canonical = math.symbolic.canonicalize(math.parse('y + x + 0'), {
    profile: 'scalar',
    mode: 'conditional'
  });
  assert.equal(canonical.expression.toString({parenthesis: 'all'}), 'x + y');
  assert.deepEqual(
    canonical.requirements.map((requirement) =>
      requirement.kind === 'domain' ? requirement.domain : requirement.property
    ),
    ['scalar', 'scalar']
  );
  const algebraAnalysis = math.symbolic.algebra.analyze(
    math.parse('x*y + 1'),
    {symbols: ['x'], domain: 'real'}
  );
  assert.equal(algebraAnalysis.kind, 'analysis');
  assert.equal(algebraAnalysis.dependsOnSelection, true);
  const polynomialView = math.symbolic.algebra.polynomial(
    math.parse('(x + 1)^2'),
    {generators: ['x'], domain: 'real', mode: 'conditional'}
  );
  assert.equal(polynomialView.kind, 'view');
  assert.equal(polynomialView.view.totalDegree, 2);
  assert.equal(polynomialView.view.rebuild().compile().evaluate({x: 3}), 16);
  const rationalView = math.symbolic.algebra.rational(
    math.parse('(x + 1)/(x - 1)'),
    {generators: ['x'], domain: 'real', mode: 'conditional'}
  );
  assert.equal(rationalView.kind, 'view');
  assert.equal(rationalView.view.numerator.totalDegree, 1);
  const polynomialCanonical = math.symbolic.canonicalize(
    math.parse('(x + 1)^2'),
    {
      profile: 'polynomial',
      generators: ['x'],
      domain: 'real',
      mode: 'conditional'
    }
  );
  assert.equal(polynomialCanonical.complete, true);
  assert.equal(polynomialCanonical.expression.compile().evaluate({x: 3}), 16);
  const solved = math.solveEquation('x*x - 1 =:= 0', 'x');
  assert.equal(solved.kind, 'finite');
  assert.equal(solved.solutions.length, 2);
  const quadratic = math.parseEquation('x^2 =:= 4');
  const revived = JSON.parse(JSON.stringify(quadratic), math.reviver);
  assert.equal(revived.isEqualityNode, true);
  for (const input of [quadratic, revived]) {
    const result = math.solveEquation(input, 'x');
    assert.equal(result.kind, 'finite');
    const roots = result.solutions.map(({value}) => value.compile().evaluate());
    assert.deepEqual(roots.sort((a, b) => a - b), [-2, 2]);
  }
  assert.deepEqual(math.solveEquation(equation, 'x', {limits: {inputNodes: 2}}), {
    kind: 'limit', target: 'x', limit: 'input-nodes'
  });
  const periodic = math.solveEquation('sin(x) =:= 0', 'x');
  assert.equal(periodic.kind, 'parametric');
  assert.equal(periodic.families.length, 1);
  const bounded = math.solveEquation('sin(x) =:= x/2', 'x', {
    numericFallback: true,
    interval: {lower: -2, upper: 2}
  });
  assert.equal(bounded.kind, 'partial');
  assert.equal(bounded.solutions.length, 3);
  const complex = math.solveEquation('x^2 + 1 =:= 0', 'x', {domain: 'complex'});
  assert.equal(complex.kind, 'finite');
  assert.equal(complex.solutions.length, 2);
  assert.deepEqual(
    complex.solutions.map((solution) => {
      const value = solution.value.compile().evaluate();
      return [value.re, value.im];
    }),
    [[0, -1], [0, 1]]
  );
  assert.deepEqual([...math.solveEquationForAll('x + y =:= 1').keys()], ['x', 'y']);

  // Subpath install groups, imported by package specifier through `exports`.
  writeFileSync(join(consumer, 'subpaths.mjs'), `
    import assert from 'node:assert/strict';
    import {all, create} from 'mathjs';
    import {coreDependencies, importDependencies} from 'symbolicjs/core';
    import {solverBaseDependencies} from 'symbolicjs/solve';
    import {isolateEquationDependencies} from 'symbolicjs/solvers/isolation';
    import {polynomialSolveDependencies} from 'symbolicjs/solvers/polynomial';
    import {trigonometricSolveDependencies} from 'symbolicjs/solvers/trigonometric';
    import {compoundTrigonometricSolveDependencies} from 'symbolicjs/solvers/compound-trigonometric';
    import {numericSolveDependencies} from 'symbolicjs/solvers/numeric';
    import {algebraDependencies} from 'symbolicjs/algebra';
    import {systemsDependencies} from 'symbolicjs/systems';
    import {calculusDependencies} from 'symbolicjs/calculus';
    import {analysisDependencies} from 'symbolicjs/analysis';
    import {algebraicRoot, inequalitiesDependencies, transcendentalConstant} from 'symbolicjs/inequalities';
    import * as everything from 'symbolicjs';

    const core = importDependencies(create(all), coreDependencies);
    assert.equal(core.parseEquation('x =:= 1').isEqualityNode, true);
    assert.equal('solveEquation' in core, false);
    assert.throws(() => core.symbolic.nodes.symbol(''), {
      name: 'TypeError', stack: /node-builder\\.ts:\\d+:\\d+/
    });

    const base = importDependencies(create(all), solverBaseDependencies);
    assert.deepEqual(base.solveEquation('x + 1 =:= 3', 'x'), {
      kind: 'unsupported', target: 'x', reason: 'no-rule'
    });
    const math = importDependencies(create(all), solverBaseDependencies, polynomialSolveDependencies);
    assert.equal(math.solveEquation('x^2 =:= 4', 'x').kind, 'finite');
    assert.equal(math.solveEquation('sin(x) =:= 0', 'x').kind, 'unsupported');
    importDependencies(math, trigonometricSolveDependencies);
    assert.equal(math.solveEquation('sin(x) =:= 0', 'x').kind, 'parametric');
    importDependencies(math, isolateEquationDependencies, compoundTrigonometricSolveDependencies,
      numericSolveDependencies);
    assert.equal(math.solveEquation('x + 1 =:= 3', 'x').kind, 'finite');
    const algebra = importDependencies(create(all), algebraDependencies);
    const matrix = algebra.inverse([[1, 2], [3, 4]]);
    assert.equal(matrix.kind, 'expression');
    assert.equal(matrix.value.toString(), '[[-2, 1], [3 / 2, -1 / 2]]');
    assert.equal(algebra.rank([[1, 0], [0, 'a']], {assumptions: ['a==0']}).value, 1);
    assert.equal('solveEquation' in algebra, false);
    assert.equal('solveSystem' in algebra, false);
    const systems = importDependencies(create(all), systemsDependencies);
    const system = systems.solveSystem(['x+y=:=3', 'x-y=:=1'], ['x', 'y']);
    assert.equal(system.kind, 'finite');
    assert.equal(system.solutions[0].values.x.toString(), '2');
    const nonlinear = systems.solveSystem(['x*y=:=0', 'x^2+y^2=:=1'], ['x', 'y']);
    assert.equal(nonlinear.kind, 'finite');
    assert.equal(nonlinear.solutions.length, 4);
    const conics = systems.solveSystem(['x^2+y^2=:=5', 'x^2+2*y^2=:=6'], ['x', 'y']);
    assert.equal(conics.kind, 'finite');
    assert.equal(conics.solutions.length, 4);
    const recurrence = systems.solveRecurrence('a(n+1)=:=2*a(n)+2^n', 'a', 'n', {initial: {0: 0}});
    assert.equal(recurrence.kind, 'closed-form');
    assert.equal(recurrence.value.evaluate({n: 3}), 12);
    const calculus = importDependencies(create(all), calculusDependencies);
    assert.equal('rank' in calculus, false);
    assert.equal('differentiate' in core, false);
    const derivative = calculus.differentiate('x^3', 'x');
    assert.equal(derivative.kind, 'expression');
    assert.equal(derivative.value.toString(), '3 * x ^ 2');
    assert.equal(calculus.differentiate('f(x)', 'x').value.toString(), 'Derivative(f(x), [1])');
    const circle = calculus.implicitDerivative('x^2 + y^2 =:= 1', 'y', 'x');
    assert.equal(circle.kind, 'expression');
    assert.equal(circle.assumed, undefined);
    assert.equal(calculus.differentiate('x^3', ['x', 'x']).kind, 'expression');
    assert.equal('gradient' in core, false);
    const field = calculus.curl(['y', '-x', '0'], ['x', 'y', 'z']);
    assert.equal(field.kind, 'expression');
    assert.equal(field.value.type, 'ArrayNode');
    assert.equal(calculus.gradient('x^2*y', ['x', 'y']).value.items.length, 2);
    assert.equal('solveEquation' in calculus, false);
    assert.equal('criticalPoints' in calculus, false);
    assert.equal('series' in calculus, false);
    assert.equal('limit' in calculus, false);
    for (const operation of ['integrate', 'definiteIntegral', 'quadrature']) assert.equal(operation in calculus, false);
    const analysis = importDependencies(create(all), analysisDependencies);
    const primitive = analysis.integrate('x^-1', 'x');
    assert.equal(primitive.kind, 'expression');
    assert.equal(primitive.value.toString(), 'log(abs(x))');
    assert.equal(primitive.verification.status, 'proven');
    const substitution = analysis.integrate('2*x*cos(x^2)', 'x');
    assert.equal(substitution.kind, 'expression');
    assert.equal(substitution.method, 'substitution');
    assert.equal(substitution.verification.status, 'proven');
    const rationalIntegral = analysis.integrate('1/(x^2+2*x+5)^2', 'x');
    assert.equal(rationalIntegral.kind, 'expression');
    assert.equal(rationalIntegral.method, 'rational');
    assert.equal(rationalIntegral.verification.status, 'proven');
    const cyclic = analysis.integrate('exp(x)*cos(x)', 'x');
    assert.equal(cyclic.kind, 'expression');
    assert.equal(cyclic.method, 'parts');
    assert.equal(cyclic.verification.status, 'proven');
    const proper = analysis.definiteIntegral('sin(x)', 'x', 0, 'pi');
    assert.equal(proper.kind, 'expression');
    assert.equal(proper.value.toString(), '2');
    assert.equal(proper.verification.status, 'proven');
    const improper = analysis.definiteIntegral('1/sqrt(abs(x))', 'x', -1, 1);
    assert.equal(improper.kind, 'expression');
    assert.equal(improper.value.evaluate(), 4);
    const divergence = analysis.definiteIntegral('1/x', 'x', -1, 1);
    assert.equal(divergence.kind, 'divergent');
    assert.equal(divergence.sign, undefined);
    const tail = analysis.definiteIntegral('exp(-a*x)', 'x', 0, Infinity);
    assert.equal(tail.kind, 'expression');
    assert.equal(tail.value.toString(), '1 / a');
    assert.equal(tail.conditions[0].kind, 'positive');
    const chart = analysis.definiteIntegral('1/(2+cos(x))', 'x', 0, '2*pi');
    assert.equal(chart.kind, 'expression');
    assert.equal(chart.verification.status, 'proven');
    assert.ok(Math.abs(chart.value.evaluate() - 2 * Math.PI / Math.sqrt(3)) < 1e-12);
    const quadrature = analysis.quadrature('exp(-x^2)', 'x', 0, 1);
    assert.equal(quadrature.kind, 'approximate');
    assert.equal(quadrature.errorKind, 'heuristic');
    assert.equal(quadrature.converged, true);
    assert.deepEqual(analysis.definiteIntegral('exp(-x^2)', 'x', 0, 1, {numericFallback: true}), quadrature);
    const expansion = analysis.series('exp(x)', 'x', 0, 3);
    assert.equal(expansion.kind, 'expression');
    assert.equal(expansion.series.terms[2].coefficient.toString(), '1 / 2');
    const endSeries = analysis.series('1/(x-1)', 'x', -Infinity, 3);
    assert.equal(endSeries.kind, 'expression');
    assert.deepEqual(endSeries.series.terms.map(term => term.coefficient.toString()), ['-1', '1']);
    const laurent = analysis.series('1/sin(x)', 'x', 0, 3);
    assert.equal(laurent.kind, 'expression');
    assert.equal(laurent.series.terms[0].exponent.numerator, -1);
    const logSeries = analysis.series('x^2*log(x)', 'x', 0, 2, {direction: 'right'});
    assert.equal(logSeries.kind, 'expression');
    assert.equal(logSeries.series.terms[0].logPower, 1);
    const approach = analysis.limit('sin(x)/x', 'x', 0);
    assert.equal(approach.kind, 'value');
    assert.equal(approach.value.toString(), '1');
    const composed = analysis.limit('(1+1/x)^x', 'x', Infinity);
    assert.equal(composed.kind, 'value');
    assert.equal(composed.value.toString(), 'exp(1)');
    const decay = analysis.limit('x*exp(-x)', 'x', Infinity);
    assert.equal(decay.kind, 'value');
    assert.equal(decay.value.toString(), '0');
    assert.equal(analysis.limit('sin(1/x)', 'x', 0).reason, 'oscillatory');
    for (const install of [analysis, everything.importsymbolicjs(create(all))]) {
      const singularities = install.singularities('1/(x-1)^2', 'x');
      assert.equal(singularities.kind, 'points');
      assert.equal(singularities.points[0].classification, 'pole');
      assert.equal(singularities.points[0].order, 2);
    }
    const critical = analysis.criticalPoints('abs(x)', 'x');
    assert.equal(critical.kind, 'points');
    assert.equal(critical.points[0].classification, 'minimum');
    assert.equal(analysis.criticalPoints('sin(x)', 'x').kind, 'partial');
    const monotonicity = analysis.monotonicity('x^3', 'x');
    assert.equal(monotonicity.kind, 'intervals');
    assert.equal(everything.RealSet.from(monotonicity.increasing).toString(), '(-Infinity, Infinity)');
    const convexity = analysis.convexity('log(x)', 'x');
    assert.equal(convexity.kind, 'intervals');
    assert.equal(everything.RealSet.from(convexity.concave).toString(), '(0, Infinity)');
    const sets = importDependencies(create(all), inequalitiesDependencies);
    const root = algebraicRoot([-2, 0, 1], {index: 1});
    assert.equal(root.toString(), 'root(x^2 - 2, 1)≈1.414214');
    const revived = everything.RealSet.fromJSON(JSON.parse(JSON.stringify(everything.RealSet.interval(0, root))), sets);
    assert.equal(revived.contains(1), true);
    assert.equal(revived.contains(2), false);
    const exactExponentDomain = sets.domainOf('sqrt(4-x^((1e16+1)-1e16))', 'x');
    assert.equal(exactExponentDomain.kind, 'set');
    assert.equal(exactExponentDomain.value.toString(), '(-Infinity, 4]');
    const domain = sets.domainOf('sqrt(4 - x^2)', 'x');
    assert.equal(domain.kind, 'set');
    assert.equal(domain.value.toString(), '[-2, 2]');
    const inequality = sets.solveInequality('(x-1)/(x+2)<=0', 'x');
    assert.equal(inequality.kind, 'set');
    assert.equal(inequality.value.toString(), '(-2, 1]');
    const monotone = sets.solveInequality('exp(x)>2', 'x');
    assert.equal(monotone.kind, 'set');
    assert.equal(monotone.value.contains('7/10'), true);
    assert.equal(monotone.value.contains('2/3'), false);
    const pi = transcendentalConstant('pi');
    assert.equal(pi.toString(), 'pi≈3.141593');
    assert.equal(everything.RealSet.fromJSON(JSON.parse(JSON.stringify(everything.RealSet.interval(3, pi))), sets).contains('22/7'), false);
    assert.equal(everything.importDependencies, importDependencies);
    assert.equal(Object.keys(everything.all).length, everything.symbolicjsFactories.length);
  `);
  execFileSync(process.execPath, ['--enable-source-maps', 'subpaths.mjs'], {cwd: consumer, stdio: 'pipe'});
} finally {
  rmSync(temporary, {recursive: true, force: true});
}
