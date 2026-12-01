# Epic 7: integration

**Survey rows:** "Antiderivatives and symbolic definite integrals" (– → 4) and
"Numerical definite integration and quadrature" (1 → 4).
**Review:** architect review 1 adopted. The binding review decisions and chapter review records govern the implementation.
**Release:** 0.14.0 prepared on `roadmap`. All required E7 chapters are complete. **Depends on:**
- E2: `apart`, gcd and factorization;
- E3: differentiation, for verification;
- E4: `RealSet` and domains;
- E6: limits and singularities, for definite integrals.

## Goal

1. Heuristic symbolic antiderivatives, covering:
   - tables and linearity;
   - substitution;
   - rational functions;
   - integration by parts;
   - trig powers.

   Each result carries its conditions and a verification status.
2. Exact definite integrals by the fundamental theorem of calculus after a
   continuity check.
3. Adaptive quadrature with an error estimate, as a labelled approximate fallback.

## Non-goals

- The Risch algorithm.
- RootSum over irreducible factors of degree > 2.
- Special-function results (`erf`, `Ei`, `Si`). These come later through the
  registry facet.
- Multiple integrals.
- Contour integrals.
- Cauchy principal values. Ordinary improper integrals with finitely many
  isolated singularities use independent one-sided convergence tests.

## Public API (fixed in this plan)

New members of `symbolicjs/analysis`. `integrate`, `definiteIntegral` and
`quadrature` are free in MathJS 15.2.

| Name | Returns |
|---|---|
| `integrate(expression, variable, options?)` | `AntiderivativeResult` |
| `definiteIntegral(expression, variable, lower, upper, options?)` | `DefiniteIntegralResult`; `lower` and `upper` may be ±Infinity; `options.numericFallback` enables E7.6 |
| `quadrature(expression, variable, lower, upper, options?)` | `QuadratureResult` |

An `AntiderivativeResult` carries the shared expression, conditions, method and
verification status, or reports `unsupported` or `limit`. Each connected
component can have its own implicit integration constant.

A `DefiniteIntegralResult` has these outcomes:

| Kind | Guarantee |
|---|---|
| `expression` | Exact value under the disclosed conditions, with method and a proven verification |
| `approximate` | Binary64 estimate with heuristic error estimate, requested tolerance, convergence flag and evaluations |
| `divergent` | Proven divergence with its reason and conditions, plus a sign when the whole integral tends to one signed infinity |
| `unsupported` or `limit` | Unsupported method or unresolved mathematical prerequisite, or the work limit that stopped computation |

`QuadratureResult` shares the numeric estimate shape and supports `unsupported`
and `limit`. A numerical computation alone cannot establish divergence.

## Chapters

### E7.1 Antiderivative framework

- Principles 1, 4, 5, 6. Add the typed optional antiderivative callback on FunctionSemantics and freeze/validate it like derivative/domain. Default unary entries are exp, sin, cos, sinh, cosh, tan (−log(abs(cos(u)))), and log (u*log(u)−u), with explicit real domain and derivative prerequisites. Recognize the exact shared-argument sec² and 1/(1+u²) table forms. Require compatible trusted registry semantics for built-in identities. A custom callback creates only a candidate and cannot bypass verification. Pin changed and maliciously wrong table callbacks as rejected or inconclusive, never proven.
- Principles 1, 3, 4, 5, 7. Integrate linear combinations, constant-factor products, the exact power rule and supported tables on exact affine arguments. Read symbolic affine coefficients without evaluation, prove or disclose the slope's nonzero condition, and preserve original masks even when a factor simplifies. Integer negative powers require nonzero(x), n=-1 yields log(abs(x)); symbolic/noninteger powers require positive(x) and nonzero(n+1), record x^-1 in the excluded case in all mode. For literal or assumed n=-1, select the logarithmic branch only when decided. Require the original and candidate expressions to be real defined under the reported scope. Constants of integration are independent on each connected component. Test x^3, x^-1 on either component, x^n both modes, symbolic affine exp, sec² and atan, real versus complex, and zero times an undefined expression.
- Principles 1, 3, 4, 7. Reuse the E3 derivative engine and strict semantic checks. Compare derivative and original in the disclosed scope. Start a bounded exact normalizer using existing rational field over canonically keyed opaque atoms and the reviewed domain-preserving E7 identities (trig Pythagorean with common argument, exp products/powers and real abs squared). Normalization never adds values to the original or derivative domain. Merge E3 and normalization conditions; detect contradictions and preserve assumptions and excluded cases. A deterministic fixed-seed set of admissible finite substitutions may only detect a mismatch and reject the candidate; disagreement gives verification-failed, undecided or agreeing results are inconclusive. No effectful or untrusted function is evaluated speculatively. Later strategy packs reuse the one verification path. Pin symbolic proof and numeric rejection of a wrong primitive.
- Principles 2, 4, 6, 8. Use a budgeted Integrate context with one polynomial work limit across matching, canonicalization and verification; bound recursive matching and charge E3/refinement work using their bounded counters. Record typed limit outcomes separately. Own calculus/integrate and verification support, registry rules, analysis group/full and type inventories, docs and pack/bundle probes. Run focused differentiator, registry, algebra and integration regressions, test installed and revived inputs, package and full hook before committing.

