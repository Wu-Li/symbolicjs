# Upgrading to symbolicjs 0.9

0.9 adds exact polynomial algebra over the rationals: a factorization engine,
five public operations and a finer exact route in the polynomial solver. Results
stay compatible in shape; some solver results change in status or content. A
consuming application (Spoke) should review the items below.

## New

- **`symbolicjs/algebra`** (`algebraDependencies`, also in `all`): `expand`,
  `factor`, `cancel`, `together` and `apart` over exact rationals, returning the
  shared `ExpressionResult`. The domain is never widened: every original
  denominator and every cancelled factor is a condition (in `assumed` under the
  default `conditions: 'generic'`). `cancel` and `together` take several free
  symbols through an exact multivariate gcd. See `docs/api.md`, *Polynomial
  algebra*.
- **New limit kinds on `ExpressionLimitKind`**: `factor-primes`,
  `factor-combinations`, `hensel-steps` and one `algebra-*` kind per algebra
  budget (`algebra-nodes`, `-depth`, `-degree`, `-monomials`, `-convolutions`,
  `-rebuild-nodes`, `-variables`). Exhaustive switches over the union need new
  cases.
- **`SolverLimits`** gains `factorPrimes` (8), `factorCombinations` (4,096) and
  `henselSteps` (10,000). They bound an optional refinement and never produce a
  `limit` result.

## Behaviour changes

- **Higher-degree factors are split into irreducible factors.** A polynomial
  equation whose remaining factor (after rational roots) has degree five or more
  (real) or four or more (complex) is factored over the rationals first, so
  `(x^2-2)*(x^2-3)*(x^2-5) = 0` is `finite` with six exact roots instead of a
  numeric `partial`. Real `x^12 - 1 = 0` is now `finite` (it was `partial`), and
  complex `x^12 - 1 = 0` has eight exact roots. Irreducible factors of degree
  five and above stay numeric and `partial`.
- **A product the numeric degree limit refused can now be solved** when its
  irreducible factors are quadratics, cubics or quartics.
- **`diagnostics: true`** can carry steps `factorization-limit:<limit> (work N)`
  and `factorization-invariant-failed` when the optional split was skipped.
- **Bundle sizes grew**: the `base + polynomial` group by about 13 KB (the
  factorization engine) and the new `algebra` group is 154 KB minified
  (`all` is 286 KB). Budgets were re-baselined (see `docs/testing.md`).

## Not in this release

The canonicalizer's lowest-terms profile (E2.6b) is deferred; `cancel` is the
supported way to reduce a rational expression.
