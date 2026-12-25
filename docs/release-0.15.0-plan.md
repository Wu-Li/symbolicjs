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

## E2: real odd roots (to be designed)

Meaning: for an exponent `p/q` in lowest terms with `q` odd and above 1, on an instance whose `pow` returns the real root (`predictable: true`), `x^(p/q)` is `sgn(x)^p * |x|^(p/q)`, and `x != 0` when `p < 0`. Sites found so far: `core/definedness.ts` (binary64 exponent, asks `nonnegative(base)`), `inequalities/domain.ts` (`power`), `solve/isolation/rules.ts` (no rule for `f^(p/q)`, `nthRoot`, `cbrt`), `core/verify.ts`, `real-analysis/limits.ts` and `taylor.ts`, `calculus/integrate.ts` (asks a positive base), `core/canonicalize/engine.ts` (power laws).

## E3: algebra limits for `differentiate` and the inequality domain

Measured first. Built only if `differentiate("1/(x+y+z+a+b+c)^100", "x")`, or the same quotient in `solveInequality` or `domainOf`, takes more than 200 ms.

## Delivery

Each part is its own commit, each through the full `npm run check` gate. The release commit sets 0.15.0. The pull request says it must not be merged from the builder's session: the developer merges it.

## Review record

2026-12-25, library Architect (claude, opus, high). Pass 1: revise, all findings adopted. Pass 2: revise with four changes and five smaller amendments, all adopted as written; the reviewer asked for no third pass in that case. Pass 3, the budget amendment: approved, with three edits, all made.

Code review of c73077b (same reviewer): revise. A throw on a Fraction instance, and false refusals from BigNumber rounding and from constants outside the exact bound. Fixed: the atom check is caught, BigNumber constants other than safe integers skip the screen, constant subexpressions must be exact as a whole, and a bound on coefficient size skips it above 4,000 bits. Recommendation taken: the walk is linear.
The review's fixes add 0.7 KB. `analysis` (427,998) and `all` (547,079) no longer fit comfortably, so those two budgets become 429,000 and 548,000.
Second pass of the code review: revise, one change (an exponent the views round, `7+1e-20`). Adopted as written: only a literal integer exponent is judged. The reviewer asked for no third pass if the full gate passes.