**Review disposition (2026-11-30).** Architect E7.1 approved revision
`a66047e23548` with four folds. Verification separately checks the original,
candidate and derivative real domains and needs an open target germ. Trusted
log-absolute, circular and exact exponent identities enable the symbolic
comparison. An antiderivative callback supplies a candidate only. A bounded,
pure deterministic sampler can reject a mismatch without calling the configured
MathJS namespace. The shared counter reserves E3 work before each call.

- `FunctionSemantics.antiderivative?: (arg) => {value, conditions} | null`, for
  functions of the bare variable:
  - `exp`, `sin`, `cos`, `sinh` and `cosh`, which need no condition;
  - `tan`, `sec^2`-style entries, and `1/(1+x^2)` through `atan`, with their stated
    conditions;
  - `log` by its parts table.
- The integrator walks the expression:
  - **linearity:** sums, constant factors, and factors free of the variable;
  - **power rule:** `x^n` → `x^(n+1)/(n+1)` on the domain in decision 3,
    including `x > 0` for symbolic exponents and the generic `nonzero(n+1)`. In `'all'` mode, `n = -1` is an excluded case. The literal `n = -1`
    gives `log(abs(x))` in the real domain, with `nonzero(x)`;
  - **linear arguments:** a table function applied to `a*x + b` is divided by `a`,
    with `nonzero(a)`.
- **Verification:** differentiate the result (E3) and check its equivalence to the
  integrand under the result's conditions.
  - Proven gives `verification.status: 'proven'`.
  - Otherwise, seeded numeric sampling either finds a mismatch (the result is
    discarded and reported `unsupported`, with reason `verification-failed`) or
    agrees (status `inconclusive`).
  - No unverified result is ever reported as proven.
- Install group entry, bundle budget, `public-api.json`.

### E7.2 Substitution

- Principles 1, 3, 4, 5, 7. Enumerate original composite subexpressions that depend on the target, including function calls and their arguments, power bases, and denominator subtrees. For a candidate g, use bounded E3 to build g'. Form the heuristic ratio f/g' without making it an original-domain requirement. Atomize opaque functions and supported power subtrees with reversible names and use the exact rational field to cancel common factors. Replace exact subtree occurrences of g with a fresh target, using repository freshSymbolName and simultaneous replacement; decline the trial if the original target survives. Integrate the reduced expression in the fresh variable through the earlier E7.1 dispatcher, with substitution itself disabled for that invocation. Pull back its domain and exclusions and verify the derivative of the back-substituted primitive against the unmodified original. A critical zero of g' is not an automatic condition when the final proof needs no such restriction. Tests 2*x*cos(x^2), x/(x^2+1), exp(x)/(1+exp(x)), sin(x)*cos(x), an incorrect nearly matching derivative, and evaluation near an original hole or critical point.
- Principles 1, 3, 4, 6, 7. Use atomization and substitution only as candidate discovery. Domain and proof checks continue to include the original and candidate trees. Use per-trial snapshots of assumptions, conditions and exclusions with shared immutable semantics, retaining successful proof scope only. Import parameter-only assumptions into the fresh-target integration and substitute all returned scope back. If no verified candidate is found, keep the prior best supported result or the existing typed decline. Pin a target-name collision, a failed earlier candidate with an extra guard, and an untrusted registry derivative/table change.
- Principles 2, 4, 6, 8. Fix deterministic traversal, charge every visited subtree and trial to the existing caller counter, and reserve bounded differentiation work before attempts. No recursive substitution re-entry from its new variable, no runtime evaluation as proof. Own integrate.ts and a private substitution helper, add method 'substitution' to existing type, update API/algorithm and roadmap, test parsed and constructed forms, low-budget retry, pack/group parity and the full chapter gate.

