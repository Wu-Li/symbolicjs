# Upgrading to symbolicjs 0.10

0.10 adds symbolic differentiation: one install group, `symbolicjs/calculus`, with ordered, mixed and implicit
derivatives and vector calculus. Nothing existing changes shape. A consuming application (Spoke) should review the
items below.

## New

- **`symbolicjs/calculus`** (`calculusDependencies`, also in `all`): `differentiate`, `implicitDerivative`,
  `gradient`, `hessian`, `jacobian`, `divergence`, `curl` and `laplacian`, returning the shared `ExpressionResult`
  (`value`, `conditions`, `assumed`; `excluded` is never present). The group needs only the core install; MathJS's own
  `derivative` is untouched. See `docs/api.md`, *Calculus: differentiation*.
- **Conditions are sufficient hypotheses.** A derivative formula is returned where the original is defined and every
  rule's hypothesis holds (poles of `tan`, edges of `sqrt`, `log`, `asin`, `abs` at 0, general powers). A point excluded
  only by a sufficient rule is left unresolved, not claimed. Under `conditions: 'generic'` (the default) `nonzero` and
  `zero` conditions are reported in `assumed`; sign, `positive` and `defined` conditions stay in `conditions`.
- **Formal derivatives of user-defined functions.** `Derivative(f(u), [slot, ...])` is an ordered, slot-indexed node
  (never evaluable). The value holds provided the partials exist (continuous near the point for higher orders and
  `implicitDerivative`); only one argument may depend on the variable, otherwise `unsupported-node`.
- **Higher orders.** `variables` arrays apply the derivatives in order on one shared budget. A requirement of an earlier
  order that mentions a later variable must be certified stable: closed requirements are strengthened, others may give
  the new reason `non-open-hypothesis`.
- **`implicitDerivative`** returns `-F_x/F_y`; every condition, including `nonzero(F_y)`, is in `conditions` in both
  modes. It is valid only on the curve `F = 0`.
- **New `ExpressionLimitKind` member `differentiate-steps`**, and a new `DifferentiateReason` member
  `non-open-hypothesis`. Exhaustive switches over these unions need a new case.
- Bundle sizes: the `calculus` group is about 154 KB minified (budget 160 KB) and `all` grew to 308 KB (budget 312 KB).

## Open decisions awaiting the maintainer

- D1: a formal derivative of a function with two or more arguments depending on the variable is `unsupported-node`.
- D2: `Derivative` has no entry in the core registry (the engine recognises it by name).
- D3: every condition of `implicitDerivative` stays in `conditions` (never `assumed`).
- D4: unregistered functions in higher-order and implicit derivatives carry a documented continuous-partials contract.
