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

- `FunctionSemantics.derivative?: DerivativeFacet` (see E3.1a for the contract: `(args, helpers) =>
  {partials: (MathNode | null)[]} | null`, requirements through `helpers.require`). The partials are taken with respect
  to each argument; the requirement table is the binding decision 2 table:

  | Function | Derivative | Condition |
  |---|---|---|
  | `sin`, `cos` | standard | none |
  | `tan`, `sec` / `cot`, `csc` | standard | `cos u != 0` / `sin u != 0` |
  | `asin`, `acos`, `atan`, `acot`, `asec`, `acsc` | standard (`asec` and `acsc` with `abs`) | `1 - u^2 > 0` for `asin`/`acos`; `u^2 - 1 > 0` for `asec`/`acsc`; `u != 0` for `acot` |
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

#### E3.1a Facet and first-order engine (internal; revised after review 1)

The first review (2026-11-29, working tree on `6195fa0`) returned *revise* (changes 1–11, one short second pass).
Split (README follow-up 4): **E3.1a** the registry `derivative` facet, the operator rules and the internal engine in
`src/calculus/derivative.ts` and `src/core/derivative-facets.ts` (this plan, no public export); **E3.1b** the formal
`Derivative` node for user-defined functions, the tidy step, the `symbolicjs/calculus` install group, the public
`differentiate`, the `differentiate-steps` entry in `ExpressionLimitKind` with `limits.differentiateSteps`, CHANGELOG,
upgrade note, `docs/api.md`, and the bundle and `public-api.json` entries. New modules go in `module-map.json`.

**Claim (principles 1, 5, 7).** `differentiateNode(node, variable, host, options)` returns
`{kind: 'derivative', value, requirements}` where `value` is the derivative of `node` with respect to `variable` at
every real point at which `node` is defined and every requirement holds; the requirements are the sufficient
differentiability hypotheses of every rule used **including the rules of arguments whose outer partial is zero**
(for every rule, each argument that depends on the variable is differentiated and its requirements kept, so
`sqrt(x)^0` and `sign(asin(x))` do not claim x = 0 or x = 1). At a point excluded only by a sufficient rule the
derivative is left unresolved. Or `{kind: 'unsupported', reason}`:
`no-derivative-rule` (a function the instance resolves, registered or a MathJS built-in, without a facet: `floor`,
`round`, `mod`, `max`, `acsch`, `gamma`, …; also a facet returning null, or a null partial for an argument that
depends on the variable), `unknown-function` (a name the instance does not resolve, applied to the variable; E3.1b
turns exactly these into the formal `Derivative` node, never a built-in), `unsupported-node`, `complex-domain`,
`rule-hypothesis-disproven` (a requirement, or the original's definedness, is `disproven` under the assumptions: the
sufficient rule applies nowhere, which does not prove the derivative fails to exist, so no formula is returned;
`abs(x - x)` and `(-2)^x`), or `{kind: 'limit', limit: 'differentiate-steps'}` (a local type until E3.1b).
Constants, other symbols and namespace constants have derivative 0; `i` is `complex-domain`. A subtree not depending
on the variable is 0 and contributes only its definedness.

