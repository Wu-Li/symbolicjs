# Epic 3: differentiation

**Survey rows:** "Symbolic differentiation and partial derivatives" (3 → 5) and
"Gradients, Jacobians and vector calculus" (2 → 4).
**Review:** architect review 1 adopted. The binding *Review decisions* below override the chapter text where they differ.
**Release:** 0.10.0 (prepared on `roadmap`). **Depends on:** E1 (sign facts for conditions, `refine` for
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
- Results are tidied with `refine` under the result's own
  conditions (no canonicalizer; see E3.1b).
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
turns exactly these into the formal `Derivative` node when at most one argument slot depends on the variable, never a built-in), `unsupported-node`, `complex-domain`,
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

#### E3.1b Formal `Derivative`, tidy step and the public `differentiate` (revised after reviews 3 and 4)

Review 3 (2026-11-29, draft on `807a779`, symbolicjs `architect`, Claude Code) returned **revise** (changes 1–10). This
text folds them. Two decisions belong to the developer and are taken here conservatively under the standing
authorization to run the roadmap; each is recorded as a deviation to confirm or reverse: **D1** the formal rule is
limited to calls with at most one argument slot depending on the variable (the sound hypothesis then is only that the
partial exists), and **D2** `Derivative` is not added to the default core registry.

**Scope.** The remaining E3.1 items: the formal `Derivative` (decision 1), the tidy step, the `symbolicjs/calculus`
group and the public first-order `differentiate` with the `differentiate-steps` limit kind. Higher-order, mixed and
implicit derivatives are E3.2 (`variables` arrays of length ≥ 2 are a `RangeError`; an empty array or a non-string
entry is a `TypeError`).

**Formal node (principles 1, 3, 4, 7; decision 1).** `Derivative(f(u₁…uₖ), [s₁, …])` is a `FunctionNode` named
`Derivative` whose first argument is a call of an unregistered function (parentheses stripped) and whose second is a
nonempty one-dimensional `ArrayNode` of exact positive integer constants (read with `exactRationalValue`, so number,
BigNumber and Fraction configurations agree), each at most k. Construction builds the `ArrayNode` through the
engine's `nodes.parse` helper (`[1, 2]`; the public `math.symbolic.nodes` surface is untouched) and is charged to the budget. **Registry (D2):** `Derivative` has no registry entry and no
facet; the engine recognises the name before `facetOf`, and `unknownFunctions` classifies a function by
`registry.getFunction(name) ?? math.has(name)`. If the instance resolves `Derivative` (an import or a custom registry
entry), formal construction is refused and every `Derivative` in the tree, including subtrees independent of the
variable, is `unsupported-node` (tests: a `Derivative` input and `f(x)` in such an instance). The first argument must be
exactly an `unknown-function` call (not registered, not `math.has`), and the name `Derivative` is excluded, so
`Derivative(Derivative(f(x),[1]),[1])` is malformed (an acceptance 2 case). Evaluation fails as an undefined function and printing and
parsing round-trip. **Validation** runs on every `Derivative` in the tree, including subtrees independent of the
variable (a malformed node is `unsupported-node`), and under `unknownFunctions: 'unsupported'` a well-formed
`Derivative` is `unknown-function`.

