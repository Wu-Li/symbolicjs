# Epic 2: exact polynomial algebra over the rationals

**Survey rows:** "Exact univariate polynomial arithmetic and factorization over the
rationals" (2 → 5) and "Polynomial expansion, factoring and rational expressions"
(3 → 4).
**Release:** 0.9.0. **Depends on:** E1.4 for the shared public result type. The internal polynomial core can proceed independently.
**Review:** architect review 1 and the charter-alignment review adopted; review decisions are folded into the chapter text at epic start (2026-11-29). The *Review decisions* section remains the authority where any wording differs.

## Goal

An exact, bigint-backed polynomial substrate, used by later epics:

- within deterministic work limits the solver extracts exact rational roots and multiplicities at any degree,
  and irreducible factors of degree ≤ 4 with exact formulas;
- users get `expand`, `factor`, `cancel`, `together` and `apart`;
- E4 gets real-root isolation for sign charts.

## Non-goals

- Algebraic number fields and RootOf.
- Factoring over extensions.
- Gröbner bases.
- Public finite-field arithmetic (mod-p code stays internal).
- Multivariate factorization (only the multivariate gcd, in E2.6).

## Public API (fixed in this plan)

All in a new install group `symbolicjs/algebra` (`algebraDependencies`), included
in `all`:

| Function | Returns | Notes |
|---|---|---|
| `expand(expression, options?)` | `ExpressionResult` | distributes products and integer powers over the rationals; parameters allowed |
| `factor(expression, variable?, options?)` | `ExpressionResult` | univariate over ℚ: content × irreducible factors with multiplicity; other symbols are not factored |
| `cancel(expression, options?)` | `ExpressionResult` | numerator and denominator divided by their gcd; the cancelled factor is recorded as `nonzero` |
| `together(expression, options?)` | `ExpressionResult` | one fraction with the lowest common denominator |
| `apart(expression, variable, options?)` | `ExpressionResult` | partial fractions over ℚ for univariate rational functions; irreducible quadratic and higher factors stay as polynomial numerators |

All five return the shared `ExpressionResult` (see *Review decisions*).

All five names are free in MathJS 15.2. A collision test covers them.

## Chapters

Implementation order (review decision 3): E2.1 → E2.2 → E2.7 → E2.3 → E2.4 → E2.5 → E2.6.

### E2.1 Dense univariate core

- `src/algebra/univariate.ts`: an immutable `IntegerPolynomial` (bigint
  coefficients, primitive and content-free) plus a rational content, giving a
  `RationalPolynomial`.
- Operations:
  - add, subtract, multiply, power;
  - division with remainder over ℚ and pseudo-division over ℤ;
  - gcd by primitive Euclid, with subresultant coefficient control;
  - content and primitive part, derivative, exact evaluation, composition;
  - Mignotte coefficient bound.
- Conversion to and from the sparse views (`src/algebra/engine.ts`) and MathNodes.
- **Budget (review A1, A2).** The core takes an operation-neutral `PolynomialWork`
  budget; it never imports `SolverContext` or `SolverLimits`. Every loop is
  charged before it runs, weighted by coefficient size in 64-bit limbs:
  multiplication, pseudo-division (by the current remainder size), content,
  derivative, exact evaluation, the Mignotte bound, and densification by degree
  before allocation. The solver adapts it from a new `SolverLimits.polynomialWork`
  (`LimitKind` `polynomial-work`) when E2.2 first uses it. Only
  `PolynomialWorkExceeded` maps to `limit`; invariant failures (a non-exact
  divisor) never do.
- **Names (A3).** The type is `QPolynomial` (rational content × primitive integer
  polynomial), distinct from the solver's numerator/denominator pair. The gcd is a
  primitive polynomial remainder sequence.
- **Tests (A3):** the division identity; gcd dividing both inputs and gcd·lcm =
  product; a known gcd(a·g, b·g) = g for coprime a, b; the Leibniz rule and the
  Taylor-shift coefficient for derivatives; exact evaluation; composition; lossless
  node round trips, including a coefficient above 2^53.

