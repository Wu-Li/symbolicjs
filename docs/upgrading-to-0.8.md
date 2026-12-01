# Upgrading to symbolicjs 0.8

0.8 adds sign reasoning, caller assumptions, `refine` and exact radical
presentation. Results stay compatible in shape; some change in content. A
consuming application (Spoke) should review the items below.

## New

- **`SolveOptions.assumptions`**: relation strings or nodes (`'m > 0'`,
  `'0 < x < 1'`, joined with `and`), or solver conditions. Conditions the
  assumptions prove disappear. Candidates contradicting an assumption about the
  target are removed, so physical quantities no longer need filtering after the
  fact. Contradictory assumptions throw `RangeError`; `=`, `or` and `not` throw
  `TypeError`. See `docs/api.md`, *Assumptions*.
- **`math.refine(expression, options?)`**: simplification under assumptions,
  returning the shared `ExpressionResult` (`value`, `conditions`, `assumed?`).
  See `docs/api.md`, *refine*.
- **Experimental registry facets** for sign, monotonicity, range and continuity.

## Behaviour changes

- **Printed solution values are reduced exactly.** `x^2 = 12` prints
  `±2*sqrt(3)`, `4/2` prints `2`, and `log(8, 2)` prints `3`. Values are
  unchanged. Code that compares printed strings should compare values instead.
- **Fewer conditions.** Sign inference proves facts such as `1 + a^2 > 0` and
  `a^2 >= 0`, so `(1 + a^2)*x = b` is complete and quadratic roots no longer
  carry `nonnegative(a^2)`.
- **Some conditions on numeric constants appear.** The predicate engine no longer
  proves properties of closed expressions from rounded evaluation, so a condition
  such as `positive(sin(1))` is kept rather than silently discharged.
  `sin(1) > 0` is undecided until a rule proves it.
- **Name collisions throw.** Installing symbolicjs into an instance that already
  defines a different function of the same name now throws `TypeError` instead of
  keeping the foreign function.
- **Verification sampling respects assumptions.** With `x > 0` assumed, a negative
  sample is no longer counted as a counterexample.

## Upgrading an application (Spoke)

1. Pass the application's known facts (for example positive masses and lengths)
   as `assumptions` instead of filtering roots afterwards. Include the assumptions
   in any cache key for solve results.
2. Compare solution values numerically or by equivalence, not by printed string.
3. Expect occasional conditions on numeric constants. Display them like any other
   condition.
4. Re-solve results saved by 0.7 if their printed values are shown to users.