**Review disposition (2026-11-30).** Architect E7.2 approved revision
`1ca5f7b6d7c5` with folds for pre-emission structural matching and collision-free
coordinates. Rational ratio hypotheses are rolled back before verification.
Pulled-back scope and a checked derivative determine the returned proof.

- Derivative-divides: for each composite subexpression `g(x)` (a function argument
  or a power base), check whether `integrand / g'(x)` is free of `x` after
  substituting `u = g(x)`, using fresh-symbol hygiene (`freshSymbolName`). If so,
  integrate in `u` and back-substitute.
- Matcher patterns for `f(g)*g'` and `g'/g` (giving `log(abs(g))`).
- Budgeted by the number of subexpressions tried.
- Tests: `2x*cos(x^2)`, `x/(x^2+1)`, `exp(x)/(1+exp(x))`, `sin(x)*cos(x)`.

### E7.3 Rational functions

- Principles 1, 3, 4, 5, 7. Reuse the existing E2 exact univariate apart decomposition and polynomial division, factor powers and original denominator guards. Extract verified partial fraction terms or reuse their structured intermediate with the existing bounded field; don't reinfer factors from formatted strings. Give polynomial parts to the exact power/linearity path. A linear factor ax+b gives log(abs(ax+b))/a for simple poles and the integer negative power formula at higher multiplicity. Rational irreducibles of degree above two give typed rootsum. Pin canceled original holes, 1/(x^2−1), (x^3+1)/(x^2−x), 1/(x−1)^3, and 1/(x^3+x+1).
- Principles 1, 4, 5, 7. For a quadratic factor, split its linear numerator into a multiple of the derivative plus a constant. Integrate the derivative term by log or the negative power rule. For the residual complete the square in t=x+b/(2a), with s=c/a−b²/(4a²). For s>0 use atan(t/sqrt(s))/sqrt(s); for s<0 use log(abs((t−sqrt(−s))/(t+sqrt(−s))))/(2sqrt(−s)). For repeated powers use Hermite's recurrence on k with t/[2s(k−1)(t²+s)^(k−1)] plus (2k−3)/(2s(k−1)) times the previous integral. A symbolic s requires strict decided sign (or exact zero with a linear repeated factor). Explicit symbolic linear factors or a single exact symbolic quadratic can use the same formulas when the leading coefficient and discriminant branch are certified. Other unrepresented parameter factorizations decline. Use trusted sqrt/abs/atan/log identities and independent derivative verification with real sqrt² normalization. Pin 1/(x²+2x+5), 1/(x²−2), repeated quadratic, symbolic sign under each assumption, and unresolved sign.
- Principles 2, 3, 4, 6, 8. Follow earlier verified strategies, and roll back unaccepted candidate scope. Reuse one work meter or debit bounded apart reservations before delegation. Preserve actual resource failures and original restrictions throughout. Introduce private rational strategy and method 'rational', update docs, roadmap and pack check. Verify exact derivative, coverage, installed parity and full chapter commit.

**Review disposition (2026-11-30).** Architect E7.3 approved revision
`f76d51e30093` with folds for a shared structured decomposition, the nonmonic
quadratic scale, and trusted square-root identities after candidate domain
checks. An explicit pair of symbolic lines requires a proved nonzero
separation determinant. Only a required irreducible factor of degree greater
than two produces `rootsum`.

1. Polynomial division gives the polynomial part plus a proper fraction (E2.1).
2. Square-free factorization of the denominator, then Hermite reduction for the
   repeated factors, gives the rational part.
3. The square-free remainder is split by `apart` over the irreducible factors (E2.4):
   - linear factors give `log(abs(·))`;
   - irreducible quadratics give `log` plus `atan` after completing the square;
   - irreducible factors of degree > 2 give `unsupported`, reason `rootsum`.
- Symbolic-coefficient denominators are allowed only when they factor; otherwise
  the result is `unsupported`.
- Tests: `1/(x^2-1)`, `1/(x^2+1)`, `(x^3+1)/(x^2-x)`, `1/(x-1)^3`,
  `1/(x^2+2x+5)`, `1/(x^3+x+1)` (unsupported).

### E7.4 Integration by parts and trigonometric powers

