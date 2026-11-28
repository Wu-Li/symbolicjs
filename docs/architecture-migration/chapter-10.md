# Chapter 10 — Polynomial and rational handling over shared algebra views

## Status

10a (shared representation at parity) is complete on `roadmap`. 10b (module
separation) is next.

## 10a: shared representation

### Impact map

- `src/polynomial.ts`:
  - The residual `N_l·D_r − N_r·D_l` is built by the shared sparse-polynomial view,
    whose coefficient arithmetic is exact. The private `Map`-based `#add`,
    `#multiply`, and `#normalize` are removed. The legacy budget units for those
    steps are still charged.
  - Formulas consume the degree→coefficient object derived from the shared view.
  - Negating a finite numeric constant folds exactly, so `-(-6)` is built as `6`.
  - Solution values pass through `printSafe`.
- `src/kernel.ts`: `simplify()` returns trees that contain tiny nonzero constants
  unchanged. MathJS `simplifyCore` treats them as zero (`simplifyCore(1e-17 * 1)`
  is `0`).
- `src/core/presentation.ts`: `printSafe` parenthesizes constants whose printed form
  would re-parse differently as an operand: negative power bases, Complex values,
  and non-integer Fractions. Applied to polynomial and isolation solutions.
- MathJS dependency boundary: `ParenthesisNode` is an explicit adapter dependency
  (used by `NodeBuilder.parenthesis()`).

### Findings

- **Tiny coefficients dropped.** `x^2 + 1e-17*x = 0` returned only `0`: the
  private residual arithmetic passed `1e-17 * 1` through `simplifyCore`, which
  returned `0`. Both roots are now returned. The same `simplifyCore` behaviour could
  change any solver's returned value after verification; the kernel guard prevents
  that.
- **Printed solutions that do not round-trip.** Quadratic roots printed as
  `(--5 - sqrt(-5 ^ 2 - 4 * 6)) / 2`, which re-parses to `2.5 - 3.5i`. They now
  print as `(5 - sqrt((-5) ^ 2 - 4 * 6)) / 2`.

### Verification

`test/polynomial-parity.spec.ts` dual-runs a frozen copy of the legacy engine over
253 cases (`test/fixtures/polynomial-parity.json`: permanent fixtures and every
literal polynomial call in the suite, in both domains). Semantics (kind, counts,
exactness, verification, conditions, multiplicity, reason) and numeric solution
values match for every case, and every printed value re-parses to its node's value.
Presentation differs in 20 cases, all from exact constant folding or print-safe
grouping (for example `(7 - 1) / 2` → `6 / 2`).

### Known limitation (unchanged)

The numeric cubic path clusters roots closer than the solver tolerance:
`x^3 + 1e-17*x^2 = 0` reports one approximate root near `-3.3e-18` rather than the
double root 0 and the simple root −1e-17. This is the numeric approximation policy,
not the shared representation.

## 10b: module separation

Not started.
