# Epic 2: exact polynomial algebra over the rationals

**Survey rows:** "Exact univariate polynomial arithmetic and factorization over the
rationals" (2 → 5) and "Polynomial expansion, factoring and rational expressions"
(3 → 4).
**Release:** 0.9.0 (prepared on `roadmap`; E2.6b is deferred, it is opt-in). **Depends on:** E1.4 for the shared public result type. The internal polynomial core can proceed independently.
**Review:** architect review 1 and the charter-alignment review adopted; review decisions are folded into the chapter text at epic start (2026-11-29). The *Review decisions* section remains the authority where any wording differs.

## Goal

An exact, bigint-backed polynomial substrate, used by later epics:

- within deterministic work limits the solver extracts exact rational roots and multiplicities at any degree,
  and irreducible factors of degree ≤ 4 with exact formulas;
- users get `expand`, `factor`, `cancel`, `together` and `apart`;
- E4 gets real-root isolation for sign charts.

## Non-goals

- Algebraic number fields and RootOf.
- Factoring over extensions.
- Gröbner bases.
- Public finite-field arithmetic (mod-p code stays internal).
- Multivariate factorization (only the multivariate gcd, in E2.6).

## Public API (fixed in this plan)

All in a new install group `symbolicjs/algebra` (`algebraDependencies`), included
in `all`:

| Function | Returns | Notes |
|---|---|---|
| `expand(expression, options?)` | `ExpressionResult` | polynomial input: distributes products and integer powers; parameters allowed; rational input is `not-polynomial` |
| `factor(expression, options?)` | `ExpressionResult` | univariate over ℚ, lowest terms first: content × irreducible factors with multiplicity; other symbols are not factored |
| `cancel(expression, options?)` | `ExpressionResult` | numerator and denominator divided by their gcd; the cancelled factor is recorded as `nonzero` |
| `together(expression, options?)` | `ExpressionResult` | one fraction in lowest terms (the lowest common denominator, reduced) |
| `apart(expression, options?)` | `ExpressionResult` | partial fractions over ℚ for univariate rational functions; irreducible quadratic and higher factors stay as polynomial numerators |

All five return the shared `ExpressionResult` (see *Review decisions*).

All five names are free in MathJS 15.2. A collision test covers them.

## Chapters

Implementation order (review decision 3): E2.1 → E2.2 → E2.2b → E2.7 → E2.3 → E2.4 → E2.5 → E2.6.

### E2.1 Dense univariate core

- `src/algebra/univariate.ts`: an immutable `IntegerPolynomial` (bigint
  coefficients, primitive and content-free) plus a rational content, giving a
  `RationalPolynomial`.
- Operations:
  - add, subtract, multiply, power;
  - division with remainder over ℚ and pseudo-division over ℤ;
  - gcd by primitive Euclid, with subresultant coefficient control;
  - content and primitive part, derivative, exact evaluation, composition;
  - Mignotte coefficient bound.
- Conversion to and from the sparse views (`src/algebra/engine.ts`) and MathNodes.
- **Budget (review A1, A2).** The core takes an operation-neutral `PolynomialWork`
  budget; it never imports `SolverContext` or `SolverLimits`. Every loop is
  charged before it runs, weighted by coefficient size in 64-bit limbs:
  multiplication, pseudo-division (by the current remainder size), content,
  derivative, exact evaluation, the Mignotte bound, and densification by degree
  before allocation. The solver adapts it from a new `SolverLimits.polynomialWork`
  (`LimitKind` `polynomial-work`) when E2.2 first uses it. Only
  `PolynomialWorkExceeded` maps to `limit`; invariant failures (a non-exact
  divisor) never do.
- **Names (A3).** The type is `QPolynomial` (rational content × primitive integer
  polynomial), distinct from the solver's numerator/denominator pair. The gcd is a
  primitive polynomial remainder sequence.
- **Tests (A3):** the division identity; gcd dividing both inputs and gcd·lcm =
  product; a known gcd(a·g, b·g) = g for coprime a, b; the Leibniz rule and the
  Taylor-shift coefficient for derivatives; exact evaluation; composition; lossless
  node round trips, including a coefficient above 2^53.

### E2.2 Square-free factorization and rational roots in the solver

Amended after the epic-start review (B1–B8) and the focused pass (R1–R7). For E2.2 this section supersedes review decisions 2 and 4 where they differ (R1); the decisions were amended to match.

- **Algorithms** (`src/algebra/squarefree.ts`): Yun's square-free decomposition of
  a primitive integer polynomial, and the rational-root search by the rational
  root theorem, with a fixed, documented trial-division bound
  (`RATIONAL_ROOT_TRIAL_BOUND = 10^6`, not caller-configurable, principle 2).
- **Owner and entry (B1, B2).** The stage runs in `PolynomialEngine.solve`
  (`src/polynomial.ts`), after the degree ≤ 0 and domain-condition handling and
  before the degree dispatch. **Every** residual whose coefficients all have an
  `exactRationalValue` enters it, whether or not it has rational roots, so a
  factor's route and status depend only on the factor. Other residuals keep the
  current path.
- **Stage.**
  1. Make the residual primitive and square-free (Yun): residual = content × ∏ aᵢ^i.
  2. For each aᵢ, extract its rational roots exactly (multiplicity i) and deflate.
  3. Route each remaining factor by domain and degree (B1):
     - **real:** degree 2 to the quadratic formula with the discriminant sign
       decided exactly on the bigint factor (never through `numericValue`);
       degree 3–4 numeric-routed in E2.2 (the existing cubic and quartic owners are
       floating-point for numeric coefficients; exact branch decisions are E2.2b);
       degree ≥ 5 numeric;
     - **complex:** degree 2 to `complexSymbolicQuadraticSolutions`; degree 3–4
       and ≥ 5 to the complex numeric path;
     - a factor's roots inherit the multiplicity i.
  4. Verify every candidate, rational or from a factor, against the **original
     equation** through `solution()` with the domain conditions.
- **Independent invariant (B4).** Before any candidate is accepted, check exactly:
  - residual = content × ∏ (linear factors)^m × ∏ (deflated factors)^i;
  - the Yun factors are pairwise coprime;
  - each factor is square-free (gcd(aᵢ, aᵢ′) = 1).

  On any mismatch, the original residual takes the pre-E2.2 path and a diagnostics
  step records it. Known-answer tests use constructed products with known exponents.
  Today's numeric multiplicities are diagnostic only (a tolerance can merge roots).
- **Status composition (B3, R2, R3, R7; second focused pass items 1–7).**
  - **Numeric factors are never complete, in either domain** (R2, R3). The rule
    lives in the numeric owner, `numericPolynomialSolutions`
    (`src/solve/polynomial/numeric.ts`), so every route that reaches it is covered
    (the stage, the B4/B7 fallback, non-rational coefficients, compound-trig
    auxiliaries). A numeric result is `partial` with reason
    `numeric-search-incomplete`. With no accepted root it is `partial` with empty
    solutions, never `contradiction`: an imaginary-part filter or a rejected
    approximation is not evidence of an empty set (principle 7). Aberth always
    yields `degree` approximations, so a degree count over numeric roots proves
    nothing (principle 5). Certified inclusion (for example disjoint
    Weierstrass/Gershgorin disks in exact arithmetic) is a possible E2.7 extension.
  - **Completeness.** The composed result is complete only when every root of the
    residual is accounted for exactly: each is either an exact accepted candidate
    (rational, or from the quadratic formula on an exact factor with an exactly decided discriminant) or a candidate rejected with
    exact evidence (exact substitution into the domain conditions). In the complex
    domain this means that the exact counts, with multiplicity, accepted plus
    exactly rejected, equal the residual's degree; this count overrides the
    `partial` scope that `complexSymbolicQuadraticSolutions` reports today. In the
    real domain, a factor is complete only when its owner's branch split was
    decided exactly and every candidate is exact and verified or exactly rejected. Numeric rejections never
    count. So complex `(x^2-1)/(x-1)=0` is `finite` {−1}.
  - **Otherwise** the result is the weakest component: `limit` wins, then `partial`
    with the reason chosen by class precedence. Coverage reasons
    (`numeric-search-incomplete`, unsupported reasons) come before
    `verification-inconclusive`, which comes before `degenerate-case-excluded`.
    Canonical factor order is used only within a class, as
    `mergePartialSolveResults` does. So `applyAssumptions` can never promote a
    result with a coverage gap.
  - `contradiction` is returned only when every component is exactly empty (R7
    narrowed).
  - **Numeric cubic and quartic owners** (`src/solve/polynomial/cubic.ts`,
    `quartic.ts`): the `numeric-cubic` and `numeric-quartic` paths follow the same
    rule as the numeric owner on every route (the stage, the fallback, non-rational
    coefficients). They are `partial` (`numeric-search-incomplete`), never a
    tolerance-based `contradiction`. So real `x^4 + 1` is `partial` with empty
    solutions until E2.2b gives it an exact `contradiction`.
  - **Compound trigonometric** (`src/compound-trigonometric.ts`) passes an
    auxiliary's partial reason through instead of rewriting it to
    `verification-inconclusive`. When the auxiliary is `partial`, an empty lift or
    an empty canonical family gives `partial` with empty families and the
    auxiliary's reason, never `contradiction` (third pass B).
  - **Reason ranking (third pass C).** The stage has its own ranking, matching
    `classifySolutions` (`src/solve/conditions.ts`): coverage reasons, then
    `verification-inconclusive`, then `degenerate-case-excluded`.
    `mergePartialSolveResults` in the dispatcher is unchanged.
  - **Exact quadratic sign on every route (fourth pass Q; principles 1, 4, 7).** The
    real quadratic owner (`src/solve/polynomial/quadratic.ts`) decides the
    discriminant's sign and zero exactly, in bigint arithmetic from
    `exactRationalValue`, whenever every coefficient has one, on every route (the
    stage, a skipped search, the B4 fallback). Residuals with non-rational
    coefficients keep the current float decision, a recorded known gap (nit 11).
  - **Owners and limits (nit 4).** Real degree-3 and degree-4 factors go to
    `cubicSolutions` and `quarticSolutions` (not `numericPolynomialSolutions`), gated
    by `polynomialDegree`, and their certificates are wrapped.
  - **Trace labels (nit 5).** `traceRule` (`src/solve/strategies.ts`) labels
    partial cubic and quartic owner results by their certificate as it does finite
    ones; otherwise this is expected diagnostics churn.
  - **Compound-trig reason (nit 7).** The reason passed through is the stronger,
    by the stage ranking, of the auxiliary's reason and the lift's own
    `verification-inconclusive`, keeping today's behaviour for a
    `degenerate-case-excluded` auxiliary with unproven families.
  - **Exact rejections (nit 8).** `solution()` returns `null` for both exact and
    tolerance-based rejections, so the stage counts a rejected rational candidate
    toward completeness only after its own exact check of the domain conditions at
    that root.
  - **Release (nit 10).** E2.2 and E2.2b land on `main` together, so no published
    version carries the interim `partial` state for real cubics and quartics.
  - `remainder` is the original equation, so denominator holes survive. Merged
    roots are ordered real by value and complex by (re, im), and ties keep the
    first.
- **Multiplicity (R4).** A root of Yun factor aᵢ has composed multiplicity exactly
  i. Yun factors are square-free, so a numeric multiplicity above 1 for a root of
  aᵢ means distinct roots merged (principle 5). That cluster reports multiplicity
  i, which covers only one of the merged roots, and the component is `partial`.
- **Certificates (B5, R5).**
  - The `factorization` kind and the public union change ship in E2.2 (fourth
    pass nit 3): rational quartic factors already reach the quartic owner, whose
    approximate roots carry `quartic` certificates. E2.2b's new exact cubic and
    quartic constructions use the E2.2 wrapper.
  - Every cubic or quartic certificate produced through the stage is wrapped in a
    `factorization` certificate (`{kind: 'factorization', factor, multiplicity,
    inner}`), including when the factor is the whole primitive residual (no
    rational roots, i = 1). The route and evidence then depend only on the factor
    (principles 3 and 4).
  - The factor is emitted losslessly (`toNode`). `inner.coefficients` are the
    primitive factor's coefficients.
  - Rational roots carry only their exact-substitution verification.
  - The public certificate union grows: `public-api.json`, the docs and the
    CHANGELOG change.
  - A repeated root of the input is a simple root of some aᵢ with i ≥ 2. The cubic
    and quartic repeated-root branches are therefore not reached by rational inputs
    through the stage, but stay reachable through the B4/B7 fallback and for
    non-rational coefficients, so that code is kept.
- **Degree limits (B6).**
  - `maximumDegree` (compound trigonometric) and the input-size checks still gate
    the full residual before the stage.
  - `polynomialDegree` (default 4) applies to factors routed to the formulas.
  - `numericPolynomialDegree` applies to factors routed to the numeric path.
  - So `(x-1)^40` solves exactly, and a degree-33 irreducible is still `limit`.