### E2.2 Square-free factorization and rational roots in the solver

- Yun's square-free decomposition.
- Rational-root candidates p/q from the leading and trailing coefficients, bounded
  by the number of divisors.
- **Solver integration** (`src/solve/polynomial/core.ts`): before dispatching on
  degree, a polynomial with rational coefficients is:
  1. made square-free;
  2. stripped of its rational roots, exactly and with multiplicity;
  3. deflated, with each remaining factor of degree ≤ 4 sent to the existing exact
     formulas and higher degrees to the numeric path.

  Polynomials with symbolic coefficients keep the current paths.
- Every candidate, including an exact rational root, is verified against the original equation through `solution()` with the domain conditions (decision 2). Construction evidence covers only the residual, so `(x^2-1)/(x-1) = 0` still rejects 1. A root of Yun factor fᵢ has multiplicity i.
- A skipped rational-root search (trial-division cap exceeded) is reported, never treated as "no rational roots".
- Expected churn:
  - degree-5+ polynomials with rational roots now give exact results;
  - some cubics and quartics with rational roots print rational values instead of
    radical constructions;
  - review the snapshots by category.

### E2.3 Factorization modulo p (internal)

- `src/algebra/modular.ts`: arithmetic in 𝔽ₚ[x], all in bigints (decision 4):
  - distinct-degree factorization;
  - Cantor–Zassenhaus equal-degree factorization, with a seeded deterministic
    generator.
- Prime selection: the smallest primes that keep the polynomial square-free and
  preserve its degree mod p.
- Tests: products of known irreducible factors reconstruct; deterministic output
  for a fixed seed.

### E2.4 Factorization over the rationals

- Hensel lifting of a modular factorization to modulus p^k above the Mignotte
  bound.
- Zassenhaus recombination of subsets, bounded by a `factorCombinations` limit,
  which returns `limit` when exceeded.
- `factorRational(polynomial)` returns content × [irreducible factor, multiplicity].
- **Solver integration:** irreducible factors of degree ≤ 4 go to the exact
  formulas; higher degrees may use approximate candidates. E2.7 certifies real roots only. Preserve per-root evidence and the weakest completeness claim, including in the complex domain.
- Tests:
  - Swinnerton-Dyer-style hard cases within the limits;
  - cyclotomic polynomials;
  - random products of irreducibles;
  - verify content, multiplicities and exact reconstruction. A complete factorization also needs an irreducibility argument for each factor (for example exhaustive recombination at a sufficient lift modulus). A product check alone accepts the unfactored input.

### E2.5 Public `expand`, `factor`, `cancel`, `together`, `apart`

- Factories in `src/algebra/operations.ts`, a new install group and subpath
  `symbolicjs/algebra`, and a bundle-check entry.
- `factor` works univariately over ℚ in the chosen variable, defaulting to the only
  free symbol.
- `apart` uses the extended Euclidean algorithm over the square-free and
  irreducible factorization (Hermite form for repeated factors).
- `cancel` and `together` use the univariate gcd. Their multivariate forms arrive in
  E2.6; before that they return `unsupported`.
- Verify the exact polynomial identity (cross-multiply rational forms) and preserve the original expression domain as a separate obligation. Use the shared equivalence engine when it proves the claim. Unknown proof or sampled agreement cannot certify equivalence on the original domain.
- Docs, CHANGELOG, `public-api.json` and conformance fixtures.

### E2.6 Multivariate gcd

- A recursive sparse representation over ℚ[x₁…xₙ], with the variable and degree caps below.
- Recursive primitive gcd (contents in the remaining variables), bounded by
  `polynomialWork`.
- Gives multivariate `cancel` and `together`, and simplification of rational views
  in the canonicalizer, opt-in through its profile to avoid churn.
- Tests: random multivariate gcd properties, and the `limit` behaviour on blow-up
  cases.

### E2.7 Real-root isolation

