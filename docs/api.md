# API guide

For recognition order and mathematical guarantees, see the
[algorithm guide](algorithms.md). Numeric accuracy and work budgets are detailed in
[performance.md](performance.md).

## Installation

```ts
import {all, create} from 'mathjs';
import {importsymbolicjs} from 'symbolicjs';

const math = importsymbolicjs(create(all));
```

MathJS remains a peer dependency. The caller owns and configures the MathJS
instance; symbolicjs installs factories into that instance and returns it.

### Install groups

Every factory is also published in MathJS-style dependency collections: plain
objects of `create*` factories that hold one function's factory and every
symbolicjs factory it needs. MathJS built-ins (`parse`, `simplify`, node classes)
come from the instance, as with `create(all)`.

| Subpath | Group collection | Per-function collections |
|---|---|---|
| `symbolicjs/core` | `coreDependencies` | `EqualityNodeDependencies`, `symbolicDependencies`, `parseEquationDependencies`, `equationSymbolsDependencies` |
| `symbolicjs/solve` | `solverBaseDependencies` | `symbolicKernelDependencies`, `solveEquationDependencies`, `solveEquationForAllDependencies`, `canonicalizeParametricFamiliesDependencies`, `instantiateFamilyDependencies`, `materializeSolutionsDependencies`, `verifyParametricFamilyDependencies` |
| `symbolicjs/solvers/isolation` | | `isolateEquationDependencies` |
| `symbolicjs/solvers/polynomial` | | `polynomialSolveDependencies` |
| `symbolicjs/solvers/trigonometric` | | `trigonometricSolveDependencies` |
| `symbolicjs/solvers/compound-trigonometric` | | `compoundTrigonometricSolveDependencies` |
| `symbolicjs/solvers/numeric` | | `numericSolveDependencies` |
| `symbolicjs/algebra` | `algebraDependencies` | |
| `symbolicjs/calculus` | `calculusDependencies` | |
| `symbolicjs/inequalities` | `inequalitiesDependencies` | |
| `symbolicjs/analysis` | `analysisDependencies` | |
| `symbolicjs/systems` | `systemsDependencies` | |
| `symbolicjs` | `all` | all of the above |

Each subpath also exports the functions, engine classes, and types of its group.
The main entry re-exports every subpath.

Install collections in any of three ways:

```ts
import {all as mathjsAll, create} from 'mathjs';
import {importDependencies} from 'symbolicjs/core';
import {solverBaseDependencies} from 'symbolicjs/solve';
import {polynomialSolveDependencies} from 'symbolicjs/solvers/polynomial';
import {trigonometricSolveDependencies} from 'symbolicjs/solvers/trigonometric';

// 1. importDependencies: may be called repeatedly.
const math = importDependencies(create(mathjsAll), solverBaseDependencies, polynomialSolveDependencies);
importDependencies(math, trigonometricSolveDependencies);

// 2. One math.import call.
const other = create(mathjsAll);
other.import({...solverBaseDependencies, ...polynomialSolveDependencies});

// 3. create() with the MathJS factories.
const third = create({...mathjsAll, ...solverBaseDependencies, ...polynomialSolveDependencies});
```

`solveEquation` declares each solver as an optional MathJS dependency (`?name`)
and registers dispatch strategies only for the solvers present. With no solver
installed it answers `unsupported` (`unsupported-domain` for the complex domain).
MathJS resolves a factory once, the first time it is used, so a solver imported
after `solveEquation` has been used is not seen by a plain `math.import`, and
MathJS refuses to import a factory twice. `importDependencies` handles both: it
skips factories already present and re-imports the dispatchers it installed
(`solveEquation`, `solveEquationForAll`) with `override` when a later call adds a
solver. It throws rather than silently ignore a new solver when `solveEquation`
was installed some other way.

`importDependencies` also refuses name collisions. A function already on the
instance is skipped only when symbolicjs created it (by any install route). A
foreign function of the same name, such as one a future MathJS version adds, makes
`importDependencies` throw a `TypeError` instead of being silently kept.

The package declares `"sideEffects": false`, so a bundler also drops unused
exports of the main entry.

## Function help

Use MathJS help to look up an installed SymbolicJS operation by name or function
reference. The result is a native MathJS `Help` object. Call `toString()` to render
the page and evaluate its examples, or `toJSON()` to read the syntax and example
strings. See the [function reference](function-reference.md) for the full catalog
and JavaScript-only exports.

```js
math.help('solveEquation').toString()
math.help(math.parseEquation).toJSON()
math.evaluate('help("solveEquation")').toString()
```

Both `importsymbolicjs` and `importDependencies` register help on the supplied
instance when it provides MathJS `Help` and `help`. If you install with
`math.import(collection)` or `create({...all, ...collection})`, call
`importDependencies(math, collection)` afterward to register its help. Built-in
help such as `math.help('sin')` remains available.

## Equations

`math.parseEquation(source)` parses exactly one top-level `=:=`. Each side is
parsed by the original MathJS parser. Assignment, function assignment, and block
nodes are rejected inside either side.

`EqualityNode` contains immutable `lhs` and `rhs` MathJS nodes and supports the
standard MathJS traversal, transformation, compilation, formatting, cloning,
and JSON methods.

## Symbols

`math.equationSymbols(equation)` returns a frozen, sorted array of free symbol
names. Function identifiers and built-in constants are excluded.

## Solving one target

```ts
const result = math.solveEquation('x*x - 5*x + 6 =:= 0', 'x');

if (result.kind === 'finite') {
  console.log(result.solutions.map(solution => solution.value.toString()));
}
```

`solveEquation` accepts an `EqualityNode` or equation string. It solves over
the real scalar domain by default and returns a discriminated union:

- `finite`: a complete finite set within the supported solver family (in the
  default `generic` mode, complete where the result's `assumed` conditions hold;
  see *Conditions and generic solutions*).
- `parametric`: a complete set of infinite integer-parameter families. The result
  contract is available in 0.2 development; trig chapters begin emitting it.
- `identity`: every target value satisfying the returned conditions works.
- `contradiction`: no real target value satisfying the returned conditions works.
- `partial`: useful candidates exist, but the requested result could not be
  established: a candidate is unproven (`verification-inconclusive`), part of the
  equation is unsupported (`unsupported-function`), a numeric search is
  incomplete (`numeric-search-incomplete`), or a parameter case is excluded
  (`degenerate-case-excluded`, listed in `excluded`).
- `unsupported`: the input is valid but outside the implemented solver families.
- `limit`: a deterministic safety budget stopped the operation.

Every solution contains a MathJS `value`, domain `conditions`, an `exact` flag,
and a verification result. Numeric cubic and quartic roots are approximate;
symbolic linear, quadratic, cubic, and quartic expressions are exact. Symbolic
cubic and quartic solutions expose frozen construction certificates containing
their original coefficients, depressed-polynomial coefficients, and selected
construction branch. A construction applied to one exact square-free factor of
a rational polynomial is wrapped in a `factorization` certificate,
`{kind: 'factorization', factor, multiplicity, inner}`, where `factor` is the
primitive integer factor the inner construction solved and `multiplicity` is the
multiplicity of each of its roots in the input (see *Exact factorization*).

