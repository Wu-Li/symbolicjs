# Epic 7: integration

**Survey rows:** "Antiderivatives and symbolic definite integrals" (– → 4) and
"Numerical definite integration and quadrature" (1 → 4).
**Review:** architect review 1 adopted. The binding *Review decisions* below override the chapter text where they differ.
**Release:** 0.14.0. **Depends on:**
- E2: `apart`, gcd and factorization;
- E3: differentiation, for verification;
- E4: `RealSet` and domains;
- E6: limits and singularities, for definite integrals.

## Goal

1. Heuristic symbolic antiderivatives, covering:
   - tables and linearity;
   - substitution;
   - rational functions;
   - integration by parts;
   - trig powers.

   Each result carries its conditions and a verification status.
2. Exact definite integrals by the fundamental theorem of calculus after a
   continuity check.
3. Adaptive quadrature with an error estimate, as a labelled approximate fallback.

## Non-goals

- The Risch algorithm.
- RootSum over irreducible factors of degree > 2.
- Special-function results (`erf`, `Ei`, `Si`). These come later through the
  registry facet.
- Multiple integrals.
- Contour integrals.
- Improper integrals with interior singularities (principal values).

## Public API (fixed in this plan)

New members of `symbolicjs/calculus`. `integrate`, `definiteIntegral` and
`quadrature` are free in MathJS 15.2.

| Name | Returns |
|---|---|
| `integrate(expression, variable, options?)` | `AntiderivativeResult` |
| `definiteIntegral(expression, variable, lower, upper, options?)` | `DefiniteIntegralResult`; `lower` and `upper` may be ±Infinity; `options.numericFallback` enables E7.6 |
| `quadrature(expression, variable, lower, upper, options?)` | `QuadratureResult` |

`AntiderivativeResult` (the constant of integration is implicit and documented):

```ts
{kind: 'expression', value, conditions, assumed?, method, verification: {status: 'proven' | 'inconclusive'}}
  | {kind: 'unsupported', reason}
  | {kind: 'limit', limit}
```

`DefiniteIntegralResult`:

```ts
{kind: 'value', value, exact: true, conditions, assumed?}
  | {kind: 'approximate', value: number, errorEstimate, evaluations}
  | {kind: 'divergent', sign?}
  | {kind: 'unsupported', reason}
  | {kind: 'limit', limit}
```

`QuadratureResult`:

```ts
{kind: 'approximate', value, errorEstimate, evaluations}
  | {kind: 'unsupported' | 'limit', ...}
```

## Chapters

### E7.1 Antiderivative framework

- `FunctionSemantics.antiderivative?: (arg) => {value, conditions} | null`, for
  functions of the bare variable:
  - `exp`, `sin`, `cos`, `sinh` and `cosh`, which need no condition;
  - `tan`, `sec^2`-style entries, and `1/(1+x^2)` through `atan`, with their stated
    conditions;
  - `log` by its parts table.
- The integrator walks the expression:
  - **linearity:** sums, constant factors, and factors free of the variable;
  - **power rule:** `x^n` → `x^(n+1)/(n+1)`, conditioned on `nonzero(n+1)`, which is
    generic. In `'all'` mode, `n = -1` is an excluded case. The literal `n = -1`
    gives `log(abs(x))` in the real domain, with `nonzero(x)`;
  - **linear arguments:** a table function applied to `a*x + b` is divided by `a`,
    with `nonzero(a)`.
- **Verification:** differentiate the result (E3) and check its equivalence to the
  integrand under the result's conditions.
  - Proven gives `verification.status: 'proven'`.
  - Otherwise, seeded numeric sampling either finds a mismatch (the result is
    discarded and reported `unsupported`, with reason `verification-failed`) or
    agrees (status `inconclusive`).
  - No unverified result is ever reported as proven.
- Install group entry, bundle budget, `public-api.json`.

### E7.2 Substitution

- Derivative-divides: for each composite subexpression `g(x)` (a function argument
  or a power base), check whether `integrand / g'(x)` is free of `x` after
  substituting `u = g(x)`, using fresh-symbol hygiene (`freshSymbolName`). If so,
  integrate in `u` and back-substitute.
- Matcher patterns for `f(g)*g'` and `g'/g` (giving `log(abs(g))`).
- Budgeted by the number of subexpressions tried.
- Tests: `2x*cos(x^2)`, `x/(x^2+1)`, `exp(x)/(1+exp(x))`, `sin(x)*cos(x)`.

