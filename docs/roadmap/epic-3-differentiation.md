# Epic 3: differentiation

**Survey rows:** "Symbolic differentiation and partial derivatives" (3 → 5) and
"Gradients, Jacobians and vector calculus" (2 → 4).
**Review:** architect review 1 adopted. The binding *Review decisions* below override the chapter text where they differ.
**Release:** 0.10.0. **Depends on:** E1 (sign facts for conditions, `refine` for
tidy results).

## Goal

A symbolicjs-owned differentiation operation that:

- records where a derivative fails to exist (`abs`, `sqrt` and `log` at the edges
  of their domains);
- represents derivatives of unknown functions instead of throwing;
- honours generic/all;
- verifies its results.

Vector calculus builds on it.

## Non-goals

- Distributional derivatives.
- Differential forms.
- Symbolic tensor calculus.
- Derivatives of matrix-valued expressions beyond element-wise operation.

## Public API (fixed in this plan)

New install group `symbolicjs/calculus` (`calculusDependencies`); E6 and E7 add to
it.

| Function | Returns |
|---|---|
| `differentiate(expression, variables, options?)` | `DerivativeResult`. `variables` is one name, or an array for mixed or higher order (`['x', 'x', 'y']`) |
| `implicitDerivative(equation, dependent, independent, options?)` | `DerivativeResult` (`-F_x / F_y`, with `nonzero(F_y)`) |
| `gradient(expression, variables, options?)` | `VectorResult` |
| `hessian(expression, variables, options?)` | `MatrixResult` |
| `jacobian(expressions, variables, options?)` | `MatrixResult` |
| `divergence(field, variables, options?)` | `DerivativeResult` |
| `curl(field, variables, options?)` | `VectorResult` (three dimensions only) |
| `laplacian(expression, variables, options?)` | `DerivativeResult` |

- `DerivativeResult` is the shared `ExpressionResult`:
  `{kind: 'expression', value, conditions, assumed?, steps?} | {kind: 'unsupported', reason} | {kind: 'limit', limit}`.
- `VectorResult` and `MatrixResult` carry `entries: MathNode[]` or `MathNode[][]`
  with one combined `conditions` list.
- `conditions` lists where the derivative exists (for example `nonzero(x)` for
  `abs(x)`).
- In generic mode, conditions that are generic in the 0.7 sense move to `assumed`.
  Sign conditions stay.
- The names are free in MathJS 15.2. MathJS's own `derivative` is untouched.

**Unknown functions.** The derivative of an unregistered or opaque `f(u)` is the
node `D(f(u), x)`, a registered opaque function named `D`. Its partial order is
recorded by nesting. The chain rule is not applied through opaque functions.

## Chapters

### E3.1 Registry derivative facet and first-order `differentiate`

- `FunctionSemantics.derivative?: (args, nodes) => {partials: MathNode[], conditions}`.
  The partials are taken with respect to each argument:

  | Function | Derivative | Condition |
  |---|---|---|
  | `sin`, `cos`, `tan` and the reciprocal and inverse circular functions | standard | `asin`/`acos` need `1 - u^2 > 0` |
  | `exp`, `log`, `log10`, `log2` | standard | `log` needs `u > 0` in the real domain |
  | `sqrt` | `1/(2*sqrt(u))` | `u > 0` |
  | `nthRoot(u, n)` | `nthRoot(u, n)/(n*u)` | `u != 0` |
  | `abs` | `u/abs(u)` | `u != 0` |
  | `sinh`, `cosh`, `tanh` | standard | none |

- Operator rules:
  - sum, product and quotient rules (quotient: `nonzero` denominator);
  - power with a constant exponent;
  - power with a constant base (`a > 0`);
  - general power `u^v` = `u^v * (v'*log(u) + v*u'/u)`, with `u > 0`.
- `differentiate` walks the tree with budgets. Constants and other symbols have
  derivative 0.
- Results are tidied with the canonicalizer and `refine` under the result's own
  conditions.
- Verification (falsification only): central finite differences at seeded samples
  that satisfy the conditions. A mismatch returns `unsupported` with reason
  `verification-failed`; it is never silently returned.
- Parity: on the subset MathJS `derivative` supports, the two results are
  numerically equal at samples.
- Install group, subpath, bundle entry, `public-api.json`.

### E3.2 Higher-order, mixed and implicit derivatives

- `variables` given as an array applies the derivatives in order and merges the
  conditions. Equal mixed partials are not assumed.
- `implicitDerivative(F(x, y) = 0, y, x)` gives `-F_x/F_y` with `nonzero(F_y)`.
  Equation sides are subtracted first.
- Tests: the second derivative of `x^3`, `d²/dxdy` of `x^2*y^3`, the
  implicit-circle `dy/dx = -x/y`.

### E3.3 Vector calculus

- `gradient`, `hessian` (symmetric construction from mixed partials), `jacobian`,
  `divergence`, `curl` (three dimensions; otherwise `unsupported`) and `laplacian`,
  all composed from E3.1 and E3.2. The conditions are the union.
