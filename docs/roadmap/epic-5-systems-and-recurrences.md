# Epic 5: systems, exact elimination and recurrences

**Survey rows:**
- "Systems of elementary algebraic equations" (2 → 4)
- "Exact elimination over rational and finite fields" (1 → 5; rational only)
- "Difference equations and discrete dynamical systems" (1 → 4; linear
  constant-coefficient only)
- As a by-product: "Vector spaces, bases, kernels and images"

**Review:** architect review 1 adopted. The binding *Review decisions* below override the chapter text where they differ.
**Release:** 0.12.0. **Depends on:** E2 (univariate core and gcd, rational
functions). Runs after E4.

## Goal

1. Exact linear algebra over ℚ and over ℚ(parameters), with honest pivot
   conditions.
2. `solveSystem` for linear systems and for nonlinear systems solvable by
   triangular substitution.
3. Resultant-based elimination of two polynomial equations.
4. Closed forms for linear constant-coefficient recurrences.

## Non-goals

- Gröbner bases.
- Positive-dimensional nonlinear solution sets beyond linear parameter families.
- Finite fields.
- Numeric linear algebra (MathJS has it).
- Nonlinear recurrences.
- Variable-coefficient recurrences.

## Public API (fixed in this plan)

All names below are free in MathJS 15.2. MathJS keeps its numeric `det`, `inv` and
`lsolve`.

The matrix functions are in the `symbolicjs/algebra` group. `solveSystem` and
`solveRecurrence` live in the top-level `symbolicjs/systems` group, which depends on `solve`
and `algebra`.

| Name | Returns |
|---|---|
| `rref(matrix, options?)` | `ExpressionResult` with matrix-valued `value` and `pivots` on success |
| `rank(matrix, options?)` | `{kind: 'value', value: number, conditions, assumed?}` |
| `nullspace(matrix, options?)` | `ExpressionResult` with an `ArrayNode` of basis vectors |
| `determinant(matrix, options?)` | `ExpressionResult` with the exact determinant |
| `inverse(matrix, options?)` | `ExpressionResult` with the exact matrix under `nonzero(determinant)` |
| `solveSystem(equations, targets, options?)` | `SystemResult` |
| `solveRecurrence(recurrence, sequence, index, options?)` | `RecurrenceResult`; the options include `initial: Record<number, value>` |

The `matrix` argument is an array of arrays (or a MathJS matrix) of MathNodes,
strings or numbers.

`SystemResult` is a separate union from `SolveResult`:

```ts
{kind: 'finite', targets, solutions: [{values: Record<target, MathNode>, conditions, verification}], assumed?}
  | {kind: 'parametric', targets, families: [{values, parameters: ContinuousParameter[], conditions, verification}], assumed?}
  | {kind: 'identity' | 'contradiction', targets, conditions, assumed?, excluded?}
  | {kind: 'partial', targets, solutions, families?, reason, excluded?}
  | {kind: 'unsupported' | 'limit', ...}
```

`ContinuousParameter` is `{name, domain: 'real'}`. Its names are allocated
hygienically, as integer parameters are.

`RecurrenceResult` is:

```ts
{kind: 'closed-form', value, index, parameters, conditions, assumed?}
  | {kind: 'unsupported' | 'limit', ...}
```

Without initial values, the closed form contains constants `C0…`, which are
reported as parameters.

## Chapters

### E5.1 Fraction-free elimination

- Bareiss elimination over entries that are rational functions of the parameters,
  using E2's gcd to keep entries reduced. Exact rationals for numeric entries.
- Pivot choice:
  - a pivot proven nonzero (sign facts, E1) is used directly;
  - an unproven pivot qualifies for generic disclosure only under the parameter
    rule in decision 2. Carry remaining cases explicitly.
- `rref`, `rank`, `nullspace`, `determinant` and `inverse`.
- Tests:
  - exact identities on rational matrices, including A·inverse(A) = I wherever the inverse is defined;
  - the symbolic 2×2 inverse with `nonzero(a*d - b*c)`;
  - rank of diag(1, a) is two under a ≠ 0 and one at a = 0. The fixed first pivot alone cannot certify rank one.

### E5.2 Linear systems