**Rule (D1).** With option `unknownFunctions: 'unsupported' | 'formal'` (E3.1a's tests keep the default
`'unsupported'`; the public operation uses `'formal'`), for an unregistered, unresolved `f` whose arguments have at
most one dependent slot `i`: `d/dx f(u₁…uₖ) = Derivative(f(u₁…uₖ), [i]) · uᵢ′`, and
`d/dx Derivative(f(u…), [s…]) = Derivative(f(u…), [s…, i]) · uᵢ′`; no dependent slot gives 0 (no node). Two or more
dependent slots (`f(x, x)`, `f(x, x^2)`) give `unsupported-node`: existing partials do not give the chain rule there
(`f(a,b) = ab/(a²+b²)`, `f(0,0)=0` has both partials 0 at the origin while `f(x,x)` is not differentiable at 0).
The arguments stay free, so substitution is sound; slot order is kept (equal mixed partials are not assumed;
Mathematica's `Derivative[n…]` counts per slot and so differs deliberately). The result is a derivative **conditional
on the partial existing** at the point, a global contract in `docs/api.md` and the TSDoc, not a `Condition`. A user
function applied to constants only has derivative 0.

**Definedness of formal nodes (principles 1, 4).** Each created `Derivative(...)` node adds the requirement
`defined(Derivative(...))` (exactly sufficient in the one-slot case, and the same predicate that the input side already
produces for a `Derivative` input), alongside the `defined(f(u))` that `definedness` gives the original call. Both map
to `defined` conditions. Acceptance 2 asserts the exact set in `generic` and `all` modes for `f(x)`, `f(g(x))`, `f(x,y)`
(with respect to each variable), `f(2)` and a second derivative.

**Variable (principle 4).** The variable must be a nonempty string that `discoverFreeSymbols`/`math.has` treats as free
(it rejects every name the algebra operations treat as non-free: `e`, `pi`, `i`, `phi`, `tau`, `Infinity`, `NaN`,
`true`, `false`, `null`, `SQRT2`, `SQRT1_2`, `undefined`, `version`, configured names and imports): `TypeError`. The
engine's dependence test ignores the callee of a function call (MathJS `FunctionNode.forEach` visits `fn`), tested with
variable `f` on `f(x)*f`.

**Tidy (principles 1, 2, 5, 8).** After the engine returns, `refineExpression` runs with `conditions: 'all'`, the same
domain and parsed assumptions, and the engine's requirements as proven assumptions (the value is claimed only there).
Refine's conditions are merged as predicates into the requirements, re-asked and deduplicated by `predicateKey`, then
projected into generic/all once (refine's own `assumed` is never folded). Its budget is `limits.refineSteps`
(default as `refine`); a refine limit or unsupported result keeps the untidied value and records a skipped tidy in
diagnostics. The E3.1 bullet "tidied with the canonicalizer" is narrowed to `refine` only (no canonicalizer), so
renamed results are compared structurally. The acceptance test for a tidy that adds a condition the engine does not
already imply uses a test-only rule pack and says so.

**Public operation.** `differentiate(expression, variable | [variable], options?)` returns `ExpressionResult<
DifferentiateReason>`, `DifferentiateReason = 'no-derivative-rule' | 'unsupported-node' | 'complex-domain' |
'rule-hypothesis-disproven' | 'unrepresentable-requirement'`. Requirements map with `predicateToCondition`; a null
mapping is `unrepresentable-requirement`, never dropped. **One generic rule:** `isGenericCondition` as the algebra
operations use it (`nonzero` and `zero` move to `assumed`; sign, positive and `defined` conditions stay); refine moves
only `nonzero`. Hand table: `1/x` and `abs(x)` give `x != 0` to `assumed`; `cos(u) != 0` and `sin(u) != 0`
stay in `conditions`. A `nonzero` condition whose exact rational view (the `host.algebra.rational` view that `isGenericCondition` uses) is
identically zero is `rule-hypothesis-disproven` (`abs(x - x)`), a known divergence from the engine, which keeps that
requirement (E3.1a notes). `excluded` is never emitted. No import of `algebra/operations.js` (shared condition helpers
are deduplicated by `predicateKey` in the calculus module). Options `{assumptions, conditions, domain, diagnostics,
limits: {differentiateSteps, refineSteps}}` (validated; `domain: 'complex'` is `unsupported 'complex-domain'`).
`ExpressionLimitKind` gains `differentiate-steps` (CHANGELOG notes this can break exhaustive switches; `docs/api.md`,
upgrade notes). A second derivative taken by repeated calls does not carry the first call's conditions until E3.2
(documented).

**Diagnostics.** One `ExpressionStep` per applied rule family in first-visit order, each with rule id and `before` and
`after` nodes, refine's steps appended after the engine's; diagnostics on or off changes neither the budget accounting
nor the result (tested).

**Packaging.** Group `symbolicjs/calculus` (`calculusDependencies`, dependency `symbolic`, core only), entry
`src/entries/calculus.ts` (also exports `DIFFERENTIATE_LIMIT_DEFAULTS` and the option, reason and result types),
`src/dependencies/calculus.ts`, `package.json` export `./calculus`, inclusion in `all`, `export * from
'./entries/calculus.js'` in `src/index.ts`, `public-api.json` (main list and `subpathExports["./calculus"]`),
`test/public-api.types.ts`, `module-map.json` rows for `src/calculus/differentiate.ts`, `src/entries/calculus.ts` and
`src/dependencies/calculus.ts`. `scripts/verify-bundle.mjs`: a calculus row excluding the base modules, the solvers and
the algebra operation modules, and the calculus modules added to the excludes of `core`, `algebra` and every solver row;
the byte budget for `calculus` is recorded from the first measurement with 10% headroom and the `all` budget is
raised only by the measured delta. `scripts/verify-pack.mjs` installs `symbolicjs/calculus`, calls `differentiate`,
and asserts `'differentiate' in core === false`. Factory-group tests assert the names (`differentiate`, `symbolic`,
`EqualityNode`) and the collision test (MathJS's `derivative` is untouched; `differentiate` is free in 15.2).

**Acceptance.**
1. Known answers: every E3.1a answer and requirement set through the public API in `generic` and `all` modes with the
   hand table above, and `abs(x - x)` as `rule-hypothesis-disproven`; holes listed by hand; `excluded` absent.
2. Formal derivatives (structural, exact condition sets in both modes): `f(x)`, `f(g(x))`, `f(x,y)` per variable, a
   second derivative appending a slot, `d/dy(d/dx f(x,y))` is `[1,2]` and `d/dx(d/dy f(x,y))` is `[2,1]` and the two are
   structurally distinct, substitution at `x = 2`, print/parse and JSON revive round trips under number and BigNumber,
   evaluation failing as undefined, malformed and `Derivative` of a registered function or of another `Derivative` (`unsupported-node`), a resolved
   `Derivative` name, `f(x, x)` (`unsupported-node`), `f(2)` (0, no node).
3. **Independent oracle for the formal chain rule:** instantiate `f(a,b) = a·b² + sin(a)` (asymmetric), replace each
   `Derivative(f(u),[s…])` by hand-coded partials and compare with a Richardson difference of the instantiated
   original for `f(x^2, y)`, `f(g(x), y)` and second derivatives; the check fails if slots are swapped or an argument's
   derivative is paired with the wrong slot (mutation-checked by hand once).
4. Tidy: a test-only rule pack whose rewrite adds a condition returns it among the conditions; a refine limit keeps the
   engine's value and records the skip; the tidy value equals the engine value numerically at admissible points.
5. The E3.1a numeric oracle (three outcomes, edge table) rerun through `differentiate` (an independent oracle).
6. Parity with the E3.1a engine away from the listed holes and the `abs(x - x)` divergence (a **parity** check, not
   independent evidence).
7. Representation (principle 3): direct vs expanded polynomial products agree (via `expand`), renaming, subtraction
   forms, parsed/built/revived inputs.
8. Failure paths: documented reasons, `RangeError`/`TypeError` for limits, variables and arrays, a step budget `limit` and
   an equal retry, frozen results, inputs not mutated, diagnostics on/off identical.
9. Targeted: `npx vitest run test/differentiate.spec.ts test/derivative.spec.ts test/factory-groups.spec.ts
   test/migration-baseline.spec.ts test/refine.spec.ts` plus registry and facet specs, `npm run typecheck`, `npm run build`,
   `npm run test:bundle`, `npm run test:pack`, then the full gate.

**Implementation notes (E3.1b).** Done as specified with D1 and D2. The engine's result gained `rules` (one entry per
rule family, first completion order) for diagnostics, and `refine.ts` exports `resolveAssumptions` and
`DEFAULT_REFINE_STEPS`. The tidy step passes the engine's property requirements to `refine` as proven assumptions
(each added individually; one the assumption set rejects is not assumed). A redundant `nonnegative(e)` next to
`positive(e)` is dropped. Both formal-chain-rule mutants (wrong slot pairing, reversed slot order) fail the suite.
Bundle: `calculus` 145.0 KB (budget 160 KB), `all` 300.1 KB (budget 305 KB).

### E3.2 Higher-order, mixed and implicit derivatives (revised after reviews 5 and 6)

Review 5 (2026-11-29, draft on `72a6ef1`, symbolicjs `architect`, Claude Code) returned **revise**. This text folds it.
Two developer decisions are taken conservatively under the standing authorization and recorded for confirmation:
**D3** `nonzero(F_y)` of an implicit derivative stays in `conditions` in both modes (never `assumed`, because
"generic" is measured over the plane while the claim concerns the curve `F = 0`, where `F_y` can vanish on the whole
curve: `x^2 + y^2 = 0`, `(y - x)^2 = 0`), and `zero(F)` is not carried (the value is documented as valid only on
the curve); **D4** the formal-function contract for higher orders and for the implicit derivative is that every
unregistered function involved has continuous partials of the needed order (C^k, C¹ for `implicitDerivative`) in a
neighbourhood of the point, documented in `docs/api.md` and the TSDoc, not a `Condition` (a C^k contract makes the
slot orders `[1,2]` and `[2,1]` equal in value by Schwarz's theorem; the nodes stay structurally distinct and equality
is never assumed by the code).

**Scope.** `differentiate` accepts `variables` arrays of any length ≥ 1 and `implicitDerivative(equation, dependent,
independent, options?)` joins `symbolicjs/calculus`. Vector operations are E3.3.

**Ordered derivatives (principles 1, 3, 4, 5).** `['x','x','y']` differentiates by `x`, `x`, `y` in that order; slot
order is kept. Order j applies the E3.1a engine to the **untidied value** of order j-1 (a tidied value equals the
derivative only where `refine`'s conditions hold); the result is tidied once, at the end, by the E3.1b step.

**Claim and guard (replaces the "open neighbourhood" draft).** Write `w₁…w_k` for the variables, `R_j` for the
requirements of order j **before** the caller's assumptions discharge them (the engine now returns them), and
`W_j = {w_{j+1}…w_k}`. The k-th value is the k-th ordered derivative at a point `p` where the original is defined,
every `R_j` holds, and for every `j < k` each requirement in `R_j` that mentions a variable of `W_j` is *stable under
perturbation of the `W_j` variables near p*. That stability is what the recursion needs: the order-(j+1) derivative is
taken of a value that equals the true order-j derivative only where `R_j` holds, at points that differ from `p` in the
later variables only (so a requirement on a symbol never differentiated later is unconstrained: `x^2*z^(1/2)` with
`['x','x']` succeeds and keeps `z ≥ 0`). The code enforces the stability by a **certificate** for each such
requirement `R(e)` of order `j < k`:
 1. kind `nonnegative`/`nonpositive` is **strengthened** to `positive`/`negative` of the same expression (sound: a
    stronger hypothesis; the weaker duplicate is dropped), so `x*y^(1/2)` and `x*sqrt(y)` agree with `['x','y']`;
 2. kind `positive`, `negative`, `nonzero` or `defined` passes only if differentiating `e` (formal mode, charged to
    the shared budget) with respect to **each** variable of `W_j` that `e` mentions succeeds, and every requirement of
    those certificate runs is strict (`positive`, `negative`, `nonzero`) or a `defined(Derivative(...))` of a formal
    node; the certificate requirements are added to the union. A failure is `unsupported 'non-open-hypothesis'`
    (new `DifferentiateReason`), so `x + 1/floor(y)` (`floor` has no rule), `x + log(atan2(y,-1))` and `x + f(y)` with
    a non-differentiable certificate are rejected or certified, never returned with the old condition alone;
 3. every other kind that mentions a variable of `W_j` (`zero`, `finite`, `even`, any custom-facet property) is
    `non-open-hypothesis`.
**Lemma (what the certificate proves).** The facet contract is extended: at an argument value `a₀` where a call's
recorded requirements hold, the call is defined and continuously differentiable **jointly in all its arguments** on a
neighbourhood of `a₀`, its partial formulas hold there, and every requirement expression is continuous in the
arguments (a custom two-argument facet that is only separately differentiable, such as `u*v/(u^2 + v^2)`, voids the
lemma; the defaults meet it, the only two-argument facets being `log(u, b)` and `nthRoot(u, k)` with a literal `k`).
Then, by structural induction over the nodes of `e` (every node that depends on a `W_j` variable is visited by the
engine in the certificate run of some variable, and nodes that depend on none are constant under perturbation), if the
certificate succeeds with the strengthened requirements holding at `p`, then `e` is continuous in the `W_j` variables
near `p`. The contract gives continuity of each node (true for all defaults: `1 - u^2`, `u^2 - 1`, `u`, `cos u`,
`sin u`, `u - 1` (`acosh`), `b - 1` (the log base), `u + 1`), and operator rules add only rational expressions of the arguments; by structural induction `e` is
continuous where its requirements hold, those are strict inequalities of continuous functions and so hold on a
neighbourhood, and `defined(e)` holds there as well. **Certificate requirement filter:** within a certificate run, only
requirements that mention a `W_j` variable are filtered (kinds `nonnegative`/`nonpositive` strengthened, `positive`,
`negative`, `nonzero` kept, `defined` allowed only for an unregistered call or a formal `Derivative`, anything else
`non-open-hypothesis`); requirements that mention none are added to the union unchanged and untested (`z ≥ 0` from a
`z^(1/2)` subtree is not strengthened), and certificate requirements are not certified again (the induction covers
them). Fixtures: `x/(sqrt(y) - 1)` with `['x','y']` is certified with `y > 0`; `x + f(y)` pins the exact set. A strict `R(e)` therefore persists on a neighbourhood in the
`W_j` variables, which is what the recursion needs for several distinct later variables. A custom facet whose
requirement expressions are not continuous voids the lemma (documented in the facet contract; the guard cannot check
it). `defined(f(y))` of an unregistered `f` is covered by D4 through the certificate's formal node (certificates always run in
formal mode: the public operation only ever uses formal mode)
(`x + f(y)` with `['x','y']` returns `0` with `defined(f(y))` and `defined(Derivative(f(y),[1]))`); `f(x)` with
`['x','y','x']` returns `0` with `defined(Derivative(f(x),[1,1]))`, since order 3 needs `f′` near `x`.
Requirements that the assumptions proved before the guard are still subject to it (`y + x^(1/2)` with `['y','x']` under
`x ≥ 0` is strengthened to `positive(x)`, which is not proven, and is returned as a condition).

**Engine changes (principles 2, 8).** The `derivative` result gains `steps` (visited plus constructed nodes, so the
call can share one counter) and `hypotheses` (every requirement, before assumption discharge); the `limit` and
`unsupported` results are unchanged (the E3.1a `toEqual` stays). Budget: one counter for the whole call (remaining
budget passed as `maximumSteps`), exhaustion at any order or certificate run is `limit differentiate-steps`; the
per-order `definedness` calls use their own budgets, as in E3.1b. Untidied values share subtrees and per-visit charging
can grow quickly with the order, so the workload is measured and recorded (steps at orders 2–4 for the acceptance
fixtures under the default 10,000) before the limit is fixed. Diagnostic rule ids carry the order (`order-2:operator:
multiply`), in deterministic order; diagnostics on or off change no result.

**Conditions.** The result's conditions are the projection of the union of every order's requirements (strengthened),
the certificate requirements and the tidy step's conditions, deduplicated by `predicateKey` and with `nonnegative`
dropped next to the same `positive`; an earlier order's requirement is never lost (`d²/dx² abs(x)` is `0` with the
conditions of order 1). Acceptance pins the exact sets in both modes. Repeated single calls do not carry the earlier
call's conditions (documented; the E3.1b "until E3.2" wording is corrected to "use an array").

**Implicit derivative (principles 1, 5, 7).** Input forms: an equation node is detected by `isEqualityNode`
(including revived nodes); a string with exactly one top-level `=:=` is split by the pure `splitEquation` helper (no
dependence on the `parseEquation` factory); any other string or node is `F` meaning `F = 0`. An `AssignmentNode`, a
relational node or a second `=:=` is a `TypeError`/`SyntaxError`, never a silent `unsupported-node`.
`F = subtract(lhs, rhs)` (all forms give the same `F`, tested). `dependent` and `independent` are distinct nonempty
free symbols (else `TypeError`). The value is `-F_x/F_y`, differentiating `y` as an independent symbol, with `F_x`
then `F_y` computed on one shared counter in that order (diagnostic rule ids prefixed `F_x:` and `F_y:`; the E3.1b tidy
and projection code is reused, not duplicated).
**Claim (implicit function theorem).** At a point with `F = 0`, `F` continuously differentiable on a neighbourhood in
`(x, y)` and `F_y ≠ 0`, `y(x)` exists locally, is differentiable and `dy/dx = -F_x/F_y`. The guard applies to every
requirement of `F_x` and `F_y` with **both** `x` and `y` as later variables, **without certificate runs** (review 6,
option a): strengthening and the kind filter only (a non-strict kind other than `defined` of an unregistered call that
mentions `x` or `y` is `non-open-hypothesis`). Both runs succeeded, so every node depending on `x` or `y` has a rule,
and by the facet contract each is C¹ near its argument value where its strengthened requirements hold; `F` is C¹ near
the point by composition, and an unregistered `F` is covered by the C¹ contract of D4 (so `f(x, y) =:= 0` reports
`defined(f(x, y))` and the guard-filtered requirements of the two first partials, with no second-partial node). The
conditions are that union plus `nonzero(F_y)`. **D3 extended (review 6):** *every* condition of `implicitDerivative`
stays in `conditions` in both modes and `assumed` is never returned, because the curve has measure zero in the plane
(`y - x + sign(y - x) =:= 0` has the line `y = x` as its zero set, `F_x = -1`, `F_y = 1`, and the `sign` facet's
`nonzero(y - x)` excludes the whole curve, where `F` is discontinuous: a generic projection would hide that). The value
is `-F_x/F_y`, the slope of the level set through the point, and equals `dy/dx` of the caller's curve only where `F = 0`;
the code never checks that a point lies on the curve. A `nonzero(F_y)` that is identically zero (`F` has no `y`) is
`rule-hypothesis-disproven`.

**Packaging.** `src/calculus/implicit.ts` (`createImplicitDerivative`, reusing `DifferentiateOptions`,
`DifferentiateResult` and `DifferentiateReason`, so `public-api.json` is unchanged), `calculus/implicit.js` added
to `CALCULUS_MODULES` in `scripts/verify-bundle.mjs`, the calculus row re-baselined to its measurement plus about 10%
and `all` raised only by the measured delta, `scripts/verify-pack.mjs` calls `implicitDerivative`, the factory-group
test asserts `['differentiate','implicitDerivative','symbolic','EqualityNode']`, `test/public-api.types.ts` checks the
new reason, `docs/api.md` (the E3.1b `RangeError` paragraph is replaced and the higher-order formal contract added),
CHANGELOG (`non-open-hypothesis` can break exhaustive switches), the `src/entries/calculus.ts` comment and a
`module-map.json` row.

**Acceptance (independent oracles).**
1. Known answers, with exact condition sets in `generic` and `all` modes (never structural forms of refined values;
   polynomial and rational results are compared by the E2 exact equivalence, others numerically): `d²/dx² x^3`,
   `d²/dxdy x^2*y^3` for `['x','y']` and `['y','x']`, `d³/dx³ sin(x)`, `d²/dx² (1/x)`, `d²/dx² abs(x)` (value 0 and the
   conditions of order 1 retained), `d²/dx² tan(x)`, `['x','x','x']` on `x^2`.
2. Ordered formal partials: `[1,2]` vs `[2,1]` structurally distinct, `[1,1]`, a third order, `f(x, x*y)` first order
   `unsupported-node`.
3. Independent numeric oracle: nested Richardson differences of random compositions (fixed seed) where all conditions
   hold at every stencil node, with the invariant that every earlier order's value evaluates real and finite over the
   next order's whole stencil; the E3.1b instantiated chain-rule oracle for second derivatives of `f(x^2, y)`;
   `sin(x*y)*exp(x)` agrees numerically in both orders; the non-symmetric classic `x*y*(x^2 - y^2)/(x^2 + y^2)` excludes
   the origin (`assumed` in generic mode).
4. Hand-written boundary cases: rejected or certified `x + 1/floor(y)` (`['x','y']`), `x + log(atan2(y,-1))`;
   `x + f(y)` and `f(x)` with `['x','y','x']` return the conditions above; `x^2*z^(1/2)` with `['x','x']` succeeds and keeps
   `z ≥ 0`; `y + x^(1/2)` with `['y','x']` under `x ≥ 0`; parity of `x*sqrt(y)` and `x*y^(1/2)`; `x + y^(1/2)` in both
   variable orders. **Mutation check by hand once:** disabling the certificate fails the suite.
5. Budget: shared across orders and certificate runs (a budget that covers order 1 but not order 2 is a `limit`), an
   equal retry, diagnostics on/off identical, and the measured step counts recorded.
6. Representation (principle 3): a renamed variable renames the result, parsed/built/revived inputs agree, the two
   formal slot orders are never merged by the code.
7. Implicit: the circle `x^2 + y^2 =:= 1` gives `-x/y` with `nonzero(2*y)`-class condition in `conditions` in both
   modes (D3); `x^2 + y^2 =:= 0` and `(y - x)^2 =:= 0` keep it in `conditions`; `y^2 =:= x`; `x^2 + y^2 =:= r^2`; the
   vertical tangent at (1, 0) fails a returned condition; `F` without `y` is `rule-hypothesis-disproven`; `F → -F`, swapped
   sides and consistent renaming; equation as string, `EqualityNode`, expression, parsed, built and revived; an
   unregistered `f(x, y) =:= 0` under D4; a budget that covers `F_x` but not `F_y` returns a `limit`; invalid
   inputs (`TypeError`, `SyntaxError`). Independent oracle: for fixed `x`, Newton-solve `y` on the curve (fixed seeds),
   difference `y(x ± h)`, compare with `-F_x/F_y`.
8. Targeted: `test/differentiate.spec.ts`, `test/differentiate-higher.spec.ts`, `test/implicit-derivative.spec.ts`,
   `test/derivative.spec.ts`, `test/factory-groups.spec.ts`, `test/public-api.types.ts` through `npm run typecheck`,
   `npm run build`, `npm run test:bundle`, `npm run test:pack`, then the full gate.

**Implementation notes (E3.2).** Done as specified with D3 and D4 (option a for the implicit guard). The engine's
`derivative` result gained `steps` and `hypotheses`, and the engine now calls `definedness` without the caller's
assumptions (the `ask` loop discharges them), so `hypotheses` are complete. Certificates always run in formal mode. A
measured workload (steps to reach orders 1 to 4, with the default budget 10,000): `sin(x)*x^2` 15, 50, 120, 243;
`exp(x)*sin(x)/(1 + x^2)` 32, 139, 520, 2,168 (about 4x per order: order 5 of that fixture exceeds the default);
`x/(sqrt(y) - 1)` 17, 32, 35, 38. Hand mutations (certificate disabled; `nonnegative` strengthening disabled) each fail
the suite. Bundle: `calculus` 149.5 KB (budget 160 KB), `all` 303.3 KB (budget 308 KB).

### E3.3 Vector calculus (revised after review 7)

**Scope.** `gradient`, `hessian`, `jacobian`, `divergence`, `curl` and `laplacian` join `symbolicjs/calculus`
(binding decisions 4 to 6). All return the shared `ExpressionResult` (reason union `DifferentiateReason`), with a MathJS
`ArrayNode` value for vector and matrix results (nested `ArrayNode`s for matrices) and a scalar node for
`divergence` and `laplacian`. Signatures: `gradient(expression, variables, options?)`, `hessian(expression,
variables, options?)`, `jacobian(expressions, variables, options?)`, `divergence(field, variables, options?)`,
`curl(field, variables, options?)`, `laplacian(expression, variables, options?)`.

**Inputs (principles 3, 4, 5, 7).** `variables` is **required** (no discovery from the expression: sorted names lose
solutions under renaming), an array of distinct nonempty free symbols validated with the same `variableName` as
`differentiate` (a single string is a one-element array); duplicates, an empty array, a non-string or a constant is a
`TypeError`. A scalar `expression` (`gradient`, `hessian`, `laplacian`) is a string or node; an array, `ArrayNode` or
matrix there is a `TypeError`. A field or list of expressions (`jacobian`, `divergence`, `curl`) is a JS array of
strings or nodes, an `ArrayNode` (so `gradient`'s own output is accepted), a MathJS dense matrix of nodes (detected by
`isMatrix`, `valueOf()` with size of length 1; a column matrix, a nested array and a sparse matrix are `TypeError`), or a
string that parses to a one-dimensional `ArrayNode` (so a string and its parsed node mean the same). Every entry is a
string or a node: a JS number, bigint, BigNumber or Fraction entry is a `TypeError` (write `'0'`), an `ArrayNode` entry
is a `TypeError` at the top level, and one nested inside an entry is the engine's `unsupported-node`. A bare scalar to
`jacobian` is a `TypeError`; it takes at least one expression. `divergence` needs as many components as variables; `curl`
exactly three distinct variables and three components (right-handed in the order `variables[0..2]`); mismatches are a
`TypeError`. All `TypeError` checks come before `domain: 'complex'` returns `unsupported 'complex-domain'`.

**Computation (principles 1, 3, 4, 5).** Every entry is its own ordered derivative: `gradient` entry `i` is
`∂/∂xᵢ`; `hessian` entry `(i, j)` differentiates by `xᵢ` and then by `xⱼ` (`variables = [xᵢ, xⱼ]`, the same
chain as `differentiate(f, [xᵢ, xⱼ])` including the E3.2 openness guard, never mirrored from `(j, i)`); `jacobian`
entry `(i, j)` is `∂Fᵢ/∂xⱼ`; `divergence` is the sum of `∂Fᵢ/∂xᵢ`; `curl` is `[∂F₃/∂x₂ − ∂F₂/∂x₃, ∂F₁/∂x₃ −
∂F₃/∂x₁, ∂F₂/∂x₁ − ∂F₁/∂x₂]`; `laplacian` is the sum of `∂²f/∂xᵢ²` (chains `[xᵢ, xᵢ]`). One step counter is
shared by every entry and certificate run, in a fixed row-major order; exhaustion anywhere is `limit
differentiate-steps`, never a partial array. Every entry is its own chain (no first-order sharing across a Hessian row),
so total steps are the sum over entries and success or `limit` under a budget does not depend on the order of
`variables`; the combining nodes (sums, differences, `ArrayNode`s) are linear in the entry count and uncharged. The
**failure precedence** is documented: the result is the first failing entry in the caller's row-major order, so the
reported reason can depend on the order of `variables` (`hessian(x*floor(y))` is `non-open-hypothesis` for `['x','y']`
and `no-derivative-rule` for `['y','x']`, both pinned). **Tidy** (`limits.refineSteps` applies per entry, documented, so the total is entries × `refineSteps`; a tidy that hits
its limit on an entry keeps that entry untidied and records `tidy-skipped` with the entry's prefix): each entry (or the final sum, for `divergence`, `curl`
components and `laplacian`) is tidied by `refine` under that entry's own requirements, as in E3.1b; the result's
conditions are the union of every entry's requirements and tidy conditions on the original domain, projected once
(E3.1b generic rule, `excluded` never emitted). An entry's value is claimed only where all of the result's conditions
hold, which is sound: the conjunction implies each entry's own conditions. The union can be jointly unsatisfiable
while each entry's conditions are satisfiable (`divergence(['sqrt(x)', 'sqrt(-x)'], ['x','y'])` has `x > 0` and
`-x > 0`): the result is then vacuous, not wrong, and is returned with the undecided domain (pinned; no conflict is
inferred from the assumption-set swallow in the tidy step). The meaning: `gradient` and `jacobian` are arrays of partial
derivatives and make no claim of total (Fréchet) differentiability; `laplacian`, `divergence` and `curl` are Cartesian in
the given variables; `curl` is three-dimensional only (no two-dimensional scalar curl); a result's conditions are the
intersection of every entry's conditions, so an entry may be valid on a larger set (completeness loss by design, decision
4); in generic mode the claim holds where both `conditions` and `assumed` hold. A `rule-hypothesis-disproven`, `limit` or
other failure in any entry is the result (no partial vector).