- **Exhaustion and skipped searches (B7).**
  - Exhausting the new `polynomialWork` limit (`LimitKind` `polynomial-work`,
    default 5·10⁶ weighted units, high enough that no current snapshot becomes
    `limit`; checked) returns `limit` and never a partly deflated answer.
  - Polynomial work is charged only to `polynomialWork`, not `totalWork`; this is
    stated in the API docs.
  - A skipped trial-division search sends the original residual down the
    pre-E2.2 path. That path's status is the one the owners now report: `partial`
    for every numeric route, including `numeric-cubic` and `numeric-quartic`, in both
    domains; complete only for routes whose branch split and candidates are exact,
    which includes the real quadratic owner with rational coefficients (Q). The skip is a diagnostics step.
  - **Search cost (R6).**
    - Degree-1 Yun factors take their root directly, with no search.
    - An exact zero root x^m is stripped first (multiplicity m), and the cofactor
      is searched. A cofactor left after trial division to 10^6 is prime when it is
      below 10^12, and counts as factored. A larger cofactor left unfactored means a
      skipped search.
    - The divisor count ∏(eₖ+1) is computed from the factorization and capped
      (`RATIONAL_ROOT_CANDIDATE_CAP = 10^5`, fixed and documented) before any list
      is built. A larger candidate set is a skipped search, not exhaustion.
    - Candidates are tried smallest |r| and s first. After each found root, the
      candidates are re-derived from the deflated polynomial.
    - One `polynomialWork` budget per `PolynomialEngine.solve` call covers Yun, the
      search and the B4 check (R7).
  - Exact coefficients handed to the formula routes are nodes built with
    `exactIntegerSource`, never rounded to Number (R7).
  - Number-instance decimals are read as the shortest decimal they print as
    (`0.1` is 1/10), as `exactRationalValue` does; stated in the API docs (R7).
  - Only `PolynomialWorkExceeded` maps to `limit`. Invariant failures go to the B4
    fallback.
- **Tests (B8):**
  - Yun reconstruction, coprimality and square-freeness;
  - a brute-force rational-root comparison on small coefficients;
  - `x^k` (a zero root of high multiplicity);
  - `(x^2-1)/(x-1) = 0` rejects 1;
  - `solve(f)` and `solve((x-1)*f)` agree on f's roots, exactness, evidence and
    status for f = x²+1 (complex), x³−2 (real) and x⁵−x−1 (both domains);
  - `0.1x − 0.3 = 0` gives exactly 3 in a Number instance;
  - a rational root with numerator > 2^53 survives `solution()` exactly in
    Number, BigNumber and Fraction instances;
  - degree 33 irreducible (`limit`), and a cubic with a rational root under
    `polynomialDegree: 2`;
  - `polynomialWork` exhaustion gives `limit`;
  - `(x^2+1)^2` and `x^2+1` in the complex domain are exact, `finite` and complete
    (formula route on an exact factor);
  - `(x-1)*(x^5-x-1)` is `partial` (`numeric-search-incomplete`) in both domains;
  - `sqrt(2)*x^5 - x - 1` (real) is `partial`;
  - real `x^6+x+1` is `partial` with empty solutions, not `contradiction`;
  - a real product of an exact quadratic factor and a numeric factor stays
    `partial` (`numeric-search-incomplete`) under an assumption that proves the
    quadratic roots (the inconclusive-cubic variant moves to E2.2b);
  - a real compound-trig auxiliary with a coverage gap is not promoted by an
    assumption, and a `complex-polynomial` partial with an assumption stays
    `partial`;
  - **Q:** with N = 1000003·1000033, `N x^2 + 2(N−1) x + (N−2) = 0` in a Number
    instance (real domain; the rational-root search is skipped) returns exactly
    {−1, (2−N)/N}, complete, never `contradiction`;
  - complex `(x^2-1)/(x-1)=0` is `finite` {−1};
  - a clustered-root complex quintic stays `partial`;
  - `x^3 - x` finds all three rational roots;
  - an incomplete `partial` with an unrelated assumption stays `partial`, in both
    domains;
  - at the `polynomialSolve` level (the dispatcher isolates `x^3-2` first), `x^3-2`
    and `(x-1)*(x^3-2)` agree on the factor's roots, evidence and status;
  - real `x^3 - 3x + 1` is `partial` with three approximate roots (E2.2b makes them
    exact);
  - real `x^4 + 1` is `partial` with empty solutions, not `contradiction`;
  - a large-coefficient irreducible quadratic (coefficients above 2^53) gets the
    exactly correct discriminant sign;
  - a compound-trig real auxiliary that is `partial` and whose only accepted root
    lifts to nothing (|value| > 1) gives `partial`, not `contradiction`;
  - `(x-1000003)*(x^2+1)` finds its rational root (prime cofactor);
  - the primorial linear equation `2*3*5*…*97*x = 1` is `finite`;
  - the product of `(x-k)` for k = 1..33: its trailing coefficient 33! exceeds the
    candidate cap, so the search is skipped and the residual takes the pre-E2.2
    path (`limit`, `numeric-polynomial-degree`), as today. A degree-33 case with
    small rational roots (`x^33 - x`) solves its rational roots and is `partial`
    for its numeric remainder;
  - `0.1x + 0.2x = 0.3` gives exactly 1.
- **Expected churn (reviewed by category):**
  - quartics with a rational root become `finite`;
  - complex quadratics such as x²+1 move from approximate to exact;
  - every numeric polynomial result, in both domains, moves from `finite` (or
    `contradiction`) to `partial` (`numeric-search-incomplete`) unless its roots
    are all exact; this includes complex degree ≥ 2 numeric results today (R2, R3);
  - real numeric cubic and quartic results (`numeric-cubic`, `numeric-quartic`)
    move from `finite` or `contradiction` to `partial` until E2.2b;
  - `rational-polynomial` merges change;
  - compound-trigonometric auxiliaries become exact;
  - cubic and quartic repeated-root branches and multiplicity merges disappear for
    rational inputs.
- **Implementation notes (E2.2 as built).**
  - The solver-level degree-33 case (product of `(x-k)`, k = 1..33) is replaced by
    `720720x^4 + x^2 + 720720`, whose candidate set (240·240·2) exceeds the cap.
    Expanding the degree-33 product takes minutes in the existing residual
    construction (degree 24 already takes about 10 s at the previous commit), a
    pre-existing cost recorded here as a known gap. The unit-level skip of that
    product is tested in `test/squarefree.spec.ts`.
  - Exact radical presentation emitted integers through `toString()`, which
    rounds above 2^53 in a Number instance. The B8 large-root test exposed it, and
    `exactIntegerSource` now lives in `src/core/exact-rational.ts` and is shared
    by `src/core/radicals.ts` and `src/algebra/univariate.ts`.
  - Complex quadratic factors are built directly as exact `re ± im i`, instead of
    through `complexSymbolicQuadraticSolutions`, whose unsimplified values
    (`(0 - sqrt(0^2 - 4)) / (2 * 1)`) would otherwise be shown.
  - Simple roots keep their owner's shape: `multiplicity` is set only when it
    exceeds 1 or the owner stated it.
- **Known gap:** the numeric fallback (`src/solve/polynomial/numeric.ts`) labels a
  candidate that `solution()` rejected as `proven` with residual evidence. No
  completeness or exactness claim in the composition rests on that label.
  Addressed in E2.7.

### E2.2b Exact cubic and quartic branches for rational factors

Amended after its first review (amendments 1–8). It lands on `main` together with
E2.2. One class stays `partial` with a CHANGELOG note: quartics with no positive
rational resolvent root and a nonzero real-root count, for example `x^4 - x - 1`.
0.8.0 reported that class numeric `finite` (amendment 6).

**Input.** A real-domain square-free factor q of degree 3 or 4, with integer
coefficients, primitive, and no rational root, as left by the E2.2 stage.
Non-rational coefficients and the complex domain keep their E2.2 routes. Complex
`x^3 - 3x + 1` stays `partial` even though its three exact real roots are the
full complex set. That is a recorded gap.

**Verification model (amendment 1, blocking).** Constructed roots follow the
E2.2 exact-route model, the one `dfe0cef` applies to quadratic factors.
- **Evidence.** `construction` on the exact factor q, with `exact: true` and
  status `proven`. Every candidate is a root of q by the construction identity.
- **Holes.** Each divisor P of the target in the equation is decided exactly
  through h = gcd(q, P).
  - Cubic: q is irreducible over Q, so h is 1 or q, and all roots or none are
    rejected.
  - Quartic: when 0 < deg h < 4, the roots of h are counted as exactly rejected,
    and q/h (a quadratic over Q) is rerouted through the exact quadratic route.
  - A condition on the target that is not of divisor form, or a target under a
    function, sends the factor to the fallback with a diagnostics step.
- **Numeric cross-check.** Substitution into the original equation is a
  cross-check only. If it fails, the failure is recorded as a diagnostics step
  and the factor falls back. It never drops a root silently, and it never
  completes on its own.
- **Count invariant.** The owner must return exactly the root count of the exact
  branch, or the factor falls back, as for quadratics.
- **Assumptions test.** The `verification-inconclusive` × numeric assumptions
  test becomes a unit-level composition test of `#compose`. Exact cubic
  candidates are `proven`, so no reachable inconclusive cubic exists.

**Exact arithmetic (amendment 2, blocking).** Every construction quantity is
computed in bigint rationals and emitted with `exactIntegerSource`, as the exact
quadratic route does.
- Cubic: p, q, the code's D = (q/2)² + (p/3)³ = −Δ/(108a⁴), the shift, z² and
  1 − z².
- Quartic: depressed p, q, r, the shift, the resolvent root m, and the parts u
  and v of β, γ and both quadratic discriminants in Q(sqrt(m)).
- Δ is computed by the closed-form discriminant for degrees 3 and 4 in
  `src/algebra/root-count.ts` (second pass B). No resultant is added. Each is
  charged to `polynomialWork`.
- Table test of the quartic discriminant:

  | Polynomial | Discriminant |
  |---|---|
  | x⁴ + 1 | 256 |
  | y⁴ + y + 1 | 229 |
  | y⁴ + 2y² + y + 1 | 229 |
  | x⁴ − x − 1 | −283 |
  | x⁴ − 4x² + 2 | 2048 |

- A count of 0 is also confirmed by a production Sturm count, which is cheap at
  degree 4 (nit 6). This gives a second derivation before any `contradiction`.

**No float decision in forced mode (amendment 3).**
- The branch, range (|z| < 1) and definedness (`acos`, `sqrt`, `nthRoot`)
  conditions are discharged from the exact facts. They are not re-decided by
  `normalizeConditions`.
- In forced mode every tolerance site is replaced or bypassed:
  - cubic: lines 52–58, 124–125, 154, 166, 242–250 and 328–355;
  - quartic: lines 73–79, 132–135, 154–156, 201, 230, 304–306, 359, 427–429
    (forced mode sets `exact`), 492, 496 and 507.
- The cross-check and the count invariant run on the final node, after
  `algebraicSimplify` and `normalizeRadicals` (nit 3).
- E2.2b roots keep the owner's exact order. `#ordered` does not reorder exact
  real cubic and quartic roots (nit 2).
- `canonicalKey` dedupe by float value is lossy for irrational constants: today
  at `quadratic.ts:176`, and in `mergePartialSolveResults`. This is noted for the
  merge path; the count invariant covers the owners (nit 4).
- The quartic count invariant is named `dQuartic`, distinct from the cubic
  certificate's `discriminant` (nit 5).
- Any candidate drop is an invariant failure, which triggers the fallback.

**Cubic.**
- *Sign convention.* The plan's Δ = 18abcd − 4b³d + b²c² − 4ac³ − 27a²d²
  satisfies Δ = −108a⁴·D. Δ ≠ 0 because q is square-free.
- *Branches.*
  - Δ > 0 (D < 0): three distinct real roots by the trigonometric form, branch
    `three-real`. Here p < 0 and z² = −27q²/(4p³) ∈ (0, 1) exactly.
  - Δ < 0 (D > 0): one real root by Cardano with real cube roots
    (`nthRoot(·, 3)` of a possibly negative radicand), branch `one-real`.
- *Order.* Three-real roots are ordered exactly: with θ in (0, π/3), root k = 2
  < k = 1 < k = 0. No float order is used.
- *Certificate.* The certificate's `discriminant` field stays D. It is wrapped in
  `factorization`, with the primitive factor's coefficients.