- Principles 1, 3, 4, 5, 7. Recognize exact rational target polynomials times a trusted exp, sin or cos of an exact affine argument. Use bounded tabular parts through its last derivative, with the chain factor divided out and proved nonzero. For exp times a circular function of affine arguments solve the two-by-two cyclic integration relation; require a provably nonzero sum of squared slopes. Add the trusted log, atan and asin of the bare variable times rational polynomials. Integrate the polynomial once and apply parts. The log/atan residual goes through E7.3; the asin residual uses the exact recurrence for ƒₙ=xⁿ/sqrt(1−x²), I₀=asin(x), I₁=−sqrt(1−x²), Iₙ=((n−1)Iₙ₋₂−xⁿ⁻¹ sqrt(1−x²))/n for n≥2. Preserve the original open domain. Test x*exp(x), x²*sin(x), log(x), x*atan(x), x*asin(x), exp(x)*cos(x), affine scaling and a non-affine declined kernel.
- Principles 1, 4, 5, 7. For nonnegative integer sine and cosine powers of a common bare variable, an odd factor uses binomial substitution of the complementary trig function; all-even powers use bounded parts recurrence. Verify the reduction identities against the original derivative. For tan^n and sec^n use reductions tan^n ⇒ tan^(n−1)/(n−1)−Iₙ₋₂ and sec^n ⇒ sec^(n−2)tan/(n−1)+(n−2)/(n−1)Iₙ₋₂ for n≥2 with exact base cases. For sec use log(abs(sec+tan)) at n=1 under the inherited cosine mask and certified nonzero helper. Reject changed registry identity semantics, unsupported arity and mismatched arguments. Test sin³, cos⁴, sin² cos², tan², sec³ and sec⁴, with exact derivative proof and real evaluations away from poles.
- Principles 2, 3, 4, 6, 8. Implement private strategy packs after earlier proven outcomes. Reuse original-domain, assumptions and derivative machinery with transactional candidate attempts. Bound recursive depth, polynomial degree and power before expansion, charge repeated steps and report actual exhaustion. Extend existing method union, check install parity, packed cases and full chapter commit.

**Review disposition (2026-11-30).** Architect E7.4 approved revision
`81060314e33b` with folds for exact affine slopes, the open derivative chart
of arcsine, mixed and zero powers, and the secant logarithm argument. The
circular and parts recurrences use one work counter and a degree/power cap of
32. Failed candidates restore the original scope.

- Parts, with LIATE ordering and tabular repetition up to a budget:
  - a polynomial times `exp`, `sin` or `cos`;
  - `log`, `atan` or `asin` times a polynomial.
- Cyclic cases (`exp(x)*sin(x)`) are solved through the linear equation that the
  integral satisfies.
- A trig-power rule pack for `sin^m(x)*cos^n(x)`:
  - an odd power uses substitution;
  - even powers use reduction formulas;
  - `tan^n` and `sec^n` use reduction.
- Tests: `x*exp(x)`, `x^2*sin(x)`, `log(x)`, `x*atan(x)`, `exp(x)*cos(x)`,
  `sin(x)^3`, `cos(x)^4`, `tan(x)^2`.

### E7.5 Definite integrals by the fundamental theorem of calculus

#### E7.5a Proper definite integrals

- Principles 1, 3, 4, 5, 7. Introduce definiteIntegral with independent exact bound validation and orientation. Recognize rational finite bounds and certified constants, supporting pi, and order them by the exact endpoint comparator. Accept real symbolic bounds only when their ordering is proved by supplied assumptions and whole-real continuity and derivative scope are proved independently. Swapping bounds negates the exact answer. A certified equal finite pair gives zero on the empty span. Reserve improper and infinite intervals for E7.5b/c. Test 0..1, reversed, equal, a..b with unknown/known order, pi and complex/invalid bounds.
- Principles 1, 4, 5, 7. Prove the original integrand's real domain by E4 self-equality under the supplied assumptions and preserve its restrictions. Prove continuity of the original over the span and require an E7 antiderivative with `verification.status: proven`. Establish the candidate derivative and its conditions throughout the closed span using E4 exact sets; keep parameter guards and exclusions, and never treat an undecided guard as satisfied. Distinguish a nonempty missing interval from an isolated missing point or boundary. The former is outside-domain, the latter is reserved for ordinary improper processing. Unknown completeness returns typed unsupported. Test an interval outside log's domain, an isolated rational hole reserved for E7.5b, a table whose derivative proof is inconclusive, and a valid conditional affine primitive.
- Principles 1, 2, 3, 4, 6, 8. Under the certified proper FTC hypotheses use exact endpoint values of the primitive. Reuse E6 constant/finite side certificates with compatible scope where available (including cos(pi)=-1), or substitute the finite bound directly under the proven continuous scope. Retain exact AST if only representable symbolically. Return the expression method and proven verification; keep unsupported and exhausted work separate. Maintain one shared work counter for E4 endpoints/domain/guards, E7 verification and E6 proof projection. Own the new analysis installation and types, docs, package fixture and bundle budgets. Verify 1/3 for integral of x^2, 2 for sin on [0,pi], installed parity and low-budget retry, then full chapter gate.

