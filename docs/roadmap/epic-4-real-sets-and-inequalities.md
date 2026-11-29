# Epic 4: real solution sets, inequalities and extrema

**Survey rows:**
- "Solving elementary inequalities and describing solution sets" (1 → 4)
- "Extrema, monotonicity and convexity of real functions" (2 → 4)

**Review:** architect review 1 adopted. The binding *Review decisions* below override the chapter text where they differ.
**Release:** 0.11.0. **Depends on:**
- E1: sign facts and monotonicity facets;
- E2: factorization and real-root isolation;
- E3: derivatives.

## Goal

1. Exact real solution sets as a first-class value.
2. Domains of expressions.
3. Polynomial, rational and monotone-function inequalities in one variable.
4. Critical points, monotonicity and convexity intervals of real functions.

## Non-goals

- Inequalities in several variables (semialgebraic sets).
- Parameters in endpoints whose order is unknown. These return `unsupported`, or
  `partial` with the ordering assumptions attached.
- Trigonometric inequalities.
- Global optimisation.

## Public API (fixed in this plan)

All are in the `symbolicjs/calculus` group, except `RealSet` and
`solveInequality`, which join the solver base in `symbolicjs/solve`.

| Name | Returns |
|---|---|
| `RealSet` (immutable class) | a union of disjoint intervals and isolated points; endpoints are exact MathNodes or `±Infinity`, each open or closed. Methods: `union`, `intersect`, `complement`, `contains(value)`, `isEmpty`, `toString()` (`(-Infinity, 2) ∪ [3, 5]`), `toTex`, `toJSON` and a reviver. Endpoints may be approximate (`exact: false`), with an isolating rational bracket |
| `solveInequality(inequality, target, options?)` | `InequalityResult`; the input is a node or string with `<`, `<=`, `>`, `>=` (MathJS parses these natively) |
| `domainOf(expression, variable, options?)` | `SetResult` |
| `criticalPoints(expression, variable, options?)` | `CriticalPointsResult` |
| `monotonicity(expression, variable, options?)` | `IntervalsResult` with `increasing` and `decreasing` |
| `convexity(expression, variable, options?)` | `IntervalsResult` with `convex` and `concave` |

`InequalityResult` is one of:

```ts
{kind: 'set', target, set: RealSet, conditions, assumed?}
  | {kind: 'partial', target, set, reason, evidence}
  | {kind: 'unsupported', target, reason}
  | {kind: 'limit', target, limit}
```

- A `partial` result has approximate endpoints with brackets.
- It is a separate union from `SolveResult`.
- The options are those of solving: `conditions`, `assumptions`, `limits`,
  `diagnostics`.
- `interval` intersects the result.

The names are free in MathJS 15.2. A collision test covers them.

## Chapters

### E4.1 `RealSet`

- `src/sets/real-set.ts`: normalization (sorting, merging adjacent and overlapping
  pieces, removing empty pieces). Endpoints are compared exactly through
  `exact-rational` or the sign of their difference (E1). Incomparable endpoints
  throw at construction, so callers must decide first.
- JSON round-trips through the instance reviver, like `EqualityNode`.
- Tests: algebraic laws (De Morgan, idempotence, absorption) by property tests over
  rational endpoints; printing.

### E4.2 `domainOf`

- Built from the definedness analyzer's requirements (`src/core/definedness.ts`):
  - `nonzero` denominators: complement of the zero set;
  - `nonnegative` radicands, `positive` logarithm arguments and inverse-circular
    ranges: an inequality set (via E4.3, so this chapter covers only those that
    reduce to linear or polynomial forms).
- Unknown functions give `unsupported`.
- Tests: `1/(x-1)`, `sqrt(4 - x^2)`, `log(x^2 - 1)` and `asin(x/2)`.

### E4.3 Polynomial and rational inequalities

The method is a sign chart:

1. Move everything to one side.
2. `together` (E2.5), giving `p/q`.
3. Factor (E2.4) into irreducible factors.
4. Find the real roots of each factor: exact for degree ≤ 4 via the exact formulas,
   otherwise isolating intervals (E2.7).
