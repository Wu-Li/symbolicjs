# Release 0.15.0: a fast refusal for irrational coefficients, then real odd roots

Requirements: [Spoke plan for #1203 and #1261](https://github.com/Wu-Li/spoke/blob/planning/implementation/issue-1203.md), "What the release has to supply" (R1 to R8, E3), at planning `8ea44941a`. Base: `351126a` (0.14.2). Principles below are [computational principles](computational-principles.md).

One branch, `feat/odd-roots-0.15.0`, with its own release commit. E1 is built first and touches `src/algebra/` only, so it can be released alone as 0.14.3 if E2 takes much longer.

This plan designs E1. **E2 and E3 get an amendment and a fresh review before any of their code is written.**

## E1: an irrational coefficient is refused at once

### What was observed

At `351126a`, `expand("(x+pi)^12")` takes 1.1 s and `expand("(x+pi)^16")` 4.0 s, and both end `unsupported` / `non-rational-coefficients`. A CPU profile puts nearly all of it in `core/structural-key.js`: the view's coefficients are unsimplified trees that grow with every multiplication, and each canonicalization keys the whole tree.

Over 895 pairs of operation and input, a value comes back when the constants cancel as polynomials (`(x+pi)^2 - 2*pi*x - pi^2`) or evaluate to zero in floating point. `(x+sqrt(2))*(x-sqrt(2))` is `unsupported`.

Today's cancellation is partly floating-point evaluation: `#constantEquals` drops a coefficient whose evaluation is 0. So `sqrt(12)*x - 2*sqrt(3)*x + x`, `tau*x - 2*pi*x + x`, `sin(0)*x + x` and `sqrt(11)*sqrt(11)*x - 11*x + x` give `x`, and `sqrt(2)*sqrt(2)*x - 2*x + x` does not. So does `(pi - 3141592653589793/10^15)*x + x`, which is wrong.

### Design: refuse only with a proof

`irrationalScreen` in `src/algebra/operations.ts`, called once inside the `try` of `run`, after whichever of the `algebra-variables` and `multivariate-unsupported` checks applies to the operation. It returns `unsupported('non-rational-coefficients')` or nothing. Nothing means today's code runs unchanged (P1, P7). It never supplies a value, a condition or a limit, and it does not rewrite the input.

1. A plain tree walk finds the constants. The screen applies only when the input holds **exactly one distinct atom**, which is `pi`, `e`, or `sqrt(n)` with `n` a positive rational literal that is not a square.
2. It is skipped when any other constant symbol, function call without a free symbol, or non-integer power occurs; when the atom occurs in **any** divisor or in the base of **any** negative power; when the atom, or a symbol inside it, is a generator of the operation (`variable` may name `e` or `pi`); when an atom-free constant subexpression has no `exactRationalValue`; when an assumption mentions the atom; or when `pi`, `e` or `sqrt` is rebound in the instance or scope.
3. The atom is replaced by one fresh symbol that collides with no symbol of the input, the assumptions, the scope or the configured names (P3). The screen builds the same view as the operation (`polynomial` for `expand`, `rational` otherwise) with that symbol as one more generator, under the caller's own limits.
4. It refuses only if every coefficient of that view is an exact rational and, for some monomial of the free symbols, the coefficient is provably irrational:
   - `pi`, `e` (transcendental): a term of positive degree in the atom survives;
   - `sqrt(n)`: after reducing `t^2 = n`, the coefficient of `t` is not zero.
5. Anything else (not polynomial, a limit) falls through.

Known limits, as slow as today: two atoms (`(x+pi+e)^16`), and an atom in a divisor (`(x/pi+1)^16`, `(x+pi)^16/(x+pi)`). A product of constants that outgrows the exact bound, or is rounded as a BigNumber, can still be dropped by today's arithmetic inside the screen's view. Such a row is not claimed as proven.

### Where an outcome differs from 0.14.2

- A `limit` met while computing coefficients becomes `unsupported` / `non-rational-coefficients`, which is the true reason.
- `(pi - 3141592653589793/10^15)*x + x` and its kind become `unsupported`. Today's `x` is wrong (P1). This departs from the letter of R2 and is told to the owner of #1261. It is not preserved.

### Budgets

Each view starts its own counters, and the screen does no `PolynomialWork`, so it takes nothing from the budget of the code after it (P2). The total work of one call can reach the screen's bound plus today's (P8). The benchmark measures one input that passes both.

### Impact

The five operations only. No type, shape or export changes.

**Bundle budgets (amendment, 2026-12-25).** An earlier draft said a few hundred bytes. Measured, the screen adds 2.8 KB minified (about 1 KB gzip) to every group that installs the operations, and `351126a` had 388 to 1,412 bytes of room. Proposed: raise five budgets in `scripts/verify-bundle.mjs` by 3,000 bytes each.

| Group | At `351126a` | With E1 | Budget | Proposed |
| --- | --- | --- | --- | --- |
| inequalities | 255,015 | 257,822 | 256,000 | 259,000 |
| analysis | 424,531 | 427,338 | 425,000 | 428,000 |
| systems | 262,588 | 265,395 | 264,000 | 267,000 |
| algebra | 195,288 | 198,095 | 196,000 | 199,000 |
| all | 543,612 | 546,419 | 544,000 | 547,000 |

Trimming cannot recover the 2,419 bytes `all` is over without removing guards or `sqrt(n)`; the remaining alternative is to drop E1.
 `docs/api.md` (the operations and limits sections) and `CHANGELOG.md` say that some `limit` results, and some wrong values, become `unsupported`. The release notes do not say R1 is met before the 200 ms ticket has measured it.

### Acceptance

- `test/fixtures/irrational-coefficients.json` holds kind, reason, limit, value and conditions of the five operations at `351126a` over `test/support/irrational-cases.ts`. After the change every entry is equal, except the rows named in the spec in advance: a `(x+pi)^6` row with `limits` that today limits and the screen does not, and `(pi - 3141592653589793/10^15)*x + x`. Both become `non-rational-coefficients`. `algebra-variables` rows stay.
- Mutations that must be caught: refusing whenever the atom occurs (`pi - pi`); dropping the divisor rule (`sqrt(11)/(x*(sqrt(11)*sqrt(11) - 11))`); dropping the generator rule (`e^2 - 1` with `variable: 'e'`); admitting any call (`sin(0)*x + x`); dropping the `t^2 = n` reduction (`sqrt(11)*sqrt(11)*x - 11*x + x`).
- `scripts/benchmark.mjs`: the five operations on `(x+pi)^p`, `(x+e)^p` and `(x+sqrt(2))^p` for p = 16, 24 and 32, the fraction operations over `(x+2)`, each bounded at 2 s in the commit gate, and one input that passes both the screen and today's code, `expand("(x + pi - pi)^32")`, bounded at 2 s. The 200 ms line of R1 is measured in a ticket of its own with its environment, for every row. A row that misses is profiled before anything else changes.

## E2: real odd roots

Meaning (P1, P5): for a literal or exactly evaluated exponent `p/q` in lowest terms with `q` odd and above 1, on an instance whose `pow(-1, exponent)` is the real `(-1)^p`, `x^(p/q)` is `sgn(x)^p * |x|^(p/q)` for every real `x`, and `x != 0` when `p < 0`.

### What 1ce632c does today (predictable instance, receipt `d803baf5`)

- Wrong: `domainOf` of `x^(1/3)`, `x^(2/3)`, `(x-1)^(2/3)`, `x^(-1/3)` excludes negative bases. `solveEquation` gives `contradiction` for `x^(1/3) =:= -2`, `2*x^(1/3) =:= -4`, `x^0.2 =:= -2`, `y =:= (-8)^(2/3)`, and only `8` for `(x^(1/3))^2 =:= 4`. `limit` of `x^(1/3)` at -8 and of `x^(-1/3)` from the left is `not-defined-near-point`, and two-sided `x^(-1/3)` at 0 is `+infinity`. `quadrature` and `definiteIntegral` answer `outside-domain`. `refine((x^(1/3))^3)` asks `x >= 0`.
- No rule or unsupported, which is honest: `solveInequality`, `series`, `solveSystem`, `solveRecurrence`; `x^(2/3) =:= 4`, `x^(-1/3) =:= 2`, `nthRoot(x, 3)` and `cbrt(x)` equations.
- A value: `integrate`, `differentiate`.

The specification of Wu-Li/spoke#1203 accepts its table's value or the engine's `unsupported` in every operation. So E2 repairs every wrong statement, adds the equation rules, and adds no other method.

### One classifier

`core/odd-root.ts`: `exponentKind(node, math)` returns
- `odd-root` (with `p`, `q`): `exactRationalValue` gives `p/q`, `q` odd above 1, and the instance's `pow(-1, evaluate(node))` is the real `(-1)^p`;
- `ambiguous`: `pow(-1, evaluate(node))` is a real number and the exact reading is not that odd root (as for `0.333333333333333`, or an exponent beyond the exact bound);
- `other`: everything else, including integers, even denominators, names, and every instance whose `pow` is not real there. **`other` behaves exactly as today (R8).**

### Sites

| Site | `odd-root` | `ambiguous` |
| --- | --- | --- |
| `core/definedness.ts` | no `nonnegative(base)`; `nonzero(base)` when `p < 0` as now | no change: it only adds conditions, and a condition never states an empty set by itself |
| `inequalities/domain.ts` (`power`) | only `nonzero` when `p < 0` | `decline('unsupported-function', ...)` |
| `solve/isolation/rules.ts` | one rule, first: `f^(p/q) = o  =>  f^p = o^q` (equivalent since `t -> t^q` is injective on the reals for odd `q`), requirement `nonzero(f)` when `p < 0`; the existing integer-power rules finish it, so an even `p` asks `o^q >= 0` and gives both signs | no rule matches: `no-rule` |
| `solve/isolation/rules.ts` | `nthRoot(f, n) = o` and `cbrt(f) = o`, `n` a positive integer literal: `f = o^n`, `o >= 0` for even `n` | - |
| `core/verify.ts` | already evaluates with the instance; a candidate of the right sign passes once definedness no longer asks `nonnegative` | a candidate is not `proven` |
| `real-analysis/limits.ts`, `taylor.ts` | guard `nonzero` (or none for `p/q > 1` where the derivative order allows), not `positive`; `realPower` already takes the odd root of a proved negative value | `unsupported` |
| `calculus/integrate.ts` | the power rule asks `nonzero` only when the result's exponent is negative, not `positive` | unchanged (asks `positive`) |
| `calculus/differentiate.ts` | `nonzero` when `p/q < 1`, not `positive`/`nonnegative` | unchanged |
| `core/canonicalize/engine.ts` power laws, `core/refine.ts` | a law applies to a base not proved nonnegative only when every exponent in it is an odd root or an integer; never through `exp`/`log` for a base not proved positive (R7) | unchanged |
| `definiteIntegral`, `quadrature` | through the domain walk; an exponent at or below -1 across a zero of the base stays divergent or `unsupported`, never a value | `unsupported` |

A site the observation or the code shows to behave otherwise than this table is brought back as an amendment.

### Impact

`solveEquation`, `solveSystem`, `domainOf`, `solveInequality`, `limit`, `series`, `integrate`, `differentiate`, `definiteIntegral`, `quadrature`, `refine` and the rewrite operations, all only for inputs with an odd root on a predictable instance. No public type changes. Bundles of every group with `core` grow; budgets are measured with E2 and re-baselined by their growth.

### Acceptance

- `test/odd-roots.spec.ts` on a `predictable: true` instance holds both tables of the Spoke specification: each row gives the listed value or `unsupported`, never `contradiction`, `does-not-exist`, `outside-domain` or a set that excludes a negative base where `pow` is real; equation rows give exactly the listed solutions. A row's set or value is compared with `pow` at sample points on both sides of 0. For `n` = 3 and 5, `x^(1/n)` never contradicts `nthRoot(x, n)`.
- `definiteIntegral("x^(-5/3)", "x", -1, 1)` is not a value.
- A record at `1ce632c` of the same operations over inputs without an odd root (integer, even-denominator and symbolic exponents), on a default and on a predictable instance, is unchanged; and on a default instance also over the odd-root inputs (R8).
- Mutations that must be caught: classifying by `exponent !== Math.floor(exponent)` alone (the even-denominator record); dropping the instance check (the non-predictable record); the isolation rule without `nonzero` for `p < 0`.

### Amendments from the E2 review (2026-12-25, library Architect: revise; all adopted as written, so no second pass)

These override the text and the table above.

1. **Classifier order.** Integer exact or evaluated exponent: `other`. `pow(-1, e)` missing, throwing or not a finite real: `other`. Exact reading `p/q`, odd `q > 1`, sign agrees: `odd-root`. Anything else: `ambiguous`. The configuration is read live.
2. **Definedness, `ambiguous`:** drop `nonnegative`, keep `nonzero` for a negative exponent (a disproven condition would state a contradiction). **Verify (R5):** a closed candidate that the instance evaluates to a finite real is accepted; that never proves a complete set.
3. **Isolation:** `isolate.reciprocal-root-power` excludes `odd-root` and `ambiguous` explicitly. The new rule asks `nonzero(o)` when `p < 0`, and for `p = ±1` emits `f = o^q` or `f = 1/o^q` directly. Mutation "without nonzero" is aimed at `p = -1`.
4. **`isolate.exponential`:** on an instance with real odd roots, no rule when the base is exactly zero or negative. `(-8)^x =:= -8` on default instances is a separate issue.
5. **`nthRoot(f, n)` and `cbrt(f)` rules** act on default instances too: a named exception to R8. `test/isolation-rules.spec.ts` changes its no-rule row for `nthRoot(x, 3)`.
6. **Calculus:** `calculus/derivative.ts` (185-200) asks `nonzero` for `p/q < 1`, nothing above 1. `calculus/integrate.ts` `domain()` (198-202) as well as `power()`. `calculus/integration-evaluator.ts` (52) uses the signed root. `ambiguous` in `integrate` and `differentiate`: `unsupported`.
7. **Taylor and limits:** guard `nonzero` for every odd root. A classified power with a nonzero value that is not proved of one sign is `value^(p/q)`, outside the `realPower` path that `nthRoot` shares.
8. **`core/refine.ts`:** `refine.power-power` needs only definedness when every exponent is an integer or odd root, and declines for `ambiguous`. The canonicalizer row is definedness only.
9. **Acceptance:** two-sided `x^(-1/3)` at 0 may be `does-not-exist`, never `not-defined-near-point`. Rows added: `y =:= x^a` with `a` as `1/3` and `0.3333333333333333` at `x = -8`; `y =:= (-8)^0.333333333333333`; `x^0.333333333333333` in each operation; `(-8)^x =:= -2`; `x^sqrt(4) =:= 9` on a default instance; the series of `a^(1/3)*x`; `integrate("x^(1/3)")` without `x > 0`; `quadrature` across 0; `singularities` and `criticalPoints` of `x^(1/3)`; predictable BigNumber and Fraction instances unchanged.
10. **Also affected:** `singularities`, `criticalPoints`, `monotonicity`, `convexity`, `numericSolve`, `solveAll`, `isolateEquation`, `implicitDerivative`, `definedness`. Documents: `docs/api.md` (the domain of `x^(1/3)`), `docs/roadmap/epic-4-real-sets-and-inequalities.md`, the header of `inequalities/domain.ts`, `CHANGELOG.md`. Unread by the reviewer and to be searched while building: `solve-all.ts`, `parametric.ts`, `trigonometric.ts`, `calculus/implicit.ts`, `calculus/vector.ts`, `polynomial.ts`; and whether `pow` exists in the lean installs.

### Found while building E2

- An exponent with no exact reading (`pi`, `sqrt(2)`) is `other`, not `ambiguous` as amendment 1 reads: a predictable `pow` gives such a base a real number through a fraction approximation, and the engine's answers for `x^pi` must stay as they are (R8).
- Budgets, E2 adding about 2 KB where `core` or isolation is bundled: inequalities 261,000, analysis 432,000, algebra 201,000, solver base 181,000, base + isolation 196,000, base + numeric 188,000, all 553,000.

## E3: algebra limits for `differentiate` and the inequality domain

### Measured (ticket `86317c88`, `predictable` instance, `q = 1/(x+y+z+a+b+c)^100`, three runs)

| Call | `351126a` | `6a2e4fb` |
| --- | --- | --- |
| `differentiate(q, "x")` | 17.2 to 19.7 s | 17.0 to 20.0 s |
| `domainOf(q, "x")` | over 120 s | over 120 s |
| `solveInequality(q > 0, "x")` | 4 ms, `unsupported` | 4 ms, `unsupported` |

Above 200 ms, so E3 is built. E2 changed neither.

### Cause (read)

The time is in algebra views that take no limits and only serve conditions or obligations: `isGenericCondition` (`solve/conditions.ts`) and `identicallyZero` (`calculus/differentiate.ts`) call `algebra.rational` on `(x+...)^100`, and `reduce` (`inequalities/domain.ts`) calls `algebra.polynomial` on each obligation.

### Change

- `limits` of `differentiate`, the operations that share `createContext` (implicit and vector calculus), `domainOf` and `solveInequality` also accept the keys of `AlgebraLimits`, checked as nonnegative safe integers. The other keys and their checks are as they are.
- The given keys, and only those, go as `algebraLimits` to every algebra view those operations build for a condition or an obligation: `identicallyZero`, `isGenericCondition` (`projectResult`, `domain.ts`, `solve-inequality.ts`, `monotone.ts`) and `reduce`.
- A view that meets a limit decides nothing: `identicallyZero` and `isGenericCondition` answer false, so the condition is listed under `conditions` and not under `assumed`, which claims less; `reduce` gives `{kind: 'limit'}` as it does today for a view limit. No value changes.
- Without the keys every call does what it does today. No default changes (R8). The other callers of `isGenericCondition` (refine, the solver) are not touched.

### Acceptance

`test/algebra-limit-keys.spec.ts`: with `{maximumMonomials: 33}`, `differentiate(q, "x")` gives the expression it gives without (compared for the exponent 3, where both are quick) and the condition under `conditions`; `domainOf(q, "x")` is `limit`; `gradient` accepts the key; `solveInequality` accepts it; a negative or fractional value and an unknown key are `RangeError`. Timing by ticket: `differentiate` and `domainOf` of `q` with that key under 200 ms; if a view outside this list still runs long, it is added here.

## Delivery

Each part is its own commit, each through the full `npm run check` gate. The release commit sets 0.15.0. The pull request says it must not be merged from the builder's session: the developer merges it.

## Review record

2026-12-25, library Architect (claude, opus, high). Pass 1: revise, all findings adopted. Pass 2: revise with four changes and five smaller amendments, all adopted as written; the reviewer asked for no third pass in that case. Pass 3, the budget amendment: approved, with three edits, all made.

Code review of c73077b (same reviewer): revise. A throw on a Fraction instance, and false refusals from BigNumber rounding and from constants outside the exact bound. Fixed: the atom check is caught, BigNumber constants other than safe integers skip the screen, constant subexpressions must be exact as a whole, and a bound on coefficient size skips it above 4,000 bits. Recommendation taken: the walk is linear.
The review's fixes add 0.7 KB. `analysis` (427,998) and `all` (547,079) no longer fit comfortably, so those two budgets become 429,000 and 548,000.
Second pass of the code review: revise, one change (an exponent the views round, `7+1e-20`). Adopted as written: only a literal integer exponent is judged. The reviewer asked for no third pass if the full gate passes.

### Amendments from the E3 review (2026-12-25, library Architect: revise; all adopted)

- `domainOf` has one generator, so `maximumMonomials` alone does not bound it when the other symbols are parameters. Its acceptance and timing use `{maximumMonomials: 33, maximumRebuildNodes: 200}`, measured; `docs/api.md` says so.
- Only `domainOf` and `solveInequality` accept the keys among the users of the domain validator, which still returns the work number. `criticalPoints`, `monotonicity` and `convexity` pass them on to `createContext` and so accept them too.
- `maximumNodes`, `maximumDepth`, `maximumMonomials` and `maximumRebuildNodes` must be positive. The public `..._LIMIT_DEFAULTS` hold no algebra key.
- Where `identicallyZero` meets a limit, an `unsupported` becomes an expression with a condition that can never hold.
- Built: ticket `dc04d28b` gives, with those keys, `differentiate` 105, 50 and 39 ms and `domainOf` 207 (first call, cold), 157 and 131 ms, `limit`. The `systems` budget grew to 268,000 (267,077 bytes) and `calculus` to 170,000 (169,566).
- The `domainOf` line of 200 ms is met warm (157 and 131 ms) and missed on the first call (207 ms).
- E3 code review: a rational whose numerator or denominator leaves binary64 is no longer folded, and the odd-root rules need a normal double. The fold is shared, so a default instance's `x^(1/101) =:= 1.2345` also answers `finite` now: a named exception to R8.
