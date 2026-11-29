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

New members of `symbolicjs/calculus`. `series`, `limit` and `singularities` are
free in MathJS 15.2.

| Name | Returns |
|---|---|
| `series(expression, variable, point, order, options?)` | `SeriesResult` |
| `limit(expression, variable, point, options?)` | `LimitValueResult`; `options.direction` is `'two-sided'` (default), `'left'` or `'right'`; `point` may be a node, a number, `Infinity` or `-Infinity` |
| `singularities(expression, variable, options?)` | `SingularitiesResult` |

`SeriesResult`:

```ts
{kind: 'series', point, order, terms: [{exponent: Rational, coefficient: MathNode}], expression, conditions}
  | {kind: 'unsupported' | 'limit', ...}
```

`expression` is the truncated sum. The remainder is `O((x-a)^order)`, and it is
documented, not represented as a node.

`LimitValueResult` (named to avoid the existing budget `LimitResult`):

```ts
{kind: 'value', value, conditions}
  | {kind: 'infinite', sign: 1 | -1}
  | {kind: 'does-not-exist', reason: 'one-sided-mismatch' | 'oscillation'}
  | {kind: 'unsupported', reason}
  | {kind: 'limit', limit}
```

`SingularitiesResult`:

```ts
{kind: 'points', points: [{point, kind: 'removable' | 'pole' | 'jump' | 'boundary', order?, limits?}]}
  | unsupported
  | limit
```

## Chapters

### E6.1 Truncated power series arithmetic

- `src/calculus/series.ts`:
  - a series is a valuation (a rational exponent offset), a coefficient array of
    MathNodes, and a truncation order;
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
  1. substitutes `x = a + t`;
  2. expands recursively;
  3. converts back.
- Coefficients are cross-checked by differentiation (E3): the coefficient of
  `t^k` equals `f^(k)(a)/k!`, checked at the expansion point where defined. A
  mismatch gives `unsupported` with reason `verification-failed`.
- Tests: standard expansions, symbolic parameters in coefficients, and expansion
  around `pi/4`.

### E6.3 Laurent and Puiseux leading terms

- Reciprocals of series with zero constant term give negative valuations (poles).
- Roots of a series whose leading term is `c*t^k` give rational exponents, which
  need `c > 0` for even roots (a sign fact from E1).
- `log` of a series with zero constant term is supported only as `log(c) + k*log(t)`
  plus a series, kept as an explicit `log(t)` term in `expression`, and flagged.
- Tests: `1/sin(x)` at 0, `sqrt(x + x^2)` at 0+, `cot(x)`.

### E6.4 Limits

The method:

1. If the expression is defined and continuous at the point (definedness plus
   registry continuity, which is true for every registered elementary function on
   its domain), substitute and simplify.
2. Otherwise take the leading term of the E6.3 series of `t = x - a` from the
   requested side:
   - a positive valuation gives 0;
   - zero gives the constant;
   - a negative valuation gives ±∞, with the sign from the leading coefficient and,
     for odd orders, the side;
   - a two-sided limit with mismatched sides gives `does-not-exist`.
3. For `x → ±∞`, substitute `x = 1/t` with `t → 0±`. Rational functions take a
   degree-comparison fast path.
4. Bounded oscillation (`sin(1/x)` and similar, detected when the argument tends to
   infinity inside a periodic function) gives `does-not-exist`, reason
   `oscillation`, only when proven; otherwise the result is `unsupported`.

- Verification: numeric agreement along a sequence approaching the point
  (falsification only).
- Tests:
  - `sin(x)/x`, `(1+1/x)^x` (via `exp(x*log(1+1/x))`), `(x^2-1)/(x-1)`;
  - `1/x` at 0 (one-sided ±∞, two-sided does not exist);
  - `x*exp(-x)` at ∞;
  - `(3x^2+1)/(x^2-5)` at ∞.

### E6.5 Singularities

- Candidate points are the finite isolated points `domainOf` (E4) excludes, plus
  the finite endpoints of domain intervals (`boundary`).
- Each is classified with E6.3 and E6.4:
  - finite equal one-sided limits: `removable`;
  - a negative valuation: `pole` of that order;
  - finite unequal one-sided limits: `jump`.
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
  terms. Raise the order adaptively up to a budget, then return `unsupported`.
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
     The two-sided limit of `sqrt(x)` at 0 is 0.
   - **Composition:** `lim f(g) = f(lim g)` when f is continuous there. When
     `lim g = ±∞`, use the range facet's end limits (`exp(-∞) = 0`,
     `atan(∞) = π/2`).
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
   - Term limits as t → 0+: e > 0 gives 0; e < 0 gives ±∞; e = 0, m > 0 gives ±∞
     with sign (−1)^m.
   - Coefficients are normalized with E2's rational functions.
   - A leading `c t^k` with `c < 0` under an even root means that side is outside the
     domain.
5. **Oscillation:** `does-not-exist` (oscillation) is proven only for
   `L + c(x)·P(g(x))`:
   - `g → ±∞`;
   - `P` is a single non-constant, bounded, periodic registry function;
   - `c` tends to a nonzero value or ±∞.

   The damped case (`c → 0`) gives 0 by the squeeze theorem. Unbounded periodic
   functions give `does-not-exist`, reason `unbounded-oscillation`. Anything else
   gives `unsupported`.
6. **Shapes:**
   - `SeriesResult` is an `ExpressionResult` (`value` is the truncated sum) plus a
     `series` field: variable, point (±∞ allowed), direction, ramification, terms,
     and an absolute `order`, with remainder `O((x-a)^order)`.
   - Every `LimitValueResult` kind carries `conditions`, `assumed?` and `excluded?`,
     echoes the direction, and uses a typed reason union.
   - Singularities use `classification`, with the classes `removable`, `pole`
     (equal negative valuation on both sides), `jump`, `essential`,
     `infinite-discontinuity`, `boundary` and `unclassified`.
   - Periodic pole families are integer-parameter families, or the result is
     `partial`.
   - Interior discontinuities are found only through `on-domain` continuity;
     otherwise `unsupported`.
7. **Verification:** the cross-check of series coefficients by differentiation, and
   the numeric-sequence check on limits, are test oracles (optionally run under
   `diagnostics`). Correctness rests on construction from registry facets and
   decided coefficients.
