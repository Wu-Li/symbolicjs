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
- Parameters in endpoints whose order is unknown under the supplied assumptions return `unsupported`.
- Trigonometric inequalities.
- Global optimisation.

## Public API (fixed in this plan)

`RealSet` belongs to `core`. `solveInequality` and `domainOf` belong to `inequalities`. Critical points, monotonicity and convexity belong to `analysis`, which consumes E3 differentiation.

| Name | Returns |
|---|---|
| `RealSet` (immutable class) | a union of disjoint intervals and isolated points; finite endpoints have exact representations, and infinite endpoints are open. Methods: `union`, `intersect`, `complement`, `contains(value)`, `isEmpty`, `toString()` (`(-Infinity, 2) ∪ [3, 5]`), `toTex`, `toJSON` and `RealSet.fromJSON`. A certified isolating representation identifies an exact algebraic endpoint |
| `solveInequality(inequality, target, options?)` | `InequalityResult`; comparisons, chains and supported Boolean compositions as specified below |
| `domainOf(expression, variable, options?)` | `SetResult` |
| `criticalPoints(expression, variable, options?)` | `CriticalPointsResult` |
| `monotonicity(expression, variable, options?)` | `IntervalsResult` with `increasing` and `decreasing` |
| `convexity(expression, variable, options?)` | `IntervalsResult` with `convex` and `concave` |

`InequalityResult` distinguishes a complete `set`, a `partial` result (certified `inside` and conservative `undecided` regions), `unsupported` and `limit`. The binding result shape is given below.

- It is a separate union from `SolveResult`.
- The options are those of solving: `conditions`, `assumptions`, `limits`,
  `diagnostics`.
- `interval` intersects the result.

The names are free in MathJS 15.2. A collision test covers them.

## Chapters

### E4.1 `RealSet`

- First implement rational and infinite endpoint comparison and set normalization in `src/sets/real-set.ts`. Then implement the algebraic comparator and a separate certified comparator for supported transcendental constants using directed rounding and bounded precision escalation. Normalize using proven ordering and equality; bounded comparison outcomes propagate through internal set operations.
- Round-trip exact endpoint identities, including their defining polynomial and isolating bracket, through `RealSet.fromJSON(json, math)`.
- Tests: algebraic laws (De Morgan, idempotence, absorption) by property tests over
  rational endpoints; printing.

### E4.2 `domainOf`

- Extract the target-dependent domain obligations from `src/core/definedness.ts`. Implement a shared primitive that solves supported polynomial sign/zero constraints using E2's root isolation. Its inputs are polynomials and it does not call `domainOf` or public `solveInequality`. E4.2 intersects the primitive’s results for all supported obligations on the original expression. E4.3 reuses the primitive on the normalized rational form and the already-extracted obligations. Additional function-domain rules may only reduce to a strictly simpler supported obligation.
- Unknown functions give `unsupported`.
- Tests: `1/(x-1)`, `sqrt(4 - x^2)`, `log(x^2 - 1)` and `asin(x/2)`.

### E4.3 Polynomial and rational inequalities

The method is a sign chart:

1. Capture definedness of both original operands before normalization. Carry every exclusion from the original denominators through `together`.
2. Use the shared polynomial primitive to isolate **all** real zeros and poles and certify their ordering. Include cancelled holes, even-multiplicity roots, and interval boundaries. A cell receives one exact sign only after root counts and continuity certify constant sign throughout it.
3. Classify each boundary point by its original domain and comparison, then assemble the set. An unresolved order or gap yields a conservative incomplete outcome. Sample agreement cannot establish the partition.

- Parameters: allowed only when every root is parameter-free, or the root order is
  proven under the assumptions. Otherwise the result is `unsupported` with reason
  `parametric-endpoints`.
- Cross-check the partition against exact rational evaluations in its open cells and independently classify isolated endpoints. Test the solved regions against known sets.
- Tests:
  - `x^2 - 1 > 0`;
  - `(x-1)/(x+2) <= 0`;
  - `x^5 - x > 0` with exact roots, and a degree-five factor whose real root needs an isolating interval;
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