**Review disposition (2026-11-30).** Architect E7.5a approved revision
`5561bc434410` with folds for independent bound validation, distinct source
and primitive domain certificates, and scoped endpoint evaluation. The proper
path requires the derivative scope on the closed interval, and leaves
exceptional endpoints for the improper chapters.

#### E7.5b Finite ordinary improper integrals

- Principles 1, 3, 4, 5, 7. Establish the exact original finite-span domain and on-domain continuity. A positive-width gap gives outside-domain. Enumerate every remaining missing point from the exact normalized domain plus any exceptional points required by a proposed primitive's definition and derivative conditions. Split at these points using exact endpoint ordering. A positive-width gap in the primitive's scope needs another verified primitive or remains unresolved. Preserve original-domain parameter conditions and exclusions. Use E4 and E6 evidence to establish complete breakpoints; unresolved periodic/uncertified breakpoints give unsupported. Test the isolated hole (x²−1)/(x−1), 1/x on an interval crossing zero, an endpoint log hole, and a positive-width source gap.
- Principles 1, 4, 5, 7. On every open piece require an independently verified primitive and proof its derivative conditions cover the piece. Collect piece scopes transactionally, projecting parameter-only conditions to the result. Add a finite real side rule for 1/sqrt(abs(x)) (and the signed one-sided reciprocal square roots): strict piece sign fixes the trusted abs branch; the piece primitive ±2sqrt(±x) differentiates back under that sign. Prove the original specialization before using E3 equality. Keep the source hole and never assume a target sign outside its piece. Check ∫₋₁¹1/sqrt(abs x)=4, ∫₀¹1/sqrt(x)=2, and identical finite bounds.
- Principles 1, 2, 4, 5, 7, 8. Use E6 inward one-sided limits of the verified primitive at every exceptional end, with one shared work counter. For two improper ends choose an interior anchor or use its proved existence and symbolic cancellation within the same piece after proving both limits individually. Sum exact differences only when every end converges. Prove ordinary divergence when a verified piece has an infinite or oscillatory endpoint; preserve sign only when the aggregate divergent contributions have one decided sign and all other ends are decided. Opposite infinities never cancel. Decline unsupported end limits and preserve exhaustion. Test one-end divergence and sign, opposite infinities of 1/x, reversal, convergent cancellation, and exact branch verification.
- Principles 2, 3, 4, 6, 8. Keep earlier proper proofs and use additional machinery only for their declined finite spans. Add divergent result variant and stable reasons, docs, pack and focused worked cases. Include a helper for later unbounded tails that keeps endpoint proofs independent. Run full verification before chapter commit.

**Review disposition (2026-11-30).** Architect E7.5b approved revision
`72971f222db6` with folds for exact cut coverage, piece-local square-root
signs, and independent inward limits at every end. The piece proof checks an
interior rational anchor, then cancels its primitive value symbolically.
Unresolved contributions suppress the sign of a proved divergence.

#### E7.5c Infinite intervals

- Principles 1, 3, 4, 5, 7. Reuse the ordinary improper engine on exactly ordered extended bounds. The original domain must cover each open piece up to the infinite end, including all required finite cuts; exterior positive-width gaps remain outside-domain. Choose a rational anchor in unbounded pieces by shifting a certified finite endpoint inward or using zero for the whole line. Apply E6 inward signed tail limits independently; preserve proof of finite earnings, infinity or oscillation and the distinction between mixed-sign and signed divergence. Test ∫₀∞ exp(−x)=1, ∫₁∞1/x divergent, ∫₀∞sin(x) oscillatory, reversed infinity, half-line domain gap, and ∫₋∞∞1/(1+x²)=π.
- Principles 1, 4, 5, 7, 8. For trusted exp(k*x) with exact affine coefficient k possibly parameter-dependent and a real finite endpoint, certify the decay/growth branch through exact sign facts. On the right tail define decay d=−k, on the left d=k. Under d>0, the original-domain primitive exp(k*x)/k has a proved derivative and zero tail, and the finite-end subtraction gives exp(k*bound)/d. If sign is undecided, report this conditional result with positive(d) in both modes; all mode also records excluded nonpositive(d). Under supplied d≤0, cover d=0 with the constant-one primitive x and d<0 with the verified nonzero exponential primitive; both establish positively divergent ordinary integrals before orientation reversal. No approximated classification. Pin exp(−a*x) from 0 to ∞ with generic, all, a>0, a=0, a<0 and a≤0; pin untrusted exp and unrelated parameterized functions unsupported. Keep the introduced sign explicit in result scope.
- Principles 2, 3, 4, 6, 8. Share endpoint/domain, E3 and E6 counters; require real trusted scope and no leaked trial assumptions. Keep unsupported when applicable evidence is unresolved and typed limits intact. Update docs, pack and roadmap, run focused regression and full gate before commit.

