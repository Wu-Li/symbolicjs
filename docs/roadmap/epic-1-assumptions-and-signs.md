# Epic 1: assumptions, sign reasoning and simplification under assumptions

**Survey rows:** "Powers, radicals, logarithms and exact simplification" (3 → 4) and
"Elementary algebra, expression simplification and scalar equations" (3 → 4).
**Release:** 0.8.0. **Depends on:** nothing.
**Review:** architect review 1 adopted (all ten changes); final roadmap review fixes 1–5 folded in.

## Goal

1. The predicate engine proves sign facts compositionally, in the real domain and
   under assumptions. Examples: `positive(F/m)` from `F > 0` and `m > 0`;
   `nonnegative(a^2)`; `positive(1 + a^2)`; `negative(-sqrt(x))` from `x > 0`.
2. Solvers accept caller assumptions (`m > 0`). Conditions proven under them
   disappear. Candidates and excluded cases that contradict them are removed.
3. A public `refine` operation simplifies under assumptions, and the solvers
   present exact radicals in reduced form.

## Non-goals

- Inequality solving (E4).
- Piecewise or conditional expression nodes.
- Complex-domain sign reasoning: sign facts are real-domain only.
- Trig identity simplification beyond the existing rule packs.
- Assumption propagation inside the solvers' own branch construction: assumptions
  act at the result boundary.

## Public API (fixed in this plan)

| Name | Where | Shape |
|---|---|---|
| `SolveOptions.assumptions` | solve options | `readonly SolveAssumption[]` (`AssumptionSet` also accepted, marked experimental) |
| `SolveAssumption` | type | `string \| MathNode \| Condition`. A string or node is a MathJS relation (`m > 0`, `x >= 1`, `a != 0`, `x < y`, `==`), optionally joined with `and` |
| Inconsistent assumptions | input validation | `RangeError('Contradictory symbolic assumptions')`, the same error `AssumptionSet` already throws. Only contradictions that `AssumptionSet` detects are reported |
| `refine(expression, options?)` | new MathJS function, `symbolicjs/core` group | `RefineResult` |
| `FunctionSemantics.sign`, `FunctionSemantics.monotonicity` | registry facets (experimental) | see E1.2 |

`RefineResult` is `ExpressionResult<RefineUnsupportedReason>`. E1.4 is the single
definition (`src/core/expression-result.ts`), reused by E2, E3, E5, E6 and E7:

```ts
type ExpressionResult<R extends string> =
  | {kind: 'expression', value: MathNode, conditions: readonly Condition[],
     assumed?: readonly Condition[], excluded?: readonly ExcludedCase[], steps?: readonly RewriteStep[]}
  | {kind: 'unsupported', reason: R}
  | {kind: 'limit', limit: LimitKind};
```

- `excluded` is present only in `'all'` mode.
- `RefineUnsupportedReason` is `'complex-domain'`.
- The bounded fixpoint can stop at a limit.
- Across operations, `verification-failed` means an internal result failed its own
  check (a bug) in E2 and E3, and a sampling mismatch in E7. Each epic documents
  its meaning.

- It honours `conditions: 'generic' | 'all'`.
- `refine` is real-domain only.
- In `mode: 'strict'` it rewrites only when a rule's condition is proven, and returns
  no conditions.
- In `mode: 'conditional'` (the default) unproven side conditions are returned.

The names `refine`, `assumptions` and `SolveAssumption` are free in MathJS 15.2. A
test imports every install group into `create(all)`.

## Chapters

### E1.0 Strict name-collision detection (fix from the E5 review)

- `importDependencies` today skips any factory whose name already exists on the
  instance (`src/import-dependencies.ts`). A later MathJS 15.x that adds `rank`,
  `expand` or `factor` would then silently keep MathJS's function.
- **Fix:** each symbolicjs factory brands what it creates with a non-enumerable
  symbol property, `SYMBOLICJS_BRAND`. A pre-existing name is skipped only when its
  value carries the brand. That covers a symbolicjs factory installed by a plain
  `math.import`, which the docstring supports. A foreign collision throws a
  `TypeError` naming the function.
- Branding is applied centrally in `customFactory` (and for `EqualityNode`) by
  wrapping the factory's result. Functions and classes are branded in place;
  frozen objects (`symbolic`, `symbolicKernel`) are recorded in a module-level
  `WeakSet`.
- `importsymbolicjs` remains idempotent.
- Tests:
  - a plain `math.import(solverBaseDependencies)` followed by `importDependencies`
    of a solver still works;
  - a fake foreign `rank` already on the instance, followed by a symbolicjs factory
    named `rank`, throws.

### E1.1 Compositional sign inference (operators)

