# Upgrading to symbolicjs 0.7

0.7 changes how solve results report parameter conditions. Most consumers only need
to read one new field. This note lists every behaviour change, then the changes a
consuming application (written against Spoke's adapter, but applicable to any) should
make.

`^0.6.x` does not match 0.7.0, so an application upgrades only by changing its
dependency range.

## What changed

### Generic solutions by default

Solvers now return the *generic* solution set, like Mathematica's `Solve`:

| Equation, target | 0.6 | 0.7 default |
|---|---|---|
| `F = m*a`, `a` | `partial` (`verification-inconclusive`), `F/m` with `nonzero m` | `finite`, `F/m` with no conditions, `assumed: [nonzero m]` |
| `x = y + 2`, `y` | `partial` (`verification-inconclusive`) | `finite`, `x - 2` |
| `x = y^2`, `y` | `partial`, candidates `inconclusive` | `finite`, `±nthRoot(x, 2)`, each with `nonnegative x`, `proven` |
| `x/a = b`, `x` | `finite`, `a*b` with `nonzero a` | `finite`, `a*b` with no conditions, `assumed: [nonzero a]` |
| `y = 3x^2 + 2x + 1`, `x` | `partial` | `finite`, two roots with `nonnegative` discriminant |

Over 20 everyday literal equations solved for every symbol (50 solves), 0.6.0
returned 36 `partial` results. 0.7 returns 50 `finite` results.

### The `conditions` option

`SolveOptions.conditions?: 'generic' | 'all'`, default `'generic'`.

- **`'generic'`**
  - Removes generic conditions, which are zero and nonzero conditions on a rational
    function of the parameters that is not identically zero:
    - generic `nonzero` conditions are removed from solutions and families;
    - solutions and families that hold only under a generic `zero` condition are
      omitted (for example, the symbolic cubic's `D = 0` branches);
    - excluded generic cases are dropped.
  - Each removal is listed in the result-level `assumed`.
  - Sign and domain conditions (`nonnegative`, `positive`, `defined`, and so on)
    always stay on the solution.
- **`'all'`** keeps every condition on its solution and lists the parameter cases
  that are not covered in `excluded`. A result whose only gap is an excluded case
  is `partial` with reason `degenerate-case-excluded`. Use this mode to keep
  0.6-style conditions.

### New result fields and reason

- **`assumed?: Condition[]`** on `finite`, `parametric` and `partial` results. It
  is present only when something was dropped. The result is complete where every
  `assumed` condition holds.
- **`excluded?: ExcludedCase[]`** on `partial` results, where
  `ExcludedCase = {conditions: Condition[]}` (for example `[zero m]`). In 0.7 it is
  recorded for isolation and polynomial solving only.
- **New `UnsupportedReason` value: `'degenerate-case-excluded'`.**
  `verification-inconclusive` now means a candidate really is unproven. It is no
  longer reported for candidates that verified.
- **Non-generic exclusions** still make the result `partial` with
  `degenerate-case-excluded`, in either mode. Examples are `abs(m) - m` and
  `sin(m)`. An exhaustive `switch` over `UnsupportedReason` therefore needs the new
  case.

### Other behaviour changes

- Symbolic radical candidates verify as `proven`. These include `±nthRoot(x, 2)`,
  the symbolic quadratic formula, and `y^2` for `sqrt(x) = y`.
- In generic mode, the symbolic cubic's zero-discriminant (repeated-root) branches
  are omitted.
- `math.isolateEquation`, `math.polynomialSolve`, `math.trigonometricSolve` and
  `math.compoundTrigonometricSolve` honour the option exactly as `solveEquation`
  does.
- `math.materializeSolutions` and `mergePartialSolveResults` keep `assumed` and
  `excluded`.
- New types: `ConditionsMode`, `ConditionDisclosure`, `ExcludedCase`.

## Upgrading an application (Spoke)

References are to `src/app/services/computer/symbolic-solver.service.ts` in Spoke.
The adapter is the only place that needs to change.

1. **Choose the mode in one place.** Pass the `conditions` option from the adapter,
   so the console, formulas and views agree. Recommended: leave the default
   `'generic'`.

2. **Treat `assumed` as result-level conditions.** In `normalize` (around line
   465), map `result.assumed` into the normalised result's `conditions` for
   `finite`, `parametric` and `partial` results. `bindSolutions` already merges
   `result.conditions` with each solution's conditions (around line 137). Binding
   `m = 0` into `F / m` is then still rejected. **Without this step, the binder
   would accept candidates the library has assumed away.**

3. **Keep the fields through the `nthRoot` wrapper.** The result rebuilt around
   lines 425–434 must spread `assumed`, and `excluded` for `partial` results. It
   should also use the library's reason, not `'verification-inconclusive'`, when it
   downgrades to `partial`.

4. **Update the candidate filter.** In `solutionExpressions` (around line 109),
   treat `degenerate-case-excluded` like `verification-inconclusive`, so these
   conditional symbolic formulas are still shown. Non-rational exclusions
   (`sin(m)`) still arrive as `partial` with this reason in generic mode. Without
   this change, Spoke would start hiding candidates it shows today.

5. **Update the messages.** In `resultMessage` (around lines 262–271):
   - Show the generic assumption for `finite` and `parametric` results that carry
     `assumed`, for example "Assumes m ≠ 0." Today the message is empty when the
     solutions themselves carry no conditions.
   - Keep the incomplete-set message for `partial`. It now appears only when
     something really is incomplete.
   - When a generic formula is rejected at binding (for example `m = 0`), say that
     the formula does not apply at that value, not that there is no solution.

6. **Keep `complete: true` for generic results.** A generic `finite` result is
   complete within its declared scope, and `assumed` is that scope. The message in
   step 5 shows the label.

7. **Re-solve saved results.** `solveResults` are persisted
   (`src/app/core/models/equation.model.ts:15`). Records solved by 0.6 are `partial`
   where 0.7 gives `finite`. Re-solve them on load, or label them as produced by
   the older solver. Do not mix them silently.

8. **Include the mode in cache keys.** The `conditions` mode changes the result. Any
   cache key or stored record of a solve must include it.

9. **Tests to add in the application:**
   - `F = m*a` for `a` gives `F/m`, with the message "Assumes m ≠ 0".
   - Binding `m = 0` is rejected.
   - `x = y^2` for `y` shows both roots, each with its `x ≥ 0` condition.
   - `(abs(m) - m)*x = 1` is still `partial`, and its candidate is still shown.
   - A saved 0.6 `partial` record is re-solved, or labelled, on load.