5. Order the roots exactly. Exact roots of different factors are compared by the
   sign of their difference. An undecided comparison is refined by bisection of
   rational brackets.
6. Evaluate signs between the roots and assemble the `RealSet`.
7. Closed endpoints for non-strict inequalities, open endpoints for strict ones;
   zeros of `q` are always excluded.

- Parameters: allowed only when every root is parameter-free, or the root order is
  proven under the assumptions. Otherwise the result is `unsupported` with reason
  `parametric-endpoints`.
- Verification: at seeded rational points in every piece and outside it, the
  inequality is evaluated exactly.
- Tests:
  - `x^2 - 1 > 0`;
  - `(x-1)/(x+2) <= 0`;
  - `x^5 - x > 0`, with approximate endpoints;
  - a strict inequality with a double root;
  - checks against brute-force rational sampling.

### E4.4 Inequalities through monotone functions

- An isolation-style rule pack for inequalities that tracks direction:
  - adding and subtracting keep the direction;
  - multiplying or dividing by an expression of known sign keeps or flips it
    (otherwise the inequality is split by sign, within a branch budget);
  - an increasing function (E1.2 facet) applies its inverse, intersected with the
    function's domain;
  - a decreasing function flips the direction;
  - `abs(u) < c` becomes `-c < u < c`, and `abs(u) > c` becomes `u < -c ∪ u > c`;
  - an even power with a known-sign side uses `abs`.
- Falls back to E4.3 when the result is polynomial or rational.
- Tests: `exp(x) > 2`, `log(x - 1) <= 0`, `sqrt(x) < 3`, `abs(2x - 1) >= 3`,
  `1/x > 2`.

### E4.5 Critical points and classification

- Candidates are the zeros of `f'`, solved with `solveEquation` (exact or finite)
  on `domainOf(f)`, plus the points the derivative's conditions exclude
  (non-differentiable points inside the domain).
- Classification:
  1. the second-derivative sign, when defined and nonzero;
  2. otherwise the sign change of `f'` from the E4.3 sign chart of `f'`;
  3. otherwise `unknown`.
- Results: `{value, kind: 'stationary' | 'nondifferentiable', classification: 'minimum' | 'maximum' | 'inflection' | 'unknown', exact}`.
- A parametric derivative zero set (for example trigonometric) gives `partial` with
  the families recorded.
- Tests: `x^3 - 3x`, `abs(x)` (non-differentiable minimum), `x^4` (higher-order
  test), and `x*exp(-x)`.

### E4.6 Monotonicity and convexity intervals

- `monotonicity` is the sign chart of `f'` on the domain; `convexity` is the sign
  chart of `f''`.
- Outputs `RealSet`s.
- Works when `f'` or `f''` reduces to E4.3 or E4.4 forms; otherwise `unsupported`.
- Tests: polynomials, `exp(-x^2)`, `log(x)` and `1/x`.

## Verification and release

- Full gate per chapter.
- Epic close:
  - CHANGELOG `0.11.0`;
  - `docs/api.md` "Real sets and inequalities";
  - `docs/algorithms.md` (sign charts, direction tracking);
  - conformance fixtures;
  - bundle budgets.

## Risks

- **Exact root ordering** for mixed exact and approximate endpoints. Brackets are
  refined to a budget; an undecided order returns `partial`.
- **`RealSet` endpoint equality for radicals** (`sqrt(2)` against `2/sqrt(2)`). Use
  E1.5 normalization, then exact difference sign.
- **Silent loss of solutions when a sign split is skipped.** Every unhandled sign
  case is `unsupported`, never dropped.

## Review decisions (binding)

1. **Exact algebraic endpoints and one comparator.**
   - A root of an irreducible factor with no radical form is exact: the pair
     (square-free integer polynomial, isolating rational interval) from E2.7. It is
     marked exact, printed with a bracket approximation, and never makes a result
     `partial`. It is internal data, not RootOf.
   - The `RealSet` comparator covers every endpoint kind:
     - rationals: exact comparison;
     - algebraic numbers: refine the intervals, and decide equality by the gcd of
       the defining polynomials;
     - transcendental closed constants (`log(2)`): a certified interval enclosure
       with bounded precision escalation.
   - Only an undecided comparison, after the budget runs out, gives `partial`.
     `partial` carries an `inside: RealSet` and an `undecided: RealSet`.
   - The public `RealSet` constructor may throw a `RangeError` on incomparable
     endpoints. Internal operations and the `interval` intersection never throw.