**Review disposition (2026-11-30).** Architect E7.5c approved revision
`dd4ffccdc600` with folds for signed inward directions, exact original
exponential matching and exhaustive nondecay branches. The conditional
decay sign stays visible in both modes. The template rejects a source
whose apparent affine argument would discard a domain mask.

#### E7.5d Finite half-angle branches

The binding E7.5 decision cites 1/(2+cos x) as a primitive-jump example. The ordinary E4 finite cut engine does not represent all tan(x/2) cuts, so this focused certified strategy covers that requirement before E7 close.
- Principles 1, 3, 4, 5, 7. Recognize a rational constant numerator over a+b*cos(x) with exact rational a>|b| and trusted original sin/cos/tan/atan/sqrt data. Positive a−|b| certifies the original real domain and continuity independently of the primitive. On each exact interval between consecutive odd multiples of π, use t=tan(x/2), its exact derivative (1+t²)/2 and cos(x)=(1−t²)/(1+t²). Use E3 and the equality normalizer to independently verify the transformed primitive 2/sqrt(a²−b²)·atan((a−b)t/sqrt(a²−b²)) against the transformed integrand; multiply by the original rational numerator. Its certified one-sided principal endpoints give ±π/sqrt(a²−b²). Decline untrusted semantics or undecided parameter/domain branches. Test 1/(2+cos x), a stricter invalid denominator 1/(1+cos x), and a changed function registry.
- Principles 1, 3, 4, 5, 8. Support rational and exact rational multiples of trusted π on this strategy. Compute branch indices for F on the inward sides exactly. For rational multiples use exact rational floor and cut detection. For rational bounds bracket (x/π+1)/2 using certified rational π enclosures and refine with the shared meter until their floors agree. Every strictly interior cut contributes the signed primitive jump 2π/sqrt(a²−b²); exact counting covers all cuts without allocating them. At a cut use the appropriate inward bound of the primitive. Ordinary sums represent independent piece convergence and never use a principal value. Pin [-π,π], [0,2π], a rational interval across π, reversed bounds, exact equality and multiple periods.
- Principles 2, 4, 6, 8. Dispatch the narrow strategy before general bound parsing when it recognizes both representations, with transactional failure and shared work. No new public types or endpoint serialization. Update E7 document, API exception for π multiples, packaged example and targeted exact regressions, then full gated commit.

**Review disposition (2026-11-30).** Architect E7.5d approved revision
`dcfccb6163aa` with folds for original masks, principal inward atan values,
exact signed cut counts and bounded rational comparison. The jump sum
telescopes the independently convergent chart integrals.

#### Overall FTC and improper requirements

1. Order the bounds and determine the original domain. Split at every exceptional
   point required by decision 1, including where the candidate antiderivative's
   derivative is unestablished. Incomplete coverage cannot yield an exact value.
2. Establish piecewise continuity of the integrand and a proven derivative identity on each open piece. Take independent
   one-sided limits of the primitive at each improper bound. Use an ordinary
   interior anchor if both ends of a piece are improper. Sum the pieces only
   after establishing convergence separately.
3. Return proven divergence with its reason, or keep an undecided piece
   unresolved. With `numericFallback` enabled, use E7.6 only when its domain
   and convergence prerequisites hold.

- Comparison with quadrature on eligible examples is a falsification check for
  tests and optional diagnostics.

- Tests:
  - `∫₀¹ x^2 = 1/3`;
  - `∫₀^π sin = 2`;
  - `∫₀^∞ exp(-x) = 1`;
  - `∫₁^∞ 1/x` is divergent;
  - `∫₋₁¹ 1/x` diverges with opposite one-sided infinities and no global sign;
  - `∫₋₁¹ 1/sqrt(abs(x)) = 4` by independent convergent pieces.

### E7.6 Adaptive quadrature