- Descartes-rule bisection (Vincent–Collins–Akritas) on square-free integer
  polynomials gives disjoint rational isolating intervals.
- Exact root counting on an interval.
- A real polynomial root associated with a unique certified interval gains an `isolating-interval` certificate. Keep an approximate displayed value distinct from the exact algebraic root identified by the polynomial and bracket.
- E4's sign charts use these intervals.
- Tests: counts against known roots, close roots, large degree within budget.

## Verification and release

- Each chapter passes the full gate and is one commit.
- Epic close:
  - CHANGELOG `0.9.0`;
  - `docs/api.md` "Polynomial algebra";
  - `docs/algorithms.md` (Yun, Cantor–Zassenhaus, Hensel/Zassenhaus, VCA);
  - `docs/algorithm-sources.md` attribution;
  - bundle budgets for the new group.

## Computational acceptance

Under [principles 1, 2, 3, 5 and 8](../computational-principles.md), exercise the same polynomial supplied in factored and expanded form and with consistently renamed variables. Compare factors, root sets, multiplicities, original-domain exclusions and completeness. Vary the order of proposed modular factors and exhaust a deterministic budget. Before emitting an exact coefficient in the instance’s numeric type, require lossless representation or emit an exact arithmetic expression. Round-trip a coefficient larger than `2^53` in a Number instance and recompute its exact rational value.

## Risks

- **Coefficient and expression swell.** All arithmetic stays on bigints; MathNodes
  appear only at the boundaries; every loop is budgeted.
- **Zassenhaus recombination is exponential.** Bounded and reported as `limit`. LLL
  is out of scope.
- **Solver churn from E2.2 and E2.4.** Review snapshots by category and check new exact answers against the original polynomial and domain. Use previous numeric values as a diagnostic comparison.
- **Bundle size.** A separate install group keeps it out of `core` and `solve`.
  However, the polynomial solver imports the univariate core (E2.2), which grows the
  `base + polynomial` budget; re-baseline it explicitly.

## Review record

| Date | Revision | Reviewer, host | Verdict | Disposition |
|---|---|---|---|---|
| 2026-11-29 | epic start (decisions folded into chapters) | symbolicjs `architect`, Claude Code | revise: E2.1 may start; E2.2 integration needs B1–B8 and one focused pass | A1–A3 folded into E2.1; B1–B8 pending |

## Review decisions (binding)

1. **Shared result type.** `ExpressionResult` is defined once (`src/core/expression-result.ts`) and used by E1 `refine`, E2, E3 and E6:

   ```ts
   {kind: 'expression', value, conditions, assumed?, excluded?, steps?}
     | {kind: 'unsupported', reason: AlgebraUnsupportedReason}
     | {kind: 'limit', limit: ExpressionLimitKind}
   ```

   - The reasons are `not-polynomial`, `non-rational-coefficients`,
     `multivariate-unsupported` and `verification-failed`.
   - What each operation records in `conditions`:
     - preserve every original denominator exclusion, including holes lost during cancellation, division or partial-fraction decomposition. Carry each condition through the shared generic/all projection. For `apart((x^2-1)/(x-1),x)` and `cancel`, the result may be `x+1` only with the exclusion at 1 preserved. Exercise evaluation on both sides of the hole and exactly at 1;
     - `factor` cancels a rational function, as Mathematica's `Factor` does;
     - `expand` expands the numerator only.
   - A result that fails verification is never returned. It becomes `unsupported`
     with reason `verification-failed`.