### E7.3 Rational functions

1. Polynomial division gives the polynomial part plus a proper fraction (E2.1).
2. Square-free factorization of the denominator, then Hermite reduction for the
   repeated factors, gives the rational part.
3. The square-free remainder is split by `apart` over the irreducible factors (E2.4):
   - linear factors give `log(abs(·))`;
   - irreducible quadratics give `log` plus `atan` after completing the square;
   - irreducible factors of degree > 2 give `unsupported`, reason `rootsum`.
- Symbolic-coefficient denominators are allowed only when they factor; otherwise
  the result is `unsupported`.
- Tests: `1/(x^2-1)`, `1/(x^2+1)`, `(x^3+1)/(x^2-x)`, `1/(x-1)^3`,
  `1/(x^2+2x+5)`, `1/(x^3+x+1)` (unsupported).

### E7.4 Integration by parts and trigonometric powers

- Parts, with LIATE ordering and tabular repetition up to a budget:
  - a polynomial times `exp`, `sin` or `cos`;
  - `log`, `atan` or `asin` times a polynomial.
- Cyclic cases (`exp(x)*sin(x)`) are solved through the linear equation that the
  integral satisfies.
- A trig-power rule pack for `sin^m(x)*cos^n(x)`:
  - an odd power uses substitution;
  - even powers use reduction formulas;
  - `tan^n` and `sec^n` use reduction.
- Tests: `x*exp(x)`, `x^2*sin(x)`, `log(x)`, `x*atan(x)`, `exp(x)*cos(x)`,
  `sin(x)^3`, `cos(x)^4`, `tan(x)^2`.

### E7.5 Definite integrals by the fundamental theorem of calculus

1. Check that `[lower, upper]` lies inside `domainOf(integrand)` (E4) with no
   singularity inside it (E6.5), and that the antiderivative is continuous there.
2. Compute `F(upper) - F(lower)`:
   - exactly at finite bounds, simplified with `refine` under the bound facts;
   - with `limit` (E6) at infinite bounds;
   - an infinite limit gives `divergent`.
3. An interior singularity, or an unproven continuity, gives `unsupported` with
   reason `continuity-unproven`; or, with `numericFallback`, E7.6.

- Verification: comparison with quadrature (E7.6) at the bounds, as a falsification
  check.
- Tests:
  - `∫₀¹ x^2 = 1/3`;
  - `∫₀^π sin = 2`;
  - `∫₀^∞ exp(-x) = 1`;
  - `∫₁^∞ 1/x` is divergent;
  - `∫₋₁¹ 1/x` is unsupported (no principal value).

### E7.6 Adaptive quadrature

- Gauss–Kronrod G7–K15 with adaptive bisection, budgeted by function evaluations
  and subdivisions (the existing numeric limits).
- Infinite intervals by the transformation `x = t/(1-t^2)`.
- Endpoint singularities by the transformation's clustering. Interior
  undefinedness from `domainOf` splits the interval, and evaluations there are never
  sampled.
- Result: `approximate`, with an error estimate and an evaluation count. `partial`
  when the error target is missed within budget, reported with its error estimate.
- Tests: known integrals to tolerance, an oscillatory integrand within budget, and
  `1/sqrt(x)` on [0, 1].

## Verification and release

- Full gate per chapter.
- Epic close:
  - CHANGELOG `0.14.0`;
  - `docs/api.md` "Calculus: integration";
  - `docs/algorithms.md` (heuristic order, Hermite reduction, verification by
    differentiation, G7–K15);
  - `docs/algorithm-sources.md`;
  - conformance fixtures;
  - bundle budgets.

## Risks

- **Verification weakness.** The equivalence engine treats `log` and `abs` as atoms,
  so differentiating a result back to the integrand may not be proven. Tidy with
  `refine` under the conditions first; otherwise report `inconclusive`, never
  `proven`.
- **Heuristic order changes results.** It is fixed, deterministic and documented;
  method identifiers are reported.
- **Conditions in definite integrals** (parameter-dependent convergence, such as
  `∫₀^∞ exp(-a x)` needing `a > 0`). Report them as conditions or `assumed` through
  the generic and all presentation.

## Review decisions (binding)