- `solveSystem` recognizes when every equation is linear in the targets (sparse
  linear views) and builds the augmented matrix.
- Results from E5.1:
  - a unique solution gives `finite`;
  - an underdetermined system gives `parametric`, with continuous parameters for
    the free variables;
  - an inconsistent system gives `contradiction`.
- Each solution is verified by substituting into every equation (shared verifier).
- Tests: a 3×3 unique system, an underdetermined line, an inconsistent system, and
  a symbolic 2×2 with an excluded determinant case.

### E5.3 Nonlinear systems by triangular substitution

1. Repeatedly pick an equation in which some target occurs once, isolate it
   (isolation engine), and substitute it into the remaining equations.
2. Then solve the univariate remainder with `solveEquation`.
3. Back-substitute and branch over the candidates, within the `branches` and
   `candidates` budgets.

- Every final solution is verified in all of the original equations. Repeat with
  equations permuted and free symbols consistently renamed. Compare solution sets
  modulo fresh parameter names, conditions and completeness, including a tight
  branch budget that cannot produce a complete surviving subset.
- Without a single-occurrence equation, try the E5.4 resultant on two equations;
  otherwise the result is `unsupported`.
- Tests:
  - the circle and line `x^2 + y^2 = 25`, `x + y = 7`;
  - `x*y = 6`, `x + y = 5`;
  - an exponential and linear pair;
  - an inconsistent nonlinear pair.

### E5.4 Resultant elimination for two equations

- The Sylvester resultant of two polynomials in the eliminated variable, computed
  with exact Bareiss determinants and bounded by size.
- The roots of the univariate resultant (via `solveEquation` and E2) give
  candidates, which are back-substituted and verified.
- `resultant(p, q, variable)` is internal only in this epic.
- Tests: two conics, and spurious resultant roots rejected by verification.

### E5.5 Linear constant-coefficient recurrences

- Input: an equation in `a(n + k)` terms, for example
  `a(n+2) =:= a(n+1) + a(n)`, optionally with forcing that is polynomial in `n`
  times `r^n`.
- Method:
  1. Find the roots of the characteristic polynomial (E2), with multiplicity, which
     give the homogeneous basis `n^j * r^n` for nonzero roots. A zero characteristic
     root can admit an initial transient. Return `unsupported` when this basis
     cannot represent the initial data, including in a general family.
  2. Find a particular solution by undetermined coefficients, solved through E5.2.
  3. Apply the initial values through E5.2.
- Complex characteristic roots give real forms (`ρ^n * cos(nθ)`) when they are
  exact. Otherwise the result is `unsupported`.
- Verification: the closed form is substituted back into the recurrence and proven
  symbolically, and the first terms match the initial values exactly.
- Tests: Fibonacci (Binet form), `a(n+1) = 2*a(n) + 1`, a repeated root, and
  forcing `n*2^n`.

## Verification and release

- Full gate per chapter.
- Epic close:
  - CHANGELOG `0.12.0`;
  - `docs/api.md` "Systems and linear algebra" and "Recurrences";
  - `docs/algorithms.md` (Bareiss, triangular substitution, resultants,
    characteristic method);
  - conformance fixtures;
  - bundle budgets.

## Risks

- **Pivot conditions multiply.** Normalize them through the kernel and present
  generic ones as `assumed`.
- **Branch explosion in substitution.** It is budgeted, and the budget reports
  `limit`.
- **Spurious resultant roots.** Verification is mandatory, and no unverified
  candidate is returned as `finite`.
- **Continuous parameters are a new concept.** Keep them a distinct type from the
  integer parameters of trigonometric families.

## Review decisions (binding)

1. **Triangular substitution: an exclusion involving a target is a branch, never an
   assumption.**
   - A condition or excluded case that mentions a target is never generic.
   - Its zero case becomes its own branch, substituted into the remaining equations
     within the branch budget. `x*y = 0, x + y = 1` keeps (1, 0).
   - **Completeness** requires that every isolation step was complete, every
     univariate remainder solve was complete, and every branch was explored.
     Otherwise the result is `partial`.
   - The definedness conditions of isolated expressions are carried through
     substitution, and final verification in all the original equations stays
     mandatory.
   - Positive-dimensional nonlinear remainders give `unsupported`.