- Isolate derivative zeros on the original domain. Include domain boundaries and points where the derivative rule has no conclusion as candidates, with their origins recorded. Failure of a sufficient differentiability condition leaves the derivative at that point undecided.
- Classification:
  1. the second-derivative test at a proven interior stationary point when its hypotheses hold and the sign is decided;
  2. otherwise the sign change of `f'` from the E4.3 sign chart of `f'`;
  3. otherwise `unknown`.
- Return the point origin and classification specified below. Require separate evidence for an extremum or for `neither`. Inconclusive candidates remain `unknown`.
- A parametric derivative zero set (for example trigonometric) gives `partial` with
  the families recorded.
- Tests: `x^3 - 3x`, `abs(x)` (non-differentiable minimum), `x^4` (higher-order
  test), and `x*exp(-x)`.

### E4.6 Monotonicity and convexity intervals

- `monotonicity` is the sign chart of `f'` on the domain; `convexity` is the sign
  chart of `f''`.
- Return the maximal intervals specified below. Retain distinct adjacent intervals when the property fails at their shared boundary.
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

## Computational acceptance

Apply [principles 1, 3, 4, 5 and 8](../computational-principles.md). Compare equivalent factorizations and Boolean operand orders across successful and unresolved results. Isolate `-sqrt(2)` and `+sqrt(2)` from the same polynomial; ensure they compare unequal. Represent the positive root using two polynomials sharing that factor and prove equality for the matching root. Force a small refinement budget for close distinct roots and verify there is no false equality or complete partition.

## Risks

- **Exact root ordering** across endpoint representations. Refine certified enclosures within budget. Return `partial` only when the known and undecided regions have sound enclosures; otherwise return `limit` on exhaustion.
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
     - algebraic numbers: disjoint certified intervals prove order. For overlapping intervals, equality requires an isolated root of the polynomial gcd certified to be the represented root in both intervals. A shared polynomial factor alone proves nothing about which roots were selected. Refine or count roots until equality or strict order is certified, subject to the budget;
     - transcendental closed constants (`log(2)`): a certified interval enclosure
       with bounded precision escalation.
   - A bounded undecided comparison permits `partial` with disjoint `inside: RealSet` and `undecided: RealSet` covering all possible solutions between them. If sound regions cannot be represented, return `limit`.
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
   - Intersect with the **original** domain. Internal `together` and `solveEquation` calls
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
   - `criticalPoints`, `monotonicity` and `convexity` live in `analysis`, as specified by the roadmap install-group graph.
7. **Parameters:** endpoints whose order the assumptions do not decide give
   `unsupported` in E4. There are no ad-hoc conditional sets.
8. **Input and JSON:**
   - On the common defined domain, chained `a < x < b` is an intersection. Evaluate `!=` as the original common domain minus the complete equality set. In particular, `1/x != 0` excludes 0, and `(x-1)/(x-1) != 1` is empty. An incomplete equality search cannot produce a complete complement.
   - For supported `and`/`or` compose certified truth, falsity and undecided regions on the declared predicate domain. In a conjunction a known false decides the result; in a disjunction a known true decides it. Otherwise propagate unresolved operands. Return `limit` or `unsupported` when a sound partial set cannot be represented. Preserve the declared common domain (undefined operands are not false); exercise both operand orders, including overlapping unresolved regions.
   - `RealSet` is a plain immutable class with `toJSON` and
     `RealSet.fromJSON(json, math)`. It is not registered as a MathJS type.
9. **Verification:**
   - Exact rational evaluation at sample points is a runtime check for polynomial
     and rational inequalities.
   - For transcendental inequalities, sampling is a test oracle only.

**Optional:** a general continuity sign chart (complete zero set, plus domain and
discontinuity points, then one certified sign per piece), for `f(x) > g(x)` with the
target on both sides.
