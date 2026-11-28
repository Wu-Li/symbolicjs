# Chapter 12 — Trigonometric and compound normalization over shared services

## Status

Complete on `roadmap`.

## Impact map

- `src/trigonometric.ts` (isolated circular and inverse-circular equations):
  - The three degree-1 polynomial solves used as analysis (atom value, inverse
    branch, periodic branch) are replaced by the shared affine view. A zero or
    non-affine coefficient still yields `unsupported-trig-form`, and the
    polynomial-degree budget is still charged.
  - The trig call is bound to a fresh symbol through shared hygienic atom binding
    (`freshSymbolName`, `replaceSubtree`) instead of an ad hoc placeholder loop.
  - Circular-function facts (inverse, period multiple, boundedness, parity) live
    in the instance-local symbolic registry. `CIRCULAR_FUNCTIONS` and
    `CircularFunctionDefinition` remain as compatibility exports of the defaults.
    Membership, inverse detection, and the period read the instance registry.
  - The coefficient condition `a ≠ 0` is added only when the definedness
    conditions do not already imply it.
  - The solver no longer depends on `polynomialSolve`.
- `src/compound-trigonometric.ts`:
  - The private `#rewriteNode` identities are the shared compound rule pack,
    applied per node through the rewrite engine. The pass, budget, and fixed-point
    structure are unchanged, and a cheap structural pre-filter skips nodes no rule
    can match.
  - The polynomial-in-one-atom case binds the atom hygienically. It still uses the
    polynomial solver, because it solves a polynomial in the atom (degree up to 3),
    not merely analyses it.
  - Amplitude-phase construction already uses the shared arbitrary-basis linear
    form (Chapter 5).
- `src/core/rule-packs.ts`: the compound pack gains the two safe cancellation
  identities, `arithmetic.additive-inverse` (`u + (-u) = 0`) and
  `arithmetic.subtract-self` (`u - u = 0`).
- `src/core/semantic-engine.ts`: `nonzero(p / q)` reduces to `nonzero(p)` and
  `nonzero(q)` (rule `nonzero-quotient`).
- `src/core/registry.ts`: `CircularSemantics`, validated and frozen per entry,
  with `DEFAULT_CIRCULAR_SEMANTICS` installed in every default registry.

## Verification

- `test/trigonometric-parity.spec.ts`: 88 isolated cases (fixtures, every literal
  trig solve in the suite, and generated affine, inverse, and reciprocal cases).
  Semantics, family values at two bindings, and condition kinds match the frozen
  legacy engine exactly.
- `test/compound-trigonometric-parity.spec.ts`: 60 compound cases, with one
  accepted divergence. `sin(x) + (-sin(x)) + tan(x) = 1` is now solved. The
  legacy cancellation check was parenthesis-sensitive and missed `(-sin(x))`; the
  shared matcher treats parentheses transparently. This applies an existing
  identity and adds no equation family.
- `test/trigonometric-semantics.spec.ts`: registry metadata, its validation, the
  quotient rule, the cancellation rules, and hygiene when a caller's equation uses
  the internal atom names.
- Benchmarks, measured against the previous commit in the same session:
  isolated-trigonometric about 870 ms against 2,200 ms; elementary-corpus and
  quartic-construction unchanged.

## Deliberately unchanged

- Periodic branch formulas remain written per base function (`sin`, `cos`,
  `tan`, with reciprocals mapped onto them). The registry supplies the metadata
  but does not drive the formulas.
- Mixed-frequency equations remain unsupported.

## Exit gate

Trigonometric solving uses shared affine views, hygienic atom binding, the
instance registry, the shared rule pack through the rewrite engine, and shared
verification. The full `npm run check` gate passes through the pre-commit hook.