2. **Solver integration contract (E2.2, E2.4).**
   - "Rational coefficients" means every coefficient has an `exactRationalValue`.
     Other coefficients (`sqrt(2)`, `pi`) keep the current path.
   - Every candidate is verified against the **original equation** through the
     existing `solution()` path with the domain conditions. Construction evidence
     covers only the residual step, so `(x^2-1)/(x-1) = 0` still rejects 1.
   - A root of Yun factor fᵢ has multiplicity i, and a factor's exact-formula roots
     inherit it. Tested against the current numeric multiplicities.
   - Cubic and quartic certificates applied to a factor are wrapped in a new
     `factorization` certificate (the factor and its multiplicity). The original
     coefficients' certificate meaning is unchanged.
   - Factoring applies in both domains. A result may mix exact and approximate roots. Preserve multiplicity, exactness and verification evidence per candidate. Report completeness only with coverage of every root in the requested domain. Convergence or a small residual cannot establish full enumeration. An uncertified remainder yields `partial` with its reason, or `limit` on exhaustion under the solver contract. Test a product with one rational root and an unresolved higher-degree factor in each domain.
   - **Expected churn:**
     - quartics with a rational root become `finite`;
     - `rational-polynomial` merges change;
     - compound-trigonometric auxiliaries that receive exact root evidence become exact; review the affected trigonometric snapshots;
     - all reviewed by category.
3. **Order:** E2.1 → E2.2 → E2.7 (real-root isolation, moved forward) → E2.3 → E2.4
   → E2.5 → E2.6.
   - Until E2.4, factors of degree 5 or more with no rational root go to the numeric
     path.
4. **Bounds**, as new public limits:
   - **The new limits:** `polynomialWork`, `factorPrimes` (default 8),
     `factorCombinations` (default 4096) and `henselSteps`.
   - They extend `SolverLimits`, `DEFAULT_SOLVER_LIMITS` and `LimitKind`, and are
     recorded in `public-api.json` and the CHANGELOG.
   - Operation-context charges map onto `SolverContext` work units
     deterministically.
   - **Rational-root step:** trial division of the leading and trailing coefficients
     is capped. If a search is skipped, expose the limit or partial fallback status unless another method independently proves full coverage.
   - **Zassenhaus:**
     - try up to `factorPrimes` primes, keeping the one with the fewest factors;
     - each prime must not divide the leading coefficient and must keep the
       polynomial square-free;
     - lift to p^k > 2·B·|lc|;
     - recombine with a degree-sum check, capped by `factorCombinations`;
     - all modular arithmetic in bigints.
   - Tests: Swinnerton-Dyer S₄ (degree 16) completes; S₅ (degree 32) returns `limit`
     under the defaults.
   - **Multivariate gcd (E2.6):**
     - recursive sparse representation, with variable and degree caps;
     - modular evaluations may propose a gcd. A degree-zero specialization can certify coprimality only after checking the recursive contents and proving the specialization preserves the relevant degrees of the primitive parts. Otherwise treat it as a hint. Verify it by exact division and a coprimality certificate for both cofactors, or finish the exact recursive gcd. A sampled specialization can turn the common factor `y*x+1` into 1 at `y=0`. Include this case and exhausted recombination where the remaining factor is reducible. Return `limit` if the required evidence exceeds the budget;
     - atoms (`sqrt(2)`, `sin(x)`) stay independent generators. Documented:
       `(x^2-2)/(x-sqrt(2))` does not cancel.
5. **Install groups:**
   - The univariate core, Yun and rational roots are imported statically by the
     solver. `base + polynomial` is re-baselined.
   - The bundle change for Zassenhaus is measured in E2.3 and E2.4. If it exceeds
     the budget, factoring becomes an optional `polynomialSolve` dependency supplied
     by the algebra group.
   - Rational-view simplification in the canonicalizer is injected as a capability
     registered by the algebra group. `core` never imports the multivariate gcd.
6. **Semantics:**
   - `factor` with symbolic coefficients in the chosen variable returns
     `unsupported` for factorization over ℚ. E2.6 adds multivariate gcd operations only.
   - `factor` with no variable and several free symbols returns `unsupported`.
   - `apart` requires a univariate rational function over ℚ.
7. **Canonical output:**
   - Factors are primitive, with a positive leading coefficient, and sorted
     deterministically, independent of the prime or seed.
   - Constants use an instance-supported lossless representation and preserve their exact value through printing and parsing.