- New `src/core/sign.ts`: a sign set is a bit mask over {negative, zero, positive}.
  `signOf(expression, context, ask)` returns `{set, requirements} | null`.
  - It applies only when `context.domain === 'real'`.
  - It is bounded by a new `LimitKind`, `signNodes` (default 20000 per query),
    charged deterministically to the operation context. Exhaustion gives an unknown
    sign, never a guess.
  - It is memoized per context, keyed by expression, domain and assumptions.
- Leaves:
  - **Exact rational constants** (`exactRationalValue`) give their exact sign.
  - **`pi` and `e`** are positive.
  - **Any other closed constant is unknown.** No float thresholds: cancellation
    defeats them, since `(1e17 + 8) - 1e17 - 7` evaluates to −7. Structural
    recursion still applies, so `2*pi` is positive.
  - **A free symbol** is decided from the assumptions only.
- Operators:
  - **Unary minus** flips the set.
  - **`+` and `-`** use the sign-addition table: positive plus nonnegative is
    positive; mixed signs give any sign.
  - **`*`** multiplies signs.
  - **`/`** multiplies by the divisor's sign and requires `nonzero(divisor)`.
  - **`^` with an integer literal exponent:** even gives nonnegative, or positive
    when the base is nonzero; odd keeps the sign; a negative exponent reciprocates
    and requires a nonzero base.
  - **`^` with a non-integer exponent:** positive when the base is positive;
    otherwise unknown.
- Every inferred set carries the requirements under which it holds.
- `PredicateEngine.#fromStructure` uses `signOf` for `zero`, `nonzero`, `positive`,
  `nonnegative`, `negative` and `nonpositive`:
  - **proven** when the set is inside the property's set and every requirement is
    proven;
  - **disproven** when the set is non-empty, disjoint from the property's set, and
    every requirement is proven;
  - **otherwise** it falls through to the existing rules, so the finer
    nonzero-product and nonzero-quotient decompositions are kept.
- `real(symbol)` is proven in domain `'real'` only for genuinely free symbols. A
  name the instance namespace or scope resolves (`i`, `Infinity`, `NaN`, `phi`,
  imported constants, scope bindings) is judged by its value. Never in complex mode.
- **Known gap, recorded:** `#askUncached` decides closed constants from a float value
  before trying structure (`#fromValue`). E1.1 routes sign properties of closed
  constants through exact evaluation first. Where exact evaluation fails, the float
  path remains, and is documented as a residual risk.
- Tests:
  - a positive case and a counterexample per rule: `x - y` stays unknown under
    `x > 0` and `y > 0`; `x*y` is negative under `x > 0` and `y < 0`; `real(i)` is
    not proven; `(1e17 + 8) - 1e17 - 7` is decided exactly;
  - a fast-check property: every proven sign agrees with exact evaluation at
    rational sample points that satisfy the assumptions;
  - `1 + a^2 != 0` is now proven.
- Expected churn: some real-domain requirement lists shrink, and `(1 + a^2)*x = b`
  becomes `finite` with no `assumed`. Review the snapshots by category.

### E1.2a Registry sign facet (functions)

*(E1.2 is split into two commits: E1.2a covers the sign facet and moves the hard-coded `exponential`, `absolute` and `square-root` judgments onto facets. E1.2b covers the monotonicity, range and continuity facets.)*

- `FunctionSemantics.sign?: (args, helpers) => {set, requirements}`.
  `helpers.signOf` recurses, and `helpers.predicates` builds requirements.
  `FunctionSemantics.monotonicity?: 'increasing' | 'decreasing' | 'none'` applies on
  the real domain of definition. The registry validates and freezes the facets.
  Defaults:

  | Function | Sign | Requirements | Monotonicity |
  |---|---|---|---|
  | `exp` | positive | argument real | increasing |
  | `abs` | zero or positive (positive when the argument is nonzero) | argument real | none |
  | `sign` | as the argument | argument real | none |
  | `square` | as an even power | none | none |
  | `cube` | as the argument | none | increasing |
  | `sqrt` | positive, zero at zero | argument nonnegative | increasing |
  | `nthRoot(u, n)`, odd `n` | as the argument | none | increasing |
  | `nthRoot(u, n)`, even `n` | as `sqrt` | argument nonnegative | increasing |
  | `log(u)` (one-argument form only), `log10`, `log2` | sign of `u - 1` | argument positive | increasing |
  | `atan`, `sinh`, `tanh` | as the argument | argument real | increasing |
  | `asin` | as the argument | argument in [−1, 1] | increasing |
  | `acos` | nonnegative | argument in [−1, 1] | decreasing |
  | `cosh` | positive | argument real | none |
  | `cbrt` | as the argument | none | increasing |

  `log(x, b)` has no facet, because its sign depends on the base.
### E1.2b Registry monotonicity, range and continuity facets