**Contract.** The `Derivative` formal contract is that of E3.2 (D4): every unregistered function has continuous
partials of the needed order near the point. `hessian` computes both `(i, j)` and `(j, i)`; for an unregistered
function the nodes stay structurally distinct, and for registered functions equal values are never assumed (the
Schwarz theorem needs `C²`, which the guard does not certify for non-smooth custom facets). A field given as a
previous result carries none of that result's conditions (the E3.2 repeated-call rule). **A composed call answers a
question about the intermediate expressions:** `curl(G)` is the curl of the expressions `G` under curl's own conditions;
no claim about `curl(∇f)` is made (the call's own conditions must also hold, `G = ∇f` is not certified on a
neighbourhood, and for an unregistered `f` the components are differences of distinct formal nodes that are zero only in
value under D4, never structurally). The same holds for `jacobian(gradient(f))` versus `hessian(f)` and
`divergence(gradient(f))` versus `laplacian(f)`; use `hessian` and `laplacian` for second-order claims about `f`.

**Refactor (principles 4, 6).** `finishResult` is split into `tidyEntry(value, predicates, steps, context)` (the refine
call under the entry's property predicates plus refine's conditions merged) and `projectResult(value, predicates, steps,
context, placement)` (the ask loop, disproven and identically-zero checks, unrepresentable mapping, scalar-domain
discharge, `nonnegative` next to `positive`, generic projection and freezing; it accepts an `ArrayNode` value);
`finishResult` stays as their composition so `differentiate` and `implicitDerivative` are unchanged. Regression evidence:
`test/differentiate.spec.ts`, `test/differentiate-higher.spec.ts` and `test/implicit-derivative.spec.ts` pass with no
edits, and a one-variable `gradient` equals `differentiate` in its entry value and conditions in both modes.