**Quartic (amendment 4).**
- *Count.* Real-root count from exact invariants (Wikipedia, "Quartic function",
  §Nature of the roots), with P = 8ac − 3b² and
  D = 64a³e − 16a²c² + 16ab²c − 16a²bd − 3b⁴. With Δ ≠ 0:
  - Δ < 0 gives 2 real roots;
  - Δ > 0, P < 0 and D < 0 give 4 real roots;
  - Δ > 0 otherwise gives 0 real roots.

  The source states only P < 0 ∧ D < 0 → 4 and P > 0 ∨ D > 0 → 0. The boundary
  cases follow:
  - In depressed form, Σy² = −2p, so P ≥ 0 rules out four real roots.
  - D = 0 forces r = p²/4, so Δ = q²(32p³ − 27q²). Then Δ > 0 forces p > 0,
    hence P > 0.
- *Count 0* is `contradiction` in every class (`x^4 + 1`, `y^4 + y + 1`).
- *Biquadratic.* Detected by depressed q = 0, that is b³ − 4abc + 8a²d = 0, not
  "b = d = 0". So `(x+1)^4 - 4(x+1)^2 + 2` is biquadratic after the shift.
  - The y-roots of the depressed quadratic lie in Q(sqrt(disc)). Their signs are
    decided exactly by squaring.
  - Zero cases (y = 0, a zero discriminant) cannot occur for this input. If one
    does, it is an invariant failure.
- *Ferrari.* Requires a positive rational resolvent root m.
  - The resolvent is scaled to a primitive integer polynomial and searched with
    the E2.2 rational-root search. The smallest positive root is chosen,
    deterministically.
  - q ≠ 0 makes every resolvent root nonzero. If no positive rational root exists,
    or the search is skipped (trial bound or candidate cap), the factor is
    numeric `partial`, with a diagnostics step when skipped.
  - The signs in Q(sqrt(m)) are decided by exact squaring. The roots must equal
    the exact count; on a mismatch the factor falls back.
- *Certificate.* The quartic certificate is wrapped in `factorization`.

**Caller assumptions (second pass A, remedy (a)).**
- `applyAssumptions` runs after the stage. It decides an assumption at an
  irrational constant by the instance's float sign (`ask` via `#fromValue`).
- So when `options.assumptions` holds a fact on the target, real cubic and
  quartic factors take the fallback: numeric, `partial`, with a diagnostics step
  `exact-route-declined-under-assumptions`.
- Those results are never complete, and `numeric-search-incomplete` is never
  promoted.
- **Known gaps** (pre-existing, recorded, not changed here):
  - The exact quadratic route has the same exposure:
    `x^2 - 2000000000*x + 1 = 0` under `x <= 0` in a Number instance.
  - The compound-trig lift's |t| ≤ 1 range decision on exact roots
    (`compound-trigonometric.ts` around line 277) has it too.
  - Exact sign decisions for x ⋈ c, by Sturm counts with a hook in
    `applyAssumptions`, are a later chapter.

**Gcd reroute.** Deflation runs across all divisors, not only the first.
- q is square-free with no rational root, so deg h ∈ {0, 2, 4}.
- The rerouted q/h is gated again and checked with `#exactRootCount`.
- Diagnostics record the reroute.

**Resolvent.** The code's resolvent is m³ + 2pm² + (p² − 4r)m − q², with
α = sqrt(m). Its roots are (yᵢ + yⱼ)².
- Count 2: there is exactly one real resolvent root, and it is positive.
- Count 4: all three roots are positive.
- So "no positive rational root" means "no rational root" on every class that
  reaches Ferrari.
- The smallest positive rational root is chosen. Today's code keeps the largest,
  so `resolventRoot` in certificates changes. That is expected churn.

**Budgets (amendment 5).** Δ, P, D, the gcds, the resolvent search and the signs
in Q(sqrt(m)) are all charged to `polynomialWork`. Only its exhaustion gives
`limit`.

**Owners (amendment 8).**
- `src/solve/polynomial/factorization.ts`: routing and gating.
- `src/algebra/root-count.ts`: discriminant and the cubic and quartic count
  invariants. This is distinct from E2.7 isolation.
- `src/solve/polynomial/cubic.ts` and `quartic.ts`: forced exact modes.

**Trace label.** Exact routes are labelled `rational-polynomial`. Fallbacks keep
`numeric-cubic` and `numeric-quartic`.

**Tests (amendment 7).**
- **Close roots.** `N x^3 − 3N x + (2N − 1)` with N ≥ 2^60, confirmed to have no
  rational root (second pass C):
  - N and 2N − 1 must both factor within R6's bound. N = 2^60 fails because
    2^61 − 1 is prime.
  - Diagnostics must show that the search ran.
  - The same constraint applies to the Number-instance test with coefficients
    above 2^53, and to any generator that goes through `solve`.
  - Also tested under `x > 1`, in Number and BigNumber: the result is `partial`
    by A(a), never a wrong `finite` or `contradiction`. Here 1 − z² ≈ 1/N is below double precision. Expected: three
  roots, pairwise distinct at BigNumber precision, `finite`, from public `solve`.
- **Sturm property (independent, test-only, separate from E2.7).**
  - Generated square-free integer cubics and quartics, with no rational root
    where required.
  - The constructed count equals the Sturm count. Each constructed root is
    checked to at least 50 digits, and the roots are pairwise distinct.
  - The generator includes:
    - negative leading coefficients;
    - coefficients above 2^53;
    - products of two irrational quadratics, biquadratic and not;
    - a depressed biquadratic with b ≠ 0;
    - y⁴ + y + 1 (P = 0);
    - y⁴ + 2y² + y + 1 (D = 0, Δ = 229).
- **Holes.**
  - `(x^3-3*x+1)^2/(x^3-3*x+1) = 0` gives `contradiction`.
  - `(x^2-2)*(x^2-3)/(x^2-2) = 0` gives {±sqrt(3)} after the quartic gcd
    reroute.
  - A non-biquadratic analogue.
- **Known answers.**
  - `x^3 - 3x + 1` gives three exact `three-real` roots.
  - `x^3 - 2` gives `nthRoot(2, 3)`.
  - `x^3 + x + 1` gives one real root from a negative cube-root radicand.
  - `x^4 - 4x^2 + 2` gives ±sqrt(2 ± sqrt(2)).
  - A Ferrari quartic with a rational resolvent root gives its exact roots.
  - `x^4 - x - 1` stays `partial`.
- **Exact coefficients.** In a Number instance with coefficients above 2^53, the
  certificate's p, q and D are exact.
- **Invariance.** Renamed, constructed and parsed inputs agree, in Number,
  BigNumber and Fraction instances.
- **Churn reviewed by category:**
  - `test/__snapshots__/regression/{dispatch,polynomial,verification}.txt`;
  - `test/fixtures/conformance.json`;
  - the `*-parity.json` fixtures.

**Implementation notes (as built).**
- The `verification-inconclusive` × numeric assumptions test is covered by the
  stage composition test with an exact quadratic factor and a numeric factor
  under an assumption that proves the quadratic roots (`test/factorization-
  stage.spec.ts`). No reachable inconclusive cubic exists, since exact cubic
  roots carry `construction` evidence.
- In the stage, any factor of degree three or more without an exact
  construction is a coverage gap whatever its owner reports. In a BigNumber
  instance the previous quartic owner treats numeric coefficients as symbolic and
  reports `verification-inconclusive` with spurious candidates, which must not
  read as complete.
- The close-roots test writes its coefficients with `exactIntegerSource`: a
  Number instance rounds integer literals above 2^53 at parse time, which turns
  `N x^3 - 3N x + (2N - 1)` into `2^60 (x - 1)^2 (x + 2)`.

**Recorded gaps (not blocking).**
- Assumption signs at exact roots are still decided by float evaluation. A tiny
  root such as N x³ + N x − 1 with N = 10^30 can be dropped under `x > 0`. Exact
  signs are possible later: from q(0) and the leading coefficient, or from the
  exact three-real order.
- `#ordered` uses floats for other routes.

**Principles.**
- §1: exact branches; approximations never claim coverage; holes are decided
  exactly.
- §2: fixed bounds; deterministic resolvent choice.
- §3 and §4: the same route alone or beside rational roots; instance-independent.
- §5: no float thresholds in forced mode.
- §7: an undecided case is `partial` or a fallback, with its reason and a
  diagnostics step.
- §8: every new computation is charged to `polynomialWork`.

### E2.3 Factorization modulo p (internal)

The review (2026-11-29, `547ea11`) returned *revise* (B1–B7, no further pass if folded). Folded below.

`src/algebra/modular.ts`, charged to `PolynomialWork`, no public export (`src/algebra/index.ts`
is unchanged), imported only by its test until E2.4. No solver, package or snapshot
surface changes, and no bundle delta (nothing imports it); bundle measurement starts in E2.4.

**Claim (principles 1, 2, 5).** For an odd prime p (a `bigint` below 2^32) and a polynomial
over 𝔽ₚ, `factorModP(f, p, options?)` returns the content (the leading coefficient; 0 for the
zero polynomial) and the monic irreducible factors with multiplicities, sorted by degree and
then by coefficients from the highest degree down, each as integers in [0, p). The result is
independent of the seed (unique factorization). Polynomials over 𝔽ₚ use a distinct branded
type, so a reduced array cannot reach the ℤ/ℚ helpers. Coefficients are normalized as
`((c % p) + p) % p` (bigint `%` keeps the sign), so negative and above-2^53 inputs reduce exactly.

**Failure behaviour (principle 7).** An even, composite, or ≥ 2^32 modulus is a `RangeError`
(checked by deterministic trial division), never an answer. p = 2 is excluded (its
equal-degree step needs the trace map); the prime selection skips it. Budget exhaustion
throws `PolynomialWorkExceeded`, never a partial list. Failure to split after 200 random trials
is an invariant `RangeError` (per trial the failure probability is at most 5/9, so the
residual is at most about 2^-170).

**Algorithm.**
1. *Square-free splitting (B1).* Musser's gcd-only loop (von zur Gathen–Gerhard Alg. 14.21),
   not Yun's: c = gcd(f, f′), w = f/c, i = 1; while deg w > 0: y = gcd(w, c), emit (w/y, i),
   w = y, c = c/y, i++. A remaining c with deg c > 0 is a p-th power: take its p-th root (the
   coefficients at multiples of p; a^p = a in 𝔽ₚ), recurse, and multiply the multiplicities by p.
   The emitted parts are pairwise coprime, so a duplicate factor is an invariant failure
   (`RangeError`), never merged.
2. *Distinct-degree factorization.* h monic square-free; keep t = x^(p^d) mod h by repeated
   p-th powering (reduced whenever h shrinks), g_d = gcd(h, t − x), divide g_d out, stop
   when 2d > deg h; a remaining h with deg h > 0 is irreducible of degree deg h.
3. *Equal-degree splitting (B2).* A part g with deg g = d is irreducible and returned as is.
   Otherwise (Cantor–Zassenhaus): draw a of degree < deg g; if gcd(a, g) is nontrivial use it,
   else u = gcd(a^((p^d−1)/2) − 1, g); a trial succeeds when 0 < deg u < deg g. Recurse on u
   and g/u, lower degree first (ties: u first).
4. *Generator (B3).* A documented constant default seed; never time, `Math.random` or input
   order. The state is splitmix64(seed), never zero (seed 0 is valid); each 64-bit
   xorshift64 output reduced mod p is one coefficient, a trial draws deg g coefficients.
   Draws are consumed in a fixed order: multiplicity classes ascending, then d ascending,
   then depth-first. `work.used` is a function of (f, p, seed); the factors are not, so E2.4
   passes a fixed seed. An internal `maxTrials` option reaches the invariant branch in a test.

**Prime selection (B4).** `selectPrimes(f, count, work?)` takes a primitive integer polynomial
of degree ≥ 1 that is square-free over ℚ (else `RangeError`), and returns the `count`
smallest odd primes that do not divide the leading coefficient and keep f mod p square-free
(so the degree is preserved). Bad primes divide lc·disc, so there are at most
log₂|lc·disc| of them; the search covers the first 10,000 odd primes, charged to the budget,
and an exhausted list is a `RangeError`. E2.4 owns the extended gcd, Bézout cofactors and
modular inverses it needs for Hensel lifting, and the smallest-p tie-break for the
fewest-factors heuristic.

**Impact map.** New file; imports `univariate.ts` only. `module-map.json` gains the module
(enforced by `test/migration-baseline.spec.ts`). Coverage: the 200-trial branch is reached
by `maxTrials`. Epic-close attribution: Musser (1975) and Knuth for square-free
factorization, Cantor–Zassenhaus (1981), Marsaglia xorshift.