- Principles 1, 4, 5, 7. Validate exact bounds, order and original real domain using the definite context and shared set meter. Prove the integrand continuous over each original open piece and enumerate every exact finite cut; an actual missing interval, unknown domain or unrepresented cut yields typed unsupported. Finite proper inputs can be estimated without a symbolic primitive. For every improper span (endpoint hole, certified isolated cut or unbounded end) first require the ordinary integral engine to establish convergence on all independent pieces with no unresolved parameter condition. An analytic divergence is preserved by definiteIntegral, while direct quadrature reports unsupported. Never skip a failed evaluation. Pin exp(-x²) on [0,1] via fallback, exp(-x) on [0,∞), 1/sqrt(abs(x)) across zero, 1/x across zero, and an unknown improper tail.
- Principles 2, 3, 5, 6, 8. Use binary64 G7–K15 nodes and weights with QUADPACK-style scaled |K15−G7| plus a roundoff floor. Bisect the panel of largest estimated error in deterministic order, keeping a full-span partition. Transform [a,∞), (−∞,b] and (−∞,∞) by the specified rational maps and their Jacobians. A pure allowlisted real evaluator reuses standard numeric identities and does not call configured arbitrary functions; narrow unsupported functions/bindings or nonfinite sample/estimate gives unsupported. Report method, value, error estimate labelled heuristic, requested absolute/relative tolerance, evaluation count and convergence. Use functionEvaluations and intervalSubdivisions budget keys; a full covering estimate at exhaustion gives converged:false, otherwise a typed limit. Reject distinct exact endpoints collapsing to one binary64 value. Test three transforms, smooth and oscillatory known cases, hard evaluation and subdivision budgets, failed sample, reversed interval and finite-bound precision.
- Principles 1, 3, 4, 6, 7, 8. Route definiteIntegral to quadrature only when numericFallback explicitly enabled and the exact result is unsupported; preserve established exact or divergent results and true symbolic exhaustion. Share the symbolic budget and avoid fallback recursion by invoking the ordinary proof with numeric fallback disabled. Direct quadrature and fallback use the same admissible-piece and evaluator code and the same approximate result type. No new runtime dependencies. Own analysis/full install, result/types/inventory, docs/algorithm sources, packed verification and full chapter gate. Optional tanh-sinh remains deferred.

**Review disposition (2026-11-30).** Architect E7.6 approved revision
`6d4478378409` with folds for unconditional preflight, exact cut ordering,
binary64 sample checks and atomic bisection. Numerical estimates use one
frozen heuristic result shape. Improper convergence is certified before
sampling and all panels retain complete coverage.

- Gauss–Kronrod G7–K15 with adaptive bisection, budgeted by function evaluations
  and subdivisions (the existing numeric limits).
- Use the appropriate one-sided or two-sided infinite-interval transformation
  in decision 5 and include its Jacobian.
- Establish that the integrand is defined on each open piece. For an improper
  piece require justified convergence before estimating it. An unclassified
  singularity or an unresolved tail gives `unsupported`. Skipping a failed
  evaluation or summing only the successful pieces cannot establish an estimate
  for the full integral.
- Return the estimated total with `converged: true` only when the heuristic
  error criterion is met. When a work budget is exhausted, an estimate covering
  every piece may be reported with `converged: false` and its error estimate;
  with no such estimate return `limit`.

- Tests: known integrals to tolerance, an oscillatory integrand within budget, and
  `1/sqrt(x)` on [0, 1].

## Verification and release

- Every chapter passed the full gate. The 0.14.0 packed install was checked with MathJS 15.3.0 on Node.js 22 and 26.
- Epic close:
  - CHANGELOG `0.14.0`;
  - `docs/api.md` "Calculus: integration";
  - `docs/algorithms.md` (heuristic order, Hermite reduction, verification by
    differentiation, G7–K15);
  - `docs/algorithm-sources.md`;
  - conformance fixtures;
  - bundle budgets.

## Risks

- **Verification weakness.** The equivalence engine treats `log` and `abs` as atoms,
  so differentiating a result back to the integrand may not be proven. Tidy with
  `refine` under the conditions first; otherwise report `inconclusive`, never
  `proven`.
- **Heuristic order changes results.** It is fixed, deterministic and documented;
  method identifiers are reported.
- **Conditions in definite integrals** (parameter-dependent convergence, such as
  `∫₀^∞ exp(-a x)` needing `a > 0`). Report them as conditions or `assumed` through
  the generic and all presentation.

## Review decisions (binding)