1. **Fundamental theorem of calculus (E7.5) by one-sided limits at exceptional
   points.**
   - Only `proven` antiderivatives produce exact values. An `inconclusive` one goes
     to the numeric fallback or gives `unsupported`.
   - **Procedure:**
     1. Find the exceptional points: points inside (a, b) where F's
        proven-derivative conditions fail, plus the integrand's singular points
        (E4, E6). The set must be finite; otherwise `unsupported`.
     2. Split [a, b] at those points.
     3. Sum `F(cᵢ⁻) − F(cᵢ₋₁⁺)` using E6 one-sided limits at every split point and
        at both bounds.

     This handles jumps in F (the half-angle antiderivative of `1/(2+cos x)`),
     integrable endpoint singularities (`∫₀¹ 1/sqrt(x) = 2`), convergent interior
     singularities, and infinite bounds.
   - **Outcomes:**
     - an infinite one-sided piece gives `divergent` (`∫₋₁¹ 1/x` is `divergent`; no
       principal value);
     - an integrand undefined on a subinterval gives `unsupported`, reason
       `outside-domain`;
     - symbolic bounds must be ordered by the comparator or assumptions (with
       `∫ₐᵇ = −∫ᵇₐ`); otherwise `unsupported`.
2. **Verification normal form.** The derivative of F is compared with the integrand
   after trusted axioms that hold wherever they are defined:
   - Pythagorean reduction for a shared argument;
   - `exp(u)·exp(v) → exp(u+v)` and `exp(u)^n → exp(n*u)`;
   - `abs(u)^2 → u^2` (real domain);
   - `refine` under the result's conditions.

   The status is the existing `VerificationResult`. Sampling may only demote a
   result to `inconclusive` or reject it; it never proves.
3. **Conditions:**
   - **`x^n`, symbolic or non-integer `n`:**
     - `x > 0`, which is a sign condition, kept in both modes;
     - `nonzero(n+1)` is generic (`assumed`, or an excluded case in `'all'` mode),
       with the specialized integrand `x^(-1)` recorded on that case;
     - negative integers need `x ≠ 0`;
     - the literal −1 gives `log(abs(x))` with `nonzero(x)`.
   - **Linear arguments:** `nonzero(a)` gets the generic treatment.
   - **Quadratic factors in E7.3:**
     - a negative discriminant gives an `atan` form;
     - a positive discriminant gives a log-only form;
     - a symbolic discriminant sign is a non-generic split, so `unsupported` without
       deciding assumptions.
   - **Constant of integration:** it may differ on each connected component of the
     conditions. Documented.
4. **`divergent`:**
   - It must be proven: a proven antiderivative on the piece, a decided E6
     one-sided outcome, and an integrand defined near the point.
   - `reason` is `'infinite' | 'oscillation'` (`∫₀^∞ sin` is oscillation), and
     `sign` is present only for `'infinite'`.
   - An undecided limit gives `unsupported`. Quadrature never establishes
     divergence.
   - **Parameter-dependent convergence:** `∫₀^∞ exp(-a x)` gives `1/a` with
     `positive(a)`, and a ≤ 0 is an excluded case in both modes.
5. **Quadrature:**
   - The error estimate (`|K15 − G7|` with QUADPACK scaling) is labelled heuristic,
     and the result reports the requested tolerance.
   - Non-convergence gives `converged: false`.
   - **Infinite intervals:**
     - [a, ∞): `x = a + t/(1−t)`;
     - (−∞, b]: the mirror;
     - (−∞, ∞): `t/(1−t²)`.
   - Integration never crosses a non-integrable singularity (E6.5): that gives
     `divergent` when proven, otherwise `unsupported`.
   - Tanh-sinh is the optional endpoint method.
   - Quadrature runs in binary64.
6. **Shapes:**
   - `AntiderivativeResult` is an `ExpressionResult` plus `method` (a typed union)
     and `verification: VerificationResult`.
   - The exact `DefiniteIntegralResult` is `kind: 'expression'`, with the same
     extras and a proven verification.
   - One `NumericIntegral` shape (value, error estimate, tolerance, converged,
     evaluations) is used for both `approximate` and `QuadratureResult`.
   - `divergent` carries `conditions` and `assumed?`.
   - The `unsupported` reasons are `rootsum`, `continuity-unproven`,
     `outside-domain`, `no-method` and `verification-failed`.
7. **The comparison against quadrature** is a test oracle, optionally run under
   `diagnostics`. It is not a runtime gate.
