# Solver algorithms and guarantees

SymbolicJS composes narrow recognizers over MathJS expression trees. A recognizer
must prove that its input has the expected shape before rewriting it; otherwise it
returns a typed unsupported result and dispatch advances. Candidate values are
always checked against the original `EqualityNode` rather than only a transformed
residual.

## Dispatch and isolation

The dispatcher tries single-occurrence isolation, isolated trigonometric rules,
compound trigonometric rules, and rational-polynomial extraction in that order.
Optional bounded numeric search is last. Complex mode is deliberately narrower and
dispatches only to the polynomial engine.

Isolation reverses arithmetic one operation at a time. Each inverse operation adds
conditions before it changes the tree: denominators and symbolic coefficients are
nonzero, real even roots are nonnegative, logarithm arguments are positive, and
inverse circular values remain in principal ranges. Absolute value and reciprocal
integer powers create explicit, budgeted branches.

## Trigonometric families

Isolated `sin`, `cos`, `tan`, `sec`, `csc`, and `cot` equations produce complete
families parameterized by a hygienically allocated integer symbol. Affine inner
arguments are inverted symbolically. Equivalent families are alpha-normalized and
deduplicated before return.

Compound rules cover same-argument Pythagorean identities, sine-cosine products,
polynomials in one circular-function atom, and linear sine/cosine combinations via
an amplitude-phase construction. Mixed arguments or frequencies remain typed
unsupported outcomes unless bounded numeric fallback is explicitly requested.

## Polynomial solving

The polynomial extractor represents coefficients as a sparse target-relative map
and preserves original denominator conditions. Real affine and quadratic formulas
are exact. Cubics use depressed-cubic discriminant cases, including repeated roots,
the one-real-root branch, and a real trigonometric construction for three-real-root
cases. Quartics prefer a compact biquadratic reduction and otherwise use a Ferrari
resolvent construction. A symbolic leading coefficient is never silently assumed
nonzero: the solver records the `a = 0` case as excluded, and the default generic
presentation drops it while disclosing `a != 0` in the result's `assumed` list.

## Classification and generic presentation

Every isolation and polynomial path classifies its solutions through one shared
function (`src/solve/conditions.ts`). A result is `partial` when part of the
equation was unsupported, when a candidate is unproven, or when a parameter case
is excluded, in that order; otherwise it is `finite`. Results are produced in this
canonical form, which is the `conditions: 'all'` view. A second shared step applies
the default `generic` view at each public boundary: it removes conditions and
branches that only concern a lower-dimensional parameter set (a zero or nonzero
condition on a rational function of the parameters that is not identically zero)
and records each removal in `assumed`. Solvers that call other solvers internally
request the canonical form, so the presentation happens exactly once.

Candidate verification proves radical solutions symbolically. The normalized
difference treats `sqrt(u)` and `nthRoot(u, n)` as atoms and reduces each power
`r^e` with `e >= n` to `u^floor(e/n) * r^(e mod n)`, an identity wherever the
radical is defined; the atom's definedness stays a requirement of the proof. When
that does not settle a real-domain candidate, verification retries with the
candidate's own conditions as assumptions under the real-algebraic profile, which
proves, for example, `sqrt(x^2) = x` for `x >= 0`.

Numeric real-coefficient polynomials use an independently implemented simultaneous
Aberth-style iteration. Coefficients are normalized and variable-scaled; roots are
polished, conjugate-normalized, clustered for multiplicity, and measured by a
scale-aware backward residual. Real mode filters the complete complex set to
verified real roots. Explicit complex mode returns all distinct roots with
multiplicity when degree accounting and residual checks succeed.

## Differentiation

