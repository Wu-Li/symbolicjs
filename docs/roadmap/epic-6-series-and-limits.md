# Epic 6: series and limits

**Survey rows:** "Taylor and asymptotic expansions" (1 → 4) and "Limits,
continuity and singularities of real functions" (1 → 4).
**Review:** architect review 1 adopted. Binding decisions are recorded with their owning chapters.
**Release:** 0.13.0 prepared on `roadmap`. All E6 chapters are complete. **Depends on:**
- E2: polynomial arithmetic and rational functions;
- E3: derivatives, used to cross-check;
- E4: domains and `RealSet`.

## Goal

1. Truncated Taylor, Laurent and Puiseux expansions with exact coefficients.
2. Two-sided and one-sided limits, including limits at ±∞, with typed outcomes.
3. Classification of singular points in one variable.

## Non-goals

- Gruntz's algorithm.
- Asymptotic series in `log` scales (`x^a * log(x)^b` beyond the leading term).
- Limits in several variables.
- Complex limits and residues.
- Convergence of infinite series.

## Public API (fixed in this plan)

New members of `symbolicjs/analysis`. `series`, `limit` and `singularities` are
free in MathJS 15.2.

| Name | Returns |
|---|---|
| `series(expression, variable, point, order, options?)` | `SeriesResult` |
| `limit(expression, variable, point, options?)` | `LimitValueResult`; `options.direction` is `'two-sided'` (default), `'left'` or `'right'`; `point` may be a node, a number, `Infinity` or `-Infinity` |
| `singularities(expression, variable, options?)` | `SingularitiesResult` |

The success case of `SeriesResult` extends `ExpressionResult`. Its `value` is
the truncated sum. The `series` field records variable, point, direction,
ramification, terms and absolute remainder order. The remainder guarantee
applies in the local coordinate for the requested side (including at infinity).
For a log term, claim `O(t^order)` only if omitted terms satisfy that bound.

`LimitValueResult` distinguishes a finite `value`, a signed `infinite` limit,
`does-not-exist` with its proof reason, `unsupported` when undecided, and a work
`limit`. Echo the direction and applicable conditions in the result.
`SingularitiesResult` carries classified points or families, supports `partial`
for incomplete coverage, and preserves `unsupported` and `limit`. See the outcome and classification rules below.

**Shapes:**
- `SeriesResult` is an `ExpressionResult` (`value` is the truncated sum) plus a
  `series` field: variable, point (±∞ allowed), direction, ramification, terms,
  and an absolute `order`, with the stated remainder bound in the local coordinate.
- Every `LimitValueResult` kind carries `conditions`, `assumed?` and `excluded?`,
  echoes the direction, and uses a typed reason union.
- Singularities use `classification`, with the classes `removable`, `pole`
  (with the pole-order proof in E6.5), `jump`, `essential`,
  `infinite-discontinuity`, `boundary` and `unclassified`.
- Periodic pole families are integer-parameter families, or the result is
  `partial`.
- An on-domain continuity guarantee rules out interior discontinuities.
  A piecewise or unknown facet needs evidence covering its interior
  breakpoints, or the answer is incomplete or `unsupported`.

## Chapters

### E6.1 Truncated power series arithmetic

Implement the internal formal series kernel in src/calculus/series.ts. E6.2–E6.4 will use it for expansions and limits. No new public operation or install group in this chapter. The original domain remains with the expression caller, including for a formal power of zero.

