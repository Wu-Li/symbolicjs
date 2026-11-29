# Epic 6: series and limits

**Survey rows:** "Taylor and asymptotic expansions" (1 → 4) and "Limits,
continuity and singularities of real functions" (1 → 4).
**Review:** architect review 1 adopted. The binding *Review decisions* below override the chapter text where they differ.
**Release:** 0.13.0. **Depends on:**
- E2: polynomial arithmetic and rational functions;
- E3: derivatives, used to cross-check;
- E4: domains and `RealSet`.

## Goal

1. Truncated Taylor, Laurent and Puiseux expansions with exact coefficients.
2. Two-sided and one-sided limits, including limits at ±∞, with typed outcomes.
3. Classification of singular points in one variable.

## Non-goals

- Gruntz's algorithm.
- Asymptotic series in `log` scales (`x^a * log(x)^b` beyond the leading term).
- Limits in several variables.
- Complex limits and residues.
- Convergence of infinite series.

## Public API (fixed in this plan)

New members of `symbolicjs/analysis`. `series`, `limit` and `singularities` are
free in MathJS 15.2.

| Name | Returns |
|---|---|
| `series(expression, variable, point, order, options?)` | `SeriesResult` |
| `limit(expression, variable, point, options?)` | `LimitValueResult`; `options.direction` is `'two-sided'` (default), `'left'` or `'right'`; `point` may be a node, a number, `Infinity` or `-Infinity` |
| `singularities(expression, variable, options?)` | `SingularitiesResult` |

The success case of `SeriesResult` extends `ExpressionResult`. Its `value` is
the truncated sum. The `series` field records variable, point, direction,
ramification, terms and absolute remainder order. The remainder guarantee
applies in the local coordinate for the requested side (including at infinity).
For a log term, claim `O(t^order)` only if omitted terms satisfy that bound.

`LimitValueResult` distinguishes a finite `value`, a signed `infinite` limit,
`does-not-exist` with its proof reason, `unsupported` when undecided, and a work
`limit`. Echo the direction and applicable conditions in the result.
`SingularitiesResult` carries classified points or families, supports `partial`
for incomplete coverage, and preserves `unsupported` and `limit`. See decisions
5 and 6 for the outcome and classification rules.

## Chapters

### E6.1 Truncated power series arithmetic

- `src/calculus/series.ts`:
  - a series carries its valuation, coefficients, log powers and truncation order
    as specified in decision 4;
  - operations: add, multiply, reciprocal (when the constant term is nonzero),
    divide, power by an integer, compose (when the inner constant term is zero),
    and integer and rational roots via the binomial series.
- Coefficients use exact-rational arithmetic when they are numeric, and kernel
  simplification otherwise.
- Tests: identities such as `(1/(1-x)) * (1-x) = 1`, `exp` composed with `log(1+x)`
  gives `1 + x`, and against direct Taylor coefficients.

### E6.2 Registry series facets and `series` at regular points

- `FunctionSemantics.series?: (inner: Series, order) => Series | null`, for:
  - `exp`, `sin`, `cos`, `tan`, `log` (expanded around the value of its argument),
    `sqrt` and `nthRoot` at a positive value;
  - `atan`, `asin`, `sinh`, `cosh`, `tanh`, `abs` on one side of zero.
- The `series` operation:
  1. introduces a fresh local coordinate, using `x = a ± t` for one-sided work;
  2. expands recursively;
  3. converts back.
- Use E3 differentiation as a test oracle for regular Taylor coefficients:
  `t^k` has coefficient `f^(k)(a)/k!` on the right and the corresponding
  factor `(−1)^k` on the left. This check is optional in diagnostics.

- Tests: standard expansions, symbolic parameters in coefficients, and expansion
  around `pi/4`.

### E6.3 Laurent and Puiseux leading terms

- A reciprocal has the opposite valuation once its leading coefficient is
  proven nonzero. A truncated series with only zero coefficients needs more terms.
- Roots of a series whose leading term is `c*t^k` give rational exponents, which
  need `c > 0` for even roots (a sign fact from E1).
- `log` of a series with zero constant term is supported only as `log(c) + k*log(t)`
  plus a series, kept as an explicit `log(t)` term in `expression`, and flagged.
- Tests: `1/sin(x)` at 0, `sqrt(x + x^2)` at 0+, `cot(x)`.

### E6.4 Limits

The method:

1. Establish accumulation from the requested side within the original domain.
   Substitute directly when continuity there is proved, including the registry
   facet and any branch conditions. A two-sided limit is relative to the domain.
2. Otherwise use the first decided term in the one-sided expansion with positive
   local coordinate. Include its coefficient, exponent, and log power. Combine
   the accessible sides only when both side outcomes are known; two distinct
   proven limits establish a mismatch.
3. At infinity, substitute the reciprocal local coordinate, or use the degree
   comparison for rational functions and the bounded growth class in decision 1.
4. Apply oscillation or squeeze only under the hypotheses in decision 5.

- Numeric approach sequences are test oracles or optional diagnostics. A
  sampled trend cannot certify the requested limit.

- Tests:
  - `sin(x)/x`, `(1+1/x)^x` (via `exp(x*log(1+1/x))`), `(x^2-1)/(x-1)`;
  - `1/x` at 0 (one-sided ±∞, two-sided does not exist);
  - `x*exp(-x)` at ∞;
  - `(3x^2+1)/(x^2-5)` at ∞.

### E6.5 Singularities

- Candidate points are the finite isolated points `domainOf` (E4) excludes, plus
  the finite endpoints of domain intervals (`boundary`).