`differentiate` walks the tree with the registry's derivative facets and operator rules (sum, product, quotient,
power with a constant exponent or base, general power) and records the **sufficient hypotheses** of every rule used,
including those of arguments whose own partial is zero, plus the original's definedness. The value is the derivative
where all hold. The result is tidied by `refine` under those requirements. A user-defined function becomes the ordered
`Derivative(f(u), [slots])` node (one dependent argument). Higher orders differentiate the untidied value of the
previous order; a requirement mentioning a later variable is strengthened (closed to strict) and certified by
differentiating its expression, so it holds on a neighbourhood in that variable. `implicitDerivative` is `-F_x/F_y` by
the implicit function theorem on `F = 0`. The vector operations are ordered chains per entry on one budget with the
conditions unioned and projected once. Evidence: hand-derived answers, nested Richardson differences, an instantiated
chain-rule oracle and mutation checks of the formal rule and the guard.

## Bounded numeric fallback

General real fallback requires `numericFallback: true` and a finite interval. The
engine compiles one residual, caches evaluations, adaptively subdivides curved,
near-zero, and partly invalid regions, refines sign-changing brackets with
bisection, and probes local residual minima for tangent/even-multiplicity roots.
Every evaluation and refinement consumes deterministic budgets.

Undefined samples split or terminate local search and are never accepted as
candidates. Endpoints obey their open/closed flags. Candidate conditions are tested
with a safety margin, and the original equality must pass scaled verification.
Adaptive sampling alone is not a root-count proof, so generic results remain
`partial` even when every discovered candidate is proven.

## Evidence for predicate judgments

A predicate judgment may rest only on:

- exact rational arithmetic;
- the value of a literal or caller-bound scalar, read in its own representation
  (number, bigint, Fraction, BigNumber, Complex);
- the justified facts of a standard named constant (for example, `pi` is a
  positive real; nothing about its integrality);
- sound structural rules.

A closed compound expression is never evaluated to decide a property, so underflow,
overflow and cancellation cannot become proofs. Where no rule decides, the
judgment is unknown and its requirement is returned. Candidate verification still
samples numerically, as evidence only.

## Sign inference

In the real domain, the predicate engine infers the possible signs of an
expression (a subset of {negative, zero, positive}) compositionally.

- **Exact rational constants** have their exact sign.
- **Free symbols** take their sign from the assumptions.
- **Function calls and names the namespace or scope resolve** are judged by the
  engine's other rules.
- **Operators:**
  - sums follow the sign-addition table;
  - products multiply signs;
  - quotients require a nonzero divisor;
  - integer powers follow parity;
  - other powers are positive only for a positive base.

A sign property is proven when the inferred set lies inside it, and disproven when
the two are disjoint, in both cases only when every requirement is proven.
Otherwise the engine keeps its finer rules. Constant subtrees are decided in exact
rational arithmetic, so cancellation in floating point cannot flip a sign. A
property test checks every proven sign against exact evaluation at rational samples
that satisfy the assumptions.

## Exact radical presentation

Exact numeric radicals are reduced before a candidate is verified:

- **Perfect powers** are extracted by bounded trial division, `root(p/q, n) =
  (A/q)·root(B, n)` where `p·q^(n−1) = A^n·B`. Each extraction is checked in
  bigints.
- **Denominators** are rationalized.
- **Integer logarithm ratios** are evaluated exactly.
- **Exact constant subtrees** fold to reduced rationals.

Only nonnegative rational radicands within a size bound are rewritten. Larger
ones are left as they are.

## Verification status

- `symbolic` means substitution and simplification proved the equality.
- `construction` means a narrow algebraic or periodic derivation establishes the
  candidate/family.
- `bracket` records a sign-changing interval refined to a verified root.
- `residual` records a scale-aware numeric residual.
- `sample` identifies a verified near-zero sample or local-minimum candidate.

Sampling of remaining symbolic parameters is falsification evidence only. A match
does not become a general proof; a mismatch rejects the candidate.


## Real sets and inequalities

Rational functions are read as exact numerator and denominator polynomials.
The solver retains each original denominator guard, including restrictions
that disappear during cancellation. On the defined domain, the sign of
`N/D` equals the sign of `N·D`. One Sturm partition isolates all roots
of the distinct factors. The chart decides the Boolean predicate in each
open cell and at each root. Exact evaluation at rational samples checks
the resulting set against the original operands.