- Principles 1, 2, 4, 5, 8. Model finite known terms c*t^(tick/q)*log(t)^m below an exclusive exponent cutoff, with positive integer q and integer ticks and log powers. Store the lowest possible exponent for conservative precision, and require the largest log power at that exponent to have a proven nonzero coefficient before declaring a leading term. Sort by exponent then log power, coalesce equal monomials and drop coefficients only when zero is proven. Distinguish a formal precision cutoff from an analytic Big-O guarantee, which later expression facets must independently establish, especially when logs occur at the cutoff. Use exact rational coefficients and a typed coefficient operations contract for later E2-normalized symbolic coefficients. An undecided leading coefficient must produce a typed undecided outcome for division, valuation and roots. Align ramification by checked lcm and cap exponent, term and ramification work before allocating. Freeze snapshots and preserve input rows.
- Principles 1, 3, 5, 8. Addition retains the smaller cutoff. Multiplication retains the smaller of A.order+B.minExponent and B.order+A.minExponent, treating an empty truncated operand's first possible exponent as its cutoff. Use a shared meter and preserve all known terms below that cutoff. Log powers add under multiplication and independent log monomials stay separate. For reciprocal/division in the log-free case, if f=t^v*(a+...), a proven nonzero, invert the shifted unit by the exact coefficient recurrence, and report precision f.order−2v. If no known term survives, or the proposed lead is undecided, decline. Work the identity (1/(1-t))*(1-t)=1 through order 6 and test reciprocal of a shifted Laurent unit, truncated zero and unequal precision.
- Principles 1, 4, 5, 8. Integer powers use bounded repeated multiplication and reciprocal for negative powers. Require explicit log-free integer-power outer history, including its unknown tail. Compose that series when the inner constant is proven zero and its first possible exponent is positive. Propagate both outer and inner precision, including when the known inner terms are zero. The cutoff is the minimum of the outer tail times the inner lower bound and the inner cutoff plus (k−1) times that lower bound for every positive retained outer degree k. Check exp composed with log(1+t) using independently supplied exact coefficient fixtures through order 6, and pin nonzero/unknown inner constants.
- Principles 1, 4, 5, 7, 8. Rational powers normalize to t^v times a unit and apply the binomial coefficients to its zero-constant remainder. Reduce m/n before selecting the real branch. The result has leading exponent v*m/n and cutoff v*m/n + (f.order−v). The coefficient context must certify the exact leading power, with rational arithmetic returning unsupported for nonrational results, and guard even/negative roots against undecided signs. Accept positive real log-free units and exact odd-root negative leading values under an explicit real root policy. Decline other branches or log-bearing roots. Check sqrt(t+t²) and an odd-root negative rational leading term, an even-root decline, negative valuations and an explicitly truncated operand. Later registry owners establish original function-domain hypotheses.
- Principles 2, 3, 6, 7 and 8. Use deterministic limits and distinguish unknown leading data and unsupported input forms from exhausted work. Test rational coefficient identities, representation-preserving re-ramification, ordered/log basis, partial precision and budget retry. Add the internal module and architecture map only. Run targeted exact series, rational arithmetic and isolation regressions, build and full verification before the chapter commit. No public documentation or bundle entry changes for E6.1.

**Decided leading coefficients.** Walk the coefficients in order:
- proven zero: skip;
- proven nonzero: leading;
- undecided: `unsupported`.
- A generic parameter coefficient may be assumed nonzero (`assumed` in generic
  mode; an excluded case in `'all'` mode).
- The sign needed for infinite limits must be decided by sign facts or
  assumptions.
- The certified comparator proves transcendental coefficients nonzero, never
  zero.

**Series representation:**
- Terms are `c · t^e · log(t)^m` with ramification `q`. Exponents lie in
  `(1/q)ℤ`, and operations take the lcm.
- `c` is free of logs, and terms are ordered by (e, m).
- For a decided nonzero c and integer m, a leading term as t → 0+ tends to
  zero if e > 0, or if e = 0 and m < 0. For e = m = 0 it tends to c. If
  e < 0, or e = 0 and m > 0, the infinite sign is sign(c)·(−1)^m.
- Coefficients are normalized with E2's rational functions.
- A leading `c t^k` with `c < 0` under an even root means that side is outside the
  domain.

**Review record.** On 2026-11-30 the Codex project Architect reviewed
`c3c70665dd49` and approved implementation with the specified folds.
Possible exponents drive precision and certified leading terms drive
inversion and roots. The caller retains its analytic and domain evidence.
Re-ramification preserves integer-power history, and the shared work
counter charges dense and sparse arithmetic.

### E6.2 Registry series facets and regular Taylor expansions

Add series(expression, variable, point, order, options?) to symbolicjs/analysis and the full install. Use the E6.1 formal arithmetic internally and certify an analytic local remainder at supported regular points. This stage is finite real Taylor work, including one-sided abs branches. Laurent/Puiseux, infinity and log-scale output follow in E6.3/E6.4.