A numeric real root of an exactly rational factor (degree 5 and up, and a cubic
or quartic with no exact route) may carry an `enclosure`,
`{kind: 'isolating-interval', factor, multiplicity, lower, upper}`. It is a
certified enclosure of an approximation, not a construction: exactly one real
root of `factor` lies in `[lower, upper]`, the endpoints are not roots, and the
solution's `value` lies in the interval, so `|value - root| <= upper - lower`.
It never changes the value, `exact`, the status or completeness. A root with no
unique match to an interval, or a result whose isolation exceeded the work
budget, has no `enclosure` (the diagnostics step records why).

## Conditions and generic solutions

Like Mathematica's `Solve`, the solvers return the *generic* solution set by
default. Solving `F = m*a` for `a` gives `F / m`: it is the only solution whenever
`m != 0`, and the `m = 0` case (every `a` when `F = 0`, none otherwise) is a
lower-dimensional special case. The `conditions` option chooses how that is
reported:

| `conditions` | Behaviour |
|---|---|
| `'generic'` (default) | Zero and nonzero conditions whose expression is a rational function of the parameters (not identically zero) are generic: the set where they fail is lower-dimensional. Generic `nonzero` conditions are removed from solutions and families; solutions and families valid only under a generic `zero` condition (for example the cubic's `D = 0` branches) are omitted; excluded generic cases are dropped. Every removal is disclosed in the result-level `assumed` list. Sign and domain conditions (`x >= 0` on `±sqrt(x)`) always stay on the solution. |
| `'all'` | Every condition stays on its solution, and parameter cases the result does not cover are listed in `excluded`. A result whose only gap is an excluded case is `partial` with reason `degenerate-case-excluded`. |

```ts
math.solveEquation('F =:= m*a', 'a');
// {kind: 'finite', solutions: [{value: F / m, conditions: []}], assumed: [nonzero m]}
math.solveEquation('F =:= m*a', 'a', {conditions: 'all'});
// {kind: 'partial', reason: 'degenerate-case-excluded',
//  solutions: [{value: F / m, conditions: [nonzero m]}], excluded: [{conditions: [zero m]}]}
math.solveEquation('x =:= y^2', 'y');
// {kind: 'finite', solutions: ±nthRoot(x, 2), each with conditions [nonnegative x]}
```

- `assumed` appears on `finite`, `parametric`, and `partial` results, only when a
  condition was dropped. A consumer that binds parameter values must check them
  against `assumed` as well as the solution conditions: binding `m = 0` into
  `F / m` is outside the result.
- A condition is generic only when it is provably lower-dimensional: a `nonzero`
  on `abs(m) - m` (zero for every `m >= 0`), on a non-rational expression such as
  `sin(m)`, or on a family's integer parameter is kept, and such an excluded case
  keeps the result `partial` in either mode.
- If generic presentation would remove every solution, the result is returned
  unchanged.
- In 0.7, excluded cases are recorded for isolation and polynomial solving
  (including compound trigonometric equations that reduce to a polynomial in one
  atom). Isolated trigonometric solving returns `parametric` results, which carry
  their `a != 0` affine-coefficient condition on the families in `'all'` mode but
  have no `excluded` field.
- The public solver functions (`isolateEquation`, `polynomialSolve`,
  `trigonometricSolve`, `compoundTrigonometricSolve`) apply the same option.
  `solveEquation` dispatches in `'all'` form internally and presents the result
  once.

## refine

`math.refine(expression, options?)` simplifies an expression under assumptions,
in the real domain, to a bounded fixpoint. It returns the shared
`ExpressionResult`:

```ts
math.refine('sqrt(x^2)');                                // abs(x)
math.refine('sqrt(x^2)', {assumptions: ['x >= 0']});     // x
math.refine('exp(log(u))');                              // u, conditions [positive u]
math.refine('(x^(1/2))^2');                              // x, conditions [nonnegative x]
math.refine('log(a*b)', {expandLogs: true, assumptions: ['a > 0', 'b > 0']});  // log(a) + log(b)
```

- Each rule is a trusted identity with an exact side condition, listed in
  `REFINE_RULES`. A rewrite carries the left side's definedness into
  `conditions`, so the domain never widens.
- In `conditional` mode (the default), a side condition implied by the left
  side's own definedness may be returned unproven. A rule whose side condition
  would narrow the domain (`log(x^2) → 2*log(x)`, `(x^2)^(1/2) → x`, log
  expansion) applies only when the condition is proven.
- `abs(u)` becomes `u` or `-u` only when the sign is proven.
- `strict` mode rewrites only proven cases.
- `conditions: 'generic'` moves generic nonzero conditions to `assumed`.
- `limits.refineSteps` (default 500) bounds the rewrites; exhaustion returns
  `{kind: 'limit', limit: 'refine-steps'}`.
- The complex domain returns `{kind: 'unsupported', reason: 'complex-domain'}`.
- `diagnostics: true` lists the applied rules in `steps`.
- `refine` is part of the `symbolicjs/core` install group.

## Assumptions

`assumptions` declares facts about the symbols. It takes MathJS relations as
strings or nodes (`'m > 0'`, `'x >= 1'`, `'a != 0'`, `'x < y'`, `'a == b'`,
chained `'0 < x < 1'`, joined with `and`), or solver conditions:

```ts
math.solveEquation('F =:= m*a', 'a', {assumptions: ['m > 0']});
// {kind: 'finite', solutions: [{value: F / m, conditions: []}]}  (no assumed)
math.solveEquation('x =:= y^2', 'y', {assumptions: ['y > 0']});
// only nthRoot(x, 2)
```

- Conditions proven under the assumptions are dropped, so nothing is `assumed` or
  `excluded` for a case the caller has ruled out.
- An assumption about the target filters candidates. A candidate that contradicts
  it is removed; a complete finite result left empty becomes `contradiction`; a
  partial result stays partial.
- On periodic families, a target assumption becomes a family condition on the
  integer parameter, and `materializeSolutions` drops members that violate it.
- Inconclusive candidates are re-verified under the assumptions.
- Assumptions are applied once, after dispatch: the dispatch trace does not depend
  on them, and their order does not matter.
- Contradictory assumptions throw `RangeError`. `=` (assignment), `or` and `not`
  throw `TypeError`. Only contradictions the assumption set detects are reported.
- In `solveEquationForAll`, an assumption on the current target filters its
  candidates; on the other targets it is a parameter fact.
- Assumptions are part of the question: a cache of results must include them in
  its key.

The options contract accepts `domain: 'real' | 'complex'`, a finite real
`interval`, `numericFallback`, `conditions: 'generic' | 'all'`, and `assumptions`. Intervals use closed endpoints by default;
endpoint inclusion may be controlled with `includeLower` and `includeUpper`.
An interval supplied with the complex domain returns the typed
`unsupported-domain` result.

## Parametric families

Parametric results contain exact MathJS expressions and explicit integer
parameters. `math.instantiateFamily(family, assignments)` substitutes safe integer
assignments and returns a MathJS node. `math.canonicalizeParametricFamilies()`
alpha-normalizes and deduplicates families without capturing symbols already used
by an equation.

`math.materializeSolutions(result, interval, scope?, options?)` converts families
that are affine in one integer parameter into sorted finite solutions over a finite
real interval. It derives integer bounds analytically, respects open endpoints and
solver budgets, and returns `complete-in-interval` scope metadata. Non-affine or
multi-parameter families return a typed unsupported result.

## Solving every member symbol

`math.solveEquationForAll(equation, options)` invokes the single-target solver
independently for each discovered symbol and returns an immutable
`ReadonlyMap<string, SolveResult>` in sorted symbol order. It does not solve a
simultaneous system.

The same options object is applied independently to every target. Solver state and
integer-family parameter allocation are not shared between targets, so a limit or
domain result for one member cannot suppress another member's result.

## Feature detection and result migration

Consumers can detect the extension without depending on an implementation class:

```ts
const hasSymbolicJS =
  typeof math.parseEquation === 'function' &&
  typeof math.solveEquation === 'function' &&
  typeof math.EqualityNode === 'function';
```

Code written against the initial finite-only shell should switch exhaustively on
`result.kind`. In particular, `parametric` carries infinite integer-parameter
families, `partial` may carry both finite `solutions` and parametric `families`, and
`limit` is distinct from mathematical `unsupported` or `contradiction`. Complex and
bounded numeric results expose `scope`; callers should inspect its `domain` and
`completeness` instead of inferring completeness from the presence of candidates.

The framework-neutral support matrix and stable diagnostic identifiers are listed
in the [conformance report](conformance.md).

## Diagnostics and limits

```ts
const result = math.solveEquation('x*x - 1 =:= 0', 'x', {
  diagnostics: true,
  limits: {
    inputNodes: 500,
    branches: 16,
    totalWork: 2000
  }
});

console.log(result.diagnostics?.steps);
```

Diagnostics are immutable and disabled by default. Limits cover input nodes,
symbolic and numeric polynomial degree, rewrite steps, traversal depth, branches,
candidates, brackets, parametric families, symbolic expression size, function
evaluations, interval subdivisions, numeric iterations, total work, and exact
polynomial work (`polynomialWork`, default 5,000,000 limb-weighted coefficient
operations per polynomial solve, charged only there and not to `totalWork`).
Three more limits govern only an optional refinement, the split of a high-degree
factor into irreducible factors (see *Exact factorization*): `factorPrimes`
(default 8, good primes tried per factor), `factorCombinations` (default 4,096
candidate subsets tested per exact-factorization stage) and `henselSteps`
(default 10,000 lifting steps per stage). Exhausting one never returns a `limit`:
see below.

## Exact factorization

A polynomial whose coefficients are all exact rationals is first made primitive
and square-free (Yun's decomposition), and every rational root is found exactly
by the rational root theorem, with its exact multiplicity. Each remaining
square-free factor is then routed by domain and degree:

- before routing, a remaining factor of degree five and above (real) or four and
  above (complex) is split into irreducible factors over the rationals (Hensel
  lifting and Zassenhaus recombination), each routed as below, so
  `(x^2-2)*(x^2-3)*(x^2-5) = 0` gives six exact roots and a complete result;
- real domain: a quadratic factor to the quadratic formula, with the
  discriminant's sign decided exactly; a cubic factor to the exact `one-real` or
  `three-real` construction, chosen by the exact sign of its discriminant; a
  quartic factor to an exact real-root count (zero is an exact `contradiction`),
  then the exact biquadratic or Ferrari construction when its resolvent has a
  positive rational root, and otherwise the numeric engine; degree five and above
  to the numeric engine;
- complex domain: a quadratic factor to exact `re ± im*i` roots; degree three and
  above to the numeric engine.

`limits.polynomialDegree` gates factors routed to the formulas, and
`limits.numericPolynomialDegree` gates factors routed to the numeric engine, so
`(x-1)^40 = 0` is solved exactly. Every candidate is verified against the
original equation, so denominator exclusions still apply. A result is complete
only when every root is accounted for exactly. A numeric root search is never
complete, in either domain: it returns `partial` with reason
`numeric-search-incomplete`, possibly with no solutions, and never
`contradiction`. Caller assumptions never promote such a result.

In a Number instance a decimal coefficient is read as the shortest decimal it
prints as (`0.1` is 1/10), so `0.1*x = 0.3` gives exactly `3`. The rational-root
search uses fixed bounds (trial division to 10^6, at most 100,000 candidates).
When a bound is reached the search is skipped, the previous degree dispatch
answers, and with `diagnostics: true` a step with outcome
`rational-root-search-skipped` records it. Exhausting `polynomialWork` returns
`limit` with `polynomial-work`, never a partly deflated answer.

The split is optional and never makes a result worse. It may use at most half of
the `polynomialWork` still unspent, charged only when it succeeds. When it is
stopped (`factorPrimes`, `factorCombinations`, `henselSteps` or the work
allowance), would need a formula degree above `polynomialDegree`, or fails an
independent check, the factor stays unsplit and takes the numeric route, so the
result keeps its `partial` reason `numeric-search-incomplete`. With
`diagnostics: true` a step `factorization-limit:<limit> (work N)` or
`factorization-invariant-failed` records it. Raising these limits, or
`polynomialWork`, can turn such a `partial` into a complete result. The split
roots consume `branches` and `candidates` like any exact route.

Every denominator of the target is decided exactly against each factor by a
polynomial gcd, so a root that is a hole is rejected exactly. When the caller's
`assumptions` constrain the target, cubic and quartic factors take the numeric
engine instead (`partial`, with a diagnostics step
`exact-route-declined-under-assumptions`), because assumptions are checked at an
irrational root by its floating-point sign. A quartic whose resolvent has no
rational root, such as `x^4 - x - 1`, stays numeric and `partial`. Factorization
into irreducible factors of degree two and above is planned; until then only
rational roots are split off.

## Polynomial algebra: `expand`, `factor`, `cancel`, `together`, `apart`

Install with `symbolicjs/algebra` (`algebraDependencies`, also part of `all`). The group
needs only the core install; it carries no solver. Every function accepts an expression
string or a MathJS node and returns the shared expression result:

```ts
import {all, create} from 'mathjs';
import {algebraDependencies, importDependencies} from 'symbolicjs/algebra';

const math = importDependencies(create(all), algebraDependencies);
math.cancel('(x^2-1)/(x-1)');   // value x + 1, assumed: x - 1 ≠ 0
math.factor('x^6-1');           // (x - 1) * (x + 1) * (x^2 - x + 1) * (x^2 + x + 1)
math.apart('1/(x^2*(x+1))');    // -1/x + 1/x^2 + 1/(x+1)
```

| Function | Result |
|---|---|
| `expand(e)` | polynomial input expanded (parameters allowed); rational input is `unsupported` (`not-polynomial`) |
| `factor(e, {variable?})` | lowest terms, then content × irreducible factors with multiplicities over ℚ, numerator and denominator separately |
| `cancel(e)`, `together(e)` | the single fraction in lowest terms (the same function on rational input), in one or several free symbols (exact multivariate gcd) |
| `apart(e, {variable?})` | polynomial part plus partial fractions over ℚ; irreducible quadratic and higher factors keep polynomial numerators |

`factor` and `apart` work in one variable (the only free symbol, or `variable` for `factor`);
`cancel` and `together` take any number of free symbols up to `maximumVariables` (they
ignore `variable` when there are several). All need exact rational coefficients. Two free symbols
give `unsupported` `multivariate-unsupported` for `factor` and `apart` (before any view is built), other coefficients such as `pi`,
`sqrt(2)` or a parameter give `non-rational-coefficients`, an expression that is not a rational
function gives `not-polynomial`, `domain: 'complex'` gives `complex-domain`. A result that fails
its independent exact check is `verification-failed`, never a wrong value.
With a single `pi`, `e` or `sqrt(n)` that survives, the refusal comes before the
coefficients are multiplied out, so it is quick and it takes precedence over a
`limit` that the multiplication would have met. Two different constants, or a
constant in a divisor, are still refused only afterwards.

`value` equals the input wherever every condition holds and the domain is never widened:
every original denominator, including inner ones, and the combined denominator are
conditions, and a cancelled factor is recorded as `nonzero`. With `conditions: 'generic'` (the
default) polynomial `nonzero` conditions are reported in `assumed`; with `'all'` they are in
`conditions`. `excluded` is never present. Proven `assumptions` remove their conditions. Free
symbols denote real scalars, as for `refine`. Decimal literals are read as the exact decimal
(`0.1` is 1/10); integers above 2^53 are emitted losslessly.

Limits (`limits: {...}`; each key exhausts as its own `limit` kind, and a bad value is a
`RangeError`):

| Key | Default | `limit` kind |
|---|---|---|
| `polynomialWork` | 5,000,000 | `polynomial-work` |
| `factorPrimes` | 8 | `factor-primes` |
| `factorCombinations` | 4,096 | `factor-combinations` |
| `henselSteps` | 10,000 | `hensel-steps` |
| `maximumNodes` | 100,000 | `algebra-nodes` |
| `maximumDepth` | 1,000 | `algebra-depth` |
| `maximumDegree` | 128 | `algebra-degree` |
| `maximumMonomials` | 10,000 | `algebra-monomials` |
| `maximumConvolutions` | 100,000 | `algebra-convolutions` |
| `maximumRebuildNodes` | 100,000 | `algebra-rebuild-nodes` |
| `maximumVariables` | 6 | `algebra-variables` (`cancel`, `together`) |

The multivariate gcd is exact (recursive primitive pseudo-remainder sequence), never a sampled or
modular guess; its intermediate growth is bounded by `polynomialWork`, and atoms such as `sqrt(2)` are
not generators (`non-rational-coefficients`), so `(x^2-2)/(x-sqrt(2))` is not cancelled.
`ALGEBRA_OPERATION_LIMIT_DEFAULTS` exports these defaults. `factor` and `apart` have no
fallback: a limit is returned, never a partial factorization.

## Exact matrix algebra

The algebra install adds `determinant`, `inverse`, `rref`, `rank` and `nullspace`.
They accept rectangular nested arrays, MathJS matrices, or an `ArrayNode`.
Entries can be numbers, exact configured numeric values, nodes or expression
strings. Arithmetic supports exact rationals and rational functions of real
parameters. Parsed number literals use their stored values. Use BigNumber or
a string expression over safe integers when a Number literal would round.

For example, `math.inverse([[1, 2], [3, 4]])` returns an `expression` whose
`ArrayNode` represents `[[-2, 1], [3/2, -1/2]]`. RREF returns an additional
`pivots` array of zero-based column indices. Nullspace returns basis vectors
as rows. Rank returns `kind: 'value'` with an integer value. The empty square
matrix has determinant one and rank zero.

Matrix results preserve the original denominator conditions. The generic rank
of `[[1, 0], [0, 'a']]` is two under `a ≠ 0`. An assumption of `a == 0`
specializes the original entries and gives rank one. In `conditions: 'all'`,
the generic result includes the applicable condition and a zero-case
`excluded` record. An unresolved pivot under residual assumptions gives
`partial` with a certified rank lower bound. An inverse requires the exact
determinant to be nonzero.

`MatrixOptions` accepts `assumptions`, `conditions`, `diagnostics` and
`limits` for rows, columns, variables, degree and work. Limits cover parsing,
elimination and verification. Invalid shapes throw, while unsupported entries,
a singular inverse and resource exhaustion return typed outcomes.

## Exact equation systems

Install `systemsDependencies` from `symbolicjs/systems` or use the full install.
`math.solveSystem(['x+y=:=3', 'x-y=:=1'], ['x', 'y'])` returns a verified finite
solution with `x = 2` and `y = 1`. Inputs are equation strings or `EqualityNode`
values and a nonempty list of distinct target names. The affine solver preserves
parameter-dependent divisor restrictions. Nonlinear and target-dependent cases
may use bounded triangular substitution.

A `parametric` result reports real free coordinates with fresh names.
An `identity` leaves all targets free under its conditions. A `contradiction`
applies on the stated parameter branch. For example, the pair `x+y=:=1` and
`x+y=:=a` is inconsistent under `a ≠ 1` and gives a family under `a == 1`.
The generic result exposes branch assumptions in `assumed`. All mode carries
the conditions and any skipped branches in `excluded`. A `partial` result
identifies an unresolved branch and retains any verified solutions with their
conditions. Exhausted work gives `limit`.

`SystemOptions` accepts the same exact matrix limits and conditions options.
The work meter covers coefficient extraction, elimination and substitution
into the original equations. Assumptions may reference parameters.


Triangular substitution covers nonlinear systems that simplify to successive
single-target equations. It explores the zero case of any coefficient used
for division. For example, `x*y=:=0` and `x+y=:=1` yield both `(0, 1)` and
`(1, 0)`. Exact rational univariate roots and supported exponential inverses
are replayed in every original equation. An unrepresentable real root leaves
a `partial` result. Nonlinear positive-dimensional remainders may be
`unsupported`. `limits.branches` and `limits.candidates` bound the search.

For two equations in two targets with exact rational coefficients, resultant
elimination can reduce a system with no affine target. It solves each possible
retained-coordinate fiber and rechecks both original equations, including their
divisor restrictions. A shared factor that yields a zero resultant is unsupported.
An infinite or unrepresentable fiber leaves the result partial.

### Constant-coefficient recurrences

`math.solveRecurrence('a(n+2)=:=a(n+1)+a(n)', 'a', 'n', {initial: {0: 0, 1: 1}})`
returns a verified Binet expression. The result's `index` records the integer
index and the first index covered. Without initial values, the result starts at
zero and includes fresh real coefficient parameters.

The solver accepts exact rational recurrence coefficients and forcing of the
form `P(n)*r^n` for a polynomial `P` and nonzero rational `r`. It certifies
rational nonzero characteristic roots with multiplicity, as well as a single
irreducible quadratic of order two. Complex quadratic pairs use exact real
trigonometric forms. Required transient or other unrepresented root forms
yield a typed `unsupported` result.

When provided, `initial` must contain exactly the recurrence order's worth of
consecutive integer keys. Negative and nonzero starting indices are supported.
The particular solution uses the original index and the homogeneous modes
shift to the first initial index. The result includes exact verification
of the applicable initial terms and recurrence coefficients.

## Calculus: differentiation

Install with `symbolicjs/calculus` (`calculusDependencies`, also part of `all`). The group needs only the core
install. MathJS's own `derivative` is untouched.

```ts
import {all, create} from 'mathjs';
import {calculusDependencies, importDependencies} from 'symbolicjs/calculus';

const math = importDependencies(create(all), calculusDependencies);
math.differentiate('1/x', 'x');       // -1 / x ^ 2, assumed: x ≠ 0
math.differentiate('sqrt(x)', 'x');   // 1 / (2 * sqrt(x)), conditions: x > 0
math.differentiate('f(g(x))', 'x');   // Derivative(f(g(x)), [1]) * Derivative(g(x), [1])
```

`differentiate(expression, variable | [variable], options?)` takes a string or node and returns the shared
expression result. `value` is the derivative at every real point where the expression is defined and every
condition holds; a point excluded only by a sufficient rule (for example `sqrt(x^4)` at 0) is left unresolved, not
claimed. Conditions come from the rules used, including the rules of arguments whose own partial is zero
(`sqrt(x)^0` still requires `x > 0`). With `conditions: 'generic'` (the default) `nonzero` and `zero` conditions are
reported in `assumed`; sign, `positive` and `defined` conditions stay in `conditions`. `excluded` is never present.
`options`: `assumptions`, `conditions`, `domain` (`'complex'` is `unsupported` `complex-domain`), `diagnostics`
(one step per rule family, then `refine`'s steps) and `limits`.

The variable must be a free symbol: constants such as `e`, `pi`, `i` and `tau` are a `TypeError`, as are an empty
array or non-string entries. A `variables` array of any length applies the derivatives in order (`['x', 'x', 'y']` is
`x`, then `x`, then `y`), each to the untidied value of the previous order, with one shared step budget; the result is
tidied once at the end and its conditions are those of every order (an earlier order's condition is never lost, so
`d²/dx² abs(x)` keeps `x ≠ 0`). Repeated single calls do not carry the first call's conditions; use an array.

**Higher orders and the openness guard.** A requirement of an earlier order that mentions a later variable must be
stable under perturbation of that variable. `nonnegative`/`nonpositive` conditions are strengthened to `positive`/
`negative` (so `y + x^(1/2)` with `['y', 'x']` returns `x > 0`, even under the assumption `x ≥ 0`); `positive`,
`negative`, `nonzero` and `defined` conditions pass only when the expression is certified differentiable in that
variable (the certificate's own requirements are added); anything else, or an expression with no derivative rule
(`x + 1/floor(y)` with `['x', 'y']`), is `unsupported` with reason `non-open-hypothesis`. Requirements on symbols that
are never differentiated later are unconstrained (`x^2*z^(1/2)` with `['x', 'x']` keeps `z ≥ 0`).

Reasons: `no-derivative-rule` (a resolved function without a derivative rule, such as `floor`, `mod`, `max`),
`unsupported-node` (matrices, relations, a malformed `Derivative`, or a user function with two or more arguments
depending on the variable), `non-open-hypothesis` (see above), `complex-domain`, `rule-hypothesis-disproven` (a requirement, or the original's
definedness, is disproven, so no formula is returned; `abs(x - x)`, `(-2)^x`) and `unrepresentable-requirement`.

| Limit key | Default | `limit` kind |
|---|---|---|
| `differentiateSteps` | 10,000 | `differentiate-steps` |
| `refineSteps` | 500 | a tidy limit keeps the untidied value (recorded in diagnostics) |

`DIFFERENTIATE_LIMIT_DEFAULTS` exports these defaults.

**Formal derivatives.** For an unregistered function `f` the result is `Derivative(f(u₁…uₖ), [s₁, …])`, a
`FunctionNode` whose second argument is the ordered slot sequence; `Derivative` is recognised by symbolicjs only and
is not evaluable. The arguments stay free, so substituting into it is sound, and slot order is kept (equal mixed
partials are not assumed). **Contract:** the value is the derivative *provided that partial of `f` exists* at the
point; this is not a `Condition`. It holds only when one argument depends on the variable, so `f(x, x)` is
`unsupported`. Each created node adds `defined(Derivative(...))`. For higher orders and for `implicitDerivative` the
contract is that every unregistered function has continuous partials of the needed order (C^k; C¹ for the implicit
derivative) near the point; the code still never assumes equal mixed partials, so `[1, 2]` and `[2, 1]` stay distinct
nodes.

**`implicitDerivative(equation, dependent, independent, options?)`** returns `-F_x/F_y` for `F = lhs - rhs`, taking
`dependent` as an independent symbol. The equation is an `EqualityNode`, a string with one `=:=`, or an expression
meaning `F = 0`; a relational node or an assignment is an error (`TypeError`, `SyntaxError`). It is the slope of the
level set of `F` through the point and equals `dy/dx` of the curve only where `F = 0` (the code does not check that a
point lies on the curve); it requires `F` continuously differentiable near the point and `F_y ≠ 0` (implicit function
theorem). **Every** condition, including `nonzero(F_y)`, stays in `conditions` in both modes and `assumed` is never
returned, because the curve has measure zero in the plane (`x^2 + y^2 =:= 0` and `(y - x)^2 =:= 0` have `F_y = 0` on
the whole curve). An `F` without the dependent variable is `rule-hypothesis-disproven`.

### Vector calculus

`gradient(f, variables)`, `hessian(f, variables)`, `jacobian(expressions, variables)`, `divergence(field, variables)`,
`curl(field, variables)` (exactly three variables, right-handed in their order) and `laplacian(f, variables)` are in the
same group. `variables` is required: an array of distinct free symbols (a single string is a one-element array).
A scalar is a string or node; a field or list is an array of strings or nodes, an `ArrayNode` (so one operation's result
can be the next one's input), a one-dimensional dense matrix of nodes, or a string such as `'[y, -x, 0]'`. Numbers must
be written as strings. Vector and matrix results are `ArrayNode`s (nested for matrices). Malformed input is a `TypeError`.

Every entry is its own ordered derivative chain (Hessian entry `(i, j)` differentiates by `variables[i]` then
`variables[j]` and is never copied from `(j, i)`; for an unregistered `f` the two mixed entries are the distinct nodes
`[i, j]` and `[j, i]`), all on one `differentiateSteps` budget; `refineSteps` applies per entry. The result's conditions
are the intersection of every entry's conditions (an entry may be valid on a larger set) projected once as for
`differentiate`; the union can be vacuous. The result is the first failing entry in your row-major order, so the reason
can depend on the order of `variables`. `gradient` and `jacobian` are arrays of partial derivatives and make no claim of
total differentiability; `divergence`, `curl` and `laplacian` are Cartesian in the given variables. A composed call
(`curl(gradient(f))`) answers a question about the intermediate expressions under the outer call's own conditions; use
`hessian` and `laplacian` for second-order claims about `f`. Permuting `variables` permutes entries; `curl` is a
pseudovector (an odd permutation flips its sign).

## Real sets: `RealSet`

`RealSet` (from `symbolicjs/core`) is an immutable union of disjoint intervals and isolated points with exact endpoints.
Build one with `RealSet.interval(lo, hi, {loClosed?, hiClosed?})` (closed at finite ends by default; an infinite end is
always open), `RealSet.point(x)`, `RealSet.from([{lo, hi, ...}])`, `RealSet.empty()`, `RealSet.all()` or
`RealSet.fromJSON(json)`.

```ts
const s = RealSet.interval(-Infinity, 2, {hiClosed: false}).union(RealSet.interval(3, 5));
s.toString();            // (-Infinity, 2) ∪ [3, 5]
s.contains('5/2');       // false
s.complement().toString(); // [2, 3) ∪ (5, Infinity)
```

An endpoint input is a JS number (read as the shortest decimal it prints as: `0.1` is 1/10, as in every symbolicjs
operation), a bigint, a decimal or fraction string (`'0.1'`, `'1/3'`, `'1e-3'`), a BigNumber or Fraction, an
`{numerator, denominator}` of bigints, or `±Infinity`. A malformed string or a value beyond the 4096-bit size bound is a
`RangeError`; an unsupported type or `NaN` is a `TypeError`; `lo > hi`, an empty piece or a closed infinite end is a
`RangeError`; `contains(±Infinity)` is a `RangeError`. Pieces that overlap or touch with at least one closed side are
merged, so `(1, 2) ∪ {2} ∪ (2, 3)` is `(1, 3)` while `(1, 2) ∪ (2, 3)` stays two pieces. Operations are set-theoretic with
no tolerance. `toJSON()` is `{kind: 'real-set', version: 1, pieces: [...]}` with endpoints
`{kind: 'infinity', sign}` or `{kind: 'rational', numerator, denominator}` as decimal strings; `fromJSON` validates
strictly (extra keys, a bad version or an unknown endpoint kind are a `TypeError`).

### Algebraic endpoints and budgets

With `symbolicjs/inequalities` installed, `algebraicRoot([-2, 0, 1], {index: 1})` is the endpoint `sqrt(2)`: coefficients are
ascending, `{index: k}` selects the k-th distinct real root and `{isolating: [lo, hi]}` a rational closed interval holding exactly
one root. The endpoint is canonical (a primitive irreducible polynomial of degree ≥ 2 with positive leading coefficient and the
0-based index of the root), so `x^2 - 2` and `(x - 5)(x^2 - 2)` give the same endpoint and equal sets; a rational root is returned
as a rational endpoint. It prints as `root(x^2 - 2, 1)≈1.414214` (the digits are **not certified**) and serialises as
`{kind: 'algebraic', coefficients: ['-2', '0', '1'], index: 1}`; revive with `RealSet.fromJSON(json, math)`.

Set operations and predicates compare endpoints within a work budget (`{maxWork}`, in E2 polynomial-work units; default 100,000
for comparisons, 5,000,000 for construction and revival). A comparison the budget cannot decide throws `RealSetComparisonError`
(`code: 'undecided-comparison'`, with the two endpoints and the work used); a construction or revival that runs out is an
`EndpointBudgetError` (`code: 'budget'`). Raise `maxWork` and retry. Equal values of different kinds that cannot be proven equal
stay undecided. `complement`, `isEmpty`, `toString` and `toJSON` never compare endpoints.

### Algebra limits for derivatives and domains

`limits` of `differentiate`, the implicit and vector calculus operations,
`domainOf` and `solveInequality` also take the algebra limits
(`maximumMonomials`, `maximumRebuildNodes` and the others). They bound the
views built for a condition or an obligation. A condition that was not decided
within them is listed under `conditions`; an obligation gives `limit`.
`domainOf` reads a polynomial in its variable alone, so with parameters
`maximumMonomials` does not bound it: give `maximumRebuildNodes` too.

### Real odd roots

On an instance whose `pow` returns the real root of a negative number, such as
a `predictable` one, `x^(p/q)` with an odd `q` is `sgn(x)^p * |x|^(p/q)` in
equations, domains, limits, series, integrals and rewrites. `solveEquation`
finds every real solution of such a power. An exponent that `pow` reads as
another root than it is written, such as `0.333333333333333`, gives
`unsupported` where an operation would state a domain, a set or no solution.
`nthRoot(f, n)` and `cbrt(f)` are solved on every instance.

### Domains: `domainOf`

`math.domainOf('sqrt(4 - x^2)', 'x')` is `{kind: 'set', target: 'x', value: [-2, 2], conditions: []}`. `value` is exactly the set of real
`x` at which the expression has a defined real finite value, under MathJS principal branches (so `x^(1/2)` is `[0, Infinity)`, on a `predictable` instance `x^(1/3)` is every real number, and `x/x` is
`(-Infinity, 0) ∪ (0, Infinity)`); it is not a statement about binary64 evaluation. The walk accepts constants, symbols, `+ - * /`, powers
with an exact rational exponent (or a positive constant base), and calls of functions whose registry entry has a `domain` rule; everything
else is declined with a reason, and a function you re-register without a `domain` rule is declined. Obligations on the target must be
polynomials with rational coefficients (rational and monotone-function obligations arrive with the inequality solver); obligations that do not
mention the target are returned as conditions (`log(y)*x` is the real line with `y > 0`, dropped when your `assumptions` prove it, and the
set is empty when they are disproven). `interval: RealSet` intersects the result, `limits: {work}` bounds everything in one budget
(`{kind: 'limit', limit: 'polynomial-work'}` when exhausted, never a partial set). An assumption that mentions the target is a `TypeError`.

### Transcendental constants

`transcendentalConstant('pi')`, `('e')`, `('exp', r)` and `('log', r)` (`r` read like any endpoint; `|r| ≤ 1024` for `exp`, `r > 0` for
`log`, both within 1024 bits) are `RealSet` endpoints whose order is decided by certified enclosures computed in exact integer interval
arithmetic with outward rounding. `exp(0)` and `log(1)` are the rationals 1 and 0. Equality is claimed only for an identical form
(`exp` and `log` are injective, and `pi` is never `log(s)` for rational `s`); against rational and algebraic endpoints the constants are
transcendental, so a comparison terminates by value but can throw `RealSetComparisonError` at the budget. Other closed forms (`atan(r)`,
`sqrt(r)*pi`, `q*log(r)`, sums) are not representable and give a `RangeError`. Printed digits (`pi≈3.141593`) are not certified.

### Real inequalities

`math.solveInequality('(x-1)/(x+2) <= 0', 'x')` gives the exact set `(-2, 1]`.
Install `inequalitiesDependencies` from `symbolicjs/inequalities` or use the full install.

The operation accepts MathJS nodes and strings for `< <= > >= == !=`, chains and nested `and`/`or`.
Each operand must be defined over the reals at a solution, including operands of a disjunction.
For example, `x < 0 or 1/x > 0` excludes zero. Integer powers with exponent zero equal one
throughout the base's original domain, so `(1/x)^0 == 1` also excludes zero.

`InequalityOptions` and `InequalityResult` use the domain options and set result described above.
Unresolved conjunctive parameter comparisons appear in `conditions`. When the answer depends on
unresolved parameter coefficients or disjunctive guards, the result is `unsupported` with
reason `parametric-endpoints`. Arithmetic uses the exact rational values of parsed literals.
The shared work budget covers the sign chart, exact membership verification and interval restriction.

Monotone isolation applies to supported comparisons with `exp`, `log`, `sqrt`, `atan`, `acos` and `abs`.
For example, `exp(x)>2` uses a certified `log(2)` endpoint, and `log(x-1)<=0` gives `(1, 2]`.
Monotonicity can also reduce two calls to the same function to a comparison of their arguments.
If the required endpoint lacks a certified representation, the result is `unsupported`.
The solver keeps the original domain through range clamping, inversion and sign splits.

## Critical points

Install `analysisDependencies` from `symbolicjs/analysis` or use the full install.
`math.criticalPoints('x^3 - 3*x', 'x')` finds a local maximum at −1 and a local minimum at 1.
The analysis group includes the isolated trigonometric solver for periodic stationary families.

A `points` result lists exact endpoints with their origins and classifications.
The origins are `stationary`, `derivative-unestablished` and `boundary`. A boundary
takes precedence when a point has multiple origins. Minima and maxima are strict
local extrema on the original real domain restricted by the optional `interval`.
A certified sign change and continuity establish the classification. A singleton
or locally constant side may yield `unknown`. Nondegenerate zero sets of the
established derivative appear in `stationaryIntervals`.

A `partial` result retains the same fields and reports `unresolvedStationarity`,
`classificationIncomplete` and any exact periodic `families`. Family support covers
bare default sine and cosine derivatives on the whole real line. A point whose
derivative was unestablished may still be a certified extremum, as with `abs(x)`
at zero. For endpoint serialization, wrap the endpoint in a singleton `RealSet`.

`AnalysisOptions` accepts the same assumptions, conditions, diagnostics and
interval as real inequalities. `limits.work` covers domain and sign evidence and
endpoint comparisons. `limits.differentiateSteps` and `limits.refineSteps`
control derivative construction and refinement.

## Monotonicity and convexity

The analysis install provides `math.monotonicity(expression, variable, options?)`
and `math.convexity(expression, variable, options?)`. Both accept `AnalysisOptions`
and return maximal nondegenerate intervals when the evidence is complete.
Monotonicity reports strict `increasing` and `decreasing` intervals. Convexity reports
non-strict `convex` and `concave` intervals, with affine pieces in both arrays.

Finite endpoints are closed when included in the original domain and continuity
justifies closure. For example, `x^2` is decreasing on `(-Infinity, 0]` and increasing
on `[0, Infinity)`. A pole stays open. Adjacent certified intervals can share a
closed endpoint without merging across an unestablished derivative.

The `intervals` result carries the applicable conditions. A `partial` result retains
certified intervals and an `unresolved` set where sign, bridging or closure remains
undecided. An `unsupported` result means the available domain or derivative
evidence cannot certify a chart. Exhausted work yields `limit`.

## Local series

`math.series('exp(x)', 'x', 0, 4)` returns the terms through degree three
and a remainder `O(|x|^4)`. Install `analysisDependencies` or use the full
install. `SeriesResult` reports the truncated expression, point, direction,
exact exponent pairs and applicable conditions. The exclusive absolute order
measures powers in the local coordinate.

A finite point can be a MathJS node, a number, or an expression string such as
`'pi/4'`. The default is a two-sided expansion, with `direction: 'left'` and
`'right'` for one-sided work. On the left the coordinate is `point - x`, so
odd-degree coefficient signs follow that choice. The regular models cover
arithmetic, roots, exp, log and supported trigonometric and hyperbolic calls.
A denominator must be nonzero at the center for a regular Taylor result.

A punctured expansion can also succeed at a hole or a pole. For example,
`series('1/sin(x)', 'x', 0, 4)` includes the leading `x^-1` term.
Use a one-sided direction for fractional or logarithmic branches, such as
`series('sqrt(x+x^2)', 'x', 0, 3, {direction: 'right'})`.
Logarithmic terms retain their `logPower`, including positive log powers at
the requested exponent cutoff. An expansion at a hole certifies the relevant
punctured neighborhood and leaves the input's original domain intact.

At `Infinity` use `t = 1/x`, and at `-Infinity` use `t = -1/x`. In both cases
the expansion approaches zero through positive `t`, and its remainder order
refers to that coordinate. The accessible direction is left at positive
infinity and right at negative infinity. The default uses the accessible side.
An explicit request for the other side gives `unsupported` with reason
`inaccessible-direction`.

An undecided branch gives `unsupported`. A work or order bound gives `limit`.

## Limits

`math.limit('sin(x)/x', 'x', 0)` gives a finite `value` of one.
Use `direction: 'left'` or `'right'` to select a side. The default `'two-sided'`
is relative to the original real domain, so `sqrt(x)` tends to zero at zero.
An isolated domain point supplies neither side. A two-sided disagreement
requires exact evidence from both sides.

A result can give a finite `value`, signed `infinite` limit, proved
`does-not-exist` reason, `unsupported` reason or exhausted work `limit`.
It reports the requested direction and applicable conditions. Rational
expressions support both infinite endpoints using their exact leading degrees.
At positive infinity the accessible direction is left, and at negative
infinity it is right. Reciprocal coordinates can certify limits such as
`sin(1/x)` at either end. The operation composes certified continuous functions
and determined sums, products and quotients of finite and signed infinite
limits. For example, `math.limit('(1+1/x)^x', 'x', Infinity)` gives `exp(1)`.
Products and quotients of supported polynomial-exponential, power and
logarithmic factors use exact growth comparison. For example,
`math.limit('x*exp(-x)', 'x', Infinity)` gives zero. A bounded periodic
factor times a vanishing multiplier can be squeezed. A proof of incompatible
subsequences gives `does-not-exist` with reason `oscillatory`, as for
`sin(1/x)` at zero.
Undecided domains and indeterminate forms without a separate proof give
`unsupported`.

## Singularities

`math.singularities('1/(x-1)^2', 'x')` returns a pole of order two at one.
The analysis entry reports exact real domain boundaries and classifies
isolated holes using one-sided limits. A pole requires agreeing signed
Laurent leading coefficients and a positive integer order. A proven blowup
without that stronger proof gives `infinite-discontinuity`. The real
`essential` classification indicates certified oscillation.

A `points` result accounts for the entire requested range under its declared
conditions. A `partial` result can include certified points and unclassified
locations when domain, breakpoint or classification evidence is incomplete.
`interval` filters the reported locations while side proofs use the original
domain. Periodic singularities with unrepresented families give `partial`.

## Integration

### Antiderivatives

`math.integrate('x^3', 'x')` gives `x^4/4` with symbolic verification.
Install `analysisDependencies` or use the full install. The operation
uses linearity, exact powers and supported registry tables, including
tables on affine arguments. Substitution can recognize a composite argument
and its derivative, as in `math.integrate('2*x*cos(x^2)', 'x')`.
Rational integration uses exact partial fractions and repeated-factor
reduction. Linear factors and decided quadratic branches have elementary
primitives. A required higher-degree irreducible factor gives `rootsum`.
Integration by parts covers supported polynomial products and cyclic
exponential–circular products. Circular powers use substitution or exact
reduction formulas.
The result gives the chosen method, conditions
and verification status. A symbolic proof compares the derivative with the
original integrand under the declared real-domain conditions.

For a symbolic exponent, the result for `x^n` requires `x > 0` and
`n + 1 ≠ 0`. The latter appears in `assumed` in generic mode. In
`conditions: 'all'` it stays visible alongside the excluded `n = -1` case.
The literal `x^-1` gives `log(abs(x))` on `x ≠ 0`. Each connected
component may have its own integration constant. A failed derivative proof
can give an inconclusive candidate. A counterexample rejects the candidate.

### Definite integrals

`math.definiteIntegral('x^2', 'x', 0, 1)` gives the exact value `1/3`.
Finite bounds can be exact rationals, the certified constant `pi`, or free
real symbols whose order follows from assumptions. Symbolic bounds require
a proof valid throughout the real line. Reversing bounds reverses the sign.

The proper path checks the integrand's original real domain and continuity,
then checks a verified antiderivative and its domain on the full interval.
The exact result reports method `fundamental-theorem` and the applicable
parameter conditions. A positive-width original-domain gap gives
`unsupported` with reason `outside-domain`.

Finite improper integrals split at certified holes and derivative chart
boundaries. One-sided primitive limits prove convergence on each piece.
For example, the integral of `1/sqrt(abs(x))` from −1 to 1 is 4. The ordinary
integral of `1/x` across zero gives `divergent` with reason `infinite` and no
global sign. A proved oscillatory primitive endpoint gives reason
`oscillation`.

Infinite endpoints use the same independent inward limit proofs.
`math.definiteIntegral('exp(-a*x)', 'x', 0, Infinity)` returns `1/a`
under the explicit condition `a > 0`. In all mode the result also records
the excluded range `a <= 0`. A supplied nonpositive `a` gives proven
divergence.

For an integrand of the form `k/(a+b*cos(x))` with exact rational
coefficients and `a > abs(b)`, finite bounds may also be exact rational
multiples of `pi`. The definite integral accounts for all half-angle chart
jumps between the bounds.

### Quadrature

`math.quadrature('exp(-x^2)', 'x', 0, 1)` gives a binary64 estimate using
adaptive Gauss–Kronrod G7–K15. Specify `absoluteTolerance` and
`relativeTolerance`, both defaulting to `1e-10`. The `approximate` result
reports its value, heuristic `errorEstimate`, requested `tolerance`,
`evaluations`, `subdivisions` and `converged` flag. The default evaluation
and subdivision limits are 5,000 and 2,048. A complete estimate returned at
budget exhaustion has `converged: false`. An exhausted budget before all
initial pieces have estimates gives `limit`.

Quadrature requires a proved real domain and independently established
convergence on every improper piece. Use supplied exact parameter bindings
when the integrand depends on a parameter. Unsupported domains, divergent
ordinary integrals and nonfinite sample evaluations give typed reasons.
`definiteIntegral` uses the same approximate result when
`numericFallback: true` is set and the exact strategy is unsupported.

## Bounded numeric fallback

General real-valued expressions can opt into a bounded search by supplying both
`numericFallback: true` and a finite real `interval`. The adaptive search partitions
invalid domains, refines sign-changing brackets, probes local residual minima for
even-multiplicity roots, and verifies every candidate against the original
equation. It returns `partial` with a `scope.completeness` value of `partial`; it
does not claim that a generic interval search found every root. Omitting the
interval returns `interval-required` without beginning a search.

## Complex polynomial roots

```ts
const result = math.solveEquation('x^4 + 1 =:= 0', 'x', {
  domain: 'complex'
});
```

Complex solving is opt-in and currently applies only to finite polynomial root
sets. Rational roots and quadratic factors of exactly rational polynomials are
exact and complete (see *Exact factorization*). Other numeric real-coefficient
polynomials and factors, through `limits.numericPolynomialDegree`, use the
simultaneous root engine, which returns approximations with multiplicity. Such a
result is `partial` with reason `numeric-search-incomplete` and
`scope: {domain: 'complex', completeness: 'partial'}`: the engine always yields
as many approximations as the degree, so their count proves nothing. Results use
configured MathJS complex values and canonical real-then-imaginary ordering.

Symbolic-coefficient quadratics return both exact formula branches with a
nonzero leading-coefficient condition and partial scope, since coefficient
degenerations are not expanded into separate cases. Sign and range predicates
are real-domain concepts and are not attached in complex mode. Complex
transcendental families and interval searches return `unsupported-domain`.

## Initial supported families

- Single-occurrence arithmetic isolation.
- Integer powers and reciprocal-integer roots in the real domain.
- Square root, exponential, logarithm, and absolute value isolation.
- Rational normalization with denominator exclusions.
- Symbolic affine and quadratic equations.
- Exact rational roots with multiplicity for exactly rational polynomials of any
  degree (see *Exact factorization*).
- Numeric-coefficient cubics with real roots (approximate, `partial`).
- Conditional exact real roots for target-free symbolic-coefficient cubics,
  including repeated-root and three-real-root discriminant branches.
- Approximate numeric real roots (`partial`) and conditional exact symbolic real roots for
  quartics, with compact biquadratic reduction before Ferrari construction.
- Approximate real roots (`partial`) of numeric-coefficient polynomials above degree four via a
  bounded simultaneous complex-root iteration. The default numeric degree limit is
  32; callers may raise `limits.numericPolynomialDegree` and `limits.candidates`
  for tested workloads through degree 100.
- Finite complex roots of numeric real-coefficient polynomials, exact and complete
  for rational and quadratic factors and otherwise approximate and `partial`, including
  multiplicity, when `domain: 'complex'` is explicit; symbolic quadratics expose
  conditional exact formula branches.
- Complete real parametric families for isolated `sin`, `cos`, `tan`, `sec`,
  `csc`, and `cot` with affine inner arguments.
- Principal-range inversion of `asin`, `acos`, and `atan`.
- Conservative compound-trig reductions for Pythagorean pairs,
  `sin(u)*cos(u)`, polynomials in one trig atom, and same-argument
  `A*sin(u)+B*cos(u)=C` equations.

Mixed-frequency trigonometric identities, simultaneous systems, inequalities,
matrices, units, complex transcendental families, and general symbolic complex
branch analysis above degree two are unsupported.

## Experimental: `math.symbolic`

`importsymbolicjs` also attaches an instance-local symbolic service as
`math.symbolic`. It is the shared layer that the solvers are being migrated onto
(see `docs/architecture-migration/`). **Its API is experimental and may change in
any 0.x release.** Use the solving APIs above for stable behavior.

The service never mutates the input nodes, and its results are deterministic and
bounded by operation limits:

- `ask(predicate, options?)` and `require(predicate, options?)` return three-valued
  judgments (`proven`, `disproven`, `unknown`) under assumptions and domains built
  with `math.symbolic.predicates` and `math.symbolic.assumptions(...)`.
- `definedness(node, options?)` reports domain obligations.
- `canonicalize(node, options?)` applies a bounded, assumption-aware canonical
  profile.
- `match(node, pattern, options?)` runs typed structural and semantic matching with
  patterns built from the exported `pattern` combinators.
- `rewriteExpression(node, strategy, options?)` runs bounded rewrite strategies
  built from `rewriteRule` and `strategy` and the exported rule packs. It returns
  the result, any preserved requirements, and an optional trace.
- `equivalent(left, right, options?)` performs conservative staged equivalence.
  `proven` comes only from symbolic proof; numeric sampling can only produce
  `disproven`.
- `verifySubstitution(lhs, rhs, target, candidate, options?)` verifies a candidate
  substitution. Sampled agreement is reported as inconclusive, never as proof.

`with(options)` returns a context with different defaults, such as assumptions,
domain, limits, mode, or diagnostics.

More details of the experimental service:

- **Equivalence stages.** `equivalent()` tries these in order: structural
  identity; a normalized polynomial (or rational) difference over atoms, in which
  function calls, constants such as `pi`, and non-integer powers become independent
  indeterminates; canonical identity; polynomial coefficients; the rational cross
  product; and any caller-supplied `certificates` (trusted proofs, reported as
  `construction-certificate` evidence). With `diagnostics: true`, the result lists
  each stage tried and its outcome in `trace`. Coefficient and constant decisions
  use exact rational arithmetic: literals are exact decimals, so `0.1 + 0.2 = 0.3`
  is proven and `x + 1e-17 = x` is not.
- **Substitution verification.** `verifySubstitution()` accepts caller
  `requirements`. Proven ones are dropped, a disproven or inconsistent set rejects
  the candidate, and samples that violate a requirement are skipped. It also
  accepts a `definedness` policy (`full` or `legacy-solver`).
- **Rewrite rules** may declare a `condition` (the rule declines when it is
  false) and a `requirements` builder for the obligations the transformation
  introduces. `math.symbolic.rewrite.search(node, operation, {rules, terminal})`
  enumerates every branch of a bounded rule search. Unlike the strategy
  combinators, which keep one best candidate, it returns all terminal states.
- **The function registry** (`math.symbolic.registry`) describes function
  semantics per instance, including circular-function facts.