**Acceptance.** (B5) Oracles are independent of `modular.ts`: a multiplication-only sieve
marks products of lower-degree monic polynomials, its irreducible counts are checked
against Gauss's formula (1/d)·Σ μ(d/k) p^k, and factorizations are compared as multisets
for every monic polynomial of degree ≤ 6 at p = 3, ≤ 4 at p = 5, ≤ 3 at p = 7. Φₙ is built
over ℤ with `univariate.ts` and reduced mod p ∤ n: φ(n)/ord_n(p) factors of degree ord_n(p).
x^p − x has p linear factors. (B1) At p = 3: (x+1)^4, x^3(x+1), (x+1)^9, (x^2+1)^3.
(B6) At p = 4294967291 = 2^32 − 5: Φₙ with p ≡ 1 mod n splits linearly, and a product of
x² − a for non-residues a (Euler's criterion by bigint modPow) returns those quadratics;
2^32 − 5 is accepted; 2^32, 2, 4, 9 and 561 are `RangeError`. (B7) Negative and >2^53
coefficients; f and f + p·h agree; c·f gives the same factors with content scaled.
(B3) Eight seeds including 0 agree on factors, replay gives identical `work.used`.
(B4) `3x² + x + 3` (lc 3, disc −35): `selectPrimes(f, 2) = [11, 13]`, checked by b² − 4ac mod p;
non-square-free, constant and non-primitive inputs are `RangeError`. Budget: a tiny
budget throws `PolynomialWorkExceeded`, the retry matches. Inputs are not mutated and
results are frozen.

### E2.4 Factorization over the rationals

Split (README follow-up 4): **E2.4a** Hensel lifting and Zassenhaus recombination
(internal `factorRational`, this plan), **E2.4b** solver integration (its own plan and review below,
including the limits `factorPrimes`, `factorCombinations`, `henselSteps` in `SolverLimits` and
`DEFAULT_SOLVER_LIMITS`; they are not `LimitKind`s).

#### E2.4a `factorRational` (internal; implemented)

The first review (2026-11-29, `5b68340`) returned *revise* (B1–B6, then one focused pass).

**Measured (S₅, degree 32).** Every tried prime (19, 23, …, 53) gives 16 quadratic factors, so D prunes
nothing; the chosen prime is 19 with k = 22 (315 Hensel steps of 10,000). With the defaults the call
returns `limit: 'factor-combinations'` at about 1.99M work units (below `DEFAULT_POLYNOMIAL_WORK`,
about 75 units per tested subset). With the combination cap raised and unlimited work, S₅ is proved
irreducible after 21.8M units (about 2 s). S₃ and S₄ complete (36k and 182k units).
The suite is `test/factor-rational.spec.ts`; `henselLift` and `liftExponent` are exported for the
independent Hensel-invariant checks.

`src/algebra/factor-rational.ts` (plus the 𝔽ₚ helpers it needs, exported from `modular.ts`:
`fpMultiply`, `fpDivide`, `fpSubtract`, `fpMonic` as renamed exports of the internal
operations with their `work` contracts unchanged, and a new `fpExtendedGcd`, tested by its
Bézout identity). No public export, no solver or bundle change. Module map gains the file.

**Claim (principles 1, 5, 7).** For a nonzero integer polynomial f, `factorRational(f, options)`
returns `{kind: 'factored', content, factors}`: `content` is the integer content with the sign
of the leading coefficient; `factors` are distinct primitive polynomials with positive leading
coefficient, each **irreducible over ℚ**, with multiplicities, sorted by degree and then by
signed coefficients from the highest degree down; f = content · ∏ factor^multiplicity. Or
`{kind: 'limit', limit: 'factor-primes' | 'factor-combinations' | 'hensel-steps' | 'polynomial-work'}`,
never a partial or unverified factorization. The zero polynomial is a `RangeError`.

**Options (B2).** `{factorPrimes = 8, factorCombinations = 4096, henselSteps = 10_000,
work = new PolynomialWork(DEFAULT_POLYNOMIAL_WORK), seed = DEFAULT_MODULAR_SEED}`. Each count is
a nonnegative integer (else `RangeError`). An internal `hooks` field (`permuteModularFactors`,
`forcePrime`) exists for tests only (B6).

**Counter scope (R1).** `factorCombinations` and `henselSteps` count across the whole call, like
`polynomialWork`: the Hensel pre-check compares (r−1)(k−1) with the steps still left before each
part is lifted. A boundary test uses two Yun parts that each need recombination, where the combined
count crosses the cap but neither part does alone.

**Limit precedence (Q2).** The Yun parts are processed in order of multiplicity; every part
must complete or the whole call is a `limit`, the first one encountered in that fixed order.

**Algorithm.**
1. Content and sign; Yun decomposition (E2.2 core).
2. A part of degree 1 is irreducible. Otherwise (B2) `factorPrimes = 0` is `limit:
   'factor-primes'`; a bounded search returns the good primes found (`goodPrimes`, up to
   `factorPrimes`; fewer than requested is allowed); none at all is `limit: 'factor-primes'`.
   `factorModP` with the fixed seed for each; keep the fewest-factors prime, ties to the
   smallest p. One modular factor for some prime proves the part irreducible over ℚ (a
   factorization over ℚ reduces to one over 𝔽ₚ with the same degrees, because p ∤ lc and the
   reduction is square-free), so stop trying primes early (A2).
3. *Degree sets (B1, decision 4).* For each tried prime, the set of subset sums of its modular
   factor degrees; D is their intersection. A factor of the part over ℚ has degree in D.
   D = {0, n} also proves irreducibility.
4. *Hensel lifting (B2, B4).* M = p^k with k minimal such that M > 2·|lc(g)|·B, B the Mignotte
   bound of the part g. Arithmetic mod p^j uses integer polynomials with explicit reduction,
   never `FpPolynomial`. The monic modular factors form a balanced binary tree. The root lifts
   g with l = lc(g) (an integer); every child pair lifts its parent's already lifted value with
   l = 1. Per internal node, the Bézout cofactor t with s·u + t·v = 1 over 𝔽ₚ is computed once.
   One step is one (internal node, j) lift, j = 1 … k−1, applied level by level: for u, v
   monic with g ≡ l·u·v (mod p^j), e = (g − l·u·v)/p^j mod p (the division is checked exact),
   a = (l⁻¹ e t) mod u, b = (l⁻¹ e − v a)/u over 𝔽ₚ; u ← u + p^j a, v ← v + p^j b.
   Checked invariants: deg a < deg u, deg b < deg v, u and v stay monic. The total (r−1)(k−1)
   is compared with `henselSteps` before lifting: more is `limit: 'hensel-steps'`.
5. *Zassenhaus recombination (B1, B3, A1).* Subsets of the remaining modular factors by size
   s = 1, 2, …, in lexicographic order, while 2s ≤ r′ (the remaining count); at 2s = r′ only
   subsets containing the first remaining factor are tried (the complement is the same
   split). A subset is *tested* only if its degree sum is in D. One unit of
   `factorCombinations` is one tested subset (pruned subsets do not count); the (N+1)-th is
   `limit: 'factor-combinations'`, even where the next test would succeed. Test: candidate
   G = pp(sym_M(lc(f′)·∏_S H_i)); then the cheap filter (when f′(0) ≠ 0: reject if G(0) = 0, else require G(0) | f′(0); the
   lc filter is vacuous and omitted), then a **non-throwing** division `tryExactDivide(f′, G, B)` that returns the
   quotient or null, aborting at the first inexact step or any quotient coefficient above B (a
   true quotient divides the part, so it obeys the Mignotte bound). On acceptance: f′ ← f′/G,
   the subset is removed, and enumeration continues at the same s over the remaining
   factors (smaller sizes already failed). When 2s > r′ the remainder is irreducible. That
   exhaustion is the irreducibility argument; it needs M > 2·|lc(g)|·B so every true factor is
   recovered exactly.
6. Different Yun parts are coprime, so factors are distinct (asserted, never merged).

**Failure behaviour.** An invariant failure (inexact e, a lifted tree that does not multiply
back, degree invariants) is a `RangeError`. `PolynomialWorkExceeded` becomes
`limit: 'polynomial-work'`. Neither returns a factorization.

**Acceptance (independent oracles).**
1. *Pool multiset.* Random products (fast-check, fixed seed) of a pool known irreducible by
   theory (Eisenstein: x^n − 2, 3x^4 − 6x + 2... each checked Eisenstein; Φ_n for n ≤ 60 built
   by exact division), multiplicities ≤ 3, random content and sign: the output multiset
   equals the selection. Includes x^n − 1 = ∏_{d|n} Φ_d, x·Φ_8, and products of two or more
   non-monic factors (composite lc) in which an accepted subset of size ≥ 2 precedes further
   acceptances (exercising the lc(f′) update and the continue path).
2. *Order and prime independence (B6).* With the hooks, permuting the modular factors and forcing
   each of the tried primes yields identical output.
3. *Swinnerton-Dyer.* S₃ and S₄ irreducible (they factor into degree ≤ 2 modulo every prime).
   For S₅ (degree 32, r = 16 quadratics, 32,767 candidate subsets under the half-size rule (D prunes none: every modular factor is quadratic)), measure: the
   chosen prime, r, k, Hensel steps against 10,000, `work.used` after lifting, `work.used` per
   tested subset and at the 4,096th test (must be below `DEFAULT_POLYNOMIAL_WORK`), S₄'s
   completion work, and the raised-limit S₅ cost. The result that actually fires is pinned; if it
   is not `factor-combinations` the divisibility filter is improved, not the expectation.
4. *Hensel invariants.* lc·∏H_i ≡ g (mod p^k), H_i ≡ h_i (mod p), H_i monic of the same degree,
   p^k > 2·|lc|·B with k minimal (computed independently), for degrees up to 40 and a 2^70
   coefficient.
5. *Boundaries.* `factorCombinations` N completes and N−1 is the limit (N measured for a fixed
   input); `henselSteps` exact boundary; `factorPrimes: 0` on a part of degree ≥ 2; a
   `polynomialWork` limit and the retry; the limit kind never accompanies factors.
6. *Representation (principle 3).* Factored vs expanded input; the maps x → −x and the
   reciprocal xⁿ·f(1/x) (x ∤ f) give the same factors up to the corresponding map and sign
   normalization; different seeds give identical factors; the same seed gives identical `work.used`.
7. *Edge cases.* Degree 1, constants (content only), zero (`RangeError`), negative leading
   coefficient with content, coefficients above 2^53, high multiplicity, x⁴ + 1 (reducible mod
   every prime), a part with f(0) = 0.
8. Targeted: `test/factor-rational.spec.ts`, `test/modular.spec.ts`,
   `test/migration-baseline.spec.ts`, `npm run typecheck`, then the full gate. Coverage of
   invariant branches is by the hooks or accepted under the global thresholds.
   Epic-close attribution: Zassenhaus (1969), Hensel, Mignotte, Abbott/Collins.

#### E2.4b Solver integration (implemented)

The first review (2026-11-29, working tree on `cd758b0`) returned *revise* (B1–B6, then one focused pass).

**Behavior.** In `FactorizationPolynomialSolver.#exactPieces`, after the rational-root search, a
remaining cofactor (primitive, square-free, no rational root) of degree ≥ 5 (real) or ≥ 4 (complex) is
passed to `factorRational`. Each irreducible factor becomes its own `FactorPiece` (same multiplicity,
no roots), so the existing per-factor router decides: real degree 2–4 take the exact quadratic, cubic and
quartic routes (E2.2b), complex degree 2 the exact complex quadratic, anything else the numeric owner
(always `partial`, E2.2). Real degree 4 and degree ≤ 3 in either domain are unchanged: a real quartic that is a
product of two rational quadratics has a rational resolvent root and already takes the exact route
(pinned by a test), and a cubic without a rational root is irreducible. Under caller assumptions on the
target the real degree 3–4 exact routes stay declined (`declineExact`); a reducible real quartic there stays
on the old owner (accepted, no churn).

**Why (principles 1, 5, 7).** Factoring never changes the root set; each factor is still routed and verified
against the original equation, and each denominator is decided per factor by the exact divisor gate.
Completeness is claimed only by the existing rule. Irreducibility carries no weight in soundness (below): the
product check shows each factor divides the cofactor, hence has no rational root, which is all
`#divisorGate` and `#exactRootCount` need; a wrongly reducible factor could only route worse.
Intended status changes: numeric `partial` → exact/complete for split factors; a product of distinct
quadratics of degree > 32 used to hit `numeric-polynomial-degree` and can now be complete;
`RootEnclosure.factor` names the irreducible factor.

**Work budget (B1, second review items 1, 3, 4, 5).** Splitting starts only after every piece's rational-root
search has finished (so a later `skipped` never discards factoring work). At the first attempt the stage fixes one
allowance A = floor(R₀/2), R₀ being the shared budget still unspent. Each attempt (`factorRational` and its
invariant checks, below) runs on a child `PolynomialWork` capped at A minus the work used by all earlier
attempts, successful or failed. Only a success is charged to the shared budget. On any limit (including
`polynomial-work` in the child) the cofactor stays unsplit with the step
`factorization-limit:<kind> (work N)`. Later consumers (divisor gate, exact cubic and quartic roots, enclosure
post-pass) always see at least R₀ − A, and the total of all attempt work is at most A. An attempt's work is min(child.used, cap) (a charge adds before it throws), and that value is used both for the
next cap and for N. A child cap of 0 skips the
attempt with `factorization-limit:polynomial-work (work 0)`.

**Counters (B3).** "Per stage invocation, like `polynomialWork`" (a top-level solve can run several stages):
`factorCombinations` and `henselSteps` are totals across the cofactors of one stage, passed through the internal
`usage` field of `factorRational`'s options; a failed attempt keeps what it consumed (that bounds the total).
`factorPrimes` bounds each cofactor's prime search. `docs/api.md` and the `polynomialWork` comment in
`solve-types.ts` say the same; the latter also lists factorization as a consumer.

**Failures and invariant (B2, B4).** Inside the child budget, after `factorRational` returns `factored`, the
solver requires: content 1 (the cofactor is primitive with positive leading coefficient); every multiplicity 1;
every factor of degree ≥ 2; and the product of the factors exactly equal to the cofactor (pairwise coprimality and
square-freeness follow from the cofactor being square-free, and are kept as cheap redundant gcd checks on
purpose). Any failure, a `PolynomialWorkExceeded` from the checks (child budget) or a `RangeError` from
`factorRational` leaves **only that cofactor** unsplit with step `factorization-invariant-failed` or the
limit step. Test seam: `vi.mock` (pass-through via `importActual`) of `src/algebra/factor-rational.js` in a
dedicated spec returns a bad factorization (wrong product, linear factor, repeated factor) and throws a
`RangeError`. Steps recorded in `#exactPieces` travel in its result (`{pieces, steps}`) and are merged into every
`StageOutcome`, including the early returns on the `limit` and `skipped` paths.

**Degree gate (second review item 2, third review fix 1).** The optional split must not introduce a
`polynomial-work`, `polynomial-degree` or new-limit `limit`. A split with any factor whose exact route would
exceed `limits.polynomialDegree` (real degree 2–4, complex degree 2) is not applied: the cofactor stays unsplit with step `factorization-limit:polynomial-degree`, so
`(x³−2)(x²−3)` with `polynomialDegree: 2`, and real `(x²−2)(x²−3)(x²−5)` or complex `(x²+1)(x²+2)` with
`polynomialDegree: 1`, give the pre-change `partial`. The claim "never a limit" covers
`polynomialWork`, the three new limits and `polynomialDegree`; split quadratics and cubics do consume `branches`
and `candidates` as every exact route does, and a `branches` or `candidates` limit that results is the same
limit an exact route reports today (a behaviour change noted in the CHANGELOG and pinned by a test with
`branches: 1`; no developer-authorized principle exception is involved).

**Limits (principles 2, 7, 8).** `SolverLimits` gains `factorPrimes` (8), `factorCombinations` (4096),
`henselSteps` (10,000), validated like every limit, in `DEFAULT_SOLVER_LIMITS`. They are not `LimitKind`s
and never produce a `LimitResult` (the unsplit cofactor keeps its numeric `partial` reason, the existing
precedent is `rational-root-search-skipped`). `public-api.json` needs no change (it lists type names).
`docs/api.md` states that raising `polynomialWork` can turn a `partial` into a complete result, and that these limits only govern an optional refinement, that exhaustion appears as a
diagnostics step beside the existing `partial` reason, and that raising them can turn a `partial` into a
complete result.

**Bundle.** `factor-rational.ts` and `modular.ts` enter the `polynomial` group. The budgets of the
`base + polynomial`, `base + compound-trigonometric` and `all` rows are raised by the measured growth
plus a small margin; the measured numbers per row go in the CHANGELOG.

**Acceptance.**
1. Real `(x²−2)(x²−3)(x²−5) = 0`: six exact roots, complete (was numeric `partial`). Complex
   `(x²+1)(x²+2)` (degree 4): exact and complete (was numeric `partial`). Real `(x²−2)(x³−2) = 0`: three
   real roots (±√2, ∛2), complete. A product of 17 distinct quadratics (degree 34 > 32): complete.
2. Boundaries: complex `x³−2` unchanged; real `(x²−2)(x²−3)` and `(x²+x+1)(x²−3)` take the exact quartic
   route with no `factorRational` call (mock counts calls).
3. Mixed: real `(x⁵−x−1)(x²−2) = 0` has exact ±√2, stays `partial`, and the enclosure's `factor` is
   `x⁵−x−1`.
4. Holes: real `(x²−2)(x²−3)(x²−5)/(x²−3) = 0` gives ±√2, ±√5; complex `(x²+1)(x²+2)(x²+3)(x²+5)/(x²+1)`
   (degree 8) gives the six remaining roots exactly; a hole on a numeric degree ≥ 5 factor is unchanged.
5. Limits: `factorCombinations: 0`, `factorPrimes: 0`, `henselSteps: 0` each give the pre-change numeric
   `partial` with the step; defaults complete; negative or non-integer values are `RangeError`; a
   per-solve counter case (two cofactors each needing recombination, cap between one and two) falls back
   for the second; a retry with defaults afterwards matches the default result.
6. Work: a case where the shared budget is nearly spent by Yun and the rational-root search returns the
   pre-change result (not `limit`), with the `factorization-limit:polynomial-work` step; two cofactors that both
   fail on `polynomial-work` have `(work N)` values summing to at most floor(R₀/2); `(x³−2)(x²−3)` with
   `polynomialDegree: 2` equals the pre-change result, as do the `polynomialDegree: 1` cases above in both domains;
   `branches: 1` pinned; S₅ under the
   defaults: measured fallback cost, which limit fires (child cap vs the 1.99M combination limit), and
   unchanged `partial` values and enclosures.
7. Invariant seam (B2): mocked bad factorizations and a thrown `RangeError` leave the cofactor unsplit and
   the result equal to the pre-change one.
8. Representation: expanded vs factored input, x → −x and scaling give the same roots, status and
   multiplicities; `(x²−2)²(x²−3)(x²−5) = 0` has multiplicity 2 on ±√2.
9. Targeted: `test/factorization-stage.spec.ts`, `test/solve-options.spec.ts`,
   `test/solver-regression.spec.ts`, `test/conformance.spec.ts`, `test/enclosure.spec.ts`, a new
   `test/factorization-integration.spec.ts`, `npm run test:benchmark` (every irreducible degree ≥ 5 input
   now pays for the attempt), `npm run test:bundle`, `npm run typecheck`, then the full gate.

### E2.5 Public `expand`, `factor`, `cancel`, `together`, `apart` (implemented)

The first review (2026-11-29, working tree on `cc596b4`) returned *revise* (items 1–10). This revision
conforms to the binding *Review decisions* instead of amending them, except for three recorded amendments
(A1–A3 below). The focused pass (review 2) returned *revise*, items 1–7 folded here (no further pass).

**Owners.** New `src/algebra/operations.ts` (factories through `customFactory`, dependency `symbolic`),
ℚ polynomial division and extended Euclid in `src/algebra/univariate.ts` (item 10),
`src/dependencies/algebra.ts` (`algebraDependencies`, added to `all`), `src/entries/algebra.ts`, the
`symbolicjs/algebra` export in `package.json`, `src/index.ts` types, `scripts/verify-bundle.mjs`,
`docs/architecture-migration/public-api.json` and `module-map.json`, `docs/api.md`, CHANGELOG. Reader: the
existing `algebra.rational(node, {generators})` view; this chapter does not change the engine.

**Result type.** `ExpressionResult<Reason>`, `Reason = 'not-polynomial' | 'non-rational-coefficients' |
'multivariate-unsupported' | 'verification-failed' | 'complex-domain'`. **A1 (amendment of decision 1):**
`complex-domain` is added, as `refine` already does (`domain: 'complex'` is declined). **A2 (amendment of
decision 4; E2.4b left `LimitKind` untouched):** E2.5 extends the `ExpressionLimitKind` union with `factor-primes`,
`factor-combinations`, `hensel-steps` and one kind per algebra budget, not the solver `LimitKind`. **A3 (amendment of
decision 1):** `expand` accepts polynomial input only in E2.5; rational input (numerator-only expansion) is
deferred, and `apart(e, x)` in decision 1 is notation for `apart(e, {variable: 'x'})`.

**Total mapping from the view (item 2).**
- `AlgebraNotRepresentableReason`: `zero-denominator` and every other non-representable reason map to
  `not-polynomial` (the expression is not a rational function over the stated generators); a scalar-domain
  failure (non-scalar atom) also `not-polynomial`.
- `OperationLimitExceeded.limit` to `ExpressionLimitKind`, one kind per budget the caller can raise (never the
  solver's `total-work`): `limits` keys and kinds are one-to-one (key → kind, default): `polynomialWork` →
  `polynomial-work` (5,000,000), `factorPrimes` → `factor-primes` (8), `factorCombinations` →
  `factor-combinations` (4,096), `henselSteps` → `hensel-steps` (10,000), `maximumNodes` → `algebra-nodes`,
  `maximumDepth` → `algebra-depth`, `maximumDegree` → `algebra-degree`, `maximumMonomials` →
  `algebra-monomials`, `maximumConvolutions` → `algebra-convolutions`, `maximumRebuildNodes` →
  `algebra-rebuild-nodes` (the algebra defaults of `DEFAULT_ALGEBRA_LIMITS`). The table and defaults go in
  `docs/api.md`; all keys validated as nonnegative safe integers (`RangeError`, before any work). A test per key
  exhausts it and checks its documented kind.
- View requirements: `nonzero` predicates become conditions with `predicateToCondition`. The scalar-domain
  predicates (`scalar`/`real` on free symbols) are discharged under the documented contract that free symbols
  denote real scalars (as `refine` does through `includeLeafDefinedness: false`; the solver drops every view
  requirement). A test over the whole acceptance corpus asserts the requirements are exactly `nonzero` plus
  `scalar`/`real` on free symbols, so a new predicate kind fails a test instead of turning inputs into
  `not-polynomial`. The view is called with `domain: 'real'`, `mode: 'conditional'`. Any other requirement that is not a
  `Condition` returns `unsupported 'not-polynomial'`; nothing is dropped silently.
- **Order of evaluation (review 2, item 1):** (1) option validation (`RangeError`); (2) `complex-domain`; (3) the
  multivariate check from `freeSymbols` alone (constants such as `pi` excluded): more than one free symbol
  without `variable` for `factor`, a second free symbol for `cancel`/`together`/`apart`, gives
  `multivariate-unsupported` before any view is built (`expand` keeps all free symbols as generators and has no
  such check); (4) the view over the chosen generators only: a `limit` or `not-polynomial`; (5)
  `non-rational-coefficients`; (6) factorization and gcd limits; (7) `verification-failed`, including any
  `RangeError` thrown by the computation (the solver's precedent; the one documented `RangeError` is bad
  options). `cancel((a+b+c)^60/(x-1))` with tight limits is `multivariate-unsupported`, not `limit`. A
  limit reached while reading the emitted node back is a `limit`, not `verification-failed`.
- Zero free symbols: `factor`, `cancel`, `together` and `apart` give the exact rational constant (a non-rational
  constant such as `pi` or `sqrt(2)` is `non-rational-coefficients`); a `variable` that does not occur is
  allowed (the expression is constant in it). `expand` ignores `variable`; `expand(pi*(x+1))` and
  `expand(sqrt(2)*(x+1))` are `non-rational-coefficients`.

**Options (item 4).** `{variable?, assumptions?, conditions?, domain?, diagnostics?, limits?}`. `variable` is a
named option only (the positional form of the API table is dropped; one way to say it). `assumptions` is
accepted as in `refine` and passed to the view and the condition filter (proven conditions are dropped).
`diagnostics` records one `ExpressionStep` per stage (`rational-view`, `gcd`, `factor`, `apart`). One
`PolynomialWork` and one `factorRational` `usage` counter are shared by every call inside one operation
(numerator, denominator, apart pieces).

**Meaning of every result (principles 1, 4, 5).** `value` equals the input at every point where every
condition in `conditions` and `assumed` holds, and nowhere is the domain widened: the conditions carry the
view's requirements (every original denominator `nonzero`, including inner ones such as `x-1` in
`x/(x/(x-1))`, and the combined denominator) and, when a gcd g of degree ≥ 1 is removed, `nonzero(g)`
(minimal: dropped when proven under the given assumptions). **Generic mode (item 3):** every polynomial `nonzero`
condition, including on the variable, moves to `assumed`, exactly as `refine` does through
`isGenericCondition`; `conditions: 'all'` keeps them in `conditions`. `excluded` is never emitted (the input is
undefined at every hole). `cancel((x^2-1)/(x-1))` is `x+1` with `x-1 ≠ 0` in `assumed` (generic) or `conditions`
(`all`). Constants are emitted through `toNode`/`exactIntegerSource` (lossless bigint source, item 8); decimal
literals are read exactly as in the solver (shortest-decimal, `0.1` is 1/10); a coefficient that has no
`exactRationalValue` is `non-rational-coefficients` (never rounded).

**Operations (binding decisions 1 and 6).**
- `expand(e)`: generators = all free symbols; **polynomial** input (parameters allowed) returns the expanded
  sum; any input whose view has a nonconstant denominator is `unsupported 'not-polynomial'` (smallest sound
  reading of decision 1 "numerator only": a rational input has no unambiguous numerator-only form here; recorded
  in the docs). Atoms such as `sin(x)` are not generators in E2.5 and give `not-polynomial`.
- `factor(e)`: single free symbol (or `variable`); more than one free symbol without `variable` is
  `unsupported 'multivariate-unsupported'`; zero free symbols: the exact constant. Coefficients must be exact
  rationals. **`factor` cancels** (decision 1): lowest terms by gcd first (recording `nonzero(g)`), then the
  numerator and the denominator as content × irreducible factors with multiplicities by `factorRational`.
  The zero polynomial (`factor(0)`, `factor(x-x)`) is the constant `0`; a constant is its exact value.
  A `factorRational` limit is `{kind: 'limit', limit}`, never a partial factorization.
- `cancel(e)`, `together(e)`: one free symbol with exact rational coefficients; reduced fraction N/D by exact
  univariate gcd, primitive with positive denominator leading coefficient and the scalar in the numerator.
  They are the same function on this domain (a fraction over a lowest common denominator need not be in lowest
  terms: `x/(x-1) - 1/(x-1)` → `1`); the API table says "lowest terms". Multivariate input is
  `unsupported 'multivariate-unsupported'` until E2.6. `cancel(0/(x-1))` is `0` with `x ≠ 1` (gcd(0, D) = D).
- `apart(e, {variable})`: univariate rational function over ℚ: lowest terms (with `nonzero(g)`), polynomial
  part by exact division, D = c ∏ qᵢ^{mᵢ} by `factorRational`, partial fractions over the coprime qᵢ^{mᵢ} by
  extended Euclid over ℚ, then the qᵢ-adic expansion Σₖ Bᵢₖ/qᵢᵏ with deg Bᵢₖ < deg qᵢ. `apart((x^2-1)/(x-1))`
  is `x+1` with the hole at 1.
- **Verification (decision 1).** The code reads the **emitted node** back through `algebra.rational` and checks
  the exact identity by cross-multiplication over ℚ **against the input view's N₀ and D₀** (so the gcd step is
  covered too; factor: n·D₀ = N₀·d; cancel: n·D₀ = N₀·d; apart: the recombined sum, read back, times D₀ equals N₀), and checks the arithmetic invariants (`a = q·b + r`,
  `s·a + t·b = 1`). Any failure is `unsupported 'verification-failed'`, never a wrong value (this replaces the
  earlier `RangeError` proposal; the E2.4a style `RangeError` stays for internal invariants of `factorRational`).