- Principles 1, 2, 3, 4, 5, 8. Validate a finite target-free point, free target, positive integer exclusive order and real domain/direction options. Use the caller's AST and a local coordinate t=x−a, or t=a−x for left; two-sided regular uses signed t, one-sided coordinates approach 0+. Expand each original subexpression before combining it, and record every original local-domain guard, including denominators even when multiplied by zero or raised to zero. Point/coefficients use exact finite MathJS values and target-free real symbols, with standard named constants anchored to configured semantics. Certify the point itself before substitution and reject any closed undecided guard. The checked regular analytic rules prove O(t^order) independently of kernel precision. Decline original holes at the expansion point in this chapter; E6.3 handles punctured neighborhoods. Test renamed inputs, parsed/constructed/revived ASTs, both sides, and a cancelled denominator.
- Principles 1, 4, 5, 7, 8. Add immutable series facet descriptors to FunctionSemantics and default registry entries. Their data identifies the certified analytic model and accepted arity, without importing Taylor implementation code into core or calculus. The analysis expansion owner matches default semantics and prototype arity, and refuses unsupported or changed meaning without a certificate. Check introduced helper meanings as well as the source function. Its original-domain guard and series model agree. Use h=u−u(a) as the strictly positive-order formal inner, and compose exact Taylor data for exp(c+h), sin/cos addition, sinh/cosh addition, and log(c+h) under c>0. tan/tanh use sine/cosine or hyperbolic quotient with proven nonzero unit. sqrt/nthRoot use real powers at positive c. atan and asin use the Taylor series obtained by integrating reciprocal or inverse-square-root derivative at the outer local variable; asin requires -1<c<1. abs away from zero uses sign, and at zero uses the certified leading sign and appropriate side/parity. No analytic claim for unknown calls or unresolved local conditions. Pin registry override, log boundary, sqrt side at zero, trig at pi/4, and expected coefficients for all model groups.
- Principles 1, 4, 5, 7. Coefficient operations first use exact rational arithmetic and otherwise build and normalize MathNodes with existing exact E2 rational/integer or E1 symbolic evidence. Simplify only under the certified local domain. The exact coefficient zero decision distinguishes unknown. If an unknown parameter guard suffices for a regular expansion, keep it as an explicit condition or apply the existing generic nonzero disclosure rule with a separate exact rational numerator witness on a certified unrestricted parameter locus, including excluded cases in all mode. Unproved coefficients never justify a specific leading valuation or denominator. Carry positive and negative requirements explicitly. For example exp(a*x) at 0 has coefficients 1,a,a²/2, and 1/(a+x) is regular under a≠0 with the original guard retained. An unavailable regularity proof returns typed unsupported, work exhaustion a typed limit.
- Principles 2, 3, 4, 6, 7, 8. Share deterministic work through recursion, coefficient normalization and emission. Return a frozen SeriesResult expression value and metadata {variable, point, direction, ramification, terms with exact rational exponent and integer logPower, order}. Use the original local-coordinate expression when rebuilding. Cross-check independent regular coefficients by E3 differentiation and exact rational fixtures. Verify input remains intact, representation and option parity, retry after budget exhaustion, full and standalone analysis installs, package exports and bundle independence for derivative-only consumers. Update docs, manifests, fixtures and pack probes, run focused regressions and full gate before the chapter commit.

**Review record.** On 2026-11-30 the Codex project Architect reviewed
`34f28223fd84` and approved implementation with the specified folds.
The point and operands are certified before cancellation. The registry
checks introduced functions, tangent uses exact angle evidence, and
coefficient conditions participate in later judgments. A successful result
has a formal cutoff at least as high as the claimed analytic remainder.

### E6.3 Laurent, Puiseux and logarithmic local expansions

Extend the existing series operation after the regular Taylor path declines for local regularity. Keep finite real centers and the same result union. Use strictly positive t approaching zero on each requested side and preserve original source/mask evidence. No infinity or general log-scale inversion in this chapter.