2. **Monotonicity and convexity return maximal intervals** (`readonly Interval[]`
   for `increasing`, `decreasing`, `convex` and `concave`), not one union.
   - Merge across an isolated zero of f′ where f is continuous: x³ is increasing on
     ℝ.
   - Endpoints are closed where f is defined and continuous.
   - Never merge across a pole or a discontinuity.
3. **E4.4 soundness:**
   - **Range clamping:** an E1 range facet (infimum and supremum, and whether each
     is attained) splits on where c lies relative to the range. `sqrt(x) > -1` is
     [0, ∞) and `atan(x) < 2` is ℝ. A symbolic c returns `unsupported`.
   - **Strict monotonicity:** `'increasing'` means strict on the domain. Inverses
     come from the isolation rule pack, the single owner.
   - **Multiplying by an expression:** keep or flip the direction only for a
     strictly positive or strictly negative multiplier. A sign split includes the
     zero case, evaluated separately.
   - **Even powers:** `u^2 < c` is empty when c < 0, and `abs(u) < sqrt(c)` when
     c ≥ 0. `u^2 > c` is the whole domain when c < 0.
   - **Domain:** every chain intersects with `domainOf` of the original inequality
     (both sides).
4. **E4.3:**
   - Exclude the **original** domain. Internal `together` and `solveEquation` calls
     run in canonical `'all'` mode, so `(x-1)/(x-1) > 0` excludes 1.
   - Roots are ordered with the comparator from decision 1.
   - Every order and sign decision involving parameters must be proven under the
     assumptions; otherwise `unsupported`. `a*x > 0` needs the sign of `a`.
   - Generic mode moves only zero-set exclusions to `assumed`.
5. **Result shapes:**

   ```ts
   {kind: 'set', target, value: RealSet, conditions, assumed?, steps?}
     | {kind: 'partial', target, inside, undecided, reason}
     | unsupported
     | limit
   ```

   - The `unsupported` reasons are `parametric-endpoints`, `not-univariate`,
     `unsupported-function`, `trigonometric` and `undecided-order`.
   - `CriticalPointsResult` is defined in full (points, conditions, `assumed`;
     `partial` with families; `unsupported`; `limit`).
   - Each point carries `origin: 'stationary' | 'derivative-unestablished' | 'boundary'`.
     E3 conditions are sufficient, not necessary, so a condition boundary is not
     labelled non-differentiable.
   - Classification is `minimum | maximum | neither | unknown`. Inflection belongs to
     `convexity`.
6. **Placement:**
   - The `RealSet` class (rational and infinite comparison, with a pluggable
     comparator) goes in `symbolicjs/core`.
   - `solveInequality`, `domainOf`, and the algebraic and transcendental
     comparators go in a new group, `symbolicjs/inequalities` (depends on `solve`
     and `algebra`), registered by injection.
   - `criticalPoints`, `monotonicity` and `convexity` stay in `calculus`.
7. **Parameters:** endpoints whose order the assumptions do not decide give
   `unsupported` in E4. There are no ad-hoc conditional sets.
8. **Input and JSON:**
   - Chained `a < x < b` (a `RelationalNode`) is supported as an intersection. `and`
     and `or` map to intersection and union. `!=` is the complement of a complete
     finite solution set.
   - `RealSet` is a plain immutable class with `toJSON` and
     `RealSet.fromJSON(json, math)`. It is not registered as a MathJS type.
9. **Verification:**
   - Exact rational evaluation at sample points is a runtime check for polynomial
     and rational inequalities.
   - For transcendental inequalities, sampling is a test oracle only.

**Optional:** a general continuity sign chart (complete zero set, plus domain and
discontinuity points, then one certified sign per piece), for `f(x) > g(x)` with the
target on both sides.