**Diagnostics.** Rule ids carry an entry prefix in row-major order, engine steps then that entry's tidy steps:
`entry-0-1:order-2:operator:multiply` (matrix entries), `entry-2:` (vector entries), `component-2-0:` (curl: component, then the term of the difference), `term-1:` (sums). Diagnostics on or off change no result.

**Packaging.** `src/calculus/vector.ts` (`createGradient`, `createHessian`, `createJacobian`, `createDivergence`,
`createCurl`, `createLaplacian`), added to `calculusDependencies`; the new module joins `CALCULUS_MODULES` in
`scripts/verify-bundle.mjs`, the calculus row is re-baselined to its measurement plus about 10% only if it exceeds
160 KB, and `all` moves by the measured delta; `scripts/verify-pack.mjs` calls `gradient` and `curl` and asserts `'gradient' in core === false`; the factory-group
test asserts `['curl','differentiate','divergence','gradient','hessian','implicitDerivative','jacobian','laplacian',
'symbolic','EqualityNode']`, and its collision check shows that none of the six names exists in MathJS 15.2;
`docs/api.md`, CHANGELOG, a `module-map.json` row. `ArrayNode`s are built per shape from a template parsed through
`host.nodes.parse` and `map`ped (the template is never mutated, new nodes are frozen), so no public
`math.symbolic.nodes` surface is added; `public-api.json` is unchanged because the factories are not entry exports.