- Results as nested arrays of MathNodes. A `toMatrix` helper builds a MathJS matrix
  for callers who want one.
- Tests: known identities (`curl(grad f) = 0`, `div(curl F) = 0`) checked by
  equivalence.

## Verification and release

- Full gate per chapter.
- Epic close:
  - CHANGELOG `0.10.0`;
  - `docs/api.md` "Calculus: differentiation";
  - `docs/algorithms.md`;
  - conformance fixtures;
  - bundle budgets for `symbolicjs/calculus`.

## Risks

- **Expression swell in higher derivatives.** Tidy after each order and budget the
  node count.
- **Opaque `D` node semantics.** It is not evaluable. Document that `D` evaluates
  to an error, and that `differentiate` never emits it for registered functions.
- **Condition explosion** (every quotient adds `nonzero`). Normalize the conditions
  through the kernel.

## Review decisions (binding)

1. **Opaque derivatives use a slot-indexed node.**
   - The form is `Derivative(f(u₁…uₖ), [s₁, s₂, …])`: the partial derivative of the
     unregistered `f` with respect to its argument slots, evaluated at its
     arguments. Mathematica uses the same form (`Derivative[n…][f][args]`).
   - The arguments stay free, so substitution is sound (`Derivative(f(x), [1])` at
     `x = 2` is `Derivative(f(2), [1])`).
   - The chain rule applies:
     `d/dx f(g(x)) = Derivative(f(g(x)), [1]) * g'(x)`. A further derivative
     appends a slot.
   - The slot sequence stays ordered: equal mixed partials are not assumed for an
     unknown `f`.
   - `Derivative` is registered in the symbolicjs registry only, never imported into
     the MathJS namespace. Evaluation fails as an undefined function, and
     printing and parsing round-trip.
   - The name is free in MathJS 15.2.
   - Only user-defined functions become this node. A registered function without a
     derivative facet (`floor`, `round`, `mod`, `max`) gives `unsupported`, reason
     `no-derivative-rule`.
2. **Conditions principle.**
   - `conditions` = definedness of the original expression ∪ the points where
     differentiability fails.
   - They are sufficient, not necessary. For example, `sqrt(x^4)` is excluded at 0.
   - **Real-domain only.** A complex-domain call gives `unsupported`.
   - **Corrected and added rows:**

     | Expression | Condition |
     |---|---|
     | `u^c`, integer `c ≥ 0` | none |
     | `u^c`, negative integer `c` | `u ≠ 0` |
     | `u^c`, non-integer `c` | `u > 0` |
     | `nthRoot(u, n)`, odd `n` | `u ≠ 0` |
     | `nthRoot(u, n)`, even `n` | `u > 0` |
     | `nthRoot(u, n)`, `n` not an integer literal ≥ 2 | `unsupported` |
     | `a^v` with symbolic `a` | `a > 0` |
     | `log(u, b)` | as `log(u)/log(b)`, with `u > 0`, `b > 0`, `b ≠ 1` |
     | `tan`, `sec`, `csc`, `cot` | the original's definedness |
     | `asec`, `acsc` | `u^2 - 1 > 0` |
     | `acosh` | `u > 1` |
     | `atanh` | `1 - u^2 > 0` |
     | `asinh` | none |
     | `cbrt` | `u ≠ 0` |
     | `square`, `cube` | none |
     | `sign` | derivative 0, with `u ≠ 0` |
     | `erf` | none |
     | `log1p` | `u > -1` |
     | `expm1` | none |

3. **Verification.**
   - Correctness comes from trusted rules plus the E1 `refine` axioms.
   - Finite differences (Richardson extrapolation, relative tolerance), parity with
     MathJS `derivative`, and exact equivalence for polynomial and rational inputs are
     **property tests**, not a runtime gate.
   - A finite-difference check runs optionally under `diagnostics`. It reports "no
     admissible sample" as unverified.
4. **Vector and matrix results** are the shared `ExpressionResult`, with a MathJS
   `ArrayNode` as `value`:
   - each entry is tidied first;
   - the conditions are combined;
   - no separate `VectorResult` or `MatrixResult` type and no `toMatrix` helper.

   Fields are accepted as arrays, `ArrayNode`s or matrices of nodes. Malformed input
   throws a `TypeError`. This covers length mismatches, duplicate variables, and a
   namespace constant (`e`, `pi`, `i`) used as a variable.
5. **Hessian.** Mirroring the mixed partials is sound for registered functions, which
   are smooth where the conditions hold; that justification is documented. Where a
   `Derivative` node occurs, both orders are computed.
6. **`curl`.** Exactly 3 distinct variables and 3 components; otherwise a
   `TypeError`. A 2-D scalar curl is optional. No general exterior derivative.
7. **`implicitDerivative`.**
   - The conditions are the union of the conditions of `F_x` and `F_y`, plus
     `nonzero(F_y)` (which goes to `assumed` in generic mode).
   - Valid only at points on `F = 0`, which is documented.

**Minor:**

- `variables` means the order of differentiation in `differentiate`, and the
  coordinates in the vector operations. Both are documented.
- Units and matrices inside the expressions give `unsupported`.