**ℚ arithmetic (item 10).** `divideRational(a, b)` (quotient and remainder over ℚ) and `extendedGcdRational`
in `src/algebra/univariate.ts`, charged to `PolynomialWork`, with unit tests for the two identities.

**Packaging (item 9).** The `algebra` group depends on `core` only; `verify-bundle.mjs` gets an `algebra` row
that excludes the base and every solver module, the `core` row excludes `algebra/operations.js`, `algebra/factor-rational.js` and `algebra/modular.js`, the `all`
budget is re-baselined, `public-api.json` lists the names, a collision test imports the group into `create(all)`.

**Acceptance (independent oracles).** Expected holes are listed by hand in each test and every hole must fail
some condition in `conditions ∪ assumed`; evaluation is on both sides of and exactly at each hole.
1. `expand`: `(x+1)^5`, `(a+b)^3*(a-b)`, `(x-1)*(x+1)`; a rational input and `sin(x)*(x+1)` give
   `not-polynomial`. A coefficient above 2^53 round-trips through print and parse in a Number instance.
2. `factor`: `x^4-1`, `6*x^2-6`, `x^6-1`, `(x^2-2)*(x^2-3)`, `(x^3-1)/(x^2-1)` (cancels to
   `(x^2+x+1)/(x+1)`, hole at 1), `x^4+1`; `factor(0)`, `factor(x-x)`, `factor(6)`; `a*x^2-a` with `variable: 'x'`
   gives `non-rational-coefficients`, without `variable` `multivariate-unsupported`; limits give `limit`.