**Acceptance (independent oracles; every fixture passes explicit `variables`).**
1. Hand-computed known answers with exact condition sets in both modes: `gradient(x^2*y + sin(z), [x,y,z])`;
   `hessian(x^2*y^3, [x,y])` is `[[2y³, 6xy²], [6xy², 6x²y]]`; `jacobian([x*y, x + y^2], [x,y])` (asymmetric, so a
   transposition fails) and a non-square `jacobian([x*y*z, x + z^2], [x,y,z])` (2 by 3); `divergence([x^2, y^2, z^2],
   [x,y,z])`; **an asymmetric curl with three distinct nonzero components**, `curl([y*z, x*z^2, x^2*y], [x,y,z])` (components `x^2 - 2*x*z`, `y - 2*x*y`, `z^2 - z`, derived by hand in the test),
   plus `curl([y, -x, 0])` is `[0, 0, -2]`; `laplacian(x^2 + y^2 + z^2, [x,y,z])` is
   `6`; `gradient(log(x) + 1/y, [x,y])` has `x > 0` in `conditions` and `y ≠ 0` in `assumed` (combined across entries).
2. Consistency checks (labelled so: they show that the engine's mixed partials commute and are unchanged by a global
   sign error or a cyclic permutation of curl's components, which item 1's asymmetric curl catches): exactly via E2
   `expand` on polynomial fixtures, `curl(gradient(f))` is `0` and `divergence(curl(F))` is `0`, and `laplacian(f)` equals
   `divergence(gradient(f))`; numerically elsewhere only at points where both calls' conditions hold.