- Principles 1, 3, 4, 5, 8. Reuse the Taylor traversal and validated point, with a punctured-neighborhood mode plus one shared work counter across fresh probes. The point is certified in regular mode before a punctured expression is expanded. When division or a negative integer power has zero center, use the first certified nonzero coefficient of the entire denominator germ. Record unproved parameter-dependent leading guards only when they suffice and disclose them. An unavailable lead requires more input precision or a typed decline, never a fabricated zero. Raise the internal order within the existing bound if cancellation or negative valuation reduces available output precision. Pin 1/sin(x), cot(x) through trusted cos/sin models, 1/x^2, a cancelled original hole, and a zero denominator germ. Keep domain guards when a surrounding term cancels or raises the quotient to zero.
- Principles 1, 4, 5, 7. For a log-free real radicand with certified leading c*t^v, factor its unit using E6.1. Require c>0 for sqrt and principal fractional powers; an odd nthRoot may also use a certified negative leading coefficient with its trusted real branch, preserving the certified sign for the selected t>0. Even-root negative leads leave the requested side unsupported. Fractional-root coefficient kernels use exact rational powers or symbolic certified roots, not rounded values. Compose finite log-free Puiseux inner germs only when their actual center and domain guard are proved. Do not apply a finite-center analytic model to a Laurent germ diverging at its center. Test sqrt(x+x²) at 0+, the opposite side decline, an odd root branch, and an exp of a divergent Laurent argument.
- Principles 1, 4, 5, 8. For log of a log-free germ c*t^v*U(t) with c>0 and U(0)=1, emit exact log(c)+v*log(t)+log(U(t)). Represent log(t) explicitly in the result as exponent 0 and logPower 1. Only allow finite products or nonnegative integer powers of logarithmic terms with log-free reciprocals and analytic coefficients. Their omitted terms have bounded log degree. The accepted tree certifies either a convergent Laurent/Puiseux germ in a common fractional coordinate, or a finite sum of such coefficient germs multiplied by nonnegative log powers. Require formal cutoff strictly above requested order whenever a log-power remainder could be present, and emit known terms at the cutoff with positive log power in addition to all terms below it. Then omitted t^(N+epsilon)*log^m(t) is O(t^N). Without this proof, decline or increase precision within the shared budget. Test log(x), log(x+x²), x^N*log(x) at the cutoff, and a denominator requiring log-scale inversion that declines.
- Principles 1, 3, 4, 5, 7, 8. For a two-sided singular call certify both original side germs. Convert negative-side integer powers by (-1)^k into the signed coordinate and require exact coefficient and guard agreement, including negative exponents. If either side is unavailable, or Puiseux/log terms require a branch convention outside signed integer representation, return unsupported. Do not silently switch to a relative one-sided expansion. Return exact reduced exponent pairs, ramification and directional coordinate. Cross-check Laurent, Puiseux and log forms independently against coefficients and derivative identities where available. Test work retry, group parity, source immutability and exact rendering. Update docs, fixtures, registry/architecture inventories, package and bundle checks, and run the full gated chapter commit.

**Review record.** On 2026-11-30 the Codex project Architect reviewed
`9fe683a3b98c` and approved implementation after the specified folds.
Each probe retains source-domain evidence in a fresh context. Kernel precision
propagates separately from the analytic certificate, and positive logarithmic
terms at the cutoff remain visible. Signed two-sided output requires both
sides to certify matching integer-power coefficients and conditions.

### E6.4a One-sided, domain-relative and rational end limits

Add limit(expression, variable, point, options?) to symbolicjs/analysis and full install. Standard expression and finite point inputs match series, plus ±Infinity. Keep the required LimitValueResult distinct from SolveResult and ExpressionResult, with direction and conditions on each kind, and distinct unsupported, does-not-exist and exhaustion reasons. Extended composition and growth/oscillation follow in later chapters.

- Principles 1, 3, 4, 5, 7. For a finite rational or recognized certified constant boundary, use E4's exact original-domain machinery (certified expression self-equality and guarded RealSet) and exact endpoint comparisons. A side accumulates only if a nondegenerate component reaches the point from that side. An isolated point is insufficient. Absence is decisive only from a certified complete original domain under reported conditions. A successful analytic or punctured side expansion itself certifies local accumulation even when the global domain is unavailable. Reject an unproved point domain and unknown accessibility if no local certificate resolves it. On a certified accumulating side with a point in the original domain and relative continuity proven at the actual arity by the existing domain/continuity owner, direct substitution gives a value without MathJS sample evaluation. Test sqrt(x) at 0, log(x) at 0, asin boundaries, an isolated domain point and an unsupported function.
- Principles 1, 4, 5, 7, 8. Use the requested finite side's positive-coordinate E6.3 certificate when substitution is unavailable or when it simplifies the value. Determine the dominant term by smallest exponent and largest log power, skipping only proven zero coefficients. A certified positive exponent vanishes, even with finite log powers. At exponent and log power zero return the finite coefficient even if its zero status is unknown. For divergent terms, require exact nonzero and sign evidence, using recorded conditions and assumptions before returning signed infinity (multiply by (-1)^logPower). A successful empty series with positive analytic remainder gives zero. Unproved divergent signs give typed unsupported. Test sin(x)/x, the cancelled ratio at 1, abs(x)/x, log(x) and +/-1/x including signed one-sided limits.
- Principles 1, 3, 4, 5, 7. Combine two-sided limits relative to the actual domain. With one inaccessible side, use the other only when it is certified. With both accessible, require exactly equal known limits or exactly prove a mismatch. Compare rational values and symbolic equivalence under shared strict assumptions, with no tolerance decision. One unknown side or incompatible scopes keep two-sided unresolved. Keep effective conditions, assumptions and exclusions attached to the evidence. Check sqrt(x) at 0 as relative zero, both absent for sqrt(-x²), and the discontinuous sign ratio.
- Principles 1, 4, 5, 8. At ±Infinity, certify a rational function with exact numeric rational coefficients by exact field reading, preservation of every original divisor polynomial and degree comparison. Each nonzero original univariate divisor has only finitely many zeros, so the appropriate tail accumulates. An identically zero original divisor has no domain. Finite degree difference below zero gives zero, equal degrees gives the exact coefficient ratio, positive difference gives signed infinity with odd parity at -∞. The direction toward +∞ is left and toward -∞ is right, with the default using the existing tail. The opposite direction has no accessible side. Test the 3x² ratio, signs of odd powers, removable original finite holes and an always-undefined divisor. Other infinite-domain forms may decline until E6.4b/c.
- Principles 2, 4, 6, 7, 8. Share one CountingWork and its PolynomialWork adapter across E4 domain and endpoint checks and all series probes. Distinguish ordering that remains undecided from actual exhausted work. Preserve local original guards/assumptions in every result kind; conservatively decline combinations with incompatible guard coverage. Include exact typed reasons, docs, architecture/public manifests, installation and packed consumer checks, and deterministic budget/retry and representation tests. Run targeted domain, series, endpoint and analysis tests plus the full gated chapter commit.