- **Range facet** (added after the E4 review): `FunctionSemantics.range?` gives the
  real infimum and supremum, each with whether it is attained. Examples:
  `exp` (0, ∞) with neither attained; `sqrt` [0, ∞); `atan` (−π/2, π/2);
  `abs` [0, ∞); `cosh` [1, ∞); `log` ℝ; `asin` [−π/2, π/2]; `acos` [0, π];
  `tanh` (−1, 1); `sinh`, `cbrt` and odd `nthRoot` ℝ; even `nthRoot` [0, ∞).
  Every function with a monotonicity facet has a range. Ranges are taken over the
  domain of definition.
  `monotonicity: 'increasing'` means **strictly** increasing on the domain of
  definition. E4.4 uses it for range clamping.
- **Continuity facet** (added after the E6 review):
  `FunctionSemantics.continuity?: 'on-domain' | 'piecewise' | 'unknown'`.
  - The elementary functions are `on-domain`.
  - `sign`, `floor`, `ceil`, `round`, `fix` and `mod` are `piecewise`.
  - Unregistered functions are `unknown`.
- The existing hard-coded `exponential`, `absolute` and `square-root` judgments in
  the semantic engine move onto the facets, so the registry stays the single owner.
- Opaque and unregistered functions stay unknown.
- The single-value monotonicity facet is coarse: `abs` and `cosh` are monotone
  piecewise. E4 may extend it to domain-restricted monotonicity.
- Tests: one per facet, including that `log(x)` is positive under `x > 1` and
  unknown under `x > 0`, and that a caller-registered function with a facet is
  honoured.

### E1.3 Solve option `assumptions`

*(E1.3 is split into two commits:*
- *E1.3a covers parsing, the option, and assumption-aware kernel `normalizeConditions` and `verify`;*
- *E1.3b covers `applyAssumptions`, reclassification and `materializeSolutions` filtering.)*

- **Parsing** (`src/solve/assumptions.ts`):
  - a relation `l op r` becomes a predicate on `l - r` (`>` gives positive, `>=`
    nonnegative, `<` negative, `<=` nonpositive, `!=` nonzero, `==` zero);
  - `and` splits into its parts;
  - a chained comparison (`0 < x < 1`, a MathJS `RelationalNode`) splits into pairs;
  - `=` (assignment) is rejected with a clear message;
  - anything else throws a `TypeError` from `validateSolveOptions`;
  - a `Condition` is converted directly;
  - strings are parsed with the instance `parse`.
- **Consistency:** building the caller's `AssumptionSet` throws `RangeError` on a
  contradiction it detects. Candidates that contradict the assumptions are removed
  rather than reported.
- **One owner:** `applyAssumptions(result, assumptions, kernel, equation, target)`
  in `src/solve/conditions.ts`. It runs at the same boundaries as
  `presentConditions`, before it.
  - **Solutions:** each solution's conditions, plus the target assumptions with the
    target replaced by the candidate, are normalized under the assumptions:
    - proven conditions are dropped;
    - a contradictory solution is removed;
    - an `inconclusive` candidate is re-verified with the assumptions.
  - **Families:** the same treatment. A target assumption becomes a family
    condition, which may involve the integer parameter, and is never generic.
    `materializeSolutions` drops members whose instantiated conditions are
    disproven.
  - **Excluded cases** that contradict the assumptions are removed.
  - **Identity and contradiction conditions:** proven ones are dropped. An identity
    whose conditions the assumptions disprove becomes a contradiction.
  - **Reclassification:**
    - a partial whose gaps are all resolved becomes `finite` or `parametric`;
    - a complete `finite` result with every candidate removed becomes
      `contradiction`;
    - a `partial` with every candidate removed stays `partial`, with empty
      solutions and its original reason.
- **Internal calls:** `allConditions` becomes `canonicalOptions`, which also strips
  `assumptions`, so assumptions apply once, at the outermost boundary.
- **`solveEquationForAll`:** passes the assumptions to every target. An assumption
  on the current target filters candidates; on the other targets it is a parameter
  fact. Documented.
- **Kernel:** `normalizeConditions(conditions, assumptions?)` and
  `verify(..., assumptions?)` take an optional `AssumptionSet`.
- Tests:
  - `F = m*a` under `m > 0` is `finite`, with no `assumed`, in both modes;
  - `x = y^2` under `y > 0` gives only `nthRoot(x, 2)`;
  - `sin(x) = 1/2` under `x > 0`: families with a `k` condition; materialization
    drops negative members;
  - `m > 0 and m < 0` throws `RangeError`;
  - `0 < x < 1` is accepted, and `x = 1` is rejected;
  - permuting the assumptions does not change the result;
  - the dispatch trace does not depend on assumptions.

### E1.4 `refine`: simplification under assumptions

- A named rule pack (`src/core/rule-packs/refine.ts`) run by the rewrite engine to a
  bounded fixpoint.
