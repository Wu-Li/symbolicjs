# Epic 3: differentiation

**Survey rows:** "Symbolic differentiation and partial derivatives" (3 → 5) and
"Gradients, Jacobians and vector calculus" (2 → 4).
**Review:** architect review 1 adopted. The binding *Review decisions* below override the chapter text where they differ.
**Release:** 0.10.0. **Depends on:** E1 (sign facts for conditions, `refine` for
tidy results).

## Goal

A symbolicjs-owned differentiation operation that:

- records sufficient conditions for a derivative formula to apply (`abs`, `sqrt` and `log` at the edges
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

New install group `symbolicjs/calculus` (`calculusDependencies`) for E3. The E6 and E7 operations belong to `symbolicjs/analysis`.

| Function | Returns |
|---|---|
| `differentiate(expression, variables, options?)` | `ExpressionResult`. `variables` is one name, or an array for mixed or higher order (`['x', 'x', 'y']`) |
| `implicitDerivative(equation, dependent, independent, options?)` | `ExpressionResult` (`-F_x / F_y`, with `nonzero(F_y)`) |
| `gradient(expression, variables, options?)` | `ExpressionResult` |
| `hessian(expression, variables, options?)` | `ExpressionResult` |
| `jacobian(expressions, variables, options?)` | `ExpressionResult` |
| `divergence(field, variables, options?)` | `ExpressionResult` |
| `curl(field, variables, options?)` | `ExpressionResult` (three dimensions only) |
| `laplacian(expression, variables, options?)` | `ExpressionResult` |

- All operations return the shared `ExpressionResult`. Vector and matrix values use a MathJS `ArrayNode`. Combine entry conditions before projecting into the requested mode.
- Conditions give a sufficient domain for the derivative expression. An excluded point can have a derivative by a different argument.
- In generic mode, conditions that are generic in the 0.7 sense move to `assumed`.
  Sign conditions stay.
- The names are free in MathJS 15.2. MathJS's own `derivative` is untouched.

**Unknown functions.** For a user-defined function with unspecified semantics, preserve a formal slot-indexed `Derivative` and the chain rule as specified below. Document that this represents a derivative symbolically, conditional on the partials existing. A known function without an applicable rule yields `unsupported`.

## Chapters

### E3.1 Registry derivative facet and first-order `differentiate`

- `FunctionSemantics.derivative?: (args, nodes) => {partials: MathNode[], conditions}`.
  The partials are taken with respect to each argument:

  | Function | Derivative | Condition |
  |---|---|---|
  | `sin`, `cos`, `tan` and the reciprocal and inverse circular functions | standard | `asin`/`acos` need `1 - u^2 > 0` |
  | `exp`, `log`, `log10`, `log2` | standard | `log` needs `u > 0` in the real domain |
  | `sqrt` | `1/(2*sqrt(u))` | `u > 0` |
  | `nthRoot(u, n)` | `nthRoot(u, n)/(n*u)` | literal integer n ≥ 2; `u != 0` for odd n, `u > 0` for even n |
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
- Prove rule side conditions or retain them on the result. Use finite differences and parity with MathJS for test falsification. Optional runtime diagnostics distinguish mismatch, agreement at admissible samples, and inability to sample. Neither agreement nor absent samples proves the derivative or enlarges its domain.
- Install group, subpath, bundle entry, `public-api.json`.

### E3.2 Higher-order, mixed and implicit derivatives

- `variables` given as an array applies the derivatives in order and merges the
  conditions. Equal mixed partials are not assumed.
- `implicitDerivative(F(x, y) = 0, y, x)` gives `-F_x/F_y` with `nonzero(F_y)`.
  Equation sides are subtracted first.
- Tests: the second derivative of `x^3`, `d²/dxdy` of `x^2*y^3`, the
  implicit-circle `dy/dx = -x/y`.

### E3.3 Vector calculus

- Compose vector operations from the ordered derivative operation. Compute each Hessian entry in its requested order unless a sufficient mixed-partial symmetry theorem applies over the reported domain. Return a MathJS `ArrayNode`. A malformed field or coordinate list, including a curl dimension other than three, throws `TypeError`.
- Check `curl(grad f) = 0` and `div(curl F) = 0` for polynomial fixtures. Use an unregistered multivariate `f` to distinguish the ordered formal mixed partials. Check scalar versus Hessian entries through both public paths, with the same assumptions.

## Verification and release

- Full gate per chapter.
- Epic close:
  - CHANGELOG `0.10.0`;
  - `docs/api.md` "Calculus: differentiation";
  - `docs/algorithms.md`;
  - conformance fixtures;
  - bundle budgets for `symbolicjs/calculus`.

## Computational acceptance

Apply [principles 1, 3, 4 and 5](../computational-principles.md) to the value and its sufficient domain. Compare differentiating a pure product directly and in expanded form on a common exact domain, and after consistent variable renaming. Include a known function without a rule, a formal partial, a budget-limited higher derivative and a finite-difference stencil crossing a domain edge.

## Risks

- **Expression swell in higher derivatives.** Tidy after each order and budget the
  node count.
- **Formal derivative evaluation.** Preserve slot order through substitution and printing/parsing. Evaluation of formal `Derivative` has no numerical implementation.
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
   - Require definedness of the original expression and sufficient differentiability hypotheses of the rule and all composed rules. At a point excluded by a sufficient rule, leave differentiability unresolved unless a separate argument decides it.
   - For example, the compositional square-root rule excludes zero for `sqrt(x^4)`. A proof of a wider valid domain may recover the derivative there.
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
   - Keep agreement at sampled points, mismatch, and absence of an admissible sample distinct in diagnostics. Use `abs(x)` at zero and `sqrt(x^4)` at zero to distinguish an actual cusp from a sufficient condition that excludes a differentiable point.
4. **Vector and matrix results** are the shared `ExpressionResult`, with a MathJS
   `ArrayNode` as `value`:
   - each entry is tidied first;
   - combine the conditions of every entry on the original domain.

   Fields are accepted as arrays, `ArrayNode`s or matrices of nodes. Malformed input
   throws a `TypeError`. This covers length mismatches, duplicate variables, and a
   namespace constant (`e`, `pi`, `i`) used as a variable.
5. **Hessian.** Compute both orders by default. Mirroring requires a justification for the whole expression such as continuous second partials on an open neighborhood of each reported point. Registry membership or a first-derivative facet alone supplies no such guarantee. Exercise a registered function lacking that guarantee and verify that each entry follows its own ordered rule or reports the applicable limitation.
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