**Review record.** On 2026-11-30 the Codex project Architect reviewed
`775223b0dc78` and approved implementation after the specified folds.
Substitution uses certified membership, accumulation and continuity.
Exact agreement or disagreement controls the two-sided result.
The dominant logarithm power is the largest at its exponent, and original
divisor guards determine rational tail accessibility.

### E6.4b Composition and extended-real arithmetic

Extend the reviewed limit operation on one side at a time, preserving exact E6.4a outcomes, their scopes and actual-domain semantics. Run this layer only when the base strategy is undecided. Keep growth dominance and oscillation for E6.4c.

- Principles 1, 3, 4, 5, 8. At ±∞ a positive local coordinate t maps to x=±1/t. Substitute the original expression exactly and run E6.3 on t→0+ under the same work counter. A source-series certificate proves the original tail, including operand domain masks. If it declines, compose supported subterms recursively under the same bounded meter. No value is inferred from a sampled trend. Pin sin(1/x) at +∞, log(1/x) at +∞, and arithmetic preserving an undefined original operand.
- Principles 1, 4, 5, 7, 8. Implement determined extended-real addition, subtraction, multiplication and division on certified original one-side germs/tails. Finite values use exact coefficient AST arithmetic. Equal-sign infinite sums and products with a proven nonzero finite sign are determined. A finite numerator over a signed infinite denominator gives zero on its common original domain. Zero times infinity, opposite infinities, infinity quotients and zero denominators are indeterminate and require independent local-series or later growth evidence. A zero exponent does not bypass certification of its original base. An inaccessible required operand proves common-side absence under its scope, while an unsupported child leaves a result unresolved. Conditional sibling scopes are conjoined with exact conflict checks, preserving conditions, assumptions and exclusions. Check +∞+finite, -∞ times a strictly negative constant, finite/infinite, opposite infinities and unresolved sign.
- Principles 1, 4, 5, 7. Compose when the certified inner germ approaches a finite point in an outer real continuity neighborhood and the original side is certified. Reuse the trusted regular Taylor model's scalar domain certificate and checked constant value for the outer function, or use explicit already-certified relative continuity from the base path. If the argument tends to infinity, use a range endpoint only when trusted default registry facts certify strict monotonicity, continuity and an interval domain accessible toward that end. Support exp at both infinities, atan at ±∞ with trusted pi, log and sqrt at +∞ and absence at -∞, and abs via its certified magnitude identity. Unknown, nonmonotone or changed registry meanings need their own proof or decline. Use the trusted unary log(exp(g)) identity only after proving the original real germ of g. Pin exp(-∞), atan(∞), log(exp(x)) at both ends, log(-x) at +∞ and sin(x) at +∞ unresolved.
- Principles 1, 4, 5, 8. Handle a real nonconstant exponent only under certified eventually positive base, using the original domain identity u^v=exp(v*log(u)). Evaluate the inner product via a direct or reciprocal-chart expansion under the existing work meter and apply the certified exponential model. Certify both original operands on the same whole side and the eventual strict positivity of the source base. Check the original evaluation domain and trust exp/log helpers. Work (1+1/x)^x at +∞ through x*log(1+1/x)→1 and exact exp(1). Return unsupported when positivity, inner arithmetic or outer continuity is undecided.
- Principles 2, 3, 4, 6, 7, 8. Preserve one counter for domain, endpoints, series and recursive helpers. Bound recursion and never treat a failed side as absent. Two-sided merging stays phase A's exact equality/mismatch rule. Test finite and infinite compositions, both scopes, exact parity, unknown functions, group/full install, packed artifact and budget retry. Update docs, roadmap, inventories and bundle budgets, then run focused checks and the full gated chapter commit.