3. Decision 5 evidence: a test-only registered function `g(u, v)` with a facet giving inconsistent partials (`∂g/∂u = v`,
   `∂g/∂v = 0`): `hessian(g(x, y), [x,y])` has `H[0][1] = 1` and `H[1][0] = 0` (no mirroring, no transposition). For an
   unregistered `f(x, y)`: `H[0][1]` is `Derivative(f(x, y), [1, 2])`, `H[1][0]` is `[2, 1]`, structurally distinct;
   `hessian(f)` equals `jacobian(gradient(f))` entry by entry structurally (conditions differ: no guard in the
   composition); each entry equals `differentiate(f, [xᵢ, xⱼ])` in value and condition set (a **parity** check). The
   non-symmetric classic `x*y*(x^2 - y^2)/(x^2 + y^2)` has numerically equal mixed entries away from the origin and
   `nonzero(x^2 + y^2)` in both; `hessian(x*floor(y))` is `non-open-hypothesis` for `['x','y']` and `no-derivative-rule`
   for `['y','x']`; `curl(gradient('f(x,y,z)'))` is the structurally nonzero difference of distinct formal nodes.
4. Numeric oracle (fixed seed): gradient, Hessian (nested Richardson), jacobian, divergence, laplacian and curl of
   random fields with no symmetry against central differences at points where all conditions hold at every stencil node.