1. **Fundamental theorem of calculus (E7.5) by one-sided limits at exceptional
   points.**
   - Only `proven` antiderivatives produce exact values. An `inconclusive` one gives
     `unsupported` or the requested numeric fallback when E7.6 applies.
   - **Procedure:**
     1. Find the exceptional points: points inside (a, b) where F's
        proven-derivative conditions fail, plus the integrand's singular points
        (E4, E6). The set must be proven complete and finite; otherwise
        return `unsupported` or the operation limit that stopped the proof.
     2. Split [a, b] at those points.
     3. For each piece use E6 to test each improper end independently, with an
        interior anchor when needed. Add endpoint differences only for convergent
        pieces. Divergent limits at different endpoints never cancel.

     This handles jumps in F (the half-angle antiderivative of `1/(2+cos x)`),
     integrable endpoint singularities (`∫₀¹ 1/sqrt(x) = 2`), convergent interior
     singularities, and infinite bounds.
   - **Outcomes:**
     - an infinite one-sided piece gives `divergent` (`∫₋₁¹ 1/x` is `divergent`; no
       principal value);
     - an integrand undefined on a subinterval gives `unsupported`, reason
       `outside-domain`;
     - symbolic bounds must be ordered by the comparator or assumptions (with
       `∫ₐᵇ = −∫ᵇₐ`); otherwise `unsupported`.
2. **Verification normal form.** The derivative of F is compared with the integrand
   after trusted axioms that hold wherever they are defined:
   - Pythagorean reduction for a shared argument;
   - `exp(u)·exp(v) → exp(u+v)` and `exp(u)^n → exp(n*u)`;
   - `abs(u)^2 → u^2` (real domain);
   - `refine` under the result's conditions.

   The status is the existing `VerificationResult`. Sampling may only demote a
   result to `inconclusive` or reject it; it never proves.
3. **Conditions:**
   - **`x^n`, symbolic or non-integer `n`:**
     - `x > 0`, which is a sign condition, kept in both modes;
     - `nonzero(n+1)` is generic (`assumed`, or an excluded case in `'all'` mode),
       with the specialized integrand `x^(-1)` recorded on that case;
     - negative integers need `x ≠ 0`;
     - the literal −1 gives `log(abs(x))` with `nonzero(x)`.
   - **Linear arguments:** `nonzero(a)` gets the generic treatment.
   - **Quadratic factors in E7.3:**
     - a negative discriminant gives an `atan` form;
     - a positive discriminant gives a log-only form;
     - a symbolic discriminant sign is a non-generic split, so `unsupported` without
       deciding assumptions.
   - **Constant of integration:** it may differ on each connected component of the
     conditions. Documented.
4. **`divergent`:**
   - It must be proven: a proven antiderivative on the piece, a decided E6
     one-sided outcome, and an integrand defined near the point.
   - `reason` is `'infinite' | 'oscillation'` (`∫₀^∞ sin` is oscillation), and
     `sign` is present only with a proved global sign. Opposite one-sided
     infinities establish divergence of the ordinary integral without a sign.
   - An undecided limit gives `unsupported`. Quadrature never establishes
     divergence.
   - **Parameter-dependent convergence:** `∫₀^∞ exp(-a x)` gives `1/a` with
     `positive(a)`, in both modes. Keep this sign condition visible; `'all'` also discloses
     the excluded range a ≤ 0. If a ≤ 0 is given, prove divergence on that branch.
5. **Quadrature:**
   - The error estimate (`|K15 − G7|` with QUADPACK scaling) is labelled heuristic,
     and the result reports the requested tolerance.
   - Non-convergence gives `converged: false`.
   - **Infinite intervals:**
     - [a, ∞): `x = a + t/(1−t)`;
     - (−∞, b]: the mirror;
     - (−∞, ∞): `t/(1−t²)`.
   - The symbolic definite-integral path can prove divergence before calling
     quadrature. Direct quadrature gives `unsupported` for a non-integrable
     or unresolved singularity. It estimates only admissible pieces.
   - Tanh-sinh is the optional endpoint method.
   - Quadrature runs in binary64.
6. **Shapes:**
   - `AntiderivativeResult` is an `ExpressionResult` plus `method` (a typed union)
     and `verification: VerificationResult`.
   - The exact `DefiniteIntegralResult` is `kind: 'expression'`, with the same
     extras and a proven verification.
   - One `NumericIntegral` shape (value, error estimate, tolerance, converged,
     evaluations) is used for both `approximate` and `QuadratureResult`.
   - `divergent` carries `conditions` and `assumed?`.
   - The `unsupported` reasons are `rootsum`, `continuity-unproven`,
     `outside-domain`, `no-method` and `verification-failed`.
7. **The comparison against quadrature** is a test oracle, optionally run under
   `diagnostics`. It is not a runtime gate.