**Review record.** On 2026-11-30 the Codex project Architect reviewed
`71a770c8ed20` and approved implementation after the specified folds.
The original whole-side certificate is retained through all helpers.
Strict domain, continuity and range evidence governs endpoint composition.
A variable power rewrites only under a proved eventually positive base.

### E6.4c Growth and oscillation

- Principles 1, 4, 5, 7. On an unresolved infinite tail recognize exact nonzero rational constants, x (or -x with the accessible sign), exact rational powers of the positive variable or integer powers on the negative tail, trusted exp of exact rational polynomials, and trusted log of the positive variable with integer powers. Multiply and divide certified factors, including nested powers with explicit real branch and nonzero denominator evidence, without cancelling a factor that is undefined on the original tail. A polynomial exponent sum is exact via the existing rational polynomial field. Compare the highest nonconstant term in the end-oriented exponent first, then the exact variable exponent, then the integer logarithmic exponent. Zero total exponents return an exact coefficient times exp of the constant exponent. Inputs outside this class keep their prior outcome. Verify x*exp(-x), exp(x)/exp(2*x), x/log(x)^3, log(-x)/x at the negative end, cancellation of exponential factors and a zero factor with undefined operand.
- Principles 1, 4, 5, 7. On an original whole punctured side, recognize trusted sin/cos of a certified real phase and certify range [-1,1]. Accept exact rational affine transformations of that range. Squeeze a certified vanishing multiplier, including with a finite certified offset. A bounded factor uniformly bounded away from zero preserves appropriate signed blowup with an infinite multiplier. Require compatible scopes and standard registry semantics throughout. Test 2+x*sin(1/x), x*(2+sin(x)), and an absent or unknown phase.
- Principles 1, 3, 4, 5, 7. Certify oscillation for a trusted sinusoid of a phase with certified infinite limit and continuity on the whole original side. The interval intermediate-value theorem supplies sequences arbitrarily near the endpoint where the sinusoid is +1 and -1. For a finite offset and finite nonzero multiplier, or an infinite multiplier, the whole expression has incompatible limits along the two sequences. Match either ordering of an additive offset or multiplicative factor and handle sign reflection. An oscillation side is accessible, so a two-sided merge can preserve its witness without confusing it with an absent side. Only covered affine patterns claim oscillation, with all other unresolved forms typed unsupported. Test sin(1/x), 2+3*cos(x), x*sin(x), sign and reordered equivalents, and sin(2*pi*floor(1/x)) as a non-witness. Preserve existing behavior for nonoscillatory composition and unsupported outer functions of oscillatory children.
- Principles 2, 6, 8. Use the original limit dispatcher as the proof source and one shared work counter for exact recognition, bounded factors, phase continuity and recursion. Keep ordinary exact and extended arithmetic outcomes before fallbacks; recursively preserve exhaustion, no speculative evaluation, no sampling claims. Own limits.ts and a private growth helper using existing exact-field and assumption facilities. Public change is the added oscillatory LimitReason and its API, packaged fixture, conformance and bundle coverage. Check normal and round-tripped inputs, group install, budget retry, full npm run check before chapter commit.

**Review disposition (2026-11-30).** Architect E6.4c reviewed revision `560776461f5d` and approved with four folds. Growth uses ρ=|x|, reflects parity, retains source masks for exact rational exponent inputs, and declines a coefficient outside the exact rational closure. Squeeze needs whole-side phase, offset and multiplier evidence and trusted total real trigonometric semantics. Oscillation also needs continuity over that side, conservatively limited to integer constant powers within its phase. An infinite multiplier needs strictly opposite extrema for oscillation or strictly same-sign extrema for signed divergence. An oscillation witness survives two-sided merge with its scope; a vanishing or zero factor retains the original phase domain. See the dedicated regression and packed consumer checks.


The method:

1. Establish accumulation from the requested side within the original domain.
   Substitute directly when continuity there is proved, including the registry
   facet and any branch conditions. A two-sided limit is relative to the domain.
2. Otherwise use the first decided term in the one-sided expansion with positive
   local coordinate. Include its coefficient, exponent, and log power. Combine
   the accessible sides only when both side outcomes are known; two distinct
   proven limits establish a mismatch.
3. At infinity, substitute the reciprocal local coordinate, or use the degree
   comparison for rational functions and the bounded growth class below.
4. Apply oscillation or squeeze only under the oscillation and squeeze hypotheses below.