**Facet contract (principle 4).** `FunctionSemantics.derivative?: DerivativeFacet = (args, helpers) =>
{partials: readonly (MathNode | null)[]} | null`, `helpers = {nodes, predicates, require}` mirroring `SignFacetHelpers`.
Facets receive the original arguments; the engine applies the chain rule (the sum over arguments of partial times the
argument's derivative). A null entry means "no rule for this slot": the engine reports `no-derivative-rule` only when
that argument depends on the variable (the `nthRoot` index, the `log1p` base); a null facet result is
`no-derivative-rule`. The engine checks `partials.length === args.length` and node-or-null entries (`TypeError`
otherwise); `freezeFunction` validates the facet type and copies it into the rebuilt object, `withFacets` merges a
`DEFAULT_DERIVATIVE_FACETS` table, and the registry stays internal. **Definedness of facet functions:** the
`opaque` semantic makes `definedness.ts` emit `defined(f(u))`, which the semantic engine cannot discharge. Contract
(option b): a facet's requirements imply that the call is defined, so the engine removes the `defined(f(args))`
requirement of every call whose function has a facet; each facet has a test that the claim holds (the requirements
hold numerically only where the function evaluates real and finite). `log2` stays `opaque`. The poles of `tan`,
`sec`, `csc`, `cot` are not in `definedness.ts` (the `circular` semantic adds nothing), so their facets require
`nonzero(cos u)` (`tan`, `sec`) and `nonzero(sin u)` (`cot`, `csc`), the decision 2 intent. Defaults (new file
`src/core/derivative-facets.ts`): `sin cos tan sec csc cot asin acos atan acot asec acsc sinh cosh tanh asinh
acosh atanh exp log (one and two arguments) log10 log2 log1p expm1 sqrt nthRoot cbrt abs sign square cube erf`;
the missing entries (`acot asec acsc acosh atanh asinh erf log1p expm1`) are registered `opaque`. Formulas (all with
the hypotheses of decision 2): `asec u = 1/(abs(u)*sqrt(u^2-1))`, `acsc u` its negative (the textbook form without
`abs` is wrong for u < -1 under the principal range); `acot u = -1/(1+u^2)` with `u != 0` (MathJS `acot(0) = pi/2`
is a jump); `log(u, b)` gives the two partials directly (`1/(u*log b)`, `-log(u)/(b*log(b)^2)`) with `u > 0`,
`b > 0`, `b != 1`.

**Facet calls independent of the variable (review 2, item 1).** The engine runs every facet call in the whole tree for
its requirements (and `defined` discharge), whether or not it depends on the variable, and discards the partials of
calls that do not; the work is charged to the budget. So `d/dx (x*log2(y))` carries `y > 0`, `x*tan(y)` carries
`cos(y) != 0`, `x*acosh(y)` carries `y > 1`.

**Facet requirements (review 2, item 2).** `log`, `log10`, `log2` require `u > 0`; two-argument `log1p(u, b)` requires
`u > -1`, `b > 0`, `b != 1` (or the facet returns null for it); `nthRoot` with an index that is not a literal integer
≥ 2 returns null (`no-derivative-rule`). Decision 2's row for `tan`, `sec`, `csc`, `cot` is rewritten to `cos u != 0`
(`tan`, `sec`) and `sin u != 0` (`cot`, `csc`), and the rows `acot` `u != 0` and `log10`, `log2` `u > 0` are added.

**Unmappable requirements (review 2, item 3).** A requirement with no `predicateToCondition` mapping (any
non-`property` predicate such as `defined(f(y))` or `defined(floor(y))`) gives `{kind: 'unsupported', reason:
'unrepresentable-requirement'}` (tests `x*floor(y)` and `x*f(y)`; the latter is `unknown-function` only when the
unregistered function applies to the variable).

**Notes (review 2, items 4–7).** A numeric draw is admissible only if the conditions hold at every stencil node
(else shrink h, or count it as "no admissible sample"). Nodes built through `helpers.nodes` in facets and requirement
nodes are charged to the budget; `ask` and `definedness` are bounded by their own budgets. Only the result record and
the newly built nodes are frozen, never the caller's nodes. The edge table includes `acot` at 0 (a real jump), and
`acsc` uses `abs` like `asec`.

**Operator rules.** Sum, difference, unary minus and plus; n-ary product rule; quotient rule with `nonzero`
denominator; `u^c` with `c` constant in the variable, classified by `exactRationalValue` or the sign engine's `ask`,
never a float: a proven integer ≥ 2 none, 1 gives u′ (u's requirements kept), 0 gives 0 (u's requirements kept), a
proven negative integer or an integer of unknown sign `u != 0`, anything else (non-integer or undecided integer
status) `u > 0`; `a^v` with `a` constant: `a > 0`, omitted only when `a` is a positive exact rational literal or `e`
(by `exactRationalValue`/`ask`); general `u^v = u^v (v′ log u + v u′/u)` with `u > 0`. Node types are an explicit
allowlist (constant, symbol, parenthesis, the operators above, function calls whose function is a symbol); anything
else is `unsupported-node`.

**Conditions and domain (principles 1, 5).** The definedness of the original node is taken through
`host.definedness(node, {domain: 'real', includeLeafDefinedness: false})` (as `refine`'s `contextOptions`; a raw call
defaults to `'unknown'` and drops `sqrt`/`log` requirements, so `d/dx (sqrt(y)*x)` keeps `y >= 0`), minus the
`defined(f(args))` requirements discharged by facets. Requirements are `SymbolicPredicate`s proven away by `ask` under
the caller's assumptions; a requirement with no `predicateToCondition` mapping is `unsupported` (never dropped).
`sqrt(x^4)` at 0 is excluded by the sufficient rule although the function is differentiable there (documented and
tested: unresolved, not claimed).

**Budget (principle 8).** One counter charged per visited input node (a shared subtree counts per visit) plus one per
constructed output node, with the depends-on-variable check memoized per node; default 10,000; exhaustion is a
`limit`, never a partial tree. Results share subtrees with the caller's nodes (documented; nodes are immutable by
contract) and are frozen.