- **Rules are trusted axioms**, like the isolation rule pack. The equivalence engine
  cannot prove them: it treats `abs`, `log` and radicals as independent atoms. Each
  rule has:
  - a documented proof and exact side condition;
  - a counterexample test;
  - the sampling property test, run inside the assumption region.
- **Every rewrite carries the left side's definedness requirements** into the result
  conditions. A rewrite never widens the domain: `(x^(1/2))^2` → `x` keeps
  `x >= 0`.

  | Rule | Rewrite | Side condition |
  |---|---|---|
  | `refine.sqrt-square` | `sqrt(u^2)` → `abs(u)` | `real(u)` |
  | `refine.abs-sign` | `abs(u)` → `u` | `real(u)` and `u >= 0` |
  | `refine.abs-sign` | `abs(u)` → `-u` | `real(u)` and `u <= 0` |
  | `refine.nth-root-power` | `nthRoot(u^n, n)` → `u` | odd `n`, `real(u)` |
  | `refine.nth-root-power` | `nthRoot(u^n, n)` → `abs(u)` | even `n`, `real(u)` |
  | `refine.exp-log` | `exp(log(u))` → `u` | `u > 0` |
  | `refine.log-exp` | `log(exp(u))` → `u` | `real(u)` |
  | `refine.log-product` | `log(a*b)` → `log(a) + log(b)` | `a > 0` and `b > 0`; only with `expandLogs: true` |
  | `refine.log-power` | `log(a^n)` → `n*log(a)` | `a > 0`, `real(n)` |
  | `refine.power-power` | `(a^b)^c` → `a^(b*c)` | `a > 0`, or `c` an integer literal (keeping `a^b`'s definedness requirements) |
  | `refine.sqrt-product` | `sqrt(a)*sqrt(b)` → `sqrt(a*b)` | `a >= 0` and `b >= 0` |

- The fixpoint is bounded by a new `LimitKind`, `refineSteps` (default 500), and
  exhaustion returns the `limit` kind.
- `refine(expression, {assumptions, mode, conditions, diagnostics, expandLogs})`.
  `assumptions` uses the E1.3 input form.

### E1.5 Exact radicals in presentation

- An exact numeric radical normalizer (`src/core/radicals.ts`):
  - `sqrt(12)` → `2*sqrt(3)`;
  - `nthRoot(54, 3)` → `3*nthRoot(2, 3)`;
  - `sqrt(8/9)` → `2*sqrt(2)/3`;
  - perfect powers become exact;
  - `1/sqrt(2)` → `sqrt(2)/2`;
  - integer logarithm ratios: `log(8)/log(2)` and `log(8, 2)` → `3`.
- **Scope:** only nonnegative rational radicands, in the real domain. BigNumber and
  Fraction configurations are handled.
- **Exact check:** cⁿ·m equals the radicand, compared in bigints, with the sign
  checked. Bounded trial division; a radicand above the bound is left unchanged.
- Followed by exact constant folding, so `(5 - sqrt(1))/2` becomes `2`.
- **Solver placement:** a dedicated presentation step, not `printSafe` (whose job is
  round-trip printing). It runs **before verification and deduplication**, so the
  verified value is the reported value and `sqrt(12)` / `2*sqrt(3)` duplicates merge.
  On by default, since the values are exactly equal.
- **Call sites, all of them, so deduplication never depends on which strategy
  produced a result:**
  - isolation terminals (`src/isolate.ts`, before `verify`);
  - the polynomial degree modules' candidate construction (linear, quadratic,
    cubic, quartic, numeric exact paths, before `solution()`);
  - trigonometric and compound-trigonometric family values, before family
    verification and canonicalization.
- Cubic and quartic construction certificates are left untouched.
- Also used inside `refine`.
- Expected churn: printed values in the isolation and polynomial snapshots change.
  The polynomial snapshot's numeric values must not change.

## Verification and release

- Each chapter passes the full `npm run check` gate and is one commit on `roadmap`.
- Epic close:
  - CHANGELOG `0.8.0`;
  - `docs/api.md` sections (assumptions, `refine`);
  - `docs/algorithms.md` (sign inference, refine axioms);
  - `public-api.json` and conformance fixtures;
  - an upgrade note.

## Risks

- **Unsoundness of sign rules or refine axioms.** Real domain only, exact leaves
  only, counterexample tests per rule, and the rational-sample property tests.
- **Performance.** `signOf` is budgeted and memoized. The benchmarks and the fuzz
  timeout show any regression.
- **Residual float path for closed constants** in `#fromValue`. Documented; exact
  evaluation is tried first. Follow-up: replace it with E4's certified comparator.
- **Snapshot churn masking regressions.** Diffs are reviewed by category in each
  chapter.