- Numeric approach sequences are test oracles or optional diagnostics. A
  sampled trend cannot certify the requested limit.

- Tests:
  - `sin(x)/x`, `(1+1/x)^x` (via `exp(x*log(1+1/x))`), `(x^2-1)/(x-1)`;
  - `1/x` at 0 (one-sided ±∞, two-sided does not exist);
  - `x*exp(-x)` at ∞;
  - `(3x^2+1)/(x^2-5)` at ∞.

**E6.4 algorithm.**
- **One-sided limits:** always substitute `x = a ± s` with `s → 0+`. Puiseux
  terms, `nthRoot`, `abs` and `sqrt` differ by side.
- **Domain:** limits are taken within `domainOf` (E4). A side with no domain
  points near the point gives `does-not-exist`, reason `not-defined-near-point`.
  The two-sided limit of `sqrt(x)` at 0 is 0 from its only accessible side.
  An isolated domain point supplies neither side. An unknown domain near the
  point gives `unsupported` unless a work limit stopped the analysis.
- **Composition:** `lim f(g) = f(lim g)` when f is continuous there. When
  `lim g = ±∞`, use range endpoints only for strict monotonicity and continuity on the
  relevant interval domain, with the orientation known (`exp(-∞) = 0`,
  `atan(∞) = π/2`). Other functions need an explicit end-behaviour fact.
- **Extended-real arithmetic** for sums and products. Indeterminate forms fall
  back to series.
- **One-level growth dominance at ±∞:** products and quotients of
  `x^a · exp(p(x)) · log(x)^m`, with polynomial `p`. Exponentials with `p → +∞`
  dominate powers, and `log^m` is dominated by `x^ε`. Anything else gives
  `unsupported`. `x*exp(-x) → 0`.

**Continuity is a registry facet** (added to E1.2):
`continuity: 'on-domain' | 'piecewise' | 'unknown'`.
- `sign`, `floor`, `ceil`, `round`, `fix` and `mod` are `piecewise`.
- A power is continuous only where `u > 0`, or with a constant `v` (and `u ≠ 0` if
  `v` is negative).
- Unknown functions and `Derivative` nodes give `unsupported`.

**Oscillation.** For a finite offset limit L and bounded P, if c → 0 then
L + c·P(g) tends to L by squeezing. To establish nonexistence, prove two
incompatible subsequential limits of the **whole expression** on its actual
domain and requested side. For sin(1/x), two explicit sequences witness +1
and −1. More generally, a continuous phase on an interval tending to infinity
crosses each repeated phase there. A diverging phase alone does not establish
phase coverage. Test `sin(2*pi*floor(1/x))` at 0+ (never oscillatory on
these phases), `2 + x*sin(1/x)` at 0 (2), and `x*(2+sin(x))` at +∞
(grows to +∞). Return `unsupported` when the applicable proof is unavailable.
The same witness requirement applies to unbounded periodic functions.

### E6.5 Singularities

- Principles 1, 3, 4, 5, 7. Compute the exact original real domain through certified self-equality, forwarding restrictions, assumptions, exclusions and exhaustion. Enumerate finite component endpoints, with exact comparison and deduplication. A point is a boundary when exactly one side accumulates and it is at the domain boundary, regardless of closure; the endpoints of a nondegenerate removed interval are boundaries. An isolated domain point alone supplies no singularity evidence. On-domain continuity rules out interior discontinuities. A piecewise or unknown definition without complete breakpoint enumeration yields partial, as do unrepresented domains and periodic families without certified enumeration. Keep any independently certified points; do not invent breakpoints. Test a continuous whole-line function, a closed finite domain, an isolated point and periodic or unknown breakpoints.
- Principles 1, 4, 5, 7. Convert representable rational and trusted constant endpoints to exact MathNodes using existing helpers. Use both side limits with matching compatible scopes at excluded interior holes and known breakpoints. Exact equality of finite values at a hole yields removable; strict inequality yields jump. One or two proven infinite sides yield infinite-discontinuity when stronger pole evidence is unavailable. If a limit reason gives certified oscillation, classify the point as essential under the real API definition without implying complex analyticity. Undecidable classification stays unclassified and contributes partial coverage. Test sin(x)/x, abs(x)/x, log(x), sin(1/x), and an algebraic endpoint too hard to classify without exact representation.
- Principles 1, 4, 5, 8. A pole needs matching exact negative integer leading exponents from both one-sided Laurent certificates, no leading logarithm, strictly nonzero finite coefficient, and exact agreement after converting the left coefficient to the signed coordinate with parity (-1)^k. Return positive integer order only under this proof. Do not use a numerical rate or sign pattern as a substitute. Test 1/(x-1)^2, 1/x, 1/abs(x), and a noninteger blowup.
- Principles 2, 3, 4, 6, 7, 8. Add singularities(expression, variable, options?) to analysis/full install plus public result types and inventories. Preserve endpoint representation and per-point scope, sort exact points without rounding, and distinguish points, partial, unsupported and budget limit. Share one work counter across original domain, endpoint comparison, both limits and series. Reuse E6.4 exact comparison and side machinery internally; no new helper in the public surface beyond the operation and types. Test parsed and constructed inputs, assumptions, stable coverage under representation changes, low-budget exhaustion, group/full parity and packed entry. Run targeted regression, typecheck, build, bundle and pack, and full gate for commit.