**Acceptance (independent oracles; fixed seeds recorded, draws assigned per property).**
1. Known answers by hand for every default facet with the requirement sets asserted exactly, including `asec` and
   `acsc` at u = -2, `acot`, `tan` and `cot` with their pole requirements, `log(x, 2)` and `log(2, x)`, `nthRoot(x, 3)`,
   `sqrt(x)`, `abs(x)`, `sign(x)` = 0, `2^x`, `x^x`, `x^(1/3)`, `x^n` with symbolic `n`, `1/x`.
2. Three-outcome numeric oracle (mismatch / agreement at admissible samples / no admissible sample): random
   compositions of facet functions and operators against a Richardson difference with
   `|d − fd| ≤ rtol·max(1, |d|)` (and MathJS `derivative` on its subset). **Independent invariant:** wherever all returned
   conditions hold numerically, the original evaluates real and finite over the whole stencil and so does the
   derivative. Random draws never reach measure-zero edges, so item 3 carries the edges.
3. Hand-written edge table, deterministic points per facet: `tan` and `sec` at `pi/2`, `cot` and `csc` at `0`, `asin`
   and `acos` at ±1, `acosh` at 1, `atanh` at ±1, `asec`/`acsc` at ±1, `log1p` at -1, `log` and `sqrt` at 0, `cbrt`,
   `sign` and `abs` at 0, `x^(1/3)` at 0, plus `sqrt(x)^0` at 0, `sign(asin(x))` at 1, `abs(x - x)` and `(-2)^x`
   (`rule-hypothesis-disproven`). At each, a returned requirement fails, and the test distinguishes a real cusp
   (`abs(x)` at 0: one-sided quotients disagree) from a sufficient condition that excludes a differentiable point
   (`sqrt(x^4)` at 0: they agree).
4. Representation (principle 3): the product differentiated directly and expanded agree (exact for polynomials, via
   the E2 equivalence check), renamed variables rename the result, unary-minus/subtraction forms, parentheses, nodes
   built with the node builder and nodes revived from JSON agree.
5. Failures: `floor(x)`, `mod(x, 2)`, `acsch(x)` (`no-derivative-rule`), `f(x)` (`unknown-function`), a matrix, a unit, a
   conditional node, `i`, a complex domain, a node budget of 3, a malformed custom facet (`TypeError`).
6. Registry: a custom registry facet is honoured, the default table is frozen, registering a facet survives `freezeFunction`;
   the existing registry/facet tests and `test/migration-baseline.spec.ts` pass. Each facet's "requirements imply
   defined" claim has a test.
7. Targeted: `test/derivative.spec.ts`, registry and facet tests, `npm run typecheck`, then the full gate. No public
   export and no bundle change until E3.1b.

**Implementation notes (E3.1a).** `defined(f(y))` for a function without a facet is a representable `defined`
condition, so `x*floor(y)` and `x*f(y)` return it as a requirement (a documented outcome; `unrepresentable-requirement`
remains for any other non-property predicate). `abs(x - x)` keeps its requirement `x - x != 0` (the sign engine cannot
decide it is zero), which fails everywhere, so the derivative is never claimed; only `(-2)^x` is
`rule-hypothesis-disproven`. Unit symbols (`m`, `s`) cannot be told from parameters, so only matrices, relational and
unsupported operators are `unsupported-node`. The oracle counts a draw as admissible only if the conditions hold at 41
points of the stencil and the point is at least 0.05 from a requirement boundary.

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

### Review record

| Date | Revision | Reviewer | Verdict | Disposition |
|---|---|---|---|---|
| 2026-11-29 | E3.1a plan (working tree on `6195fa0`), review 1 | symbolicjs `architect`, Claude Code | revise (changes 1–11; one short pass) | folded: pole and defined requirements, zero-partial requirements, exponent classification, disproven rules, built-in vs user-defined, per-slot facets, asec/acsc, real-domain definedness, three-outcome oracle, binding text |
| 2026-11-29 | E3.1a second pass | symbolicjs `architect`, Claude Code | revise (items 1–3, minor 4–7; no further pass once folded) | folded: facet calls independent of the variable, log/log2/log1p/nthRoot facet requirements, decision 2 rows, `unrepresentable-requirement` |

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
     | `tan`, `sec` | `cos u != 0` |
     | `cot`, `csc` | `sin u != 0` |
     | `acot` | `u != 0` |
     | `log10`, `log2` | `u > 0` |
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