3. `cancel` and `together`: `(x^2-1)/(x-1)`, `1/x+1/(x+1)`, `1/x+1/x^2`, `x/(x-1)-1/(x-1)` → `1`,
   `(x^2-2*x+1)/(x^2-1)`, `x/x` → `1` with `x ≠ 0`, `1/(1/x)` → `x` with `x ≠ 0`, `x/(x/(x-1))` → `x-1` with
   `x ≠ 0` and `x ≠ 1`, `0/(x-1)` → `0` with `x ≠ 1`, `(1/(x-1))^0` → `1` with `x ≠ 1`.
4. `apart`: known answers `1/(x^2*(x+1)) = -1/x + 1/x^2 + 1/(x+1)`, `1/(x^2-1)`, `(x^3+1)/(x^2-1)`,
   `(x^2+1)/(x^3-x)`, `1/(x^4+1)`, `x/(x^2+x+1)^2`, `1/((2x+1)(x-3))`, `1/(2x^2+2)`,
   `(x^2-1)/(x-1)`, a non-lowest-terms input. Shape assertions on the emitted terms: each denominator is qᵢ^k with
   qᵢ irreducible and 1 ≤ k ≤ mᵢ, deg Bᵢₖ < deg qᵢ, polynomial part of degree deg N − deg D. The test oracle reads
   the emitted nodes back through `algebra.rational` (or exact evaluation), not internal polynomials.
5. Generic vs `all` placement of conditions asserted per case; expanded vs factored input gives the same emitted value
   (structurally) and the same zero sets of conditions; `cancel((a+b+c)^60/(x-1))` with tight limits is
   `multivariate-unsupported`; a test hook that breaks a `factorRational` invariant gives `verification-failed`
   without throwing; `cancel(cancel(e))` is the identity on value and conditions; `apart` then `together`
   equals `cancel(e)`; scaling by a constant scales only the scalar; renaming the variable renames the result.
6. (Implementation note: the conformance corpus is equation-only, so the algebra cases are the independent-oracle
   corpus in `test/algebra-operations.spec.ts`.) Public-api inventory, `factory-groups`, collision test (MathJS 15.2), `npm run
   test:bundle`, `npm run test:pack`, `npm run typecheck`, then the full gate.

### E2.6 Multivariate gcd (E2.6a implemented; E2.6b deferred)

Split (README follow-up 4): **E2.6a** the exact gcd and multivariate `cancel`/`together` (this plan), **E2.6b**
the canonicalizer injection (later, its own plan and review).

The first review (2026-11-29, working tree on `e739407`) returned *revise* (items 1–10, no further pass once
folded; option (a) of item 10 chosen, univariate output unchanged). **A4 (amendment of decision 4):** atoms
(`sqrt(2)`, `sin(x)`) are not independent generators in E2.6; they stay `non-rational-coefficients` /
`not-polynomial` as in E2.5 (sound but loses cancellations such as `(x^2-2)/(x-sqrt(2))`); the chapter that adds atom
generators is E2.6c (not scheduled). Decision 4's "recursive sparse representation" is read as a distributed
sparse representation with a recursive algorithm; its modular-proposal tests (the `y*x+1` specialization case and
"exhausted recombination") apply only to a modular implementation, but the `y*x+1` case is kept as a test.

**Claim (principles 1, 5, 7).** For nonzero integer polynomials a, b in ℤ[x₁…xₙ] (n ≤ `maximumVariables`),
`multivariateGcd(a, b, options)` returns `{kind: 'gcd', gcd}` where `gcd` is the **primitive part** of the greatest common divisor in ℤ[X]
(equivalently the normalized gcd in ℚ[X]; the integer content, e.g. 2 in gcd(2x, 4x) = 2x, goes into the operation's
scalar), positive in the lexicographic leading coefficient, with sorted variable names (code-unit order) as the
lexicographic order, so the result does not depend on any internal order. It divides a and b exactly (checked by exact division) and the gcd is the
greatest common divisor in the UFD ℤ[x₁…xₙ] because it is computed by the exact recursive primitive
pseudo-remainder sequence (Collins; Knuth 4.6.1; Geddes–Czapor–Labahn Alg. 7.1): contents are taken in the
remaining variables by recursive gcd, so no sampling or modular evaluation is used as evidence. Or
`{kind: 'limit', limit}` (`polynomial-work`, `algebra-degree`, `algebra-variables`), never a guess. The zero
polynomial gcd(0, b) = pp(b), gcd(a, a) = pp(a); gcd(0, 0) is a `RangeError`. Modular and sampled specializations are **not** used
(binding decision 4 would require a coprimality certificate for each cofactor; the exact recursion needs none).
Atoms such as `sqrt(2)` or `sin(x)` are not generators in E2.5/E2.6 (`non-rational-coefficients` or
`not-polynomial`), so `(x^2-2)/(x-sqrt(2))` does not cancel (documented).

**Degrees and work (item 4).** Only the inputs are degree-checked (`maximumDegree` on total degree,
`maximumVariables` on the variable count); pseudo-remainder growth of intermediates is bounded by
`polynomial-work` only (documented; a test fixes the outcome). The main variable is the first sorted variable that
occurs, so charged work, and whether a tight budget is reached, may depend on variable names (principle 8; a
rename test under default budgets pins equal results).

**Representation.** `src/algebra/multivariate.ts`: sparse terms (exponent vector → bigint), lexicographic
order with the main variable first; `add`, `multiply`, exact `divide` (returns null when inexact), `content`
and `primitive part` in a main variable, pseudo-remainder in a main variable, and the recursive gcd. Every
term operation is charged to the shared `PolynomialWork` (terms touched, limb-weighted); degrees above
`maximumDegree` and more than `maximumVariables` variables are limits before any work.

**Algorithm.** gcd(a, b, V): if no variable of V occurs, the integer gcd. Main variable v = first variable of V that
occurs. With cont_v(·) the gcd (recursive over V∖{v}) of the coefficients and pp_v the quotient: g₀ = gcd(cont_v a,
cont_v b); if either primitive part has degree 0 in v, the primitive gcd is 1; otherwise run the primitive PRS
on pp_v a, pp_v b (r = prem, then pp_v r) until the remainder vanishes; result = g₀ · (last nonzero pp). Normalize
sign and content. Verification before returning: gcd | a, gcd | b by exact division, and every `RangeError` is
`unsupported 'verification-failed'` at the operation boundary.