**Review disposition (2026-11-30).** Architect E6.5 reviewed revision `24a58324406f` and approved with three folds. An optional interval filters the reported locations only. Compatibility is required under the original domain's scope, and a pole proof starts directly from the first proven nonzero Laurent term on each side. Boundary classification takes precedence and supports exact endpoint objects directly. Unclassified holes and missing domain or breakpoint coverage remain partial. Proven infinite discontinuity includes cases whose pole order has not been established.

- Candidate points are the finite isolated points `domainOf` (E4) excludes, plus
  the finite endpoints of domain intervals (`boundary`).
- Classify only where E6.3 and E6.4 justify the result. A hole with equal
  finite side limits is removable. A pole needs the same positive **integer**
  pole order on both sides and a nonzero finite limit of (x−a)^k·f(x). Other
  blow-ups can be infinite discontinuities or domain boundaries. Finite
  unequal side limits at an interior point give a jump.
- Tests: `sin(x)/x`, `1/(x-1)^2`, `abs(x)/x`, `log(x)` (a boundary point).

### E6.3/E6.4 completion of infinite-point series

The E6 public shape explicitly includes ±∞ and a remainder in the local coordinate. Existing E6.4 limit code already computes the certified reciprocal chart, but public series accepts finite centers only. Complete that requirement before closing E6.
- Principles 1, 3, 4, 5. Reuse exactly the E6.4 reciprocal chart x=±1/t, t→0+. Expand the original source there using E6.3 and carry its conditions and exclusion cases. Rebuild the expression by mapping the returned local variable back to ±1/x, preserving t and log(t) interpretation; keep exponent, coefficient and ramification metadata, anchor at the original infinite point, and report the requested direction. At +∞ the accessible side is left; at −∞ right. Default two-sided uses that sole accessible side. Wrong direction, an unproved transformed domain or unbounded log degree gives a typed unsupported result. Check exact Laurent coefficients and remainder order at ±∞, a Puiseux/log tail on the positive chart, and an invalid real-domain tail.
- Principles 2, 3, 4, 6, 8. Share an internal chart helper between series and limits with exact infinity recognition of numeric, parsed standard Infinity and unary negation forms. The transformer and finite expansion share one budget, and all original ASTs remain intact. Keep known exact end limits unchanged. Update public documentation, packed example and targeted conformance fixtures; verify parsed node and string parity, signed chart coefficients, exhaustion/retry, prior limits and singularities, then the full hook before committing. No new top-level type/export or dependency.

**Review disposition (2026-11-30).** Architect E6 end series approved revision
`bbcb68680e7a` with folds for original diagnostic nodes, scope consistency,
an inaccessible-direction outcome and MathJS replacer/reviver parity. The
reciprocal chart uses the existing variable hygienically. Parsed Infinity is a
MathJS literal. A constructed Infinity symbol requires the trusted binding.

## Verification and release

- Every chapter passed the full gate. The 0.13.0 packed install was checked with MathJS 15.3.0.
- Epic close:
  - CHANGELOG `0.13.0`;
  - `docs/api.md` "Calculus: series and limits";
  - `docs/algorithms.md`;
  - conformance fixtures;
  - bundle budgets.

**Verification:** the cross-check of series coefficients by differentiation, and
the numeric-sequence check on limits, are test oracles (optionally run under
`diagnostics`). Correctness rests on construction from registry facets and
decided coefficients.

## Risks

- **Cancellation depth.** A limit like `(1 - cos(x))/x^2` needs enough series
  terms. Raise the order adaptively. Return `limit` on work exhaustion and
  `unsupported` for a form outside the supported expansion class.
- **Zero recognition of symbolic coefficients.** An unproven-zero leading
  coefficient makes the valuation uncertain, so the result is `unsupported`, never
  a guess.
- **`log` terms in expansions** are a sharp edge. Keep them explicit and flagged.