5. Representation (principle 3): renaming variables renames the result; arrays of strings, arrays of nodes, `ArrayNode`s,
   MathJS matrices and a field string agree; parsed, built and revived nodes agree. **Permuting `variables` by σ**
   transforms the successful result per operation: gradient entries permute; Hessian rows and columns permute;
   jacobian columns follow the variables and rows the expressions; divergence (field permuted with the variables) and
   laplacian are invariant; curl's components permute and are multiplied by `sgn(σ)` (a pseudovector, right-handed in the
   order of `variables`).
6. Failures and effects: `TypeError` for duplicates, constants, an empty list, length mismatches, a curl dimension other
   than three, numbers or non-node entries, nested arrays, an array passed to a scalar operation, a bare scalar to
   `jacobian`, before `domain: 'complex'`; a vacuous union (`divergence(['sqrt(x)', 'sqrt(-x)'], ['x','y'])`) is returned
   with both conditions; a shared budget (one entry fits, all do not, is a `limit`; success does not depend on the order of
   `variables`), an equal retry, diagnostics on and off identical, frozen results, inputs not mutated. **Measured step
   counts** for Hessian and Jacobian fixtures under the default 10,000 are recorded as in E3.2.
7. Targeted: `test/vector-calculus.spec.ts`, `test/differentiate.spec.ts`, `test/differentiate-higher.spec.ts`,
   `test/implicit-derivative.spec.ts`, `test/factory-groups.spec.ts`, `npm run typecheck`, `npm run build`,
   `npm run test:bundle`, `npm run test:pack`, then the full gate.