**Operations.** `cancel` and `together` accept several free symbols (generators = all free symbols; the
`maximumVariables` check compares the count of free symbols, constants excluded, at evaluation step (3), before the
view, for any input of these two operations, so `maximumVariables: 0` limits even one symbol; `expand` is exempt;
`variable` is ignored when there are several free symbols and works as before for one): read the rational view, clear rational coefficients to an integer pair and a scalar,
g = multivariateGcd(N, D), n = N/g, d = D/g, scalar carried in the numerator, emit with a multivariate term
printer (descending lexicographic, variables in sorted order), record `nonzero(g)`. Condition dedupe (option (a)): univariate input keeps the E2.5 radical key and output
byte for byte; multivariate input removes only exact duplicates (equal primitive polynomial with canonical sign, so
`x-y` and `y-x` coincide) and may carry redundant conditions (`x*y ≠ 0` beside `x ≠ 0`, `y ≠ 0`). Acceptance asserts
the hole set, not an exact list: every hand-listed hole fails some condition, and no point outside the hole set
fails one that is not implied by an original denominator. Verification reads the emitted
node back and checks value·D₀ = N₀·D₁ by exact multivariate multiplication. `factor` and `apart` keep
`multivariate-unsupported` (non-goal: multivariate factorization); the E2.5 evaluation-order step (3) now applies the
multivariate check to `factor` and `apart` only, so E2.5's `cancel((a+b+c)^60/(x-1))` with tight limits becomes
`limit` `algebra-degree` (the view's total degree) and the precedence test uses `factor`. New limit key
`maximumVariables` (default 6, nonnegative safe integer) with kind `algebra-variables` in
`ExpressionLimitKind`, `ALGEBRA_OPERATION_LIMIT_DEFAULTS`, `docs/api.md`, `public-api.json` (no change: values are
inside the existing export) and the CHANGELOG; `maximumDegree` bounds the total degree. The docs/api.md "until E2.6"
wording is updated. The printer reuses the engine's sparse `rebuild()` if its ordering is canonical, else a small
descending-lexicographic printer.

**Acceptance (independent oracles).**
1. Constructed products with fixed, recorded seeds: pick a primitive g with positive lexicographic leading
   coefficient and random a′, b′ (small coefficients, 2–3 variables, integer content included); keep a pair only
   when an independent oracle certifies gcd(a′, b′) = 1: the integer content gcd is 1 and, running once with each
   variable as the kept one, every other variable specialized at random integers, the univariate gcd is 1 with the
   leading coefficient in the kept variable surviving. The expected answer is the hand-constructed g, never a value
   computed by the implementation. Include common factors living only in a non-main variable (`y+1`,
   `(y+1)(x*y+1)`), content 2, and a coefficient above 2^53.
2. Hand-derived known answers: the trap gcd((y·x+1)(x−y), (y·x+1)(x+y+1)) = y·x+1 (the test shows the y = 0
   specialization is misleading), gcd(x·y, x·z) = x, gcd(x²−y², x−y) = x−y, gcd(x²y+x, xy²+y) = x·y+1, coprime
   pairs, content-carrying inputs (gcd(2x, 4x) = x, content 2 in the scalar), gcd(0, b) = pp(b), constants, and a
   coefficient-swell case (Knuth 4.6.1 pair lifted with a y-dependent coefficient times a constructed common factor,
   expected gcd = that factor, completing under the default budgets).
3. Division oracle: gcd divides both; cofactors multiply back exactly; gcd is primitive with positive
   leading coefficient; renaming variables (even reordering the sorted order) and scaling by constants give the
   same gcd as the renamed gcd up to the sign/term order fixed by the sorted names, and the same denoted value and
   condition zero sets in the public operations; `multivariateGcd(a, a) = pp(a)`.
4. Limits: a blow-up case (high-degree dense a, b with a small common factor) returns `polynomial-work`
   under a small budget, a retry with the default budget matches an unlimited run; `maximumVariables` and
   `maximumDegree` limits fire before work and have documented kinds.
5. Public (the emitted n and d are checked lowest-terms by the item 1 oracle; expanded vs factored multivariate input
   gives equal output; `cancel(cancel(e))` is idempotent; `together(apart(e))` parity stays univariate; a
   hole is tested on each component of the hole set, e.g. (1,1) for `x-y`, and nearby on both sides off it):
   `cancel('(x^2-y^2)/(x-y)')` → `x + y` under `x - y ≠ 0`; `cancel('(x*y+x)/(y+1)')` → `x`;
   `together('1/x+1/y')` → `(x + y)/(x*y)` with `x ≠ 0` and `y ≠ 0`; `cancel('(a*x+a)/(a*x^2-a)')`; holes
   listed by hand and checked by exact evaluation at points (both sides of and at each hole) as in E2.5;
   `factor('x*y+x')` still `multivariate-unsupported`; value parity by exact evaluation in a Fraction instance.
6. Targeted: `test/multivariate.spec.ts`, `test/algebra-operations.spec.ts`, `test/factory-groups.spec.ts`,
   `test/migration-baseline.spec.ts`, `npm run test:benchmark`, `npm run test:bundle`, `npm run typecheck`, then
   the full gate. Module map gains `src/algebra/multivariate.ts`; the `algebra` bundle budget is re-baselined; `algebra/multivariate.js` joins the `core` and solver exclusion rows of
   `verify-bundle.mjs`. `maximumVariables` has its own exhausting test; E2.5's univariate outputs are byte-identical.

### E2.7 Real-root isolation

Split into E2.7a (internal core) and E2.7b (solver certificate). The first review (2026-11-29, `bdf3ffb`) returned *revise* (B1–B6); they are folded below. The Sturm design and the split were accepted.

#### E2.7a Isolation, counting and refinement (internal)

`src/algebra/real-roots.ts`, charged to `PolynomialWork`, with no public export yet (E4 consumes it).

- **Claim (principles 1, 5).** For a nonzero integer polynomial f of positive degree, the
  result is a list of pairwise disjoint intervals, ascending, one per distinct real
  root, covering every real root, each with its multiplicity. A zero or constant
  polynomial is a `RangeError`. It isolates no complex roots (non-goal).
- **Result type (B1).** `{lower, upper: ExactRational, exact: boolean, multiplicity}`, frozen.
  - `exact: true`: `lower = upper` is the root and f(root) = 0 was checked exactly.
  - `exact: false`: `lower < upper`, the root is the only root in the closed interval,
    and f(lower), f(upper) are nonzero with opposite signs for the radical.
    It does not mean the root is irrational; 1/3, for example, is never a bisection
    point and is reported `exact: false`.
  - Counting over `(lower, upper]` is half-open, so a root on a bisection point
    belongs to exactly one interval.
- **Certificate: Sturm counts (accepted deviation from VCA).** The claim and the
  result contract are fixed; the certificate is the exact Sturm count over
  `(lower, upper]` (Sturm 1829; Basu–Pollack–Roy Thm 2.50), reusing the chain E2.2b
  already ships. VCA's certificate would be a Descartes sign-variation count; it stays
  an optimization if measurement warrants it. This is an algorithm choice, not a
  principle exception.
- **Algorithm.**
  1. Radical r = primitive product of the Yun factors; Sturm chain of r once (`sturmChain`
     extracted from `sturmRealRootCount`, whose results and charges are pinned by a
     test). The chain must end in a nonzero constant, else `RangeError` (invariant).
  2. Bound (B2): a power of two B with every real root strictly inside (−B, B), from an
     exact test of Fujiwara's bound on the primitive radical, so scaling the input
     cannot change the grid and every dyadic root is eventually a bisection point.
  3. Bisect `(a, b]`, evaluating the chain once per new point (exact rational signs,
     charged through `evaluate`, B5). Count 0 drops, count 1 emits, otherwise split.
  4. Normalize an emitted interval: root at `upper` gives an exact point; a root at
     `lower` (another interval's end) is moved off by further bisection.
  5. Multiplicity: the Yun factor that is zero at the exact point or changes sign over
     the interval.
- **Operations.** `isolateRealRoots(f, work?)`, `countRealRootsIn(f, lower, upper, work?)`
  (distinct roots in `(lower, upper]`; `lower ≥ upper` is a `RangeError`), and
  `refineRootInterval(f, interval, width, work?)` (B3). Refinement requires width > 0 and
  exactly one root in the given interval, else `RangeError`, never `limit`; an exact
  interval is returned unchanged; refinement bisects on the sign of the radical, and a
  root met at a bisection point collapses to the exact point.
- **Failure behaviour (principles 7, 8).** Budget exhaustion throws
  `PolynomialWorkExceeded`; no partial list is returned.
- **Measured budget (A1).** Wilkinson degree 20: 280,340 work units (inside the 5,000,000
  default). `x^60 − 1`: 52,665. Sixty distinct rational roots (degree 60): 64.7 million
  units, which exceeds the default and returns a limit; it completes under 100 million.
  The test states all three.
- **Impact map.** New file; `root-count.ts` refactored to share the chain. No public API,
  serialization, package or bundle surface change; only `test/real-roots.spec.ts`
  imports the module until E2.7b/E4. Regression guards: `root-count.spec.ts`,
  `exact-roots.spec.ts`, and the pinned charges (16, 58, 26) of `sturmRealRootCount`.

**Acceptance (B4).** Known answers by exact containment, never floats: constructed
products with roots at bisection points and at 1/3; ±√2 by squaring, ∛2 by cubing;
`x^5 − x − 1` has one real root (f′ = 5x⁴ − 1, f < 0 at both critical points);
multiplicity `(x−1)²(x+1)³(x²−2)²`; no-root cases `x²+1`, `x⁴+1`; degree one; a
negative leading coefficient; coefficients above 2^53; close roots 1/1000 apart; a
Mignotte-type `x⁷ − 2(5x−1)²`. Every interval is checked exactly: `exact` has f = 0,
`!exact` has f(lower)·f(upper) ≠ 0, count 1, and disjointness. Representation: scaling
by any nonzero constant (including negative) gives identical intervals;
reflection `x → −x` compares root sets and multiplicities, not endpoints. Counts equal
`sturmRealRootCount`. Budget: determinism of intervals and `work.used`, exhaustion then
retry. Refinement: width met, root stays inside, error cases of B3.

#### E2.7b Certified enclosures for numeric-routed real roots (solver; revised after review 1)

The first review (2026-11-29, `12127fb`) returned *revise* (B1–B4, wording). They are folded below.

**Behaviour.** In the real domain, a numeric-routed rational factor already returns
approximate solutions in a `partial` result with reason `numeric-search-incomplete`
(decision 2). E2.7b adds to each such solution that can be matched an **`enclosure`**:

```ts
interface RootEnclosure {
  readonly kind: 'isolating-interval';
  readonly factor: MathNode;       // exact primitive square-free factor, lossless
  readonly multiplicity: number;   // the factor's Yun index, never taken from the interval
  readonly lower: MathNode;        // exact rational endpoints, lower < upper
  readonly upper: MathNode;
}
```

- **A separate optional field (B2, option a).** `Solution.enclosure?: RootEnclosure`. It is
  additive: `certificate` keeps meaning "how an exact value was built" (quartic
  construction certificates on numeric quartics are untouched, and so is the trace rule
  `numeric-quartic`); `enclosure` means "certified enclosure of an approximation"
  (principle 5). `PolynomialConstructionCertificate` and `FactorizationCertificate` do not
  change. The type is exported from the solve entry.
- **Public guarantee.** Exactly one real root of `factor` lies in the closed interval
  [lower, upper], f(lower) and f(upper) are nonzero with opposite signs, and the
  solution's `value` lies in the interval, so |value − root| ≤ upper − lower. Every
  attached enclosure is a true enclosure whichever root the numeric search was
  approximating. There is no `exact` field: the stage removed every rational root, so
  an exact point cannot occur, and one that does is an invariant failure (no enclosure,
  step `isolation-invariant`).
- **No status change** (principles 1, 5). Value, `exact: false`, verification,
  multiplicity, completeness and the `partial` reason are unchanged. Reasons: the values are
  approximations, not the roots, and domain and hole conditions at those values were checked
  in floating point, not exactly (decision 2 requires exact accounting). A one-to-one
  matching could support a future certified-enclosure completeness tier, which is a
  separate roadmap entry.
- **Scope.** Real domain only. Every numeric-routed factor: degree ≥ 5, quartics with no
  exact route, and a cubic whose exact route is declined under assumptions on the target
  (all set the same gap). Complex-domain results are untouched.

**Matching and refinement (B1).** After the factor loop, a post-pass (B3) handles each
numeric-routed factor:
1. Convert each solution's value to an exact rational through the displayed decimal
   (`exactRationalValue`, not the binary64 expansion); a symbolic or unconvertible value
   gets no enclosure.
2. `isolateRealRoots(factor, work)`.
3. Choose a width w = tolerance · max(1, |value|) rounded to a dyadic, and refine the
   interval containing the value with `refineRootInterval`.
4. Attach only if the value lies in the refined closed interval, in exactly one interval
   of the factor, and exactly one solution of the factor falls in it. A value on a shared
   endpoint (in two closed intervals) gets nothing.
5. A count mismatch (certified roots ≠ numeric solutions) is recorded as the neutral
   step `isolation-count-mismatch` with both counts; found < certified is expected when
   conditions filter candidates.

**Failure isolation (R1, principles 7, 8).** The post-pass catches `RangeError` as well as
`PolynomialWorkExceeded`: any failure inside it leaves the result with no enclosures,
identical to the pre-E2.7b result, and records step `isolation-invariant` (a test forces
it with a stubbed isolation that throws).

**Matching order.** Both uniqueness checks use the *unrefined* isolating intervals: the
value lies in exactly one interval, and exactly one solution of the factor lies in that
interval; only then is the interval refined. The width is rounded down to a power of two,
so w ≤ tolerance · max(1, |value|) and the result is reproducible. Acceptance 4 is
conditional on a numeric (not symbolic) quartic candidate; a symbolic one gets no
enclosure. Tests also run through public `solve` and `solveDetailed`.

**Budget (B3, principle 8).** The post-pass runs after the loop on the same `work`, with
whatever budget remains, and catches `PolynomialWorkExceeded` locally: the result without
enclosures is exactly the pre-E2.7b result, and a step `isolation-polynomial-work`
records it. No stage-level `limit` can arise from isolation.

**Impact map.** `src/solve-types.ts` (`Solution.enclosure`, `RootEnclosure`),
`src/entries/solve.ts`, `docs/architecture-migration/public-api.json`,
`test/public-api.types.ts`, `src/solve/polynomial/factorization.ts` (record numeric-routed
factors and the post-pass; the `#wrap` signature is untouched), `docs/api.md` (an
enclosure with an error bound, not a construction), CHANGELOG, snapshots that print
solutions. `strategies.ts` is unchanged. `base + polynomial` gains `real-roots.ts`
(re-measure; re-baseline only if exceeded). `real-roots.ts` stays internal.

**Acceptance (B4).**
1. Independent known answers: `(x^2 − 2)(x^3 − 3)`-style products pinned to the numeric
   route, and the Eisenstein `x^5 − 4x + 2` (three real roots): enclosure checked by
   exact squaring or cubing, never by the E2.7a sign rule alone.
2. On every attached enclosure: width ≤ w, value ∈ [lower, upper], and
   `countRealRootsIn` = 1.
3. A stub numeric owner placing a root's approximation just past a shared endpoint:
   no enclosure, or a refined one that contains the value.
4. A numeric quartic with an irrational resolvent keeps its construction certificate and
   the `numeric-quartic` trace, with an added enclosure.
5. The ordering case `(x^5 − x − 1)(x^3 − 2)^2` with a budget that covers the stage but
   not isolation: result identical to the pre-E2.7b result, step
   `isolation-polynomial-work`, and `work.used` deterministic on replay.
6. A BigNumber instance gets no enclosure or an exact documented conversion.
7. Scaling the equation by a negative constant, and a renamed target (the `factor`
   node renames correspondingly); multiplicity: `(x^5 − x − 1)^2` roots carry multiplicity
   2.
8. A real factor in a complex-domain equation gets no enclosure; a numerator above 2^53
   in an endpoint round-trips losslessly.

## Verification and release

- Each chapter passes the full gate and is one commit.
- Epic close:
  - CHANGELOG `0.9.0`;
  - `docs/api.md` "Polynomial algebra";
  - `docs/algorithms.md` (Yun, Cantor–Zassenhaus, Hensel/Zassenhaus, Sturm bisection);
  - `docs/algorithm-sources.md` attribution;
  - bundle budgets for the new group.

## Computational acceptance

Under [principles 1, 2, 3, 5 and 8](../computational-principles.md), exercise the same polynomial supplied in factored and expanded form and with consistently renamed variables. Compare factors, root sets, multiplicities, original-domain exclusions and completeness. Vary the order of proposed modular factors and exhaust a deterministic budget. Before emitting an exact coefficient in the instance’s numeric type, require lossless representation or emit an exact arithmetic expression. Round-trip a coefficient larger than `2^53` in a Number instance and recompute its exact rational value.

## Risks

- **Coefficient and expression swell.** All arithmetic stays on bigints; MathNodes
  appear only at the boundaries; every loop is budgeted.
- **Zassenhaus recombination is exponential.** Bounded and reported as `limit`. LLL
  is out of scope.
- **Solver churn from E2.2 and E2.4.** Review snapshots by category and check new exact answers against the original polynomial and domain. Use previous numeric values as a diagnostic comparison.
- **Bundle size.** A separate install group keeps it out of `core` and `solve`.
  However, the polynomial solver imports the univariate core (E2.2), which grows the
  `base + polynomial` budget; re-baseline it explicitly.

## Review record

| Date | Revision | Reviewer, host | Verdict | Disposition |
|---|---|---|---|---|
| 2026-11-29 | epic start (decisions folded into chapters) | symbolicjs `architect`, Claude Code | revise: E2.1 may start; E2.2 integration needs B1–B8 and one focused pass | A1–A3 folded; E2.1 committed (`288b270`); B1–B8 written into E2.2 |
| 2026-11-29 | E2.2 with B1–B8 | symbolicjs `architect`, Claude Code | revise (R1–R7) | R1–R7 folded; R2 option (a) taken (no principle exception) |
| 2026-11-29 | R2–R4 focused pass | symbolicjs `architect`, Claude Code | revise (items 1–7; R3 blocking) | numeric factors partial in both domains; exact-accounting completeness; reason precedence; compound-trig pass-through; zero-root stripping |
| 2026-11-29 | third E2.2 pass | symbolicjs `architect`, Claude Code | revise (A blocking; B, C) | A: rational cubic/quartic numeric-routed in E2.2, numeric cubic/quartic owners partial on every route; exact quadratic discriminant; exact branches moved to new E2.2b. B, C and nits folded |
| 2026-11-29 | fourth E2.2 pass | symbolicjs `architect`, Claude Code | revise (Q only; no further pass needed once folded) | Q folded (exact quadratic sign on every route, B7 wording, test); nits 1–8, 10, 11 folded; nit 9 (Miller–Rabin) not taken. E2.2 implemented (`04f3fdd`) |
| 2026-11-29 | E2.2b plan | symbolicjs `architect`, Claude Code | revise (amendments 1–8; 1–3 blocking) | folded; the E2.2 quadratic hole it surfaced fixed in `dfe0cef` |
| 2026-11-29 | E2.2b focused pass | symbolicjs `architect`, Claude Code | revise (A blocking; B, C) | A remedy (a) taken (no further pass needed per reviewer); B closed-form discriminant; C test constraint; nits 1–6 folded. E2.2b implemented |
| 2026-11-29 | E2.7a plan (`bdf3ffb`) | symbolicjs `architect`, Claude Code | revise (B1–B6; no further pass if folded as written) | Sturm instead of VCA accepted; split accepted; B1–B6 folded; A1, A3, A4, A6 taken, A2, A5, A7 deferred |
| 2026-11-29 | E2.7b plan (`12127fb`) | symbolicjs `architect`, Claude Code | revise (B1–B4, wording; one more pass) | folded: refine before attaching, separate `enclosure` field, post-pass budget, independent acceptance |
| 2026-11-29 | E2.7b second pass | symbolicjs `architect`, Claude Code | ready once R1 folded (no third pass) | R1 (`RangeError` isolation) and advisories folded |
| 2026-11-29 | E2.3 plan (`547ea11`) | symbolicjs `architect`, Claude Code | revise (B1–B7; no further pass if folded) | folded: Musser loop, EDF stop rule, generator policy, prime-selection bound, independent oracles, 2^32−5 evidence, normalization |
| 2026-11-29 | E2.4a plan (`5b68340`) | symbolicjs `architect`, Claude Code | revise (B1–B6; one focused pass) | folded: degree-sum check, limit semantics, non-throwing division, Hensel tree, hooks, boundary tests |
| 2026-11-29 | E2.4a focused pass | symbolicjs `architect`, Claude Code | ready once R1 folded (no further pass) | R1 (counters are per call) and advisories folded |
| 2026-11-29 | E2.4b plan (working tree on `cd758b0`), reviews 1–3 | symbolicjs `architect`, Claude Code | revise ×3, then ready once two mechanical fixes folded | folded: child-budget allowance, per-stage counters, invariant on the child budget, degree gate (2–4 real, 2 complex), min(used, cap) accounting |
| 2026-11-29 | E2.5 plan (working tree on `cc596b4`), reviews 1–2 | symbolicjs `architect`, Claude Code | revise ×2 (items 1–10, then 1–7); no further pass once folded | folded: conform to decisions, A1–A3, total view mapping, evaluation order, limit-key table, RangeError boundary, verification against N₀/D₀ |
| 2026-11-29 | E2.6 plan (working tree on `e739407`) | symbolicjs `architect`, Claude Code | revise (items 1–10; no further pass once folded, option (a) of item 10) | folded: A4 atoms, representation reading, primitive-part claim, degree/work, canonical order, independent coprimality oracle, known answers, `maximumVariables` scope, E2.5 contract changes, condition dedupe |

## Review decisions (binding)

1. **Shared result type.** `ExpressionResult` is defined once (`src/core/expression-result.ts`) and used by E1 `refine`, E2, E3 and E6:

   ```ts
   {kind: 'expression', value, conditions, assumed?, excluded?, steps?}
     | {kind: 'unsupported', reason: AlgebraUnsupportedReason}
     | {kind: 'limit', limit: ExpressionLimitKind}
   ```

   - The reasons are `not-polynomial`, `non-rational-coefficients`,
     `multivariate-unsupported` and `verification-failed`.
   - What each operation records in `conditions`:
     - preserve every original denominator exclusion, including holes lost during cancellation, division or partial-fraction decomposition. Carry each condition through the shared generic/all projection. For `apart((x^2-1)/(x-1),x)` and `cancel`, the result may be `x+1` only with the exclusion at 1 preserved. Exercise evaluation on both sides of the hole and exactly at 1;
     - `factor` cancels a rational function, as Mathematica's `Factor` does;
     - `expand` expands the numerator only.
   - A result that fails verification is never returned. It becomes `unsupported`
     with reason `verification-failed`.
2. **Solver integration contract (E2.2, E2.4).**
   - "Rational coefficients" means every coefficient has an `exactRationalValue`.
     Other coefficients (`sqrt(2)`, `pi`) keep the current path.
   - Every candidate is verified against the **original equation** through the
     existing `solution()` path with the domain conditions. Construction evidence
     covers only the residual step, so `(x^2-1)/(x-1) = 0` still rejects 1.
   - A root of Yun factor fᵢ has multiplicity i, and a factor's exact-formula roots
     inherit it. Known-answer tests use constructed products; current numeric
     multiplicities are diagnostic only (see E2.2, R4).
   - Cubic and quartic certificates applied to a factor are wrapped in a new
     `factorization` certificate (the factor and its multiplicity). The inner
     certificate still describes the polynomial the formula solved.
   - Factoring applies in both domains. A result may mix exact and approximate roots. Preserve multiplicity, exactness and verification evidence per candidate. Report completeness only with coverage of every root in the requested domain. Convergence or a small residual cannot establish full enumeration. Any numeric-routed factor yields `partial` with reason `numeric-search-incomplete` in both domains, or `limit` on exhaustion. Completeness needs every root accounted for exactly. See E2.2. Test a product with one rational root and an unresolved higher-degree factor in each domain.
   - **Expected churn:**
     - quartics with a rational root become `finite`;
     - `rational-polynomial` merges change;
     - compound-trigonometric auxiliaries that receive exact root evidence become exact; review the affected trigonometric snapshots;
     - all reviewed by category.
3. **Order:** E2.1 → E2.2 → E2.2b → E2.7 (real-root isolation, moved forward) → E2.3 → E2.4
   → E2.5 → E2.6.
   - Until E2.4, factors of degree 5 or more with no rational root go to the numeric
     path.
4. **Bounds**, as new public limits:
   - **The new limits:** `polynomialWork`, `factorPrimes` (default 8),
     `factorCombinations` (default 4096) and `henselSteps`.
   - They extend `SolverLimits`, `DEFAULT_SOLVER_LIMITS` and `LimitKind`, and are
     recorded in `public-api.json` and the CHANGELOG.
   - Operation-context charges map onto `SolverContext` work units
     deterministically.
   - **Rational-root step:** trial division of the leading and trailing coefficients
     is capped. A skipped search (trial bound or candidate cap) sends the residual down the pre-E2.2 path, whose own status is reported: `partial` for every numeric route (including `numeric-cubic` and `numeric-quartic`) in either domain, complete only for exact routes; see E2.2.
   - **Zassenhaus:**
     - try up to `factorPrimes` primes, keeping the one with the fewest factors;
     - each prime must not divide the leading coefficient and must keep the
       polynomial square-free;
     - lift to p^k > 2·B·|lc|;
     - recombine with a degree-sum check, capped by `factorCombinations`;
     - all modular arithmetic in bigints.
   - Tests: Swinnerton-Dyer S₄ (degree 16) completes; S₅ (degree 32) returns `limit`
     under the defaults.
   - **Multivariate gcd (E2.6):**
     - recursive sparse representation, with variable and degree caps;
     - modular evaluations may propose a gcd. A degree-zero specialization can certify coprimality only after checking the recursive contents and proving the specialization preserves the relevant degrees of the primitive parts. Otherwise treat it as a hint. Verify it by exact division and a coprimality certificate for both cofactors, or finish the exact recursive gcd. A sampled specialization can turn the common factor `y*x+1` into 1 at `y=0`. Include this case and exhausted recombination where the remaining factor is reducible. Return `limit` if the required evidence exceeds the budget;
     - atoms (`sqrt(2)`, `sin(x)`) stay independent generators. Documented:
       `(x^2-2)/(x-sqrt(2))` does not cancel.
5. **Install groups:**
   - The univariate core, Yun and rational roots are imported statically by the
     solver. `base + polynomial` is re-baselined.
   - The bundle change for Zassenhaus is measured in E2.3 and E2.4. If it exceeds
     the budget, factoring becomes an optional `polynomialSolve` dependency supplied
     by the algebra group.
   - Rational-view simplification in the canonicalizer is injected as a capability
     registered by the algebra group. `core` never imports the multivariate gcd.
6. **Semantics:**
   - `factor` with symbolic coefficients in the chosen variable returns
     `unsupported` for factorization over ℚ. E2.6 adds multivariate gcd operations only.
   - `factor` with no variable and several free symbols returns `unsupported`.
   - `apart` requires a univariate rational function over ℚ.
7. **Canonical output:**
   - Factors are primitive, with a positive leading coefficient, and sorted
     deterministically, independent of the prime or seed.
   - Constants use an instance-supported lossless representation and preserve their exact value through printing and parsing.