2. **Pivots:**
   - A symbolic pivot is generic only under `isGenericCondition`, after E1.5
     normalization. Any other unproven pivot becomes an excluded case, and the result
     is `partial` in either mode. Atoms are not assumed independent: with
     `s = sqrt(a)`, `s^2 - a` is identically zero.
   - Conditions come from the result, not the pivot trail:
     - **nonsingular square systems:** the definedness of the solution values plus
       `nonzero(det)`;
     - **rank r:** a nonzero minor of order r proves a lower bound. Certify the
       upper bound too, e.g. by exact elimination with a proven zero trailing
       block. Intersect the hypotheses of both certificates. Use the trivial
       dimension bounds where applicable, including rank zero.
   - Pivots proven nonzero (numeric first) are preferred.
   - `identity` and `contradiction` system results carry `assumed?` and `excluded?`:
     `x + y = 1, x + y = a` is a contradiction only for a ≠ 1.
3. **Shapes:**
   - `determinant`, `inverse`, `rref` and `nullspace` return the shared
     `ExpressionResult`, with matrices and vectors as `ArrayNode` values. `rref` adds
     `pivots`. A successful `rank` result has kind `value` and an integer value.
   - There is no `toMatrix`. Each operation has `unsupported` (for example a
     non-square input) and `limit` cases.
   - `RecurrenceResult` uses `value`.
   - `SystemResult` families carry `verification`, and every kind that carries a
     solution set has `assumed?`.
   - **Roadmap amendment:** the shared `ExpressionResult` gains
     `excluded?: readonly ExcludedCase[]`, present only in `'all'` mode.
4. **Resultants:**
   - **Res ≡ 0** (a shared factor) gives `unsupported`.
   - **Extraneous roots** are removed only on proof that the original real system
     fails. A degree drop at a specialized x is a reason to inspect both equations.
   - **Completeness** needs both univariate solves to be complete and every candidate
     pair to be decided. An inconclusive pair makes the result `partial`; record the unresolved
     branch separately from verified solutions.
   - Specialize both equations at x₀. Solve a nonzero specialized polynomial
     and verify in both originals. If one vanishes identically, solve the
     other; if both vanish, retain the unresolved family using the existing
     positive-dimensional outcome. Test p = x·y and q = y−1 in both orders.
   - There is no exact gcd over ℚ(x₀), since that is algebraic-number arithmetic.
   - An approximate x₀ gives only approximate candidates. Numerical residuals
     cannot certify that every pair has been found or that a branch is empty.
     Preserve the upstream numeric scope and incomplete status.
5. **Recurrences:**
   - **Correctness by construction:** a certificate (characteristic roots with
     multiplicity, and the exact particular solution) plus an exact check of the
     first k terms. Uniqueness for order k makes that sufficient.
   - An inconclusive initial-term check gives `unsupported`. Checking further terms
     is only a falsification test.
   - The result records `index: {name, domain: 'integer', from}`.
   - **Complex roots:** θ is given exactly through `acos`/`atan`, and the basis is
     `n^j ρ^n cos(nθ)` and `n^j ρ^n sin(nθ)` with multiplicity.
   - Irreducible characteristic factors of degree ≥ 5 give `unsupported`.
   - **Resonant forcing** multiplies by n^m (test: `a(n+1) = 2*a(n) + 2^n`).
   - When supplied, the initial-value keys must be k consecutive integers; otherwise a `TypeError`.
6. **Placement:** the matrix functions go in `algebra`. `solveSystem` and
   `solveRecurrence` go in a new top-level `symbolicjs/systems` group (depending on
   `solve` and `algebra`), with an internal strategy list. They are not
   `solveEquation` strategies under `solvers/`.
7. **Name collisions (cross-cutting, fixed early as E1.0):**
   - `importDependencies` skips only names it installed itself, and throws on any
     other collision.
   - Before each release, the collision test runs against the latest MathJS 15.x.
8. **Continuous parameters:**
   - Names are hygienic (avoiding targets, free symbols and namespace names) and
     deterministic.
   - Permuting the targets may change the parametrization but not the solution set.
     Documented.

**Minor:** `solveSystem` is real-domain only. Malformed input throws a `TypeError`:
ragged matrices, duplicate targets, and an equation count of zero.