- Classify only where E6.3 and E6.4 justify the result. A hole with equal
  finite side limits is removable. A pole needs the same positive **integer**
  pole order on both sides and a nonzero finite limit of (x−a)^k·f(x). Other
  blow-ups can be infinite discontinuities or domain boundaries. Finite
  unequal side limits at an interior point give a jump.
- Tests: `sin(x)/x`, `1/(x-1)^2`, `abs(x)/x`, `log(x)` (a boundary point).

## Verification and release

- Full gate per chapter.
- Epic close:
  - CHANGELOG `0.13.0`;
  - `docs/api.md` "Calculus: series and limits";
  - `docs/algorithms.md`;
  - conformance fixtures;
  - bundle budgets.

## Risks

- **Cancellation depth.** A limit like `(1 - cos(x))/x^2` needs enough series
  terms. Raise the order adaptively. Return `limit` on work exhaustion and
  `unsupported` for a form outside the supported expansion class.
- **Zero recognition of symbolic coefficients.** An unproven-zero leading
  coefficient makes the valuation uncertain, so the result is `unsupported`, never
  a guess.
- **`log` terms in expansions** are a sharp edge. Keep them explicit and flagged.

## Review decisions (binding)

1. **E6.4 algorithm.**
   - **One-sided limits:** always substitute `x = a ± s` with `s → 0+`. Puiseux
     terms, `nthRoot`, `abs` and `sqrt` differ by side.
   - **Domain:** limits are taken within `domainOf` (E4). A side with no domain
     points near the point gives `does-not-exist`, reason `not-defined-near-point`.
     The two-sided limit of `sqrt(x)` at 0 is 0 from its only accessible side.
     An isolated domain point supplies neither side. An unknown domain near the
     point gives `unsupported` unless a work limit stopped the analysis.
   - **Composition:** `lim f(g) = f(lim g)` when f is continuous there. When
     `lim g = ±∞`, use range endpoints only for strict monotonicity and continuity on the
     relevant interval domain, with the orientation known (`exp(-∞) = 0`,
     `atan(∞) = π/2`). Other functions need an explicit end-behaviour fact.
   - **Extended-real arithmetic** for sums and products. Indeterminate forms fall
     back to series.
   - **One-level growth dominance at ±∞:** products and quotients of
     `x^a · exp(p(x)) · log(x)^m`, with polynomial `p`. Exponentials with `p → +∞`
     dominate powers, and `log^m` is dominated by `x^ε`. Anything else gives
     `unsupported`. `x*exp(-x) → 0`.
2. **Continuity is a registry facet** (added to E1.2):
   `continuity: 'on-domain' | 'piecewise' | 'unknown'`.
   - `sign`, `floor`, `ceil`, `round`, `fix` and `mod` are `piecewise`.
   - A power is continuous only where `u > 0`, or with a constant `v` (and `u ≠ 0` if
     `v` is negative).
   - Unknown functions and `Derivative` nodes give `unsupported`.
3. **Decided leading coefficients.** Walk the coefficients in order:
   - proven zero: skip;
   - proven nonzero: leading;
   - undecided: `unsupported`.
   - A generic parameter coefficient may be assumed nonzero (`assumed` in generic
     mode; an excluded case in `'all'` mode).
   - The sign needed for infinite limits must be decided by sign facts or
     assumptions.
   - The certified comparator proves transcendental coefficients nonzero, never
     zero.
4. **Series representation:**
   - Terms are `c · t^e · log(t)^m` with ramification `q`. Exponents lie in
     `(1/q)ℤ`, and operations take the lcm.
   - `c` is free of logs, and terms are ordered by (e, m).
   - For a decided nonzero c and integer m, a leading term as t → 0+ tends to
     zero if e > 0, or if e = 0 and m < 0. For e = m = 0 it tends to c. If
     e < 0, or e = 0 and m > 0, the infinite sign is sign(c)·(−1)^m.
   - Coefficients are normalized with E2's rational functions.
   - A leading `c t^k` with `c < 0` under an even root means that side is outside the
     domain.
5. **Oscillation.** For a finite offset limit L and bounded P, if c → 0 then
   L + c·P(g) tends to L by squeezing. To establish nonexistence, prove two
   incompatible subsequential limits of the **whole expression** on its actual
   domain and requested side. For sin(1/x), two explicit sequences witness +1
   and −1. More generally, a continuous phase on an interval tending to infinity
   crosses each repeated phase there. A diverging phase alone does not establish
   phase coverage. Test `sin(2*pi*floor(1/x))` at 0+ (never oscillatory on
   these phases), `2 + x*sin(1/x)` at 0 (2), and `x*(2+sin(x))` at +∞
   (grows to +∞). Return `unsupported` when the applicable proof is unavailable.
   The same witness requirement applies to unbounded periodic functions.

6. **Shapes:**
   - `SeriesResult` is an `ExpressionResult` (`value` is the truncated sum) plus a
     `series` field: variable, point (±∞ allowed), direction, ramification, terms,
     and an absolute `order`, with the stated remainder bound in the local coordinate.
   - Every `LimitValueResult` kind carries `conditions`, `assumed?` and `excluded?`,
     echoes the direction, and uses a typed reason union.
   - Singularities use `classification`, with the classes `removable`, `pole`
     (with the pole-order proof in E6.5), `jump`, `essential`,
     `infinite-discontinuity`, `boundary` and `unclassified`.
   - Periodic pole families are integer-parameter families, or the result is
     `partial`.
   - An on-domain continuity guarantee rules out interior discontinuities.
     A piecewise or unknown facet needs evidence covering its interior
     breakpoints, or the answer is incomplete or `unsupported`.
7. **Verification:** the cross-check of series coefficients by differentiation, and
   the numeric-sequence check on limits, are test oracles (optionally run under
   `diagnostics`). Correctness rests on construction from registry facets and
   decided coefficients.
