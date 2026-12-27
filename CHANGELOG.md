# Changelog

## Unreleased

## 0.15.1 - 2026-12-26

- `integrate`, `definiteIntegral`, `quadrature` and `series` answer for `nthRoot(x, n)`
  as for `x^(1/n)`, for an odd integer `n` other than 1 and -1, on an instance
  whose `pow` takes the real root of a negative base (`predictable`). They ended
  `unsupported` for the root written this way, and `series` for `n = 5` at a
  negative point ([Wu-Li/spoke#1362](https://github.com/Wu-Li/spoke/issues/1362)).

## 0.15.0 - 2026-12-25

- `differentiate`, `domainOf`, `solveInequality` and the implicit and vector
  calculus operations accept the algebra limits in `limits`.
- On a `predictable` instance an odd root of a negative number is real in every
  operation. `x^(1/3) =:= -2` had no solution and now gives -8;
  `(x^(1/3))^2 =:= 4` gives -8 and 8; the domain of `x^(1/3)` is every real
  number. `nthRoot` and `cbrt` equations are solved on every instance. The
  budgets of `inequalities`, `analysis`, `algebra`, `solver base`,
  `base + isolation`, `base + numeric`, `systems`, `calculus` and `all` grew by 1 to 5 KB.
- `expand`, `factor`, `cancel`, `together` and `apart` refuse a polynomial with an
  irrational coefficient in `pi`, `e` or `sqrt(n)` before multiplying it out.
  `(x+pi)^16` took about 4 seconds to reach `non-rational-coefficients`. Some
  calls that ended in a `limit` now end `unsupported`, and a value that rounding
  produced, such as `x` for `(pi - 3141592653589793/10^15)*x + x`, is refused.
  The screen adds 3.5 KB to every bundle that installs the algebra operations;
  the budgets of `inequalities`, `analysis`, `systems`, `algebra` and `all` grew by 3 to 4 KB.

## 0.14.2 - 2026-12-24

- Sums and products of many terms are built and canonicalized once instead of
  prefix by prefix, so large expansions such as `(x+1)^64` take about 1.5
  seconds instead of twenty. The walk adds 4.0 KB to every bundle that installs
  `core`; the budgets of `inequalities`, `systems`, `algebra`, `calculus`,
  `base + polynomial`, `base + compound-trigonometric` and `all` grew by 4 KB.

## 0.14.1 - 2026-11-30

- Native MathJS help covers all 49 installed SymbolicJS operations and services, with runnable examples and related functions.
- The packaged function reference covers the JavaScript exports and public service methods.

## 0.14.0 - 2026-11-30

- `domainOf` preserves exact integer exponent arithmetic in polynomial guards and declines guards with unrepresented fractional powers.

- `quadrature` and opt-in definite fallback provide adaptive G7–K15 estimates with heuristic errors and complete-piece coverage.

- Definite integrals of supported rational cosine expressions account for every half-angle primitive jump.

- Infinite integrals use certified tail limits and disclose the strict decay condition for parameter-dependent exponentials.

- Finite improper integrals split at certified exceptional points and prove convergence or divergence from independent inward limits.

- `definiteIntegral` checks proper real domains and uses verified antiderivatives for exact definite values.

- Antiderivatives support tabular and cyclic integration by parts and exact circular-power reductions.

- Rational antiderivatives use exact partial fractions and repeated-factor reduction, with decided real quadratic branches.

- Antiderivatives support verified derivative-divides substitution, preserving the original integrand domain.

- `integrate` in `symbolicjs/analysis` returns symbolic antiderivatives with real-domain conditions and derivative verification.

## 0.13.0 - 2026-11-30

- Series at either infinite endpoint use a positive reciprocal coordinate and retain original tail conditions.

- `singularities` classifies certified real domain boundaries, removable holes, jumps, poles, infinite discontinuities and oscillation.

- Limits certify exponential, power and logarithmic growth, squeeze bounded sinusoidal factors, and report proved oscillation.

- Limits support certified extended-real arithmetic, continuity and reciprocal end coordinates. Positive-base variable powers
  can use the exact exponential-logarithm identity, as in `(1+1/x)^x` at positive infinity.

- `limit` in `symbolicjs/analysis` certifies finite one-sided and domain-relative two-sided limits, together with exact rational
  end limits at positive and negative infinity.

- Local series now support certified Laurent, one-sided Puiseux and finite logarithmic terms, with exact ramification and original
  punctured-domain conditions.

- `series` in `symbolicjs/analysis` returns exact regular Taylor expansions with local-domain conditions, ordered coefficients
  and a certified remainder order. Supported function meanings are declared in the registry.

## 0.12.0 - 2026-11-30

- `solveRecurrence` handles exact linear constant-coefficient recurrences, including rational repeated roots, real and complex
  quadratic pairs, and polynomial-exponential forcing with resonance.

- Two-variable rational systems can use exact Sylvester resultants when triangular substitution is inconclusive. Each
  specialized fiber retains the original domain and is verified before any pair is returned.

- `solveSystem` also uses exact triangular substitution for supported nonlinear systems, exploring coefficient-zero cases
  and verifying rational or supported elementary solutions in the original equations.

- `solveSystem` in `symbolicjs/systems` solves exact affine systems and verifies finite solutions and continuous families against the
  original equations. Conditional contradictions and unresolved parameter branches remain explicit.

- Exact `determinant`, `inverse`, `rref`, `rank` and `nullspace` in `symbolicjs/algebra` support rational matrices and rational functions
  of parameters. Results retain denominator restrictions and disclose conditional pivot branches.

## 0.11.0 - 2026-11-30

- `monotonicity` and `convexity` in `symbolicjs/analysis` derive certified intervals from first and second derivative signs and report
  unresolved regions. Exact domain restrictions preserve poles, and a certified isolated zero can bridge adjacent same-sign intervals.

- `criticalPoints` in `symbolicjs/analysis` classifies exact stationary points and included domain boundaries, retains stationary
  intervals, and reports unresolved regions and supported periodic families.

- `solveInequality` in `symbolicjs/inequalities` solves real polynomial and rational comparisons, chains and Boolean combinations.
  Exact sign charts preserve the original domain, including cancelled denominator holes.
- Inequality solving also supports monotone inverses, range clamping, absolute-value and sign splits where the preimages have exact
  endpoints. Comparisons such as `exp(x) > 2` return a certified transcendental endpoint.

- `RealSet` (in `symbolicjs/core` and the main entry): an immutable union of disjoint intervals and points with exact
  rational and infinite endpoints, a single normal form (so `equals` and `toJSON` are functions of the denoted set),
  `union`, `intersect`, `difference`, `complement`, `equals`, `isSubsetOf`, `isEmpty`, `contains`, `toString`, `toTex`,
  `toJSON` and `RealSet.fromJSON`. Endpoint inputs read a JS number as the shortest decimal it prints as (`0.1` is 1/10),
  as everywhere else in symbolicjs. The exported `RealSetEndpoint` type is an open union: its `kind` will gain members
  (algebraic and certified endpoints), which can break exhaustive switches. `ExactRational` is now a public type.

- `symbolicjs/inequalities` (`inequalitiesDependencies`, also in `all`; needs the algebra install) adds exact algebraic
  `RealSet` endpoints: `algebraicRoot(coefficients, {index} | {isolating: [lo, hi]}, {maxWork?})` returns the canonical
  endpoint (a primitive irreducible integer polynomial and a root index, so equal roots from different descriptions are
  one endpoint) or a rational when the root is rational. `RealSet.fromJSON(json, math)` revives non-core kinds through
  `math.realSetEndpoints`. A comparison the work budget cannot decide throws `RealSetComparisonError` (a `RangeError` with
  `code: 'undecided-comparison'`) from the public methods, which take an optional `{maxWork}`; `EndpointBudgetError` is a
  construction or revival that ran out of budget. `RealSetEndpoint` stays an open union.

- `transcendentalConstant('pi' | 'e' | 'exp' | 'log', argument?, {maxWork?})` (in `symbolicjs/inequalities`) adds certified endpoints for
  `pi`, `exp(r)` (`|r| <= 1024`) and `log(r)` for rational `r`: exact BigInt interval arithmetic with outward rounding (no floating
  point), compared by certified enclosures and equal only for an identical canonical form. `exp(0)` and `log(1)` are rationals. The
  endpoint construction error is `EndpointBudgetError`. `RealSet.fromJSON` now charges every revived endpoint to the call's single
  `maxWork`.

- `domainOf(expression, variable, options?)` (in `symbolicjs/inequalities`) returns the exact `RealSet` of real `x` where the expression has
  a defined real finite value (principal branches), or declines with a reason: `unsupported-function` (a function without a registry `domain`
  rule, a non-polynomial obligation, a non-constant exponent), `trigonometric` (`tan` and friends), `parametric-endpoints`, `unsupported-node`
  (conditionals, relations, arrays, `i`, `Infinity`, ...), `complex-domain`. Function meaning is a new registry facet,
  `FunctionSemantics.domain`; an instance that overrides an entry without it is declined. Obligations on the target form one sign chart on one
  work budget (`limits: {work}`, default 5,000,000); parameter obligations are conditions (`log(y)*x` is the real line with `y > 0`); `interval`
  intersects the result. New `SetResult` union (`set`, `partial`, `unsupported`, `limit`). Differs from `definedness` where that reads exponents in
  binary64 or treats `acosh`, `atanh`, `asec`, `log1p` as opaque; the differences are pinned by tests. `coth`, `csch`, `sech` and `log2` are
  now registered domain-only entries.

## 0.10.0 - 2026-11-29

- New install group `symbolicjs/calculus` (`calculusDependencies`, also in `all`) with a first-order
  `differentiate(expression, variable | [variable], options?)`. It returns the shared expression result:
  the derivative at every real point where the expression is defined and every condition holds (poles, domain
  edges, `abs`, `sqrt`, `log`, general powers), tidied by `refine`; generic `nonzero` conditions go to
  `assumed` and `excluded` is never present. A user-defined function becomes the formal, slot-indexed
  `Derivative(f(u), [slot])` node (chain rule; only one argument may depend on the variable, otherwise
  `unsupported-node`), a derivative conditional on that partial existing. `ExpressionLimitKind` gains
  `differentiate-steps`, which can break exhaustive switches over it. See `docs/api.md`, *Calculus: differentiation*.

- `differentiate` accepts a `variables` array of any length ≥ 1 (ordered, mixed and higher-order derivatives of
  the untidied value of the previous order, one shared step budget), and the calculus group gains
  `implicitDerivative(equation, dependent, independent, options?)` (`-F_x/F_y`, every condition in
  `conditions` in both modes). An earlier order's requirement that mentions a later variable must be stable under
  perturbation of it: `nonnegative`/`nonpositive` are strengthened to `positive`/`negative`, and an expression that
  cannot be certified as differentiable is `unsupported` with the new reason `non-open-hypothesis`
  (`DifferentiateReason` gained it, which can break exhaustive switches).

- Vector calculus in `symbolicjs/calculus`: `gradient`, `hessian`, `jacobian`, `divergence`, `curl` and `laplacian`
  (each takes explicit `variables`). Every entry is its own ordered derivative chain on one shared step budget; the
  result's conditions are the union of every entry's, projected once; vector and matrix results are MathJS `ArrayNode`s
  (nested for matrices). Hessian entry `(i, j)` differentiates by `xi` and then `xj` and is never mirrored. A malformed
  field, list of variables or curl dimension is a `TypeError`. See `docs/api.md`.

## 0.9.0 - 2026-11-29

- New install group `symbolicjs/algebra` (`algebraDependencies`, also in `all`) with
  `expand`, `factor`, `cancel`, `together` and `apart` over exact rationals. Results are
  the shared expression result; the domain is never widened (every original denominator
  and every cancelled factor is a condition, in `assumed` under `conditions: 'generic'`);
  every result is verified by an exact identity before it is returned. New
  `ExpressionLimitKind` members: `factor-primes`, `factor-combinations`, `hensel-steps`
  and one `algebra-*` kind per algebra budget. See `docs/api.md`, *Polynomial algebra*.
  `cancel` and `together` accept several free symbols through an exact multivariate gcd (new
  `maximumVariables` limit, kind `algebra-variables`); `factor` and `apart` stay univariate. Bundle: the `algebra` group is
  153,732 bytes minified (budget 157,000) and `all` grew from 267,386 to 285,581 (budget 289,000).

- Exactly rational polynomials whose remaining factor (after rational roots) has
  degree five or more (real) or four or more (complex) are split into irreducible
  factors over the rationals (Hensel lifting with Zassenhaus recombination, E2.4)
  before routing, so products such as `(x^2-2)*(x^2-3)*(x^2-5) = 0` are solved
  exactly and completely instead of numerically. Irreducible factors, and the
  results of inputs the split cannot finish, are unchanged. Visible effects: real
  `x^12 - 1 = 0` is now `finite` (it was `partial`), complex `x^12 - 1 = 0` has
  eight exact roots, and a product the numeric degree limit refused can now be
  solved. New `limits.factorPrimes` (8), `limits.factorCombinations` (4,096) and
  `limits.henselSteps` (10,000) bound the optional split; exhausting one leaves
  the factor numeric and is recorded as a diagnostics step, never a `limit`.
  The split may use at most half of the unspent `polynomialWork`. A `branches` or
  `candidates` limit can now be reported for inputs that previously went numeric.
  Bundle budgets grew by the measured 13.0 KB (base + polynomial 218,948 to
  231,915 bytes; compound-trigonometric 238,729 to 251,708; all 254,403 to
  267,386).

- Numeric real roots of exactly rational factors can carry an `enclosure`, a
  certified rational interval with exactly one real root of the factor and the
  displayed value inside. The new `RootEnclosure` type is exported. Values,
  `exact`, statuses and completeness are unchanged.
- Exactly rational polynomials are now made square-free (Yun's decomposition) and
  every rational root is found exactly, with its exact multiplicity, before the
  degree dispatch. `(x-1)^40 = 0` and `x^5 - x = 0` are solved exactly, and rational
  roots that used to come back approximate (`x^3 - x` gave `7.07e-17` for 0) are
  exact. Remaining square-free factors are routed by domain and degree (see
  `docs/api.md`, *Exact factorization*). New `limits.polynomialWork` (default
  5,000,000) bounds the exact work; exhaustion is a `polynomial-work` limit.
- A numeric root search is never reported as complete. Numeric polynomial, cubic
  and quartic results are `partial` with reason `numeric-search-incomplete`, in
  both domains, and a numeric search that finds no root returns `partial` with no
  solutions instead of `contradiction`. Complex results are no longer declared
  complete by counting approximations.
  - Visible effects: `x^5 - x - 1 = 0`, real quartics whose resolvent has no
    rational root (such as `x^4 - x - 1 = 0`), and numeric-coefficient results such
    as `sqrt(2)*x^3 - 3*x + 1 = 0` move from `finite` or `contradiction` to
    `partial`.
- Real cubic and quartic factors with rational coefficients are solved exactly,
  with every branch decided in exact arithmetic: `x^3 - 3*x + 1 = 0` gives three
  exact `three-real` roots, `x^3 + x + 1 = 0` its exact Cardano root, real
  `x^4 + 1 = 0` and `x^4 + x + 1 = 0` an exact `contradiction` (an exact real-root
  count, confirmed by a Sturm count), `x^4 - 4*x^2 + 2 = 0` four exact nested
  radicals, and Ferrari quartics with a rational resolvent root their exact real
  roots. Cubics with roots closer than double precision are separated exactly.
  These routes are declined in favour of the numeric engine when caller
  assumptions constrain the target. Dispatch traces for these inputs change from
  `numeric-cubic` to `rational-polynomial`.
- The real quadratic discriminant's sign is decided exactly in bigint arithmetic
  whenever the coefficients are exact rationals, so a rounded float can no longer
  turn two roots into a false `contradiction`.
- Complex quadratic factors with rational coefficients give exact roots such as
  `-i, i` and `-1/2 ± 1/2 i`, complete.
- Fixes: complex `(x^3 - 6x^2 + 11x - 6)/(x - 1) = 0` no longer returns the
  excluded root 1; repeated roots report their true multiplicity (real
  `x^2 + 2x + 1` reports 2); close roots are no longer merged by tolerance when
  they are rational. Exact radical presentation keeps integers above 2^53 exact
  in a Number instance. An incomplete trigonometric auxiliary polynomial no longer
  turns into `contradiction` when its roots lift to nothing.
- New public types: the `factorization` member of
  `PolynomialConstructionCertificate` (`FactorizationCertificate`), the
  `polynomial-work` `LimitKind`, and `SolverLimits.polynomialWork`. Code that reads
  `solution.certificate.branch` must now narrow on `kind` first.

## 0.8.0 - 2026-11-29

- Solver results present exact numeric radicals and logarithms in reduced form,
  before verification and deduplication, at every candidate-producing site:
  `x^2 = 12` gives `±2*sqrt(3)`, `sqrt(8/9)` becomes `2*sqrt(2)/3`, `1/sqrt(2)`
  becomes `sqrt(2)/2`, `log(8)/log(2)` and `log(8, 2)` become `3`, and exact
  constant subtrees fold (`(5 - sqrt(1))/2` → `2`, `4/2` → `2`). Values are
  unchanged; only exact, nonnegative rational radicands within a size bound are
  touched, and cubic and quartic construction certificates are untouched.
  `refine` applies the same normalization.
  - Visible effects: printed solution values change; some conditions on numeric
    constants become proven and disappear.
- New `math.refine(expression, options?)` simplifies under assumptions in the
  real domain, for example `sqrt(x^2)` → `abs(x)` (or `x` under `x >= 0`),
  `exp(log(u))` → `u` with `u > 0`, and `(x^(1/2))^2` → `x` with `x >= 0`.
  Rewrites never widen or narrow the domain. It returns the new shared
  `ExpressionResult` type and is part of the `symbolicjs/core` group. See
  `docs/api.md`, *refine*.
- Fix `math.symbolic.verifySubstitution` counting samples outside the caller's
  assumptions as counterexamples: with `x > 0` assumed, `y = abs(x)` at `y = x` was
  rejected by the sample `x = -3`. Samples must now satisfy the assumptions, and
  the real-algebraic proof retry also runs under assumptions.
- New `SolveOptions.assumptions`: relation strings or nodes (`'m > 0'`,
  `'0 < x < 1'`, joined with `and`) or solver conditions.
  - `F = m*a` under `m > 0` is complete with nothing assumed.
  - `x = y^2` under `y > 0` gives only `nthRoot(x, 2)`.
  - Periodic families get a condition on their integer parameter, which
    `materializeSolutions` enforces.
  - Contradictory assumptions throw `RangeError`; `=`, `or` and `not` throw
    `TypeError`.
  - New exported type `SolveAssumption`. See `docs/api.md`, *Assumptions*.
- `materializeSolutions` drops family members whose instantiated conditions are
  disproven.
- The function registry records experimental behaviour facets for later
  operations: strict monotonicity on the domain of definition, the real range
  (infimum and supremum, and whether each is attained) and continuity
  (`on-domain` or `piecewise`). `floor`, `ceil`, `round`, `fix` and `mod` are
  registered as piecewise-continuous opaque functions. No solver result depends on
  these facets yet.
- Bundle budgets were re-baselined after Epic 1's growth of `core`; see
  `docs/testing.md`.
- Function signs come from registry sign facets (experimental
  `FunctionSemantics.sign`). They cover `exp`, `abs`, `sqrt`, `nthRoot`, the
  one-argument `log`, `log10`, `log2`, `atan`, `asin`, `acos`, `sinh`, `cosh`,
  `tanh`, `cbrt`, `square`, `cube` and `sign`, and each states its requirement (a
  real argument, a nonnegative radicand, a positive logarithm argument, an
  inverse-sine argument in [-1, 1]). For example, `-sqrt(x) < 0` under `x > 0`,
  `log(x) > 0` under `x > 1`, and `x*exp(-x) > 0` under `x > 0` are proven.
  Symbol signs are also derived from assumed bounds such as `x > 1`, stored as
  `positive(x - 1)`.
- The experimental predicate engine no longer proves properties of closed
  compound expressions from rounded evaluation. `sin(1) > 0` and `sin(pi) = 0` are
  now undecided rather than proven or disproven from a float, and `exp(-1000) > 0`
  is proven structurally. Literals and caller-bound values are judged in their
  own representation: BigNumber and Fraction signs, finiteness and parity no
  longer go through a lossy `toNumber`. Standard named constants (`pi`, `e`,
  `phi`, `SQRT2`, …) have only their justified facts. Imported functions are no
  longer called to decide a property.
  - Visible effect: some solution conditions on numeric constants, such as
    `nonzero(exp(2))` for `log(x) = 2`, are now reported instead of being
    silently discharged by a float.
- The experimental predicate engine infers signs compositionally in the real
  domain: `positive(F/m)` under `F > 0` and `m > 0`, `nonnegative(a^2)`,
  `positive(1 + a^2)` and `negative(x*y)` under `x > 0` and `y < 0` are proven.
  Exact constant subtrees are decided exactly, never from floating-point values.
  Free symbols are real in a real-domain operation; namespace names and scope
  bindings are judged by value.
  - Visible effects: `(1 + a^2)*x = b` is complete in every mode, and conditions
    such as `nonnegative(a^2)` on quadratic roots are no longer reported.
  - In the `real-algebraic` canonicalization profile, strict mode now rewrites
    `sqrt(x^2)` to `abs(x)` for a free `x`.
- `importDependencies` (and `importsymbolicjs`) now throw a `TypeError` when the
  MathJS instance already defines a function of the same name that symbolicjs did
  not create, instead of silently keeping the foreign function. Functions created
  by symbolicjs, including through a plain `math.import`, are still skipped.

## 0.7.0 - 2026-11-28

Generic solutions (breaking; see `docs/upgrading-to-0.7.md`):

- Solvers return the generic solution set by default, like Mathematica's `Solve`.
  `F = m*a` solved for `a` is now `finite` with `a = F / m`, instead of `partial`.
  Of 50 everyday solves (20 literal equations, every symbol), 50 are `finite`; in
  0.6.0, 36 were `partial`.
- New `conditions: 'generic' | 'all'` solve option. In `generic` (default) mode,
  nonzero conditions and special-case branches that only concern a
  lower-dimensional parameter set are removed from solutions and disclosed in a new
  result-level `assumed` list. Sign and domain conditions stay on solutions. In
  `all` mode, every condition stays and excluded parameter cases are listed in a
  new `excluded` field on `partial` results.
- New `partial` reason `degenerate-case-excluded`. `verification-inconclusive` is
  no longer reported for candidates that verified; it now means a candidate is
  actually unproven.
- Generic mode omits the symbolic cubic's zero-discriminant branches.
- Symbolic radical solutions now verify: `x = y^2` gives `±nthRoot(x, 2)` as a
  proven, complete answer, and so do the symbolic quadratic formula and
  `x = sqrt(y)` solved for `y`. A symbolic discriminant no longer makes a quadratic
  partial.
- New exported types `ConditionsMode`, `ConditionDisclosure`, and `ExcludedCase`.

Install groups (architecture-migration Chapter 14):

- Add package subpaths with MathJS-style dependency collections, so an application
  can install, and bundle, only what it uses: `symbolicjs/core`
  (`coreDependencies`: equations and `math.symbolic`), `symbolicjs/solve`
  (`solverBaseDependencies`: the solver kernel, `solveEquation`,
  `solveEquationForAll`, and parametric-family tools), and one subpath per solver
  under `symbolicjs/solvers/` (`isolation`, `polynomial`, `trigonometric`,
  `compound-trigonometric`, `numeric`). The main entry adds `all` and re-exports
  every subpath. Per-function collections follow MathJS naming
  (`polynomialSolveDependencies`, …).
- Add `importDependencies(math, ...collections)`, which can be called repeatedly:
  it skips factories already installed and re-creates `solveEquation` and
  `solveEquationForAll` when a later call adds a solver. `importsymbolicjs` uses it
  and no longer fails when called twice on one instance.
- `solveEquation` dispatches only to the solvers installed in its instance, and
  answers `unsupported` when none applies. Behaviour with every solver installed
  is unchanged.
- Declare `"sideEffects": false`; importing a single helper from the main entry
  no longer bundles the solvers (190 KB down to under 1 KB minified).

Architecture-migration Chapter 9: the solvers' candidate verification, substitution,
number conversion, and parametric families now run on the shared symbolic layer.

- Fix solver candidates being verified through printed source text, which does not
  round-trip MathJS constants such as a negative base (`-3 ^ 2`). Evaluation now
  rebuilds nodes losslessly through the configured instance.
- Fix tolerance-based symbolic equality: `math.symbolic.equivalent('x + 1e-17', 'x')`
  was proven in conditional mode. Coefficient, identity, and constant-predicate
  decisions now use exact rational arithmetic, with literals read as exact decimals.
- Fix BigNumber canonicalization folding irrational roots such as `sqrt(2)` into
  finite decimals.
- Fix `canonicalizeParametricFamilies` capturing a symbol already used by the
  family when renaming parameters, and `instantiateFamily` substituting function
  names (`f(2)` with `f = 3` became `3(2)`).
- Fix `x/a = b` and `(x - a)^3 = 0` being reported as partial results; both are
  complete. Results that exclude a degenerate case (`a*x = b` with `a = 0`) remain
  partial.
- Verify Fraction-valued and `bigint`-configured candidates.
- Merge parametric families whose values are proven equivalent.
- Add the normalized-difference equivalence stage over atoms (polynomial and
  rational forms), caller-registered construction certificates, and a per-stage
  trace when diagnostics are enabled. New experimental types:
  `EquivalenceCertificate`, `EquivalenceStage`, `EquivalenceStageRecord`, and
  `VerificationDefinednessPolicy`.
- `math.symbolic.verifySubstitution()` accepts caller `requirements` and a
  `definedness` policy.
- Fix `x^2 + 1e-17*x = 0` returning only the root 0. MathJS `simplifyCore` treats
  tiny constants as zero, so the kernel no longer simplifies trees containing them,
  and the polynomial residual is built with exact shared polynomial views
  (architecture-migration Chapter 10a).
- Fix printed solutions that did not re-parse to their value: quadratic roots
  printed as `(--5 - sqrt(-5 ^ 2 - 4 * 6)) / 2` now print as
  `(5 - sqrt((-5) ^ 2 - 4 * 6)) / 2`. Some exact roots print more simply (for
  example `6 / 2` instead of `(7 - 1) / 2`).
- Document the MathJS compatibility contract and the experimental
  `math.symbolic` service's equivalence, verification, rewrite, search, and
  registry features.
- Replace the hard-coded solver dispatcher with a registry of solver strategies
  (architecture-migration Chapter 13); dispatch order, results, and diagnostics
  are unchanged. Merged partial results now deduplicate values by canonical
  structural identity, and `mergePartialSolveResults` accepts an optional identity
  function.
- Rebuild trigonometric solving (architecture-migration Chapter 12) over shared
  affine views, hygienic atom binding, registry circular-function semantics, and
  the shared compound rule pack; isolated trig solving is about 2.5x faster.
  Compound cancellation now also applies through parentheses, so
  `sin(x) + (-sin(x)) + tan(x) = 1` is solved.
- The function registry carries circular-function facts (`CircularSemantics`);
  `CIRCULAR_FUNCTIONS` remains as a compatibility export.
- Rebuild single-occurrence isolation (architecture-migration Chapter 11) as a named
  rule pack run by a bounded rewrite search; results are unchanged.
- Rewrite rules accept a `condition` and a `requirements` builder, and
  `math.symbolic.rewrite.search()` enumerates every branch of a bounded rule search.
  New experimental types: `RewriteSearchEvent`, `RewriteSearchOptions`,
  `RewriteSearchResult`, and `RewriteSearchState`.

## 0.6.1 - 2026-11-24

No library changes.

- Move full verification to a local pre-commit gate: tracked `.githooks/` run
  `npm run check` before every commit and are enabled by `npm install`. The GitHub
  `ci.yml` and chapter-verification workflows are removed.
- Bump the patch version automatically on every commit to `main`, and publish from
  any push to `main` whose version is not yet on npm, after a packaging safety net.
  Publishing tags the version and creates its GitHub Release.
- Document the experimental `math.symbolic` service in the API guide, record the
  deferred Chapter 8 deliverables, and adjust the migration roadmap.
- Add the missing 0.5.3 and 0.6.0 changelog entries and remove README links to
  deleted documents.

## 0.6.0 - 2026-09-06

- Add the experimental instance-local `math.symbolic` service, built around MathJS
  nodes without mutating them (architecture-migration Chapters 1–8):
  - operation contexts with limits, scopes, and diagnostics;
  - immutable assumptions, a scalar domain lattice, three-valued predicates, and
    definedness obligations;
  - lossless structural identity, fingerprints, deterministic ordering, and
    expression cost;
  - bounded, idempotent, assumption-aware canonicalization profiles;
  - shared dependency analysis and transient sum, product, power, affine, linear,
    sparse-polynomial, and rational-function views;
  - typed pattern matching with semantic guards and bounded associative/commutative
    matching (`math.symbolic.match()`);
  - typed rewrite rules, bounded strategies, requirement-preserving traces, and
    foundational and compound-trigonometric rule packs
    (`math.symbolic.rewriteExpression()`);
  - conservative staged equivalence (`math.symbolic.equivalent()`) and shared
    substitution verification (`math.symbolic.verifySubstitution()`), where numeric
    sampling can reject but never prove.
- Export the pattern, rewrite, equivalence, and verification contracts together with
  the `pattern`, `rewriteRule`, `strategy`, and rule-pack factories.
- Route existing polynomial and compound-trigonometric recognizers and the legacy
  canonical key through the shared services. Solver candidate verification keeps
  its legacy implementation. Solver result contracts and dispatch are unchanged.
- Publish from a published GitHub Release after verifying that the tag matches the
  package version and the version is unpublished. Full verification now runs on
  Node 26 with the latest compatible MathJS 15 release.

## 0.5.3 - 2026-09-03

- Repair automatic publishing of the 0.5 line. No library changes.

## 0.5.2 - 2026-09-03

- Repair automatic publishing so a successful `main` CI run releases the current
  package without requiring a hand-authored changelog heading.
- Create the release tag before publishing so a failed npm attempt can be retried
  without losing the source revision.

## 0.5.1 - 2026-09-03

- Stabilize the clustered-root quartic test under CI load.
- Publish automatically after successful CI on `main` while safely skipping versions
  that already exist on npm.

## 0.5.0 - 2026-09-03

- Add typed real and opt-in finite complex equation-solving domains with explicit
  conditions, verification evidence, completeness scopes, and deterministic
  safety limits.
- Add single-occurrence isolation; rational, affine, and quadratic solving;
  conditional symbolic cubic and quartic constructions; and verified numeric
  polynomial roots through a configurable degree limit tested to degree 100.
- Add complete parametric families for isolated circular functions and conservative
  compound-trigonometric reductions.
- Add explicitly bounded adaptive real numeric fallback with bracket, tangent-root,
  singularity, endpoint, residual, and work-budget guards.
- Add solve-for-all orchestration, deterministic diagnostics, partial-result
  merging, configured MathJS namespace support, and EqualityNode persistence tests.
- Add a framework-neutral 20-class conformance corpus, seeded property/fuzz tests,
  adversarial limit tests, named performance baselines, README execution tests,
  and expanded packed-consumer verification.
- Document algorithms, accuracy, limits, security, migration, conformance, and
  remaining unsupported equation classes.

## 0.0.1

- Add the initial MathJS extension factories.
- Add **EqualityNode** with **lhs** and **rhs** expression trees.
- Add **parseEquation** with canonical **=:=** syntax.
- Add independent tests, build configuration, CI, and publishing workflow.