Monotone isolation certifies the common original domain before applying
an inverse. It clamps the threshold against the function's range, reverses
direction for a decreasing inverse, and handles zero multipliers separately
from positive and negative multipliers. Certified endpoints represent
supported transcendental cuts such as `log(2)`. An unrepresentable preimage
yields an unsupported result.

Real analysis intersects the original domain with the regions where the
derivative and its requirements are established. Certified one-sided signs
and continuity classify critical points and included boundaries.
Monotonicity can bridge a certified isolated derivative zero. Curvature
uses a second-derivative chart and retains gaps where that evidence fails.
Endpoint closure uses relative continuity on the original domain.


## Matrices, systems and recurrences

Matrix elimination first certifies the original rational-function domain
and clears the row denominators. Bareiss division remains exact over the
integer polynomial ring. The signed final pivot gives the determinant after
correction for row scaling. Rank needs a nonzero minor and a zero trailing
block or dimension bound. RREF verifies a row-equivalence witness, and
nullspace checks both residuals and independence on the free coordinates.

The affine system solver fixes an internal row and target order before
pivoting. For nonlinear equations that become affine in one target, triangular
substitution preserves the coefficient-zero case as a separate branch.
Exact gcd and factorization establish the univariate rational candidates
and count other real roots. Sylvester elimination applies to supported
two-variable systems and verifies both original equations after specialization.
An infinite or unrepresented fiber leaves the result partial.

Recurrence solutions reconstruct the characteristic polynomial from its factors
with multiplicities. The forcing term satisfies an exact polynomial identity
after its exponential factor is removed. Exact checks of the first terms use the
observed recurrence order and first index. Together with the characteristic
and forcing certificates, those terms determine the sequence uniquely.


## Local series, limits and singularities

The local series kernel tracks ramification and absolute precision through
sums, products, inversion and substitution. The registry's checked local
models establish the original real domain and certify the analytic remainder.
The representation keeps positive logarithmic powers at the requested order
when needed for the stated bound. Punctured probes increase internal precision
within their work limit when cancellation removes leading terms.

At finite points limits combine independent side certificates relative to the
original domain. At infinity the rational leading-degree rule or reciprocal
chart applies. Unresolved original expressions may use determined extended-real
arithmetic, continuity, exact growth comparisons or bounded oscillation
arguments. Oscillatory divergence requires incompatible subsequences of the
whole expression. A divergent phase needs whole-side continuity to supply
the repeated phase values used by the proof.

Singularity candidates come from finite endpoints of the original real
domain. A pole of order k needs matching nonzero coefficients after
reflecting one Laurent germ into the signed coordinate. A proven blowup
without that coefficient proof remains an infinite discontinuity. Unknown
breakpoints, unrepresented domains and unsupported endpoint classifications
produce partial coverage.


## Integration

Antiderivative dispatch starts with linearity, powers and registry tables.
Substitution uses an exact rational derivative ratio to discover a fresh
coordinate, then verifies the pulled-back primitive on the original
expression. Rational integration divides out the polynomial part and
shares the exact prime-power decomposition with `apart`. Linear factors
use logarithms or negative powers. Quadratics split off the derivative
of the factor, complete the square and reduce repeated powers before
using the decided logarithm or arctangent branch. Tabular parts, cyclic
parts and supported trigonometric-power reductions follow.

A candidate is checked by differentiation under its original-domain and
candidate conditions. The exact normal form verifies algebraic identities
and trusted elementary identities. Deterministic numerical samples can
reject a candidate when they find a mismatch.

Definite integration certifies the original continuity pieces and the
candidate’s derivative scope. At each improper end it proves convergence
with an inward primitive limit, and each convergent piece contributes its
own endpoint difference. The half-angle strategy uses certified comparison
with π to count chart jumps exactly. It accumulates the inward endpoint
values and the jump contributions for every chart between the bounds.

Quadrature uses a nested G7–K15 panel, an absolute-deviation error rescaling
and an error floor based on binary64 roundoff. It bisects the panel with the
largest estimated error and keeps the previous panel until both child
estimates are available. Finite partitions cover the original interval.
Infinite charts apply their rational change of variable and Jacobian only
after a convergence proof. The result labels its error estimate heuristic.