**Implementation notes (E3.3).** Done as specified (documented row-major failure precedence). Measured steps under the
default 10,000 (smallest sufficient budget): `hessian(x*y^2 + sin(x*z))` 324, `hessian(exp(x*y)*sin(z)/(1 + x^2))`
751 (three variables, nine entries), `jacobian([y*z, x*z^2, x^2*y])` 73, `curl` of the same field 54. The test-only
registered function with inconsistent partials pins `H[0][1] = 1`, `H[1][0] = 0`.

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

- **Expression swell in higher derivatives.** Tidy once at the end (a tidied intermediate equals the derivative only under `refine`'s conditions) and budget the
  node count, with the measured workload recorded in E3.2.
- **Formal derivative evaluation.** Preserve slot order through substitution and printing/parsing. Evaluation of formal `Derivative` has no numerical implementation.
- **Condition explosion** (every quotient adds `nonzero`). Normalize the conditions
  through the kernel.

### Review record

| Date | Revision | Reviewer | Verdict | Disposition |
|---|---|---|---|---|
| 2026-11-29 | E3.1a plan (working tree on `6195fa0`), review 1 | symbolicjs `architect`, Claude Code | revise (changes 1–11; one short pass) | folded: pole and defined requirements, zero-partial requirements, exponent classification, disproven rules, built-in vs user-defined, per-slot facets, asec/acsc, real-domain definedness, three-outcome oracle, binding text |
| 2026-11-29 | E3.1a second pass | symbolicjs `architect`, Claude Code | revise (items 1–3, minor 4–7; no further pass once folded) | folded: facet calls independent of the variable, log/log2/log1p/nthRoot facet requirements, decision 2 rows, `unrepresentable-requirement` |
| 2026-11-29 | E3.1b draft (working tree on `807a779`), review 3 | symbolicjs `architect`, Claude Code | revise (changes 1–10; one short second pass) | folded in the revised E3.1b; D1 (one dependent slot) and D2 (no core registry entry) are conservative deviations awaiting developer confirmation |
| 2026-11-29 | E3.2 draft (working tree on `72a6ef1`), review 5 | symbolicjs `architect`, Claude Code | revise (items 1–6, one short second pass) | folded in the revised E3.2; D3 (`nonzero(F_y)` stays in `conditions`) and D4 (C^k contract for unknown functions) are conservative decisions awaiting developer confirmation |
| 2026-11-29 | E3.3 draft (working tree on `0f3cc2c`), review 7 | symbolicjs `architect`, Claude Code | revise (items 1–11, no further pass with documented row-major precedence) | folded: composed-call contract, curl pseudovector permutation, `finishResult` split, decision 5 evidence, input normalisation, row-major failure precedence, labelled consistency checks, diagnostics ids, vacuous unions, packaging, meaning |
| 2026-11-29 | E3.2 revised, review 6 (second pass) | symbolicjs `architect`, Claude Code | proceed (six text changes, no further pass) | folded: facet contract and lemma, certificate requirement filter, implicit option (a), D3 extended to every implicit condition, decision 7 amended, `public-api.json` wording; certificates run in formal mode because the public operation only uses formal mode |
| 2026-11-29 | E3.1b revised, review 4 (second pass) | symbolicjs `architect`, Claude Code | revise (three text changes, no further pass); D1 and D2 accepted as sound | folded: zero-nonzero contradiction, resolved/nested `Derivative`, binding text consistency |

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
   - `Derivative` is recognised by the symbolicjs engine only, never imported into
     the MathJS namespace (E3.1b D2 replaces a registry entry pending the developer's confirmation). Evaluation fails as an undefined function, and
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
     `nonzero(F_y)` (superseded by E3.2 D3, pending the developer's confirmation: every condition stays in `conditions`
     in both modes, and the union is of the guarded requirements of `F_x` and `F_y`).
   - Valid only at points on `F = 0`, which is documented.

**Minor:**

- `variables` means the order of differentiation in `differentiate`, and the
  coordinates in the vector operations. Both are documented.
- Units and matrices inside the expressions give `unsupported`.
